/**
 * Mots de liaison de la synthèse vocale, par langue (module pur) : partagés par
 * la normalisation de `voice.ts` (« 0.5 » → « 0 virgule 5 ») et par l'assemblage
 * des annonces chiffrées (`cloudVoiceSegments.ts`), qui doivent dire la même chose.
 */

export interface TtsWords {
  decimal: string;
  /** Séparateur d'un numéro de version (« 1.4.2 » → « 1 point 4 point 2 »), jamais « virgule ». */
  point: string;
  seconds: string;
  kmh: string;
  /** Unités impériales écrites en symboles (« 132 mph », « 50 ft », « 5 gal »). */
  mph: string;
  feet: string;
  gallons: string;
  plus: string;
  minus: string;
  degrees: string;
  percent: string;
}

export const TTS_WORDS: Record<string, TtsWords> = {
  fr: { point: "point", decimal: "virgule", seconds: "secondes", kmh: "kilomètres heure", mph: "miles à l'heure", feet: "pieds", gallons: "gallons", plus: "plus", minus: "moins", degrees: "degrés", percent: "pour cent" },
  en: { point: "point", decimal: "point", seconds: "seconds", kmh: "kilometers per hour", mph: "miles per hour", feet: "feet", gallons: "gallons", plus: "plus", minus: "minus", degrees: "degrees", percent: "percent" },
  es: { point: "punto", decimal: "coma", seconds: "segundos", kmh: "kilómetros por hora", mph: "millas por hora", feet: "pies", gallons: "galones", plus: "más", minus: "menos", degrees: "grados", percent: "por ciento" },
  de: { point: "Punkt", decimal: "Komma", seconds: "Sekunden", kmh: "Kilometer pro Stunde", mph: "Meilen pro Stunde", feet: "Fuß", gallons: "Gallonen", plus: "plus", minus: "minus", degrees: "Grad", percent: "Prozent" },
  it: { point: "punto", decimal: "virgola", seconds: "secondi", kmh: "chilometri orari", mph: "miglia orarie", feet: "piedi", gallons: "galloni", plus: "più", minus: "meno", degrees: "gradi", percent: "per cento" },
  pt: { point: "ponto", decimal: "vírgula", seconds: "segundos", kmh: "quilômetros por hora", mph: "milhas por hora", feet: "pés", gallons: "galões", plus: "mais", minus: "menos", degrees: "graus", percent: "por cento" },
  // Formes par défaut : décimales pour les secondes (« 0,5 секунды »), grands entiers ailleurs.
  // Nombre connu : `unitWord` donne la forme accordée.
  ru: { point: "точка", decimal: "запятая", seconds: "секунды", kmh: "километров в час", mph: "миль в час", feet: "футов", gallons: "галлонов", plus: "плюс", minus: "минус", degrees: "градусов", percent: "процентов" },
  pl: { point: "kropka", decimal: "przecinek", seconds: "sekundy", kmh: "kilometrów na godzinę", mph: "mil na godzinę", feet: "stóp", gallons: "galonów", plus: "plus", minus: "minus", degrees: "stopni", percent: "procent" },
  nl: { point: "punt", decimal: "komma", seconds: "seconden", kmh: "kilometer per uur", mph: "mijl per uur", feet: "voet", gallons: "gallon", plus: "plus", minus: "min", degrees: "graden", percent: "procent" },
};

/** Mots de liaison de `lang` (code 2 lettres ou BCP-47), anglais par défaut. */
export function ttsWords(lang: string): TtsWords {
  return TTS_WORDS[(lang || "en").slice(0, 2).toLowerCase()] ?? TTS_WORDS.en;
}

export type TtsUnit = "seconds" | "kmh" | "degrees" | "percent";

/** Unités qui se déclinent après un nombre : un, deux à quatre, cinq et plus, décimale. */
const UNIT_FORMS: Record<string, Record<TtsUnit, [one: string, few: string, many: string, decimal: string]>> = {
  ru: {
    seconds: ["секунда", "секунды", "секунд", "секунды"],
    kmh: ["километр в час", "километра в час", "километров в час", "километра в час"],
    degrees: ["градус", "градуса", "градусов", "градуса"],
    percent: ["процент", "процента", "процентов", "процента"],
  },
  pl: {
    seconds: ["sekunda", "sekundy", "sekund", "sekundy"],
    kmh: ["kilometr na godzinę", "kilometry na godzinę", "kilometrów na godzinę", "kilometra na godzinę"],
    degrees: ["stopień", "stopnie", "stopni", "stopnia"],
    percent: ["procent", "procent", "procent", "procent"],
  },
  // Néerlandais : singulier après 1 seulement (« 1 seconde », « 1,2 seconden »).
  nl: {
    seconds: ["seconde", "seconden", "seconden", "seconden"],
    kmh: ["kilometer per uur", "kilometer per uur", "kilometer per uur", "kilometer per uur"],
    degrees: ["graad", "graden", "graden", "graden"],
    percent: ["procent", "procent", "procent", "procent"],
  },
};

