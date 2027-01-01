/**
 * Fin de course : « attaque » / « tiens ta place », et position finale estimée
 * (module pur).
 *
 * - **Attaque / défense** : dans les derniers tours (selon la longueur du
 *   circuit), on compare l'écart avec les voisins de classe à ce que le rythme
 *   récent permet de reprendre (ou de perdre) d'ici l'arrivée. Une annonce de
 *   chaque, une fois par course.
 * - **Position finale estimée** : chaque voiture de la classe est projetée à
 *   l'arrivée avec son rythme (dernier tour valable, sinon meilleur tour), à
 *   partir de la distance qu'elle a déjà parcourue.
 */

import type { LiveStanding } from "@/lib/api";
import { gapWith, isMulticlass, sameLap, scopeClass } from "@/lib/livePosition";

/** Tours restants à partir desquels on lance l'appel, selon la longueur du tour (m). */
export function pushWindowLaps(trackLength: number): number {
  if (trackLength > 9000) return 1; // Le Mans
  if (trackLength > 5500) return 2;
  return 4;
}

/** Rythme d'une voiture (s/tour) : dernier tour plausible, sinon meilleur tour. */
export function paceOf(s: LiveStanding): number | null {
  const best = s.best_lap_time > 0 ? s.best_lap_time : 0;
  const last = s.last_lap_time > 0 ? s.last_lap_time : 0;
  if (last > 0 && (!best || last < best * 1.07)) return last;
  return best || null;
}

export type EndgameCall =
  | { kind: "attack"; driver: string; gap: number; perLap: number }
  | { kind: "defend"; driver: string; gap: number; perLap: number };

/** Voisin de classe direct (devant `-1`, derrière `+1`), dans le même tour. */
function neighbour(standings: LiveStanding[], me: LiveStanding, dir: -1 | 1): LiveStanding | null {
  const nb = standings.find(
    (s) => s.vehicle_class === me.vehicle_class && s.class_position === me.class_position + dir,
  );
  if (!nb || nb.in_pits || !sameLap(nb, me)) return null;
  return nb;
}

export class EndgameWatcher {
  private attackSaid = false;
  private defendSaid = false;

  reset() {
    this.attackSaid = false;
    this.defendSaid = false;
  }

  update(standings: LiveStanding[], lapsLeft: number | null, trackLength: number): EndgameCall[] {
    const out: EndgameCall[] = [];
    if (lapsLeft == null || lapsLeft < 1 || lapsLeft > pushWindowLaps(trackLength)) return out;
    const me = standings.find((s) => s.is_player);
    if (!me || me.in_pits) return out;
    const myPace = paceOf(me);
    if (!myPace) return out;
    const ahead = neighbour(standings, me, -1);
    if (ahead && !this.attackSaid) {
      const gap = gapWith(me, ahead, standings, trackLength) ?? Infinity;
      const theirs = paceOf(ahead);
      const perLap = theirs ? theirs - myPace : 0; // + = je suis plus rapide
      // Atteignable : l'écart fond avant l'arrivée (avec 0,2 s de marge pour le dépassement).
      if (perLap > 0.05 && gap - perLap * lapsLeft < 0.2 && gap < 6) {
        this.attackSaid = true;
        out.push({ kind: "attack", driver: ahead.driver, gap, perLap });
      }
    }
    const behind = neighbour(standings, me, 1);
    if (behind && !this.defendSaid) {
      const gap = gapWith(me, behind, standings, trackLength) ?? Infinity;
      const theirs = paceOf(behind);
      const perLap = theirs ? myPace - theirs : 0; // + = il est plus rapide
      if (perLap > 0.05 && gap - perLap * lapsLeft < 0.4 && gap < 6) {
        this.defendSaid = true;
        out.push({ kind: "defend", driver: behind.driver, gap, perLap });
      }
    }
    return out;
  }
}

/** Arrêts restants de chaque voiture, inconnus comblés par la classe ; null si aucun n'est connu. */
function stopsLeftByCar(
  cls: LiveStanding[],
  pits: { stopsLeft: (s: LiveStanding) => number | null; lossS: number } | undefined,
): Map<LiveStanding, number> | null {
  if (!pits || !(pits.lossS > 0)) return null;
  const known = new Map(cls.map((s) => [s, pits.stopsLeft(s)] as const));
  const totals = [...known].flatMap(([s, n]) => (n == null ? [] : [s.num_pitstops + n])).sort((a, b) => a - b);
  if (!totals.length) return null;
  const typical = totals[Math.floor((totals.length - 1) / 2)];
  return new Map([...known].map(([s, n]) => [s, n ?? Math.max(0, typical - s.num_pitstops)]));
}

/**
 * Position finale estimée dans la classe (1 = victoire de classe), ou `null` si
 * le temps / les tours restants ou les rythmes manquent. Seul de sa classe : au classement
 * général (`overall`), « P1 sur 1 » ne disait rien (audit du 01/01, V-2).
 * `remainingS` : temps restant (courses au temps) ; sinon `lapsLeft` du leader.
 *
 * `pits` : arrêts qu'il reste à chacun (null = inconnu) et temps perdu par arrêt. Sans eux,
 * celui qui vient de s'arrêter paraissait battu par ceux qui doivent encore le faire. Un
 * inconnu fera autant d'arrêts en tout que la médiane de la classe : ne pénaliser que les
 * voitures connues les ferait reculer. `stops` : arrêts comptés, « aucun » ou « inconnus ».
 */
export function expectedFinish(
  standings: LiveStanding[],
  trackLength: number,
  remaining: { remainingS?: number | null; lapsLeft?: number | null },
  pits?: { stopsLeft: (s: LiveStanding) => number | null; lossS: number },
): { pos: number; of: number; stops?: "counted" | "none" | "unknown"; overall?: boolean } | null {
  const me = standings.find((s) => s.is_player);
  if (!me || !(trackLength > 0)) return null;
  const overall = isMulticlass(standings) && scopeClass(standings) == null;
  const cls = standings.filter((s) => (overall || s.vehicle_class === me.vehicle_class) && s.finish_status === 0);
  const leader = cls.find((s) => (overall ? s.position : s.class_position) === 1);
  const leaderPace = paceOf(leader ?? me);
  const pitTime = (s: LiveStanding) => (left?.get(s) ?? 0) * (pits?.lossS ?? 0);
  let horizon = remaining.remainingS ?? null;
  const left = stopsLeftByCar(cls, pits);
  // Course aux tours : l'arrivée attend aussi les arrêts du leader.
  if (horizon == null && remaining.lapsLeft != null && leaderPace) horizon = remaining.lapsLeft * leaderPace + (leader ? pitTime(leader) : 0);
  if (horizon == null || !(horizon > 0)) return null;
  const projected = cls
    .map((s) => {
      const pace = paceOf(s);
      if (!pace) return null;
      const done = s.total_laps * trackLength + s.lap_dist;
      return { s, end: done + (Math.max(0, horizon! - pitTime(s)) / pace) * trackLength };
    })
    .filter((x): x is { s: LiveStanding; end: number } => x != null)
    .sort((a, b) => b.end - a.end);
  const idx = projected.findIndex((x) => x.s.is_player);
  const stops = !left ? "unknown" : [...left.values()].some((n) => n > 0) ? "counted" : "none";
  if (idx < 0) return null;
  return { pos: idx + 1, of: projected.length, ...(pits ? { stops } : {}), ...(overall ? { overall } : {}) };
}
