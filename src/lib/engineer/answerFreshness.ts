/**
 * Réponse de l'IA encore valable ? (module pur)
 *
 * Une réponse de l'IA porte sur la situation au moment de la question. Arrivée trop
 * tard (modèle lent, réseau), elle peut être fausse : l'écart a changé, le pilote a
 * déjà passé le virage, la séance n'est plus la même. Au-delà de `ANSWER_MAX_S`, ou si
 * la séance a changé entre la question et la réponse, on ne la dit pas : une phrase
 * courte invite à reposer la question.
 */

/** Délai maximal entre la question et la réponse de l'IA (s). */
export const ANSWER_MAX_S = 12;

/** Séance observée : circuit et type de séance ; `servicing` : voiture à l'arrêt au stand. */
export interface SessionKey {
  track: string;
  session: number;
  servicing?: boolean;
}

export type StaleReason = "late" | "session" | "pitStop";

export function answerStale(
  elapsedMs: number,
  before: SessionKey | null,
  after: SessionKey | null,
): StaleReason | null {
  if (before && after && (before.track !== after.track || before.session !== after.session)) return "session";
  // Arrêt au stand commencé entre la question et la réponse : le pilote écoute le
  // stand, et ce qui suit (essence, pneus, écarts) change de toute façon.
  if (after?.servicing && !before?.servicing) return "pitStop";
  if (elapsedMs > ANSWER_MAX_S * 1000) return "late";
  return null;
}
