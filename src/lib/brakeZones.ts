/**
 * Zones de freinage d'un tour (D-96) : quelques nombres par freinage, calculés en roulant.
 * La télémétrie elle-même n'est ni gardée ni envoyée. Module pur, alimenté à 20 Hz par
 * `useBrakeZones.ts` ; le meilleur tour part par `liveMeasures.ts` si le partage est actif.
 */
import type { CoachFrame } from "@/lib/coach/frame";
import { lapCovered } from "@/lib/coach/engine";
import { BRAKE_ON_PCT } from "@/lib/telemetry/brakeZone";

/** [début (m), vitesse au début (km/h), vitesse mini (km/h), relâchement (m)] */
export type BrakeZone = [number, number, number, number];

export interface BrakeLap {
  lap_s: number;
  lap_m: number;
  /** Repère vers 500 m : [distance (m), x, z]. Cale les distances sur le dessin du circuit,
   *  dont les points ne partent pas de la ligne (836 m d'écart à Spa). */
  mark: [number, number, number];
  zones: BrakeZone[];
}

/** Deux appuis séparés de moins que ça (m) sont un seul freinage (pompage, rétrogradage). */
const MERGE_M = 20;
/** Un vrai freinage : appui d'au moins 20 % et 15 km/h perdus. Le reste est un effleurement. */
const MIN_PEAK_PCT = 20;
const MIN_DROP_KMH = 15;
/** La vitesse mini tombe souvent juste après le relâchement (frein dégressif). */
const APEX_AFTER_M = 60;
export const MAX_ZONES = 25;
/** Le repère est la première position relevée entre ces deux distances (m). */
const MARK_FROM_M = 500;
const MARK_TO_M = 540;
/** Piste humide au-delà : les repères du sec n'ont plus de sens. */
const WET_MAX = 0.1;

export function brakeZones(dist: number[], speed: number[], brake: number[]): BrakeZone[] {
  const runs: { a: number; b: number }[] = [];
  for (let i = 0; i < dist.length; i++) {
    if (!(brake[i] >= BRAKE_ON_PCT)) continue;
    const last = runs[runs.length - 1];
    if (last && dist[i] - dist[last.b] <= MERGE_M) last.b = i;
    else runs.push({ a: i, b: i });
  }
  const out: BrakeZone[] = [];
  runs.forEach((r, k) => {
    // Freinage déjà commencé en passant la ligne : son vrai début est au tour d'avant.
    if (r.a === 0) return;
    let peak = 0;
    for (let i = r.a; i <= r.b; i++) peak = Math.max(peak, brake[i]);
    const stop = Math.min(dist[r.b] + APEX_AFTER_M, runs[k + 1] ? dist[runs[k + 1].a] : Infinity);
    // Vitesse d'arrivée : juste avant l'appui (à 20 Hz, le 1er point d'appui a déjà ralenti).
    const vIn = Math.max(speed[r.a - 1], speed[r.a]);
    let min = speed[r.a];
    for (let i = r.a; i < dist.length && dist[i] <= stop; i++) min = Math.min(min, speed[i]);
    if (peak < MIN_PEAK_PCT || vIn - min < MIN_DROP_KMH) return;
    out.push([Math.round(dist[r.a]), Math.round(vIn), Math.round(min), Math.round(dist[r.b])]);
  });
  return out.length <= MAX_ZONES ? out : [];
}

export interface BrakeSample {
  frame: CoachFrame;
  trackLen: number;
  wetness: number;
  /** Position du joueur au classement (même relevé que sa distance). */
  pos?: { dist: number; x: number; z: number };
}

/** Accumule le tour en cours ; rend les freinages quand un tour propre se termine. */
export class BrakeLapRecorder {
  private combo = "";
  private lap = -1;
  private lastDist = 0;
  private bad = false;
  private invalid = false;
  private mark: BrakeLap["mark"] | null = null;
  private buf = { dist: [] as number[], time: [] as number[], speed: [] as number[], brake: [] as number[] };

  private clear() {
    this.buf = { dist: [], time: [], speed: [], brake: [] };
    this.bad = false;
    this.invalid = false;
    this.mark = null;
    this.lastDist = 0;
  }

  reset() {
    this.clear();
    this.lap = -1;
  }

  push({ frame: f, trackLen, wetness, pos }: BrakeSample): BrakeLap | null {
    const combo = `${f.track}::${f.carModel}`;
    if (combo !== this.combo) {
      this.combo = combo;
      this.reset();
    }
    let out: BrakeLap | null = null;
    if (this.lap >= 0 && f.lapNum === this.lap + 1) out = this.finish(f.lastLapTime, trackLen);
    if (f.lapNum !== this.lap || f.dist + 5 < this.lastDist) {
      this.lap = f.lapNum;
      this.clear();
    }
    this.lastDist = f.dist;
    if (!this.mark && pos && pos.dist >= MARK_FROM_M && pos.dist <= MARK_TO_M && (pos.x || pos.z))
      this.mark = [Math.round(pos.dist), Math.round(pos.x), Math.round(pos.z)];
    if (f.inPits || f.yellow || wetness > WET_MAX) this.bad = true;
    const { dist, time, speed, brake } = this.buf;
    if (f.dist > 0 && f.lapTime > 0) {
      // La dernière trame du tour fait foi : le jeu remet le drapeau à zéro au tour suivant.
      this.invalid = f.lapInvalidated;
      if (!dist.length || f.dist > dist[dist.length - 1]) {
        dist.push(f.dist);
        time.push(f.lapTime);
        speed.push(f.speed);
        brake.push(f.brake);
      }
    }
    return out;
  }

  private finish(lapTime: number, trackLen: number): BrakeLap | null {
    if (!this.mark || this.bad || this.invalid || !(trackLen > 1000) || !lapCovered(this.buf, lapTime)) return null;
    const zones = brakeZones(this.buf.dist, this.buf.speed, this.buf.brake);
    if (!zones.length) return null;
    return { lap_s: Math.round(lapTime * 1000) / 1000, lap_m: Math.round(trackLen), mark: this.mark, zones };
  }
}
