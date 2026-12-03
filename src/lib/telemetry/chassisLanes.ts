/**
 * Voies « châssis » et « pneus » de la page Télémétrie (module pur).
 *
 * Les canaux par roue (ordre AVG, AVD, ARG, ARD) sont ramenés à une courbe par
 * essieu : la moyenne des deux roues, pour lire l'assiette de la voiture et
 * l'équilibre thermique avant / arrière d'un coup d'œil, face à la référence.
 * Une roue sans mesure ne fausse pas la moyenne : l'autre roue fait foi.
 */

export type Axle = "front" | "rear";

/** Hauteurs de caisse : le fichier est en mètres, l'affichage en millimètres. */
export const RIDE_TO_MM = 1000;

/** Moyenne par essieu d'un canal à 4 roues ; `null` si le canal n'a pas 4 roues. */
export function axleLane(wheels: number[][] | undefined | null, axle: Axle, factor = 1): number[] | null {
  if (!wheels || wheels.length < 4) return null;
  const [a, b] = axle === "front" ? [wheels[0], wheels[1]] : [wheels[2], wheels[3]];
  const n = Math.min(a.length, b.length);
  if (n === 0) return null;
  const out = new Array<number>(n);
  for (let k = 0; k < n; k++) {
    const x = a[k];
    const y = b[k];
    const fx = Number.isFinite(x);
    const fy = Number.isFinite(y);
    out[k] = (fx && fy ? (x + y) / 2 : fx ? x : fy ? y : NaN) * factor;
  }
  return out;
}
