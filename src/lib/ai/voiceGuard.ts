/**
 * Contrôle de la réponse du coach **vocal** avant qu'elle parte à la radio (module pur).
 *
 * Le prompt dit déjà « chiffres seulement issus des données », « aucune promesse » ;
 * ce contrôle vérifie après coup ce que l'IA a réellement écrit, contre ce qu'elle a
 * réellement **reçu** (contexte + question). Motifs :
 *  - `number`  : un chiffre absent des sources (ni égal ni arrondi d'un chiffre reçu) ;
 *  - `promise` : une surveillance, une annonce, un réglage ou une mémoire promis — l'IA
 *    ne commande rien (alertes et réglages passent par les commandes locales) ;
 *  - `done`    : un réglage dit fait (« c'est fait » sur un objet de setup) ;
 *  - `language`: la réponse n'est pas dans la langue du pilote ;
 *  - `emptyAck`: un accusé nu (« Reçu. ») servi à une question, une demande ou un problème ;
 *  - `meta`    : la réponse parle des données elles-mêmes (« d'après mes données ») ;
 *  - `premise` : « c'est à cause des pneus ? » → « oui » sans aucun fait qui l'appuie ;
 *  - `unit`    : écart demandé en temps, réponse chiffrée sans temps (ou l'inverse en tours) ;
 *  - `contradiction` : une négation contraire à un fait lu (« pas de dégâts » avec des dégâts).
 *
 * `trimToWords` coupe une réponse radio trop longue à la dernière phrase complète.
 *
 * `repairVoiceAnswer` garde les phrases saines quand une seule est fautive ; sinon
 * l'appelant dit un repli honnête (variantes i18n). Rien n'est jamais inventé ici.
 *
 * Russe, polonais, néerlandais : motifs dans `voiceGuard.ru.ts` / `.pl.ts` / `.nl.ts`, choisis par
 * l'écriture du texte (`hit`). Le cyrillique est ramené en lettres latines par `plain`.
 */

import { mythIn } from "./voiceMyths";
import { wrongRank, type RankFacts } from "./voiceRank";
import { latinize } from "@/lib/latinize";
import { GUARD_NL, NL_MARK, NL_SHARED, NL_STOP, nlUninvert } from "./voiceGuard.nl";
import { GUARD_PL, PL_LETTERS, PL_SHARED, PL_STOP } from "./voiceGuard.pl";
import { cyrillicShare, GUARD_RU } from "./voiceGuard.ru";
import type { Cause, GuardTable } from "./voiceGuard.types";

export type { Cause } from "./voiceGuard.types";

export type GuardReason =
  | "myth" // idée fausse connue, question générale (`voiceMyths.ts`)
  | "rank" // rang de la communauté faux (`voiceRank.ts`)
  | "number"
  | "promise"
  | "done"
  | "language"
  | "emptyAck"
  | "target"
  | "meta"
  | "premise"
  | "unit"
  | "contradiction";

export interface GuardVerdict {
  reason: GuardReason;
  /** Extrait fautif (chiffre, phrase). */
  detail: string;
  /** Accusé à vide sur un symptôme sans endroit : demander où dans le virage. */
  askWhere?: boolean;
}

/** Minuscules sans accents, en lettres latines (comparaisons de mots). */
export function plain(s: string): string {
  return latinize((s || "").toLowerCase())
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'");
}

const CYRILLIC = /[а-яё]/i;

type RxKey = { [K in keyof GuardTable]: GuardTable[K] extends RegExp ? K : never }[keyof GuardTable];

/**
 * Le texte répond-il au motif de sa langue ? Cyrillique : motif russe seul (translittéré,
 * il ne doit pas rencontrer ceux des autres langues) ; sinon motif commun, puis polonais et néerlandais.
 * `p` : `plain(raw)`, déjà sans blancs de bord si le motif commence par `^`.
 */
function hit(key: RxKey, base: RegExp | RegExp[], raw: string, p: string): boolean {
  if (CYRILLIC.test(raw)) return GUARD_RU[key].test(p);
  return (Array.isArray(base) ? base.some((re) => re.test(p)) : base.test(p)) || GUARD_PL[key].test(p) || GUARD_NL[key].test(p);
}

