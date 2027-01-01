/**
 * Routeur local des questions du pilote (module pur).
 *
 * Une question dictée librement (« il me reste combien d'essence ? », « qui est
 * P6 en LMP2 ? ») est routée **sans IA** vers une intention dont la réponse est
 * calculée par le code — instantané, gratuit, hors ligne, chiffres exacts.
 *
 *  - **Normalisation** : minuscules, sans accents, apostrophes/tirets → espace,
 *    nombres en lettres → chiffres (« dix minutes » → « 10 minutes »).
 *  - **Barème** : une locution (`idioms`) vaut 100 (+10 par mot au-delà du
 *    premier : la locution longue bat le mot nu), un sujet 40, un indice 30.
 *    Éligible : une locution, ou un sujet + un indice. Seuil 60.
 *  - **Ambiguïté** : si une intention d'une AUTRE famille est éligible à moins de
 *    `MARGIN` points du meilleur, on ne tranche pas (l'appelant passe la main à
 *    l'IA, qui ne fait alors que choisir l'intention).
 *  - **Entités** : classe, « au général », position (« P6 », « sixième »), numéro
 *    de voiture (seulement précédé d'un indice : « la 14 », « numéro 14 »).
 *  - Commandes brèves (« compris », « répète »…) : énoncé entier uniquement.
 */

import { gallonsAsLitres } from "./gallons";
import type { Intent } from "@/lib/spotterCommands";
import { DEFAULTS, type WatchCond } from "./watches";
import type { PitCmd } from "./pitVoice";
import { SPOTTER_RX, isSafetyTopic, namedTopics, namesSafety, resumedTopics, type MuteTopic } from "./radioMutes";
import { quickAsk } from "./quickAsk";
import { quietUntilLap, untilEnd, untilFurtherNotice } from "./radioTopics";
import { radioHabitIntent, type RadioHabitIntent } from "./radioHabits";
import { parseAlarm } from "./alarm";
import { asksBoxOrStay } from "./boxOrStay";
import { isRadioCheck, isThanks } from "./courtesy";
import { announcesLaterStop, withoutLapMention } from "./pitWindow";
import { parseEnough } from "./enough";
import { parseFeel } from "./carFeel";
import { OPINION, asksAbout, asksEnough, dropCorrections, lexOf, notAnOrder, orderSize, parsePitOrder, type PitOrder } from "./pitRequest";
import { parseCornerCommand } from "./cornerMute";
import { latinize } from "@/lib/latinize";
import { foldNumbers, type RouteLex, type SlavicLex, type WatchLex } from "./router.slavic";
import { RU } from "./router.ru";
import { PL } from "./router.pl";
import { NL, NL_CARDINALS, NL_ORDINALS, dutchDigits, dutchNegated, foldDutch } from "./router.nl";

/** Russe et polonais : lexiques à part (`router.ru.ts`, `router.pl.ts`), nombres déclinés. */
const SLAVIC: Partial<Record<string, SlavicLex>> = { ru: RU, pl: PL };
/** Toutes les langues à lexique voisin : le néerlandais (`router.nl.ts`) a ses propres nombres. */
type OwnLex = Omit<SlavicLex, "numbers">;
const OWN: Partial<Record<string, OwnLex>> = { ...SLAVIC, nl: NL };

/** Intentions du routeur libre (spotter + intentions à paramètres). */
export type AnswerIntent =
  | Intent
  | "positionOf"
  | "carInfo"
  | "watch"
  // Régimes radio posés à la voix (`policy.ts`).
  | "radioBattle"
  | "radioHome"
  | "radioEssential"
  | "radioQuiet"
  | "radioNormal"
  // Habitudes radio (`radioHabits.ts`) : en dire plus, relire ou oublier ce que le pilote a réglé.
  | RadioHabitIntent
  // Tours bouclés (« combien de tours j'ai faits ? »), à ne pas confondre avec les tours restants.
  | "lapsDone"
  // « Merci », « c'est tout » : simple accusé, jamais d'IA.
  | "thanks"
  // « Tu m'entends bien ? » : test radio, réponse locale.
  | "radioCheck"
  // Spotter de proximité réglé à la voix.
  | "spotterOff"
  // Présence du coach réglée à la voix.
  | "coachLess"
  | "coachMore"
  | "spotterOn"
  | "spotterStart"
  // « Annonce seulement les voitures à côté » : les autres annonces de trafic se taisent.
  | "spotterSides"
  // « 40 litres, ça suffit ? » : autonomie de la quantité citée (`enough.ts`).
  | "fuelEnough"
  // « Le train avant flotte » : ressenti comparé aux mesures (`carFeel.ts`).
  | "carFeel"
  // « J'ai des dégâts ? » : point des dégâts connus du jeu.
  | "damage"
  // « Combien de temps pour réparer ? » : durée prévue du prochain arrêt (menu des stands).
  | "stopTime"
  // « Combien je perds aux stands ? », « les stands sont ouverts ? » (`quickAsk.ts`).
  | "pitLoss"
  | "pitsOpen"
  // Coaching de pilotage, répondu depuis les mesures du coach par virage.
  | "coachMe"
  | "whereLose"
  // « Le nouveau réglage marche ? » : verdict de l'essai de setup (`setupTrial.ts`).
  | "setupTrial"
  // Réponse courte à la dernière question de l'ingénieur (`questions.ts`).
  | "yes"
  | "no"
  // Préférences radio apprises (chronos), commandes locales.
  | "lapPrefEvery"
  | "lapPrefBest"
  | "lapPrefNone"
  | "lapPrefAuto"
  // Notation de la dernière annonce radio (`radioFeedback.ts`).
  | "rateUseful"
  | "rateUseless"
  | "rateLate"
  | "rateWrong"
  // Pressions, pénalités, position finale estimée.
  | "pressures"
  | "penaltyStatus"
  | "finishPosition"
  // Tour en cours valide, limites de piste, vitesse de pointe, record personnel, secteurs face à un rival.
  | "lapValid"
  | "trackLimits"
  | "topSpeed"
  | "trackRecord"
  | "sectorsVs"
  // Conseils locaux (`advice.ts`) : pousser, rythme, allonger le relais.
  | "canPush"
  | "paceVerdict"
  | "extendStint"
  | "adviseTc"
  | "adviseAbs"
  | "adviseBias"
  | "adviseMap"
  | "adviseWheel"
  | "whyLock"
  | "canOvertake"
  | "undercut"
  | "gearing"
  // « J'ai quelqu'un à gauche ? » : côtés lus par le spotter, réponse locale immédiate.
  | "sideCheck"
  // Réveil radio et note vocale du virage (actions).
  | "alarm"
  | "voiceNote"
  // Virages muets (« silence au virage 3 », « tu peux reparler au virage 3 »).
  | "cornerMute"
  | "cornerUnmute"
  // Menu des stands à la voix (actions, écritures dans le jeu).
  | PitCmd;

/** Commandes radio : toujours traitées en local (l'IA ne sait pas les exécuter). */
export const RADIO_COMMANDS = new Set<AnswerIntent>([
  "radioBattle",
  "radioHome",
  "radioEssential",
  "radioQuiet",
  "radioNormal",
  "radioMore",
  "radioRecap",
  "radioForget",
  "voiceSlower",
  "voiceFaster",
  "yes",
  "no",
  "lapPrefEvery",
  "lapPrefBest",
  "lapPrefNone",
  "lapPrefAuto",
  "rateUseful",
  "rateUseless",
  "rateLate",
  "rateWrong",
  "thanks",
  "radioCheck",
  "spotterOff",
  "spotterOn",
  "coachLess",
  "coachMore",
  "spotterStart",
  "spotterSides",
]);

export interface Entities {
  /** Classe citée (clé radio : Hypercar / LMP2 / LMP3 / GT3 / GTE). */
  cls?: string;
  overall?: boolean;
  pos?: number;
  carNo?: string;
  /** Tour cité (« jusqu'au tour 12 »). */
  lap?: number;
}

/** Condition d'alerte lue, cible de rival non encore résolue. */
export type WatchSpec =
  | Exclude<WatchCond, { kind: "rivalPit" } | { kind: "charge" }>
  /** Seuils de charge ; `of` absent = « sous 30 % » sans dire de quoi. */
  | { kind: "charge"; of?: "battery" | "energy"; below?: number; above?: number }
  | { kind: "rivalPit"; target: "ahead" | "behind" | "leader" | "entity" };

export interface Route {
  intent: AnswerIntent | null;
  ambiguous: boolean;
  /** Intentions candidates (meilleure d'abord) — pour l'IA en cas d'ambiguïté. */
  candidates: AnswerIntent[];
  entities: Entities;
  watch: WatchSpec | null;
  /** Texte normalisé (debug / résolution de nom de pilote). */
  norm: string;
  /**
   * Meilleure supposition, **même sous le seuil** ou pour une question de jugement
   * laissée à l'IA : sert seulement quand aucune IA n'est utilisable (mieux vaut
   * une réponse locale probable que « choisis un modèle »). `null` = aucun indice.
   */
  guess: AnswerIntent | null;
}

export const THRESHOLD = 60;
export const MARGIN = 15;

// ── Normalisation ────────────────────────────────────────────────────────────

const DE_UNITS: Record<string, number> = { ein: 1, zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9 };
const DE_TENS: Record<string, number> = { zwanzig: 20, dreissig: 30, vierzig: 40, funfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };

const NUM_WORDS: Record<string, Record<string, number>> = {
  fr: {
    zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
    dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20,
    trente: 30, quarante: 40, cinquante: 50, soixante: 60,
    // Belgique, Suisse.
    septante: 70, huitante: 80, octante: 80, nonante: 90,
  },
  en: {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
    eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
    seventy: 70, eighty: 80, ninety: 90,
  },
  es: {
    cero: 0, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
    diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
    dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
    setenta: 70, ochenta: 80, noventa: 90,
  },
  de: {
    null: 0, eins: 1, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8,
    neun: 9, zehn: 10, elf: 11, zwolf: 12, dreizehn: 13, vierzehn: 14, funfzehn: 15, sechzehn: 16,
    siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, dreissig: 30, vierzig: 40, funfzig: 50,
    sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90,
    ...deCompounds(),
  },
  it: {
    zero: 0, uno: 1, una: 1, un: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9,
    dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17,
    diciotto: 18, diciannove: 19, venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60,
    settanta: 70, ottanta: 80, novanta: 90,
    ...itCompounds(),
  },
  // Portugais (Brésil) : « vinte e dois » se lit dizaine + « e » + unité (plus bas).
  pt: {
    zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
    dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16,
    dezessete: 17, dezassete: 17, dezoito: 18, dezenove: 19, dezanove: 19, vinte: 20, trinta: 30, quarenta: 40,
    cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  },
  ru: Object.fromEntries(RU.numbers.cardinals),
  pl: Object.fromEntries(PL.numbers.cardinals),
  nl: NL_CARDINALS,
};

/**
 * Composés italiens soudés (« ventidue », « trentotto ») : la dizaine perd sa
 * voyelle finale devant « uno » / « otto » (« ventuno », « trentotto »). Accents
 * déjà retirés par la normalisation (« ventitré » → « ventitre »).
 */
function itCompounds(): Record<string, number> {
  const tens: [string, number][] = [["venti", 20], ["trenta", 30], ["quaranta", 40], ["cinquanta", 50], ["sessanta", 60],
    ["settanta", 70], ["ottanta", 80], ["novanta", 90]];
  const units: [string, number][] = [
    ["uno", 1], ["due", 2], ["tre", 3], ["quattro", 4], ["cinque", 5], ["sei", 6], ["sette", 7], ["otto", 8], ["nove", 9],
  ];
  const out: Record<string, number> = {};
  for (const [t, tv] of tens) {
    for (const [u, uv] of units) {
      const stem = u === "uno" || u === "otto" ? t.slice(0, -1) : t;
      out[stem + u] = tv + uv;
    }
  }
  return out;
}

/**
 * Composés allemands soudés, comme Vosk les écrit : l'unité vient avant la dizaine
 * (« dreiundneunzig » = 93). Accents et ß déjà retirés par la normalisation
 * (« achtunddreissig », « funfundachtzig »).
 */
function deCompounds(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [u, uv] of Object.entries(DE_UNITS)) {
    for (const [t, tv] of Object.entries(DE_TENS)) out[`${u}und${t}`] = tv + uv;
  }
  return out;
}

const ORDINALS: Record<string, Record<string, number>> = {
  fr: { premier: 1, premiere: 1, deuxieme: 2, troisieme: 3, quatrieme: 4, cinquieme: 5, sixieme: 6, septieme: 7, huitieme: 8, neuvieme: 9, dixieme: 10 },
  en: { first: 1, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 },
  es: { primero: 1, primera: 1, segundo: 2, segunda: 2, tercero: 3, tercera: 3, cuarto: 4, quinto: 5, sexto: 6, septimo: 7, octavo: 8, noveno: 9, decimo: 10 },
  de: { erster: 1, erste: 1, zweiter: 2, zweite: 2, dritter: 3, dritte: 3, vierter: 4, funfter: 5, sechster: 6, siebter: 7, achter: 8, neunter: 9, zehnter: 10 },
  it: {
    primo: 1, prima: 1, secondo: 2, seconda: 2, terzo: 3, terza: 3, quarto: 4, quarta: 4, quinto: 5, quinta: 5,
    sesto: 6, sesta: 6, settimo: 7, settima: 7, ottavo: 8, ottava: 8, nono: 9, nona: 9, decimo: 10, decima: 10,
  },
  pt: {
    primeiro: 1, primeira: 1, segundo: 2, segunda: 2, terceiro: 3, terceira: 3, quarto: 4, quarta: 4, quinto: 5, quinta: 5,
    sexto: 6, sexta: 6, setimo: 7, setima: 7, oitavo: 8, oitava: 8, nono: 9, nona: 9, decimo: 10, decima: 10,
  },
  ru: slavicOrdinals(RU),
  pl: slavicOrdinals(PL),
  nl: NL_ORDINALS,
};

/** Ordinaux restés en mots : 1 à 9 (« десятых », « dziesiąte » sont aussi des dixièmes). */
function slavicOrdinals(L: SlavicLex): Record<string, number> {
  return Object.fromEntries([...L.numbers.ordinals].filter(([, o]) => o.n <= 9).map(([w, o]) => [w, o.n]));
}

const lng = (lang: string) => {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  return l in NUM_WORDS ? l : "en";
};

/** « % » écrit par une dictée ponctuée, dit comme Vosk l'écrit (déjà sans accents). */
const PERCENT: Record<string, string> = {
  fr: "pour cent",
  en: "percent",
  es: "por ciento",
  de: "prozent",
  it: "per cento",
  pt: "por cento",
  ru: latinize("процентов"),
  pl: "procent",
  nl: "procent",
};

/** Dictée ponctuée du russe et du polonais : « 25-м круге », « 14-ка », « № 7 », « 1,5 ». */
function slavicDigits(text: string, l: string): string {
  return text
    .replace(/№/g, " номер ")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(l === "ru" ? /(\d)-[а-яё]{1,3}(?![а-яё])/g : /(\d)-(?:[a-ząęł]{1,4})(?![a-ząęł])/g, "$1");
}

