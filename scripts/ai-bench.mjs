// Questions de référence du coach vocal, posées à un vrai modèle (audit 2026-12-22, A-11).
// À lancer avant chaque version sur les principaux modèles. Appels facturés par le fournisseur
// (51 questions courtes, 17 par langue).
// Usage : AI_BENCH_KEY=… npm run ai:bench -- <fournisseur> <modèle> [fr|en|es]
//         npm run ai:bench -- free [google groq…]   (offres gratuites, clés demandées en saisie masquée)
//         npm run ai:bench -- limits [groq cohere…]   (quotas gratuits et tokens par demande)
//         npm run ai:bench -- long   (Groq : longue analyse, suite et relais entre modèles)
//         npm run ai:bench -- paid   (IA payantes avant une sortie : prix, modèles retirés ou nouveaux, sans clé)

import { build } from "esbuild";
import { rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, `.ai-bench-${process.pid}.cjs`);

await build({
  entryPoints: [resolve(root, "src/lib/ai/bench/cli.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: out,
  logLevel: "warning",
  tsconfig: resolve(root, "tsconfig.json"),
  define: { "import.meta.env": '{"DEV":false}', __APP_VERSION__: JSON.stringify("0.0.0-bench") },
});

let code = 1;
try {
  code = spawnSync("node", [out, ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(out, { force: true });
  rmSync(out.replace(/\.cjs$/, ".css"), { force: true });
}
process.exit(code);
