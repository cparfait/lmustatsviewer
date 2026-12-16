/**
 * Numéro seul (« la 7 ? », « et la 12 », « car 7 ») — module pur.
 *
 * Avant, la phrase partait à l'IA. Sans question précédente à reprendre, l'ingénieur
 * demande ce que le pilote veut savoir : « la 7 : l'écart, son chrono ou ses pneus ? ».
 * La question est ouverte dans le carnet (`questions.ts`, sorte `carPick`, 45 s) ; une
 * réponse courte (« l'écart », « chrono », « pneus ») y répond pour cette voiture.
 */

import type { LiveData, LiveStanding } from "@/lib/api";
import { latinRx, latinize } from "@/lib/latinize";
import { standingOfStop } from "./rivalTyres";
import { slavicOrdinals } from "./slavicOrdinals";

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/** Lien et désignations autour du numéro (« et la numéro », « and car number »). */
const LEAD: Record<string, string> = {
  fr: "(?:et |puis )?(?:la |le |l )?(?:voiture |numero |n )*",
  en: "(?:and |what about |how about )?(?:the )?(?:car |number |no )*",
  es: "(?:y )?(?:el |la )?(?:coche |auto |carro |numero )*",
  de: "(?:und )?(?:die |der |das )?(?:auto |wagen |nummer |startnummer )*",
  it: "(?:e )?(?:la |il )?(?:macchina |vettura |auto |numero )*",
  pt: "(?:e )?(?:o |a )?(?:carro |numero )*",
  ru: latinize("(?:а |и )?(?:как (?:там )?|что (?:у|с|там у) |у |про )?(?:машин(?:а|ы|е|у|ой) |номер(?:а|у|ом)? |экипаж(?:а|у|ем)? |болид(?:а|у|ом)? )*"),
  pl: "(?:a |i )?(?:co (?:z|u) |jak )?(?:auto |samochod |samochodu |samochodem |autem |numerem |numer |numeru |nr |zaloga )*",
  nl: "(?:en )?(?:wat (?:met|over) |hoe zit het met |hoe staat het met )?(?:de |het |die )?(?:auto |wagen |bolide |startnummer |nummer |nr )*",
};

/** Numéro de voiture si la phrase n'est QUE ce numéro, sinon null. */
export function carOnly(norm: string, lang: string): string | null {
  const re = new RegExp(`^${LEAD[lng(lang)] ?? LEAD.en}(\\d{1,3})$`);
  // « А седьмая? », « a siódemka? » : le numéro dit en toutes lettres suffit à lever le doute.
  const said = slavicOrdinals(norm.trim(), lang, true);
  const m = re.exec(said);
  // « 7 » seul est trop ambigu (chiffre mal dicté) : un mot avant le numéro est exigé.
  return m && norm.trim() !== m[1] ? m[1] : null;
}

export type CarPickWhat = "gap" | "lap" | "tyres";

