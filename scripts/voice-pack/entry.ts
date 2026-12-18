/**
 * Paquet de voix préparée (PLAN-VOIX-PREPAREE.md, lot A) — exécuté sous node par
 * `scripts/voice-pack/build.mjs`, jamais embarqué dans l'app.
 *
 * Pour chaque langue demandée :
 *  1. liste exacte de ce que « Préparer la voix » génère (`buildPrepList`), avec
 *     les textes **par défaut** (aucune phrase personnalisée) et les noms de circuit
 *     du catalogue, plus la voix off de la visite guidée (`tour.<étape>Voice`) ;
 *  2. empreinte de chaque phrase (`cloudPhraseKey`, même formule que le cache de
 *     la voix en ligne) avec la voix Cartesia par défaut de la langue ;
 *  3. reprise des fichiers déjà présents dans le cache local de l'app (rien à payer) ;
 *  4. avec `CARTESIA_API_KEY` et `--generate` : génération de ceux qui manquent,
 *     après affichage du devis. Sans clé : rapport seul ;
 *  (`--onboarding` : à la place, voix de l'assistant du premier lancement, livrée
 *   avec l'app dans `public/voice/onboarding/`, cf. `onboardingVoices`.)
 *  5. avec `--zip` (paquet complet seulement) : archive `voice-pack-<langue>-v<N>.zip`
 *     à déposer sur le serveur (`community/scripts/upload-packs.cmd`), et la ligne à coller dans
 *     `VOICE_PACKS` (`src-tauri/src/commands/assets.rs`).
 *
 * Sortie : `<out>/<langue>/<empreinte>.audio` + `manifest.json`.
 * La clé n'est lue que dans l'environnement : jamais écrite, jamais affichée.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import i18n, { i18nReady } from "@/i18n";
import { dictLang } from "@/i18n/dicts";
import { buildPrepList } from "@/lib/cloudVoicePrepList";
import { cloudPhraseKey } from "@/lib/cloudVoice";
import { getCloudVoiceProvider, providerDefaultVoice } from "@/lib/cloudVoiceProviders";
import { arrivalTrackNames } from "@/lib/engineer/trackRecall";
import { localPronunciation, normalizeForTts, setCloudSegmentSource } from "@/lib/voice";
import { segmentTemplatesAllUnits } from "@/lib/voiceMessages";
import { onboardingClipFingerprint, TOUR_BUNDLED_CLIPS } from "@/lib/onboardingNarration";

/** Version du format du paquet (manifeste) ; l'app refuse un format inconnu. */
const PACK_FORMAT = 1;
/** Prix constaté chez Cartesia (SUIVI 2026-11-06 : 784 caractères ≈ 0,04 $). */
const USD_PER_CHAR = 0.04 / 784;

interface Args {
  langs: string[];
  out: string;
  cache: string;
  generate: boolean;
  yes: boolean;
  zip: boolean;
  version: number;
  onboarding: boolean;
  /** `--onboarding` : synthèse sur ce PC avec notre voix Piper, au lieu de Cartesia. */
  piper: boolean;
  /** `--onboarding` : ces pistes seulement. */
  only: string[];
  texts: boolean;
}

