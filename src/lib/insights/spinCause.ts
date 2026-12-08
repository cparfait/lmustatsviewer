/**
 * Cause d'un tête-à-queue (module pur).
 *
 * Tête-à-queue = dérive de la caisse (angle entre le cap et la trajectoire) d'au moins
 * `SPIN_DEG`. On remonte au moment où la voiture a commencé à glisser (dérive passée
 * au-dessus de `SLIDE_DEG`) et on lit les pédales dans la seconde qui précède :
 *  - frein ≥ `BRAKE_MIN` → « au freinage » (arrière délesté, trop de frein en virage) ;
 *  - gaz relâchés d'au moins `LIFT_MIN` (et presque fermés) → « lever de pied » ;
 *  - gaz ≥ `POWER_MIN` → « remise des gaz » (motricité dépassée) ;
 *  - sinon « vitesse en virage » (ni pédale, ni levée : trop vite pour l'adhérence).
 * Un seul tête-à-queue par épisode ; repos de `REST_S` avant le suivant.
 */

export type SpinCause = "brake" | "lift" | "power" | "speed";

export interface SpinSample {
  /** Temps (s). */
  t: number;
  /** Dérive de la caisse (°, signe indifférent). */
  slip: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  lap: number;
  dist: number;
}

export interface SpinEvent {
  cause: SpinCause;
  lap: number;
  /** Distance-tour où la glisse a commencé (m). */
  dist: number;
  /** Vitesse au début de la glisse (km/h). */
  speed: number;
  gear: number;
  t: number;
}

export const SPIN_DEG = 50;
export const SLIDE_DEG = 8;
export const MIN_KMH = 30;
export const LOOKBACK_S = 4;
export const GESTURE_S = 1;
export const BRAKE_MIN = 0.15;
export const LIFT_MIN = 0.35;
export const LIFT_LEFT_MAX = 0.4;
export const POWER_MIN = 0.5;
export const REST_S = 12;

export class SpinCauseDetector {
  private buf: SpinSample[] = [];
  private restUntil = -Infinity;

  reset(): void {
    this.buf = [];
    this.restUntil = -Infinity;
  }

  /** Une trame ; renvoie l'événement au moment du tête-à-queue, sinon null. */
  feed(s: SpinSample): SpinEvent | null {
    this.buf.push(s);
    while (this.buf.length && this.buf[0].t < s.t - LOOKBACK_S - GESTURE_S) this.buf.shift();
    if (s.t < this.restUntil || Math.abs(s.slip) < SPIN_DEG) return null;
    const ev = this.analyze(s.t);
    this.restUntil = s.t + REST_S;
    return ev;
  }

  private analyze(tSpin: number): SpinEvent | null {
    const before = this.buf.filter((x) => x.t >= tSpin - LOOKBACK_S && x.t <= tSpin);
    if (before.length < 4) return null;
    let start = 0;
    for (let i = before.length - 1; i >= 0; i--) {
      if (Math.abs(before[i].slip) < SLIDE_DEG) {
        start = Math.min(i + 1, before.length - 1);
        break;
      }
    }
    const onset = before[start];
    if (onset.speed < MIN_KMH) return null;
    const gest = this.buf.filter((x) => x.t >= onset.t - GESTURE_S && x.t <= onset.t);
    const maxThr = Math.max(...gest.map((x) => x.throttle));
    let cause: SpinCause;
    if (onset.brake >= BRAKE_MIN) cause = "brake";
    else if (maxThr - onset.throttle >= LIFT_MIN && onset.throttle <= LIFT_LEFT_MAX) cause = "lift";
    else if (onset.throttle >= POWER_MIN) cause = "power";
    else cause = "speed";
    return { cause, lap: onset.lap, dist: Math.round(onset.dist), speed: Math.round(onset.speed), gear: onset.gear, t: tSpin };
  }
}
