/**
 * Virages muets (module pur) : le pilote choisit des virages où l'ingénieur se tait.
 *
 * - **Virages du circuit** : numérotation officielle quand le tracé colle à la fiche
 *   (`officialCornerLabels`), sinon ordre de détection sur le tracé (comme les notes
 *   vocales). Chaque virage = un numéro (« 3 », « 10A ») et la distance-tour du sommet.
 * - **Zone muette** : du freinage à la sortie, soit `ENTRY_M` m avant le sommet (plus
 *   une anticipation de `LEAD_S` s à la vitesse courante, pour qu'une phrase ne
 *   déborde pas dans le virage) jusqu'à `EXIT_M` m après.
 * - **Commandes** : « ne me parle pas dans ce virage », « silence au virage 3 »,
 *   « tu peux reparler au virage 3 » (neuf langues, plusieurs tournures).
 * - **Silence passager** : « tais-toi jusqu'au virage 3 » fait taire toute la radio
 *   (hors sécurité) jusqu'à la sortie de ce virage, sans rien retenir pour le circuit
 *   (régime `quiet` de `policy.ts`).
 *
 * La sécurité et le spotter passent toujours ; le reste attend la sortie du virage
 * (garde de la file vocale, `mutedCornerStore.ts`).
 */

import { CORNER_LANDMARKS, CORNER_TABLE } from "@/data/cornerNames";
import { detectTrackCorners, officialCornerLabels } from "@/lib/trackCorners";
import type { Pt } from "@/lib/trackMapGeom";
import { latinRx, latinize } from "@/lib/latinize";
import { dutchOrdinals } from "./dutchOrdinals";
import { slavicOrdinals } from "./slavicOrdinals";

/** Début de la zone muette avant le sommet (m) : freinage et entrée. */
export const ENTRY_M = 150;
/** Fin de la zone après le sommet (m) : sortie du virage. */
export const EXIT_M = 100;
/** Anticipation (s) : une phrase qui commencerait juste avant la zone attend aussi. */
export const LEAD_S = 2;
/** Anticipation maximale (m). */
const LEAD_MAX_M = 160;
/** « Ce virage » : virage le plus proche à moins de cette distance (m). */
export const HERE_MAX_M = 350;

export interface TrackCorner {
  /** Numéro dit par le pilote (« 3 », « 10A »). */
  n: string;
  /** Distance-tour du sommet (m). */
  dist: number;
}

/** Virages du circuit : numéros officiels si le tracé colle, sinon ordre du tour. */
export function trackCornerList(track: string, pts: Pt[], dists: number[]): TrackCorner[] {
  if (!pts || pts.length < 30 || dists.length !== pts.length) return [];
  const official = track ? officialCornerLabels(track, pts, dists) : [];
  if (official.length) return official.map((l) => ({ n: l.n.toUpperCase(), dist: dists[l.idx] })).sort((a, b) => a.dist - b.dist);
  return detectTrackCorners(pts, dists)
    .map((c) => c.dist)
    .sort((a, b) => a - b)
    .map((dist, i) => ({ n: String(i + 1), dist }));
}

/** Écart circulaire entre deux distances-tour (m). */
function gapOnLap(a: number, b: number, lapLen: number): number {
  const d = Math.abs(a - b);
  return lapLen > 0 ? Math.min(d, lapLen - d) : d;
}

/** « Ce virage » : le plus proche de la voiture (dedans, juste avant ou juste après). */
export function cornerHere(list: readonly TrackCorner[], lapDist: number, lapLen: number): TrackCorner | null {
  let best: TrackCorner | null = null;
  let bestGap = HERE_MAX_M;
  for (const c of list) {
    const g = gapOnLap(c.dist, lapDist, lapLen);
    if (g <= bestGap) {
      bestGap = g;
      best = c;
    }
  }
  return best;
}

/** Distance à rouler (m) jusqu'au sommet d'un virage : sommet passé, c'est au tour suivant. */
function aheadM(c: TrackCorner, lapDist: number, lapLen: number): number {
  return (((c.dist - lapDist) % lapLen) + lapLen) % lapLen;
}

/** Prochain virage devant la voiture. */
export function nextCorner(list: readonly TrackCorner[], lapDist: number, lapLen: number): TrackCorner | null {
  if (!(lapLen > 0)) return null;
  return list.reduce<TrackCorner | null>(
    (best, c) => (!best || aheadM(c, lapDist, lapLen) < aheadM(best, lapDist, lapLen) ? c : best),
    null,
  );
}

