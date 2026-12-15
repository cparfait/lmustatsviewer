// Recherche de régressions par rapport à une version précédente (lecture seule sur le dépôt).
//   npm run test:regressions            → compare avec le dernier commit (HEAD)
//   npm run test:regressions -- <ref>   → compare avec un autre commit
//
// 1. Aiguillage des questions : chaque locution du routeur et chaque phrase des tests est
//    posée à l'ancien et au nouveau routeur, dans les six langues. Une question qui avait
//    une réponse et en reçoit une autre (ou plus aucune) est listée.
// 2. Anciens tests sur le code actuel : un échec est soit une régression, soit un
//    changement voulu — à justifier dans le journal.
//
// Sortie 1 si quelque chose a changé : à relire, pas forcément à corriger.

import { build } from "esbuild";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ref = process.argv[2] ?? "HEAD";
const LANGS = ["fr", "en", "es", "de", "it", "pt"];
const SUITES = "src/lib/coach/testkit";
const tmp = mkdtempSync(join(tmpdir(), "lmu-regressions-"));
const old = join(tmp, "old");
const common = {
  bundle: true,
  platform: "node",
  logLevel: "error",
  nodePaths: [join(root, "node_modules")],
  define: { __APP_VERSION__: JSON.stringify("0.0.0-test") },
};

async function router(dir, name) {
  const out = join(tmp, `${name}.mjs`);
  await build({
    ...common,
    stdin: { contents: `export { route } from "@/lib/engineer/router";`, resolveDir: dir, loader: "ts" },
    format: "esm",
    outfile: out,
    tsconfig: join(dir, "tsconfig.json"),
  });
  return (await import(pathToFileURL(out).href)).route;
}

function phrases(dir) {
  const set = new Set();
  const src = readFileSync(join(dir, "src/lib/engineer/router.ts"), "utf8");
  for (const b of src.matchAll(/(?:idioms|exact): \[([^\]]*)\]/g)) for (const p of b[1].matchAll(/"([^"]+)"/g)) set.add(p[1]);
  const suites = join(dir, SUITES, "suites");
  for (const f of readdirSync(suites))
    for (const m of readFileSync(join(suites, f), "utf8").matchAll(/"([^"\n]{4,90})"/g)) if (/\p{L} \p{L}/u.test(m[1])) set.add(m[1]);
  return set;
}

let code = 0;
try {
  mkdirSync(old);
  const tar = join(tmp, "old.tar");
  execFileSync("git", ["archive", "--format=tar", "-o", tar, ref], { cwd: root });
  execFileSync("tar", ["-xf", "old.tar", "-C", "old"], { cwd: tmp });

  // 1. Aiguillage des questions.
  const before = await router(old, "before");
  const now = await router(root, "now");
  // Phrases de l'ancienne version seulement : les nouvelles n'avaient rien à perdre.
  const list = phrases(old);
  const lost = new Map();
  let gained = 0;
  for (const l of LANGS)
    for (const p of list) {
      const a = before(p, l).intent;
      const b = now(p, l).intent;
      if (a === b) continue;
      if (a == null) gained++;
      else lost.set(`« ${p} » : ${a} → ${b ?? "rien"}`, [...(lost.get(`« ${p} » : ${a} → ${b ?? "rien"}`) ?? []), l]);
    }
  console.log(`Questions (${ref}) : ${list.size * LANGS.length} essais, ${lost.size} réponse(s) changée(s), ${gained} question(s) nouvellement comprise(s).`);
  for (const [k, l] of lost) console.log(`  ! [${l.join(" ")}] ${k}`);
  if (lost.size) code = 1;

  // 2. Anciens tests, code actuel : l'arbre de `ref` reçoit le code d'aujourd'hui, sauf les tests.
  const keep = join(tmp, "testkit");
  cpSync(join(old, SUITES), keep, { recursive: true });
  for (const d of ["src", "docs", "scripts"]) {
    if (!existsSync(join(root, d))) continue;
    rmSync(join(old, d), { recursive: true, force: true });
    cpSync(join(root, d), join(old, d), { recursive: true, filter: (s) => !/[\\/]docs[\\/]prive([\\/]|$)/.test(s) });
  }
  rmSync(join(old, SUITES), { recursive: true, force: true });
  cpSync(keep, join(old, SUITES), { recursive: true });
  const out = join(old, ".coach-tests.cjs");
  // Suite qui importe un module ou un nom retiré depuis : écartée et signalée, les autres passent.
  const runFile = join(old, SUITES, "run.ts");
  for (;;) {
    try {
      await build({ ...common, logLevel: "silent", entryPoints: [runFile], format: "cjs", outfile: out, tsconfig: join(old, "tsconfig.json") });
      break;
    } catch (e) {
      const broken = new Map();
      for (const x of e.errors ?? []) {
        const s = /suites[\\/]([\w.-]+)\.ts$/.exec(x.location?.file ?? "")?.[1];
        if (s) broken.set(s, x.text);
      }
      if (!broken.size) throw e;
      let run = readFileSync(runFile, "utf8");
      for (const [s, why] of broken) {
        console.log(`  ~ ancienne suite non exécutable, à relire : ${s} (${why})`);
        const name = new RegExp(`import \\{ run as (\\w+) \\} from "\\./suites/${s.replaceAll(".", "\\.")}";`).exec(run);
        if (!name) throw e;
        run = run.replace(name[0], `const ${name[1]} = () => {};`);
      }
      writeFileSync(runFile, run);
    }
  }
  const r = spawnSync("node", [out], { cwd: old, encoding: "utf8", maxBuffer: 1 << 28 });
  const lines = `${r.stdout}\n${r.stderr}`.split("\n");
  const fails = lines.filter((x) => x.includes("✗"));
  console.log(`Anciens tests (${ref}) sur le code actuel : ${lines.find((x) => /\d+ passed/.test(x))?.trim() ?? "non terminés"}.`);
  for (const f of fails) console.log(`  ${f.trim().slice(0, 400)}`);
  if (!lines.some((x) => /\d+ passed/.test(x))) console.log(lines.slice(-25).join("\n"));
  if (r.status !== 0) code = 1;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
