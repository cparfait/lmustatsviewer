/**
 * Silence radio demandé à la voix : sujet et durée (module pur).
 *
 * « Ne me parle plus de la météo » coupait toute la radio jusqu'à la fin de la séance :
 * l'expression « ne me parle plus » gagnait, le sujet était ignoré, et sans « tour N »
 * le silence n'expirait jamais. Désormais :
 *  - un sujet nommé (météo, stratégie, écarts, chronos, delta, carburant…) ne coupe QUE ce
 *    sujet ; ce sont les mêmes types que le menu « Ce que dit ton ingénieur » (`callTypes.ts`) ;
 *  - la durée est lue : « pendant 3 tours », « jusqu'au 10e tour », « until lap 10 » ;
 *  - la sécurité (drapeaux, mécanique, box critique, dangers) passe toujours.
 */

import { latinize, latinRx } from "@/lib/latinize";

export const RADIO_TOPICS = [
  "delta", "sectors", "laptimes", "gaps", "fuel", "tyres", "strategy", "weather", "traffic", "penalties",
] as const;
export type RadioTopic = (typeof RADIO_TOPICS)[number];

/** Mots russes (en cyrillique, convertis) et polonais (sans accents), aux cas qui se disent. */
const SLAVIC_WORDS: Record<RadioTopic, string[]> = {
  delta: slavic("дельта дельту дельты дельте", "delte delty delcie"),
  sectors: slavic("сектор сектора секторы секторов секторах секторам", "sektora sektory sektorow sektorach"),
  fuel: slavic("топливо топлива топливу топливе бензин бензина бензине расход расхода расходе", "paliwo paliwa paliwie paliwem benzyna benzyny benzynie spalanie spalania spalaniu"),
  traffic: slavic("трафик трафика трафике круговые круговых", "ruch ruchu ruchem dublowani dublowanych"),
  penalties: slavic("штраф штрафа штрафы штрафов штрафах штрафе нарушения нарушениях", "kara kary kare karach karze kar"),
  weather: slavic("погода погоды погоду погоде погодой прогноз прогноза прогнозе дождь дождя дожде", "pogoda pogody pogode pogodzie prognoza prognozy prognozie deszcz deszczu"),
  strategy: slavic("стратегия стратегии стратегию", "strategii strategie postoj postoje postojow postojach"),
  gaps: slavic("отрыв отрыва отрывы отрывов отрывах отрыве отставание отставании отставания разрыв разрывы разрывах позиции позициях", "strata straty stracie stratach przewaga przewagi przewadze roznice roznicach odstepy odstepach pozycje pozycjach"),
  laptimes: slavic("времена временах", "czasy czasow czasach"),
  tyres: slavic("шины шин шинах шинам резина резины резине резину давление давления давлении давлениях", "opony opon oponach cisnienie cisnienia cisnieniach cisnieniu"),
};
function slavic(ru: string, pl: string): string[] {
  return [...latinize(ru).split(" "), ...pl.split(" ")];
}

/** Mots néerlandais qui n'existent pas dans les listes communes (« weer » seul veut dire « encore »). */
const DUTCH_WORDS: Record<RadioTopic, string[]> = {
  delta: [],
  sectors: ["sectoren", "sectortijden"],
  fuel: ["brandstof", "benzine", "naft", "verbruik", "brandstofverbruik"],
  traffic: ["achterblijvers"],
  penalties: ["straf", "straffen", "tijdstraf", "tijdstraffen"],
  weather: ["weerbericht", "weersvoorspelling", "voorspelling", "voorspellingen", "regenbui"],
  strategy: ["pitstops", "pitstop"],
  gaps: ["verschil", "verschillen", "gat", "gaten", "voorsprong", "achterstand", "posities"],
  laptimes: ["rondetijd", "rondetijden", "tijden"],
  tyres: ["banden", "bandenspanning", "bandendruk", "bandenslijtage"],
};

