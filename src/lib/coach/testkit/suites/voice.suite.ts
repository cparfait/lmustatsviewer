/**
 * Suite « voix » : la file d'annonces de `voice.ts` jouée pour de vrai, avec un
 * faux Tauri (Piper, voix en ligne, événements) et un faux Web Audio. Reproduit
 * le retour du 2026-10-16 (voix en ligne active) :
 *  1. **deux voix** : alertes, spotter et coach en Piper — ils passent dans la voix
 *     en ligne une fois préparés (cache, jamais d'attente réseau, `cloudModeFor`),
 *     annonces chiffrées comprises (morceaux assemblés) ;
 *  2. **doublons** : la même phrase dite deux fois quand elle revient pendant la
 *     synthèse de la première (invisible pour l'anti-doublon de la file).
 * Couvre aussi la préemption pendant une synthèse, `announce` pendant une
 * requête et le double abonnement du service coach (démarrage asynchrone).
 *
 * Asynchrone : appelée en dernier par `run.ts` (elle pose `window`).
 */

import { DECODED_MAX, PhraseCache } from "@/lib/phraseCache";
import { section, eq, ok, approx } from "../assert";
import { loudnessGain, measureLufs, normalizeGainFor, MAX_BOOST, MIN_GAIN, PEAK_CEILING, TARGET_LUFS } from "@/lib/loudness";
import { cloudModeFor } from "@/lib/cloudVoicePrep";
import { isSegmentTemplateKey } from "@/lib/cloudVoiceSegments";
import {
  announce,
  cancelSpeech,
  clearSpeechCache,
  cloudPrepTexts,
  cloudSegmentPrepTexts,
  configureVoice,
  normalizeForTts,
  localPronunciation,
  playBench,
  prewarmSpeech,
  previewVoice,
  setCloudSegmentSource,
  speak,
} from "@/lib/voice";
import { cloudCacheMissing, cloudVoiceSnapshot, initCloudVoice, planCloudPrep, runCloudPrep, updateCloudVoice } from "@/lib/cloudVoice";
import { applyPronunciationRules, initPronunciations, pronunciationRules } from "@/lib/pronunciation";
import { buildPrepList } from "@/lib/cloudVoicePrepList";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import { startCoachService, stopCoachService } from "@/lib/coach";
import { loadPaceTiers } from "@/lib/engineer/paceTiers";
import { onboardingClipFingerprint, playFirstRunReply, stopOnboardingNarration } from "@/lib/onboardingNarration";
import { narrate, tourPronunciation } from "@/lib/tourNarration";

// ── Faux environnement ───────────────────────────────────────────────────────

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const enc = (s: string) => Buffer.from(s, "utf8").toString("base64");

/** Nœud Web Audio universel : toute propriété / tout appel renvoie un nœud. */
function anyNode(): unknown {
  const store = new Map<PropertyKey, unknown>();
  return new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then" || typeof k === "symbol") return undefined;
      if (!store.has(k)) store.set(k, anyNode());
      return store.get(k);
    },
    set(_t, k, v) {
      store.set(k, v);
      return true;
    },
    apply: () => anyNode(),
  });
}

interface FakeSource {
  buffer: { tag?: string } | null;
  onended: (() => void) | null;
}

/** Lectures de voix, dans l'ordre (`piper:<texte>` ou `cloud:<texte>`). */
let plays: string[] = [];
let lastSource: FakeSource | null = null;
/** Requêtes à la voix en ligne en attente de réponse (le test les libère). */
/** Oscillateurs créés : les bips de la radio. */
let beepNotes = 0;
let cloudRequests: { text: string; done: Deferred<void> }[] = [];
let piperCalls: string[] = [];
/** Cache disque simulé de la voix en ligne : clé → texte. */
const cloudCache = new Map<string, string>();
/** « Préparer la voix » en cours : le faux service répond tout de suite. */
let instantCloud = false;

class FakeAudioContext {
  currentTime = 0;
  sampleRate = 48000;
  state = "running";
  destination = anyNode();
  constructor() {
    return new Proxy(this, {
      get: (t, k) => (k in t ? (t as unknown as Record<PropertyKey, unknown>)[k] : anyNode()),
    });
  }
  createOscillator(): unknown {
    beepNotes++;
    return anyNode();
  }
  createBufferSource(): unknown {
    const src: FakeSource & Record<string, unknown> = {
      buffer: null,
      onended: null,
      connect: () => anyNode(),
      disconnect: () => {},
      stop: () => {},
      start: () => {
        // Les tampons de bruit de l'habillage radio n'ont pas d'étiquette.
        if (src.buffer?.tag) {
          plays.push(src.buffer.tag);
          lastSource = src;
        }
      },
    };
    return src;
  }
  createBuffer(_ch: number, length = 1): unknown {
    // Tampon fabriqué par l'app : seul l'assemblage des annonces chiffrées en crée un
    // qui porte de la voix (les autres sont des bruits de l'habillage radio).
    const data = new Float32Array(length);
    const buf: { tag?: string } & Record<string, unknown> = {
      getChannelData: () => data,
      copyToChannel: () => {
        buf.tag = "cloud:assemblée";
      },
      length,
      duration: 0,
      sampleRate: 48000,
      numberOfChannels: 1,
    };
    return buf;
  }
  async decodeAudioData(bytes: ArrayBuffer): Promise<unknown> {
    const tag = Buffer.from(new Uint8Array(bytes)).toString("utf8");
    // Un quart de seconde de « voix » : le recollage rogne le silence, pas le son.
    const data = new Float32Array(12000).fill(0.5);
    return { tag, length: data.length, duration: 0.25, sampleRate: 48000, numberOfChannels: 1, getChannelData: () => data };
  }
  resume() {
    return Promise.resolve();
  }
}

