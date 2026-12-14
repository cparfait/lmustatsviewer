/**
 * Découpage des virages figé par circuit.
 *
 * `detectCorners` redétecte les virages à chaque tour : un virage pris en levée sur un
 * tour et freiné sur l'autre, ou un creux de vitesse en plus (trafic), décale toute la
 * numérotation, et « virage 7 » ne désigne plus le même endroit d'un tour à l'autre.
 *
 * Ici, le découpage est calculé UNE fois sur un tour de référence propre (tour valide,
 * complet), rangé par circuit (table `config` de l'app, clé `corner_ref:<circuit>`),
 * puis réappliqué à chaque tour : mêmes virages, mêmes numéros, toutes séances
 * confondues. Les positions sont gardées en fraction du tour (robuste à une longueur
 * mesurée qui varie de quelques mètres). Effaçable depuis l'écran Télémétrie.
 */

import type { Corner } from "./corners";

/** Version du format rangé : un changement d'algorithme l'incrémente (ancien = ignoré). */
export const CORNER_REF_VERSION = 1;
const KEY_PREFIX = "corner_ref:";

export interface CornerRefPoint {
  n: number;
  /** Point de freinage / entrée, en fraction du tour [0, 1]. */
  brake: number;
  /** Apex (vitesse minimale), en fraction du tour [0, 1]. */
  apex: number;
}

export interface CornerReference {
  v: number;
  /** Longueur du tour de référence (m). */
  length: number;
  corners: CornerRefPoint[];
  /** Tour et fichier d'origine (affichage). */
  lap?: number;
  source?: string;
  /** Date de création (ms). */
  at: number;
}

/** Clé de configuration d'un circuit (nom + tracé, normalisés). */
export function cornerRefKey(track: string, layout?: string | null): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const l = norm(layout ?? "");
  return `${KEY_PREFIX}${norm(track)}${l ? `|${l}` : ""}`;
}

/** Longueur couverte par un tour (m) : dernier point moins premier. */
function lapSpan(dist: number[]): number {
  return dist.length >= 2 ? (dist[dist.length - 1] ?? 0) - (dist[0] ?? 0) : 0;
}

/**
 * Tour utilisable comme référence : valide (pas annulé par le jeu), complet (distance
 * couverte ≥ 90 % de la longueur attendue, si connue) et au moins 3 virages détectés.
 * Renvoie la raison du refus, ou `null` si le tour convient.
 */
export function referenceRefusal(
  corners: Corner[],
  dist: number[],
  opts: { valid?: boolean | null; expectedLength?: number | null } = {},
): "invalid" | "incomplete" | "fewCorners" | null {
  if (opts.valid === false) return "invalid";
  const span = lapSpan(dist);
  if (!(span > 500)) return "incomplete";
  if (opts.expectedLength && opts.expectedLength > 0 && span < opts.expectedLength * 0.9) return "incomplete";
  if (corners.length < 3) return "fewCorners";
  return null;
}

/** Fige les virages détectés sur un tour en référence de circuit. */
export function buildCornerReference(
  corners: Corner[],
  dist: number[],
  meta: { lap?: number; source?: string; at?: number } = {},
): CornerReference | null {
  const d0 = dist[0] ?? 0;
  const length = lapSpan(dist);
  if (!(length > 0) || corners.length === 0) return null;
  const frac = (m: number) => Math.min(1, Math.max(0, (m - d0) / length));
  return {
    v: CORNER_REF_VERSION,
    length,
    corners: corners.map((c, i) => ({
      n: i + 1,
      brake: frac(c.brakeDist),
      apex: frac(c.apexDist ?? dist[c.apexIdx] ?? c.brakeDist),
    })),
    lap: meta.lap,
    source: meta.source,
    at: meta.at ?? Date.now(),
  };
}

/** Premier index dont la distance atteint `m` (recherche dichotomique, `dist` croissante). */
function indexAt(dist: number[], m: number): number {
  let lo = 0;
  let hi = dist.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((dist[mid] ?? 0) < m) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Réapplique une référence à un tour : chaque virage garde son numéro. L'apex est le
 * minimum de vitesse dans une fenêtre autour de l'apex de référence (bornée à mi-chemin
 * des virages voisins, ±120 m au plus) ; le point de freinage est le début de l'appui
 * frein (≥ 5 %) qui précède cet apex, sans remonter avant le virage précédent, sinon le
 * point de freinage de référence.
 *
 * @param brake pression de frein en POURCENTS (0-100), comme `detectCorners`.
 */
export function applyCornerReference(
  ref: CornerReference,
  speed: number[],
  brake: number[],
  dist: number[],
): Corner[] {
  const N = Math.min(speed.length, dist.length);
  if (N < 20 || ref.corners.length === 0) return [];
  const d0 = dist[0] ?? 0;
  // Longueur de CE tour (sinon celle de la référence) : les fractions s'y rapportent.
  const len = lapSpan(dist.slice(0, N)) > 0.5 * ref.length ? lapSpan(dist.slice(0, N)) : ref.length;
  const at = (f: number) => d0 + f * len;
  const MAX_WIN = 120;

  const out: Corner[] = [];
  ref.corners.forEach((c, i) => {
    const prev = ref.corners[i - 1];
    const next = ref.corners[i + 1];
    const apexM = at(c.apex);
    const lo = Math.max(at(c.apex) - MAX_WIN, prev ? (at(prev.apex) + apexM) / 2 : -Infinity);
    const hi = Math.min(at(c.apex) + MAX_WIN, next ? (apexM + at(next.apex)) / 2 : Infinity);
    const a = indexAt(dist, lo);
    const b = Math.min(N - 1, indexAt(dist, hi));
    if (b <= a) return;
    let apex = a;
    for (let k = a; k <= b; k++) if ((speed[k] ?? Infinity) < (speed[apex] ?? Infinity)) apex = k;

    // Point de freinage : début de l'appui qui précède l'apex, sans passer le virage précédent.
    const floor = prev ? indexAt(dist, at(prev.apex)) : 0;
    const refBrake = Math.min(apex, indexAt(dist, at(c.brake)));
    let k = apex;
    while (k > floor && (brake[k] ?? 0) < 5 && (dist[apex] ?? 0) - (dist[k] ?? 0) < MAX_WIN * 2) k--;
    let bp = refBrake;
    if ((brake[k] ?? 0) >= 5) {
      while (k > floor && (brake[k] ?? 0) >= 5) k--;
      bp = k + 1;
    }
    out.push({
      n: c.n,
      brakeIdx: bp,
      brakeDist: dist[bp] ?? 0,
      apexIdx: apex,
      apexDist: dist[apex],
      minSpeed: speed[apex] ?? 0,
    });
  });
  return out;
}

/** Lit la référence rangée (JSON), `null` si absente, illisible ou d'une autre version. */
export function parseCornerReference(raw: string | null | undefined): CornerReference | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as CornerReference;
    if (v?.v !== CORNER_REF_VERSION || !Array.isArray(v.corners) || !(v.length > 0)) return null;
    const ok = v.corners.every((c) => Number.isFinite(c.n) && c.brake >= 0 && c.brake <= 1 && c.apex >= 0 && c.apex <= 1);
    return ok ? v : null;
  } catch {
    return null;
  }
}
