/**
 * Spotter de proximité (module pur, rejouable) : « voiture à gauche », « à
 * droite », « trois de front », « libre ».
 *
 * Entrée : les voitures proches dans le repère du joueur (`LiveData.nearby`,
 * calculé côté Rust à chaque trame : `lat` + = droite, `lon` + = devant, en
 * mètres entre centres). Une voiture est **à côté** quand elle chevauche le
 * joueur dans le sens de la longueur (moins d'une longueur de voiture devant ou
 * derrière) et qu'elle est décalée latéralement d'au moins une demi-largeur.
 *
 * Règles (géométrie classique des spotters de simulation) :
 *  - entrée : 4,5 m devant / 4,9 m derrière ; sortie (hystérésis) à 5,4 m ;
 *  - décalage latéral entre 1,2 m et 7 m (au-delà : autre ligne, voie des stands) ;
 *  - muet sous 10 m/s (stands, tête-à-queue) et pour une voiture dont l'écart
 *    de vitesse dépasse 12 m/s (elle passe en un éclair, l'annonce arriverait
 *    après elle) ;
 *  - seuils de chevauchement décalés selon la longueur des deux voitures (classe) ;
 *  - un changement d'état doit tenir 2 trames (~100 ms) avant d'être dit ;
 *  - « toujours là » toutes les 5 s tant que le chevauchement dure, sauf au premier
 *    tour d'une course (`skipCallAtStart`).
 */

import type { LiveData, NearbyCar } from "@/lib/api";

export const OVERLAP_FRONT_M = 4.5;
export const OVERLAP_REAR_M = 4.9;
export const OVERLAP_EXIT_M = 5.4;
export const LAT_MIN_M = 1.2;
export const LAT_MAX_M = 7;
export const MIN_SPEED_MS = 10;
export const MAX_DV_MS = 12;
export const STILL_EVERY_S = 5;
/** Trames consécutives pour valider un changement d'état. */
const STABLE_FRAMES = 2;

/** Délai du « libre » (trames) : un côté qui se vide est validé comme une arrivée. */
const CLEAR_FRAMES = STABLE_FRAMES;

/**
 * Longueur typique d'une voiture selon sa classe (m). Le jeu ne donne pas les
 * dimensions des voitures, mais il donne leur classe, qui fixe l'essentiel :
 * prototypes Hypercar ≈ 5 m, LMP2 ≈ 4,75 m, GT et LMP3 ≈ 4,6 m.
 */
export function carLengthOf(cls: string | null | undefined): number {
  const c = (cls ?? "").toLowerCase();
  if (c.includes("hyper") || c.includes("lmh") || c.includes("lmdh")) return 5.0;
  if (c.includes("lmp2")) return 4.75;
  return 4.6;
}

/**
 * Longueur de chevauchement (m) entre deux voitures : la moyenne de leurs
 * longueurs (distance entre centres quand elles sont nez contre queue).
 */
export function pairLength(myClass: string | null | undefined, otherClass: string | null | undefined): number {
  return (carLengthOf(myClass) + carLengthOf(otherClass)) / 2;
}

export type SpotCall = "left" | "right" | "three" | "clear" | "clearLeft" | "clearRight" | "still";

interface Side {
  left: boolean;
  right: boolean;
}

/**
 * Côtés occupés pour cette trame, avec hystérésis sur l'état précédent.
 * `lengthOf(c)` : longueur de chevauchement avec cette voiture (`pairLength`) ; les
 * seuils (référence 4,5 m) sont décalés d'autant.
 */
