/**
 * Sujets de sécurité (dégâts, crevaison, pénalité) d'une question libre.
 *
 * Sur ces sujets, le pilote n'est jamais laissé sans réponse : si l'IA échoue, répond
 * trop tard ou voit toute sa réponse écartée par le contrôle, le moteur local dit ce
 * qu'il sait (bilan des dégâts, pénalité en cours) au lieu d'un repli vague.
 *
 * Module pur : reçoit le texte déjà normalisé (minuscules, sans accents).
 */

export type SafetyIntent = "damage" | "penaltyStatus";

/** Pénalité : passe avant les dégâts (« pénalité pour avoir abîmé… » parle de pénalité). */
const PENALTY =
  /\b(penalit[ea]s?|penalty|penalties|drive ?through|stop (and |&)?go|penalizacion(es)?|sancion(es)?|strafen?|durchfahrtsstrafe|penalidades?|punicao|punicoes)\b/;

/** Dégâts et crevaison, 6 langues. Pas « roue » ni « suspension » seuls (questions de réglage). */
const DAMAGE = new RegExp(
  "\\b(" +
    [
      // fr
      "degats?", "abimee?s?", "endommagee?s?", "cassee?s?", "crev(e|ee|aison|er)", "creve",
      // en
      "damaged?", "puncture[ds]?", "flat (tyre|tire)", "broken", "lost (a |my )?wheel",
      // es
      "danos?", "danad[oa]s?", "pinchazo", "pinchad[oa]", "rot[oa]s?",
      // de
      "schaden", "schaeden", "beschaedigt", "beschadigt", "platten", "reifenschaden", "kaputt",
      // it
      "danni", "danno", "danneggiat[aoie]", "foratura", "forat[oa]", "rott[oa]", "gomma a terra",
      // pt
      "danificad[oa]s?", "furo", "furad[oa]", "quebrad[oa]s?",
    ].join("|") +
    ")\\b",
);

/** Sujet de sécurité de la question (texte normalisé), ou null. */
export function safetyIntentOf(norm: string): SafetyIntent | null {
  if (PENALTY.test(norm)) return "penaltyStatus";
  if (DAMAGE.test(norm)) return "damage";
  return null;
}
