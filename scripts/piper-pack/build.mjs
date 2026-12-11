// Paquet de phrases Piper pré-générées (docs/decisions/D-50, docs/specs/PAQUET-PIPER-2026-12.md).
// Bundle `entry.ts` avec esbuild (alias `@/` via tsconfig) puis l'exécute sous node.
//
//   node scripts/piper-pack/build.mjs --langs fr              génère ce qui manque (Piper local + ffmpeg)
//   node scripts/piper-pack/build.mjs --langs fr,en,es,de,it --zip --version 1
//                                                             archives à publier (+ lignes pour assets.rs)
//
// Options : --out <dossier> (défaut piper-pack/), --voices <dossier des .onnx>,
// --piper <piper.exe>, --cache <tts_piper de l'app> (reprise des WAV déjà faits).

import { build } from "esbuild";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = resolve(root, ".piper-pack.cjs");

await build({
  entryPoints: [resolve(root, "scripts/piper-pack/entry.ts")],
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
