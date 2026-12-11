/**
 * Paquet de phrases Piper pré-générées (docs/decisions/D-50) — exécuté sous node par
 * `scripts/piper-pack/build.mjs`, jamais embarqué dans l'app.
 *
 * Pour chaque langue demandée, avec la voix Piper **par défaut** de la langue (et son locuteur) :
 *  1. liste exacte de « Phrases Piper préparées » (`buildPrepList(...).phrases`, textes par
 *     défaut, toutes les variantes), phrases fixes seulement (`isFixedPhrase`) ;
 *  2. texte prononcé (`localPronunciation`) et clé = celle de l'app (`piperCacheKey` :
 *     sha256(`locuteur|vitesse|langue|texte prononcé`)) ;
 *  3. reprise des WAV du cache local de l'app (`tts_piper/<voix>/<clé>.wav`), sinon synthèse
 *     avec le `piper.exe` du dépôt (un seul processus, `--json-input`) ;
 *  4. encodage Opus 24 kb/s mono (ffmpeg) → `<out>/<voix>/<clé>.audio` + `manifest.json` ;
 *  5. `--zip` : `piper-pack-<voix>-v<N>.zip` et la ligne à coller dans `PIPER_PACKS`
 *     (`src-tauri/src/commands/assets.rs`), une fois l'archive déposée sur le serveur.
 */

