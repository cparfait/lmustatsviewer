/**
 * Page d'administration du site (`/cris`) : accès et chiffres.
 *
 * L'adresse n'est pas `/admin`, trop sondée par les robots ; la protection reste la connexion.
 *
 * Accès : la connexion Steam officielle, réservée aux SteamID64 de `ADMIN_STEAM_IDS`
 * (`.env` du serveur, jamais dans le dépôt). Liste vide = page et routes absentes (404).
 * Aucun mot de passe. Les sessions restent en mémoire (empreintes seulement) : un
 * redémarrage du service déconnecte, rien n'est écrit en base. Le cookie est illisible par
 * les scripts et jamais envoyé depuis un autre site. La page ne fait que LIRE : masquer ou
 * effacer reste dans `admin.ts` (ligne de commande).
 */
import { createHash, randomBytes } from "node:crypto";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Db } from "./db.js";
import { topPhrases } from "./phrases.js";
import { appVersions } from "./stats.js";
import { assertedSteamId, steamLoginUrl, type SteamVerifier } from "./steam.js";

const LOGIN_TTL_MS = 10 * 60_000;
const SESSION_TTL_MS = 12 * 3_600_000;
/** Chiffres gardés une minute : recharger la page ne relance pas les calculs. */
const CACHE_MS = 60_000;
const MAX_PENDING = 1_000;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** SteamID64 valides d'une liste « a,b » (variable d'environnement). */
export function parseAdminIds(raw: string | undefined): string[] {
  return (raw ?? "").split(/[\s,;]+/).filter((id) => /^\d{17}$/.test(id));
}

/** Jetons à durée limitée, gardés en mémoire sous forme d'empreinte. */
class Tokens {
  private readonly until = new Map<string, number>();
  constructor(private readonly ttl: number) {}

  create(): string {
    const now = Date.now();
    for (const [k, t] of this.until) if (t <= now) this.until.delete(k);
    // Connexions commencées sans fin : la plus ancienne laisse sa place.
    if (this.until.size >= MAX_PENDING) this.until.delete(this.until.keys().next().value!);
    const token = randomBytes(32).toString("base64url");
    this.until.set(sha256(token), now + this.ttl);
    return token;
  }
  has(token: string | undefined): boolean {
    return token != null && (this.until.get(sha256(token)) ?? 0) > Date.now();
  }
  /** Une seule utilisation : vrai si le jeton était valable. */
  take(token: string | undefined): boolean {
    const ok = this.has(token);
    if (token) this.until.delete(sha256(token));
    return ok;
  }
}

const TZ = "Europe/Paris";
type Unit = "day" | "week" | "month" | "year";
/** Nombre de périodes affichées, la période en cours comprise. */
const SPAN: Record<Unit, number> = { day: 60, week: 52, month: 24, year: 10 };

export interface PeriodRow {
  start: string;
  /** Joueurs ayant envoyé au moins une session pendant la période. */
  active: number;
  /** Dont ceux dont c'est le tout premier envoi. */
  fresh: number;
  sessions: number;
  /** Joueurs par version de l'app (la dernière utilisée dans la période). */
  versions: Record<string, number>;
}

