/**
 * Consigne au conditionnel (module pur) : « s'il commence à pleuvoir, on passe en pneus pluie ».
 *
 * Ce n'est pas un ordre pour maintenant : elle est retenue, rien ne change au stand, et
 * l'ingénieur la repose quand la condition arrive. Le menu n'est écrit qu'après le « oui »
 * à cette relecture (D-42). Trois conditions, celles que le jeu donne sans ambiguïté :
 * pluie, piste qui sèche, neutralisation (D-144).
 *
 * La condition est retirée de la phrase, le reste doit être un ordre de stand complet :
 * « s'il pleut, je mets quoi ? » reste une question.
 */

import type { LiveData } from "@/lib/api";
import { latinRx } from "@/lib/latinize";
import { neutralisedNow } from "./neutralised";
import { orderSize, parsePitOrder, type PitOrder } from "./pitRequest";

export type PlanCond = "rain" | "dry" | "neutral";

interface CondLex {
  /** « Si », « dès que », « en cas de »… */
  when: string;
  rain: string;
  /** « Arrête », « ne … plus » : la pluie qui cesse, donc la piste qui sèche. */
  stops: RegExp;
  dry: string;
  neutral: string;
  /** Suite de la condition (« la pluie **arrive** »). */
  tail: string;
  /** « Alors », « on » : mots de liaison avant l'ordre. */
  lead: RegExp;
  /** « Annule la consigne ». */
  drop: RegExp;
  planWord: RegExp;
}