/** Cache disque de Piper (par voix, comme le backend) ; `piperFails` : moteur en panne. */
const piperDisk = new Set<string>();
let piperFails = false;
/** Phrases demandées à Piper comme préparées d'avance (priorité basse). */
const piperPrep = new Set<string>();
/** Temps que Piper fait perdre à chaque phrase (ms) : PC saturé. */
let piperSlowMs = 0;

let nextCb = 1;
let nextEvent = 1;
/** Abonnements `live-data` actifs (service coach). */
const liveListeners = new Set<number>();
let listenGate: Deferred<void> | null = null;

async function fakeInvoke(cmd: string, args: Record<string, unknown> = {}): Promise<unknown> {
  switch (cmd) {
    case "tts_synthesize": {
      if (piperFails) throw new Error("piper absent");
      const text = String(args.text);
      const key = typeof args.cacheKey === "string" ? `${String(args.voiceId ?? "")}|${args.cacheKey}` : "";
      if (key && piperDisk.has(key)) return enc(`piper:${text}`);
      if (piperSlowMs) {
        const now = Date.now.bind(Date);
        const lost = piperSlowMs;
        Date.now = () => now() + lost;
      }
      piperCalls.push(text);
      if (args.prep === true) piperPrep.add(text);
      if (key) piperDisk.add(key);
      return enc(`piper:${text}`);
    }
    case "tts_piper_cache_missing":
      return (args.keys as string[]).filter((k) => !piperDisk.has(`${String(args.voiceId ?? "")}|${k}`));
    case "tts_cloud_synthesize": {
      const body = args.body as { input?: string };
      const text = String(body?.input ?? "");
      const key = typeof args.cacheKey === "string" ? args.cacheKey : "";
      if (key && cloudCache.has(key)) return { audio: enc(`cloud:${text}`), cached: true };
      if (!instantCloud) {
        const done = deferred<void>();
        cloudRequests.push({ text, done });
        await done.promise;
      }
      if (key) cloudCache.set(key, text);
      return { audio: enc(`cloud:${text}`), cached: false };
    }
    case "tts_cloud_cache_missing":
      return (args.keys as string[]).filter((k) => !cloudCache.has(k));
    case "ai_get_provider_key":
      return "sk-test";
    case "plugin:event|listen": {
      const id = nextEvent++;
      if (listenGate) await listenGate.promise;
      if (args.event === "live-data") liveListeners.add(id);
      return id;
    }
    default:
      return null;
  }
}

function installFakes() {
  const w = {
    __TAURI_INTERNALS__: { invoke: fakeInvoke, transformCallback: () => nextCb++ },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (_e: string, id: number) => liveListeners.delete(id) },
    AudioContext: FakeAudioContext,
  };
  (globalThis as unknown as { window: unknown }).window = w;
}

/** Laisse filer les promesses et minuteries en attente. */
async function settle() {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
}

/** Fin naturelle de la lecture en cours. */
async function endPlayback() {
  const src = lastSource;
  lastSource = null;
  src?.onended?.();
  await settle();
}

/** Répond à la requête en ligne en attente pour `text` (la plus ancienne). */
async function answerCloud(text: string) {
  const i = cloudRequests.findIndex((r) => r.text.includes(text));
  if (i >= 0) cloudRequests.splice(i, 1)[0].done.resolve();
  await settle();
}

/** « Préparer la voix » pour ces phrases (le faux service répond tout de suite). */
async function prepare(texts: string[]) {
  const { code, rate, texts: phrases } = cloudPrepTexts(texts, "fr");
  instantCloud = true;
  try {
    await runCloudPrep(await planCloudPrep(phrases, code, rate));
  } finally {
    instantCloud = false;
  }
}

/** `alertsLocal` : réglage « Alertes en voix locale » (alertes, spotter, coach en Piper). */
async function reset(alertsLocal: boolean) {
  cancelSpeech();
  clearSpeechCache();
  await settle();
  // Requêtes d'un cas précédent : libérées (résultat ignoré).
  for (const r of cloudRequests) r.done.resolve();
  await settle();
  cloudRequests = [];
  plays = [];
  piperCalls = [];
  lastSource = null;
  cloudCache.clear();
  piperDisk.clear();
  await updateCloudVoice({ alertsLocal, numbers: "alerts" });
}

const engineOf = (tag: string) => tag.split(":")[0];

// ── Cas ──────────────────────────────────────────────────────────────────────

/** Visite guidée (D-58) : toujours Derek sur le PC, jamais le réseau, même avec Allan. */
async function tourSuite() {
  section("voix — visite guidée (Derek seul)");
  await reset(false);
  await updateCloudVoice({ enabled: true });
  const tourText = "Voici les 15 étapes de la visite, menu par menu.";
  plays = [];
  narrate(tourText, "fr");
  await settle();
  await endPlayback();
  eq(plays.map(engineOf), ["piper"], "visite guidée : Derek, même avec la voix en ligne");
  eq(cloudRequests.length, 0, "visite guidée : jamais le réseau");
  await updateCloudVoice({ enabled: false });
  const { legacyFingerprint, speech } = await onboardingClipFingerprint("tourPlay", fr.tour.playVoice, "fr");
  eq(legacyFingerprint, undefined, "une ancienne piste de lancement ne valide pas la nouvelle prononciation");
  eq(speech.includes("Leu Mant ultimeïte"), true, "la piste de lancement dit « leu man », Ultimate à l'anglaise");
  const detected = await onboardingClipFingerprint("detected", fr.onboardingVoice.detected, "fr");
  eq(detected.speech.includes("Leu Mant ultimeïte"), true, "l'écran de détection dit le nom du jeu pareil");
  eq((await onboardingClipFingerprint("welcome", fr.onboardingVoice.welcome, "fr")).legacyFingerprint !== undefined, true, "les pistes sans le nom du jeu restent valables");
  plays = [];
  narrate(tourText, "fr", { tag: "cartesia:enregistrement" } as unknown as AudioBuffer);
  await settle();
  await endPlayback();
  eq(plays, ["cartesia:enregistrement"], "piste embarquée jouée sur la sortie audio");
}

