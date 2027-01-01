/**
 * Synthèse vocale (Web Speech API) pour les annonces de la page Live.
 *
 * Deux axes de qualité :
 *  - **Timbre** : on privilégie les voix neuronales « Natural » exposées par
 *    WebView2/Edge (nettement meilleures que les voix SAPI robotiques), puis une
 *    voix masculine selon une heuristique de nom. On ne dégrade plus le `pitch`
 *    des voix neuronales.
 *  - **Diffusion** : file d'attente à **priorité + fraîcheur**. Une annonce
 *    critique (drapeau, pénalité, carburant) interrompt une annonce bavarde en
 *    cours ; les callouts périmés (chronos en retard) sont **abandonnés** plutôt
 *    qu'empilés — en course, une info en retard est pire que pas d'info.
 */

import {
  radioStart,
  radioEnd,
  radioInterrupt,
  cancelRadio,
  radioOn,
  radioVoiceChain,
  styleVoiceBuffer,
  pitwallActive,
  audioContext,
  audioOutput,
  setMasterVolume,
  MAX_VOICE_VOLUME,
} from "@/lib/radioFx";
import { invoke } from "@tauri-apps/api/core";
import { normalizeGainFor } from "@/lib/loudness";
import { ambienceFits } from "@/lib/pitAmbience";
import { PhraseCache } from "@/lib/phraseCache";
import i18n from "i18next";
import { dictLang } from "@/i18n/dicts";
import { appLog, isTauri } from "@/lib/api";
import {
  cloudAlertsLocal,
  cloudCacheMissing,
  cloudCachedAudio,
  cloudCachedAudioMany,
  cloudNumbersMode,
  cloudSynth,
  cloudVoiceOn,
  cloudVoiceReady,
  cloudVoiceTag,
  noteCloudFallback,
  sha256Hex,
} from "@/lib/cloudVoice";
import { assembleAllowed, cloudModeFor, fixedPhrases, isFixedPhrase, type CloudMode } from "@/lib/cloudVoicePrep";
import {
  assembleSegments,
  buildLexicon,
  classPieces,
  joinPcm,
  namePieces,
  segmentInventory,
  spokenNumbers,
  trimSilence,
  words99,
  type SegmentEntry,
  type SegmentLexicon,
} from "@/lib/cloudVoiceSegments";
import { RADIO_CLASSES } from "@/lib/engineer/text";
import { spokenSigles, ttsWords } from "@/lib/ttsWords";
import { agreeCounts } from "@/lib/slavicAgreement";
import { playerPronunciation } from "@/lib/pronunciation";
import { localGender } from "@/lib/speaker";
import { personaVoiceId } from "@/lib/voicePersona";
import type { BenchEngine, BenchFacts } from "@/lib/cloudVoiceBench";

export type VoicePriority = "spotter" | "critical" | "normal" | "chatty" | "coach";

/** Code langue app (2 lettres) → BCP-47. */
export const SPEECH_LANG: Record<string, string> = {
  fr: "fr-FR",
  en: "en-GB",
  es: "es-ES",
  de: "de-DE",
  it: "it-IT",
  pt: "pt-BR",
  ru: "ru-RU",
  pl: "pl-PL",
  nl: "nl-NL",
};

/** Normalise un code langue (« fr-FR » → « fr »). */
const norm = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/**
 * Portugais du Portugal (D-53) : la voix reste la langue « pt » (réglages, cache, Piper),
 * mais l'app en pt-PT parle avec une voix européenne quand le pilote n'en a pas choisi.
 */
const PT_PT_PIPER_VOICE = "pt_PT-derek";
const ptPortugal = (lang = "pt") => {
  if (norm(lang) !== "pt") return false;
  // Code nu « pt » (couche voix) : la variante est celle de l'app.
  return dictLang(lang.length > 2 ? lang : (i18n.language ?? "")) === "pt-PT";
};

/**
 * Voix Piper d'une langue : Nina si elle est choisie et parle la langue (D-60), Tiago pour
 * l'app en pt-PT, sinon celle de la langue (choisie par le backend, `default_voice_id`).
 */
function piperVoice(code: string): string | undefined {
  return personaVoiceId(code) ?? (code === "pt" && ptPortugal() ? PT_PT_PIPER_VOICE : undefined);
}

// Heuristiques de nom (les libellés varient selon l'OS / le navigateur).
const NATURAL_HINTS = ["natural", "neural", "online"];
const MALE_VOICE_HINTS = [
  "paul", "claude", "david", "mark", "george", "guy", "ryan", "thomas",
  "daniel", "guillaume", "henri", "nicolas", "stefan", "conrad", "pablo",
  "jorge", "diego", "alvaro", "remy", "male", "homme", "männlich", "hombre",
  "masculin", "giuseppe", "cosimo", "benigno", "calimero", "gianni",
  "lisandro", "rinaldo", "maschile",
];
const FEMALE_VOICE_HINTS = [
  "hortense", "julie", "denise", "zira", "hazel", "susan", "linda", "aria",
  "jenny", "helena", "laura", "sabina", "elvira", "hedda", "katja", "amala",
  "vivienne", "female", "femme", "weiblich", "mujer", "féminin", "elsa",
  "isabella", "fabiola", "fiamma", "imelda", "palmira", "pierina", "femminile",
];

let cachedVoices: SpeechSynthesisVoice[] = [];
function refreshVoices() {
  if (speechSupported()) cachedVoices = window.speechSynthesis.getVoices();
}
if (typeof window !== "undefined" && "speechSynthesis" in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
}

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Toutes les voix installées (rafraîchies si le cache est vide). */
export function listVoices(): SpeechSynthesisVoice[] {
  if (cachedVoices.length === 0) refreshVoices();
  return cachedVoices;
}

/** Voix disponibles pour une langue (vide si aucune). */
export function listVoicesForLang(lang: string): SpeechSynthesisVoice[] {
  const prefix = norm(lang);
  return listVoices().filter((v) => v.lang.toLowerCase().startsWith(prefix));
}

/** Vrai si la voix est une voix neuronale « Natural / Neural / Online ». */
export function isNaturalVoice(v: SpeechSynthesisVoice): boolean {
  const n = v.name.toLowerCase();
  return NATURAL_HINTS.some((h) => n.includes(h));
}

/**
 * Score de préférence d'une voix :
 *  - neuronale (+4) — gros gain de timbre ;
 *  - locale (+1) — pas de latence réseau, préférable en course ;
 *  - masculine (+2) sinon non-féminine (+1).
 */
function voiceScore(v: SpeechSynthesisVoice): number {
  const n = v.name.toLowerCase();
  let s = 0;
  if (NATURAL_HINTS.some((h) => n.includes(h))) s += 4;
  if (v.localService) s += 1;
  if (MALE_VOICE_HINTS.some((h) => n.includes(h))) s += 2;
  else if (!FEMALE_VOICE_HINTS.some((h) => n.includes(h))) s += 1;
  return s;
}

// Préférences utilisateur (alimentées depuis la config applicative).
// La voix préférée est mémorisée **par langue** (code 2 lettres) : une voix FR
// ne doit pas être employée pour prononcer un texte EN.
let preferredByLang: Record<string, string> = {};
/**
 * Locuteur Piper : toujours 0. Nos voix Derek n'ont qu'un locuteur (D-58) ; un ancien choix
 * enregistré (Pierre d'UPMC = 1) changerait sinon les clés du cache et des paquets de phrases.
 */
const SPEAKER = 0;
let speechRate = 1.05;
/**
 * Volume des annonces (0 – `MAX_VOICE_VOLUME`) — pour équilibrer avec le jeu.
 * Défaut à 100 % : le jeu couvrait les annonces avec l'ancien défaut de 30 %.
 */
let speechVolume = 1;
/** Moteur de synthèse : Piper neuronal embarqué (défaut) ou voix système. */
/** Langues où Piper vient d'échouer (heure de l'échec) → repli direct, sans
 *  réessayer en boucle. Réessayé après `PIPER_RETRY_MS`, et tout de suite quand
 *  une voix est téléchargée/choisie : avant, l'échec valait jusqu'au redémarrage
 *  (voix téléchargée après coup → voix système quand même). */
const piperUnavailable = new Map<string, number>();
const PIPER_RETRY_MS = 30_000;
/**
 * Dernier échec Piper par langue (heure). Un échec isolé (Piper ralenti par le jeu) ne
 * coupe plus Piper 30 s : seul un **second** échec en moins de `PIPER_RETRY_MS` le fait.
 * Avant, un seul délai dépassé envoyait 30 s d'annonces sur la voix Windows.
 */
const piperFailedAt = new Map<string, number>();
function notePiperFailure(code: string, why: string): void {
  const now = Date.now();
  const prev = piperFailedAt.get(code);
  piperFailedAt.set(code, now);
  const down = prev != null && now - prev < PIPER_RETRY_MS;
  if (down) piperUnavailable.set(code, now);
  void appLog
    .write("warn", "radio", `Piper en échec (${code}) : ${why.slice(0, 160)}${down ? " — voix système 30 s" : ""}`)
    .catch(() => {});
}
function piperDown(code: string): boolean {
  const at = piperUnavailable.get(code);
  if (at == null) return false;
  if (Date.now() - at < PIPER_RETRY_MS) return true;
  piperUnavailable.delete(code);
  return false;
}

/** Oublie les échecs Piper (voix téléchargée, supprimée ou choisie) : prochaine annonce en Piper. */
export function resetPiperAvailability() {
  piperUnavailable.clear();
  piperFailedAt.clear();
}

/** Applique les préférences utilisateur (voix par langue, vitesse, volume, moteur). */
export function configureVoice(opts: {
  voiceByLang?: Record<string, string>;
  piperByLang?: Record<string, string>;
  speakerByLang?: Record<string, number>;
  rate?: number;
  volume?: number;
}) {
  if (opts.voiceByLang !== undefined) preferredByLang = opts.voiceByLang;
  if (opts.rate !== undefined && opts.rate > 0) speechRate = opts.rate;
  if (opts.volume !== undefined) {
    speechVolume = Math.max(0, Math.min(MAX_VOICE_VOLUME, opts.volume));
    setMasterVolume(speechVolume); // voix Piper + bips
  }
  if (opts.piperByLang !== undefined || opts.speakerByLang !== undefined) resetPiperAvailability();
}

/**
 * Voix retenue pour une langue : la voix préférée de l'utilisateur **pour cette
 * langue** si elle est disponible, sinon la meilleure selon `voiceScore` parmi
 * les voix de la langue.
 */
