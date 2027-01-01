/**
 * Phrases traduites en impérial (D-97, module pur).
 *
 * Les dictionnaires restent écrits en métrique, dans les dix langues. Quand l'impérial
 * est choisi, une phrase de la liste ci-dessous reçoit ses valeurs converties et ses mots
 * d'unité remplacés — à l'écran comme à la voix, textes personnalisés compris. La liste
 * est fermée : un test vérifie qu'aucune phrase à unité n'y manque.
 */

import { toUnit, unitDigits, activeUnits, converts, type UnitKind, type Units } from "@/lib/units";

type Params = Record<string, UnitKind>;

const D: Params = { d: "sayDist" };
const M: Params = { m: "dist" };
const V: Params = { v: "speed" };
const KMH: Params = { kmh: "speed" };
const TEMP: Params = { temp: "temp", lo: "temp", hi: "temp" };

/** Clé → grandeur de chaque variable ; `{}` : seulement des valeurs écrites dans le texte. */
export const UNIT_KEYS: Record<string, Params> = {
  // Radio : coach par virage.
  "live.vCornerBrakeEarly": D,
  "live.vCornerBrakeLate": D,
  "live.vCornerBrakeEarlyUsual": D,
  "live.vCornerBrakeLateUsual": D,
  "live.vCornerMissedApex": D,
  "live.vCornerExitUnused": D,
  // Vitesse dite sans unité (« porte 10 de plus »).
  "live.vCornerOverSlow": { d: "speed" },
  "live.vCornerOverSlowUsual": { d: "speed" },
  "live.vCmpBrakeLater": { m: "sayDist" },
  "live.vCmpBrakeEarlier": { m: "sayDist" },
  "live.vCmpApexUp": V,
  "live.vCmpApexDown": V,
  "live.vStintLiftCoastWhere": D,
  "live.vStintLiftCoastWhereEnergy": D,
  "live.vStintLiftMeasured": { d: "sayDist", f: "perLap" },
  "live.vStintLiftMeasuredEnergy": D,
  // Radio : réponses et annonces de l'ingénieur.
  "live.cond_trackTemp_more": { n: "dtemp" },
  "live.cond_trackTemp_less": { n: "dtemp" },
  "live.cond_airTemp_more": { n: "dtemp" },
  "live.cond_airTemp_less": { n: "dtemp" },
  "live.cond_fuel_more": { n: "vol" },
  "live.cond_fuel_less": { n: "vol" },
  "live.spTopSpeed": { best: "speed" },
  "live.spTopSpeedLast": { best: "speed", last: "speed" },
  "live.spFuelShort": { n: "vol" },
  "live.spFuelHorizonShort": { need: "vol", short: "vol" },
  "live.spStintMoreFuel1": { a: "perLap" },
  "live.spStintMoreFuel2": { b: "perLap" },
  "live.spEnoughL": { n: "vol" },
  "live.spEnoughSayL": { n: "vol" },
  "live.spFeelColdFront": TEMP,
  "live.spFeelColdRear": TEMP,
  "live.spFeelHotFront": TEMP,
  "live.spFeelHotRear": TEMP,
  "live.spTyres": TEMP,
  "live.spTyresTemp": TEMP,
  "live.spTyreCold": TEMP,
  "live.spTyreHot": TEMP,
  "live.spTyreOk": TEMP,
  "live.spPushHot": TEMP,
  "live.spBrakeTemp": { f: "temp", r: "temp" },
  "live.spBrakeTempFront": { f: "temp" },
  "live.spBrakeTempRear": { r: "temp" },
  "live.spBrakeTempCold": TEMP,
  "live.spBrakeTempHot": TEMP,
  "live.spWeatherDry": { air: "temp", track: "temp" },
  "live.spWeatherRain": { track: "temp" },
  "live.vFormation": { fuel: "vol" },
  "live.pitReqFullShortL": { v: "perLap" },
  "live.pitReqFuelFloor": { n: "vol" },
  "live.pitSayFuel": { n: "vol" },
  "live.pitSayFuelOnly": { n: "vol" },
  "live.fuelNeededFor": { total: "vol" },
  "live.vmWhen.vFoCatchUp": {},
  "live.vmWhen.vOffTrackAhead": {},
  // Écrans.
  // Distance déjà convertie et mise en forme par `factParams`.
  "career.facts.cleanStreak": {},
  "career.facts.distance": {},
  "chassis.aero": { f: "mm", r: "mm", rake: "mm", range: "mm" },
  "chassis.aeroContact": {},
  "chassis.at": M,
  "chassis.brakeEarlier": M,
  "chassis.brakeLater": M,
  "chassis.rankItem": V,
  "config.coachEx_conditionsNote": {},
  "config.coachEx_drill": {},
  "config.coachConditionsNoteTip": {},
  "config.extraEx_cornerNames": {},
  "config.extra_roundedNumbersDesc": {},
  "config.radioQuietZonesTip": {},
  "extras.markAt": M,
  "lab.ach.a.distance.desc": { n: "km" },
  "lab.debrief.where": { dist: "dist", speed: "speed" },
  "lab.tele.zone": { from: "dist", to: "dist" },
  "news.brakeEv": { at: "dist", ref: "dist", vmin: "speed", rvmin: "speed", vout: "speed", rvout: "speed" },
  "news.fineDesc": {},
  "overlays.elements.litresPerLap": {},
  "overlays.extras.finishFuel": { fuel: "perLap" },
  "overlays.extras.finishNeed": { fuel: "vol" },
  "overlays.extras.notesDist": {},
  "overlays.items.tracknotes.tip": {},
  // Total déjà converti et mis en forme (« 12 345 ») par la page Profil.
  "profile.statDistanceValid": {},
  "sessionDetail.colVmaxTip": {},
  "sessionDetail.colWhereTip": {},
  "sessionDetail.dClosing": V,
  "sessionDetail.dSpeed": V,
  "setupAssistant.check1": {},
  "setups.qvPressures": {},
  "strategy.fuel": {},
  "strategy.tank": {},
  "strategy.pitLossModel": { perL: "perVol" },
  "strategy.pitLossRules": { rate: "perLap" },
  "strategy.valFuel": { v: "perLap" },
  "studio.brakeEarly": M,
  "studio.brakeLate": M,
  "studio.evBrakeEarly": M,
  "studio.evBrakeLate": M,
  "studio.evVminHigh": V,
  "studio.evVminLow": V,
  "studio.evExitHigh": V,
  "studio.evExitLow": V,
  "telemetry.axisDistanceShort": {},
  "telemetry.bubbleFact_brakeEarlier": M,
  "telemetry.bubbleFact_brakeLater": M,
  "telemetry.bubbleFact_slowerApex": KMH,
  "telemetry.bubbleFact_fasterApex": KMH,
  "telemetry.bubbleFact_slowerExit": KMH,
  "telemetry.bubbleFact_fasterExit": KMH,
};

