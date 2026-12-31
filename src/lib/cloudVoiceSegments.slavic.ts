/**
 * Nombres russes et polonais en toutes lettres, et accord avec le nom qui suit
 * (module pur, appelé par `cloudVoiceSegments.ts`).
 *
 * Russe : « один круг », « одна минута », « одно место », « одну минуту », « две
 * минуты » — aussi dans les composés (« двадцать одна »). Polonais : « jeden litr »,
 * « jedna minuta », « jedno okrążenie », « dwie minuty » ; « dwadzieścia jeden » est
 * invariable, mais « dwadzieścia dwie minuty » s'accorde. Génitif après « около »,
 * « do »… : « около двух кругов », « do pięciu okrążeń » (`slavicAgree`).
 */

import type { NumForm } from "@/lib/cloudVoiceSegments";
import { agreeCounts, GENITIVE } from "@/lib/slavicAgreement";
import { ttsWords } from "@/lib/ttsWords";

const RU_U = [
  "ноль", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять",
  "десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать",
];
const RU_T = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
const RU_H = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];
const RU_ONE: Record<NumForm, string> = { plain: "один", masc: "один", fem: "одна", neut: "одно", femAcc: "одну", gen: "одного", genFem: "одной" };
const RU_U_GEN = [
  "нуля", "одного", "двух", "трёх", "четырёх", "пяти", "шести", "семи", "восьми", "девяти",
  "десяти", "одиннадцати", "двенадцати", "тринадцати", "четырнадцати", "пятнадцати", "шестнадцати", "семнадцати", "восемнадцати", "девятнадцати",
];
const RU_T_GEN = ["", "", "двадцати", "тридцати", "сорока", "пятидесяти", "шестидесяти", "семидесяти", "восьмидесяти", "девяноста"];
const RU_H_GEN = ["", "ста", "двухсот", "трёхсот", "четырёхсот", "пятисот", "шестисот", "семисот", "восьмисот", "девятисот"];

const isGen = (form: NumForm) => form === "gen" || form === "genFem";
const isFem = (form: NumForm) => form === "fem" || form === "femAcc";

function ruUnit(u: number, form: NumForm): string {
  if (u === 1) return RU_ONE[form];
  if (isGen(form)) return RU_U_GEN[u];
  return u === 2 && isFem(form) ? "две" : RU_U[u];
}

const PL_U = [
  "zero", "jeden", "dwa", "trzy", "cztery", "pięć", "sześć", "siedem", "osiem", "dziewięć",
  "dziesięć", "jedenaście", "dwanaście", "trzynaście", "czternaście", "piętnaście", "szesnaście", "siedemnaście", "osiemnaście", "dziewiętnaście",
];
const PL_T = ["", "", "dwadzieścia", "trzydzieści", "czterdzieści", "pięćdziesiąt", "sześćdziesiąt", "siedemdziesiąt", "osiemdziesiąt", "dziewięćdziesiąt"];
const PL_H = ["", "sto", "dwieście", "trzysta", "czterysta", "pięćset", "sześćset", "siedemset", "osiemset", "dziewięćset"];
const PL_ONE: Record<NumForm, string> = { plain: "jeden", masc: "jeden", fem: "jedna", neut: "jedno", femAcc: "jedną", gen: "jednego", genFem: "jednej" };
const PL_U_GEN = [
  "zera", "jednego", "dwóch", "trzech", "czterech", "pięciu", "sześciu", "siedmiu", "ośmiu", "dziewięciu",
  "dziesięciu", "jedenastu", "dwunastu", "trzynastu", "czternastu", "piętnastu", "szesnastu", "siedemnastu", "osiemnastu", "dziewiętnastu",
];
const PL_T_GEN = ["", "", "dwudziestu", "trzydziestu", "czterdziestu", "pięćdziesięciu", "sześćdziesięciu", "siedemdziesięciu", "osiemdziesięciu", "dziewięćdziesięciu"];
const PL_H_GEN = ["", "stu", "dwustu", "trzystu", "czterystu", "pięciuset", "sześciuset", "siedmiuset", "ośmiuset", "dziewięciuset"];