const REPLY: Record<string, [CarPickWhat, RegExp][]> = {
  fr: [
    ["gap", /(^| )(ecart|l ecart|son ecart|gap)( |$)/],
    ["lap", /(^| )(chrono|chronos|son chrono|temps|son temps|tour|ses tours|rythme)( |$)/],
    ["tyres", /(^| )(pneus?|ses pneus|gommes?)( |$)/],
  ],
  en: [
    ["gap", /(^| )(gap|the gap|distance)( |$)/],
    ["lap", /(^| )(lap|laps|lap time|laptime|time|times|pace)( |$)/],
    ["tyres", /(^| )(tyres?|tires?)( |$)/],
  ],
  es: [
    ["gap", /(^| )(diferencia|distancia|hueco|gap)( |$)/],
    ["lap", /(^| )(tiempo|tiempos|vuelta|crono|ritmo)( |$)/],
    ["tyres", /(^| )(neumaticos?|gomas?|ruedas)( |$)/],
  ],
  de: [
    ["gap", /(^| )(abstand|lucke|gap)( |$)/],
    ["lap", /(^| )(rundenzeit|rundenzeiten|zeit|zeiten|runde|tempo)( |$)/],
    ["tyres", /(^| )(reifen)( |$)/],
  ],
  it: [
    ["gap", /(^| )(distacco|gap|distanza)( |$)/],
    ["lap", /(^| )(tempo|tempi|giro|crono|passo)( |$)/],
    ["tyres", /(^| )(gomme|gomma|pneumatici)( |$)/],
  ],
  pt: [
    ["gap", /(^| )(diferenca|distancia|gap)( |$)/],
    ["lap", /(^| )(tempo|tempos|volta|cronometro|ritmo)( |$)/],
    ["tyres", /(^| )(pneus?)( |$)/],
  ],
  ru: [
    ["gap", latinRx("(^| )(отрыв|отрыва|разрыв|отставание|дистанция|расстояние|gap)( |$)")],
    ["lap", latinRx("(^| )(время|времена|круг|круги|время круга|темп|хронометраж)( |$)")],
    ["tyres", latinRx("(^| )(шины|шинам|шинах|резина|резину|колеса|покрышки)( |$)")],
  ],
  pl: [
    ["gap", /(^| )(roznica|roznice|strata|przewaga|odstep|dystans|gap)( |$)/],
    ["lap", /(^| )(czas|czasy|okrazenie|okrazenia|kolko|tempo)( |$)/],
    ["tyres", /(^| )(opony|opon|oponach|gumy)( |$)/],
  ],
  nl: [
    ["gap", /(^| )(verschil|afstand|gat|gap|achterstand|voorsprong|interval)( |$)/],
    ["lap", /(^| )(rondetijd|rondetijden|tijd|tijden|ronde|tempo|pace)( |$)/],
    ["tyres", /(^| )(banden|band|bandjes|rubber)( |$)/],
  ],
};

/** Réponse courte à « l'écart, son chrono ou ses pneus ? » (5 mots au plus), sinon null. */
export function parseCarPickReply(norm: string, lang: string): CarPickWhat | null {
  if (!norm || norm.split(" ").length > 5) return null;
  const hits = (REPLY[lng(lang)] ?? REPLY.en).filter(([, re]) => re.test(norm));
  return hits.length === 1 ? hits[0][0] : null;
}

/** Réponses attendues, telles que la dictée les écrit (micro ouvert sans mot déclencheur). */
const GRAMMAR: Record<string, string[]> = {
  fr: ["l'écart", "écart", "son chrono", "chrono", "ses pneus", "pneus"],
  en: ["the gap", "gap", "lap time", "lap", "tyres", "tires"],
  es: ["la diferencia", "diferencia", "tiempo", "vuelta", "neumáticos"],
  de: ["abstand", "rundenzeit", "zeit", "reifen"],
  it: ["distacco", "tempo", "giro", "gomme"],
  pt: ["diferença", "tempo", "volta", "pneus"],
  ru: ["отрыв", "время круга", "время", "круг", "темп", "шины", "резина"],
  pl: ["różnica", "strata", "czas okrążenia", "czas", "okrążenie", "tempo", "opony"],
  nl: ["het verschil", "verschil", "de afstand", "afstand", "rondetijd", "zijn tijd", "tijd", "tempo", "zijn banden", "banden"],
};
export const carPickGrammar = (lang: string): string[] => GRAMMAR[lng(lang)] ?? GRAMMAR.en;

/** Voiture en attente de la réponse (numéro), posée avec la question `carPick`. */
let pending: string | null = null;
export const carPickPending = {
  set(no: string | null): void {
    pending = no;
  },
  get(): string | null {
    return pending;
  },
};

/**
 * Pneus d'une voiture d'après son dernier arrêt (`strategy/overall`) : tours sur ces
 * pneus et roues changées. `null` : le jeu ne le dit pas.
 */
export function carTyres(d: LiveData, car: LiveStanding): { laps: number | null; changed: number; stops: number } | null {
  const stops = d.rest?.stops?.data ?? [];
  const rivals = d.rest?.rivals?.data ?? null;
  const stop = stops.find((s) => standingOfStop(s, d.standings, rivals) === car);
  if (!stop || stop.stints <= 0) return null;
  const laps = stop.lap >= 0 && car.total_laps >= stop.lap ? car.total_laps - stop.lap : null;
  return { laps, changed: stop.changed, stops: stop.stints };
}