/** Mots du sujet, toutes langues (phrase normalisée : minuscules, sans accents). */
export const TOPIC_WORDS: Record<RadioTopic, string[]> = {
  delta: ["delta", "deltas", ...SLAVIC_WORDS.delta, ...DUTCH_WORDS.delta],
  sectors: ["secteur", "secteurs", "sector", "sectors", "sectores", "sektor", "sektoren", "settore", "settori", "setor", "setores", ...SLAVIC_WORDS.sectors, ...DUTCH_WORDS.sectors],
  fuel: ["carburant", "essence", "fuel", "gasolina", "combustible", "sprit", "benzin", "kraftstoff", "benzina", "carburante", "combustivel", ...SLAVIC_WORDS.fuel, ...DUTCH_WORDS.fuel],
  traffic: ["trafic", "traffic", "trafico", "verkehr", "traffico", "trafego", "transito", ...SLAVIC_WORDS.traffic, ...DUTCH_WORDS.traffic],
  penalties: ["penalite", "penalites", "penalty", "penalties", "penalizaciones", "strafen", "penalita", "penalidades", ...SLAVIC_WORDS.penalties, ...DUTCH_WORDS.penalties],
  weather: ["meteo", "pluie", "ciel", "weather", "rain", "forecast", "clima", "lluvia", "wetter", "regen", "pioggia", "chuva", ...SLAVIC_WORDS.weather, ...DUTCH_WORDS.weather],
  strategy: ["strategie", "strategy", "estrategia", "strategia", "arrets", "stops", "paradas", "stopps", "soste", ...SLAVIC_WORDS.strategy, ...DUTCH_WORDS.strategy],
  gaps: ["ecart", "ecarts", "gap", "gaps", "positions", "diferencias", "abstand", "abstande", "abstaende", "distacchi", "distacco", "posizioni", "diferencas", "posicoes", "posiciones", "positionen", ...SLAVIC_WORDS.gaps, ...DUTCH_WORDS.gaps],
  laptimes: ["chrono", "chronos", "laptimes", "rundenzeiten", "tempi", "cronos", ...SLAVIC_WORDS.laptimes, ...DUTCH_WORDS.laptimes],
  tyres: ["pneus", "pneu", "pressions", "tyres", "tires", "tyre", "tire", "pressures", "neumaticos", "presiones", "reifen", "reifendruck", "gomme", "pressioni", "pressoes", ...SLAVIC_WORDS.tyres, ...DUTCH_WORDS.tyres],
};
/** Suites de mots (« lap times », « temps au tour »). */
const TOPIC_PHRASES: Partial<Record<RadioTopic, string[]>> = {
  laptimes: ["temps au tour", "lap times", "lap time", "tiempos de vuelta", "tempi sul giro", "tempos de volta", "vremya kruga", "vremena krugov", "vremenakh krugov", "czasy okrazen", "czasow okrazen", "czasach okrazen", "czas okrazenia"],
  penalties: ["limites de piste", "limites de la piste", "track limits", "limites de pista", "streckenbegrenzung", "limiti della pista", "limiti di pista", "granitsy trassy", "granitsakh trassy", "granits trassy", "limity trassy", "limitakh trassy", "limity toru", "limitach toru", "limitow toru", "limieten van de baan"],
  weather: ["het weer", "over weer"],
  strategy: ["pit stopy", "pit stopakh", "pit stopach", "pit stopow", "pit stopov"],
};

/** Préfixes de clé radio coupés par sujet (jamais la sécurité : voir `policy.ts`). */
export const TOPIC_KEYS: Record<RadioTopic, string[]> = {
  weather: ["weather:", "forecast:"],
  strategy: ["pit:open", "pit:closing", "rivalpit:", "leaderpit:", "posture:", "fuel:refuel", "sc:advice", "insights:", "push:", "rivaltyres:", "pitx:"],
  gaps: ["pos:", "gap:", "closing:", "opening:"],
  laptimes: ["lap:time", "lap:tier", "fastest"],
  delta: ["delta"],
  // Jamais « sector: » seul : `sector:yellow` et `sector:clear` sont des dangers.
  sectors: ["sector:worst", "sector:weak", "sector:duel", "lap:bestsector", "lap:purple"],
  tyres: ["tyres:", "pressure:", "rivaltyres:", "dirt"],
  fuel: ["fuel:refuel", "fuel:beforeEnergy", "battery:"],
  traffic: ["traffic:", "faster:", "approach:", "risky:"],
  penalties: ["limits:", "rivalpen:"],
};

/** Sujet nommé dans la phrase, ou null. */
export function topicOf(norm: string): RadioTopic | null {
  const toks = new Set(norm.split(" "));
  const padded = ` ${norm} `;
  for (const topic of Object.keys(TOPIC_WORDS) as RadioTopic[]) {
    if ((TOPIC_PHRASES[topic] ?? []).some((p) => padded.includes(` ${p} `))) return topic;
    if (TOPIC_WORDS[topic].some((w) => toks.has(w))) return topic;
  }
  return null;
}

