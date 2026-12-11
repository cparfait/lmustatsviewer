/**
 * Plafond du contexte envoyé au Coach IA.
 *
 * Le contexte post-course empile le tableau des tours, la télémétrie, l'historique
 * du pilote, la référence communautaire, le setup, les notes épinglées et jusqu'à
 * 6 000 caractères de transcription vidéo. Avec Ollama (`num_ctx = 16384`), un
 * contexte trop long ne provoque pas d'erreur : le moteur **coupe le début**, donc
 * le prompt système (les règles du coach). On plafonne ici, en gardant le début
 * (cadre et structure de la séance) et la fin (les données les plus récentes).
 */

/** ~6 000 jetons : laisse la place au prompt système et à la réponse. */
export const CONTEXT_MAX_CHARS = 24_000;

/** Tronque un contexte trop long en gardant le début et la fin, en le disant. */
export function capContext(text: string, max = CONTEXT_MAX_CHARS): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.45);
  const tail = max - head;
  const omitted = text.length - head - tail;
  return [
    text.slice(0, head),
    `\n\n… (${omitted} caractères omis : contexte trop long pour la fenêtre du modèle) …\n\n`,
    text.slice(-tail),
  ].join("");
}
