/**
 * Dictée au Coach IA par le push-to-talk (touche ou bouton de volant).
 *
 * Un fil du coach affiché (page Coach, fenêtre d'analyse ouverte) s'enregistre ici.
 * Hors séance en cours, une prise de parole PTT lui est envoyée comme question au
 * lieu de partir à l'ingénieur radio (`useCoachVoice`). En piste, l'ingénieur garde
 * la main : on ne détourne jamais la radio pendant une course.
 */

type Target = (text: string) => void;

const targets: Target[] = [];

/** Enregistre un fil du coach ; renvoie la fonction de désinscription. Le dernier inscrit reçoit la dictée. */
export function registerCoachDictation(fn: Target): () => void {
  targets.push(fn);
  return () => {
    const i = targets.lastIndexOf(fn);
    if (i >= 0) targets.splice(i, 1);
  };
}

/** Fil du coach qui recevra la dictée, ou null. */
export function coachDictationTarget(): Target | null {
  return targets[targets.length - 1] ?? null;
}