const LAP_WORD = "(?:tours?|laps?|vueltas?|runden?|giri|giro|voltas?)";
const ORD = "(?:e|eme|er|ᵉ|th|st|nd|rd|te|ter|o|a|º|ª)?";

/**
 * « Jusqu'à la fin », « jusqu'au damier », « until the end of the race ». Faux pour la fin
 * d'un tour, d'un relais, d'un virage : ce n'est pas la fin de la course.
 */
const UNTIL_END: Record<string, RegExp> = {
  fr: / (?:jusqu (?:a|au)|pour) (?:la |l |le )?(?:toute fin|fin|bout|damier|drapeau|arrivee|reste)(?! (?:du|de la|de l|de ce|de cette|de mon|des) (?:\d|tour|relais|stint|virage|ligne|secteur|safety|jaune|drapeau|neutralisation))(?= )/,
  en: / (?:until|till|til|to|for) the (?:very )?(?:end|finish|flag|chequered flag|checkered flag|rest)(?! of (?:the |this |my )?(?:lap|stint|corner|turn|sector|straight|yellow|safety))(?= )/,
  es: / hasta (?:el |la )?(?:final|fin|meta|bandera|llegada)(?! de (?:la |el |esta |este |mi )?(?:vuelta|relevo|stint|curva|recta|sector))(?! del (?:relevo|stint|sector))(?= )/,
  de: / bis (?:zum |zur |ins |ans )?(?:ende|schluss|ziel|zielflagge|rennende)(?! (?:der|des|dieser|dieses|meines) (?:runde|stints?|kurve|geraden?|sektors?))(?= )/,
  it: / fino (?:alla |al |all )(?:fine|traguardo|bandiera|arrivo)(?! (?:del |dello |della |di questo |di questa )(?:giro|stint|curva|settore|rettilineo))(?= )/,
  pt: / ate (?:o |a |ao |a )?(?:fim|final|bandeira|bandeirada|chegada|meta)(?! (?:da |do |desta |dessa |deste |desse )(?:volta|stint|curva|setor|reta))(?= )/,
  ru: latinRx(" до (?:самого )?(?:конца|финиша|клетчатого флага|флага)(?! (?:этого |текущего )?(?:круга|стинта|отрезка|поворота|сектора))(?= )"),
  pl: / do (?:samego )?(?:konca|mety|flagi)(?! (?:tego )?(?:okrazenia|stintu|przejazdu|zakretu|sektora|kolka))(?= )/,
  nl: / tot (?:aan )?(?:het (?:einde|eind)|de (?:finish|vlag|eindstreep))(?! van (?:de |deze |het |dit |mijn )(?:ronde|stint|bocht|sector|rondje))(?= )/,
};
export function untilEnd(norm: string, lang: string): boolean {
  return (UNTIL_END[(lang || "en").slice(0, 2).toLowerCase()] ?? UNTIL_END.en).test(` ${norm} `);
}

/**
 * « Jusqu'à nouvel ordre », « until further notice », « until I say so » : silence sans
 * limite, levé par « reprends les annonces ». Le régime « silence » sans tour de fin le fait déjà.
 */
const UNTIL_FURTHER: Record<string, RegExp> = {
  fr: / (?:jusqu (?:a|au) (?:nouvel ordre|ce que je (?:te |le |l )*(?:dise|redise|demande))|tant que je (?:ne )?(?:te |le |l )*(?:dis|demande) pas|sans nouvel ordre|d ici nouvel ordre) /,
  en: / (?:until|till|til) (?:further notice|(?:i|we) (?:say so|say otherwise|tell you|ask(?: you)?(?: again)?)) /,
  es: / hasta (?:nuevo aviso|nueva orden|que (?:yo )?(?:te )?(?:lo )?(?:diga|pida)) /,
  de: / (?:bis auf weiteres|bis ich (?:es )?(?:dir )?(?:sage|bescheid gebe)) /,
  it: / fino a (?:nuovo ordine|nuovo avviso|quando (?:te )?(?:lo )?dico io|che (?:non )?te lo dico) /,
  pt: / ate (?:nova ordem|segunda ordem|novo aviso|eu (?:te )?(?:mandar|disser|falar)) /,
  ru: latinRx(" (?:до (?:особого распоряжения|новых указаний|дальнейших указаний)|пока я не скажу) "),
  pl: / (?:do odwolania|az (?:ci )?powiem) /,
  nl: / (?:tot nader order|tot ik (?:het )?zeg|tot ik iets zeg) /,
};
export function untilFurtherNotice(norm: string, lang: string): boolean {
  return (UNTIL_FURTHER[(lang || "en").slice(0, 2).toLowerCase()] ?? UNTIL_FURTHER.en).test(` ${norm} `);
}

