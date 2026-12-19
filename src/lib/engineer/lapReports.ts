/**
 * Points réguliers demandés à la voix : « mon écart à chaque tour », « l'essence
 * tous les trois tours » (module pur).
 *
 * Avant, seul le chrono se réglait « à chaque tour » (`prefs.ts`). Ici le pilote
 * abonne n'importe quelle réponse locale courte : au passage de la ligne, l'ingénieur
 * redit la réponse qu'il aurait donnée à la question. « Arrête les rappels » efface
 * tout. Les abonnements ne durent que la séance ; ceux à retenir vivent dans `radioHabits.ts`.
 */

import { latinRx } from "@/lib/latinize";

/** Réponses locales qu'on peut redemander à chaque tour (intentions du routeur). */
export const LAP_REPORT_TOPICS = [
  "gap",
  "ahead",
  "behind",
  "position",
  "fuel",
  "tyres",
  "tyreTemp",
  "battery",
  "remaining",
  "pace",
  "classLeader",
] as const;
export type LapReportTopic = (typeof LAP_REPORT_TOPICS)[number];

/** Nombre max de points réguliers à la fois (au-delà, le plus ancien saute). */
export const MAX_LAP_REPORTS = 3;

export type LapReportCmd =
  | { kind: "add"; topic: LapReportTopic; every: number }
  | { kind: "remove"; topic: LapReportTopic }
  | { kind: "clear" };

/** « Arrête de me donner l'écart à chaque tour » : retirer ce point, pas l'ajouter. */
const STOP: Record<string, RegExp> = {
  fr: /(^| )(arrete|arretes|stop|cesse|plus besoin|ne me (donne|dis) plus|plus de|ca suffit|laisse tomber|c est bon pour|j ai compris pour)( |$)/,
  en: /(^| )(stop|quit|no more|don t|dont|no need|enough|drop|forget)( |$)/,
  es: /(^| )(deja de|para de|basta de|no me (des|digas) mas|ya no)( |$)/,
  de: /(^| )(hor auf|hoer auf|keine? .* mehr|nicht mehr)( |$)/,
  it: /(^| )(smetti|basta|non (darmi|dirmi) piu)( |$)/,
  pt: /(^| )(para de|pare de|chega de|nao (me )?(de|diga) mais)( |$)/,
  ru: latinRx("(^| )(хватит|перестань|прекрати|(?<!пит )стоп|больше не|не (?:надо|нужно|говори|сообщай|докладывай)(?: мне)?|отмени|отключи|убери)( |$)"),
  pl: /(^| )(przestan|dosc|(?<!pit )stop|koniec z|juz nie|nie (?:mow|podawaj|trzeba|musisz)(?: mi)?|wylacz|anuluj)( |$)/,
  nl: /(^| )((?<!pit )stop|hou op|schei uit|genoeg|niet meer|geen .* meer|hoeft niet|niet langer|laat maar)( |$)/,
};

const WORD_NUM: Record<string, number> = {
  deux: 2, trois: 3, quatre: 4, cinq: 5,
  two: 2, three: 3, four: 4, five: 5,
  dos: 2, tres: 3, cuatro: 4, cinco: 5,
  zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5,
  due: 2, tre: 3, quattro: 4, cinque: 5,
  dois: 2, duas: 2, quatro: 4,
  // Russe (latinisé) et polonais, cardinaux et ordinaux (« каждый второй круг », « co drugie okrążenie »).
  dva: 2, tri: 3, chetyre: 4, pyat: 5, vtoroy: 2, tretiy: 3, chetvertyy: 4, pyatyy: 5,
  dwa: 2, trzy: 3, cztery: 4, piec: 5, drugie: 2, trzecie: 3, czwarte: 4, piate: 5, dziesiate: 10, desyatyy: 10,
  // Néerlandais (« om de twee ronden », « elke derde ronde »).
  twee: 2, drie: 3, vijf: 5, tien: 10, tweede: 2, derde: 3, vierde: 4, vijfde: 5, tiende: 10, andere: 2,
};
const N = "(\\d{1,2}|[a-z]+)";

