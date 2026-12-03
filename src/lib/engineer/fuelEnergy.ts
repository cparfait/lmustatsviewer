/**
 * Essence contre énergie virtuelle (module pur).
 *
 * Sur une voiture à énergie virtuelle, le relais est prévu sur l'énergie. Si le
 * réservoir se vide **avant** elle (ratio d'essence trop bas au dernier arrêt, ou
 * conso plus forte que prévu), le pilote tombe en panne sèche alors que l'ingénieur
 * lui annonce encore des tours. On le dit une fois par relais, quand l'écart tient
 * deux passages de ligne de suite.
 */

/** L'essence doit lâcher au moins ce nombre de tours avant l'énergie. */
export const FUEL_SHORT_MARGIN_LAPS = 0.7;
/** Passages de ligne consécutifs avant de parler. */
const HOLD_LAPS = 2;

export function fuelRunsOutFirst(fuelLaps: number, energyLaps: number | null): boolean {
  if (energyLaps == null || !(fuelLaps > 0) || !(energyLaps > 0)) return false;
  return fuelLaps < energyLaps - FUEL_SHORT_MARGIN_LAPS;
}

export class FuelEnergyWatch {
  private stint = -1;
  private held = 0;
  private said = false;

  reset(): void {
    this.stint = -1;
    this.held = 0;
    this.said = false;
  }

  /** À appeler à chaque tour bouclé. Vrai = annoncer maintenant. */
  lap(fuelLaps: number, energyLaps: number | null, pitstops: number): boolean {
    if (pitstops !== this.stint) {
      this.stint = pitstops;
      this.held = 0;
      this.said = false;
    }
    this.held = fuelRunsOutFirst(fuelLaps, energyLaps) ? this.held + 1 : 0;
    if (this.said || this.held < HOLD_LAPS) return false;
    this.said = true;
    return true;
  }
}