export function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const all = listVoices();
  const preferred = preferredByLang[norm(lang)];
  if (preferred) {
    const chosen = all.find((v) => v.voiceURI === preferred);
    if (chosen) return chosen;
  }
  const langPool = listVoicesForLang(lang);
  // App en pt-PT : les voix « pt-PT » du système d'abord, les brésiliennes à défaut.
  const ptPool = ptPortugal(lang) ? langPool.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith("pt-pt")) : [];
  const pool = ptPool.length ? ptPool : langPool;
  const candidates = pool.length ? pool : all;
  if (candidates.length === 0) return null;
  return candidates.reduce((best, v) => (voiceScore(v) > voiceScore(best) ? v : best));
}

// ── File à priorité + fraîcheur ───────────────────────────────────────────────

/** Options de diffusion d'une annonce (toutes facultatives). */
export interface SpeakOpts {
  /**
   * Coupée en cours de lecture par une annonce plus urgente → redite **une**
   * fois, précédée de ce préfixe (« Je répète, »), si elle est encore fraîche.
   */
  replayPrefix?: string;
  /**
   * Annonce importante : périmée dans la file sans avoir jamais été jouée →
   * remise **une** fois en file (nouvelle durée de vie), puis abandonnée. Sans effet
   * sur une vie courte (`SHORT_TTL_MS`) : « vas-y » dit trop tard serait faux.
   */
  retryIfLost?: boolean;
  /**
   * Annonces qui se remplacent (spotter) : la nouvelle retire de la file celles du même
   * nom, sinon un vieux « libre » sortait juste après « voiture à droite ».
   */
  replaceTag?: string;
  /**
   * Annonce entendue jusqu'au bout (ni coupée, ni périmée dans la file) : pour ce qui ne
   * doit compter que si le pilote l'a vraiment entendu (question posée une seule fois).
   */
  onHeard?: () => void;
  /**
   * Tenue du canal (ms) : après cette annonce, aucune annonce non critique ne
   * démarre pendant ce délai (le spotter garde la parole).
   */
  holdChannelMs?: number;
  /** Position stéréo (−1 gauche … 0 centre … 1 droite) : spotter en stéréo, casque. */
  pan?: number;
  /**
   * Réponse au pilote (question posée, lecture d'une analyse) : voix en ligne en
   * direct malgré sa priorité critique (une alerte, elle, n'y passe que préparée).
   */
  cloudOk?: boolean;
  /**
   * Lecture hors course (bouton 🎧 du Coach IA) : la voix en ligne peut prendre son
   * temps (serveur local lent) au lieu du délai radio de 3 s.
   */
  patient?: boolean;
  /**
   * Ambiance du stand sous la voix (D-113) : `true` / `false` l'impose ; sinon toute
   * annonce qui n'est ni critique ni du spotter y a droit. `"demo"` (bouton « Tester ») :
   * avec des voitures, même hors séance.
   */
  ambience?: boolean | "demo";
  /** Voix locale seulement (bouton « Tester » de la voix Piper / système). */
  localOnly?: boolean;
  /** Enregistrement embarqué, diffusé avec les mêmes réglages qu'une annonce. */
  recordedAudio?: AudioBuffer;
  /**
   * Annonce préparée d'avance (accueil au circuit) : recollée des morceaux dès qu'ils
   * sont tous là, sinon en direct. Le réglage « Rien de recollé » garde la main.
   */
  preferAssembled?: boolean;
  /**
   * Même annonce sans le prénom du pilote ajouté devant (« Criss, … ») : le paquet
   * de voix ne contient pas le prénom, il dit alors cette version plutôt que de
   * laisser toute l'annonce à Piper.
   */
  plainText?: string;
}

interface QueueItem {
  text: string;
  /** Texte d'origine, avant `normalizeForTts` (reconnaissance des gabarits chiffrés). */
  raw: string;
  lang: string;
  priority: VoicePriority;
  /** Date limite (ms epoch) au-delà de laquelle l'annonce est périmée. */
  expiry: number;
  /** Durée de vie initiale (ms) — resservie pour une reprise. */
  ttl: number;
  /** Appelé à la **fin naturelle** de la lecture (pas sur interruption). */
  onEnd?: () => void;
  opts?: SpeakOpts;
  /** Posée par `announce` : réponse au pilote, phrase d'essai… (critique, mais pas une alerte). */
  answer?: boolean;
  /** Déjà reprise une fois (coupure ou perte) : jamais deux. */
  retried?: boolean;
  /** Réponse au pilote : nombre de reprises après coupure. */
  answerCuts?: number;
  /** Audio déjà synthétisé, gardé quand une annonce plus urgente est passée devant. */
  audio?: AudioBuffer;
  /** Requête à la voix en ligne en vol : reprise telle quelle, jamais payée deux fois. */
  cloudPending?: Promise<AudioBuffer | null>;
  /** Échéance d'origine, gardée quand un virage muet a repoussé la péremption. */
  baseExpiry?: number;
}

/**
 * Annonce sortie de la file dont l'audio est en cours de synthèse (Piper ou voix
 * en ligne). Elle n'est ni en file ni en lecture : sans ce suivi, l'anti-doublon
 * ne la voyait pas (même phrase dite deux fois) et une annonce plus urgente
 * attendait la fin de la requête (jusqu'à 3 s avec la voix en ligne).
 */
interface InFlight {
  item: QueueItem;
  rank: number;
}

const PRIORITY_RANK: Record<VoicePriority, number> = {
  // Spotter de proximité (« voiture à gauche ») : passe avant tout, coupe même
  // une alerte critique — c'est l'information la plus urgente à 250 km/h.
  spotter: 4,
  critical: 3,
  normal: 2,
  chatty: 1,
  // Le coach par virage ne coupe **jamais** le spotter (§9) : même rang que
  // `chatty` (une condition d'interruption stricte `>` le laisse toujours passer
  // après une annonce en cours). Sa fraîcheur est pilotée en amont par la fenêtre
  // de délivrance (§1), pas par ce rang.
  coach: 1,
};

/** Durée de vie d'une annonce selon sa priorité (ms). */
const TTL: Record<VoicePriority, number> = {
  // Un « voiture à gauche » dit 2 s trop tard est faux : il périme très vite.
  spotter: 1500,
  critical: 12000,
  normal: 7000,
  chatty: 4000,
  // Le conseil coach est **périssable** : décidé « frais » au moment de parler
  // (fenêtre de délivrance §1), il ne doit pas traîner dans la file s'il n'a pas
  // pu être joué tout de suite. TTL court par défaut, surchargeable via `speak`.
  coach: 5000,
};

/**
 * Vie courte (ms) : jusqu'à cette durée, une alerte ne vaut que tout de suite (décompte
 * du box, « vas-y », voiture arrêtée devant). Jamais redite en retard ; elle passe avant
 * une réponse au pilote, même commencée.
 */
const SHORT_TTL_MS = 4000;
/** Retard toléré à la synthèse d'une alerte de l'instant (« voiture à gauche ») avant de la taire. */
const LATE_GRACE_MS = 1500;
/** Réponse coupée par une alerte à vie courte : reprise au plus tôt après ce délai (ms). */
const ANSWER_RESUME_MS = 4000;
/** Reprises d'une même réponse coupée, au plus. */
const ANSWER_CUTS_MAX = 2;

/** Vraie alerte (critique ou spotter), et non une réponse au pilote. */
const isAlert = (it: QueueItem) => !it.answer && PRIORITY_RANK[it.priority] >= PRIORITY_RANK.critical;

/** Annonce qui demande une décision au pilote : une question posée entre-temps ne l'efface pas. */
const isDecision = (it: QueueItem) => !it.answer && !isAlert(it) && it.opts?.retryIfLost === true && it.ttl > SHORT_TTL_MS;
/** Vie d'une décision gardée pendant la réponse au pilote (ms). */
const DECISION_KEEP_MS = 20_000;

/**
 * Lecture en cours, abstraite : Web Speech *ou* AudioBuffer (Piper).
 * `end(roger)` arrête proprement (idempotent) ; `roger=true` joue le roger beep
 * (fin normale), `false` coupe sans (interruption).
 */
interface Playback {
  text: string;
  rank: number;
  end: (roger: boolean) => void;
  /** Annonce d'origine (reprise après coupure). */
  item: QueueItem;
}

let queue: QueueItem[] = [];
let current: Playback | null = null;
/** Synthèse en cours (une seule à la fois) ; `null` dès qu'elle est annulée ou devancée. */
let inflight: InFlight | null = null;

/**
 * Remet en file l'annonce en cours de synthèse (jamais entendue : ni préfixe
 * « Je répète », ni nouvelle durée de vie). Son résultat sera ignoré à l'arrivée.
 */
function releaseInflight() {
  if (!inflight) return;
  queue.unshift(inflight.item);
  inflight = null;
}

// ── Quand ne pas entamer une phrase ──────────────────────────────────────────
// Ces gardes **retiennent** une annonce non critique dans la file (elle part dès
// que la voie est libre, ou périme) ; elles ne coupent jamais une phrase en cours,
// sauf la prise de parole du pilote. La sécurité (`critical`) passe toujours.

/**
 * Attente maximale (ms) d'une phrase trop longue pour finir avant le prochain
 * freinage : passé ce délai, elle part au premier moment calme (sinon, sur un
 * circuit sans longue ligne droite, elle ne partirait jamais).
 */
const FIT_MAX_WAIT_MS = 5000;
/**
 * Garde « pilote occupé » posée par l'ingénieur (freinage proche, virage…) ; reçoit
 * le texte à dire, pour vérifier que la phrase finit avant le prochain freinage.
 */
let busyGate: ((text?: string) => boolean) | null = null;
/**
 * Gardes supplémentaires nommées (ex. « amis qui parlent sur Discord ») : vraie =
 * la voie est prise. Même règle que `busyGate` : seule la parole non critique attend.
 */
const extraGates = new Map<string, () => boolean>();
/**
 * Gardes qui **suspendent la péremption** tant qu'elles retiennent la file (virage muet :
 * l'annonce attend la sortie du virage au lieu d'être jetée), au plus `HOLD_EXPIRY_MAX_MS`.
 */
const expiryHolders = new Set<string>();
const HOLD_EXPIRY_MAX_MS = 15_000;

/**
 * Pose (ou retire avec `null`) une garde nommée, indépendante de `setSpeechGate`.
 * `holdExpiry` : tant qu'elle est vraie, les annonces retenues ne périment pas.
 */