/** Distance à rouler (m) jusqu'à la sortie d'un virage (fin d'un silence passager). */
export function metresToExit(c: TrackCorner, lapDist: number, lapLen: number): number {
  return aheadM(c, lapDist, lapLen) + EXIT_M;
}

/** Virage par son numéro (« 3 », « 10a »). */
export function findCorner(list: readonly TrackCorner[], n: string): TrackCorner | null {
  const k = n.replace(/\s+/g, "").toUpperCase();
  return list.find((c) => c.n === k) ?? null;
}

/**
 * La voiture est-elle dans (ou à l'approche immédiate de) un virage muet ?
 * `speedMs` : vitesse (m/s), pour l'anticipation.
 */
export function inMutedZone(muted: readonly TrackCorner[], lapDist: number, lapLen: number, speedMs: number): boolean {
  if (!muted.length || !(lapLen > 0)) return false;
  const lead = Math.min(LEAD_MAX_M, Math.max(0, speedMs) * LEAD_S);
  for (const c of muted) {
    // Distance signée du sommet, ramenée dans ]-L/2, L/2] (tour bouclé compris).
    let d = lapDist - c.dist;
    if (d > lapLen / 2) d -= lapLen;
    if (d <= -lapLen / 2) d += lapLen;
    if (d >= -(ENTRY_M + lead) && d <= EXIT_M) return true;
  }
  return false;
}

// ── Commandes vocales ────────────────────────────────────────────────────────

export interface CornerCommand {
  mute: boolean;
  /** Numéro cité, ou null pour « ce virage ». */
  n: string | null;
  /** « Jusqu'au virage 3 » : silence passager dès maintenant ; `n` null = le prochain virage. */
  until?: true;
  /** Virage cité par son nom (« la Parabolica ») : nom officiel de la fiche du circuit. */
  name?: string;
}

// ── Virages appelés par leur nom ─────────────────────────────────────────────