function parseArgs(argv: string[]): Args {
  const get = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const local = process.env.LOCALAPPDATA ?? "";
  return {
    // « pt-PT » garde sa casse : c'est le dossier et l'archive du paquet Tiago (D-53).
    langs: (get("langs") ?? "fr").split(",").map((l) => l.trim()).filter(Boolean).map((l) => dictLang(l)),
    out: get("out") ?? "voice-pack",
    cache: get("cache") ?? join(local, "com.cparfait.lmustatsviewer", "tts_cloud"),
    generate: argv.includes("--generate"),
    yes: argv.includes("--yes"),
    zip: argv.includes("--zip"),
    version: Math.max(1, Number(get("version") ?? 1) || 1),
    onboarding: argv.includes("--onboarding"),
    piper: argv.includes("--piper"),
    only: (get("only") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    texts: argv.includes("--texts"),
  };
}

async function synth(
  text: string,
  lang: string,
  model: string,
  voice: string,
  rate: number,
  key: string,
): Promise<Uint8Array> {
  const req = getCloudVoiceProvider("cartesia").build({ text, lang, model, voice, rate, key });
  let last = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(req.url, {
        method: "POST",
        headers: Object.fromEntries(req.headers),
        body: JSON.stringify(req.body),
      });
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!res.ok) {
        // Corps d'erreur seulement (jamais la requête : elle contient la clé).
        last = `HTTP ${res.status}: ${new TextDecoder().decode(bytes).slice(0, 160)}`;
        if (res.status === 401 || res.status === 402 || res.status === 403) break;
      } else if (bytes.length > 0) {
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await i18nReady;
  await i18n.loadLanguages(args.langs);
  // Gabarits des annonces chiffrées (comme `stores/app.ts`) : sans eux, aucun morceau
  // (nombres, unités, parties fixes) n'entre dans la liste et rien ne se recolle.
  setCloudSegmentSource(segmentTemplatesAllUnits);
  const key = process.env.CARTESIA_API_KEY ?? "";
  const provider = getCloudVoiceProvider("cartesia");
  const model = provider.defaultModel;
  let failed = 0;
  if (args.onboarding) {
    process.exitCode = (await onboardingVoices(args, model, key)) ? 1 : 0;
    return;
  }

  for (const lang of args.langs) {
    const t = i18n.getFixedT(lang) as unknown as (k: string, o: { lng: string }) => string;
    const live = i18n.getResourceBundle(lang, "translation")?.live as Record<string, unknown> | undefined;
    const list = buildPrepList(lang, t, live, arrivalTrackNames([]));
    // Voix off de la visite guidée (`tour.<étape>Voice`), dite entière (`packOnly`).
    const tour = (i18n.getResourceBundle(lang, "translation")?.tour ?? {}) as Record<string, unknown>;
    const tourTexts = Object.entries(tour)
      .filter(([k, v]) => /Voice$/.test(k) && typeof v === "string" && v.trim())
      .map(([, v]) => normalizeForTts(v as string, lang));
    // Exemples ▶ de la Config (conseils de pilotage `coachEx_*`, réglages de l'ingénieur
    // `radioEx_*`, infos de course `extraEx_*`) : dits entiers par Derek quand le paquet est installé.
    const config = (i18n.getResourceBundle(lang, "translation")?.config ?? {}) as Record<string, unknown>;
    const exampleTexts = Object.entries(config)
      .filter(([k, v]) => /^(coachEx|radioEx|extraEx)_/.test(k) && typeof v === "string" && v.trim())
      .map(([, v]) => normalizeForTts(v as string, lang));
    list.all = [...new Set([...list.all, ...tourTexts, ...exampleTexts])];
    const voice = providerDefaultVoice(provider, lang);
    const rate = list.rate;
    const dir = join(args.out, lang);
    mkdirSync(dir, { recursive: true });

    const entries: { text: string; key: string }[] = [];
    for (const text of list.all) {
      entries.push({ text, key: await cloudPhraseKey("cartesia", model, voice, list.code, rate, text) });
    }

    let fromCache = 0;
    let already = 0;
    const missing: { text: string; key: string }[] = [];
    for (const e of entries) {
      const dest = join(dir, `${e.key}.audio`);
      if (existsSync(dest) && statSync(dest).size > 0) {
        already++;
        continue;
      }
      const src = join(args.cache, `${e.key}.audio`);
      if (existsSync(src) && statSync(src).size > 0) {
        copyFileSync(src, dest);
        fromCache++;
      } else {
        missing.push(e);
      }
    }
    const chars = missing.reduce((n, e) => n + e.text.length, 0);
    console.log(
      `[${lang}] ${entries.length} phrases et morceaux (voix ${voice}, ${model}, vitesse ${rate}) : ` +
        `${already} déjà dans le paquet, ${fromCache} repris du cache, ${missing.length} à générer ` +
        `(${chars} caractères, ≈ ${(chars * USD_PER_CHAR).toFixed(2)} $)`,
    );

    if (missing.length && args.generate) {
      if (!key) {
        console.log(`[${lang}] CARTESIA_API_KEY absente : rien n'est généré.`);
      } else if (!args.yes) {
        console.log(`[${lang}] Ajouter --yes pour lancer la génération (devis ci-dessus).`);
      } else {
        let done = 0;
        for (const e of missing) {
          try {
            writeFileSync(join(dir, `${e.key}.audio`), await synth(e.text, list.code, model, voice, rate, key));
            done++;
            if (done % 25 === 0) console.log(`[${lang}] ${done}/${missing.length}`);
          } catch (err) {
            failed++;
            console.log(`[${lang}] échec « ${e.text.slice(0, 40)} » : ${(err as Error).message}`);
          }
        }
        console.log(`[${lang}] générées : ${done}/${missing.length}`);
      }
    }

    // Manifeste : identité du rendu + phrases présentes (l'app ne lit que celles-ci).
    const present = entries.filter((e) => existsSync(join(dir, `${e.key}.audio`)));
    let bytes = 0;
    for (const e of present) bytes += statSync(join(dir, `${e.key}.audio`)).size;
    const manifest = {
      format: PACK_FORMAT,
      provider: "cartesia",
      model,
      voice,
      lang: list.code,
      rate,
      created: new Date().toISOString(),
      total: entries.length,
      count: present.length,
      bytes,
      keys: present.map((e) => e.key),
    };
    // `--texts` seul ne modifie pas le paquet (manifeste, missing.txt) : export en lecture.
    if (!args.texts) writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
    // `--texts` : correspondance empreinte → texte prononcé, pour faire du paquet un jeu
    // de données d'entraînement (scripts/voice-train). Rien de ce fichier n'entre dans l'archive.
    if (args.texts) {
      const tsv = present.map((e) => `${e.key}\t${e.text.replace(/[\t\r\n]+/g, " ")}`).join("\n");
      writeFileSync(join(args.out, `texts-${lang}.tsv`), tsv + "\n");
      console.log(`[${lang}] textes : ${present.length} lignes → ${join(args.out, `texts-${lang}.tsv`)}`);
      // Liste complète (présentes ou non) : source à traduire pour une langue sans paquet.
      writeFileSync(join(args.out, `phrases-${lang}.txt`), entries.map((e) => e.text.replace(/[\t\r\n]+/g, " ")).join("\n") + "\n");
    }
    const old = existsSync(join(dir, "missing.txt")) ? readFileSync(join(dir, "missing.txt"), "utf8") : "";
    const stillMissing = entries.filter((e) => !existsSync(join(dir, `${e.key}.audio`))).map((e) => e.text);
    if (!args.texts && (stillMissing.length || old)) writeFileSync(join(dir, "missing.txt"), stillMissing.join("\n"));
    console.log(
      `[${lang}] paquet : ${present.length}/${entries.length} phrases, ${(bytes / 1_048_576).toFixed(1)} Mo → ${dir}`,
    );

    if (args.zip) {
      if (stillMissing.length) {
        console.log(`[${lang}] archive non créée : paquet incomplet (${stillMissing.length} manquantes, cf. missing.txt).`);
        continue;
      }
      rmSync(join(dir, "missing.txt"), { force: true });
      const zip = join(args.out, `voice-pack-${lang}-v${args.version}.zip`);
      rmSync(zip, { force: true });
      // Le dossier `<langue>` est la racine de l'archive (retirée à l'extraction par l'app).
      execFileSync(
        "powershell",
        ["-NoProfile", "-Command", "Compress-Archive -Path $env:VP_DIR -DestinationPath $env:VP_ZIP -CompressionLevel Optimal"],
        { env: { ...process.env, VP_DIR: dir, VP_ZIP: zip }, stdio: "inherit" },
      );
      const data = readFileSync(zip);
      const sha = createHash("sha256").update(data).digest("hex");
      const label = `Cartesia`;
      console.log(`[${lang}] archive : ${zip} (${data.length} octets, sha256 ${sha})`);
      console.log(`[${lang}] déposer sur le serveur (community/scripts/upload-packs.cmd ${lang}), puis ajouter à VOICE_PACKS :`);
      console.log(
        `    VoicePackAsset { lang: "${lang}", version: ${args.version}, label: "${label}", size: ${data.length}, sha256: "${sha}" },`,
      );
    }
  }
  if (failed) process.exitCode = 1;
}

/** Nos voix Derek par langue (mêmes que `scripts/piper-pack/entry.ts`). */
const PIPER_VOICES: Record<string, string> = {
  fr: "fr_FR-derek", en: "en_US-derek", es: "es_ES-derek", de: "de_DE-derek", it: "it_IT-derek", pt: "pt_BR-felipe", "pt-PT": "pt_PT-derek",
  nl: "nl_NL-derek", pl: "pl_PL-derek", ru: "ru_RU-derek",
};

/**
 * Fichier de la voix : celui de l'app, sinon celui de l'entraînement, de préférence la version
 * publiée (empreinte de `assets.rs`), pour que l'accueil et l'ingénieur aient la même voix.
 */
function piperModel(voice: string): string | undefined {
  const installed = [join(process.env.APPDATA ?? "", "com.cparfait.lmustatsviewer", "tts", "voices"), join("src-tauri", "resources", "tts", "voices")]
    .map((d) => resolve(d, `${voice}.onnx`))
    .find((p) => existsSync(p));
  if (installed) return installed;
  const out = resolve("voice-train", "out");
  if (!existsSync(out)) return undefined;
  const published = readFileSync(join("src-tauri", "src", "commands", "assets.rs"), "utf8");
  const files = readdirSync(out).filter((f) => f.startsWith(voice) && f.endsWith(".onnx")).map((f) => join(out, f));
  const same = files.find((f) => published.includes(createHash("sha256").update(readFileSync(f)).digest("hex")));
  return same ?? files.find((f) => f.endsWith(`${voice}.onnx`));
}

/** Synthèse locale d'une piste, au niveau des pistes Cartesia déjà livrées (≈ −16 LUFS, MP3 mono). */
function piperClip(speech: string, lang: string, dest: string): void {
  const voice = PIPER_VOICES[lang];
  const model = voice && piperModel(voice);
  if (!model) throw new Error(`voix Derek introuvable pour ${lang} : l'installer depuis l'app`);
  const exe = resolve("src-tauri/resources/tts/piper/piper.exe");
  const wav = `${resolve(dest)}.wav`;
  // Le `piper.exe` de 2023 refuse les phonèmes de plusieurs caractères (cf. `sanitize_voice_json`).
  const conf = `${resolve(dest)}.json`;
  const voiceJson = JSON.parse(readFileSync(`${model}.json`, "utf8")) as { phoneme_id_map?: Record<string, unknown> };
  for (const k of Object.keys(voiceJson.phoneme_id_map ?? {})) if ([...k].length > 1) delete voiceJson.phoneme_id_map![k];
  writeFileSync(conf, JSON.stringify(voiceJson));
  try {
    const r = spawnSync(exe, ["--model", model, "--config", conf, "--output_file", wav, "--length_scale", (1 / 1.05).toFixed(3), "--sentence_silence", "0.35"], {
      input: `${speech.replace(/\s+/g, " ")}\n`,
      cwd: dirname(exe),
    });
    if (r.status !== 0) throw new Error(`piper : code ${r.status} ${String(r.stderr ?? "").slice(0, 300)}`);
    execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5:LRA=7", "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "128k", dest]);
  } finally {
    rmSync(wav, { force: true });
    rmSync(conf, { force: true });
  }
}

