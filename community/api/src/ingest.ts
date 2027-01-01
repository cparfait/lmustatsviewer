/**
 * Installations et réception des sessions (COMMUNITY-SPEC.md §3-§5).
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  type RaceData,
  SessionSummarySchema,
  gameMinor,
  normalizeName,
  type SessionSummary,
} from "../../shared/src/session.js";
import type { Db } from "./db.js";
import { comboStats, type ComboKey } from "./stats.js";

export interface Install {
  id: string;
  tag: string;
  anonymous: boolean;
  display_name: string | null;
  homonym: boolean;
  hidden: boolean;
  /** Liée à un compte Steam (obligatoire pour envoyer des sessions). */
  steam_linked: boolean;
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Repère court (« #a3f9 ») pour l'anonymat et les homonymes, libre au moment du tirage
 * (affichage seulement : pas de contrainte en base).
 */
export async function freeTag(db: Db): Promise<string> {
  for (let i = 0; ; i++) {
    const tag = "#" + randomBytes(2).toString("hex");
    if (i >= 50 || (await db.query("select 1 from installs where tag = $1", [tag])).length === 0) return tag;
  }
}

/**
 * Crée une installation : identifiant + jeton (seul son hash est conservé), liée à un
 * compte Steam si `steamHash` est fourni (connexion Steam). Compte banni (`bans`) :
 * l'installation naît masquée, sans que rien ne le dise au client.
 */
export async function registerInstall(db: Db, steamHash: string | null = null): Promise<{ install_id: string; token: string; tag: string }> {
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const tag = await freeTag(db);
  await db.transaction(async (tx) => {
    await tx.query("insert into installs (id, token_hash, tag, steam_hash) values ($1, $2, $3, $4)", [id, hashToken(token), tag, steamHash]);
    if (steamHash) await restoreBan(tx, id, steamHash);
  });
  return { install_id: id, token, tag };
}

/**
 * Le bannissement gardé sous l'empreinte Steam revient sur l'installation (`hidden`) : il ne
 * vit qu'à un endroit à la fois, et `unhide-install` suffit à le lever.
 */
export async function restoreBan(db: Db, installId: string, steamHash: string): Promise<void> {
  const banned = await db.query("delete from bans where steam_hash = $1 returning 1", [steamHash]);
  if (banned.length) await db.query("update installs set hidden = true where id = $1", [installId]);
}

/** Version de l'app lue dans son en-tête `User-Agent: LMU-Stats-Viewer/<version>` ; `null` sinon. */
export function appVersionFromAgent(agent: string | undefined): string | null {
  return /^LMU-Stats-Viewer\/([0-9A-Za-z.+-]{1,32})$/.exec(agent ?? "")?.[1] ?? null;
}

/** Autres PC qui gardent leur accès quand un PC se connecte avec Steam (les plus récemment vus). */
const MAX_OTHER_PCS = 4;

/**
 * Nouvel accès pour un PC du joueur ; rend son jeton. Celui du PC précédent reste valable
 * (`keep`), sauf installation tout juste créée : son premier jeton n'a été remis à personne.
 */
export async function addPcToken(db: Db, installId: string, keep: boolean): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    if (keep) {
      await tx.query("insert into install_tokens (token_hash, install_id, last_seen_at) select token_hash, id, last_seen_at from installs where id = $1 on conflict do nothing", [installId]);
      await tx.query(
        `delete from install_tokens where install_id = $1 and token_hash not in
           (select token_hash from install_tokens where install_id = $1 order by last_seen_at desc limit $2)`,
        [installId, MAX_OTHER_PCS],
      );
    }
    // Ce PC est vu à l'instant : sans cela, les accès remis à la suite auraient tous le même âge.
    await tx.query("update installs set token_hash = $2, last_seen_at = now() where id = $1", [installId, hashToken(token)]);
  });
  return token;
}

/**
 * Retrouve l'installation du jeton (dernier PC connecté, ou un autre PC du joueur) et note la
 * visite, avec la version de l'app qui appelle.
 */
export async function findInstallByToken(db: Db, token: string, agent?: string): Promise<Install | null> {
  const rows = await db.query<Install>(
    `with pc as (update install_tokens set last_seen_at = now() where token_hash = $1 returning install_id)
     update installs set last_seen_at = now(), app_version = coalesce($2, app_version)
     where id = coalesce((select id from installs where token_hash = $1), (select install_id from pc))
     returning id, tag, anonymous, display_name, homonym, hidden, steam_hash is not null as steam_linked`,
    [hashToken(token), appVersionFromAgent(agent)],
  );
  return rows[0] ?? null;
}

