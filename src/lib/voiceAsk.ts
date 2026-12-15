/**
 * Mise à jour de la voix de l'ingénieur (D-81) : le joueur qui **active** l'ingénieur vocal sur
 * une voix d'une version précédente la reçoit aussitôt. Le setter des annonces le signale ici ;
 * `VoiceDownloads` (variante `automatic`) le lit dans la minute qui suit. Une voix absente, elle,
 * se télécharge toujours sans question (D-83). Module pur.
 */

/** Durée pendant laquelle une activation vaut accord (la voix peut mettre à apparaître au catalogue). */
export const ACTIVATION_CONSENT_MS = 60_000;

let activatedAt = -Infinity;

/** Le joueur vient d'allumer l'ingénieur vocal. */
export function noteEngineerActivated(nowMs: number = Date.now()): void {
  activatedAt = nowMs;
}

/** Vrai (une seule fois) si l'ingénieur vient d'être allumé : mettre sa voix à jour. */
export function takeActivationConsent(nowMs: number = Date.now()): boolean {
  const ok = nowMs - activatedAt <= ACTIVATION_CONSENT_MS;
  activatedAt = -Infinity;
  return ok;
}
