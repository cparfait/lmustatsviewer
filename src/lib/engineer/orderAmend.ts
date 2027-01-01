/**
 * Ordre du stand déjà relu, puis repris (module pur) : « 35 en fait », « non, 35 »,
 * « actually 35 », « rajoute 10 litres ».
 *
 * Un nombre seul n'était pas compris : l'ancien ordre attendait toujours, et le « oui »
 * suivant l'écrivait. Et « rajoute 10 litres » relisait « je mets 10 litres » (audit du
 * 31/12, R-4 et R-7). Le nouvel ordre est relu, comme les autres. Texte normalisé.
 *
 * « Mets-en 30 » (un verbe suffit, la quantité sans unité ne peut viser que l'ordre qui
 * attend) et « la moitié suffit » (la moitié de **cet ordre**, pas du réservoir : « la moitié
 * du réservoir » reste lu par `pitRequest.ts`) : D-140.
 */

import { latinize, latinRx } from "@/lib/latinize";

interface AmendLex {
  /** Mots de reprise : il en faut un. « 8 » seul est souvent un « oui » mal transcrit. */
  fix: RegExp;
  /** Verbe d'ordre : suffit devant un nombre sans unité (« mets-en 30 »). */
  verb: RegExp;
  /** « Seulement », « que » : comme un verbe, suffit devant un nombre sans unité (« seulement 25 »). */
  only: RegExp;
  /** Mots qui peuvent les entourer sans rien changer au sens. */
  fill: RegExp;
  /** « La moitié ». */
  half: RegExp;
  /** Mots qui n'accompagnent que « la moitié » (« suffit », « de ça »). */
  enough: RegExp;
}

const AMEND: Record<string, AmendLex> = {
  fr: { fix: /\b(?:en fait|(?:je )?(?:voulais|veux) dire|non|nan|plutot|pardon|enfin|finalement|erreur|correction|attends|attendez)\b/g,
    verb: /^(?:mets|met|mettez|remets|fais|mettre)$/, fill: /^(?:en|on|a|de|d|et|mais|euh|oh|ah|bah|ben|moi|c|est|ca|sera)$/,
    only: /^(?:seulement|que|qu|juste|uniquement)$/,
    half: /\b(?:la )?moitie\b/, enough: /^(?:suffit|suffira|suffirait|seulement|juste|va|bon|plus|que|qu|la|cela|assez)$/ },
  en: { fix: /\b(?:i mean(?:t)?|make (?:it|that)|scratch that|no|nope|actually|rather|sorry|wait|correction|instead)\b/g,
    verb: /^(?:put|set)$/, fill: /^(?:to|a|the|uh|um|er|and|but|oh|ok|okay|it|that|please|in)$/,
    only: /^(?:only|just)$/,
    half: /\bhalf\b/, enough: /^(?:is|s|will|do|ll|enough|plenty|just|only|of|them|fine|be|would|should)$/ },
  es: { fix: /\b(?:en realidad|quiero decir|quise decir|mas bien|no|mejor|perdon|digo|espera)\b/g,
    verb: /^(?:pon|ponme|ponle|echa|echale)$/, fill: /^(?:a|de|y|pero|que|sean|eh|son)$/,
    only: /^(?:solo|solamente|unicamente)$/,
    half: /\b(?:la )?mitad\b/, enough: /^(?:basta|con|es|suficiente|solo|eso|la|vale|sobra|llega)$/ },
  de: { fix: /\b(?:ich mein(?:e|te)|nein|nee|ne|doch|eigentlich|lieber|sorry|entschuldigung|warte|korrektur|besser|stattdessen)\b/g,
    verb: /^(?:mach|nimm|gib|setz|tank|tanke|tanken)$/, fill: /^(?:auf|und|aber|ah|bitte|dann|mal|rein)$/,
    only: /^(?:nur|bloss)$/,
    half: /\b(?:die )?halfte\b/, enough: /^(?:reicht|genugt|nur|davon|ist|genug|langt|die)$/ },
  it: { fix: /\b(?:in realta|volevo dire|voglio dire|no|anzi|meglio|scusa|aspetta|intendevo|piuttosto)\b/g,
    verb: /^(?:metti|mettine|mettici|fai|facciamo)$/, fill: /^(?:a|di|ma|e|ne)$/,
    only: /^(?:solo|soltanto|solamente)$/,
    half: /\b(?:la )?meta\b/, enough: /^(?:basta|solo|sufficiente|quello|questo|la|va|bene|soltanto)$/ },
  pt: { fix: /\b(?:na verdade|que(?:r|ro|ria) dizer|nao|alias|melhor|desculpa|espera|digo|afinal)\b/g,
    verb: /^(?:poe|coloca|bota|mete|faz)$/, fill: /^(?:a|de|mas|e|para)$/,
    only: /^(?:so|somente|apenas)$/,
    half: /\b(?:a )?metade\b/, enough: /^(?:basta|chega|so|disso|suficiente|da|apenas|somente)$/ },
  ru: { fix: latinRx("\\b(?:на самом деле|вообще то|нет|лучше|точнее|вернее|извини|погоди|подожди)\\b", "g"),
    verb: latinRx("^(?:поставь|залей|сделай|давай)$"), fill: latinRx("^(?:а|и|но|ну)$"),
    only: latinRx("^(?:только|всего)$"),
    half: latinRx("\\bполовин(?:а|у|ы)\\b"), enough: latinRx("^(?:хватит|достаточно|только|этого|будет|от)$") },
  pl: { fix: /\b(?:to znaczy|nie|raczej|lepiej|wlasciwie|przepraszam|sorry|czekaj|znaczy|jednak)\b/g,
    verb: /^(?:daj|ustaw|wlej|zrob)$/, fill: /^(?:niech|bedzie|a|i|ale|no)$/,
    only: /^(?:tylko|jedynie)$/,
    half: /\bpolow(?:a|e|y)\b/, enough: /^(?:wystarczy|starczy|tylko|tego|z)$/ },
  nl: { fix: /\b(?:ik bedoel(?:de)?|nee|neen|eigenlijk|liever|sorry|wacht|toch|beter|correctie)\b/g,
    verb: /^(?:doe|zet|maak)$/, fill: /^(?:maar|op|en|er|van|dan|in)$/,
    only: /^(?:alleen|maar|slechts)$/,
    half: /\b(?:de )?helft\b/, enough: /^(?:is|genoeg|volstaat|alleen|daarvan|slechts|de|goed)$/ },
};

