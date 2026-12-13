// Voix locale entraînée (D-52) — étape 1 : corpus audio de référence généré par Cartesia.
//
// Lit un corpus (une phrase par ligne) et fait dire chaque phrase par une voix Cartesia,
// en WAV 22 050 Hz mono 16 bits (le format d'entraînement de Piper : pas de MP3 à décoder,
// pas de perte). Sortie au format LJSpeech, celui qu'attend `piper_tts.train` :
//
//   <out>/wavs/<id>.wav
//   <out>/metadata.csv        <id>.wav|texte
//   <out>/voice.json          identité du rendu (fournisseur, modèle, voix, langue, vitesse)
//
// L'identifiant d'une phrase est l'empreinte de son texte : on peut corriger ou allonger
// le corpus et relancer, seules les phrases nouvelles sont payées.
//
//   node scripts/voice-train/generate.mjs --lang pt --list-voices
//   node scripts/voice-train/generate.mjs --corpus scripts/voice-train/corpus/pt-BR.txt --lang pt --voice <id>
//        → devis seul
//   ... --limit 20 --yes        essai sur 20 phrases (à écouter avant le reste)
//   ... --yes                   tout le corpus
//   --lang en-GB                locale envoyée telle quelle à Cartesia (voix britanniques)
//
// Options : --out <dossier> (défaut voice-train/<lang>), --model (défaut sonic-3.6),
//           --speed (défaut 1.05, celle du paquet Derek), --limit <N>.
// Clé : CARTESIA_API_KEY dans l'environnement, jamais écrite ni affichée.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Prix constaté chez Cartesia (même base que scripts/voice-pack). */
const USD_PER_CHAR = 0.04 / 784;
const API = "https://api.cartesia.ai";
const API_VERSION = "2026-08-14";
const SAMPLE_RATE = 22050;

function parseArgs(argv) {
  const get = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  // Langue ou locale Cartesia : « en », « en-GB » (casse rétablie : « en-gb » → « en-GB »).
  const lang = (get("lang") ?? "").replace(/^([a-z]{2})(?:[-_]([a-z]{2}))?$/i, (_, l, r) =>
    r ? `${l.toLowerCase()}-${r.toUpperCase()}` : l.toLowerCase());
  return {
    corpus: get("corpus"),
    lang,
    voice: get("voice"),
    out: get("out") ?? join("voice-train", lang || "xx"),
    model: get("model") ?? "sonic-3.6",
    speed: Number(get("speed") ?? 1.05),
    limit: Number(get("limit") ?? 0) || 0,
    yes: argv.includes("--yes"),
    listVoices: argv.includes("--list-voices"),
  };
}

const headers = (key) => ({
  Authorization: `Bearer ${key}`,
  "Cartesia-Version": API_VERSION,
  "Content-Type": "application/json",
});

/** Voix de la bibliothèque qui parlent la langue (locale d'accent ou langue déclarée). */
async function listVoices(key, lang) {
  let cursor;
  const rows = [];
  do {
    const url = `${API}/voices?limit=100&language=${encodeURIComponent(lang)}` +
      (cursor ? `&starting_after=${encodeURIComponent(cursor)}` : "");
    const res = await fetch(url, { headers: headers(key) });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const r = await res.json();
    for (const v of r.data ?? []) {
      const want = lang.toLowerCase();
      const locale = (v.accents ?? []).map((a) => a.locale).find((l) => l?.toLowerCase().startsWith(want)) ?? v.language ?? "";
      if (!String(locale).toLowerCase().startsWith(want)) continue;
      rows.push(`${v.id}  ${v.name}${v.gender ? ` (${v.gender})` : ""} [${locale}]${v.description ? ` — ${String(v.description).slice(0, 70)}` : ""}`);
    }
    cursor = r.has_more ? r.next_page : undefined;
  } while (cursor);
  return rows;
}

