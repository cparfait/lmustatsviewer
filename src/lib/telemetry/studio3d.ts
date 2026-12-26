/**
 * Calculs de la scène 3D du Studio (module pur, testé dans `maps.suite`) :
 * couleurs de la trajectoire selon le canal choisi, gain / perte face à la
 * référence le long du tour, vibreurs aux virages, caméras « TV » posées au
 * bord de la piste et point du tour le plus proche d'un clic.
 *
 * Repère : celui de `studioGeom` (mètres, x vers l'est, y vers le sud).
 */

import type { Pt } from "./studioGeom";

/** `lap` : une couleur par tour (la mienne, celle de la référence), sans lecture des pédales (D-111). */
export type LineMode = "lap" | "pedals" | "speed" | "gear" | "delta";
export const LINE_MODES: LineMode[] = ["lap", "pedals", "speed", "gear", "delta"];

/** Couleur de chaque tour (rose et cyan de l'app) : trajectoire, voiture, repères de freinage et étiquettes. */
export const LAP_COLORS = {
  dark: { me: "#ff5475", ref: "#00b4d8" },
  light: { me: "#e8436a", ref: "#0284a8" },
} as const;

/** Tours ajoutés à la comparaison (au-delà de la référence), deux au plus : orange et vert citron. */
export const EXTRA_COLORS = {
  dark: ["#ff9f2e", "#a3e635"],
  light: ["#c2600a", "#4d7c0f"],
} as const;
export const MAX_EXTRAS = 2;

export type Rgb = [number, number, number];

const hex = (h: string): Rgb => {
  const v = parseInt(h.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};
const mix = (a: Rgb, b: Rgb, u: number): Rgb => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

export const PEDAL = { throttle: hex("#22c55e"), brake: hex("#ef4444"), coast: hex("#94a3b8") };
// Le rouge est réservé au freinage, dans tous les modes : aucune
// rampe ne l'utilise, et les points freinés restent rouges par-dessus.
/** Rampe de vitesse : lent (bleu) → moyen (vert-jaune) → rapide (blanc). */
const SPEED_RAMP: Rgb[] = [hex("#3b82f6"), hex("#22d3ee"), hex("#a3e635"), hex("#facc15"), hex("#f8fafc")];
/** Un ton par rapport, du 1er au 8e. */
const GEAR_TONES: Rgb[] = ["#64748b", "#3b82f6", "#06b6d4", "#22c55e", "#a3e635", "#facc15", "#f8fafc", "#a78bfa"].map(hex);
const GAIN = hex("#22c55e");
const LOSS = hex("#f97316");
/** Frein au-delà duquel le point est rouge, quel que soit le mode. */
const BRAKE_ON = 5;
const EVEN = hex("#94a3b8");

/** Couleur sur une rampe pour `u` ∈ [0, 1]. */
export function ramp(stops: readonly Rgb[], u: number): Rgb {
  const c = Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0)) * (stops.length - 1);
  const k = Math.min(stops.length - 2, Math.floor(c));
  return mix(stops[k], stops[k + 1], c - k);
}

/**
 * Perte de temps par mètre face à la référence (s/m), lissée sur ±`halfM` m :
 * positive = je perds, négative = je gagne. `delta` = écart cumulé (s) à
 * chaque échantillon, `dist` = distance (m).
 */
export function deltaRate(delta: readonly number[], dist: readonly number[], halfM = 25): number[] {
  const n = Math.min(delta.length, dist.length);
  const out = new Array<number>(n).fill(0);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    while (lo < i && dist[i] - dist[lo] > halfM) lo++;
    if (hi < i) hi = i;
    while (hi < n - 1 && dist[hi + 1] - dist[i] <= halfM) hi++;
    const dd = dist[hi] - dist[lo];
    out[i] = dd > 1 ? (delta[hi] - delta[lo]) / dd : 0;
  }
  return out;
}