const LEX: Record<string, CondLex> = {
  fr: {
    when: "si jamais|si|s|quand|lorsque|lorsqu|des que|des qu|au cas ou|en cas de|en cas d",
    rain: "pleut|pleuvoir|pleuve|pluie|flotte|averse|orage", stops: / (?:arrete|cesse|plus|pas|fini[te]?|finit) /,
    dry: "seche|sechent|secher|sec|asseche", neutral: "safety car|voiture de securite|neutralisation|neutralise|full course yellow|fcy|drapeau jaune general",
    tail: "arrive|tombe|commence|debarque|vient|sort|est sortie|est deployee", lead: /^(?:alors|bah|ben|ba|du coup|euh) /,
    drop: /(^| )(annule|oublie|retire|enleve|laisse tomber|supprime)( |$)/, planWord: /(^| )(consignes?)( |$)/,
  },
  en: {
    when: "if|when|whenever|once|as soon as|in case of|in case", rain: "rain|rains|raining|drizzle|shower|showers", stops: / (?:stops?|stopped|stopping|no longer|not|doesn t|isn t) /,
    dry: "dry|dries|drying|dried", neutral: "safety car|full course yellow|fcy|full course caution", tail: "comes|starts|arrives|falls|hits|out|is out|comes out|up|is deployed|in",
    lead: /^(?:then|well|so|uh|um) /, drop: /(^| )(cancel|forget|drop|remove|scrap)( |$)/, planWord: /(^| )(standing orders?|instructions?)( |$)/,
  },
  es: {
    when: "si|cuando|en cuanto|en caso de que|en caso de|por si", rain: "llueve|llover|llueva|lluvia", stops: / (?:para|deja|cesa|no|ya no|termina) /,
    dry: "seca|secarse|seque|seco", neutral: "safety car|coche de seguridad|full course yellow|fcy|bandera amarilla general", tail: "llega|empieza|cae|viene|sale",
    lead: /^(?:entonces|pues|eh) /, drop: /(^| )(cancela|olvida|quita|anula|borra)( |$)/, planWord: /(^| )(consignas?|instruccion(?:es)?)( |$)/,
  },
  de: {
    when: "wenn|falls|sobald|im falle von|im fall von|bei", rain: "regnet|regnen|regen|schauer", stops: / (?:auf|aufhort|nicht|nicht mehr|vorbei|endet) /,
    dry: "trocken|trocknet|abtrocknet|trocknen", neutral: "safety car|sicherheitsauto|full course yellow|fcy|neutralisation", tail: "kommt|einsetzt|anfangt|beginnt|losgeht|rauskommt|ist|aufhort|auf|wird|ab|gibt",
    lead: /^(?:dann|also|ah) /, drop: /(^| )(vergiss|streich|losche|storniere|annulliere|verwirf)( |$)/, planWord: /(^| )(anweisung(?:en)?|vorgaben?)( |$)/,
  },
  it: {
    when: "se|quando|appena|non appena|in caso di|nel caso", rain: "piove|piovere|piova|pioggia", stops: / (?:smette|finisce|non|cessa) /,
    dry: "asciuga|asciugarsi|asciutta|asciutto", neutral: "safety car|full course yellow|fcy|neutralizzazione", tail: "arriva|inizia|comincia|cade|viene|esce|entra",
    lead: /^(?:allora|quindi|eh) /, drop: /(^| )(annulla|dimentica|togli|cancella|lascia perdere)( |$)/, planWord: /(^| )(consegn[ae]|istruzion[ei])( |$)/,
  },
  pt: {
    when: "se|quando|assim que|logo que|em caso de|no caso de|caso", rain: "chove|chover|chova|chuva", stops: / (?:para|parar|nao|deixar|acaba|acabar) /,
    dry: "seca|secar|seque|seco", neutral: "safety car|carro de seguranca|full course yellow|fcy|bandeira amarela geral", tail: "chega|chegar|comeca|comecar|cai|cair|vem|vier|sair|entrar",
    lead: /^(?:entao|ai|eh) /, drop: /(^| )(cancela|esquece|tira|anula|apaga)( |$)/, planWord: /(^| )(instruc(?:ao|oes)|orientac(?:ao|oes)|combinado)( |$)/,
  },
  ru: {
    when: "если|когда|как только|в случае", rain: "дождь|дождя|дождик|польет|ливень", stops: latinRx(" (?:кончится|закончится|прекратится|перестанет|нет|не) "),
    dry: "высохнет|подсохнет|сухо|сухая|сохнет|просохнет", neutral: "сейфти кар|машина безопасности|машину безопасности|полный желтый", tail: "начнется|начинается|пойдет|пошел|идет|будет|выедет|выпустят|кончится|закончится|прекратится",
    lead: latinRx("^(?:то|тогда|ну) "), drop: latinRx("(^| )(отмени|забудь|убери|сними)( |$)"), planWord: latinRx("(^| )(указани[ея]|инструкци[юия])( |$)"),
  },
  pl: {
    when: "jesli|jezeli|gdy|kiedy|jak|jak tylko|gdyby|w razie", rain: "deszcz|deszczu|pada|padac|popada|lunie", stops: / (?:przestanie|przestaje|nie|skonczy|minie) /,
    dry: "wyschnie|przeschnie|sucho|sucha|schnie", neutral: "safety car|samochod bezpieczenstwa|full course yellow|fcy|neutralizacja", tail: "zacznie|zaczyna|przyjdzie|pada|wyjedzie|sie skonczy|skonczy|bedzie",
    lead: /^(?:to|wtedy|no) /, drop: /(^| )(anuluj|zapomnij|odwolaj|usun)( |$)/, planWord: /(^| )(polecenie|polecenia|instrukcj[eai])( |$)/,
  },
  nl: {
    when: "als|wanneer|zodra|mocht het|mocht|in geval van|bij", rain: "regent|regenen|regen|regenbui|bui", stops: / (?:stopt|ophoudt|niet|niet meer|voorbij|op) /,
    dry: "droog|droogt|opdroogt|opdrogen", neutral: "safety car|veiligheidswagen|full course yellow|fcy|neutralisatie", tail: "komt|begint|valt|is|wordt|gaat|uitkomt|ophoudt|stopt|op",
    lead: /^(?:dan|nou|eh) /, drop: /(^| )(annuleer|vergeet|schrap|verwijder|laat maar)( |$)/, planWord: /(^| )(instructies?|opdracht(?:en)?)( |$)/,
  },
};

