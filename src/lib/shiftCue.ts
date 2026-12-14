/**
 * Bip de passage de rapport (module pur) : un bip quand le régime atteint 97 %
 * du maximum, une fois par rapport. Réarmé sous 90 % ou au changement de
 * rapport. Rien au dernier rapport, ni dans les 0,6 s qui suivent un bip de
 * freinage (les deux sons se confondraient).
 */

export const SHIFT_AT = 0.97;
const REARM_AT = 0.9;
const AFTER_BRAKE_CUE_S = 0.6;

export interface ShiftCueState {
  armed: boolean;
  gear: number;
}

export function createShiftCueState(): ShiftCueState {
  return { armed: true, gear: 0 };
}

export function stepShiftCue(
  s: ShiftCueState,
  rpm: number,
  maxRpm: number,
  gear: number,
  maxGears: number,
  nowS: number,
  lastBrakeCueS: number,
): boolean {
  if (gear !== s.gear) {
    s.gear = gear;
    s.armed = true;
  }
  if (!(maxRpm > 0) || !(rpm >= 0)) return false;
  const r = rpm / maxRpm;
  if (r < REARM_AT) s.armed = true;
  if (!s.armed || r < SHIFT_AT) return false;
  s.armed = false;
  if (gear < 1 || (maxGears > 0 && gear >= maxGears)) return false;
  return nowS - lastBrakeCueS >= AFTER_BRAKE_CUE_S;
}
