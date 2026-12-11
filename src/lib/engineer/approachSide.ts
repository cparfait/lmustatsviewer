/**
 * Famille des voitures plus rapides qui arrivent (module pur).
 *
 * En multiclasse, une voiture d'une autre classe qui revient par derrière :
 * - seule : « Hyper derrière » ;
 * - en groupe (voitures de la même classe à moins de `GROUP_GAP_M` l'une de l'autre) :
 *   « Groupe de 2 Hyper qui arrive derrière ».
 * Jamais le côté : les voitures changent de côté trop vite pour qu'il serve (retour pilote).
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
/** Écart longitudinal (m) maximal entre deux voitures d'un même groupe. */
export const GROUP_GAP_M = 20;
/**
 * Décalage latéral (m) au-delà duquel la voiture n'est pas sur la même piste que le
 * joueur (portion voisine du circuit, voie des stands) : jamais annoncée.
 */
export const MAX_LAT_M = 10;
/**
 * Écart sur le tour (m) toléré entre la distance « derrière » à vol d'oiseau et celle
 * du classement : au-delà, la voiture est ailleurs sur le circuit (géométriquement
 * derrière, mais sur une autre portion). Faux « LMP2 par la droite » en essais.
 */
export const TRACK_MISMATCH_M = 60;
/** Délai avant de reparler de la même voiture (s). */
export const REPEAT_S = 30;

export interface ApproachCall {
  cls: string;
  /** Voitures du groupe (1 = seule). */
  count: number;
  etaS: number;
  /** Première voiture du groupe : identifiant, position (repère du joueur) et écart de vitesse. */
  first?: ApproachCar;
}

export class ApproachCaller {
  private said = new Map<number, number>();

  reset(): void {
    this.said.clear();
  }

  /**
   * `classOf(id)` : classe de la voiture (classement), `myClass` celle du joueur.
   * `behindOnLap(id)` : distance (m) dont la voiture est derrière le joueur **sur le
   * tour** (classement), null si inconnue ; une voiture dont cette distance ne colle
   * pas à sa position géométrique est sur une autre portion du circuit et ignorée.
   * Rend l'annonce à faire, ou null.
   */
  update(
    nowS: number,
    cars: readonly ApproachCar[],
    classOf: (id: number) => string | null,
    myClass: string,
    behindOnLap?: (id: number) => number | null,
  ): ApproachCall | null {
    const onSameStretch = (c: ApproachCar) => {
      if (Math.abs(c.lat) > MAX_LAT_M) return false;
      if (!behindOnLap) return true;
      const b = behindOnLap(c.id);
      return b == null || Math.abs(b - -c.lon) <= TRACK_MISMATCH_M;
    };
    const cand = cars
      .map((c) => ({ c, cls: classOf(c.id), eta: c.dv > 0 ? -c.lon / c.dv : Infinity }))
      .filter((x) => x.cls && x.cls !== myClass && x.c.lon < 0 && onSameStretch(x.c))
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
    return { cls: first.cls as string, count: group.length, etaS: first.eta, first: first.c };
  }
}
