/**
 * Géométrie de la vue Studio (module pur) : projection GPS en mètres, cap de la
 * voiture pour la caméra de poursuite, tour de référence « au même instant »
 * (fantôme) et écart en mètres entre les deux tours.
 *
 * Projection équirectangulaire locale (circuit petit → distorsion négligeable),
 * en **mètres**, nord en haut (y vers le bas en SVG) : la caméra se règle en
 * mètres visibles, indépendamment de la taille du circuit.
 */

export interface Pt {
  x: number;
  y: number;
}

// Même constante que la carte, les virages et la surface de piste (trackSurface.ts) : avec
// 110 540 ici, le Studio 3D aplatissait le tracé de 0,7 % par rapport aux autres écrans
// (audit 2026-12-19, T-15). 111 320 est aussi plus près de la valeur réelle aux latitudes
// des circuits (≈ 110 900 à 111 250 m par degré).
const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = 111_320;

export interface Projection {
  lat0: number;
  lon0: number;
  cosLat: number;
}

export function makeProjection(lat: readonly number[], lon: readonly number[]): Projection | null {
  const n = Math.min(lat.length, lon.length);
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(lat[i]) && Number.isFinite(lon[i]) && (lat[i] !== 0 || lon[i] !== 0)) {
      return { lat0: lat[i], lon0: lon[i], cosLat: Math.cos((lat[i] * Math.PI) / 180) };
    }
  }
  return null;
}

/** Points en mètres (x vers l'est, y vers le sud). Point invalide → répète le précédent. */
export function projectPoints(p: Projection, lat: readonly number[], lon: readonly number[]): Pt[] {
  const n = Math.min(lat.length, lon.length);
  const out: Pt[] = new Array(n);
  let prev: Pt = { x: 0, y: 0 };
  for (let i = 0; i < n; i++) {
    const la = lat[i];
    const lo = lon[i];
    if (Number.isFinite(la) && Number.isFinite(lo) && (la !== 0 || lo !== 0)) {
      prev = { x: (lo - p.lon0) * p.cosLat * M_PER_DEG_LON, y: -(la - p.lat0) * M_PER_DEG_LAT };
    }
    out[i] = prev;
  }
  return out;
}