/** « à chaque tour » / « tous les N tours », sur le texte normalisé (sans accents). */
const EVERY: Record<string, RegExp[]> = {
  fr: [new RegExp(`tous les ${N} tours`), /(a chaque tour|chaque tour|tous les tours)/],
  en: [new RegExp(`every ${N} laps`), /(every lap|each lap)/],
  es: [new RegExp(`cada ${N} vueltas`), /(cada vuelta|todas las vueltas)/],
  de: [new RegExp(`alle ${N} runden`), /(jede runde|in jeder runde)/],
  it: [new RegExp(`ogni ${N} giri`), /(ogni giro|tutti i giri)/],
  pt: [new RegExp(`cada ${N} voltas`), /(a cada volta|cada volta|toda volta|todas as voltas)/],
  ru: [latinRx(`(?:кажд(?:ые|ый)|раз в|через каждые) ${N} круг(?:а|ов)?`), latinRx("(каждый круг|каждом круге|каждого круга|раз в круг|все круги)")],
  pl: [new RegExp(`(?:co|raz na|co kazde) ${N} (?:okrazeni[ea]|okrazen|kolk[oa]|kolek)`), /(co okrazenie|co kolko|kazde okrazenie|kazdym okrazeniu|kazdego okrazenia|kazde kolko|kazdym kolku)/],
  nl: [/(?:elke|iedere|om de|alle|per) (\d{1,2}|[a-z]+)(?:de|ste|e)? (?:ronden?|rondes|rondjes?|toeren|laps?)(?= |$)/, /(^| )((?:elke|iedere) (?:ronde|rondje|toer|lap)|ieder rondje|elk rondje|om de ronde|alle ronden)( |$)/],
};

const CLEAR: Record<string, RegExp> = {
  fr: /(arrete|stop|plus de|annule|coupe) (les |tes )?(rappels|points reguliers)/,
  en: /(stop|no more|cancel) (the |your )?(lap reports|lap updates|reminders)/,
  es: /(para|no mas|cancela) (los |tus )?(avisos|recordatorios)/,
  de: /(keine|stopp die|stoppe die) (rundenmeldungen|meldungen|erinnerungen)( mehr)?/,
  it: /(basta|ferma|annulla) (gli |i )?(aggiornamenti|promemoria)/,
  pt: /(para|pare|chega de|cancela) (com )?(os |seus )?(avisos|lembretes|boletins)/,
  ru: latinRx("(?:отмени|отключи|хватит|убери|стоп|прекрати|никаких|больше никаких|не надо) (?:все |эти |мои )?(?:регулярны\\w+ )?(?:напоминани\\w+|доклад\\w*|отчет\\w*|сводк\\w+)"),
  pl: /(?:anuluj|wylacz|dosc|stop|koniec|skoncz|zadnych|przestan z) (?:z |te |tych |wszystkie |wszystkich |moje )*(?:przypomnie\w+|raport\w*|meldunk\w+|meldunki)/,
  nl: /(?:stop|geen|genoeg|annuleer|schrap|zet|hou op|schei uit) (?:met |de |het |je |die |alle |vaste |meer )*(?:rondemeldingen|rondeberichten|herinneringen|meldingen|updates|rapporten)( |$)/,
};

const langOf = (lang: string) => (lang || "fr").slice(0, 2).toLowerCase();

/** Cadence citée (1 = chaque tour), ou null si la phrase n'en demande pas. */
export function everyLaps(norm: string, lang: string): number | null {
  const [many, each] = EVERY[langOf(lang)] ?? EVERY.fr;
  const m = many.exec(norm);
  if (m) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : WORD_NUM[m[1]];
    if (n && n >= 2 && n <= 20) return n;
  }
  return each.test(norm) ? 1 : null;
}

/**
 * Un seul côté nommé avec l'écart (« l'écart derrière à chaque tour ») : le point porte sur
 * cette voiture-là, pas sur les deux écarts. Les deux côtés, ou aucun : l'écart général.
 */
const SIDE: Record<string, { ahead: RegExp; behind: RegExp }> = {
  fr: { ahead: /(^| )(devant|precede)( |$)/, behind: /(^| )(derriere|me suit|poursuivant)( |$)/ },
  en: { ahead: /(^| )(ahead|in front)( |$)/, behind: /(^| )(behind|chasing)( |$)/ },
  es: { ahead: /(^| )(delante|adelante)( |$)/, behind: /(^| )(detras|atras)( |$)/ },
  de: { ahead: /(^| )(vor mir|vorne|vordermann)( |$)/, behind: /(^| )(hinter mir|hinten|hintermann)( |$)/ },
  it: { ahead: /(^| )(davanti)( |$)/, behind: /(^| )(dietro)( |$)/ },
  pt: { ahead: /(^| )(frente)( |$)/, behind: /(^| )(atras)( |$)/ },
  nl: { ahead: /(^| )(voor me|voor mij|voorligger)( |$)/, behind: /(^| )(achter me|achter mij|achterligger)( |$)/ },
};

