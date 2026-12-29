/**
 * Habitudes radio du pilote (module pur + petite persistance locale).
 *
 * « Parle plus », « comment on travaille ensemble ? », « oublie mes réglages radio », et la
 * mémoire de ce qu'il a demandé, et la vitesse de parole (« parle moins vite », à ne pas
 * confondre avec « parle moins ») : points à chaque tour (par type de séance) et alerte
 * derrière répétée. Avant, tout s'effaçait à chaque séance et il fallait redemander.
 *
 * Les demandes sont retenues d'office ; « juste pour cette course » ne retient rien.
 * Tout reste sur ce PC. Les motifs portent sur la **phrase entière** normalisée : un mot
 * perdu dans une question ne doit jamais changer un réglage.
 */

import { latinRx } from "@/lib/latinize";
import type { LapReportTopic } from "./lapReports";
import type { LapPref, SessionKind } from "./prefs";

export type RadioHabitIntent = "radioMore" | "radioRecap" | "radioForget" | "voiceSlower" | "voiceFaster";

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();
const whole = (src: string) => new RegExp(`^(?:${src})$`);
const wholeRu = (src: string) => latinRx(`^(?:${src})$`);

/** Politesses retirées avant de comparer la phrase entière. */
const POLITE = latinRx(" (?:s il te plait|stp|please|por favor|bitte|per favore|per piacere|faz favor|alsjeblieft|prosze|пожалуйста) ", "g");

