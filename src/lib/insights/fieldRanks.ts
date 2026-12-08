/**
 * Le pilote face au plateau, virage par virage (module pur).
 *
 * Pour CHAQUE voiture, la vitesse est déduite de sa distance-tour (scoring ~5 Hz : un
 * point tous les 15 m environ à 270 km/h). Pour chaque virage (repère = sommet), on
 * mesure sur une fenêtre [sommet − `BEFORE_M`, sommet + `AFTER_M`] :
 *  - le temps passé dans la fenêtre (interpolé aux bornes) ;
 *  - la vitesse mini ;
 *  - le point de freinage : où la vitesse a commencé à baisser avant la vitesse mini
 *    (distance avant le sommet ; plus petite = freinage plus tardif) ;
 *  - si le jeu donne les pédales des adversaires (`brake` dans le classement), le
 *    point où le frein dépasse `BRAKE_ON`, plus précis.
 * Médiane des `KEEP` derniers passages de chaque voiture. Le pilote est classé dans sa
 * classe sur le temps de fenêtre, et comparé aux `TOP` plus rapides de la classe.
 */

import type { LiveStanding } from "@/lib/api";

export const BEFORE_M = 300;
export const AFTER_M = 100;
export const KEEP = 3;
export const TOP = 3;
export const MIN_CARS = 4;
export const BRAKE_ON = 0.2;
/** Une baisse de vitesse plus petite n'est pas un freinage (km/h). */
export const BRAKE_DROP_KMH = 8;
/** Saut de distance au-delà duquel la mesure est discontinue (m). */
const MAX_STEP_M = 300;

export interface CornerPass {
  time: number;
  vmin: number;
  /** Freinage, en m avant le sommet (vitesse), null si pas de freinage net. */
  brakeM: number | null;
  /** Freinage, en m avant le sommet (pédale), null si inconnu. */
  pedalM: number | null;
}

export interface CornerRank {
  corner: number;
  apex: number;
  rank: number;
  of: number;
  /** Temps perdu sur la médiane des plus rapides (s, > 0 = perdu). */
  lossS: number;
  /** Vitesse mini du pilote − celle des plus rapides (km/h). */
  vminDelta: number;
  /** Les plus rapides freinent plus tard de tant de mètres (> 0), plus tôt (< 0). */
  brakeLaterM: number | null;
  /** Mesure faite sur les pédales des adversaires (sinon : sur la vitesse). */
  fromPedals: boolean;
}

interface Pt {
  d: number; // distance déroulée (m)
  t: number;
  brake: number | null;
}

interface CarState {
  cls: string;
  pts: Pt[];
  lastRaw: number;
  lap: number;
  passes: Map<number, CornerPass[]>;
  done: Set<string>;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function interpT(pts: Pt[], d: number): number | null {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.d <= d && b.d >= d && b.d > a.d) return a.t + ((d - a.d) / (b.d - a.d)) * (b.t - a.t);
  }
  return null;
}

/** Un passage dans la fenêtre [a, b] (distances déroulées), sommet en `apex`. */
export function measurePass(pts: Pt[], a: number, apex: number, b: number): CornerPass | null {
  const ta = interpT(pts, a);
  const tb = interpT(pts, b);
  if (ta == null || tb == null || tb <= ta) return null;
  const inWin = pts.filter((p) => p.d >= a - 20 && p.d <= b + 20);
  const sp: { d: number; v: number; brake: number | null }[] = [];
  for (let i = 1; i < inWin.length; i++) {
    const p = inWin[i - 1];
    const q = inWin[i];
    const dt = q.t - p.t;
    if (dt <= 0) continue;
    sp.push({ d: (p.d + q.d) / 2, v: ((q.d - p.d) / dt) * 3.6, brake: q.brake });
  }
  if (sp.length < 3) return null;
  let iMin = 0;
  for (let i = 1; i < sp.length; i++) if (sp[i].v < sp[iMin].v) iMin = i;
  // Début du freinage : dernier point, avant la vitesse mini, encore à la vitesse de pointe
  // de l'approche (à 1 km/h près : le bruit de mesure ne doit pas reculer le repère).
  let vTop = 0;
  for (let i = 0; i <= iMin; i++) vTop = Math.max(vTop, sp[i].v);
  let iMax = 0;
  for (let i = 0; i <= iMin; i++) if (sp[i].v >= vTop - 1) iMax = i;
  const brakeM = sp[iMax].v - sp[iMin].v >= BRAKE_DROP_KMH ? Math.round(apex - sp[iMax].d) : null;
  const pedal = sp.find((x) => x.brake != null && x.brake >= BRAKE_ON && x.d <= apex);
  return {
    time: tb - ta,
    vmin: Math.round(sp[iMin].v),
    brakeM,
    pedalM: pedal ? Math.round(apex - pedal.d) : null,
  };
}