/** Boîte englobante (m). */
export function bounds(pts: readonly Pt[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Cap au point `i` (radians, repère SVG : 0 = vers l'est, π/2 = vers le sud),
 * moyenné sur ±`span` points pour une caméra qui ne tremble pas.
 */
export function headingAt(pts: readonly Pt[], i: number, span = 12): number {
  const n = pts.length;
  if (n < 2) return 0;
  const a = pts[Math.max(0, i - span)];
  const b = pts[Math.min(n - 1, i + span)];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx === 0 && dy === 0 ? 0 : Math.atan2(dy, dx);
}

/** Distance cumulée (m) le long des points. */
export function cumulative(pts: readonly Pt[]): number[] {
  const out = new Array<number>(pts.length);
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    out[i] = s;
  }
  return out;
}

/** Point interpolé à l'index fractionnaire `f` (lecture fluide entre deux échantillons). */
export function pointAt(pts: readonly Pt[], f: number): Pt {
  const n = pts.length;
  if (!n) return { x: 0, y: 0 };
  const c = Math.min(Math.max(0, f), n - 1);
  const k = Math.floor(c);
  const a = pts[k];
  const b = pts[Math.min(n - 1, k + 1)];
  const u = c - k;
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

/** Point à la distance cumulée `s` (m). */
export function pointAtDist(pts: readonly Pt[], cum: readonly number[], s: number): Pt {
  const k = indexAtOrAfter(cum, s);
  if (k === 0) return pts[0];
  const d0 = cum[k - 1];
  const d1 = cum[k];
  const u = d1 > d0 ? (s - d0) / (d1 - d0) : 0;
  return { x: pts[k - 1].x + (pts[k].x - pts[k - 1].x) * u, y: pts[k - 1].y + (pts[k].y - pts[k - 1].y) * u };
}

/**
 * Cap stable pour la caméra : direction entre le point `span` m derrière et
 * `span` m devant (insensible au bruit GPS d'un échantillon à l'autre).
 */
export function headingAtDist(pts: readonly Pt[], cum: readonly number[], f: number, span = 20): number {
  if (pts.length < 2) return 0;
  const c = Math.min(Math.max(0, f), pts.length - 1);
  const k = Math.floor(c);
  const s = cum[k] + (cum[Math.min(pts.length - 1, k + 1)] - cum[k]) * (c - k);
  const total = cum[cum.length - 1];
  const a = pointAtDist(pts, cum, Math.max(0, s - span));
  const b = pointAtDist(pts, cum, Math.min(total, s + span));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx === 0 && dy === 0 ? 0 : Math.atan2(dy, dx);
}

/** Rapproche l'angle `cur` de `target` d'une fraction `k` (chemin le plus court). */
export function smoothAngle(cur: number, target: number, k: number): number {
  let d = target - cur;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  // Grand saut (clic ailleurs sur le tour) : pas de lente rotation, on cale.
  if (Math.abs(d) > Math.PI / 2) return target;
  return cur + d * k;
}

/** Rotation (degrés) qui place le cap `h` vers le haut de l'écran. */
export function chaseRotationDeg(h: number): number {
  return -90 - (h * 180) / Math.PI;
}

/** Plus petit index `k` tel que `arr[k] >= v` (tableau croissant), borné. */
export function indexAtOrAfter(arr: readonly number[], v: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  if (hi < 0) return 0;
  if (v <= arr[0]) return 0;
  if (v >= arr[hi]) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Valeur interpolée de `ys` à l'abscisse `x` (`xs` croissant). */
export function interpAt(xs: readonly number[], ys: readonly number[], x: number): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n === 0) return null;
  const k = indexAtOrAfter(xs, x);
  if (k === 0 || xs[k] === x) return ys[k] ?? null;
  const x0 = xs[k - 1];
  const x1 = xs[k];
  const f = x1 > x0 ? (x - x0) / (x1 - x0) : 0;
  return ys[k - 1] + (ys[k] - ys[k - 1]) * f;
}

/**
 * Écart en mètres au même instant de tour : distance parcourue par la référence
 * moins la mienne. Positif = la référence est devant (je suis derrière).
 * Les deux horloges partent du début de leur tour.
 */
export function distanceGapAt(
  curTime: number,
  curDist: number,
  curT0: number,
  curD0: number,
  refTime: readonly number[],
  refDist: readonly number[],
): number | null {
  if (refTime.length < 2 || refDist.length < 2) return null;
  const tRef = refTime[0] + (curTime - curT0);
  const d = interpAt(refTime, refDist, tRef);
  return d == null ? null : d - refDist[0] - (curDist - curD0);
}

/** Courses de même état (frein / accélérateur / roue libre) pour colorer la trajectoire. */
export type PedalState = "brake" | "throttle" | "coast";
export function pedalRuns(
  throttle: readonly number[],
  brake: readonly number[],
  n: number,
): { state: PedalState; from: number; to: number }[] {
  const out: { state: PedalState; from: number; to: number }[] = [];
  const st = (i: number): PedalState => ((brake[i] ?? 0) > 5 ? "brake" : (throttle[i] ?? 0) > 5 ? "throttle" : "coast");
  let cur: { state: PedalState; from: number; to: number } | null = null;
  for (let i = 0; i < n; i++) {
    const s = st(i);
    if (!cur || cur.state !== s) {
      if (cur) cur.to = i; // le segment suivant part du point de transition
      cur = { state: s, from: i, to: i };
      out.push(cur);
    } else {
      cur.to = i;
    }
  }
  return out;
}

/**
 * Tracé lissé pour la vue 3D : le GPS enregistré est arrondi et répété sur plusieurs
 * échantillons, ce qui dessine des marches d'escalier vu de près. Les répétitions sont
 * remplacées par une interpolation jusqu'au point suivant, puis deux passes de moyenne
 * glissante (±`half` points) ; les extrémités restent en place.
 */
export function smoothTrack(pts: readonly Pt[], half = 3): Pt[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const out: Pt[] = pts.map((p) => ({ x: p.x, y: p.y }));
  let i = 0;
  while (i < n - 1) {
    let j = i + 1;
    while (j < n && out[j].x === out[i].x && out[j].y === out[i].y) j++;
    if (j < n && j - i > 1) {
      for (let k = i + 1; k < j; k++) {
        const f = (k - i) / (j - i);
        out[k] = { x: out[i].x + (out[j].x - out[i].x) * f, y: out[i].y + (out[j].y - out[i].y) * f };
      }
    }
    i = j;
  }
  let cur = out;
  for (let pass = 0; pass < 2; pass++) {
    const next: Pt[] = new Array(n);
    for (let k = 0; k < n; k++) {
      const h = Math.min(half, k, n - 1 - k);
      let sx = 0;
      let sy = 0;
      for (let d = -h; d <= h; d++) {
        sx += cur[k + d].x;
        sy += cur[k + d].y;
      }
      next[k] = { x: sx / (2 * h + 1), y: sy / (2 * h + 1) };
    }
    cur = next;
  }
  return cur;
}

/** Valeurs `rv` (mesurées aux distances `rd`) relues aux distances `target` : deux tours alignés mètre par mètre. */
export function resampleByDist(target: readonly number[], rd: readonly number[], rv: readonly number[]): number[] {
  const out = new Array<number>(target.length);
  let j = 0;
  for (let k = 0; k < target.length; k++) {
    const d = target[k];
    while (j < rd.length - 1 && rd[j + 1] < d) j++;
    const d0 = rd[j];
    const d1 = rd[j + 1] ?? d0;
    const v0 = rv[j];
    const v1 = rv[j + 1] ?? v0;
    out[k] = v0 + (v1 - v0) * (d1 > d0 ? (d - d0) / (d1 - d0) : 0);
  }
  return out;
}
