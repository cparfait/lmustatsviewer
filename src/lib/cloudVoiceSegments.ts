/**
 * Annonces chiffrées de la voix en ligne, **assemblées** à partir de morceaux
 * enregistrés une fois (module pur, testé par `radio.suite.ts`).
 *
 * Une phrase avec un chiffre (« Carburant : environ 2 tours restants ») n'est
 * jamais la même d'une course à l'autre : impossible de la préparer telle
 * quelle. On la reconnaît donc parmi les gabarits d'annonces (personnalisés
 * compris), on la découpe en parties fixes (« Carburant : environ », « tours
 * restants ») et en nombres dits en toutes lettres (« deux »), et chaque morceau
 * est lu dans le cache disque de la voix en ligne (« Préparer la voix »). La
 * lecture recolle les morceaux (`joinPcm`) : sans réseau, donc sans délai.
 *
 * Non assemblable (→ Piper, ou en direct pour l'information) : noms propres et
 * textes libres (pilote, repère…), nombres au-delà de 999, ordinaux
 * collés (« 3ᵉ »), et toute phrase qu'aucun gabarit ne reconnaît. Exceptions, dont
 * la liste est connue : le nom du circuit de l'accueil (`namePieces`) et le nom de
 * classe dit à la radio (`{{cls}}` : « Hypercar », « LMP2 »…, `classPieces`).
 */

import { splitVariants } from "@/lib/engineer/variants";
import { nl99, nlHundreds, nlNext } from "@/lib/cloudVoiceSegments.nl";
import { slavic99, slavicAgree, slavicHundreds, slavicNextForms, slavicOrdinalAfter, SLAVIC_NOUN_GENDER } from "@/lib/cloudVoiceSegments.slavic";
import { ttsWords, unitForms, unitWord } from "@/lib/ttsWords";

// ── Nombres en toutes lettres ────────────────────────────────────────────────

/**
 * Accord du nombre avec le nom qui suit : `plain` = nombre seul (« P un »,
 * « eins »), `masc` / `fem` = devant un nom (« un tour », « une minute »,
 * « una vuelta », « eine Runde »). Ne change que les nombres finissant par 1
 * (et par 2 en portugais : « duas voltas »). Russe et polonais seulement : `neut`
 * (« одно место », « jedno okrążenie »), `femAcc` (« через одну минуту », « za jedną
 * minutę ») et génitif (`gen` : « около двух кругов », `genFem` : « около одной минуты ») ;
 * ailleurs ces formes ne sont jamais demandées.
 */
export type NumForm = "plain" | "masc" | "fem" | "neut" | "femAcc" | "gen" | "genFem";

const FR_U = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
  "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf",
];
const FR_T = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

function fr99(n: number, form: NumForm): string {
  const one = form === "fem" ? "une" : "un";
  if (n < 20) return n === 1 ? one : FR_U[n];
  if (n < 70) {
    const t = FR_T[Math.floor(n / 10)];
    const u = n % 10;
    return u === 0 ? t : u === 1 ? `${t}-et-${one}` : `${t}-${FR_U[u]}`;
  }
  if (n < 80) return n === 71 ? "soixante-et-onze" : `soixante-${FR_U[n - 60]}`;
  const u = n - 80;
  return u === 0 ? "quatre-vingts" : `quatre-vingt-${u === 1 ? one : FR_U[u]}`;
}

const EN_U = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const EN_T = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function en99(n: number): string {
  if (n < 20) return EN_U[n];
  const u = n % 10;
  return u === 0 ? EN_T[Math.floor(n / 10)] : `${EN_T[Math.floor(n / 10)]}-${EN_U[u]}`;
}

const ES_U = [
  "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete",
  "veintiocho", "veintinueve",
];
const ES_T = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const ES_ONE: Record<NumForm, string> = { plain: "uno", masc: "un", fem: "una", neut: "uno", femAcc: "una", gen: "uno", genFem: "una" };

function es99(n: number, form: NumForm): string {
  if (n === 1) return ES_ONE[form];
  if (n === 21) return form === "masc" ? "veintiún" : form === "fem" ? "veintiuna" : "veintiuno";
  if (n < 30) return ES_U[n];
  const u = n % 10;
  const t = ES_T[Math.floor(n / 10)];
  return u === 0 ? t : `${t} y ${u === 1 ? ES_ONE[form] : ES_U[u]}`;
}

const IT_U = [
  "zero", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove",
  "dieci", "undici", "dodici", "tredici", "quattordici", "quindici", "sedici", "diciassette", "diciotto", "diciannove",
];
const IT_T = ["", "", "venti", "trenta", "quaranta", "cinquanta", "sessanta", "settanta", "ottanta", "novanta"];
const IT_ONE: Record<NumForm, string> = { plain: "uno", masc: "un", fem: "una", neut: "uno", femAcc: "una", gen: "uno", genFem: "una" };