/** Test du micro au premier lancement : réponse enregistrée dite à la radio, bips compris. */
async function firstRunReplySuite() {
  section("voix — réponses du test micro à la radio");
  const realFetch = globalThis.fetch;
  const manifests: Record<string, Record<string, string>> = {};
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    const code = url.split("/")[3];
    return url.endsWith("manifest.json")
      ? { ok: true, json: async () => manifests[code] ?? {} }
      : { ok: true, arrayBuffer: async () => new TextEncoder().encode(`piste:${code}`).buffer };
  }) as unknown as typeof fetch;
  try {
    for (const [lang, dict] of Object.entries({ fr, en, es, de, it, pt })) {
      await reset(false);
      const text = dict.onboardingVoice.testRadio;
      manifests[lang] = { testRadio: (await onboardingClipFingerprint("testRadio", text, lang)).fingerprint };
      beepNotes = 0;
      eq(await playFirstRunReply("testRadio", lang, text), true, `${lang} : piste à jour trouvée`);
      await settle();
      eq(plays, [`piste:${lang}`], `${lang} : piste jouée par la radio`);
      eq(beepNotes, 1, `${lang} : bip d'ouverture`);
      await endPlayback();
      eq(beepNotes, 3, `${lang} : double bip de fin`);
    }
    await reset(false);
    eq(await playFirstRunReply("testRadio", "fr", "Texte changé"), false, "piste périmée : à l'appelant de la dire");
    await playFirstRunReply("testRadio", "fr", fr.onboardingVoice.testRadio);
    await settle();
    beepNotes = 0;
    stopOnboardingNarration();
    await endPlayback();
    eq(beepNotes, 0, "écran quitté : réponse coupée, sans bip de fin");
  } finally {
    globalThis.fetch = realFetch;
  }
}

