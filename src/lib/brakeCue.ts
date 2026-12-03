/**
 * Bips de freinage (module pur) : compte à rebours « 3-2-1 » puis un bip de
 * freinage au moment où la référence du coach commence à freiner.
 *
 * Source des repères : `brake_dist` de chaque virage de la référence dense du
 * coach (distance sur le tour, m). Le temps restant jusqu'au repère se calcule
 * avec la vitesse du moment ; `leadS` avance tous les bips pour compenser la
 * latence du son. Rien sous `MIN_SPEED_MS` (stands, départ arrêté).
 */

/** Écart entre deux bips du compte à rebours (s). */
export const CUE_STEP_S = 0.4;
/** Au-delà, un repère est trop loin pour commencer le compte à rebours. */
const WINDOW_S = 3 * CUE_STEP_S + 0.2;
export const MIN_SPEED_MS = 15;

export interface BrakeCueState {
  /** Repère suivi (distance, m) ; `null` = aucun. */
  target: number | null;
  /** Dernière étape jouée : 0 rien, 1-3 bips du compte, 4 bip de freinage. */
  fired: number;
}

export function createBrakeCueState(): BrakeCueState {
  return { target: null, fired: 0 };
}

export type BrakeCue = "tick" | "brake";

export function stepBrakeCue(
  s: BrakeCueState,
  dist: number,
  speedMs: number,
  trackLen: number,
  points: readonly number[],
  leadS = 0.15,
): BrakeCue | null {
  if (!(speedMs >= MIN_SPEED_MS) || !(trackLen > 0) || !points.length) {
    s.target = null;
    s.fired = 0;
    return null;
  }
  let best: number | null = null;
  let gap = Infinity;
  for (const p of points) {
    const g = (((p - dist) % trackLen) + trackLen) % trackLen;
    if (g < gap) {
      gap = g;
      best = p;
    }
  }
  if (best == null) return null;
  const t = gap / speedMs - leadS;
  if (t > WINDOW_S) {
    // Repère encore loin : on garde l'étape jouée si c'est le même repère
    // (sinon un léger recul de vitesse rejouerait le compte).
    if (best !== s.target) {
      s.target = null;
      s.fired = 0;
    }
    return null;
  }
  if (best !== s.target) {
    s.target = best;
    s.fired = 0;
  }
  const stage = t <= 0 ? 4 : t <= CUE_STEP_S ? 3 : t <= 2 * CUE_STEP_S ? 2 : t <= 3 * CUE_STEP_S ? 1 : 0;
  if (stage > s.fired) {
    // Repère dépassé d'un coup (trame lente) : seul le bip de freinage compte.
    s.fired = stage;
    return stage === 4 ? "brake" : "tick";
  }
  return null;
}