function it99(n: number, form: NumForm): string {
  if (n === 1) return IT_ONE[form];
  if (n < 20) return IT_U[n];
  const u = n % 10;
  const t = IT_T[Math.floor(n / 10)];
  if (u === 0) return t;
  // Élision devant « uno » / « otto » (ventuno, trentotto) ; « tré » accentué en fin de mot.
  const base = u === 1 || u === 8 ? t.slice(0, -1) : t;
  return `${base}${u === 3 ? "tré" : u === 1 && form === "fem" ? "una" : IT_U[u]}`;
}

const PT_U = [
  "zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove",
  "dez", "onze", "doze", "treze", "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove",
];
const PT_T = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];

/** Portugais : « um / uma » et « dois / duas » s'accordent (aussi dans « vinte e duas »). */
function ptUnit(u: number, form: NumForm): string {
  if (form === "fem" && u === 1) return "uma";
  if (form === "fem" && u === 2) return "duas";
  return PT_U[u];
}

function pt99(n: number, form: NumForm): string {
  if (n < 10) return ptUnit(n, form);
  if (n < 20) return PT_U[n];
  const u = n % 10;
  const t = PT_T[Math.floor(n / 10)];
  return u === 0 ? t : `${t} e ${ptUnit(u, form)}`;
}

const PT_H = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

const DE_U = [
  "null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun",
  "zehn", "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn",
];
const DE_T = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
const DE_ONE: Record<NumForm, string> = { plain: "eins", masc: "ein", fem: "eine", neut: "ein", femAcc: "eine", gen: "ein", genFem: "eine" };

function de99(n: number, form: NumForm): string {
  if (n === 1) return DE_ONE[form];
  if (n < 20) return DE_U[n];
  const u = n % 10;
  const t = DE_T[Math.floor(n / 10)];
  return u === 0 ? t : `${u === 1 ? "ein" : DE_U[u]}und${t}`;
}

const code2 = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/** « ru » ou « pl » : nombres accordés, traités à part. */
const slavicOf = (lang: string): "ru" | "pl" | null => {
  const c = code2(lang);
  return c === "ru" || c === "pl" ? c : null;
};

const isDutch = (lang: string): boolean => code2(lang) === "nl";

/** Nombre de 0 à 99 en toutes lettres (forme `form`). */
export function words99(n: number, lang: string, form: NumForm): string {
  switch (code2(lang)) {
    case "fr":
      return fr99(n, form);
    case "es":
      return es99(n, form);
    case "it":
      return it99(n, form);
    case "de":
      return de99(n, form);
    case "pt":
      return pt99(n, form);
    case "ru":
      return slavic99(n, "ru", form);
    case "pl":
      return slavic99(n, "pl", form);
    case "nl":
      return nl99(n);
    default:
      return en99(n);
  }
}

const ES_H_MASC = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

/** Centaines (`h` de 1 à 9) ; `exact` : rien ne suit (« deux cents » / « deux cent trois »). */
function hundredsWord(h: number, exact: boolean, lang: string, form: NumForm): string {
  switch (code2(lang)) {
    case "fr":
      return h === 1 ? "cent" : `${FR_U[h]} cent${exact ? "s" : ""}`;
    case "es":
      if (h === 1) return exact ? "cien" : "ciento";
      return form === "fem" ? ES_H_MASC[h].replace(/os$/, "as") : ES_H_MASC[h];
    case "it":
      return h === 1 ? "cento" : `${IT_U[h]}cento`;
    case "de":
      return h === 1 ? "hundert" : `${DE_U[h]}hundert`;
    case "pt": {
      // « cem » seul, « cento e três » ; « duzentas voltas » au féminin.
      if (h === 1) return exact ? "cem" : "cento e";
      const head = form === "fem" ? PT_H[h].replace(/os$/, "as") : PT_H[h];
      return exact ? head : `${head} e`;
    }
    case "ru":
      return slavicHundreds(h, "ru", form);
    case "pl":
      return slavicHundreds(h, "pl", form);
    case "nl":
      return nlHundreds(h);
    default:
      return `${EN_U[h]} hundred${exact ? "" : " and"}`;
  }
}

/**
 * Entier de 0 à 999 en morceaux à dire (« 203 » → « deux cent », « trois ») ;
 * `null` au-delà (pas assemblable : Piper le dira).
 */
export function numberSegments(n: number, lang: string, form: NumForm = "plain"): string[] | null {
  if (!Number.isInteger(n) || n < 0 || n > 999) return null;
  if (n < 100) return [words99(n, lang, form)];
  const h = Math.floor(n / 100);
  const r = n % 100;
  const head = hundredsWord(h, r === 0, lang, form);
  if (r === 0) return [head];
  const slavic = slavicOf(lang);
  return [head, slavic ? slavic99(r, slavic, form, true) : words99(r, lang, form)];
}

/** « 0.4 » d'un seul morceau (« zéro virgule quatre ») : les écarts les plus fréquents. */
function shortDecimal(i: number, j: number, lang: string): string {
  return `${words99(i, lang, "plain")} ${ttsWords(lang).decimal} ${words99(j, lang, "plain")}`;
}

