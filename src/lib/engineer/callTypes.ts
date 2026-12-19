/**
 * Menu « Ce que dit ton ingénieur » (module pur) : un type d'annonce par ligne.
 *
 * Les types coupables sont les sujets de `radioTopics.ts`, partagés avec la voix (« ne me
 * parle plus de la météo » décoche la ligne). S'y ajoutent le coach de pilotage, la
 * sécurité (toujours active) et la façon de parler. Le détail de chaque ligne reprend les
 * annonces au choix du profil « Personnalisé » : chacune est rangée dans une seule ligne.
 */
import type { RadioExtra } from "@/lib/radioSettings";
import type { LapPref, LapPrefs } from "./prefs";
import type { RadioTopic } from "./radioTopics";

/** Ordre d'affichage. */
export const CALL_TYPES = [
  "laptimes", "delta", "sectors", "gaps", "fuel", "tyres", "strategy", "weather", "traffic", "penalties",
  "coach", "safety", "style",
] as const;
export type CallType = (typeof CALL_TYPES)[number];

export const isTopicType = (c: CallType): c is RadioTopic => c !== "coach" && c !== "safety" && c !== "style";

export const CALL_TYPE_EXTRAS: Record<CallType, readonly RadioExtra[]> = {
  laptimes: ["paceTiers"],
  delta: [],
  sectors: [],
  gaps: ["classGaps", "endgame", "retirements"],
  fuel: ["fuelEnergy"],
  tyres: ["tyreEvents", "pressure"],
  strategy: ["pitTraffic", "pitEntry", "cautionPit"],
  weather: [],
  traffic: ["trafficPredict", "riskyDrivers"],
  penalties: ["penaltyDetail", "penaltyMenu", "trackLimits", "limitsPace"],
  coach: ["cornerNames", "setupTrial"],
  safety: ["safetyCar", "gameWarnings", "hazards", "crashCheck"],
  style: ["rivalNames", "roundedNumbers", "lapReports", "voiceNotes", "trackNotes", "driverSwap"],
};

/** Phrase jouée par le bouton d'écoute (clé de `voiceMessages.ts`). */
export const CALL_TYPE_SAMPLE: Partial<Record<CallType, string>> = {
  delta: "vDeltaLoss",
  sectors: "vSectorLost",
  gaps: "vGapAhead",
  fuel: "vRefuelNeeded",
  tyres: "vTyresReady",
  strategy: "vPitWindowOpen",
  weather: "vRainHeavier",
  traffic: "vFasterBehind",
  penalties: "vTrackLimitsPace",
  coach: "vCornerLockup",
};

/**
 * Choix des chronos affiché par le menu : sujet coupé = aucun ; même préférence dans les
 * trois types de séance = elle ; sinon `null` (choix différents faits à la voix).
 */
export function lapChoice(prefs: LapPrefs["prefs"], muted: boolean): LapPref | null {
  if (muted) return "none";
  const [a, b, c] = (["practice", "quali", "race"] as const).map((k) => prefs[k] ?? "auto");
  return a === b && b === c ? a : null;
}