export type RejectReason =
  | "invalid"
  | "bad_date"
  | "too_fast";

export interface IngestResult {
  /**
   * Clés des sessions désormais présentes côté serveur (nouvelles + déjà reçues) :
   * l'app ne marque « envoyée » QUE ces sessions (accusé de réception explicite).
   */
  received: string[];
  accepted: number;
  duplicates: number;
  rejected: { index: number; session_key: string | null; reason: RejectReason; detail?: string }[];
}

export interface IngestOptions {
  /** Nombre de pilotes à partir duquel les bornes du combo s'appliquent. */
  boundsMinDrivers: number;
  /** Rejet si le temps est sous ce ratio du p1 du combo. */
  tooFastRatio: number;
  /**
   * Même rejet quand la version envoyée a trop peu de pilotes : contre le p1 de TOUTES les
   * versions. Plus large, car une mise à jour du jeu peut accélérer les voitures.
   */
  tooFastAnyVersionRatio: number;
  /** Hors percentiles (statut « slow ») au-delà de ce ratio de la médiane. */
  slowRatio: number;
  /** Date du jour (injectable pour les tests), AAAA-MM-JJ. */
  today?: () => string;
}

export const DEFAULT_INGEST: IngestOptions = {
  boundsMinDrivers: 20,
  tooFastRatio: 0.97,
  tooFastAnyVersionRatio: 0.9,
  slowRatio: 1.3,
};

const isoToday = () => new Date().toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Reçoit un lot : chaque session est validée et insérée indépendamment (un rejet
 * n'annule pas le lot). Idempotent grâce à `session_key`. Aucun plafond journalier :
 * tout l'historique d'un pilote doit pouvoir partir ; seule la limite de débit par
 * installation (`uploadPerInstall`, 600 lots de 50 par heure) étale un très gros envoi.
 */
export async function ingestSessions(
  db: Db,
  install: Install,
  items: unknown[],
  opts: IngestOptions = DEFAULT_INGEST,
): Promise<IngestResult> {
  const today = (opts.today ?? isoToday)();
  const result: IngestResult = { received: [], accepted: 0, duplicates: 0, rejected: [] };
  let latest: SessionSummary | null = null;
  // Bornes d'un combo : hors l'envoyeur, donc les mêmes pour tout le lot.
  const bounds = new Map<string, ReturnType<typeof comboStats>>();

  await db.transaction(async (tx) => {
    for (const [index, raw] of items.entries()) {
      const parsed = SessionSummarySchema.safeParse(raw);
      const key = typeof (raw as { session_key?: unknown })?.session_key === "string"
        ? ((raw as { session_key: string }).session_key)
        : null;
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        result.rejected.push({ index, session_key: key, reason: "invalid", detail: `${issue.path.join(".")}: ${issue.message}` });
        continue;
      }
      const s = parsed.data;
      if (s.played_on < "2023-01-01" || s.played_on > addDays(today, 1)) {
        result.rejected.push({ index, session_key: s.session_key, reason: "bad_date" });
        continue;
      }

      // Déjà reçue de cette installation (renvoi après une coupure, ou renvoi pour ajouter
      // ses données de course) : confirmée sans repasser les bornes, qui ont pu bouger.
      const owned = await tx.query<{ id: string }>("select id from sessions where session_key = $1 and install_id = $2", [s.session_key, install.id]);
      if (owned.length > 0) {
        if (s.race) await saveRaceData(tx, owned[0].id, s.race);
        result.duplicates++;
        result.received.push(s.session_key);
        continue;
      }

      const combo: ComboKey = {
        track: s.track,
        course: s.track_course,
        carClass: s.car_class,
      };
      const boundsOf = (version: ComboKey["version"]) => {
        const id = JSON.stringify([combo, version, s.wet]);
        let st = bounds.get(id);
        if (!st) {
          st = comboStats(tx, { ...combo, version }, { aids: "all", conditions: s.wet ? "wet" : "dry", excludeInstall: install.id });
          bounds.set(id, st);
        }
        return st;
      };
      // Bornes du combo, seulement quand assez de pilotes pour qu'elles aient un sens.
      let status: "ok" | "slow" = "ok";
      // Bornes prises dans les mêmes conditions que la séance : un tour pluie jugé sur la
      // médiane du sec sortait « slow » et manquait au classement pluie (audit X-2,
      // COMMUNITY-SPEC §3-4).
      const st = await boundsOf([gameMinor(s.game_version)]);
      if (st.drivers >= opts.boundsMinDrivers && st.p01 != null && st.median != null) {
        if (s.best_lap.time < st.p01 * opts.tooFastRatio) {
          result.rejected.push({ index, session_key: s.session_key, reason: "too_fast" });
          continue;
        }
        if (s.best_lap.time > st.median * opts.slowRatio) status = "slow";
      } else {
        // Version peu roulée (nouvelle, ancienne… ou inventée) : la borne ne disparaît pas.
        const any = await boundsOf("all");
        if (any.drivers >= opts.boundsMinDrivers && any.p01 != null && s.best_lap.time < any.p01 * opts.tooFastAnyVersionRatio) {
          result.rejected.push({ index, session_key: s.session_key, reason: "too_fast" });
          continue;
        }
      }

      const inserted = await tx.query(
        `insert into sessions (
           install_id, session_key, app_version, game_version, game_minor, played_on,
           session_type, setting, track, track_course, car_class, car_model, driver_name,
           aids_raw, tc, brake_help, steer_help, auto_shift,
           best_time, s1, s2, s3, lap_num, top_speed, fuel, compound_f, compound_r,
           best_s1, best_s2, best_s3, valid_laps, median_lap, wet, has_telemetry, status
         ) values (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
           $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35
         ) on conflict (session_key) do nothing returning id`,
        [
          install.id, s.session_key, s.app_version, s.game_version, gameMinor(s.game_version), s.played_on,
          s.session_type, s.setting, s.track, s.track_course, s.car_class, s.car_model, s.driver_name,
          s.aids.raw, s.aids.tc, s.aids.brake_help, s.aids.steer_help, s.aids.auto_shift,
          round3(s.best_lap.time), round3(s.best_lap.s1), round3(s.best_lap.s2), round3(s.best_lap.s3),
          s.best_lap.lap_num, s.best_lap.top_speed, s.best_lap.fuel, s.best_lap.compound_f, s.best_lap.compound_r,
          round3(s.best_sectors.s1), round3(s.best_sectors.s2), round3(s.best_sectors.s3),
          s.valid_laps, round3(s.median_lap), s.wet, s.has_telemetry, status,
        ],
      );
      if (inserted.length === 0) {
        // Reçue entre-temps (deux envois simultanés) : on la confirme, sans doublon.
        const again = await tx.query("select 1 from sessions where session_key = $1 and install_id = $2", [s.session_key, install.id]);
        if (again.length > 0) {
          result.duplicates++;
          result.received.push(s.session_key);
        } else {
          // Clé appartenant à une autre installation : impossible en usage normal.
          result.rejected.push({ index, session_key: s.session_key, reason: "invalid", detail: "session_key: already used" });
        }
        continue;
      }
      if (s.race) await saveRaceData(tx, (inserted[0] as { id: string }).id, s.race);
      result.accepted++;
      result.received.push(s.session_key);
      if (!latest || s.played_on >= latest.played_on) latest = s;
    }

    if (latest) await applyDriverName(tx, install.id, latest.driver_name, latest.played_on);
  });

  return result;
}