const ASKS: Record<string, Record<RadioHabitIntent, RegExp>> = {
  fr: {
    voiceSlower: whole("(?:tu peux |est ce que tu peux |peux tu )?(?:me )?(?:parler?|parles|articuler?) (?:moi )?(?:(?:un|1) peu |beaucoup )?(?:moins (?:vite|rapidement)|plus (?:lentement|doucement))|(?:tu parles|c est|ca va) (?:beaucoup |(?:un|1) peu )?trop (?:vite|rapide)|(?:un |1 )?(?:peu )?moins vite|(?:un |1 )?(?:peu )?plus lentement|ralentis (?:la|ta) voix"),
    voiceFaster: whole("(?:tu peux |est ce que tu peux |peux tu )?(?:me )?(?:parler?|parles) (?:moi )?(?:(?:un|1) peu |beaucoup )?(?:plus (?:vite|rapidement)|moins lentement)|tu parles (?:beaucoup |(?:un|1) peu )?trop lentement|accelere (?:la|ta) voix"),
    radioMore: whole(
      "(?:tu peux )?parler? (?:moi )?(?:(?:un|1) peu )?(?:plus|davantage)(?: souvent)?" +
        "|(?:donne moi|je veux|il me faut|envoie moi) (?:(?:un|1) peu )?(?:plus|davantage) d (?:infos?|informations?|annonces)" +
        "|(?:un peu |1 peu )?plus d (?:infos?|informations?)|sois plus bavard",
    ),
    radioRecap: whole(
      "comment (?:on|nous) (?:travaille|travaillons|bosse|fonctionne) ensemble" +
        "|(?:rappelle moi |quels sont |dis moi |redis moi |c est quoi )?(?:mes|nos|les|tes) reglages (?:de la |de |a la )?radio" +
        "|qu est ce que tu (?:retiens|as retenu|sais) de moi|tu te souviens de quoi|qu est ce que je t ai demande" +
        "|quelles alertes (?:sont (?:actives|en cours|posees)|j ai|on a)|quels rappels (?:sont (?:actifs|en cours)|j ai|on a)",
    ),
    radioForget: whole(
      "(?:oublie|efface|annule|remets a zero) (?:tous )?(?:mes|nos|les) reglages (?:de la |de |a la )?radio" +
        "|oublie (?:tout )?ce que je t ai demande|remets la radio comme au debut",
    ),
  },
  en: {
    voiceSlower: whole("(?:(?:can|could) you )?(?:please )?(?:talk|speak) (?:to me )?(?:(?:a|1) (?:bit|little) |much )?(?:slower|more slowly|less quickly|less fast)|(?:talk|speak) slowly|(?:you re |you are )?(?:talking|speaking) too (?:fast|quickly)|you (?:talk|speak) too (?:fast|quickly)|slow down your (?:voice|speech)"),
    voiceFaster: whole("(?:(?:can|could) you )?(?:please )?(?:talk|speak) (?:to me )?(?:(?:a|1) (?:bit|little) |much )?(?:faster|quicker|more quickly|less slowly)|(?:you re |you are )?(?:talking|speaking) too slow(?:ly)?|you (?:talk|speak) too slow(?:ly)?|speed up your (?:voice|speech)"),
    radioMore: whole(
      "(?:you can )?(?:talk|speak) (?:to me )?(?:(?:a|1) (?:bit|little) )?more(?: often)?|give me (?:(?:a|1) (?:bit|little) )?more (?:info|information|updates|calls)" +
        "|(?:i want )?more (?:info|information|updates)|be more talkative",
    ),
    radioRecap: whole(
      "how do we work together|(?:what are |remind me of |tell me )?(?:my|our|the) radio settings|what do you (?:remember|know) about me" +
        "|(?:what|which) alerts (?:are active|are on|do i have)|what did i ask you(?: for)?|what have i asked you(?: for)?",
    ),
    radioForget: whole("(?:forget|reset|clear) (?:all )?(?:my|our|the) radio settings|forget (?:everything |what )i(?: have|ve)? asked(?: you)?(?: for)?"),
  },
  es: {
    voiceSlower: whole("(?:puedes )?habla(?:r|me)? (?:(?:un|1) poco )?(?:mas (?:despacio|lento)|menos rapido)|hablas (?:demasiado|muy) rapido"),
    voiceFaster: whole("(?:puedes )?habla(?:r|me)? (?:(?:un|1) poco )?(?:mas (?:rapido|deprisa)|menos (?:despacio|lento))|hablas (?:demasiado|muy) (?:despacio|lento)"),
    radioMore: whole("habla(?:me)? (?:(?:un|1) poco )?mas|dame (?:(?:un|1) poco )?mas (?:de )?(?:info|informacion|avisos)|(?:quiero )?mas (?:info|informacion)"),
    radioRecap: whole(
      "como trabajamos juntos|(?:cuales son |recuerdame |dime )?(?:mis|nuestros|los) ajustes de (?:la )?radio|que (?:recuerdas|sabes) de mi" +
        "|que (?:alertas|avisos) (?:estan activ[ao]s|tengo)|que te (?:he pedido|pedi)",
    ),
    radioForget: whole("(?:olvida|borra|reinicia) (?:todos )?(?:mis|nuestros|los) ajustes de (?:la )?radio|olvida (?:todo )?lo que te (?:he pedido|pedi)"),
  },
  de: {
    voiceSlower: whole("(?:kannst du )?(?:bitte )?(?:rede|red|sprich|reden|sprechen) (?:bitte )?(?:(?:ein|1) (?:bisschen|wenig) |etwas )?(?:langsamer|weniger schnell|nicht so schnell)|(?:kannst du )?(?:bitte )?(?:(?:ein|1) (?:bisschen|wenig) |etwas )?langsamer (?:reden|sprechen)|du (?:redest|sprichst) zu schnell"),
    voiceFaster: whole("(?:rede|red|sprich) (?:bitte )?(?:(?:ein|1) (?:bisschen|wenig) |etwas )?(?:schneller|nicht so langsam)|(?:kannst du )?(?:bitte )?(?:(?:ein|1) (?:bisschen|wenig) |etwas )?schneller (?:reden|sprechen)|du (?:redest|sprichst) zu langsam"),
    radioMore: whole("(?:rede|red|sprich|sag) (?:(?:ein|1) bisschen |etwas )?(?:mehr|ofter)(?: mit mir)?|(?:gib mir |ich will )?mehr (?:infos|informationen|ansagen|meldungen)"),
    radioRecap: whole(
      "wie arbeiten wir zusammen|(?:was sind |wie sind |sag mir )?(?:meine|unsere|die) funkeinstellungen|was weisst du (?:noch )?uber mich|was hast du dir gemerkt" +
        "|welche (?:alarme|warnungen) (?:sind aktiv|habe ich)",
    ),
    radioForget: whole("(?:vergiss|losche|losch|setz) (?:alle )?(?:meine|unsere|die) funkeinstellungen(?: zuruck)?|vergiss (?:alles )?was ich dir gesagt habe"),
  },
  it: {
    voiceSlower: whole("(?:puoi )?parla(?:re|mi)? (?:(?:un|1) po )?(?:piu (?:lentamente|piano|lento)|meno (?:veloce|velocemente|in fretta))|parli troppo (?:veloce|velocemente|in fretta)"),
    voiceFaster: whole("(?:puoi )?parla(?:re|mi)? (?:(?:un|1) po )?(?:piu (?:veloce|velocemente|in fretta)|meno lentamente)|parli troppo (?:lentamente|piano|lento)"),
    radioMore: whole("parla(?:mi)? (?:(?:un|1) po )?di piu|parla piu spesso|dammi (?:(?:un|1) po )?(?:di )?piu (?:info|informazioni|annunci)|(?:voglio )?piu (?:info|informazioni)"),
    radioRecap: whole(
      "come lavoriamo insieme|(?:quali sono |ricordami |dimmi )?(?:le mie|le nostre|le) impostazioni (?:della )?radio|(?:che )?cosa (?:ricordi|sai) di me" +
        "|quali avvisi (?:sono attivi|ho)|(?:che )?cosa ti ho chiesto",
    ),
    radioForget: whole("(?:dimentica|cancella|azzera) (?:tutte )?(?:le mie|le nostre|le) impostazioni (?:della )?radio|dimentica (?:tutto )?quello che ti ho chiesto"),
  },
  pt: {
    voiceSlower: whole("(?:podes |pode |voce pode )?fal[ae]r? (?:comigo )?(?:(?:um|1) pouco )?(?:mais (?:devagar|lento|lentamente)|menos (?:rapido|depressa))|(?:voce |tu )?falas? (?:muito|demasiado) (?:rapido|depressa)|(?:voce |tu )?falas? rapido demais"),
    voiceFaster: whole("(?:podes |pode |voce pode )?fal[ae]r? (?:comigo )?(?:(?:um|1) pouco )?(?:mais (?:rapido|depressa)|menos devagar)|(?:voce |tu )?falas? (?:muito|demasiado) devagar|(?:voce |tu )?falas? devagar demais"),
    radioMore: whole(
      "fal[ae] (?:(?:um|1) pouco )?mais(?: comigo)?|(?:me (?:da|de|passa)|da me|passa me) (?:(?:um|1) pouco )?mais (?:info|informacao|informacoes|avisos)|(?:quero )?mais (?:info|informacao|informacoes)",
    ),
    radioRecap: whole(
      "como (?:a gente trabalha|nos trabalhamos|trabalhamos) juntos|(?:quais sao |me lembra |lembra me )?(?:(?:d)?os |as )?(?:meus|nossos|minhas|nossas|os|as) (?:ajustes|configuracoes|definicoes) (?:de|do) radio" +
        "|o que (?:voce |tu )?(?:lembra|lembras|sabe|sabes) (?:de|sobre) mim|que (?:alertas|avisos) (?:estao ativos|eu tenho|tenho)|o que (?:eu )?(?:te )?pedi",
    ),
    radioForget: whole(
      "(?:esquece|apaga|limpa|repoe) (?:tod[oa]s )?(?:os |as )?(?:meus|nossos|minhas|nossas|os|as) (?:ajustes|configuracoes|definicoes) (?:de|do) radio|esquece (?:tudo )?o que (?:eu )?(?:te )?pedi",
    ),
  },
  ru: {
    voiceSlower: wholeRu("(?:говори|разговаривай) (?:(?:немного|чуть|чуть чуть) )?(?:медленнее|помедленнее|не так быстро)|(?:помедленнее|не так быстро)|(?:ты )?(?:слишком быстро говоришь|говоришь слишком быстро)"),
    voiceFaster: wholeRu("(?:говори|разговаривай) (?:(?:немного|чуть|чуть чуть) )?(?:быстрее|побыстрее|не так медленно)|(?:ты )?(?:слишком медленно говоришь|говоришь слишком медленно)"),
    radioMore: wholeRu("говори (?:со мной )?(?:больше|побольше|чаще)|(?:давай |дай |дай мне |хочу )?(?:больше|побольше) (?:информации|инфы|сообщений)"),
    radioRecap: wholeRu(
      "как мы работаем вместе|(?:какие |какие у нас |напомни |скажи )?(?:мои |наши )?настройки (?:радио|связи)|что ты (?:обо мне (?:помнишь|знаешь)|(?:помнишь|знаешь) обо мне|запомнил)" +
        "|какие оповещения (?:активны|включены)|что я (?:у )?тебя просил",
    ),
    radioForget: wholeRu("(?:забудь|сбрось|сотри) (?:все )?(?:мои |наши )?настройки (?:радио|связи)|забудь (?:все )?что я (?:тебя )?просил"),
  },
  pl: {
    voiceSlower: whole("(?:mozesz )?mow(?:ic)? (?:(?:troche|nieco) )?(?:wolniej|mniej szybko|nie tak szybko)|(?:za|zbyt) szybko mowisz|mowisz (?:za|zbyt) szybko"),
    voiceFaster: whole("(?:mozesz )?mow(?:ic)? (?:(?:troche|nieco) )?(?:szybciej|nie tak wolno)|(?:za|zbyt) wolno mowisz|mowisz (?:za|zbyt) wolno"),
    radioMore: whole("mow (?:do mnie )?(?:(?:troche )?wiecej|czesciej)|(?:daj mi |podawaj |chce )?wiecej (?:informacji|info|komunikatow)"),
    radioRecap: whole(
      "jak (?:razem pracujemy|pracujemy razem)|(?:jakie sa |przypomnij |podaj )?(?:moje |nasze )?ustawienia radia|co (?:o mnie )?(?:pamietasz|wiesz|zapamietales)(?: o mnie)?" +
        "|jakie (?:alerty|ostrzezenia) sa aktywne|o co cie prosilem",
    ),
    radioForget: whole("(?:zapomnij|zresetuj|skasuj|wyczysc) (?:moje |nasze )?ustawienia radia|zapomnij (?:wszystko )?o co (?:cie )?prosilem"),
  },
  nl: {
    voiceSlower: whole("(?:kun je |kan je )?(?:praat|praten|spreek|spreken) (?:(?:een|1) beetje |wat |iets )?(?:langzamer|trager|minder snel|niet zo snel)|(?:kun je |kan je )?(?:(?:een|1) beetje |wat |iets )?(?:langzamer|trager) (?:praten|spreken)|je praat te snel"),
    voiceFaster: whole("(?:kun je |kan je )?(?:praat|praten|spreek|spreken) (?:(?:een|1) beetje |wat |iets )?(?:sneller|vlugger|niet zo (?:langzaam|traag))|(?:kun je |kan je )?(?:(?:een|1) beetje |wat |iets )?(?:sneller|vlugger) (?:praten|spreken)|je praat te (?:langzaam|traag)"),
    radioMore: whole("praat (?:wat |(?:een|1) beetje )?(?:meer|vaker)(?: met me| tegen me)?|(?:geef me |ik wil )?(?:wat )?meer (?:info|informatie|meldingen|updates|berichten)"),
    radioRecap: whole(
      "hoe werken we samen|(?:wat zijn |zeg me )?(?:mijn|onze|de) radio ?instellingen|wat (?:weet|onthoud) je (?:nog )?(?:van|over) mij" +
        "|welke (?:meldingen|alarmen) (?:staan aan|zijn actief|heb ik)|wat heb ik je gevraagd",
    ),
    radioForget: whole("(?:vergeet|wis|reset) (?:al )?(?:mijn|onze|de) radio ?instellingen|vergeet (?:alles )?wat ik (?:je )?(?:heb gevraagd|gevraagd heb|vroeg)"),
  },
};

