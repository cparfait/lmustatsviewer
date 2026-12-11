/**
 * Arrêts prévus par la feuille de relais (page Stratégie), gardés pour la radio.
 *
 * La page Stratégie calcule le plan ; l'ingénieur, lui, tourne partout dans l'app.
 * À chaque changement du plan, la page enregistre ici les arrêts (carburant ou
 * énergie au départ du relais suivant, roues à changer) : « prépare le prochain
 * arrêt » les relit, même si la page n'est plus affichée.
 */

import type { TyreSet } from "./stintPlan";

/** Un arrêt prévu : ce qu'il faut pour le relais qui suit. */
export interface PlannedStop {
  fuelL: number | null;
  energy: number | null;
  tyres: TyreSet;
}

export interface PlannedStops {
  /** Circuit de la feuille (libre, pour information). */
  track: string;
  savedAt: number;
  stops: PlannedStop[];
}

const KEY = "lmu.plannedStops";

export function savePlannedStops(track: string, stops: PlannedStop[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ track, savedAt: Date.now(), stops } satisfies PlannedStops));
  } catch {
    /* stockage indisponible : la commande vocale dira qu'il n'y a pas de plan */
  }
}

const TYRE_SETS: readonly TyreSet[] = ["all", "none", "front", "rear", "left", "right"];

export function loadPlannedStops(): PlannedStops | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as PlannedStops | null;
    if (!v || !Array.isArray(v.stops)) return null;
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
    return {
      track: typeof v.track === "string" ? v.track : "",
      savedAt: num(v.savedAt) ?? 0,
      stops: v.stops.map((s) => ({
        fuelL: num(s?.fuelL),
        energy: num(s?.energy),
        tyres: TYRE_SETS.includes(s?.tyres) ? s.tyres : "all",
      })),
    };
  } catch {
    return null;
  }
}
