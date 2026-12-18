// Branche dans l'app de développement les voix pas encore en ligne (`UNPUBLISHED_VOICES`,
// `assets.rs`), au fil des entraînements : la première passe dès qu'elle est finie, puis la version
// optimisée à la même place. Les fichiers vont dans `src-tauri/resources/tts/voices` (hors git, pas
// dans l'installeur), jamais dans le dossier de données de l'app. Refait aussi l'extrait « Écouter ».
//
//   node scripts/voice-train/brancher.mjs            les voix finies, une fois
//   node scripts/voice-train/brancher.mjs --suivre   recommence chaque minute jusqu'à la dernière
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "voice-train", "out");
const TTS = join(ROOT, "src-tauri", "resources", "tts");
const VOICES = join(TTS, "voices");
const SAMPLES = join(ROOT, "src", "assets", "voices", "samples");
const CACHE = join(process.env.LOCALAPPDATA ?? "", "com.cparfait.lmustatsviewer", "tts_piper");
const FOLLOW = process.argv.includes("--suivre");

const NAMES = ["nl_NL-derek", "nl_NL-nina", "ru_RU-derek", "ru_RU-nina", "pl_PL-derek", "pl_PL-nina"];
/** Même phrase que les extraits des autres langues. */
const SAMPLE = {
  ru: "Бокс, бокс, бокс, заезжай на этом круге. Новые мягкие шины и топливо на двенадцать кругов.",
  pl: "Boks, boks, boks, zjedź na tym okrążeniu. Nowe miękkie opony i paliwo na dwanaście okrążeń.",
  nl: "Box, box, box, kom deze ronde binnen. Nieuwe zachte banden en brandstof voor twaalf rondes.",
};

/** Fichier à brancher : version optimisée si elle est finie, sinon la version provisoire la plus avancée. */
function source(name) {
  const done = join(OUT, ".150");
  if (existsSync(join(done, name))) return { base: join(OUT, name), final: true };
  // `.150/<voix>-e<époques>` : première passe, ou export fait en cours d'entraînement. La plus avancée.
  const epochs = readdirSync(done)
    .filter((f) => f.startsWith(`${name}-e`) && existsSync(join(OUT, `${f}.onnx`)))
    .map((f) => Number(f.slice(name.length + 2)))
    .filter(Number.isInteger);
  return epochs.length ? { base: join(OUT, `${name}-e${Math.max(...epochs)}`), final: false } : null;
}

/** Le `piper.exe` de 2023 refuse les phonèmes de plusieurs caractères (cf. `sanitize_voice_json`). */
function voiceJson(path) {
  const v = JSON.parse(readFileSync(path, "utf8"));
  for (const k of Object.keys(v.phoneme_id_map ?? {})) if ([...k].length > 1) delete v.phoneme_id_map[k];
  return JSON.stringify(v, null, 2);
}

function plug(name, src) {
  const stamp = `${src.final ? "optimisée" : "première passe"} ${Math.round(statSync(`${src.base}.onnx`).mtimeMs)}`;
  const stampFile = join(VOICES, `${name}.version`);
  if (existsSync(stampFile) && readFileSync(stampFile, "utf8") === stamp) return false;
  mkdirSync(VOICES, { recursive: true });
  const onnx = join(VOICES, `${name}.onnx`);
  copyFileSync(`${src.base}.onnx`, `${onnx}.part`);
  writeFileSync(`${onnx}.json`, voiceJson(`${src.base}.onnx.json`));
  renameSync(`${onnx}.part`, onnx);
  // Phrases dites par l'ancienne version : leur clé ne dépend pas de la voix.
  if (process.env.LOCALAPPDATA) rmSync(join(CACHE, name), { recursive: true, force: true });
  // Extrait fait avec le moteur de l'app : prouve aussi qu'il sait lire cette voix.
  const wav = join(OUT, `${name}.extrait.wav`);
  execFileSync(join(TTS, "piper", "piper.exe"), ["--model", onnx, "--output_file", wav], {
    input: `${SAMPLE[name.slice(0, 2)]}\n`,
    stdio: ["pipe", "ignore", "pipe"],
  });
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", wav, "-ac", "1", "-c:a", "libopus", "-b:a", "40k", join(SAMPLES, `${name}.ogg`)]);
  rmSync(wav, { force: true });
  writeFileSync(stampFile, stamp);
  return true;
}

const time = () => new Date().toLocaleTimeString("fr-FR");
for (;;) {
  let left = 0;
  for (const name of NAMES) {
    const src = source(name);
    if (!src?.final) left++;
    if (!src) continue;
    try {
      if (plug(name, src)) console.log(`${time()} ${name} branchée (${src.final ? "optimisée" : "première passe"})`);
    } catch (e) {
      // Voix ouverte par l'app, le plus souvent : nouvel essai au tour suivant.
      left++;
      console.log(`${time()} ${name} : ${e.message.split("\n")[0]}`);
      if (!FOLLOW) process.exitCode = 1;
    }
  }
  if (!FOLLOW) break;
  if (!left) {
    console.log(`${time()} toutes les voix sont branchées, versions optimisées`);
    break;
  }
  await new Promise((r) => setTimeout(r, 60_000));
}
