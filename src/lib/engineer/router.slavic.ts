/**
 * Outils communs au russe et au polonais pour le routeur (module pur) : lecture des nombres
 * déclinés, et forme des motifs propres à une langue.
 *
 * Les deux langues déclinent cardinaux et ordinaux (« на пятом круге », « do piątego
 * okrążenia ») et nomment une voiture au féminin (« до четырнадцатой », « do czternastki ») :
 * une table mot → chiffre ne suffit pas.
 */

import type { PitCmd } from "./pitVoice";

/** Intention du lexique : mêmes champs que `Def` du routeur, en orthographe normale. */
export interface LexDef {
  id: string;
  family: string;
  idioms?: string[];
  /** « шин* » : tout mot qui commence ainsi (formes déclinées). */
  subjects?: string[];
  cues?: string[];
  exact?: string[];
}

/** Motifs des alertes « préviens-moi quand… ». */
export interface WatchLex {
  time: RegExp;
  laps: RegExp;
  secs: RegExp;
  fuel: RegExp;
  pit: RegExp;
  rain: RegExp;
  ahead: RegExp;
  behind: RegExp;
  leader: RegExp;
  battery: RegExp;
  energy: RegExp;
  below: RegExp;
  above: RegExp;
  full: RegExp;
  empty: RegExp;
  pct: RegExp;
  /** Pourcentage d'autre chose que la batterie. */
  notCharge: RegExp;
  gapWord: RegExp;
  less: RegExp;
  end: RegExp;
  /** « Il reste une heure » : groupe 1 = nombre d'heures (absent = 1). */
  hours?: RegExp;
  halfHour?: RegExp;
}

/** Motifs du routage propres à une langue. */
export interface RouteLex {
  who: RegExp;
  gapTo: RegExp;
  gapToNot: RegExp;
  judgment: RegExp;
  less: RegExp;
  tyreChoice: RegExp;
  tyreCount: RegExp;
  tyreWear: RegExp;
  tyreWord: RegExp;
  asking: RegExp;
  statement: RegExp;
}

/** Entités propres à une langue. */
export interface EntityLex {
  classes: [string, RegExp][];
  overall: RegExp;
  /** Groupe 1 ou 2 = la position. */
  pos: RegExp[];
  carNo: RegExp[];
  lap: RegExp[];
}

/** Tout ce que le routeur prend d'une langue slave. */
export interface SlavicLex {
  numbers: NumberLex;
  intents: LexDef[];
  triggers: string[];
  /** « Скажи, когда заезжать » : une question, malgré « скажи когда ». */
  notTrigger: RegExp;
  entity: EntityLex;
  watch: WatchLex;
  route: RouteLex;
  pit: [PitCmd, RegExp][];
  /** Demande polie (« можешь… ? ») : seule question qui reste un ordre. */
  politeAsk: RegExp;
  nextStop: { verb: RegExp; noun: RegExp; apply: RegExp };
  side: { side: RegExp; who: RegExp; alone: RegExp; not: RegExp; whoOk: RegExp };
  stopTime: { time: RegExp; what: RegExp; not: RegExp };
  /** « Не заливай », « nie tankuj » : refus, jamais une quantité à mettre. */
  refuseFuel: RegExp;
  alarm: RegExp;
  note: RegExp;
  quiet: RegExp;
}

// ── Nombres ──────────────────────────────────────────────────────────────────

export interface Ordinal {
  n: number;
  /** Genre : féminin sûr, féminin ou masculin (« шестой »), autre. */
  g: "f" | "fm" | "m";
}

export interface NumberLex {
  cardinals: Map<string, number>;
  ordinals: Map<string, Ordinal>;
  /** Numéro de voiture dit d'un nom (« семёрка », « czternastka »). */
  carNouns: Map<string, number>;
  /** Le mot « numéro », mis devant un numéro de voiture. */
  numberWord: string;
  /** Après un ordinal, ces mots en font un chiffre (« третий поворот » → « 3 поворот »). */
  after: RegExp;
  /** Idem avant (« круг пятый »). */
  before: RegExp;
  /** Prépositions qui n'acceptent ici que le féminin (« до шестой » : la voiture 6). */
  preps: Set<string>;
  /** « В тройке » : les trois premiers, pas la voiture n° 3. */
  inWord: string;
  /** « O czternastej » : l'heure se dit d'un ordinal féminin. */
  hourWord?: string;
}

/** Nombres en lettres → chiffres dans une suite de mots déjà en lettres latines. */
export function foldNumbers(toks: string[], L: NumberLex): string[] {
  const out: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const car = L.carNouns.get(toks[i]);
    if (car !== undefined && toks[i - 1] !== L.inWord) {
      // « Dwudziestka piątka » : dizaine + unité, deux noms.
      const u = car % 10 === 0 && car >= 20 ? L.carNouns.get(toks[i + 1]) : undefined;
      const full = u !== undefined && u < 10 ? car + u : car;
      if (full !== car) i++;
      if (out[out.length - 1] !== L.numberWord) out.push(L.numberWord);
      out.push(String(full));
      continue;
    }
    let j = i;
    let total = 0;
    let ord: Ordinal["g"] | null = null;
    let step = 1000; // valeur maximale admise pour le mot suivant
    while (j < toks.length && !(ord && step <= 1)) {
      const c: number | undefined = ord ? undefined : L.cardinals.get(toks[j]);
      const o: Ordinal | undefined = c === undefined ? L.ordinals.get(toks[j]) : undefined;
      const v: number | undefined = c ?? o?.n;
      if (v === undefined || v >= step || (j > i && v === 0)) break;
      total += v;
      if (o) ord = o.g;
      j++;
      // Centaine, dizaine, unité ; « 10 » à « 19 » ferment le nombre. Après un ordinal, seul
      // un ordinal peut suivre (« dwudziesty piąty »).
      step = v >= 100 ? 100 : v >= 20 ? 10 : 1;
      if (step === 1) break;
      if (ord && !L.ordinals.has(toks[j])) break;
    }
    if (j === i) {
      out.push(toks[i]);
      continue;
    }
    const prev = toks[i - 1] ?? "";
    const next = toks[j] ?? "";
    const word = toks[i];
    const single = j === i + 1;
    i = j - 1;
    if (!ord || L.after.test(next) || L.before.test(prev) || (L.hourWord && prev === L.hourWord && ord === "f")) {
      out.push(String(total));
      continue;
    }
    const fem = ord === "f" || (ord === "fm" && L.preps.has(prev));
    // « Первая », « вторая », « десятая (доля) » : trop courants pour un numéro de voiture.
    if (fem && (!single || (total >= 4 && total !== 10) || (total === 10 && L.preps.has(prev)))) out.push(L.numberWord, String(total));
    else if (single && total <= 10) out.push(word);
    else out.push(`p${total}`);
  }
  return out;
}

/** Produit des morceaux (« какой », « сколько ») × (« тс », « ти си ») → « какой тс »… */
export function cross(...parts: string[][]): string[] {
  return parts.reduce<string[]>((acc, p) => acc.flatMap((a) => p.map((b) => [a, b].filter(Boolean).join(" "))), [""]);
}
