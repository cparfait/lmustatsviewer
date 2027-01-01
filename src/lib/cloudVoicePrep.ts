/**
 * « Préparer la voix » (voix en ligne, bêta) : liste des phrases fixes de
 * l'ingénieur à générer d'avance et estimation du coût. Module pur (testé par
 * `radio.suite.ts`) ; la génération elle-même est dans `cloudVoice.ts`.
 *
 * Deux familles :
 *  - l'information (`normal`, `chatty`) : dite en direct si elle n'est pas prête ;
 *  - les phrases urgentes (sécurité `critical`, spotter, coach) : la voix en ligne
 *    ne les dit **que préparées** (lecture instantanée du cache), sinon Piper —
 *    une alerte n'attend jamais le réseau. Réglage « Alertes en voix locale » :
 *    en course elles restent toutes sur Piper (`cloudModeFor`), mais la préparation
 *    les génère quand même, et le réglage se coupe à la fin d'une préparation
 *    complète (`prepFreesLocalAlerts`). Le pilote peut le réactiver ensuite.
 *
 * Les annonces chiffrées s'y ajoutent par morceaux (nombres, parties fixes des
 * gabarits : `cloudVoiceSegments.ts`), recollés à la lecture.
 */

import { splitVariants } from "@/lib/engineer/variants";
import type { VoicePriority } from "@/lib/voice";
import type { CloudNumbersMode } from "@/lib/cloudVoice";

/**
 * Comment la voix en ligne traite une annonce :
 *  - `live` : en direct (requête au fournisseur si la phrase n'est pas en cache) ;
 *  - `cached` : seulement si la phrase est déjà prête (cache mémoire ou disque) ;
 *  - `off` : jamais (Piper).
 * Les réponses au pilote (`cloudOk`) passent en direct malgré leur priorité critique.
 */
export type CloudMode = "live" | "cached" | "off";

export function cloudModeFor(priority: VoicePriority, cloudOk: boolean, alertsLocal: boolean): CloudMode {
  if (priority === "normal" || priority === "chatty") return "live";
  if (priority === "critical" && cloudOk) return "live";
  return alertsLocal ? "off" : "cached";
}

/**
 * « Alertes en voix locale » n'a plus d'objet après une génération sans échec : les
 * alertes ont leur voix IA, lue dans le cache, sans jamais attendre le réseau. Rien de
 * généré (`generated` à 0) : pas de changement, un choix du pilote n'est pas écrasé.
 */
export function prepFreesLocalAlerts(outcome: string, generated: number, failed: number): boolean {
  return outcome === "done" && generated > 0 && failed === 0;
}

/**
 * Gabarits `live.*` dits par `useRaceEngineer.ts` en priorité `normal`/`chatty`
 * et sans variable. Le test « préparation de la voix » relit le source de
 * l'ingénieur : une clé ajoutée là-bas sans être reportée ici le fait échouer.
 */