/** Phrases d'un texte (ponctuation finale gardée). */
export function sentences(text: string): string[] {
  // Le point d'un nombre (« 1.2 s », « 1:42.8 ») ne finit pas une phrase.
  return (text.match(/(?:[^.!?…]|(?<=\d)\.(?=\d))+[.!?…]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
}

// ── Chiffres ────────────────────────────────────────────────────────────────

/** Grandeur d'un nombre, quand son unité est écrite juste après (9 langues). */
export type NumKind = "vol" | "temp" | "pct" | "time" | "laps" | "speed" | "dist" | "pressure";

/**
 * Unités lues derrière un nombre, dans l'ordre d'essai. « ° » seul (angle ou température) n'en
 * fait pas partie : dans le doute, la réponse passe. « La 14 s'arrête », « la 14 m'a doublé » :
 * une lettre suivie d'une apostrophe n'est pas une unité.
 */
const UNIT_AFTER: [NumKind, RegExp][] = [
  ["temp", /^\s?(?:°\s?[cf]|degr(?:[ée]s?|ees?)|grad(?:os?|i)?|graus?|graden|stop(?:ni|nie|ień)|градус\p{L}*)(?![\p{L}'’])/iu],
  ["pct", /^\s?(?:%|pour ?cents?|per ?cento?|percent|por ?cient?o|por cento|prozent|procent\p{L}*|процент\p{L}*)(?![\p{L}'’])/iu],
  ["speed", /^\s?(?:km\/h|kph|mph|км\/ч|kilom[eè]tres?[ -](?:heure|par heure|per hour)|miles per hour)(?![\p{L}'’])/iu],
  ["pressure", /^\s?(?:kpa|psi|bars?)(?![\p{L}'’])/iu],
  ["vol", /^\s?(?:l|litres?|liters?|litros?|litr[oiy]|litrów|gal|gall?ons?|gallonen|galones|gall?oni|galões|л|литр\p{L}*)(?![\p{L}'’])/iu],
  ["laps", /^\s?(?:tours?|laps?|vueltas?|runden?|gir[io]|voltas?|rond(?:e|en|es|jes?)|okrąże\p{L}*|круг\p{L}*)(?![\p{L}'’])/iu],
  ["time", /^\s?(?:s|ms|secs?|min|seconde?s?|segundos?|second[oi]|sekunde?n?|sekund\p{L}*|seconden|minut\p{L}*|с(?=\s*(?:[.,;:!?]|$))|сек|секунд\p{L}*|минут\p{L}*)(?![\p{L}'’])/iu],
  ["dist", /^\s?(?:m|km|ft|m[eè]tres?|met(?:er|ers|ros?|ri)|metr\p{L}*|kilom[eè]t\p{L}*|feet|miles?|м|км|метр\p{L}*)(?![\p{L}/'’])/iu],
];

function kindAfter(text: string, start: number, end: number): NumKind | null {
  const rest = text.slice(end, end + 24);
  // « +2L » : deux tours d'écart (les litres s'écrivent avec une espace).
  if (/^L(?!\p{L})/u.test(rest) && /[+-]/.test(text[start - 1] ?? "")) return "laps";
  return UNIT_AFTER.find(([, re]) => re.test(rest))?.[0] ?? null;
}

export interface NumRef {
  raw: string;
  value: number;
  decimals: number;
  kind?: NumKind | null;
}

/** Nombres d'un texte en valeurs (un temps m:ss.xxx devient des secondes). */
export function numbersIn(text: string): NumRef[] {
  const out: NumRef[] = [];
  const re = /(\d+):(\d{2}(?:[.,]\d+)?)|\d+(?:[.,]\d+)?/g;
  for (const m of text.matchAll(re)) {
    if (m[1] != null) {
      const sec = m[2].replace(",", ".");
      out.push({ raw: m[0], value: Number(m[1]) * 60 + Number(sec), decimals: (sec.split(".")[1] ?? "").length, kind: "time" });
    } else {
      const s = m[0].replace(",", ".");
      out.push({ raw: m[0], value: Number(s), decimals: (s.split(".")[1] ?? "").length, kind: kindAfter(text, m.index, m.index + m[0].length) });
    }
  }
  return out.filter((n) => isFinite(n.value));
}

/**
 * Le nombre de la réponse vient-il des sources ? Égal, ou arrondi à sa propre précision
 * (« 1,2 s » pour 1.234 ; « 85 % » pour 84.6), ou même chiffre au signe près. Les petits
 * entiers (0 à 3 : « deux crans », « 3 tours propres ») ne prouvent rien et passent.
 *
 * Même grandeur aussi, quand les deux unités sont écrites : « il te reste 31 litres » passait
 * parce que la piste était à 31 °C (A-12). Une unité absente d'un côté ne prouve rien contre.
 */
export function numberSupported(n: { value: number; decimals: number; kind?: NumKind | null }, sources: readonly SourceNum[]): boolean {
  if (n.decimals === 0 && n.value >= 0 && n.value <= 3) return true;
  const tol = 0.5 * Math.pow(10, -n.decimals) + 1e-9;
  return sources.some((s) => {
    const src: { value: number; kind?: NumKind | null } = typeof s === "number" ? { value: s } : s;
    return Math.abs(Math.abs(src.value) - n.value) <= tol && (!n.kind || !src.kind || n.kind === src.kind);
  });
}

/** Nombre reçu par l'IA, avec sa grandeur si elle est écrite. */
export type SourceNum = number | NumRef;

// ── Promesses et actions ────────────────────────────────────────────────────

/** Objets de setup / stand (6 langues, sans accents). */
const OBJ =
  "(setup|reglage\\w*|aileron|aile|barre|antiroulis|ressort\\w*|amorti\\w*|carrossage|pincement|pression\\w*|pneus?|gommes?|carburant|essence|plein|tc|abs|antipatinage|repartit\\w*|frein\\w*|carto\\w*|map|ratio|wing|bar|spring\\w*|damper\\w*|camber|toe|tyres?|tires?|fuel|brake\\w*|reglaje\\w*|aleron|muelle\\w*|neumatic\\w*|combustible|gasolina|freno\\w*|flugel|feder\\w*|dampfer|sturz|reifen|kraftstoff|sprit|bremse\\w*|alettone|molle|ammortizzator\\w*|gomme|benzina|carburante|fren\\w*|ajuste\\w*|asa|aerofolio|barra|mola\\w*|amortecedor\\w*|cambagem|convergencia|press(ao|oes)|combustivel|freio\\w*|mapa)";

const PROMISE: RegExp[] = [
  // FR
  new RegExp(
    "\\b(je|on) (te |t')?(previens|previendrai|previendra|signale|signalerai|signalera|surveille|surveillerai|surveillera|guette|guetterai|tiens au courant|tiendrai au courant|dirai quand|dis quand|annoncerai)\\b",
  ),
  new RegExp(`\\b(je|on) (vais|va) (te |t'|le |la |les |l')*(regler|changer|modifier|charger|enregistrer|baisser|monter|mettre|ajuster|preparer|activer|desactiver)\\b.{0,40}\\b${OBJ}\\b`),
  /\b(note|c'est note) pour (les |la )?prochaine?s? (fois|sessions?|courses?)\b|\bje m'en souviendrai\b|\bje (le |la |les )?garde en (tete|memoire)\b/,
  // EN
  /\b(i'?ll|i will|we'?ll|we will|i'?m going to) (let you know|warn you|tell you when|keep an eye|watch|monitor|keep you posted|call it out|remember)\b/,
  new RegExp(`\\b(i'?ll|i will|we'?ll|we will|i'?m going to) (adjust|change|set|load|save|lower|raise|tweak|fit)\\b.{0,40}\\b${OBJ}\\b`),
  // ES
  /\b(te avisare|te avisaremos|te aviso cuando|vigilare|te dire cuando|lo recordare|te mantendre informado)\b/,
  new RegExp(`\\b(voy a|vamos a) (ajustar|cambiar|cargar|guardar|bajar|subir|poner)\\b.{0,40}\\b${OBJ}\\b`),
  // DE
  /\b(ich (sage|melde) (dir|mich) (bescheid|wenn)|ich (behalte|werde) .{0,20}(im auge|uberwachen|merken|bescheid sagen))\b/,
  new RegExp(`\\bich (stelle|andere|lade|speichere|senke|erhohe|werde)\\b.{0,40}\\b${OBJ}\\b`),
  // IT
  /\b(ti avviso|ti avvisero|ti dico quando|ti diro quando|tengo d'occhio|terro d'occhio|me lo ricordero|ti terro aggiornato)\b/,
  new RegExp(`\\b(regolo|cambio|carico|salvo|abbasso|alzo|vado a (regolare|cambiare|caricare|salvare))\\b.{0,40}\\b${OBJ}\\b`),
  // PT
  /\b(eu te aviso|te aviso quando|vou te avisar|te avisarei|vou ficar de olho|fico de olho|vou monitorar|vou me lembrar|vou lembrar disso|vou te manter informado|te mantenho informado|te digo quando|vou te dizer quando)\b/,
  new RegExp(`\\b(vou|vamos) (ajustar|mudar|trocar|carregar|salvar|baixar|subir|colocar|regular)\\b.{0,40}\\b${OBJ}\\b`),
];

const DONE = new RegExp(`\\b(c'est fait|c'est regle|done|sorted|hecho|listo|erledigt|fatto|(ta|esta) feito|feito)\\b`);
const DONE_OBJ = new RegExp(`\\b${OBJ}\\b`);

/** La phrase promet-elle une action ou une surveillance que l'IA ne peut pas faire ? */
export function promiseIn(sentence: string): boolean {
  const s = plain(sentence);
  if (/\?\s*$/.test(sentence.trim())) return false; // une question au pilote n'engage rien
  return hit("promise", PROMISE, sentence, s);
}

/** La phrase dit-elle un réglage fait (« c'est fait » sur un objet de setup) ? */
export function doneIn(sentence: string): boolean {
  const s = plain(sentence);
  if (/\?\s*$/.test(sentence.trim()) || /\b(quand|une fois|si|dis-moi|when|once|if|cuando|wenn|quando|assim que)\b/.test(s)) return false;
  const cyr = CYRILLIC.test(sentence);
  if ((cyr ? [GUARD_RU] : [GUARD_PL, GUARD_NL]).some((g) => g.done.test(s) && g.doneObj.test(s) && !g.doneIf.test(s))) return true;
  return !cyr && DONE.test(s) && DONE_OBJ.test(s);
}

// ── Langue ──────────────────────────────────────────────────────────────────

const STOP: Record<string, string[]> = {
  fr: ["le", "la", "les", "tu", "de", "des", "et", "est", "pas", "on", "je", "un", "une", "ce", "que", "pour", "sur", "avec", "tes", "ton", "ta", "au", "du"],
  en: ["the", "you", "your", "is", "are", "and", "to", "it", "of", "we", "on", "for", "this", "that", "with", "keep", "be", "in", "at"],
  es: ["el", "los", "las", "tu", "que", "de", "y", "es", "no", "con", "para", "por", "una", "un", "del", "al", "se", "tus", "estas"],
  de: ["der", "die", "das", "du", "und", "ist", "nicht", "mit", "auf", "fur", "ein", "eine", "dein", "deine", "wir", "zu", "im", "den"],
  it: ["il", "lo", "la", "gli", "le", "tu", "che", "di", "e", "non", "con", "per", "una", "un", "del", "al", "sei", "tuo", "tua"],
  // Mots propres au portugais (« que », « no », « a » sont partagés avec l'espagnol ou l'italien).
  pt: ["o", "os", "voce", "nao", "com", "do", "da", "dos", "das", "na", "em", "seu", "sua", "seus", "pra", "uma", "um", "tem", "isso", "ele", "eu"],
  pl: PL_STOP,
  nl: NL_STOP,
};

/** Langue la plus probable d'un texte (null si trop court pour juger). */
export function guessLang(text: string): string | null {
  const cyr = cyrillicShare(text);
  if (cyr.cyrillic >= 3 && cyr.share > 0.5) return "ru";
  const words = plain(text).split(/[^a-z']+/).filter(Boolean);
  if (words.length < 6) return null;
  let best: string | null = null;
  let bestN = 0;
  const scores: Record<string, number> = {};
  for (const [lg, list] of Object.entries(STOP)) {
    const set = new Set(list);
    let n = words.filter((w) => set.has(w)).length;
    // « De », « je », « en »… : le néerlandais les partage, ils ne comptent qu'avec deux mots à lui.
    if (lg === "nl" && n >= 2) n += words.filter((w) => NL_SHARED.includes(w)).length;
    scores[lg] = n;
    if (n > bestN) {
      best = lg;
      bestN = n;
    }
  }
  return bestN >= 3 ? best : null;
}

/** Réponse écrite dans une autre langue que celle du pilote ? */
export function wrongLanguage(answer: string, lang: string): boolean {
  const want = lang.slice(0, 2).toLowerCase();
  if (want === "ru") {
    // L'écriture suffit : les noms de pilotes et de voitures restent en lettres latines.
    const c = cyrillicShare(answer);
    return c.words >= 6 && c.share < 0.25;
  }
  const got = guessLang(answer);
  if (got === "ru") return true;
  if (!got || got === want) return false;
  // Le polonais partage « na », « do », « to »… avec d'autres langues : ses lettres propres tranchent.
  if (want === "pl" && (answer.match(PL_LETTERS) ?? []).length >= 2) return false;
  const words = plain(answer).split(/[^a-z']+/).filter(Boolean);
  if (want === "nl") {
    // « De », « je », « en », « is »… sont aussi du français ou de l'anglais : seuls les autres mots accusent.
    const foreign = words.filter((w) => STOP[got].includes(w) && !NL_SHARED.includes(w) && !NL_STOP.includes(w)).length;
    return foreign >= 2 && foreign > words.filter((w) => NL_STOP.includes(w)).length;
  }
  const ownSet = new Set([...(STOP[want] ?? []), ...(want === "pl" ? PL_SHARED : [])]);
  const own = words.filter((w) => ownSet.has(w)).length;
  const other = words.filter((w) => new Set(STOP[got]).has(w)).length;
  return other >= 3 && other >= 2 * Math.max(1, own);
}

// ── Accusé à vide ───────────────────────────────────────────────────────────

const ACK =
  /^(bien )?(recu|compris|note|entendu|d'accord|ok|okay|copy|copie|roger|noted|got it|understood|entendido|recibido|vale|verstanden|alles klar|ricevuto|capito|d'accordo|recebido|copiado|beleza|certo|anotado|combinado)\b[\s,.!-]*(\p{L}+)?[\s.!]*$/u;
const QUESTION_START =
  /^(comment|pourquoi|combien|quel|quelle|quels|quelles|est-ce|qu'est-ce|tu peux|tu penses|tu trouves|how|why|what|which|when|where|can you|should|do you|como|por que|cuanto|cual|wie|warum|was|welche|kannst|come|perche|quanto|quale|puoi|qual|quais|quando|onde|o que|voce pode|da pra|devo)\b/;
const DEMAND = /^(dis-moi|donne|explique|aide|coache|rappelle|tell me|give me|explain|help|dime|explica|sag mir|erklar|dimmi|spiegami|me diz|me diga|me fala|me da|me ajuda|ajuda)\b/;
const PROBLEM =
  /\b(sous-?vir\w*|survir\w*|glisse|chasse|bloque\w*|patine\w*|instable|tourne pas|ne freine|n'avance|panne|casse|understeer\w*|oversteer\w*|sliding|lock\w* up|unstable|wheelspin|won'?t turn|subvira\w*|sobrevira\w*|untersteu\w*|ubersteu\w*|sottoster\w*|sovraster\w*|subester\w*|sobre-?ester\w*|escorrega\w*|travando|instavel|nao vira|nao freia)\b/;
const WHERE = /\b(entree|milieu|sortie|apex|corde|freinage|entry|mid|exit|braking|entrada|salida|eingang|ausgang|ingresso|uscita|meio|saida|apice|freada|frenagem|tangencia)\b/;

/** L'accusé nu répond-il à vide (question, demande ou problème) ? */
export function emptyAck(answer: string, question: string): { empty: boolean; askWhere: boolean } {
  const a = plain(answer).trim();
  if (!hit("ack", ACK, answer, a)) return { empty: false, askWhere: false };
  const q = plain(question).trim();
  const problem = hit("problem", PROBLEM, question, q);
  const empty = question.includes("?") || hit("questionStart", QUESTION_START, question, q) || hit("demand", DEMAND, question, q) || problem;
  return { empty, askWhere: empty && problem && !hit("where", WHERE, question, q) };
}

// ── Formule interdite (« d'après mes données ») ─────────────────────────────

/**
 * Le prompt interdit de parler des données elles-mêmes : un ingénieur dit « tu as
 * 12 tours », pas « d'après mes données tu as 12 tours ». Tournures d'introduction
 * (retirées proprement en tête ou en fin de phrase) et mentions ailleurs dans la
 * phrase (la phrase est alors retirée). Texte sans accents, 6 langues.
 */
const META_SRC = [
  // fr
  "(?:d'apres|selon|vu|si j'en crois|au vu de) (?:mes|les|nos|ces) (?:donnees|chiffres|infos|informations|mesures|releves|elements)",
  "(?:dans|sur) (?:mes|les|nos) (?:donnees|infos|informations|releves)",
  "les donnees (?:montrent|indiquent|disent|suggerent|jointes|fournies)",
  // en
  "(?:according to|based on|going by|judging by|looking at|from) (?:my|the|our) (?:data|numbers|figures|telemetry|info)",
  "in (?:my|the|our) data",
  "the data (?:shows?|says|suggests|indicates|provided)",
  "(?:attached|provided) data",
  // es
  "(?:segun|de acuerdo con|por) (?:mis|los|nuestros) (?:datos|numeros)",
  "en (?:mis|los) datos",
  "los datos (?:muestran|indican|dicen)",
  // de
  "(?:laut|nach|gemass) (?:meinen|den|unseren) (?:daten|zahlen)",
  "(?:den|meinen) daten (?:zufolge|nach)",
  "in (?:meinen|den) daten",
  "die daten (?:zeigen|sagen|deuten)",
  // it
  "(?:secondo|stando a|in base a)(?:i| i| ai)? (?:miei |nostri )?dati",
  "(?:dai|nei) (?:miei |nostri )?dati",
  "i dati (?:mostrano|dicono|indicano)",
  // pt
  "(?:segundo|de acordo com|conforme|pelos) (?:os |as )?(?:meus |nossos )?(?:dados|numeros)",
  "nos (?:meus )?dados",
  "os dados (?:mostram|indicam|dizem)",
  // contexte du prompt
  "(?:le|du|dans le) contexte",
  "(?:the|in the) context",
  "(?:el|en el) contexto",
  "(?:im|der|dem) kontext",
  "(?:il|nel) contesto",
  "(?:o|no) contexto",
  "facts computed by the app",
  // ru, pl, nl
  ...GUARD_RU.meta,
  ...GUARD_PL.meta,
  ...GUARD_NL.meta,
];
const META_ANY = new RegExp(`(?:^|[^a-z])(?:${META_SRC.join("|")})(?![a-z])`);
const META_LEAD = new RegExp(`^(?:${META_SRC.join("|")})(?![a-z])[\\s,:;—-]*`);
const META_TAIL = new RegExp(`[\\s,;—-]+(?:${META_SRC.join("|")})(?=[\\s.!?…]*$)`);
const META_LEAD_NL = new RegExp(`^(?:${GUARD_NL.meta.join("|")})(?![a-z])`);

/** La phrase parle-t-elle des données elles-mêmes ? */
export function metaIn(sentence: string): boolean {
  return META_ANY.test(plain(sentence));
}

/**
 * Phrase sans la formule : retirée en tête (« D'après mes données, tu as… » → « Tu
 * as… ») ou en fin (« …, selon les données. »). null si la formule est ailleurs.
 */
export function stripMeta(sentence: string): string | null {
  const s = sentence.trim();
  const p = plain(s);
  // Retrait par positions : `plain` garde la longueur d'un texte NFC (accents retirés), pas
  // celle du cyrillique (« ж » → « zh ») : ses positions sont retrouvées lettre à lettre.
  const cyr = CYRILLIC.test(s);
  if (!cyr && p.length !== s.length) return null;
  const at = (i: number): number => {
    if (!cyr) return i;
    let k = 0;
    for (let n = 0; k < s.length && n < i; k++) n += plain(s[k]).length;
    return k;
  };
  let out = s;
  const lead = p.match(META_LEAD);
  if (lead) {
    let rest = out.slice(at(lead[0].length));
    if (META_LEAD_NL.test(p)) {
      const direct = nlUninvert(rest);
      if (direct == null) return null;
      rest = direct;
    }
    out = rest.charAt(0).toUpperCase() + rest.slice(1);
  } else {
    const tail = p.match(META_TAIL);
    if (tail?.index == null) return null;
    out = out.slice(0, at(tail.index)) + out.slice(at(tail.index + tail[0].length));
  }
  out = out.trim();
  return out && !metaIn(out) && plain(out).replace(/[^a-z]/g, "").length >= 4 ? out : null;
}

// ── Faits du contexte (dégâts, pénalité, pneus) ─────────────────────────────

/** Faits lus dans le contexte joint (lignes écrites par `live-context.ts`). */
export interface GuardFacts {
  /** Dégâts (%), 0 si la voiture est lue sans dégâts, null si inconnu. */
  damagePct: number | null;
  /** Pénalité en attente (drive-through, stop and go, temps). */
  penaltyPending: boolean;
  /** Carcasse des 4 pneus (°C), vide si non lue. */
  tyreTempsC: number[];
  /** Gomme restante des 4 pneus (%), vide si non lue. */
  tyreRubberPct: number[];
  /** Pluie (%) et vent (km/h), null si non lus. */
  rainPct: number | null;
  windKmh: number | null;
}

function valuesAfter(src: string, label: RegExp, unit: string): number[] {
  const line = src.match(label)?.[1] ?? "";
  return [...line.matchAll(new RegExp(`(-?\\d+(?:\\.\\d+)?)\\s?${unit}`, "g"))].map((m) => Number(m[1]));
}

/** Faits du contexte (pur : lit le texte reçu par l'IA), aussi quand il est écrit en °F et en mph (A-3). */
export function factsFrom(sources: string): GuardFacts {
  const dmg = sources.match(/^Damage: (\d+(?:\.\d+)?)%/m);
  const car = /^## Car\s*$/m.test(sources);
  const rain = sources.match(/\brain (\d+(?:\.\d+)?)%/);
  const wind = sources.match(/\bwind (\d+(?:\.\d+)?) ?(km\/h|mph)/);
  const CARCASS = /^Tyre temp \(carcass\): (.+)$/m;
  const celsius = valuesAfter(sources, CARCASS, "°C");
  return {
    damagePct: dmg ? Number(dmg[1]) : car ? 0 : null,
    penaltyPending: /^## Pending penalties\s*$/m.test(sources),
    tyreTempsC: celsius.length ? celsius : valuesAfter(sources, CARCASS, "°F").map((f) => ((f - 32) * 5) / 9),
    tyreRubberPct: valuesAfter(sources, /^Tyre rubber remaining: (.+)$/m, "%"),
    rainPct: rain ? Number(rain[1]) : null,
    windKmh: wind ? Number(wind[1]) * (wind[2] === "mph" ? 1.609344 : 1) : null,
  };
}

// ── Négations contraires aux faits ──────────────────────────────────────────

/** Carcasse (°C) à partir de laquelle un slick est dans sa fenêtre (cf. `lapFlags.ts`). */
export const TYRE_READY_C = 70;

const NO_DAMAGE =
  /\b(pas de degats?|aucun(s)? degats?|aucun dommage|pas (de casse|abimee?)|rien de casse|(voiture|auto) (est )?intacte|no damage|not damaged|undamaged|car is fine|sin danos|no (hay|tienes) danos|ningun dano|kein(en)? schaden|keine schaden|keine schaeden|unbeschadigt|nicht beschadigt|nessun danno|niente danni|non (hai|ci sono) danni|sem danos|nenhum dano|nao (tem|ha|houve) danos?)\b/;
const NO_PENALTY =
  /\b(pas de penalite|aucune penalite|pas penalise|no penalt(y|ies)|not penali[sz]ed|penalty[- ]free|sin (penalizacion|sancion)|ninguna (penalizacion|sancion)|no (tienes|hay) (penalizacion|sancion)|keine strafen?|nicht bestraft|nessuna penalita|niente penalita|non (hai|ci sono) penalita|sem (penalidade|punicao)|nenhuma (penalidade|punicao)|nao (tem|ha) (penalidade|punicao))\b/;
const COLD_TYRES =
  /\b(pneus? (sont |encore )?froids?|gommes? (sont |encore )?froides?|cold tyres?|cold tires?|(tyres|tires) are (still )?cold|neumaticos (estan |todavia )?frios|kalte reifen|reifen (sind )?(noch )?kalt|gomme (sono )?(ancora )?fredde|pneus (estao |ainda )?frios)\b/;
const HOT_TYRES =
  /\b(pneus? (sont )?(trop )?chauds?|surchauff\w*|overheat\w*|hot tyres?|hot tires?|(tyres|tires) are (too )?hot|neumaticos (estan )?(muy )?calientes|sobrecalent\w*|reifen (sind )?(zu )?heiss|uberhitz\w*|gomme (sono )?(troppo )?calde|surriscald\w*|pneus (estao )?(muito )?quentes|superaquec\w*)\b/;

/**
 * La phrase contredit-elle un fait lu (« pas de dégâts » avec des dégâts, « pas de
 * pénalité » avec une pénalité en attente, pneus « froids » ou « chauds » contraires
 * à la carcasse mesurée) ? Renvoie le fait contredit, ou null.
 */
export function contradictionIn(sentence: string, f: GuardFacts): string | null {
  const s = plain(sentence);
  if (/\?\s*$/.test(sentence.trim())) return null;
  if (f.damagePct != null && f.damagePct > 0 && hit("noDamage", NO_DAMAGE, sentence, s)) return "damage";
  if (f.penaltyPending && hit("noPenalty", NO_PENALTY, sentence, s)) return "penalty";
  if (f.tyreTempsC.length === 4) {
    if (hit("coldTyres", COLD_TYRES, sentence, s) && Math.min(...f.tyreTempsC) >= TYRE_READY_C) return "tyresCold";
    if (hit("hotTyres", HOT_TYRES, sentence, s) && Math.max(...f.tyreTempsC) < TYRE_READY_C) return "tyresHot";
  }
  return null;
}

// ── Prémisse fausse (« c'est à cause des pneus ? » → « oui ») ───────────────

const CAUSE_ASK =
  /\b(a cause d|la faute (a|au|aux|de|du|des)|par la faute|parce que|because( of)?|due to|caused by|por culpa d|a causa d|debido a|(es|fue) por|wegen|liegt (es|das) an|lag (es|das) an|per colpa d|colpa d|e per (il|la|lo|i|le|via)|por causa d|(e|foi) por|culpa d)/;
/** Forme courte : « c'est les pneus ? », « is it the traffic? ». */
const CAUSE_SHORT = /^(est-ce que )?c'est (le|la|les|mes|ma|mon|du|des) \S+( \S+)?\s*\??$|^(is|was) it (the|my) \S+( \S+)?\s*\??$/;

const CAUSE_WORDS: Record<Cause, RegExp> = {
  tyres: /\b(pneus?|gommes?|tyres?|tires?|neumatic\w*|gomas?|reifen|gomme|pneumatic\w*)\b/,
  traffic: /\b(trafic|traffic|trafico|verkehr|traffico|trafego|retardataires?|backmarkers?|lapped cars?|rezagados|nachzugler|doppiati|retardatarios)\b/,
  damage: /\b(degats?|damage|danos?|schaden|danni|danno)\b/,
  fuel: /\b(essence|carburant|fuel|combustible|gasolina|sprit|kraftstoff|benzina|carburante|combustivel)\b/,
  brakes: /\b(freins?|brakes?|frenos?|bremsen?|freni|freios?)\b/,
  weather: /\b(pluie|vent|rain|wind|lluvia|viento|regen|pioggia|vento|chuva)\b/,
  penalty: /\b(penalites?|penalty|penalizacion|sancion|strafe|penalita|penalidade|punicao)\b/,
};

/** Indices du contexte (texte sans accents) qui appuient chaque cause. */
const CAUSE_EVIDENCE: Record<Cause, RegExp> = {
  tyres: /\b(cliff|falaise|overheat\w*|surchauff\w*|graining|blister\w*|worn|cold[- ]tyre|pneus? froids?|degradation)\b/,
  traffic: /\b(traffic|trafic|blue flag|drapeau bleu|lapped|lapping|backmarker\w*|retardataire\w*|slower cars?)\b/,
  damage: /$^/,
  fuel: /\b(fuel sav\w*|lift and coast|lift-and-coast|short on fuel|not enough fuel|economie d'essence)\b/,
  brakes: /\b(lock-?ups?|locking|brake fade|brakes? (too )?(cold|hot)|freins? (froids?|chauds?)|blocage)\b/,
  weather: /\b(wet|mouille|pluie|rain(ing|y)?|wind gust\w*)\b/,
  penalty: /\b(drive-through|stop and go|time penalty|penalty served)\b/,
};

const YES_START =
  /^(oui|ouais|exact\w*|effectivement|tout a fait|absolument|en effet|c'est ca|yes|yeah|yep|correct|exactly|absolutely|indeed|definitely|that's it|that's right|claro|exacto|efectivamente|asi es|ja|genau|richtig|stimmt|jawohl|esatto|esattamente|certo|proprio cosi|sim|isso mesmo|exatamente|com certeza)\b/;
/** « Si / Sì » : oui en espagnol et en italien, « si » (condition) ailleurs. */
const YES_SI = /^si\b(?! (tu|vous|on|il|elle|you))/;

/** Cause demandée par la question (« c'est à cause du trafic ? »), ou null. */
export function causeAsked(question: string): Cause | null {
  const q = plain(question).trim();
  if (!hit("causeAsk", CAUSE_ASK, question, q) && !hit("causeShort", CAUSE_SHORT, question, q)) return null;
  const cyr = CYRILLIC.test(question);
  for (const [c, re] of Object.entries(CAUSE_WORDS) as [Cause, RegExp][]) {
    if (cyr ? GUARD_RU.causeWords[c].test(q) : re.test(q) || GUARD_PL.causeWords[c].test(q) || GUARD_NL.causeWords[c].test(q)) return c;
  }
  return null;
}

/** La phrase commence-t-elle par une confirmation (oui, 6 langues) ? */
export function startsWithYes(sentence: string, lang: string): boolean {
  const s = plain(sentence).trim();
  if (hit("yesStart", YES_START, sentence, s)) return true;
  const lg = lang.slice(0, 2).toLowerCase();
  return (lg === "es" || lg === "it") && YES_SI.test(s);
}

/** Un fait du contexte (ou un chiffre sourcé de la réponse) appuie-t-il la cause ? */
export function causeSupported(cause: Cause, sources: string, answer: string, srcNums: readonly SourceNum[]): boolean {
  // La réponse cite une mesure reçue (pas un petit entier) : elle s'appuie sur un fait.
  if (numbersIn(answer).some((n) => (n.decimals > 0 || n.value > 3) && numberSupported(n, srcNums))) return true;
  const f = factsFrom(sources);
  const src = plain(sources);
  switch (cause) {
    case "damage":
      return (f.damagePct ?? 0) > 0;
    case "penalty":
      return f.penaltyPending || /\bpenalties: [1-9]/.test(src);
    case "tyres":
      if (f.tyreRubberPct.length && Math.min(...f.tyreRubberPct) <= 40) return true;
      if (f.tyreTempsC.length === 4 && Math.min(...f.tyreTempsC) < TYRE_READY_C) return true;
      break;
    case "weather":
      if ((f.rainPct ?? 0) >= 10 || (f.windKmh ?? 0) >= 25) return true;
      break;
  }
  return CAUSE_EVIDENCE[cause].test(src);
}

/** Indices des phrases qui confirment à tort la cause demandée (vide = rien à redire). */
export function falsePremise(i: GuardInput, srcNums: readonly SourceNum[]): number[] {
  const cause = causeAsked(i.question);
  if (!cause) return [];
  const list = sentences(i.answer);
  if (!list.length || !startsWithYes(list[0], i.lang)) return [];
  if (causeSupported(cause, i.sources, i.answer, srcNums)) return [];
  // « Oui. C'est le trafic. » : le oui seul n'est que la moitié de la confirmation.
  const bare = plain(list[0]).split(/[^a-z']+/).filter(Boolean).length <= 2;
  return bare && list.length > 1 ? [0, 1] : [0];
}

// ── Unité demandée (temps ou tours) ─────────────────────────────────────────

const ASK_TIME =
  /\b(combien de (secondes?|dixiemes?)|en secondes?|en temps|ecart en temps|combien de temps d('|e )(avance|retard)|how many (seconds|tenths)|in seconds|gap in time|time gap|in terms of time|cuantos (segundos|decimas)|en segundos|diferencia en tiempo|wie viele (sekunden|zehntel)|in sekunden|zeitlich|quanti (secondi|decimi)|in secondi|distacco in tempo|quantos (segundos|decimos)|em segundos|diferenca em tempo)\b/;
const ASK_LAPS =
  /\b(combien de tours|en tours|how many laps|in laps|cuantas vueltas|en vueltas|wie viele runden|in runden|quanti giri|in giri|quantas voltas|em voltas)\b/;
const TIME_IN =
  /\d:\d{2}|\d ?(s|sec|min|h)\b|\b(secondes?|seconds?|secs?|segundos?|sekunden?|secondi|secondo|dixiemes?|tenths?|decimas?|zehntel|decimi|decimos?|minutes?|mins?|minutos?|minuten?|minuti|heures?|hours?|horas?|stunden?|ore)\b/;
const LAPS_IN = /\b(tours?|laps?|vueltas?|runden?|giri|giro|voltas?)\b/;

/**
 * Question en temps et réponse chiffrée sans aucune valeur en temps (ou tours
 * demandés et réponse en temps seulement) : l'IA a répondu à côté. Une réponse
 * sans chiffre (« je ne l'ai pas ») passe.
 */
export function unitMismatch(answer: string, question: string): "time" | "laps" | null {
  const q = plain(question);
  const a = plain(answer);
  const oneSecond = /\b(une|one|una|eine|um|uma) (seconde|second|segundo|sekunde|secondo)\b/;
  if (!numbersIn(answer).length && !hit("oneSecond", oneSecond, answer, a)) return null;
  const time = hit("timeIn", TIME_IN, answer, a);
  const askTime = hit("askTime", ASK_TIME, question, q);
  const askLaps = hit("askLaps", ASK_LAPS, question, q);
  if (askTime && !askLaps) return time ? null : "time";
  if (askLaps && !askTime) return time && !hit("lapsIn", LAPS_IN, answer, a) ? "laps" : null;
  return null;
}

// ── Longueur en roulant ─────────────────────────────────────────────────────

/** Mots au plus d'une réponse radio en roulant (le mode détaillé à l'arrêt garde la sienne). */
export const RADIO_MAX_WORDS = 70;

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/**
 * Réponse coupée à la dernière phrase complète sous la limite. Première phrase déjà
 * trop longue : coupée à la dernière virgule sous la limite, sinon gardée entière.
 */
export function trimToWords(text: string, max = RADIO_MAX_WORDS): string {
  if (wordCount(text) <= max) return text;
  const list = sentences(text);
  const kept: string[] = [];
  let n = 0;
  for (const s of list) {
    const w = wordCount(s);
    if (n + w > max) break;
    kept.push(s);
    n += w;
  }
  if (kept.length) return kept.join(" ");
  const first = list[0] ?? text;
  const words = first.split(/\s+/).filter(Boolean).slice(0, max).join(" ");
  const cut = Math.max(words.lastIndexOf(","), words.lastIndexOf(";"));
  return cut > 0 ? `${words.slice(0, cut).trim()}.` : first;
}

// ── Verdict ─────────────────────────────────────────────────────────────────

export interface GuardInput {
  /** Question sur la communauté : le rang dit doit être le vrai. */
  community?: RankFacts;
  answer: string;
  /** Tout ce que l'IA a reçu : contexte joint + question. */
  sources: string;
  question: string;
  lang: string;
  /** Question générale : les idées fausses connues sont aussi cherchées. */
  general?: boolean;
}

const TYRE_Q = /\b(pneus?|gommes?|gomme|tyres?|tires?|neumaticos?|reifen|banden|opon\w*|shin\w*)\b/;
const COLD_W = /\b(froid\w*|cold|fri[oa]s?|kalt\w*|fredd\w*|koud\w*|zimn\w*|kholodn\w*)\b/;
const HOT_W = /\b(chaud\w*|hot|calientes?|heiss\w*|cald[oaie]|quentes?|heet|gorac\w*|goryach\w*)\b/;
const NOT_W = /\b(pas|plus|not|no|non|nicht|nao|niet|nie|ne|aren't|isn't)\b/;

/**
 * « Mes pneus sont froids ? » → « oui, ils sont froids » à 87 degrés : la réponse dit « ils »,
 * `contradictionIn` n'y voit pas les pneus. La question les nomme.
 */
export function tyreTempLie(sentence: string, first: boolean, question: string, f: GuardFacts, lang: string): boolean {
  if (f.tyreTempsC.length !== 4) return false;
  const [q, s] = [plain(question), plain(sentence)];
  if (!TYRE_Q.test(q)) return false;
  const yes = first && startsWithYes(sentence, lang);
  const says = (w: RegExp) => w.test(q) && (yes || (w.test(s) && !NOT_W.test(s)));
  return (says(COLD_W) && Math.min(...f.tyreTempsC) >= TYRE_READY_C) || (says(HOT_W) && Math.max(...f.tyreTempsC) < TYRE_READY_C);
}

/** Fautes de la réponse, phrase par phrase (vide = rien à redire). */
export function sentenceFaults(sentence: string, srcNums: readonly SourceNum[], facts?: GuardFacts): GuardVerdict | null {
  for (const n of numbersIn(sentence)) {
    if (!numberSupported(n, srcNums)) return { reason: "number", detail: n.raw };
  }
  if (promiseIn(sentence)) return { reason: "promise", detail: sentence };
  if (doneIn(sentence)) return { reason: "done", detail: sentence };
  if (facts && contradictionIn(sentence, facts)) return { reason: "contradiction", detail: sentence };
  if (metaIn(sentence)) return { reason: "meta", detail: sentence };
  return null;
}

// ── Voiture visée ───────────────────────────────────────────────────────────

const CAR_NO = /(?:^|[^\p{L}\d])(?:la|le|el|il|o|a|the|car|voiture|numero|number|nummer|coche|auto|wagen|vettura|macchina|carro|#) ?(\d{1,3})(?![\d.,:]|\s?(?:%|s\b|sec|e\b|er\b|re\b|eme|tours?|laps?|l\b|litres?|liters?|gal|mph|ft\b|feet|km|°))/giu;

/**
 * Numéros de voiture cités (« la 7 », « car 12 », « #51 », « номер 14 », « numer 14 »).
 * Polonais (langue donnée ou lettres propres) : « o 14 » et « a 14 » n'y sont pas des
 * articles, le motif commun est écarté. Néerlandais (langue donnée ou mots propres) : « de 7 ».
 */
export function carNumbers(text: string, lang = ""): string[] {
  const p = plain(text).trim();
  const of = (re: RegExp) => [...p.matchAll(re)].map((m) => m.slice(1).find((x) => x != null) ?? "");
  if (CYRILLIC.test(text)) return of(GUARD_RU.carNo);
  if (lang.slice(0, 2).toLowerCase() === "pl" || text.search(PL_LETTERS) >= 0) return of(GUARD_PL.carNo);
  if (lang.slice(0, 2).toLowerCase() === "nl" || (!lang && NL_MARK.test(p))) return of(GUARD_NL.carNo);
  const common = of(CAR_NO);
  return common.length ? common : of(GUARD_PL.carNo);
}

/**
 * La question vise une voiture, la réponse en cite une autre sans jamais nommer la
 * bonne : un chiffre « sourcé » peut alors être celui de la mauvaise voiture (l'écart
 * de la 12 donné pour la 7). Une réponse qui cite la bonne voiture passe.
 */
export function wrongTarget(answer: string, question: string, lang = ""): string | null {
  const want = carNumbers(question, lang);
  if (!want.length) return null;
  const got = carNumbers(answer, lang);
  if (!got.length || got.some((n) => want.includes(n))) return null;
  return got[0];
}

// ── Explication d'un tour passé ─────────────────────────────────────────────

const WHY = /(^|[^\p{L}])(pourquoi|why|por ?que|warum|wieso|perche|como assim)([^\p{L}]|$)/u;
const LAP_N = /(?:^|[^\p{L}\d])(?:tour|lap|vuelta|runde|giro|volta)(?: (?:numero|number|nummer|n|no|nr))? ?(\d{1,3})(?!\d)|(?:^|[^\p{L}\d])(\d{1,3}) ?(?:e|er|eme|th|st|nd|rd|a|o|\.)? (?:tour|lap|vuelta|runde|giro|volta)(?![\p{L}])/u;

/**
 * « Pourquoi j'ai perdu du temps au tour 5 ? » : numéro du tour passé dont la question
 * demande la cause, ou null. Le contexte de l'IA ne porte que le dernier tour : sans
 * données de ce tour-là, elle inventerait une raison.
 */
export function pastLapAsked(question: string): number | null {
  const q = plain(question);
  const g = CYRILLIC.test(question) ? GUARD_RU : [GUARD_PL, GUARD_NL].find((t) => t.why.test(q));
  if (g) return g.why.test(q) ? g.lapNumber(q) : null;
  if (!WHY.test(q)) return null;
  const m = q.match(LAP_N);
  const n = m ? Number(m[1] ?? m[2]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Voiture visée par la question (premier numéro cité), pour un repli ciblé. */
export function askedCar(question: string): string | null {
  return carNumbers(question)[0] ?? null;
}

/** Première faute de la réponse entière, ou null. */
export function checkVoiceAnswer(i: GuardInput): GuardVerdict | null {
  const ack = emptyAck(i.answer, i.question);
  if (ack.empty) return { reason: "emptyAck", detail: i.answer, askWhere: ack.askWhere };
  if (wrongLanguage(i.answer, i.lang)) return { reason: "language", detail: i.answer };
  const other = wrongTarget(i.answer, i.question, i.lang);
  if (other) return { reason: "target", detail: other };
  const unit = unitMismatch(i.answer, i.question);
  if (unit) return { reason: "unit", detail: unit };
  const srcNums = numbersIn(`${i.sources}\n${i.question}`);
  const facts = factsFrom(i.sources);
  const premise = falsePremise(i, srcNums);
  const list = sentences(i.answer);
  for (let k = 0; k < list.length; k++) {
    if (i.community && wrongRank(plain(list[k]), i.community)) return { reason: "rank", detail: list[k] };
    if (tyreTempLie(list[k], k === 0, i.question, facts, i.lang)) return { reason: "contradiction", detail: list[k] };
    const f = sentenceFaults(list[k], srcNums, facts);
    if (f) return f;
    if (i.general && mythIn(plain(list[k]), plain(i.question), i.lang)) return { reason: "myth", detail: list[k] };
    if (premise.includes(k)) return { reason: "premise", detail: list[k] };
  }
  return null;
}

/**
 * Réponse réparée : les phrases sans faute, si au moins une reste (et que la faute
 * n'est ni la langue, ni un accusé à vide, ni la mauvaise voiture ou unité). Une
 * formule interdite (« d'après mes données ») est retirée de sa phrase quand c'est
 * propre ; une confirmation sans appui ou une négation contraire aux faits retire la
 * phrase. `null` = rien de sain, l'appelant dit le repli.
 */
export function repairVoiceAnswer(i: GuardInput): string | null {
  const v = checkVoiceAnswer(i);
  if (!v) return i.answer;
  if (v.reason === "language" || v.reason === "emptyAck" || v.reason === "target" || v.reason === "unit" || v.reason === "rank") return null;
  const srcNums = numbersIn(`${i.sources}\n${i.question}`);
  const facts = factsFrom(i.sources);
  const premise = falsePremise(i, srcNums);
  const kept: string[] = [];
  sentences(i.answer).forEach((s, k) => {
    if (i.community && wrongRank(plain(s), i.community)) return;
    if (tyreTempLie(s, k === 0, i.question, facts, i.lang)) return;
    if (premise.includes(k) || (i.general && mythIn(plain(s), plain(i.question), i.lang))) return;
    const f = sentenceFaults(s, srcNums, facts);
    if (!f) return void kept.push(s);
    if (f.reason !== "meta") return;
    const clean = stripMeta(s);
    if (clean && !sentenceFaults(clean, srcNums, facts)) kept.push(clean);
  });
  const text = kept.join(" ").trim();
  return text && plain(text).replace(/[^a-z]/g, "").length >= 8 ? text : null;
}
