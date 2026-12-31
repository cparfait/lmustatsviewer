/**
 * État de la piste lu dans les drapeaux du jeu, partagé par l'ingénieur et les overlays
 * (module pur, sans l'état de l'ingénieur : les fenêtres d'overlay n'ont pas à le charger).
 */

import type { LiveData } from "@/lib/api";

export type FlagKind = "green" | "yellow" | "fcy" | "stopped" | "over" | "none";

export function flagFromPhase(phase: number, yellow: number): FlagKind {
  if (phase === 6) return "fcy";
  if (phase === 7) return "stopped";
  if (phase === 8) return "over";
  if (yellow > 0 && yellow !== 6) return "yellow";
  if (phase === 5) return "green";
  return "none";
}

/** Neutralisation en cours : drapeau jaune sur tout le circuit ou voiture de sécurité. */
export function neutralisedNow(d: Pick<LiveData, "flags" | "rules">): boolean {
  if (d.rules?.safety_car_exists && d.rules.safety_car_active) return true;
  return !!d.flags && flagFromPhase(d.flags.game_phase, d.flags.yellow_flag_state) === "fcy";
}
