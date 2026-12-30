/**
 * API v1 du service communautaire (COMMUNITY-SPEC.md §6).
 *
 * Sécurité des échanges :
 *  - HTTPS assuré par le reverse proxy (NPM) ; ce service n'est jamais exposé directement.
 *  - Écritures authentifiées par jeton (seul son hash SHA-256 est stocké).
 *  - Envois : empreinte `Content-Digest` (RFC 9530) OBLIGATOIRE et vérifiée sur le corps
 *    brut → un envoi coupé ou tronqué est refusé en entier, rien n'est enregistré.
 *  - Lot enregistré dans UNE transaction : rien n'est visible tant que tout n'est pas écrit.
 *  - Accusé de réception explicite (`received`) : l'app ne marque « envoyé » que ces sessions.
 *  - Renvois idempotents (`session_key`) : une coupure après enregistrement ne crée pas de doublon.
 *  - Aucune IP ni jeton dans la base ou les journaux.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { serveStatic } from "@hono/node-server/serve-static";
import { z } from "zod";
import { MeasureBatchSchema, SessionBatchSchema, placeText, text } from "../../shared/src/session.js";
import type { Db } from "./db.js";
import {
  DEFAULT_INGEST,
  deleteInstall,
  exportInstall,
  findInstallByToken,
  freeTag,
  ingestSessions,
  registerInstall,
  type IngestOptions,
  type Install,
} from "./ingest.js";
import { mountAdmin } from "./adminweb.js";
import { DEFAULT_CACHE, ReadCache, type CacheOptions } from "./cache.js";
import { gameReference } from "./gameversion.js";
import { avatarImage, steamAvatarFetcher, type AvatarFetcher } from "./avatar.js";
import { RateLimiter, type Limit } from "./ratelimit.js";
import { SteamGuard, confirmSteam, finishSteam, pickLang, pollSteam, startSteam, steamReturnPage, verifyWithSteam, type SteamVerifier } from "./steam.js";
import {
  comboDetail,
  comboList,
  listVersions,
  DEFAULT_FILTERS,
  driverProfile,
  searchDrivers,
  globalStats,
  compare,
  leaderboard,
  position,
  type ComboKey,
  type Filters,
} from "./stats.js";
import { brakeFigures } from "./brakes.js";
import { raceFigures, saveMeasures } from "./racedata.js";
import { briefing, carIndex, patchEffect, rivalStatus, tierReferences, TIER_TOP_N } from "./insights.js";
import { phrasesBatch, savePhrases } from "./phrases.js";
import { fetchReleases, releaseCache, type ReleaseFetcher } from "./releases.js";
import { applyLang, applyMeta, comboMeta, injectHead, isIndexedPage, pageLang, pageMeta, readMetaTexts, robotsTxt, seoHeadLinks, sitemapXml, type MetaTexts } from "./seo.js";
import {
  deleteSetup,
  exportShared,
  getSetup,
  isTestPublisher,
  ListQuery,
  listSetups,
  mySetups,
  notchConsensus,
  NotchReportSchema,
  publishSetup,
  PublishSchema,
  reportNotches,
  setupFacets,
} from "./setupshare.js";

export interface Limits {
  register: Limit;
  /** Connexions Steam commencées, par IP (activer, lier, retrouver). */
  steam: Limit;
  writePerInstall: Limit;
  writePerIp: Limit;
  /**
   * Envoi des sessions (lots de 50), à part des autres écritures : un pilote qui partage
   * tout son historique doit pouvoir l'envoyer en quelques minutes.
   */
  uploadPerInstall: Limit;
  uploadPerIp: Limit;
  read: Limit;
  phrasesPerIp: Limit;
}

export const DEFAULT_LIMITS: Limits = {
  register: { max: 10, windowMs: 3_600_000 },
  steam: { max: 30, windowMs: 3_600_000 },
  writePerInstall: { max: 60, windowMs: 3_600_000 },
  writePerIp: { max: 240, windowMs: 3_600_000 },
  // 600 lots/h ≈ 30 000 sessions/h par installation ; 2 400/h par IP (plusieurs PC, une box).
  uploadPerInstall: { max: 600, windowMs: 3_600_000 },
  uploadPerIp: { max: 2_400, windowMs: 3_600_000 },
  read: { max: 300, windowMs: 60_000 },
  phrasesPerIp: { max: 20, windowMs: 3_600_000 },
};