/** Le reste est une question ou un avis demandé : pas une consigne. */
const ASKS = latinRx(
  "^(?:est ce|faut il|on devrait|on doit|je dois|tu crois|should|shall|do|does|would|is|are|can|could|deberia\\w*|hay que|sollen|sollten|soll|sollte|mussen|dovremmo|dobbiamo|devemos|deveriamos|стоит|нам|надо ли|powinnismy|czy|moeten|zullen|zouden|kunnen) |(?:^| )(?:c est bien|c est mieux|bonne idee|good idea|better|conseill\\w+|buena idea|gute idee|buona idea|boa ideia|dobry pomysl|goed idee|хорошая идея)(?: |$)",
);

/** « On rentre » : une question seul (« on rentre ? »), une consigne derrière une condition. */
const COMES_IN: Record<string, RegExp> = {
  fr: /^(?:on|je) (?:rentre|s arrete|m arrete|box|passe au stand|passe par les stands)(?: au (?:stand|box))?$/,
  en: /^(?:we |i |we ll |i ll )?(?:box|pit|come in|dive in|stop)(?: now| this lap)?$/,
  es: /^(?:entramos|entro|paramos|paro)(?: (?:a|en) (?:boxes|box|pits))?$/,
  de: /^(?:kommen wir|komme ich|wir kommen|ich komme|boxen wir|wir boxen|box)(?: rein| an die box| in die box)?$/,
  it: /^(?:rientriamo|rientro|entriamo|ci fermiamo|mi fermo)(?: ai box)?$/,
  pt: /^(?:entramos|entro|paramos|paro)(?: (?:no|nos|para o) (?:box|boxes|pit))?$/,
  ru: latinRx("^(?:заезжаем|заезжаю|едем|еду|боксы)(?: (?:в|на) (?:боксы|пит стоп|питы))?$"),
  pl: /^(?:zjezdzamy|zjezdzam|stajemy)(?: do (?:boksu|boksow))?$/,
  nl: /^(?:komen we|kom ik|we komen|ik kom|boxen we|pitten we|we pitten)(?: binnen| naar binnen)?$/,
};

/** « Gaan we naar regenbanden » après la condition : l'ordre des mots d'une question, pas son sens. */
const DUTCH_WE = /^(?:gaan|zetten|wisselen|doen|nemen) we (?:naar |op |de )?/;

const lexFor = (lang: string): CondLex => LEX[(lang || "en").slice(0, 2).toLowerCase()] ?? LEX.en;

/** Condition citée et le reste de la phrase, ou null. Cinq mots au plus entre « si » et le sujet. */
export function splitCondition(norm: string, lang: string): { cond: PlanCond; rest: string } | null {
  const L = lexFor(lang);
  let best: { cond: PlanCond; rest: string; at: number } | null = null;
  for (const [cond, words] of [["neutral", L.neutral], ["rain", L.rain], ["dry", L.dry]] as const) {
    const m = latinRx(`(^| )(?:${L.when}) (?:[^ ]+ ){0,5}?(?:${words})(?: (?:${L.tail}))*(?= |$)`).exec(norm);
    if (!m || (best && best.at <= m.index)) continue;
    const said = `${m[0]} `.replace(/^(?! )/, " ");
    best = {
      cond: cond === "rain" && L.stops.test(said) ? "dry" : cond,
      rest: `${norm.slice(0, m.index)} ${norm.slice(m.index + m[0].length)}`.trim().replace(/\s+/g, " ").replace(L.lead, ""),
      at: m.index,
    };
  }
  return best && { cond: best.cond, rest: best.rest };
}

export interface ConditionalOrder {
  cond: PlanCond;
  order: PitOrder;
  /** La phrase sans sa condition : celle que le stand relira. */
  norm: string;
}