function routeSuite() {
  section("voix — prononciation des mots anglais (FR)");
  // Prononciation propre aux voix locales (Piper) : les voix Cartesia lisent déjà bien « drive-through ».
  eq(localPronunciation("Drive-through pour excès de vitesse", "fr"), "draïve frou pour excès de vitesse", "drive-through dit « draïve frou » par Piper");
  eq(localPronunciation("face aux autres pilotes", "fr"), "face aux zautres pilotes", "liaison « aux autres »");
  eq(localPronunciation("Melde dich mit Steam an, LMU Stats Viewer", "de"), "Melde dich mit Stiem an, LMU Stäts Wiuer", "noms anglais lus par la voix allemande");
  eq(localPronunciation("Sign in with Steam", "en"), "Sign in with Steam", "anglais : rien à corriger");
  eq(localPronunciation("Pénalité drive thru", "fr"), "Pénalité draïve frou", "drive thru aussi");
  eq(localPronunciation("Le Mans. Ton record aux 24 Heures du Mans", "fr"), "Le Mant. Ton record aux 24 Heures du Mant", "Le Mans dit « Le Mant » (« ment ») par Piper");
  eq(localPronunciation("Lance Le Mans Ultimate.", "fr"), "Lance Leu Mant ultimeïte.", "Le Mans Ultimate : « leu man ultimeïte »");
  eq(localPronunciation("Leuman ultimète et Leu ment ultimète", "fr"), "Leu Mant ultimeïte et Leu Mant ultimeïte", "graphies de normalizeForTts et de la visite rattrapées");
  eq(localPronunciation("Le spotter et les Spotters", "fr"), "Le sspotteur et les Sspotteurs", "spotter dit « spoteur »");
  eq(localPronunciation("Tes widgets et le widget", "fr"), "Tes oui-djètes et le oui-djète", "widget dit « widgète », sans liaison");
  eq(localPronunciation("Les overlays, l'overlay, Overlays", "fr"), "Les oveurlait, l'oveurlait, Oveurlait", "overlay dit « oveurlait »");
  eq(localPronunciation("Les oveurlaid.", "fr"), "Les oveurlait.", "graphie « oveurlaid » de normalizeForTts rattrapée");
  eq(localPronunciation("Relie l'app à OBS.", "fr"), "Relie l'app à hoh-bé-hesse.", "OBS dit « oh-bé-hesse », sans liaison");
  eq(localPronunciation("Tes setups et ton setup", "fr"), "Tes setup et ton setup", "setups : s du pluriel muet");
  eq(localPronunciation("Environ 60 Mo, 1,8 Mo. Mode", "fr"), "Environ 60 M.O, 1,8 M.O. Mode", "Mo dit « M.O » après un nombre seulement");
  eq(localPronunciation("The spotter widgets", "en"), "The spotter widgets", "mots anglais : FR seulement");
  eq(localPronunciation("P3, sur le podium.", "fr"), "P3, sur le podiome.", "podium dit « podiome » par Piper");
  eq(localPronunciation("Les modes de jeu, les codes, les Périodes.", "fr"), "Les moddes de jeu, les coddes, les Périoddes.", "pluriels en -odes : « o » ouvert");
  eq(localPronunciation("Deux méthodes, des robes.", "fr"), "Deux métoddes, des robbes.", "méthodes sans « th » anglais, pluriels en -obes");
  eq(localPronunciation("Le mode expert, une note, des roses.", "fr"), "Le mode expert, une note, des roses.", "singulier et autres finales inchangés");
  eq(localPronunciation("Game modes", "en"), "Game modes", "règle -odes : FR seulement");
  eq(localPronunciation("On the podium at Le Mans", "en"), "On the podium at Le Mans", "règles FR seulement");
  // Étude de diction (2026-12-15) : graphies choisies à l'écoute.
  eq(localPronunciation(normalizeForTts("Je suis ton ingénieur dans LMU Stats Viewer.", "fr"), "fr"), "Jeu suis ton ingénieur dans L M U State vioueur.", "LMU Stats Viewer après normalizeForTts");
  eq(localPronunciation("Mémoire de LMU, rien en ABS, UAC et JSON.", "fr"), "Mémoire de L M U, rien en A B S, U A C et Djizaune.", "sigles épelés, JSON « djizaune »");
  eq(localPronunciation("L'undercut, l'Overcut, les tokens, Replays, un stint, le dashboard, le chat, la BoP.", "fr"), "L'eun-deur-keutt, l'Oh-veur-keutt, les tokeun, Riplay, un stinnte, le dashbord, le tchate, la Bope.", "mots anglais : graphies retenues, majuscule gardée, pluriel muet");
  eq(localPronunciation("Windows, OpenAI, Anthropic, YouTube, Cartesia, Derek, Piper, Allan.", "fr"), "Ouine-dauze, Ho-peune hé-aïe, Antropique, Ioutube, Cartésia, Dé-rèque, Paillepeur, Allane.", "noms de services et de voix");
  eq(localPronunciation("Circuit de la Sarthe : Toyota, Aston Martin, Glickenhaus, McLaren, Lexus.", "fr"), "Circuit de la Sarte : Toh-yota, Asstonne Martine, Glickeunhaus, MacLaren, Lexusse.", "circuit et marques");
  eq(localPronunciation("Martin, P3. Un achat. Le chateau.", "fr"), "Martin, P3. Un achat. Le chateau.", "mots voisins intacts (Martin seul, achat)");
  eq(localPronunciation("LMU replay on Windows", "en"), "LMU replay on Windows", "graphies de l'étude : FR seulement");
  eq(normalizeForTts("Pénalité drive-through", "fr"), "Pénalité drive-through", "texte des voix Cartesia inchangé (paquet de voix)");
  eq(normalizeForTts("Drive-through penalty", "en"), "Drive-through penalty", "anglais inchangé");
  eq(
    normalizeForTts("Ce mod a été fait pour LMU 1.4.2, vous avez LMU 1.5.", "fr"),
    "Ce mod a été fait pour LMU 1 point 4 point 2, vous avez LMU 1 point 5.",
    "numéros de version : « point », pas « virgule »",
  );
  eq(normalizeForTts("Écart de 0.5 seconde", "fr"), "Écart de 0 virgule 5 seconde", "décimale ordinaire : toujours « virgule »");
  eq(normalizeForTts("Hecho para LMU 1.4.2 (v0.86)", "es"), "Hecho para LMU 1 punto 4 punto 2 (v0 punto 86)", "versions en espagnol");
  eq(localPronunciation("Je te reçois cinq sur cinq.", "fr"), "Jeu te reçois cinq sur cinq.", "Je en voix locale : voyelle de « jeu » sans pause");
  eq(normalizeForTts("Je te reçois cinq sur cinq.", "fr"), "Je te reçois cinq sur cinq.", "La clé du pack Cartesia conserve « Je »");
  eq(tourPronunciation("Les setups et les overlays.", "fr-FR"), "Les setup et les oveurlé.", "pluriels anglais sans consonne finale ajoutée");
  eq(tourPronunciation("Les oveurlaid.", "fr"), "Les oveurlé.", "ancienne transcription sans d final");
  eq(tourPronunciation("Setups and overlays.", "en"), "Setups and overlays.", "narration anglaise inchangée");

  section("voix — corrections de prononciation du joueur (D-58)");
  const rules = [{ from: "Mans", to: "Manz" }, { from: "Le Mans", to: "Le Man" }, { from: "Ferrari", to: "Férari" }];
  eq(applyPronunciationRules("Le Mans, puis Mans seul.", rules), "Le Man, puis Manz seul.", "l'expression la plus longue d'abord");
  eq(applyPronunciationRules("FERRARI devant, Ferraris derrière.", rules), "Férari devant, Ferraris derrière.", "mot entier, majuscules ignorées");
  eq(applyPronunciationRules("Écart : 1.2 s", [{ from: "s", to: "secondes" }]), "Écart : 1.2 secondes", "lettre seule : mot entier seulement");
  eq(applyPronunciationRules("Pénalité (5 s)", [{ from: "(5 s)", to: "de cinq secondes" }]), "Pénalité de cinq secondes", "caractères spéciaux pris tels quels");
  initPronunciations(JSON.stringify({ fr: [{ from: "Porsche", to: "Porche" }, { from: "", to: "x" }], en: [{ from: "Porsche", to: "Porsha" }] }));
  eq(pronunciationRules("fr-FR").length, 1, "règle vide écartée au chargement");
  eq(localPronunciation("La Porsche sur le podium", "fr"), "La Porche sur le podiome", "correction du joueur, puis règles de l'app");
  eq(localPronunciation("The Porsche", "en"), "The Porsha", "chaque langue ses corrections");
  eq(normalizeForTts("La Porsche", "fr"), "La Porsche", "voix en ligne : texte inchangé");
  initPronunciations("{abîmé");
  eq(localPronunciation("La Porsche", "fr"), "La Porsche", "JSON abîmé : aucune correction");

  section("voix — route de la voix en ligne (pur)");
  eq(cloudModeFor("normal", false, true), "live", "alertes locales : une info passe en ligne");
  eq(cloudModeFor("critical", false, true), "off", "alertes locales : une alerte reste en Piper (ancien comportement)");
  eq(cloudModeFor("spotter", false, true), "off", "alertes locales : spotter en Piper");
  eq(cloudModeFor("coach", false, true), "off", "alertes locales : coach par virage en Piper");
  eq(cloudModeFor("critical", true, true), "live", "une réponse au pilote passe en ligne");
  eq(cloudModeFor("critical", false, false), "cached", "défaut : alerte en voix en ligne, préparée seulement");
  eq(cloudModeFor("coach", false, false), "cached", "défaut : coach préparé seulement");
  eq(cloudModeFor("spotter", false, false), "cached", "défaut : spotter jamais sur le réseau");
}