export const CLOUD_PREP_KEYS: readonly string[] = [
  "vFlagGreen",
  "vCrippled",
  "vStart30",
  "vStart10",
  "vChequered",
  "vTrackSlippery",
  "vTrackWet",
  "vColdTyres",
  "vTyreWear",
  "vTyreOverheat",
  "vTakeLead",
  "vGapAhead",
  "vUnderAttack",
  "vBlueFlag",
  "vPurpleSector",
  "vPitRequest",
  "vPitExitLimiter",
  "vPitDone",
  "vFinalLap",
  "vHalfway",
  "vPaceHolding",
  "vLastMinute",
  "vBatterySaturated",
  "vPostureAttack",
  "vEngineTemp",
  "vAeroLight",
  "vAeroHeavy",
  "vRainStart",
  "vRainStop",
  "vRainHeavier",
  "vRefuelNeeded",
  "vAskLapPref",
  // Annonces de course (sans variable, information).
  "vPenaltyServed",
  "vDriverSwapAnon",
  "vDriverSwapYou",
  "vPitsClosed",
  "vPitsOpen",
  "vFoCatchUpSc",
  "vFoFollowSc",
  "vTyresToWets",
  "vTyresToSlicks",
  "vStartGarageWets",
  "vStartGarageSlicks",
  "vStartAskWets",
  "vStartAskSlicks",
  "vStartGridWets",
  "vStartGridSlicks",
  "vPressureOk",
  "vTyresDirty",
  "vCrashCheck",
  "vCrashResume",
  "vContactOk",
  "vContactNoMore",
  "vContactLight",
  "vLapAllowance",
  "vTooSlow",
  "vUnsportsmanlike",
  "vHeadlights",
  "vCrewReady",
  "vTierTop",
  // Veille du 2026-12-02 (réglages désactivés par défaut).
  "vPenMenuSet",
  "vLapCancelled",
  "vTyresReady",
  "vRetiredAheadDirect",
  "vRetiredAheadAnon",
  "vDqAheadAnon",
  "vRiskyAheadAnon",
  "vRiskyBehindAnon",
  "vTyreStockNone",
  "vTyreStockOneSet",
  "vGridFuelTight",
  "vGridSetupUnsaved",
  "vGridSetupQuali",
  "vPenMenuRestored",
  "vPenMenuNotRestored",
  "vCautionBox",
  "vCautionStay",
  "vCautionTyres",
  "vFuelBeforeEnergy",
  "vTrackLimitsPace",
  "vLapInvalidated",
  // Cause du tête-à-queue (analyses de séance).
  "vSpinBrake",
  "vSpinLift",
  "vSpinPower",
  "vSpinSpeed",
  // Danger levé devant (« c'est reparti »).
  "vHazardClear",
  // Tour annulé qui aurait été le meilleur.
  "vLapCancelledBest",
  // Tour d'arrêt annoncé par le pilote, atteint.
  "vBoxPlanned",
  // Jour / nuit, phares éteints la nuit, gomme de la piste (`daylight.ts`).
  "vNightfall",
  "vDaybreak",
  "vHeadlightsNight",
  "vHeadlightFlash",
  "vRubberUp",
  "vRubberDown",
  "vRubberGreen",
];

/**
 * Gabarits urgents sans variable : sécurité (`critical` dans `useRaceEngineer.ts`),
 * spotter (`SPOT_KEYS`) et conseils fixes du coach de relais (`coach/stint.ts`).
 * Préparés pour que la voix en ligne les dise sans délai ; le test « préparation
 * de la voix » vérifie que chaque gabarit critique sans variable y figure.
 */
export const CLOUD_PREP_ALERT_KEYS: readonly string[] = [
  "vFlagYellow",
  "vFlagFcy",
  "vFcyPrep",
  "vFcyCount",
  "vFlagStopped",
  "vBoxBox",
  "vPitsClosedBox",
  "vBoxBoxEnergy",
  "vPitGo",
  "vPuncture",
  "vWheelDetached",
  "vPenalty",
  "vDamage",
  "vOverheat",
  "vBrakeOverheat",
  "vBrakeHotFront",
  "vBrakeHotRear",
  "vPitLaneLimiter",
  "vLimiterForgotten",
  "vPitEntryLimiter",
  "vPitExitLimiterOn",
  "vSpotLeft",
  "vSpotRight",
  "vSpotThree",
  "vSpotClear",
  "vSpotClearLeft",
  "vSpotClearRight",
  "vSpotStill",
  "vStintLiftCoast",
  "vStintLiftCoastEnergy",
  "vDrillNone",
  // Annonces de course urgentes (sans variable).
  "vScOut",
  "vScIn",
  "vRestart",
  "vFoNoPassSc",
  "vExitTraffic",
  "vWrongWay",
  "vBlueWarning",
  "vPenOneLap",
  "vPenEnterPits",
  "vPitEntrySoon",
  "vHazardAhead",
  "vHazardOffAhead",
  "vCrashAhead",
  "vOffTrackAhead",
  "vWrongWayCar",
  "vBoxCount1",
  "vBoxNow",
  "vRejoinWait",
  "vRejoinWaitOff",
  "vRejoinGo",
];

/**
 * Gabarits d'information dits hors de `useRaceEngineer.ts` (records au volant,
 * repères de revue : `engineer/sideCallouts.ts`), sans variable, en priorité `normal`.
 */
