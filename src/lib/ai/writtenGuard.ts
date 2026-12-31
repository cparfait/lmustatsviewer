/**
 * Contrôle des textes **écrits** par l'IA (analyses, réponses du coach, comparaison et audit
 * de réglages) avant affichage, lecture à voix haute et épinglage (module pur, D-127).
 *
 * Le prompt interdit déjà d'inventer ; un petit modèle le fait quand même (« 67 km/h » et un
 * virage « Madsik » dans une analyse, 2026-12-30). Ici, l'app vérifie chaque phrase contre ce
 * que l'IA a réellement **reçu** (messages du pilote, données jointes comprises) :
 *  - un chiffre doit être dans les données (égal ou arrondi, même grandeur), ou être le
 *    résultat d'un calcul simple entre des chiffres reçus **cités dans la même ligne** ;
 *  - un temps attribué à un secteur ou à un tour doit être celui de ce secteur, de ce tour ;
 *  - un virage (nom ou numéro) et un nom propre doivent figurer dans les données ;
 *  - une négation contraire à un fait lu (`contradictionIn`) est refusée ;
 *  - une cause ou un état que rien ne mesure (« pneus trop froids » sans température, « à cause
 *    du trafic » sans donnée de trafic) est refusé, sauf s'il est dit supposé.
 *
 * Phrase fautive : retirée avec la fin de sa ligne (la suite la commente). Une rubrique, un
 * tableau, un graphique ou un objectif qui ne tient plus disparaît aussi. Rien n'est réécrit.
 *
 * Limite : une interprétation fausse écrite sans chiffre, sans nom et hors de ces causes ne se
 * voit pas ici ; `FIGURES_NOTE` l'interdit au modèle, sans pouvoir le garantir.
 */

import { latinize } from "@/lib/latinize";
import { BRAKING_GUIDE } from "./knowledge/braking-guide-data";
import { CORNER_TABLE } from "@/data/cornerNames";
import { causeAsked, contradictionIn, factsFrom, numbersIn, sentences, type Cause, type GuardFacts, type NumKind, type NumRef } from "./voiceGuard";
import type { AIMessage } from "./types";

export type WrittenReason = "number" | "place" | "corner" | "name" | "contradiction" | "unmeasured";

export interface WrittenFault {
  reason: WrittenReason;
  /** Extrait fautif (diagnostic seulement : jamais montré au pilote). */
  detail: string;
}

export interface WrittenResult {
  text: string;
  /** Passages retirés. */
  faults: WrittenFault[];
}

/** Consigne jointe à toute demande écrite : dit au modèle ce que l'app va retirer. */
export const FIGURES_NOTE = [
  "# Figures and names (checked by the app)",
  "The app deletes every sentence that contains a figure, a corner or a name absent from the data above, so:",
  "- Copy figures exactly as written, in digits, with their unit. Never give a speed, a distance, a temperature or a time that is not in the data.",
  "- A calculation is allowed only if both source figures are written in the same sentence.",
  "- A target is a figure already in the data (best sector, theoretical optimal lap, class best, own median). Otherwise give the action without a figure.",
  "- Name a corner only if the data names it. Without corner data, speak of sectors.",
  "- State a cause only if the data measures it. Otherwise say it is not measured.",
].join("\n");

// ── Lecture des nombres ─────────────────────────────────────────────────────

/** Grandeurs dont l'unité est toujours écrite dans les données : un nombre nu ne les prouve pas. */
const STRICT = new Set<NumKind>(["speed", "temp", "pressure", "vol", "pct", "dist"]);

const plain = (s: string) =>
  latinize((s || "").toLowerCase())
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'");