async function periods(db: Db, unit: Unit): Promise<PeriodRow[]> {
  const rows = await db.query<{ start: string; app_version: string | null; active: number; fresh: number; sessions: number }>(
    `with base as (
       select s.install_id, date_trunc('${unit}', s.received_at at time zone '${TZ}') as p,
              count(*) as n, (array_agg(s.app_version order by s.received_at desc, s.id desc))[1] as app_version
       from sessions s join installs i on i.id = s.install_id
       where s.status <> 'hidden' and not i.hidden group by 1, 2),
     first as (select install_id, min(p) as p from base group by 1),
     last as (select date_trunc('${unit}', now() at time zone '${TZ}') as p),
     axis as (
       select generate_series(greatest((select min(p) from base), last.p - interval '${SPAN[unit] - 1} ${unit}'),
                              last.p, interval '1 ${unit}') as p from last)
     select a.p::date::text as start, b.app_version, count(b.install_id)::int as active,
            count(f.install_id)::int as fresh, coalesce(sum(b.n), 0)::int as sessions
     from axis a left join base b on b.p = a.p
     left join first f on f.install_id = b.install_id and f.p = b.p
     group by 1, 2 order by 1`,
  );
  const by = new Map<string, PeriodRow>();
  for (const r of rows) {
    const p = by.get(r.start) ?? { start: r.start, active: 0, fresh: 0, sessions: 0, versions: {} };
    p.active += r.active;
    p.fresh += r.fresh;
    p.sessions += r.sessions;
    if (r.app_version) p.versions[r.app_version] = r.active;
    by.set(r.start, p);
  }
  return [...by.values()];
}

/** Classement d'une colonne par nombre de joueurs, sur ce qui a été JOUÉ ces 30 derniers jours. */
async function top(db: Db, column: "car_class" | "track" | "car_model" | "game_minor" | "session_type" | "setting") {
  return db.query<{ name: string; drivers: number; sessions: number }>(
    `select s.${column} as name, count(distinct s.install_id)::int as drivers, count(*)::int as sessions
     from sessions s join installs i on i.id = s.install_id
     where s.status <> 'hidden' and not i.hidden and s.played_on > (now() at time zone '${TZ}')::date - 30
     group by 1 order by 2 desc, 3 desc, 1 limit 12`,
  );
}

/** Tous les chiffres de la page d'administration. */
export async function adminDashboard(db: Db) {
  const live = "from sessions s join installs i on i.id = s.install_id where s.status <> 'hidden' and not i.hidden";
  const within = (from: number, to: number) =>
    `s.received_at > now() - interval '${from} days' and s.received_at <= now() - interval '${to} days'`;
  const [kpi] = await db.query<Record<"active_7d" | "active_7d_before" | "active_30d" | "active_30d_before" | "sessions_7d" | "sessions_7d_before" | "sessions", number>>(
    `select count(distinct s.install_id) filter (where ${within(7, 0)})::int as active_7d,
            count(distinct s.install_id) filter (where ${within(14, 7)})::int as active_7d_before,
            count(distinct s.install_id) filter (where ${within(30, 0)})::int as active_30d,
            count(distinct s.install_id) filter (where ${within(60, 30)})::int as active_30d_before,
            count(*) filter (where ${within(7, 0)})::int as sessions_7d,
            count(*) filter (where ${within(14, 7)})::int as sessions_7d_before,
            count(*)::int as sessions ${live}`,
  );
  const [sharing] = await db.query<Record<"anonymous" | "avatar" | "rival" | "setups" | "setup_drivers" | "race_sessions" | "race_drivers" | "measures", number>>(
    `select (select count(*) from installs where not hidden and anonymous)::int as anonymous,
            (select count(*) from installs where not hidden and avatar is not null and not avatar_off)::int as avatar,
            (select count(*) from installs where not hidden and rival_opt_in)::int as rival,
            (select count(*) from shared_setups)::int as setups,
            (select count(distinct install_id) from shared_setups)::int as setup_drivers,
            (select count(*) from race_data)::int as race_sessions,
            (select count(distinct s.install_id) from race_data r join sessions s on s.id = r.session_id)::int as race_drivers,
            (select count(*) from live_measures)::int as measures`,
  );
  // Un joueur compte une fois par jour et par heure : un historique envoyé d'un coup ne pèse pas.
  const hours = await db.query<{ dow: number; hour: number; n: number }>(
    `select extract(isodow from t)::int as dow, extract(hour from t)::int as hour, count(*)::int as n
     from (select distinct s.install_id, date_trunc('hour', s.received_at at time zone '${TZ}') as t
           ${live} and s.received_at > now() - interval '56 days') x group by 1, 2`,
  );
  const [day, week, month, year] = [await periods(db, "day"), await periods(db, "week"), await periods(db, "month"), await periods(db, "year")];
  return {
    generated_at: new Date().toISOString(),
    kpi,
    sharing,
    periods: { day, week, month, year },
    hours,
    top: {
      classes: await top(db, "car_class"),
      tracks: await top(db, "track"),
      cars: await top(db, "car_model"),
      game_versions: await top(db, "game_minor"),
      session_types: await top(db, "session_type"),
      settings: await top(db, "setting"),
    },
    players: (await appVersions(db)).drivers,
    phrases: await topPhrases(db),
  };
}