export const CLOUD_PREP_EXTRA_KEYS: readonly string[] = [
  "vRecordPersonal",
  "vRecordClass",
  "vRecordCommunity",
  "vReviewMark",
];

/**
 * Phrases de l'ingénieur quand on lui parle (accusé, « pas compris », coach
 * indisponible, rappels de cause) : clés i18n **complètes**, hors `live.*` (non
 * personnalisables). Dites en réponse (`announceAnswer` : en direct si absentes),
 * préparées pour partir sans délai dans la voix en ligne plutôt qu'en Piper.
 */
export const CLOUD_PREP_ANSWER_KEYS: readonly string[] = [
  "coach.voiceAck1",
  "coach.voiceAck2",
  "coach.voiceAck3",
  // « Ingénieur » seul : « je t'écoute » (`useCoachVoice.ts`).
  "coach.wakeAck",
  "coach.voiceUnclear",
  "coach.voiceUnavailable",
  "coach.voiceNotUnderstood",
  "coach.voiceTestNeedsAi",
  "coach.voiceHintModel",
  "coach.voiceHintKey",
  "coach.voiceUnsure",
  "coach.voiceGiveUp",
  "coach.voiceTooLate",
  "coach.voiceMicMuted",
  "coach.voiceListenBroken",
  "coach.voiceNoAi",
  "coach.voiceNotConfigured",
  // Garde-fous du coach IA (réponse vide, chiffre inventé, promesse d'action…).
  "coach.guardAckEmpty",
  "coach.guardAckWhere",
  "coach.guardNoData",
  "coach.guardNoAction",
  "coach.guardUnsure",
  "coach.guardUnit",
  "coach.guardPremise",
  "coach.guardContradiction",
  // Question qui demande le coach IA, sans lui (`engineer/ask.ts`).
  "onboardingVoice.testNeedsAi",
  // Bilan au box sans défaut (`useBoxDebrief.ts`).
  "lab.debrief.sayBalanced",
];

/**
 * Gabarits parlés de `live.*` : annonces (`v…`), réponses (`sp…`, `a…` de
 * `engineer/answers.ts`), notes vocales (`note…`) et réponses aux ordres du stand
 * (`pitCmd…`, `pitReq…`, `pitAdj…`, `pitNext…`, `pitEnergy…`, `pitLoss…`).
 */
const SPOKEN_LIVE = /^(v|sp|a|note|pit(?:Cmd|Req|Adj|Next|Energy|Loss|Say))[A-Z]/;

/**
 * **Toutes** les phrases fixes (sans variable) que l'ingénieur peut dire, lues dans
 * le bundle `live` de la langue : réponses aux questions et aux boutons, débrief,
 * notes vocales… en plus des listes ci-dessus. Rien ne peut être oublié : une
 * phrase ajoutée au bundle est préparée d'office.
 */
export function spokenFixedKeys(live: Record<string, unknown> | undefined): string[] {
  if (!live) return [];
  return Object.keys(live).filter((k) => {
    const v = live[k];
    return SPOKEN_LIVE.test(k) && typeof v === "string" && v.length > 0 && !v.includes("{{");
  });
}

/**
 * Alertes urgentes à roue nommée (`{{wheel}}`, crevaison et roue arrachée) : la voix
 * en ligne ne les dit que préparées, donc préparées pour chacune des 4 roues.
 */
export const CLOUD_PREP_WHEEL_KEYS: readonly string[] = ["vPunctureWheel", "vWheelDetachedWheel"];

/**
 * Annonces à cause nommée (`{{cause}}`) : pénalité typée et disqualification. Les
 * causes forment une liste fermée (`live.<ns>.*`) : chaque phrase est préparée
 * entière, une par cause, pour que la voix préparée la dise sans Piper.
 */
export const CLOUD_PREP_CAUSE_KEYS: readonly { key: string; ns: "penCause" | "dqCause" }[] = [
  { key: "vPen_stopGo", ns: "penCause" },
  { key: "vPen_driveThrough", ns: "penCause" },
  { key: "vPen_time", ns: "penCause" },
  { key: "vDisqualified", ns: "dqCause" },
];