/** Données de course d'une séance : la dernière version reçue remplace la précédente. */
async function saveRaceData(db: Db, sessionId: string, r: RaceData): Promise<void> {
  await db.query(
    `insert into race_data (session_id, stops, fuel_per_lap, wear_per_lap, fuel_mult, tire_mult, green_laps, compound)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (session_id) do update set stops = excluded.stops, fuel_per_lap = excluded.fuel_per_lap,
       wear_per_lap = excluded.wear_per_lap, fuel_mult = excluded.fuel_mult, tire_mult = excluded.tire_mult,
       green_laps = excluded.green_laps, compound = excluded.compound`,
    [sessionId, r.stops.map((x) => Math.round(x * 10) / 10), r.fuel_per_lap, r.wear_per_lap, r.fuel_mult, r.tire_mult, r.green_laps, r.compound],
  );
}

function round3(v: number): number;
function round3(v: number | null): number | null;
function round3(v: number | null): number | null {
  return v == null ? null : Math.round(v * 1000) / 1000;
}

/**
 * Le nom affiché suit le nom écrit par le jeu dans la session la plus récente
 * (renommage en jeu → suivi). Réservation : le premier arrivé garde le nom,
 * les suivants sont marqués homonymes (affichés avec leur repère).
 */
export async function applyDriverName(db: Db, installId: string, name: string, playedOn: string): Promise<void> {
  const [cur] = await db.query<{ npo: string | null }>(
    "select name_played_on::text as npo from installs where id = $1",
    [installId],
  );
  if (cur?.npo && cur.npo > playedOn) return;
  const norm = normalizeName(name);
  await db.query("update installs set display_name = $2, name_played_on = $3 where id = $1", [installId, name, playedOn]);
  await db.query("delete from name_claims where install_id = $1 and name_norm <> $2", [installId, norm]);
  await db.query(
    "insert into name_claims (name_norm, install_id) values ($1, $2) on conflict (name_norm) do nothing",
    [norm, installId],
  );
  const [claim] = await db.query<{ install_id: string }>("select install_id from name_claims where name_norm = $1", [norm]);
  await db.query("update installs set homonym = $2 where id = $1", [installId, claim.install_id !== installId]);
}

