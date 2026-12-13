/**
 * « Tu aurais dû me prévenir », « pourquoi tu m'as pas dit… » — module pur.
 *
 * Avant, la phrase partait à l'IA, qui pouvait inventer une raison. L'ingénieur ne
 * sait pas pourquoi une annonce n'est pas venue : il le dit honnêtement et propose
 * l'alerte « préviens-moi quand… ». Si la phrase cite un sujet qu'une alerte sait
 * suivre (pluie, essence, arrêt d'un rival, écart, fin de course), il cite la
 * tournure exacte à dire (clé `live.whyEx_<sujet>`, comprise par `parseWatch`).
 */

import type { WatchCond } from "./watches";

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

const REGRET: Record<string, RegExp> = {
  fr: /(^| )(tu (aurais|aurai|aurait) (du|pu) me (prevenir|le dire|dire|avertir)|pourquoi tu (ne )?(m as|me l as|m a) (pas|rien) (dit|prevenu|averti|annonce)|pourquoi tu (ne )?m as rien dit|pourquoi personne (ne )?m a (dit|prevenu)|(il )?fallait me (prevenir|le dire|dire)|tu (ne )?m as (pas|rien) (dit|prevenu|averti)|t aurais du me (prevenir|le dire|dire))( |$)/,
  en: /(^| )(you (should|could) (have|ve) (told|warned) me|why didn ?t you (tell|warn) me|why did nobody (tell|warn) me|you didn ?t (tell|warn) me|should ?ve (told|warned) me|you never (told|warned) me)( |$)/,
  es: /(^| )((deberias|debiste|podrias|podias) (haberme|haber) (avisado|dicho)|por que no me (avisaste|dijiste|has avisado|has dicho)|no me (avisaste|dijiste|has avisado)|tenias que avisarme|me tenias que (avisar|decir))( |$)/,
  de: /(^| )(du hattest mich (warnen|informieren) (sollen|konnen)|du hattest (es )?mir (das )?sagen (sollen|konnen)|warum hast du mich nicht gewarnt|warum hast du (mir )?(das |es )?nicht gesagt|warum hast du mir nichts gesagt|du hast mich nicht gewarnt|du hast mir nichts gesagt)( |$)/,
  it: /(^| )(avresti dovuto (avvisarmi|dirmelo|avvertirmi)|(potevi|dovevi) (avvisarmi|dirmelo|avvertirmi)|perche non mi hai (avvisato|detto|avvertito)|non mi hai (avvisato|detto niente|avvertito))( |$)/,
  pt: /(^| )((voce )?(devia|deveria|podia|poderia|devias) (ter me|me ter|ter) (avisado|dito|falado)|por que (voce )?nao me (avisou|disse|falou)|porque nao me (avisaste|disseste|avisou|disse)|nao me (avisou|avisaste|disse nada|falou nada))( |$)/,
};

/** Sujets qu'une alerte « préviens-moi » sait suivre, dans l'ordre de lecture. */
const TOPIC: [WatchCond["kind"], RegExp][] = [
  ["rain", / (pluie|pleut|pleuvoir|pleuvait|rain|rains|raining|lluvia|llueve|llovia|regen|regnet|pioggia|piove|pioveva|chuva|chove|chovia|chovendo) /],
  ["fuelLaps", / (essence|carburant|fuel|gasolina|combustible|sprit|benzin|kraftstoff|benzina|carburante|combustivel|autonomie|range|autonomia) /],
  ["rivalPit", / (s arrete|s arretait|stand|stands|box|boxes|pits?|pitted|parada|paro|boxt|boxenstopp|sosta|rientra|parou|parada) /],
  ["gapBehind", / (derriere|behind|detras|hinter mir|hinten|dietro|atras|revient|rattrape|catching) /],
  ["gapAhead", / (devant|ahead|delante|vor mir|davanti|frente|ecart|gap|abstand|distacco|diferenca|diferencia) /],
  ["timeLeft", / (fin|end|final|ende|fine|fim|minutes?|minutos?|minuten|minuti) /],
];

/** La phrase reproche une annonce manquée : sujet d'alerte cité (ou `null` sans sujet) ; `undefined` sinon. */
export function parseWhyNotTold(norm: string, lang: string): WatchCond["kind"] | null | undefined {
  if (!(REGRET[lng(lang)] ?? REGRET.en).test(norm)) return undefined;
  const n = ` ${norm} `;
  return TOPIC.find(([, re]) => re.test(n))?.[0] ?? null;
}