/** Minuscules, sans accents, ponctuation → espace, nombres en lettres → chiffres. */
export function normalize(text: string, lang: string): string {
  const l = lng(lang);
  const slavic = SLAVIC[l];
  const lower = (text || "").toLowerCase();
  const base = latinize(slavic ? slavicDigits(lower, l) : l === "nl" ? dutchDigits(lower) : lower)
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’`\-_/]/g, " ")
    // Dictée ponctuée (Parakeet) : point de fin de phrase et deux-points, mais pas le
    // séparateur décimal (« 1.5 ») ; « 10% » → « 10 pour cent », comme le dit Vosk.
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/:/g, " ")
    .replace(/(\d)\s*%/g, `$1 ${PERCENT[l]}`)
    // Ponctuation, dont « ¿ » et « ¡ » ouvrants de l'espagnol (dictée ponctuée).
    .replace(/[?!¿¡;,«»"()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = NUM_WORDS[l];
  const toks = base.split(" ");
  if (slavic) return foldNumbers(toks, slavic.numbers).join(" ");
  if (l === "nl") return foldDutch(toks).join(" ");
  const out: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const v = words[toks[i]];
    if (v === undefined) {
      out.push(toks[i]);
      continue;
    }
    // Français, 70 à 99 et 17 à 19 : « soixante dix » (+ 10 à 19), « quatre vingt(s) »
    // (+ 1 à 19), « dix sept ». Sans cela, « quatre-vingt-treize » devenait « 4 33 ».
    let n = v;
    if (l === "fr") {
      // Nombre à la position k, « dix sept » compris : [valeur, dernier indice].
      const at = (k: number): [number | undefined, number] => {
        const u = words[toks[k]];
        const w = words[toks[k + 1]];
        if (u === 10 && w !== undefined && w >= 7 && w <= 9) return [17 + w - 7, k + 1];
        return [u, k];
      };
      if (v === 4 && (toks[i + 1] === "vingt" || toks[i + 1] === "vingts")) {
        let j = i + 2;
        if (toks[j] === "et") j++;
        const [u, end] = at(j);
        if (u !== undefined && u >= 1 && u <= 19) {
          out.push(String(80 + u));
          i = end;
        } else {
          out.push("80");
          i += 1;
        }
        continue;
      }
      if (v === 60 || v === 10) {
        let j = v === 60 ? i + 1 : i;
        if (v === 60 && toks[j] === "et") j++;
        const [u, end] = at(j);
        const ok = v === 60 ? u !== undefined && u >= 10 && u <= 19 : u !== undefined && u >= 17;
        if (ok) {
          out.push(String(v === 60 ? 60 + u! : u!));
          i = end;
          continue;
        }
      }
    }
    // Allemand en mots séparés : l'unité avant la dizaine (« drei und neunzig » = 93).
    if (l === "de" && v >= 1 && v <= 9 && toks[i + 1] === "und" && DE_TENS[toks[i + 2]] !== undefined) {
      out.push(String(DE_TENS[toks[i + 2]] + v));
      i += 2;
      continue;
    }
    // Dizaine + unité (« vingt deux », « twenty two », « treinta y dos », « vingt et un »,
    // « vinte e dois »).
    if (v >= 20 && v % 10 === 0) {
      let j = i + 1;
      if (toks[j] === "et" || toks[j] === "y" || toks[j] === "and" || (l === "pt" && toks[j] === "e")) j++;
      const u = words[toks[j]];
      if (u !== undefined && u >= 1 && u <= 9) {
        n = v + u;
        i = j;
      }
    }
    out.push(String(n));
  }
  return out.join(" ");
}

// ── Tables d'intentions ──────────────────────────────────────────────────────

interface Def {
  id: AnswerIntent;
  family: string;
  idioms?: string[];
  subjects?: string[];
  cues?: string[];
  /** Énoncé entier uniquement (commandes brèves). */
  exact?: string[];
}

const T: Record<string, Def[]> = {
  fr: [
    { id: "status", family: "status", idioms: ["ou j en suis", "fais le point", "le point", "resume", "situation"] },
    { id: "ahead", family: "gap", idioms: ["qui est devant", "qui est juste devant", "devant moi", "voiture devant", "pilote devant", "il est ou devant", "qui j ai devant", "c est qui devant", "qui c est devant", "c est qui la devant", "c est quoi la voiture devant"] },
    { id: "behind", family: "gap", idioms: ["qui est derriere", "qui est juste derriere", "derriere moi", "voiture derriere", "pilote derriere", "qui me suit", "qui me pousse", "qui j ai derriere", "c est qui derriere", "qui c est derriere", "c est qui la derriere", "c est quoi la voiture derriere"] },
    { id: "gap", family: "gap", idioms: ["quel ecart", "combien d avance", "mon avance", "combien de retard", "mon retard", "l ecart", "mes ecarts", "mon ecart"], subjects: ["ecart", "ecarts", "gap"], cues: ["combien", "quel", "devant", "derriere", "avec", "sur"] },
    { id: "closing", family: "rival", idioms: ["je reviens", "est ce que je reviens", "je le rattrape", "je rattrape", "il revient", "il se rapproche", "je me rapproche", "il s echappe", "je decroche", "il me rattrape", "je le rejoins", "je le reprends"] },
    { id: "rival", family: "rival", idioms: ["mon rival", "la bagarre", "ma bagarre", "mon adversaire", "le duel", "avec qui je me bats"] },
    { id: "position", family: "position", idioms: ["quelle position", "on est en tete", "je suis en tete", "on mene", "je mene", "on est premier", "je suis premier", "ma position", "quelle place", "je suis quel", "je suis combien", "tu es combien", "on est combien", "je suis ou au classement", "mon classement"], subjects: ["position", "place", "classement"], cues: ["quelle", "combien", "ou", "ma"] },
    { id: "classLeader", family: "position", idioms: ["qui mene", "qui est en tete", "qui est premier", "le leader", "premier en", "leader en", "qui gagne", "en tete en"] },
    { id: "sessionBest", family: "pace", idioms: ["meilleur tour de la session", "meilleur temps de la session", "record de la session", "meilleur tour du plateau", "meilleur temps du plateau", "qui est le plus rapide", "le plus rapide en piste", "meilleur tour de la course"] },
    { id: "pace", family: "pace", idioms: ["mon dernier tour", "dernier tour", "mon meilleur tour", "meilleur tour", "mon rythme", "mon chrono", "quel chrono", "mon temps au tour", "ma moyenne"], subjects: ["rythme", "chrono", "chronos"], cues: ["mon", "quel", "combien"] },
    { id: "stopsDone", family: "pit", idioms: ["combien d arrets j ai fait", "combien d arrets j ai faits", "combien d arrets j ai deja fait", "combien d arrets j ai deja faits", "combien d arrets ai je fait", "combien d arrets ai je faits", "combien d arrets ai je deja fait", "combien d arrets on a fait", "combien d arrets on a faits", "combien d arrets on a deja fait", "combien de stops j ai fait", "combien de fois je me suis arrete", "combien de fois on s est arrete", "combien de fois je suis rentre", "combien de fois je suis passe aux stands", "mes arrets faits", "arrets deja faits", "arrets effectues"] },
    { id: "stops", family: "pit", idioms: ["combien d arrets", "nombre d arrets", "combien de stops", "combien de fois je m arrete", "combien d arret"] },
    { id: "pitWindow", family: "pit", idioms: ["quand est ce que je m arrete", "quand je m arrete", "quand m arreter", "quand dois je m arreter", "quand je dois m arreter", "quand je rentre", "quand rentrer", "jusqu a quand", "fenetre d arret", "quel tour je rentre", "quand est ce qu on rentre", "quand est ce que je rentre", "je dois m arreter quand", "je dois m arreter", "dois je m arreter", "quand faut il m arreter", "quand faut il rentrer", "je dois rentrer quand", "je rentre quand", "on rentre quand", "je m arrete quand", "on s arrete quand", "je box quand", "on box quand", "je rentre a quel tour", "on rentre a quel tour", "je m arrete a quel tour", "a quel tour je rentre", "a quel tour je m arrete", "c est quand mon arret", "c est quand l arret", "quand est mon arret", "mon arret c est quand"] },
    { id: "pit", family: "pit", idioms: ["si je rentre", "si je m arrete", "ou je ressors", "je ressors ou", "si je boxe", "je ressors", "si on rentre"] },
    { id: "fuel", family: "fuel", idioms: ["combien d essence", "il me reste combien", "tours d essence", "j ai assez", "assez pour finir", "ma conso", "je consomme combien", "ma consommation"], subjects: ["carburant", "essence", "fuel", "jus", "reservoir", "litres", "autonomie", "conso", "consommation", "gallons"], cues: ["combien", "reste", "niveau", "tenir", "assez", "quel", "quelle"] },
    { id: "tyreTemp", family: "tyres", idioms: ["temperature des pneus", "temperature pneus", "temperature de mes pneus", "pneus chauds", "pneus froids", "chauffe des pneus", "pneus en temperature", "mes pneus sont chauds"] },
    { id: "tyres", family: "tyres", idioms: ["mes pneus", "etat des pneus", "usure des pneus"], subjects: ["pneus", "pneu", "gommes", "gomme", "usure"], cues: ["etat", "combien", "tiennent", "comment", "ou", "quel"] },
    { id: "forecast", family: "weather", idioms: ["previsions", "prevision", "meteo a venir", "va t il pleuvoir", "il va pleuvoir", "la pluie arrive", "pluie prevue", "risque de pluie", "ca va pleuvoir"] },
    { id: "weather", family: "weather", idioms: ["quel temps fait il", "la meteo", "il pleut", "etat de la piste", "temperature de la piste", "temperature piste", "piste seche", "piste mouillee"], subjects: ["meteo", "pluie", "pleut", "ciel"], cues: ["quel", "quelle", "comment", "est ce"] },
    { id: "traffic", family: "traffic", idioms: ["quand je rattrape le trafic", "le trafic", "du trafic", "retardataires", "le paquet", "voitures lentes", "quand je rattrape les"], subjects: ["trafic", "retardataire", "retardataires"] },
    { id: "coachLess", family: "coach", idioms: ["coache moi moins", "moins de conseils", "laisse moi rouler", "laisse moi piloter", "moins de coaching"] },
    { id: "coachMore", family: "coach", idioms: ["coache moi plus", "plus de conseils", "coache moi davantage", "plus de coaching"] },
    { id: "spotterOff", family: "spotter", idioms: ["coupe le spotter", "spotter off", "plus de spotter", "arrete le spotter", "desactive le spotter"] },
    { id: "spotterOn", family: "spotter", idioms: ["remets le spotter", "spotter on", "active le spotter", "reactive le spotter", "rallume le spotter"] },
    { id: "spotterStart", family: "spotter", idioms: ["spotter seulement au depart", "spotter juste au depart", "spotter au depart seulement", "spotter pour le depart"] },
    { id: "thanks", family: "thanks", exact: ["merci", "merci beaucoup", "c est tout", "ok merci", "merci c est tout", "super merci", "parfait merci", "top merci", "c est bon merci", "merci bien", "nickel merci"] },
    { id: "damage", family: "damage", idioms: ["j ai des degats", "des degats", "bilan des degats", "quels degats", "etat de la voiture", "la voiture est abimee", "la voiture est touchee", "j ai casse quelque chose", "la voiture a des degats", "est ce que j ai des degats"] },
    { id: "lapsDone", family: "remaining", idioms: ["combien de tours j ai fait", "quel tour", "on est a quel tour", "je suis a quel tour", "c est quel tour", "on en est a quel tour", "combien de tours j ai faits", "combien de tours ai je fait", "combien de tours ai je faits", "tours faits", "tours boucles", "j en suis a combien de tours", "combien de tours on a fait", "combien de tours effectues"] },
    { id: "remaining", family: "remaining", idioms: ["combien de tours", "tours restants", "il reste combien", "temps restant", "combien de temps", "quand ca finit", "fin de course", "minutes restantes", "il reste combien de temps"] },
    { id: "battery", family: "battery", idioms: ["niveau de batterie", "ma batterie", "energie virtuelle", "mon energie"], subjects: ["batterie", "hybride", "energie", "deploiement"], cues: ["combien", "niveau", "quel", "reste"] },
    { id: "brakeBias", family: "brakes", idioms: ["repartition", "repartition de freinage", "repartition des freins", "repartiteur", "balance de frein", "brake bias"] },
    { id: "brakeTemp", family: "brakes", idioms: ["temperature des freins", "temperature de mes freins", "temperature freins", "temp des freins", "freins chauds", "freins froids", "mes freins sont chauds", "mes freins sont froids", "les freins chauffent", "chauffe des freins", "temperature des disques"] },
    { id: "brakeWear", family: "brakes", idioms: ["plaquettes", "mes plaquettes", "usure des freins", "usure des plaquettes", "etat des freins", "etat des plaquettes", "mes freins"] },
    { id: "rivalStops", family: "pit", idioms: ["arrets du leader", "arrets des rivaux", "relais du leader", "combien d arrets pour le leader", "combien d arrets il reste au leader", "quand s arrete le leader", "quand le leader rentre", "quand est ce que le leader s arrete", "le leader s est arrete", "arrets de la voiture devant", "arrets de la voiture derriere", "quand s arrete la voiture devant", "quand s arrete la voiture derriere", "combien d arrets pour la voiture devant", "combien d arrets pour la voiture derriere"] },
    { id: "tyreChange", family: "tyres", idioms: ["quels pneus changer", "quels pneus je change", "combien de pneus", "combien de pneus je change", "je change les pneus", "faut il changer les pneus", "changer les pneus", "pneus pluie ou slicks", "slicks ou pluie", "pluie ou slicks", "je mets des pneus pluie", "je passe en pneus pluie", "je passe en slicks", "je repasse en slicks"] },
    { id: "stayOut", family: "command", idioms: ["je reste dehors", "on reste dehors", "je reste en piste", "negatif je reste", "je ne rentre pas", "non je reste", "on ne rentre pas", "je rentre pas"] },
    { id: "watchCancel", family: "command", idioms: ["arrete l alerte", "arrete les alertes", "coupe l alerte", "enleve l alerte", "annule les alertes", "annule mes alertes", "oublie les alertes", "plus d alertes", "annule l alerte", "arrete de surveiller", "efface les alertes"] },
    { id: "ackBox", family: "command", exact: ["compris", "recu", "bien recu", "ok", "d accord", "ok je rentre", "je rentre", "box box", "box", "copie", "ca marche", "c est note"] },
    { id: "yes", family: "command", exact: ["oui", "ouais", "affirmatif", "oui oui", "oui merci", "volontiers", "ok", "okay", "d accord", "oui d accord", "ok d accord", "confirme", "je confirme", "oui je confirme", "confirmer", "confirmation", "c est bon", "oui c est bon", "vas y", "oui vas y", "ok vas y", "valide", "je valide", "oui valide", "c est ca", "oui c est ca", "exact", "exactement", "parfait", "oui parfait", "ca marche", "oui s il te plait", "oui stp", "yes"] },
    { id: "no", family: "command", exact: ["non", "negatif", "non merci", "pas besoin", "non non", "non annule", "annule", "annuler", "annule l ordre", "laisse tomber", "oublie", "oublie ca", "non laisse tomber", "surtout pas", "pas maintenant", "non c est faux", "c est faux", "non pas ca"] },
    { id: "radioBattle", family: "radio", idioms: ["on se bat", "je me bats", "je suis en bagarre", "mode bagarre", "laisse moi me battre", "je suis en duel"] },
    { id: "radioHome", family: "radio", idioms: ["on ramene la voiture", "je ramene la voiture", "ramener la voiture", "on assure", "on securise"] },
    { id: "radioEssential", family: "radio", idioms: ["juste l essentiel", "que l essentiel", "seulement l essentiel", "parle moins", "parle moi moins", "me parle moins", "parle un peu moins", "parle moi un peu moins", "moins d annonces", "moins de messages"] },
    { id: "radioQuiet", family: "radio", idioms: ["silence radio", "tais toi jusqu au tour", "silence jusqu au tour", "ne me parle plus", "laisse moi tranquille", "plus d annonces"] },
    { id: "radioNormal", family: "radio", idioms: ["tu peux reparler", "reprends les annonces", "parle moi a nouveau", "annonces normales", "fin de la bagarre", "c est fini la bagarre", "retour a la normale"] },
    { id: "lapPrefEvery", family: "lapPref", idioms: ["mon chrono a chaque tour", "mes chronos a chaque tour", "chrono a chaque tour", "chronos a chaque tour", "dis moi chaque chrono", "donne moi chaque tour", "tous mes chronos"] },
    { id: "lapPrefEvery", family: "lapPref", exact: ["chaque tour", "a chaque tour"] },
    { id: "lapPrefBest", family: "lapPref", idioms: ["seulement mes meilleurs tours", "que les meilleurs tours", "juste les meilleurs tours", "seulement mes records", "que mes meilleurs tours"] },
    { id: "lapPrefBest", family: "lapPref", exact: ["les meilleurs", "seulement les meilleurs"] },
    { id: "lapPrefNone", family: "lapPref", idioms: ["pas de chronos", "plus de chronos", "aucun chrono", "ne me dis plus mes chronos", "arrete les chronos", "sans chronos"] },
    { id: "lapPrefNone", family: "lapPref", exact: ["aucun"] },
    { id: "lapPrefAuto", family: "lapPref", idioms: ["chronos comme avant", "chronos comme d habitude", "chronos normaux"] },
    { id: "lapPrefAuto", family: "lapPref", exact: ["comme maintenant", "comme avant"] },
    { id: "coachMe", family: "coach", idioms: ["coach moi", "coache moi", "fais moi progresser", "aide moi a progresser", "donne moi un conseil de pilotage", "comment aller plus vite"] },
    { id: "whereLose", family: "coach", idioms: ["ou je perds", "ou est ce que je perds", "ou je perds du temps", "ou est ce que je perds du temps", "mon point faible", "quel virage je perds", "je perds ou", "je perds du temps ou", "ou je perds le plus", "ou est ce que je perds le plus", "je perds le plus ou"] },
    { id: "setupTrial", family: "coach", idioms: ["le reglage marche", "le nouveau reglage marche", "ca marche le reglage", "le reglage fonctionne", "c est mieux avec ce reglage", "c est mieux avec le nouveau reglage", "c est mieux avec ce setup", "le nouveau setup marche", "le setup marche", "on garde ce reglage", "on garde le reglage", "on garde ce setup", "on garde le setup", "le reglage est mieux", "ce reglage est mieux", "le nouveau reglage est mieux", "verdict du reglage", "il donne quoi le reglage", "ca donne quoi le reglage", "le reglage a change quoi"] },
    { id: "pressures", family: "pressure", idioms: ["pression des pneus", "pressions des pneus", "mes pressions", "les pressions", "pressions avant", "pressions arriere", "pression avant", "pression arriere", "quelles pressions"] },
    { id: "lapValid", family: "penalty", idioms: ["mon tour est valide", "mon tour est il valide", "mon tour est bon", "mon tour compte", "est ce que mon tour compte", "ce tour compte", "ce tour est valide", "il est annule mon tour", "mon tour est annule"] },
    { id: "lapValid", family: "penalty", exact: ["tour valide", "tour annule ou pas"] },
    { id: "trackLimits", family: "penalty", idioms: ["limites de piste", "limite de piste", "track limits", "combien de limites", "mes limites", "combien d avertissements", "mes avertissements", "combien de coupures", "mes coupures"] },
    { id: "topSpeed", family: "pace", idioms: ["vitesse max", "vitesse maxi", "vitesse maximum", "vitesse maximale", "vitesse de pointe", "vmax", "v max", "ma pointe"] },
    { id: "trackRecord", family: "pace", idioms: ["mon record", "record ici", "record du circuit", "record personnel", "record sur ce circuit", "mon meilleur temps ici", "mon meilleur tour ici", "meilleur temps sur ce circuit", "meilleur tour sur ce circuit"] },
    { id: "sectorsVs", family: "coach", idioms: ["ou je perds sur", "ou je perds contre", "ou je perds face", "ou est ce que je perds sur", "ou est ce que je perds face", "ou je gagne sur", "ou je gagne contre", "ou il est plus rapide", "ou je suis plus rapide", "mes secteurs face", "mes secteurs contre", "compare les secteurs", "compare mes secteurs", "secteurs face a", "secteurs contre"] },
    { id: "penaltyStatus", family: "penalty", idioms: ["ai je 1 penalite", "j ai 1 penalite", "est ce que j ai 1 penalite", "ai je purge", "j ai purge ma penalite", "j ai purge", "ma penalite", "quelle penalite", "penalite en cours", "il me reste 1 penalite", "des penalites"] },
    { id: "finishPosition", family: "position", idioms: ["ou je vais finir", "je vais finir ou", "position finale", "position a l arrivee", "ou je finis", "a quelle place je vais finir", "je finis combien", "je vais finir combien", "je termine combien", "je vais terminer combien", "combien je finis", "je finis combientieme", "je vais finir combientieme", "je termine combientieme", "ou je termine", "ou je vais terminer", "je vais terminer ou", "je finis a quelle place", "a quelle place je finis", "je vais finir a quelle place", "je termine a quelle place", "place finale", "place a l arrivee"] },
    { id: "canPush", family: "advice", idioms: ["je peux pousser", "est ce que je peux pousser", "on peut pousser", "je peux attaquer", "je peux y aller", "je peux accelerer", "je peux augmenter le rythme", "je peux hausser le rythme", "je peux mettre du rythme", "je pousse", "j attaque", "je peux attaquer maintenant", "faut il pousser", "je dois pousser"] },
    { id: "paceVerdict", family: "advice", idioms: ["mon rythme est bon", "mon rythme est correct", "mon rythme ca va", "comment est mon rythme", "c est bon mon rythme", "je roule bien", "je suis rapide", "je suis lent", "je suis assez rapide", "je suis dans le rythme", "j ai le rythme", "je vais vite", "je tourne bien", "rythme est bon"] },
    { id: "extendStint", family: "advice", idioms: ["allonger le relais", "2 tours de plus", "1 ou 2 tours de plus", "allonger de 1 tour", "allonger de 2 tours", "prolonger de 1 tour", "prolonger de 2 tours", "allonger mon relais", "prolonger le relais", "prolonger mon relais", "etirer le relais", "je peux allonger", "rester plus longtemps dehors", "rester dehors plus longtemps", "je peux rester dehors", "faire 1 tour de plus", "1 tour de plus", "jusqu ou je peux aller", "tenir plus longtemps", "repousser l arret", "retarder l arret", "combien de tours je peux faire", "combien de tours je peux encore faire", "combien de tours je peux tenir", "combien de tours je peux rouler", "combien de tours on peut faire", "combien de tours puis je faire", "combien de tours je tiens", "je peux faire combien de tours", "je peux faire encore combien de tours", "je peux tenir combien de tours", "je tiens combien de tours", "combien de tours avec ce qu il me reste", "combien de tours avec ce qui me reste", "combien de tours avec ce qu il reste", "combien de tours avec ce que j ai", "combien de tours d autonomie"] },
    { id: "adviseTc", family: "advice", idioms: ["je mets quoi en tc", "quel tc", "quel tc je mets", "tu proposes quoi en tc", "je monte le tc", "je baisse le tc", "je dois monter le tc", "je dois baisser le tc", "faut il monter le tc", "faut il baisser le tc", "combien de tc", "le tc est bon", "mon tc est bon", "reglage du tc", "conseil tc", "conseil de tc", "je change le tc", "plus de tc", "moins de tc", "je touche au tc", "anti patinage"] },
    { id: "adviseAbs", family: "advice", idioms: ["je mets quoi en abs", "quel abs", "quel abs je mets", "tu proposes quoi en abs", "je monte l abs", "je baisse l abs", "je dois monter l abs", "je dois baisser l abs", "faut il monter l abs", "faut il baisser l abs", "combien d abs", "l abs est bon", "mon abs est bon", "reglage de l abs", "conseil abs", "conseil d abs", "je change l abs", "plus d abs", "moins d abs", "je touche a l abs"] },
    { id: "adviseBias", family: "advice", idioms: ["je mets quoi en repartition", "quelle repartition je mets", "quelle repartition tu conseilles", "tu proposes quoi en repartition", "je recule la repartition", "j avance la repartition", "je dois reculer la repartition", "je dois avancer la repartition", "ma repartition est bonne", "la repartition est bonne", "conseil repartition", "conseil de repartition", "je change la repartition", "je touche a la repartition", "je mets plus de frein a l avant", "je mets plus de frein a l arriere", "quel brake bias je mets"] },
    { id: "adviseMap", family: "advice", idioms: ["quelle map", "quelle map je mets", "je mets quelle map", "tu proposes quoi en map", "quelle cartographie", "quelle carto", "quelle map moteur", "je change de map", "je passe sur quelle map", "conseil map", "conseil de map", "je mets la map", "map plus econome", "map la plus puissante"] },
    { id: "adviseWheel", family: "advice", idioms: ["je regle quoi au volant", "je change quoi au volant", "quoi regler au volant", "je mets quoi au volant", "reglages du volant", "reglage volant", "je touche a quoi au volant", "je dois changer quoi au volant", "en electronique", "l electronique", "mes reglages electroniques", "je regle quoi en electronique"] },
    { id: "whyLock", family: "advice", idioms: ["pourquoi je bloque", "je bloque", "je bloque les roues", "je bloque l avant", "je bloque l arriere", "pourquoi je bloque les roues", "je bloque trop", "mes blocages", "les blocages", "ca bloque", "les roues bloquent", "pourquoi ca bloque", "je bloque au freinage", "je bloque en entree"] },
    { id: "canOvertake", family: "advice", idioms: ["je peux le passer", "je peux le depasser", "je peux depasser", "est ce que je peux le doubler", "je peux le doubler", "je peux doubler", "je vais le passer", "je vais le depasser", "je peux l avoir", "je peux le prendre", "le depassement", "je l attaque", "il est prenable", "je le double"] },
    { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "1 undercut", "1 overcut", "l undercut", "l overcut", "rentrer avant lui", "m arreter avant lui", "s arreter avant lui", "rester dehors apres lui", "rester dehors plus longtemps que lui", "l undercut marche", "l undercut passe"] },
    { id: "gearing", family: "advice", idioms: ["mes rapports", "rapports trop longs", "rapports trop courts", "ma boite est trop longue", "ma boite est trop courte", "boite trop longue", "boite trop courte", "je tape le rupteur", "le rupteur", "rupteur", "etagement", "l etagement", "ma boite", "mes vitesses sont trop longues", "mes vitesses sont trop courtes", "la boite est bien etagee", "boite de vitesses", "ma boite de vitesses"] },
    { id: "repeat", family: "command", exact: ["repete", "tu peux repeter", "redis", "quoi", "pardon", "repete s il te plait", "redis moi ca", "redis ca", "t as dit quoi", "tu as dit quoi", "qu est ce que tu as dit", "qu est ce que t as dit"] },
    { id: "mute", family: "command", exact: ["silence", "tais toi", "coupe les annonces", "mute", "chut", "coupe la radio", "coupe le son"] },
    { id: "rateUseful", family: "rate", exact: ["utile", "c est utile", "tres utile", "bonne info"] },
    { id: "rateUseless", family: "rate", exact: ["inutile", "pas utile", "ca sert a rien", "sans interet"] },
    { id: "rateLate", family: "rate", exact: ["trop tard", "c est trop tard", "en retard"] },
    { id: "rateWrong", family: "rate", exact: ["faux", "c est faux", "c est pas vrai", "erreur"] },
  ],
  en: [
    { id: "status", family: "status", idioms: ["where am i", "give me a summary", "summary", "status", "situation report"] },
    { id: "ahead", family: "gap", idioms: ["who is ahead", "who s ahead", "who is in front", "car ahead", "driver ahead", "in front of me", "who is directly ahead", "who s that ahead", "who s in front", "what car is ahead", "who s the car ahead"] },
    { id: "behind", family: "gap", idioms: ["who is behind", "who s behind", "car behind", "driver behind", "behind me", "who is chasing", "who is following", "who s that behind", "what car is behind", "who s the car behind"] },
    { id: "gap", family: "gap", idioms: ["what s the gap", "how far ahead", "how far behind", "my lead", "how much of a lead", "what is the gap", "the gap", "my gaps", "my gap"], subjects: ["gap", "gaps", "interval"], cues: ["how", "what", "ahead", "behind", "to"] },
    { id: "closing", family: "rival", idioms: ["am i catching", "catching him", "is he catching", "am i closing", "closing in", "pulling away", "is he pulling away", "am i gaining", "gaining on"] },
    { id: "rival", family: "rival", idioms: ["my rival", "the battle", "who am i racing", "my opponent", "the fight"] },
    { id: "position", family: "position", idioms: ["what position", "are we leading", "am i leading", "are we first", "am i first", "are we in the lead", "my position", "what place", "where am i in the standings", "am i in"], subjects: ["position", "place", "standings"], cues: ["what", "my", "which"] },
    { id: "classLeader", family: "position", idioms: ["who is leading", "who s leading", "who is first", "the leader", "leader in", "first in", "who is winning"] },
    { id: "sessionBest", family: "pace", idioms: ["best lap of the session", "session best", "fastest lap", "who is fastest", "fastest car", "best time of the session"] },
    { id: "pace", family: "pace", idioms: ["my last lap", "last lap", "my best lap", "best lap", "my pace", "my lap time", "lap time", "my average"], subjects: ["pace", "laptime"], cues: ["my", "what", "how"] },
    { id: "stopsDone", family: "pit", idioms: ["how many stops have i made", "how many stops have i done", "how many stops have we made", "how many stops have we done", "how many stops did i make", "how many stops did i do", "how many stops did we make", "how many pit stops have i made", "how many pit stops have i done", "how many pit stops have we made", "how many pit stops did i make", "how many times have i pitted", "how many times have we pitted", "how many times did i pit", "stops done so far", "stops made so far", "stops so far"] },
    { id: "stops", family: "pit", idioms: ["how many stops", "number of stops", "how many pit stops", "how many times do i pit"] },
    { id: "pitWindow", family: "pit", idioms: ["when do i pit", "when should i pit", "when do i box", "when should i box", "pit window", "until when", "which lap do i pit", "when do we pit", "when must i pit", "when do i come in", "when do we come in", "when should i come in", "when am i coming in", "when am i pitting", "when are we pitting", "when are we boxing", "when do we box", "what lap do i pit", "what lap do we pit", "what lap am i pitting", "which lap do we pit", "when is my stop", "when s my stop"] },
    { id: "pit", family: "pit", idioms: ["if i pit", "if i box", "where do i come out", "where will i rejoin", "if we pit", "pit now"] },
    { id: "fuel", family: "fuel", idioms: ["how much fuel", "fuel left", "laps of fuel", "enough fuel", "enough to finish", "my consumption", "fuel usage", "fuel per lap"], subjects: ["fuel", "petrol", "gas", "range", "consumption", "litres", "liters", "tank", "gallons", "gallon"], cues: ["how", "much", "left", "enough", "what"] },
    { id: "tyreTemp", family: "tyres", idioms: ["tyre temperature", "tire temperature", "tyre temps", "tire temps", "are my tyres warm", "are my tires warm", "tyres cold", "tires cold", "tyres hot", "tires hot"] },
    { id: "tyres", family: "tyres", idioms: ["my tyres", "my tires", "tyre wear", "tire wear", "tyre status", "tire status"], subjects: ["tyres", "tires", "tyre", "tire", "wear", "rubber"], cues: ["how", "what", "state", "status", "left"] },
    { id: "forecast", family: "weather", idioms: ["forecast", "weather forecast", "is it going to rain", "will it rain", "rain coming", "rain expected", "chance of rain"] },
    { id: "weather", family: "weather", idioms: ["what s the weather", "the weather", "is it raining", "track temperature", "track temp", "track conditions"], subjects: ["weather", "rain", "raining"], cues: ["what", "how", "is"] },
    { id: "traffic", family: "traffic", idioms: ["when do i hit traffic", "the traffic", "any traffic", "backmarkers", "slower cars", "when do i catch the"], subjects: ["traffic", "backmarker", "backmarkers"] },
    { id: "coachLess", family: "coach", idioms: ["coach me less", "fewer tips", "let me drive", "less coaching", "fewer coaching tips"] },
    { id: "coachMore", family: "coach", idioms: ["coach me more", "more tips", "more coaching"] },
    { id: "spotterOff", family: "spotter", idioms: ["spotter off", "turn off the spotter", "no more spotter", "stop the spotter", "disable the spotter"] },
    { id: "spotterOn", family: "spotter", idioms: ["spotter on", "turn on the spotter", "spotter back on", "enable the spotter"] },
    { id: "spotterStart", family: "spotter", idioms: ["spotter only at the start", "spotter just for the start", "spotter for the start only"] },
    { id: "thanks", family: "thanks", exact: ["thanks", "thank you", "thanks a lot", "that s all", "ok thanks", "cheers", "great thanks", "perfect thanks", "thanks mate", "that s it thanks"] },
    { id: "damage", family: "damage", idioms: ["any damage", "do i have damage", "do i have any damage", "damage report", "is the car damaged", "car damage", "how bad is the damage", "what s the damage"] },
    { id: "lapsDone", family: "remaining", idioms: ["how many laps have i done", "what lap is it", "what lap are we on", "what lap am i on", "which lap", "lap are we on", "how many laps did i do", "how many laps have i completed", "laps done", "laps completed", "how many laps so far", "laps so far"] },
    { id: "remaining", family: "remaining", idioms: ["how many laps", "laps left", "laps remaining", "time left", "time remaining", "how long left", "how much time"] },
    { id: "battery", family: "battery", idioms: ["battery level", "my battery", "virtual energy", "my energy"], subjects: ["battery", "hybrid", "energy", "deployment"], cues: ["how", "what", "level", "left"] },
    { id: "brakeBias", family: "brakes", idioms: ["brake bias", "brake balance", "bias"] },
    { id: "brakeTemp", family: "brakes", idioms: ["brake temperature", "brake temperatures", "brake temps", "brake temp", "brakes hot", "brakes cold", "are my brakes hot", "are my brakes cold", "brakes overheating", "disc temperature", "temperature of my brakes", "temperature of the brakes", "my brake temps", "my brake temperature"] },
    { id: "brakeWear", family: "brakes", idioms: ["brake pads", "my pads", "pads", "brake wear", "pad wear", "my brakes"] },
    { id: "rivalStops", family: "pit", idioms: ["leader stops", "rival stops", "leader stint", "how many stops for the leader", "how many stops has the leader", "when does the leader pit", "when will the leader pit", "when does the leader stop", "has the leader pitted", "stops of the car ahead", "stops of the car behind", "when does the car ahead pit", "when does the car behind pit"] },
    { id: "tyreChange", family: "tyres", idioms: ["which tyres to change", "which tires to change", "how many tyres", "how many tires", "change tyres", "change tires", "change the tyres", "change the tires", "wets or slicks", "slicks or wets", "do i need new tyres", "do i need new tires", "switch to wets", "switch to slicks"] },
    { id: "stayOut", family: "command", idioms: ["i m staying out", "i am staying out", "staying out", "stay out", "negative staying out", "not pitting", "i m not pitting"] },
    { id: "watchCancel", family: "command", idioms: ["stop the alert", "cancel the alert", "cancel the alerts", "cancel alerts", "cancel my alerts", "clear alerts", "stop watching", "forget the alerts"] },
    { id: "ackBox", family: "command", exact: ["copy", "copy that", "understood", "roger", "ok", "okay", "boxing", "box box", "box", "got it", "pitting this lap"] },
    { id: "yes", family: "command", exact: ["yes", "yeah", "yep", "affirmative", "yes please", "sure", "ok", "okay", "confirm", "confirmed", "i confirm", "yes confirm", "go ahead", "yes go ahead", "do it", "yes do it", "correct", "that s right", "that s correct", "copy", "copy that", "roger", "sounds good", "perfect", "please do"] },
    { id: "no", family: "command", exact: ["no", "nope", "negative", "no thanks", "cancel", "cancel it", "no cancel", "cancel that", "forget it", "forget that", "never mind", "don t", "don t do it", "not now", "wrong"] },
    { id: "radioBattle", family: "radio", idioms: ["we re fighting", "we are fighting", "i m in a battle", "i am in a battle", "battle mode", "let me race"] },
    { id: "radioHome", family: "radio", idioms: ["bring it home", "bring the car home", "bringing it home", "just bring it home"] },
    { id: "radioEssential", family: "radio", idioms: ["just the essentials", "essentials only", "only the essentials", "talk less", "talk to me less", "speak less", "talk a bit less", "less talking", "fewer calls"] },
    { id: "radioQuiet", family: "radio", idioms: ["radio silence", "quiet until lap", "be quiet until", "stop talking", "leave me alone", "no more calls"] },
    { id: "radioNormal", family: "radio", idioms: ["you can talk again", "resume calls", "talk to me again", "back to normal", "normal calls", "battle is over"] },
    { id: "lapPrefEvery", family: "lapPref", idioms: ["lap times every lap", "every lap time", "tell me every lap", "each lap time", "all my lap times", "all lap times", "all the lap times"] },
    { id: "lapPrefEvery", family: "lapPref", exact: ["every lap", "each lap"] },
    { id: "lapPrefBest", family: "lapPref", idioms: ["only my best laps", "just my best laps", "only best laps", "only personal bests", "only my personal best", "only my personal bests", "just my personal best", "just my personal bests", "just personal bests"] },
    { id: "lapPrefBest", family: "lapPref", exact: ["best laps", "only the best", "just the best"] },
    { id: "lapPrefNone", family: "lapPref", idioms: ["no lap times", "stop the lap times", "no more lap times", "don t tell me lap times"] },
    { id: "lapPrefNone", family: "lapPref", exact: ["none"] },
    { id: "lapPrefAuto", family: "lapPref", idioms: ["lap times as before", "lap times as usual", "normal lap times"] },
    { id: "lapPrefAuto", family: "lapPref", exact: ["as before", "as usual", "like now"] },
    { id: "coachMe", family: "coach", idioms: ["coach me", "help me improve", "make me faster", "give me driving advice", "driving tip", "how to go faster"] },
    { id: "whereLose", family: "coach", idioms: ["where am i losing", "where do i lose", "where am i losing time", "where do i lose time", "my weak spot", "which corner am i losing", "where do i lose the most", "where am i losing the most"] },
    { id: "setupTrial", family: "coach", idioms: ["is the new setup better", "is the setup better", "is this setup better", "does the setup work", "does the new setup work", "is the new setup working", "is the setup working", "do we keep this setup", "do we keep the setup", "should we keep this setup", "keep this setup", "setup verdict", "how is the new setup", "what did the setup change"] },
    { id: "pressures", family: "pressure", idioms: ["tyre pressures", "tire pressures", "my pressures", "front pressures", "rear pressures", "the pressures", "what are my pressures"] },
    { id: "lapValid", family: "penalty", idioms: ["is my lap valid", "is this lap valid", "is the lap valid", "does this lap count", "does my lap count", "is my lap good", "is my lap deleted", "was my lap deleted", "is my lap cancelled", "is my lap invalid"] },
    { id: "lapValid", family: "penalty", exact: ["lap valid"] },
    { id: "trackLimits", family: "penalty", idioms: ["track limits", "track limit", "how many warnings", "my warnings", "how many cuts"] },
    { id: "topSpeed", family: "pace", idioms: ["top speed", "max speed", "maximum speed", "vmax", "fastest speed", "speed trap"] },
    { id: "trackRecord", family: "pace", idioms: ["my record", "record here", "track record", "personal best here", "my best here", "my best time here", "my best lap here", "my best lap at this track", "all time best"] },
    { id: "sectorsVs", family: "coach", idioms: ["where do i lose to", "where am i losing to", "where do i lose against", "where am i losing against", "where do i gain on", "where am i gaining on", "where am i faster than", "where is he faster", "where are they faster", "my sectors against", "my sectors versus", "compare sectors", "compare my sectors", "sectors against", "sectors versus"] },
    { id: "penaltyStatus", family: "penalty", idioms: ["do i have a penalty", "have i got a penalty", "have i served", "did i serve", "my penalty", "what penalty", "any penalty", "penalty status"] },
    { id: "finishPosition", family: "position", idioms: ["where will i finish", "expected finish", "finishing position", "predicted finish", "where am i going to finish", "where do i finish", "where will i end up", "what position will i finish", "what position do i finish", "what place will i finish", "what place do i finish"] },
    { id: "canPush", family: "advice", idioms: ["can i push", "should i push", "can i attack", "can i go for it", "is it ok to push", "can i push now", "can i up the pace", "can i go faster", "ok to push", "do i push", "can we push"] },
    { id: "paceVerdict", family: "advice", idioms: ["is my pace good", "how is my pace", "how s my pace", "is my pace ok", "am i quick", "am i fast", "am i fast enough", "am i slow", "am i on the pace", "am i going well", "how am i doing on pace", "my pace good"] },
    { id: "extendStint", family: "advice", idioms: ["extend the stint", "2 more laps", "1 extra lap", "2 extra laps", "extend by 1 lap", "extend by 2 laps", "extend my stint", "lengthen the stint", "stay out longer", "can i stay out", "how long can i stay out", "go longer", "one more lap", "1 more lap", "push the stop back", "delay the stop", "how far can i go", "how long can i go", "should i stay out", "how many laps can i do", "how many laps can i go", "how many laps can i make", "how many laps can i run", "how many laps can we do", "how many more laps can i do", "how many more laps can i go", "how many laps with what i have left", "how many laps with what s left"] },
    { id: "adviseTc", family: "advice", idioms: ["what tc", "which tc", "what tc should i run", "more tc", "less tc", "should i raise the tc", "should i lower the tc", "should i change the tc", "tc setting", "tc advice", "is my tc ok", "is the tc right", "traction control setting", "up the tc", "drop the tc", "turn the tc up", "turn the tc down"] },
    { id: "adviseAbs", family: "advice", idioms: ["what abs", "which abs", "what abs should i run", "more abs", "less abs", "should i raise the abs", "should i lower the abs", "should i change the abs", "abs setting", "abs advice", "is my abs ok", "is the abs right", "up the abs", "drop the abs", "turn the abs up", "turn the abs down"] },
    { id: "adviseBias", family: "advice", idioms: ["what brake bias", "which brake bias", "what bias should i run", "should i move the bias", "move the bias forward", "move the bias back", "bias forward", "bias rearward", "is my bias ok", "is my brake bias ok", "is the brake bias right", "brake bias advice", "what bias"] },
    { id: "adviseMap", family: "advice", idioms: ["which map", "what map", "what engine map", "which engine map", "map advice", "should i change map", "what map should i run", "engine mode", "which engine mode", "fuel saving map", "full power map"] },
    { id: "adviseWheel", family: "advice", idioms: ["what should i change on the wheel", "what do i change on the wheel", "wheel settings", "what should i adjust", "what do i adjust", "electronics settings", "my electronics", "what should i change in the electronics"] },
    { id: "whyLock", family: "advice", idioms: ["why am i locking", "why do i lock", "i m locking", "i keep locking", "locking up", "lock up", "lockups", "lock ups", "my lockups", "front locking", "rear locking", "why are the wheels locking", "why do i lock up"] },
    { id: "canOvertake", family: "advice", idioms: ["can i pass him", "can i overtake", "can i get past", "can i pass", "can i take him", "will i catch him", "overtake", "can i get him", "is the pass on", "can i get by"] },
    { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "the undercut", "the overcut", "pit before him", "stop before him", "stay out longer than him", "does the undercut work", "will the undercut work"] },
    { id: "gearing", family: "advice", idioms: ["gears too long", "gears too short", "gearing too long", "gearing too short", "my gearing", "the gearing", "hitting the limiter", "on the limiter", "rev limiter", "gear ratios", "my gears", "is my gearing ok", "gearbox too long", "gearbox too short"] },
    { id: "repeat", family: "command", exact: ["repeat", "say again", "what", "again", "come again", "pardon", "repeat that", "can you repeat", "can you repeat that", "say that again", "what did you say"] },
    { id: "mute", family: "command", exact: ["mute", "quiet", "shut up", "silence"] },
    { id: "rateUseful", family: "rate", exact: ["useful", "that was useful", "good call", "helpful"] },
    { id: "rateUseless", family: "rate", exact: ["useless", "not useful", "pointless"] },
    { id: "rateLate", family: "rate", exact: ["too late", "that was late", "late call"] },
    { id: "rateWrong", family: "rate", exact: ["wrong", "that s wrong", "that was wrong", "incorrect"] },
  ],
  es: [
    { id: "status", family: "status", idioms: ["donde estoy", "resumen", "situacion"] },
    { id: "ahead", family: "gap", idioms: ["quien va delante", "quien esta delante", "coche de delante", "piloto de delante", "delante de mi", "quien es el de delante"] },
    { id: "behind", family: "gap", idioms: ["quien va detras", "quien esta detras", "coche de detras", "piloto de detras", "detras de mi", "quien me sigue", "quien es el de detras"] },
    { id: "gap", family: "gap", idioms: ["que diferencia", "cuanta ventaja", "mi ventaja", "cuanto retraso", "la diferencia", "mis diferencias"], subjects: ["diferencia", "distancia", "gap"], cues: ["cuanto", "cual", "delante", "detras", "con"] },
    { id: "closing", family: "rival", idioms: ["le estoy alcanzando", "me estoy acercando", "me alcanza", "se escapa", "se acerca", "le alcanzo", "estoy recortando"] },
    { id: "rival", family: "rival", idioms: ["mi rival", "la batalla", "mi adversario", "el duelo", "con quien peleo"] },
    { id: "position", family: "position", idioms: ["que posicion", "vamos primeros", "voy primero", "vamos en cabeza", "mi posicion", "en que posicion voy", "que puesto"], subjects: ["posicion", "puesto", "clasificacion"], cues: ["que", "cual", "mi"] },
    { id: "classLeader", family: "position", idioms: ["quien lidera", "quien va primero", "quien gana", "el lider", "primero en", "lider en"] },
    { id: "sessionBest", family: "pace", idioms: ["mejor vuelta de la sesion", "mejor tiempo de la sesion", "vuelta rapida", "quien es el mas rapido", "record de la sesion"] },
    { id: "pace", family: "pace", idioms: ["mi ultima vuelta", "ultima vuelta", "mi mejor vuelta", "mejor vuelta", "mi ritmo", "mi tiempo por vuelta", "mi media"], subjects: ["ritmo", "crono"], cues: ["mi", "que", "cual"] },
    { id: "stopsDone", family: "pit", idioms: ["cuantas paradas he hecho", "cuantas paradas hemos hecho", "cuantas paradas llevo", "cuantas paradas llevamos", "cuantas paradas hice", "cuantas veces he parado", "cuantas veces hemos parado", "cuantas veces he entrado a boxes", "paradas hechas", "paradas realizadas"] },
    { id: "stops", family: "pit", idioms: ["cuantas paradas", "numero de paradas", "cuantas veces paro"] },
    { id: "pitWindow", family: "pit", idioms: ["cuando paro", "cuando debo parar", "cuando entro", "ventana de parada", "hasta cuando", "en que vuelta paro", "cuando entramos", "entro cuando", "paro cuando", "cuando me paro", "cuando tengo que parar", "cuando tengo que entrar", "en que vuelta entro"] },
    { id: "pit", family: "pit", idioms: ["si entro", "si paro", "donde salgo", "si entramos", "entrar a boxes"] },
    { id: "fuel", family: "fuel", idioms: ["cuanto combustible", "cuanta gasolina", "vueltas de combustible", "me llega", "suficiente para terminar", "mi consumo"], subjects: ["combustible", "gasolina", "autonomia", "consumo", "litros", "deposito", "galones", "galoes"], cues: ["cuanto", "cuanta", "queda", "suficiente", "cual"] },
    { id: "tyreTemp", family: "tyres", idioms: ["temperatura de los neumaticos", "temperatura neumaticos", "neumaticos frios", "neumaticos calientes"] },
    { id: "tyres", family: "tyres", idioms: ["mis neumaticos", "estado de los neumaticos", "desgaste de los neumaticos"], subjects: ["neumaticos", "neumatico", "gomas", "desgaste"], cues: ["como", "cuanto", "estado", "que"] },
    { id: "forecast", family: "weather", idioms: ["pronostico", "prevision", "va a llover", "lloverá", "llovera", "viene lluvia", "probabilidad de lluvia"] },
    { id: "weather", family: "weather", idioms: ["que tiempo hace", "el clima", "esta lloviendo", "temperatura de la pista", "estado de la pista"], subjects: ["clima", "lluvia", "llueve"], cues: ["que", "como", "esta"] },
    { id: "traffic", family: "traffic", idioms: ["cuando llego al trafico", "el trafico", "hay trafico", "doblados", "coches lentos"], subjects: ["trafico", "doblados"] },
    { id: "coachLess", family: "coach", idioms: ["menos consejos", "dejame conducir", "menos coaching", "entrename menos"] },
    { id: "coachMore", family: "coach", idioms: ["mas consejos", "mas coaching", "entrename mas"] },
    { id: "spotterOff", family: "spotter", idioms: ["apaga el spotter", "spotter off", "sin spotter", "desactiva el spotter"] },
    { id: "spotterOn", family: "spotter", idioms: ["enciende el spotter", "spotter on", "activa el spotter", "vuelve el spotter"] },
    { id: "spotterStart", family: "spotter", idioms: ["spotter solo en la salida", "spotter solo para la salida"] },
    { id: "thanks", family: "thanks", exact: ["gracias", "muchas gracias", "eso es todo", "vale gracias", "ok gracias", "perfecto gracias"] },
    { id: "damage", family: "damage", idioms: ["tengo danos", "hay danos", "danos del coche", "estado del coche", "el coche esta danado", "parte de danos"] },
    { id: "lapsDone", family: "remaining", idioms: ["cuantas vueltas llevo", "en que vuelta estamos", "en que vuelta voy", "que vuelta es", "cuantas vueltas he dado", "cuantas vueltas he hecho", "vueltas dadas", "vueltas completadas"] },
    { id: "remaining", family: "remaining", idioms: ["cuantas vueltas", "vueltas restantes", "cuanto queda", "tiempo restante", "cuanto tiempo"] },
    { id: "battery", family: "battery", idioms: ["nivel de bateria", "mi bateria", "energia virtual", "mi energia"], subjects: ["bateria", "hibrido", "energia"], cues: ["cuanto", "cuanta", "nivel", "queda"] },
    { id: "brakeBias", family: "brakes", idioms: ["reparto de frenada", "reparto de frenos", "balance de frenos", "reparto"] },
    { id: "brakeTemp", family: "brakes", idioms: ["temperatura de frenos", "temperatura de los frenos", "frenos calientes", "frenos frios", "temperatura de discos", "temperatura de mis frenos"] },
    { id: "brakeWear", family: "brakes", idioms: ["pastillas", "mis pastillas", "desgaste de frenos", "desgaste de pastillas", "mis frenos"] },
    { id: "rivalStops", family: "pit", idioms: ["paradas del lider", "paradas de los rivales", "cuantas paradas le quedan al lider", "cuando para el lider", "cuando entra el lider", "ha parado el lider", "paradas del coche de delante", "paradas del coche de detras", "cuando para el coche de delante", "cuando para el coche de detras"] },
    { id: "tyreChange", family: "tyres", idioms: ["que neumaticos cambio", "que neumaticos cambiar", "cuantos neumaticos", "cambiar neumaticos", "cambio los neumaticos", "lluvia o slicks", "slicks o lluvia", "paso a lluvia", "paso a slicks"] },
    { id: "stayOut", family: "command", idioms: ["me quedo fuera", "nos quedamos fuera", "sigo en pista", "no entro", "negativo me quedo"] },
    { id: "watchCancel", family: "command", idioms: ["cancela las alertas", "cancela mis alertas", "borra las alertas", "olvida las alertas"] },
    { id: "ackBox", family: "command", exact: ["entendido", "recibido", "ok", "vale", "de acuerdo", "entro", "box box", "box", "copiado"] },
    { id: "yes", family: "command", exact: ["si", "claro", "afirmativo", "si gracias", "vale", "ok", "de acuerdo", "confirmo", "si confirmo", "confirmado", "adelante", "si adelante", "hazlo", "correcto", "perfecto", "si por favor", "dale"] },
    { id: "no", family: "command", exact: ["no", "negativo", "no gracias", "cancela", "cancelalo", "no cancela", "olvidalo", "dejalo", "ahora no", "mejor no"] },
    { id: "radioBattle", family: "radio", idioms: ["estoy peleando", "estamos peleando", "modo batalla", "estoy en una pelea", "dejame pelear"] },
    { id: "radioHome", family: "radio", idioms: ["llevamos el coche a casa", "llevar el coche a casa", "asegurar el coche", "aseguramos"] },
    { id: "radioEssential", family: "radio", idioms: ["solo lo esencial", "lo esencial", "habla menos", "hablame menos", "habla 1 poco menos", "menos mensajes"] },
    { id: "radioQuiet", family: "radio", idioms: ["silencio de radio", "silencio hasta la vuelta", "callate hasta la vuelta", "no me hables", "dejame tranquilo"] },
    { id: "radioNormal", family: "radio", idioms: ["puedes volver a hablar", "ya puedes hablar", "puedes hablar de nuevo", "puedes hablar otra vez", "vuelve a hablar", "mensajes normales", "vuelta a la normalidad", "se acabo la pelea"] },
    { id: "lapPrefEvery", family: "lapPref", idioms: ["tiempos en cada vuelta", "dime cada tiempo", "todos mis tiempos"] },
    { id: "lapPrefEvery", family: "lapPref", exact: ["cada vuelta", "en cada vuelta"] },
    { id: "lapPrefBest", family: "lapPref", idioms: ["solo mis mejores vueltas", "solo las mejores vueltas", "solo mis records"] },
    { id: "lapPrefBest", family: "lapPref", exact: ["las mejores", "solo las mejores"] },
    { id: "lapPrefNone", family: "lapPref", idioms: ["sin tiempos", "no mas tiempos", "ningun tiempo"] },
    { id: "lapPrefNone", family: "lapPref", exact: ["ninguno"] },
    { id: "lapPrefAuto", family: "lapPref", idioms: ["tiempos como antes", "tiempos normales"] },
    { id: "lapPrefAuto", family: "lapPref", exact: ["como antes", "como ahora"] },
    { id: "coachMe", family: "coach", idioms: ["entrename", "ayudame a mejorar", "hazme mas rapido", "dame un consejo de pilotaje", "como ir mas rapido"] },
    { id: "whereLose", family: "coach", idioms: ["donde pierdo", "donde pierdo tiempo", "donde estoy perdiendo", "mi punto debil", "en que curva pierdo", "donde pierdo mas"] },
    { id: "setupTrial", family: "coach", idioms: ["el reglaje funciona", "el nuevo reglaje funciona", "es mejor el nuevo reglaje", "es mejor este reglaje", "nos quedamos con este reglaje", "el setup funciona", "es mejor el nuevo setup", "nos quedamos con este setup", "que tal el nuevo reglaje"] },
    { id: "pressures", family: "pressure", idioms: ["presion de los neumaticos", "presiones de los neumaticos", "mis presiones", "las presiones", "presiones delanteras", "presiones traseras"] },
    { id: "lapValid", family: "penalty", idioms: ["mi vuelta es valida", "es valida mi vuelta", "es valida la vuelta", "esta vuelta es valida", "esta vuelta cuenta", "cuenta esta vuelta", "cuenta mi vuelta", "mi vuelta esta anulada"] },
    { id: "lapValid", family: "penalty", exact: ["vuelta valida", "vuelta anulada"] },
    { id: "trackLimits", family: "penalty", idioms: ["limites de pista", "limite de pista", "track limits", "cuantos avisos", "cuantas advertencias", "mis avisos"] },
    { id: "topSpeed", family: "pace", idioms: ["velocidad maxima", "velocidad punta", "vmax", "mi punta"] },
    { id: "trackRecord", family: "pace", idioms: ["mi record", "record aqui", "record del circuito", "record personal", "mi mejor tiempo aqui", "mi mejor vuelta aqui", "mejor vuelta en este circuito", "mejor tiempo en este circuito"] },
    { id: "sectorsVs", family: "coach", idioms: ["donde pierdo con", "donde pierdo contra", "donde pierdo frente", "donde gano a", "donde gano contra", "donde es mas rapido", "donde soy mas rapido", "mis sectores contra", "mis sectores frente", "compara los sectores", "compara mis sectores", "sectores contra"] },
    { id: "penaltyStatus", family: "penalty", idioms: ["tengo 1 penalizacion", "tengo penalizacion", "he cumplido", "cumpli la penalizacion", "mi penalizacion", "que penalizacion"] },
    { id: "finishPosition", family: "position", idioms: ["donde voy a terminar", "posicion final", "donde termino", "en que posicion termino", "donde acabo", "donde voy a acabar", "en que puesto termino", "en que puesto voy a terminar", "en que puesto acabo", "en que puesto voy a acabar", "en que posicion voy a terminar"] },
    { id: "canPush", family: "advice", idioms: ["puedo apretar", "puedo atacar", "puedo empujar", "puedo ir mas rapido", "puedo subir el ritmo", "debo apretar", "aprieto ya", "ataco ya"] },
    { id: "paceVerdict", family: "advice", idioms: ["mi ritmo es bueno", "como va mi ritmo", "que tal mi ritmo", "voy rapido", "soy rapido", "voy lento", "estoy en ritmo", "tengo buen ritmo", "mi ritmo esta bien"] },
    { id: "extendStint", family: "advice", idioms: ["alargar el stint", "2 vueltas mas", "alargar 1 vuelta", "alargar 2 vueltas", "alargar el relevo", "estirar el stint", "puedo alargar", "quedarme mas tiempo fuera", "aguantar mas fuera", "1 vuelta mas", "retrasar la parada", "hasta donde puedo llegar", "cuantas vueltas puedo hacer", "cuantas vueltas puedo dar", "cuantas vueltas mas puedo", "puedo hacer cuantas vueltas", "cuantas vueltas con lo que me queda", "cuantas vueltas de autonomia"] },
    { id: "adviseTc", family: "advice", idioms: ["que tc pongo", "que tc", "cuanto tc", "subo el tc", "bajo el tc", "mas tc", "menos tc", "el tc esta bien", "consejo de tc", "que control de traccion"] },
    { id: "adviseAbs", family: "advice", idioms: ["que abs pongo", "que abs", "cuanto abs", "subo el abs", "bajo el abs", "mas abs", "menos abs", "el abs esta bien", "consejo de abs"] },
    { id: "adviseBias", family: "advice", idioms: ["que reparto pongo", "que reparto de frenada", "muevo el reparto", "reparto hacia delante", "reparto hacia atras", "el reparto esta bien", "consejo de reparto", "que balance de frenos"] },
    { id: "adviseMap", family: "advice", idioms: ["que mapa pongo", "que mapa", "que mapa de motor", "cambio de mapa", "consejo de mapa", "que mapa uso"] },
    { id: "adviseWheel", family: "advice", idioms: ["que cambio en el volante", "que ajusto en el volante", "que toco en el volante", "ajustes del volante", "la electronica", "que ajusto en la electronica"] },
    { id: "whyLock", family: "advice", idioms: ["por que bloqueo", "bloqueo las ruedas", "bloqueo", "estoy bloqueando", "bloqueos", "se bloquean las ruedas", "por que se bloquean", "mis bloqueos"] },
    { id: "canOvertake", family: "advice", idioms: ["puedo adelantarle", "puedo adelantar", "puedo pasarle", "le puedo pasar", "lo alcanzo", "le voy a alcanzar", "adelantamiento", "puedo adelantarlo"] },
    { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "el undercut", "el overcut", "parar antes que el", "entrar antes que el", "quedarme fuera mas que el"] },
    { id: "gearing", family: "advice", idioms: ["marchas muy largas", "marchas muy cortas", "marchas demasiado largas", "marchas demasiado cortas", "caja muy larga", "caja muy corta", "toco el limitador", "el limitador", "mis marchas", "desarrollos", "mis desarrollos"] },
    { id: "repeat", family: "command", exact: ["repite", "repitelo", "otra vez", "que", "perdon"] },
    { id: "mute", family: "command", exact: ["silencio", "callate", "calla"] },
    { id: "rateUseful", family: "rate", exact: ["util", "muy util", "buena info"] },
    { id: "rateUseless", family: "rate", exact: ["inutil", "no sirve", "no es util"] },
    { id: "rateLate", family: "rate", exact: ["demasiado tarde", "llega tarde"] },
    { id: "rateWrong", family: "rate", exact: ["falso", "incorrecto", "eso es falso"] },
  ],
  de: [
    { id: "status", family: "status", idioms: ["wo stehe ich", "zusammenfassung", "lage", "status"] },
    { id: "ahead", family: "gap", idioms: ["wer ist vor mir", "wer ist vorne", "auto vor mir", "fahrer vor mir", "vor mir", "wer ist das vor mir"] },
    { id: "behind", family: "gap", idioms: ["wer ist hinter mir", "wer ist hinten", "auto hinter mir", "fahrer hinter mir", "hinter mir", "wer folgt mir", "wer ist das hinter mir"] },
    { id: "gap", family: "gap", idioms: ["wie gross ist der abstand", "wie viel vorsprung", "mein vorsprung", "wie viel ruckstand", "der abstand", "meine abstande"], subjects: ["abstand", "lucke", "gap"], cues: ["wie", "welcher", "vorne", "hinten", "zu", "auf"] },
    { id: "closing", family: "rival", idioms: ["hole ich auf", "komme ich ran", "holt er auf", "kommt er ran", "fahrt er weg", "zieht er weg", "ich hole auf"] },
    { id: "rival", family: "rival", idioms: ["mein rivale", "der kampf", "mein gegner", "das duell"] },
    { id: "position", family: "position", idioms: ["welche position", "fuhren wir", "fuhre ich", "bin ich erster", "sind wir vorne", "meine position", "welcher platz", "auf welchem platz"], subjects: ["position", "platz", "platzierung"], cues: ["welche", "welcher", "meine", "wo"] },
    { id: "classLeader", family: "position", idioms: ["wer fuhrt", "wer ist erster", "wer liegt vorne", "der fuhrende", "erster in", "fuhrender in"] },
    { id: "sessionBest", family: "pace", idioms: ["beste runde der session", "bestzeit der session", "schnellste runde", "wer ist am schnellsten"] },
    { id: "pace", family: "pace", idioms: ["meine letzte runde", "letzte runde", "meine beste runde", "beste runde", "mein tempo", "meine rundenzeit", "mein schnitt"], subjects: ["tempo", "rundenzeit"], cues: ["mein", "meine", "wie"] },
    { id: "stopsDone", family: "pit", idioms: ["wie viele stopps habe ich gemacht", "wie viele stopps hab ich gemacht", "wie viele stopps habe ich schon gemacht", "wie viele stopps hab ich schon gemacht", "wie viele stopps habe ich schon", "wie viele stopps hab ich schon", "wie viele stopps haben wir gemacht", "wie viele boxenstopps habe ich gemacht", "wie viele boxenstopps hatte ich", "wie oft war ich in der box", "wie oft war ich an der box", "wie oft war ich drin", "wie oft habe ich gestoppt", "gemachte stopps"] },
    { id: "stops", family: "pit", idioms: ["wie viele stopps", "anzahl der stopps", "wie oft muss ich rein"] },
    { id: "pitWindow", family: "pit", idioms: ["wann komme ich rein", "wann muss ich rein", "wann boxe ich", "boxenfenster", "bis wann", "in welcher runde komme ich rein", "wann gehen wir rein", "wann komm ich rein", "wann soll ich rein", "wann kommen wir rein", "wann mussen wir rein", "ich komme wann rein", "in welcher runde muss ich rein", "wann ist mein stopp"] },
    { id: "pit", family: "pit", idioms: ["wenn ich reinkomme", "wenn ich jetzt reinkomme", "wo komme ich raus", "wenn wir reinkommen"] },
    { id: "fuel", family: "fuel", idioms: ["wie viel sprit", "wie viel benzin", "runden sprit", "reicht der sprit", "reicht es bis ins ziel", "mein verbrauch"], subjects: ["sprit", "benzin", "kraftstoff", "reichweite", "verbrauch", "liter", "tank", "gallonen"], cues: ["wie", "viel", "reicht", "noch", "welcher"] },
    { id: "tyreTemp", family: "tyres", idioms: ["reifentemperatur", "temperatur der reifen", "reifen kalt", "reifen warm", "reifen heiss"] },
    { id: "tyres", family: "tyres", idioms: ["meine reifen", "reifenzustand", "reifenverschleiss"], subjects: ["reifen", "verschleiss"], cues: ["wie", "zustand", "noch"] },
    { id: "forecast", family: "weather", idioms: ["vorhersage", "wettervorhersage", "wird es regnen", "kommt regen", "regenwahrscheinlichkeit", "regnet es gleich"] },
    { id: "weather", family: "weather", idioms: ["wie ist das wetter", "das wetter", "regnet es", "streckentemperatur", "streckenzustand"], subjects: ["wetter", "regen"], cues: ["wie", "was", "ist"] },
    { id: "traffic", family: "traffic", idioms: ["wann komme ich in den verkehr", "der verkehr", "verkehr", "uberrundete", "langsamere autos"], subjects: ["verkehr", "uberrundete"] },
    { id: "coachLess", family: "coach", idioms: ["weniger tipps", "lass mich fahren", "weniger coaching"] },
    { id: "coachMore", family: "coach", idioms: ["mehr tipps", "mehr coaching"] },
    { id: "spotterOff", family: "spotter", idioms: ["spotter aus", "schalte den spotter aus", "kein spotter mehr", "spotter deaktivieren"] },
    { id: "spotterOn", family: "spotter", idioms: ["spotter an", "schalte den spotter ein", "spotter wieder an", "spotter aktivieren"] },
    { id: "spotterStart", family: "spotter", idioms: ["spotter nur beim start", "spotter nur fur den start"] },
    { id: "thanks", family: "thanks", exact: ["danke", "danke schon", "vielen dank", "das wars", "das war s", "ok danke", "super danke", "perfekt danke"] },
    { id: "damage", family: "damage", idioms: ["habe ich schaden", "hab ich schaden", "schaden am auto", "schadensbericht", "ist das auto beschadigt", "wie schlimm ist der schaden"] },
    { id: "lapsDone", family: "remaining", idioms: ["wie viele runden bin ich gefahren", "in welcher runde", "welche runde ist", "welche runde", "wie viele runden habe ich", "wie viele runden hab ich", "gefahrene runden", "runden gefahren"] },
    { id: "remaining", family: "remaining", idioms: ["wie viele runden", "runden ubrig", "verbleibende runden", "restzeit", "wie lange noch", "wie viel zeit"] },
    { id: "battery", family: "battery", idioms: ["batteriestand", "meine batterie", "virtuelle energie", "meine energie"], subjects: ["batterie", "hybrid", "energie"], cues: ["wie", "viel", "stand", "noch"] },
    { id: "brakeBias", family: "brakes", idioms: ["bremsbalance", "bremskraftverteilung", "brake bias", "bremsverteilung"] },
    { id: "brakeTemp", family: "brakes", idioms: ["bremstemperatur", "bremstemperaturen", "temperatur der bremsen", "bremsen heiss", "bremsen kalt", "bremsen zu heiss", "scheibentemperatur", "temperatur meiner bremsen", "meine bremstemperatur"] },
    { id: "brakeWear", family: "brakes", idioms: ["bremsbelage", "bremsbelaege", "belage", "belaege", "bremsverschleiss", "belagverschleiss", "meine bremsen"] },
    { id: "rivalStops", family: "pit", idioms: ["stopps des fuhrenden", "stopps der gegner", "wie viele stopps hat der fuhrende", "wann stoppt der fuhrende", "wann kommt der fuhrende rein", "hat der fuhrende gestoppt", "stopps des vordermanns", "stopps des hintermanns", "wann stoppt der vordermann", "wann stoppt der hintermann"] },
    { id: "tyreChange", family: "tyres", idioms: ["welche reifen wechseln", "welche reifen", "wie viele reifen", "reifen wechseln", "regenreifen oder slicks", "slicks oder regenreifen", "regen oder slicks", "auf regenreifen wechseln", "auf slicks wechseln"] },
    { id: "stayOut", family: "command", idioms: ["ich bleibe draussen", "wir bleiben draussen", "ich komme nicht rein", "negativ ich bleibe", "bleibe draussen"] },
    { id: "watchCancel", family: "command", idioms: ["alarme loschen", "alle alarme loschen", "alarme abbrechen", "vergiss die alarme"] },
    { id: "ackBox", family: "command", exact: ["verstanden", "roger", "ok", "okay", "alles klar", "ich komme rein", "box box", "box", "kopiert"] },
    { id: "yes", family: "command", exact: ["ja", "jawohl", "ja bitte", "gerne", "ok", "okay", "genau", "richtig", "bestatigt", "ich bestatige", "bestatige", "mach das", "ja mach", "ja mach das", "los", "passt", "in ordnung", "einverstanden", "perfekt", "korrekt"] },
    { id: "no", family: "command", exact: ["nein", "negativ", "nein danke", "abbrechen", "abbruch", "nein abbrechen", "vergiss es", "lass es", "lieber nicht", "jetzt nicht", "falsch"] },
    { id: "radioBattle", family: "radio", idioms: ["wir kampfen", "ich kampfe", "kampfmodus", "ich bin im zweikampf", "lass mich kampfen"] },
    { id: "radioHome", family: "radio", idioms: ["bring das auto heim", "auto nach hause bringen", "wir bringen es nach hause", "sicher ins ziel"] },
    { id: "radioEssential", family: "radio", idioms: ["nur das wesentliche", "nur das notigste", "weniger funk", "rede weniger", "red weniger", "sprich weniger", "weniger reden", "rede etwas weniger", "sprich etwas weniger"] },
    { id: "radioQuiet", family: "radio", idioms: ["funkstille", "ruhe bis runde", "still bis runde", "lass mich in ruhe", "keine ansagen mehr"] },
    { id: "radioNormal", family: "radio", idioms: ["du kannst wieder reden", "ansagen wieder an", "zuruck zum normalen", "der kampf ist vorbei"] },
    { id: "lapPrefEvery", family: "lapPref", idioms: ["rundenzeiten jede runde", "sag mir jede rundenzeit", "alle rundenzeiten"] },
    { id: "lapPrefEvery", family: "lapPref", exact: ["jede runde"] },
    { id: "lapPrefBest", family: "lapPref", idioms: ["nur meine besten runden", "nur die besten runden", "nur bestzeiten"] },
    { id: "lapPrefBest", family: "lapPref", exact: ["nur die besten"] },
    { id: "lapPrefNone", family: "lapPref", idioms: ["keine rundenzeiten", "keine zeiten mehr", "schluss mit rundenzeiten"] },
    { id: "lapPrefNone", family: "lapPref", exact: ["keine"] },
    { id: "lapPrefAuto", family: "lapPref", idioms: ["rundenzeiten wie vorher", "rundenzeiten wie immer", "normale rundenzeiten"] },
    { id: "lapPrefAuto", family: "lapPref", exact: ["wie vorher", "wie immer"] },
    { id: "coachMe", family: "coach", idioms: ["coache mich", "hilf mir besser zu werden", "mach mich schneller", "gib mir einen fahrtipp", "wie werde ich schneller"] },
    { id: "whereLose", family: "coach", idioms: ["wo verliere ich", "wo verliere ich zeit", "meine schwachstelle", "in welcher kurve verliere ich", "wo verliere ich am meisten"] },
    { id: "setupTrial", family: "coach", idioms: ["ist das setup besser", "ist das neue setup besser", "funktioniert das setup", "funktioniert das neue setup", "behalten wir das setup", "behalten wir dieses setup", "ist die abstimmung besser", "funktioniert die abstimmung", "wie ist das neue setup"] },
    { id: "pressures", family: "pressure", idioms: ["reifendruck", "reifendrucke", "luftdruck", "meine drucke", "druck vorne", "druck hinten"] },
    { id: "lapValid", family: "penalty", idioms: ["ist meine runde gultig", "ist die runde gultig", "ist diese runde gultig", "zahlt die runde", "zahlt meine runde", "zahlt diese runde", "meine runde gestrichen", "ist meine runde ungultig"] },
    { id: "lapValid", family: "penalty", exact: ["runde gultig", "runde gestrichen"] },
    { id: "trackLimits", family: "penalty", idioms: ["track limits", "track limit", "streckenbegrenzung", "streckenbegrenzungen", "streckenlimits", "wie viele verwarnungen", "meine verwarnungen"] },
    { id: "topSpeed", family: "pace", idioms: ["hochstgeschwindigkeit", "top speed", "topspeed", "spitzengeschwindigkeit", "maximale geschwindigkeit", "vmax"] },
    { id: "trackRecord", family: "pace", idioms: ["mein rekord", "rekord hier", "streckenrekord", "personliche bestzeit hier", "meine bestzeit hier", "meine beste runde hier", "meine beste zeit hier", "bestzeit auf dieser strecke"] },
    { id: "sectorsVs", family: "coach", idioms: ["wo verliere ich auf", "wo verliere ich gegen", "wo gewinne ich auf", "wo gewinne ich gegen", "wo ist er schneller", "wo bin ich schneller", "meine sektoren gegen", "vergleiche die sektoren", "vergleiche meine sektoren", "sektoren gegen", "sektoren im vergleich"] },
    { id: "penaltyStatus", family: "penalty", idioms: ["habe ich 1 strafe", "hab ich 1 strafe", "strafe abgesessen", "habe ich die strafe abgesessen", "meine strafe", "welche strafe"] },
    { id: "finishPosition", family: "position", idioms: ["wo komme ich an", "wo werde ich ankommen", "zielposition", "endposition", "auf welchem platz komme ich an", "wo lande ich", "wo werde ich landen", "wievielter werde ich", "auf welchem platz lande ich", "auf welchem platz werde ich landen", "als wievielter komme ich an"] },
    { id: "canPush", family: "advice", idioms: ["kann ich pushen", "darf ich pushen", "soll ich pushen", "kann ich angreifen", "kann ich attackieren", "kann ich gas geben", "kann ich schneller fahren", "kann ich das tempo erhohen"] },
    { id: "paceVerdict", family: "advice", idioms: ["ist mein tempo gut", "wie ist mein tempo", "passt mein tempo", "bin ich schnell", "bin ich schnell genug", "bin ich langsam", "mein tempo gut", "fahre ich gut"] },
    { id: "extendStint", family: "advice", idioms: ["stint verlangern", "2 runden mehr", "1 runde langer", "2 runden langer", "den stint verlangern", "kann ich verlangern", "langer draussen bleiben", "langer drin bleiben", "1 runde mehr", "noch 1 runde", "stopp hinauszogern", "stopp verschieben", "wie weit komme ich", "wie viele runden kann ich", "wie viele runden schaffe ich", "wie viele runden komme ich", "wie viele runden mit dem was ich habe"] },
    { id: "adviseTc", family: "advice", idioms: ["welche tc", "welches tc", "welche tc stufe", "mehr tc", "weniger tc", "tc hoher", "tc runter", "tc rauf", "ist mein tc gut", "tc einstellung", "tc tipp", "traktionskontrolle"] },
    { id: "adviseAbs", family: "advice", idioms: ["welches abs", "welche abs stufe", "mehr abs", "weniger abs", "abs hoher", "abs runter", "abs rauf", "ist mein abs gut", "abs einstellung", "abs tipp"] },
    { id: "adviseBias", family: "advice", idioms: ["welche bremsbalance", "bremsbalance nach vorne", "bremsbalance nach hinten", "balance nach vorne", "balance nach hinten", "ist meine bremsbalance gut", "bremsbalance tipp", "welche bremsverteilung"] },
    { id: "adviseMap", family: "advice", idioms: ["welche map", "welches motormapping", "welche motorkarte", "map wechseln", "welches mapping", "welche motor map"] },
    { id: "adviseWheel", family: "advice", idioms: ["was stelle ich am lenkrad ein", "was andere ich am lenkrad", "lenkrad einstellungen", "was soll ich verstellen", "elektronik", "die elektronik"] },
    { id: "whyLock", family: "advice", idioms: ["warum blockiere ich", "ich blockiere", "blockierende rader", "die rader blockieren", "verbremser", "blockieren", "warum blockieren die rader", "meine verbremser"] },
    { id: "canOvertake", family: "advice", idioms: ["kann ich ihn uberholen", "kann ich uberholen", "kann ich vorbei", "komme ich vorbei", "hole ich ihn ein", "uberholen", "kriege ich ihn"] },
    { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "der undercut", "der overcut", "vor ihm reinkommen", "vor ihm stoppen", "langer draussen bleiben als er"] },
    { id: "gearing", family: "advice", idioms: ["gange zu lang", "gange zu kurz", "getriebe zu lang", "getriebe zu kurz", "ubersetzung zu lang", "ubersetzung zu kurz", "im begrenzer", "drehzahlbegrenzer", "meine ubersetzung", "meine gange", "das getriebe"] },
    { id: "repeat", family: "command", exact: ["wiederhole", "noch mal", "was", "wie bitte", "nochmal"] },
    { id: "mute", family: "command", exact: ["stumm", "ruhe", "halt den mund"] },
    { id: "rateUseful", family: "rate", exact: ["nutzlich", "hilfreich", "gute info"] },
    { id: "rateUseless", family: "rate", exact: ["nutzlos", "unnotig", "bringt nichts"] },
    { id: "rateLate", family: "rate", exact: ["zu spat", "viel zu spat"] },
    { id: "rateWrong", family: "rate", exact: ["falsch", "stimmt nicht", "das ist falsch"] },
  ],
  it: [
    { id: "status", family: "status", idioms: ["dove sono", "a che punto sono", "fai il punto", "riepilogo", "riassunto", "situazione"] },
    { id: "ahead", family: "gap", idioms: ["chi ho davanti", "chi c e davanti", "chi e davanti", "chi sta davanti", "davanti a me", "macchina davanti", "auto davanti", "pilota davanti", "chi mi precede", "chi e quello davanti"] },
    { id: "behind", family: "gap", idioms: ["chi ho dietro", "chi c e dietro", "chi e dietro", "chi sta dietro", "dietro di me", "macchina dietro", "auto dietro", "pilota dietro", "chi mi segue", "chi mi insegue", "chi e quello dietro"] },
    { id: "gap", family: "gap", idioms: ["che distacco", "quanto vantaggio", "il mio vantaggio", "quanto ritardo", "quale distacco", "quanto distacco", "il distacco", "i distacchi", "distacco davanti", "distacco dietro"], subjects: ["distacco", "distacchi", "gap", "margine"], cues: ["quanto", "quale", "che", "davanti", "dietro", "da", "con"] },
    { id: "closing", family: "rival", idioms: ["lo sto prendendo", "lo prendo", "sto recuperando", "recupero su", "lo riprendo", "mi avvicino", "mi sto avvicinando", "si avvicina", "mi sta prendendo", "mi sta recuperando", "sta scappando", "si allontana", "sto guadagnando"] },
    { id: "rival", family: "rival", idioms: ["il mio rivale", "mio rivale", "la battaglia", "il duello", "il mio avversario", "con chi lotto", "con chi sto lottando"] },
    { id: "position", family: "position", idioms: ["che posizione", "siamo in testa", "sono in testa", "sono primo", "quale posizione", "in che posizione sono", "la mia posizione", "che posto", "in che posto sono", "dove sono in classifica", "la mia classifica"], subjects: ["posizione", "posto", "classifica"], cues: ["che", "quale", "mia", "dove"] },
    { id: "classLeader", family: "position", idioms: ["chi comanda", "chi e in testa", "chi e primo", "chi guida", "il leader", "primo in", "leader in", "chi vince", "chi sta vincendo", "in testa in"] },
    { id: "sessionBest", family: "pace", idioms: ["miglior giro della sessione", "miglior tempo della sessione", "giro piu veloce della sessione", "record della sessione", "giro piu veloce", "giro veloce", "chi e il piu veloce", "il piu veloce in pista", "miglior giro della gara"] },
    { id: "pace", family: "pace", idioms: ["il mio ultimo giro", "ultimo giro", "il mio miglior giro", "miglior giro", "il mio passo", "il mio ritmo", "il mio tempo sul giro", "tempo sul giro", "il mio tempo", "la mia media"], subjects: ["passo", "ritmo", "cronometro"], cues: ["mio", "che", "quale", "com e"] },
    { id: "stopsDone", family: "pit", idioms: ["quante soste ho fatto", "quante soste ho gia fatto", "quante soste abbiamo fatto", "quante fermate ho fatto", "quanti pit stop ho fatto", "quante volte mi sono fermato", "quante volte mi sono fermata", "quante volte sono rientrato", "quante volte sono rientrata", "soste fatte", "soste effettuate"] },
    { id: "stops", family: "pit", idioms: ["quante soste", "numero di soste", "quante fermate", "quanti pit stop", "quante volte mi fermo", "quante volte devo fermarmi", "quante volte rientro"] },
    { id: "pitWindow", family: "pit", idioms: ["quando devo rientrare", "quando rientro", "quando mi fermo", "quando devo fermarmi", "quando mi devo fermare", "quando devo entrare ai box", "quando entro ai box", "finestra di sosta", "finestra pit", "fino a quando", "in che giro rientro", "a che giro rientro", "quando rientriamo", "quando ci fermiamo", "devo rientrare", "devo fermarmi", "rientro quando", "mi fermo quando", "entro quando", "quando e la mia sosta", "quando e il mio pit stop"] },
    { id: "pit", family: "pit", idioms: ["se rientro", "se mi fermo", "se entro ai box", "se rientriamo", "se ci fermiamo", "dove esco", "dove rientro in pista", "in che posizione esco"] },
    { id: "fuel", family: "fuel", idioms: ["quanta benzina", "quanto carburante", "giri di benzina", "giri di carburante", "mi basta la benzina", "basta la benzina", "ho abbastanza benzina", "abbastanza per finire", "basta per finire", "il mio consumo", "quanto consumo", "consumo per giro"], subjects: ["benzina", "carburante", "fuel", "serbatoio", "litri", "autonomia", "consumo", "galloni"], cues: ["quanto", "quanta", "quanti", "resta", "rimane", "basta", "abbastanza", "quale"] },
    { id: "tyreTemp", family: "tyres", idioms: ["temperatura delle gomme", "temperatura gomme", "temperatura degli pneumatici", "temperatura pneumatici", "gomme calde", "gomme fredde", "gomme in temperatura", "pneumatici caldi", "pneumatici freddi"] },
    { id: "tyres", family: "tyres", idioms: ["le mie gomme", "stato delle gomme", "usura delle gomme", "usura gomme", "i miei pneumatici", "stato degli pneumatici", "usura degli pneumatici"], subjects: ["gomme", "gomma", "pneumatici", "pneumatico", "usura"], cues: ["stato", "quanto", "quanta", "come", "che"] },
    { id: "forecast", family: "weather", idioms: ["previsioni", "previsione", "previsioni meteo", "piovera", "sta per piovere", "arriva la pioggia", "pioggia in arrivo", "pioggia prevista", "rischio pioggia", "probabilita di pioggia"] },
    { id: "weather", family: "weather", idioms: ["che tempo fa", "il meteo", "sta piovendo", "piove", "temperatura della pista", "temperatura pista", "condizioni della pista", "pista asciutta", "pista bagnata"], subjects: ["meteo", "pioggia", "cielo"], cues: ["che", "come", "com e", "sta"] },
    { id: "traffic", family: "traffic", idioms: ["quando prendo il traffico", "il traffico", "c e traffico", "doppiati", "macchine lente", "auto lente", "vetture lente", "quando raggiungo i"], subjects: ["traffico", "doppiato", "doppiati"] },
    { id: "coachLess", family: "coach", idioms: ["meno consigli", "lasciami guidare", "meno coaching"] },
    { id: "coachMore", family: "coach", idioms: ["piu consigli", "piu coaching"] },
    { id: "spotterOff", family: "spotter", idioms: ["spegni lo spotter", "spotter off", "niente spotter", "disattiva lo spotter"] },
    { id: "spotterOn", family: "spotter", idioms: ["accendi lo spotter", "spotter on", "riattiva lo spotter", "attiva lo spotter"] },
    { id: "spotterStart", family: "spotter", idioms: ["spotter solo alla partenza", "spotter solo per la partenza"] },
    { id: "thanks", family: "thanks", exact: ["grazie", "grazie mille", "e tutto", "ok grazie", "perfetto grazie", "grazie tante"] },
    { id: "damage", family: "damage", idioms: ["ho danni", "ci sono danni", "danni alla macchina", "stato della macchina", "la macchina e danneggiata", "quanto e grave il danno"] },
    { id: "lapsDone", family: "remaining", idioms: ["quanti giri ho fatto", "a che giro siamo", "che giro e", "a che giro sono", "quanti giri ho completato", "giri fatti", "giri completati"] },
    { id: "remaining", family: "remaining", idioms: ["quanti giri", "giri rimanenti", "giri mancanti", "quanti giri mancano", "quanto manca", "tempo rimanente", "tempo restante", "quanto tempo", "minuti rimanenti", "quando finisce", "fine gara"] },
    { id: "battery", family: "battery", idioms: ["livello batteria", "livello della batteria", "la mia batteria", "energia virtuale", "la mia energia"], subjects: ["batteria", "ibrido", "energia"], cues: ["quanto", "quanta", "livello", "resta", "rimane"] },
    { id: "brakeBias", family: "brakes", idioms: ["ripartizione", "ripartizione di frenata", "ripartizione frenata", "ripartizione dei freni", "ripartitore", "bilanciamento dei freni", "bilanciamento freni", "brake bias"] },
    { id: "brakeTemp", family: "brakes", idioms: ["temperatura dei freni", "temperatura freni", "freni caldi", "freni freddi", "temperatura dei dischi", "temperatura dei miei freni", "la temperatura dei freni"] },
    { id: "brakeWear", family: "brakes", idioms: ["pastiglie", "le mie pastiglie", "usura dei freni", "usura freni", "usura pastiglie", "i miei freni"] },
    { id: "rivalStops", family: "pit", idioms: ["soste del leader", "soste degli avversari", "quante soste ha il leader", "quando si ferma il leader", "quando rientra il leader", "il leader si e fermato", "soste della macchina davanti", "soste della macchina dietro", "quando si ferma la macchina davanti", "quando si ferma la macchina dietro"] },
    { id: "tyreChange", family: "tyres", idioms: ["quali gomme cambio", "quali gomme cambiare", "quante gomme", "cambiare le gomme", "cambio le gomme", "pioggia o slick", "slick o pioggia", "passo alle gomme da pioggia", "passo alle slick"] },
    { id: "stayOut", family: "command", idioms: ["resto fuori", "restiamo fuori", "rimango fuori", "resto in pista", "rimango in pista", "non rientro", "negativo resto fuori", "non mi fermo"] },
    { id: "watchCancel", family: "command", idioms: ["annulla gli avvisi", "annulla i miei avvisi", "cancella gli avvisi", "annulla gli allarmi", "cancella gli allarmi", "dimentica gli avvisi", "annulla l avviso", "smetti di controllare"] },
    { id: "ackBox", family: "command", exact: ["ricevuto", "capito", "ok", "okay", "va bene", "d accordo", "rientro", "box box", "box", "copiato", "chiaro", "perfetto"] },
    { id: "yes", family: "command", exact: ["si", "certo", "affermativo", "si grazie", "ok", "okay", "va bene", "d accordo", "confermo", "si confermo", "confermato", "vai", "si vai", "fallo", "esatto", "corretto", "perfetto", "si per favore"] },
    { id: "no", family: "command", exact: ["no", "negativo", "no grazie", "annulla", "no annulla", "lascia perdere", "lascia stare", "dimentica", "non ora", "meglio di no", "sbagliato"] },
    { id: "radioBattle", family: "radio", idioms: ["sto lottando", "stiamo lottando", "modalita battaglia", "sono in lotta", "lasciami lottare"] },
    { id: "radioHome", family: "radio", idioms: ["portiamo a casa la macchina", "porta a casa la macchina", "portiamola a casa", "portare a casa la macchina"] },
    { id: "radioEssential", family: "radio", idioms: ["solo l essenziale", "l essenziale", "parla meno", "parlami meno", "parla 1 po meno", "meno messaggi"] },
    { id: "radioQuiet", family: "radio", idioms: ["silenzio radio", "zitto fino al giro", "silenzio fino al giro", "non parlarmi", "lasciami in pace"] },
    { id: "radioNormal", family: "radio", idioms: ["puoi riparlare", "riprendi gli annunci", "torna a parlare", "annunci normali", "la battaglia e finita"] },
    { id: "lapPrefEvery", family: "lapPref", idioms: ["tempi a ogni giro", "dimmi ogni tempo", "tutti i miei tempi"] },
    { id: "lapPrefEvery", family: "lapPref", exact: ["ogni giro", "a ogni giro"] },
    { id: "lapPrefBest", family: "lapPref", idioms: ["solo i miei giri migliori", "solo i migliori giri", "solo i record"] },
    { id: "lapPrefBest", family: "lapPref", exact: ["i migliori", "solo i migliori"] },
    { id: "lapPrefNone", family: "lapPref", idioms: ["niente tempi", "basta tempi", "nessun tempo"] },
    { id: "lapPrefNone", family: "lapPref", exact: ["nessuno"] },
    { id: "lapPrefAuto", family: "lapPref", idioms: ["tempi come prima", "tempi normali"] },
    { id: "lapPrefAuto", family: "lapPref", exact: ["come prima", "come ora"] },
    { id: "coachMe", family: "coach", idioms: ["allenami", "aiutami a migliorare", "fammi andare piu veloce", "dammi un consiglio di guida", "come andare piu veloce"] },
    { id: "whereLose", family: "coach", idioms: ["dove perdo", "dove perdo tempo", "dove sto perdendo", "il mio punto debole", "in che curva perdo", "dove perdo di piu"] },
    { id: "setupTrial", family: "coach", idioms: ["il setup funziona", "il nuovo setup funziona", "il nuovo setup e meglio", "e meglio il nuovo setup", "teniamo questo setup", "teniamo il setup", "l assetto funziona", "il nuovo assetto e meglio", "teniamo questo assetto", "com e il nuovo setup"] },
    { id: "pressures", family: "pressure", idioms: ["pressione delle gomme", "pressioni delle gomme", "pressione gomme", "le mie pressioni", "le pressioni", "pressioni anteriori", "pressioni posteriori"] },
    { id: "lapValid", family: "penalty", idioms: ["il mio giro e valido", "il giro e valido", "questo giro e valido", "e valido il giro", "e valido il mio giro", "questo giro conta", "conta questo giro", "il mio giro e annullato"] },
    { id: "lapValid", family: "penalty", exact: ["giro valido", "giro annullato"] },
    { id: "trackLimits", family: "penalty", idioms: ["limiti della pista", "limiti di pista", "limite della pista", "track limits", "quanti avvertimenti", "quanti avvisi", "i miei avvertimenti"] },
    { id: "topSpeed", family: "pace", idioms: ["velocita massima", "velocita di punta", "vmax", "la mia punta"] },
    { id: "trackRecord", family: "pace", idioms: ["il mio record", "record qui", "record della pista", "record del circuito", "record personale", "il mio miglior tempo qui", "il mio miglior giro qui", "miglior giro su questa pista", "miglior tempo su questa pista"] },
    { id: "sectorsVs", family: "coach", idioms: ["dove perdo su", "dove perdo da", "dove perdo contro", "dove perdo rispetto", "dove guadagno su", "dove guadagno contro", "dove e piu veloce", "dove sono piu veloce", "i miei settori contro", "confronta i settori", "confronta i miei settori", "settori contro"] },
    { id: "penaltyStatus", family: "penalty", idioms: ["ho 1 penalita", "ho penalita", "ho scontato", "ho scontato la penalita", "la mia penalita", "quale penalita"] },
    { id: "finishPosition", family: "position", idioms: ["dove arrivo", "posizione finale", "dove finiro", "dove finisco", "in che posizione arrivo", "in che posizione finisco", "in che posizione finiro", "a che posto arrivo", "a che posto finisco", "a che posto finiro"] },
    { id: "canPush", family: "advice", idioms: ["posso spingere", "devo spingere", "posso attaccare", "posso andare piu forte", "posso alzare il ritmo", "spingo"] },
    { id: "paceVerdict", family: "advice", idioms: ["il mio passo e buono", "com e il mio passo", "come va il mio passo", "il mio ritmo e buono", "sono veloce", "sono lento", "vado forte", "vado bene", "sono abbastanza veloce"] },
    { id: "extendStint", family: "advice", idioms: ["allungare lo stint", "2 giri in piu", "allungare di 1 giro", "allungare di 2 giri", "allungare il turno", "prolungare lo stint", "posso allungare", "restare fuori di piu", "restare fuori piu a lungo", "1 giro in piu", "ritardare la sosta", "fin dove posso arrivare", "quanti giri posso fare", "quanti giri posso ancora fare", "quanti giri riesco a fare", "posso fare quanti giri", "quanti giri con quello che mi resta", "quanti giri di autonomia"] },
    { id: "adviseTc", family: "advice", idioms: ["che tc metto", "quale tc", "piu tc", "meno tc", "alzo il tc", "abbasso il tc", "il tc va bene", "consiglio tc", "consiglio sul tc", "controllo di trazione"] },
    { id: "adviseAbs", family: "advice", idioms: ["che abs metto", "quale abs", "piu abs", "meno abs", "alzo l abs", "abbasso l abs", "l abs va bene", "consiglio abs", "consiglio sull abs"] },
    { id: "adviseBias", family: "advice", idioms: ["che ripartizione metto", "quale ripartizione", "sposto la ripartizione", "ripartizione in avanti", "ripartizione indietro", "la ripartizione va bene", "che bilanciamento dei freni", "consiglio ripartizione"] },
    { id: "adviseMap", family: "advice", idioms: ["che mappa metto", "quale mappa", "che mappa motore", "cambio mappa", "consiglio mappa", "che mappa uso"] },
    { id: "adviseWheel", family: "advice", idioms: ["cosa cambio sul volante", "cosa regolo sul volante", "regolazioni del volante", "cosa devo regolare", "l elettronica", "cosa regolo nell elettronica"] },
    { id: "whyLock", family: "advice", idioms: ["perche blocco", "blocco le ruote", "sto bloccando", "bloccaggi", "le ruote si bloccano", "perche si bloccano", "i miei bloccaggi"] },
    { id: "canOvertake", family: "advice", idioms: ["posso superarlo", "posso passarlo", "lo supero", "lo prendo", "riesco a superarlo", "sorpasso", "posso sorpassarlo"] },
    { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "l undercut", "l overcut", "fermarmi prima di lui", "rientrare prima di lui", "restare fuori piu di lui"] },
    { id: "gearing", family: "advice", idioms: ["marce troppo lunghe", "marce troppo corte", "rapporti troppo lunghi", "rapporti troppo corti", "cambio troppo lungo", "cambio troppo corto", "tocco il limitatore", "il limitatore", "i miei rapporti", "le mie marce"] },
    { id: "repeat", family: "command", exact: ["ripeti", "puoi ripetere", "ripeti per favore", "come", "cosa", "scusa", "di nuovo", "non ho capito"] },
    { id: "mute", family: "command", exact: ["silenzio", "zitto", "stai zitto", "taci", "muto"] },
    { id: "rateUseful", family: "rate", exact: ["utile", "molto utile", "buona info"] },
    { id: "rateUseless", family: "rate", exact: ["inutile", "non serve", "non utile"] },
    { id: "rateLate", family: "rate", exact: ["troppo tardi", "in ritardo"] },
    { id: "rateWrong", family: "rate", exact: ["sbagliato", "falso", "non e vero"] },
  ],
  // Portugais du Brésil : formes parlées (« tô », « tá », « pra », « pro ») comprises,
  // accents déjà retirés par la normalisation (« combustível » → « combustivel »).
  pt: [
    { id: "status", family: "status", idioms: ["como estou", "como estamos", "como esta a corrida", "como ta a corrida", "faz um resumo", "me da um resumo", "resumo", "situacao", "panorama geral", "como ta a situacao"] },
    { id: "ahead", family: "gap", idioms: ["quem esta na frente", "quem ta na frente", "quem esta na minha frente", "quem ta na minha frente", "na minha frente", "carro da frente", "carro na frente", "piloto da frente", "piloto na frente", "quem vem na frente", "quem e o da frente", "quem e esse na frente"] },
    { id: "behind", family: "gap", idioms: ["quem esta atras", "quem ta atras", "quem esta atras de mim", "quem ta atras de mim", "atras de mim", "carro de tras", "carro atras", "piloto de tras", "piloto atras", "quem vem atras", "quem me segue", "quem ta me seguindo", "quem esta me pressionando", "quem ta me pressionando"] },
    { id: "gap", family: "gap", idioms: ["qual a diferenca", "quanta vantagem", "minha vantagem", "quanto atraso", "qual e a diferenca", "qual diferenca", "quanto de diferenca", "a diferenca", "as diferencas", "diferenca pro da frente", "diferenca pro de tras", "diferenca para o da frente", "diferenca para o de tras", "qual o gap", "o gap", "qual a distancia"], subjects: ["diferenca", "diferencas", "gap", "distancia", "vantagem", "margem"], cues: ["quanto", "qual", "frente", "tras", "atras", "para", "pro"] },
    { id: "closing", family: "rival", idioms: ["to chegando", "estou chegando", "to alcancando", "estou alcancando", "to pegando ele", "estou pegando ele", "to tirando a diferenca", "estou tirando a diferenca", "ele ta chegando", "ele esta chegando", "ele esta se aproximando", "ele ta se aproximando", "estou me aproximando", "to me aproximando", "ele esta fugindo", "ele ta fugindo", "ele esta abrindo", "ele ta abrindo", "to ganhando tempo", "estou ganhando tempo"] },
    { id: "rival", family: "rival", idioms: ["meu rival", "meu adversario", "a briga", "minha briga", "o duelo", "com quem estou brigando", "com quem to brigando", "com quem eu brigo", "quem e meu rival"] },
    { id: "position", family: "position", idioms: ["qual minha posicao", "estamos na frente", "estou na frente", "estou em primeiro", "estamos liderando", "qual a minha posicao", "qual e a minha posicao", "qual posicao", "que posicao", "em que posicao estou", "em que posicao eu estou", "minha posicao", "a minha posicao", "em que lugar estou", "que lugar", "to em quanto", "estou em quanto", "minha colocacao", "qual minha colocacao", "onde estou na classificacao"], subjects: ["posicao", "colocacao", "lugar", "classificacao"], cues: ["qual", "que", "minha", "onde", "quanto"] },
    { id: "classLeader", family: "position", idioms: ["quem lidera", "quem esta liderando", "quem ta liderando", "quem esta em primeiro", "quem ta em primeiro", "quem e o primeiro", "o lider", "primeiro na", "primeiro em", "lider na", "lider em", "quem esta ganhando", "quem ta ganhando", "quem ganha", "na lideranca"] },
    { id: "sessionBest", family: "pace", idioms: ["melhor volta da sessao", "melhor tempo da sessao", "volta mais rapida da sessao", "recorde da sessao", "volta mais rapida", "quem e o mais rapido", "quem esta mais rapido", "o mais rapido na pista", "melhor volta da corrida", "melhor tempo da corrida"] },
    { id: "pace", family: "pace", idioms: ["minha ultima volta", "ultima volta", "minha melhor volta", "melhor volta", "meu ritmo", "meu tempo de volta", "tempo de volta", "meu tempo", "meu melhor tempo", "minha media"], subjects: ["ritmo", "cronometro", "tempos"], cues: ["meu", "qual", "como"] },
    { id: "stopsDone", family: "pit", idioms: ["quantas paradas eu fiz", "quantas paradas fiz", "quantas paradas ja fiz", "quantas paradas eu ja fiz", "quantas paradas fizemos", "quantas paragens fiz", "quantas paragens ja fiz", "quantos pit stops eu fiz", "quantos pit stops fiz", "quantos pit stops ja fiz", "quantos pits eu fiz", "quantas vezes eu parei", "quantas vezes parei", "quantas vezes ja parei", "paradas feitas", "paragens feitas"] },
    { id: "stops", family: "pit", idioms: ["quantas paradas", "numero de paradas", "quantos pit stops", "quantos pits", "quantas vezes eu paro", "quantas vezes vou parar", "quantas vezes tenho que parar", "quantas paradas faltam"] },
    { id: "pitWindow", family: "pit", idioms: ["quando eu paro", "quando paro", "quando e que paro", "quando e que eu paro", "quando e que entro", "quando e que paramos", "quando e que devo parar", "quando e que tenho de parar", "quando tenho de parar", "quando devo parar", "quando tenho que parar", "quando eu tenho que parar", "quando vou parar", "quando entro no box", "quando entro nos boxes", "quando eu entro", "janela de parada", "janela de pit", "janela do pit", "ate quando", "em que volta eu paro", "em que volta eu entro", "que volta eu paro", "quando a gente para", "quando paramos", "tenho que parar", "devo parar", "entro quando", "eu entro quando", "paro quando", "eu paro quando", "quando e a minha parada", "quando e a minha paragem"] },
    { id: "pit", family: "pit", idioms: ["se eu parar", "se eu entrar", "se eu entrar no box", "se eu for pro box", "se a gente parar", "onde eu volto", "onde eu saio", "em que posicao eu volto", "em que posicao eu saio", "volto onde", "saio onde"] },
    { id: "fuel", family: "fuel", idioms: ["quanto combustivel", "quanto de combustivel", "quanta gasolina", "quanto de gasolina", "voltas de combustivel", "voltas de gasolina", "da pra terminar", "da para terminar", "combustivel suficiente", "suficiente pra terminar", "meu consumo", "quanto estou gastando", "quanto to gastando", "consumo por volta", "quanto tem no tanque"], subjects: ["combustivel", "gasolina", "fuel", "tanque", "litros", "autonomia", "consumo", "galones", "galoes"], cues: ["quanto", "quanta", "quantas", "resta", "sobra", "falta", "da", "suficiente", "qual", "tem"] },
    { id: "tyreTemp", family: "tyres", idioms: ["temperatura dos pneus", "temperatura do pneu", "temperatura pneus", "pneus quentes", "pneus frios", "pneu quente", "pneu frio", "pneus na temperatura", "temperatura da borracha"] },
    { id: "tyres", family: "tyres", idioms: ["meus pneus", "estado dos pneus", "desgaste dos pneus", "desgaste pneus", "como estao os pneus", "como tao os pneus"], subjects: ["pneus", "pneu", "borracha", "desgaste"], cues: ["estado", "quanto", "como", "qual", "estao"] },
    { id: "forecast", family: "weather", idioms: ["previsao", "previsao do tempo", "vai chover", "a chuva vem", "chuva chegando", "chuva prevista", "risco de chuva", "chance de chuva", "vem chuva", "vai cair chuva"] },
    { id: "weather", family: "weather", idioms: ["como esta o tempo", "como ta o tempo", "o clima", "esta chovendo", "ta chovendo", "chove", "temperatura da pista", "temperatura pista", "condicao da pista", "condicoes da pista", "pista seca", "pista molhada"], subjects: ["clima", "chuva", "ceu", "meteorologia"], cues: ["qual", "como", "esta", "ta"] },
    { id: "traffic", family: "traffic", idioms: ["quando pego o trafego", "quando pego trafego", "o trafego", "tem trafego", "retardatarios", "carros lentos", "carros mais lentos", "quando alcanco os"], subjects: ["trafego", "retardatario", "retardatarios"] },
    { id: "coachLess", family: "coach", idioms: ["menos dicas", "me deixa pilotar", "deixa me pilotar", "menos coaching"] },
    { id: "coachMore", family: "coach", idioms: ["mais dicas", "mais coaching"] },
    { id: "spotterOff", family: "spotter", idioms: ["desliga o spotter", "spotter off", "sem spotter", "desativa o spotter"] },
    { id: "spotterOn", family: "spotter", idioms: ["liga o spotter", "spotter on", "ativa o spotter", "religa o spotter"] },
    { id: "spotterStart", family: "spotter", idioms: ["spotter so na largada", "spotter apenas na largada", "spotter so para a largada"] },
    { id: "thanks", family: "thanks", exact: ["obrigado", "obrigada", "valeu", "muito obrigado", "e so isso", "ok obrigado", "beleza obrigado", "perfeito obrigado"] },
    { id: "damage", family: "damage", idioms: ["tenho dano", "tenho danos", "tem dano", "danos no carro", "estado do carro", "o carro esta danificado", "relatorio de danos"] },
    { id: "lapsDone", family: "remaining", idioms: ["quantas voltas eu fiz", "em que volta estamos", "em que volta estou", "que volta e", "quantas voltas fiz", "quantas voltas eu dei", "quantas voltas dei", "voltas feitas", "voltas completadas", "quantas voltas ja fiz", "quantas voltas eu ja fiz"] },
    { id: "remaining", family: "remaining", idioms: ["quantas voltas", "voltas restantes", "voltas que faltam", "quantas voltas faltam", "quanto falta", "tempo restante", "quanto tempo", "minutos restantes", "quando termina", "quando acaba", "fim da corrida", "final da corrida"] },
    { id: "battery", family: "battery", idioms: ["nivel da bateria", "nivel de bateria", "minha bateria", "energia virtual", "minha energia"], subjects: ["bateria", "hibrido", "energia"], cues: ["quanto", "quanta", "nivel", "resta", "sobra"] },
    { id: "brakeBias", family: "brakes", idioms: ["balanco de freio", "balanco dos freios", "balanco de frenagem", "distribuicao de freio", "distribuicao de frenagem", "repartidor de freio", "brake bias"] },
    { id: "brakeTemp", family: "brakes", idioms: ["temperatura dos freios", "temperatura do freio", "temperatura freios", "freios quentes", "freios frios", "temperatura dos discos", "temperatura dos meus freios"] },
    { id: "brakeWear", family: "brakes", idioms: ["pastilhas", "minhas pastilhas", "desgaste dos freios", "desgaste do freio", "desgaste das pastilhas", "meus freios"] },
    { id: "rivalStops", family: "pit", idioms: ["paradas do lider", "paradas dos adversarios", "quantas paradas o lider fez", "quando o lider para", "quando o lider vai parar", "o lider ja parou", "paradas do carro da frente", "paradas do carro de tras", "quando o carro da frente para", "quando o carro de tras para"] },
    { id: "tyreChange", family: "tyres", idioms: ["quais pneus troco", "quais pneus trocar", "quantos pneus", "trocar os pneus", "troco os pneus", "chuva ou slick", "slick ou chuva", "chuva ou seco", "seco ou chuva", "pneu de chuva ou slick", "coloco pneu de chuva", "coloco slick"] },
    { id: "stayOut", family: "command", idioms: ["fico na pista", "vou ficar na pista", "fico fora", "continuo na pista", "nao vou parar", "nao paro", "nao vou entrar", "negativo fico na pista"] },
    { id: "watchCancel", family: "command", idioms: ["cancela os avisos", "cancelar os avisos", "cancela os alertas", "cancela meus alertas", "esquece os avisos", "esquece os alertas", "cancela o aviso", "cancela o alerta", "para de monitorar", "pare de monitorar"] },
    { id: "ackBox", family: "command", exact: ["recebido", "entendido", "ok", "okay", "beleza", "combinado", "box box", "box", "copiado", "copiei", "claro", "perfeito", "to entrando", "entrando", "positivo"] },
    { id: "yes", family: "command", exact: ["sim", "claro", "afirmativo", "sim obrigado", "ok", "okay", "beleza", "pode ser", "confirmo", "sim confirmo", "confirmado", "vai", "pode ir", "manda", "faz isso", "isso", "isso mesmo", "exato", "correto", "perfeito", "sim por favor", "positivo", "bora"] },
    { id: "no", family: "command", exact: ["nao", "negativo", "nao obrigado", "cancela", "nao cancela", "deixa pra la", "deixa", "esquece", "agora nao", "melhor nao", "errado"] },
    { id: "radioBattle", family: "radio", idioms: ["estou brigando", "to brigando", "estamos brigando", "modo batalha", "modo briga", "estou numa briga", "me deixa brigar", "deixa eu brigar"] },
    { id: "radioHome", family: "radio", idioms: ["leva o carro pra casa", "levar o carro pra casa", "vamos levar o carro pra casa", "leva o carro ate o fim", "levar o carro ate o final", "trazer o carro inteiro"] },
    { id: "radioEssential", family: "radio", idioms: ["so o essencial", "apenas o essencial", "o essencial", "fala menos", "fala me menos", "fala comigo menos", "fala 1 pouco menos", "menos mensagens", "menos conversa"] },
    { id: "radioQuiet", family: "radio", idioms: ["silencio no radio", "silencio de radio", "quieto ate a volta", "silencio ate a volta", "nao fala comigo", "me deixa em paz", "me deixa quieto"] },
    { id: "radioNormal", family: "radio", idioms: ["pode voltar a falar", "volta a falar", "volta com os avisos", "retoma os avisos", "avisos normais", "a briga acabou", "a batalha acabou"] },
    { id: "lapPrefEvery", family: "lapPref", idioms: ["tempo a cada volta", "tempos a cada volta", "me fala todos os tempos", "todos os meus tempos"] },
    { id: "lapPrefEvery", family: "lapPref", exact: ["toda volta", "a cada volta", "cada volta"] },
    { id: "lapPrefBest", family: "lapPref", idioms: ["so minhas melhores voltas", "so as melhores voltas", "so os recordes"] },
    { id: "lapPrefBest", family: "lapPref", exact: ["as melhores", "so as melhores"] },
    { id: "lapPrefNone", family: "lapPref", idioms: ["sem tempos", "chega de tempos", "nenhum tempo"] },
    { id: "lapPrefNone", family: "lapPref", exact: ["nenhum"] },
    { id: "lapPrefAuto", family: "lapPref", idioms: ["tempos como antes", "tempos normais"] },
    { id: "lapPrefAuto", family: "lapPref", exact: ["como antes", "como agora"] },
    { id: "coachMe", family: "coach", idioms: ["me treina", "me ajuda a melhorar", "me faz andar mais rapido", "me da uma dica de pilotagem", "dica de pilotagem", "como andar mais rapido", "como ser mais rapido"] },
    { id: "whereLose", family: "coach", idioms: ["onde eu perco", "onde perco", "onde perco tempo", "onde estou perdendo", "onde to perdendo", "meu ponto fraco", "em que curva eu perco", "em qual curva eu perco", "onde eu perco mais"] },
    { id: "setupTrial", family: "coach", idioms: ["o acerto funciona", "o novo acerto funciona", "o novo acerto e melhor", "esse acerto e melhor", "ficamos com esse acerto", "o setup funciona", "o novo setup e melhor", "ficamos com esse setup", "como esta o novo acerto"] },
    { id: "pressures", family: "pressure", idioms: ["pressao dos pneus", "pressoes dos pneus", "pressao pneus", "minhas pressoes", "as pressoes", "pressao dianteira", "pressao traseira", "pressoes dianteiras", "pressoes traseiras", "calibragem"] },
    { id: "lapValid", family: "penalty", idioms: ["minha volta e valida", "a minha volta e valida", "minha volta ta valida", "minha volta esta valida", "essa volta vale", "esta volta vale", "essa volta conta", "esta volta conta", "minha volta foi anulada", "a volta e valida"] },
    { id: "lapValid", family: "penalty", exact: ["volta valida", "volta anulada"] },
    { id: "trackLimits", family: "penalty", idioms: ["limites de pista", "limite de pista", "limites da pista", "track limits", "quantos avisos", "quantas advertencias", "meus avisos", "os meus avisos"] },
    { id: "topSpeed", family: "pace", idioms: ["velocidade maxima", "velocidade de ponta", "velocidade final", "vmax"] },
    { id: "trackRecord", family: "pace", idioms: ["meu recorde", "o meu recorde", "recorde aqui", "recorde da pista", "recorde do circuito", "recorde pessoal", "meu melhor tempo aqui", "minha melhor volta aqui", "melhor volta nesta pista", "melhor tempo nesta pista"] },
    { id: "sectorsVs", family: "coach", idioms: ["onde perco para", "onde eu perco para", "onde perco contra", "onde eu perco contra", "onde ganho de", "onde eu ganho de", "onde ganho contra", "onde ele e mais rapido", "onde sou mais rapido", "onde eu sou mais rapido", "meus setores contra", "os meus setores contra", "compara os setores", "compara meus setores", "setores contra"] },
    { id: "penaltyStatus", family: "penalty", idioms: ["tenho 1 penalidade", "tenho 1 punicao", "tenho penalidade", "tenho punicao", "tenho alguma punicao", "tenho alguma penalidade", "cumpri a penalidade", "cumpri a punicao", "minha penalidade", "minha punicao", "qual penalidade", "qual punicao"] },
    { id: "finishPosition", family: "position", idioms: ["onde vou terminar", "onde eu termino", "posicao final", "onde vou chegar", "em que posicao vou terminar", "em que posicao termino", "onde acabo", "onde vou acabar", "em que lugar termino", "em que lugar vou terminar", "em que lugar acabo", "em que lugar vou acabar", "em que posicao acabo"] },
    { id: "canPush", family: "advice", idioms: ["posso acelerar", "posso atacar", "posso forcar", "posso puxar", "posso empurrar", "posso subir o ritmo", "devo acelerar", "devo atacar", "posso apertar"] },
    { id: "paceVerdict", family: "advice", idioms: ["meu ritmo esta bom", "meu ritmo ta bom", "o meu ritmo esta bom", "como esta meu ritmo", "como esta o meu ritmo", "estou rapido", "to rapido", "estou lento", "estou no ritmo", "estou a andar bem"] },
    { id: "extendStint", family: "advice", idioms: ["esticar o stint", "2 voltas a mais", "mais 2 voltas", "esticar 1 volta", "esticar 2 voltas", "alongar o stint", "prolongar o stint", "posso esticar", "ficar mais tempo na pista", "ficar mais tempo fora", "1 volta a mais", "mais 1 volta", "adiar a parada", "adiar a paragem", "ate onde posso ir", "quantas voltas posso dar", "quantas voltas posso fazer", "quantas voltas eu posso", "quantas voltas ainda posso", "quantas voltas consigo fazer", "quantas voltas consigo dar", "quantas voltas eu consigo", "quantas voltas da pra fazer", "quantas voltas da para fazer", "posso fazer quantas voltas", "quantas voltas com o que resta", "quantas voltas de autonomia"] },
    { id: "adviseTc", family: "advice", idioms: ["que tc eu coloco", "qual tc", "mais tc", "menos tc", "subo o tc", "baixo o tc", "o tc esta bom", "conselho de tc", "que tc ponho", "controle de tracao"] },
    { id: "adviseAbs", family: "advice", idioms: ["que abs eu coloco", "qual abs", "mais abs", "menos abs", "subo o abs", "baixo o abs", "o abs esta bom", "conselho de abs", "que abs ponho"] },
    { id: "adviseBias", family: "advice", idioms: ["que balanco de freio", "qual balanco de freio", "que distribuicao de freio", "mexo no balanco", "balanco para frente", "balanco para tras", "o balanco esta bom", "conselho de balanco"] },
    { id: "adviseMap", family: "advice", idioms: ["que mapa eu coloco", "qual mapa", "que mapa de motor", "troco de mapa", "conselho de mapa", "que mapa ponho"] },
    { id: "adviseWheel", family: "advice", idioms: ["o que mudo no volante", "o que ajusto no volante", "ajustes do volante", "o que devo ajustar", "a eletronica", "o que ajusto na eletronica"] },
    { id: "whyLock", family: "advice", idioms: ["por que travo", "por que eu travo", "estou travando", "travo as rodas", "as rodas travam", "travamentos", "estou a bloquear", "bloqueio das rodas", "por que as rodas travam"] },
    { id: "canOvertake", family: "advice", idioms: ["posso ultrapassar", "posso passar ele", "consigo passar", "consigo ultrapassar", "vou alcancar ele", "ultrapassagem", "posso passa lo", "consigo passa lo"] },
    { id: "undercut", family: "advice", idioms: ["undercut", "overcut", "o undercut", "o overcut", "parar antes dele", "entrar antes dele", "ficar fora mais que ele"] },
    { id: "gearing", family: "advice", idioms: ["marchas muito longas", "marchas muito curtas", "relacoes muito longas", "relacoes muito curtas", "cambio muito longo", "cambio muito curto", "bato no limitador", "o limitador", "minhas marchas", "as minhas mudancas"] },
    { id: "repeat", family: "command", exact: ["repete", "repita", "pode repetir", "repete por favor", "repete ai", "como", "o que", "que", "hein", "de novo", "nao entendi", "fala de novo"] },
    { id: "mute", family: "command", exact: ["silencio", "quieto", "fica quieto", "fica calado", "calado", "cala a boca", "cala boca", "mudo"] },
    { id: "rateUseful", family: "rate", exact: ["util", "muito util", "boa informacao", "boa info"] },
    { id: "rateUseless", family: "rate", exact: ["inutil", "nao serve", "nao ajuda", "nao foi util"] },
    { id: "rateLate", family: "rate", exact: ["tarde demais", "muito tarde", "atrasado"] },
    { id: "rateWrong", family: "rate", exact: ["errado", "falso", "nao e verdade", "ta errado", "esta errado"] },
  ],
  ru: slavicDefs(RU, "ru"),
  pl: slavicDefs(PL, "pl"),
  nl: slavicDefs(NL, "nl"),
};

/**
 * Lexique écrit en orthographe normale → formes normalisées, comme la phrase entendue
 * (« кто на первом месте » → « kto na 1 meste »). « шин* » garde son astérisque.
 */
function slavicDefs(L: OwnLex, lang: string): Def[] {
  const list = (xs?: string[]) => xs && [...new Set(xs.map((x) => normalize(x, lang)))];
  return L.intents.map((d) => ({
    id: d.id as AnswerIntent,
    family: d.family,
    ...(d.idioms ? { idioms: list(d.idioms) } : {}),
    ...(d.subjects ? { subjects: list(d.subjects) } : {}),
    ...(d.cues ? { cues: list(d.cues) } : {}),
    ...(d.exact ? { exact: list(d.exact) } : {}),
  }));
}

/** Paires de familles qui ne rendent pas une question ambiguë. */
const BENIGN = new Set(["fuel|remaining", "gap|pit", "pit|tyres", "tyres|weather", "gap|rival", "gap|position", "pit|traffic", "advice|pace", "advice|pit", "advice|command", "advice|fuel", "advice|tyres", "advice|brakes", "advice|rival", "advice|gap", "advice|status"]);
const benign = (a: string, b: string) => a === b || BENIGN.has([a, b].sort().join("|"));

const tokenSet = (s: string) => new Set(s.split(" "));
/** Mot présent ; « shin* » : un mot qui commence ainsi (déclinaisons russes et polonaises). */
const hasWord = (toks: Set<string>, w: string) =>
  w.endsWith("*") ? [...toks].some((x) => x.startsWith(w.slice(0, -1))) : toks.has(w);

const answerLists = new Map<string, { yes: ReadonlySet<string>; no: ReadonlySet<string> }>();

/** Phrases entières qui valent une réponse dans cette langue : oui (accusés « ok », « reçu » compris), non. */
export function answerPhrases(lang: string): { yes: ReadonlySet<string>; no: ReadonlySet<string> } {
  const l = T[lang.slice(0, 2)] ? lang.slice(0, 2) : "en";
  let found = answerLists.get(l);
  if (!found) {
    const of = (...ids: AnswerIntent[]) => new Set(T[l].filter((d) => ids.includes(d.id)).flatMap((d) => d.exact ?? []));
    answerLists.set(l, (found = { yes: of("yes", "ackBox"), no: of("no") }));
  }
  return found;
}

function score(def: Def, norm: string, toks: Set<string>): number {
  if (def.exact) return def.exact.includes(norm) ? 200 : 0;
  let best = 0;
  for (const idiom of def.idioms ?? []) {
    const multi = idiom.includes(" ");
    const hit = multi ? ` ${norm} `.includes(` ${idiom} `) : toks.has(idiom);
    if (hit) best = Math.max(best, 100 + 10 * (idiom.split(" ").length - 1));
  }
  const subj = (def.subjects ?? []).some((w) => hasWord(toks, w));
  const cue = (def.cues ?? []).some((w) => (w.includes(" ") ? ` ${norm} `.includes(` ${w} `) : hasWord(toks, w)));
  const base = best > 0 ? best : subj && cue ? 70 : subj ? 40 : 0;
  return best > 0 && subj ? base + 10 : base;
}

// ── Entités ──────────────────────────────────────────────────────────────────

export function extractEntities(norm: string, lang: string): Entities {
  const e: Entities = {};
  const n = ` ${norm} `;
  const slavic = OWN[lng(lang)];
  if (slavic) return slavicEntities(n, lang, slavic);
  if (/ (hypercars?|hyper|lmh|lmdh) /.test(n)) e.cls = "Hypercar";
  else if (/ (lmp ?2|l m p ?2) /.test(n)) e.cls = "LMP2";
  else if (/ (lmp ?3|l m p ?3) /.test(n)) e.cls = "LMP3";
  else if (/ (lm ?gt ?3|gt ?3|g t ?3) /.test(n)) e.cls = "GT3";
  else if (/ (gte|g t e) /.test(n)) e.cls = "GTE";
  // « NASCAR » = la Camaro ; le live ne donne que l'équipage (« Hendrick Motorsport 2023 #24:LM »),
  // pas le modèle : on vise sa classe, exacte tant que la Camaro y est seule (LMU 1.5).
  else if (/ (innovative|nascar|nascars|camaro|garage 56|stock ?cars?) /.test(n)) e.cls = "Innovative";
  if (/ (au general|general|overall|absolu|gesamt|insgesamt|en la general|generale|assoluta|assoluto|geral|na geral|no geral) /.test(n)) e.overall = true;
  const pm =
    / p ?(\d{1,2}) /.exec(n) ??
    / (?:position|place|posicion|puesto|platz|rang|posizione|posicao|lugar) (\d{1,2}) /.exec(n) ??
    / (\d{1,2}) ?(?:e|eme|er|th|st|nd|rd|ter|te|º|ª) /.exec(n);
  if (pm) e.pos = Number(pm[1]);
  else {
    const ord = ORDINALS[lng(lang)];
    const word = norm.split(" ").find((w) => ord[w] !== undefined);
    if (word) e.pos = ord[word];
  }
  const cm = / (?:la|le|numero|number|no|nummer|#|voiture|car|coche|auto|wagen|el|der|die|das|the|macchina|vettura|carro) (\d{1,3}) /.exec(n) ??
    // « o 14 » en portugais seulement (« o » = « ou » en espagnol et en italien).
    (lng(lang) === "pt" ? / o (\d{1,3}) /.exec(n) : null);
  if (cm) e.carNo = cm[1];
  const lm = / (?:tour|lap|vuelta|runde|giro|volta) (\d{1,3}) /.exec(n);
  if (lm) e.lap = Number(lm[1]);
  return e;
}

function slavicEntities(n: string, lang: string, L: OwnLex): Entities {
  const e: Entities = {};
  const first = (list: RegExp[]) => {
    for (const re of list) {
      const m = re.exec(n);
      if (m) return m[1];
    }
    return undefined;
  };
  const cls = L.entity.classes.find(([, re]) => re.test(n));
  if (cls) {
    e.cls = cls[0];
    // « GT 3 », « эл эм пэ два » : ce chiffre n'est pas une position.
    n = n.replace(cls[1], " ");
  }
  if (L.entity.overall.test(n)) e.overall = true;
  const pos = first(L.entity.pos);
  if (pos) e.pos = Number(pos);
  else {
    const ord = ORDINALS[lng(lang)];
    const word = n.trim().split(" ").find((w) => ord[w] !== undefined);
    if (word) e.pos = ord[word];
  }
  const no = first(L.entity.carNo);
  if (no) e.carNo = no;
  const lap = first(L.entity.lap);
  if (lap) e.lap = Number(lap);
  return e;
}

// ── Alertes « préviens-moi quand… » ──────────────────────────────────────────

const WATCH_TRIGGERS: Record<string, string[]> = {
  fr: ["previens moi", "previens", "dis moi quand", "dis moi des que", "avertis moi", "alerte moi", "signale moi", "fais moi signe", "tiens moi au courant", "annonce moi quand", "surveille derriere", "surveille l ecart derriere", "surveille celui de derriere", "surveille la voiture de derriere"],
  en: ["let me know when", "tell me when", "warn me when", "alert me when", "notify me when", "let me know if", "tell me if", "warn me if", "tell me every time", "warn me every time", "let me know every time", "tell me whenever", "warn me whenever", "let me know whenever", "always tell me when", "always warn me when", "watch the gap behind", "watch the car behind"],
  es: ["avisame cuando", "avisame si", "dime cuando", "alertame cuando", "avisa cuando", "avisame siempre", "avisame cada vez", "vigila detras", "vigila atras"],
  de: ["sag mir wenn", "sag mir bescheid wenn", "sag bescheid wenn", "warn mich wenn", "melde dich wenn", "gib mir bescheid wenn", "sag mir jedes mal", "warn mich jedes mal", "sag mir immer", "warn mich immer"],
  it: ["dimmi quando", "avvisami quando", "avvisami se", "fammi sapere quando", "fammi sapere se", "avvertimi quando", "avvertimi se", "segnalami quando", "avvisami ogni volta", "dimmi ogni volta", "avvisami sempre", "controlla dietro"],
  pt: ["me avisa quando", "me avise quando", "avisa me quando", "avise me quando", "avisa me se", "me avisa se", "me avise se", "avisa quando", "avisa se", "me fala quando", "me diz quando", "me diga quando", "me alerta quando", "me alerte quando", "me avisa toda vez", "me avisa sempre", "avisa me sempre", "avisa me toda vez", "avisa me cada vez"],
  ru: RU.triggers.map((x) => normalize(x, "ru")),
  pl: PL.triggers.map((x) => normalize(x, "pl")),
  nl: NL.triggers.map((x) => normalize(x, "nl")),
};

const W = {
  time: /(\d+) ?(minutes?|min|minutos?|minuten?|minut[oi])/,
  laps: /(\d+) ?(tours?|laps?|vueltas?|runden?|gir[oi]|voltas?)/,
  secs: /(\d+(?:[.,]\d+)?) ?(secondes?|seconds?|sec|segundos?|sekunden?|second[oi])/,
  fuel: / (essence|carburant|fuel|gasolina|combustible|sprit|benzin|kraftstoff|autonomie|range|autonomia|reichweite|benzina|carburante|combustivel) /,
  pit: / (s arrete|arrete|au stand|aux stands|rentre|pits|pit|boxes|box|boxt|para|entra|reinkommt|stoppt|boxen|rientra|si ferma|ferma|parar|entrar|entra no box|vai pro box) /,
  rain: / (pluie|pleut|pleuvoir|rain|rains|raining|lluvia|llueve|llueva|llover|regen|regnet|pioggia|piove|piovere|piovera|chuva|chove|chover|chovendo) /,
  ahead: / (devant|ahead|in front|delante|vor mir|vorne|davanti|frente) /,
  behind: / (derriere|behind|detras|hinter mir|hinten|dietro|atras|tras) /,
  leader: / (leader|premier|en tete|first|lider|primero|fuhrende|erster|primo|in testa|primeiro) /,
};

const CHARGE_BATTERY = / (batterie|battery|bateria|batteria|akku|hybride?|hibrid[oa]|ibrido) /;
const CHARGE_ENERGY = / (energie|energy|energia) /;
const CHARGE_BELOW =
  / (?:sous|en dessous d[eu]s?|au dessous d[eu]s?|moins de|under|below|less than|menos d[eo]|por debajo del?|debajo del?|baje? del?|unter|weniger als|sotto|al di sotto del?|meno del?|abaixo d[eo]s?)(?: (?:les|los|il|l|el|the|die|os|of))? (\d{1,3}) /;
const CHARGE_ABOVE =
  / (?:au dessus d[eu]s?|plus de|depasse|above|over|more than|por encima del?|encima del?|mas del?|supere|uber|mehr als|sopra|al di sopra del?|piu del?|supera|acima d[eo]s?|mais d[eo]|passar? d[eo]s?)(?: (?:les|los|il|l|el|the|die|os|of))? (\d{1,3}) /;
const CHARGE_FULL = / (pleine|chargee|full|charged|llena|cargada|voll|geladen|piena|carica|cheia|carregada) /;
const CHARGE_EMPTY = / (vide|empty|flat|vacia|leer|scarica|vuota|vazia) /;
const PCT_WORD = / (pour ?cent|percent|per cent|por ciento|prozent|per cento|por cento) /;
/** Pourcentage d'autre chose (usure, freins, essence) : pas la batterie. */
const CHARGE_NOT =
  / (pneus?|gommes?|usure|tyres?|tires?|wear|neumaticos?|desgaste|reifen|verschleiss|gomm[ea]|usura|freins?|plaquettes?|brakes?|pads?|frenos?|bremsen?|freni|freios?|degats?|damage) /;
/** Un écart est en cause (sinon « sous 1,7 bar » devenait « écart sous une seconde »). */
const GAP_WORD = / (ecarts?|gap|distancia|diferencia|abstand|distacco|distanza|diferenca|second[aeoi]s?|secondes?|seconds?|segundos?|sekunden?|dixiemes?|tenths?) /;

const TYRE_WEAR_Q = / (usure|wear|desgaste|verschleiss|abnutzung|usura) /;
const TYRE_WORD_Q = / (pneus?|tyres?|tires?|neumaticos?|reifen|gomm[ea]|pneumatici) /;

/** Motifs d'alerte des langues latines et germaniques ; russe et polonais ont les leurs. */
const WATCH_BASE: WatchLex = {
  ...W,
  battery: CHARGE_BATTERY,
  energy: CHARGE_ENERGY,
  below: CHARGE_BELOW,
  above: CHARGE_ABOVE,
  full: CHARGE_FULL,
  empty: CHARGE_EMPTY,
  pct: PCT_WORD,
  notCharge: CHARGE_NOT,
  gapWord: GAP_WORD,
  less: / (moins d|less than|menos de|weniger als|sous|under|meno di|sotto) /,
  end: / (fin|end|final|ende|fine|fim) /,
};
const watchLex = (lang: string): WatchLex => OWN[lng(lang)]?.watch ?? WATCH_BASE;

/** Seuil de batterie ou d'énergie (« sous 30 % », « au-dessus de 95 % »), ou null. */
function parseCharge(n: string, L: WatchLex): WatchSpec | null {
  const of = L.battery.test(n) ? "battery" : L.energy.test(n) ? "energy" : undefined;
  if (L.notCharge.test(n) || L.fuel.test(n) || (!of && !L.pct.test(n))) return null;
  const pct = (m: RegExpExecArray | null) => (m && Number(m[1]) <= 100 ? Number(m[1]) : undefined);
  let below = pct(L.below.exec(n));
  let above = pct(L.above.exec(n));
  if (below == null && above == null) {
    const bare = pct(/ (\d{1,3}) /.exec(n));
    if (bare != null) below = bare;
    else if (of && L.full.test(n)) above = 95;
    else if (of && L.empty.test(n)) below = 10;
    else return null;
  }
  return { kind: "charge", ...(of ? { of } : {}), ...(below != null ? { below } : {}), ...(above != null ? { above } : {}) };
}

export function isWatchRequest(norm: string, lang: string): boolean {
  const n = ` ${norm} `;
  if (OWN[lng(lang)]?.notTrigger.test(n)) return false;
  return (WATCH_TRIGGERS[lng(lang)] ?? WATCH_TRIGGERS.en).some((t) => n.includes(` ${t} `));
}

/** Lit la condition d'une alerte ; null si non comprise. */
export function parseWatch(norm: string, ent: Entities, lang = "en"): WatchSpec | null {
  const L = watchLex(lang);
  const n = ` ${norm} `;
  const secs = L.secs.exec(n);
  if (L.pit.test(n) && (ent.carNo || ent.pos || L.ahead.test(n) || L.behind.test(n) || L.leader.test(n))) {
    const target = ent.carNo || ent.pos ? "entity" : L.leader.test(n) ? "leader" : L.behind.test(n) ? "behind" : "ahead";
    return { kind: "rivalPit", target };
  }
  if (L.rain.test(n)) return { kind: "rain" };
  // « 2 tours d'énergie » : autonomie ; sinon un pourcentage de batterie ou d'énergie.
  if (L.energy.test(n) && L.laps.test(n)) return { kind: "fuelLaps", laps: Number(L.laps.exec(n)![1]) };
  const charge = secs || L.time.test(n) ? null : parseCharge(n, L);
  if (charge) return charge;
  if (L.fuel.test(n)) {
    const m = L.laps.exec(n) ?? / (\d+) /.exec(n);
    return { kind: "fuelLaps", laps: m ? Number(m[1]) : DEFAULTS.fuelLaps };
  }
  const t = L.time.exec(n);
  if (t) return { kind: "timeLeft", minutes: Number(t[1]) };
  if (L.halfHour?.test(n)) return { kind: "timeLeft", minutes: 30 };
  const h = L.hours?.exec(n);
  if (h) return { kind: "timeLeft", minutes: 60 * Number(h[1] ?? 1) };
  const l = L.laps.exec(n);
  if (l) return { kind: "lapsLeft", laps: Number(l[1]) };
  const gapTalk = L.gapWord.test(n) || L.ahead.test(n) || L.behind.test(n);
  if (secs || (gapTalk && L.less.test(n))) {
    const s = secs ? Number(secs[1].replace(",", ".")) : DEFAULTS.gapS;
    return L.behind.test(n) ? { kind: "gapBehind", seconds: s } : { kind: "gapAhead", seconds: s };
  }
  // « Surveille derrière » sans chiffre : le seuil par défaut.
  if (/^ ?(?:surveille|watch the (?:gap|car) behind|vigila|controlla) ?/.test(n) && L.behind.test(n)) return { kind: "gapBehind", seconds: DEFAULTS.gapS };
  if (L.end.test(n)) return { kind: "timeLeft", minutes: DEFAULTS.timeLeftMin };
  return null;
}

// ── Commandes d'action (menu des stands, réveil, note vocale) ───────────────
// Motifs stricts (verbe d'action obligatoire) : une question sur les pneus ou le
// carburant ne doit jamais régler le menu des stands.

const PIT_RX: Record<string, [PitCmd, RegExp][]> = {
  fr: [
    ["pitFuelEnd", /(^| )(plein jusqu a la fin|(mets|met|prepare|prevois|box) .*(carburant|essence|energie|plein) .*(fin|finir))( |$)/],
    ["pitFuelAdd", /(^| )(ajoute|rajoute|mets) \d+ ?(l|litre|litres)( |$)/],
    ["pitEnergy", /(^| )((mets|regle|passe) .*energie .*\d+|energie (a )?\d+ ?(%|pour ?cent)?$)/],
    ["pitTyresAll", /(^| )((change|mets|monte) (les |des )?(quatre|4) pneus|(quatre|4) pneus neufs|mets des pneus neufs|change tous les pneus)( |$)/],
    ["pitTyresNone", /(^| )(pas de pneus|garde les pneus|ne change pas les pneus|aucun pneu)( |$)/],
    ["pitTyresFront", /(^| )(change|mets|monte) (les |des )?pneus avant( |$)/],
    ["pitTyresRear", /(^| )(change|mets|monte) (les |des )?pneus arriere( |$)/],
    ["pitWet", /^(box )?(mets|monte|passe) (moi )?(des |les )?(pneus )?pluie( |$)/],
    ["pitDry", /^(box )?(mets|monte|passe) (moi )?(des |les )?(pneus )?(slicks|secs)( |$)/],
    ["pitRepairAll", lexOf("fr").repairAll],
    ["pitRepairBody", lexOf("fr").repairBody],
    ["pitRepairNone", lexOf("fr").repairNone],
    ["pitServePenalty", /^(box )?(purge|sers|fais) (la |ma )?penalite( |$)/],
    ["pitUndo", /(^| )(annule (le |mon )?dernier ordre|annule (le |la )?(reglage|changement) du stand|oublie (le |mon )?dernier ordre)( |$)/],
    ["pitPlan", /(^| )(programme du stand|plan d arret|plan de l arret|menu des stands|qu est ce qu on fait au stand|reglages du stand)( |$)/],
  ],
  en: [
    ["pitFuelEnd", /(^| )((fuel|fill|energy) (it )?(up )?to the (end|finish)|fill to finish)( |$)/],
    ["pitFuelAdd", /(^| )add \d+ ?(l|litres?|liters?)( |$)/],
    ["pitEnergy", /(^| )(set )?(virtual )?energy (to )?\d+/],
    ["pitTyresAll", /(^| )((change|fit) (all )?(four|4) (tyres|tires)|(four|4) new (tyres|tires)|fit new (tyres|tires)|change all (the )?(tyres|tires))( |$)/],
    ["pitTyresNone", /(^| )(no (tyres|tires)|keep the (tyres|tires)|don t change the (tyres|tires))( |$)/],
    ["pitTyresFront", /(^| )(change|fit) (the )?front (tyres|tires)( |$)/],
    ["pitTyresRear", /(^| )(change|fit) (the )?rear (tyres|tires)( |$)/],
    ["pitWet", /(^| )(fit|put on|give me) (the )?(wets|wet (tyres|tires)|rain (tyres|tires))( |$)/],
    ["pitDry", /(^| )(fit|put on|give me) (the )?(slicks|dry (tyres|tires))( |$)/],
    ["pitRepairAll", lexOf("en").repairAll],
    ["pitRepairBody", lexOf("en").repairBody],
    ["pitRepairNone", lexOf("en").repairNone],
    ["pitServePenalty", /^(box )?serve (the |my )?penalty( |$)/],
    ["pitUndo", /(^| )(undo (the |my )?last (order|pit order|change)|cancel (the |my )?last (order|pit order))( |$)/],
    ["pitPlan", /(^| )(pit plan|pit stop plan|what are the pit actions|what s the pit plan)( |$)/],
  ],
  es: [
    ["pitFuelEnd", /(^| )((pon|carga|mete) .*(combustible|gasolina|energia) .*(final|terminar))( |$)/],
    ["pitFuelAdd", /(^| )(anade|agrega|pon) \d+ ?(l|litros?)( |$)/],
    ["pitEnergy", /(^| )(pon|ajusta) .*energia .*\d+/],
    ["pitTyresAll", /(^| )((cambia|pon) (los )?(cuatro|4) neumaticos|(cuatro|4) neumaticos nuevos|pon neumaticos nuevos)( |$)/],
    ["pitTyresNone", /(^| )(sin neumaticos|no cambies los neumaticos|manten los neumaticos)( |$)/],
    ["pitTyresFront", /(^| )(cambia|pon) (los )?neumaticos delanteros( |$)/],
    ["pitTyresRear", /(^| )(cambia|pon) (los )?neumaticos traseros( |$)/],
    ["pitWet", /^(pon|monta) (los )?(neumaticos de )?lluvia( |$)/],
    ["pitDry", /^(pon|monta) (los )?(slicks|neumaticos de seco)( |$)/],
    ["pitRepairAll", lexOf("es").repairAll],
    ["pitRepairBody", lexOf("es").repairBody],
    ["pitRepairNone", lexOf("es").repairNone],
    ["pitServePenalty", /^(cumple|cumplir) (la |mi )?penalizacion( |$)/],
    ["pitUndo", /(^| )(anula (la |mi )?ultima orden|deshaz (la |mi )?ultima orden)( |$)/],
    ["pitPlan", /(^| )(plan de parada|menu de boxes|que hacemos en boxes)( |$)/],
  ],
  de: [
    ["pitFuelEnd", /(^| )((tank|sprit|energie) bis (zum ende|ins ziel)|voll bis zum ende)( |$)/],
    ["pitFuelAdd", /(^| )\d+ ?(l|liter) (nachtanken|dazu|mehr)( |$)/],
    ["pitEnergy", /(^| )energie (auf )?\d+/],
    ["pitTyresAll", /(^| )((alle )?(vier|4) (neue )?reifen|neue reifen drauf|alle reifen wechseln)( |$)/],
    ["pitTyresNone", /(^| )(keine reifen|reifen nicht wechseln|reifen drauf lassen)( |$)/],
    ["pitTyresFront", /(^| )(vorderreifen wechseln|neue vorderreifen)( |$)/],
    ["pitTyresRear", /(^| )(hinterreifen wechseln|neue hinterreifen)( |$)/],
    ["pitWet", /(^| )(regenreifen drauf|auf regenreifen)( |$)/],
    ["pitDry", /(^| )(slicks drauf|auf slicks)( |$)/],
    ["pitRepairAll", lexOf("de").repairAll],
    ["pitRepairBody", lexOf("de").repairBody],
    ["pitRepairNone", lexOf("de").repairNone],
    ["pitServePenalty", /(^| )(strafe absitzen|strafe abbussen)( |$)/],
    ["pitUndo", /(^| )(letzten befehl (zurucknehmen|ruckgangig|stornieren)|mach den letzten befehl ruckgangig)( |$)/],
    ["pitPlan", /(^| )(boxenplan|was machen wir an der box|boxenstopp plan)( |$)/],
  ],
  it: [
    ["pitFuelEnd", /(^| )((metti|carica) .*(benzina|carburante|energia) .*(fine|finire)|pieno fino alla fine)( |$)/],
    ["pitFuelAdd", /(^| )(aggiungi|metti) \d+ ?(l|litri)( |$)/],
    ["pitEnergy", /(^| )(metti|imposta) .*energia .*\d+/],
    ["pitTyresAll", /(^| )((cambia|monta) (le )?(quattro|4) gomme|(quattro|4) gomme nuove|monta gomme nuove)( |$)/],
    ["pitTyresNone", /(^| )(niente gomme|non cambiare le gomme|tieni le gomme)( |$)/],
    ["pitTyresFront", /(^| )(cambia|monta) (le )?gomme anteriori( |$)/],
    ["pitTyresRear", /(^| )(cambia|monta) (le )?gomme posteriori( |$)/],
    ["pitWet", /^(monta|metti) (le )?(gomme da )?pioggia( |$)/],
    ["pitDry", /^(monta|metti) (le )?(slick|gomme da asciutto)( |$)/],
    ["pitRepairAll", lexOf("it").repairAll],
    ["pitRepairBody", lexOf("it").repairBody],
    ["pitRepairNone", lexOf("it").repairNone],
    ["pitServePenalty", /^(sconta|scontare) (la )?penalita( |$)/],
    ["pitUndo", /(^| )(annulla (l )?ultimo ordine|annulla l ultima modifica)( |$)/],
    ["pitPlan", /(^| )(piano della sosta|cosa facciamo ai box|menu dei box)( |$)/],
  ],
  pt: [
    ["pitFuelEnd", /(^| )((coloca|poe|bota|abastece) .*(combustivel|gasolina|energia) .*(fim|final|terminar)|(combustivel|gasolina) ate o (fim|final))( |$)/],
    ["pitFuelAdd", /(^| )(coloca|poe|bota|adiciona|acrescenta) \d+ ?(l|litro|litros)( |$)/],
    ["pitEnergy", /(^| )(coloca|poe|bota|ajusta) .*energia .*\d+/],
    ["pitTyresAll", /(^| )((troca|coloca|bota|poe) (os )?(quatro|4) pneus|(quatro|4) pneus novos|(coloca|bota) pneus novos|troca todos os pneus)( |$)/],
    ["pitTyresNone", /(^| )(sem pneus|sem troca de pneus|nao troca os pneus|nao troque os pneus|mantem os pneus|mantenha os pneus)( |$)/],
    ["pitTyresFront", /(^| )(troca|coloca|bota) (os )?pneus dianteiros( |$)/],
    ["pitTyresRear", /(^| )(troca|coloca|bota) (os )?pneus traseiros( |$)/],
    ["pitWet", /^(coloca|poe|bota|monta) (os )?(pneus )?(de )?chuva( |$)/],
    ["pitDry", /^(coloca|poe|bota|monta) (os )?(slicks?|pneus de seco|pneus slick)( |$)/],
    ["pitRepairAll", lexOf("pt").repairAll],
    ["pitRepairBody", lexOf("pt").repairBody],
    ["pitRepairNone", lexOf("pt").repairNone],
    ["pitServePenalty", /^(cumpre|cumprir|paga|pagar) (a )?(penalidade|punicao)( |$)/],
    ["pitUndo", /(^| )(cancela (a |o )?ultima ordem|cancela (a )?ultima alteracao|desfaz (a )?ultima ordem)( |$)/],
    ["pitPlan", /(^| )(plano de parada|plano do pit|o que vamos fazer no box|o que a gente faz no box|menu do box|menu dos boxes)( |$)/],
  ],
  ru: withRepairs(RU.pit, "ru"),
  pl: withRepairs(PL.pit, "pl"),
  nl: withRepairs(NL.pit, "nl"),
};

/** Les motifs de réparation vivent dans `pitRequest.ts`. */
function withRepairs(list: [PitCmd, RegExp][], lang: string): [PitCmd, RegExp][] {
  const L = lexOf(lang);
  return [...list, ["pitRepairAll", L.repairAll], ["pitRepairBody", L.repairBody], ["pitRepairNone", L.repairNone]];
}

/** Question plutôt qu'ordre (« ai-je purgé ma pénalité ? ») : jamais une commande. */
const ASKING = /(^| )(ai je|est ce que|j ai|do i|have i|did i|tengo|he|habe ich|hab ich|ho|devo|dois je|faut il|should i|need|tenho|eu tenho)( |$)/;

/**
 * Constat météo ou carburant (« la pluie arrive », « la benzina è sufficiente ») : jamais
 * un ordre de stand, même si un mot de pneus ou d'essence y figure.
 */
const STATEMENT =
  /(^| )(pluie|pioggia|rain|lluvia|regen|chuva|orage|averse|benzina|essence|fuel|carburant|gasolina|sprit|combustivel) (arrive|tombe|commence|approche|suffit|tient|e vicina|e sufficiente|sta arrivando|arriva|basta|is coming|coming|starts|is enough|will last|llega|viene|es suficiente|kommt|reicht|esta chegando|chega|vem|e suficiente)( |$)/;

/**
 * Russe, polonais : la négation précède le verbe (« не меняй все четыре шины », « nie
 * tankuj do końca ») ou clôt la phrase (« … не надо »). Pneus niés : on les garde.
 */
function unlessNegated(cmd: PitCmd, re: RegExp, norm: string, lang: string): PitCmd | null {
  if (cmd === "pitTyresNone" || cmd === "pitRepairNone" || cmd === "pitPlan") return cmd;
  // Néerlandais : la négation suit le verbe et son complément (« los de straf niet in »).
  if (lng(lang) === "nl") return !dutchNegated(norm) ? cmd : /^pit(Tyres|Wet|Dry)/.test(cmd) ? "pitTyresNone" : null;
  const at = re.exec(norm)?.index ?? 0;
  const no = /(^| )(ne|nie)( \w+)? ?$/.test(norm.slice(0, at + 1)) || / (ne nado|ne nuzhno|nie trzeba|nie potrzeba)$/.test(norm);
  if (!no) return cmd;
  return /^pit(Tyres|Wet|Dry)/.test(cmd) ? "pitTyresNone" : null;
}

/** « 40 литров, (нет) лучше 50 » : « лучше » reprend une quantité, il ne demande pas un conseil (D-140). */
const RATHER_RU = / luchshe (?=\d)/;

/** Commande du menu des stands dite à la voix, ou null. */
export function parsePitCommand(said: string, lang: string): PitCmd | null {
  // Gallons lus comme des litres ; la quantité est convertie à l'exécution, sur la phrase dite.
  const norm = gallonsAsLitres(said, lang);
  const rx = routeLex(lang);
  const slavic = OWN[lng(lang)];
  // « Ik kom over 3 ronden binnen » : la mention du tour passait pour un constat.
  const judged = announcesLaterStop(norm, lang) ? withoutLapMention(norm) : norm;
  if (rx.asking.test(` ${/\d.* luchshe \d/.test(judged) ? judged.replace(RATHER_RU, " ") : judged} `)) {
    // « Какой план на пит-стоп ? » : relire le plan reste permis, jamais le changer.
    return slavic?.pit.some(([cmd, re]) => cmd === "pitPlan" && re.test(norm)) ? "pitPlan" : null;
  }
  if (rx.statement.test(judged)) return null;
  let legacy: PitCmd | null = null;
  for (const [cmd, re] of PIT_RX[lng(lang)] ?? PIT_RX.en)
    if (re.test(norm)) {
      legacy = slavic ? unlessNegated(cmd, re, norm, lang) : cmd;
      break;
    }
  // « Charge le plan d'arrêt » : appliquer le plan, pas le relire.
  const applyPlan = (NEXT_STOP[lng(lang)] ?? NEXT_STOP.en).apply.test(` ${norm} `);
  if (legacy === "pitPlan" && applyPlan) return "pitNextStop";
  if (legacy === "pitPlan" || legacy === "pitUndo") return legacy;
  // Question, condition, constat, autre pilote : jamais un ordre.
  if (notAnOrder(judged, lang)) return applyPlan ? "pitNextStop" : null;
  const order = parsePitOrder(norm, lang);
  // « Prépare le prochain arrêt » : seulement si la phrase ne dit pas quoi y faire
  // (« mets des mediums au prochain arrêt » reste un ordre de pneus).
  if (!orderSize(order) && (applyPlan || isNextStopOrder(norm, lang))) return "pitNextStop";
  if (!order) return legacy;
  // « Не заправляй до конца », « nie dolewaj 20 litrów » : refus, pas une quantité à mettre.
  if (slavic?.refuseFuel.test(` ${norm} `) && orderSize(order) === 1 && order.fuel && order.fuel.kind !== "none") return null;
  // Un seul réglage que la commande simple sait déjà faire : on la garde.
  if (legacy && orderSize(order) === 1 && !order.box && dropCorrections(norm, lang) === norm && simpleCmdOf(order) === legacy) return legacy;
  return "pitOrder";
}

// ── « Prépare le prochain arrêt » (arrêt suivant de la page Stratégie) ──────
// Les pilotes le disent de mille façons : un verbe d'action ET un nom d'arrêt, dans
// n'importe quel ordre (« bereite den nächsten Stopp vor », « le prochain arrêt, tu
// me le prépares »), ou une phrase qui renvoie au plan (« applique la stratégie »,
// « box comme prévu »).
interface NextStopLex {
  verb: RegExp;
  noun: RegExp;
  apply: RegExp;
}

const NEXT_STOP: Record<string, NextStopLex> = {
  fr: {
    verb: / (prepare|prepares|preparez|preparer|prepa|regle|regles|reglez|regler|programme|programmes|programmer|mets|met|mettez|mettre|applique|appliques|appliquez|appliquer|charge|charges|chargez|charger|configure|configures|configurer|cale|cales|caler|lance|enregistre|enregistrer|organise|organiser|pose|poser|valide|valider|occupe toi|prevois|prevoir) /,
    noun: / (le |la |l |mon |ma |notre |au |du )?(prochain|prochaine|prochains) (arret|arrets|stop|pit stop|pit|passage au stand|passage aux stands|passage stand|ravito|ravitaillement|box|entree au stand|entree aux stands)|(arret|stop|ravito|passage au stand) (suivant|prevu|planifie|programme)|(arret|stop|ravito|passage au stand) (d apres|selon|de) (la |le |ma |mon )?(strategie|strat|plan|feuille) /,
    apply: / ((applique|appliquer|appliquez|suis|suivre|charge|charger|chargez|utilise|utiliser|lance|lancer|prends|prendre) (la |le |ma |mon |notre )?(strategie|strat|plan|plan d arret|plan d arrets|feuille de relais)|(selon|d apres|comme dans|suivant) (la |le |ma |mon )?(strategie|strat|plan|feuille de relais)|(arret|stop|box|ravito) comme prevu|comme prevu (au|pour le) (prochain )?(arret|stop)) /,
  },
  en: {
    verb: / (set|setup|set up|prepare|prep|program|programme|apply|load|configure|ready|queue|queue up|line up|sort|sort out|arrange|input|put in|lock in) /,
    noun: / (the |my |our )?(next|following|upcoming|coming) (pit stop|stop|pit|box|stint change|service)|(planned|scheduled) (pit stop|stop|pit)|(pit stop|stop|pit) (from|per|as per|according to) (the |my |our )?(strategy|strat|plan|sheet) /,
    apply: / ((apply|follow|load|use|run|go with|stick to) (the |my |our )?(strategy|strat|plan|pit plan|stint plan|stint sheet)|(as per|per|according to|from|following) (the |my |our )?(strategy|strat|plan|stint sheet)|(stop|pit|box) as planned|as planned (for|at) the next (stop|pit)) /,
  },
  es: {
    verb: / (prepara|preparame|preparad|preparar|configura|configurame|configurar|ajusta|ajustame|ajustar|pon|ponme|poner|aplica|aplicar|carga|cargar|programa|programar|deja|dejame|ten|organiza|organizar|haz|hazme) /,
    noun: / (la |mi |nuestra )?(proxima|siguiente) (parada|entrada a boxes|entrada en boxes|pasada por boxes)|(proximo|siguiente) (pit|pit stop|box|repostaje)|parada (siguiente|prevista|planificada|programada)|parada (segun|de) (la |mi )?(estrategia|plan) /,
    apply: / ((aplica|aplicar|sigue|seguir|carga|cargar|usa|usar) (la |el |mi )?(estrategia|plan|plan de paradas)|(segun|como dice|conforme a) (la |el |mi )?(estrategia|plan)|(parada|box|boxes) como (estaba )?previst[oa]) /,
  },
  de: {
    verb: / (bereite|bereit|vorbereiten|bereitmachen|stell|stelle|einstellen|lade|laden|setz|setze|setzen|programmier|programmiere|programmieren|mach|mache|richte|einrichten|ubernimm|ubernehmen|wende|anwenden|leg|lege|klarmachen|fertigmachen) /,
    noun: / (den |meinen |unseren )?(nachsten|nachste|nachster|kommenden|folgenden) (stopp|stop|boxenstopp|halt|tankstopp|boxenhalt|box)|(geplanten|geplante|geplanter) (stopp|boxenstopp|halt)|(stopp|boxenstopp) (laut|nach|gemass|aus) (der |dem |meiner |meinem )?(strategie|plan) /,
    apply: / ((strategie|plan|boxenplan) (anwenden|ubernehmen|laden|einstellen|befolgen)|(wende|ubernimm|lade|befolge|folge) (die |den |der |dem |meine |meinen )?(strategie|plan)|(laut|nach|gemass) (der |dem |meiner |meinem )?(strategie|plan)|(stopp|box|boxenstopp) wie geplant) /,
  },
  it: {
    verb: / (prepara|preparami|preparate|preparare|imposta|impostami|impostare|applica|applicare|carica|caricare|programma|programmare|metti|mettimi|sistema|sistemare|configura|configurare|organizza|organizzare) /,
    noun: / (la |il |mia |mio )?(prossima|prossimo|successiva|successivo) (sosta|pit|pit stop|stop|rientro ai box|rientro|box)|sosta (successiva|prevista|programmata|pianificata)|sosta (secondo|da|come da) (la |il )?(strategia|piano) /,
    apply: / ((applica|applicare|segui|seguire|carica|caricare|usa|usare) (la |il |mia |mio )?(strategia|piano|piano delle soste)|(secondo|come da|in base a|da) (la |il |mia |mio )?(strategia|piano)|(sosta|box) come previst[oa]) /,
  },
  pt: {
    verb: / (prepara|prepare|preparar|configura|configure|configurar|ajusta|ajuste|ajustar|coloca|coloque|colocar|bota|aplica|aplique|aplicar|carrega|carregue|carregar|programa|programe|programar|organiza|organize|organizar|deixa|deixe|arruma|arrume) /,
    noun: / (a |o |minha |meu |nossa )?(proxima|proximo|seguinte) (parada|pit|pit stop|stop|entrada no box|entrada nos boxes|box)|parada (seguinte|prevista|programada|planejada)|parada (segundo|conforme|de acordo com) (a |o )?(estrategia|plano) /,
    apply: / ((aplica|aplicar|aplique|segue|seguir|siga|carrega|carregar|carregue|usa|usar|use) (a |o |minha |meu )?(estrategia|plano|plano de paradas)|(segundo|conforme|de acordo com|pela|pelo) (a |o |minha |meu )?(estrategia|plano)|(parada|box) como (estava )?(previst[oa]|planejad[oa]|combinad[oa])) /,
  },
  ru: RU.nextStop,
  pl: PL.nextStop,
  nl: NL.nextStop,
};

/** Verbe d'action + nom d'arrêt, dans n'importe quel ordre. */
export function isNextStopOrder(norm: string, lang: string): boolean {
  const L = NEXT_STOP[lng(lang)] ?? NEXT_STOP.en;
  const n = ` ${norm} `;
  return L.apply.test(n) || (L.verb.test(n) && L.noun.test(n));
}

/** Commande simple équivalente à un ordre d'un seul réglage (null : aucune). */
function simpleCmdOf(o: PitOrder): PitCmd | null {
  if (o.fuel) {
    if (o.fuel.kind === "end") return "pitFuelEnd";
    if (o.fuel.kind === "litres" || (o.fuel.kind === "more" && o.fuel.unit === "l")) return "pitFuelAdd";
    if (o.fuel.kind === "pct" || o.fuel.kind === "more") return "pitEnergy";
    return null;
  }
  if (o.adjust?.length) return null;
  if (o.tyres) {
    if (o.tyres.kind === "keep") return "pitTyresNone";
    if (o.tyres.wheels?.length) return null;
    if (o.tyres.axle === "left" || o.tyres.axle === "right") return null;
    if (o.tyres.compound === "wet") return "pitWet";
    if (o.tyres.compound === "dry") return "pitDry";
    if (o.tyres.compound) return null;
    return o.tyres.axle === "front" ? "pitTyresFront" : o.tyres.axle === "rear" ? "pitTyresRear" : "pitTyresAll";
  }
  if (o.repair) return o.repair === "all" ? "pitRepairAll" : o.repair === "body" ? "pitRepairBody" : "pitRepairNone";
  if (o.penalty) return "pitServePenalty";
  return null;
}

const ALARM_RX: Record<string, RegExp> = {
  fr: /(^| )(reveille moi|reveil|rappelle moi)( |$)/,
  en: /(^| )(wake me|alarm|remind me)( |$)/,
  es: /(^| )(despiertame|alarma|recuerdame)( |$)/,
  de: /(^| )(weck mich|wecker|erinnere mich)( |$)/,
  it: /(^| )(svegliami|sveglia|ricordami)( |$)/,
  pt: /(^| )(me acorda|me acorde|despertador|alarme|me lembra|me lembre)( |$)/,
  ru: RU.alarm,
  pl: PL.alarm,
  nl: NL.alarm,
};

const NOTE_RX: Record<string, RegExp> = {
  fr: /(^note |(^| )(note (pour )?(ce|le) virage|enregistre une note|note vocale)( |$))/,
  en: /(^note |(^| )(note for (this|the) corner|record a note|corner note)( |$))/,
  es: /(^nota |(^| )(nota (para )?(esta|la) curva|graba una nota)( |$))/,
  de: /(^notiz |(^| )(notiz (fur )?(diese|die) kurve|notiz aufnehmen)( |$))/,
  it: /(^nota |(^| )(nota (per )?(questa|la) curva|registra una nota)( |$))/,
  pt: /(^nota |(^| )(nota (para |pra )?(esta|essa|a) curva|grava uma nota|grave uma nota|nota de voz)( |$))/,
  ru: RU.note,
  pl: PL.note,
  nl: NL.note,
};

/**
 * « J'ai quelqu'un à gauche ? », « c'est libre à droite ? », « je peux me rabattre ? » :
 * côté + présence (`side` et `who`), ou tournure complète (`alone`). Les mots de `not`
 * (pneus, dégâts, pressions, écart…) écartent la phrase : « dégâts à gauche ? » n'est
 * pas une question de trafic. Garde-fous dans `isSideCheck`.
 */
const SIDE_RX: Record<string, { side: RegExp; who: RegExp; alone: RegExp; not: RegExp; whoOk?: RegExp }> = {
  fr: {
    side: / (gauche|droite|cote|cotes|flanc) /,
    who: / (quelqu 1|quelqu un|qqn|personne|voiture|voitures|caisse|bagnole|monde|libre|degage|clair|seul|passe|rabattre|place) /,
    alone: / (je suis seul|je suis tout seul|suis je seul|on est seul|c est libre|c est degage|je peux me rabattre|je peux rabattre|on peut se rabattre|je me rabats|je peux me decaler) /,
    not: / (pneu|pneus|degat|degats|pression|pressions|frein|freins|roue|roues|aileron|suspension|ligne droite|retro|retros|retroviseur|ecart|ecarts|tour|tours|classement|position) /,
  },
  en: {
    side: / ((on|to|at) (my|the) (left|right)|(my|the) (left|right)|(left|right) (side|clear|free)|(clear|free|anyone|anybody|someone|car) (left|right)|beside me|alongside|next to me|by my side|at my side) /,
    who: / (anyone|anybody|someone|somebody|car|cars|clear|free|alone|traffic|company|room|space|move over|come over|come across) /,
    alone: / (am i alone|am i on my own|am i clear|i m clear|is it clear|can i move over|can i come over|can i come across|can i move across|safe to move over|can i close the door) /,
    not: / (tyre|tyres|tire|tires|damage|pressure|pressures|brake|brakes|wheel|wheels|wing|front left|front right|rear left|rear right|straight|mirror|mirrors|gap|lap|laps|position|behind|ahead|in front|right now|right away) /,
  },
  es: {
    side: / (izquierda|derecha|lado|costado) /,
    who: / (alguien|nadie|coche|coches|auto|autos|carro|carros|libre|despejado|despejada|solo|hueco|cerrarme|cerrar|pasa|meterme) /,
    alone: / (estoy solo|voy solo|esta libre|esta despejado|puedo cerrarme|me puedo cerrar|puedo cerrar|puedo volver a la trazada) /,
    not: / (neumatico|neumaticos|rueda|ruedas|dano|danos|presion|presiones|freno|frenos|goma|gomas|delantera|trasera|delantero|trasero|recta|retrovisor|espejo|diferencia|vuelta|vueltas|posicion) /,
  },
  de: {
    side: / (links|rechts|neben mir|daneben|neben|seite|seiten) /,
    who: / (jemand|niemand|auto|autos|wagen|frei|allein|alleine|platz|klar|ruberziehen|rueberziehen|reinziehen|einscheren) /,
    alone: / (bin ich allein|bin ich alleine|ist es frei|ist frei|alles frei|kann ich ruberziehen|kann ich rueberziehen|kann ich einscheren|kann ich reinziehen) /,
    not: / (reifen|rad|rader|schaden|druck|bremse|bremsen|vorne|hinten|spiegel|abstand|runde|runden|position|flugel) /,
  },
  it: {
    side: / (sinistra|destra|fianco|affianco|accanto|lato|lati) /,
    who: / (qualcuno|nessuno|macchina|macchine|auto|libero|libera|solo|spazio|rientrare|chiudere|passa) /,
    alone: / (sono solo|e libero|e libera|via libera|posso rientrare|posso chiudere|posso stringere) /,
    not: / (gomma|gomme|pneumatico|pneumatici|ruota|ruote|danno|danni|pressione|pressioni|freno|freni|anteriore|posteriore|rettilineo|specchietto|specchietti|distacco|giro|giri|posizione|alettone) /,
  },
  pt: {
    side: / (esquerda|direita|lado|lados) /,
    who: / (alguem|ninguem|carro|carros|livre|limpo|limpa|sozinho|espaco|fechar|passa|vaga) /,
    alone: / (estou sozinho|to sozinho|ta livre|esta livre|ta limpo|esta limpo|ta limpa|esta limpa|posso fechar|posso fechar a porta|posso voltar pra linha|posso voltar para a linha) /,
    not: / (pneu|pneus|roda|rodas|dano|danos|pressao|pressoes|freio|freios|dianteiro|traseiro|dianteira|traseira|reta|retrovisor|espelho|diferenca|volta|voltas|posicao|asa) /,
  },
  ru: RU.side,
  pl: PL.side,
  nl: NL.side,
};
/** Premier mot d'une question d'identité (« qui est à côté de moi au classement ? »). */
const SIDE_WHO_FIRST = new Set(["qui", "who", "whos", "quien", "wer", "chi", "quem", "kto"]);
/** « Wie » : « qui » en néerlandais, mais « comment » en allemand. */
const asksWho = (word: string, lang: string) => SIDE_WHO_FIRST.has(word) || (word === "wie" && lng(lang) === "nl");

/** « Annonce seulement les voitures à côté » : verbe d'annonce ET limite → réglage du spotter. */
const SIDE_TELL =
  / (annonce\w*|signale\w*|dis|parle|previens|avertis|call|calling|tell|telling|announce|announcing|warn|report|reporting|avis[ae]\w*|anunci[ae]\w*|dime|habla|sag|sage|melde|meld|warne|annuncia\w*|avvisa\w*|dimmi|segnala\w*|fala|diga|zeg|waarschuw|mow|zglaszaj|govori|soobschay) /;
const SIDE_LIMIT =
  / (seulement|uniquement|juste|que les|plus les|plus des|only|just|stop|no more|don t|solo|solamente|nur|keine|soltanto|so os|so carros|apenas|somente|alleen|enkel|geen|tylko|tolko) /;
/** La phrase demande bien si quelqu'un est là (« dis-moi juste si j'ai une voiture à côté »). */
const SIDE_ASKS =
  / (si|s il|y a|quelqu 1|quelqu un|j ai|if|whether|is there|there s|anyone|anybody|someone|somebody|hay|alguien|tengo|ob|jemand|se|c e|qualcuno|tem|alguem|als|iemand|czy|ktos|est li|kto to) /;
/** « N'annonce plus les voitures à côté » : le spotter se tait. */
const SIDE_STOP =
  / (plus (?:les|des|de)|stop|no more|don t|keine|nicht|geen|niet|no (?:me|anuncies|avises|digas)|non|nao|pare|nie|ne (?:govori|soobschay|nazyvay)) /;
const SIDE_STOP_NOT = / (seulement|uniquement|que les|only|just|solo|solamente|nur|soltanto|apenas|somente|alleen|enkel|tylko|tolko) /;
/** « Spotter seulement pour les voitures à côté ». */
const SPOTTER_LIMIT = / spotter\w* (?:seulement|uniquement|only|solo|solamente|nur|soltanto|so|apenas|somente|alleen|enkel|tylko|tolko) /;

/** « pour 20 tours », « for 45 minutes » : la distance que lit `fuelHorizonLaps`. */
const FUEL_HORIZON = / (?:pour|for|para|fur|per|durante) \d{1,3} ?(?:tours?|laps?|vueltas?|runden?|giri|giro|voltas?|min\w*|heures?|hours?|h|horas?|stunden?|ore) /;

/** Réglage du spotter sur les voitures à côté : elles seules, ou plus du tout ; null si ce n'en est pas un. */
export function sideSetting(norm: string, lang: string): "spotterSides" | "spotterOff" | null {
  const rx = SIDE_RX[lng(lang)] ?? SIDE_RX.en;
  const n = ` ${norm} `;
  if (norm.split(" ").length > 10 || SIDE_ASKS.test(n) || !rx.side.test(n)) return null;
  if (SPOTTER_LIMIT.test(n)) return "spotterSides";
  if (!SIDE_TELL.test(n)) return null;
  if (SIDE_STOP.test(n) && !SIDE_STOP_NOT.test(n)) return "spotterOff";
  return SIDE_LIMIT.test(n) ? "spotterSides" : null;
}

/**
 * Question « quelqu'un à côté ? » : 2 à 9 mots (12 après « dis-moi si »), aucun chiffre dans la dictée, pas une
 * question d'identité (« qui… »), côté + présence ou tournure complète.
 */
export function isSideCheck(raw: string, norm: string, lang: string): boolean {
  if (/\d/.test(raw)) return false;
  const words = norm.split(" ").filter(Boolean);
  const rx = SIDE_RX[lng(lang)] ?? SIDE_RX.en;
  const n = ` ${norm} `;
  const max = SIDE_ASKS.test(n) && (SIDE_TELL.test(n) || isWatchRequest(norm, lang)) ? 12 : 9;
  if (words.length < 2 || words.length > max || (asksWho(words[0], lang) && !rx.whoOk?.test(norm))) return false;
  if (rx.not.test(n)) return false;
  if (SIDE_TELL.test(n) && SIDE_LIMIT.test(n) && !SIDE_ASKS.test(n)) return false;
  return rx.alone.test(n) || (rx.side.test(n) && rx.who.test(n));
}

/**
 * « Combien de temps pour réparer ? », « l'arrêt dure combien ? » : une durée ET un
 * arrêt ou des réparations. Sans cette règle, « combien de temps » partait sur le
 * temps restant de la course. « Jusqu'à quand », « avant l'arrêt », « il reste » :
 * ce n'est pas la durée de l'arrêt (fenêtre ou fin de course).
 */
const STOP_TIME_RX: Record<string, { time: RegExp; what: RegExp; not: RegExp }> = {
  fr: {
    time: / (combien de temps|combien de secondes|ca prend combien|ca dure combien|dure combien|duree|ca va durer|ca va prendre combien|temps d arret|temps de reparation|temps des reparations) /,
    what: / (repar\w*|arret|arrets|stand|box|stop|pit stop|temps d arret) /,
    not: / (avant|jusqu|reste|restant|perd|perdu|perte|quand) /,
  },
  en: {
    time: / (how long|how much time|how many seconds|how long will|duration|stop time|repair time) /,
    what: / (repair\w*|fix|fixing|pit stop|stop|stationary|in the box|in the pits|pitstop) /,
    not: / (until|before|till|left|remaining|lose|lost|loss|when) /,
  },
  es: {
    time: / (cuanto tiempo|cuantos segundos|cuanto dura|cuanto tarda|cuanto va a durar|duracion) /,
    what: / (repar\w*|parada|box|pits?) /,
    not: / (hasta|antes|queda|quedan|pierdo|perdida|cuando) /,
  },
  de: {
    time: / (wie lange|wie viel zeit|wie viele sekunden|dauer|standzeit|wie lang) /,
    what: / (repar\w*|stopp|boxenstopp|box|stand|standzeit) /,
    not: / (bis|vor dem|noch|verliere|verlust|wann) /,
  },
  it: {
    time: / (quanto tempo|quanti secondi|quanto dura|quanto ci vuole|quanto ci mette|durata) /,
    what: / (ripar\w*|sosta|pit|box|pit stop) /,
    not: / (fino|prima|manca|mancano|perdo|perso|quando) /,
  },
  pt: {
    time: / (quanto tempo|quantos segundos|quanto dura|quanto demora|duracao|tempo de paragem|tempo de parada) /,
    what: / (repar\w*|parada|paragem|box|pit|pit stop|boxes) /,
    not: / (ate|antes|falta|faltam|perco|perda|quando) /,
  },
  ru: RU.stopTime,
  pl: PL.stopTime,
  nl: NL.stopTime,
};

export function isStopTimeQuestion(norm: string, lang: string): boolean {
  const rx = STOP_TIME_RX[lng(lang)] ?? STOP_TIME_RX.en;
  const n = ` ${norm} `;
  return rx.time.test(n) && rx.what.test(n) && !rx.not.test(n);
}

/** Description courte (anglais) de chaque intention — pour l'aiguillage par l'IA. */
export const INTENT_HELP: Partial<Record<AnswerIntent, string>> = {
  status: "full race summary",
  gap: "time gaps to the cars ahead and behind",
  ahead: "who is the car ahead in my class and the gap",
  behind: "who is the car behind in my class and the gap",
  closing: "am I catching the car ahead (closing rate)",
  rival: "nearest rival, class and sector strengths",
  position: "my position",
  classLeader: "who leads the class / the race",
  positionOf: "who is at a given position",
  carInfo: "information about a given car number or driver",
  sessionBest: "fastest lap of the session",
  pace: "my last / best lap and delta",
  stops: "how many pit stops are still needed",
  stopsDone: "how many pit stops I have already made",
  pitWindow: "latest lap to pit (pit window)",
  stopTime: "how long the next pit stop / the repairs will take (current pit menu)",
  pit: "where I would rejoin if I pit now",
  fuel: "fuel level, range and fuel to finish",
  tyreTemp: "tyre temperatures vs working window",
  tyres: "tyre wear and temperature",
  forecast: "weather forecast (rain coming?)",
  weather: "current weather and track temperature",
  traffic: "slower traffic ahead / backmarkers",
  remaining: "laps or time remaining",
  battery: "hybrid battery and virtual energy",
  brakeBias: "brake bias",
  brakeTemp: "brake temperatures front / rear vs the working window of the car's discs",
  coachMe: "driving coaching: the corners where I lose the most time and what to change",
  whereLose: "where on the lap I lose the most time",
  setupTrial: "whether the setup change made during this session is better, worse or the same (lap times and measured car behaviour)",
  brakeWear: "brake pad wear (game data)",
  rivalStops: "pit stops of the class leader or of a given rival: stops made, stint length, next stop, stops left",
  lapPrefEvery: "radio preference: say my lap time every lap",
  lapPrefBest: "radio preference: only my best laps",
  lapPrefNone: "radio preference: no lap times",
  lapPrefAuto: "radio preference: lap times as usual",
  rateUseful: "the driver rates the last radio call as useful",
  rateUseless: "the driver rates the last radio call as useless",
  rateLate: "the driver rates the last radio call as too late",
  rateWrong: "the driver rates the last radio call as wrong",
  tyreChange: "which tyres to change at the next stop, wets or slicks, tyre warm-up cost",
  pressures: "current tyre pressures (all, front or rear) and the lap average",
  penaltyStatus: "do I have a penalty to serve, which one, has it been served",
  lapValid: "is my current lap valid or cancelled (track limits)",
  trackLimits: "how many track limits I have and how many are allowed before a penalty",
  topSpeed: "my top speed (last lap and session)",
  trackRecord: "my personal best ever at this track in this class",
  sectorsVs: "sector times compared with a given rival: where I gain, where I lose",
  finishPosition: "expected finishing position in my class at the current pace",
  canPush: "advice: can I push now (fuel margin, tyre life, tyre temperatures, rivals closing)",
  paceVerdict: "advice: is my pace good compared with my class and my best lap",
  extendStint: "advice: can I extend the stint, until which lap (fuel or energy, tyres, saving)",
  adviseTc: "advice: which traction control level to run (measured wheelspin)",
  adviseAbs: "advice: which ABS level to run (measured lock-ups)",
  adviseBias: "advice: move the brake bias forward or rearward (front vs rear lock-ups)",
  adviseMap: "advice: which engine map (fuel or energy margin)",
  adviseWheel: "advice: what to change on the steering wheel (TC, ABS, brake bias)",
  fuelEnough: "is a quoted amount of fuel or energy (litres, percent) enough for N laps, N minutes or the finish",
  carFeel: "advice: the driver describes the car (front floating, rear sliding): what is measured about it",
  whyLock: "advice: why I lock the wheels, which axle, which corner and what to change",
  canOvertake: "advice: can I overtake the car ahead (pace edge, gap, laps to catch)",
  undercut: "advice: undercut or overcut on the car ahead (fresh tyre gain vs warm-up and gap)",
  gearing: "advice: are my gears too long or too short (rev limiter, top gear use)",
};

// ── Routage ──────────────────────────────────────────────────────────────────

const WHO = / (qui|who|quien|wer|c est qui|ou est|il est ou|elle est ou|ou en est|where is|where s|wheres|donde esta|donde va|wo ist|wo fahrt|chi|dov e|dove e|dove sta|quem|onde esta|onde ta|onde vai|cade) /;

/**
 * Écart avec une place ou une voiture précise (« écart avec P3 », « gap to the 14 ») ;
 * « écart au secteur 2 » ou « au virage 3 » n'en parle pas.
 */
const GAP_TO =
  / (ecart|ecarts|combien (?:avec|sur)|gap|how far|distancia|diferencia|cuanto con|abstand|ruckstand|vorsprung|distacco|distanza|diferenca) /;
const GAP_TO_NOT = / (au dixieme|dixiemes|centiemes?|secteurs?|sectors?|sectores|sektor|sektoren|settore|settori|setor|setores|virage|corner|turn|curva|kurve|tours?|laps?|vueltas?|runden?|giri|giro|voltas?) /;

/**
 * Marqueurs de jugement / conseil (« ça tiendra jusqu'au bout ? », « tu me
 * conseilles quoi ? ») : sans locution précise, la question relève de l'IA, pas
 * d'une lecture de chiffres.
 */
const JUDGMENT =
  / (pourquoi|comment je|comment faire|tiendr\w*|tiennent|tient|jusqu a la fin|jusqu au bout|vaut il mieux|tu penses|tu conseilles|conseil|je devrais|faut il|strategie|why|how do i|how can i|should i|will it last|last until|do you think|advice|strategy|better to|por que|como puedo|deberia|aguanta\w*|crees|consejo|estrategia|warum|wie kann ich|sollte ich|halten|meinst du|strategie|perche|come faccio|come posso|dovrei|conviene|secondo te|pensi|consigli\w*|strategia|durer\w*|regg\w*|fino alla fine|fino in fondo|deveria|voce acha|acha que|conselho|aconselha\w*|recomenda\w*|aguent\w*|vai durar|ate o fim|ate o final|vale a pena|como faco|como eu) /;

/** Demande de silence (ou de moins de radio), par langue. */
const QUIET_RX: Record<string, RegExp> = {
  fr: /\b((?:m|n) annonce plus|(?:ne|me) (?:les )?(?:dis|signale|previens) plus|me parle plus|arrete d annoncer|je (?:ne )?veux plus (?:entendre|d annonces|que tu)|parle moi moins|plus (?:un|1) mot|ne me parle plus|arrete de me parler|arrete de parler|plus d annonces?|moins d annonces|moins de messages|parle moins|tais toi|silence|laisse moi tranquille)\b/,
  en: /\b(not (?:a|1|another) word|stop (?:talking|telling|calling|announcing|reporting|warning|mentioning)|don t (?:tell|talk|call|mention|announce|report|warn)|quiet|silence|talk less|fewer calls|less talk|shut up)\b/,
  es: /\b(ni (?:una|1) palabra|no me (?:digas|avises|anuncies|cuentes)|no (?:anuncies|avises)|deja de (?:avisar|anunciar|decir)\w*|no me hables|deja de hablar|callate|silencio|menos mensajes|habla menos)\b/,
  de: /\b(kein wort|sage? (?:mir )?(?:nichts|keine)|(?:rede|sprich) nicht mehr|melde (?:mir )?keine|nichts mehr (?:zu|uber|von)|ruhe|funkstille|keine ansagen|sei still|hor auf|schluss mit)\b/,
  it: /\b((?:neanche|nemmeno|non) (?:una|1) parola|parlami meno|non (?:parlarmi|dirmi|annunciar\w*|avvisarmi|segnalar\w*)|smetti di (?:parlar\w*|dir\w*|annunciar\w*|avvisar\w*|segnalar\w*)|zitto|silenzio|meno messaggi|parla meno|basta (?:con|parlar\w*|messaggi|annunci|avvisi))\b/,
  pt: /\b(nem mais (?:uma|1) palavra|nem (?:uma|1) palavra|calado|nao (?:me )?(?:fala|fale|fales|avise|avisa|avises|anuncie|anuncia|diga|digas)|para de (?:me )?(?:falar|avisar|anunciar|dizer)|silencio|quieto|menos mensagens|fala menos|chega de|cala)\b/,
  ru: RU.quiet,
  pl: PL.quiet,
  nl: NL.quiet,
};
/**
 * Mots qui ne demandent le silence qu'à l'impératif, en tête de proposition, et pour des
 * annonces : « coupe la météo », « no more fuel updates ». « J'ai coupé la chicane », « le
 * moteur coupe », « no more grip on the tyres » racontent la voiture (audit du 31/12, R-6).
 */
const AMOUNT_NEXT = "(?!.* \\d+ (?:l|lit\\w+|gallons?|per ?cent|pour ?cent|por ?ciento|prozent)(?: |$))";
const notThings = (lead: string, things: string, calls: string) => `(?! (?:(?:${lead}) )?(?:${things})(?! (?:\\w+ )?(?:${calls})(?: |$))(?: |$))`;
const QUIET_IMPERATIVE: Record<string, RegExp> = {
  fr: new RegExp(
    `(?:^(?:(?:et|mais|bon|ok|alors|euh|stp) )*| (?:et|mais|puis|alors) )coupe(?= |$)${AMOUNT_NEXT}(?! (?:la |le |les |l |1 )?(?:chicane|virage|corde|moteur|contact|piste|route|ligne|gaz)(?: |$))`,
  ),
  en: new RegExp(
    `(?:^(?:(?:and|but|ok|okay|so|please|just|now) )*| (?:and|but|please) )(?:cut(?= |$)${AMOUNT_NEXT}(?! (?:the |a |my )?(?:corner|chicane|track|turn|kerb|curb|engine|line|throttle)(?: |$))|no more(?= )${notThings(
      "the|my|any|front|rear",
      "grip|traction|fuel|gas|petrol|power|energy|battery|pace|speed|tyres?|tires?|rubber|brakes?|braking|rain|time|laps?|damage|downforce|pressure|heat|boost|stops?|pit",
      "updates?|messages?|calls?|info|information|warnings?|alerts?|reports?|reminders?|announcements?|talk|chatter|news|comments?|times?|gaps?",
    )})`,
  ),
  es: new RegExp(
    `(?:^(?:(?:y|pero|ok|oye|vale) )*| (?:y|pero) )(?:corta(?= |$)${AMOUNT_NEXT}(?! (?:la |el )?(?:curva|chicane|motor|pista|linea)(?: |$))|no mas(?= )${notThings(
      "el|la|los|las",
      "agarre|gasolina|combustible|energia|bateria|potencia|neumaticos?|ruedas?|frenos?|lluvia|tiempo|vueltas?|presion|ritmo|velocidad",
      "avisos?|mensajes?|info|informacion|alertas?|anuncios?",
    )})`,
  ),
  de: new RegExp(
    `(?:^(?:(?:und|aber|ok|bitte|also|etwas) )*| (?:und|aber|bitte) )weniger(?= )${notThings(
      "der|die|das|den",
      "grip|haftung|traktion|sprit|benzin|kraftstoff|energie|batterie|leistung|reifen|gummi|bremsen?|bremskraft|regen|zeit|runden?|druck|reifendruck|abtrieb|verschleiss|verbrauch|tempo|gas|untersteuern|ubersteuern",
      "infos?|meldungen|ansagen|nachrichten|updates?|warnungen|hinweise|funk",
    )}|\\b(?:rede?|sprich|quatsch|erzahle?|melde?|sage?) (?:mir |bitte |mal |etwas )*weniger\\b|\\bweniger (?:reden|sprechen|melden|quatschen|funken)\\b`,
  ),
};
const LESS_RX = /\b(moins|parle moins|less|fewer|menos|weniger|meno)\b/;

/**
 * « Ne me parle plus de la météo », « moins de messages sur la stratégie », « tais-toi
 * pendant 3 tours » : régime radio avec sujet ou durée, ou null. Sans sujet ni durée,
 * les expressions habituelles du routeur s'appliquent.
 */
const hasQuietEnd = (norm: string, lang: string) => quietUntilLap(norm, 0) != null || untilEnd(norm, lang) || untilFurtherNotice(norm, lang);
/** « Arrête avec les drapeaux », « moins d'accidents » : une coupure, pour ces sujets seulement. */
const STOP_SAFETY = / (?:arrete (?:avec|les)|assez de|stop (?:with|the)|enough|basta|genug|chega) /;
const asksQuiet = (norm: string, lang: string) =>
  (QUIET_RX[lng(lang)] ?? QUIET_RX.en).test(norm) || !!QUIET_IMPERATIVE[QUIET_RX[lng(lang)] ? lng(lang) : "en"]?.test(norm) || (namesSafety(norm, lang) && (STOP_SAFETY.test(` ${norm} `) || routeLex(lang).less.test(norm)));

/** Sujets que le pilote demande de couper (vide : aucun nommé). */
export const quietTopics = (norm: string, lang: string): MuteTopic[] => namedTopics(norm, lang, (c) => asksQuiet(c, lang));

/**
 * « Stop telling me I'm slow, what's my gap » : la question qui suit la demande n'en nomme
 * pas le sujet. Phrase sans ses propositions en forme de question ; inchangée sans ponctuation.
 */
const ASK_START =
  /^(?:(?:et|and|y|und|e|also|alors) )?(?:what|where|who|how|when|which|combien|quel\w*|c est quoi|ou (?:est|sont|en)|qui|cual\w*|cuant\w*|donde|quien|was|wie|wer|wann|wo|welche\w*|quant\w*|qual\w*|dove|chi|onde|quem|skolko|kakoy|kakaya|gde|kto|ile|jak\w*|gdzie|kto|wat|hoeveel|waar|wie|welk\w*)(?: |$)/;
export function quietClauses(text: string, norm: string, lang: string): string {
  const parts = (text.match(/[^,;:.!?…]+[,;:.!?…]*/g) ?? []).map((raw) => ({ raw, norm: normalize(raw, lang) })).filter((p) => p.norm);
  const asked = parts.findIndex((p) => asksQuiet(p.norm, lang));
  if (parts.length < 2 || asked < 0) return norm;
  const kept = parts.filter((p, i) => i === asked || !(/\?/.test(p.raw) || ASK_START.test(p.norm)));
  return kept.length === parts.length ? norm : normalize(kept.map((p) => p.raw).join(" "), lang);
}

export function radioQuietRequest(norm: string, lang: string): "radioQuiet" | "radioEssential" | null {
  if (!asksQuiet(norm, lang)) return null;
  if (!quietTopics(norm, lang).length && !hasQuietEnd(norm, lang)) return null;
  return routeLex(lang).less.test(norm) ? "radioEssential" : "radioQuiet";
}

/** « Parle moins » (et non « juste l'essentiel », qui dit déjà jusqu'où). */
export const asksLess = (norm: string, lang: string): boolean => routeLex(lang).less.test(norm);

/**
 * Questions et refus du lexique qui passent avant l'analyse des ordres du stand : un mot
 * suffit à celle-ci (« risque de **pluie** » → pneus pluie, « wer ist **vorne** » → pneus
 * avant, « je **rentre** pas » → je rentre). « Je rentre » et « je passe en slicks »
 * restent des ordres, relus avant d'être écrits.
 */
const BEFORE_PIT = new Set<AnswerIntent>([
  "forecast", "weather", "ahead", "behind", "position", "classLeader", "pitWindow", "pit", "pace", "stayOut", "adviseBias", "radioHome",
]);
/** Choix entre deux gommes, ou « lesquelles » : une question de pneus, pas un ordre. */
const TYRE_CHOICE = / (o|ou|or|oder|welche) /;

/** Motifs du routage : communs aux langues latines et germaniques, propres aux langues slaves. */
const ROUTE_BASE: RouteLex = {
  who: WHO,
  gapTo: GAP_TO,
  gapToNot: GAP_TO_NOT,
  judgment: JUDGMENT,
  less: LESS_RX,
  tyreChoice: TYRE_CHOICE,
  tyreCount: / [24] (pneus|tyres|tires|neumaticos|reifen|gomme|pneumatici) /,
  tyreWear: TYRE_WEAR_Q,
  tyreWord: TYRE_WORD_Q,
  asking: ASKING,
  statement: STATEMENT,
};
function routeLex(lang: string): RouteLex {
  return OWN[lng(lang)]?.route ?? ROUTE_BASE;
}

/**
 * « On change les pneus ? » : le pilote demande s'il faut le faire. « Tu peux changer les
 * pneus ? », « on peut mettre 30 litres ? » restent des demandes polies, relues.
 */
const ASKS_US: Record<string, RegExp> = {
  fr: /^(?:(?:et|du coup|alors|donc|bon|ok) )?(?:(?:est ce qu(?:e)? )?(?:on|je|j) (?!peu|pour|v[ae]|veu|voud|aim)|(?:est ce qu(?:e)? )?il faut )/,
  en: /^(?:(?:so|and|ok) )?(?:(?:do|are|should|shall|did) )?(?:we|i) (?!can|could|want|need|d |ll )/,
  es: /^(?:(?:y|entonces) )?\w+(?:amos|emos|imos) (?!a )/,
  de: /^(?:(?:und|also) )?(?!konn|kann|woll|will|mocht)\w+ (?:wir|ich) /,
  it: /^(?:(?:e|allora) )?(?!possiamo|vogliamo|vorrei)\w+iamo /,
  pt: /^(?:(?:e|entao) )?(?:a gente (?!pode|quer|vai)|(?!podemos|queremos|vamos)\w+[aei]mos )/,
};

/** « Меняем шины? » dicté avec son point d'interrogation, sans demande polie : une question. */
function writtenQuestion(text: string, norm: string, lang: string): boolean {
  const L = OWN[lng(lang)];
  if (!L) return /\?\s*$/.test(text) && !!ASKS_US[lng(lang)]?.test(norm);
  return /\?\s*$/.test(text) && (!L.politeAsk.test(` ${norm} `) || / (skaz\w*|skazhi|powied\w*) /.test(` ${norm} `));
}

function isKnownQuestion(norm: string, lang: string): boolean {
  const n = ` ${norm} `;
  const choice = routeLex(lang).tyreChoice;
  for (const d of T[lng(lang)] ?? T.en) {
    for (const idiom of d.idioms ?? []) {
      // « Assez pour finir » seul est une question ; « mets assez pour finir », un ordre.
      if (d.id === "fuel" || (d.id === "tyreChange" && choice.test(` ${idiom} `))) {
        if (norm === idiom) return true;
        continue;
      }
      // « Менять шины », « zmienić opony » : l'infinitif seul demande un avis.
      if (d.id === "tyreChange" && norm === idiom && SLAVIC[lng(lang)]) return true;
      if (!BEFORE_PIT.has(d.id) || !idiom.includes(" ") || !n.includes(` ${idiom} `)) continue;
      // « Risque de pluie, mets les pneus pluie » : le reste de la phrase est un ordre.
      const rest = n.replace(` ${idiom} `, " ").trim();
      if (!rest || !parsePitCommand(rest, lang)) return true;
    }
  }
  return false;
}

export function route(text: string, lang: string): Route {
  const norm = normalize(text, lang);
  const entities = extractEntities(norm, lang);
  const empty: Route = { intent: null, ambiguous: false, candidates: [], entities, watch: null, norm, guess: null };
  if (!norm) return empty;

  // « Ne me préviens plus des accidents » coupe une annonce, il n'en demande pas une.
  const cutsSafety = quietTopics(norm, lang).some(isSafetyTopic) && asksQuiet(norm, lang);
  if (!cutsSafety && isWatchRequest(norm, lang)) {
    const watch = parseWatch(norm, entities, lang);
    // « Tell me if there's a car on my left » : aucune alerte à poser, on dit qui est là.
    if (!watch && isSideCheck(text, norm, lang)) return { ...empty, intent: "sideCheck", candidates: ["sideCheck"] };
    return { ...empty, intent: "watch", candidates: ["watch"], watch };
  }
  // « Annonce seulement les voitures à côté » : un réglage, pas une question.
  const sides = sideSetting(norm, lang);
  if (sides) return { ...empty, intent: sides, candidates: [sides] };
  // « J'ai quelqu'un à gauche ? » : sécurité, motif strict, avant tout le reste.
  if (isSideCheck(text, norm, lang)) return { ...empty, intent: "sideCheck", candidates: ["sideCheck"] };
  // Politesses entourées de mots d'adresse (« merci chef », « super, merci beaucoup »,
  // « tu m'entends bien ? ») : la phrase entière doit en être une (`courtesy.ts`).
  if (isThanks(norm, lang)) return { ...empty, intent: "thanks", candidates: ["thanks"] };
  if (isRadioCheck(norm, lang)) return { ...empty, intent: "radioCheck", candidates: ["radioCheck"] };
  // « Parle plus », « comment on travaille ensemble ? » : phrase entière seulement.
  const habit = radioHabitIntent(norm, lang);
  if (habit) return { ...empty, intent: habit, candidates: [habit] };
  // Actions à motif strict : menu des stands, réveil, note vocale du virage.
  // Silence demandé avec un sujet (« ne me parle plus de la météo ») ou une durée
  // (« tais-toi pendant 3 tours ») : sans cette règle, la phrase était jugée ambiguë
  // avec la question météo, ou pas comprise du tout. Avant les ordres du stand :
  // « tais-toi pour 3 tours » n'est pas « de l'essence pour 3 tours ».
  // Virage muet (« ne me parle pas dans ce virage », « silence au virage 3 ») : avant le
  // silence général, qui prendrait « silence » pour toute la radio.
  const corner = parseCornerCommand(norm, lang);
  if (corner) {
    const id = corner.mute ? "cornerMute" : "cornerUnmute";
    return { ...empty, intent: id, candidates: [id] };
  }
  const defs = T[lng(lang)] ?? T.en;
  const quietNorm = quietClauses(text, norm, lang);
  // « No more lap times » : réglage des chronos, pas un silence sur le sujet.
  const quiet = defs.some((d) => d.id === "lapPrefNone" && d.idioms?.includes(norm)) ? null : radioQuietRequest(quietNorm, lang);
  if (quiet) return { ...empty, norm: quietNorm, intent: quiet, candidates: [quiet] };
  // « Ne me parle plus du spotter » : le spotter se tait, pas toute la radio.
  if (asksQuiet(norm, lang) && SPOTTER_RX.test(` ${norm} `) && !routeLex(lang).less.test(norm)) return { ...empty, intent: "spotterOff", candidates: ["spotterOff"] };
  // « Remets les drapeaux » : un seul sujet rouvert.
  if (resumedTopics(norm, lang).length) return { ...empty, intent: "radioNormal", candidates: ["radioNormal"] };
  // « Je rentre ou je reste dehors ? » : une question, pas l'une des deux décisions.
  if (asksBoxOrStay(norm, lang)) return { ...empty, intent: "pitWindow", candidates: ["pitWindow"], guess: "pitWindow" };
  // Phrases courtes que les mots-clés lisaient de travers (« c'est le dernier tour ? »).
  const quick = quickAsk(norm, lang);
  if (quick) return { ...empty, entities: quick.carNo ? { ...entities, carNo: quick.carNo } : entities, intent: quick.intent, candidates: [quick.intent], guess: quick.intent };
  const rx = routeLex(lang);
  const wx = watchLex(lang);
  const cmd = isKnownQuestion(norm, lang) ? null : parsePitCommand(norm, lang);
  const pit = cmd !== "pitPlan" && writtenQuestion(text, norm, lang) ? null : cmd;
  if (pit) return { ...empty, intent: pit, candidates: [pit] };
  // « On rentre ? » : la fenêtre d'arrêt, pas « je rentre ».
  if (cmd === "pitOrder" && parsePitOrder(norm, lang)?.box) return { ...empty, intent: "pitWindow", candidates: ["pitWindow"], guess: "pitWindow" };
  const nn = ` ${norm} `;
  // « 47 %, ça suffit pour 20 minutes ? » : l'autonomie de la quantité citée.
  if (asksEnough(norm) && parseEnough(norm)) return { ...empty, intent: "fuelEnough", candidates: ["fuelEnough"], guess: "fuelEnough" };
  // « C'est assez pour 20 tours ? » : ce qu'il y a à bord, sur cette distance.
  if (asksEnough(norm) && FUEL_HORIZON.test(nn) && !rx.tyreWord.test(nn) && !/ (freins?|brakes?|frenos?|bremsen|freni|freios?) /.test(nn))
    return { ...empty, intent: "fuel", candidates: ["fuel"], guess: "fuel" };
  // « Le train avant flotte » : un ressenti ; un blocage a déjà son diagnostic.
  const feel = entities.carNo || entities.pos ? null : parseFeel(norm);
  if (feel) {
    const id = feel === "lock" ? "whyLock" : "carFeel";
    return { ...empty, intent: id, candidates: [id], guess: id };
  }
  // « Combien d'énergie il reste à celui devant / à la 7 ? » : sa jauge, pas son écart.
  if (wx.energy.test(nn) && (entities.carNo || entities.pos || wx.ahead.test(nn) || wx.behind.test(nn) || wx.leader.test(nn)))
    return { ...empty, intent: "battery", candidates: ["battery"], guess: "battery" };
  // « L'usure des 4 pneus », phrase courte sur ma voiture : l'état des pneus, pas un changement.
  // « the 4 tyres » : un compte de pneus, pas la voiture n° 4.
  const tyreCount = rx.tyreCount.test(nn);
  const others = (entities.carNo && !tyreCount) || entities.pos || wx.ahead.test(nn) || wx.behind.test(nn) || wx.leader.test(nn);
  if (!others && norm.split(" ").length <= 7 && rx.tyreWear.test(nn) && rx.tyreWord.test(nn) && asksAbout(norm) && !/ (undercut|overcut) /.test(nn))
    return { ...empty, intent: "tyres", candidates: ["tyres"], guess: "tyres" };
  // « Les softs, t'en penses quoi ? » : un avis, pour l'IA (le sujet est connu).
  if (asksAbout(norm) && orderSize(parsePitOrder(norm.replace(OPINION, " ").trim(), lang))) return { ...empty, guess: "tyreChange" };
  if (isStopTimeQuestion(norm, lang)) return { ...empty, intent: "stopTime", candidates: ["stopTime"] };
  // Réveil seulement si une heure ou un délai est compris : « rappelle-moi la pression
  // des pneus » reste une question.
  if ((ALARM_RX[lng(lang)] ?? ALARM_RX.en).test(norm) && (parseAlarm(norm, Date.now()) || /\d/.test(norm)))
    return { ...empty, intent: "alarm", candidates: ["alarm"] };
  if ((NOTE_RX[lng(lang)] ?? NOTE_RX.en).test(norm)) return { ...empty, intent: "voiceNote", candidates: ["voiceNote"] };

  const toks = tokenSet(norm);
  const all = defs
    .map((d) => ({ d, s: score(d, norm, toks) }))
    .sort((a, b) => b.s - a.s);
  const scored = all.filter((x) => x.s >= THRESHOLD);

  // Questions à entité : « qui est P6 en LMP2 », « où est la 14 ».
  const n = ` ${norm} `;
  if (rx.who.test(n) && entities.carNo) {
    scored.unshift({ d: { id: "carInfo", family: "identity" }, s: 150 });
  } else if (rx.who.test(n) && entities.pos && !(scored[0]?.s >= 200)) {
    scored.unshift({ d: { id: "positionOf", family: "identity" }, s: 150 });
  } else if (rx.gapTo.test(n) && !rx.gapToNot.test(n) && (entities.carNo || entities.pos) && (!scored.length || scored[0].d.family === "gap")) {
    // « Écart avec P3 » : la voiture citée, pas celles de devant et de derrière.
    const id = entities.carNo ? "carInfo" : "positionOf";
    return { ...empty, intent: id, candidates: [id], guess: id };
  }

  if (!scored.length) return { ...empty, guess: all[0] && all[0].s > 0 ? all[0].d.id : null };
  const best = scored[0];
  // Question de jugement sans locution précise (au plus 2 mots) → l'IA, qui a le contexte.
  const literal = scored.find((x) => x.d.idioms?.includes(norm))?.d.id;
  if (!literal && best.s <= 120 && rx.judgment.test(n) && best.d.family !== "advice" && best.d.family !== "coach") return { ...empty, guess: best.d.id };
  const rival = scored.find((x) => x !== best && !benign(x.d.family, best.d.family));
  const ambiguous = !!rival && best.s - rival.s < MARGIN && best.s < 200;
  const candidates = [...new Set(scored.map((x) => x.d.id))];
  // Ambiguë, mais phrase du lexique mot pour mot : son sens est connu.
  if (ambiguous && literal) return { ...empty, intent: literal, candidates, guess: literal };
  return { ...empty, intent: ambiguous ? null : best.d.id, ambiguous, candidates, guess: best.d.id };
}

/**
 * Sujets que l'IA peut choisir pour une question non reconnue : seulement ceux à qui le
 * moteur local donne une réponse chiffrée. Ni préférences radio, ni notes, ni conseils
 * (l'IA libre les explique mieux, avec le contexte).
 */
export function aiTopicChoices(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, help] of Object.entries(INTENT_HELP)) {
    if (!help || /^(lapPref|rate)/.test(id) || help.startsWith("advice:") || help.startsWith("driving coaching")) continue;
    out[id] = help;
  }
  return out;
}

/**
 * Question non reconnue assez courte pour demander une donnée (au-delà, c'est une
 * question ouverte : l'appel de tri coûterait une seconde pour rien).
 */
export function mayPickTopic(norm: string): boolean {
  const n = norm.trim().split(/\s+/).filter(Boolean).length;
  return n >= 2 && n <= 12;
}