export function occupiedSides(
  cars: NearbyCar[],
  prev: Side,
  lengthOf: (c: NearbyCar) => number = () => OVERLAP_FRONT_M,
): Side {
  const out: Side = { left: false, right: false };
  for (const c of cars) {
    if (Math.abs(c.dv) > MAX_DV_MS) continue;
    const d = lengthOf(c) - OVERLAP_FRONT_M;
    const front = OVERLAP_FRONT_M + d;
    const rear = OVERLAP_REAR_M + d;
    const exit = OVERLAP_EXIT_M + d;
    const a = Math.abs(c.lat);
    if (a < LAT_MIN_M || a > LAT_MAX_M) continue;
    const side = c.lat < 0 ? "left" : "right";
    const held = prev[side];
    const inside = held ? c.lon > -exit && c.lon < exit : c.lon > -rear && c.lon < front;
    if (inside) out[side] = true;
  }
  return out;
}

/** Le joueur roule en piste : ni pause, ni garage, ni voie des stands (spotter et question « à côté ? »). */
export function playerOnTrack(
  d: Pick<LiveData, "connected" | "paused" | "telemetry" | "session" | "standings" | "player_in_garage_stall">,
): boolean {
  const me = d.standings.find((s) => s.is_player);
  return !!d.connected && !d.paused && !!d.telemetry && !!d.session && !me?.in_pits && !me?.in_garage && !d.player_in_garage_stall;
}

/**
 * Annonces spontanées. La question « j'ai quelqu'un à gauche ? » lit `sideCheck.ts`
 * (`SideReader` : voitures par côté, horodatage), tenu à jour même spotter coupé.
 */
export class ProximitySpotter {
  private state: Side = { left: false, right: false };
  private candidate: Side = { left: false, right: false };
  private stable = 0;
  private lastCallS = -Infinity;

  reset(): void {
    this.state = { left: false, right: false };
    this.candidate = { left: false, right: false };
    this.stable = 0;
    this.lastCallS = -Infinity;
  }

  /**
   * Une trame. Renvoie l'annonce à faire (ou `null`). `calibrated` faux : le
   * côté n'est pas fiable → on se tait. `lengthOf` : longueur de chevauchement
   * avec chaque voiture, d'après les classes (`pairLength`).
   */
  update(
    cars: NearbyCar[],
    speedMs: number,
    calibrated: boolean,
    nowS: number,
    lengthOf?: (c: NearbyCar) => number,
  ): SpotCall | null {
    if (!calibrated || speedMs < MIN_SPEED_MS) {
      this.reset();
      return null;
    }
    const seen = occupiedSides(cars, this.state, lengthOf);
    if (seen.left === this.candidate.left && seen.right === this.candidate.right) this.stable++;
    else {
      this.candidate = seen;
      this.stable = 1;
    }
    const prev = this.state;
    // « Libre » (côté qui se vide) validé sur `CLEAR_FRAMES`, l'arrivée d'une
    // voiture toujours sur 2 trames : on n'annonce jamais une voiture en retard.
    const clearing = (prev.left && !seen.left) || (prev.right && !seen.right);
    const need = clearing ? CLEAR_FRAMES : STABLE_FRAMES;
    if (this.stable >= need && (seen.left !== prev.left || seen.right !== prev.right)) {
      this.state = seen;
      this.lastCallS = nowS;
      return transition(prev, seen);
    }
    if ((prev.left || prev.right) && nowS - this.lastCallS >= STILL_EVERY_S) {
      this.lastCallS = nowS;
      return "still";
    }
    return null;
  }
}

/**
 * Premier tour d'une course (séance ≥ 10, aucun tour bouclé) : le peloton est serré,
 * une voiture reste à côté toute une ligne droite et « toujours là » revenait en
 * boucle (retour du 13/12). On garde gauche / droite / trois de front / libre.
 */
export function skipCallAtStart(call: SpotCall, session: number | null | undefined, lapsDone: number): boolean {
  return call === "still" && (session ?? 0) >= 10 && lapsDone < 1;
}

function transition(prev: Side, next: Side): SpotCall | null {
  if (next.left && next.right) return "three";
  if (!next.left && !next.right) return "clear";
  if (prev.left && prev.right) return next.left ? "clearRight" : "clearLeft";
  return next.left ? "left" : "right";
}