/**
 * Partie après la virgule : chiffre par chiffre en anglais et en allemand
 * (« point four five »), sinon zéros de tête puis nombre (« virgule zéro cinq »,
 * « virgule quatre cent cinquante-six »), comme la voix le lirait d'un bloc.
 */
function fractionSegments(frac: string, lang: string, digitByDigit: boolean): string[] | null {
  if (digitByDigit) return [...frac].map((d) => words99(Number(d), lang, "plain"));
  const out: string[] = [];
  let i = 0;
  while (i < frac.length - 1 && frac[i] === "0") {
    out.push(words99(0, lang, "plain"));
    i++;
  }
  const rest = numberSegments(Number(frac.slice(i)), lang);
  return rest ? [...out, ...rest] : null;
}

const NUMBER_RE = /^([+-])?(\d{1,3})(?:[.,](\d{1,3}))?(\s?s)?$/;
const CHRONO_RE = /^(\d):(\d{2})(?:\.(\d{1,3}))?$/;

/** Silence entre deux morceaux (ms) : dans un nombre, entre deux mots, à une ponctuation. */
export const PAUSE_TIGHT_MS = 20;
export const PAUSE_WORD_MS = 50;
export const PAUSE_PHRASE_MS = 170;

export interface Segment {
  /** Texte du morceau, sans chiffre (clé du cache disque). */
  text: string;
  /** Silence avant ce morceau (ms). */
  pauseMs: number;
}

const seg = (texts: string[], first: number, inner = PAUSE_TIGHT_MS): Segment[] =>
  texts.map((text, i) => ({ text, pauseMs: i === 0 ? first : inner }));

/**
 * Valeur chiffrée brute d'une variable (« 3 », « 0.4 », « +1.2s », « 1:42.881 »)
 * en morceaux, ou `null` si elle n'est pas un nombre qu'on sait dire.
 */
export function valueSegments(raw: string, lang: string, form: NumForm = "plain"): Segment[] | null {
  const v = raw.trim();
  const w = ttsWords(lang);
  const chrono = CHRONO_RE.exec(v);
  if (chrono) {
    // Convention radio de `normalizeForTts` : « une, 42, 881 » (minute au féminin en FR).
    // Russe et polonais aussi : « одна, 42 », « dwie, 3 ».
    const min = numberSegments(Number(chrono[1]), lang, code2(lang) === "fr" || slavicOf(lang) ? "fem" : "plain");
    const sec = numberSegments(Number(chrono[2]), lang);
    const ms = chrono[3] ? fractionSegments(chrono[3], lang, false) : [];
    if (!min || !sec || !ms) return null;
    return [...seg(min, 0), ...seg(sec, PAUSE_PHRASE_MS), ...(ms.length ? seg(ms, PAUSE_PHRASE_MS) : [])];
  }
  // Secondes d'un chrono dit en français (`lapVoiceText`) : « 23, 4 », « 8, 127 ».
  const blocks = /^(\d{1,2}), (\d{1,3})$/.exec(v);
  if (blocks) {
    const sec = numberSegments(Number(blocks[1]), lang);
    const ms = fractionSegments(blocks[2], lang, false);
    if (!sec || !ms) return null;
    return [...seg(sec, 0), ...seg(ms, PAUSE_PHRASE_MS)];
  }
  const m = NUMBER_RE.exec(v);
  if (!m) return null;
  const [, sign, intStr, frac, secs] = m;
  const n = Number(intStr);
  const out: string[] = [];
  if (sign) out.push(sign === "+" ? w.plus : w.minus);
  if (frac === undefined) {
    // Russe et polonais : « плюс одна секунда », « plus dwie sekundy ».
    const intForm = slavicOf(lang) ? (secs ? "fem" : form) : sign ? "plain" : form;
    const ints = numberSegments(n, lang, intForm);
    if (!ints) return null;
    out.push(...ints);
  } else if (n < 10 && frac.length === 1) {
    out.push(shortDecimal(n, Number(frac), lang));
  } else {
    const ints = numberSegments(n, lang);
    const fr = fractionSegments(frac, lang, code2(lang) === "en" || code2(lang) === "de");
    if (!ints || !fr) return null;
    out.push(...ints, w.decimal, ...fr);
  }
  if (secs) out.push(unitWord(lang, "seconds", frac === undefined ? intStr : `${intStr}.${frac}`));
  return seg(out, 0);
}

