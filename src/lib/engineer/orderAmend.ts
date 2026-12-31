/**
 * Ordre du stand déjà relu, puis repris (module pur) : « 35 en fait », « non, 35 »,
 * « actually 35 », « rajoute 10 litres ».
 *
 * Un nombre seul n'était pas compris : l'ancien ordre attendait toujours, et le « oui »
 * suivant l'écrivait. Et « rajoute 10 litres » relisait « je mets 10 litres » (audit du
 * 31/12, R-4 et R-7). Le nouvel ordre est relu, comme les autres. Texte normalisé.
 */

import { latinRx } from "@/lib/latinize";

interface AmendLex {
  /** Mots de reprise : il en faut un. « 8 » seul est souvent un « oui » mal transcrit. */
  fix: RegExp;
  /** Mots qui peuvent les entourer sans rien changer au sens. */
  fill: RegExp;
}

const AMEND: Record<string, AmendLex> = {
  fr: { fix: /\b(?:en fait|(?:je )?(?:voulais|veux) dire|non|nan|plutot|pardon|enfin|finalement|erreur|correction|attends|attendez)\b/g, fill: /^(?:mets|met|mettez|remets|fais|on|a|de|d|et|mais|euh|oh|ah|bah|ben|moi|c|est|ca|sera)$/ },
  en: { fix: /\b(?:i mean(?:t)?|make (?:it|that)|scratch that|no|nope|actually|rather|sorry|wait|correction|instead)\b/g, fill: /^(?:put|set|to|a|the|uh|um|er|and|but|oh|ok|okay|it|that|please)$/ },
  es: { fix: /\b(?:en realidad|quiero decir|quise decir|mas bien|no|mejor|perdon|digo|espera)\b/g, fill: /^(?:pon|ponme|a|de|y|pero|que|sean|eh|son)$/ },
  de: { fix: /\b(?:ich mein(?:e|te)|nein|nee|ne|doch|eigentlich|lieber|sorry|entschuldigung|warte|korrektur|besser|stattdessen)\b/g, fill: /^(?:mach|nimm|auf|und|aber|ah|bitte|dann|mal|gib|setz)$/ },
  it: { fix: /\b(?:in realta|volevo dire|voglio dire|no|anzi|meglio|scusa|aspetta|intendevo|piuttosto)\b/g, fill: /^(?:metti|mettine|fai|facciamo|a|di|ma|e)$/ },
  pt: { fix: /\b(?:na verdade|que(?:r|ro|ria) dizer|nao|alias|melhor|desculpa|espera|digo|afinal)\b/g, fill: /^(?:poe|coloca|bota|mete|faz|a|de|mas|e|para)$/ },
  ru: { fix: latinRx("\\b(?:на самом деле|вообще то|нет|лучше|точнее|вернее|извини|погоди|подожди)\\b", "g"), fill: latinRx("^(?:давай|поставь|залей|сделай|а|и|но|ну)$") },
  pl: { fix: /\b(?:to znaczy|nie|raczej|lepiej|wlasciwie|przepraszam|sorry|czekaj|znaczy|jednak)\b/g, fill: /^(?:daj|ustaw|niech|bedzie|a|i|ale|no|wlej|zrob)$/ },
  nl: { fix: /\b(?:ik bedoel(?:de)?|nee|neen|eigenlijk|liever|sorry|wacht|toch|beter|correctie)\b/g, fill: /^(?:doe|maar|zet|op|en|maak|er|van|dan)$/ },
};

const LITRE = /^(?:l|lit(?:re|er|ro)s?|litri|litr\w*)$/;
const PCT = /^(?:pour|pourcent|per|percent|por|cent|cento|ciento|pro[zc]ent\w*|prot?sent\w*)$/;

/** Nouvelle quantité, seule dans la phrase avec un mot de reprise ; `unit` absent : celle de l'ordre. */
export function amendedAmount(norm: string, lang: string): { value: number; unit?: "l" | "pct" } | null {
  const L = AMEND[(lang || "en").slice(0, 2).toLowerCase()] ?? AMEND.en;
  const words = norm.replace(L.fix, " # ").trim().split(/\s+/);
  if (!words.includes("#") || words.length > 8) return null;
  let value: number | null = null;
  let unit: "l" | "pct" | undefined;
  for (const w of words) {
    if (/^\d{1,3}$/.test(w)) {
      if (value != null) return null;
      value = Number(w);
    } else if (value != null && LITRE.test(w)) unit = "l";
    else if (value != null && PCT.test(w)) unit = "pct";
    else if (w !== "#" && !L.fill.test(w)) return null;
  }
  if (!value || (unit === "pct" && value > 100)) return null;
  return unit ? { value, unit } : { value };
}