const fold = (s: string) =>
  latinize(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Noms d'usage → nom officiel. */
const NICKNAMES: Record<string, string> = {
  parabolica: "Curva Alboreto",
  combes: "Les Combes",
  roggia: "Variante della Roggia",
  corkscrew: "Zanardi Corkscrew",
  "s de senna": "S do Senna",
  "senna s": "S do Senna",
  "senna esses": "S do Senna",
};
/** Mots génériques qu'on peut omettre (« Ascari » pour « Variante Ascari »). */
const GENERIC = /\b(curva|curve|corner|bend|hairpin|chicane|variante|della|the|esses)\b/g;
/** Trop courants, une fois raccourcis, pour désigner un virage. */
const SHORT_NO = new Set(["prima", "le mans", "cota", "sunset"]);

/** Nom dit (sans accents) → nom officiel, les plus longs d'abord. */
const SPOKEN_NAMES: [string, string][] = (() => {
  const out = new Map<string, string>(Object.entries(NICKNAMES));
  for (const c of [...CORNER_TABLE, ...CORNER_LANDMARKS].flatMap((tbl) => tbl.corners)) {
    if (!c.name) continue;
    const full = fold(c.name);
    out.set(full, c.name);
    const short = full.replace(GENERIC, " ").replace(/\s+/g, " ").trim();
    if (short.length >= 5 && !SHORT_NO.has(short) && !out.has(short)) out.set(short, c.name);
  }
  return [...out].sort((a, b) => b[0].length - a[0].length);
})();

/** Noms tels que la dictée russe ou polonaise les écrit, déclinés → nom dit ci-dessus. */
const SLAVIC_NAMES: [RegExp, string][] = (
  [
    ["парабол(?:ик|иц|ic|ik)\\w*", "parabolica"], ["(?:вариант\\w+ )?аскари", "ascari"], ["лесмо", "lesmo"], ["родж\\w+", "roggia"],
    ["о руж|оруж|eau rouge", "eau rouge"], ["радийон\\w*|радильон\\w*", "raidillon"], ["ла сурс\\w*", "la source"],
    ["(?:ле )?комб\\w?", "les combes"], ["мальмеди", "malmedy"], ["пуон\\w*", "pouhon"], ["бланшимон\\w*", "blanchimont"],
    ["штопор\\w*|korkociag\\w*", "corkscrew"], ["копс\\w?", "copse"], ["бекетс\\w?", "becketts"], ["тоза|тоса|toz[ay]", "tosa"],
    ["ривацц\\w|ривац\\w", "rivazza"], ["пирателл\\w", "piratella"], ["(?:эс|эсс\\w+) сенн\\w|s senny|esk\\w+ senny", "s do senna"],
    ["шикан\\w+|szykan\\w+", "chicane"],
  ] as [string, string][]
).map(([src, name]) => [latinRx(` (?:${src}) `, "g"), ` ${name} `]);

/** Le nom doit suivre un mot de lieu ou de borne (« à la », « in », « bis zur »). */
const PLACE: Record<string, string> = {
  fr: "a|au|aux|dans|sur|avant|apres|jusqu a|jusqu au|d ici",
  en: "at|in|into|through|until|till|til|before|for",
  es: "en|hasta|antes de|antes del|a",
  de: "in|bei|beim|an|am|im|bis|bis zu|bis zur|bis zum|vor",
  it: "a|al|alla|alle|in|nella|nel|fino a|fino al|fino alla|prima di|prima della|prima del",
  pt: "em|na|no|ate|antes de|antes da|antes do|a",
  ru: "v|vo|na|do|pered|posle",
  pl: "w|we|na|do|przed",
  nl: "(?:in|bij|op|tot|tot aan|voor|door)(?: (?:de|het|bocht))*",
};

/** Virage nommé dans la phrase : son nom officiel et les mots dits, ou null. */
function namedCorner(n: string, l: string): { name: string; said: string } | null {
  for (const [said, name] of SPOKEN_NAMES)
    if (new RegExp(` (?:${PLACE[l]})(?: (?:la|le|l|les|the|der|die|dem|den|a|o|el|virage|curva|kurve|corner|turn|povorot[aeu]?|povorotom|zakretu|zakrecie|zakretem))* ${said} `).test(n)) return { name, said };
  return null;
}

/** Mot « virage » (texte normalisé : sans accents, minuscules). */
const CORNER_WORD: Record<string, string> = {
  fr: "virage",
  en: "(?:corner|turn)",
  es: "curva",
  de: "kurve",
  it: "curva",
  pt: "curva",
  ru: latinize("(?:поворот\\w*|вираж\\w*)"),
  pl: "(?:zakret\\w*|zakrecie|wiraz\\w*)",
  nl: "bocht",
};
/** « Ce virage » (celui où l'on est). */
const HERE_RX: Record<string, RegExp> = {
  fr: /\b(ce|cet|le) virage( la| ci)?\b(?! \d)/,
  en: /\b(this|that|the) (corner|turn)\b(?! \d)/,
  es: /\b(esta|esa|la) curva\b(?! \d)/,
  de: /\b(diese[rnm]?|der|die) kurve\b(?! \d)/,
  it: /\b(questa|quella|la) curva\b(?! \d)/,
  pt: /\b(esta|essa|nesta|nessa|a) curva\b(?! \d)/,
  ru: latinRx("\\b(?:эт(?:от|ом|ого|ому)|данном|в|во) (?:поворот\\w*|вираж\\w*)\\b(?! \\d)"),
  pl: /\b(?:ten|tym|tego|w) (?:zakret\w*|zakrecie|wiraz\w*)\b(?! \d)/,
  nl: /\b(?:deze|die|de) bocht\b(?! \d)/,
};
/** Demande de silence. */
const MUTE_RX: Record<string, RegExp> = {
  fr: /\b(ne me parle (pas|plus|jamais)|parle moi pas|silence|tais toi|taisez vous|pas d annonces?|pas de radio|aucune annonce|laisse moi (tranquille|rouler|piloter|conduire)|te tais|tu te tais|chut)\b/,
  en: /\b(don t talk|dont talk|do not talk|don t speak|no talking|silence|quiet|no radio|no calls|mute|shut up|leave me alone|let me drive)\b/,
  es: /\b(no me hables|no hables|silencio|callate|sin radio|nada de radio|no digas nada|dejame (conducir|pilotar|tranquilo))\b/,
  de: /\b(lass mich fahren|lass mich in ruhe|sprich nicht|rede nicht|nicht reden|nicht sprechen|ruhe|still|funkstille|keine ansagen|kein funk|sei leise)\b/,
  it: /\b(non parlarmi|non parlare|silenzio|zitto|niente radio|stai zitto|lasciami (guidare|stare))\b/,
  pt: /\b(nao fala|nao fale|nao fales|nao me fala|nao me fales|silencio|quieto|sem radio|fica calado|fique calado|cala|me deixa pilotar|deixa me (pilotar|conduzir|guiar))\b/,
  ru: latinRx(
    "\\b(?:не (?:говори|разговаривай|болтай|отвлекай|мешай)|не надо (?:говорить|болтать|разговаривать)|молчи|помолчи|замолчи|молчание|тишина|тишину|тихо|потише|заткнись|без (?:радио|разговоров|сообщений|болтовни)|никаких (?:сообщений|разговоров)|дай (?:мне )?(?:ехать|рулить|проехать|пилотировать)|оставь меня)\\b",
  ),
  pl: /\b(?:nie (?:mow|gadaj|odzywaj sie|przeszkadzaj|rozpraszaj)|cisza|cisze|cicho|milcz|zamilcz|zamknij sie|bez (?:radia|gadania|komunikatow)|zadnych komunikatow|daj mi (?:jechac|prowadzic|spokoj)|zostaw mnie)\b/,
  nl: /\b(?:(?:praat|spreek|zeg) (?:\w+ ){0,6}?(?:niet|niks|niets)|niet (?:meer )?(?:praten|spreken|storen)|(?:niks|niets) zeggen|stoor me (?:\w+ ){0,4}niet|stilte|radiostilte|stil|zwijg|zwijgen|hou (?:even |dan |nu )?je (?:mond|kop|bek|klep)|(?:mond|kop) (?:dicht|houden)|geen (?:radio|berichten|meldingen|gepraat|gesprekken)|laat me (?:\w+ ){0,4}?(?:rijden|sturen|met rust|concentreren))\b/,
};
/** Levée du silence (cherchée d'abord : « plus de silence » n'est pas un silence). */
const UNMUTE_RX: Record<string, RegExp> = {
  fr: /\b(tu peux (re)?parler|reparle|tu peux de nouveau parler|tu peux parler de nouveau|plus de silence|fin du silence|annule le silence|enleve le silence|retire le silence|parle de nouveau)\b/,
  en: /\b(you can (talk|speak)|talk again|speak again|unmute|no more silence|end the silence|cancel the silence)\b/,
  es: /\b(puedes (volver a )?hablar|vuelve a hablar|ya puedes hablar|quita el silencio|fin del silencio)\b/,
  de: /\b(du kannst wieder|du darfst wieder|wieder reden|wieder sprechen|kein schweigen mehr|stille aufheben)\b/,
  it: /\b(puoi (ri)?parlare|torna a parlare|parla pure|togli il silenzio|niente piu silenzio)\b/,
  pt: /\b(podes? (voltar a )?falar|volta a falar|volte a falar|voltar a falar|tira o silencio|fim do silencio)\b/,
  ru: latinRx(
    "\\b(?:можешь (?:снова |опять |уже )?(?:говорить|разговаривать)|можно (?:снова |опять )?(?:говорить|разговаривать)|(?:снова|опять) говори|говори (?:снова|опять|как обычно)|не молчи|хватит молчать|(?:отмени|убери|сними|выключи) (?:тишину|молчание)|конец (?:тишины|молчания))\\b",
  ),
  pl: /\b(?:mozesz (?:juz |znowu |znow |ponownie )*(?:mowic|gadac|sie odzywac)|(?:znowu|znow) (?:mow|mozesz mowic)|mow (?:znowu|znow|normalnie|dalej)|nie milcz|koniec ciszy|(?:odwolaj|anuluj|wylacz) cisze)\b/,
  nl: /\b(?:(?:je|jij) (?:mag|kan|kunt) (?:\w+ ){0,5}?(?:praten|spreken)|(?:praat|spreek) (?:maar )?(?:weer|opnieuw|verder|gerust)|weer (?:praten|spreken|iets zeggen)|niet meer (?:stil|zwijgen)|geen (?:radio)?stilte meer|einde (?:van de )?(?:radio)?stilte|(?:stop|annuleer|hef) (?:de )?(?:radio)?stilte)\b/,
};

/** « Jusqu'au / avant le [3e | prochain] virage » : la borne touche le mot « virage ». */
const UNTIL_RX: Record<string, RegExp> = {
  fr: /\b(?:jusqu (?:au|a|apres)|avant|d ici)(?: (?:la sortie|la fin|apres))?(?: (?:le|la|du|de|au))*(?: (?:prochain|\d{1,2}(?: ?(?:e|eme|er|ere))?))? virage\b/,
  en: /\b(?:until|till|til|before)(?: (?:after|we reach|i reach|the exit of|the end of))?(?: the)?(?: (?:next|\d{1,2}(?: ?(?:st|nd|rd|th))?))? (?:corner|turn)\b/,
  es: /\b(?:hasta|antes de)(?: (?:despues de|pasar|la salida de|el final de))?(?: la)?(?: (?:proxima|siguiente|\d{1,2}(?: ?a)?))? curva\b/,
  de: /\b(?:bis|vor)(?: (?:nach|zum ausgang|zum ende))?(?: (?:zur|der|die|von))*(?: (?:nachsten|\d{1,2}(?: ?(?:te|ten))?))? kurve\b/,
  it: /\b(?:fino|prima)(?: (?:a dopo|all uscita|alla fine))?(?: (?:a|alla|della|la|di))*(?: (?:prossima|\d{1,2}(?: ?a)?))? curva\b/,
  pt: /\b(?:ate|antes)(?: (?:depois|a saida|ao fim|o fim))?(?: (?:a|da|de))*(?: (?:proxima|\d{1,2}(?: ?a)?))? curva\b/,
  ru: latinRx(
    "\\b(?:до|перед|пока не (?:проеду|проедем|пройду|пройдем))(?: (?:выхода из|конца|после))?(?: (?:следующ\\w+|ближайш\\w+|этого|\\d{1,2}(?: ?(?:го|м))?))? (?:поворот\\w*|вираж\\w*)\\b",
  ),
  pl: /\b(?:do|przed|dopoki nie (?:przejade|miniemy))(?: (?:wyjscia z|konca))?(?: (?:nastepn\w+|najblizsz\w+|kolejn\w+|tego|\d{1,2}(?: ?(?:go|ego))?))? (?:zakret\w*|wiraz\w*)\b/,
  nl: /\b(?:tot|voor|totdat we)(?: (?:aan|na|voorbij|de uitgang van|het einde van))*(?: (?:de|het))?(?: (?:volgende|eerstvolgende|\d{1,2}))? bocht\b/,
};
/** Tournures de silence admises seulement avec une borne (« pas un mot avant le virage 3 »). */
const UNTIL_MUTE_RX: Record<string, RegExp> = {
  fr: /\b((?:pas|plus) (?:un|1) mot|ne (me )?(dis|dit) (plus )?rien|ne parle (plus|pas)|parle plus|arrete de (me )?parler|coupe la radio)\b/,
  en: /\b(not a word|say nothing|don ?t say anything|stop talking|stay off the radio|hush)\b/,
  es: /\b(ni (?:una|1) palabra|no me digas nada|deja de hablar|calla)\b/,
  de: /\b(kein wort|sag nichts|nichts sagen|sei still|schweig|hor auf zu reden)\b/,
  it: /\b((?:nemmeno|neanche) (?:una|1) parola|non dire niente|non dirmi niente|smetti di parlare)\b/,
  pt: /\b(nem (?:uma|1) palavra|nenhuma palavra|nao (me )?(diz|diga|digas) nada|para de falar|calado)\b/,
  ru: latinRx("\\b(?:ни (?:слова|1 слова|звука)|ничего не говори|(?:перестань|хватит|прекрати) (?:говорить|болтать)|выключи (?:радио|связь))\\b"),
  pl: /\b(?:ani (?:slowa|1 slowa)|nic nie mow|(?:przestan|skoncz) (?:mowic|gadac)|wylacz radio)\b/,
  nl: /\b(?:geen (?:woord|kik)|(?:stop|hou op) met (?:praten|kletsen)|hou (?:\w+ ){0,2}op met (?:praten|kletsen)|zet de radio uit)\b/,
};

const lng = (lang: string) => {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  return l in CORNER_WORD ? l : "en";
};

/**
 * Virage cité dans une question, par son numéro (« au virage 7 », « turn 10a ») ou par
 * son nom (« à Tosa ») : les repères du circuit qu'il désigne. `null` = aucun virage cité ;
 * liste vide = numéro absent de ce circuit. Un nom d'un autre circuit est ignoré.
 */
export function citedCorner<T extends { n: string; name: string | null }>(norm: string, lang: string, list: readonly T[]): { said: string; corners: T[] } | null {
  const l = lng(lang);
  let n = ` ${dutchOrdinals(slavicOrdinals(norm, l), l)} `;
  if (l === "ru" || l === "pl") for (const [re, name] of SLAVIC_NAMES) n = n.replace(re, name);
  for (const [said, name] of SPOKEN_NAMES) {
    if (!n.includes(` ${said} `)) continue;
    const corners = list.filter((c) => c.name === name);
    if (corners.length) return { said: name, corners };
  }
  const word = CORNER_WORD[l];
  const num =
    new RegExp(`\\b${word} (?:(?:n|no|numero|number|nummer|nr|num|nomer|numer)\\s)?(\\d{1,2}[ab]?)(?![a-z0-9])`).exec(n) ??
    new RegExp(`\\b(\\d{1,2})(?:e|eme|er|ere|st|nd|rd|th|o|a|te|ten| m| go| y| ym)? ${word}\\b`).exec(n);
  if (!num || !list.length) return null;
  const at = num[1].toUpperCase();
  return { said: at, corners: list.filter((c) => c.n.toUpperCase() === at) };
}

/**
 * Commande « virage muet » dans un texte normalisé (`router.normalize`), ou null.
 * Il faut un virage cité (numéro ou « ce virage ») **et** une demande de silence
 * (ou sa levée).
 */
export function parseCornerCommand(norm: string, lang: string): CornerCommand | null {
  const l = lng(lang);
  let n = ` ${dutchOrdinals(slavicOrdinals(norm, l), l)} `;
  if (l === "ru" || l === "pl") for (const [re, name] of SLAVIC_NAMES) n = n.replace(re, name);
  const word = CORNER_WORD[l];
  // Mot « virage » remis à la place d'un nom (les motifs ru / pl acceptent plusieurs formes).
  const plainWord = l === "en" ? "turn" : l === "ru" ? "povorot" : l === "pl" ? "zakret" : word;
  // « À la Parabolica » : lu comme « à la virage », pour les mêmes motifs de silence.
  const named = namedCorner(n, l);
  if (named) n = n.replace(` ${named.said} `, ` ${plainWord} `).replace(new RegExp(` (${word}) ${word} `), " $1 ");
  // « virage 3 », « virage numéro 3 », « turn 10a », « Kurve Nummer 3 ».
  const num = new RegExp(`\\b${word} (?:(?:n|no|numero|number|nummer|nr|num|nomer|numer)\\s)?(\\d{1,2}[ab]?)(?![a-z0-9])`).exec(n);
  // « au 3e virage », « 3rd turn ».
  const ord = num ? null : new RegExp(`\\b(\\d{1,2})(?:e|eme|er|ere|st|nd|rd|th|o|a|te|ten| m| go| y| ym)? ${word}\\b`).exec(n);
  const unmute = UNMUTE_RX[l].test(n);
  // Cherché d'abord : sans cela, « tais-toi jusqu'au virage 3 » rendait le virage 3 muet
  // à chaque tour, au lieu de faire taire la radio tout de suite.
  if (!unmute && UNTIL_RX[l].test(n) && (MUTE_RX[l].test(n) || UNTIL_MUTE_RX[l].test(n))) {
    const at = num?.[1] ?? ord?.[1] ?? null;
    return { mute: true, n: at ? at.toUpperCase() : null, until: true, ...(named && !at ? { name: named.name } : {}) };
  }
  if (named && !num && !ord) return unmute || MUTE_RX[l].test(n) ? { mute: !unmute, n: null, name: named.name } : null;
  const here = !num && !ord && HERE_RX[l].test(n);
  if (!num && !ord && !here) return null;
  const mute = !unmute && MUTE_RX[l].test(n);
  if (!unmute && !mute) return null;
  const label = num?.[1] ?? ord?.[1] ?? null;
  return { mute, n: label ? label.toUpperCase() : null };
}