async function synth(key, { text, lang, model, voice, speed }) {
  const body = {
    model_id: model,
    transcript: text,
    voice: { id: voice },
    output_format: { container: "wav", encoding: "pcm_s16le", sample_rate: SAMPLE_RATE },
    language: lang,
    generation_config: { speed: Math.min(1.5, Math.max(0.6, speed)) },
  };
  let last = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${API}/tts/bytes`, { method: "POST", headers: headers(key), body: JSON.stringify(body) });
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!res.ok) {
        // Corps d'erreur seulement : la requête contient la clé.
        last = `HTTP ${res.status}: ${new TextDecoder().decode(bytes).slice(0, 160)}`;
        if ([400, 401, 402, 403].includes(res.status)) break;
      } else if (bytes.length > 44) {
        return bytes;
      } else {
        last = "réponse vide";
      }
    } catch (e) {
      last = String(e).slice(0, 160);
    }
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  throw new Error(last);
}

/** Lignes utiles du corpus : sans vide, sans commentaire (#), sans doublon. */
function readCorpus(path) {
  const seen = new Set();
  const out = [];
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const text = raw.replace(/\s+/g, " ").trim();
    if (!text || text.startsWith("#") || text.includes("|") || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

const idOf = (text) => createHash("sha1").update(text).digest("hex").slice(0, 16);

/**
 * Cartesia envoie un WAV « en flux » : tailles RIFF et `data` à 0xFFFFFFFF. Les lecteurs
 * (et l'entraînement) y lisent une durée de 27 h : on écrit les vraies tailles. Rend
 * `true` si l'en-tête a été corrigé.
 */
function fixWavHeader(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return false;
  let changed = false;
  if (buf.readUInt32LE(4) !== buf.length - 8) {
    buf.writeUInt32LE(buf.length - 8, 4);
    changed = true;
  }
  for (let off = 12; off + 8 <= buf.length; ) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "data") {
      const real = buf.length - off - 8;
      if (size !== real) {
        buf.writeUInt32LE(real, off + 4);
        changed = true;
      }
      break;
    }
    off += 8 + size + (size & 1);
  }
  return changed;
}

function writeWav(path, bytes) {
  const buf = Buffer.from(bytes);
  fixWavHeader(buf);
  writeFileSync(path, buf);
}

/** Répare les fichiers déjà générés avant la correction de l'en-tête. */
function repairExisting(dir) {
  let n = 0;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".wav")) continue;
    const buf = readFileSync(join(dir, f));
    if (fixWavHeader(buf)) {
      writeFileSync(join(dir, f), buf);
      n++;
    }
  }
  return n;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const key = process.env.CARTESIA_API_KEY ?? "";
  if (!a.lang) throw new Error("--lang requis (ex. pt)");

  if (a.listVoices) {
    if (!key) throw new Error("CARTESIA_API_KEY absente.");
    const rows = await listVoices(key, a.lang);
    console.log(rows.length ? rows.join("\n") : `Aucune voix « ${a.lang} » trouvée.`);
    return;
  }
  if (!a.corpus || !a.voice) throw new Error("--corpus et --voice requis (--list-voices pour choisir la voix).");

  const wavs = join(a.out, "wavs");
  mkdirSync(wavs, { recursive: true });
  const voiceFile = join(a.out, "voice.json");
  const identity = { provider: "cartesia", model: a.model, voice: a.voice, lang: a.lang, speed: a.speed, sampleRate: SAMPLE_RATE };
  if (existsSync(voiceFile)) {
    const prev = JSON.parse(readFileSync(voiceFile, "utf8"));
    const same = ["model", "voice", "lang", "speed"].every((k) => prev[k] === identity[k]);
    // Mélanger deux voix ou deux vitesses dans un même jeu de données gâche l'entraînement.
    if (!same) throw new Error(`${a.out} contient déjà un autre rendu (${JSON.stringify(prev)}) : choisir un autre --out.`);
  } else {
    writeFileSync(voiceFile, JSON.stringify({ ...identity, created: new Date().toISOString() }, null, 1));
  }

  const repaired = repairExisting(wavs);
  if (repaired) console.log(`[${a.lang}] en-têtes WAV corrigés : ${repaired}`);
  const lines = readCorpus(a.corpus);
  const has = (t) => {
    const f = join(wavs, `${idOf(t)}.wav`);
    return existsSync(f) && statSync(f).size > 44;
  };
  let todo = lines.filter((t) => !has(t));
  if (a.limit) todo = todo.slice(0, a.limit);
  const chars = todo.reduce((n, t) => n + t.length, 0);
  console.log(
    `[${a.lang}] corpus ${lines.length} phrases : ${lines.length - lines.filter((t) => !has(t)).length} déjà là, ` +
      `${todo.length} à générer (${chars} caractères, ≈ ${(chars * USD_PER_CHAR).toFixed(2)} $)`,
  );

  let failed = 0;
  if (todo.length && !a.yes) console.log("Ajouter --yes pour lancer la génération (devis ci-dessus).");
  else if (todo.length && !key) console.log("CARTESIA_API_KEY absente : rien n'est généré.");
  else {
    let done = 0;
    for (const text of todo) {
      try {
        writeWav(join(wavs, `${idOf(text)}.wav`), await synth(key, { text, ...a }));
        done++;
        if (done % 25 === 0) console.log(`[${a.lang}] ${done}/${todo.length}`);
      } catch (e) {
        failed++;
        console.log(`[${a.lang}] échec « ${text.slice(0, 50)} » : ${e.message}`);
        if (/HTTP 40[123]/.test(e.message)) break; // clé refusée ou crédit épuisé : inutile d'insister
      }
    }
    console.log(`[${a.lang}] générées : ${done}/${todo.length}`);
  }

  // Métadonnées : seulement les phrases présentes, dans l'ordre du corpus.
  const present = lines.filter(has);
  writeFileSync(join(a.out, "metadata.csv"), present.map((t) => `${idOf(t)}.wav|${t}`).join("\n") + "\n");
  console.log(`[${a.lang}] jeu de données : ${present.length}/${lines.length} phrases → ${a.out}`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
