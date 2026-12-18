/**
 * Redite ciblée (« répète ce que tu as dit sur les pneus », « c'était quoi ton
 * conseil sur l'avant ? ») — module pur, plus un petit historique des phrases dites.
 *
 * « Répète » seul redit la dernière phrase (`voice.repeatLast`). Ici, le pilote
 * nomme un sujet : on cherche la phrase **la plus récente** sur ce sujet parmi celles
 * réellement dites (début de lecture, `onSpeechEvent`) dans les 10 dernières minutes.
 * Rien sur ce sujet : on le dit, sans inventer.
 *
 * Le sujet se lit par mots-clés, dans la langue de la question (les phrases dites
 * sont dans la même langue). Plusieurs sujets cités (« les pneus avant ») : la phrase
 * doit les contenir tous.
 */

import { latinRx, latinize } from "@/lib/latinize";
import { normalize } from "./router";

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

export type RecallTopic = "tyres" | "fuel" | "gap" | "front" | "rear" | "brakes" | "weather" | "pit" | "energy" | "gearbox";

const TOPICS: Record<string, Record<RecallTopic, string>> = {
  fr: {
    tyres: "pneus?|gommes?",
    fuel: "essence|carburant|conso|consommation|reservoir|fuel",
    gap: "ecarts?|avance|retard",
    front: "avant",
    rear: "arriere",
    brakes: "freins?|freinage",
    weather: "pluie|meteo|pleut|pleuvoir",
    pit: "stands?|arrets?|box",
    energy: "batterie|energie|hybride",
    gearbox: "boite|rapports?",
  },
  en: {
    tyres: "tyres?|tires?",
    fuel: "fuel|petrol|consumption",
    gap: "gaps?",
    front: "front",
    rear: "rear",
    brakes: "brakes?|braking",
    weather: "rain|weather|raining",
    pit: "pits?|stops?|box",
    energy: "battery|energy|hybrid",
    gearbox: "gears?|gearbox|gearing",
  },
  es: {
    tyres: "neumaticos?|gomas?|ruedas",
    fuel: "combustible|gasolina|consumo",
    gap: "diferencia|distancia|hueco",
    front: "delanteros?|delanteras?|delante",
    rear: "traseros?|traseras?",
    brakes: "frenos?|frenada",
    weather: "lluvia|llueve|tiempo",
    pit: "boxes|box|paradas?",
    energy: "bateria|energia|hibrido",
    gearbox: "caja|marchas",
  },
  de: {
    tyres: "reifen",
    fuel: "sprit|benzin|kraftstoff|verbrauch|tank",
    gap: "abstand|vorsprung|ruckstand",
    front: "vorne|vorderachse|vorderreifen",
    rear: "hinten|hinterachse|hinterreifen",
    brakes: "bremsen?",
    weather: "regen|wetter|regnet",
    pit: "box|boxenstopp|stopp",
    energy: "batterie|energie|hybrid",
    gearbox: "getriebe|gange?|ubersetzung",
  },
  it: {
    tyres: "gomme|gomma|pneumatici|pneumatico",
    fuel: "benzina|carburante|consumo",
    gap: "distacco|gap|vantaggio",
    front: "anteriori|anteriore|davanti",
    rear: "posteriori|posteriore",
    brakes: "freni|freno|frenata",
    weather: "pioggia|meteo|piove",
    pit: "box|sosta|soste",
    energy: "batteria|energia|ibrido",
    gearbox: "cambio|marce|rapporti",
  },
  pt: {
    tyres: "pneus?",
    fuel: "combustivel|gasolina|consumo",
    gap: "diferenca|distancia|gap|vantagem",
    front: "dianteiros?|dianteiras?|dianteiro|frente",
    rear: "traseiros?|traseiras?",
    brakes: "freios?|travoes|travao|frenagem|travagem",
    weather: "chuva|chove|tempo",
    pit: "box|boxes|paradas?|pit",
    energy: "bateria|energia|hibrido",
    gearbox: "cambio|caixa|marchas",
  },
  ru: {
    tyres: latinize("шин\\w*|резин\\w+|покрыш\\w+|колеса|колесах"),
    fuel: latinize("топлив\\w+|бензин\\w*|расход\\w*|бак\\w?"),
    gap: latinize("отрыв\\w*|отставани\\w+|разрыв\\w*|преимуществ\\w+"),
    front: latinize("передн\\w+|спереди|перед|переда|переде"),
    rear: latinize("задн\\w+|сзади|зад|зада|заде"),
    brakes: latinize("тормоз\\w*|торможени\\w+"),
    weather: latinize("дожд\\w+|погод\\w+|осадк\\w+"),
    pit: latinize("бокс\\w*|пит|питы|пита|пит стоп\\w*|остановк\\w+|заезд\\w*"),
    energy: latinize("батаре\\w+|энерги\\w+|гибрид\\w*|заряд\\w*"),
    gearbox: latinize("коробк\\w+|передач\\w*|передаточн\\w+"),
  },
  pl: {
    tyres: "opon\\w*|gum\\w*|ogumieni\\w+",
    fuel: "paliw\\w+|benzyn\\w+|spalani\\w+|zuzyci\\w+ paliwa|bak\\w*",
    gap: "strat\\w+|przewag\\w+|roznic\\w+|odstep\\w*",
    front: "przedni\\w*|przod|przodu|przodzie",
    rear: "tyln\\w+|tyl|tylu|tyle",
    brakes: "hamulc\\w+|hamulec|hamowani\\w+",
    weather: "deszcz\\w*|pogod\\w+|pada|padac|opad\\w+",
    pit: "boks\\w*|pit|pit stop\\w*|zjazd\\w*|postoj\\w*|alei",
    energy: "bateri\\w+|energi\\w+|hybryd\\w+",
    gearbox: "skrzyni\\w*|bieg|biegi|biegow|biegach|przelozen\\w+",
  },
  nl: {
    tyres: "(?:voor|achter|regen|linker|rechter)?banden|(?:voor|achter)?band|bandjes|bandenslijtage|bandentemperatu\\w+|bandenspanning",
    fuel: "brandstof|benzine|brandstofverbruik|verbruik|tank|nafte?|sprit|fuel",
    gap: "verschil|afstand|achterstand|voorsprong|gat|gap",
    front: "vooraan|voorkant|vooras|voorbanden|voorband|voorwielen|voorremmen|voorvleugel|linksvoor|rechtsvoor",
    rear: "achteraan|achterkant|achteras|achterbanden|achterband|achterwielen|achterremmen|achtervleugel|linksachter|rechtsachter",
    brakes: "remmen|rem|voorremmen|achterremmen|remtemperatu\\w+",
    weather: "regen|regent|regenen|het weer|weerbericht|weersverwachting|bui|buien",
    pit: "pits?|box|pitstops?|pitstraat|stops?",
    energy: "batterij|accu|energie|hybride",
    gearbox: "versnellingsbak|bak|versnelling|versnellingen|overbrenging",
  },
};