export function setExtraSpeechGate(name: string, gate: (() => boolean) | null, holdExpiry = false) {
  if (gate) {
    extraGates.set(name, gate);
    if (holdExpiry) expiryHolders.add(name);
    else expiryHolders.delete(name);
  } else {
    expiryHolders.delete(name);
    if (extraGates.delete(name)) void pump();
  }
}

/** Une garde « sans péremption » retient-elle la file en ce moment ? */
function expiryHeld(): boolean {
  for (const name of expiryHolders) {
    try {
      if (extraGates.get(name)?.()) return true;
    } catch {
      /* garde en erreur : ignorée */
    }
  }
  return false;
}

/** Le pilote parle (push-to-talk tenu) : rien de non critique ne démarre. */
let driverTalking = false;
/** Instant de la prise de parole (0 = personne), pour l'expiration ci-dessous. */
let talkingSince = 0;
/** Canal tenu (spotter) jusqu'à cette date (ms epoch). */
let channelHoldUntil = 0;
/** Réessai programmé d'une annonce retenue. */
let retryTimer: ReturnType<typeof setTimeout> | null = null;
/** Reprise des annonces coupées / perdues (réglage, défaut actif). */
let replayEnabled = true;
/** Silence radio pendant que le pilote parle (réglage, défaut actif). */
let talkSilence = true;

/**
 * Pose (ou retire avec `null`) la garde « pilote occupé ». Revérifiée **juste
 * avant** chaque prise de parole non critique, pas seulement à la décision.
 */
export function setSpeechGate(gate: ((text?: string) => boolean) | null) {
  busyGate = gate;
}

/** Active / coupe la reprise des annonces coupées ou perdues. */
export function setSpeechReplay(on: boolean) {
  replayEnabled = on;
}

/** Active / coupe le silence radio pendant la prise de parole du pilote. */
export function setTalkSilence(on: boolean) {
  talkSilence = on;
  if (!on) void pump();
}

/** Une annonce coupée maintenant serait-elle redite ? */
const canReplay = (item: QueueItem) =>
  replayEnabled && !item.retried && !!item.opts?.replayPrefix && item.expiry > Date.now();

/** Remet une annonce coupée en tête de sa priorité (une seule fois). */
function requeueCut(item: QueueItem) {
  if (!canReplay(item) || !item.opts) return;
  queue.unshift({
    ...item,
    text: `${item.opts.replayPrefix} ${item.text}`,
    raw: `${item.opts.replayPrefix} ${item.raw}`,
    retried: true,
    expiry: Date.now() + item.ttl,
    audio: undefined, // autre texte, autre audio
    cloudPending: undefined,
  });
}

/**
 * Réponse au pilote coupée par une alerte ou par le spotter : redite (`ANSWER_CUTS_MAX` fois
 * au plus, « voiture à gauche » puis « à droite » se suivent), en priorité
 * normale et après un silence, pour ne pas repartir entre « trois » et « deux ».
 */
function requeueAnswer(item: QueueItem) {
  const cuts = (item.answerCuts ?? 0) + 1;
  if (!replayEnabled || cuts > ANSWER_CUTS_MAX) return;
  const from = Date.now() + ANSWER_RESUME_MS;
  channelHoldUntil = Math.max(channelHoldUntil, from);
  queue.push({ ...item, priority: "normal", retried: true, answerCuts: cuts, ttl: TTL.normal, expiry: from + TTL.normal });
}

/**
 * Le pilote prend / rend la parole (push-to-talk). À la prise : l'annonce non
 * critique en cours est coupée (et reprise plus tard si elle le prévoit). Au
 * relâchement : la file repart.
 */
export function setDriverTalking(on: boolean) {
  const changed = driverTalking !== on;
  driverTalking = on;
  talkingSince = on ? Date.now() : 0;
  if (changed) for (const cb of talkListeners) cb(on);
  if (on && talkSilence && current && current.rank < PRIORITY_RANK.critical) {
    const cut = current;
    cut.end(false);
    requeueCut(cut.item);
  }
  // Annonce en cours de synthèse : elle attend que le pilote ait fini (sinon
  // elle démarrait par-dessus sa voix à l'arrivée de l'audio).
  if (on && talkSilence && inflight && inflight.rank < PRIORITY_RANK.critical) releaseInflight();
  if (!on) void pump();
}

/**
 * Durée maximale d'une prise de parole auto-déclarée. Un relâchement push-to-talk
 * perdu (bouton volant débranché, changement de micro, écoute interrompue) laissait
 * `driverTalking` vrai pour toujours : plus aucune annonce non critique ne sortait.
 */
const TALK_MAX_MS = 30_000;

/** Une annonce non critique peut-elle démarrer maintenant ? */
function laneFree(now: number, text?: string): boolean {
  if (talkSilence && driverTalking) {
    if (talkingSince && now - talkingSince >= TALK_MAX_MS) {
      // Prise de parole fantôme : on la libère et la file repart au tour suivant.
      driverTalking = false;
      talkingSince = 0;
      for (const cb of talkListeners) cb(false);
      setTimeout(() => void pump(), 0);
    } else {
      return false;
    }
  }
  if (now < channelHoldUntil) return false;
  for (const g of extraGates.values()) {
    try {
      if (g()) return false;
    } catch {
      /* garde en erreur : ignorée */
    }
  }
  try {
    return !busyGate?.(text);
  } catch {
    return true; // garde en erreur : on ne bâillonne pas la radio
  }
}

/**
 * Prévient le moteur d'écoute que l'ingénieur parle (ou a fini) : le mot
 * déclencheur n'est pas cherché dans sa propre voix. Sans moteur : sans effet.
 */
function micMuted(on: boolean) {
  if (!isTauri()) return;
  invoke("voice_input_set_muted", { muted: on }).catch(() => {
    /* moteur absent : rien à faire */
  });
}

// ── Évènements de parole (son du jeu baissé, sous-titres radio) ─────────────────

/** Début ou fin d'une annonce réellement entendue. */
export interface SpeechEvent {
  type: "start" | "end";
  /** Texte affichable (avant normalisation pour la synthèse). */
  text: string;
  priority: VoicePriority;
}

const speechListeners = new Set<(e: SpeechEvent) => void>();
const talkListeners = new Set<(on: boolean) => void>();

/** S'abonne aux prises / fins de parole du pilote (push-to-talk). */
export function onDriverTalk(cb: (on: boolean) => void): () => void {
  talkListeners.add(cb);
  return () => talkListeners.delete(cb);
}

/** Une annonce est-elle en cours de lecture ? */
export function isSpeaking(): boolean {
  return current != null;
}

/** S'abonne aux débuts / fins de parole ; renvoie la fonction de désabonnement. */
export function onSpeechEvent(cb: (e: SpeechEvent) => void): () => void {
  speechListeners.add(cb);
  return () => speechListeners.delete(cb);
}

function notifySpeech(type: SpeechEvent["type"], item: QueueItem) {
  const e: SpeechEvent = { type, text: item.raw, priority: item.priority };
  // « Répète » redit ce qui a été **entendu** : on ne mémorise qu'au démarrage réel.
  if (type === "start") {
    lastSpokenText = item.text;
    lastSpokenRaw = item.raw;
    lastSpokenLang = item.lang;
  }
  for (const cb of speechListeners) {
    try {
      cb(e);
    } catch {
      /* un abonné en erreur ne coupe pas la radio */
    }
  }
}

/** Marque le canal tenu (spotter) à la prise et à la fin de parole. */
function holdChannel(item: QueueItem) {
  const ms = item.opts?.holdChannelMs;
  if (ms && ms > 0) channelHoldUntil = Math.max(channelHoldUntil, Date.now() + ms);
}
/** Dernière annonce émise (callout auto OU spotter) — pour la commande « Répète ». */
let lastSpokenText = "";
let lastSpokenRaw = "";
let lastSpokenLang = "";

function buildUtterance(text: string, lang: string): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(localPronunciation(text, lang));
  u.lang = ptPortugal(lang) ? "pt-PT" : (SPEECH_LANG[norm(lang)] ?? "en-GB");
  const voice = pickVoice(lang);
  if (voice) u.voice = voice;
  u.rate = speechRate;
  // On ne baisse le pitch que pour les voix robotiques (les neuronales sonnent
  // mieux au pitch nominal — un décalage les rend artificielles).
  u.pitch = voice && isNaturalVoice(voice) ? 1 : 0.92;
  // Web Speech ne passe pas par le graphe Web Audio : pas d'amplification
  // possible au-delà de 100 % (le boost n'existe que sur le moteur Piper).
  u.volume = Math.min(1, speechVolume);
  return u;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Durée d'ambiance à prévoir pour cette annonce ; 0 = sans ambiance. */
function ambienceSeconds(item: QueueItem, seconds: number): number {
  return ambienceFits(item.priority, item.opts?.ambience === "demo" || item.opts?.ambience) ? seconds + 1 : 0;
}

/** Lecture via Web Speech (repli ou moteur « système »). */
function playSpeech(item: QueueItem) {
  if (!speechSupported()) {
    pump();
    return;
  }
  const u = buildUtterance(item.text, item.lang);
  let done = false;
  // Chien de garde : une synthèse qui n'émet jamais `onend` (WebView2, voix
  // système perdue) gelait la file ET laissait le micro coupé pour de bon.
  const guard = setTimeout(
    () => {
      end(false);
      pump();
    },
    Math.max(8000, item.text.length * 120),
  );
  const end = (roger: boolean) => {
    if (done) return;
    done = true;
    clearTimeout(guard);
    u.onend = null;
    u.onerror = null;
    if (current === pb) current = null;
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* no-op */
    }
    if (roger) radioEnd();
    else radioInterrupt();
    holdChannel(item);
    micMuted(false);
    notifySpeech("end", item);
  };
  const pb: Playback = { text: item.text, rank: PRIORITY_RANK[item.priority], end, item };
  micMuted(true);
  notifySpeech("start", item);
  u.onend = () => {
    end(true);
    item.onEnd?.();
    pump();
  };
  u.onerror = () => {
    end(true);
    item.onEnd?.();
    pump();
  };
  current = pb;
  // Durée inconnue d'avance : large, le fondu de fin coupe de toute façon.
  radioStart(true, ambienceSeconds(item, item.text.length * 0.12), item.opts?.ambience === "demo");
  window.speechSynthesis.speak(u);
}