/** Entrée de la liste, pluriels compris (« chassis.aeroContact_one »). */
export const unitKeyOf = (key: string): Params | undefined =>
  UNIT_KEYS[key] ?? UNIT_KEYS[key.replace(/_(?:zero|one|two|few|many|other)$/, "")];

/** Groupe : l'unité du texte et la grandeur qu'elle porte. */
type WordKind = "speed" | "dist" | "km" | "mm" | "vol" | "pressure";
type Word = [WordKind, RegExp, string];

const L = "(?<![\\p{L}\\p{M}/{])";
const R = "(?![\\p{L}\\p{M}/'’])";
const w = (src: string) => new RegExp(`${L}(?:${src})${R}`, "giu");
/** Symbole, casse exacte (« m », « L »). */
const s = (src: string) => new RegExp(`${L}(?:${src})(?![\\p{L}\\p{M}'’])`, "gu");

/**
 * Symboles communs ; « L/tour » → « gal/tour ». Les vitesses d'abord (« km/h » avant « km »).
 * « km » ne prend jamais le début de « km/h » : vitesse laissée en km/h, ou déjà convertie
 * (audit 2026-12-19, U-1 et U-2).
 */
const SYMBOLS: Word[] = [
  ["speed", s("km/h"), "mph"],
  ["mm", s("mm(?!/)"), "in"],
  ["km", s("km(?!/)"), "mi"],
  ["dist", s("m"), "ft"],
  ["vol", s("[Ll]"), "gal"],
  ["pressure", s("kPa"), "psi"],
];