/** Demande de redite (il faut aussi un sujet cité pour que ce soit une redite ciblée). */
const ASK: Record<string, RegExp> = {
  fr: /(^| )(repete|repetes|redis|redit|rappelle moi ce que|c etait quoi|qu est ce que tu (m )?as dit|qu est ce que tu disais|tu (m )?as dit quoi|ce que tu (m )?as dit|ce que tu disais|tu disais quoi|ton conseil|ta remarque|ton message|ton annonce)( |$)/,
  en: /(^| )(repeat|say again|what did you say|what was (your|the) (advice|tip|call|message)|what you said|your advice|your tip|you said about|remind me what you said)( |$)/,
  es: /(^| )(repite|repiteme|repetir|que dijiste|que has dicho|lo que dijiste|lo que has dicho|tu consejo|que me dijiste|cual era tu consejo)( |$)/,
  de: /(^| )(wiederhol|wiederhole|wiederholen|was hast du (mir )?(gesagt|uber)|was du (mir )?gesagt hast|dein tipp|dein rat|was war dein)( |$)/,
  it: /(^| )(ripeti|ripetimi|cosa hai detto|che hai detto|quello che hai detto|il tuo consiglio|cosa dicevi)( |$)/,
  pt: /(^| )(repete|repita|o que voce disse|o que disseste|o que tu disseste|o que voce falou|que voce falou|seu conselho|teu conselho|o que disse)( |$)/,
  ru: latinRx("(^| )(повтори|повторить|повторите|скажи еще раз|что ты (?:мне )?(?:сказал|сказала|говорил|говорила|советовал|советовала)|что было (?:сказано )?(?:про|насчет)|о чем ты говорил\\w?|ты (?:сказал|говорил|сказала|говорила)|твой совет|твоего совета|твое сообщение|напомни что)( |$)"),
  pl: /(^| )(powtorz|powtorzyc|powiedz (?:to )?jeszcze raz|co (?:mi )?(?:mowiles|mowilas|powiedziales|powiedzialas|radziles|radzilas)|co to bylo (?:z|o)|co bylo (?:z|o)|twoja rada|twoja uwaga|twoj komunikat|jaka byla (?:twoja )?rada|przypomnij co)( |$)/,
  nl: /(^| )(herhaal|herhalen|zeg (?:het |dat |me )*(?:nog eens|nog een keer|nog 1 keer|opnieuw)|wat (?:heb|had) je (?:me |mij |net |daarnet )*(?:gezegd|verteld)|wat zei je|wat je (?:me |net |daarnet )*(?:zei|vertelde|gezegd hebt|hebt gezegd)|wat vertelde je|wat was (?:je|jouw|het|dat) (?:advies|tip|bericht|melding|boodschap|opmerking)|(?:je|jouw) (?:advies|tip|bericht|melding|opmerking)|herinner me aan wat)( |$)/,
};