async function twoVoicesSuite() {
  section("voix — une seule voix (retour 2026-10-16)");

  // « Alertes en voix locale » (ancien comportement, gardé en réglage) : deux voix.
  await reset(true);
  speak("Drapeau jaune, attention", "fr", "critical");
  await settle();
  await endPlayback();
  speak("Pneus froids", "fr", "normal");
  await settle();
  await answerCloud("Pneus froids");
  await endPlayback();
  eq(plays.map(engineOf), ["piper", "cloud"], "alertes locales : l'alerte en Piper, l'info en ligne (deux voix, voulu)");

  // Défaut, rien de préparé : l'alerte n'attend jamais le réseau → Piper.
  await reset(false);
  speak("Drapeau jaune, attention", "fr", "critical");
  await settle();
  eq(cloudRequests.length, 0, "alerte non préparée : aucune requête au moment de parler");
  await endPlayback();
  eq(plays.map(engineOf), ["piper"], "alerte non préparée : Piper tout de suite");

  // Défaut, voix préparée : alerte, info et coach dans la même voix.
  await reset(false);
  await prepare(["Drapeau jaune, attention", "Virage quatre, freine plus tard", "Bien reçu", "Voiture à gauche"]);
  speak("Drapeau jaune, attention", "fr", "critical");
  await settle();
  await endPlayback();
  speak("Pneus froids", "fr", "normal");
  await settle();
  await answerCloud("Pneus froids");
  await endPlayback();
  speak("Virage quatre, freine plus tard", "fr", "coach");
  await settle();
  await endPlayback();
  eq(plays.map(engineOf), ["cloud", "cloud", "cloud"], "préparée : une seule voix");

  // Accusé de l'ingénieur (`announce`, critique) : même voix une fois préparé.
  plays = [];
  announce("Bien reçu", "fr");
  await settle();
  await endPlayback();
  eq(plays.map(engineOf), ["cloud"], "l'accusé « bien reçu » préparé dans la même voix");

  // « Tester » de la voix locale : Piper, même voix en ligne active.
  plays = [];
  previewVoice("Test radio", "fr", { localOnly: true });
  await settle();
  await endPlayback();
  eq(plays, ["piper:Test radio"], "le test de la voix locale reste en Piper");

  // Spotter préparé : voix en ligne tout de suite, sans requête.
  plays = [];
  await prewarmSpeech(["Voiture à gauche"], "fr");
  speak("Voiture à gauche", "fr", "spotter");
  await settle();
  eq(cloudRequests.length, 0, "spotter préparé : aucune requête au moment de parler");
  await endPlayback();
  eq(plays, ["cloud:Voiture à gauche"], "spotter préparé : voix en ligne, sans attente");

  // Spotter pas préparé : Piper, sans jamais interroger le service.
  plays = [];
  speak("Voiture à droite", "fr", "spotter");
  await settle();
  await endPlayback();
  eq(plays, ["piper:Voiture à droite"], "spotter non préparé : Piper tout de suite");
  // PC saturé : seule une phrase préparée d'avance reste en priorité basse.
  ok(piperPrep.has("Voiture à gauche"), "phrase préparée d'avance : annoncée comme telle à Piper");
  ok(!piperPrep.has("Voiture à droite"), "phrase à dire : Piper passe devant les autres programmes");
  // Prête 8 s trop tard : l'alerte de l'instant se tait, l'information reste dite, la file repart.
  const realNow = Date.now;
  piperSlowMs = 8000;
  plays = [];
  speak("Deux voitures à gauche", "fr", "spotter");
  await settle();
  speak("La pluie arrive bientôt", "fr", "critical");
  await settle();
  await endPlayback();
  piperSlowMs = 0;
  Date.now = realNow;
  eq(plays, ["piper:La pluie arrive bientôt"], "alerte de l'instant prête trop tard : pas dite, la suivante oui");
  eq(cloudRequests.length, 0, "spotter non préparé : aucune requête");

  // Annonce chiffrée urgente : recollée à partir des morceaux préparés.
  await reset(false);
  const live = (fr as unknown as { live: Record<string, unknown> }).live;
  setCloudSegmentSource(() =>
    Object.keys(live)
      .filter((k) => typeof live[k] === "string" && isSegmentTemplateKey(k))
      .map((key) => ({ key, text: live[key] as string })),
  );
  speak("Carburant : environ 2 tours restants", "fr", "critical");
  await settle();
  await endPlayback();
  eq(plays.map(engineOf), ["piper"], "chiffrée, morceaux non préparés : Piper");
  plays = [];
  await prepare(cloudSegmentPrepTexts("fr"));
  speak("Carburant : environ 3 tours restants", "fr", "critical");
  await settle();
  eq(cloudRequests.length, 0, "chiffrée : aucune requête au moment de parler");
  await endPlayback();
  eq(plays, ["cloud:assemblée"], "chiffrée, morceaux préparés : voix en ligne assemblée");

  // Accueil au circuit : recollé sans requête dès que le nom du circuit est préparé.
  const arrival = (sec: string) => `Nous voilà sur Monza. Je te connais ici : ton record avec cette voiture une minute, ${sec}.`;
  plays = [];
  speak(arrival("23, 4"), "fr", "chatty", undefined, { preferAssembled: true });
  await settle();
  eq(cloudRequests.length, 1, "accueil, nom du circuit non préparé : généré en ligne");
  await answerCloud("Monza");
  await endPlayback();
  await prepare(cloudSegmentPrepTexts("fr", ["Monza"]));
  plays = [];
  speak(arrival("23, 5"), "fr", "chatty", undefined, { preferAssembled: true });
  await settle();
  eq(cloudRequests.length, 0, "accueil préparé : aucune requête au moment de parler");
  await endPlayback();
  eq(plays, ["cloud:assemblée"], "accueil préparé : voix en ligne recollée");
  plays = [];
  speak("On arrive sur Monza.", "fr", "chatty", undefined, { preferAssembled: true });
  await settle();
  eq(cloudRequests.length, 0, "accueil sans chiffre : aucune requête");
  await endPlayback();
  eq(plays, ["cloud:assemblée"], "accueil sans chiffre : recollé lui aussi");
  plays = [];
  speak(arrival("23, 6"), "fr", "chatty");
  await settle();
  eq(cloudRequests.length, 1, "même phrase sans l'option : en direct, comme les autres informations");
  await answerCloud("Monza");
  await endPlayback();
  await updateCloudVoice({ numbers: "off" });
  plays = [];
  speak(arrival("23, 7"), "fr", "chatty", undefined, { preferAssembled: true });
  await settle();
  eq(cloudRequests.length, 1, "réglage « Rien de recollé » : l'accueil part en ligne");
  await answerCloud("Monza");
  await endPlayback();

  // Banc d'écoute : la liste affichée est celle que « Préparer la voix » génère.
  const list = buildPrepList("fr", (k) => k, live, ["Monza"]);
  eq(new Set(list.all).size, list.all.length, "liste du banc : sans doublon");
  eq(list.all.includes("Monza"), true, "liste du banc : noms de circuit compris");
  eq(list.segments.every((x) => list.all.includes(x)), true, "liste du banc : tous les morceaux");
  eq(list.phrases.length > 200, true, "liste du banc : toutes les phrases fixes");
  eq(list.phrases.every((x) => list.all.includes(x)), true, "liste du banc : aucune phrase fixe oubliée");
  // Comme le bouton « Préparer la voix » : la liste telle quelle (morceaux à chiffre compris, « L M P 2 »).
  instantCloud = true;
  try {
    await runCloudPrep(await planCloudPrep(list.all, list.code, list.rate));
  } finally {
    instantCloud = false;
  }
  eq((await cloudCacheMissing(list.all, list.code, list.rate)).length, 0, "liste du banc : toute préparée d'un coup");
  plays = [];
  eq(await playBench("Monza", "fr", "cloud", true), true, "morceau écouté depuis le banc");
  eq(cloudRequests.length, 0, "écoute du banc : aucune requête");
  await endPlayback();
  eq(plays, ["cloud:Monza"], "morceau du banc : lu dans le cache de la voix en ligne");

  // Préparation complète lancée par le bouton : les alertes passent en voix IA.
  await reset(true);
  const alert = cloudPrepTexts(["Voiture à gauche"], "fr");
  const runFromButton = async () => {
    instantCloud = true;
    try {
      await runCloudPrep(await planCloudPrep(alert.texts, alert.code, alert.rate), { freeLocalAlerts: true });
    } finally {
      instantCloud = false;
    }
  };
  await prepare(["Voiture à droite"]);
  eq(cloudVoiceSnapshot().settings.alertsLocal, true, "préparation hors bouton : réglage intact");
  await runFromButton();
  eq(cloudVoiceSnapshot().settings.alertsLocal, false, "tout généré : « Alertes en voix locale » coupé");
  plays = [];
  speak("Voiture à gauche", "fr", "spotter");
  await settle();
  eq(cloudRequests.length, 0, "alerte après préparation : aucune requête");
  await endPlayback();
  eq(plays, ["cloud:Voiture à gauche"], "alerte après préparation : voix IA");
  await updateCloudVoice({ alertsLocal: true });
  await runFromButton();
  eq(cloudVoiceSnapshot().settings.alertsLocal, true, "réactivé par le pilote, rien à générer : son choix tient");
  setCloudSegmentSource(null);
}

