/**
 * Points réguliers demandés à la voix : « mon écart à chaque tour », « l'essence
 * tous les trois tours » (module pur).
 *
 * Avant, seul le chrono se réglait « à chaque tour » (`prefs.ts`). Ici le pilote
 * abonne n'importe quelle réponse locale courte : au passage de la ligne, l'ingénieur
 * redit la réponse qu'il aurait donnée à la question. « Arrête les rappels » efface
 * tout. Les abonnements ne durent que la séance.
 */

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
  fr: /(^| )(arrete|arretes|stop|cesse|plus besoin|ne me (donne|dis) plus|plus de)( |$)/,
  en: /(^| )(stop|quit|no more|don t|dont|no need)( |$)/,
  es: /(^| )(deja de|para de|basta de|no me (des|digas) mas|ya no)( |$)/,
  de: /(^| )(hor auf|hoer auf|keine? .* mehr|nicht mehr)( |$)/,
  it: /(^| )(smetti|basta|non (darmi|dirmi) piu)( |$)/,
  pt: /(^| )(para de|pare de|chega de|nao (me )?(de|diga) mais)( |$)/,
};

const WORD_NUM: Record<string, number> = {
  deux: 2, trois: 3, quatre: 4, cinq: 5,
  two: 2, three: 3, four: 4, five: 5,
  dos: 2, tres: 3, cuatro: 4, cinco: 5,
  zwei: 2, drei: 3, vier: 4, funf: 5, fuenf: 5,
  due: 2, tre: 3, quattro: 4, cinque: 5,
  dois: 2, duas: 2, quatro: 4,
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
};

const CLEAR: Record<string, RegExp> = {
  fr: /(arrete|stop|plus de|annule|coupe) (les |tes )?(rappels|points reguliers)/,
  en: /(stop|no more|cancel) (the |your )?(lap reports|lap updates|reminders)/,
  es: /(para|no mas|cancela) (los |tus )?(avisos|recordatorios)/,
  de: /(keine|stopp die|stoppe die) (rundenmeldungen|meldungen|erinnerungen)( mehr)?/,
  it: /(basta|ferma|annulla) (gli |i )?(aggiornamenti|promemoria)/,
  pt: /(para|pare|chega de|cancela) (com )?(os |seus )?(avisos|lembretes|boletins)/,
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

/** Commande de point régulier lue dans la phrase, selon l'intention déjà reconnue. */
export function parseLapReport(norm: string, lang: string, intent: string | null): LapReportCmd | null {
  if ((CLEAR[langOf(lang)] ?? CLEAR.fr).test(norm)) return { kind: "clear" };
  if (!intent || !(LAP_REPORT_TOPICS as readonly string[]).includes(intent)) return null;
  const every = everyLaps(norm, lang);
  if (every && (STOP[langOf(lang)] ?? STOP.fr).test(norm)) return { kind: "remove", topic: intent as LapReportTopic };
  return every ? { kind: "add", topic: intent as LapReportTopic, every } : null;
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