/** Commande d'habitude radio lue dans la phrase entière, ou null. */
export function radioHabitIntent(norm: string, lang: string): RadioHabitIntent | null {
  const n = ` ${norm} `.replace(POLITE, " ").trim();
  for (const [id, rx] of Object.entries(ASKS[lng(lang)] ?? ASKS.en) as [RadioHabitIntent, RegExp][]) if (rx.test(n)) return id;
  return null;
}

const ONCE: Record<string, RegExp> = {
  fr: / cette (?:course|seance|session|qualif) | (?:juste|seulement|uniquement|que) (?:pour )?aujourd hui /,
  en: / (?:this|today s) (?:race|session|stint) | (?:just|only) (?:for )?today /,
  es: / (?:esta|por esta|para esta) (?:carrera|sesion) | solo (?:por )?hoy /,
  de: / (?:dieses rennen|diese session|diese sitzung|diesem rennen|dieser session) | nur heute /,
  it: / questa (?:gara|sessione) | solo (?:per )?oggi /,
  pt: / (?:esta|essa|nesta|nessa) (?:corrida|sessao|prova) | (?:so|apenas) (?:por |para )?hoje /,
  ru: latinRx(" (?:эту|этой) (?:гонку|гонке|сессию|сессии) | только сегодня "),
  pl: / (?:ten|tym|ta|te|tej) (?:wyscig|wyscigu|sesje|sesji) | tylko dzisiaj | tylko dzis /,
  nl: / deze (?:race|wedstrijd|sessie) | alleen vandaag /,
};
/** « Juste pour cette course » : la demande n'est pas retenue. */
export function onlyThisSession(norm: string, lang: string): boolean {
  return (ONCE[lng(lang)] ?? ONCE.en).test(` ${norm} `);
}