export class FieldRanks {
  private cars = new Map<string, CarState>();
  private apexes: number[] = [];
  private lapLen = 0;

  reset(): void {
    this.cars.clear();
  }

  setTrack(apexes: number[], lapLen: number): void {
    const same = lapLen === this.lapLen && apexes.length === this.apexes.length && apexes.every((x, i) => x === this.apexes[i]);
    if (same) return;
    this.apexes = [...apexes].sort((x, y) => x - y);
    this.lapLen = lapLen;
    this.cars.clear();
  }

  /** Une trame du classement (`t` = temps de séance, s). */
  feed(standings: readonly LiveStanding[], t: number): void {
    const L = this.lapLen;
    if (L <= 0 || !this.apexes.length) return;
    for (const s of standings) {
      const key = String(s.id ?? s.driver);
      let c = this.cars.get(key);
      if (!c) {
        c = { cls: s.vehicle_class, pts: [], lastRaw: NaN, lap: 0, passes: new Map(), done: new Set() };
        this.cars.set(key, c);
      }
      if (s.in_pits || !(s.lap_dist >= 0)) {
        c.pts = [];
        c.lastRaw = NaN;
        continue;
      }
      if (s.lap_dist === c.lastRaw) continue; // pas de nouvelle mesure de scoring
      if (Number.isFinite(c.lastRaw) && s.lap_dist < c.lastRaw - L / 2) c.lap += 1;
      c.lastRaw = s.lap_dist;
      const d = c.lap * L + s.lap_dist;
      const prev = c.pts[c.pts.length - 1];
      if (prev && (d - prev.d > MAX_STEP_M || d < prev.d)) c.pts = [];
      const brake = typeof s.brake === "number" ? s.brake : null;
      c.pts.push({ d, t, brake });
      while (c.pts.length && c.pts[0].d < d - L - BEFORE_M) c.pts.shift();
      // Virages dont la fenêtre vient d'être franchie.
      for (let k = 0; k < this.apexes.length; k++) {
        const apex = this.apexes[k];
        for (const lap of [c.lap - 1, c.lap]) {
          const A = lap * L + apex;
          const b = A + AFTER_M;
          const a = A - BEFORE_M;
          const id = `${k}:${lap}`;
          if (d < b || c.done.has(id) || c.pts[0].d > a) continue;
          c.done.add(id);
          const p = measurePass(c.pts, a, A, b);
          if (!p) continue;
          const list = c.passes.get(k) ?? [];
          list.push(p);
          if (list.length > KEEP) list.shift();
          c.passes.set(k, list);
        }
      }
      if (c.done.size > 4 * this.apexes.length) {
        for (const id of [...c.done]) if (Number(id.split(":")[1]) < c.lap - 1) c.done.delete(id);
      }
    }
  }

  /** Classement du pilote (clé `playerKey`) dans sa classe, virage par virage. */
  ranks(playerKey: string): CornerRank[] {
    const me = this.cars.get(playerKey);
    if (!me) return [];
    const out: CornerRank[] = [];
    for (let k = 0; k < this.apexes.length; k++) {
      const rows: { key: string; time: number; vmin: number; brake: number | null; pedal: number | null }[] = [];
      for (const [key, c] of this.cars) {
        if (c.cls !== me.cls) continue;
        const ps = c.passes.get(k);
        if (!ps || !ps.length) continue;
        const br = ps.map((p) => p.brakeM).filter((x): x is number => x != null);
        const pe = ps.map((p) => p.pedalM).filter((x): x is number => x != null);
        rows.push({
          key,
          time: median(ps.map((p) => p.time)),
          vmin: median(ps.map((p) => p.vmin)),
          brake: br.length ? median(br) : null,
          pedal: pe.length ? median(pe) : null,
        });
      }
      const mine = rows.find((r) => r.key === playerKey);
      if (!mine || rows.length < MIN_CARS) continue;
      rows.sort((x, y) => x.time - y.time);
      const top = rows.filter((r) => r.key !== playerKey).slice(0, TOP);
      const pedals = top.every((r) => r.pedal != null) && mine.pedal != null;
      const tb = top.map((r) => (pedals ? r.pedal : r.brake)).filter((x): x is number => x != null);
      const myB = pedals ? mine.pedal : mine.brake;
      out.push({
        corner: k,
        apex: this.apexes[k],
        rank: rows.findIndex((r) => r.key === playerKey) + 1,
        of: rows.length,
        lossS: Math.round((mine.time - median(top.map((r) => r.time))) * 100) / 100,
        vminDelta: Math.round(mine.vmin - median(top.map((r) => r.vmin))),
        brakeLaterM: myB != null && tb.length ? Math.round(myB - median(tb)) : null,
        fromPedals: pedals,
      });
    }
    return out;
  }
}
