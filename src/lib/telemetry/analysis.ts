/**
 * Analyse assistée d'un tour de télémétrie (#90 / #92).
 *
 * À partir des virages détectés (`detectCorners`) et — si une référence est
 * choisie — du delta de temps cumulé réaligné par distance, on calcule :
 *  - le **temps perdu/gagné par virage** (variation du delta sur le segment du virage) ;
 *  - l'**écart de vitesse à l'apex** vs référence ;
 *  - le **point le plus lent** du tour ;
 *  - les **focus zones** : les virages où l'on perd le plus de temps (#92).
 *
 * Tout est dérivé de NOS données (vitesse, distance, delta) — aucune valeur
 * inventée. Sans référence, seuls les indicateurs absolus sont renseignés.
 */

import type { Corner } from "./corners";
import { cornerTag, type CornerNamer } from "../ai/knowledge/corner-numbering";

export interface CornerAnalysis extends Corner {
  /** Distance (m) de l'apex. */
  apexDist: number;
  /** Vitesse mini de référence sur le segment du virage (km/h), si comparaison. */
  refMinSpeed: number | null;
  /** Écart de vitesse à l'apex vs référence (km/h ; négatif = plus lent). */
  speedDelta: number | null;
  /** Début du segment du virage : l'approche, un peu avant le freinage (`approachStart`). */
  segStart: number;
  /** Temps perdu/gagné sur le segment du virage vs réf. (s ; positif = perdu). */
  timeLost: number | null;
  /** Décomposition du temps perdu par phase (s, signés) ; `null` sans réf./canaux. */
  phaseLoss: { braking: number; mid: number; exit: number } | null;
  /** Rang dans les zones à travailler (1 = pire perte) ; `null` hors top. */
  focusRank: number | null;
}

export interface LapAnalysis {
  corners: CornerAnalysis[];
  /** Point le plus lent du tour. */
  slowest: { dist: number; speed: number; idx: number } | null;
  /** Temps total perdu dans les virages vs réf. (s, ≥ 0) ; `null` sans comparaison. */
  totalCornerLoss: number | null;
  /** Vrai si une référence est disponible (active les colonnes de comparaison). */
  hasRef: boolean;
}

/** Nombre de focus zones mises en avant par défaut. */
export const FOCUS_COUNT = 3;
/** Bornes du nombre de focus zones réglable (« Points faibles du tour »). */
export const FOCUS_COUNT_MIN = 1;
export const FOCUS_COUNT_MAX = 5;
/** Perte minimale (s) pour qu'un virage soit considéré comme focus zone (anti-bruit). */
export const FOCUS_MIN_LOSS = 0.03;

export interface AnalyzeLapOptions {
  /** Nombre de focus zones à classer (borné à 1–5 ; défaut `FOCUS_COUNT` = 3). */
  focusCount?: number;
}

/** Borne un nombre de focus zones demandé à [FOCUS_COUNT_MIN, FOCUS_COUNT_MAX]. */
export function clampFocusCount(v: number | null | undefined): number {
  if (v == null || !isFinite(v)) return FOCUS_COUNT;
  return Math.max(FOCUS_COUNT_MIN, Math.min(FOCUS_COUNT_MAX, Math.round(v)));
}

/** Ralentissement franc : 0,5 km/h par tranche de 10 m (une pente ou un plateau n'y suffit pas). */
const SLOWING_KMH = 0.5;
const SLOWING_M = 10;

/** Remonte le tour depuis `from` tant que cette trace ralentit vers le virage. */
function slowingSince(speed: number[], dist: number[], from: number, floor: number): number {
  let j = from;
  for (;;) {
    let k = j - 1;
    while (k > floor && dist[j] - dist[k] < SLOWING_M) k--;
    if (k < floor || !(speed[k] - speed[j] >= (SLOWING_KMH * (dist[j] - dist[k])) / SLOWING_M)) return j;
    if (k === j) return j;
    j = k;
  }
}

/**
 * Début de l'approche d'un virage : là où le pilote lève, ou là où la référence freine déjà, si
 * c'est avant son point de freinage. Un lever de pied, ou un freinage plus tardif que la
 * référence, comptait sinon en « sortie » du virage précédent. Jamais avant la corde précédente.
 */
function approachStart(brakeIdx: number, prevApex: number, speed: number[], refSpeed: number[], dist: number[]): number {
  const floor = Math.min(brakeIdx, prevApex + 1);
  return Math.min(slowingSince(speed, dist, brakeIdx, floor), slowingSince(refSpeed, dist, brakeIdx, floor));
}

