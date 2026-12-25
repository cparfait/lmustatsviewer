/**
 * Règles et constantes des annonces de l'ingénieur, sorties de `useRaceEngineer.ts`
 * (audit 2026-12-22, M-13) : aucune dépendance à React, chaque fonction se teste seule.
 */

import type { Tr } from "@/i18n";
import { appLog, config } from "@/lib/api";
import { lapVoiceText } from "@/lib/lapVoiceText";
import type { SpotCall } from "./proximity";
import { engineer } from "./state";
import type { VigieEvent } from "./vigie";

export type FlagKind = "green" | "yellow" | "fcy" | "stopped" | "over" | "none";

export function flagFromPhase(phase: number, yellow: number): FlagKind {
  if (phase === 6) return "fcy";
  if (phase === 7) return "stopped";
  if (phase === 8) return "over";
  if (yellow > 0 && yellow !== 6) return "yellow";
  if (phase === 5) return "green";
  return "none";
}

/**
 * Le vert mérite-t-il d'être annoncé ? Oui pour une relance (après jaune, FCY ou drapeau
 * rouge) et un départ de course vu en direct. Non en arrivant sur une séance déjà verte :
 * rien ne démarre, en essais comme en rejoignant une course en cours.
 */
export function greenIsNews(prev: FlagKind, isRace: boolean, sessionReset: boolean): boolean {
  if (prev === "yellow" || prev === "fcy" || prev === "stopped") return true;
  return isRace && prev === "none" && !sessionReset;
}

/** Temps au tour en forme parlée (`lapVoiceText`) : « une minute, 23, 456 » en
 *  français, ou « 23.456 secondes » si < 1 min. « 1 » → forme parlée localisée (`vMinOne`) : en français le TTS
 *  prononçait « un minute » au masculin. `tenth` : arrondi au dixième
 *  (« une minute 23.5 ») — un muret ne lit pas les millièmes à la radio. */
export function fmtLapVoice(s: number, t: Tr, tenth = false): string {
  if (!s || s <= 0 || !isFinite(s)) return "";
  // Arrondi avant de séparer les minutes, sinon « 1:60.0 » (audit 2026-12-19, I-6).
  const unit = tenth ? 10 : 1000;
  const q = Math.round(s * unit);
  const m = Math.floor(q / (60 * unit));
  const sec = ((q % (60 * unit)) / unit).toFixed(tenth ? 1 : 3);
  return lapVoiceText(m, sec, t as never);
}

/** Délai de stabilisation de la télémétrie après un (re)démarrage de session. */
export const WARMUP_MS = 6000;
/**
 * Durée de vie d'une annonce non critique quand la radio attend une zone calme
 * (ms) : en enchaînement de virages, la voie peut rester fermée plusieurs
 * secondes ; au-delà, l'info est périmée et abandonnée.
 */
export const QUIET_TTL_MS = 10000;
/** Journal de l'app : ces étapes sont muettes à l'écran, seule trace d'une annonce perdue. */
export const trace = (level: "info" | "warn", message: string) => void appLog.write(level, "radio", message).catch(() => {});
/** Durée de vie de l'accueil dans la file vocale (ms) : il n'est pas périssable. */
export const ARRIVAL_TTL_MS = 30000;
/** Attente maximale de la synthèse préparée de l'accueil (ms) : au-delà, il part quand même. */
export const ARRIVAL_PREWARM_MAX_MS = 5000;
/** Valeur rF2 du drapeau bleu (mFlag) — À CONFIRMER en piste si faux positifs. */
export const BLUE_FLAG = 6;
/** Préavis « plus rapide derrière » déjà donné pour cette voiture : pas de bleu redondant (s). */
export const BLUE_AFTER_PREVIEW_S = 30;
/** Une sauvegarde de course LMU plus vieille que ça n'explique pas un « abandon » (s). */
export const RACE_SAVE_MAX_AGE_S = 600;
/** Préavis prédit : on prévient quand le contact est à moins de ça (s). */
export const FASTER_CONTACT_WARN_S = 15;
/** Préavis prédit : voitures rapides examinées jusqu'à cet écart de piste derrière (s). */
export const FASTER_SCAN_S = 90;

