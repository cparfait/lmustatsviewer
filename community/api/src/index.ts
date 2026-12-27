/**
 * Point d'entrée du service : connexion Postgres, migrations, serveur HTTP.
 */
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import pg from "pg";
import { parseAdminIds } from "./adminweb.js";
import { createApp } from "./app.js";
import { refreshAvatars, steamAvatarFetcher } from "./avatar.js";
import { pgDb } from "./db.js";
import { migrate } from "./migrations.js";

const DATABASE_URL = process.env.DATABASE_URL;
const PORT = Number(process.env.PORT ?? 3000);

if (!DATABASE_URL) {
  console.error("DATABASE_URL manquant");
  process.exit(1);
}

// `statement_timeout` : une lecture publique trop longue rend sa connexion (les lectures les
// plus lourdes prennent 1 à 2 s). Les migrations lèvent cette limite (`migrate`).
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 5, idleTimeoutMillis: 30_000, statement_timeout: 20_000 });
// Postgres redémarre (mise à jour) : une connexion inactive coupée est remplacée, sans
// quoi l'erreur non interceptée arrêterait tout le service.
pool.on("error", (e) => console.log(JSON.stringify({ t: new Date().toISOString(), pool: e.message })));
const db = pgDb(pool);

// Postgres peut démarrer après nous (redémarrage du VPS) : on attend qu'il réponde.
for (let attempt = 1; ; attempt++) {
  try {
    await db.query("select 1");
    break;
  } catch (e) {
    if (attempt >= 30) throw e;
    await new Promise((r) => setTimeout(r, 2000));
  }
}

const applied = await migrate(db);
if (applied.length) console.log(JSON.stringify({ t: new Date().toISOString(), migrations: applied }));

// Site public : en Docker via SITE_DIR / APP_PUBLIC_DIR ; en dev, relatif au dossier api/.
const siteDir = process.env.SITE_DIR ?? resolve(process.cwd(), "../site");
const publicDir = process.env.APP_PUBLIC_DIR ?? resolve(process.cwd(), "../../public");

// Dossier d'état (bandeau de maintenance), monté en lecture seule par le compose.
const stateDir = process.env.STATE_DIR;

// Paquets de voix préparée de l'app, montés en lecture seule (servis sous /packs/).
const packsDir = process.env.PACKS_DIR;

// Adresse publique (retour de « Se connecter avec Steam »).
const publicUrl = process.env.PUBLIC_URL;
// Connexion Steam obligatoire pour envoyer (défaut). `REQUIRE_STEAM=0` : pile locale de test.
const requireSteam = process.env.REQUIRE_STEAM !== "0";

// Page `/cris` : SteamID64 autorisés, séparés par des virgules (vide = pas de page).
const adminSteamIds = parseAdminIds(process.env.ADMIN_STEAM_IDS);

// Avatars Steam (pilotes qui l'ont demandé) : rafraîchis au plus une fois par jour.
const avatars = steamAvatarFetcher();
const tick = () => refreshAvatars(db, avatars).catch((e) => console.log(JSON.stringify({ t: new Date().toISOString(), avatars: String(e) })));
setInterval(tick, 3_600_000).unref();
setTimeout(tick, 60_000).unref();

// Anciennes adresses redirigées vers PUBLIC_URL (défaut : l'ancienne vitrine).
const redirectHosts = process.env.REDIRECT_HOSTS?.split(",").map((h) => h.trim()).filter(Boolean);

const server = serve({ fetch: createApp(db, { siteDir, publicDir, stateDir, packsDir, publicUrl, redirectHosts, requireSteam, adminSteamIds, steamAvatars: avatars }).fetch, port: PORT, hostname: "0.0.0.0" }, (info) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), listening: info.port })),
);

const shutdown = () => {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