/**
 * Gain d'égalisation de sonie d'un tampon (Piper, voix en ligne, phrases préparées),
 * mesuré une seule fois : les tampons mis en cache sont rejoués sans nouvelle mesure.
 */
const levelCache = new WeakMap<AudioBuffer, number>();
function levelGain(buffer: AudioBuffer): number {
  let g = levelCache.get(buffer);
  if (g === undefined) {
    try {
      const channels: Float32Array[] = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
      g = normalizeGainFor(channels, buffer.sampleRate);
    } catch {
      g = 1;
    }
    levelCache.set(buffer, g);
  }
  return g;
}

/** Lecture d'une voix synthétisée ou enregistrée, filtrée si la radio est activée. */
function playBuffer(ctx: AudioContext, buffer: AudioBuffer, item: QueueItem) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const master = audioOutput() ?? ctx.destination; // gain maître (volume) → destination
  // Sonie égalisée entre les sources, avant le filtre radio et le volume de l'utilisateur.
  const level = ctx.createGain();
  level.gain.value = levelGain(buffer);
  const pan = item.opts?.pan ?? 0;
  if (pan && typeof ctx.createStereoPanner === "function") {
    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    level.connect(side);
    side.connect(master);
  } else level.connect(master);
  const out: AudioNode = level;
  // Profil « Radio stand » : l'habillage est déjà dans le tampon (filtre, souffle,
  // clics de squelch) → pas de chaîne de filtre ni de lit de souffle ; les bips
  // d'ouverture et de fin sont conservés.
  const pw = pitwallActive();
  const radio = radioOn() && !pw ? radioVoiceChain(ctx) : null;
  if (radio) {
    src.connect(radio.input);
    radio.output.connect(out);
  } else {
    src.connect(out);
  }
  let done = false;
  // Chien de garde (cf. `playSpeech`) : la fin d'un tampon doit toujours arriver.
  const guard = setTimeout(
    () => {
      end(false);
      pump();
    },
    (buffer.duration + 20) * 1000,
  );
  const end = (roger: boolean) => {
    if (done) return;
    done = true;
    clearTimeout(guard);
    src.onended = null;
    try {
      src.stop();
    } catch {
      /* déjà arrêté */
    }
    if (current === pb) current = null;
    if (roger) radioEnd();
    else radioInterrupt();
    holdChannel(item);
    micMuted(false);
    notifySpeech("end", item);
  };
  const pb: Playback = { text: item.text, rank: PRIORITY_RANK[item.priority], end, item };
  micMuted(true);
  notifySpeech("start", item);
  src.onended = () => {
    end(true);
    item.onEnd?.();
    pump();
  };
  current = pb;
  radioStart(!pw, ambienceSeconds(item, buffer.duration), item.opts?.ambience === "demo");
  // Démarre après le bip d'ouverture (~130 ms) pour l'enchaînement « bip → voix » ;
  // sans habillage radio, il n'y a pas de bip à attendre.
  src.start(ctx.currentTime + (radio ? 0.13 : 0));
}

// ── Pré-synthèse (callouts prédictifs coach, COACH-LIVE-SPEC.md §8, P3.3) ──────
// Piper est asynchrone (~100-300 ms) : synthétiser au moment du déclenchement
// prédictif raterait la fenêtre « ≥ 2 s avant le freinage ». On pré-synthétise les
// textes fixes au chargement du combo ; le fichier audio reste en mémoire, décodé au
// moment de parler (`phraseCache.ts`).
const synthCache = new PhraseCache<AudioBuffer>();

/** Fichier audio d'où vient un son décodé, pour le garder prêt (`rememberPhrase`). */
const sourceBytes = new WeakMap<AudioBuffer, ArrayBuffer>();

/** Décode un fichier audio en gardant sa source ; `null` s'il est illisible. */
async function decodeAudio(ctx: AudioContext, bytes: ArrayBuffer): Promise<AudioBuffer | null> {
  try {
    const source = bytes.slice(0); // `decodeAudioData` vide le tampon qu'on lui donne
    const buffer = await ctx.decodeAudioData(bytes);
    sourceBytes.set(buffer, source);
    return buffer;
  } catch {
    return null;
  }
}

/**
 * Propriétaire du préchauffage : l'ingénieur et le coach ne vident que le leur.
 * `arrival` : l'accueil au circuit, à part pour ne pas interrompre le préchauffage
 * des alertes de l'ingénieur (lancés presque en même temps, l'un arrêtait l'autre).
 */
export type SpeechCacheOwner = "engineer" | "coach" | "arrival";
const ownerKeys: Record<SpeechCacheOwner, Set<string>> = { engineer: new Set(), coach: new Set(), arrival: new Set() };
/** Génération de préchauffage par propriétaire : un nouveau remplace le précédent. */
const prewarmGen: Record<SpeechCacheOwner, number> = { engineer: 0, coach: 0, arrival: 0 };

/** Clé de cache : dépend du texte **et** des paramètres qui changent le rendu. */
function synthKey(code: string, text: string): string {
  const voice = piperVoice(code) || "";
  const speaker = SPEAKER;
  return `${code}|${voice}|${speaker}|${speechRate}|${text}`;
}

/** Voix, locuteur et vitesse de cette langue : ce qui fixe le rendu de Piper. */
export function piperTarget(lang: string) {
  const code = norm(lang);
  return {
    code,
    voiceId: piperVoice(code),
    speakerId: undefined,
    rate: speechRate,
  };
}

/** Clé du cache disque de Piper. La voix n'y figure pas : le backend range par voix réelle. */
export function piperCacheKey(code: string, text: string): Promise<string> {
  return sha256Hex(`${SPEAKER}|${speechRate}|${code}|${text}`);
}

/**
 * Graphies de la voix locale française, choisies à l'écoute par Cris (étude de diction,
 * 2026-12-15) et vérifiées sur les phonèmes d'espeak. Pluriels anglais : le « s » ne se dit pas.
 * Le tiret ou le « h » de tête évitent les liaisons. « keutt » : « keut » rend le « t » muet.
 * « Dé-rèque » : « Déreke » part en anglais (« dé-i-rek »).
 */
const FR_DICTION: [RegExp, string][] = [
  // Graphie de `normalizeForTts` (« LMU Stats Viewer »).
  [/\bL M U Stat vieweur\b|\bLMU Stats Viewer\b/gi, "L M U State vioueur"],
  [/\bLMU\b/g, "L M U"],
  [/\bABS\b/g, "A B S"],
  [/\bUAC\b/g, "U A C"],
  [/\bJSON\b/gi, "djizaune"],
  [/\bBo[Pp]\b/g, "Bope"],
  [/\bundercuts?\b/gi, "eun-deur-keutt"],
  [/\bovercuts?\b/gi, "oh-veur-keutt"],
  [/\btokens?\b/gi, "tokeun"],
  [/\breplays?\b/gi, "riplay"],
  [/\bstints?\b/gi, "stinnte"],
  [/\bdashboards?\b/gi, "dashbord"],
  [/\bchats?\b/gi, "tchate"],
  [/\bWindows\b/g, "Ouine-dauze"],
  [/\bOpenAI\b/g, "Ho-peune hé-aïe"],
  [/\bAnthropic\b/g, "Antropique"],
  [/\bYouTube\b/gi, "Ioutube"],
  [/\bCartesia\b/g, "Cartésia"],
  [/\bDerek\b/g, "Dé-rèque"],
  [/\bPiper\b/g, "Paillepeur"],
  [/\bAllan\b/g, "Allane"],
  [/\bSarthe\b/g, "Sarte"],
  [/\bToyota\b/g, "Toh-yota"],
  [/\bAston Martin\b/g, "Asstonne Martine"],
  [/\bGlickenhaus\b/g, "Glickeunhaus"],
  [/\bMcLaren\b/g, "MacLaren"],
  [/\bLexus\b/g, "Lexusse"],
];

/**
 * Noms anglais que nos voix lisaient lettre à lettre dans leur langue (« sté-am », « Fiver »),
 * vérifiés sur les phonèmes d'espeak et par retranscription (2026-12-17).
 */
const NAME_DICTION: Record<string, [RegExp, string][]> = {
  es: [[/\bSteam\b/g, "Estím"]],
  de: [[/\bSteam\b/g, "Stiem"], [/\bStats Viewer\b/g, "Stäts Wiuer"]],
  it: [[/\bSteam\b/g, "Stim"]],
  pt: [[/\bSteam\b/g, "Stime"]],
  nl: [
    [/\bStats Viewer\b/g, "Stets Vjoeër"],
    [/\braces\b/gi, "reesis"],
    [/\brace(info|duur)\b/gi, "race $1"],
    [/\btools\b/gi, "toels"],
    [/\blive\b/gi, "laif"],
    [/\brealtime\b/gi, "riel-taim"],
    [/\blauncher\b/gi, "lontsjer"],
    [/\bdownloaden\b/gi, "daunlooden"],
  ],
  pl: [[/\bStats Viewer\b/g, "Stats Wjuer"], [/\bLive\b/g, "Lajw"]],
};

/**
 * Prononciations propres aux voix LOCALES (Derek sur le PC, voix système), appliquées juste
 * avant leur synthèse ; la voix en ligne (Allan) lit déjà bien ces mots. Les corrections du
 * joueur (Config › La voix › Prononciation, D-58) passent d'abord.
 */