/**
 * Coût de chauffe mesuré : mémorisé par circuit × classe (`tyre_warmup_map`)
 * pour servir dès la séance suivante (réponses « quels pneus changer »).
 */
export function saveWarmup(track: string, cls: string, seconds: number): void {
  if (!track || !cls) return;
  void (async () => {
    try {
      const raw = (await config.get("tyre_warmup_map")) || "{}";
      const map = JSON.parse(raw) as Record<string, number>;
      map[`${track}::${cls}`] = Math.round(seconds * 10) / 10;
      engineer.warmupPrior = map;
      await config.set("tyre_warmup_map", JSON.stringify(map));
    } catch {
      /* persistance best-effort */
    }
  })();
}

/**
 * Alerte « seuil tenu » : ne déclenche qu'après `sustainMs` continus au-dessus
 * du seuil, puis se tait pendant `cooldownMs`. Évite le spam sur les pics
 * transitoires (ex. freins chauds à chaque gros freinage).
 */
export function sustainedAlert(
  s: { since: number; last: number },
  over: boolean,
  now: number,
  sustainMs: number,
  cooldownMs: number,
): boolean {
  if (!over) {
    s.since = 0;
    return false;
  }
  if (s.since === 0) s.since = now;
  if (now - s.since < sustainMs) return false;
  if (now - s.last < cooldownMs) return false;
  s.last = now;
  return true;
}

/** Annonces du spotter de proximité (gabarits `live.vSpot*`). */
export const SPOT_KEYS: Record<SpotCall, string> = {
  left: "live.vSpotLeft",
  right: "live.vSpotRight",
  three: "live.vSpotThree",
  clear: "live.vSpotClear",
  clearLeft: "live.vSpotClearLeft",
  clearRight: "live.vSpotClearRight",
  still: "live.vSpotStill",
};
/** Le spotter tient le canal : pas d'annonce non critique pendant ce délai (ms). */
export const SPOT_HOLD_MS = 4000;
/** Phrases fixes préparées d'avance (aucune latence de synthèse au moment critique). */
export const PREWARM_KEYS = [
  "live.vFlagYellow",
  "live.vFlagFcy",
  "live.vFcyPrep",
  "live.vFcyCount",
  "live.vFlagStopped",
  "live.vBoxBox",
  "live.vBoxBoxEnergy",
  "live.vPuncture",
  "live.vPitLaneLimiter",
  "live.vLimiterForgotten",
  "live.vPitEntryLimiter",
  "live.vPitExitLimiterOn",
  "live.vPitGo",
  "live.vWrongWay",
  "live.vScOut",
  "live.vScIn",
  "live.vRestart",
  "live.vBlueWarning",
  "live.vExitTraffic",
];

/** Roues dans l'ordre FL, FR, RL, RR (clés `live.wheelVoice.*`). */
export const WHEEL_KEYS = ["fl", "fr", "rl", "rr"];

/** En dessous, pas d'annonce d'écart devant / derrière (voiture arrêtée ou au ralenti) (km/h). */
export const GAP_MIN_SPEED_KMH = 60;

/** Phrase de l'ingénieur pour chaque alerte de la vigie (limiteur). */
export const VIGIE_PHRASE: Record<VigieEvent, string> = {
  pitLaneNoLimiter: "live.vPitLaneLimiter",
  limiterForgotten: "live.vLimiterForgotten",
  pitEntryNoLimiter: "live.vPitEntryLimiter",
  pitExitLimiterOn: "live.vPitExitLimiterOn",
};

/** Seuil de surchauffe historique (pic instantané, débit Complet) (°C). */
export const BRAKE_HOT_C = 750;