/** Export complet des données d'une installation (droit d'accès RGPD). */
export async function exportInstall(db: Db, install: Install) {
  const sessions = await db.query(
    `select session_key, received_at, app_version, game_version, played_on::text as played_on,
            session_type, setting, track, track_course, car_class, car_model, driver_name,
            aids_raw, tc, brake_help, steer_help, auto_shift, best_time, s1, s2, s3, lap_num,
            top_speed, fuel, compound_f, compound_r, best_s1, best_s2, best_s3, valid_laps,
            median_lap, wet, has_telemetry, status,
            (select json_build_object('stops', r.stops, 'fuel_per_lap', r.fuel_per_lap, 'wear_per_lap', r.wear_per_lap,
                    'fuel_mult', r.fuel_mult, 'tire_mult', r.tire_mult, 'green_laps', r.green_laps, 'compound', r.compound)
             from race_data r where r.session_id = sessions.id) as race
     from sessions where install_id = $1 order by played_on desc, id desc`,
    [install.id],
  );
  const [profile] = await db.query<{ nationality: string | null; steam_id: string | null; avatar: string | null; rival_opt_in: boolean }>(
    "select nationality, steam_id, avatar, rival_opt_in from installs where id = $1",
    [install.id],
  );
  const rival_weeks = await db.query(
    "select week::text as week, rival_id is not null as paired from rival_pairs where install_id = $1 order by week desc",
    [install.id],
  );
  const live_measures = await db.query(
    `select track_course, car_class, car_model, game_minor, measured_on::text as measured_on, lane_s, warmup_s, energy_per_lap
     from live_measures where install_id = $1 order by measured_on desc`,
    [install.id],
  );
  const brake_laps = await db.query(
    `select track_course, car_class, car_model, game_minor, measured_on::text as measured_on, lap_s, lap_m, mark, zones
     from brake_laps where install_id = $1 order by measured_on desc`,
    [install.id],
  );
  return {
    install_id: install.id,
    tag: install.tag,
    anonymous: install.anonymous,
    display_name: install.display_name,
    homonym: install.homonym,
    nationality: profile?.nationality ?? null,
    steam_id: profile?.steam_id ?? null,
    avatar: profile?.avatar ?? null,
    rival_opt_in: profile?.rival_opt_in ?? false,
    rival_weeks,
    live_measures,
    brake_laps,
    sessions,
  };
}

/**
 * Effacement réel (pas un masquage) : cascade sur sessions et réservation de nom. Le
 * nom libéré revient au plus ancien homonyme restant (il perd son repère affiché).
 * Installation masquée (bannie) : l'empreinte du compte Steam, et elle seule, reste dans
 * `bans`, sinon supprimer puis se reconnecter levait le bannissement.
 */
export async function deleteInstall(db: Db, installId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [gone] = await tx.query<{ display_name: string | null; hidden: boolean; steam_hash: string | null }>(
      "delete from installs where id = $1 returning display_name, hidden, steam_hash",
      [installId],
    );
    if (gone?.hidden && gone.steam_hash) await tx.query("insert into bans (steam_hash) values ($1) on conflict do nothing", [gone.steam_hash]);
    if (gone?.display_name) await promoteHomonym(tx, gone.display_name);
  });
}

async function promoteHomonym(db: Db, name: string): Promise<void> {
  const norm = normalizeName(name);
  if ((await db.query("select 1 from name_claims where name_norm = $1", [norm])).length) return;
  const homonyms = await db.query<{ id: string; display_name: string | null }>(
    "select id, display_name from installs where homonym order by created_at",
  );
  const next = homonyms.find((h) => h.display_name != null && normalizeName(h.display_name) === norm);
  if (!next) return;
  await db.query("insert into name_claims (name_norm, install_id) values ($1, $2) on conflict do nothing", [norm, next.id]);
  await db.query("update installs set homonym = false where id = $1", [next.id]);
}

