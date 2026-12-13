// Banc de rejeu : rejoue une séance enregistrée (Config › Maintenance › Banc de
// rejeu) dans les détecteurs de l'ingénieur, sans le jeu.
// Usage : npm run replay -- <seance.jsonl> [langue] [--sans-annonces]

import { build } from "esbuild";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, ".replay-bench.cjs");
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith("--"));
const [file, lang] = args.filter((a) => !a.startsWith("--"));
if (!file) {
  console.error("Usage : npm run replay -- <seance.jsonl> [langue] [--sans-annonces]");
  process.exit(2);
}

await build({
  entryPoints: [resolve(root, "src/lib/replay/cli.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: out,
  logLevel: "warning",
  tsconfig: resolve(root, "tsconfig.json"),
  // Les questions passent dans `askEngineer` (toute l'app) : constante injectée par Vite.
  define: { __APP_VERSION__: JSON.stringify("0.0.0-replay") },
});

let code = 0;
try {
  execFileSync("node", [out, resolve(file), ...(lang ? [lang] : []), ...flags], { stdio: "inherit" });
} catch (e) {
  code = e.status ?? 1;
} finally {
  rmSync(out, { force: true });
}
process.exit(code);