export interface AppOptions {
  ingest?: IngestOptions;
  /** Limites remplacées ; les autres gardent leur valeur par défaut. */
  limits?: Partial<Limits>;
  limiter?: RateLimiter;
  /** Dossier du site public (`community/site`). Absent = API seule. */
  siteDir?: string;
  /** Dossier `public/` de l'app (visuels des voitures, drapeaux, données circuits/voitures). */
  publicDir?: string;
  /**
   * Dossier d'état monté en lecture seule (`./state` sur le VPS). S'il contient
   * `maintenance.json`, le site affiche le bandeau « mise à jour en cours ».
   */
  stateDir?: string;
  /**
   * Paquets de voix préparée de l'app (`voice-pack-<langue>-v<N>.zip`, cf.
   * PLAN-VOIX-PREPAREE.md), montés en lecture seule (`./packs` sur le VPS) et servis
   * sous `/packs/`. Absent = route inactive.
   */
  packsDir?: string;
  /** Adresse publique du site (retour de Steam). Défaut : https://lmu.cparfait.ovh. */
  publicUrl?: string;
  /**
   * Anciennes adresses du site, redirigées en 301 vers `publicUrl` (chemin et paramètres
   * conservés). Défaut : l'ancienne vitrine, fusionnée dans ce site le 2026-10-09.
   */
  redirectHosts?: string[];
  /** Réponses des lectures lourdes gardées en mémoire (défaut : 45 s). */
  cache?: CacheOptions;
  /** Vérification des connexions Steam (remplacée dans les tests). */
  steamVerify?: SteamVerifier;
  /** Lecture des avatars Steam (remplacée dans les tests). */
  steamAvatars?: AvatarFetcher;
  /** Lecture des notes de version sur GitHub (remplacée dans les tests). */
  releases?: ReleaseFetcher;
  /**
   * Connexion Steam obligatoire pour envoyer des sessions (défaut : oui). Désactivable
   * pour les tests et la pile locale (`REQUIRE_STEAM=0`), jamais en production.
   */
  requireSteam?: boolean;
  /** SteamID64 autorisés sur `/cris` (`ADMIN_STEAM_IDS`). Vide = pas de page d'administration. */
  adminSteamIds?: string[];
  /** Journal d'une ligne par requête (JSON). Par défaut : stdout. */
  log?: (line: Record<string, unknown>) => void;
}

type Env = { Variables: { install: Install } };

/**
 * IP du client (jamais stockée, sert au limiteur). Un seul en-tête de confiance :
 * `X-Real-IP`, que le reverse proxy ÉCRASE avec l'adresse réelle. `X-Forwarded-For`
 * est ignoré : le client peut y écrire ce qu'il veut, donc changer de « IP » à chaque
 * requête pour contourner un quota.
 */
function clientIp(c: Context): string {
  return c.req.header("x-real-ip")?.trim() || "direct";
}

const comboQuery = z.object({
  track: placeText(120),
  course: placeText(120),
  // Absent ou « all » = toutes les classes (classement général du circuit).
  class: text(32).optional(),
  // Une version (« 1.42 »), une liste (« 1.42,1.41 ») ou « all ».
  version: z
    .string()
    .regex(/^(all|latest|\d{1,2}\.\d{2}(,\d{1,2}\.\d{2}){0,19})$/)
    .optional(),
  aids: z.enum(["clean", "all"]).optional(),
  conditions: z.enum(["dry", "wet"]).optional(),
  car: text(120).optional(),
  session: z.enum(["race", "qualify", "practice"]).optional(),
  mode: z.enum(["online", "offline"]).optional(),
});

/** Données de course : le tracé (nom donné par le jeu en direct) et la classe suffisent. */
const raceQuery = z.object({
  course: placeText(120),
  class: text(32),
});

function parseCombo(c: Context): { key: ComboKey; f: Filters } | null {
  const q = comboQuery.safeParse(c.req.query());
  if (!q.success) return null;
  return {
    key: {
      track: q.data.track,
      course: q.data.course,
      carClass: q.data.class && q.data.class !== "all" ? q.data.class : undefined,
      version: q.data.version === "all" || q.data.version === "latest" ? q.data.version : q.data.version?.split(","),
    },
    f: {
      aids: q.data.aids ?? DEFAULT_FILTERS.aids,
      conditions: q.data.conditions ?? DEFAULT_FILTERS.conditions,
      car: q.data.car,
      session: q.data.session,
      mode: q.data.mode,
    },
  };
}

/** Vérifie `Content-Digest: sha-256=:<base64>:` contre le corps brut reçu. */
export function digestMatches(header: string | undefined, body: Uint8Array): boolean {
  const m = header && /sha-256=:([A-Za-z0-9+/]+={0,2}):/.exec(header);
  if (!m) return false;
  const actual = createHash("sha256").update(body).digest("base64");
  return actual === m[1];
}

