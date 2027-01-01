/**
 * Mesure d'un passage dans une fenêtre de virage (module pur) : freinage, vitesses, relâché
 * du frein, reprise des gaz.
 *
 * **La même fonction** mesure le tour en cours et le tour de référence. Avec deux définitions
 * (dernier appui sur le frein pour l'un, premier pour l'autre ; sortie lue à deux endroits), un
 * tour comparé à lui-même donnait « freine 150 mètres plus tard » (audit 2027-01-01, K-1).
 */
import { BRAKE_ON_PCT, brakingBefore } from "@/lib/telemetry/brakeZone";

/** Seuil « plein gaz » pour la mesure de réaccélération (%). */
export const FULL_THROTTLE_PCT = 95;
/** Seuil de relâché du frein pour la mesure du trail (%). */
const BRAKE_RELEASE_PCT = 8;
/** Distance après la sortie où l'on cherche encore la reprise du plein gaz (m). */
const THROTTLE_LOOKAHEAD_M = 120;

/** Un tour, canaux alignés sur une distance croissante. */
export interface PassSeries {
  dist: number[];
  speed: number[];
  /** % */
  brake: number[];
  /** % */
  throttle: number[];
  gLat: number[];
}

export interface PassMeasure {
  /** Indices de la fenêtre, du point le plus lent et du début du freinage (−1 sans freinage). */
  i0: number;
  i1: number;
  apexIdx: number;
  brakeIdx: number;
  vmin: number;
  gLatMax: number;
  /** Début du freinage, interpolé entre deux points ; début de fenêtre sans freinage. */
  brakeDist: number;
  ventry: number;
  vexit: number;
  brakeReleaseDist: number;
  fullThrottleDist: number;
}

/** Premier indice dont la distance est ≥ `d` (distance croissante) ; le dernier sinon. */
export function idxAtDist(dist: number[], d: number): number {
  let lo = 0;
  let hi = dist.length - 1;
  if (hi < 0) return 0;
  if (dist[hi] < d) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Fin de la recherche du plein gaz : un peu après la sortie, jamais dans la fenêtre suivante. */
export function throttleSearchEnd(w: { endDist: number }, next?: { startDist: number }): number {
  return next ? Math.max(w.endDist, Math.min(w.endDist + THROTTLE_LOOKAHEAD_M, next.startDist)) : w.endDist;
}

/** Mesure `s` dans la fenêtre `w` ; `null` si le tour ne la couvre pas. */
export function measurePass(s: PassSeries, w: { startDist: number; endDist: number }, throttleEnd: number): PassMeasure | null {
  const N = s.dist.length;
  if (N < 5) return null;
  const i0 = idxAtDist(s.dist, w.startDist);
  const i1 = Math.min(N - 1, idxAtDist(s.dist, w.endDist));
  if (i1 <= i0) return null;

  // Apex = vitesse minimale dans la fenêtre.
  let apexIdx = i0;
  let gLatMax = 0;
  for (let k = i0; k <= i1; k++) {
    if (s.speed[k] < s.speed[apexIdx]) apexIdx = k;
    const g = Math.abs(s.gLat[k] ?? 0);
    if (g > gLatMax) gLatMax = g;
  }

  // Début du freinage, interpolé au franchissement du seuil.
  const brakeIdx = brakingBefore(s, i0, apexIdx);
  let brakeDist = s.dist[i0];
  let ventry = s.speed[i0];
  if (brakeIdx > i0) {
    const b0 = s.brake[brakeIdx - 1];
    const b1 = s.brake[brakeIdx];
    const f = b1 > b0 ? Math.max(0, Math.min(1, (BRAKE_ON_PCT - b0) / (b1 - b0))) : 0;
    brakeDist = s.dist[brakeIdx - 1] + (s.dist[brakeIdx] - s.dist[brakeIdx - 1]) * f;
    ventry = s.speed[brakeIdx - 1] + (s.speed[brakeIdx] - s.speed[brakeIdx - 1]) * f;
  }

  // Relâché du frein : dernier appui significatif avant l'apex (trail-braking §5.8).
  let brakeReleaseDist = brakeDist;
  for (let k = apexIdx; k >= i0; k--) {
    if (s.brake[k] >= BRAKE_RELEASE_PCT) {
      brakeReleaseDist = s.dist[k];
      break;
    }
  }

  // Réaccélération : 1re distance à plein gaz après l'apex, cherchée au-delà de la sortie de la
  // référence — elle s'y arrêtait, et un plein gaz tardif n'était jamais vu (audit 2026-12-19, T-5).
  const iT = Math.min(N - 1, idxAtDist(s.dist, throttleEnd));
  let fullThrottleDist = s.dist[iT];
  for (let k = apexIdx; k <= iT; k++) {
    if (s.throttle[k] >= FULL_THROTTLE_PCT) {
      fullThrottleDist = s.dist[k];
      break;
    }
  }

  return { i0, i1, apexIdx, brakeIdx, vmin: s.speed[apexIdx], gLatMax, brakeDist, ventry, vexit: s.speed[i1], brakeReleaseDist, fullThrottleDist };
}
