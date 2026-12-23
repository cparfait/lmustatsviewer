/**
 * Banc d'essai des virages (module pur) : note une méthode de détection sur de vrais tours.
 *
 * Vérité : positions des virages officiels (`cornerNames.ts`), calées sur le tracé du tour par
 * `officialCornerLabels` (même contrôle que l'app : longueur à 2,5 %, sens des virages). Un
 * circuit dont le tracé ne colle plus à la fiche (jeu mis à jour, variante) est écarté.
 *
 * Scores, par circuit puis au total :
 *  - `found` : part des virages officiels retrouvés à moins de `MATCH_M` d'un sommet détecté ;
 *  - `extra` : sommets détectés sans virage officiel, par tour ;
 *  - `stable` : part des tours qui ont le nombre de virages le plus fréquent du circuit.
 *
 * Entrées de virage (`entryAudit`) : une entrée placée avant le sommet du virage précédent
 * attribue au virage le temps perdu dans le précédent (Fuji, étude du 22/12). On compte ces
 * entrées et l'erreur de répartition du temps face à un découpage de contrôle.
 */
import type { Pt } from "@/lib/trackMapGeom";
import { officialCornerLabels } from "@/lib/trackCorners";

/** Tour du banc, tel que rangé dans `testkit/data/corner-bench` (valeurs entières compactes). */
export interface BenchLapRaw {
  id: string;
  car: string;
  source: string;
  length: number;
  lapTime: number;
  /** km/h × 10 */
  speed: number[];
  /** % */
  brake: number[];
  /** % */
  thr: number[];
  /** × 100, −100..100 */
  steer: number[];
  /** m × 10 */
  x: number[];
  z: number[];
  /** ms depuis la ligne */
  t: number[];
}

export interface BenchTrackRaw {
  track: string;
  step: number;
  laps: BenchLapRaw[];
}

/** Tour décodé : un point tous les `step` mètres. */
export interface BenchLap {
  id: string;
  car: string;
  length: number;
  dist: number[];
  speed: number[];
  brake: number[];
  throttle: number[];
  steer: number[];
  pts: Pt[];
  time: number[];
}

export function decodeLap(raw: BenchLapRaw, step: number): BenchLap {
  const n = raw.speed.length;
  return {
    id: raw.id,
    car: raw.car,
    length: raw.length,
    dist: Array.from({ length: n }, (_, i) => i * step),
    speed: raw.speed.map((v) => v / 10),
    brake: raw.brake.slice(),
    throttle: raw.thr.slice(),
    steer: raw.steer.map((v) => v / 100),
    pts: raw.x.map((x, i) => [x / 10, (raw.z[i] ?? 0) / 10] as Pt),
    time: raw.t.map((v) => v / 1000),
  };
}

/** Tracé du tour, un point tous les ~20 m (comme les tracés de l'app). */
export function lapOutline(lap: BenchLap, everyM = 20): { pts: Pt[]; dists: number[] } {
  const k = Math.max(1, Math.round(everyM / ((lap.dist[1] ?? everyM) - (lap.dist[0] ?? 0))));
  const pts: Pt[] = [];
  const dists: number[] = [];
  for (let i = 0; i < lap.pts.length; i += k) {
    pts.push(lap.pts[i]);
    dists.push(lap.dist[i]);
  }
  return { pts, dists };
}

/**
 * Sommets officiels (m) sur ce tour. Le jeu et l'app n'orientent pas forcément l'axe z de la même
 * façon : on essaie les deux, comme un tracé lu dans l'un ou l'autre sens. Vide = fiche absente ou
 * qui ne colle pas au tracé.
 */
export function officialApexes(track: string, lap: BenchLap): number[] {
  const o = lapOutline(lap);
  for (const flip of [1, -1]) {
    const pts = o.pts.map(([x, z]) => [x, z * flip] as Pt);
    const labels = officialCornerLabels(track, pts, o.dists, undefined, lap.length);
    if (labels.length) return labels.map((l) => o.dists[l.idx]);
  }
  return [];
}

/** Écart maximal sommet détecté ↔ sommet officiel (m). */
export const MATCH_M = 70;

/** Appariement un pour un, du plus proche au plus lointain. */
export function matchApexes(found: number[], truth: number[], tol = MATCH_M): { matched: number; extra: number } {
  const pairs: [number, number, number][] = [];
  found.forEach((f, i) => truth.forEach((t, j) => {
    const d = Math.abs(f - t);
    if (d <= tol) pairs.push([d, i, j]);
  }));
  pairs.sort((a, b) => a[0] - b[0]);
  const usedF = new Set<number>();
  const usedT = new Set<number>();
  for (const [, i, j] of pairs) {
    if (usedF.has(i) || usedT.has(j)) continue;
    usedF.add(i);
    usedT.add(j);
  }
  return { matched: usedT.size, extra: found.length - usedF.size };
}

/** Une méthode : les sommets (m) des virages d'un tour. */
export type ApexMethod = (lap: BenchLap) => number[];

export interface TrackScore {
  track: string;
  laps: number;
  official: number;
  found: number;
  extra: number;
  stable: number;
}

export interface BenchScore {
  tracks: TrackScore[];
  /** Moyennes pondérées par le nombre de tours. */
  found: number;
  extra: number;
  stable: number;
  laps: number;
}