export interface LineInputs {
  throttle: readonly number[];
  brake: readonly number[];
  speed: readonly number[];
  gear: readonly number[];
  /** Écart cumulé face à la référence (s) ; absent → pas de mode « delta ». */
  delta?: readonly number[] | null;
  dist: readonly number[];
  /** Couleur de mon tour (mode « lap »). */
  lapColor?: string;
}

/**
 * Couleur de chaque point de la trajectoire selon le mode ; freinage toujours en rouge,
 * sauf en mode « lap » (une seule couleur : le freinage se lit sur la barre au sol).
 */
export function lineColors(mode: LineMode, inp: LineInputs, n: number): Rgb[] {
  if (mode === "lap") return new Array<Rgb>(n).fill(hex(inp.lapColor ?? LAP_COLORS.dark.me));
  const out = baseColors(mode, inp, n);
  for (let i = 0; i < n; i++) if ((inp.brake[i] ?? 0) > BRAKE_ON) out[i] = PEDAL.brake;
  return out;
}

function baseColors(mode: LineMode, inp: LineInputs, n: number): Rgb[] {
  const out: Rgb[] = new Array(n);
  if (mode === "speed") {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = inp.speed[i];
      if (Number.isFinite(v)) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    const span = hi > lo ? hi - lo : 1;
    for (let i = 0; i < n; i++) out[i] = ramp(SPEED_RAMP, ((inp.speed[i] ?? lo) - lo) / span);
    return out;
  }
  if (mode === "gear") {
    for (let i = 0; i < n; i++) {
      const g = Math.round(inp.gear[i] ?? 0);
      out[i] = GEAR_TONES[Math.min(GEAR_TONES.length - 1, Math.max(0, g - 1))] ?? EVEN;
    }
    return out;
  }
  if (mode === "delta" && inp.delta && inp.delta.length) {
    const rate = deltaRate(inp.delta, inp.dist);
    // 2 ms perdus par mètre (0,2 s sur 100 m) = couleur pleine ; perte en orange (rouge = frein).
    for (let i = 0; i < n; i++) {
      const r = rate[i] ?? 0;
      out[i] = mix(EVEN, r > 0 ? LOSS : GAIN, Math.min(1, Math.abs(r) / 0.002));
    }
    return out;
  }
  for (let i = 0; i < n; i++) {
    out[i] = (inp.throttle[i] ?? 0) > 5 ? PEDAL.throttle : PEDAL.coast;
  }
  return out;
}

export type P3 = [number, number, number];

/**
 * Ruban à plat posé le long de `points` (deux sommets par point : gauche puis droite,
 * à `width / 2` m de l'axe, à la même hauteur que lui). Un point répété garde la direction du précédent.
 * `closed` : le dernier point rejoint le premier.
 */
export function ribbonMesh(points: readonly P3[], width: number, closed = false): { position: Float32Array; index: number[] } {
  const n = points.length;
  const position = new Float32Array(n * 6);
  const index: number[] = [];
  if (n < 2) return { position, index };
  const at = (i: number) => points[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))];
  let nx = 0;
  let nz = 0;
  for (let i = 0; i < n; i++) {
    const a = at(i - 1);
    const b = at(i + 1);
    const tx = b[0] - a[0];
    const tz = b[2] - a[2];
    const len = Math.hypot(tx, tz);
    if (len > 1e-6) {
      nx = (tz / len) * (width / 2);
      nz = (-tx / len) * (width / 2);
    }
    const [x, y, z] = points[i];
    position.set([x + nx, y, z + nz, x - nx, y, z - nz], i * 6);
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = i * 2;
    const c = ((i + 1) % n) * 2;
    index.push(a, a + 1, c, a + 1, c + 1, c);
  }
  return { position, index };
}

/** Pédale à afficher à côté d'une voiture : le frein dès qu'il est appuyé, sinon l'accélérateur (%). */
export function pedalShown(throttle: number | undefined, brake: number | undefined): { pedal: "throttle" | "brake"; pct: number } {
  const pct = (v: number | undefined) => Math.round(Math.min(100, Math.max(0, v ?? 0)));
  return (brake ?? 0) > BRAKE_ON ? { pedal: "brake", pct: pct(brake) } : { pedal: "throttle", pct: pct(throttle) };
}