const WORDS: Record<string, Word[]> = {
  fr: [
    ["speed", w("kilomètres?(?:[ -]heure| par heure| à l['’]heure)"), "miles à l'heure"],
    ["dist", w("mètres"), "pieds"],
    ["dist", w("mètre"), "pied"],
    ["vol", w("litres"), "gallons"],
    ["vol", w("litre"), "gallon"],
  ],
  en: [
    ["speed", w("kilomet(?:re|er)s? per hour"), "miles per hour"],
    ["speed", w("kilomet(?:re|er)s? an hour"), "miles an hour"],
    ["dist", w("met(?:re|er)s"), "feet"],
    ["dist", w("met(?:re|er)"), "foot"],
    ["vol", w("lit(?:re|er)s"), "gallons"],
    ["vol", w("lit(?:re|er)"), "gallon"],
  ],
  es: [
    ["speed", w("kilómetros? por hora"), "millas por hora"],
    ["dist", w("metros"), "pies"],
    ["dist", w("metro"), "pie"],
    ["vol", w("litros"), "galones"],
    ["vol", w("litro"), "galón"],
  ],
  de: [
    ["speed", w("Kilometern? pro Stunde|Stundenkilometern?"), "Meilen pro Stunde"],
    ["dist", w("Metern?"), "Fuß"],
    ["vol", w("(?<=pro )Liter"), "Gallone"],
    ["vol", w("Litern?"), "Gallonen"],
  ],
  it: [
    ["speed", w("chilometr[io] (?:orari[o]?|all['’]ora)"), "miglia orarie"],
    ["dist", w("metri"), "piedi"],
    ["dist", w("metro"), "piede"],
    ["vol", w("litri"), "galloni"],
    ["vol", w("litro"), "gallone"],
  ],
  pt: [
    ["speed", w("quil[ôó]metros? por hora"), "milhas por hora"],
    ["dist", w("metros"), "pés"],
    ["dist", w("metro"), "pé"],
    ["vol", w("litros"), "galões"],
    ["vol", w("litro"), "galão"],
  ],
  ru: [
    ["speed", w("километр(?:а|ов)? в час"), "миль в час"],
    ["speed", s("км/ч"), "миль/ч"],
    ["mm", s("мм"), "дюйм."],
    ["km", s("км(?!/)"), "миль"],
    ["km", w("километров(?! в час)"), "миль"],
    ["dist", w("метров"), "футов"],
    ["dist", w("метра"), "фута"],
    ["dist", w("метрах"), "футах"],
    ["dist", s("м"), "фут."],
    ["vol", w("литров"), "галлонов"],
    ["vol", w("литра"), "галлона"],
    ["vol", w("литр"), "галлон"],
    ["vol", s("[Лл]"), "гал"],
    ["pressure", s("кПа"), "psi"],
  ],
  pl: [
    ["speed", w("kilometr(?:ów|y|a)? na godzinę"), "mil na godzinę"],
    ["speed", w("kilometrach na godzinę"), "milach na godzinę"],
    ["dist", w("metrów"), "stóp"],
    ["dist", w("metry"), "stopy"],
    ["dist", w("metra"), "stopy"],
    ["vol", w("litrów"), "galonów"],
    ["vol", w("litry"), "galony"],
    ["vol", w("litra"), "galona"],
    ["vol", w("litr"), "galon"],
  ],
  nl: [
    ["speed", w("kilometer per uur"), "mijl per uur"],
    ["dist", w("meters?"), "voet"],
    ["vol", w("liters?"), "gallon"],
  ],
};

const code2 = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();
const wordOn = (k: WordKind, u: Units) => (k === "speed" ? u.mph : u.imperial);

/** Symboles dits en lettres dans les phrases radio slaves, où le métrique garde « км/ч » et « м ». */
const SPOKEN: Record<string, [RegExp, string][]> = {
  ru: [
    [/миль\/ч/g, "миль в час"],
    [/(?<!\p{L})фут\./gu, "футов"],
  ],
  pl: [
    [/(?<![\p{L}/])mph(?![\p{L}/])/gu, "mil na godzinę"],
    [/(?<![\p{L}/])ft(?![\p{L}/])/gu, "stóp"],
  ],
};