/** Côté demandé par la phrase, ou null (aucun, ou les deux). */
export function gapSide(norm: string, lang: string): "ahead" | "behind" | null {
  const s = SIDE[langOf(lang)];
  if (!s) return null;
  const a = s.ahead.test(norm);
  const b = s.behind.test(norm);
  return a === b ? null : a ? "ahead" : "behind";
}

/** Sujets qu'un « arrête avec les écarts » peut viser, du plus précis au plus large. */
export function stopCandidates(topic: LapReportTopic): LapReportTopic[] {
  if (topic === "gap") return ["gap", "ahead", "behind"];
  if (topic === "ahead" || topic === "behind") return [topic, "gap"];
  return [topic];
}

/**
 * Commande de point régulier lue dans la phrase, selon l'intention déjà reconnue.
 * `has` (points en cours) : « arrête avec les écarts », sans « à chaque tour », ne retire
 * un point que s'il y en a un sur ce sujet ; sinon la phrase reste une question.
 */
export function parseLapReport(
  norm: string,
  lang: string,
  intent: string | null,
  has?: (topic: LapReportTopic) => boolean,
): LapReportCmd | null {
  if ((CLEAR[langOf(lang)] ?? CLEAR.fr).test(norm)) return { kind: "clear" };
  if (!intent || !(LAP_REPORT_TOPICS as readonly string[]).includes(intent)) return null;
  const side = intent === "gap" ? gapSide(norm, lang) : null;
  const topic = (side ?? intent) as LapReportTopic;
  const every = everyLaps(norm, lang);
  const stop = (STOP[langOf(lang)] ?? STOP.fr).test(norm);
  if (every && stop) return { kind: "remove", topic };
  if (!every && stop && has) {
    const running = stopCandidates(topic).find(has);
    return running ? { kind: "remove", topic: running } : null;
  }
  return every ? { kind: "add", topic, every } : null;
}

/**
 * Demande périodique qu'on ne suivra pas (« la météo à chaque tour », ou n'importe
 * quel sujet quand l'option est coupée) : la réponse est donnée une fois, et
 * l'ingénieur doit le dire. Faux pour les préférences de chronos (`lapPref*`, leur
 * propre « à chaque tour ») et pour « arrête de me donner… ».
 */
export function periodicOnceOnly(norm: string, lang: string, intent: string | null, enabled: boolean): boolean {
  if (!intent || intent.startsWith("lapPref") || everyLaps(norm, lang) == null) return false;
  if ((STOP[langOf(lang)] ?? STOP.fr).test(norm)) return false;
  return !enabled || !(LAP_REPORT_TOPICS as readonly string[]).includes(intent);
}

interface Sub {
  topic: LapReportTopic;
  every: number;
  /** Tour (bouclés) de la demande : base de la cadence. */
  from: number;
}

export class LapReports {
  private subs: Sub[] = [];

  get size(): number {
    return this.subs.length;
  }

  has(topic: LapReportTopic): boolean {
    return this.subs.some((s) => s.topic === topic);
  }

  all(): readonly { topic: LapReportTopic; every: number }[] {
    return this.subs;
  }

  /** Redemander un sujet remplace sa cadence. */
  add(topic: LapReportTopic, every: number, lap: number): void {
    this.subs = this.subs.filter((s) => s.topic !== topic);
    this.subs.push({ topic, every: Math.max(1, Math.round(every)), from: lap });
    if (this.subs.length > MAX_LAP_REPORTS) this.subs.shift();
  }

  /** Retire un sujet ; vrai s'il était suivi. */
  remove(topic: LapReportTopic): boolean {
    const n = this.subs.length;
    this.subs = this.subs.filter((s) => s.topic !== topic);
    return this.subs.length < n;
  }

  /** Efface tout ; renvoie le nombre de points annulés. */
  clear(): number {
    const n = this.subs.length;
    this.subs = [];
    return n;
  }

  /** Sujets à redire au tour bouclé `lap` (jamais au tour de la demande). */
  due(lap: number): LapReportTopic[] {
    return this.subs.filter((s) => lap > s.from && (lap - s.from) % s.every === 0).map((s) => s.topic);
  }
}
