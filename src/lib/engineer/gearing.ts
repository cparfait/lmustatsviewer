/**
 * Étagement de la boîte mesuré en piste (« mes rapports sont trop longs ? ») :
 * par tour, le temps passé **au rupteur sur le dernier rapport** (boîte trop courte)
 * et le régime le plus haut atteint sur ce rapport (boîte trop longue s'il reste
 * loin du régime maximal, ou si le dernier rapport ne sert jamais).
 *
 * Nourri à chaque trame de pilotage (`EngineerState.noteDriving`) ; deux appels sur
 * une même trame (coach et ingénieur) ne comptent qu'une fois.
 */

import type { LiveTelemetry } from "@/lib/api";

/** Régime (part du maximum) à partir duquel on est au rupteur. */
export const LIMITER_RATIO = 0.985;
/** Pied à fond : sinon ce n'est pas une ligne droite à pleine charge. */
const FULL_THROTTLE = 0.9;
/** Écart de temps au-delà duquel une trame ne compte pas (pause, chargement). */
const MAX_DT_S = 0.5;
/** Tours gardés. */
const KEEP_LAPS = 6;

export interface GearLap {
  /** Secondes au rupteur, pied à fond, sur le dernier rapport. */
  limiterS: number;
  /** Le dernier rapport a servi pendant ce tour. */
  topUsed: boolean;
  /** Régime le plus haut sur le dernier rapport (part du maximum, 0 si non utilisé). */
  topPeak: number;
}

export class GearingTracker {
  private laps: GearLap[] = [];
  private cur: GearLap | null = null;
  private curLap = -1;
  private lastAt = -1;
  private lastDist = -1;

  reset(): void {
    this.laps = [];
    this.cur = null;
    this.curLap = -1;
    this.lastAt = -1;
    this.lastDist = -1;
  }

  push(tel: LiveTelemetry, lap: number, nowMs: number): void {
    const dist = tel.lap_dist_est > 0 ? tel.lap_dist_est : tel.lap_dist;
    if (lap === this.curLap && dist === this.lastDist) return; // même trame
    if (lap !== this.curLap) {
      // Tour bouclé : on garde le précédent s'il a vraiment roulé.
      if (this.cur && this.curLap >= 0 && lap === this.curLap + 1) {
        this.laps.push(this.cur);
        if (this.laps.length > KEEP_LAPS) this.laps.shift();
      }
      this.cur = { limiterS: 0, topUsed: false, topPeak: 0 };
      this.curLap = lap;
      this.lastAt = -1;
    }
    const dt = this.lastAt >= 0 ? (nowMs - this.lastAt) / 1000 : 0;
    this.lastAt = nowMs;
    this.lastDist = dist;
    const c = this.cur!;
    if (!(tel.max_gears > 0 && tel.max_rpm > 0) || tel.gear !== tel.max_gears) return;
    c.topUsed = true;
    const ratio = tel.rpm / tel.max_rpm;
    if (ratio > c.topPeak) c.topPeak = Math.min(1.05, ratio);
    if (ratio >= LIMITER_RATIO && tel.throttle >= FULL_THROTTLE && dt > 0 && dt < MAX_DT_S) c.limiterS += dt;
  }

  /** Tours complets mesurés (du plus ancien au plus récent). */
  history(): GearLap[] {
    return [...this.laps];
  }
}