const ALWAYS: Record<string, RegExp> = {
  fr: / (?:(?:a )?chaque fois|toujours|(?:a )?chaque course|en permanence|systematiquement|toutes les courses) /,
  en: / (?:every time|each time|always|every race|each race|whenever) /,
  es: / (?:cada vez|siempre|(?:en )?cada carrera) /,
  de: / (?:jedes mal|immer|jedes rennen|jedem rennen) /,
  it: / (?:ogni volta|sempre|ogni gara) /,
  pt: / (?:toda vez|todas as vezes|sempre|cada vez|toda corrida|todas as corridas|cada corrida) /,
  ru: latinRx(" (?:каждый раз|всегда|каждой гонке|каждую гонку) "),
  pl: / (?:za kazdym razem|zawsze|kazdym wyscigu|kazdy wyscig) /,
  nl: / (?:elke keer|iedere keer|altijd|elke race|iedere race) /,
};
/** « À chaque fois », « toujours » : alerte répétée au lieu d'une seule fois. */
export function asksEveryTime(norm: string, lang: string): boolean {
  return (ALWAYS[lng(lang)] ?? ALWAYS.en).test(` ${norm} `);
}

// ── Mémoire ─────────────────────────────────────────────────────────────────

export interface KeptReport {
  topic: LapReportTopic;
  every: number;
}
interface Extras {
  /** Préférence de chronos d'avant « parle plus », à remettre ensuite ; absente si inchangée. */
  pref?: LapPref;
  topics: LapReportTopic[];
}
interface Data {
  reports: Partial<Record<SessionKind, KeptReport[]>>;
  extras: Partial<Record<SessionKind, Extras>>;
  gapBehind: number | null;
}

