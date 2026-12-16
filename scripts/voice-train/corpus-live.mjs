// Corpus d'entraînement d'une langue sans paquet de phrases (russe, polonais, néerlandais, D-85), tiré des
// phrases de l'ingénieur (`live.*`) : variables remplies par des valeurs plausibles, nombres
// écrits en lettres par le code de l'app (mêmes accords qu'à l'usage), puis les nombres seuls.
//
//   node scripts/voice-train/corpus-live.mjs ru pl nl      écrit scripts/voice-train/corpus/<langue>.txt
//
// À refaire seulement si une nouvelle langue arrive : changer une phrase la fait repayer.
import { build } from "esbuild";
import { rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

/** Caractères visés pour les phrases (les corpus existants font 36 000 à 43 000 en tout). */
const BUDGET = 36000;
const tmp = join("scripts", "voice-train", ".corpus-live.mjs");
await build({
  stdin: {
    contents: `import ru from "@/i18n/ru"; import pl from "@/i18n/pl"; import nl from "@/i18n/nl";
      export const dicts = { ru, pl, nl };
      export { normalizeForTts } from "@/lib/voice"; export { words99 } from "@/lib/cloudVoiceSegments";`,
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true, platform: "node", format: "esm", outfile: tmp, logLevel: "error", tsconfig: "tsconfig.json",
  loader: { ".ogg": "empty", ".mp3": "empty", ".png": "empty" },
  define: { __APP_VERSION__: '"0"', "import.meta.env": '{"DEV":false}' },
});
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { dicts, normalizeForTts, words99 } = await import(pathToFileURL(tmp).href).finally(() => rmSync(tmp, { force: true }));

/** Noms en cyrillique pour le russe : la voix de départ ne lit que cet alphabet. */
const NAMES = {
  ru: ["Мартин", "Росси", "Вебер", "Гарсия", "Дюбуа", "Силва"],
  pl: ["Martin", "Rossi", "Weber", "García", "Dubois", "Silva"],
  nl: ["Martin", "Rossi", "Weber", "García", "Dubois", "De Vries"],
};
/** Textes d'écran de la page Live (installation du plugin…), jamais dits. */
const SCREEN = /dll|plug|wtyczk|плагин|json|\bapi\b|rf ?(?:actor|2)|\besc\b|volledig scherm|geïnstalleerd|installeren|\bmap (?:openen|niet)|start een offline|^klik op|minisectoren te|de radio kiest|[()«»„”]|:$/i;
const COUNTS = [2, 3, 5, 7, 12, 4, 1, 22, 8, 15, 6, 31, 9, 18];
const DEC = ["0.4", "1.2", "0.8", "2.5", "3.1", "0.6", "1.7"];
let turn = 0;
const next = (a) => a[turn++ % a.length];
/** Valeur d'une variable ; inconnue → la phrase est laissée de côté. */
function value(v, lang) {
  if (v === "name" || v === "driver" || v === "car" || v === "ahead" || v === "behind") return next(NAMES[lang]);
  if (v === "gap" || v === "loss" || v === "gain" || v === "f") return next(DEC);
  if (v === "pct") return String(next([50, 80, 25, 60, 90, 35]));
  if (v === "cls") return next(lang === "ru" ? ["гиперкар", "GT3", "LMP2"] : ["Hypercar", "GT3", "LMP2"]);
  if (/^(n|count|laps|lap|p|pos|no|corner|stops|min|max|total|left|sector|c)$/.test(v)) return String(next(COUNTS));
  if (v === "temp" || v === "air") return String(next([24, 31, 18, 42]));
  return null;
}

for (const lang of process.argv.slice(2)) {
  turn = 0;
  const live = dicts[lang].live;
  const word = (s) =>
    s.replace(/\d+/g, (d) => {
      const n = Number(d);
      return n < 100 ? words99(n, lang, "plain") : d;
    });
  const seen = new Set();
  const byRank = [[], [], []];
  for (const [key, text] of Object.entries(live)) {
    if (typeof text !== "string" || /^(vmCat|vmWhen|rr)/.test(key)) continue;
    text.split("|").slice(0, 3).forEach((raw, rank) => {
      let missing = false;
      const filled = raw.trim().replace(/\{\{(\w+)\}\}/g, (_m, v) => value(v, lang) ?? ((missing = true), ""));
      if (missing || filled.length < 4 || filled.length > 140 || /[<>_/]/.test(filled) || SCREEN.test(filled)) return;
      // Russe : pas de mot en lettres latines (hors sigles épelés par `normalizeForTts`).
      if (lang === "ru" && /[A-Za-z]/.test(normalizeForTts(filled, lang))) return;
      byRank[rank].push(word(normalizeForTts(filled, lang)));
    });
  }
  // Une variante de chaque phrase d'abord, les autres tant qu'il reste de la place.
  const out = [];
  let chars = 0;
  for (const list of byRank)
    for (const s of list) {
      if (chars >= BUDGET || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
      chars += s.length;
    }
  const numbers = [];
  for (let n = 0; n < 100; n++) numbers.push(words99(n, lang, "plain"));
  for (let i = 0; i < 10; i++) for (const j of [1, 3, 5, 7, 9]) numbers.push(word(normalizeForTts(`${i}.${j}`, lang)));
  for (const s of numbers) if (!seen.has(s)) out.push(s), seen.add(s);
  const file = join("scripts", "voice-train", "corpus", `${lang}.txt`);
  writeFileSync(file, out.join("\n") + "\n");
  console.log(`${file} : ${out.length} phrases, ${out.join("").length} caractères, ${out.filter((s) => /\d/.test(s)).length} avec des chiffres`);
}
