/**
 * Spotter en stéréo (module pur, réglage « casque ») : la voiture à gauche s'entend
 * surtout dans l'oreille gauche, celle à droite surtout dans la droite.
 *
 * Jamais à fond d'un côté : une oreillette seule, ou un casque porté sur une oreille, doit
 * toujours laisser entendre l'annonce. « Trois de front », « toujours là » et « libre »
 * restent au centre : ils ne désignent pas un côté.
 */
import type { SpotCall } from "./proximity";

/** Décalage appliqué (0 = centre, 1 = une seule oreille). */
export const SPOT_PAN = 0.75;

/** Position stéréo d'une annonce du spotter : négatif = gauche, 0 = centre. */
export function spotPan(call: SpotCall, enabled: boolean): number {
  if (!enabled) return 0;
  if (call === "left" || call === "clearLeft") return -SPOT_PAN;
  if (call === "right" || call === "clearRight") return SPOT_PAN;
  return 0;
}
