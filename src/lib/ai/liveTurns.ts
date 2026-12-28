/**
 * Discussion avec le coach IA **en course** : des données fraîches à chaque question
 * (module pur).
 *
 * Seule la première question emportait les données de course : au tour 20, l'IA répondait
 * encore avec le tour 3, même après un changement de circuit (audit du 28/12, A-1). Chaque
 * question porte maintenant l'état du moment, et l'état des questions d'avant est retiré du
 * fil : ni anciens chiffres à confondre, ni contexte qui grossit à chaque question.
 */

export interface LiveTurn {
  role: "user" | "assistant";
  content: string;
  /** Texte affiché (la question seule). */
  display?: string;
  /** Ce message porte des données de course. */
  live?: boolean;
}

/** En-tête des données jointes à une question en course (lu par le modèle, en anglais). */
export const LIVE_DATA_HEADER =
  "--- Live data right now ---\n(This is the only current data: it replaces everything sent earlier in this chat. If the track, the car or the session is not the one of the earlier messages, the driver has changed since: do not reuse those answers.)";

/** Données illisibles à cet instant : dit au modèle plutôt que de le laisser reprendre les anciennes. */
export const LIVE_DATA_MISSING = "(The live data could not be read just now. Say so if the question needs current figures; do not reuse earlier ones as current.)";

const REMOVED = "(The live data of that moment has been removed: it is out of date.)";

/** Fil sans les données de course des questions précédentes ; les questions et réponses restent. */
export function dropOldLiveData<T extends LiveTurn>(turns: readonly T[]): T[] {
  return turns.map((x) => (x.role === "user" && x.live ? { ...x, content: `${x.display ?? ""}\n\n${REMOVED}`.trim(), live: false } : x));
}
