/**
 * Invitation au partage (D-88) : quand la proposer. Module pur, sans store ni IPC.
 *
 * Suivi par PC (localStorage) :
 * - absent → invitation ;
 * - `record` → « Plus tard » : reproposée une fois, dès qu'un des temps gardés est battu ;
 * - `done` → plus jamais (le réglage reste dans Configuration → Communauté).
 */
export interface InviteState {
  stage: "record" | "done";
  bests?: Record<string, number>;
  /** Campagne à laquelle le joueur a répondu ; absent : avant la 1.0.11. */
  round?: number;
}

/** Campagne en cours. L'augmenter repropose une fois l'invitation à ceux qui ont dit « Plus tard ». */
export const INVITE_ROUND = 2;

/** Ce qui peut s'ouvrir : l'invitation, celle d'après un record (si un temps est battu), ou rien. */
export function nextInvite(state: InviteState | null): "invite" | "record" | null {
  if (!state) return "invite";
  if (state.stage === "done") return null;
  return (state.round ?? 1) < INVITE_ROUND ? "invite" : "record";
}