/** Noms qui imposent l'accord du nombre qui les précède, par langue. */
const NOUN_GENDER: Record<string, { fem?: RegExp; masc?: RegExp }> = {
  fr: { fem: /^(minutes?|secondes?|fois|coupures?|alertes?|heures?|places?|voitures?)$/i },
  es: {
    fem: /^(vueltas?|décimas?|paradas?|alertas?|seguidas|salidas?|veces|vez|horas?|curvas?|posici(ón|ones)|millas?)$/i,
    masc: /^(segundos?|grados?|por|metros?|pies?|minutos?|litros?|gal(ón|ones)|coches?|puestos?)$/i,
  },
  it: {
    fem: /^(volte|volta|soste?|ore|ora|curve?|posizion[ei]|miglia)$/i,
    masc: /^(gir[io]|second[io]|grad[io]|per|metr[io]|pied[ei]|decim[io]|minut[io]|litr[io]|gallon[ei]|tagli|taglio|avvis[io])$/i,
  },
  de: {
    fem: /^(runden?|sekunden?|minuten?|kurven?|stunden?|gallonen?|meilen?)$/i,
    masc: /^(grad|prozent|meter|fuß|zehntel|liter|stopps?|alarme?|mal|platz)$/i,
  },
  pt: {
    fem: /^(voltas?|paradas?|vez|vezes|horas?|curvas?|posi(ção|ções)|décimas?|saídas?|seguidas|milhas?)$/i,
    masc: /^(segundos?|graus?|por|metros?|pés?|minutos?|litros?|gal(ão|ões)|carros?|lugares?|décimos?|avisos?|alertas?|pontos?|cliques?)$/i,
  },
};

/** Accord d'un nombre suivi de `after` (texte fixe du gabarit après la variable). */
export function formBefore(after: string, lang: string): NumForm {
  const word = /^\s*([\p{L}]+)/u.exec(after)?.[1];
  const slavic = slavicOf(lang);
  if (slavic) {
    const forms = Object.entries(SLAVIC_NOUN_GENDER[slavic]) as [NumForm, RegExp][];
    return (word && forms.find(([, re]) => re.test(word))?.[0]) || "plain";
  }
  const g = NOUN_GENDER[code2(lang)];
  if (!word || !g) return "plain";
  if (g.fem?.test(word)) return "fem";
  if (g.masc?.test(word)) return "masc";
  return "plain";
}

/**
 * Nombres d'une phrase russe ou polonaise en toutes lettres, accordés au nom qui suit
 * (« 2 минуты » → « две минуты », « około 5 okrążeń » → « około pięciu okrążeń ») : la voix
 * locale lit les chiffres au masculin nominatif. S'applique au texte déjà passé par
 * `normalizeForTts` (décimales « 0 запятая 5 », chrono « 1, 42, 881 »). Ordinaux (« 5-й »,
 * « 5. okrążenie ») et nombres au-delà de 999 laissés en chiffres. Néerlandais aussi
 * (« 1 ronden » → « één ronde ») : le chiffre seul risque l'article « een ». Autres
 * langues : inchangé.
 */
export function spokenNumbers(text: string, lang: string): string {
  if (isDutch(lang)) return spokenDutchNumbers(text);
  const slavic = slavicOf(lang);
  if (!slavic) return text;
  const { decimal } = ttsWords(lang);
  return text.replace(/(?<![\p{L}\d.,:/-])\d{1,3}(?![\d/]|[.,:]\d|-?\p{L})/gu, (num, at: number) => {
    const prev = text.slice(0, at);
    const next = text.slice(at + num.length);
    if (slavicOrdinalAfter(next, slavic)) return num;
    const words = (form: NumForm) => numberSegments(Number(num), lang, form)?.join(" ") ?? num;
    // Après la virgule, ou dans un chrono : zéros de tête gardés, jamais d'accord.
    if (prev.endsWith(` ${decimal} `) || /\d, $/.test(prev)) return fractionSegments(num, lang, false)?.join(" ") ?? num;
    if (/^\d$/.test(num) && /^, \d{2}(?!\d)/.test(next)) return words("fem");
    return words(slavicAgree(prev, num, next, slavic, (after) => formBefore(after, lang)).form);
  });
}