/** « S'il pleut, on passe en pneus pluie » → la condition et l'ordre, sinon null. */
export function parseConditional(norm: string, lang: string): ConditionalOrder | null {
  const s = splitCondition(norm, lang);
  if (!s?.rest) return null;
  if (ASKS.test(s.rest)) return null;
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if ((COMES_IN[l] ?? COMES_IN.en).test(s.rest)) return { cond: s.cond, order: { box: true }, norm: s.rest };
  const order = parsePitOrder(l === "nl" ? s.rest.replace(DUTCH_WE, "doe ") : s.rest, lang);
  return order && (orderSize(order) || order.box) ? { cond: s.cond, order, norm: s.rest } : null;
}

/** « Annule la consigne », « oublie, s'il pleut… » : à n'appeler que si une consigne est retenue. */
export function dropsPlan(norm: string, lang: string): boolean {
  const L = lexFor(lang);
  return L.drop.test(norm) && (L.planWord.test(norm) || (!!splitCondition(norm, lang) && !parseConditional(norm, lang)));
}

/** Pluie au-dessus de laquelle il « pleut » (même seuil que « préviens-moi quand il pleut »). */
const RAIN_ON = 0.1;
const WET_TRACK = 0.1;

export function condMet(cond: PlanCond, data: Pick<LiveData, "weather" | "flags" | "rules">): boolean {
  if (cond === "neutral") return neutralisedNow(data);
  const w = data.weather;
  if (!w) return false;
  return cond === "rain" ? w.rain > RAIN_ON : w.rain <= 0.02 && (w.path_wetness_avg ?? 0) <= WET_TRACK;
}

export interface Plan extends ConditionalOrder {
  id: number;
  lang: string;
  /** La phrase du pilote, redite telle quelle quand l'ordre ne peut pas être proposé. */
  said: string;
}

/** La condition doit tenir (s) : une valeur qui clignote ne déclenche rien. */
export const PLAN_HOLD_S = 3;
/** Pas entendu (freinage, autre annonce) : reposé après ce délai (s)… */
export const PLAN_RETRY_S = 40;
/** … et pas plus de tant de fois. */
export const PLAN_TRIES = 5;

/** Consignes retenues : une par condition, la nouvelle remplace l'ancienne. */
export class PlanList {
  private list: (Plan & { armed: boolean; since: number | null; asked: number; tries: number })[] = [];
  private nextId = 1;

  get size(): number {
    return this.list.length;
  }

  /** `armed` faux : la condition est déjà vraie, elle doit d'abord cesser (« si la piste sèche », dit au sec). */
  add(c: ConditionalOrder, lang: string, said: string, armed = true): Plan {
    this.list = this.list.filter((p) => p.cond !== c.cond);
    const p = { ...c, id: this.nextId++, lang, said, armed, since: null, asked: -Infinity, tries: 0 };
    this.list.push(p);
    return p;
  }

  clear(): number {
    const n = this.list.length;
    this.list = [];
    return n;
  }

  /** Entendue par le pilote : elle a servi. */
  done(id: number): void {
    this.list = this.list.filter((p) => p.id !== id);
  }

  /** La consigne à reposer maintenant. `busy` : un autre ordre attend, ou la voiture est au box. */
  due(data: Pick<LiveData, "weather" | "flags" | "rules">, nowS: number, busy: boolean): Plan | null {
    for (const p of this.list) {
      if (!condMet(p.cond, data)) {
        p.since = null;
        p.armed = true;
        continue;
      }
      if (!p.armed) continue;
      p.since ??= nowS;
      if (busy || nowS - p.since < PLAN_HOLD_S || nowS - p.asked < PLAN_RETRY_S || p.tries >= PLAN_TRIES) continue;
      p.asked = nowS;
      p.tries++;
      return p;
    }
    return null;
  }
}
