/**
 * Questions générales (module pur) : « c'est quoi un undercut ? », « comment chauffer mes
 * pneus ? », « à quoi sert le TC ? ». Le routeur y lisait un mot-clé et donnait une mesure
 * (l'état des pneus), ou un ordre de stand (« la différence entre medium et hard »). Avec
 * l'IA branchée, elles lui reviennent (D-138).
 *
 * Trois familles :
 *  - `define` : définition, fonctionnement, utilité, différence ;
 *  - `howto`  : façon de faire, sur une liste fermée de verbes ;
 *  - `series` : autre championnat cité (F1, IndyCar) : l'IA ramène à LMU.
 *
 * Détection prudente, sur la phrase normalisée (`normalize` : sans accents, « un » → « 1 »,
 * russe en lettres latines). Une question qui porte sur SA voiture (« comment vont mes pneus ? »,
 * « c'est quoi mon écart ? ») reste une mesure.
 */

export type KnowledgeAsk = "define" | "howto" | "series";

/** Notions dont on demande le sens, jamais la valeur. */
const C =
  "(?:undercut|overcut|graining|blistering|lift and coast|full course yellow|fcy|safety car|drs|pneus? intermediaires?|intermediate (?:tyres?|tires?|reifen)|intermediates|neumaticos intermedios|gomme intermedie|pneus (?:intermediarios|intermedios)|tussenbanden|drive through|stop and go|stop go|tc(?: slip| cut)?|abs|" +
  "sous virage|survirage|energie virtuelle|hybride|understeer|oversteer|virtual energy|subviraje|sobreviraje|energia virtual|untersteuern|ubersteuern|virtuelle energie|" +
  "sottosterzo|sovrasterzo|energia virtuale|subesterco|sobresterco|onderstuur|overstuur|virtuele energie)";

const DEFINE: Record<string, RegExp[]> = {
  fr: [
    new RegExp(` (?:c est quoi|qu est ce (?:que|qu)(?: c est)?(?: que)?) (?:(?:l|le|la|les) )?${C} `),
    / (?:c est quoi|qu est ce qu) 1 (?!bon)/,
    / ca veut dire quoi | (?:que|qu est ce que) (?:ca )?veu(?:t|lent) dire /,
    / comment (?:ca )?(?:marche|marchent|fonctionne|fonctionnent) \S/,
    / (?:a quoi|ca) (?:ca )?ser(?:t|vent) /,
    new RegExp(` expliqu\\w+ (?:moi )?(?:(?:l|le|la|les) )?${C} `),
  ],
  en: [
    new RegExp(` what (?:is|s) (?:(?:an?|1) )?${C} `),
    / what (?:is|s) (?:an?|1) (?!good)/,
    / what does (?!(?:he|she|it|that|this) )(?:\D+ )?(?:mean|do) /,
    / how do(?:es)? .+ work /,
    new RegExp(` what (?:is|s) (?:the )?${C} (?:\\w+ )?for | what (?:is|s) the (?:use|point) of `),
    new RegExp(` explain (?:the )?${C} `),
  ],
  es: [new RegExp(` que es (?:(?:el|la|1) )?${C} `), / que (?:significa|quiere decir) /, / como funcionan? \S/, / para que sirven? /],
  de: [new RegExp(` was ist (?:(?:der|die|das|1|ein|eine) )?${C} `), / was bedeute[nt]+ /, / wie funktionier(?:t|en) \S/, / (?:wofur|wozu) (?:ist|sind|dient|dienen|braucht) /],
  it: [new RegExp(` (?:cos|che cos|cosa|che cosa) e (?:(?:l|il|lo|la|1) )?${C} `), / (?:cosa|che) (?:vuol dire|significa) /, / come funziona(?:no)? \S/, / a (?:che )?cosa serv(?:e|ono) /],
  pt: [new RegExp(` o que e (?:(?:o|a|1) )?${C} `), / o que (?:significa|quer dizer) /, / como funcionam? \S/, / para que servem? /],
  nl: [new RegExp(` wat is (?:(?:de|het|1|een) )?${C} `), / wat betekent /, / hoe werk(?:t|en) \S/, / waar(?:voor)? (?:dient|dienen) /],
  pl: [/ co to jest \S/, / co (?:oznacza|znaczy) /, / jak dziala(?:ja)? \S/, / do czego sluz\w+ /],
  ru: [/ chto takoe \S/, / chto (?:znachit|oznachaet) /, / kak rabota(?:et|yut) \S/, / (?:dlya chego|zachem) nuzh\w+ /],
};

/** « La différence entre medium et hard » : deux notions, jamais deux pilotes (c'est un écart). */
const DIFF = / (?:difference|diferencia|unterschied|differenza|diferenca|verschil|roznica|raznitsa) (?:c e |is er )?(?:entre|between|zwischen|tra|fra|tussen|miedzy|mezhdu) /;
const DIFF_TECH =
  / (?:medium|medio|hard|dur|duro|dura|soft|tendre|blando|macio|weich|slicks?|pluie|lluvia|regen|chuva|pioggia|wets?|tc|abs|energie|energia|energy|essence|fuel|drive through|stop and go|undercut|overcut|gt3|lmp2|lmp3|hypercars?|fcy|safety car) /;