/** Grandeurs d'un texte : nombre écrit en dur puis son unité (« 200 km/h », « ± 3 L »). */
function convertLiterals(tpl: string, words: Word[], u: Units): string {
  let out = tpl;
  for (const [kind, re] of words) {
    if (!wordOn(kind, u)) continue;
    const lit = new RegExp(`(?<![\\d.,{\\p{L}])(\\d+(?:[.,]\\d+)?)([\\s\\u00a0\\u202f]?)(?=${re.source})`, `${re.flags}`);
    out = out.replace(lit, (_m, num: string, gap: string) => `${convertText(num, kind === "dist" ? "sayDist" : kind, u)}${gap}`);
  }
  return out;
}

/**
 * Gabarit métrique réécrit avec les mots d'unité en service (`spoken` : phrase de la radio).
 * Un nombre écrit en lettres dans un exemple de la Config garde sa valeur.
 */
export function unitTemplate(tpl: string, lang: string, u: Units = activeUnits(), spoken = false): string {
  const words = [...(WORDS[code2(lang)] ?? []), ...SYMBOLS];
  let out = convertLiterals(tpl, words, u);
  for (const [kind, re, to] of words) {
    if (wordOn(kind, u)) out = out.replace(re, (m) => (/^\p{Lu}\p{Ll}/u.test(m) && code2(lang) !== "de" ? to[0].toUpperCase() + to.slice(1) : to));
  }
  return spoken ? (SPOKEN[code2(lang)] ?? []).reduce((s, [re, to]) => s.replace(re, to), out) : out;
}

/**
 * Valeur d'une variable (« 12 », « 3.4 », « +5 », « 0,2 ») convertie en gardant son signe, son
 * séparateur et ses décimales ; un texte qui n'est pas un nombre (« — ») revient tel quel.
 */
export function convertText(raw: unknown, kind: UnitKind, u: Units = activeUnits()): string {
  const text = String(raw ?? "");
  if (!converts(kind, u)) return text;
  const m = /^(\s*)([+\-−±~≈]?\s?)(\d+)(?:([.,])(\d+))?(\s*)$/.exec(text);
  if (!m) return text;
  const [, lead, sign, int, sep, frac = "", tail] = m;
  const neg = /[-−]/.test(sign);
  const v = toUnit(kind, Number(`${int}.${frac || "0"}`) * (neg ? -1 : 1), u);
  const digits = unitDigits(kind, frac.length, u);
  const n = Math.abs(v).toFixed(digits);
  const mark = neg ? (v < 0 ? sign : "") : sign;
  return `${lead}${mark}${sep === "," ? n.replace(".", ",") : n}${tail}`;
}

/**
 * Phrase complète dans les unités en service, ou `null` si elle n'est pas concernée.
 * `tpl` : gabarit métrique de la langue, `vars` : valeurs métriques.
 */
export function unitPhrase(key: string, tpl: string, vars: Record<string, unknown>, lang: string, u: Units = activeUnits()): string | null {
  if (!u.mph && !u.imperial) return null;
  const kinds = unitKeyOf(key);
  if (!kinds) return null;
  return unitTemplate(tpl, lang, u, key.startsWith("live.")).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name: string) => {
    if (!(name in vars)) return all;
    return kinds[name] ? convertText(vars[name], kinds[name], u) : String(vars[name] ?? "");
  });
}

/** Le gabarit d'une phrase de la radio tel que la voix doit l'assembler (clé sans « live. »). */
export function unitSegmentText(key: string, text: string, lang: string, u: Units = activeUnits()): string {
  return (u.mph || u.imperial) && unitKeyOf(`live.${key}`) ? unitTemplate(text, lang, u, true) : text;
}

interface Resolver {
  language?: string;
  resolve?: (key: string | string[], opts: Record<string, unknown>) => { res?: unknown; usedLng?: string } | undefined;
}

/**
 * Post-traitement i18next : reprend le gabarit de la phrase et le remplit en impérial. Rien
 * à faire en métrique, ni pour une phrase hors liste.
 */
export const unitsProcessor = {
  type: "postProcessor" as const,
  name: "units",
  process(value: string, key: string | string[], opts: Record<string, unknown>, translator: Resolver): string {
    const u = activeUnits();
    if ((!u.mph && !u.imperial) || typeof value !== "string") return value;
    const k = (Array.isArray(key) ? key[key.length - 1] : key) ?? "";
    if (!unitKeyOf(k)) return value;
    const found = translator.resolve?.(key, opts);
    if (typeof found?.res !== "string") return value;
    return unitPhrase(k, found.res, opts ?? {}, found.usedLng ?? translator.language ?? "en", u) ?? value;
  },
};
