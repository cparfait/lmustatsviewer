/**
 * Sujets coupés à la voix : lesquels, et dans quelle séance (module pur).
 *
 * « Ne me parle plus des voitures arrêtées » ne nommait aucun sujet connu : toute la radio
 * se taisait. S'ajoutent donc aux sujets du menu (`radioTopics.ts`) deux sujets de sécurité :
 * les voitures arrêtées et accidents (`hazards`), et les drapeaux (`flags`). Ils ne se coupent
 * **qu'en essais et en qualif** : en course ils sont toujours dits (D-82, D-119). Drapeau
 * rouge, neutralisation et voiture à contresens passent partout.
 *
 * « En essais » / « en course » : la coupure ne vaut que pour ce type de séance.
 */
import { latinRx } from "@/lib/latinize";
import { topicOf, type RadioTopic } from "./radioTopics";

export const SAFETY_TOPICS = ["hazards", "flags"] as const;
export type SafetyTopic = (typeof SAFETY_TOPICS)[number];
export type MuteTopic = RadioTopic | SafetyTopic;
/** Séances visées : la course, ou tout le reste (essais, qualif, échauffement). */
export type MuteScope = "race" | "offRace";

export const isSafetyTopic = (t: MuteTopic): t is SafetyTopic => (SAFETY_TOPICS as readonly string[]).includes(t);

/** Clés radio coupées hors course. Ni `hazard:wrongWay`, ni drapeau rouge, ni neutralisation. */
export const SAFETY_TOPIC_KEYS: Record<SafetyTopic, string[]> = {
  hazards: ["hazard:stopped", "hazard:crash", "hazard:off", "hazard:clear"],
  flags: ["flag:yellow", "flag:green", "sector:yellow", "sector:clear", "blue"],
};

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/**
 * Au pluriel, ou drapeau bleu : « j'ai eu un accident, tais-toi » et « silence jusqu'au
 * drapeau » ne parlent pas de ces annonces.
 */
const SAFETY_RX: Record<string, Record<SafetyTopic, RegExp>> = {
  fr: {
    hazards: / (?:voitures? (?:arretees?|immobiles?|en panne|en travers|a l arret|accidentees?)|accidents|crash(?:s|es)|incidents|dangers|accrochages|sorties de piste|tetes? a queues?) /,
    flags: / (?:drapeaux|drapeau bleu) /,
  },
  en: {
    hazards: / (?:(?:stopped|stalled|stationary|crashed|stranded) (?:cars?|vehicles?)|accidents|crashes|incidents|hazards|spins) /,
    flags: / (?:flags|blue flag) /,
  },
  es: {
    hazards: / (?:(?:coches?|carros?|autos?) (?:parad|detenid|accidentad)os?|accidentes|incidentes|peligros|choques|trompos) /,
    flags: / (?:banderas|bandera azul) /,
  },
  de: {
    hazards: / (?:(?:stehende|liegengebliebene|gestrandete)[nrs]? (?:autos?|fahrzeuge?n?|wagen)|unfallen?|crashs|zwischenfallen?|gefahren|dreher) /,
    flags: / (?:flaggen|blaue[nr]? flagge) /,
  },
  it: {
    hazards: / (?:(?:auto|macchin[ae]|vettur[ae]) (?:ferm|incidentat)[ae]|incidenti|pericoli|testacoda) /,
    flags: / (?:bandiere|bandiera blu) /,
  },
  pt: {
    hazards: / (?:carros? (?:parad|imobilizad|batid)os?|acidentes|incidentes|perigos|batidas|rodadas) /,
    flags: / (?:bandeiras|bandeira azul) /,
  },
  nl: {
    hazards: / (?:(?:stilstaande|gestrande|gecrashte) (?:auto(?: ?s)?|wagens?)|ongevallen|ongelukken|crashes|incidenten|gevaren) /,
    flags: / (?:vlaggen|blauwe vlag) /,
  },
  pl: {
    hazards: / (?:(?:zatrzyman|stojac)\w* (?:samochod|aut|bolid)\w*|wypadk(?:i|ow|ach|ami)|kolizj(?:e|i|ach)|incydent(?:y|ow|ach)|zagrozeni(?:a|ach)) /,
    // « Do flagi » : jusqu'au drapeau, une durée.
    flags: /(?<! do) (?:flagi|flagach|flagami|niebieskiej fladze) /,
  },
  ru: {
    hazards: latinRx(" (?:(?:стоящ|остановивш|разбит)\\w* (?:машин|болид)\\w*|аварии|аварий|авариях|столкновения|столкновений|столкновениях|инциденты|инцидентов|инцидентах|опасностях) "),
    flags: latinRx(" (?:флаги|флагов|флагах|синий флаг|синем флаге) "),
  },
};