export function localPronunciation(text: string, lang: string): string {
  let s = pronounceFrenchJe(playerPronunciation(text, lang), lang);
  for (const [re, w] of NAME_DICTION[norm(lang)] ?? []) s = s.replace(re, w);
  if (norm(lang) === "fr") {
    // Pénalité « drive-through » : Piper la lit à la française (demande de Cris, 2026-12-03).
    s = s.replace(/\bdrive[- ]?thr(?:ough|u)\b/gi, "draïve frou");
    // « Le Mans » : espeak dit « man » (et Piper « lemène ») ; « Mant » donne « ment »
    // (demande de Cris, 2026-12-14 : « du Mans » dit « du man »).
    // « Le Mans Ultimate » : « leu man » et « Ultimate » à l'anglaise (demande de Cris, 2026-12-14 :
    // « Leuman ultimète » s'entendait « léman », « Ultimate » seul se lit « ultimat ») : « ultimeïte »
    // choisi à l'écoute (lø mɑ̃ yltimɛjt). Les sons anglais (« Ultimught ») sortent « ultimeut ».
    // Ici seulement (voix de l'app) : les graphies de `normalizeForTts` et de la visite
    // servent d'empreinte aux pistes enregistrées, on les rattrape.
    s = s.replace(/\b(?:Le Mans Ultimate|Leuman ultimète|Leu ment ultimète)\b/gi, "Leu Mant ultimeïte");
    s = s.replace(/\b(le|du|au) Mans\b/gi, "$1 Mant");
    // Mots anglais de l'app, dits à la française (demande de Cris, 2026-12-14). Graphies
    // vérifiées sur les phonèmes d'espeak : « spoteur » ou « wigète » partent en anglais.
    s = s.replace(/\b(s)potter(s?)\b/gi, "$1spotteur$2");
    // « widgète » (demande de Cris) : « oui-djète » donne widʒɛt ; le tiret évite la liaison.
    s = s.replace(/\bwidget(s?)\b/gi, "oui-djète$1");
    // « oveurlaid » : graphie de `normalizeForTts`, passée avant cette fonction.
    s = s.replace(/\b([Oo])(?:verlays?|veurlaid)\b/g, "$1veurlait");
    // Pluriel anglais : le « s » ne se dit pas.
    s = s.replace(/\b(setup)s\b/gi, "$1");
    // Liaison (choisie à l'écoute par Cris, 2026-12-17) : espeak colle le « z » à « aux ».
    s = s.replace(/\bface aux autres\b/gi, "face aux zautres");
    // « OBS » : « oh-bé-hesse », lettre par lettre (choisi à l'écoute par Cris) ; le « h » de tête
    // évite la liaison (« les scènes-z-OBS »).
    s = s.replace(/\bOBS\b/g, "hoh-bé-hesse");
    // Tailles : « 60 Mo » se dit « 60 M.O », pas « mo ».
    s = s.replace(/(\d)\s?Mo\b/g, "$1 M.O");
    // « podium » : Piper dit « podion » ; « podiome » donne la bonne prononciation.
    s = s.replace(/\bpodium(s?)\b/gi, "podiome$1");
    // Pluriels en « -odes » / « -obes » (modes, codes, périodes, robes) : espeak ferme le « o »
    // (« môdes ») alors que le singulier est juste. Consonne doublée → « o » ouvert ; « th »
    // devient « t », sinon « méthoddes » part en anglais (demande de Cris, 2026-12-14).
    s = s.replace(/(\p{L}*?)o([db])es(?!\p{L})/giu, (_m, pre: string, c: string) => `${pre.replace(/th$/i, "t")}o${c}${c}es`);
    // Mots anglais, sigles et noms propres relus par Cris (étude de diction, 2026-12-15).
    // Majuscule de tête gardée.
    for (const [re, w] of FR_DICTION)
      s = s.replace(re, (m) => (m[0] === m[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w));
    // « 1 minute 52 » : Piper dit « un minute » ; le chiffre seul devant un nom féminin
    // est écrit en toutes lettres (demande de Cris, 2026-12-11).
    s = s.replace(/(^|[^\d,.])1 (minute|seconde|heure|place|position|fois)s?\b/gi, "$1une $2");
  }
  return s;
}

/** Prononciation du pronom en français, appliquée au rendu sonore. */
export function pronounceFrenchJe(text: string, lang: string): string {
  return norm(lang) === "fr" ? text.replace(/\b([Jj])e\b/g, "$1eu") : text;
}

/** Synthétise un texte via Piper et renvoie l'`AudioBuffer` décodé (ou `null`). */
async function synthBuffer(
  ctx: AudioContext,
  code: string,
  text: string,
  prep = false,
): Promise<AudioBuffer | null> {
  const bytes = await synthBytes(code, text, prep);
  return bytes && decodeAudio(ctx, bytes);
}

/** Synthétise un texte via Piper, sans le décoder ; `null` si Piper échoue. */
async function synthBytes(code: string, text: string, prep = false): Promise<ArrayBuffer | null> {
  let b64: string;
  const spoken = localPronunciation(localGender(text, code), code);
  try {
    b64 = await invoke<string>("tts_synthesize", {
      text: spoken,
      lang: code,
      voiceId: piperVoice(code),
      rate: speechRate,
      speakerId: undefined,
      // Préparée d'avance : Piper reste en priorité basse. À dire : il passe devant.
      prep: prep || undefined,
      // Phrase fixe : relue sur disque si elle y est, sans attendre Piper.
      cacheKey: isFixedPhrase(text) ? await piperCacheKey(code, spoken) : undefined,
    });
  } catch (e) {
    notePiperFailure(code, typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e));
    return null;
  }
  if (!b64) return null;
  try {
    return base64ToArrayBuffer(b64);
  } catch {
    return null;
  }
}

/**
 * Pré-synthétise une liste de textes fixes (callouts prédictifs) pour une langue,
 * best-effort. À appeler au chargement du combo (P3.3) : les callouts joueront
 * ensuite sans latence de synthèse. Ne fait rien hors Piper/Tauri.
 * `piperOnlyIfSpoken` : Piper ne pré-fabrique pas ces textes quand le paquet de voix
 * ou la voix en ligne les dira (accueil : une longue phrase, dont la version Piper
 * bloquait 5 s avant de partir, pour un simple repli).
 */
export async function prewarmSpeech(
  texts: string[],
  lang: string,
  owner: SpeechCacheOwner = "engineer",
  opts?: { piperOnlyIfSpoken?: boolean },
): Promise<void> {
  if (!isTauri()) return;
  const code = norm(lang);
  const ctx = audioContext();
  if (!ctx) return;
  const gen = ++prewarmGen[owner];
  const mine = ownerKeys[owner];
  const skipPiper = piperDown(code) || (opts?.piperOnlyIfSpoken === true && cloudVoiceOn());
  for (const raw of skipPiper ? [] : texts) {
    // Un autre préchauffage du même propriétaire a pris la main, ou une vraie
    // annonce attend : on s'arrête, elle passe avant (le préchauffage est un confort).
    if (gen !== prewarmGen[owner] || inflight) return;
    await Promise.resolve();
    if (!raw) continue;
    // Même normalisation que `speak` : sinon la clé ne correspond jamais au
    // texte réellement dit dès qu'il contient un chiffre ou une unité.
    const text = normalizeForTts(raw, lang);
    const key = synthKey(code, text);
    if (synthCache.has(key)) continue;
    const bytes = await synthBytes(code, text, true);
    if (bytes) {
      synthCache.set(key, bytes);
      mine.add(key);
    } else if (piperDown(code)) break; // Piper indisponible → inutile d'insister
  }
  // Voix en ligne : les phrases déjà préparées passent en mémoire (lecture
  // instantanée au moment critique). Cache disque seulement, aucune requête.
  // Paquet de voix préparée (sans voix en ligne) : même pré-chargement, depuis le disque.
  if (!cloudVoiceOn() || cloudAlertsLocal()) return;
  for (const raw of texts) {
    if (!raw) continue;
    const text = normalizeForTts(raw, lang);
    const cloudKey = `${renderTag(code)}|${synthKey(code, text)}`;
    if (synthCache.has(cloudKey)) continue;
    if (!isFixedPhrase(text)) {
      // Annonce chiffrée : ses morceaux passent en mémoire (assemblage instantané ensuite).
      if (assembleFor("cached")) await assembledBuffer(ctx, code, raw);
      continue;
    }
    if (gen !== prewarmGen[owner] || inflight) return;
    const bytes = await cloudCachedAudio(text, code, speechRate, { count: true });
    if (bytes) {
      synthCache.set(cloudKey, bytes);
      mine.add(cloudKey);
    }
    // Accueil sans chiffre : il nomme le circuit, donc lui aussi se recolle.
    else if (assembleFor("cached")) await assembledBuffer(ctx, code, raw);
  }
}

/**
 * Vide le cache de pré-synthèse. Sans argument : tout (changement de langue, voix).
 * Avec un propriétaire : seulement ses tampons (le coach ne doit plus effacer ceux
 * de l'ingénieur au changement de combo, ce qui forçait une re-synthèse en plein relais).
 */
export function clearSpeechCache(owner?: SpeechCacheOwner) {
  if (owner) {
    prewarmGen[owner] += 1; // arrête un préchauffage en cours de ce propriétaire
    for (const k of ownerKeys[owner]) synthCache.delete(k);
    ownerKeys[owner].clear();
    return;
  }
  for (const o of Object.keys(prewarmGen) as SpeechCacheOwner[]) {
    prewarmGen[o] += 1;
    ownerKeys[o].clear();
  }
  synthCache.clear();
  fixedKeys.length = 0;
}

// Phrases fixes (drapeaux, box, spotter…) : sans chiffre et courtes, elles
// reviennent mot pour mot. On garde leur fichier audio nu (l'habillage radio est
// appliqué à la lecture) pour les rejouer sans repasser par Piper.
const FIXED_MAX = 60;
const fixedKeys: string[] = [];

function rememberPhrase(key: string, buffer: AudioBuffer) {
  const bytes = sourceBytes.get(buffer);
  if (!bytes || synthCache.has(key)) return;
  synthCache.set(key, bytes);
  fixedKeys.push(key);
  if (fixedKeys.length > FIXED_MAX) synthCache.delete(fixedKeys.shift()!);
}

/**
 * Démarre la voix Piper de la langue sans rien dire (le moteur garde le modèle
 * chargé) : la première vraie annonce n'attend plus le chargement. Best-effort.
 */
export function warmupVoice(lang: string) {
  if (!isTauri()) return;
  const code = norm(lang);
  invoke("tts_warmup", {
    lang: code,
    voiceId: piperVoice(code),
    rate: speechRate,
    speakerId: undefined,
  }).catch(() => {
    /* moteur absent ou commande inconnue : la première phrase sera juste plus lente */
  });
}

/**
 * Voix en ligne (option, cf. `cloudVoice.ts`) : l'information (`normal`,
 * `chatty`) et les réponses au pilote en direct ; la sécurité (`critical` :
 * drapeaux, crevaison, box…), le spotter et le coach par virage **seulement
 * préparés** (cache), car leur moment de parole est calculé sur la latence de
 * Piper : jamais d'attente réseau, Piper sinon. Une phrase chiffrée préparée
 * l'est par morceaux, recollés à la lecture (réglage « Annonces chiffrées »).
 * « Alertes en voix locale » : ces derniers restent toujours sur Piper (ancien
 * comportement).
 */
function cloudMode(item: QueueItem): CloudMode {
  return cloudModeFor(item.priority, item.opts?.cloudOk === true, cloudAlertsLocal());
}

