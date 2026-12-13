/**
 * Sens de la position latérale du jeu (`path_lateral`) : le signe + est-il à droite
 * ou à gauche dans le sens de la course ? (module pur, apprentissage persistant)
 *
 * Le jeu ne documente pas ce signe, et un côté faux annoncé pour une épave serait pire
 * que pas de côté du tout. On l'apprend donc en roulant : quand le spotter (repère du
 * joueur, signes auto-calibrés) voit une voiture **à côté**, il sait de quel côté elle
 * est. La différence des `path_lateral` des deux voitures doit avoir le même signe si
 * « + = droite », le signe contraire sinon. Chaque rencontre est un vote ; le sens est
 * retenu après `MIN_VOTES` votes concordants à `MIN_AGREE` près, et gardé d'une
 * séance à l'autre (c'est une convention du jeu, pas du circuit).
 */

import type { NearbyCar } from "@/lib/api";

/** Votes avant de trancher. */
export const MIN_VOTES = 6;
/** Part de votes concordants exigée. */
export const MIN_AGREE = 0.85;
/** Voiture à côté : chevauchement en longueur (m)… */
const SIDE_LON_M = 4;
/** … et décalage latéral franc (m), dans les deux repères. */
const SIDE_LAT_MIN_M = 1.5;
const SIDE_LAT_MAX_M = 7;
/** Une même voiture ne vote qu'une fois par délai (s) : une rencontre = un vote. */
const VOTE_EVERY_S = 10;
/** Plafond des votes gardés (les plus récents). */
const MAX_VOTES = 40;

const STORE_KEY = "lmu.pathLateralSign";

/** +1 : path_lateral + = droite ; −1 : + = gauche ; null : pas encore appris. */
export type LateralSign = 1 | -1 | null;

export interface SideCar {
  id?: number;
  is_player: boolean;
  path_lateral?: number;
}

export class LateralSignLearner {
  private votes: (1 | -1)[] = [];
  private lastVote = new Map<number, number>();
  private learned: LateralSign = null;

  constructor(private store: Pick<Storage, "getItem" | "setItem"> | null = null) {
    const v = store?.getItem(STORE_KEY);
    if (v === "1" || v === "-1") this.learned = Number(v) as 1 | -1;
  }

  get sign(): LateralSign {
    return this.learned;
  }

  /** Une trame : voitures proches (repère du joueur) et classement. */
  observe(nowS: number, nearby: readonly NearbyCar[] | undefined, calibrated: boolean, cars: readonly SideCar[]): void {
    if (!calibrated || !nearby?.length) return;
    const me = cars.find((c) => c.is_player);
    if (me?.path_lateral == null || !Number.isFinite(me.path_lateral)) return;
    for (const n of nearby) {
      if (n.id == null || n.id < 0 || Math.abs(n.lon) > SIDE_LON_M) continue;
      if (Math.abs(n.lat) < SIDE_LAT_MIN_M || Math.abs(n.lat) > SIDE_LAT_MAX_M) continue;
      const other = cars.find((c) => c.id === n.id);
      if (other?.path_lateral == null || !Number.isFinite(other.path_lateral)) continue;
      const d = other.path_lateral - me.path_lateral;
      if (Math.abs(d) < SIDE_LAT_MIN_M || Math.abs(d) > SIDE_LAT_MAX_M * 1.5) continue;
      const last = this.lastVote.get(n.id);
      if (last != null && nowS - last < VOTE_EVERY_S) continue;
      this.lastVote.set(n.id, nowS);
      // À droite du joueur (lat > 0) et d > 0 : « + = droite ».
      this.votes.push(Math.sign(d) === Math.sign(n.lat) ? 1 : -1);
      if (this.votes.length > MAX_VOTES) this.votes.shift();
      this.decide();
    }
  }

  private decide(): void {
    if (this.votes.length < MIN_VOTES) return;
    const plus = this.votes.filter((v) => v === 1).length / this.votes.length;
    const next: LateralSign = plus >= MIN_AGREE ? 1 : plus <= 1 - MIN_AGREE ? -1 : null;
    if (next != null && next !== this.learned) {
      this.learned = next;
      this.store?.setItem(STORE_KEY, String(next));
    }
  }
}

export type TrackSide = "left" | "right" | "middle";

/** Part de la demi-largeur sous laquelle une voiture est « en pleine piste ». */
const MIDDLE_SHARE = 0.35;

/** Côté de la piste (sens de la course) d'une voiture, ou null si on ne sait pas. */
export function trackSide(sign: LateralSign, pathLateral: number | undefined, trackEdge: number | undefined): TrackSide | null {
  if (sign == null || pathLateral == null || !Number.isFinite(pathLateral)) return null;
  const edge = Math.abs(trackEdge ?? 0);
  if (edge >= 1 && Math.abs(pathLateral) < edge * MIDDLE_SHARE) return "middle";
  if (Math.abs(pathLateral) < 0.5) return null;
  return Math.sign(pathLateral) === sign ? "right" : "left";
}
