/**
 * Géométrie des cartes de circuit (module pur, partagé page Live + overlay).
 *
 * Le tracé arrive en points indexés par la distance-tour (`track_dists`,
 * buckets de 20 m). Un tracé encore incomplet a des trous : on ne les relie
 * plus par une corde (fausse ligne droite à travers l'infield), on découpe en
 * tronçons. Les bornes de secteurs (`sector_dists`) découpent le tour en
 * S1 / S2 / S3 pour les repères et la coloration des secteurs sous jaune.
 */

export type Pt = [number, number];

/** Écart de distance (m) au-delà duquel deux buckets voisins ne sont pas reliés. */
export const GAP_M = 45;

/**
 * Tronçons continus d'indices `[début, fin]` (inclus). `closed` : le tracé
 * fait le tour complet (premier et dernier buckets jointifs par la ligne).
 * Un tronçon qui passe la ligne est rendu d'un seul tenant (fin → début).
 */
export function splitRuns(dists: number[], lapLen: number, gap = GAP_M): { runs: [number, number][]; closed: boolean } {
  const n = dists.length;
  if (n === 0) return { runs: [], closed: false };
  const runs: [number, number][] = [];
  let start = 0;
  for (let i = 1; i < n; i++) {
    if (dists[i] - dists[i - 1] > gap) {
      runs.push([start, i - 1]);
      start = i;
    }
  }
  runs.push([start, n - 1]);
  const wraps = lapLen > 0 && dists[0] + (lapLen - dists[n - 1]) <= gap;
  if (wraps && runs.length === 1) return { runs, closed: true };
  if (wraps && runs.length > 1) {
    // Le dernier tronçon se prolonge dans le premier : on les fusionne.
    const last = runs.pop()!;
    const first = runs.shift()!;
    runs.push([last[0], first[1] + n]); // indice > n = retour au début
  }
  return { runs, closed: false };
}

/** Indices d'un tronçon (gère le passage de la ligne : indices modulo n). */
export function runIndices(run: [number, number], n: number): number[] {
  const out: number[] = [];
  for (let i = run[0]; i <= run[1]; i++) out.push(i % n);
  return out;
}

/** Chemins SVG du tracé, tronçon par tronçon (fermé par Z si tour complet). */
export function trackPaths(pts: Pt[], dists: number[], lapLen: number, project: (p: Pt) => Pt): string[] {
  if (pts.length < 2 || dists.length !== pts.length) {
    // Sans distances (ancien format) : un seul polygone, comme avant.
    return pts.length >= 2 ? [pathOf(pts.map(project), true)] : [];
  }
  const { runs, closed } = splitRuns(dists, lapLen);
  return runs
    .map((r) => runIndices(r, pts.length))
    .filter((idx) => idx.length >= 2)
    .map((idx) => pathOf(idx.map((i) => project(pts[i])), closed));
}

export function pathOf(screen: Pt[], close: boolean): string {
  return screen.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ") + (close ? " Z" : "");
}

/** Saut (m, coordonnées du monde) au-delà duquel une polyligne ouverte est coupée. */
export const OPEN_GAP_M = 60;

/**
 * Chemin SVG d'une polyligne ouverte coupée à chaque saut > `gap` (un « M » par
 * tronçon). Relevé réel (Road Atlanta, 2026-10-16) : la voie des stands du jeu
 * arrive en deux tronçons séparés de 540 m, impossibles à recoller (bouts les
 * plus proches à 261 m) ; reliés, ils dessinaient une corde en travers du circuit.
 */