/** Un gabarit à cause nommée, rendu pour chaque cause. */
export function causeTemplates(tpl: string, causes: string[]): string[] {
  return causes.map((c) => tpl.replace(/\{\{\s*cause\s*\}\}/g, c));
}
/** Clés `live.wheelVoice.*`, dans l'ordre des roues de la télémétrie. */
export const WHEEL_VOICE_KEYS = ["fl", "fr", "rl", "rr"] as const;

/** Un gabarit à roue nommée, rendu pour chaque roue (noms dits, dans la langue). */
export function wheelTemplates(tpl: string, wheelNames: string[]): string[] {
  return wheelNames.map((w) => tpl.replace(/\{\{\s*wheel\s*\}\}/g, w));
}

/**
 * Gabarits à préparer : tout (information, alertes, spotter, coach), quels que
 * soient « Alertes en voix locale » et « Annonces chiffrées » (décision du
 * mainteneur, 2026-10-18). Ces réglages ne changent que ce qui est dit en course.
 */
export function cloudPrepKeys(): string[] {
  return [...CLOUD_PREP_KEYS, ...CLOUD_PREP_EXTRA_KEYS, ...CLOUD_PREP_ALERT_KEYS];
}

/**
 * Une phrase chiffrée peut-elle être assemblée dans ce mode ? Urgent (`cached`)
 * sauf réglage `off` ; information (`live`) seulement avec « tout assemblé », ou
 * préparée d'avance pour partir sans délai (`prepared` : l'accueil au circuit).
 */
export function assembleAllowed(mode: CloudMode, numbers: CloudNumbersMode, prepared = false): boolean {
  return numbers === "all" || (numbers === "alerts" && (mode === "cached" || prepared));
}

/**
 * Phrase fixe : sans chiffre (et pas un paragraphe), elle revient mot pour mot →
 * cache (mémoire pour Piper, disque pour la voix en ligne). Critère partagé avec
 * `voice.ts` : le cache préparé n'est utile que si la course le relit. Plafond
 * relevé de 70 à 160 caractères (2026-10-16) : les questions de l'ingénieur
 * (« tes chronos, tu les veux… ») se préparent aussi.
 */
export function isFixedPhrase(text: string): boolean {
  return text.length <= 160 && !/\d/.test(text);
}

/**
 * Une phrase issue d'un gabarit sans variable se prépare entière, même si elle
 * est longue ou contient un chiffre fixe. Chaque variante est normalisée comme
 * à la lecture et ajoutée une seule fois.
 */
export function fixedPhrases(templates: string[], normalize: (text: string) => string): string[] {
  const out = new Set<string>();
  for (const tpl of templates) {
    // Un gabarit à variable (texte personnalisé) n'est jamais dit tel quel.
    if (tpl.includes("{{")) continue;
    for (const v of splitVariants(tpl)) {
      const text = normalize(v);
      if (text) out.add(text);
    }
  }
  return [...out];
}

/**
 * Tarif public approximatif en dollars par million de caractères (relevé le
 * 2026-10-15, cf. `voice-eval/README.md`). Une estimation pour décider, pas une
 * facture : les forfaits et crédits gratuits varient d'un compte à l'autre.
 */
const USD_PER_M_CHARS: Record<string, number> = {
  openai: 15,
  "openai:tts-1-hd": 30,
  elevenlabs: 40,
  cartesia: 50,
  // Chirp 3 HD, au-delà du million de caractères gratuit par mois (tarif de mémoire,
  // page de prix non lisible le 2026-10-15 : à confirmer).
  google: 30,
  // Serveur sur le PC du joueur : gratuit.
  local: 0,
};

/** Coût estimé (USD) de `chars` caractères chez `provider` avec `model`. */
export function estimateCostUsd(provider: string, model: string, chars: number): number {
  const rate = USD_PER_M_CHARS[`${provider}:${model}`] ?? USD_PER_M_CHARS[provider] ?? 50;
  return (chars * rate) / 1_000_000;
}
