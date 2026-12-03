/**
 * Arrêt prévu par la feuille de relais → réglages du menu des stands (module pur).
 *
 * Le relais qui suit l'arrêt dit ce qu'il faut : carburant (ou énergie
 * virtuelle) au départ, pneus neufs ou non. On réutilise les choix d'options
 * des commandes vocales (`planPitCommand`) : même lecture des libellés du jeu.
 */

import type { PitMenuItem } from "@/lib/api";
import { planPitCommand, type PitChange } from "@/lib/engineer/pitVoice";
import type { Stint } from "./stintPlan";

export interface StopPlan {
  changes: PitChange[];
  /** Ce qui n'a pas pu être réglé (élément absent du menu, conso inconnue…). */
  missing: ("fuel" | "tyres")[];
}

/**
 * Réglages pour partir sur `next` (le relais après l'arrêt). `fuelNow` = carburant
 * à bord au moment de régler (L) : le menu du jeu peut compter en absolu ou en ajout.
 */
export function planStop(menu: PitMenuItem[], next: Stint, fuelNow: number | null): StopPlan {
  const changes: PitChange[] = [];
  const missing: StopPlan["missing"] = [];
  const fuel = planPitCommand("pitFuelEnd", menu, {
    energyNeed: next.energy,
    fuelNeedL: next.fuelL != null ? Math.max(0, next.fuelL - (fuelNow ?? 0)) : null,
    fuelNow,
  });
  if ("changes" in fuel) changes.push(...fuel.changes);
  else missing.push("fuel");
  const tyres = planPitCommand(next.newTyres ? "pitTyresAll" : "pitTyresNone", menu);
  if ("changes" in tyres) changes.push(...tyres.changes);
  else missing.push("tyres");
  return { changes, missing };
}