/** `spokenNumbers` en néerlandais ; ordinaux (« 5e », « 3de »), heures (« 14:30 ») et plages (« 3-6 ») laissés en chiffres. */
function spokenDutchNumbers(raw: string): string {
  const { decimal } = ttsWords("nl");
  // Décimale écrite à la néerlandaise (« 1,2 seconden »), comme le demande le prompt radio.
  const text = raw.replace(/(?<![\d.,])(\d{1,3}),(?=\d{1,3}(?![\d.,]\d|\d))/g, `$1 ${decimal} `);
  const afterDecimal = (prev: string) => prev.endsWith(` ${decimal} `);
  const singular = text.replace(/(?<![\p{L}\d.,:/-])1(\s+[\p{L}'’]+)/gu, (all, next: string, at: number) => {
    const prev = text.slice(0, at);
    return afterDecimal(prev) ? all : `1${nlNext(prev, "1", next)}`;
  });
  return singular.replace(/(?<![\p{L}\d.,:/-])\d{1,3}(?![\d/]|[.,:]\d|-?\p{L}|-\d)/gu, (num, at: number) => {
    const prev = singular.slice(0, at);
    // Après la virgule, ou dans un chrono : zéros de tête gardés (« nul komma nul vijf »).
    const segs = afterDecimal(prev) || /\d, $/.test(prev) ? fractionSegments(num, "nl", false) : numberSegments(Number(num), "nl");
    return segs?.join(" ") ?? num;
  });
}

// ── Gabarits ─────────────────────────────────────────────────────────────────

/**
 * Variables jamais assemblables : noms propres et textes libres. Sauf `cls`
 * quand le lexique connaît les noms de classe (`buildLexicon(…, classNames)`).
 */
export const FREE_TEXT_VARS: ReadonlySet<string> = new Set([
  "name",
  "driver",
  "cls",
  "what",
  "wheels",
  "marker",
  "sector",
  "car",
  "no",
  // Repère de virage : un numéro, mais souvent suivi de son nom (« 1, La Source »).
  "corner",
]);

/**
 * Gabarits sans variable qui servent **de valeur** à une autre annonce
 * (« dans moins d'un tour », « une » de « une minute ») ou de préfixe
 * (« Je répète : ») : ajoutés aux morceaux à préparer.
 */
export const SEGMENT_PHRASE_KEYS: readonly string[] = [
  "vMinOne",
  "vRepeatPrefix",
  "inLessMinute",
  "inLessLap",
  "inOneLap",
  // Accueil au circuit : dites entre deux morceaux, sans leur ponctuation de bord.
  "vRecallIntro",
  "vArrivalCommunityTop",
];

/** Gabarits où `{{track}}` est le nom du circuit (ailleurs, une température de piste). */
const TRACK_NAME_KEYS: ReadonlySet<string> = new Set(["vArrival", "vArrivalFirst"]);

/** Longueur maximale d'un nom de circuit : au-delà, la découpe a pris une phrase entière. */
const NAME_MAX_CHARS = 60;

/**
 * Clés d'annonce reconnues : `live.v*` (ingénieur, coach), `live.sp*` et `live.a*`
 * (réponses), `live.in*` (délais), `live.note*` (notes vocales) et les réponses aux
 * ordres du stand (`live.pitCmd*`, `pitReq*`, `pitAdj*`, `pitNext*`, `pitEnergy*`, `pitLoss*`).
 */
export function isSegmentTemplateKey(key: string): boolean {
  return /^(v|sp|in|a|note|pit(?:Cmd|Req|Adj|Next|Energy|Loss|Say))[A-Z]/.test(key);
}

/**
 * Annonces du stand dont la variable est une **liste de réglages** (« Je mets {{what}}.
 * Dis oui pour confirmer ») : la valeur est elle-même faite de phrases connues
 * (`live.pitSay*` : « Neuf Pluie », « 121 litres, 26 tours »…, et remarques du stand),
 * recollées morceau par morceau. Une valeur inconnue (libellé brut du jeu) → Piper.
 */
const LIST_SLOT_KEYS: ReadonlySet<string> = new Set(["spPitOrderConfirm", "spPitOrderConfirmNotes", "pitCmdDone"]);
const LIST_SLOTS: ReadonlySet<string> = new Set(["what", "notes"]);

export interface SegmentEntry {
  /** Suffixe sous `live.` (ex. « vFuelLaps »). */
  key: string;
  /** Texte effectif (personnalisé ou par défaut), variantes `A | B` comprises. */
  text: string;
}

const PLACEHOLDER_RE = /\{\{\s*(\w+)\s*\}\}/g;
const EDGE_PUNCT_RE = /^[\s,.;:!?—–-]+|[\s,.;:!?—–-]+$/g;
const PUNCT_RE = /[,.;:!?—–]/;

export const stripEdges = (s: string) => s.replace(EDGE_PUNCT_RE, "");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

interface CompiledVariant {
  key: string;
  re: RegExp;
  /** Textes fixes autour des variables (`slots.length + 1`). */
  fixed: string[];
  slots: string[];
  /** Accord de chaque variable selon le mot qui la suit. */
  forms: NumForm[];
  /** Préfixe littéral (filtre rapide avant l'expression régulière). */
  head: string;
}

export interface SegmentLexicon {
  lang: string;
  normalize: (text: string) => string;
  variants: CompiledVariant[];
  /** Phrases fixes connues (gabarits sans variable), normalisées, sans ponctuation de bord. */
  known: Set<string>;
  /** Morceaux des phrases-valeurs (`SEGMENT_PHRASE_KEYS`). */
  phraseSegments: string[];
  /** Noms de classe dits à la radio : brut (« LMP2 ») → morceau normalisé (« LMP deux »). */
  classes: Map<string, string>;
}

/** Formes que peut prendre le texte fixe après un nombre ; une seule dans les langues sans accord. */
function nextForms(prev: string, next: string, lang: string): string[] {
  const slavic = slavicOf(lang);
  if (slavic) return slavicNextForms(prev, next, slavic);
  return isDutch(lang) ? [...new Set([next, nlNext(prev, "1", next)])] : [next];
}

function compileVariant(key: string, variant: string, lang: string, allowCls = false): CompiledVariant | null {
  const listed = LIST_SLOT_KEYS.has(key);
  const v = variant.replace(/[\s,.;:!?]+$/, "");
  const fixed: string[] = [];
  const slots: string[] = [];
  let last = 0;
  for (const m of v.matchAll(PLACEHOLDER_RE)) {
    fixed.push(v.slice(last, m.index));
    slots.push(m[1]);
    last = m.index! + m[0].length;
  }
  fixed.push(v.slice(last));
  if (slots.length === 0) return null;
  if (slots.some((s) => FREE_TEXT_VARS.has(s) && !(allowCls && s === "cls") && !(listed && LIST_SLOTS.has(s)))) return null;
  for (let i = 1; i < fixed.length; i++) {
    // Deux variables collées : découpe ambiguë. Lettre collée après : ordinal (« 3ᵉ »).
    if (i < fixed.length - 1 && fixed[i] === "") return null;
    if (/^\p{L}/u.test(fixed[i]) || slavicOrdinalAfter(fixed[i], code2(lang))) return null;
  }
  // Russe et polonais : le nom compté change avec le nombre (« 3 круга », « 5 кругов »).
  // Néerlandais : singulier après 1 (« 1 ronde »).
  const alt = (f: string, i: number) => {
    const forms = i > 0 ? nextForms(fixed[i - 1], f, lang) : [f];
    return forms.length > 1 ? `(?:${forms.map(escapeRe).join("|")})` : escapeRe(f);
  };
  const re = new RegExp(`^${fixed.map(alt).join("(.+?)")}$`, "u");
  return { key, re, fixed, slots, forms: [], head: fixed[0] };
}

/**
 * Prépare la reconnaissance des annonces d'une langue. `normalize` : la même
 * normalisation que la voix (`normalizeForTts`) — un morceau doit être le texte
 * exact rangé dans le cache.
 */
export function buildLexicon(
  lang: string,
  entries: SegmentEntry[],
  normalize: (text: string) => string,
  classNames: readonly string[] = [],
): SegmentLexicon {
  const variants: CompiledVariant[] = [];
  const known = new Set<string>();
  const phraseSegments: string[] = [];
  for (const { key, text } of entries) {
    for (const variant of splitVariants(text)) {
      if (!variant.includes("{{")) {
        const k = stripEdges(normalize(variant));
        if (!k) continue;
        known.add(k);
        if (SEGMENT_PHRASE_KEYS.includes(key) && !/\d/.test(k)) phraseSegments.push(k);
        continue;
      }
      const cv = compileVariant(key, variant, lang, classNames.length > 0);
      if (!cv) continue;
      cv.forms = cv.slots.map((_, i) => formBefore(cv.fixed[i + 1], lang));
      variants.push(cv);
    }
  }
  const classes = new Map<string, string>();
  for (const c of classNames) {
    const n = stripEdges(normalize(c));
    if (n) classes.set(c, n);
  }
  return { lang, normalize, variants, known, phraseSegments, classes };
}

/** « Préparer la voix » : les morceaux des noms de classe connus. */
export function classPieces(lex: SegmentLexicon): string[] {
  return [...new Set(lex.classes.values())];
}

/** Le texte cite-t-il un nom de classe connu (mot entier) ? */
function mentionsClass(text: string, lex: SegmentLexicon): boolean {
  for (const c of lex.classes.keys()) {
    if (new RegExp(`(^|[^\\p{L}\\d])${escapeRe(c)}($|[^\\p{L}\\d])`, "u").test(text)) return true;
  }
  return false;
}

/** Nom de circuit dit d'un seul morceau, ou `null` s'il n'en a pas la forme. */
function namePiece(value: string, normalize: (text: string) => string): string | null {
  const name = stripEdges(normalize(value));
  return name && name.length <= NAME_MAX_CHARS && !/[\d,.;:!?()]/.test(name) ? name : null;
}

/** « Préparer la voix » : les morceaux de ces noms de circuit, sans doublon. */
export function namePieces(names: string[], normalize: (text: string) => string): string[] {
  return [...new Set(names.map((n) => namePiece(n, normalize)).filter((n): n is string => n !== null))];
}

/** Silence que demande un bord de texte fixe : ponctuation, simple blanc ou rien. */
const edgePause = (edge: string) => (!edge ? 0 : PUNCT_RE.test(edge) ? PAUSE_PHRASE_MS : PAUSE_WORD_MS);

/**
 * Texte fixe d'un gabarit → morceau (normalisé, sans ponctuation de bord).
 * Renvoie le silence à placer avant le morceau suivant.
 */
function pushFixed(out: Segment[], fixed: string, lex: SegmentLexicon, pending: number): number {
  const lead = /^[\s,.;:!?—–-]*/.exec(fixed)![0];
  const tail = /[\s,.;:!?—–-]*$/.exec(fixed)![0];
  const core = stripEdges(lex.normalize(fixed));
  if (!core) return Math.max(pending, edgePause(fixed));
  out.push({ text: core, pauseMs: Math.max(pending, edgePause(lead)) });
  return edgePause(tail);
}

/** Ajoute des morceaux en reportant le silence en attente sur le premier. */
function pushAll(out: Segment[], segs: Segment[], pending: number) {
  segs.forEach((s, i) => out.push(i === 0 ? { ...s, pauseMs: Math.max(pending, s.pauseMs) } : s));
}

const MAX_DEPTH = 2;

/** Textes fixes et accords d'un gabarit reconnu, accordés aux nombres lus (russe, polonais, néerlandais). */
function agreedParts(cv: CompiledVariant, m: RegExpExecArray, lang: string): { fixed: string[]; forms: NumForm[] } {
  const slavic = slavicOf(lang);
  if (!slavic && !isDutch(lang)) return cv;
  const fixed = [...cv.fixed];
  const forms = [...cv.forms];
  cv.slots.forEach((_, i) => {
    const num = m[i + 1].trim().replace(/^[+-]/, "");
    if (!/^\d+(?:[.,]\d+)?$/.test(num)) return;
    if (!slavic) {
      fixed[i + 1] = nlNext(cv.fixed[i], num, cv.fixed[i + 1]);
      return;
    }
    const a = slavicAgree(cv.fixed[i], num, cv.fixed[i + 1], slavic, (after) => formBefore(after, lang));
    fixed[i + 1] = a.next;
    forms[i] = a.form;
  });
  return { fixed, forms };
}

/** Un passage de texte (phrase entière, fragment ou valeur de variable) en morceaux. */
function matchSpan(span: string, lex: SegmentLexicon, depth: number, memo: Map<string, Segment[] | null>): Segment[] | null {
  const s = stripEdges(span);
  if (!s) return null;
  const memoKey = `${depth}|${s}`;
  if (memo.has(memoKey)) return memo.get(memoKey)!;
  let result: Segment[] | null = null;
  const digits = /\d/.test(s);
  if (!digits) {
    const k = stripEdges(lex.normalize(s));
    if (lex.known.has(k)) result = [{ text: k, pauseMs: 0 }];
  }
  if (!result) {
    for (const cv of lex.variants) {
      const named = TRACK_NAME_KEYS.has(cv.key);
      const classed = lex.classes.size > 0 && cv.slots.includes("cls");
      const listed = LIST_SLOT_KEYS.has(cv.key);
      // Sans chiffre, seul un gabarit à nom de circuit, de classe ou à liste peut encore reconnaître le passage.
      if (!digits && !named && !classed && !listed) continue;
      if (cv.head && !s.startsWith(cv.head.trimStart())) continue;
      const m = cv.re.exec(s);
      if (!m) continue;
      const { fixed, forms } = agreedParts(cv, m, lex.lang);
      const out: Segment[] = [];
      let pending = 0;
      let okAll = true;
      for (let i = 0; i < cv.slots.length && okAll; i++) {
        pending = pushFixed(out, fixed[i], lex, pending);
        const value = m[i + 1];
        const name =
          named && cv.slots[i] === "track"
            ? namePiece(value, lex.normalize)
            : cv.slots[i] === "cls"
              ? (lex.classes.get(stripEdges(value)) ?? null)
              : null;
        const list = listed && LIST_SLOTS.has(cv.slots[i]);
        const segs = list
          ? (matchSpan(value, lex, depth + 1, memo) ?? listSegments(value, lex, memo))
          : (valueSegments(value, lex.lang, forms[i]) ??
            (name ? [{ text: name, pauseMs: 0 }] : null) ??
            (depth < MAX_DEPTH ? matchSpan(value, lex, depth + 1, memo) : null));
        if (!segs) okAll = false;
        else {
          pushAll(out, segs, pending || (out.length ? PAUSE_WORD_MS : 0));
          pending = 0;
        }
      }
      if (!okAll) continue;
      pushFixed(out, fixed[fixed.length - 1], lex, pending);
      if (out.length) out[0] = { ...out[0], pauseMs: 0 };
      result = out;
      break;
    }
  }
  memo.set(memoKey, result);
  return result;
}

/**
 * Couvre `text` par une suite de passages reconnus, coupée aux frontières
 * données (DP, le moins de morceaux possible) : une annonce fusionnée
 * (« P3, place gagnée, Tu gagnes 0.4 »), précédée du prénom ou de « Je répète : ».
 */
function cover(text: string, cuts: number[], lex: SegmentLexicon, memo: Map<string, Segment[] | null>): Segment[] | null {
  const bounds = [0, ...cuts, text.length];
  const n = bounds.length - 1;
  const best: (Segment[] | null)[] = Array(n + 1).fill(null);
  best[n] = [];
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j <= n; j++) {
      const rest = best[j];
      if (!rest) continue;
      const head = matchSpan(text.slice(bounds[i], bounds[j]), lex, 0, memo);
      if (!head) continue;
      const last = text.slice(bounds[i], bounds[j]).trimEnd().slice(-1);
      const joined = [...head];
      if (rest.length) joined.push({ ...rest[0], pauseMs: PUNCT_RE.test(last) ? PAUSE_PHRASE_MS : PAUSE_WORD_MS }, ...rest.slice(1));
      if (!best[i] || joined.length < best[i]!.length) best[i] = joined;
    }
  }
  return best[0];
}