/**
 * Unité accordée avec le nombre `num` (« 3 », « 0.5 », « 1,2 ») : « 1 секунда », « 3
 * секунды », « 5 секунд », « 21 секунда » mais « 21 sekund ». Langue sans déclinaison :
 * le mot de `TTS_WORDS`.
 */
export function unitWord(lang: string, unit: TtsUnit, num: string): string {
  const code = (lang || "en").slice(0, 2).toLowerCase();
  const forms = UNIT_FORMS[code]?.[unit];
  if (!forms) return ttsWords(lang)[unit];
  if (/[.,]\d/.test(num)) return forms[3];
  const n = Math.abs(parseInt(num.replace(/[^\d]/g, ""), 10) || 0);
  const d = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 14;
  if (code === "ru" ? d === 1 && !teen : n === 1) return forms[0];
  return d >= 2 && d <= 4 && !teen ? forms[1] : forms[2];
}

/** Toutes les formes d'une unité (morceaux à préparer), sans doublon. */
export function unitForms(lang: string, unit: TtsUnit): string[] {
  const forms = UNIT_FORMS[(lang || "en").slice(0, 2).toLowerCase()]?.[unit];
  return forms ? [...new Set(forms)] : [ttsWords(lang)[unit]];
}

/** Sigles de course épelés comme on les dit, par langue (avant ou après `normalizeForTts`, avant `spokenNumbers`). */
const SIGLES: Record<string, [RegExp, string][]> = {
  ru: [
    [/\bLMGT ?(?=\d|\s|$)/g, "эл-эм джи-ти "],
    [/\bLMP ?(?=\d|\s|$)/g, "эл-эм-пэ "],
    [/\b(?:LMDh|L M D H)\b/g, "эл-эм-дэ-аш"],
    [/\bLMH\b/g, "эл-эм-аш"],
    [/\b(?:GTE|G T E)\b/g, "джи-ти-и"],
    [/\bGT ?(?=\d|\s|$)/g, "джи-ти "],
    [/\bTC\b/g, "ти-си"],
    [/\bABS\b/g, "а-бэ-эс"],
    [/\bLMU\b/g, "эл-эм-ю"],
    [/\bP ?(?=\d|$)/g, "пи "],
  ],
  pl: [
    [/\bLMGT ?(?=\d|\s|$)/g, "el em gie te "],
    [/\bLMP ?(?=\d|\s|$)/g, "el em pe "],
    [/\bGT ?(?=\d|\s|$)/g, "gie te "],
    [/\bTC\b/g, "te ce"],
    [/\bABS\b/g, "a be es"],
    [/\bLMU\b/g, "el em u"],
  ],
  nl: [
    [/\bLMGT ?(?=\d|\s|$)/g, "el em gee tee "],
    [/\bLMP ?(?=\d|\s|$)/g, "el em pee "],
    [/\b(?:LMDh|L M D H)\b/g, "el em dee haa"],
    [/\bLMH\b/g, "el em haa"],
    [/\b(?:GTE|G T E)\b/g, "gee tee ee"],
    [/\bGT ?(?=\d|\s|$)/g, "gee tee "],
    [/\bTC\b/g, "tee see"],
    [/\bABS\b/g, "aa bee es"],
    [/\bLMU\b/g, "el em uu"],
    [/\bAI\b/g, "aa ie"],
    [/\bP ?(?=\d|$)/g, "pee "],
  ],
};

/** Sigles en toutes lettres pour la voix russe, polonaise ou néerlandaise ; texte inchangé ailleurs. */
export function spokenSigles(text: string, lang: string): string {
  const list = SIGLES[(lang || "en").slice(0, 2).toLowerCase()];
  if (!list) return text;
  return list
    .reduce((s, [re, to]) => s.replace(re, to), text)
    .replace(/ {2,}/g, " ")
    .trim();
}
