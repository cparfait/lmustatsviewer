// Runner des tests du coach par virage (COACH-LIVE-SPEC.md §14).
// Bundle l'entrée `testkit/run.ts` avec esbuild (résout l'alias `@/` via tsconfig)
// puis l'exécute sous node. Aucun framework de test — assertions maison.

import { build } from "esbuild";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entry = resolve(root, "src/lib/coach/testkit/run.ts");
// Un fichier par lancement : deux suites peuvent tourner en même temps.
const out = resolve(root, `.coach-tests-${process.pid}.cjs`);

await build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: out,
  logLevel: "warning",
  // esbuild lit `compilerOptions.paths` du tsconfig → l'alias `@/*` est résolu.
  tsconfig: resolve(root, "tsconfig.json"),
  // Constante injectée par Vite (`vite.config.ts`) : le journal des versions la lit.
  define: { "import.meta.env": '{"DEV":false}', __APP_VERSION__: JSON.stringify("0.0.0-test") },
});

let code = 0;
try {
  execFileSync("node", [out], { stdio: "inherit" });
} catch (e) {
  code = e.status ?? 1;
} finally {
  rmSync(out, { force: true });
  // Feuille de style extraite par esbuild à côté du bundle.
  rmSync(out.replace(/\.cjs$/, ".css"), { force: true });
}
process.exit(code);
