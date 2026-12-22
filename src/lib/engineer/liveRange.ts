/**
 * Autonomie en énergie virtuelle, lue sur les données live. Sorti de `answers.ts`
 * pour que le coach (`coach/service.ts`) juge l'autonomie exactement comme
 * l'ingénieur sans importer `answers.ts`, qui importe déjà le service du coach.
 */

import type { LiveData } from "@/lib/api";
import { guardPerLap, officialEnergyPerLap, setEnergySource } from "@/lib/lmuRest";
import { engineer } from "./state";

/**
 * Conso d'énergie virtuelle (fraction/tour) : mesure à la ligne, avec la table
 * du jeu comme garde-fou (avant 3 tours mesurés, après un ravitaillement, ou si
 * la mesure s'écarte de plus de 40 %). En dernier, la valeur attendue posée par
 * `withExpected` sur la copie qui sert à répondre (jamais sur le flux).
 */
export function energyPerLap(d: LiveData): number | null {
  return guardPerLap(engineer.energy.perLap(), officialEnergyPerLap(d.rest))?.perLap ?? d.expected_energy_per_lap ?? null;
}

/** Autonomie en énergie virtuelle (tours), si voiture WEC et mesurée. */
export function energyLaps(d: LiveData): number | null {
  const ve = d.extended?.virtual_energy ?? 0;
  const per = energyPerLap(d);
  return ve > 0 && per ? ve / per : null;
}

// Relais et autonomie comptés dans les courses au temps (`enrichLive`, D-108).
setEnergySource(energyPerLap);
