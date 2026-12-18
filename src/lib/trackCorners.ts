/**
 * Virages d'un tracé détectés par la géométrie (module pur), et rapprochement
 * avec la numérotation officielle (`src/data/cornerNames.ts`).
 *
 * Détection : cap de la route mesuré sur ±40 m ; un virage = zone où la route
 * tourne (rayon < 250 m) et cumule au moins 10° ; zones de même sens à moins de
 * 40 m fusionnées ; repère = point de courbure maximale. Sert au repli « ordre du
 * tour » des circuits sans fiche.
 *
 * Numéros officiels : posés à la **position** de la fiche (`at`), après contrôle du
 * sens du virage sur le tracé réel (D-94). Compter les virages détectés ne prouvait
 * rien. Si le tracé ne colle pas, aucun numéro (règle du projet : jamais de donnée
 * qui ne colle pas au tracé).
 */

import type { Pt } from "@/lib/trackMapGeom";
import { CORNER_TABLE, type CornerTable } from "@/data/cornerNames";

export interface DetectedCorner {
  /** Distance-tour du point le plus serré (m). */
  dist: number;
  /** Indice du point dans le tracé. */
  idx: number;
  /** +1 = gauche, −1 = droite (repère du monde). */
  dir: number;
}

/** Rayon max (m) d'un virage ; au-delà c'est une courbe rapide ignorée. */
const MAX_RADIUS_M = 250;
const MIN_TURN_DEG = 10;
const MERGE_M = 40;

function heading(a: Pt, b: Pt): number {
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export interface DetectOpts {
  maxRadiusM?: number;
  minTurnDeg?: number;
  mergeM?: number;
}

/** Virages détectés sur un tracé fermé (points tous les ~20 m). */
export function detectTrackCorners(pts: Pt[], dists: number[], o: DetectOpts = {}): DetectedCorner[] {
  const maxRadius = o.maxRadiusM ?? MAX_RADIUS_M;
  const minTurnDeg = o.minTurnDeg ?? MIN_TURN_DEG;
  const mergeM = o.mergeM ?? MERGE_M;
  const n = pts.length;
  if (n < 30 || dists.length !== n) return [];
  const span = 2; // ±2 points ≈ ±40 m
  // Variation de cap par mètre, signée.
  const rate: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - span + n) % n];
    const b = pts[i];
    const c = pts[(i + span) % n];
    const dh = wrapAngle(heading(b, c) - heading(a, b));
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]);
    rate.push(len > 0 ? dh / (len / 2) : 0);
  }
  const minRate = 1 / maxRadius;
  // Zones contiguës où |rate| dépasse le seuil, même sens.
  const zones: { from: number; to: number; turn: number; peak: number; dir: number }[] = [];
  let cur: { from: number; to: number; turn: number; peak: number; dir: number } | null = null;
  for (let i = 0; i < n; i++) {
    const r = rate[i];
    const dir = Math.sign(r);
    if (Math.abs(r) >= minRate && (!cur || cur.dir === dir)) {
      if (!cur) cur = { from: i, to: i, turn: 0, peak: i, dir };
      cur.to = i;
      cur.turn += Math.abs(r) * 20;
      if (Math.abs(r) > Math.abs(rate[cur.peak])) cur.peak = i;
    } else {
      if (cur) zones.push(cur);
      cur = Math.abs(r) >= minRate ? { from: i, to: i, turn: Math.abs(r) * 20, peak: i, dir } : null;
    }
  }
  if (cur) zones.push(cur);
  // Fusion des zones proches de même sens (virage en deux temps).
  const merged: typeof zones = [];
  for (const z of zones) {
    const last = merged[merged.length - 1];
    if (last && last.dir === z.dir && dists[z.from] - dists[last.to] <= mergeM) {
      last.to = z.to;
      last.turn += z.turn;
      if (Math.abs(rate[z.peak]) > Math.abs(rate[last.peak])) last.peak = z.peak;
    } else merged.push({ ...z });
  }
  return merged
    .filter((z) => (z.turn * 180) / Math.PI >= minTurnDeg)
    .map((z) => ({ dist: dists[z.peak], idx: z.peak, dir: z.dir }));
}

