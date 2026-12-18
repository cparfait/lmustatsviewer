// Paquet de voix préparée (PLAN-VOIX-PREPAREE.md, lot A).
// Bundle `entry.ts` avec esbuild (alias `@/` via tsconfig) puis l'exécute sous node.
//
//   node scripts/voice-pack/build.mjs --langs fr                 rapport + reprise du cache local
//   node scripts/voice-pack/build.mjs --langs fr --generate      devis des phrases manquantes
//   node scripts/voice-pack/build.mjs --langs fr --generate --yes  génère (CARTESIA_API_KEY requise)
//
//   node scripts/voice-pack/build.mjs --langs fr --zip            archive à publier (+ ligne pour assets.rs)
//   node scripts/voice-pack/build.mjs --langs fr,en --onboarding  voix de l'assistant (public/voice/onboarding)
//   node scripts/voice-pack/build.mjs --langs fr,en --onboarding --out voice-pack/v5  réutilise les pistes du pack v5
//
//   node scripts/voice-pack/build.mjs --langs fr --onboarding --piper --only shareInvite  piste faite sur ce PC avec notre voix Derek (sans clé)
//
//   node scripts/voice-pack/build.mjs --langs fr --texts          + texts-fr.tsv (jeu de données, scripts/voice-train)
//
// Options : --out <dossier> (défaut voice-pack/), --cache <dossier tts_cloud de l'app>, --version <N>.

import { build } from "esbuild";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = resolve(root, ".voice-pack.cjs");

await build({
  entryPoints: [resolve(root, "scripts/voice-pack/entry.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: out,
  logLevel: "warning",
  tsconfig: resolve(root, "tsconfig.json"),
  define: { __APP_VERSION__: JSON.stringify("0.0.0-pack") },
});

let code = 0;
try {
  execFileSync("node", [out, ...process.argv.slice(2)], { stdio: "inherit", cwd: root });
} catch (e) {
  code = e.status ?? 1;
} finally {
  rmSync(out, { force: true });
}
process.exit(code);