interface MoreLex {
  /** Verbe ou mot d'ajout, avant la quantité dans la même proposition. */
  before: RegExp;
  /** Préposition d'un niveau visé (« augmente à 40 litres »). */
  to: RegExp;
  /** « De plus », « more », juste après la quantité. */
  after: RegExp;
}

const MORE: Record<string, MoreLex> = {
  fr: { before: /^(?:r?ajoute(?:s|z|r)?|augmente(?:s|z|r)?|encore)$/, to: /^(?:a|jusqu)$/, after: /^(?: (?:d |de |du |de l )?(?:essence|carburant|energie))? (?:de|en) plus(?: |$)/ },
  en: { before: /^(?:add|adding|increase|another|extra|additional)$/, to: /^to$/, after: /^(?: (?:of )?(?:fuel|petrol|gas|energy))? (?:more|extra|on top)(?: |$)/ },
  es: { before: /^(?:anade|anadir|agrega|agregar|suma|sumar|aumenta|aumentar|otros)$/, to: /^(?:a|hasta)$/, after: /^(?: de (?:gasolina|combustible|energia))? (?:de )?mas(?: |$)/ },
  de: { before: /^(?:erhoh|erhohe|erhohen|weitere|zusatzlich|noch)$/, to: /^(?:auf|bis)$/, after: /^(?: (?:sprit|benzin|kraftstoff|energie))? (?:mehr|dazu|extra|zusatzlich|drauf)(?: |$)/ },
  it: { before: /^(?:aggiungi|aggiungere|aggiungine|aumenta|aumentare|altri|ancora)$/, to: /^(?:a|fino)$/, after: /^(?: di (?:benzina|carburante|energia))? (?:(?:in|di) )?piu(?: |$)/ },
  pt: { before: /^(?:adiciona|adicionar|acrescenta|acrescentar|aumenta|aumentar|mais|outros)$/, to: /^(?:para|pra|ate)$/, after: /^(?: de (?:gasolina|combustivel|energia))? (?:a )?mais(?: |$)/ },
  ru: { before: latinRx("^(?:добавь|добавить|прибавь|прибавить|увеличь|увеличить|еще)$"), to: latinRx("^до$"), after: latinRx("^(?: (?:топлива|бензина|энергии))? (?:больше|сверху)(?: |$)") },
  pl: { before: /^(?:dodaj|dodac|dorzuc|zwieksz|zwiekszyc|jeszcze)$/, to: /^do$/, after: /^(?: (?:paliwa|benzyny|energii))? (?:wiecej|ekstra)(?: |$)/ },
  nl: { before: /^(?:verhoog|verhogen|extra|nog)$/, to: /^(?:naar|tot|op)$/, after: /^(?: (?:brandstof|benzine|energie))? (?:meer|extra|erbij)(?: |$)/ },
};

/** Mots qui séparent deux demandes : l'ajout d'avant ne porte plus sur la quantité. */
const BREAK = /^(?:~|et|puis|mais|and|then|but|y|luego|pero|und|dann|aber|poi|ma|depois|mas|i|potem|ale|no|en|dan|maar|zatem)$/;

/** « 10 more litres », « 10 extra liter » → « 10 litres more » : la quantité garde son unité à côté. */
export const amountFirst = (norm: string): string =>
  norm.replace(/\b(\d+(?: \d+)?) (more|extra|additional|weitere|zusatzliche|otros|altri|mais) (l|lit(?:re|er|ro)s?|litri|gallons?|percent|per cent)\b/g, "$1 $3 $2");

/** La quantité qui commence à `at` (longueur `len`) s'ajoute-t-elle à ce qui est prévu ? */
export function addsMore(norm: string, at: number, len: number, lang: string): boolean {
  const L = MORE[(lang || "en").slice(0, 2).toLowerCase()] ?? MORE.en;
  if (L.after.test(norm.slice(at + len).replace(/^(?! )/, " ").trimEnd())) return true;
  const before = norm.slice(0, at).trim().split(" ").filter(Boolean);
  if (L.to.test(before[before.length - 1] ?? "")) return false;
  for (let i = before.length - 1, n = 0; i >= 0 && n < 4; i--, n++) {
    if (L.before.test(before[i])) return true;
    if (BREAK.test(before[i])) return false;
  }
  return false;
}