/** Mise en forme retirée, temps « 2'26.700 » et « 2.26.700 » ramenés à « 2:26.700 ». */
function bare(s: string): string {
  return s
    .replace(/[*_`]+/g, "")
    .replace(/\$\\(?:to|rightarrow)\$/g, "→")
    .replace(/\b(\d{1,2})\s?['’′]\s?(\d{2}[.,]\d{1,3})(?!\d)/g, "$1:$2")
    .replace(/(?<![\d.,])(\d{1,2})\.(\d{2}[.,]\d{3})(?!\d)/g, "$1:$2")
    .replace(/(?<![\d:.,])(\d{1,2})\s?min\s?(\d{2}[.,]\d{1,3})\s?s?(?![\d\p{L}])/gu, "$1:$2");
}

interface Num extends NumRef {
  /** Position dans le texte nettoyé. */
  at: number;
}

/** Fractions de seconde dites en mots (« 3 dixièmes »), 10 langues. */
const FRACTIONS: [RegExp, number][] = [
  [/^\s?(?:dixi[eè]mes?|tenths?|d[eé]cimas?|zehntel\p{L}*|decim[oi]|d[eé]cimos?|dziesiąt\p{L}*|десят\p{L}*|tienden?)(?!\p{L})/iu, 1],
  [/^\s?(?:centi[eè]mes?|hundredths?|cent[eé]simas?|hundertstel\p{L}*|centesim[oi]|setn\p{L}*|сот\p{L}*|honderdsten?)(?!\p{L})/iu, 2],
  [/^\s?(?:ms|milli[eè]mes?|thousandths?|mil[eé]simas?|tausendstel\p{L}*|millesim[oi]|tysięczn\p{L}*|тысячн\p{L}*|duizendsten?)(?!\p{L})/iu, 3],
];

/** Nombres d'un texte, sans les étiquettes (L14, S3, P8, C7, T4, GT3), avec leur position. */
function readNums(text: string): Num[] {
  const out: Num[] = [];
  let from = 0;
  for (const n of numbersIn(text)) {
    const at = text.indexOf(n.raw, from);
    if (at < 0) continue;
    from = at + n.raw.length;
    // Collé à une lettre : une étiquette, vérifiée à part. « Fin.4 » ou « l'11 » n'en sont pas.
    if (/\p{L}/u.test(text[at - 1] ?? "")) continue;
    // Suite « T10-11 », « L5–L8 » : le second nombre d'une étiquette.
    if (/\b[LPCTS]\d+[A-C]?\s?[-–]$/.test(text.slice(Math.max(0, at - 8), at))) continue;
    const rest = text.slice(from, from + 24);
    const frac = FRACTIONS.find(([re]) => re.test(rest));
    if (frac) {
      const k = Math.pow(10, frac[1]);
      out.push({ ...n, at, value: n.value / k, decimals: n.decimals + frac[1], kind: "time" });
      continue;
    }
    out.push({ ...n, at });
  }
  // « 80–90 km/h », « 18%/15% », « 54.0:46.0 » : le premier partage l'unité du second.
  for (let i = out.length - 2; i >= 0; i--) {
    const gap = text.slice(out[i].at + out[i].raw.length, out[i + 1].at);
    if (out[i].kind == null && out[i + 1].kind && /^\s?(?:[-–—/→]|->|à|a|to|bis|do|до|tot|et|and|y|und|e|i|en|и|o|ou|or|oder)\s?$/i.test(gap)) out[i].kind = out[i + 1].kind;
  }
  return out;
}

/** Unités écrites quelque part dans une ligne (en-tête de tableau, « Rubber remaining % »). */
function kindsOfLine(line: string): Set<NumKind> {
  const k = new Set<NumKind>();
  if (/%/.test(line)) k.add("pct");
  if (/km\/h|\bkph\b|\bmph\b/i.test(line)) k.add("speed");
  if (/°\s?[CF]/i.test(line)) k.add("temp");
  if (/\bbars?\b|\bkPa\b|\bpsi\b/i.test(line)) k.add("pressure");
  if (/\blit(?:re|er)s?\b|\bgal(?:lon)?s?\b|\d\s?L\b/i.test(line)) k.add("vol");
  if (/\b(?:km|metres?|meters?|ft|miles?)\b|\d\s?m\b/i.test(line)) k.add("dist");
  return k;
}

// ── Sources ─────────────────────────────────────────────────────────────────

interface SrcNum {
  value: number;
  kind?: NumKind | null;
  /** Unités possibles d'un nombre nu, d'après sa ligne et son titre. */
  near: Set<NumKind>;
}

export interface WrittenSources {
  nums: SrcNum[];
  /** Virages numérotés cités (« t7 », « c12 »). */
  corners: Set<string>;
  /** Mots des données et des consignes, pour reconnaître un nom propre inconnu. */
  words: Set<string>;
  /** Texte simplifié, pour les noms en plusieurs mots. */
  flat: string;
  /** Temps par secteur et par tour, s'ils sont dans les données. */
  sectors: Map<string, number[]>;
  laps: Map<number, number[]>;
  maxLap: number;
  positions: Set<number>;
  facts: GuardFacts;
  /** Temps de référence (meilleur tour, optimal, médiane) : un écart à eux se dit sans les recopier. */
  anchors: number[];
  /** Causes et états que les données mesurent. */
  measured: Set<Measure>;
  lang: string;
}

const CORNER_WORD =
  "(?:virages?|courbes?|turns?|corners?|curvas?|kurven?|curv[ae]|bochten?|bocht|zakr[ęe]t\\p{L}*|поворот\\p{L}*)";
const LAP_WORD = "(?:tours?|laps?|vueltas?|runden?|gir[io]|voltas?|ronden?|okrąże\\p{L}*|круг\\p{L}*)";
const SECTOR = "(?:S|secteur |sector |sektor |settore |setor |sektorze |сектор\\p{L}* )";

const flatten = (s: string) => ` ${plain(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

function cornerRefs(text: string): string[] {
  const out: string[] = [];
  const span = (a: string, b?: string) => {
    const x = parseInt(a, 10);
    const y = b ? parseInt(b, 10) : x;
    out.push(a.toLowerCase());
    for (let i = x; i <= y && y - x < 12; i++) out.push(String(i));
  };
  for (const m of text.matchAll(/(?<![\p{L}\d])[CT](\d{1,2}[A-C]?)(?:\s?[-–]\s?[CT]?(\d{1,2}))?(?![\p{L}\d.,]*\d)/gu)) span(m[1], m[2]);
  for (const m of text.matchAll(new RegExp(`(?<!\\p{L})${CORNER_WORD}\\s(?:n[°º]\\s?|numéro )?(\\d{1,2}[A-C]?)(?:\\s?[-–]\\s?(\\d{1,2}))?(?![\\p{L}\\d])`, "giu"))) span(m[1], m[2]);
  return out;
}

/** Bloc d'exemple (graphique) des consignes : ses valeurs ne sont pas des données. */
const EXAMPLES = /^```[\s\S]*?^```/gm;

/**
 * Ce que l'IA a reçu. Seuls les messages du **pilote** font foi (données jointes comprises) :
 * le prompt système contient des exemples chiffrés, et une ancienne réponse n'est pas une donnée.
 */
export function writtenSources(messages: readonly AIMessage[], lang = "en"): WrittenSources {
  const data = messages.filter((m) => m.role === "user").map((m) => m.content).join("\n\n").replace(EXAMPLES, " ");
  const all = `${data}\n${messages.filter((m) => m.role === "system").map((m) => m.content).join("\n")}`;
  const nums: SrcNum[] = [];
  const sectors = new Map<string, number[]>();
  const laps = new Map<number, number[]>();
  const positions = new Set<number>();
  const anchors = new Set<number>();
  let maxLap = 0;
  let head = new Set<NumKind>();
  let table = new Set<NumKind>();
  for (const raw of data.split("\n")) {
    const line = bare(raw);
    if (/^\s*#/.test(raw)) head = kindsOfLine(line);
    if (!/^\s*\|/.test(raw)) table = new Set();
    else if (!table.size) table = kindsOfLine(line);
    const near = new Set([...kindsOfLine(line), ...head, ...table]);
    const found = readNums(line);
    for (const n of found) {
      nums.push({ value: n.value, kind: n.kind, near });
      if (n.kind === "laps") maxLap = Math.max(maxLap, n.value);
      // Le même endroit se dit en mètres ou en kilomètres.
      if (n.kind === "dist") for (const k of [1000, 0.001]) nums.push({ value: n.value * k, kind: "dist", near });
    }
    for (const m of line.matchAll(/\bL(\d{1,4})\b/g)) maxLap = Math.max(maxLap, Number(m[1]));
    for (const m of line.matchAll(/\bP(\d{1,3})\b/g)) positions.add(Number(m[1]));
    for (const m of line.matchAll(/\bS([123])\s(\d+[.,]\d+)/g)) sectors.set(m[1], [...(sectors.get(m[1]) ?? []), Number(m[2].replace(",", "."))]);
    if (/\b(?:best|optimal|median|record)\b/i.test(line)) for (const n of found) if (n.kind === "time" && n.value >= 30 && n.decimals >= 2 && anchors.size < 12) anchors.add(n.value);
    const lap = /^\s*(?:[-*•]\s*)?L(\d{1,4})\b/.exec(line);
    if (lap) laps.set(Number(lap[1]), [...(laps.get(Number(lap[1])) ?? []), ...found.map((n) => n.value)]);
  }
  return {
    nums,
    corners: new Set(cornerRefs(bare(data))),
    words: new Set(flatten(all).trim().split(" ")),
    flat: flatten(data),
    sectors,
    laps,
    maxLap,
    positions,
    facts: factsFrom(data),
    anchors: [...anchors],
    measured: new Set((Object.entries(EVIDENCE) as [Measure, RegExp][]).filter(([, re]) => re.test(data)).map(([c]) => c)),
    lang: lang.slice(0, 2).toLowerCase(),
  };
}

/** Ce que les données (en anglais) mesurent vraiment, par cause. */
type Measure = Cause | "tyreTemp" | "rain";
const EVIDENCE: Record<Measure, RegExp> = {
  tyreTemp: /(?:tyre|carcass|surface) temps?\b[^\n]*\d|cold[- ]tyres?|overheat/i,
  tyres: /tyre wear|rubber|tyre temp|degradation/i,
  fuel: /fuel[^\n]*\d/i,
  brakes: /brake temps?[^\n]*\d|lock-?up|locking|brake fade/i,
  traffic: /traffic|blue flag|lapped|lapping|overtak|gap to (?:class )?car|dirty air/i,
  damage: /damage[^\n]*[1-9]|contacts?: [1-9]|contact with/i,
  weather: /\brain \d|\bwind \d|wetness|\bwet\b|track \d+(?:\.\d+)?\s?°/i,
  // « rain 0% » dit qu'il ne pleut pas : la pluie n'explique rien (A-2, audit du 31/12).
  rain: /(?:\brain|\bwetness|\bwettest point) (?!0(?:[.,]0+)?\s?%)\d|\brain(?:ing|y| expected| coming)\b|\b(?:wet|damp) (?:track|lap|line|race|session|conditions)/i,
  penalty: /penalt[^\n]*[1-9]|drive-through|stop and go/i,
};

/** Supposition dite comme telle, ou négation : la phrase n'affirme pas la cause (10 langues). */
const HEDGED =
  /(?:peut-etre|probabl|suppos|hypothe|possib|pourrai|impossib|\bsans\b|\bpas\b|\bni\b|non mesur|\bmay\b|\bmight\b|could|likely|perhaps|\bnot\b|without|cannot|quiza|tal vez|podri|\bsin\b|\bno\b|vielleicht|wahrscheinlich|moglich|konnte|\bnicht\b|\bohne\b|\bkein|forse|potrebbe|\bsenza\b|\bnon\b|talvez|poderia|provavel|\bsem\b|\bnao\b|\bmoze\b|prawdopodob|\bnie\b|\bbez\b|misschien|waarschijnlijk|mogelijk|\bniet\b|\bzonder\b|\bgeen\b|vozmozhno|veroyatno|mozhet|\bne\b)/;

const RAIN_WORD = /\b(?:pluie|rain\w*|lluvia|regen|pioggia|chuva|deszcz\w*|dozhd\w*)\b/;

/** « Trop froids », « still cold » : l'adverbe retiré, les motifs de la radio reconnaissent l'état. */
const DEGREE = /(?<!\p{L})(?:trop|très|encore|bien|too|very|still|quite|muy|demasiado|todavía|zu|sehr|noch|troppo|molto|ancora|muito|ainda|слишком|очень|ещё|zbyt|bardzo|jeszcze|te|erg|nog)\s/giu;

const NO_FACTS: GuardFacts = { damagePct: null, penaltyPending: false, tyreTempsC: [], tyreRubberPct: [], rainPct: null, windKmh: null };

/** Cause ou état affirmé que les données ne mesurent pas. */
function unmeasured(s: string, src: WrittenSources): string | null {
  if (HEDGED.test(plain(s))) return null;
  // Pneus dits « froids » ou « chauds » : reconnus par les motifs de la radio.
  if (!src.measured.has("tyreTemp")) {
    const bareClaim = s.replace(DEGREE, "");
    const claim = [100, 0].some((t) => contradictionIn(bareClaim, { ...NO_FACTS, tyreTempsC: [t, t, t, t] }));
    if (claim) return "tyreTemp";
  }
  // Proposition par proposition : « … à cause de X, … trafic … » ne relie pas les deux.
  for (const part of s.split(/[,;:()]/)) {
    const cause = causeAsked(part);
    if (cause && !src.measured.has(cause)) return cause;
    if (cause === "weather" && RAIN_WORD.test(plain(part)) && !src.measured.has("rain")) return "rain";
  }
  return null;
}

// ── Un nombre ───────────────────────────────────────────────────────────────

const close = (a: number, n: { value: number; decimals: number }) =>
  Math.abs(Math.abs(a) - n.value) <= 0.5 * Math.pow(10, -n.decimals) + 1e-9;

function inSources(n: NumRef, src: WrittenSources): boolean {
  const k = n.kind ?? null;
  return src.nums.some((s) => {
    if (!close(s.value, n)) return false;
    if (!k || s.kind === k) return true;
    if (s.kind) return false;
    return !STRICT.has(k) || s.near.has(k);
  });
}

/** Petit entier de langage (« 2 crans », « 3 tours propres »), pas une mesure. */
const smallCount = (n: NumRef) => n.decimals === 0 && n.value <= 3 && (!n.kind || n.kind === "laps");

/** Résultat d'un calcul simple entre deux chiffres reçus, cités dans la même ligne. */
function computed(n: NumRef, operands: readonly NumRef[], anchors: readonly number[]): boolean {
  // « L21 en 2:28.400, +1.700 s sur ton meilleur » : écart d'un temps cité à un temps de référence.
  if (n.decimals >= 1 && (!n.kind || n.kind === "time") && operands.some((o) => o.kind === "time" && o.value >= 30 && anchors.some((a) => close(o.value - a, n)))) return true;
  for (let i = 0; i < operands.length; i++) {
    for (let j = 0; j < operands.length; j++) {
      if (i === j) continue;
      const a = operands[i].value;
      const b = operands[j].value;
      const same = operands[i].kind === operands[j].kind || !operands[i].kind || !operands[j].kind;
      if (same && i < j && (close(a - b, n) || close(a + b, n) || close((a + b) / 2, n))) return true;
      if (b !== 0 && close(a / b, n)) return true;
      if (b !== 0 && n.kind === "pct" && (close((a / b) * 100, n) || close(((a - b) / b) * 100, n))) return true;
      if (i < j && close(a * b, n)) return true;
    }
  }
  return false;
}

// ── Une phrase ──────────────────────────────────────────────────────────────

/** Noms de virage connus de l'app, tous circuits : cités sans être dans les données = inventés. */
const KNOWN_CORNERS: string[] = [
  ...new Set([
    ...CORNER_TABLE.flatMap((t) => t.corners.map((c) => c.name ?? "")),
    ...BRAKING_GUIDE.flatMap((t) => t.corners.map((c) => c.name)),
  ]),
]
  .map((n) => n.replace(/\s*\(.*\)$/, "").trim())
  .filter((n) => /^\p{Lu}/u.test(n) && !/\d/.test(n) && n.includes(" "));

/** Mots à majuscule admis partout : sigles, gommes et termes du jeu. */
const COMMON = new Set(
  ("lmu le mans ultimate hypercar soft medium hard wet pit stop drive through stop and go fuel save push coach ia ai discord " +
    "full course yellow safety car virtual energy hybrid garage setup").split(" "),
);

function unknownName(sentence: string, src: WrittenSources): string | null {
  // Allemand : tout nom commun prend une majuscule, le mot seul ne prouve rien.
  if (src.lang === "de") return null;
  // Libellé court sans ponctuation (« Réglages et Aérodynamique ») : majuscules de titre.
  if (!/[.!?…]\s*$/.test(sentence) && sentence.trim().split(/\s+/).length <= 5) return null;
  const re = /\p{Lu}\p{Ll}[\p{L}'’-]*/gu;
  for (const m of sentence.matchAll(re)) {
    if (m.index > 0 && /[\p{L}\d]/u.test(sentence[m.index - 1])) continue;
    // « Вебер » pour « Weber » : le nom est écrit à l'oreille et décliné, rien à comparer.
    if (/[а-яё]/i.test(m[0])) continue;
    // Début de phrase, après deux-points, guillemet, parenthèse ou puce : majuscule normale.
    const before = sentence.slice(0, m.index).replace(/\s+$/, "");
    if (!before || /[.!?…:;,•·|«"“([–—\-→/+\d]$/.test(before)) continue;
    // Suite de mots à majuscule (« Second Largest Time Loss ») : jugée sur le premier.
    if (/(?:^|[^\p{L}])\p{Lu}[\p{L}'’-]{2,}$/u.test(before)) continue;
    const parts = flatten(m[0]).trim().split(" ").filter((w) => w.length > 2);
    const known = (w: string) => src.words.has(w) || COMMON.has(w) || (w.endsWith("s") && src.words.has(w.slice(0, -1))) || src.words.has(`${w}s`);
    if (parts.length && !parts.some(known)) return m[0];
  }
  return null;
}

/** Temps attribué à un secteur ou à un tour : celui des données, pas un autre. */
function wrongPlace(s: string, src: WrittenSources, derived: ReadonlySet<number>): string | null {
  const link = "(?:\\s?[:=(]\\s?|\\s(?:en|in|at|à|a|de|di|of|von|van|w|в|with|avec|con|mit)\\s)";
  const back = "\\s(?:(?:au|en|in|im|nel|no|na|w|в|at|on|du|of|del|do)\\s)(?:(?:the|le|la|el|il|de)\\s)?";
  const check = (raw: string, at: number, known: number[] | undefined): boolean => {
    if (!known?.length || derived.has(at)) return true;
    const n = numbersIn(raw)[0];
    return !n || n.decimals < 2 || known.some((v) => close(v, n));
  };
  const T = "(\\d{1,2}:\\d{2}[.,]\\d{2,3}|\\d{2,3}[.,]\\d{2,3})(?![\\d.,:]*\\d)";
  const rules: [RegExp, boolean, (id: string) => number[] | undefined][] = [
    [new RegExp(`(?<![\\p{L}\\d])${SECTOR}([123])${link}${T}`, "giu"), true, (id) => src.sectors.get(id)],
    [new RegExp(`(?<![\\d.,:+−-])(\\d{2,3}[.,]\\d{2,3})(?:\\s?s)?${back}${SECTOR}([123])(?!\\d)`, "giu"), false, (id) => src.sectors.get(id)],
    [new RegExp(`(?<![\\p{L}\\d])(?:L|${LAP_WORD}\\s)(\\d{1,4})(?!:\\d)${link}${T}`, "giu"), true, (id) => src.laps.get(Number(id))],
    [new RegExp(`(?<![\\d.,:+−-])${T}(?:\\s?s)?${back}(?:L|${LAP_WORD}\\s)(\\d{1,4})(?!\\d)`, "giu"), false, (id) => src.laps.get(Number(id))],
  ];
  for (const [re, idFirst, known] of rules) {
    for (const m of s.matchAll(re)) {
      const [id, raw] = idFirst ? [m[1], m[2]] : [m[2], m[1]];
      // « 42.400 à 41.800 du L2 au L4 » : une plage, aucun temps n'est attribué à un tour précis.
      if (/^\s?(?:[-–,&]|à|au|a|al|to|bis|et|and|y|und|e|do|tot|до|и)\s?(?:L|S)?\d/iu.test(s.slice(m.index + m[0].length))) continue;
      if (!check(raw, m.index + m[0].indexOf(raw), known(id))) return m[0].trim();
    }
  }
  return null;
}

/** « 36e », « 36th », « 36º », « 36-м » : la marque d'un rang, collée au nombre. */
const RANK = "-?(?:[eè]me|ère|ers?|re|nde?|e|st|nd|rd|th|ste|de|º|ª|ый|ий|ой|ая|ое|ом|ем|го|му|й|я|е|м)(?!\\p{L})";
const PLACE_WORD = "(?:places?|positions?|platz|posici[óo]n(?:es)?|posizion[ei]|posiç(?:ão|ões)|posto|lugar|puesto|plaats|plek|miejsc\\p{L}*|pozycj\\p{L}*|мест\\p{L}*|позици\\p{L}*)";
/** Allemand, polonais : « 36. Runde ». Le point seul ne marque un rang que devant ces mots. */
const RANK_LAP = new RegExp(`^(?:${RANK}|\\.)\\s${LAP_WORD}(?!\\p{L})`, "iu");
const RANK_PLACE = new RegExp(`^(?:${RANK}|\\.?\\s${PLACE_WORD}(?!\\p{L}))`, "iu");
const PLACE_BEFORE = new RegExp(`(?<!\\p{L})${PLACE_WORD}\\s$`, "iu");

/** « Au 36e tour », « 26e au général » : un rang, à comparer aux tours et aux places, pas aux mesures. */
function knownRank(s: string, n: Num, src: WrittenSources): boolean {
  const after = s.slice(n.at + n.raw.length);
  if (RANK_LAP.test(after)) return n.value >= 1 && n.value <= src.maxLap;
  if (!RANK_PLACE.test(after) && !PLACE_BEFORE.test(s.slice(0, n.at))) return false;
  return src.positions.has(n.value) || src.nums.some((x) => !x.kind && x.value === n.value);
}

/**
 * Faute d'une phrase, ou `null`. `earlier` : chiffres reçus déjà cités dans la ligne (opérandes
 * d'un calcul) ; ceux de la phrase y sont ajoutés.
 */
function faultIn(sentence: string, src: WrittenSources, earlier: NumRef[], heading = false): WrittenFault | null {
  const s = bare(sentence);
  const nums = readNums(s);
  const derived = new Set<number>();
  const pending: Num[] = [];
  const lapRef = new RegExp(`(?<!\\p{L})${LAP_WORD}\\s(?:n[°º]\\s?)?(?:\\d+\\s?(?:[-–,&]|à|a|to|bis|et|and|y|und|e|do|tot|do|и|до)\\s?)*$`, "iu");
  for (const n of nums) {
    // « tour 14 », « tours 5 à 8 » : un numéro de tour de la séance.
    if (n.decimals === 0 && lapRef.test(s.slice(0, n.at)) && n.value >= 1 && n.value <= src.maxLap) continue;
    if (n.decimals === 0 && knownRank(s, n, src)) continue;
    if (inSources(n, src)) earlier.push(n);
    else if (!smallCount(n)) pending.push(n);
  }
  for (const n of pending) {
    if (!computed(n, earlier, src.anchors)) return { reason: "number", detail: n.raw };
    derived.add(n.at);
  }
  for (const m of s.matchAll(/(?<![\p{L}\d])L(\d{1,4})(?![\p{L}\d])/gu)) {
    if (Number(m[1]) < 1 || Number(m[1]) > src.maxLap) return { reason: "number", detail: m[0] };
  }
  for (const m of s.matchAll(/(?<![\p{L}\d])P(\d{1,3})(?![\p{L}\d])/gu)) {
    if (!src.positions.has(Number(m[1])) && !src.nums.some((x) => !x.kind && x.value === Number(m[1]))) return { reason: "number", detail: m[0] };
  }
  const corner = cornerRefs(s).find((c) => !src.corners.has(c));
  if (corner) return { reason: "corner", detail: corner };
  const known = KNOWN_CORNERS.find((name) => s.includes(name) && !src.flat.includes(flatten(name)));
  if (known) return { reason: "corner", detail: known };
  const place = wrongPlace(s, src, derived);
  if (place) return { reason: "place", detail: place };
  const name = heading ? null : unknownName(s, src);
  if (name) return { reason: "name", detail: name };
  const contra = contradictionIn(s, src.facts);
  // « On ne peut pas dire si les pneus étaient froids » n'affirme rien.
  if (contra && !(contra.startsWith("tyres") && HEDGED.test(plain(s)))) return { reason: "contradiction", detail: contra };
  const cause = unmeasured(s, src);
  return cause ? { reason: "unmeasured", detail: cause } : null;
}

// ── Une ligne ───────────────────────────────────────────────────────────────

/** Abréviation suivie d'un nombre : son point ne finit pas la phrase. */
const ABBREV = /(?:^|[\s(«"“])(?:env|max|min|approx|aprox|appr|ca|circa|c|ungef|bzw|vs|resp|cf|art|ex|no|nr|n|núm|num|ok|ок|прим|прибл|макс|мин)\.$/iu;
const RANKED = new RegExp(`^(?:${LAP_WORD}|${PLACE_WORD})(?!\\p{L})`, "iu");

/** Phrases d'une ligne : « env. 3 s », « max. » ne coupent pas (la suite est en minuscule). */
function splitLine(line: string): string[] {
  const out: string[] = [];
  for (const s of sentences(line)) {
    const first = s.replace(/^[*_"«“(\s]+/, "");
    const prev = out[out.length - 1] ?? "";
    // Suite en minuscule, « env. 3 s », « 36. Runde ». « … au T4. 12 tours restants » : deux phrases.
    const same = /^[\p{Ll})]/u.test(first) ? !/[!?]$/.test(prev) : /^\d/.test(first) ? ABBREV.test(prev) : /(?<![\d.,:])\d{1,3}\.$/.test(prev) && RANKED.test(first);
    if (out.length && same) out[out.length - 1] += ` ${s}`;
    else if (out.length && !/[\p{L}\p{N}]/u.test(s)) out[out.length - 1] += s;
    // « **1. Forces** » : le numéro n'est pas une phrase.
    else if (out.length && !/\p{L}/u.test(out[out.length - 1])) out[out.length - 1] += ` ${s}`;
    else out.push(s);
  }
  return out;
}

/** Rang d'un titre (1 à 6 pour « # », 7 pour une ligne en gras seule) ; 0 = pas un titre. */
function headingLevel(line: string): number {
  const h = /^\s*(#{1,6})\s/.exec(line);
  if (h) return h[1].length;
  return /^\s*(?:\d+[.)]\s*)?\*\*[^*]+\*\*\s*:?\s*$/.test(line) ? 7 : 0;
}

interface Line {
  text: string | null;
  faults: WrittenFault[];
}

function guardLine(line: string, src: WrittenSources, done: boolean): Line {
  const mark = /^\s*(?:>\s*)?(?:[-*•+]\s+|\d{1,2}[.)]\s+)?/.exec(line)?.[0] ?? "";
  const body = line.slice(mark.length);
  if (!body.trim()) return { text: done ? line : null, faults: [] };
  if (headingLevel(line)) {
    const f = done ? faultIn(body.replace(/^\s*#+\s*/, "").replace(/^\d+[.)]\s*/, ""), src, [], true) : null;
    return { text: f || !done ? null : line, faults: f ? [f] : [] };
  }
  const parts = splitLine(body);
  // Dernière phrase encore en cours d'écriture : gardée pour plus tard.
  if (!done) parts.pop();
  const kept: string[] = [];
  const cited: NumRef[] = [];
  for (const p of parts) {
    const f = faultIn(p, src, cited);
    if (f) return { text: close2(mark, kept), faults: [f] };
    kept.push(p);
  }
  if (done) return { text: line, faults: [] };
  return { text: kept.length ? mark + kept.join(" ") : null, faults: [] };
}

/** Phrases gardées, gras refermé ; `null` si rien de lisible ne reste. */
function close2(mark: string, kept: string[]): string | null {
  const text = kept.join(" ").trim();
  if (plain(text).replace(/[^\p{L}]/gu, "").length < 8) return null;
  return mark + (text.split("**").length % 2 === 0 ? `${text}**` : text);
}

// ── Tableaux et blocs ───────────────────────────────────────────────────────

const isRow = (l: string) => /^\s*\|/.test(l);
const isRule = (l: string) => /^\s*\|?[\s:|-]+\|?\s*$/.test(l) && l.includes("-");

function guardTable(rows: string[], src: WrittenSources): Line {
  const faults: WrittenFault[] = [];
  const cells = (r: string) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const heads = cells(rows[0]).map((h) => [...kindsOfLine(h)][0]);
  const kept = rows.filter((r, i) => {
    if (isRule(r)) return true;
    const cited: NumRef[] = [];
    for (const [c, cell] of cells(r).entries()) {
      const unit = heads[c];
      // Unité seulement dans l'en-tête (« Vitesse (km/h) ») : rendue à la cellule.
      const text = i > 0 && unit === "speed" && /^[-+−]?\d+(?:[.,]\d+)?$/.test(cell) ? `${cell} km/h` : i > 0 && unit === "pct" && /^\d+(?:[.,]\d+)?$/.test(cell) ? `${cell} %` : cell;
      const f = faultIn(text, src, cited, true);
      if (f) {
        faults.push(f);
        return false;
      }
    }
    return true;
  });
  const bodyRows = kept.filter((r) => !isRule(r) && r !== rows[0]);
  return { text: kept[0] === rows[0] && (bodyRows.length || rows.length <= 2) ? kept.join("\n") : null, faults };
}

/** Bloc ``` : graphique (toutes ses valeurs) ou objectifs (chacun à part). Illisible : retiré. */
function guardFence(open: string, inner: string, src: WrittenSources): Line {
  const drop = (detail: string, reason: WrittenReason = "number"): Line => ({ text: null, faults: [{ reason, detail }] });
  let v: unknown;
  try {
    v = JSON.parse(inner);
  } catch {
    const f = inner.split("\n").map((l) => faultIn(l, src, [], true)).find(Boolean);
    return f ? { text: null, faults: [f] } : { text: `${open}\n${inner}\n\`\`\``, faults: [] };
  }
  const o = (v ?? {}) as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === "string" || typeof x === "number" ? String(x) : "");
  if (Array.isArray(o.series)) {
    const unit = text(o.unit);
    const kind = [...kindsOfLine(unit)][0] ?? (/^(?:lap|s)$/i.test(unit) ? "time" : null);
    for (const s of o.series as { name?: unknown; values?: unknown[] }[]) {
      for (const raw of Array.isArray(s?.values) ? s.values : []) {
        const n = raw == null ? null : numbersIn(bare(text(raw)))[0];
        if (n && !inSources({ ...n, kind: n.kind ?? kind }, src)) return drop(n.raw);
      }
    }
    for (const l of [o.title, ...(Array.isArray(o.labels) ? o.labels : []), ...(o.series as { name?: unknown }[]).map((s) => s?.name)]) {
      const f = faultIn(text(l), src, [], true);
      if (f) return drop(f.detail, f.reason);
    }
  } else if (Array.isArray(o.objectives)) {
    const faults: WrittenFault[] = [];
    const list = (o.objectives as Record<string, unknown>[]).filter((x) => {
      if (!x || typeof x !== "object") return false;
      const cited: NumRef[] = [];
      // Unité dite dans la mesure (« Vitesse mini (km/h) ») : vaut pour les deux valeurs.
      const speed = /km\/h|mph/i.test(text(x.metric));
      for (const p of [x.title, x.metric, x.current, x.target].map(text)) {
        const f = faultIn(speed && /^\s*\d+(?:[.,]\d+)?\s*$/.test(p) ? `${p} km/h` : p, src, cited, true);
        if (f) {
          faults.push(f);
          return false;
        }
      }
      return true;
    });
    if (faults.length) return { text: list.length ? `${open}\n${JSON.stringify({ ...o, objectives: list })}\n\`\`\`` : null, faults };
  }
  return { text: `${open}\n${inner}\n\`\`\``, faults: [] };
}

// ── Texte entier ────────────────────────────────────────────────────────────

/**
 * Texte vérifié. `streaming` : seules les phrases terminées sont rendues, et un titre attend
 * sa première ligne ; le texte rendu ne fait donc que s'allonger (il est lu au fur et à mesure).
 */
export function guardWritten(text: string, src: WrittenSources, streaming = false): WrittenResult {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: { text: string; level: number }[] = [];
  const faults: WrittenFault[] = [];
  /** Titres en attente de leur contenu, avec leurs lignes vides. */
  let waiting: { text: string; level: number }[] = [];
  let blanks = 0;
  const put = (l: Line, level = 0) => {
    faults.push(...l.faults);
    if (l.text == null) return;
    const gap = Array.from({ length: Math.min(blanks, 1) }, () => ({ text: "", level: 0 }));
    blanks = 0;
    if (level) {
      // Un titre du même rang ou plus haut : le précédent est resté sans contenu.
      waiting = waiting.filter((w) => !w.level || w.level < level);
      waiting.push(...gap, { text: l.text, level });
      return;
    }
    out.push(...waiting, ...gap, { text: l.text, level });
    waiting = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const last = i === lines.length - 1;
    const fence = /^\s*```/.test(line);
    if (fence) {
      let j = i + 1;
      while (j < lines.length && !/^\s*```/.test(lines[j])) j++;
      if (j >= lines.length && streaming) break;
      put(guardFence(line.trim(), lines.slice(i + 1, j).join("\n"), src));
      i = j;
    } else if (isRow(line)) {
      let j = i;
      while (j < lines.length && isRow(lines[j])) j++;
      // Tableau en cours d'écriture : jugé entier (une ligne de plus peut le faire tomber).
      if (streaming && (j >= lines.length || (j === lines.length - 1 && !lines[j].trim()))) break;
      put(guardTable(lines.slice(i, j), src));
      i = j - 1;
    } else if (!line.trim()) {
      blanks++;
    } else {
      put(guardLine(line, src, !(last && streaming)), headingLevel(line));
    }
  }
  return { text: out.map((l) => l.text).join("\n").trim(), faults };
}