export function scoreMethod(tracks: { track: string; laps: BenchLap[] }[], method: ApexMethod): BenchScore {
  const out: TrackScore[] = [];
  for (const { track, laps } of tracks) {
    let official = 0;
    let matched = 0;
    let extra = 0;
    let used = 0;
    const counts: number[] = [];
    for (const lap of laps) {
      const truth = officialApexes(track, lap);
      if (!truth.length) continue;
      const found = method(lap);
      const m = matchApexes(found, truth);
      official += truth.length;
      matched += m.matched;
      extra += m.extra;
      used++;
      counts.push(found.length);
    }
    if (!used) continue;
    const freq = new Map<number, number>();
    for (const c of counts) freq.set(c, (freq.get(c) ?? 0) + 1);
    const mode = Math.max(...freq.values());
    out.push({ track, laps: used, official: official / used, found: matched / official, extra: extra / used, stable: mode / used });
  }
  const laps = out.reduce((s, t) => s + t.laps, 0);
  const avg = (k: "found" | "extra" | "stable") => (laps ? out.reduce((s, t) => s + t[k] * t.laps, 0) / laps : 0);
  return { tracks: out, found: avg("found"), extra: avg("extra"), stable: avg("stable"), laps };
}

/** Temps (s) au point `d` du tour, interpolé. */
export function timeAt(lap: BenchLap, d: number): number {
  const step = (lap.dist[1] ?? 1) - (lap.dist[0] ?? 0);
  const x = Math.max(0, Math.min(lap.dist.length - 1, d / step));
  const i = Math.floor(x);
  const j = Math.min(lap.dist.length - 1, i + 1);
  return lap.time[i] + (lap.time[j] - lap.time[i]) * (x - i);
}

/** Virage découpé : début de zone (entrée ou freinage) et sommet, en mètres. */
export interface CutCorner {
  entry: number;
  apex: number;
}

/** Entrée de contrôle : le point le plus rapide entre le sommet précédent et ce sommet. */
export function controlEntries(lap: BenchLap, corners: CutCorner[]): number[] {
  const step = (lap.dist[1] ?? 1) - (lap.dist[0] ?? 0);
  return corners.map((c, i) => {
    const from = i > 0 ? corners[i - 1].apex : 0;
    let best = Math.round(from / step);
    for (let k = best; k <= Math.round(c.apex / step) && k < lap.speed.length; k++) if (lap.speed[k] > lap.speed[best]) best = k;
    // une entrée par freinage, plus tardive que le point le plus rapide, est juste : on la garde
    return Math.max(best * step, Math.min(c.entry, c.apex));
  });
}

/** Temps perdu (+) par zone [entrée i ; entrée i+1[, tour face à la référence. */
export function zoneLosses(lap: BenchLap, ref: BenchLap, starts: number[]): number[] {
  const len = Math.min(lap.dist[lap.dist.length - 1], ref.dist[ref.dist.length - 1]);
  return starts.map((s, i) => {
    const e = i + 1 < starts.length ? starts[i + 1] : len;
    return timeAt(lap, e) - timeAt(lap, s) - (timeAt(ref, e) - timeAt(ref, s));
  });
}

export interface EntryAudit {
  /** Virages comparés. */
  corners: number;
  /** Entrées placées avant le sommet du virage précédent. */
  beforePrevApex: number;
  /** Comparaisons (tour face à la référence) dont au moins un virage est faux de ≥ 0,10 s. */
  wrongComparisons: number;
  comparisons: number;
  /** Plus grosse erreur sur un virage (s). */
  worstS: number;
  /** Comparaisons dont le « pire virage » diffère de celui du contrôle. */
  wrongWorst: number;
}

/**
 * Découpe la référence (tour le plus rapide de chaque voiture) avec `cut`, applique ce découpage
 * aux autres tours de la même voiture, et compare la répartition des pertes au contrôle.
 */
export function entryAudit(tracks: { track: string; laps: BenchLap[] }[], cut: (lap: BenchLap) => CutCorner[]): EntryAudit {
  const a: EntryAudit = { corners: 0, beforePrevApex: 0, wrongComparisons: 0, comparisons: 0, worstS: 0, wrongWorst: 0 };
  for (const { laps } of tracks) {
    const byCar = new Map<string, BenchLap[]>();
    for (const l of laps) byCar.set(l.car, [...(byCar.get(l.car) ?? []), l]);
    for (const group of byCar.values()) {
      if (group.length < 2) continue;
      const ref = group.reduce((b, l) => (l.time[l.time.length - 1] < b.time[b.time.length - 1] ? l : b));
      const corners = cut(ref);
      if (corners.length < 2) continue;
      a.corners += corners.length;
      corners.forEach((c, i) => {
        if (i > 0 && c.entry < corners[i - 1].apex) a.beforePrevApex++;
      });
      const used = corners.map((c) => c.entry);
      const ctrl = controlEntries(ref, corners);
      for (const lap of group) {
        if (lap === ref) continue;
        const got = zoneLosses(lap, ref, used);
        const want = zoneLosses(lap, ref, ctrl);
        a.comparisons++;
        let bad = false;
        got.forEach((g, i) => {
          const err = Math.abs(g - want[i]);
          if (err >= 0.1) bad = true;
          a.worstS = Math.max(a.worstS, err);
        });
        if (bad) a.wrongComparisons++;
        const argmax = (v: number[]) => v.reduce((bi, x, i) => (x > v[bi] ? i : bi), 0);
        if (argmax(got) !== argmax(want)) a.wrongWorst++;
      }
    }
  }
  return a;
}