/** Index du point de `pts` le plus proche de (x, y). */
export function nearestPointIndex(pts: readonly Pt[], x: number, y: number): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

export interface KerbRun {
  /** Bord concerné. */
  side: "left" | "right";
  /** Sections du ruban couvertes, dans l'ordre (bouclage géré). */
  sections: number[];
}

/**
 * Vibreurs d'un virage : à la corde (bord le plus proche de la trajectoire à
 * l'apex, ±`apexM` m) et à l'extérieur de la sortie (`exitFromM` → `exitToM`
 * après l'apex). Approximatifs : le jeu ne donne pas leur emplacement.
 */
export function kerbRuns(
  left: readonly Pt[],
  right: readonly Pt[],
  apex: Pt,
  opts: { apexM?: number; exitFromM?: number; exitToM?: number } = {},
): KerbRun[] {
  const m = Math.min(left.length, right.length);
  if (m < 4) return [];
  const apexM = opts.apexM ?? 22;
  const exitFrom = opts.exitFromM ?? 25;
  const exitTo = opts.exitToM ?? 70;
  let k = 0;
  let bd = Infinity;
  for (let i = 0; i < m; i++) {
    const cx = (left[i].x + right[i].x) / 2 - apex.x;
    const cy = (left[i].y + right[i].y) / 2 - apex.y;
    const d = cx * cx + cy * cy;
    if (d < bd) {
      bd = d;
      k = i;
    }
  }
  const dl = Math.hypot(left[k].x - apex.x, left[k].y - apex.y);
  const dr = Math.hypot(right[k].x - apex.x, right[k].y - apex.y);
  const inside: "left" | "right" = dl <= dr ? "left" : "right";
  const outside: "left" | "right" = inside === "left" ? "right" : "left";
  const mid = (i: number): Pt => {
    const j = ((i % m) + m) % m;
    return { x: (left[j].x + right[j].x) / 2, y: (left[j].y + right[j].y) / 2 };
  };
  /** Sections entre `from` et `to` mètres de l'apex (négatif = avant). */
  const span = (from: number, to: number): number[] => {
    const out: number[] = [];
    // Recule jusqu'à `from`.
    let i = k;
    let s = 0;
    if (from < 0) {
      while (s < -from && k - i < m / 2) {
        const a = mid(i);
        const b = mid(i - 1);
        s += Math.hypot(a.x - b.x, a.y - b.y);
        i--;
      }
      s = -s;
    } else {
      while (s < from && i - k < m / 2) {
        const a = mid(i);
        const b = mid(i + 1);
        s += Math.hypot(a.x - b.x, a.y - b.y);
        i++;
      }
    }
    while (s <= to && out.length < m / 2) {
      out.push(((i % m) + m) % m);
      const a = mid(i);
      const b = mid(i + 1);
      s += Math.hypot(a.x - b.x, a.y - b.y);
      i++;
    }
    return out;
  };
  return [
    { side: inside, sections: span(-apexM, apexM) },
    { side: outside, sections: span(exitFrom, exitTo) },
  ].filter((r) => r.sections.length >= 2);
}

export interface TvStation {
  /** Distance du tour couverte en priorité (m). */
  at: number;
  /** Position de la caméra (m) et hauteur au-dessus de la piste (m). */
  x: number;
  y: number;
  height: number;
}

/**
 * Caméras « TV » le long du tour, une tous les `spacing` m, posées à
 * `offset` m du tracé, côté extérieur du virage (on voit la voiture venir et
 * repartir). `cum` = distance cumulée de `pts`.
 */