const norm = (s: string) =>
  (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Fiche officielle du circuit, ou null. Plusieurs fiches peuvent reconnaître un
 * fragment du nom : on garde celle dont le fragment est le **plus long** (le plus
 * précis). Sans cela, « Autodromo Jose Carlo**s Pa**ce » (Interlagos) prenait la
 * fiche de Spa, dont le fragment « spa » est contenu dans le nom normalisé.
 */
export function cornerTableFor(track: string, table: CornerTable[] = CORNER_TABLE): CornerTable | null {
  const t = norm(track);
  if (!t) return null;
  let best: CornerTable | null = null;
  let bestLen = 0;
  for (const c of table) {
    if (c.exclude?.some((m) => t.includes(norm(m)))) continue;
    for (const m of c.match) {
      const f = norm(m);
      if (f && t.includes(f) && f.length > bestLen) {
        best = c;
        bestLen = f.length;
      }
    }
  }
  return best;
}

export interface CornerLabel {
  idx: number;
  n: string;
  name: string | null;
}

/** Écart de longueur toléré entre le tour et la fiche (variante du circuit au-delà). */
const LENGTH_TOLERANCE = 0.025;
/** Part des virages placés qui doivent tourner du bon côté. */
const MIN_AGREEMENT = 0.8;
const DEFAULT_SHIFT_M = 60;

/** Le tracé couvre-t-il tout le tour, sans grand trou (tracé en cours d'apprentissage) ? */
export function outlineComplete(dists: number[], lapLen: number): boolean {
  const n = dists.length;
  if (n < 30 || dists[0] > 100 || (lapLen > 0 && dists[n - 1] < lapLen - 100)) return false;
  for (let i = 1; i < n; i++) if (dists[i] - dists[i - 1] > 100) return false;
  return true;
}

/** Changement de cap (rad, + = gauche) sur ±40 m autour de chaque point. */
function turnAt(pts: Pt[], dists: number[]): number[] {
  const n = pts.length;
  const span = Math.max(1, Math.round(40 / ((dists[n - 1] - dists[0]) / (n - 1))));
  return pts.map((b, i) => wrapAngle(heading(b, pts[(i + span) % n]) - heading(pts[(i - span + n) % n], b)));
}

/**
 * Étiquettes officielles posées sur le tracé, dans l'ordre du tour. La fiche est
 * mise à l'échelle du tour puis calée (petit décalage de ligne de départ) là où les
 * sens collent le mieux. Vide si le tracé est incomplet, d'une autre longueur, ou
 * si moins de 80 % des virages tournent du bon côté : rien plutôt que faux.
 */
export function officialCornerLabels(
  track: string,
  pts: Pt[],
  dists: number[],
  table: CornerTable[] = CORNER_TABLE,
  lapLen = 0,
): CornerLabel[] {
  const fiche = cornerTableFor(track, table);
  if (!fiche || pts.length !== dists.length || !outlineComplete(dists, lapLen)) return [];
  const len = lapLen > 0 ? lapLen : dists[dists.length - 1] + 10;
  const scale = len / fiche.measuredM;
  if (Math.abs(scale - 1) > LENGTH_TOLERANCE) return [];
  const placed = fiche.corners.filter((c) => c.at != null && c.dir != null);
  if (!placed.length) return [];
  const turn = turnAt(pts, dists);
  const indexAt = (d: number) => {
    const x = ((d % len) + len) % len;
    let lo = 0;
    let hi = dists.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dists[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 && x - dists[lo - 1] < dists[lo] - x ? lo - 1 : lo;
  };
  const max = fiche.maxShiftM ?? DEFAULT_SHIFT_M;
  let best = 0;
  let bestScore = -Infinity;
  for (let shift = -max; shift <= max; shift += 10) {
    let score = -Math.abs(shift) * 1e-4;
    for (const c of placed) score += Math.max(-0.5, Math.min(0.5, turn[indexAt((c.at as number) * scale + shift)] * (c.dir as number)));
    if (score > bestScore) {
      bestScore = score;
      best = shift;
    }
  }
  const agree = placed.filter((c) => turn[indexAt((c.at as number) * scale + best)] * (c.dir as number) > 0.02).length;
  if (agree / placed.length < MIN_AGREEMENT) return [];
  return placed
    .map((c) => ({ idx: indexAt((c.at as number) * scale + best), n: c.n, name: c.name }))
    .sort((a, b) => a.idx - b.idx);
}
