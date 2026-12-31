/**
 * Où les places se sont gagnées ou perdues : départ, stands, piste (module pur).
 *
 * On suit chaque voiture de la classe face au joueur : devant ou derrière sur la grille,
 * à la fin de chaque tour bouclé par les deux, puis au classement final. Chaque changement
 * de côté vaut une place et reçoit **une** cause. La somme des causes redonne donc
 * exactement les places depuis la grille.
 *
 * - `start` : du départ à la fin du 1er tour ;
 * - `pit` : l'une des deux voitures passait par la voie des stands (arrêt ou drive-through).
 *   Celle d'un rival compte aussi : la place prise pendant qu'il est au stand n'est pas un
 *   dépassement, et il la reprend à notre arrêt ;
 * - `track` : le reste des tours courus ;
 * - `out` : le rival a abandonné, a été disqualifié, ou ne roulait plus à mon arrivée ;
 * - `flag` : ordre changé entre le dernier tour commun et le classement (pénalité en temps,
 *   voiture à un tour).
 *
 * Limite : un arrêt sur le tour où l'on se double en piste est compté « stands ».
 */

import type { LapRow, ResultRow } from "@/lib/api";
import { lapEndTimes } from "@/lib/leaderGaps";

export type PlaceCause = "start" | "pit" | "track" | "out" | "flag";
export const PLACE_CAUSES: PlaceCause[] = ["start", "pit", "track", "out", "flag"];

/** Places nettes par cause (> 0 = gagnées). */
export type PlaceSplit = Record<PlaceCause, number>;

/** Heure de fin de chaque tour d'un pilote. Tours sans heure de départ écartés : non comparables. */
const endsOf = (r: ResultRow, laps: readonly LapRow[]) =>
  lapEndTimes(laps.filter((l) => l.driver_name === r.driver_name && l.et != null), r.finish_time);

/**
 * Sans statut d'arrivée, une voiture absente depuis plus longtemps (en tours) ne roulait plus.
 * Relevé sur 32 cas : celles encore en course à mon arrivée ont passé la ligne depuis moins de 1,5 tour.
 */
const GONE_LAPS = 1.5;

/**
 * Répartition des places en classe, ou `null` si elle ne peut pas être exacte : grille ou
 * classement incomplet, deux voitures au même nom, 1er tour du joueur sans heure.
 * `outcome` : ce que dit le jeu ; `unknown` (« None », relais de pilote) se juge sur la piste, car
 * le jeu l'écrit aussi pour une voiture qui roulait encore quand j'ai quitté la course.
 */
export function placeSplit(o: {
  me: ResultRow;
  classRows: ResultRow[];
  laps: LapRow[];
  outcome: (r: ResultRow) => "finished" | "out" | "unknown";
}): PlaceSplit | null {
  const { me, classRows } = o;
  if (classRows.some((r) => !(r.class_grid_pos > 0) || !(r.class_position > 0))) return null;
  const names = new Set(classRows.map((r) => r.driver_name));
  if (names.size !== classRows.length) return null;
  const laps = o.laps.filter((l) => names.has(l.driver_name));
  const mine = endsOf(me, laps);
  if (!mine.has(1)) return null;
  const myEnd = Math.max(...mine.values());
  const isOut = (r: ResultRow, his: ReadonlyMap<number, number>) => {
    const said = o.outcome(r);
    if (said !== "unknown") return said === "out";
    const lap = r.best_lap && r.best_lap > 0 ? r.best_lap : me.best_lap;
    return !his.size || (lap != null && lap > 0 && myEnd - Math.max(...his.values()) > GONE_LAPS * lap);
  };
  const pits = new Map<string, Set<number>>();
  for (const l of laps) {
    if (!l.is_pit) continue;
    const s = pits.get(l.driver_name) ?? new Set<number>();
    s.add(l.lap_num);
    pits.set(l.driver_name, s);
  }
  const myPits = pits.get(me.driver_name) ?? new Set<number>();
  const myLaps = [...mine.keys()].sort((a, b) => a - b);

  const out: PlaceSplit = { start: 0, pit: 0, track: 0, out: 0, flag: 0 };
  for (const r of classRows) {
    if (r === me) continue;
    const his = endsOf(r, laps);
    const gone = isOut(r, his);
    const hisPits = pits.get(r.driver_name) ?? new Set<number>();
    // Un arrêt se paie sur le tour d'entrée et sur le tour de sortie : `from` compte aussi.
    const stopped = (from: number, to: number) => {
      for (let n = Math.max(1, from); n <= to; n++) if (myPits.has(n) || hisPits.has(n)) return true;
      return false;
    };
    const common = myLaps.filter((n) => his.has(n));
    const hisLast = Math.max(0, ...his.keys());
    let ahead = me.class_grid_pos < r.class_grid_pos;
    let prev = 0;
    for (const n of common) {
      const now = mine.get(n)! < his.get(n)!;
      if (now !== ahead) {
        // Il disparaît dans ce tour : la place vient de son abandon, pas d'un dépassement.
        const cause: PlaceCause =
          now && gone && n >= hisLast ? "out" : n === 1 ? "start" : stopped(prev, n) ? "pit" : prev === 0 ? "start" : "track";
        out[cause] += now ? 1 : -1;
        ahead = now;
      }
      prev = n;
    }
    const final = me.class_position < r.class_position;
    if (final !== ahead) {
      const end = Math.max(prev, hisLast, myLaps[myLaps.length - 1]);
      const cause: PlaceCause = final && gone ? "out" : prev < end && stopped(prev, end) ? "pit" : "flag";
      out[cause] += final ? 1 : -1;
    }
  }
  return out;
}