export function createApp(db: Db, opts: AppOptions = {}) {
  const limits = { ...DEFAULT_LIMITS, ...opts.limits };
  const limiter = opts.limiter ?? new RateLimiter();
  const ingestOpts = opts.ingest ?? DEFAULT_INGEST;
  const log = opts.log ?? ((line) => console.log(JSON.stringify(line)));

  const cache = new ReadCache(db, opts.cache ?? DEFAULT_CACHE);
  /** Réponse JSON d'une lecture lourde ; `args` : paramètres validés, donc clé sans variante. */
  const cached = async (c: Context<Env>, name: string, args: unknown, load: () => Promise<unknown>) =>
    c.body(await cache.json(`${name}:${JSON.stringify(args)}`, load), 200, { "Content-Type": "application/json" });
  /** Version du jeu de référence (`gameversion.ts`) : elle parcourt toute la base. */
  const reference = async (): Promise<string> => JSON.parse(await cache.json("reference", () => gameReference(db)));

  const app = new Hono<Env>();
  const publicUrl = (opts.publicUrl ?? "https://lmu.cparfait.ovh").replace(/\/$/, "");
  const redirectHosts = new Set((opts.redirectHosts ?? ["lmustatsviewer.cparfait.ovh"]).map((h) => h.toLowerCase()));

  // Ancienne adresse de la vitrine : tout le site vit désormais à `publicUrl`. Les pages de
  // la vitrine y ont gardé leur chemin (/, /changelog.html) : la redirection le conserve.
  app.use("*", async (c, next) => {
    const host = (c.req.header("host") ?? "").split(":")[0].toLowerCase();
    if (!redirectHosts.has(host)) return next();
    const url = new URL(c.req.url);
    return c.redirect(`${publicUrl}${url.pathname}${url.search}`, 301);
  });

  // Drapeaux de pays et avatars : aussi affichés par l'app (autre origine). Déclaré AVANT
  // secureHeaders pour passer après lui au retour (il pose « same-origin » partout).
  app.use("*", async (c, next) => {
    await next();
    if (/^\/(cflags\/|api\/v1\/avatar\/)/.test(c.req.path)) c.res.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  });

  app.use(
    "*",
    secureHeaders({
      // Site : nos propres scripts (aucun script en ligne). Seules exceptions, pour la
      // vitrine : la mesure d'audience GoatCounter (sans cookie) et l'API GitHub (dernière
      // version, notes de version).
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://gc.zgo.at"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https://cparfait.goatcounter.com"],
        connectSrc: ["'self'", "https://api.github.com", "https://cparfait.goatcounter.com"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
      // Le site n'utilise aucun capteur ni API sensible du navigateur : tout est coupé.
      permissionsPolicy: {
        camera: [],
        microphone: [],
        geolocation: [],
        payment: [],
        usb: [],
        accelerometer: [],
        gyroscope: [],
        magnetometer: [],
        displayCapture: [],
      },
    }),
  );
  app.use("*", async (c, next) => {
    const t0 = performance.now();
    await next();
    log({ t: new Date().toISOString(), m: c.req.method, p: c.req.path, s: c.res.status, ms: Math.round(performance.now() - t0) });
  });

  const limit = (bucket: keyof Limits, keyOf: (c: Context<Env>) => string): MiddlewareHandler<Env> =>
    async (c, next) => {
      const retry = limiter.hit(`${bucket}:${keyOf(c)}`, limits[bucket]);
      if (retry != null) {
        c.header("Retry-After", String(retry));
        return c.json({ error: "rate_limited" }, 429);
      }
      await next();
    };

  const auth: MiddlewareHandler<Env> = async (c, next) => {
    const m = /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec(c.req.header("authorization") ?? "");
    const install = m ? await findInstallByToken(db, m[1], c.req.header("user-agent")) : null;
    if (!install) return c.json({ error: "unauthorized" }, 401);
    c.set("install", install);
    c.header("Cache-Control", "no-store");
    await next();
  };

  const publicRead: MiddlewareHandler<Env> = async (c, next) => {
    const retry = limiter.hit(`read:${clientIp(c)}`, limits.read);
    if (retry != null) {
      c.header("Retry-After", String(retry));
      return c.json({ error: "rate_limited" }, 429);
    }
    await next();
    c.header("Access-Control-Allow-Origin", "*");
    // Jamais de réponse périmée : après « Supprimer mes données », le classement doit
    // changer tout de suite (promesse faite au joueur). Le limiteur protège la charge.
    if (c.res.status === 200) c.header("Cache-Control", "no-cache");
  };

  const v1 = new Hono<Env>();

  v1.get("/health", async (c) => {
    await db.query("select 1");
    return c.json({ ok: true });
  });

  // Maintenance : `maintenance.json` posé par scripts/update.sh le temps d'une mise à
  // jour. Aucun accès base (répond même si Postgres est indisponible), jamais en cache.
  v1.get("/status", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("Access-Control-Allow-Origin", "*");
    if (!opts.stateDir) return c.json({ maintenance: null });
    try {
      const raw = JSON.parse(await readFile(join(opts.stateDir, "maintenance.json"), "utf8")) as Record<string, unknown>;
      const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);
      return c.json({ maintenance: { since: text(raw.since, 40), message: text(raw.message, 280) } });
    } catch {
      return c.json({ maintenance: null });
    }
  });

  // ── Écritures (authentifiées) ─────────────────────────────────────────────

  v1.post("/register", limit("register", clientIp), async (c) => {
    const created = await registerInstall(db);
    c.header("Cache-Control", "no-store");
    return c.json(created, 201);
  });

  // Questions que l'ingénieur n'a pas comprises, envoyées à la demande du pilote (D-132). Sans
  // compte : rien ne relie une phrase à un joueur, l'IP ne sert qu'au limiteur (en mémoire).
  v1.post(
    "/phrases",
    bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: "payload_too_large" }, 413) }),
    limit("phrasesPerIp", clientIp),
    async (c) => {
      const body = new Uint8Array(await c.req.arrayBuffer());
      if (!digestMatches(c.req.header("content-digest"), body)) return c.json({ error: "bad_digest" }, 400);
      let raw: unknown;
      try {
        raw = JSON.parse(new TextDecoder().decode(body));
      } catch {
        return c.json({ error: "invalid_json" }, 400);
      }
      const p = phrasesBatch.safeParse(raw);
      if (!p.success) return c.json({ error: "invalid" }, 400);
      await savePhrases(db, p.data);
      return c.body(null, 204);
    },
  );

  v1.post(
    "/sessions",
    bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.json({ error: "payload_too_large" }, 413) }),
    auth,
    limit("uploadPerInstall", (c) => c.get("install").id),
    limit("uploadPerIp", clientIp),
    async (c) => {
      const raw = new Uint8Array(await c.req.arrayBuffer());
      // Réception complète : l'empreinte doit correspondre au corps effectivement reçu.
      if (!digestMatches(c.req.header("content-digest"), raw)) {
        return c.json({ error: "integrity_mismatch" }, 400);
      }
      let body: unknown;
      try {
        body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
      } catch {
        return c.json({ error: "bad_json" }, 400);
      }
      const batch = SessionBatchSchema.safeParse(body);
      if (!batch.success) return c.json({ error: "bad_batch" }, 400);
      // Un compte Steam = une installation : ni doublon, ni données impossibles à effacer.
      if ((opts.requireSteam ?? true) && !c.get("install").steam_linked) {
        return c.json({ error: "steam_required" }, 403);
      }
      const result = await ingestSessions(db, c.get("install"), batch.data.sessions, ingestOpts);
      return c.json(result, 200);
    },
  );

  v1.get("/me", auth, limit("writePerInstall", (c) => c.get("install").id), async (c) =>
    c.json({ ...(await exportInstall(db, c.get("install"))), ...(await exportShared(db, c.get("install").id)) }),
  );

  v1.patch(
    "/me",
    bodyLimit({ maxSize: 4 * 1024 }),
    auth,
    limit("writePerInstall", (c) => c.get("install").id),
    async (c) => {
      const body = z
        .object({
          anonymous: z.boolean().optional(),
          // Pays du profil du jeu (« FR ») ; null = inconnu.
          nationality: z.string().regex(/^[A-Za-z]{2,3}$/).nullable().optional(),
          // Avatar Steam affiché (défaut) ou retiré ; false efface aussi le SteamID64.
          avatar: z.boolean().optional(),
          // Rival de la semaine (opt-in, désactivé par défaut).
          rival: z.boolean().optional(),
          // Passage en anonyme : change aussi de repère public. Sans lui, qui connaissait
          // « Nom, #58ac » reconnaissait « Pilote #58ac ». Absent des apps ≤ 1.2.1.
          rotate_tag: z.boolean().optional(),
        })
        .strict()
        .refine((b) => Object.keys(b).length > 0)
        .safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "bad_request" }, 400);
      const id = c.get("install").id;
      const { anonymous, nationality, avatar, rival, rotate_tag } = body.data;
      if (rival !== undefined) await db.query("update installs set rival_opt_in = $2 where id = $1", [id, rival]);
      // Déjà anonyme (renvoi après une coupure) : le repère tiré la première fois est gardé.
      if (anonymous && rotate_tag)
        await db.query("update installs set anonymous = true, tag = $2 where id = $1 and not anonymous", [id, await freeTag(db)]);
      else if (anonymous !== undefined) await db.query("update installs set anonymous = $2 where id = $1", [id, anonymous]);
      if (nationality !== undefined) await db.query("update installs set nationality = $2 where id = $1", [id, nationality?.toUpperCase() ?? null]);
      if (avatar === false)
        await db.query("update installs set avatar_off = true, steam_id = null, avatar = null, avatar_checked_at = null where id = $1", [id]);
      // Réactiver : le SteamID sera repris à la prochaine connexion Steam (mode « avatar »).
      if (avatar === true) await db.query("update installs set avatar_off = false where id = $1", [id]);
      cache.clear();
      const [me] = await db.query<{ tag: string; anonymous: boolean; avatar: boolean; avatar_ready: boolean; rival: boolean }>(
        "select tag, anonymous, not avatar_off as avatar, steam_id is not null as avatar_ready, rival_opt_in as rival from installs where id = $1",
        [id],
      );
      return c.json({ anonymous: me.anonymous, steam_linked: c.get("install").steam_linked, avatar: me.avatar, avatar_ready: me.avatar_ready, rival: me.rival, ...(rotate_tag ? { tag: me.tag } : {}) });
    },
  );

  // Présence : l'app s'annonce une fois par lancement, même sans session à envoyer. `auth`
  // note la visite et la version lue dans le User-Agent (colonne Version de l'administration).
  v1.post("/hello", auth, limit("writePerInstall", (c) => c.get("install").id), (c) => c.body(null, 204));

  // Rival de la semaine : duel en cours et bilan des semaines passées.
  v1.get("/rival", auth, limit("writePerInstall", (c) => c.get("install").id), async (c) =>
    c.json(await rivalStatus(db, c.get("install").id, (ingestOpts.today ?? (() => new Date().toISOString().slice(0, 10)))())),
  );

  v1.delete("/me", auth, async (c) => {
    await deleteInstall(db, c.get("install").id);
    cache.clear();
    return c.body(null, 204);
  });

  // ── Se connecter avec Steam (lier / retrouver son installation) ─────────────
  const steamGuard = new SteamGuard();
  const steamVerify = opts.steamVerify ?? verifyWithSteam;
  const steamAvatars = opts.steamAvatars ?? steamAvatarFetcher();

  v1.post("/steam/start", bodyLimit({ maxSize: 1024 }), limit("steam", clientIp), async (c) => {
    c.header("Cache-Control", "no-store");
    const body = z.object({ mode: z.enum(["link", "recover", "register", "avatar"]) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    let installId: string | null = null;
    if (body.data.mode === "link" || body.data.mode === "avatar") {
      // Lier / afficher l'avatar : seul le détenteur du jeton agit sur son installation.
      const m = /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec(c.req.header("authorization") ?? "");
      const install = m ? await findInstallByToken(db, m[1], c.req.header("user-agent")) : null;
      if (!install) return c.json({ error: "unauthorized" }, 401);
      installId = install.id;
    }
    const { state, login } = await startSteam(db, body.data.mode, installId, publicUrl);
    steamGuard.started(state, clientIp(c));
    return c.json(login);
  });

  v1.get("/steam/return", async (c) => {
    c.header("Cache-Control", "no-store");
    const { outcome, mode, confirmKey } = await finishSteam(db, c.req.query(), publicUrl, steamVerify, steamAvatars, steamGuard, clientIp(c));
    const page = steamReturnPage(outcome, mode, pickLang(c.req.header("accept-language")), confirmKey);
    return c.html(page, outcome === "ok" || outcome === "confirm" ? 200 : 400);
  });

  // Bouton de la page de confirmation (connexion lancée depuis une autre connexion Internet).
  v1.get("/steam/confirm", limit("steam", clientIp), async (c) => {
    c.header("Cache-Control", "no-store");
    const { outcome, mode } = await confirmSteam(db, c.req.query("key") ?? "", steamAvatars, steamGuard);
    return c.html(steamReturnPage(outcome, mode, pickLang(c.req.header("accept-language"))), outcome === "ok" ? 200 : 400);
  });

  v1.get("/steam/poll", publicRead, async (c) => {
    const id = z.string().min(20).max(64).safeParse(c.req.query("id"));
    if (!id.success) return c.json({ error: "bad_request" }, 400);
    const r = await pollSteam(db, id.data);
    c.header("Cache-Control", "no-store");
    return c.json(r);
  });

  // ── Page d'administration (lecture seule, compte Steam déclaré) ─────────────
  mountAdmin(v1, db, {
    ids: opts.adminSteamIds ?? [],
    publicUrl,
    verify: steamVerify,
    limitLogin: limit("steam", clientIp),
    limitRead: limit("read", clientIp),
  });

  // ── Lectures publiques (agrégats uniquement) ─────────────────────────────

  v1.get("/stats", publicRead, (c) => cached(c, "stats", null, () => globalStats(db)));

  v1.get("/combos", publicRead, async (c) => {
    const q = z
      .object({
        aids: z.enum(["clean", "all"]).optional(),
        conditions: z.enum(["dry", "wet"]).optional(),
        car: text(120).optional(),
        session: z.enum(["race", "qualify", "practice"]).optional(),
        mode: z.enum(["online", "offline"]).optional(),
        version: comboQuery.shape.version,
      })
      .safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    const { aids, conditions, version, ...rest } = q.data;
    const f = { aids: aids ?? "clean", conditions: conditions ?? "dry", ...rest } as const;
    return cached(c, "combos", [f, version ?? "all"], async () => {
      const ref = await reference();
      const [combos, versions] = await Promise.all([
        comboList(db, f, version === "all" || version === "latest" ? version : version?.split(","), ref),
        listVersions(db, f),
      ]);
      return { combos, versions };
    });
  });

  v1.get("/combos/detail", publicRead, async (c) => {
    const p = parseCombo(c);
    if (!p) return c.json({ error: "bad_request" }, 400);
    const d = await comboDetail(db, p.key, p.f, await reference());
    return d ? c.json(d) : c.json({ error: "not_found" }, 404);
  });

  // Données de course de la communauté (D-93) : perte au stand, conso et usure par voiture.
  v1.get("/combos/race", publicRead, async (c) => {
    const q = raceQuery.safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    return cached(c, "race", q.data, async () => raceFigures(db, { course: q.data.course, carClass: q.data.class }, await reference()));
  });

  v1.get("/combos/brakes", publicRead, async (c) => {
    const q = raceQuery.extend({ car: text(120).optional(), m: z.coerce.number().min(1000).max(30_000).optional() }).safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    return cached(c, "brakes", q.data, async () => brakeFigures(db, { course: q.data.course, carClass: q.data.class, car: q.data.car, lengthM: q.data.m }, await reference()));
  });

  v1.get("/combos/leaderboard", publicRead, async (c) => {
    const p = parseCombo(c);
    const page = z
      .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).max(100_000).default(0),
        name: z.string().trim().min(2).max(64).optional(),
        tag: z.string().regex(/^#[0-9a-f]{4}$/).optional(),
      })
      .safeParse({
        limit: c.req.query("limit"),
        offset: c.req.query("offset"),
        name: c.req.query("name") || undefined,
        tag: c.req.query("tag") || undefined,
      });
    if (!p || !page.success) return c.json({ error: "bad_request" }, 400);
    const lb = await leaderboard(db, p.key, p.f, page.data.limit, page.data.offset, page.data.name, page.data.tag, await reference());
    return lb ? c.json(lb) : c.json({ error: "not_found" }, 404);
  });

  // Comparaison de 1 à 4 pilotes (repères publics, séparés par des virgules).
  v1.get("/combos/compare", publicRead, async (c) => {
    const p = parseCombo(c);
    const tags = z.string().regex(/^#[0-9a-f]{4}(,#[0-9a-f]{4}){0,3}$/).safeParse(c.req.query("tags"));
    if (!p || !tags.success) return c.json({ error: "bad_request" }, 400);
    const cmp = await compare(db, p.key, p.f, [...new Set(tags.data.split(","))], await reference());
    return cmp ? c.json(cmp) : c.json({ error: "not_found" }, 404);
  });

  v1.get("/combos/position", publicRead, async (c) => {
    const p = parseCombo(c);
    const t = z.coerce.number().gt(20).lt(1200).safeParse(c.req.query("time"));
    if (!p || !t.success) return c.json({ error: "bad_request" }, 400);
    const pos = await position(db, p.key, p.f, t.data, await reference());
    return pos ? c.json(pos) : c.json({ error: "not_found" }, 404);
  });

  // ── Vues dérivées (paliers, voitures, patch, briefing) ───────────────────
  const viewFilters = z.object({
    aids: z.enum(["clean", "all"]).optional(),
    conditions: z.enum(["dry", "wet"]).optional(),
    mode: z.enum(["online", "offline"]).optional(),
    session: z.enum(["race", "qualify", "practice"]).optional(),
  });
  const filtersOf = (q: z.infer<typeof viewFilters>): Filters => ({
    aids: q.aids ?? DEFAULT_FILTERS.aids,
    conditions: q.conditions ?? DEFAULT_FILTERS.conditions,
    mode: q.mode,
    session: q.session,
  });

  v1.get("/tiers", publicRead, async (c) => {
    const q = viewFilters.safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    const f = filtersOf(q.data);
    return cached(c, "tiers", f, async () => ({ top_n: TIER_TOP_N, references: await tierReferences(db, f) }));
  });

  v1.get("/cars", publicRead, async (c) => {
    const q = viewFilters.extend({ class: text(32) }).safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    const f = filtersOf(q.data);
    return cached(c, "cars", [q.data.class, f], () => carIndex(db, q.data.class, f));
  });

  // Notes de version (page `/changelog.html`), relayées de GitHub avec un cache.
  const releases = releaseCache(opts.releases ?? fetchReleases);
  v1.get("/releases", publicRead, async (c) => {
    const list = await releases();
    return list ? c.json(list) : c.json({ error: "unavailable" }, 503);
  });

  v1.get("/patch", publicRead, async (c) => {
    const v = z.string().regex(/^\d{1,2}\.\d{2}$/);
    const q = viewFilters
      .extend({ class: text(32).optional(), from: v.optional(), to: v.optional() })
      .safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    const f = filtersOf(q.data);
    const { from, to, class: carClass } = q.data;
    return cached(c, "patch", [from, to, carClass, f], async () => patchEffect(db, { from, to, carClass }, f, await reference()));
  });

  // Briefing des adversaires : noms vus dans une séance (corps, pas d'adresse : ce sont
  // des noms de joueurs). Seuls les pilotes partagés sous leur nom sont renvoyés.
  v1.post("/briefing", bodyLimit({ maxSize: 8 * 1024 }), publicRead, async (c) => {
    const body = z
      .object({
        track: placeText(120),
        course: placeText(120),
        class: text(32).optional(),
        names: z.array(z.string().trim().min(1).max(64)).min(1).max(64),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const { track, course, names } = body.data;
    return c.json(await briefing(db, names, { track, course, carClass: body.data.class }));
  });

  v1.get("/drivers", publicRead, async (c) => {
    const q = text(64).refine((s) => s.length >= 2).safeParse(c.req.query("q"));
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    return c.json({ drivers: await searchDrivers(db, q.data) });
  });

  // Avatar Steam relayé (les visiteurs ne contactent jamais Steam) ; seulement ceux de la base.
  v1.get("/avatar/:hash", async (c) => {
    const retry = limiter.hit(`read:${clientIp(c)}`, limits.read);
    if (retry != null) {
      c.header("Retry-After", String(retry));
      return c.json({ error: "rate_limited" }, 429);
    }
    const img = await avatarImage(db, c.req.param("hash")).catch(() => null);
    if (!img) return c.json({ error: "not_found" }, 404);
    // L'empreinte change avec l'image : réponse immuable.
    c.header("Cache-Control", "public, max-age=604800, immutable");
    c.header("Content-Type", img.type);
    return c.body(img.body as Uint8Array<ArrayBuffer>);
  });

  v1.get("/drivers/profile", publicRead, async (c) => {
    const tag = z.string().regex(/^#[0-9a-f]{4}$/).safeParse(c.req.query("tag"));
    if (!tag.success) return c.json({ error: "bad_request" }, 400);
    const json = await cache.json(`profile:${tag.data}`, () => driverProfile(db, tag.data));
    return json === "null" ? c.json({ error: "not_found" }, 404) : c.body(json, 200, { "Content-Type": "application/json" });
  });

  // ── Partage des setups (opt-in) : tables de crans et setups publiés ─────────

  /** Corps JSON dont l'empreinte `Content-Digest` correspond (sinon réponse d'erreur). */
  const verifiedJson = async (c: Context<Env>): Promise<{ body: unknown } | Response> => {
    const raw = new Uint8Array(await c.req.arrayBuffer());
    if (!digestMatches(c.req.header("content-digest"), raw)) return c.json({ error: "integrity_mismatch" }, 400);
    try {
      return { body: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)) };
    } catch {
      return c.json({ error: "bad_json" }, 400);
    }
  };
  const steamRequired: MiddlewareHandler<Env> = async (c, next) => {
    if ((opts.requireSteam ?? true) && !c.get("install").steam_linked) return c.json({ error: "steam_required" }, 403);
    await next();
  };
  const idQuery = z.object({ id: z.coerce.number().int().positive(), download: z.enum(["0", "1"]).optional(), all: z.enum(["0", "1"]).optional() });

  v1.post(
    "/notches",
    bodyLimit({ maxSize: 128 * 1024, onError: (c) => c.json({ error: "payload_too_large" }, 413) }),
    auth,
    limit("writePerInstall", (c) => c.get("install").id),
    limit("writePerIp", clientIp),
    steamRequired,
    async (c) => {
      const got = await verifiedJson(c);
      if (got instanceof Response) return got;
      const report = NotchReportSchema.safeParse(got.body);
      if (!report.success) return c.json({ error: "bad_request" }, 400);
      return c.json({ stored: await reportNotches(db, c.get("install").id, report.data) });
    },
  );

  // Mesures en direct (D-93) : temps de voie, chauffe des pneus, énergie par tour.
  v1.post(
    "/measures",
    bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "payload_too_large" }, 413) }),
    auth,
    limit("writePerInstall", (c) => c.get("install").id),
    limit("writePerIp", clientIp),
    steamRequired,
    async (c) => {
      const got = await verifiedJson(c);
      if (got instanceof Response) return got;
      const p = MeasureBatchSchema.safeParse(got.body);
      if (!p.success) return c.json({ error: "bad_request" }, 400);
      return c.json({ stored: await saveMeasures(db, c.get("install").id, p.data.measures) });
    },
  );

  v1.get("/notches", publicRead, async (c) => {
    const car = text(101).refine((s) => s.length >= 3).safeParse(c.req.query("car"));
    if (!car.success) return c.json({ error: "bad_request" }, 400);
    const t = await notchConsensus(db, car.data);
    return t ? c.json(t) : c.json({ error: "not_found" }, 404);
  });

  v1.post(
    "/setups",
    bodyLimit({ maxSize: 96 * 1024, onError: (c) => c.json({ error: "payload_too_large" }, 413) }),
    auth,
    limit("writePerInstall", (c) => c.get("install").id),
    limit("writePerIp", clientIp),
    steamRequired,
    async (c) => {
      const got = await verifiedJson(c);
      if (got instanceof Response) return got;
      const p = PublishSchema.safeParse(got.body);
      if (!p.success) return c.json({ error: "bad_setup", detail: p.error.issues[0]?.message ?? null }, 400);
      // Publication d'essai (app de développement ou bêta) : jamais montrée au public.
      const r = await publishSetup(db, c.get("install"), p.data, isTestPublisher(c.req.header("user-agent")));
      return r === "quota" ? c.json({ error: "quota" }, 409) : c.json(r, 201);
    },
  );

  v1.get("/setups", publicRead, async (c) => {
    const q = ListQuery.safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    return c.json(await listSetups(db, q.data));
  });

  v1.get("/setups/facets", publicRead, async (c) => c.json(await setupFacets(db, c.req.query("tests") === "1")));

  // Fiche d'un setup : publique, mais le contenu `.svm` (et le compteur de téléchargements)
  // seulement pour une app identifiée (jeton d'installation) — le site renvoie vers l'app (D-70).
  v1.get("/setups/item", publicRead, async (c) => {
    const q = idQuery.safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    const m = /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec(c.req.header("authorization") ?? "");
    const app = m ? await findInstallByToken(db, m[1], c.req.header("user-agent")) : null;
    if (m && !app) return c.json({ error: "unauthorized" }, 401);
    const s = await getSetup(db, q.data.id, !!app && q.data.download === "1");
    if (!s) return c.json({ error: "not_found" }, 404);
    if (app) {
      c.header("Cache-Control", "no-store");
      return c.json(s);
    }
    const { svm: _svm, ...card } = s;
    return c.json(card);
  });

  v1.get("/setups/mine", auth, limit("writePerInstall", (c) => c.get("install").id), async (c) =>
    c.json(await mySetups(db, c.get("install").id)),
  );

  v1.delete("/setups/item", auth, limit("writePerInstall", (c) => c.get("install").id), async (c) => {
    const q = idQuery.safeParse(c.req.query());
    if (!q.success) return c.json({ error: "bad_request" }, 400);
    const n = await deleteSetup(db, c.get("install").id, q.data.id, q.data.all === "1");
    return n ? c.json({ deleted: n }) : c.json({ error: "not_found" }, 404);
  });

  app.route("/api/v1", v1);

  // Paquets de voix préparée : noms versionnés, jamais modifiés une fois publiés
  // (une nouvelle version = un nouveau nom) → cache long. L'app vérifie taille et SHA-256.
  if (opts.packsDir) {
    app.use(
      "/packs/*",
      async (c, next) => {
        await next();
        if (c.res.status === 200) c.header("Cache-Control", "public, max-age=604800, immutable");
      },
      serveStatic({ root: opts.packsDir, rewriteRequestPath: (p) => p.replace(/^\/packs/, "") }),
    );
  }

  // Site public (lot 3) : fichiers statiques servis par le même service.
  if (opts.siteDir) {
    const cache: MiddlewareHandler<Env> = async (c, next) => {
      await next();
      if (c.res.status === 200) c.header("Cache-Control", "public, max-age=3600");
    };
    if (opts.publicDir) {
      for (const p of ["/logos/*", "/flags/*", "/data/*"]) app.use(p, cache, serveStatic({ root: opts.publicDir }));
    }
    app.use("/assets/*", cache);
    app.use("/cflags/*", cache);
    // Référencement : robots.txt, sitemap des classements, liens canonique / hreflang.
    app.get("/robots.txt", (c) => c.text(robotsTxt(publicUrl)));
    // Sitemap : requête lourde, gardée dix minutes en mémoire et soumise au limiteur.
    let sitemap: { at: number; xml: Promise<string> } | null = null;
    app.get("/sitemap.xml", limit("read", clientIp), cache, async (c) => {
      if (!sitemap || Date.now() - sitemap.at > 600_000) {
        const xml = comboList(db, { aids: "clean", conditions: "dry" }, "all").then((combos) => sitemapXml(publicUrl, combos));
        const fresh = { at: Date.now(), xml };
        sitemap = fresh;
        // Un échec n'est jamais gardé.
        xml.catch(() => { if (sitemap === fresh) sitemap = null; });
      }
      return c.body(await sitemap.xml, 200, { "Content-Type": "application/xml; charset=utf-8" });
    });
    // Textes des titres : lus une fois dans les dictionnaires du site.
    let metaTexts: MetaTexts = {};
    try {
      metaTexts = readMetaTexts(
        readFileSync(join(opts.siteDir, "assets", "site.js"), "utf8"),
        readFileSync(join(opts.siteDir, "assets", "js", "i18n.js"), "utf8"),
      );
    } catch {
      /* site sans dictionnaire : titres laissés au JavaScript */
    }
    // Circuits non officiels : lus une fois, comme le site.
    let unofficial: string[] = [];
    try {
      if (opts.publicDir) unofficial = JSON.parse(readFileSync(join(opts.publicDir, "data", "circuits.json"), "utf8")).unofficial ?? [];
    } catch {
      /* catalogue absent : titres au nom du tracé */
    }
    app.use("/*", async (c, next) => {
      await next();
      if (c.req.method !== "GET" || c.res.status !== 200 || !isIndexedPage(c.req.path)) return;
      if (!(c.res.headers.get("content-type") ?? "").startsWith("text/html")) return;
      const search = new URL(c.req.url).searchParams;
      const links = seoHeadLinks(publicUrl, c.req.path, search);
      const headers = new Headers(c.res.headers);
      headers.delete("content-length");
      const meta = c.req.path === "/combo.html" ? comboMeta(metaTexts, search, unofficial) : pageMeta(metaTexts, c.req.path, search);
      const html = applyMeta(applyLang(injectHead(await c.res.text(), links), pageLang(search)), meta);
      // Remise à zéro d'abord : sinon Hono recopie les en-têtes d'origine (dont la longueur).
      c.res = undefined;
      c.res = new Response(html, { status: 200, headers });
    });
    // Pages HTML : toujours revalidées (une mise à jour du site est visible tout de suite).
    app.use("/*", async (c, next) => {
      await next();
      if ((c.res.headers.get("content-type") ?? "").startsWith("text/html")) c.header("Cache-Control", "no-cache");
    });
    // Administration : la page ne contient aucune donnée (elle les demande à l'API après
    // connexion). Absente sans administrateur déclaré, jamais indexée.
    const adminPage = serveStatic<Env>({ root: opts.siteDir, path: "cris.html" });
    const admin: MiddlewareHandler<Env> = async (c, next) => {
      if (!opts.adminSteamIds?.length) return c.notFound();
      c.header("X-Robots-Tag", "noindex, nofollow");
      return adminPage(c, next);
    };
    app.get("/cris", admin);
    app.get("/cris.html", admin);
    app.use("/*", serveStatic({ root: opts.siteDir }));
  }

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((err, c) => {
    log({ t: new Date().toISOString(), m: c.req.method, p: c.req.path, error: err.message });
    return c.json({ error: "internal" }, 500);
  });

  return app;
}