/** Unité polonaise ; `compound` : après une dizaine ou une centaine, « jeden » ne s'accorde plus. */
function plUnit(u: number, form: NumForm, compound: boolean): string {
  if (u === 1) return compound ? "jeden" : PL_ONE[form];
  if (isGen(form)) return PL_U_GEN[u];
  return u === 2 && isFem(form) ? "dwie" : PL_U[u];
}

/** 0 à 99 ; `afterHundred` : « sto jeden okrążeń », jamais « sto jedno ». */
export function slavic99(n: number, lang: "ru" | "pl", form: NumForm, afterHundred = false): string {
  const unit = (u: number, compound: boolean) => (lang === "ru" ? ruUnit(u, form) : plUnit(u, form, compound || afterHundred));
  if (n < 10) return unit(n, false);
  const gen = isGen(form);
  if (n < 20) return (lang === "ru" ? (gen ? RU_U_GEN : RU_U) : gen ? PL_U_GEN : PL_U)[n];
  const t = (lang === "ru" ? (gen ? RU_T_GEN : RU_T) : gen ? PL_T_GEN : PL_T)[Math.floor(n / 10)];
  const u = n % 10;
  return u === 0 ? t : `${t} ${unit(u, true)}`;
}

/** Centaine (1 à 9) : seul le génitif change. */
export function slavicHundreds(h: number, lang: "ru" | "pl", form: NumForm): string {
  const gen = isGen(form);
  return (lang === "ru" ? (gen ? RU_H_GEN : RU_H) : gen ? PL_H_GEN : PL_H)[h];
}

/** Noms qui imposent l'accord du nombre qui les précède. */
export const SLAVIC_NOUN_GENDER: Record<"ru" | "pl", Partial<Record<NumForm, RegExp>>> = {
  ru: {
    femAcc: /^(минуту|секунду|десятую|сотую|тысячную|позицию|машину|остановку|шину|аварию|попытку|милю)$/i,
    fem: /^(минут[аы]?|секунд[аы]?|десят(ая|ой|ые|ых)|сот(ая|ой|ые|ых)|тысячн(ая|ой|ые|ых)|позици[яий]|машин[аы]?|останов(ка|ки|ок)|шин[аы]?|авари[яий]|попыт(ка|ки|ок)|точ(ка|ки|ек)|мил[яьи])$/i,
    neut: /^(мест(о|а)?|предупреждени[еяй]|очк(о|а|ов)|нарушени[еяй]|повреждени[еяй]|столкновени[еяй]|касани[еяй]|отличи[еяй])$/i,
    masc: /^(круг(а|ов)?|литр(а|ов)?|галлон(а|ов)?|фут(а|ов)?|градус(а|ов)?|процент(а|ов)?|метр(а|ов)?|километр(а|ов)?|час(а|ов)?|раз(а)?|пит|стинт(а|ов)?|сектор(а|ов)?|поворот(а|ов)?|штраф(а|ов)?|балл(а|ов)?|пункт(а|ов)?|щелч(ок|ка|ков)|клик(а|ов)?)$/i,
  },
  pl: {
    femAcc: /^(minutę|sekundę|dziesiątą|setną|tysięczną|pozycję|godzinę|oponę|karę|próbę|milę|stopę)$/i,
    fem: /^(minut[ay]?|sekund[ay]?|dziesiąt(a|ej|e|ych)|setn(a|ej|e|ych)|tysięczn(a|ej|e|ych)|pozycj[aei]|godzin[ay]?|opon[ay]?|kar[ay]?|prób[ay]?|różnic[aey]?|mil[aei]?|stop[ay]|stóp)$/i,
    neut: /^(okrążeni[ea]|okrążeń|kół(ko|ka|ek)|miejsc[ea]?|ostrzeżeni[ea]|ostrzeżeń|uszkodzeni[ea]|uszkodzeń|zderzeni[ea]|zderzeń)$/i,
    masc: /^(litr(a|y|ów)?|galon(a|y|ów)?|stop(ień|nie|ni|nia)|procent(y|ów)?|metr(y|ów)?|kilometr(y|ów)?|punkt(y|ów)?|raz(y)?|pit|stint(y|ów)?|zakręt(y|ów)?|sektor(y|ów)?|samochod(u|y|ów)|samochód|postój|posto(ju|je|jów)|klik(i|ów)?)$/i,
  },
};