const LITRE = /^(?:l|lit(?:re|er|ro)s?|litri|litr\w*)$/;
const PCT = /^(?:pour|pourcent|per|percent|por|cent|cento|ciento|pro[zc]ent\w*|prot?sent\w*)$/;

export type Amended = { value: number; unit?: "l" | "pct" } | { half: true };

/**
 * Nouvelle quantité, seule dans la phrase avec un mot de reprise ou un verbe d'ordre ; `unit`
 * absent : celle de l'ordre. Un verbe et une unité (« mets 30 litres ») font un ordre entier,
 * qui remplace l'ancien (D-122) : pas une correction. À n'appeler que si un ordre attend.
 */
export function amendedAmount(norm: string, lang: string): Amended | null {
  const L = AMEND[(lang || "en").slice(0, 2).toLowerCase()] ?? AMEND.en;
  const words = norm.replace(L.half, " ½ ").replace(L.fix, " # ").trim().split(/\s+/);
  if (words.length > 8) return null;
  const verb = words.some((w) => L.verb.test(w) || L.only.test(w));
  if (words.includes("½")) return words.every((w) => w === "½" || w === "#" || [L.verb, L.fill, L.enough].some((re) => re.test(w))) ? { half: true } : null;
  const fix = words.includes("#");
  if (!fix && !verb) return null;
  let value: number | null = null;
  let unit: "l" | "pct" | undefined;
  for (const w of words) {
    if (/^\d{1,3}$/.test(w)) {
      if (value != null) return null;
      value = Number(w);
    } else if (value != null && LITRE.test(w)) unit = "l";
    else if (value != null && PCT.test(w)) unit = "pct";
    else if (w !== "#" && !L.fill.test(w) && !L.verb.test(w) && !L.only.test(w)) return null;
  }
  if (!value || (unit === "pct" && value > 100) || (unit && !fix)) return null;
  return unit ? { value, unit } : { value };
}

/**
 * « Finalement garde les pneus et mets-en seulement 25 » : une quantité corrigée **et** autre
 * chose dans la même phrase (D-141). Découpes possibles, la plus longue quantité d'abord ;
 * l'appelant garde celle dont le reste est un ordre sans essence. L'un ou l'autre en premier.
 */
export function amendedWithRest(norm: string, lang: string): { amount: Amended; rest: string }[] {
  const w = norm.split(" ").filter(Boolean);
  if (w.length < 4 || w.length > 20) return [];
  const out: { amount: Amended; rest: string }[] = [];
  for (let i = 2; i < w.length; i++) {
    const amount = amendedAmount(w.slice(i).join(" "), lang);
    if (amount) out.push({ amount, rest: w.slice(0, i).join(" ") });
  }
  for (let i = w.length - 2; i > 0; i--) {
    const amount = amendedAmount(w.slice(0, i).join(" "), lang);
    if (amount) out.push({ amount, rest: w.slice(i).join(" ") });
  }
  return out;
}

/** Ce qui suit la nouvelle quantité quand on remplace : « à la place », « instead »… */
const INSTEAD: Record<string, string> = {
  fr: "a la place|plutot", en: "instead|rather", es: "en su lugar|en vez|mejor", de: "stattdessen|dafur|lieber", it: "al suo posto|al posto|invece",
  pt: "no lugar|em vez disso|em vez", ru: latinize("вместо этого|вместо|взамен"), pl: "zamiast tego|zamiast|w zamian", nl: "in plaats daarvan|in plaats|ervoor",
};
const UNIT = "l|lit(?:re|er|ro)s?|litri|litr\\w*|gallons?|pour ?cent|per ?cent|por ?ciento|por ?cento|per ?cento|pro[zc]ent\\w*|prot?sent\\w*";

/**
 * « Enlève 10 litres et mets 30 à la place » : 30 litres, pas 10 de moins (D-140). Le second
 * nombre, sans unité, prend celle du premier ; il finit la phrase ou « à la place » le suit,
 * pour ne pas lire « et mets 4 pneus ».
 */
export function carryUnit(norm: string, lang: string): string {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  const L = AMEND[l] ?? AMEND.en;
  const verbs = L.verb.source.replace(/^\^|\$$/g, "");
  const re = new RegExp(`(?<= |^)(\\d{1,3}) (${UNIT}) ((?:[^\\d ]+ ){0,3}?${verbs} (?:(?:en|er|ne|in) )?)(\\d{1,3})(?= (?:${INSTEAD[l] ?? INSTEAD.en})(?: |$)|$)`);
  return norm.replace(re, "$1 $2 $3$4 $2");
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
