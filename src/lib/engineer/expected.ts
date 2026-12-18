/**
 * Conso attendue avant la première mesure (D-93) : tes essais, sinon la communauté. Ne sert
 * qu'à **répondre** à une question, en disant d'où vient le chiffre. Les alertes, les
 * commandes de stand et la stratégie automatique restent sur la mesure et la table du jeu.
 */
import type { LiveData } from "@/lib/api";
import { energyPerLap } from "./liveRange";

export type ExpectedSource = "practice" | "community";
export interface ExpectedValue {
  /** Au multiplicateur de la séance. */
  perLap: number;
  source: ExpectedSource;
}
export interface ExpectedUse {
  /** Litres par tour. */
  fuel: ExpectedValue | null;
  /** Énergie virtuelle, en fraction par tour. */
  energy: ExpectedValue | null;
}

const pick = (practice: number | null | undefined, community: number | null | undefined): ExpectedValue | null =>
  practice != null && practice > 0
    ? { perLap: practice, source: "practice" }
    : community != null && community > 0
      ? { perLap: community, source: "community" }
      : null;

export function expectedUse(
  practice: { fuelPerLap?: number; energyPerLap?: number },
  community: { fuelPerLap?: number | null; energyPerLap?: number | null },
): ExpectedUse {
  return {
    fuel: pick(practice.fuelPerLap, community.fuelPerLap),
    energy: pick(practice.energyPerLap, community.energyPerLap),
  };
}

/** Copie de la trame complétée par la conso attendue ; null si tout est déjà mesuré ou inconnu. */
export function withExpected(d: LiveData, e: ExpectedUse): { data: LiveData; source: ExpectedSource } | null {
  const tel = d.telemetry;
  const fuel = tel && !(tel.fuel_consumption > 0) ? e.fuel : null;
  const energy = (d.extended?.virtual_energy ?? 0) > 0 && energyPerLap(d) == null ? e.energy : null;
  if (!fuel && !energy) return null;
  return {
    data: {
      ...d,
      telemetry: fuel && tel ? { ...tel, fuel_consumption: fuel.perLap, fuel_laps_remaining: tel.fuel / fuel.perLap } : tel,
      expected_energy_per_lap: energy?.perLap,
    },
    source: fuel?.source === "community" || energy?.source === "community" ? "community" : "practice",
  };
}
