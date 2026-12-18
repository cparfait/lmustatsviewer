// Génère les notes de release GitHub d'une version à partir de
// `src/lib/changelog.ts`, dans 6 langues.
//
// Format (D-89), le même que l'app : un titre par langue (« ## 🇫🇷 Français »…),
// la phrase d'intro, puis un bloc par thème ; les langues sont séparées par « --- ». La page « Notes de version » de la vitrine
// repère ces titres et n'affiche que la langue du visiteur (repli anglais).
//
//   node scripts/release-notes.mjs            → version en développement (sinon la dernière)
//   node scripts/release-notes.mjs 1.0.9      → version donnée
//   node scripts/release-notes.mjs 1.0.9 --out notes.md

import { build } from "esbuild";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Charge un module TS du projet (sans dépendance) et renvoie ses exports. */
async function load(rel) {
  const res = await build({
    entryPoints: [resolve(root, rel)],
    alias: { "@": resolve(root, "src") },
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    define: { __APP_VERSION__: '"0.0.0"' },
  });
  const code = res.outputFiles[0].text;
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}

const LANGS = [
  { code: "fr", title: "🇫🇷 Français" },
  { code: "en", title: "🇬🇧 English" },
  { code: "es", title: "🇪🇸 Español" },
  { code: "de", title: "🇩🇪 Deutsch" },
  { code: "it", title: "🇮🇹 Italiano" },
  { code: "pt", title: "🇧🇷 Português" },
];

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const outFile = outIdx !== -1 ? args[outIdx + 1] : null;
const wanted = args.find((a, i) => !a.startsWith("--") && i !== outIdx + 1);

const { CHANGELOG, pickLang, normalizeItem } = await load("src/lib/changelog.ts");
const { KIND_ORDER, groupByTheme, leadSep, splitLead } = await load("src/lib/changelogView.ts");
const entry = wanted
  ? CHANGELOG.find((e) => e.version === wanted.replace(/^v/, ""))
  : CHANGELOG.find((e) => e.dev) ?? CHANGELOG[0];
if (!entry) {
  console.error(`Version introuvable dans changelog.ts : ${wanted}`);
  process.exit(1);
}

const blocks = [];
for (const { code, title } of LANGS) {
  const labels = (await load(`src/i18n/${code}.ts`)).default.changelog;
  const lines = [`## ${title}`, ""];
  if (entry.intro) lines.push(pickLang(entry.intro, code), "");
  for (const { theme, items } of groupByTheme(entry)) {
    lines.push(`### ${labels[`theme_${theme}`]}`, "");
    for (const kind of KIND_ORDER) {
      for (const x of items.filter((i) => i.kind === kind)) {
        const t = pickLang(normalizeItem(x.item).text, code);
        const { lead, rest } = splitLead(t);
        lines.push(lead && rest ? `- **${lead}**${leadSep(code)}${rest}` : `- ${t}`);
      }
    }
    lines.push("");
  }
  blocks.push(lines.join("\n").trimEnd());
}

// Lien des classements, après un dernier « --- » et sans phrase dans une langue :
// la page « Notes de version » du site l'affiche alors dans toutes les langues.
const LEADERBOARDS_FOOTER = "🏆 **LMU Leaderboards** : https://lmu.cparfait.ovh/classements.html";
const md = [...blocks, LEADERBOARDS_FOOTER].join("\n\n---\n\n") + "\n";
if (outFile) {
  writeFileSync(resolve(process.cwd(), outFile), md, "utf8");
  console.error(`Notes ${entry.version} écrites dans ${outFile}`);
} else {
  process.stdout.write(md);
}
