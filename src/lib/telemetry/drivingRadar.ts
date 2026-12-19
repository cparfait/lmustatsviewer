/**
 * Radar de pilotage de la vue Studio (module pur) : cinq notes de 0 à 100,
 * toutes calculées sur NOS données, face au tour de référence réaligné par
 * distance (même index = même endroit de la piste).
 *
 *  - Accélérateur : ressemblance de la trace d'accélérateur avec la référence ;
 *  - Freinage : ressemblance de la trace de frein, sur les zones où l'un des deux freine ;
 *  - Volant : douceur (variation totale du volant de la référence / la mienne) ;
 *  - Virages : vitesse mini en virage rapportée à la référence (90 % → 0, 100 % → 100) ;
 *  - Régularité : dispersion des tours chronométrés du fichier (sans référence).
 *
 * Une note impossible à calculer vaut `null` (axe grisé), jamais 0.
 */

export type RadarAxis = "throttle" | "brake" | "steering" | "cornering" | "consistency";
export const RADAR_AXES: RadarAxis[] = ["throttle", "brake", "cornering", "consistency", "steering"];

/** Borne à 0-100 et arrondit au dixième (pas de 99,999… dû aux flottants). */
const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;

function traceScore(cur: readonly number[], ref: readonly number[] | undefined, onlyActive: boolean): number | null {
  if (!ref) return null;
  const n = Math.min(cur.length, ref.length);
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < n; i++) {
    const a = cur[i];
    const b = ref[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (onlyActive && a <= 5 && b <= 5) continue;
    sum += Math.abs(a - b);
    cnt++;
  }
  if (cnt < 20) return null;
  // Écart moyen de 50 points de pédale → 0.
  return clamp(100 - (sum / cnt) * 2);
}

function totalVariation(v: readonly number[]): number {
  let tv = 0;
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    if (Number.isFinite(d)) tv += Math.abs(d);
  }
  return tv;
}

export interface RadarInput {
  throttle: number[];
  brake: number[];
  steering: number[];
  /** Canaux de la référence réalignés sur mes index (absents sans référence). */
  refThrottle?: number[];
  refBrake?: number[];
  refSteering?: number[];
  corners: { minSpeed: number; refMinSpeed: number | null }[];
  /** Durées des tours complets du fichier (s). */
  lapTimes: number[];
}

export function drivingRadar(i: RadarInput): Record<RadarAxis, number | null> {
  let steering: number | null = null;
  if (i.refSteering) {
    const mine = totalVariation(i.steering);
    const ref = totalVariation(i.refSteering);
    if (mine > 0 && ref > 0) steering = clamp((ref / mine) * 100);
  }
  const ratios = i.corners
    .filter((c) => c.refMinSpeed != null && c.refMinSpeed > 0 && c.minSpeed > 0)
    .map((c) => c.minSpeed / (c.refMinSpeed as number));
  const cornering = ratios.length
    ? clamp(((ratios.reduce((a, b) => a + b, 0) / ratios.length - 0.9) / 0.1) * 100)
    : null;
  const laps = i.lapTimes.filter((x) => Number.isFinite(x) && x > 30);
  let consistency: number | null = null;
  if (laps.length >= 3) {
    const mean = laps.reduce((a, b) => a + b, 0) / laps.length;
    // Écart-type d'échantillon (÷ n−1), comme `regularity.ts` (audit S-13).
    const sd = Math.sqrt(laps.reduce((a, b) => a + (b - mean) ** 2, 0) / (laps.length - 1));
    // Écart-type de 1 % du tour → 80 ; 5 % → 0.
    consistency = clamp(100 - (sd / mean) * 2000);
  }
  return {
    throttle: traceScore(i.throttle, i.refThrottle, false),
    brake: traceScore(i.brake, i.refBrake, true),
    steering,
    cornering,
    consistency,
  };
}

/** Points de travail : temps perdu regroupé par phase dominante (freinage / milieu / sortie). */
export function focusGroups(
  zones: { n: number; timeLost: number | null; phase: "braking" | "mid" | "exit" | null }[],
): { phase: "braking" | "mid" | "exit"; corners: number[]; loss: number }[] {
  const by = new Map<"braking" | "mid" | "exit", { corners: number[]; loss: number }>();
  for (const z of zones) {
    if (!z.phase || !(z.timeLost != null && z.timeLost > 0)) continue;
    const g = by.get(z.phase) ?? { corners: [], loss: 0 };
    g.corners.push(z.n);
    g.loss += z.timeLost;
    by.set(z.phase, g);
  }
  return [...by.entries()]
    .map(([phase, g]) => ({ phase, corners: g.corners.sort((a, b) => a - b), loss: g.loss }))
    .sort((a, b) => b.loss - a.loss);
}