const KEY = "lmu.radioHabits";
/** Seuil accepté pour l'alerte derrière (s). */
export const GAP_MIN_S = 0.5;
export const GAP_MAX_S = 8;
export const clampGap = (s: number) => Math.min(GAP_MAX_S, Math.max(GAP_MIN_S, s));

const KINDS: SessionKind[] = ["practice", "quali", "race"];
const empty = (): Data => ({ reports: {}, extras: {}, gapBehind: null });

/** Relit la mémoire ; toute valeur abîmée est ignorée. */
export function parseHabits(raw: string | null | undefined, topics: readonly string[]): Data {
  const out = empty();
  try {
    const v = JSON.parse(raw || "{}") as Partial<Data>;
    for (const k of KINDS) {
      const list = v.reports?.[k];
      if (Array.isArray(list)) {
        const ok = list.filter((r) => r && topics.includes(r.topic) && Number.isFinite(r.every) && r.every >= 1 && r.every <= 20);
        if (ok.length) out.reports[k] = ok.map(({ topic, every }) => ({ topic, every }));
      }
      const x = v.extras?.[k];
      if (x && Array.isArray(x.topics)) out.extras[k] = { ...(x.pref ? { pref: x.pref } : {}), topics: x.topics.filter((t) => topics.includes(t)) };
    }
    if (typeof v.gapBehind === "number" && Number.isFinite(v.gapBehind)) out.gapBehind = clampGap(v.gapBehind);
  } catch {
    /* mémoire illisible : on repart de rien */
  }
  return out;
}

