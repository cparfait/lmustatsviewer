/**
 * Rythme à masse égale : une voiture plus lourde d'essence tourne plus lentement. Pour
 * comparer deux tours (le dernier et le meilleur), on retire ce que pèse l'écart
 * d'essence entre leurs départs, sinon des pneus encore bons passent pour usés en
 * début de relais, et un meilleur tour fait à vide passe pour inatteignable.
 */

/** Temps par litre d'essence embarqué (s/L). */
export const FUEL_S_PER_L = 0.022;
/** Tours gardés. */
const KEEP = 40;

interface FuelLap {
  time: number;
  /** Essence au départ du tour (L). */
  fuel: number;
  clean: boolean;
}

export class FuelPaceTracker {
  private laps: FuelLap[] = [];
  private startFuel: number | null = null;

  reset(): void {
    this.laps = [];
    this.startFuel = null;
  }

  /**
   * Tour bouclé : son chrono, l'essence à la ligne (qui devient le départ du suivant)
   * et s'il est représentatif (ni tour de sortie, ni passage aux stands).
   */
  push(time: number, fuelNow: number, clean: boolean): void {
    if (this.startFuel != null && time > 0 && fuelNow >= 0 && this.startFuel >= fuelNow) {
      this.laps.push({ time, fuel: this.startFuel, clean });
      if (this.laps.length > KEEP) this.laps.shift();
    }
    this.startFuel = fuelNow >= 0 ? fuelNow : null;
  }

  /**
   * Ce que l'écart d'essence explique entre le dernier tour et le meilleur tour propre
   * (s ; positif = le dernier était plus lourd). null tant que l'un des deux manque.
   */
  massPenalty(): number | null {
    const last = this.laps[this.laps.length - 1];
    const clean = this.laps.filter((l) => l.clean);
    if (!last || !clean.length) return null;
    const best = clean.reduce((a, b) => (b.time < a.time ? b : a));
    return Math.round((last.fuel - best.fuel) * FUEL_S_PER_L * 1000) / 1000;
  }
}