/** Valeur-liste (« Neuf Pluie, Tout réparer ») : chaque élément doit être reconnu. */
function listSegments(value: string, lex: SegmentLexicon, memo: Map<string, Segment[] | null>): Segment[] | null {
  const cuts = punctCuts(value);
  return cuts.length ? cover(value, cuts, lex, memo) : null;
}

/** Frontières après une ponctuation suivie d'un blanc (fin de fragment). */
function punctCuts(text: string): number[] {
  return [...text.matchAll(/[,.;:!?—–]\s+/g)].map((m) => m.index! + m[0].length);
}

/** Frontières à chaque blanc (texte collé : « Meilleur tour une minute 23.4 »). */
function wordCuts(text: string): number[] {
  return [...text.matchAll(/\s+/g)].map((m) => m.index! + m[0].length);
}

/**
 * Découpe une annonce **brute** (avant normalisation) en morceaux à lire dans
 * le cache, ou `null` si elle n'est pas assemblable. Ne regarde jamais le cache :
 * l'appelant vérifie que chaque morceau y est.
 */
export function assembleSegments(raw: string, lex: SegmentLexicon): Segment[] | null {
  const text = raw.trim();
  if (!text) return null;
  // Sans chiffre, une phrase est fixe et préparée entière ; pas l'accueil, qui nomme le circuit.
  const opensWithTrack = lex.variants.some(
    (cv) => (TRACK_NAME_KEYS.has(cv.key) || LIST_SLOT_KEYS.has(cv.key)) && cv.head && text.startsWith(cv.head.trimStart()),
  );
  if (!/\d/.test(text) && !opensWithTrack && !mentionsClass(text, lex)) return null;
  const memo = new Map<string, Segment[] | null>();
  const whole = matchSpan(text, lex, 0, memo);
  if (whole) return whole;
  const byPunct = cover(text, punctCuts(text), lex, memo);
  if (byPunct) return byPunct;
  const words = wordCuts(text);
  return words.length <= 24 ? cover(text, words, lex, memo) : null;
}

