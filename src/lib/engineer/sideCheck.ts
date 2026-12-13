/**
 * « J'ai quelqu'un à gauche ? » (module pur) : lecture des côtés à la demande du pilote.
 *
 * Même géométrie que le spotter de proximité (`proximity.ts`), mais comptée par côté et
 * tenue à jour à chaque trame par l'ingénieur, **quel que soit** le réglage du spotter
 * (coupé, « tais-toi », cohabitation) : la question est une question de sécurité.
 *
 * Règles de la réponse (locale, jamais l'IA) :
 *  - lecture de moins de `SIDE_FRESH_S`, pilote en piste (ni stands, ni garage, ni pause /
 *    menus), repère latéral calibré ; sinon « je n'ai pas le côté, ouvre l'œil » ;
 *  - une voiture est « à côté » quand elle chevauche le joueur dans la longueur avec la
 *    fenêtre **large** du spotter (seuil de sortie, `OVERLAP_EXIT_M` corrigé de la
 *    classe) et qu'elle est décalée latéralement de `LAT_MIN_M` à `LAT_MAX_M` ;
 *  - l'écart de vitesse n'écarte personne : une voiture qui passe en trombe est à côté.
 */

import type { NearbyCar } from "@/lib/api";
import { LAT_MAX_M, LAT_MIN_M, OVERLAP_EXIT_M, OVERLAP_FRONT_M } from "./proximity";

/** Âge maximal (s) de la lecture des côtés pour répondre. */
export const SIDE_FRESH_S = 5;

export interface SideReading {
  /** Voitures à gauche / à droite. */
  left: number;
  right: number;
  /** Horodatage de la lecture (s, horloge de l'appelant). */
  atS: number;
  /** Pilote en piste (ni stands, ni garage, ni pause). */
  onTrack: boolean;
}

/** Voitures à côté, par côté (fenêtre large : seuil de sortie du spotter). */
export function sideCounts(
  cars: readonly NearbyCar[],
  lengthOf: (c: NearbyCar) => number = () => OVERLAP_FRONT_M,
): { left: number; right: number } {
  const out = { left: 0, right: 0 };
  for (const c of cars) {
    const a = Math.abs(c.lat);
    if (a < LAT_MIN_M || a > LAT_MAX_M) continue;
    const exit = OVERLAP_EXIT_M + (lengthOf(c) - OVERLAP_FRONT_M);
    if (c.lon > -exit && c.lon < exit) out[c.lat < 0 ? "left" : "right"]++;
  }
  return out;
}

/** Dernière lecture des côtés, tenue à jour à chaque trame. */
export class SideReader {
  private r: SideReading | null = null;

  reset(): void {
    this.r = null;
  }

  /** Une trame. `calibrated` faux : côtés non fiables, plus de lecture. */
  observe(
    nowS: number,
    cars: readonly NearbyCar[],
    calibrated: boolean,
    onTrack: boolean,
    lengthOf?: (c: NearbyCar) => number,
  ): void {
    if (!calibrated) {
      this.r = null;
      return;
    }
    this.r = { ...sideCounts(cars, lengthOf), atS: nowS, onTrack };
  }

  read(): SideReading | null {
    return this.r;
  }
}

export type SideAnswer = "none" | "left" | "right" | "twoLeft" | "twoRight" | "both" | "unknown";

/** Réponse à « j'ai quelqu'un à côté ? » d'après la lecture (ou son absence). */
export function sideAnswer(r: SideReading | null, nowS: number): SideAnswer {
  if (!r || !r.onTrack || !(nowS - r.atS <= SIDE_FRESH_S)) return "unknown";
  if (r.left > 0 && r.right > 0) return "both";
  if (r.left >= 2) return "twoLeft";
  if (r.right >= 2) return "twoRight";
  if (r.left === 1) return "left";
  if (r.right === 1) return "right";
  return "none";
}

/** Gabarit `live.*` de chaque réponse (variantes « A | B | C »). */
export const SIDE_ANSWER_KEYS: Record<SideAnswer, string> = {
  none: "live.aSideNone",
  left: "live.aSideLeft",
  right: "live.aSideRight",
  twoLeft: "live.aSideTwoLeft",
  twoRight: "live.aSideTwoRight",
  both: "live.aSideBoth",
  unknown: "live.aSideUnknown",
};

/** Lecture partagée : écrite par l'ingénieur (trames), lue par la réponse vocale. */
export const sideReader = new SideReader();

/** Horloge commune à l'écriture et à la lecture (s). */
export function sideClockS(): number {
  return (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
}