/** Phrases gardées sur disque par la voix locale : relues sans la refaire, même après une panne. */
async function piperDiskSuite() {
  section("voix — phrases locales gardées sur disque");
  await reset(false);
  const say = async (text: string) => {
    clearSpeechCache();
    piperCalls = [];
    plays = [];
    speak(text, "fr", "spotter");
    await settle();
    await endPlayback();
    return piperCalls;
  };
  eq(await say("Je garde la phrase"), ["Jeu garde la phrase"], "première fois : voix locale, prononciation corrigée");
  eq(await say("Je garde la phrase"), [], "ensuite : relue sur disque");
  const size = piperDisk.size;
  await say("Carburant pour 3 tours");
  eq(piperDisk.size, size, "phrase chiffrée : pas de fichier");
  // Une seule voix locale par langue (2026-12-11) : un ancien choix enregistré est ignoré.
  configureVoice({ piperByLang: { fr: "autre-voix" }, speakerByLang: { fr: 1 } });
  eq(await say("Je garde la phrase"), [], "ancien choix de voix ignoré : Derek garde ses phrases");
  configureVoice({ piperByLang: {}, speakerByLang: {} });
  piperFails = true;
  await say("Phrase jamais dite");
  piperFails = false;
  eq(await say("Phrase jamais dite"), ["Phrase jamais dite"], "voix en panne : rien de faux gardé");
}