/**
 * Texte qui suit une variable et en fait un ordinal : « 3-й круг », « 5. okrążenie ».
 * Le nombre serait dit en cardinal : phrase non assemblable, la voix lit le tout.
 */
export function slavicOrdinalAfter(after: string, lang: string): boolean {
  if (lang === "ru") return /^\s?-[а-яё]/i.test(after);
  return lang === "pl" && /^(-[a-ząćęłńóśźż]|\.\s+\p{Ll})/iu.test(after) && !/^\.\s+\p{Lu}/u.test(after);
}

/** Texte qui suit un nombre, symboles d'unité écrits en lettres (« % » → « процентов »). */
function unitsSpelled(next: string, lang: "ru" | "pl"): string {
  const w = ttsWords(lang);
  return next.replace(/^\s?%/, ` ${w.percent}`).replace(/^\s?°\s?[CF](?![a-z])/, ` ${w.degrees}`);
}

/** `next` accordé avec `num`, placé entre `prev` et lui (même règle que l'affichage et la voix). */
function agreed(prev: string, num: string, next: string, lang: "ru" | "pl"): string {
  const s = agreeCounts(`${prev}${num}${next}`, lang);
  return s.startsWith(`${prev}${num}`) ? s.slice(prev.length + num.length) : next;
}

/** Numéro de virage (« В повороте 2 машина… ») : une étiquette, le nom qui suit n'est pas compté. */
const LABEL_BEFORE = /(?:поворот[а-я]*|zakręt[a-z]*|zakręcie)\s+$/i;

/** « из 40 », « z 5 » : génitif même sans nom compté derrière. « niż 5 » garde le nominatif. */
const genitiveBefore = (prev: string, lang: "ru" | "pl") => {
  const word = /(\p{L}+)\s+$/u.exec(prev)?.[1].toLowerCase();
  return !!word && word !== "niż" && GENITIVE[lang].includes(word);
};

/**
 * Accord d'un nombre et du texte fixe qui le suit dans un gabarit : « осталось {{n}}
 * кругов » avec 3 → « три », « круга » ; « около {{n}} кругов » avec 2 → « двух »,
 * « кругов ». `form(after)` : genre du nom (`formBefore`).
 */
export function slavicAgree(
  prev: string,
  num: string,
  next: string,
  lang: "ru" | "pl",
  form: (after: string) => NumForm,
): { next: string; form: NumForm } {
  if (LABEL_BEFORE.test(prev)) return { next, form: "plain" };
  const spelled = unitsSpelled(next, lang);
  const text = agreed(prev, num, spelled, lang);
  const gender = form(text);
  // Génitif : après la préposition, 2 et 5 prennent la même forme du nom, pas sans elle.
  const genitive =
    (genitiveBefore(prev, lang) && !spelled.startsWith(` ${ttsWords(lang).decimal} `)) ||
    (agreed(prev, "2", spelled, lang) === agreed(prev, "5", spelled, lang) &&
      agreed("", "2", spelled, lang) !== agreed("", "5", spelled, lang));
  return { next: text, form: !genitive ? gender : isFem(gender) ? "genFem" : "gen" };
}

/** Toutes les formes que peut prendre le texte fixe après un nombre (reconnaissance, préparation). */
export function slavicNextForms(prev: string, next: string, lang: "ru" | "pl"): string[] {
  const spelled = unitsSpelled(next, lang);
  return [...new Set([next, ...["1", "2", "5", "1.5"].map((n) => agreed(prev, n, spelled, lang))])];
}
