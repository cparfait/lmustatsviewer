/**
 * Réponse à un ordre relu, entendue deux fois : dictée libre et lecture restreinte
 * aux réponses attendues (« oui », « non »…). Module pur (testé).
 *
 * La dictée libre l'emporte quand elle est comprise (oui, non, accusé, ou toute
 * autre demande : le pilote a pu enchaîner sur autre chose). Sinon, une phrase
 * courte relue nettement dans la liste fermée est prise à sa place : c'est le cas
 * d'un « oui » mal transcrit (« où », « ouïe », rien du tout…).
 */

import { route } from "./router";

/** Au-delà, la phrase n'est pas une simple réponse : la lecture restreinte ne compte pas. */
const SHORT_WORDS = 3;

export function pickAnswer(free: string, strict: string | undefined, lang: string): string {
  const f = free.trim();
  const s = (strict ?? "").trim();
  if (!s) return f;
  if (f && route(f, lang).intent) return f;
  if (f.split(/\s+/).filter(Boolean).length > SHORT_WORDS) return f;
  return s;
}

/**
 * Réponse « oui » / « non » à un ordre du stand relu, relue dans une dictée courte et
 * bruitée. La dictée libre sort souvent le mot à côté (« où » pour « oui », « non » sans
 * le n final, un « oui » noyé dans « bah oui ») et la lecture restreinte peut n'avoir
 * rien donné : ici, seule une phrase de **trois mots au plus** est lue, et seulement
 * quand un ordre attend déjà (sinon « où est la voiture » serait pris pour un oui).
 */
const YES_WORDS: ReadonlySet<string> = new Set([
  "oui",
  "ouais",
  "ouai",
  "ouaip",
  "ouais ouais",
  "bah oui",
  "ben oui",
  "mais oui",
  "oui oui",
  "oui merci",
  "oui monsieur",
  "ou",
  "o",
  "ouh",
  "woui",
  "wi",
  "yep",
  "yup",
  "yes",
  "ok",
  "okay",
  "daccord",
  "d accord",
  "vas y",
  "valide",
  "confirme",
  "je confirme",
  "carrement",
  "affirmatif",
  "parfait",
  "exact",
  "exactement",
  "c est bon",
  "volontiers",
  "entendu",
]);

const NO_WORDS: ReadonlySet<string> = new Set([
  "non",
  "n",
  "no",
  "nope",
  "nan",
  "bah non",
  "ben non",
  "mais non",
  "non non",
  "non merci",
  "negatif",
  "pas besoin",
  "surtout pas",
  "pas maintenant",
  "annule",
  "annuler",
  "annule l ordre",
  "laisse",
  "laisse tomber",
  "oublie",
  "oublie ca",
  "abandonne",
]);

/** « oui » / « non » compris dans une réponse courte, ou `null`. */
export function pitOrderAnswer(norm: string): "yes" | "no" | null {
  const n = norm.trim().replace(/\s+/g, " ");
  if (!n || n.split(" ").length > 3) return null;
  if (YES_WORDS.has(n)) return "yes";
  if (NO_WORDS.has(n)) return "no";
  return null;
}
