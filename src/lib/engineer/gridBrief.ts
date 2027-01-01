/**
 * Brief de grille complet (module pur) : ce que l'ingénieur vérifie avant le départ,
 * en plus des litres à bord (`vFormation`).
 *
 * - Carburant : « de quoi finir, mais juste », ou « il te manque N tours pour finir
 *   sans arrêt » (seulement quand un arrêt n'était sans doute pas prévu : il manque
 *   au plus `NEAR_NO_STOP_LAPS` tours).
 * - Setup : modifications non enregistrées, ou setup de qualification chargé.
 * - Pressions : une roue nettement plus basse que les autres (`LOW_WHEEL_KPA`).
 */

import type { LiveWheel, RestLoadedSetup } from "@/lib/api";
import { scopeClass } from "@/lib/livePosition";
import type { StrategySnapshot } from "@/lib/strategy";

/** Marge (tours) en dessous de laquelle « de quoi finir » devient « mais juste ». */
export const TIGHT_MARGIN_LAPS = 1.5;
/** Manque (tours) au-delà duquel l'arrêt était forcément prévu : on se tait. */
export const NEAR_NO_STOP_LAPS = 3;
/** Écart (kPa) d'une roue sous la moyenne des trois autres. */
export const LOW_WHEEL_KPA = 14;

export type BriefItem =
  | { kind: "fuelTight" }
  | { kind: "fuelShort"; laps: number }
  | { kind: "setupUnsaved" }
  | { kind: "setupQuali" }
  | { kind: "lowWheel"; wheel: number; kpa: number };

export function gridBrief(i: {
  strat: StrategySnapshot | null;
  fuelL: number;
  reserveLaps: number;
  setup: RestLoadedSetup | null;
  wheels: readonly LiveWheel[] | null;
}): BriefItem[] {
  const out: BriefItem[] = [];
  const s = i.strat;
  if (s && s.lapsToCover != null && s.fuelPerLap > 0 && i.fuelL > 0) {
    const fuelLaps = i.fuelL / s.fuelPerLap;
    const margin = fuelLaps - s.lapsToCover;
    if (margin >= 0 && margin < Math.max(TIGHT_MARGIN_LAPS, i.reserveLaps)) out.push({ kind: "fuelTight" });
    else if (margin < 0 && -margin <= NEAR_NO_STOP_LAPS) out.push({ kind: "fuelShort", laps: Math.ceil(-margin) });
  }
  if (i.setup) {
    if (i.setup.unsaved) out.push({ kind: "setupUnsaved" });
    else if (/\b(quali|qualy|qualif|qualifying|q)\b/i.test(`${i.setup.file} ${i.setup.name}`.replace(/[_-]/g, " ")))
      out.push({ kind: "setupQuali" });
  }
  const p = (i.wheels ?? []).map((w) => w.pressure);
  if (p.length === 4 && p.every((x) => x > 50)) {
    let worst: { wheel: number; kpa: number } | null = null;
    for (let w = 0; w < 4; w++) {
      const others = p.filter((_, j) => j !== w);
      const d = others.reduce((a, b) => a + b, 0) / 3 - p[w];
      if (d >= LOW_WHEEL_KPA && (!worst || d > worst.kpa)) worst = { wheel: w, kpa: Math.round(d) };
    }
    if (worst) out.push({ kind: "lowWheel", ...worst });
  }
  return out;
}

/**
 * Place sur la grille au tour de formation : position au général et, en multiclasse
 * quand elle diffère, position dans la classe (pas si l'on y est seul : « 1 de ta classe »
 * en partant 19e). Null sans position connue.
 */
export function gridSlot(
  standings: readonly { is_player: boolean; position: number; class_position: number; vehicle_class: string }[],
): { p: number; c: number | null } | null {
  const me = standings.find((s) => s.is_player);
  if (!me || !(me.position > 0)) return null;
  const c = scopeClass(standings) != null && me.class_position !== me.position ? me.class_position : null;
  return { p: me.position, c };
}
