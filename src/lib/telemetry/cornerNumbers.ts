/**
 * Numéro affiché des virages de la télémétrie (module pur).
 *
 * `detectCorners` compte les creux de vitesse : son numéro dépend du tour et ne
 * correspond ni à la carte du circuit ni à ce que dit l'ingénieur. Ici chaque creux
 * reçoit le numéro des virages du circuit (`circuitCorners`, les mêmes que la radio
 * et la carte Live), retrouvés par la distance. Deux virages pris d'un seul geste
 * s'écrivent « T8-9 » ; un creux loin de tout virage (trafic, levée) s'écrit « C3 ».
 */

import type { Pt } from "@/lib/trackMapGeom";
import { circuitCorners, type NamedCorner } from "@/lib/engineer/cornerVoice";

/** Écart maximal entre un virage du circuit et le creux de vitesse qui le porte (m). */
export const ATTACH_M = 150;
const STEP_M = 20;

/** Étiquettes par numéro de détection : « T8-9 », « T10A », « C3 ».
 * `full` ajoute le nom devant : « Tosa (T7) ».
 */
export function cornerLabels(
  detected: readonly { n: number; apexDist?: number }[],
  circuit: readonly NamedCorner[],
  lapLen: number,
  full = false,
): Map<number, string> {
  const out = new Map<number, string>();
  // Circuit inconnu : numéro de détection, comme avant.
  if (!circuit.length) {
    for (const c of detected) out.set(c.n, `T${c.n}`);
    return out;
  }
  const gap = (a: number, b: number) => {
    const d = Math.abs(a - b);
    return lapLen > 0 ? Math.min(d, lapLen - d) : d;
  };
  const held = new Map<number, NamedCorner[]>();
  for (const k of circuit) {
    let best: number | null = null;
    let bestGap = ATTACH_M;
    for (const c of detected) {
      if (c.apexDist == null) continue;
      const g = gap(c.apexDist, k.dist);
      if (g <= bestGap) {
        bestGap = g;
        best = c.n;
      }
    }
    if (best != null) held.set(best, [...(held.get(best) ?? []), k]);
  }
  for (const c of detected) {
    const own = held.get(c.n);
    if (!own) out.set(c.n, `C${c.n}`);
    else {
      const n = own.length === 1 ? `T${own[0].n}` : `T${own[0].n}-${own[own.length - 1].n}`;
      const names = full ? [...new Set(own.map((k) => k.name).filter(Boolean))].join(" / ") : "";
      out.set(c.n, names ? `${names} (${n})` : n);
    }
  }
  return out;
}

/** Tracé du tour d'après le GPS : un point tous les 20 m, x vers l'est, y vers le nord (m). */
export function gpsOutline(lat: readonly number[], lon: readonly number[], dist: readonly number[]): { pts: Pt[]; dists: number[] } {
  const pts: Pt[] = [];
  const dists: number[] = [];
  const n = Math.min(lat.length, lon.length, dist.length);
  if (!n) return { pts, dists };
  const kx = 111_320 * Math.cos((lat[0] * Math.PI) / 180);
  let next = STEP_M / 2;
  for (let i = 1; i < n; i++) {
    const a = dist[i - 1];
    const b = dist[i];
    while (b > a && next <= b) {
      if (next >= a) {
        const t = (next - a) / (b - a);
        const la = lat[i - 1] + t * (lat[i] - lat[i - 1]);
        const lo = lon[i - 1] + t * (lon[i] - lon[i - 1]);
        if (Number.isFinite(la) && Number.isFinite(lo)) {
          pts.push([(lo - lon[0]) * kx, (la - lat[0]) * 111_200]);
          dists.push(next);
        }
      }
      next += STEP_M;
    }
  }
  return { pts, dists };
}

/** Virages du circuit d'après le tour affiché (nom du tracé d'abord, puis du circuit). */
export function cornersFromLap(
  names: readonly (string | null | undefined)[],
  outline: { pts: Pt[]; dists: number[] },
  lapLen: number,
): NamedCorner[] {
  return circuitCorners(names, outline.pts, outline.dists, lapLen);
}