/**
 * Tous les morceaux à préparer pour la langue : parties fixes des gabarits
 * assemblables, phrases-valeurs, nombres de 0 à 999 (accords compris),
 * décimaux courts (« zéro virgule quatre ») et mots de liaison. Sans doublon.
 */
export function segmentInventory(lex: SegmentLexicon): string[] {
  const out = new Set<string>();
  const slavic = slavicOf(lex.lang);
  for (const cv of lex.variants) {
    cv.fixed.forEach((f, i) => {
      const texts = i > 0 ? nextForms(cv.fixed[i - 1], f, lex.lang) : [f];
      for (const text of texts) {
        const core = stripEdges(lex.normalize(text));
        if (core) out.add(core);
      }
    });
  }
  for (const p of lex.phraseSegments) out.add(p);
  const forms: NumForm[] = slavic ? ["plain", "masc", "fem", "neut", "femAcc", "gen", "genFem"] : ["plain", "masc", "fem"];
  for (let n = 0; n < 100; n++) for (const f of forms) out.add(words99(n, lex.lang, f));
  for (let h = 1; h <= 9; h++)
    for (const exact of [true, false]) for (const f of forms) out.add(hundredsWord(h, exact, lex.lang, f));
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) out.add(shortDecimal(i, j, lex.lang));
  const w = ttsWords(lex.lang);
  for (const word of [w.decimal, w.plus, w.minus, ...unitForms(lex.lang, "seconds")]) out.add(word);
  return [...out];
}