export class RadioHabits {
  private d: Data;

  constructor(
    private store: Pick<Storage, "getItem" | "setItem"> | null,
    topics: readonly string[],
  ) {
    let raw: string | null = null;
    try {
      raw = store?.getItem(KEY) ?? null;
    } catch {
      /* stockage indisponible */
    }
    this.d = parseHabits(raw, topics);
  }

  private save(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.d));
    } catch {
      /* stockage indisponible */
    }
  }

  reports(kind: SessionKind): readonly KeptReport[] {
    return this.d.reports[kind] ?? [];
  }
  get gapBehind(): number | null {
    return this.d.gapBehind;
  }
  extras(kind: SessionKind): Extras | null {
    return this.d.extras[kind] ?? null;
  }

  keepReport(kind: SessionKind, topic: LapReportTopic, every: number, max: number): void {
    this.d.reports[kind] = [...this.reports(kind).filter((r) => r.topic !== topic), { topic, every }].slice(-max);
    this.save();
  }
  dropReport(kind: SessionKind, topic: LapReportTopic): void {
    this.d.reports[kind] = this.reports(kind).filter((r) => r.topic !== topic);
    const x = this.d.extras[kind];
    if (x) x.topics = x.topics.filter((t) => t !== topic);
    this.save();
  }
  clearReports(kind: SessionKind): void {
    delete this.d.reports[kind];
    const x = this.d.extras[kind];
    if (x) x.topics = [];
    this.save();
  }
  keepGapBehind(seconds: number | null): void {
    this.d.gapBehind = seconds == null ? null : clampGap(seconds);
    this.save();
  }
  noteExtra(kind: SessionKind, x: { pref?: LapPref; topic?: LapReportTopic }): void {
    const cur = this.d.extras[kind] ?? { topics: [] };
    this.d.extras[kind] = {
      ...cur,
      ...(x.pref ? { pref: x.pref } : {}),
      topics: x.topic ? [...cur.topics.filter((t) => t !== x.topic), x.topic] : cur.topics,
    };
    this.save();
  }
  /** Ce que « parle plus » avait ajouté, puis l'oublie ; null s'il n'a rien ajouté. */
  takeExtras(kind: SessionKind): Extras | null {
    const x = this.d.extras[kind];
    delete this.d.extras[kind];
    this.save();
    return x && (x.pref || x.topics.length) ? x : null;
  }
  forget(): void {
    this.d = empty();
    this.save();
  }
}