/** La phrase nomme-t-elle un sujet de sécurité ? */
export const namesSafety = (norm: string, lang: string): boolean => {
  const rx = SAFETY_RX[lng(lang)] ?? SAFETY_RX.en;
  return SAFETY_TOPICS.some((s) => rx[s].test(` ${norm} `));
};

const RACE_RX: Record<string, RegExp> = {
  fr: / (?:en|pendant (?:la|les)|durant (?:la|les)) courses? /,
  en: / (?:(?:in|during) (?:the |a )?races?|when racing) /,
  es: / (?:en|durante) (?:la |las )?carreras? /,
  de: / (?:im|in|wahrend (?:des|der)) rennens? /,
  it: / (?:in|durante la|durante le) gar[ae] /,
  pt: / (?:em|na|nas|durante a|durante as) corridas? /,
  nl: / (?:in|tijdens) (?:de |het )?(?:races?|wedstrijd(?:en)?) /,
  pl: / (?:w|podczas) wyscig(?:u|ach|ow) /,
  ru: latinRx(" (?:в|во время) (?:гонке|гонках|гонки|гонок) "),
};
const OFF_RACE_RX: Record<string, RegExp> = {
  fr: / (?:(?:en|aux|pendant (?:les|la)|durant (?:les|la)) (?:essais|practice|qualifs?|qualifications?|seances? d essais)|hors(?: de la)? course|sauf (?:en|pendant la) course) /,
  en: / (?:(?:in|during) (?:the )?(?:practice|free practice|qualifying|quali|qualy|testing)|(?:except|but not) (?:in|during) (?:the )?races?|outside (?:the |of the )?races?) /,
  es: / (?:(?:en|durante) (?:los |la |las )?(?:entrenamientos?|practicas?|libres|clasificacion|qualy)|(?:salvo|excepto|menos) en (?:la )?carrera|fuera de (?:la )?carrera) /,
  de: / (?:(?:im|in der|in) (?:training|trainings|freien training|quali|qualifying|qualifikation)|ausser (?:im|in) rennen|ausserhalb des rennens) /,
  it: / (?:(?:in|nelle|durante le) (?:prove|prova|qualifica|qualifiche|practice)|tranne in gara|fuori gara) /,
  pt: / (?:(?:em|nos|no|na|durante os) (?:treinos?|qualificacao|classificacao|quali|qualy)|(?:exceto|menos) (?:em|na) corrida|fora da corrida) /,
  nl: / (?:(?:in|tijdens) (?:de |het )?(?:training(?:en)?|vrije training|kwalificaties?|quali|oefening)|behalve (?:in|tijdens) de (?:race|wedstrijd)|buiten de race) /,
  pl: / (?:(?:w|na|podczas) (?:treningu|treningach|treningow|kwalifikacjach|kwalifikacji)|(?:oprocz|poza) wyscig(?:u|iem)) /,
  ru: latinRx(" (?:(?:в|на|во время) (?:практике|тренировке|тренировках|квалификации)|кроме гонки|вне гонки) "),
};

/** Type de séance nommé, ou null (les deux, ou aucun). */
export function muteScope(norm: string, lang: string): MuteScope | null {
  const n = ` ${norm} `;
  const off = (OFF_RACE_RX[lng(lang)] ?? OFF_RACE_RX.en).exec(n);
  // « Sauf en course » ne nomme pas la course une seconde fois.
  const rest = off ? n.replace(off[0], "  ") : n;
  const race = (RACE_RX[lng(lang)] ?? RACE_RX.en).test(rest);
  if (off) return race ? null : "offRace";
  return race ? "race" : null;
}

