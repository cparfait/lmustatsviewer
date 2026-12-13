// Essai : Derek et Nina face à deux voix Cartesia britanniques, avant d'entraîner des voix en_GB.
//
// Fait dire 5 phrases du corpus anglais par chaque voix, en deux rendus à comparer :
//   us   la voix anglaise d'aujourd'hui (jeux voice-train/en et voice-train/en-nina)
//   uk   la voix britannique choisie par Cris (2026-12-13), `language: "en-GB"`
//
//   node scripts/voice-train/essai-accent-uk.mjs              → devis seul
//   node scripts/voice-train/essai-accent-uk.mjs --yes        → génère (un fichier déjà là n'est pas refait)
//   ... --voices derek            une seule voix (derek, nina ; défaut : les deux)
//
// Sortie : voice-train/essai-uk/<voix>-<rendu>-<n>.wav (hors git ; même numéro = même phrase).
// Le premier essai (rendus `locale` et `british`, voix localisées par POST /voices/localize,
// ids dans localized.json) reste dans le dossier pour comparaison.
// Clé : CARTESIA_API_KEY dans l'environnement, jamais écrite ni affichée.

import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const API = "https://api.cartesia.ai";
const API_VERSION = "2026-08-14";
const MODEL = "sonic-3.6";
const SPEED = 1.05; // celle de Derek dans les jeux de données (voice.json)
const SAMPLE_RATE = 22050;
const USD_PER_CHAR = 0.04 / 784; // même base que generate.mjs
const OUT = join("voice-train", "essai-uk");

/** Voix Cartesia : `us` = jeux de données actuels, `uk` = choix de Cris. */
const VOICES = {
  derek: { us: "5ee9feff-1265-424a-9d7f-8e4d431a12c7", uk: "4bc3cb8c-adb9-4bb8-b5d5-cbbef950b991" },
  nina: { us: "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4", uk: "c46cf1f6-49a1-4d67-9a57-ff859a4046d3" },
};
const LANGUAGE = { us: "en", uk: "en-GB" };

/** Phrases du corpus où l'accent s'entend : « car », « can't », « last », « tyres », « better ». */
const PHRASES = [
  "Dirty tyres, careful at the next braking zone",
  "Last lap to serve your penalty, box next time by",
  "Car coming, wait before you rejoin the track!",
  "I can't find that setting in the pit menu",
  "The reference was set in better conditions",
];

const argv = process.argv.slice(2);
const opt = (n) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

const headers = (key) => ({
  Authorization: `Bearer ${key}`,
  "Cartesia-Version": API_VERSION,
  "Content-Type": "application/json",
});

async function synth(key, voice, text, language) {
  const body = {
    model_id: MODEL,
    transcript: text,
    voice: { id: voice },
    output_format: { container: "wav", encoding: "pcm_s16le", sample_rate: SAMPLE_RATE },
    language,
    generation_config: { speed: SPEED },
  };
  const res = await fetch(`${API}/tts/bytes`, { method: "POST", headers: headers(key), body: JSON.stringify(body) });
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${bytes.toString("utf8").slice(0, 160)}`);
  return fixWavHeader(bytes);
}

/** Cartesia envoie un WAV « en flux » (tailles à 0xFFFFFFFF) : on écrit les vraies tailles. */
function fixWavHeader(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF") return buf;
  buf.writeUInt32LE(buf.length - 8, 4);
  for (let off = 12; off + 8 <= buf.length; ) {
    const size = buf.readUInt32LE(off + 4);
    if (buf.toString("ascii", off, off + 4) === "data") {
      buf.writeUInt32LE(buf.length - off - 8, off + 4);
      break;
    }
    off += 8 + size + (size & 1);
  }
  return buf;
}

async function main() {
  const key = process.env.CARTESIA_API_KEY ?? "";
  const names = (opt("voices") ?? "derek,nina").split(",").map((s) => s.trim()).filter((n) => VOICES[n]);
  if (!names.length) throw new Error(`--voices : ${Object.keys(VOICES).join(", ")}`);

  const file = (name, render, i) => join(OUT, `${name}-${render}-${i + 1}.wav`);
  const has = (f) => existsSync(f) && statSync(f).size > 44;
  const todo = [];
  for (const name of names)
    for (const render of ["us", "uk"])
      PHRASES.forEach((text, i) => has(file(name, render, i)) || todo.push({ name, render, text, i }));

  const chars = todo.reduce((n, t) => n + t.text.length, 0);
  console.log(`${todo.length} phrases à générer : ${chars} caractères, ≈ ${(chars * USD_PER_CHAR).toFixed(2)} $`);
  if (!todo.length) return console.log(`Rien à faire. Écouter : ${OUT}`);
  if (!argv.includes("--yes")) return console.log("Ajouter --yes pour lancer (devis ci-dessus).");
  if (!key) throw new Error("CARTESIA_API_KEY absente.");

  mkdirSync(OUT, { recursive: true });
  for (const t of todo) {
    writeFileSync(file(t.name, t.render, t.i), await synth(key, VOICES[t.name][t.render], t.text, LANGUAGE[t.render]));
  }
  console.log(`Écouter : ${OUT} (même numéro = même phrase).`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