export function tvStations(pts: readonly Pt[], cum: readonly number[], spacing = 260, offset = 28): TvStation[] {
  const n = Math.min(pts.length, cum.length);
  if (n < 3) return [];
  const total = cum[n - 1];
  const out: TvStation[] = [];
  let k = 0;
  for (let s = spacing / 2; s < total; s += spacing) {
    while (k < n - 1 && cum[k] < s) k++;
    const a = pts[Math.max(0, k - 6)];
    const b = pts[k];
    const c = pts[Math.min(n - 1, k + 6)];
    const tx = c.x - a.x;
    const ty = c.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    // Normale à gauche du sens de marche ; le virage tourne du côté du produit vectoriel.
    let nx = ty / len;
    let ny = -tx / len;
    const turn = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    // Extérieur du virage : à l'opposé du centre de courbure.
    if (turn < 0) {
      nx = -nx;
      ny = -ny;
    }
    out.push({ at: s, x: b.x + nx * offset, y: b.y + ny * offset, height: 7 });
  }
  return out;
}

/**
 * Caméra TV active pour la distance `s` : celle dont la zone couvre la voiture,
 * prise un peu en avance (la voiture arrive vers la caméra, puis s'éloigne).
 */
export function activeStation(stations: readonly TvStation[], s: number, lead = 0.35): number {
  if (!stations.length) return -1;
  const spacing = stations.length > 1 ? stations[1].at - stations[0].at : 1;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < stations.length; i++) {
    const d = Math.abs(stations[i].at - spacing * lead - s);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Focale (degrés) qui garde une voiture de ~`subject` m à la même taille à `dist` m. */
export function tvFov(dist: number, subject = 14): number {
  const deg = (2 * Math.atan(subject / 2 / Math.max(1, dist)) * 180) / Math.PI;
  return Math.min(55, Math.max(6, deg));
}

/**
 * Hauteur du ruban de piste sous chaque point d'une trajectoire : sections les plus proches (`centers`,
 * hauteurs `sy`), interpolées par projection entre les deux plus proches. Recherche locale d'un point au suivant (la
 * trajectoire avance le long du ruban), complète au départ et quand la piste est perdue.
 * La voiture se pose ainsi sur le ruban lissé, jamais au-dessus ni dedans.
 */
export function groundHeights(pts: readonly Pt[], centers: readonly Pt[], sy: ArrayLike<number>): number[] {
  const m = Math.min(centers.length, sy.length);
  if (!m) return pts.map(() => 0);
  const d2 = (p: Pt, k: number) => (centers[k].x - p.x) ** 2 + (centers[k].y - p.y) ** 2;
  const scan = (p: Pt, lo: number, hi: number) => {
    let best = 0;
    let bd = Infinity;
    for (let kk = lo; kk <= hi; kk++) {
      const k = ((kk % m) + m) % m;
      const d = d2(p, k);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return { k: best, d: bd };
  };
  const out: number[] = [];
  let prev = -1;
  for (const p of pts) {
    let hit = prev < 0 ? scan(p, 0, m - 1) : scan(p, prev - 40, prev + 40);
    if (prev >= 0 && hit.d > 30 * 30) hit = scan(p, 0, m - 1);
    prev = hit.k;
    const a = (hit.k + 1) % m;
    const b = (hit.k - 1 + m) % m;
    const j = d2(p, a) < d2(p, b) ? a : b;
    // Projection sur le segment entre les deux sections : écart latéral sans effet sur la hauteur.
    const ax = centers[j].x - centers[hit.k].x;
    const ay = centers[j].y - centers[hit.k].y;
    const len2 = ax * ax + ay * ay;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - centers[hit.k].x) * ax + (p.y - centers[hit.k].y) * ay) / len2)) : 0;
    out.push(sy[hit.k] + (sy[j] - sy[hit.k]) * t);
  }
  return out;
}

/**
 * Hauteur exacte du ruban de piste sous chaque point : triangle qui le contient, parmi les
 * sections voisines de la plus proche. Hors piste → `fallback`. Sert aux lignes peintes, qui
 * passeraient sinon sous la piste dans un virage en pente.
 */