const DIFF_PEOPLE = / (?:moi|nous|lui|me|us|him|mir|uns|ihm|mi|mim|nos|mij|ons|mna|mnoy|nami|nim|\d+) /;

/** Sa voiture à lui : « comment marchent mes freins ? » demande un état, pas une leçon. */
const OWN = / (?:mon|ma|mes|my|our|mi|mis|mein|meine|meinen|mio|mia|miei|mie|meu|minha|meus|minhas|mijn|moj|moja|moje) /;
/** À part : « moi » est aussi du français (« explique-moi l'hybride »). */
const OWN_RU = / (?:moi|moy|moya|moyo|moe|moikh) /;

const HOWTO: Record<string, RegExp> = {
  fr: / comment (?:(?:on|je|faire|pour|bien|mieux|dois|peut|peux) )*(?:chauff|refroid|econom|preserv|menag|gere|evit|frein|doubl|depass|recharg|utilis|control|negoci)\w*/,
  en: / how (?:(?:do|should|can|could) (?:i|you|we)|to) (?:best |better )?(?:warm|heat|cool|save|manage|preserve|look after|avoid|brake|overtake|recharge|use|control) /,
  es: / como (?:(?:se|puedo|debo|hago|para) )*(?:calient|calent|enfri|ahorr|gestion|cuid|evit|fren|adelant|recarg|control)\w*/,
  de: / wie (?:(?:warme|heize|kuhle|spare|schone|vermeide|bremse|uberhole|lade|nutze|manage) (?:ich|man) |(?:kann|soll|muss) (?:ich|man) .*(?:warmen|kuhlen|sparen|schonen|vermeiden|bremsen|uberholen|laden|nutzen) )/,
  it: / come (?:(?:si|posso|devo|faccio|a) )*(?:scald|raffredd|risparmi|gesti|preserv|evit|fren|sorpass|ricaric|controll)\w*/,
  pt: / como (?:(?:eu|se|posso|devo|faco|para) )*(?:aquec|esfri|arrefec|econom|poup|geri|gerenci|cuid|evit|frei|frea|trav|ultrapass|recarreg|control)\w*/,
  nl: / hoe (?:(?:warm|koel|spaar|bespaar|beheer|voorkom|vermijd|rem|laad|gebruik) (?:ik|je|we) |(?:kan|moet) (?:ik|je|we) .*(?:opwarmen|koelen|sparen|besparen|beheren|voorkomen|vermijden|remmen|inhalen|opladen|gebruiken) )/,
  pl: / jak (?:(?:mam|moge|najlepiej|sie) )*(?:rozgrz|schlodz|oszczedz|zarzadz|dbac|unik|hamow|wyprzedz|ladow|uzyw|kontrolow)\w*/,
  ru: / kak (?:(?:mne|luchshe|nuzhno) )*(?:progre|ostud|ekonom|berech|sberech|upravl|izbezh|izbeg|tormoz|obgon|obognat|zaryazh|zaryad|ispolz)\w*/,
};

const SERIES = / (?:f ?1|formul\w* (?:1|one|uno|odin)|formel (?:1|eins)|formul[ae] [23]|indy|indycar|indy car|moto ?gp|wrc|rallye?|dtm|superbike|nascar cup) /;

/** Question générale ? Forme de la phrase seulement. */
export function knowledgeAsk(norm: string, lang: string): KnowledgeAsk | null {
  const n = ` ${norm.trim()} `;
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if (DIFF.test(n)) return DIFF_TECH.test(n) && !DIFF_PEOPLE.test(n) ? "define" : null;
  const own = l === "ru" ? OWN_RU : OWN;
  if (!own.test(n) && DEFINE[l]?.some((rx) => rx.test(n))) return "define";
  if (HOWTO[l]?.test(n)) return "howto";
  return SERIES.test(n) ? "series" : null;
}

/** Mesures qu'un mot-clé déclenche à la place d'une façon de faire (« chauffer mes pneus »). */
const READINGS = new Set(["tyres", "tyreTemp", "battery", "fuel", "traffic", "weather", "forecast", "brakeTemp", "brakeWear", "pressures", "gap"]);

/**
 * La question doit-elle aller à l'IA plutôt qu'à l'intention lue par le routeur ?
 * `isOrder` : ordre de stand (une question générale n'en est jamais un) ; `isControl` :
 * autre commande (« tais-toi »), gardée telle quelle. Les conseils mesurés (« comment aller
 * plus vite ») restent au moteur.
 */
export function takesKnowledge(ask: KnowledgeAsk | null, intent: string | null, isOrder: boolean, isControl: boolean): boolean {
  if (!ask) return false;
  if (!intent || isOrder) return true;
  if (isControl) return false;
  return ask === "define" || READINGS.has(intent);
}