/**
 * « Préparer la voix » : textes exacts que la course enverra à la voix en ligne
 * pour ces gabarits (variantes, normalisation de `speak`), avec la langue et la
 * vitesse qui entrent dans la clé du cache disque.
 */
export function cloudPrepTexts(templates: string[], lang: string): { code: string; rate: number; texts: string[] } {
  return { code: norm(lang), rate: speechRate, texts: fixedPhrases(templates, (s) => normalizeForTts(s, lang)) };
}

// ── Annonces chiffrées assemblées (voix en ligne, `cloudVoiceSegments.ts`) ────

/** Gabarits d'annonces de la langue (posé au démarrage, cf. `stores/app.ts`). */
let segmentSource: ((lang: string) => SegmentEntry[]) | null = null;
const lexicons = new Map<string, { sig: string; lex: SegmentLexicon }>();

/** Donne la liste des gabarits d'annonces (personnalisés compris) à reconnaître. */
export function setCloudSegmentSource(source: ((lang: string) => SegmentEntry[]) | null) {
  segmentSource = source;
  lexicons.clear();
}

/** Reconnaissance des gabarits de `code`, recompilée si un texte a été personnalisé. */
function lexiconFor(code: string): SegmentLexicon | null {
  const entries = segmentSource?.(code);
  if (!entries?.length) return null;
  const sig = entries.map((e) => e.text).join("\u0001");
  const hit = lexicons.get(code);
  if (hit?.sig === sig) return hit.lex;
  const lex = buildLexicon(code, entries, (s) => normalizeForTts(s, code), RADIO_CLASSES);
  lexicons.set(code, { sig, lex });
  return lex;
}

/**
 * « Préparer la voix » : morceaux à enregistrer pour assembler les annonces
 * chiffrées de la langue (parties fixes des gabarits, nombres, mots de liaison).
 */
export function cloudSegmentPrepTexts(lang: string, trackNames: string[] = []): string[] {
  const lex = lexiconFor(norm(lang));
  return lex ? [...new Set([...segmentInventory(lex), ...namePieces(trackNames, lex.normalize), ...classPieces(lex)])] : [];
}

/**
 * Morceaux décodés et rognés (mono, à la fréquence du contexte audio), gardés en
 * mémoire : les nombres reviennent sans cesse. Plafond : ~200 morceaux d'une
 * demi-seconde ≈ 20 Mo.
 */
const segmentPcm = new Map<string, Float32Array>();
const SEGMENT_PCM_MAX = 200;

function rememberSegment(key: string, pcm: Float32Array) {
  segmentPcm.delete(key);
  segmentPcm.set(key, pcm);
  if (segmentPcm.size > SEGMENT_PCM_MAX) segmentPcm.delete(segmentPcm.keys().next().value!);
}

/** Mono : moyenne des canaux. */
function monoOf(buf: AudioBuffer): Float32Array {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
}

/**
 * Annonce chiffrée recollée à partir des morceaux préparés (cache mémoire puis
 * disque, **jamais le réseau**). `matched` : la phrase est assemblable (sinon
 * l'absence de tampon n'est pas un repli, seulement « pas pour ce mode »).
 */
async function assembledBuffer(
  ctx: AudioContext,
  code: string,
  raw: string,
  count = true,
): Promise<{ buffer: AudioBuffer | null; matched: boolean }> {
  const lex = lexiconFor(code);
  const segs = lex ? assembleSegments(raw, lex) : null;
  if (!segs) return { buffer: null, matched: false };
  const tag = renderTag(code);
  const keyOf = (text: string) => `${tag}|${synthKey(code, text)}`;
  const missing = [...new Set(segs.map((s) => s.text))].filter((t) => !segmentPcm.has(keyOf(t)));
  if (missing.length) {
    const audio = await cloudCachedAudioMany(missing, code, speechRate, { count });
    if (!audio) return { buffer: null, matched: true };
    try {
      const decoded = await Promise.all(audio.map((a) => ctx.decodeAudioData(a)));
      decoded.forEach((b, i) => rememberSegment(keyOf(missing[i]), trimSilence(monoOf(b), ctx.sampleRate)));
    } catch {
      return { buffer: null, matched: true };
    }
  }
  const chunks = segs.map((s) => segmentPcm.get(keyOf(s.text)));
  if (chunks.some((c) => !c)) return { buffer: null, matched: true }; // évincé entre-temps
  const pcm = joinPcm(chunks as Float32Array[], segs.map((s) => s.pauseMs), ctx.sampleRate);
  if (pcm.length === 0) return { buffer: null, matched: true };
  const buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
  buffer.copyToChannel(pcm, 0);
  return { buffer, matched: true };
}

/** Le réglage « Annonces chiffrées » autorise-t-il l'assemblage pour ce mode ? */
function assembleFor(mode: CloudMode): boolean {
  return assembleAllowed(mode, cloudNumbersMode());
}

/** Identité du rendu de la voix en ligne du joueur. */
function renderTag(code: string): string {
  return cloudVoiceTag(code);
}

/** Synthèse en ligne → `AudioBuffer` décodé, ou `null` (Piper prend le relais). */
async function cloudBuffer(ctx: AudioContext, code: string, text: string, patient = false): Promise<AudioBuffer | null> {
  const bytes = await cloudSynth(text, code, speechRate, { cacheable: isFixedPhrase(text), patient });
  return bytes && decodeAudio(ctx, bytes);
}

/** Phrase préparée (cache disque) → `AudioBuffer`, sans requête ; `null` sinon. */
async function cloudCachedBuffer(ctx: AudioContext, code: string, text: string, count = true): Promise<AudioBuffer | null> {
  const bytes = await cloudCachedAudio(text, code, speechRate, { count });
  return bytes && decodeAudio(ctx, bytes);
}

// ── Banc d'écoute (Config → Voix IA en ligne) : jamais de requête au fournisseur ──

/**
 * Ce que la course ferait de `raw` sans réseau (cf. `benchRoute`) : mode de la
 * voix en ligne, présence dans le cache disque, morceaux de l'assemblage.
 */
export async function probeCloudPlayback(
  raw: string,
  lang: string,
  priority: VoicePriority,
  cloudOk = false,
): Promise<BenchFacts & { text: string }> {
  const code = norm(lang);
  const text = normalizeForTts(raw, lang);
  const fixed = isFixedPhrase(text);
  const lex = lexiconFor(code);
  const segs = !fixed && lex ? assembleSegments(raw, lex) : null;
  const segments = segs ? [...new Set(segs.map((s) => s.text))] : null;
  const cloudOn = cloudVoiceOn();
  let wholeCached = false;
  let missing: string[] = segments ?? [];
  try {
    if (fixed) wholeCached = (await cloudCacheMissing([text], code, speechRate)).length === 0;
    if (segments) missing = await cloudCacheMissing(segments, code, speechRate);
  } catch {
    /* cache illisible : tout est considéré absent */
  }
  return {
    text,
    cloudOn,
    mode: cloudModeFor(priority, cloudOk, cloudAlertsLocal()),
    fixed,
    wholeCached,
    segments,
    missing,
    numbers: cloudNumbersMode(),
  };
}

/**
 * Banc d'écoute : joue `raw` par un seul chemin, **sans réseau** — `cloud`
 * (phrase entière du cache), `assembled` (morceaux du cache) ou `piper`.
 * Renvoie `false` si ce chemin n'a rien à jouer (phrase absente du cache…).
 * Hors consommation de course (compteur « servies par le cache » inchangé).
 * `exact` : `raw` est déjà le texte du cache (liste de « Préparer la voix »).
 */
export async function playBench(raw: string, lang: string, how: BenchEngine, exact = false): Promise<boolean> {
  const ctx = audioContext();
  if (!ctx || !isTauri()) return false;
  const code = norm(lang);
  const text = exact ? raw : normalizeForTts(raw, lang);
  let buf: AudioBuffer | null = null;
  if (how === "cloud") buf = await cloudCachedBuffer(ctx, code, text, false);
  else if (how === "assembled") buf = (await assembledBuffer(ctx, code, raw, false)).buffer;
  else buf = await synthBuffer(ctx, code, text);
  if (!buf) return false;
  cancelSpeech();
  const item: QueueItem = { text, raw, lang, priority: "normal", expiry: Date.now() + TTL.normal, ttl: TTL.normal };
  playBuffer(ctx, await styleVoiceBuffer(ctx, buf), item);
  return true;
}

/**
 * Audio en ligne de l'annonce selon son mode (`cloudModeFor`) ; `null` = Piper
 * la dira. `stale` : la synthèse a été annulée ou devancée entre-temps.
 */
async function cloudAudio(
  ctx: AudioContext,
  code: string,
  item: QueueItem,
  stale: () => boolean,
): Promise<AudioBuffer | null> {
  if (item.opts?.localOnly) return null;
  const mode = cloudMode(item);
  const cloudKey = `${renderTag(code)}|${synthKey(code, item.text)}`;
  const prepared = item.opts?.preferAssembled === true;
  if (
    mode === "live" &&
    cloudVoiceOn() &&
    (prepared || !isFixedPhrase(item.text)) &&
    assembleAllowed(mode, cloudNumbersMode(), prepared)
  ) {
    // « Tout assemblé », ou annonce préparée : l'information prête se lit sans requête.
    const assembled = (await assembledBuffer(ctx, code, item.raw)).buffer;
    if (prepared) {
      const how = assembled ? "recollé des morceaux préparés" : "non recollé, généré en ligne (morceau manquant ou phrase non reconnue)";
      void appLog.write("info", "radio", `accueil ${how}`).catch(() => {});
    }
    if (assembled || stale()) return assembled;
  }
  if (mode === "live" && cloudVoiceReady()) {
    const cached = await synthCache.get(ctx, cloudKey);
    if (cached) return cached;
    // Annonce reprise après être passée derrière une plus urgente : même requête.
    const pending = item.cloudPending ?? cloudBuffer(ctx, code, item.text, item.opts?.patient === true);
    item.cloudPending = pending;
    const raw = await pending;
    if (item.cloudPending === pending) item.cloudPending = undefined;
    if (raw && isFixedPhrase(item.text)) rememberPhrase(cloudKey, raw);
    // Repli compté une fois, par la reprise qui le dit vraiment.
    if (!raw && !stale()) noteCloudFallback();
    return raw;
  }
  if (mode === "cached" && cloudVoiceOn()) {
    // Phrase urgente : mémoire (pré-chargée) puis cache disque, jamais le réseau.
    const cached = await synthCache.get(ctx, cloudKey);
    if (cached) return cached;
    if (isFixedPhrase(item.text)) {
      const raw = await cloudCachedBuffer(ctx, code, item.text);
      if (raw) rememberPhrase(cloudKey, raw);
      else if (!stale()) noteCloudFallback(); // phrase fixe non préparée : Piper la dit
      return raw;
    }
    if (assembleFor(mode)) {
      // Phrase chiffrée : recollée à partir des morceaux préparés, sinon Piper.
      const res = await assembledBuffer(ctx, code, item.raw);
      if (!res.buffer && res.matched && !stale()) noteCloudFallback();
      return res.buffer;
    }
  }
  return null;
}