export function analyzeLap(
  corners: Corner[],
  rawSpeed: number[],
  dist: number[],
  delta: number[] | null,
  refSpeed: number[] | null,
  brake?: number[] | null,
  throttle?: number[] | null,
  opts?: AnalyzeLapOptions,
): LapAnalysis {
  const focusCount = clampFocusCount(opts?.focusCount);
  const n = rawSpeed.length;
  const hasRef = !!delta && !!refSpeed && delta.length === n && refSpeed.length === n;

  // Point le plus lent du tour (mini de vitesse absolu).
  let slowest: LapAnalysis["slowest"] = null;
  for (let k = 0; k < n; k++) {
    if (!slowest || rawSpeed[k] < slowest.speed) {
      slowest = { dist: dist[k] ?? 0, speed: rawSpeed[k], idx: k };
    }
  }

  const starts = corners.map((c, i) =>
    hasRef && refSpeed ? approachStart(c.brakeIdx, i > 0 ? corners[i - 1].apexIdx : -1, rawSpeed, refSpeed, dist) : c.brakeIdx,
  );
  // De la ligne à la première approche : c'est encore la ligne droite du dernier virage. Ce
  // temps n'était compté nulle part.
  const lapStart = hasRef && delta && starts.length ? (delta[starts[0]] ?? 0) - (delta[0] ?? 0) : 0;

  const analyzed: CornerAnalysis[] = corners.map((c, i) => {
    // Segment du virage : de son approche à celle du virage suivant (ou fin du tour).
    const startIdx = starts[i];
    const isLast = i + 1 === corners.length;
    const endIdx = isLast ? n - 1 : starts[i + 1];
    const wrap = isLast ? lapStart : 0;

    let timeLost: number | null = null;
    let refMinSpeed: number | null = null;
    let speedDelta: number | null = null;
    if (hasRef && delta && refSpeed) {
      timeLost = (delta[endIdx] ?? 0) - (delta[startIdx] ?? 0) + wrap;
      let rmin = Infinity;
      for (let k = startIdx; k <= endIdx; k++) {
        if (refSpeed[k] < rmin) rmin = refSpeed[k];
      }
      refMinSpeed = isFinite(rmin) ? rmin : null;
      speedDelta = refMinSpeed != null ? c.minSpeed - refMinSpeed : null;
    }

    // Décomposition du temps perdu par phase : on lit le delta cumulé aligné aux
    // frontières freinage / milieu / sortie (fin du frein, 1re remise de gaz).
    let phaseLoss: CornerAnalysis["phaseLoss"] = null;
    if (hasRef && delta && brake && throttle) {
      const apex = c.apexIdx;
      let brakeEnd = startIdx;
      for (let k = startIdx; k <= apex && k < n; k++) if ((brake[k] ?? 0) > 5) brakeEnd = k;
      let thrStart = apex;
      for (let k = apex; k <= endIdx && k < n; k++) {
        if ((throttle[k] ?? 0) > 10) {
          thrStart = k;
          break;
        }
      }
      const at = (i: number) => delta[Math.max(startIdx, Math.min(endIdx, i))] ?? 0;
      brakeEnd = Math.max(startIdx, Math.min(brakeEnd, apex));
      thrStart = Math.max(brakeEnd, Math.min(thrStart, endIdx));
      phaseLoss = {
        braking: at(brakeEnd) - at(startIdx),
        mid: at(thrStart) - at(brakeEnd),
        exit: at(endIdx) - at(thrStart) + wrap,
      };
    }

    return {
      ...c,
      segStart: startIdx,
      apexDist: dist[c.apexIdx] ?? 0,
      refMinSpeed,
      speedDelta,
      timeLost,
      phaseLoss,
      focusRank: null,
    };
  });

  let totalCornerLoss: number | null = null;
  if (hasRef) {
    totalCornerLoss = analyzed.reduce((s, c) => s + Math.max(0, c.timeLost ?? 0), 0);
    // Focus zones : virages classés par perte de temps décroissante.
    [...analyzed]
      .filter((c) => (c.timeLost ?? 0) >= FOCUS_MIN_LOSS)
      .sort((a, b) => (b.timeLost ?? 0) - (a.timeLost ?? 0))
      .slice(0, focusCount)
      .forEach((c, idx) => {
        c.focusRank = idx + 1;
      });
  }

  return { corners: analyzed, slowest, totalCornerLoss, hasRef };
}

// ── Heatmap des pertes (P5.1) : couleur par virage selon le temps perdu ──────

/** Interpolation linéaire de deux composantes 0–255, arrondie. */
function lerp8(a: number, b: number, u: number): number {
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, u)));
}

/** Perte (s) au-delà de laquelle un virage est « rouge » (plafond de l'échelle). */
const LOSS_FULL_S = 0.25;

/**
 * Couleur heatmap d'une perte de temps par virage (s) :
 *  - `null` / pas de réf. → gris neutre ;
 *  - ≤ 0 (à niveau ou gagné) → vert ;
 *  - 0 → 0,25 s → dégradé vert → jaune → rouge.
 * Aligné sur la palette accél./frein/coast de la carte (mêmes verts/rouges).
 */
