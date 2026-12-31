/**
 * Écart au leader à la fin de chaque tour, pour la comparaison de pilotes (module pur).
 *
 * L'écart venait de la somme des chronos : un tour sans chrono (invalidé, départ, passage
 * par les stands) y comptait pour zéro, et le pilote « gagnait » un tour entier d'un coup
 * (relevé sur une course à Spa : 326 s affichées pour 52 s officielles, audit du 28/12, C-1).
 *
 * On prend l'**heure de fin de tour** : début du tour + chrono, sinon le début du tour
 * suivant (`lapEndTimes`, partagé avec le débrief). Au dernier tour, rien ne suit : un tour
 * sans chrono finit à l'arrivée officielle (départ + temps de course du jeu). Sans elle, le
 * leader manquait et l'écart partait du 2ᵉ (audit du 31/12, C-5). Heure inconnue : pas de
 * point, plutôt qu'un écart faux. Le leader est la première voiture à finir ce tour.
 */

export interface GapLap {
  lap_num: number;
  /** Chrono du tour (s), absent ou nul s'il n'a pas été compté. */
  lap_time: number | null;
  /** Heure de début du tour dans la séance (s). */
  et?: number | null;
}

/**
 * Heure de fin de chaque tour (numéro de tour → s). `finishS` = temps de course du jeu
 * (`FinishTime`, depuis le départ), pour un dernier tour sans chrono.
 */
export function lapEndTimes(laps: readonly GapLap[], finishS?: number | null): Map<number, number> {
  const end = new Map<number, number>();
  const sorted = [...laps].sort((a, b) => a.lap_num - b.lap_num);
  const timed = (l: GapLap) => l.lap_time != null && l.lap_time > 0;
  if (sorted.some((l) => l.et != null)) {
    const start = new Map<number, number>();
    for (const l of sorted) if (l.et != null) start.set(l.lap_num, l.et);
    for (const l of sorted) {
      const at = l.et != null && timed(l) ? l.et + l.lap_time! : start.get(l.lap_num + 1);
      if (at != null) end.set(l.lap_num, at);
    }
    const last = sorted[sorted.length - 1];
    const from = start.get(1);
    if (!end.has(last.lap_num) && last.et != null && from != null && finishS != null && from + finishS > last.et)
      end.set(last.lap_num, from + finishS);
    return end;
  }
  // Fichier sans heures de tour : somme des chronos, jusqu'au premier tour sans chrono.
  let sum = 0;
  for (const l of sorted) {
    if (!timed(l)) break;
    sum += l.lap_time!;
    end.set(l.lap_num, sum);
  }
  return end;
}

/**
 * Écart (s) de chaque pilote au premier à boucler le même tour ; tour absent = inconnu.
 * `finish` = temps de course du jeu, par pilote.
 */
export function gapsToLeader(
  lapsByDriver: ReadonlyMap<string, readonly GapLap[]>,
  finish?: ReadonlyMap<string, number | null>,
): Map<string, Map<number, number>> {
  const ends = new Map([...lapsByDriver].map(([d, laps]) => [d, lapEndTimes(laps, finish?.get(d))] as const));
  const lead = new Map<number, number>();
  for (const m of ends.values()) for (const [lap, at] of m) lead.set(lap, Math.min(lead.get(lap) ?? Infinity, at));
  const out = new Map<string, Map<number, number>>();
  for (const [d, m] of ends) out.set(d, new Map([...m].map(([lap, at]) => [lap, Number((at - lead.get(lap)!).toFixed(3))])));
  return out;
}
