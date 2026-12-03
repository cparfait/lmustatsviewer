/**
 * « Ton ingénieur » sur un virage (module pur) : une phrase bâtie sur les mesures
 * seules, face au tour de référence, puis une piste à essayer.
 *
 * Aucune IA, aucun texte libre : des faits chiffrés (point de freinage, vitesse au
 * point lent, vitesse en sortie) et un conseil choisi par la phase où le temps se
 * perd. Pas de conseil quand le virage est à niveau ou gagné : on ne corrige pas ce
 * qui marche. Arrondis de lecture : 5 m, 1 km/h, centième de seconde.
 */

import type { BrakeZoneEvidence } from "./brakeZone";

/** En dessous, le virage est « à niveau » (s) — même seuil que les points faibles. */
export const EVEN_S = 0.03;
/** Écarts minimaux pour qu'un fait soit dit. */
export const MIN_BRAKE_M = 5;
export const MIN_APEX_KMH = 2;
export const MIN_EXIT_KMH = 3;

export type AdviceFact =
  | { key: "brakeEarlier" | "brakeLater"; m: number }
  | { key: "slowerApex" | "fasterApex" | "slowerExit" | "fasterExit"; kmh: number };

export type AdviceTip = "brakeLater" | "brakeShorter" | "carrySpeed" | "throttleEarlier" | "cleanLine";

export interface CornerAdvice {
  verdict: "lost" | "gained" | "even";
  /** Temps perdu (+) ou gagné (−) sur le virage (s). */
  deltaS: number;
  facts: AdviceFact[];
  /** Piste à essayer ; null si le virage n'est pas perdu. */
  tip: AdviceTip | null;
}

export interface AdviceCorner {
  timeLost: number | null;
  speedDelta: number | null;
  phaseLoss: { braking: number; mid: number; exit: number } | null;
}

const round5 = (m: number) => Math.round(m / 5) * 5;

export function cornerAdvice(c: AdviceCorner, bz: BrakeZoneEvidence | null): CornerAdvice | null {
  if (c.timeLost == null || !Number.isFinite(c.timeLost)) return null;
  const facts: AdviceFact[] = [];
  let brakeEarlyM = 0;
  if (bz?.refBrakeDist != null) {
    // Distance plus petite = freinage commencé plus tôt sur le tour.
    const d = bz.refBrakeDist - bz.brakeDist;
    if (Math.abs(d) >= MIN_BRAKE_M && round5(Math.abs(d)) > 0) {
      facts.push({ key: d > 0 ? "brakeEarlier" : "brakeLater", m: round5(Math.abs(d)) });
      if (d > 0) brakeEarlyM = d;
    }
  }
  if (c.speedDelta != null && Math.abs(c.speedDelta) >= MIN_APEX_KMH) {
    facts.push({ key: c.speedDelta < 0 ? "slowerApex" : "fasterApex", kmh: Math.round(Math.abs(c.speedDelta)) });
  }
  if (bz?.exitSpeed != null && bz.refExitSpeed != null) {
    const d = bz.exitSpeed - bz.refExitSpeed;
    if (Math.abs(d) >= MIN_EXIT_KMH) facts.push({ key: d < 0 ? "slowerExit" : "fasterExit", kmh: Math.round(Math.abs(d)) });
  }
  const verdict = c.timeLost >= EVEN_S ? "lost" : c.timeLost <= -EVEN_S ? "gained" : "even";
  let tip: AdviceTip | null = null;
  if (verdict === "lost") {
    const p = c.phaseLoss;
    const phase = !p
      ? null
      : p.braking >= p.mid && p.braking >= p.exit
        ? "braking"
        : p.mid >= p.exit
          ? "mid"
          : "exit";
    if (phase === "braking") tip = brakeEarlyM >= 10 ? "brakeLater" : "brakeShorter";
    else if (phase === "mid") tip = "carrySpeed";
    else if (phase === "exit") tip = "throttleEarlier";
    else if (brakeEarlyM >= 10) tip = "brakeLater";
    else if (facts.some((f) => f.key === "slowerApex")) tip = "carrySpeed";
    else if (facts.some((f) => f.key === "slowerExit")) tip = "throttleEarlier";
    else tip = "cleanLine";
  }
  return { verdict, deltaS: c.timeLost, facts, tip };
}
