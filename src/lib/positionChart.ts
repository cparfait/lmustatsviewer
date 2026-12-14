/**
 * Graphe des positions d'une course, tour par tour, pour tout le plateau.
 *
 * Source : les tours du fichier de résultats (XML, `LapRow.position` = place au
 * passage de la ligne à la fin du tour), déjà en base. Tour 0 = grille de départ
 * (`grid_pos`). En mode « ma classe », la place dans la classe est recalculée à
 * chaque tour en rangeant les voitures de la classe par place générale : le XML ne
 * donne la place de classe qu'à l'arrivée.
 */

import type { LapRow, ResultRow } from "@/lib/api";

export interface PositionDriver {
  name: string;
  isPlayer: boolean;
  carClass: string;
  /** Place finale (générale ou de classe selon le mode) : ordre de la légende. */
  finalPos: number;
}

export interface PositionChart {
  /** Une ligne par tour : `{ lap, [pilote]: place | null }`. */
  rows: Array<Record<string, number | null>>;
  drivers: PositionDriver[];
  /** Place la plus grande tracée (borne de l'axe). */
  maxPos: number;
}

export interface PositionChartOptions {
  /** Restreint à la classe du joueur et donne la place dans la classe. */
  classOf?: string | null;
}

/**
 * Construit les séries. Un pilote sans tour enregistré n'apparaît pas ; un tour
 * manquant reste `null` (trou dans la courbe, pas de place inventée).
 */
export function buildPositionChart(
  results: ResultRow[],
  laps: LapRow[],
  opts: PositionChartOptions = {},
): PositionChart {
  const cls = opts.classOf ?? null;
  const keep = results.filter((r) => (cls == null ? true : r.car_class === cls));
  const names = new Set(keep.map((r) => r.driver_name));

  // Place générale par pilote et par tour (0 = grille).
  const overall = new Map<string, Map<number, number>>();
  for (const r of keep) {
    const m = new Map<number, number>();
    if (r.grid_pos > 0) m.set(0, r.grid_pos);
    overall.set(r.driver_name, m);
  }
  let maxLap = 0;
  for (const l of laps) {
    if (!names.has(l.driver_name) || !(l.position > 0) || !(l.lap_num > 0)) continue;
    overall.get(l.driver_name)!.set(l.lap_num, l.position);
    if (l.lap_num > maxLap) maxLap = l.lap_num;
  }

  // Pilotes réellement tracés : au moins un tour couru.
  const active = keep.filter((r) => [...(overall.get(r.driver_name)?.keys() ?? [])].some((k) => k > 0));
  const rows: Array<Record<string, number | null>> = [];
  let maxPos = 0;
  for (let lap = 0; lap <= maxLap; lap++) {
    const row: Record<string, number | null> = { lap };
    // Places du tour ; en mode classe, rang parmi les voitures de la classe présentes à ce tour.
    const present = active
      .map((r) => ({ name: r.driver_name, p: overall.get(r.driver_name)!.get(lap) }))
      .filter((x): x is { name: string; p: number } => x.p != null);
    const rank = new Map<string, number>();
    [...present].sort((a, b) => a.p - b.p).forEach((x, i) => rank.set(x.name, cls != null ? i + 1 : x.p));
    // Colonnes dans l'ordre des résultats (stable d'un tour à l'autre).
    for (const r of active) {
      const pos = rank.get(r.driver_name) ?? null;
      row[r.driver_name] = pos;
      if (pos != null && pos > maxPos) maxPos = pos;
    }
    rows.push(row);
  }
  // Aucune grille connue : le tour 0 ne porte rien, on le retire.
  if (rows.length && active.every((r) => rows[0][r.driver_name] == null)) rows.shift();

  const drivers: PositionDriver[] = active
    .map((r) => ({
      name: r.driver_name,
      isPlayer: r.is_player,
      carClass: r.car_class,
      finalPos: cls != null ? r.class_position || r.position : r.position,
    }))
    .sort((a, b) => (a.finalPos || 999) - (b.finalPos || 999));
  return { rows, drivers, maxPos };
}
