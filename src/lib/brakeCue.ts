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

// ── Repère visuel (widget « Repère de freinage ») ───────────────────────────

/** Fenêtre d'affichage du repère visuel (s avant le point de freinage). */
export const MARKER_WINDOW_S = 3;

export interface BrakeMarkerView {
  /** Distance jusqu'au point de freinage (m). */
  gapM: number;
  /** Remplissage de la barre : 0 au début de la fenêtre, 1 au point. */
  fill: number;
  /** Couleur de l'étape : turquoise (loin), orange (< 1,2 s), rouge (< 0,4 s). */
  color: string;
}

/**
 * Prochain point de freinage de la référence, s'il est à moins de
 * `MARKER_WINDOW_S` à la vitesse du moment ; null sinon (ou sous 15 m/s).
 */
export function brakeMarkerView(points: readonly number[], dist: number, speedMs: number, trackLen: number): BrakeMarkerView | null {
  if (!(speedMs >= MIN_SPEED_MS) || !(trackLen > 0) || !points.length || !(dist >= 0)) return null;
  let gap = Infinity;
  for (const p of points) gap = Math.min(gap, (((p - dist) % trackLen) + trackLen) % trackLen);
  const t = gap / speedMs;
  if (!(t <= MARKER_WINDOW_S)) return null;
  const color = t <= CUE_STEP_S ? "#ef4444" : t <= 3 * CUE_STEP_S ? "#f59e0b" : "#2dd4bf";
  return { gapM: Math.round(gap), fill: Math.max(0, Math.min(1, 1 - t / MARKER_WINDOW_S)), color };
}

/** Évènement de l'app vers le widget : repères de freinage du combo en cours. */
export const BRAKE_POINTS_EVENT = "brake-points";
export interface BrakePointsPayload {
  track: string;
  points: number[];
}