// ── Recollage audio ──────────────────────────────────────────────────────────

/**
 * Retire le silence de tête et de queue d'un morceau (la voix en ligne en met
 * autour de chaque phrase), en gardant `padMs` de marge. Renvoie une vue.
 */
export function trimSilence(x: Float32Array, sampleRate: number, threshold = 0.006, padMs = 12): Float32Array {
  let a = 0;
  while (a < x.length && Math.abs(x[a]) < threshold) a++;
  let b = x.length - 1;
  while (b > a && Math.abs(x[b]) < threshold) b--;
  if (a >= x.length) return x.subarray(0, 0);
  const pad = Math.round((padMs * sampleRate) / 1000);
  return x.subarray(Math.max(0, a - pad), Math.min(x.length, b + 1 + pad));
}

/**
 * Recolle des morceaux mono : `pausesMs[i]` de silence avant le morceau `i`,
 * fondu de `fadeMs` à chaque bord (pas de clic au raccord).
 */
export function joinPcm(
  chunks: Float32Array[],
  pausesMs: number[],
  sampleRate: number,
  fadeMs = 6,
): Float32Array<ArrayBuffer> {
  const gaps = chunks.map((_, i) => (i === 0 ? 0 : Math.round(((pausesMs[i] ?? 0) * sampleRate) / 1000)));
  const total = chunks.reduce((n, c, i) => n + c.length + gaps[i], 0);
  const out = new Float32Array(total);
  const fade = Math.max(1, Math.round((fadeMs * sampleRate) / 1000));
  let pos = 0;
  chunks.forEach((c, i) => {
    pos += gaps[i];
    const f = Math.min(fade, Math.floor(c.length / 2));
    for (let k = 0; k < c.length; k++) {
      let g = 1;
      if (k < f) g = k / f;
      else if (k >= c.length - f) g = (c.length - 1 - k) / f;
      out[pos + k] = c[k] * g;
    }
    pos += c.length;
  });
  return out;
}