/**
 * Synthèse (voix en ligne ou Piper) + lecture de l'annonce `job`. Renvoie false
 * si Piper est indisponible (repli voix système). Si `job` n'est plus la
 * synthèse en cours à l'arrivée de l'audio (annulée ou devancée), rien ne joue —
 * pas même en repli ; l'audio est gardé pour la reprise. « late » : alerte de l'instant
 * (`SHORT_TTL_MS`) prête bien après son échéance, elle serait fausse : pas dite.
 */
async function trySynthAndPlay(job: InFlight): Promise<boolean | "late"> {
  const item = job.item;
  if (!item.opts?.recordedAudio && (!isTauri())) return false;
  const code = norm(item.lang);
  const ctx = audioContext();
  if (!ctx) return false;
  const stale = () => inflight !== job;
  let raw: AudioBuffer | null = item.opts?.recordedAudio ?? item.audio ?? null;
  if (!raw) {
    raw = await cloudAudio(ctx, code, item, stale);
    if (stale()) {
      if (raw) item.audio = raw;
      return true;
    }
  }
  if (!raw && piperDown(code)) return false;
  // Callout pré-synthétisé (P3.3) ou phrase fixe déjà dite → lecture immédiate,
  // sans appel Piper.
  const key = synthKey(code, item.text);
  if (!raw) raw = await synthCache.get(ctx, key);
  if (!raw) {
    raw = await synthBuffer(ctx, code, item.text);
    if (raw && isFixedPhrase(item.text)) rememberPhrase(key, raw);
  }
  if (stale()) {
    if (raw) item.audio = raw;
    return true;
  }
  if (!raw) return false; // Piper indisponible → repli voix système
  // Profil « Radio stand » : habillage appliqué au tampon (le cache reste nu).
  const buffer = await styleVoiceBuffer(ctx, raw);
  if (stale()) {
    item.audio = raw;
    return true;
  }
  if (isAlert(item) && item.ttl <= SHORT_TTL_MS && Date.now() > item.expiry + LATE_GRACE_MS) return "late";
  playBuffer(ctx, buffer, item);
  return true;
}

async function pump() {
  if (current || inflight) return;
  const now = Date.now();
  // Purge des périmés. Une annonce importante qui n'a jamais pu passer (file
  // retenue, pilote occupé) a droit à une seconde chance, une seule.
  const alive: QueueItem[] = [];
  const held = expiryHolders.size > 0 && expiryHeld();
  for (const it of queue) {
    if (it.expiry > now) alive.push(it);
    // Virage muet : l'annonce non critique attend la sortie, elle n'est pas jetée.
    // Échéance repoussée d'un instant à chaque passage : à la sortie du virage, il lui
    // reste de quoi partir ; au plus HOLD_EXPIRY_MAX_MS au-delà de l'échéance d'origine.
    else if (held && PRIORITY_RANK[it.priority] < PRIORITY_RANK.critical && now - (it.baseExpiry ?? it.expiry) < HOLD_EXPIRY_MAX_MS)
      alive.push({ ...it, baseExpiry: it.baseExpiry ?? it.expiry, expiry: now + 2000 });
    else if (replayEnabled && it.opts?.retryIfLost && !it.retried && it.ttl > SHORT_TTL_MS) {
      alive.push({ ...it, retried: true, expiry: now + it.ttl });
    }
  }
  queue = alive;
  if (queue.length === 0) return;
  // Plus haute priorité d'abord (ordre d'insertion conservé à priorité égale).
  queue.sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]);
  // La sécurité part toujours ; le reste attend que la voie soit libre.
  // La phrase doit aussi **finir** avant le prochain freinage (garde selon sa longueur).
  const free = laneFree(now);
  const idx = queue.findIndex(
    (it) =>
      PRIORITY_RANK[it.priority] >= PRIORITY_RANK.critical ||
      (free && (laneFree(now, it.text) || now - (it.expiry - it.ttl) > FIT_MAX_WAIT_MS)),
  );
  if (idx < 0) {
    if (!retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void pump();
      }, 150);
    }
    return;
  }
  const item = queue.splice(idx, 1)[0];
  const job: InFlight = { item, rank: PRIORITY_RANK[item.priority] };
  inflight = job;
  let played: boolean | "late" = false;
  try {
    played = await trySynthAndPlay(job);
  } catch {
    /* synthèse en erreur : repli voix système */
  }
  // Annulée ou devancée pendant la synthèse : la file a déjà repris sans elle.
  if (inflight !== job) return;
  inflight = null;
  if (played === "late") {
    void appLog.write("info", "radio", `non dite (prête trop tard) : ${item.raw.slice(0, 80)}`).catch(() => {});
    item.onEnd?.();
    void pump();
    return;
  }
  if (!played) {
    // Plus de voix Windows dans l'app (D-81) : Derek manquant ou en panne, la phrase n'est
    // pas dite (tracée). La voix du navigateur ne sert plus qu'en développement hors Tauri.
    if (isTauri()) {
      if (!item.opts?.recordedAudio)
        void appLog
          .write("info", "radio", `non dite (Derek ${piperDown(norm(item.lang)) ? "en pause" : "indisponible"}) : ${item.raw.slice(0, 80)}`)
          .catch(() => {});
      item.onEnd?.();
      void pump();
      return;
    }
    playSpeech(item);
  }
}

/**
 * Met une annonce en file. Une annonce `critical` **interrompt** une annonce en
 * cours de priorité inférieure. Les doublons (même texte déjà en file ou en
 * cours) sont ignorés pour éviter le bégaiement.
 */
/**
 * Normalise le jargon course pour la synthèse — Piper lit les formes écrites
 * telles quelles : « P13 » devient un mot déformé, « 1:42.123 » est lu avec
 * « deux-points », « km/h » avec « slash », « 0.5 » à l'anglaise en FR/ES/DE/IT.
 * On réécrit en toutes lettres, par langue. S'applique à TOUT ce qui est dit
 * (spotter, coach, test IA) — les textes affichés ne sont pas touchés.
 */
export function normalizeForTts(text: string, lang: string): string {
  const w = ttsWords(lang);
  let s = text;
  // « P13 » / « T4 » collés → « P 13 » (épelé lettre puis nombre).
  s = s.replace(/\b([PT])(\d{1,2})\b/g, "$1 $2");
  // Catégories, liste fermée (pas de motif générique lettres+chiffre qui
  // abîmerait un nom propre). Avec chiffre : sigle d'un bloc + chiffre en toutes
  // lettres (« LMP2 » → « LMP deux ») — « L M P 2 » faisait sauter le « 2 » à la
  // voix en ligne et l'épellement espacé sonnait haché (choix utilisateur).
  // Sans chiffre : épelées (« GTE » → « G T E »).
  s = s.replace(/\b(LMGT3|LMP[123]|GT3)\b/g, (m) => `${m.slice(0, -1)} ${words99(Number(m.slice(-1)), lang, "plain")}`);
  s = s.replace(/\b(LMDh|GTE)\b/g, (m) => m.toUpperCase().split("").join(" "));
  // Temps au tour « 1:42.881 » → convention radio : « une 42 881 » (pas de
  // « minute » ni de « virgule » ; « une » au féminin en FR). Minute à 1
  // chiffre : un tour dure moins de 10 min — évite de réécrire une heure
  // « 14:30 ».
  // Virgules entre les blocs : sans elles, « 2 26 707 » est lu « vingt-six
  // mille sept cent sept » (séparateur de milliers).
  const minWord = (m: string) => (norm(lang) === "fr" && m === "1" ? "une" : m);
  s = s.replace(
    /\b(\d):(\d{2})\.(\d{1,3})\b/g,
    (_, m, sec, ms) => `${minWord(m)}, ${sec}, ${ms}`,
  );
  s = s.replace(/\b(\d):(\d{2})\b/g, (_, m, sec) => `${minWord(m)}, ${sec}`);
  // Écarts signés « +0.5 » / « -0.3 » (signe collé au chiffre uniquement).
  s = s.replace(/(^|\s)\+(?=\d)/g, `$1${w.plus} `);
  s = s.replace(/(^|\s)-(?=\d)/g, `$1${w.minus} `);
  // Suffixe secondes « 0.5s » / « 34s » → « 0.5 secondes » (le point est
  // traité juste après).
  s = s.replace(/\b(\d+(?:[.,]\d+)?)\s?s\b/g, `$1 ${w.seconds}`);
  // Prononciation française des gommes : « medium » est lu à l'anglaise par Piper ;
  // « médium » donne la prononciation attendue (le texte affiché n'est pas touché).
  if (norm(lang) === "fr") {
    s = s.replace(/\b([Mm])edium(s?)\b/g, (_m, c: string, pl: string) => `${c}édium${pl}`);
    // Mots anglais mal lus par la voix française : graphies phonétiques retenues
    // après écoute de la voix Piper (visite guidée, 2026-11-23).
    s = s.replace(/\bLMU Stats Viewer\b/gi, "L M U Stat vieweur");
    s = s.replace(/\bLe Mans Ultimate\b/gi, "Leuman ultimète");
    // « Salut » : Piper fait sonner le « t » final.
    s = s.replace(/\b([Ss])alut\b/g, (_m, c: string) => `${c}alu`);
    s = s.replace(/\b([Oo])verlays?\b/g, (_m, c: string) => `${c}veurlaid`);
  }
  // Unités.
  s = s.replace(/\bkm\/h\b/gi, w.kmh);
  s = s.replace(/°\s?[CF]\b/g, ` ${w.degrees}`);
  // Impérial (D-97) : symboles écrits par l'IA ou une note (« 132 mph », « 50 ft », « 5 gal »).
  s = s.replace(/\bmph\b/gi, w.mph);
  s = s.replace(/(\d)\s?ft\b/g, `$1 ${w.feet}`);
  s = s.replace(/(\d)\s?gal\b/g, `$1 ${w.gallons}`);
  // « % » seul est refusé par la voix en ligne (que de la ponctuation) : en toutes lettres.
  s = s.replace(/\s?%/g, ` ${w.percent}`);
  // Numéros de version : « point », pas « virgule ». Trois nombres ou plus (« 1.4.2 »), ou
  // deux après « LMU », « v » ou « version » (« LMU 1.5 », « v0.86 »).
  const dot = (m: string) => m.split(".").join(` ${w.point} `);
  s = s.replace(/\b\d+(?:\.\d+){2,}\b/g, dot);
  s = s.replace(
    /(\b(?:LMU|v|versions?|versión|versione|versão|Version|versie)\s?)(\d+\.\d+)\b/gi,
    (_m, pre: string, num: string) => pre + dot(num),
  );
  // Russe et polonais : le nom s'accorde avec le nombre (« 3 круга », « 5 кругов »), tant
  // qu'il est encore écrit en chiffres.
  s = agreeCounts(s, lang);
  // Décimales restantes : « 0.5 » lu à l'anglaise hors EN → mot local. Le
  // lookahead couvre les suites « 1.0.3 » (chaque point est traité).
  if (norm(lang) !== "en") s = s.replace(/(\d)\.(?=\d)/g, `$1 ${w.decimal} `);
  // Russe et polonais : sigles et nombres en lettres, au genre et au cas voulus (« две минуты »).
  s = spokenNumbers(spokenSigles(s, lang), lang);
  return s.replace(/\s{2,}/g, " ").trim();
}