import { createHash } from "node:crypto";
import { spawnSync, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import i18n, { i18nReady } from "@/i18n";
import { buildPrepList } from "@/lib/cloudVoicePrepList";
import { isFixedPhrase } from "@/lib/cloudVoicePrep";
import { localPronunciation, setCloudSegmentSource } from "@/lib/voice";
import { segmentTemplates } from "@/lib/voiceMessages";

/** Version du format du manifeste. */
const PACK_FORMAT = 1;
/** Vitesse par défaut de l'app (`voice_rate`, `stores/app.ts`). */
const RATE = 1.05;
/**
 * Voix par défaut de chaque langue (`default_voice_id`, `assets.rs`) et son locuteur
 * (`stores/app.ts` : Pierre, locuteur 1, pour UPMC — D-16). Licences : UPMC CC BY-SA 4.0,
 * Ryan CC BY-NC-SA 4.0, DaveFX, Thorsten et Paola CC0.
 */
const DEFAULTS: Record<string, { voice: string; speaker: number; label: string; license: string; source: string }> = {
  fr: { voice: "fr_FR-upmc-medium", speaker: 1, label: "UPMC (Pierre)", license: "CC BY-SA 4.0", source: "https://github.com/marytts/upmc-pierre-data" },
  en: { voice: "en", speaker: 0, label: "Ryan", license: "CC BY-NC-SA 4.0", source: "https://www.kaggle.com/datasets/roholazandie/ryanspeech" },
  es: { voice: "es", speaker: 0, label: "DaveFX", license: "CC0", source: "https://github.com/OHF-Voice/voice-datasets" },
  de: { voice: "de", speaker: 0, label: "Thorsten", license: "CC0", source: "https://github.com/thorstenMueller/Thorsten-Voice" },
  it: { voice: "it", speaker: 0, label: "Paola", license: "CC0", source: "https://github.com/OHF-Voice/voice-datasets" },
  pt: { voice: "pt", speaker: 0, label: "Faber", license: "CC0", source: "https://github.com/OHF-Voice/voice-datasets" },
};

interface Args {
  langs: string[];
  out: string;
  voices: string[];
  piper: string;
  cache: string;
  zip: boolean;
  version: number;
}

function parseArgs(argv: string[]): Args {
  const get = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const roaming = process.env.APPDATA ?? "";
  const local = process.env.LOCALAPPDATA ?? "";
  return {
    langs: (get("langs") ?? "fr").split(",").map((l) => l.trim().toLowerCase()).filter(Boolean),
    out: get("out") ?? "piper-pack",
    voices: get("voices")
      ? [get("voices")!]
      : [join(roaming, "com.cparfait.lmustatsviewer", "tts", "voices"), resolve("src-tauri/resources/tts/voices"), resolve("src-tauri/resources/tts/voices_bak")],
    piper: get("piper") ?? resolve("src-tauri/resources/tts/piper/piper.exe"),
    cache: get("cache") ?? join(local, "com.cparfait.lmustatsviewer", "tts_piper"),
    zip: argv.includes("--zip"),
    version: Math.max(1, Number(get("version") ?? 1) || 1),
  };
}

const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

/** Même formule que `piperCacheKey` (`lib/voice.ts`) : `${speaker}|${rate}|${lang}|${texte}`. */
const keyOf = (speaker: number, lang: string, spoken: string) => sha256(`${speaker}|${RATE}|${lang}|${spoken}`);

function ffmpegOpus(wav: string, dest: string): void {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-ac", "1", "-c:a", "libopus", "-b:a", "24k", "-application", "voip", "-f", "ogg", dest]);
}

/** Synthèse par lot : un seul processus Piper, une ligne JSON par phrase. */
function piperBatch(a: Args, model: string, speaker: number, jobs: { spoken: string; wav: string }[]): void {
  if (!jobs.length) return;
  // Comme l'app (`tts.rs`) : le locuteur seulement pour un modèle à plusieurs locuteurs.
  const multi = Number(JSON.parse(readFileSync(`${model}.json`, "utf8"))?.num_speakers ?? 1) > 1;
  const input =
    jobs
      .map((j) => JSON.stringify({ text: j.spoken.replace(/\s+/g, " "), ...(multi ? { speaker_id: speaker } : {}) }))
      .join("\n") + "\n";
  // Piper écrit un WAV par ligne dans `--output_dir` et en donne le chemin sur stdout, dans l'ordre.
  const outDir = resolve(jobs[0].wav, "..", "out");
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const r = spawnSync(a.piper, ["--model", model, "--json-input", "--output_dir", outDir, "--length_scale", (1 / RATE).toFixed(3)], {
    input,
    cwd: resolve(a.piper, ".."),
    maxBuffer: 64 * 1024 * 1024,
    timeout: 60 * 60 * 1000,
  });
  if (r.status !== 0) throw new Error(`piper : code ${r.status} ${String(r.stderr ?? "").slice(0, 400)}`);
  const paths = String(r.stdout ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.toLowerCase().endsWith(".wav"));
  if (paths.length !== jobs.length) throw new Error(`piper : ${paths.length} fichiers pour ${jobs.length} phrases`);
  jobs.forEach((j, i) => {
    const src = existsSync(paths[i]) ? paths[i] : join(outDir, paths[i].split(/[\\/]/).pop()!);
    renameSync(src, j.wav);
  });
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  await i18nReady;
  await i18n.loadLanguages(a.langs);
  setCloudSegmentSource(segmentTemplates);
  if (!existsSync(a.piper)) throw new Error(`piper introuvable : ${a.piper}`);
  let failed = 0;

  for (const lang of a.langs) {
    const d = DEFAULTS[lang];
    if (!d) {
      console.log(`${lang} : langue inconnue`);
      failed++;
      continue;
    }
    const model = a.voices.map((v) => join(v, `${d.voice}.onnx`)).find((p) => existsSync(p) && existsSync(`${p}.json`));
    if (!model) {
      console.log(`${lang} : voix ${d.voice}.onnx introuvable (${a.voices.join(" ; ")}) — l'installer depuis l'app`);
      failed++;
      continue;
    }
    const t = i18n.getFixedT(lang) as unknown as (k: string, o: { lng: string }) => string;
    const live = i18n.getResourceBundle(lang, "translation")?.live as Record<string, unknown> | undefined;
    const texts = buildPrepList(lang, t, live, []).phrases.filter(isFixedPhrase);
    const dir = join(a.out, d.voice);
    const tmp = join(a.out, `.wav-${d.voice}`);
    mkdirSync(dir, { recursive: true });
    mkdirSync(tmp, { recursive: true });

    const entries = texts.map((text) => {
      const spoken = localPronunciation(text, lang);
      return { text, spoken, key: keyOf(d.speaker, lang, spoken) };
    });
    const unique = [...new Map(entries.map((e) => [e.key, e])).values()];
    const todo = unique.filter((e) => !existsSync(join(dir, `${e.key}.audio`)));
    let reused = 0;
    const synth: { spoken: string; wav: string; key: string }[] = [];
    for (const e of todo) {
      const cached = join(a.cache, d.voice, `${e.key}.wav`);
      if (existsSync(cached) && statSync(cached).size > 44) {
        ffmpegOpus(cached, join(dir, `${e.key}.audio`));
        reused++;
      } else synth.push({ spoken: e.spoken, wav: resolve(tmp, `${e.key}.wav`), key: e.key });
    }
    console.log(`${lang} (${d.voice}, locuteur ${d.speaker}) : ${unique.length} phrases, ${unique.length - todo.length} déjà faites, ${reused} reprises du cache, ${synth.length} à générer`);
    const t0 = Date.now();
    for (let i = 0; i < synth.length; i += 100) {
      const batch = synth.slice(i, i + 100);
      piperBatch(a, model, d.speaker, batch);
      for (const j of batch) {
        if (existsSync(j.wav) && statSync(j.wav).size > 44) ffmpegOpus(j.wav, join(dir, `${j.key}.audio`));
      }
      console.log(`  ${Math.min(i + 100, synth.length)} / ${synth.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
    rmSync(tmp, { recursive: true, force: true });

    const missing = unique.filter((e) => !existsSync(join(dir, `${e.key}.audio`)));
    for (const e of missing.slice(0, 10)) console.log(`  manquante : ${e.text}`);
    const files = readdirSync(dir).filter((f) => f.endsWith(".audio"));
    const bytes = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
    const manifest = {
      format: PACK_FORMAT,
      voice: d.voice,
      label: d.label,
      speaker: d.speaker,
      lang,
      rate: RATE,
      codec: "opus",
      license: d.license,
      source: d.source,
      created: new Date().toISOString(),
      total: unique.length,
      count: unique.length - missing.length,
      bytes,
      keys: unique.map((e) => e.key).filter((k) => !missing.some((m) => m.key === k)),
    };
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
    writeFileSync(
      join(dir, "LICENSE.txt"),
      `Phrases générées avec la voix Piper « ${d.label} » (${d.voice}).\nLicence du jeu de données : ${d.license} — ${d.source}\nCe paquet est distribué sous la même licence.\n`,
    );
    console.log(`  ${manifest.count} / ${manifest.total} phrases, ${(bytes / 1_048_576).toFixed(1)} Mo`);
    if (missing.length) failed++;

    if (a.zip && !missing.length) {
      const zip = resolve(a.out, `piper-pack-${d.voice}-v${a.version}.zip`);
      rmSync(zip, { force: true });
      // Même méthode que le paquet de voix (`scripts/voice-pack/entry.ts`) : dossier racine retiré à l'extraction.
      execFileSync(
        "powershell",
        ["-NoProfile", "-Command", "Compress-Archive -Path $env:PP_DIR -DestinationPath $env:PP_ZIP -CompressionLevel Optimal"],
        { env: { ...process.env, PP_DIR: resolve(dir), PP_ZIP: zip }, stdio: "inherit" },
      );
      const buf = readFileSync(zip);
      console.log(`  archive : ${zip}`);
      console.log(`  PiperPackAsset { voice: "${d.voice}", version: ${a.version}, size: ${buf.length}, sha256: "${sha256(buf)}" },`);
    }
  }
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