export interface AdminWebOptions {
  ids: string[];
  publicUrl: string;
  verify: SteamVerifier;
  /** Limiteur des connexions (par IP) et des lectures. */
  limitLogin: MiddlewareHandler;
  limitRead: MiddlewareHandler;
}

/** Branche `/api/v1/cris/*` sur l'API. Sans administrateur déclaré : rien n'est ajouté. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mountAdmin(v1: Hono<any>, db: Db, opts: AdminWebOptions): void {
  if (!opts.ids.length) return;
  const secure = opts.publicUrl.startsWith("https://");
  // Préfixe __Host- : cookie refusé par le navigateur s'il n'est pas posé par ce site même.
  const name = (n: string) => (secure ? `__Host-${n}` : n);
  const SESSION = name("lmu_cris");
  const STATE = name("lmu_cris_login");
  const returnTo = (state: string) => `${opts.publicUrl}/api/v1/cris/return?state=${state}`;
  const logins = new Tokens(LOGIN_TTL_MS);
  const sessions = new Tokens(SESSION_TTL_MS);
  const back = (c: Context, why?: string) => c.redirect(why ? `/cris?erreur=${why}` : "/cris", 302);

  v1.use("/cris/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  const admin: MiddlewareHandler = async (c, next) => {
    if (!sessions.has(getCookie(c, SESSION))) return c.json({ error: "unauthorized" }, 401);
    await next();
  };

  v1.get("/cris/login", opts.limitLogin, (c) => {
    const state = logins.create();
    // « Lax » : Steam ramène le navigateur ici depuis un autre site.
    setCookie(c, STATE, state, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: LOGIN_TTL_MS / 1000 });
    return c.redirect(steamLoginUrl(opts.publicUrl, returnTo(state)), 302);
  });

  v1.get("/cris/return", opts.limitLogin, async (c) => {
    const state = c.req.query("state") ?? "";
    const own = getCookie(c, STATE);
    deleteCookie(c, STATE, { secure, path: "/" });
    // Même navigateur qu'au départ, et une seule utilisation.
    if (!state || own !== state || !logins.take(state)) return back(c, "expire");
    const steamId = await assertedSteamId(c.req.query(), returnTo(state), opts.verify);
    if (!steamId) return back(c, "steam");
    if (!opts.ids.includes(steamId)) return back(c, "compte");
    setCookie(c, SESSION, sessions.create(), { httpOnly: true, secure, sameSite: "Strict", path: "/", maxAge: SESSION_TTL_MS / 1000 });
    return back(c);
  });

  v1.post("/cris/logout", admin, (c) => {
    sessions.take(getCookie(c, SESSION));
    deleteCookie(c, SESSION, { secure, path: "/" });
    return c.body(null, 204);
  });

  let cache: { at: number; data: ReturnType<typeof adminDashboard> } | null = null;
  v1.get("/cris/dashboard", opts.limitRead, admin, async (c) => {
    if (!cache || Date.now() - cache.at > CACHE_MS) {
      const fresh = { at: Date.now(), data: adminDashboard(db) };
      cache = fresh;
      // Un échec n'est jamais gardé.
      fresh.data.catch(() => { if (cache === fresh) cache = null; });
    }
    return c.json(await cache.data);
  });
}
