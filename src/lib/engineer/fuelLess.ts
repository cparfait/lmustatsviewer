/**
 * « Enlève 10 litres », « 10 litres de moins », « remove 10 litres » (module pur).
 *
 * La quantité était lue sans son verbe : « enlève 10 litres » relisait « je mets
 * 10 litres » (audit du 28/12, R-8). Ici, on dit seulement si la quantité trouvée est
 * à **retirer** de ce qui est prévu ; le calcul du nouveau niveau est dans `pitVoice.ts`.
 *
 * « Baisse à 40 litres » vise un niveau, pas un retrait. « Oublie », « annule » n'en
 * sont pas non plus (« annule, 30 litres » est une correction). Texte normalisé.
 */

import { latinRx } from "@/lib/latinize";

interface LessLex {
  /** Verbe de retrait, avant la quantité dans la même proposition. */
  verb: RegExp;
  /** « Moins 10 litres » : collé à la quantité (« moins de 40 litres » est un plafond). */
  minus: RegExp;
  /** Préposition d'un niveau visé, collée à la quantité (« à 40 litres »). */
  to: RegExp;
  /** Après la quantité : « de moins », « off », « raus »… */
  after: RegExp;
}

/** Ce qui peut s'intercaler entre la quantité et « de moins » (« 10 litres d'essence en moins »). */
const OF_FUEL =
  "(?: (?:d|de|of|di|do|da|des|von|van)?(?: ?(?:l|la|le|the))?(?: ?(?:essence|carburant|energie|fuel|gas|energy|gasolina|combustible|energia|sprit|benzin|kraftstoff|benzina|carburante|combustivel|brandstof|benzine|paliwa|benzyny|energii|topliva|benzina|energij)))?";

const LESS: Record<string, LessLex> = {
  fr: {
    verb: /^(enleve|enleves|enlevez|enlever|retire|retires|retirez|retirer|baisse|baisses|baissez|baisser|reduis|reduit|reduisez|reduire|diminue|diminues|diminuez|diminuer|ote|oter)$/,
    minus: /^moins$/,
    to: /^(a|jusqu)$/,
    after: new RegExp(`^${OF_FUEL} (?:(?:de|en) )?moins( |$)`),
  },
  en: {
    verb: /^(remove|reduce|drop|cut|lower|decrease|subtract|off)$/,
    minus: /^(minus|less)$/,
    to: /^to$/,
    after: new RegExp(`^${OF_FUEL} (?:less|fewer|off|out)( |$)`),
  },
  es: {
    verb: /^(quita|quitar|quitame|quite|reduce|reducir|reduzca|baja|bajar|resta|restar)$/,
    minus: /^menos$/,
    to: /^(a|hasta)$/,
    after: new RegExp(`^${OF_FUEL} (?:de )?menos( |$)`),
  },
  de: {
    verb: /^(entferne|entfernen|reduzier|reduziere|reduzieren|senk|senke|senken|verringer|verringere|verringern)$/,
    minus: /^minus$/,
    to: /^(auf|bis)$/,
    after: new RegExp(`^${OF_FUEL} (?:weniger|raus|weg|runter|ab|rausnehmen|entfernen|reduzieren|abziehen)( |$)`),
  },
  it: {
    verb: /^(togli|togliere|toglimi|rimuovi|rimuovere|riduci|ridurre|abbassa|abbassare|diminuisci|diminuire|leva|levare)$/,
    minus: /^meno$/,
    to: /^(a|fino)$/,
    after: new RegExp(`^${OF_FUEL} (?:(?:in|di) )?meno( |$)`),
  },
  pt: {
    verb: /^(tira|tirar|tire|remove|remover|remova|reduz|reduzir|reduza|diminui|diminuir|diminua|baixa|baixar|baixe|retira|retirar|retire)$/,
    minus: /^menos$/,
    to: /^(para|pra|ate)$/,
    after: new RegExp(`^${OF_FUEL} (?:(?:a|de) )?menos( |$)`),
  },
  ru: {
    verb: latinRx("^(?:убери|убрать|уберите|убавь|убавить|уменьши|уменьшить|снизь|снизить|сними|вычти|отними)$"),
    minus: latinRx("^минус$"),
    to: latinRx("^до$"),
    after: latinRx("^(?: (?:топлива|бензина|энергии))? (?:меньше|убери|убрать|убавь)( |$)"),
  },
  pl: {
    verb: /^(odejmij|odjac|ujmij|zmniejsz|zmniejszyc|usun|usunac|zdejmij|obniz|obnizyc|zabierz)$/,
    minus: /^minus$/,
    to: /^do$/,
    after: /^(?: (?:paliwa|benzyny|energii))? (?:mniej|odejmij|usun)( |$)/,
  },
  nl: {
    verb: /^(verminder|verminderen|verlaag|verlagen|verwijder|verwijderen)$/,
    minus: /^(min|minus)$/,
    to: /^(naar|tot|op)$/,
    after: new RegExp(`^${OF_FUEL} (?:minder|eraf|eruit|er af|er uit|af|weg)( |$)`),
  },
};

/** Mots qui séparent deux demandes : le verbe d'avant ne porte plus sur la quantité. */
const BREAK = /^(~|et|puis|mais|and|then|but|y|luego|pero|und|dann|aber|e|poi|ma|depois|mas|i|potem|ale|no|en|dan|maar|a|zatem)$/;

/**
 * La quantité qui commence à `at` (longueur `len`) est-elle à retirer ? `add` reconnaît
 * les verbes d'ajout (« mets », « change ») : passé l'un d'eux, le verbe plus loin ne
 * porte plus sur elle (« enlève les pneus pluie, mets 10 litres »).
 */
export function takesAway(norm: string, at: number, len: number, lang: string, add: (word: string) => boolean): boolean {
  const L = LESS[(lang || "en").slice(0, 2).toLowerCase()] ?? LESS.en;
  if (L.after.test(norm.slice(at + len).replace(/^(?! )/, " ").trimEnd())) return true;
  const before = norm.slice(0, at).trim().split(" ").filter(Boolean);
  const last = before[before.length - 1] ?? "";
  if (L.to.test(last)) return false;
  if (L.minus.test(last)) return true;
  for (let i = before.length - 1, n = 0; i >= 0 && n < 5; i--, n++) {
    if (L.verb.test(before[i])) return true;
    if (BREAK.test(before[i]) || add(before[i])) return false;
  }
  return false;
}