/** « Jusqu'à la fin du tour », « until the end of the lap » : le tour en cours. */
const END_OF_LAP = / (?:fin (?:du|de ce) tour|end of (?:the|this) lap|final de (?:la|esta) vuelta|ende (?:der|dieser) runde|fine (?:del|di questo) giro|(?:fim|final) (?:da|desta|dessa) volta) /;

/**
 * Tour où le silence s'arrête, ou null (sans fin : jusqu'à « reprends les annonces »).
 *  - « pendant 3 tours », « for 3 laps », « durante 3 vueltas » → tour courant + 3 ;
 *  - « jusqu'au tour 10 », « jusqu'au 10e tour », « until lap 10 » → 10.
 * Un tour déjà passé est ignoré.
 */
export function quietUntilLap(norm: string, currentLap: number): number | null {
  const n = ` ${norm} `;
  const span = new RegExp(` (?:pendant|durant|pour|for|durante|por|para|fur|per) (\\d{1,2}) ${LAP_WORD} `).exec(n);
  if (span) {
    const k = Number(span[1]);
    return k > 0 ? currentLap + k : null;
  }
  const at =
    new RegExp(` ${LAP_WORD} (\\d{1,3}) `).exec(n) ??
    new RegExp(` (\\d{1,3}) ?${ORD} ${LAP_WORD} `).exec(n);
  if (at) {
    const lap = Number(at[1]);
    return lap > currentLap ? lap : null;
  }
  if (END_OF_LAP.test(n)) return currentLap + 1;
  return / rond(?:e|en|es) /.test(n) ? dutchUntilLap(n, currentLap) : slavicUntilLap(n, currentLap);
}

/**
 * Néerlandais : « tot ronde 10 » et « tot de tiende ronde » (→ « 10 ronde ») sont une
 * échéance ; « 3 ronden », « voor 1 ronde », une durée.
 */
function dutchUntilLap(n: string, currentLap: number): number | null {
  const at =
    / ronde (\d{1,3}) /.exec(n) ??
    / (?:tot|voor)(?: en met)? de (\d{1,3}) ronde /.exec(n) ??
    / tot(?: en met)? (\d{1,3}) ronde /.exec(n);
  if (at) {
    const lap = Number(at[1]);
    return lap > currentLap ? lap : null;
  }
  const span = / (\d{1,2}) (?:volgende |komende )?rond(?:e|en|es) /.exec(n);
  if (span) return Number(span[1]) > 0 ? currentLap + Number(span[1]) : null;
  // « De rest van deze ronde », « deze ronde » : jusqu'à la suivante.
  return / deze ronde /.test(n) ? currentLap + 1 : null;
}

/**
 * Russe et polonais. « До третьего круга » et « три круга » donnent tous deux « 3 kruga » :
 * la préposition fait la différence (échéance ou durée).
 */
function slavicUntilLap(n: string, currentLap: number): number | null {
  const LAP = "(?:krug(?:a|u|e|ov|om|akh|i)?|okrazeni(?:e|a|u|em|ach)|okrazen|kolk(?:o|a|u|iem)|kolek)";
  const at =
    new RegExp(` (?:do|pered|przed) (?:kontsa |konca )?(\\d{1,3}) ${LAP} `).exec(n) ??
    new RegExp(` na (\\d{1,3}) (?:kruge|krugu|okrazeniu|kolku) `).exec(n) ??
    new RegExp(` ${LAP} (\\d{1,3}) `).exec(n);
  if (at) {
    const lap = Number(at[1]);
    return lap > currentLap ? lap : null;
  }
  const span = new RegExp(` (\\d{1,2}) (?:sleduyuschi\\w+ |nastepn\\w+ |kolejn\\w+ )?${LAP} `).exec(n);
  if (span) return Number(span[1]) > 0 ? currentLap + Number(span[1]) : null;
  // « На круг », « przez okrążenie » : un seul.
  return / (?:na|przez) (?:krug|okrazenie|kolko) /.test(n) ? currentLap + 1 : null;
}