const rx = (alt: string) => new RegExp(`(^| )(${alt})( |$)`);

/** Sujets cités dans un texte normalisé (ordre fixe). */
export function topicsIn(norm: string, lang: string): RecallTopic[] {
  const table = TOPICS[lng(lang)] ?? TOPICS.en;
  return (Object.keys(table) as RecallTopic[]).filter((k) => rx(table[k]).test(norm));
}

/** « Répète ce que tu as dit sur les pneus » → sujets demandés ; null si ce n'est pas une redite ciblée. */
export function parseRecall(norm: string, lang: string): RecallTopic[] | null {
  if (!(ASK[lng(lang)] ?? ASK.en).test(norm)) return null;
  const topics = topicsIn(norm, lang);
  return topics.length ? topics : null;
}

// ── Historique des phrases dites ────────────────────────────────────────────

/** Fenêtre de la redite ciblée (ms). */
export const RECALL_WINDOW_MS = 10 * 60_000;
/** Phrases gardées au plus. */
const KEEP = 80;

export interface SaidLine {
  at: number;
  text: string;
}

export class SpokenHistory {
  private list: SaidLine[] = [];

  reset(): void {
    this.list = [];
  }

  add(text: string, at: number): void {
    const s = (text || "").trim();
    if (!s) return;
    this.list.push({ at, text: s });
    if (this.list.length > KEEP) this.list.splice(0, this.list.length - KEEP);
  }

  /** Phrases dites dans les `ms` dernières, de la plus ancienne à la plus récente. */
  recent(ms: number, now: number): string[] {
    return this.list.filter((e) => now - e.at <= ms).map((e) => e.text);
  }

  /** Phrase la plus récente (≤ 10 min) qui porte sur tous les sujets demandés, sinon null. */
  find(topics: RecallTopic[], lang: string, now: number): SaidLine | null {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (now - e.at > RECALL_WINDOW_MS) break;
      const said = topicsIn(normalize(e.text, lang), lang);
      if (topics.every((x) => said.includes(x))) return e;
    }
    return null;
  }
}

/** Historique de la séance (nourri par `ask.ts` à chaque début de lecture). */
export const spokenHistory = new SpokenHistory();
