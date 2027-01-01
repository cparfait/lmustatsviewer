/**
 * Réponse à un ordre relu, entendue deux fois : dictée libre et lecture restreinte
 * aux réponses attendues (« oui », « non »…). Module pur (testé).
 *
 * La dictée libre l'emporte quand elle est comprise (oui, non, accusé, ou toute
 * autre demande : le pilote a pu enchaîner sur autre chose). Sinon, une phrase
 * courte relue nettement dans la liste fermée est prise à sa place : c'est le cas
 * d'un « oui » mal transcrit (« où », « ouïe », rien du tout…).
 */

import { latinRx } from "@/lib/latinize";
import { answerPhrases, route } from "./router";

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

/** Mots d'une réponse faite de plusieurs oui (« oui oui c'est bon vas-y »). */
const LONG_ANSWER_WORDS = 8;

/** La phrase n'est-elle faite que de phrases de ces listes, mises bout à bout ? */
function madeOf(words: string[], lists: readonly ReadonlySet<string>[]): boolean {
  if (!words.length) return true;
  for (let k = Math.min(4, words.length); k > 0; k--) {
    const head = words.slice(0, k).join(" ");
    if (lists.some((l) => l.has(head)) && madeOf(words.slice(k), lists)) return true;
  }
  return false;
}

/**
 * « oui » / « non » compris dans une réponse courte, ou `null`. Les mots de la langue d'abord
 * (« no » est un oui en polonais), puis les mots mal entendus ci-dessus. Plusieurs oui à la
 * suite restent un oui : « oui, ok », « ja, ja » et « sim, pode ir » n'étaient pas compris
 * (audit du 01/01, Q-1).
 */
export function pitOrderAnswer(norm: string, lang = "fr"): "yes" | "no" | null {
  const words = norm.trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > LONG_ANSWER_WORDS) return null;
  const own = answerPhrases(lang);
  const n = words.join(" ");
  if (own.yes.has(n)) return "yes";
  if (own.no.has(n)) return "no";
  if (words.length <= SHORT_WORDS) {
    if (YES_WORDS.has(n)) return "yes";
    if (NO_WORDS.has(n)) return "no";
  }
  if (madeOf(words, [own.yes, YES_WORDS])) return "yes";
  return madeOf(words, [own.no, NO_WORDS]) ? "no" : null;
}

/**
 * Phrase qui commence par un refus (« annule tout », « non mets 30 », « no wait »,
 * « nein warte »). Un ordre relu restait alors en attente : le « ok » suivant l'écrivait
 * (audit du 28/12, R-7). Texte normalisé ; `null` de langue = anglais.
 */
const REFUSAL: Record<string, RegExp> = {
  fr: /^(?:(?:ah|euh|oh|mais|bah|ben|ok|et) )*(?:non|nan|nope|negatif|annule[srz]?|attends?|attendez|stop|laisse[srz]?|oublie[srz]?|abandonne|surtout pas|finalement non|pas (?:ca|maintenant|besoin)|(?:ne )?(?:fais|touche|change) (?:a )?rien)( |$)/,
  en: /^(?:(?:oh|uh|er|um|but|ok|okay|and) )*(?:no(?! (?:problem|problems|worries|doubt))|nope|nah|negative|cancel|wait|hold on|stop|forget|scrap|scratch|never mind|nevermind|leave it|abort|don t)( |$)/,
  es: /^(?:(?:ah|eh|pero|vale|ok|y) )*(?:no(?! (?:te preocupes|hay problema|pasa nada))|nada|negativo|cancela\w*|anula\w*|espera|esperate|olvida\w*|dejalo|deja)( |$)/,
  de: /^(?:(?:ah|ah|aber|ok|okay|und) )*(?:nein|ne|nee|negativ|abbrechen|brich|abbruch|stornier\w*|warte|warten|stopp?|vergiss|lass|doch nicht|nicht)( |$)/,
  it: /^(?:(?:ah|eh|ma|ok|e) )*(?:no(?! (?:problem|problema))|negativo|annulla\w*|aspetta|ferma|lascia|dimentica)( |$)/,
  pt: /^(?:(?:ah|eh|mas|ok|e) )*(?:nao(?! (?:tem problema|ha problema|faz mal))|negativo|cancela\w*|anula\w*|espera|esquec\w+|deixa)( |$)/,
  ru: latinRx("^(?:(?:а|ой|но|ок|окей) )*(?:нет|не(?: надо| нужно)|отмена|отмени|отменить|отбой|отставить|отрицательно|подожди|погоди|стой|стоп|забудь|оставь)( |$)"),
  pl: /^(?:(?:a|oj|ale|ok|okej) )*(?:nie(?! ma (?:problemu|sprawy))|negatywnie|anuluj\w*|odwolaj|czekaj|zaczekaj|poczekaj|stop|zapomnij|zostaw)( |$)/,
  nl: /^(?:(?:ah|oh|maar|ok|oke|en) )*(?:nee|neen|negatief|annuleer|annuleren|wacht|stop|laat|vergeet|toch niet|niet)( |$)/,
};

export function refusesOrder(norm: string, lang: string): boolean {
  return (REFUSAL[(lang || "en").slice(0, 2).toLowerCase()] ?? REFUSAL.en).test(norm.trim());
}