/**
 * Voix de l'assistant du premier lancement (`onboardingVoice.*`), livrée **avec l'app**
 * (`public/voice/onboarding/<langue>/<écran>.mp3`, lue par `onboardingNarration.ts`).
 * Le manifeste vérifie le texte affiché et celui envoyé à la synthèse. Une
 * modification de prononciation seule suffit à régénérer la piste concernée.
 */
async function onboardingVoices({ langs, out: packDir, piper, only }: Args, model: string, key: string): Promise<number> {
  const provider = getCloudVoiceProvider("cartesia");
  let failed = 0;
  for (const lang of langs) {
    const dict = i18n.getResourceBundle(lang, "translation");
    const texts: Record<string, string> = { ...dict?.onboardingVoice };
    for (const [slide, clip] of Object.entries(TOUR_BUNDLED_CLIPS)) {
      const text = dict?.tour?.[`${slide}Voice`];
      if (typeof text === "string") texts[clip] = text;
    }
    const dir = join("public", "voice", "onboarding", lang);
    mkdirSync(dir, { recursive: true });
    const manifestPath = join(dir, "manifest.json");
    const manifest: Record<string, string> = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
    const voice = providerDefaultVoice(provider, lang);
    // Dossier et textes « pt-PT », synthèse et clés du paquet en « pt » (D-53).
    const code = lang.slice(0, 2);
    const rate = 1.05;
    let reused = 0;
    const todo: { step: string; speech: string; fingerprint: string }[] = [];
    for (const [step, text] of Object.entries(texts)) {
      if (only.length && !only.includes(step)) continue;
      const { speech, fingerprint, legacyFingerprint } = await onboardingClipFingerprint(step, text, lang);
      const file = join(dir, `${step}.mp3`);
      const entry = manifest[step];
      if (entry && (entry === fingerprint || entry === legacyFingerprint) && existsSync(file) && statSync(file).size > 0) continue;
      // Le pack a déjà les narrations dont le texte envoyé à Cartesia est identique.
      if (step.startsWith("tour") && speech === normalizeForTts(text, lang)) {
        const packKey = await cloudPhraseKey("cartesia", model, voice, code, rate, speech);
        const recorded = join(packDir, lang, `${packKey}.audio`);
        if (existsSync(recorded) && statSync(recorded).size > 0) {
          copyFileSync(recorded, file);
          manifest[step] = fingerprint;
          reused++;
          continue;
        }
      }
      todo.push({ step, speech, fingerprint });
    }
    const chars = todo.reduce((n, { speech }) => n + speech.length, 0);
    console.log(`[${lang}] voix de l'assistant : ${Object.keys(texts).length} pistes, ${reused} reprises du pack, ${todo.length} à générer (${chars} caractères, ≈ ${(chars * USD_PER_CHAR).toFixed(2)} $)`);
    let changed = reused > 0;
    if (piper) {
      for (const { step, speech, fingerprint } of todo) {
        piperClip(localPronunciation(speech, code), lang, join(dir, `${step}.mp3`));
        manifest[step] = fingerprint;
        changed = true;
        console.log(`[${lang}] « ${step} » faite avec notre voix Derek`);
      }
    } else if (key) {
      for (const { step, speech, fingerprint } of todo) {
        try {
          writeFileSync(join(dir, `${step}.mp3`), await synth(speech, code, model, voice, rate, key));
          manifest[step] = fingerprint;
          changed = true;
        } catch (err) {
          failed++;
          console.log(`[${lang}] échec « ${step} » : ${(err as Error).message}`);
        }
      }
    } else if (todo.length) {
      console.log(`[${lang}] CARTESIA_API_KEY absente : les pistes manquantes ne sont pas générées.`);
    }
    if (changed) writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
  }
  return failed;
}

void main();