export function roadHeights(
  pts: readonly Pt[],
  left: readonly Pt[],
  right: readonly Pt[],
  sy: ArrayLike<number>,
  fallback: readonly number[],
): number[] {
  const m = Math.min(left.length, right.length, sy.length);
  if (m < 3) return fallback.slice();
  const inTri = (p: Pt, a: Pt, b: Pt, c: Pt, ya: number, yb: number, yc: number): number | null => {
    const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(det) < 1e-9) return null;
    const u = ((b.y - c.y) * (p.x - c.x) + (c.x - b.x) * (p.y - c.y)) / det;
    const v = ((c.y - a.y) * (p.x - c.x) + (a.x - c.x) * (p.y - c.y)) / det;
    return u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6 ? null : u * ya + v * yb + (1 - u - v) * yc;
  };
  const d2 = (p: Pt, k: number) => ((left[k].x + right[k].x) / 2 - p.x) ** 2 + ((left[k].y + right[k].y) / 2 - p.y) ** 2;
  let prev = -1;
  return pts.map((p, i) => {
    const scan = (lo: number, hi: number) => {
      let k = 0;
      let bd = Infinity;
      for (let q = lo; q <= hi; q++) {
        const j = ((q % m) + m) % m;
        const d = d2(p, j);
        if (d < bd) {
          bd = d;
          k = j;
        }
      }
      return { k, d: bd };
    };
    let hit = prev < 0 ? scan(0, m - 1) : scan(prev - 40, prev + 40);
    if (prev >= 0 && hit.d > 30 * 30) hit = scan(0, m - 1);
    prev = hit.k;
    // La plus haute des surfaces trouvées : à la corde d'une épingle, les sections se recouvrent.
    let y: number | null = null;
    for (let q = hit.k - 8; q <= hit.k + 8; q++) {
      const a = ((q % m) + m) % m;
      const b = (a + 1) % m;
      for (const h of [
        inTri(p, left[a], right[a], left[b], sy[a], sy[a], sy[b]),
        inTri(p, right[a], right[b], left[b], sy[a], sy[b], sy[b]),
      ])
        if (h != null && (y == null || h > y)) y = h;
    }
    return y ?? fallback[i] ?? 0;
  });
}

/** Index fractionnaire au mètre `s` d'une distance cumulée croissante. */
function indexAtDistance(cum: readonly number[], s: number): number {
  const n = cum.length;
  if (n < 2 || s <= cum[0]) return 0;
  if (s >= cum[n - 1]) return n - 1;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const span = cum[hi] - cum[lo];
  return lo + (span > 0 ? (s - cum[lo]) / span : 0);
}

/** Pente (rad, positive en montée) du sol `ys` au point fractionnaire `f`, mesurée sur ±`half` m. */
export function pitchAt(ys: readonly number[], cum: readonly number[], f: number, half = 2.5): number {
  const n = Math.min(ys.length, cum.length);
  if (n < 2) return 0;
  const at = (arr: readonly number[], x: number) => {
    const c = Math.min(Math.max(0, x), n - 1);
    const k = Math.floor(c);
    const b = arr[Math.min(n - 1, k + 1)];
    return arr[k] + (b - arr[k]) * (c - k);
  };
  const s = at(cum, f);
  const fa = indexAtDistance(cum.slice(0, n), s - half);
  const fb = indexAtDistance(cum.slice(0, n), s + half);
  const ds = at(cum, fb) - at(cum, fa);
  return ds > 0 ? Math.atan2(at(ys, fb) - at(ys, fa), ds) : 0;
}

export type CarKind = "hypercar" | "lmp2" | "lmp3" | "gt";

/**
 * Silhouette 3D d'une classe du jeu (modèles génériques `public/models/studio-car-*.glb`,
 * aucun modèle réel) : prototype Hypercar, LMP2, LMP3, ou GT fermée (LMGT3, GTE).
 * Classe inconnue → Hypercar.
 */