/** « Garde les drapeaux mais coupe la météo » : deux demandes, chacune son sujet. */
const BUT: Record<string, RegExp> = {
  fr: / mais (?:pas )?/, en: / but /, es: / pero /, de: / aber /, it: / ma /, pt: / mas /, nl: / maar /, pl: / ale /, ru: latinRx(" но "),
};
/** « Tout sauf les drapeaux » : ce qui suit n'est pas coupé. */
const EXCEPT: Record<string, RegExp> = {
  fr: / (?:sauf|a part|excepte|hormis) .*$/,
  en: / (?:except|apart from|other than) .*$/,
  es: / (?:salvo|excepto|menos (?:de |sobre )?(?:la|el|los|las)) .*$/,
  de: / (?:ausser|bis auf (?!weiteres)) .*$/,
  it: / (?:tranne|eccetto|a parte) .*$/,
  pt: / (?:exceto|salvo|menos (?:a|o|as|os)) .*$/,
  nl: / behalve .*$/,
  pl: / (?:oprocz|poza) .*$/,
  ru: latinRx(" кроме .*$"),
};

/** Sujets nommés, dans la partie de la phrase où `asks` reconnaît la demande. */
export function namedTopics(norm: string, lang: string, asks: (clause: string) => boolean): MuteTopic[] {
  const l = lng(lang);
  const clause = ` ${norm} `.split(BUT[l] ?? BUT.en).find((c) => asks(c.trim())) ?? norm;
  const kept = ` ${clause.trim()} `.replace(EXCEPT[l] ?? EXCEPT.en, " ");
  const rx = SAFETY_RX[l] ?? SAFETY_RX.en;
  const plain = topicOf(kept.trim());
  return [...(plain ? [plain] : []), ...SAFETY_TOPICS.filter((s) => rx[s].test(kept))];
}

/**
 * « Reparle-moi de la météo », « remets les drapeaux ». `any` : sans ambiguïté, pour tous
 * les sujets ; `safety` : aussi un ordre courant (« remets des pneus »), sujets de sécurité seuls.
 */
const RESUME: Record<string, { any: RegExp; safety: RegExp }> = {
  fr: { any: / (?:reparle|reparler|reactive|reprends les annonces|parle moi (?:a|de) nouveau) /, safety: / (?:remets|rallume|reprends|annonce (?:a|de) nouveau|je reveux) / },
  en: { any: / (?:resume|reactivate|start (?:telling|calling|announcing)) /, safety: / (?:bring back .*|(?:tell|call|warn|announce|give|turn|put|talk) .*(?:again|back on)) / },
  es: { any: / (?:reactiva|retoma|vuelve a (?:hablarme|avisarme)) /, safety: / (?:vuelve a .*|(?:pon|avisame|activa|dime) .*(?:otra vez|de nuevo)) / },
  de: { any: / (?:reaktivier\w*|(?:rede|sprich) .*wieder) /, safety: / (?:sag|sage|melde|warne|schalte?) .*wieder / },
  it: { any: / (?:riattiva|riparlami|riprendi (?:gli annunci|a parlarmi)|torna a parlarmi) /, safety: / (?:rimetti|riprendi|(?:dimmi|avvisami|annuncia) .*di nuovo) / },
  pt: { any: / (?:reativa|retoma|volt[ae] a (?:me )?(?:falar|avisar)) /, safety: / (?:poe|coloca|avisa|avise|fala|fale|liga) .*(?:de volta|de novo|outra vez) / },
  nl: { any: / (?:hervat|heractiveer|praat weer over) /, safety: / (?:meld|zeg|zet|waarschuw) .*weer / },
  pl: { any: / (?:wznow|przywroc|mow znowu?) /, safety: / (?:(?:mow|podawaj|wlacz|ostrzegaj) .*(?:znowu?|z powrotem)|znowu? (?:mow|podawaj|ostrzegaj)) / },
  ru: { any: latinRx(" (?:верни|возобнови|снова (?:говори|сообщай)|говори снова) "), safety: latinRx(" (?:(?:говори|сообщай|включи|предупреждай) .*(?:снова|обратно|опять)|(?:снова|опять) (?:говори|сообщай|предупреждай)) ") },
};

/** Sujets que le pilote veut réentendre (vide : ce n'est pas cette demande). */
export function resumedTopics(norm: string, lang: string): MuteTopic[] {
  const rx = RESUME[lng(lang)] ?? RESUME.en;
  const n = ` ${norm} `;
  const any = rx.any.test(n);
  if (!any && !rx.safety.test(n)) return [];
  const topics = namedTopics(norm, lang, () => true);
  return any ? topics : topics.filter(isSafetyTopic);
}

/** Le spotter nommé dans une demande de silence : c'est lui qu'on coupe, pas la radio. */
export const SPOTTER_RX = latinRx(" (?:spotter\\w*|споттер\\w*|спотер\\w*) ");