export function lossColor(loss: number | null): string {
  if (loss == null) return "#94a3b8";
  if (loss <= 0) return "#22c55e";
  const t = Math.min(1, loss / LOSS_FULL_S);
  // Étapes : vert (34,197,94) → jaune (234,179,8) → rouge (239,68,68).
  const [r, g, b] =
    t < 0.5
      ? [lerp8(34, 234, t / 0.5), lerp8(197, 179, t / 0.5), lerp8(94, 8, t / 0.5)]
      : [lerp8(234, 239, (t - 0.5) / 0.5), lerp8(179, 68, (t - 0.5) / 0.5), lerp8(8, 68, (t - 0.5) / 0.5)];
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * Couleur de heatmap par **index de trace** (longueur `n`), colorée par virage
 * selon `timeLost` (de l'approche du virage à celle du suivant, comme
 * `analyzeLap`). Les indices hors virage restent `null` (→ gris coast).
 * Renvoie `null` global si l'analyse n'a pas de référence (rien à colorer).
 */
export function lapLossHeatColors(a: LapAnalysis, n: number): (string | null)[] | null {
  if (!a.hasRef) return null;
  const out = new Array<string | null>(n).fill(null);
  const cs = a.corners;
  for (let i = 0; i < cs.length; i++) {
    const start = Math.max(0, cs[i].segStart);
    const end = i + 1 < cs.length ? cs[i + 1].segStart : n - 1;
    const col = lossColor(cs[i].timeLost);
    for (let k = start; k <= end && k < n; k++) out[k] = col;
  }
  return out;
}

/**
 * Résumé textuel (EN, compact) de la comparaison par virage pour le contexte du
 * Coach IA. Vide si pas de référence. Met en avant les zones à travailler.
 */
/** « — mostly braking (65%) » à partir de la décomposition par phase. */
function dominantPhase(pl: CornerAnalysis["phaseLoss"]): string {
  if (!pl) return "";
  // Part calculée sur les seules pertes : un gain dans une phase faisait dépasser 100 %
  // (« mostly braking (200%) », audit 2026-12-19 T-10).
  const total = Math.max(0, pl.braking) + Math.max(0, pl.mid) + Math.max(0, pl.exit);
  if (total <= 0.02) return "";
  const entries: [string, number][] = [
    ["braking", pl.braking],
    ["mid-corner", pl.mid],
    ["exit", pl.exit],
  ];
  const top = entries.sort((x, y) => y[1] - x[1])[0];
  if (top[1] <= 0) return "";
  return ` — mostly ${top[0]} (${Math.round((top[1] / total) * 100)}%)`;
}

export function summarizeLapAnalysis(a: LapAnalysis, namer?: CornerNamer | null): string {
  if (!a.hasRef || a.corners.length === 0) return "";
  const lines: string[] = [];
  lines.push("## Corner comparison vs reference lap (apex speed + time lost)");
  if (a.totalCornerLoss != null) {
    lines.push(`Total time lost in corners: ${a.totalCornerLoss >= 0 ? "+" : ""}${a.totalCornerLoss.toFixed(3)} s`);
  }
  const fmtDelta = (v: number | null) =>
    v == null ? "" : ` (${v >= 0 ? "+" : ""}${v.toFixed(0)} km/h vs ref)`;
  const fmtLost = (v: number | null) =>
    v == null ? "" : `, ${v >= 0 ? "+" : ""}${v.toFixed(2)} s`;
  // Zones à travailler en tête.
  const focus = a.corners
    .filter((c) => c.focusRank != null)
    .sort((x, y) => (x.focusRank ?? 0) - (y.focusRank ?? 0));
  if (focus.length > 0) {
    lines.push("Focus zones (most time lost):");
    for (const c of focus) {
      lines.push(
        `  ${cornerTag(c.n, c.apexDist, namer)}: apex ${c.minSpeed.toFixed(0)} km/h${fmtDelta(c.speedDelta)}${fmtLost(c.timeLost)}${dominantPhase(c.phaseLoss)}`,
      );
    }
  }
  // Tous les virages (vue compacte).
  lines.push("All corners:");
  for (const c of a.corners) {
    lines.push(`  ${cornerTag(c.n, c.apexDist, namer)} (apex at ${(c.apexDist / 1000).toFixed(2)} km): ${c.minSpeed.toFixed(0)} km/h${fmtDelta(c.speedDelta)}${fmtLost(c.timeLost)}`);
  }
  if (a.slowest) {
    lines.push(`Slowest point: ${a.slowest.speed.toFixed(0)} km/h @ ${(a.slowest.dist / 1000).toFixed(2)} km`);
  }
  return lines.join("\n");
}