export function carKind(carClass: string | null | undefined): CarKind {
  const c = (carClass ?? "").toLowerCase().replace(/[\s_-]/g, "");
  if (c.includes("lmp3")) return "lmp3";
  if (c.includes("lmp2")) return "lmp2";
  if (c.includes("gt")) return "gt";
  return "hypercar";
}

/**
 * Voitures qui ont leur propre modèle (`public/models/studio-car-<clé>.glb`, D-79) : forme seule,
 * couleur unie, aucun logo. Le nom est comparé sans espaces ni ponctuation, en minuscules.
 */
const CAR_MODELS: { key: string; match: (n: string) => boolean }[] = [
  { key: "bmw-m4-gt3", match: (n) => n.includes("bmwm4") && n.includes("gt3") },
  { key: "chevrolet-camaro-nascar", match: (n) => n.includes("camaro") },
];

/** Modèle 3D d'une voiture : le sien s'il existe, sinon la silhouette de sa classe. */
export function carModel(carName: string | null | undefined, carClass: string | null | undefined): string {
  const n = (carName ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return CAR_MODELS.find((m) => m.match(n))?.key ?? carKind(carClass);
}

// ---------------------------------------------------------------------------
// Comportement de la voiture d'après la télémétrie (roues, suspensions, glisse).
// Ordre des roues dans les fichiers du jeu : avant gauche, avant droite, arrière gauche, arrière droite
// (vérifié sur un tour de Spa : compression côté extérieur au virage, avant au freinage).
// ---------------------------------------------------------------------------

/** Distance parcourue par chaque roue (m), cumulée : la roue s'arrête quand elle bloque, s'emballe quand elle patine. */
export function wheelTravel(time: readonly number[], wheelSpeed: readonly (readonly number[])[]): number[][] {
  return wheelSpeed.map((ws) => {
    const out = new Array<number>(time.length).fill(0);
    for (let i = 1; i < time.length; i++) {
      const dt = Math.max(0, time[i] - time[i - 1]);
      out[i] = out[i - 1] + (((ws[i] ?? 0) + (ws[i - 1] ?? 0)) / 2) * dt;
    }
    return out;
  });
}

/**
 * Glissement de chaque roue : vitesse de la roue / vitesse de la voiture − 1. Négatif = la roue freine plus
 * que la voiture n'avance (blocage), positif = elle patine. Nul sous 5 m/s (rapport sans valeur à l'arrêt).
 */
export function wheelSlipRatio(wheelSpeed: readonly (readonly number[])[], speedKmh: readonly number[]): number[][] {
  return wheelSpeed.map((ws) =>
    speedKmh.map((kmh, i) => {
      const v = kmh / 3.6;
      return v < 5 ? 0 : Math.max(-1, Math.min(1, (ws[i] ?? v) / v - 1));
    }),
  );
}

/** Médiane d'une liste (copie triée). */
function median(xs: readonly number[]): number {
  const s = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : 0;
}

export interface BodyMotion {
  /** Roulis (rad), positif quand le côté gauche s'enfonce. */
  roll: number[];
  /** Tangage (rad), positif quand l'avant plonge. */
  pitch: number[];
  /** Enfoncement moyen (m) par rapport à la position médiane du tour. */
  heave: number[];
}

/**
 * Mouvements de caisse tirés du débattement des quatre suspensions (compression positive), mesurés par
 * rapport à la position médiane de chaque roue sur le tour (le réglage statique est retiré).
 */
export function bodyMotion(susp: readonly (readonly number[])[], track = 1.6, wheelbase = 2.8): BodyMotion {
  const n = Math.min(...susp.map((s) => s.length));
  const empty = { roll: [], pitch: [], heave: [] };
  if (susp.length < 4 || !Number.isFinite(n) || n === 0) return empty;
  const base = susp.map((s) => median(s.slice(0, n)));
  const roll: number[] = [];
  const pitch: number[] = [];
  const heave: number[] = [];
  for (let i = 0; i < n; i++) {
    const [fl, fr, rl, rr] = susp.map((s, w) => (s[i] ?? base[w]) - base[w]);
    roll.push(Math.atan2((fl + rl - fr - rr) / 2, track));
    pitch.push(Math.atan2((fl + fr - rl - rr) / 2, wheelbase));
    heave.push((fl + fr + rl + rr) / 4);
  }
  return { roll, pitch, heave };
}

/**
 * Glisse de la caisse (rad), estimée : cap de la caisse − cap de la trajectoire.
 * Le jeu n'enregistre pas l'orientation de la voiture. Le cap de la caisse est donc reconstruit en intégrant
 * son lacet, lu sur l'écart de vitesse des roues arrière (non directrices) divisé par la voie, ou des roues
 * avant quand l'arrière patine ou bloque ; le cap de la
 * trajectoire vient du tracé (±`span` m). L'intégration dérive : biais moyen du lacet retiré, puis médiane
 * glissante de l'écart sur `windowS` s. Sens du lacet appris sur le tour ; si le lacet des roues ne suit pas
 * celui du tracé (corrélation < 0,6), rien n'est affiché. Nul sous 8 m/s, plein au-dessus de 15 m/s.
 * Positif = caisse tournée dans le sens des caps croissants (repère du tracé).
 */
export function bodySlip(
  pts: readonly Pt[],
  cum: readonly number[],
  time: readonly number[],
  wheelSpeed: readonly (readonly number[])[],
  speedKmh: readonly number[],
  opts: { track?: number; windowS?: number; span?: number } = {},
): number[] {
  const n = Math.min(pts.length, cum.length, time.length, speedKmh.length);
  const zero = new Array<number>(n).fill(0);
  if (n < 10 || wheelSpeed.length < 4) return zero;
  const track = opts.track ?? 1.6;
  const windowS = opts.windowS ?? 10;
  const span = opts.span ?? 8;
  // Cap du tracé, déroulé.
  const total = cum[n - 1];
  const at = (s: number) => {
    const f = indexAtDistance(cum.slice(0, n), Math.min(total, Math.max(0, s)));
    const k = Math.floor(f);
    const b = pts[Math.min(n - 1, k + 1)];
    return { x: pts[k].x + (b.x - pts[k].x) * (f - k), y: pts[k].y + (b.y - pts[k].y) * (f - k) };
  };
  const path: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = at(cum[i] - span);
    const b = at(cum[i] + span);
    let h = Math.atan2(b.y - a.y, b.x - a.x);
    if (i > 0) {
      while (h - path[i - 1] > Math.PI) h -= 2 * Math.PI;
      while (h - path[i - 1] < -Math.PI) h += 2 * Math.PI;
    }
    path.push(h);
  }
  // Lacet du tracé, et lacet de la caisse lu sur l'écart de vitesse d'un essieu : l'arrière, ou l'avant quand
  // une roue arrière patine ou bloque (son écart ne dit plus rien de la rotation), sinon `null`.
  const pathRate: number[] = [];
  for (let i = 0; i < n; i++) {
    const j0 = Math.max(0, i - 1);
    const j1 = Math.min(n - 1, i + 1);
    const dt = time[j1] - time[j0];
    pathRate.push(dt > 0 ? (path[j1] - path[j0]) / dt : 0);
  }
  const free = (k: number, i: number) => {
    const v = speedKmh[i] / 3.6;
    return v > 1 && Math.abs((wheelSpeed[k][i] ?? 0) / v - 1) < 0.08;
  };
  const axle: (number | null)[] = [];
  for (let i = 0; i < n; i++) {
    if (free(2, i) && free(3, i)) axle.push(((wheelSpeed[2][i] ?? 0) - (wheelSpeed[3][i] ?? 0)) / track);
    else if (free(0, i) && free(1, i)) axle.push(((wheelSpeed[0][i] ?? 0) - (wheelSpeed[1][i] ?? 0)) / track);
    else axle.push(null);
  }
  const rate = axle.map((r) => r ?? 0);
  const moving = speedKmh.slice(0, n).map((k, i) => k / 3.6 > 15 && axle[i] != null);
  let sxy = 0, sxx = 0, syy = 0, sx = 0, sy = 0, m = 0;
  for (let i = 0; i < n; i++) {
    if (!moving[i]) continue;
    sx += rate[i]; sy += pathRate[i]; sxy += rate[i] * pathRate[i]; sxx += rate[i] ** 2; syy += pathRate[i] ** 2; m += 1;
  }
  if (m < 10) return zero;
  const cov = sxy / m - (sx / m) * (sy / m);
  const corr = cov / Math.sqrt(Math.max(1e-12, (sxx / m - (sx / m) ** 2) * (syy / m - (sy / m) ** 2)));
  if (Math.abs(corr) < 0.6) return zero;
  const sign = corr > 0 ? 1 : -1;
  // Biais du lacet des roues (rayons des deux roues arrière jamais tout à fait égaux) : retiré d'abord.
  let bias = 0;
  for (let i = 0; i < n; i++) if (moving[i]) bias += sign * rate[i] - pathRate[i];
  bias /= m;
  // Cap de la caisse intégré, écart au tracé.
  const d: number[] = [0];
  let psi = path[0];
  for (let i = 1; i < n; i++) {
    // Aucun essieu fiable : la caisse garde son écart à la trajectoire.
    const r = axle[i] == null || axle[i - 1] == null ? pathRate[i] : (sign * (rate[i] + rate[i - 1])) / 2 - bias;
    psi += r * Math.max(0, time[i] - time[i - 1]);
    d.push(psi - path[i]);
  }
  // Dérive restante : médiane glissante sur `windowS` s (une glisse de quelques secondes ne la déplace pas),
  // calculée tous les ~0,25 s puis interpolée.
  const anchors: { t: number; v: number }[] = [];
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < n; i += Math.max(1, Math.round(n / Math.max(1, (time[n - 1] - time[0]) / 0.25)))) {
    while (lo < i && time[i] - time[lo] > windowS / 2) lo++;
    while (hi < n - 1 && time[hi + 1] - time[i] <= windowS / 2) hi++;
    anchors.push({ t: time[i], v: median(d.slice(lo, hi + 1)) });
  }
  const out: number[] = [];
  let a = 0;
  for (let i = 0; i < n; i++) {
    while (a < anchors.length - 2 && anchors[a + 1].t < time[i]) a++;
    const p0 = anchors[a];
    const p1 = anchors[Math.min(anchors.length - 1, a + 1)];
    const f = p1.t > p0.t ? Math.max(0, Math.min(1, (time[i] - p0.t) / (p1.t - p0.t))) : 0;
    const drift = p0.v + (p1.v - p0.v) * f;
    const v = speedKmh[i] / 3.6;
    const fade = v <= 8 ? 0 : v >= 15 ? 1 : (v - 8) / 7;
    out.push(Math.max(-1.2, Math.min(1.2, (d[i] - drift) * fade)));
  }
  return out;
}

/**
 * Mur vertical sous un bord de piste fermé, du bord jusqu'à `base` : le relief du circuit se lit
 * en vue d'ensemble. Sommets par paires (haut, bas) ; `top` (0 → 1) = hauteur du bord dans le
 * relief du tour, pour éclaircir les points hauts.
 */
export function wallMesh(edge: readonly P3[], base: number): { position: Float32Array; index: number[]; top: number[] } {
  const n = edge.length;
  const position = new Float32Array(n * 6);
  const index: number[] = [];
  let max = base;
  for (const p of edge) max = Math.max(max, p[1]);
  const span = Math.max(1, max - base);
  const top = edge.map((p) => Math.max(0, p[1] - base) / span);
  edge.forEach(([x, y, z], i) => {
    position.set([x, Math.max(y, base), z, x, base, z], i * 6);
    if (i + 1 < n) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  return { position, index, top };
}
