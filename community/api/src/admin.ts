/**
 * Commandes d'administration / modération, à lancer dans le conteneur :
 *   docker compose exec api node dist/api/src/admin.js <commande> [argument]
 */
import pg from "pg";
import { bumpCacheEpoch } from "./cache.js";
import { pgDb } from "./db.js";
import { purgeDemo, seedDemo } from "./demo.js";
import { deleteInstall } from "./ingest.js";
import { topPhrases } from "./phrases.js";
import { steamHashOf } from "./steam.js";
import { appVersions, globalStats } from "./stats.js";

const HELP = `Commandes :
  stats                     chiffres globaux
  versions                  version de l'app de chaque joueur du classement
  phrases                   questions non comprises envoyées par les joueurs, les plus fréquentes d'abord
  delete-phrase <id>        efface une de ces questions (nom ou propos déplacé)
  homonyms                  installations signalées comme homonymes
  hide-install <id>         masque une installation (bannissement silencieux)
  unhide-install <id>       annule le masquage
  hide-session <session_key>   masque une session
  delete-install <id>       efface une installation et toutes ses sessions
  delete-tag <#xxxx>        idem, par le repère affiché (le joueur le lit dans l'app)
  find-steam <steamid64>    installation liée à ce compte Steam (demande d'un joueur)
  delete-steam <steamid64>  efface l'installation liée à ce compte Steam
  unban-steam <steamid64>   lève le bannissement d'un compte qui a supprimé ses données
                            (effacer une installation masquée garde le bannissement)
  seed-demo [pilotes]       crée des pilotes de DÉMONSTRATION (défaut 900), marqués pour le ménage
  purge-demo                compte les données de démonstration (rien n'est effacé)
  purge-demo --yes          efface toutes les données de démonstration (et elles seules)`;

const [cmd, arg] = process.argv.slice(2);
if (!cmd || cmd === "help") {
  console.log(HELP);
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const db = pgDb(pool);

async function run(): Promise<unknown> {
  const need = () => {
    if (!arg) throw new Error("argument manquant");
    return arg;
  };
  switch (cmd) {
    case "stats":
      return globalStats(db);
    case "versions":
      return appVersions(db);
    case "phrases":
      return topPhrases(db, 1000);
    case "delete-phrase":
      return db.query("delete from missed_phrases where id = $1 returning id::int as id", [need()]);
    case "homonyms":
      return db.query(
        "select id, tag, display_name, created_at from installs where homonym order by created_at",
      );
    case "hide-install":
      return db.query("update installs set hidden = true where id = $1 returning id", [need()]);
    case "unhide-install":
      return db.query("update installs set hidden = false where id = $1 returning id", [need()]);
    case "hide-session":
      return db.query("update sessions set status = 'hidden' where session_key = $1 returning id", [need()]);
    case "delete-install": {
      const id = need();
      await deleteInstall(db, id);
      return { deleted: id };
    }
    case "find-steam":
      return db.query(
        `select id, tag, display_name, anonymous, created_at,
                (select count(*)::int from sessions s where s.install_id = i.id) as sessions
         from installs i where steam_hash = $1`,
        [await steamHashOf(db, need())],
      );
    case "delete-steam": {
      const rows = await db.query<{ id: string; tag: string }>("select id, tag from installs where steam_hash = $1", [await steamHashOf(db, need())]);
      for (const r of rows) await deleteInstall(db, r.id);
      return { deleted: rows.map((r) => r.tag) };
    }
    case "unban-steam":
      return { unbanned: (await db.query("delete from bans where steam_hash = $1 returning 1", [await steamHashOf(db, need())])).length };
    case "delete-tag": {
      const rows = await db.query<{ id: string; tag: string }>("select id, tag from installs where tag = $1", [need()]);
      for (const r of rows) await deleteInstall(db, r.id);
      return { deleted: rows.map((r) => r.tag) };
    }
    case "seed-demo":
      return seedDemo(db, arg ? Math.min(3000, Math.max(20, Number(arg))) : 900);
    case "purge-demo":
      return purgeDemo(db, arg === "--yes");
    default:
      throw new Error(`commande inconnue : ${cmd}\n${HELP}`);
  }
}

try {
  const out = await run();
  // Le serveur (autre processus) vide ses réponses gardées en mémoire dans les 2 secondes.
  if (/^(hide|unhide|delete|seed|purge)-/.test(cmd)) await bumpCacheEpoch(db);
  console.log(JSON.stringify(out, null, 2));
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