export function pathOfRuns(world: Pt[], project: (p: Pt) => Pt, gap = OPEN_GAP_M): string {
  return world
    .map((p, i) => {
      const q = world[i - 1];
      const jump = i === 0 || Math.hypot(p[0] - q[0], p[1] - q[1]) > gap;
      const [x, y] = project(p);
      return `${jump ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

/** Secteur (0 = S1, 1 = S2, 2 = S3) d'une distance-tour selon les bornes connues. */
export function sectorOf(d: number, bounds: number[]): 0 | 1 | 2 {
  if (bounds.length >= 1 && d < bounds[0]) return 0;
  if (bounds.length >= 2 && d < bounds[1]) return 1;
  return bounds.length >= 2 ? 2 : bounds.length === 1 ? 1 : 0;
}

/** Les distances d'un tracé sont-elles croissantes ? Retenu par tableau (une passe). */
const SORTED = new WeakMap<number[], boolean>();
function isAscending(dists: number[]): boolean {
  let known = SORTED.get(dists);
  if (known === undefined) {
    known = true;
    for (let i = 1; i < dists.length; i++) {
      if (dists[i] < dists[i - 1]) {
        known = false;
        break;
      }
    }
    SORTED.set(dists, known);
  }
  return known;
}

/**
 * Indice du point le plus proche d'une distance-tour (`-1` au-delà de `GAP_M`).
 * Recherche par dichotomie quand les distances sont croissantes — le cas d'un tracé
 * du jeu : la carte des incidents l'appelle jusqu'à 300 fois par trame, à 20 Hz.
 */
export function nearestIndex(dists: number[], d: number): number {
  if (dists.length > 8 && isAscending(dists)) {
    // Premier indice dont la distance est >= d ; le plus proche est lui ou son voisin.
    let lo = 0;
    let hi = dists.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dists[mid] < d) lo = mid + 1;
      else hi = mid;
    }
    let near = lo;
    if (lo === dists.length) near = lo - 1;
    // À égalité d'écart, le plus petit indice (comme le parcours linéaire).
    else if (lo > 0 && Math.abs(dists[lo - 1] - d) <= Math.abs(dists[lo] - d)) near = lo - 1;
    // Valeurs répétées : remonter au premier indice de même distance.
    while (near > 0 && dists[near - 1] === dists[near]) near--;
    return Math.abs(dists[near] - d) <= GAP_M ? near : -1;
  }
  let best = -1;
  let bestErr = Infinity;
  for (let i = 0; i < dists.length; i++) {
    const e = Math.abs(dists[i] - d);
    if (e < bestErr) {
      bestErr = e;
      best = i;
    }
  }
  return bestErr <= GAP_M ? best : -1;
}

/** Repère sur le tracé : ligne de départ (`start`) ou borne de secteur. */
export interface TrackTick {
  idx: number;
  label: string;
  start: boolean;
}

/** Ligne de départ (si le tracé commence bien à la ligne), puis bornes S2/S3 connues. */
export function trackTicks(dists: number[], bounds: number[]): TrackTick[] {
  const start = dists.length && dists[0] <= 30 ? [{ idx: 0, label: "S1", start: true }] : [];
  const sectors = bounds
    .map((b, i) => ({ idx: nearestIndex(dists, b), label: `S${i + 2}`, start: false }))
    .filter((tk) => tk.idx >= 0);
  return [...start, ...sectors];
}

/**
 * Barre en travers de la route au repère : centre écran et normale unitaire tournée
 * vers l'extérieur du circuit (`center` = centre de la carte).
 */
export function tickNormal(screen: (i: number) => Pt, n: number, idx: number, center: Pt): { at: Pt; normal: Pt } {
  const at = screen(idx);
  const [ax, ay] = screen(Math.max(idx - 2, 0));
  const [bx, by] = screen(Math.min(idx + 2, n - 1));
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let nx = -(by - ay) / len;
  let ny = (bx - ax) / len;
  if ((at[0] - center[0]) * nx + (at[1] - center[1]) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { at, normal: [nx, ny] };
}

/**
 * Points de chaque secteur (pour colorer un secteur sous drapeau jaune).
 * Exige les deux bornes (sinon les secteurs ne sont pas connus) et un tracé
 * complet ; renvoie trois listes de points dans l'ordre de course.
 */
export function sectorPolylines(pts: Pt[], dists: number[], bounds: number[]): [Pt[], Pt[], Pt[]] | null {
  if (bounds.length < 2 || pts.length !== dists.length || pts.length < 10) return null;
  const out: [Pt[], Pt[], Pt[]] = [[], [], []];
  for (let i = 0; i < pts.length; i++) out[sectorOf(dists[i], bounds)].push(pts[i]);
  // Raccord : chaque secteur se prolonge jusqu'au premier point du suivant.
  for (let s = 0; s < 3; s++) {
    const next = out[(s + 1) % 3][0];
    if (next) out[s].push(next);
  }
  return out;
}

/** Part du tour couverte par le tracé (0-1), d'après les buckets de 20 m. */
export function coverage(dists: number[], lapLen: number): number {
  if (!(lapLen > 0)) return 0;
  return Math.min(1, (dists.length * 20) / lapLen);
}

/** Le tracé est assez complet pour être figé (overlay) : ≥ 95 % et sans trou. */
export function mapComplete(dists: number[], lapLen: number): boolean {
  if (coverage(dists, lapLen) < 0.95) return false;
  return splitRuns(dists, lapLen).closed;
}

// ── Orientation commune des cartes (Live, overlay, régie, télémétrie) ─────────

/** `auto` : axe principal du tracé à l'horizontale ; `north` : repère brut (+z en haut). */
export type MapOrientation = "auto" | "north";

/** Angle (rad) de l'axe principal (analyse en composantes principales) d'un nuage. */
export function principalAngle(pts: Pt[]): number {
  if (pts.length < 2) return 0;
  let mx = 0;
  let my = 0;
  for (const [x, y] of pts) {
    mx += x;
    my += y;
  }
  mx /= pts.length;
  my /= pts.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of pts) {
    const dx = x - mx;
    const dy = y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  return 0.5 * Math.atan2(2 * sxy, sxx - syy);
}

export interface MapTransform {
  project: (p: Pt) => Pt;
  width: number;
  height: number;
}

/**
 * Projection monde (x, z) → écran, commune à toutes les cartes : axe vertical
 * inversé (+z en haut), échelle **identique sur les deux axes**, centrage.
 * `auto` tourne le tracé pour l'aligner à l'horizontale (plus large que haut),
 * ligne de départ (`shape[0]`) en bas ; `north` garde le repère brut.
 * `shape` fixe l'orientation (le tracé) ; `extent` doit tenir dans le cadre
 * (tracé + stands + voitures). Hauteur libre → déduite des proportions.
 */
export function fitTransform(
  shape: Pt[],
  extent: Pt[],
  o: { mode: MapOrientation; width: number; height?: number; pad?: number },
): MapTransform {
  const pad = o.pad ?? 0.06;
  // Repère « nord en haut » : x à droite, +z vers le haut de l'écran (comme
  // l'ancienne carte Live et l'overlay).
  const up = (p: Pt): Pt => [p[0], p[1]];
  let angle = 0;
  if (o.mode === "auto" && shape.length >= 8) {
    angle = -principalAngle(shape.map(up));
  }
  const rot = (a: number) => {
    const c = Math.cos(a);
    const sn = Math.sin(a);
    return (p: Pt): Pt => {
      const [x, y] = up(p);
      return [x * c - y * sn, x * sn + y * c];
    };
  };
  let r = rot(angle);
  if (o.mode === "auto" && shape.length >= 8) {
    // Deux orientations possibles (à 180°) : ligne de départ en bas de l'écran.
    const ys = shape.map((p) => -r(p)[1]);
    const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    if (-r(shape[0])[1] < mid) {
      angle += Math.PI;
      r = rot(angle);
    }
  }
  const pts = (extent.length ? extent : shape).map(r);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  const width = o.width;
  const height = o.height ?? Math.round(Math.min(1.2, Math.max(0.4, h / w)) * width);
  const k = Math.min((width * (1 - 2 * pad)) / w, (height * (1 - 2 * pad)) / h);
  const ox = (width - w * k) / 2;
  const oy = (height - h * k) / 2;
  return {
    width,
    height,
    // Écran : y vers le bas → on inverse le y « nord en haut ».
    project: (p: Pt) => {
      const [x, y] = r(p);
      return [ox + (x - x0) * k, oy + (y1 - y) * k];
    },
  };
}

/** Segments colorés (heatmap) : pour chaque point i, segment i → i+1 s'ils sont jointifs. */
export function heatSegments(dists: number[], lapLen: number, gap = GAP_M): [number, number][] {
  const out: [number, number][] = [];
  const n = dists.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const step = j === 0 ? dists[0] + lapLen - dists[i] : dists[j] - dists[i];
    if (j === 0 && !(lapLen > 0)) continue;
    if (step > 0 && step <= gap) out.push([i, j]);
  }
  return out;
}