/** Phrases prêtes (D-134) : le fichier audio reste en mémoire, peu de sons décodés. */
async function phraseCacheSuite() {
  section("voix — phrases prêtes, gardées compressées");
  type Sound = { from: string };
  let decodes = 0;
  const ctx = {
    async decodeAudioData(bytes: ArrayBuffer): Promise<Sound> {
      decodes++;
      const from = new TextDecoder().decode(bytes);
      if (from === "abîmé") throw new Error("illisible");
      structuredClone(bytes, { transfer: [bytes] }); // comme le navigateur : tampon vidé
      return { from };
    },
  };
  const file = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
  const cache = new PhraseCache<Sound>();
  cache.set("a", file("gauche"));
  eq(decodes, 0, "rien de décodé à l'avance");
  const first = await cache.get(ctx, "a");
  eq(first?.from, "gauche", "décodée au moment de parler");
  eq((await cache.get(ctx, "a")) === first && decodes === 1, true, "répétée aussitôt : même son, sans redécoder");
  for (let i = 0; i < DECODED_MAX; i++) {
    cache.set(`k${i}`, file(`p${i}`));
    await cache.get(ctx, `k${i}`);
  }
  decodes = 0;
  eq((await cache.get(ctx, "a"))?.from, "gauche", "sortie des sons décodés : toujours prête, fichier intact");
  eq(decodes, 1, "elle est redécodée, pas refaite");
  cache.set("x", file("abîmé"));
  eq(await cache.get(ctx, "x"), null, "fichier illisible : rien à jouer");
  eq(cache.has("x"), false, "et il est oublié");
  const late = cache.get(ctx, "k0");
  cache.delete("k0");
  await late;
  eq(await cache.get(ctx, "k0"), null, "oubliée pendant le décodage : elle ne revient pas");
  cache.clear();
  eq(cache.size, 0, "cache vidé");
}

async function duplicateSuite() {
  section("voix — chaque annonce dite une fois");

  // La même phrase revient pendant la synthèse de la première.
  await reset(false);
  speak("Écart devant, une seconde", "fr", "normal");
  await settle();
  speak("Écart devant, une seconde", "fr", "normal");
  await settle();
  eq(cloudRequests.length, 1, "une seule requête pour la phrase en double");
  await answerCloud("Écart devant");
  await endPlayback();
  await settle();
  await endPlayback();
  eq(plays.length, 1, "phrase revenue pendant sa synthèse : dite une fois");

  // Alerte pendant la synthèse d'une info : elle passe devant, l'info suit une
  // fois, sans « Je répète » (jamais entendue) ni seconde requête payée.
  await reset(true);
  speak("Pneus froids", "fr", "normal", undefined, { replayPrefix: "Je répète," });
  await settle();
  speak("Crevaison !", "fr", "critical");
  await settle();
  eq(plays, ["piper:Crevaison !"], "l'alerte n'attend pas la réponse du service");
  await answerCloud("Pneus froids");
  eq(plays.length, 1, "l'info devancée ne démarre pas par-dessus l'alerte");
  await endPlayback();
  eq(plays, ["piper:Crevaison !", "cloud:Pneus froids"], "puis l'info, une seule fois, sans « Je répète »");
  eq(cloudRequests.length, 0, "aucune seconde requête pour l'info devancée");
  await endPlayback();

  // `announce` pendant une requête : dite tout de suite, l'ancienne jamais.
  await reset(true);
  speak("Pneus froids", "fr", "normal");
  await settle();
  announce("Statut : P3", "fr");
  await settle();
  eq(plays, ["piper:Statut : P 3"], "announce ne reste plus bloquée derrière la requête annulée");
  await answerCloud("Pneus froids");
  await endPlayback();
  await settle();
  eq(plays.length, 1, "la requête annulée ne joue jamais");
}

/** `onHeard` : la question des chronos n'est marquée posée qu'entendue jusqu'au bout. */
async function heardSuite() {
  section("voix — annonce entendue jusqu'au bout");
  let heard = 0;
  const onHeard = () => heard++;

  await reset(true);
  speak("Pneus froids", "fr", "normal", undefined, { onHeard });
  await settle();
  await answerCloud("Pneus froids");
  eq(heard, 0, "en cours de lecture : pas encore");
  await endPlayback();
  eq(heard, 1, "lue jusqu'au bout : entendue");

  heard = 0;
  await reset(true);
  speak("Pneus froids", "fr", "normal", undefined, { onHeard });
  await settle();
  await answerCloud("Pneus froids");
  speak("Crevaison !", "fr", "critical");
  await settle();
  await endPlayback();
  await settle();
  eq(heard, 0, "coupée par une alerte, sans reprise : pas entendue");

  heard = 0;
  await reset(true);
  speak("Pneus froids", "fr", "normal", undefined, { onHeard, replayPrefix: "Je répète," });
  await settle();
  await answerCloud("Pneus froids");
  speak("Crevaison !", "fr", "critical");
  await settle();
  await endPlayback();
  eq(heard, 0, "coupée : pas encore entendue");
  await answerCloud("Pneus froids");
  await endPlayback();
  eq(heard, 1, "reprise jusqu'au bout : entendue");
}

