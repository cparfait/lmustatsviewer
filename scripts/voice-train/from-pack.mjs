// Voix locale entraînée (D-52) — jeu de données tiré d'un paquet Derek déjà généré.
//
// Le paquet (`voice-pack/<langue>/<empreinte>.audio`, MP3 44,1 kHz) ne porte pas ses
// textes : on les obtient d'abord avec
//   node scripts/voice-pack/build.mjs --langs fr --texts     → voice-pack/texts-fr.tsv
// puis
//   node scripts/voice-train/from-pack.mjs --lang fr
// convertit chaque phrase en WAV 22 050 Hz mono (ffmpeg requis) au format de generate.mjs :
//   voice-train/fr/wavs/<empreinte>.wav + metadata.csv
//
// Options : --pack <dossier> (défaut voice-pack), --out <dossier> (défaut voice-train/<lang>),
//           --min-chars <N> (défaut 2 : écarte les morceaux d'une lettre).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const argv = process.argv.slice(2);
const get = (n) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
// Casse gardée : « pt-PT » est un dossier de paquet à part (D-53).
const lang = get("lang") ?? "";
if (!lang) {
  console.error("--lang requis (ex. fr)");
  process.exit(1);
}
const pack = get("pack") ?? "voice-pack";
const out = get("out") ?? join("voice-train", lang);
const minChars = Number(get("min-chars") ?? 2);
const tsv = join(pack, `texts-${lang}.tsv`);
if (!existsSync(tsv)) {
  console.error(`${tsv} absent : lancer d'abord node scripts/voice-pack/build.mjs --langs ${lang} --texts`);
  process.exit(1);
}

const wavs = join(out, "wavs");
mkdirSync(wavs, { recursive: true });
const rows = [];
let converted = 0;
let skipped = 0;
for (const line of readFileSync(tsv, "utf8").split(/\r?\n/)) {
  const [key, text] = line.split("\t");
  if (!key || !text || text.trim().length < minChars || text.includes("|")) {
    if (key) skipped++;
    continue;
  }
  const src = join(pack, lang, `${key}.audio`);
  if (!existsSync(src)) {
    skipped++;
    continue;
  }
  const dest = join(wavs, `${key}.wav`);
  if (!existsSync(dest) || statSync(dest).size <= 44) {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-ac", "1", "-ar", "22050", "-sample_fmt", "s16", dest]);
    converted++;
  }
  rows.push(`${key}.wav|${text.trim()}`);
}
writeFileSync(join(out, "metadata.csv"), rows.join("\n") + "\n");
const voiceFile = join(out, "voice.json");
if (!existsSync(voiceFile)) {
  const m = JSON.parse(readFileSync(join(pack, lang, "manifest.json"), "utf8"));
  writeFileSync(voiceFile, JSON.stringify({ provider: m.provider, model: m.model, voice: m.voice, lang, speed: m.rate, sampleRate: 22050, source: "voice-pack" }, null, 1));
}
console.log(`[${lang}] ${rows.length} phrases (${converted} converties, ${skipped} écartées) → ${out}`);