export function speak(
  text: string,
  lang: string,
  priority: VoicePriority = "normal",
  ttlMs?: number,
  opts?: SpeakOpts,
) {
  if (!text || (!speechSupported() && !isTauri())) return;
  const raw = text;
  text = normalizeForTts(text, lang);
  // Doublon : déjà en lecture, en cours de synthèse ou en file. Une annonce plus
  // prioritaire **remplace** l'entrée en file : sinon une alerte critique restait
  // bloquée par un bavardage identique déjà en attente.
  const rank = PRIORITY_RANK[priority];
  const tag = opts?.replaceTag;
  if (tag) {
    queue = queue.filter((it) => it.opts?.replaceTag !== tag);
    if (inflight?.item.opts?.replaceTag === tag && inflight.item.text !== text) inflight = null;
  }
  if (current?.text === text && rank <= current.rank) return;
  if (inflight?.item.text === text && rank <= inflight.rank) return;
  const dupAt = queue.findIndex((it) => it.text === text);
  if (dupAt >= 0) {
    if (rank <= PRIORITY_RANK[queue[dupAt].priority]) return;
    queue.splice(dupAt, 1);
  }
  const ttl = ttlMs !== undefined && ttlMs > 0 ? ttlMs : TTL[priority];
  const item: QueueItem = { text, raw, lang, priority, expiry: Date.now() + ttl, ttl, opts, onEnd: opts?.onHeard };
  // Alerte à vie courte (hors « libre » du spotter) : elle périmerait derrière une réponse.
  const beforeAnswer = priority === "critical" && ttl <= SHORT_TTL_MS && !tag;
  if (beforeAnswer && inflight?.item.answer) releaseInflight();
  const at = beforeAnswer ? queue.findIndex((it) => it.answer) : -1;
  if (at >= 0) queue.splice(at, 0, item);
  else queue.push(item);
  if (beforeAnswer && current?.item.answer) {
    const cut = current;
    cut.end(false);
    requeueAnswer(cut.item);
  } else if (current && PRIORITY_RANK[priority] > current.rank) {
    // Interrompt l'annonce en cours, moins prioritaire ; elle sera redite une
    // fois après (« Je répète… ») si elle le prévoit et reste fraîche.
    const cut = current;
    cut.end(false);
    if (cut.item.answer) requeueAnswer(cut.item);
    else requeueCut(cut.item);
  } else if (inflight && PRIORITY_RANK[priority] > inflight.rank) {
    // Plus urgente que l'annonce en cours de synthèse : elle passe devant, sans
    // attendre la réponse du service ; l'autre, jamais entendue, suit telle quelle.
    releaseInflight();
  }
  void pump();
}

/**
 * Coupe et vide tout (désactivation des annonces, changement de session).
 * `keepCritical` (réponse au pilote, lecture d'une fenêtre) ne fait disparaître aucune
 * alerte : celles en file ou en synthèse restent ; celle en lecture va au bout si elle
 * est courte (spotter, décompte) ou déjà redite, sinon elle est coupée et redite une fois.
 */
export function cancelSpeech(opts?: { keepCritical?: boolean }) {
  const keep = opts?.keepCritical === true;
  // Synthèse en vol ignorée à l'arrivée ; la file repart aussitôt (une annonce
  // posée juste après, ex. `announce`, n'attend plus la fin de la requête).
  // Décision d'arrêt (« ta fenêtre se ferme ») : elle suit la réponse, avec une vie neuve.
  const kept = keep ? [...(inflight ? [inflight.item] : []), ...queue].filter(isDecision) : [];
  if (!keep || (inflight && !isAlert(inflight.item))) inflight = null;
  queue = keep ? [...queue.filter(isAlert), ...kept.map((it) => ({ ...it, ttl: DECISION_KEEP_MS, expiry: Date.now() + DECISION_KEEP_MS }))] : [];
  // Plus rien d'« entendu » : « Répète » ne doit pas redire la séance précédente.
  lastSpokenText = "";
  lastSpokenRaw = "";
  lastSpokenLang = "";
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  const cut = current;
  if (keep && cut && isAlert(cut.item) && (cut.item.ttl <= SHORT_TTL_MS || !canReplay(cut.item))) return;
  if (cut) cut.end(false);
  current = null;
  if (keep && cut && isAlert(cut.item)) requeueCut(cut.item);
  else if (keep && cut && isDecision(cut.item) && !cut.item.retried) queue.push({ ...cut.item, retried: true, ttl: DECISION_KEEP_MS, expiry: Date.now() + DECISION_KEEP_MS });
  if (speechSupported()) window.speechSynthesis.cancel();
  cancelRadio();
  // Alertes gardées : elles partent même si l'appelant ne dit rien ensuite.
  if (queue.length) setTimeout(() => void pump(), 0);
}

/** Le pilote a pris sa décision (« box », « je reste ») : le rappel qui l'attendait n'a plus d'objet. */
export function dropPendingDecisions(): void {
  queue = queue.filter((it) => !isDecision(it));
  if (inflight && isDecision(inflight.item)) inflight = null;
}

/**
 * Annonce **à la demande** : interrompt tout sauf une alerte courte et joue aussitôt
 * (priorité critique). Utilisée par le spotter (raccourci global Statut / Répète) où une
 * réponse différée ou dédupliquée n'aurait pas de sens — l'utilisateur vient de
 * « poser une question », on répond tout de suite, même si c'est le même texte.
 */
export function announce(text: string, lang: string, onEnd?: () => void, opts?: SpeakOpts) {
  if (!text || (!opts?.recordedAudio && !speechSupported() && !isTauri())) {
    onEnd?.();
    return;
  }
  const raw = text;
  text = normalizeForTts(text, lang);
  cancelSpeech({ keepCritical: true });
  const item: QueueItem = {
    text,
    raw,
    lang,
    priority: "critical",
    expiry: Date.now() + TTL.critical,
    ttl: TTL.critical,
    onEnd,
    opts,
    answer: true,
  };
  // Devant les alertes critiques conservées : le pilote vient de poser une question. Sauf
  // celles à vie courte, qui périmeraient pendant la réponse.
  const short = (it: QueueItem) => it.ttl <= SHORT_TTL_MS;
  queue = [...queue.filter(short), item, ...queue.filter((it) => !short(it))];
  void pump();
}

/**
 * Réponse au pilote (question à la radio, lecture d'une analyse du Coach IA) :
 * comme `announce`, mais peut utiliser la voix en ligne si elle est activée.
 * Ne pas l'employer pour une alerte ni pour « Répète » (qui peut rejouer une alerte).
 */
export function announceAnswer(text: string, lang: string, onEnd?: () => void, opts?: { patient?: boolean }) {
  const patient = opts?.patient === true;
  // Longue lecture hors course (Coach IA) : pas un échange radio, pas d'ambiance.
  announce(text, lang, onEnd, { cloudOk: true, patient, ambience: !patient });
}

/** Phrase toujours dite en voix locale (Piper / voix système) : ni paquet ni voix en ligne. */
export function announceLocal(text: string, lang: string) {
  announce(text, lang, undefined, { localOnly: true });
}

/** Exemple ▶ de la Config : voix en ligne du joueur si activée, sinon Derek (Piper). */
export function announceExample(text: string, lang: string) {
  announceAnswer(text, lang);
}

/**
 * Joue une phrase avec la voix en ligne (bouton « Tester » de la Config), sans
 * repli : renvoie la durée de la requête, ou lève l'erreur du fournisseur.
 */
export async function previewCloudVoice(text: string, lang: string): Promise<number> {
  const ctx = audioContext();
  if (!ctx) throw new Error("audio");
  const t0 = performance.now();
  const bytes = await cloudSynth(normalizeForTts(text, lang), norm(lang), speechRate, {
    cacheable: false,
    test: true,
  });
  const ms = Math.round(performance.now() - t0);
  if (!bytes) throw new Error("audio");
  const raw = await ctx.decodeAudioData(bytes);
  cancelSpeech();
  const item: QueueItem = {
    text,
    raw: text,
    lang,
    priority: "normal",
    expiry: Date.now() + TTL.normal,
    ttl: TTL.normal,
  };
  playBuffer(ctx, await styleVoiceBuffer(ctx, raw), item);
  return ms;
}

/**
 * Rejoue la dernière annonce émise (commande spotter « Répète »).
 * Renvoie `false` si rien n'a encore été dit (l'appelant peut alors donner un
 * repli, ex. le statut).
 */
export function repeatLast(): boolean {
  if (!lastSpokenText) return false;
  // Texte d'origine : la normalisation est idempotente, et l'annonce chiffrée reste reconnaissable.
  announce(lastSpokenRaw || lastSpokenText, lastSpokenLang);
  return true;
}

/**
 * Joue immédiatement une phrase (bouton « Tester » de la config). `localOnly` :
 * test de la voix locale, même quand la voix en ligne dit aussi les alertes.
 */
export function previewVoice(text: string, lang: string, opts?: { localOnly?: boolean }) {
  announce(text, lang, undefined, { localOnly: opts?.localOnly === true, ambience: "demo" });
}
