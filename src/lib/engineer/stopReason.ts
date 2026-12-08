/**
 * Raison de chaque arrêt, gardée pour le débrief (module pur).
 *
 * L'état de la voiture est noté à l'entrée aux stands, puis la raison est tranchée à
 * la sortie, dans cet ordre :
 *   pénalité en attente → dégâts (réparés, ou lourds) → météo (passage slicks ↔ pluie)
 *   → carburant / énergie presque vides → pneus usés → sinon, l'initiative du pilote.
 */

export type StopReason = "penalty" | "damage" | "weather" | "fuel" | "tyres" | "driver";

export interface StopEntry {
  lap: number;
  penaltyPending: boolean;
  /** Dégâts cumulés (`damage_total`). */
  damage: number;
  onWets: boolean;
  /** Autonomie restante (tours) à l'entrée, essence et énergie. */
  fuelLaps: number | null;
  energyLaps: number | null;
  /** Gomme restante du pneu le plus usé (%). */
  minWear: number | null;
}

/** Autonomie (tours) en dessous de laquelle l'arrêt est un arrêt carburant. */
export const FUEL_STOP_LAPS = 4;
/** Gomme restante (%) en dessous de laquelle l'arrêt est un arrêt pneus. */
export const TYRE_STOP_WEAR = 50;
/** Dégâts réparés (points) ou dégâts lourds à l'entrée. */
const DAMAGE_REPAIRED = 5;
const DAMAGE_HEAVY = 10;

export function classifyStop(e: StopEntry, exit: { onWets: boolean; damage: number }): StopReason {
  if (e.penaltyPending) return "penalty";
  if (e.damage - exit.damage >= DAMAGE_REPAIRED || e.damage >= DAMAGE_HEAVY) return "damage";
  if (e.onWets !== exit.onWets) return "weather";
  const range = Math.min(e.fuelLaps ?? Infinity, e.energyLaps ?? Infinity);
  if (range <= FUEL_STOP_LAPS) return "fuel";
  if (e.minWear != null && e.minWear <= TYRE_STOP_WEAR) return "tyres";
  return "driver";
}

export class StopLog {
  readonly stops: { lap: number; reason: StopReason }[] = [];
  private entry: StopEntry | null = null;

  reset(): void {
    this.stops.length = 0;
    this.entry = null;
  }

  enter(e: StopEntry): void {
    this.entry = e;
  }

  /** Sortie des stands : la raison est tranchée et gardée. */
  exit(x: { onWets: boolean; damage: number }): StopReason | null {
    const e = this.entry;
    this.entry = null;
    if (!e) return null;
    const reason = classifyStop(e, x);
    this.stops.push({ lap: e.lap, reason });
    return reason;
  }
}