/** Paliers de chrono : un échec réseau se voit (retenté), un combo inconnu non. */
async function tierLoadSuite() {
  section("paliers — échec réseau distingué d'une absence");
  const rejects = async (get: Parameters<typeof loadPaceTiers>[2]) =>
    loadPaceTiers("Spa", "GT3", get).then(
      () => false,
      () => true,
    );
  const offline = (() => Promise.reject(new Error("hors ligne"))) as NonNullable<Parameters<typeof loadPaceTiers>[2]>;
  eq(await rejects(offline), true, "réseau coupé : rejet, l'appelant retentera");
  const unknown = (() => Promise.resolve(null)) as NonNullable<Parameters<typeof loadPaceTiers>[2]>;
  eq(await loadPaceTiers("Spa", "GT3", unknown), null, "404 : une réponse, pas d'erreur");
  const combos = { combos: [{ track: "Spa", track_course: "Spa", car_class: "GT3" }] };
  const detailDown = ((route: string) => (route === "combos" ? Promise.resolve(combos) : Promise.reject(new Error("hors ligne")))) as unknown as NonNullable<
    Parameters<typeof loadPaceTiers>[2]
  >;
  eq(await rejects(detailDown), true, "combo trouvé, détail injoignable : rejet aussi");
}

async function coachServiceSuite() {
  section("voix — service coach abonné une seule fois");
  const savedFetch = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new Error("hors ligne"))) as typeof fetch;
  try {
    // Arrêt + redémarrage pendant l'abonnement (StrictMode, Mute aller-retour).
    listenGate = deferred<void>();
    const a = startCoachService();
    stopCoachService();
    const b = startCoachService();
    listenGate.resolve();
    listenGate = null;
    await Promise.all([a, b]);
    await settle();
    eq(liveListeners.size, 1, "démarrer / arrêter / redémarrer : un seul abonnement au flux live");
    stopCoachService();
    await settle();
    eq(liveListeners.size, 0, "arrêt : plus aucun abonnement");

    // Arrêt pendant l'abonnement : rien ne reste.
    listenGate = deferred<void>();
    const c = startCoachService();
    stopCoachService();
    listenGate.resolve();
    listenGate = null;
    await c;
    await settle();
    eq(liveListeners.size, 0, "arrêté pendant l'abonnement : aucun abonnement fantôme");
  } finally {
    globalThis.fetch = savedFetch;
  }
}

/** Sonie égalisée : mesure (approximation BS.1770) et gain borné, fonctions pures. */
function loudnessSuite() {
  section("voix — sonie égalisée entre les sources");
  const sr = 48000;
  const sine = (amp: number, seconds: number, hz = 1000) =>
    Float32Array.from({ length: Math.round(sr * seconds) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / sr));
  // Référence BS.1770 : sinus 997 Hz à 0 dBFS crête, mono → ≈ −3,01 LUFS.
  approx(measureLufs([sine(1, 2, 997)], sr), -3.01, 0.15, "sinus 1 kHz pleine échelle ≈ −3 LUFS");
  approx(measureLufs([sine(0.1, 2, 997)], sr), -23.01, 0.15, "−20 dB de niveau → −20 LU");
  eq(measureLufs([new Float32Array(sr)], sr), -Infinity, "silence : sonie −∞");
  // Les silences d'une phrase ne tirent pas la mesure vers le bas (portes).
  const padded = new Float32Array(sr * 4);
  padded.set(sine(0.1, 2, 997), sr);
  approx(measureLufs([padded], sr), -23.01, 1, "silences autour de la phrase ignorés");
  // Deux sources de niveaux différents arrivent au même niveau après gain.
  const quiet = sine(0.1, 2, 997);
  const loud = sine(0.8, 2, 997);
  const gQ = normalizeGainFor([quiet], sr);
  const gL = normalizeGainFor([loud], sr);
  approx(measureLufs([quiet.map((v) => v * gQ)], sr), TARGET_LUFS, 0.2, "source faible ramenée à la cible");
  approx(measureLufs([loud.map((v) => v * gL)], sr), TARGET_LUFS, 0.2, "source forte ramenée à la cible");
  // Bornes.
  eq(loudnessGain(-Infinity, 0, 2), 1, "silence : aucun gain");
  eq(loudnessGain(-60, 0.001, 2), MAX_BOOST, "phrase très faible : gain plafonné");
  eq(loudnessGain(-30, 0.2, 0.3), 1, "phrase très courte : jamais amplifiée");
  ok(loudnessGain(-5, 1, 0.3) < 1, "phrase très courte mais trop forte : quand même atténuée");
  eq(loudnessGain(10, 1, 2), MIN_GAIN, "atténuation plafonnée");
  approx(loudnessGain(-30, 0.5, 2), PEAK_CEILING / 0.5, 1e-9, "gain limité par la crête : pas d'écrêtage");
  eq(loudnessGain(-30, 0.95, 2), 1, "crête déjà haute : ni gain ni baisse");
}

export async function run() {
  loudnessSuite();
  routeSuite();
  installFakes();
  await initCloudVoice(JSON.stringify({ enabled: true, provider: "openai", voice: "ash" }));
  await twoVoicesSuite();
  await phraseCacheSuite();
  await duplicateSuite();
  await heardSuite();
  await tierLoadSuite();
  await coachServiceSuite();
  await tourSuite();
  await firstRunReplySuite();
  cancelSpeech();
  await piperDiskSuite();
  cancelSpeech();
}
