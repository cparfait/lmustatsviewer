/**
 * Côté et famille des voitures plus rapides qui arrivent (module pur).
 *
 * En multiclasse, une voiture d'une autre classe qui revient par derrière :
 * - seule, et déjà décalée d'au moins `SIDE_MIN_M` : « Hyper qui passe par la gauche,
 *   garde ta ligne » ;
 * - en groupe (voitures de la même classe à moins de `GROUP_GAP_M` l'une de l'autre) :
 *   « Groupe d'Hypers par la gauche » (ou « derrière » si le côté n'est pas encore pris).
 *
 * On parle quand la première arrive dans moins de `HORIZON_S`, une fois par voiture
 * (ou par groupe) toutes les `REPEAT_S`. Les positions viennent du repère du joueur
 * (`approaching`, Rust) : ne servir que si les signes du spotter sont calibrés.
 */

import type { ApproachCar } from "@/lib/api";

/** Délai maximal avant le dépassement (s). */
export const HORIZON_S = 6;
/** Trop tard (s) : le spotter de proximité prend le relais. */
export const TOO_LATE_S = 1;
/** Décalage latéral (m) à partir duquel le côté est pris. */
export const SIDE_MIN_M = 1.8;
/** Écart longitudinal (m) maximal entre deux voitures d'un même groupe. */
export const GROUP_GAP_M = 20;
/** Délai avant de reparler de la même voiture (s). */
export const REPEAT_S = 30;

export type PassSide = "left" | "right" | null;

export interface ApproachCall {
  cls: string;
  side: PassSide;
  /** Voitures du groupe (1 = seule). */
  count: number;
  etaS: number;
}

export function sideOf(lat: number): PassSide {
  if (lat <= -SIDE_MIN_M) return "left";
  if (lat >= SIDE_MIN_M) return "right";
  return null;
}

export class ApproachCaller {
  private said = new Map<number, number>();

  reset(): void {
    this.said.clear();
  }

  /**
   * `classOf(id)` : classe de la voiture (classement), `myClass` celle du joueur.
   * Rend l'annonce à faire, ou null.
   */
  update(nowS: number, cars: readonly ApproachCar[], classOf: (id: number) => string | null, myClass: string): ApproachCall | null {
    const cand = cars
      .map((c) => ({ c, cls: classOf(c.id), eta: c.dv > 0 ? -c.lon / c.dv : Infinity }))
      .filter((x) => x.cls && x.cls !== myClass && x.c.lon < 0)
      .sort((a, b) => b.c.lon - a.c.lon); // la plus proche d'abord
    const first = cand.find((x) => x.eta <= HORIZON_S && x.eta >= TOO_LATE_S);
    if (!first) return null;
    const last = this.said.get(first.c.id);
    if (last != null && nowS - last < REPEAT_S) return null;
    // Groupe : même classe, chaînées à moins de GROUP_GAP_M derrière la première.
    const group = [first];
    let tail = first.c.lon;
    for (const x of cand) {
      if (x === first || x.cls !== first.cls || x.c.lon > first.c.lon) continue;
      if (tail - x.c.lon <= GROUP_GAP_M) {
        group.push(x);
        tail = x.c.lon;
      }
    }
    for (const g of group) this.said.set(g.c.id, nowS);
    const side = sideOf(first.c.lat);
    if (group.length === 1 && side == null) return null;
    return { cls: first.cls as string, side, count: group.length, etaS: first.eta };
  }
}
