/**
 * Score de sécurité de chaque pilote de la séance (module pur, même barème que celui
 * du joueur : `safety.ts`, D-69) et liste des « pilotes à risque » : les moins bien
 * notés, avec ce qui leur a coûté des points.
 */

import type { LapRow, StreamEventRow } from "@/lib/api";
import { computeSafety, type SafetyScore } from "@/lib/debrief/safety";

export interface DriverSafety {
  driver: string;
  isPlayer: boolean;
  safety: SafetyScore;
}

/** Au-dessus de ce score, un pilote n'est pas « à risque ». */
export const RISK_SCORE_MAX = 80;
/** Nombre de pilotes listés au plus. */
export const RISK_LIST_MAX = 5;

/** Score de chaque pilote classé (ordre du classement). */
export function fieldSafety(
  stream: StreamEventRow[],
  results: readonly { driver_name: string; is_player: boolean }[],
  laps: readonly LapRow[],
): DriverSafety[] {
  const lapsBy = new Map<string, LapRow[]>();
  for (const l of laps) {
    const arr = lapsBy.get(l.driver_name) ?? [];
    arr.push(l);
    lapsBy.set(l.driver_name, arr);
  }
  return results.map((r) => ({
    driver: r.driver_name,
    isPlayer: r.is_player,
    safety: computeSafety(stream, r.driver_name, lapsBy.get(r.driver_name) ?? []),
  }));
}

/**
 * Pilotes à risque : score mesuré sous `RISK_SCORE_MAX` (le plus bas d'abord), puis
 * les « non mesurables » qui ont des contacts ou des pénalités. Le joueur est inclus :
 * il voit où il se situe dans le plateau.
 */
export function riskyDrivers(all: readonly DriverSafety[], max = RISK_LIST_MAX): DriverSafety[] {
  const measured = all
    .filter((d) => d.safety.score != null && d.safety.score < RISK_SCORE_MAX)
    .sort((a, b) => (a.safety.score as number) - (b.safety.score as number) || b.safety.contacts - a.safety.contacts);
  const unmeasured = all
    .filter((d) => d.safety.score == null && (d.safety.contacts > 0 || d.safety.driveThroughs + d.safety.stopGos > 0))
    .sort((a, b) => b.safety.contacts - a.safety.contacts);
  return [...measured, ...unmeasured].slice(0, max);
}
