/**
 * Motifs néerlandais du contrôle des réponses vocales (`voiceGuard.ts`), écrits sans accents
 * comme le texte comparé (« één » → « een »). Ils sont essayés sur des textes de toutes les
 * langues : aucun ne doit tenir à un mot partagé (« prima », « is »). « de 7 », commun à
 * quatre langues, n'est lu que dans une phrase néerlandaise (`NL_MARK`).
 */

import { nl99 } from "@/lib/cloudVoiceSegments.nl";
import type { GuardTable } from "./voiceGuard.types";

const w = (list: string) => new RegExp(`\\b(?:${list})\\b`);

const OBJ =
  "(?:setups?|afstelling\\w*|instelling\\w*|(?:achter|voor)?vleugels?|stabilisator\\w*|veer|veren|dempers?|camber|wielvlucht|toespoor|banden\\w*|bandspanning|druk|drukken|compound|softs|mediums|hards|brandstof\\w*|benzine|tank|tc|abs|tractiecontrole|rem|remmen|rembalans|remverdeling|remdruk|motormap\\w*|map|mapping|rijhoogte|differentieel)";

/** Réglages que l'IA dirait faire elle-même : verbe conjugué, puis infinitif. « Ik stel voor » est un conseil. */
const SET_FINITE = "verander|wijzig|verlaag|verhoog|laad|monteer|wissel|verwissel|vervang|repareer|bewaar|vul|zet|pas";
const SET_INF =
  "aanpassen|veranderen|wijzigen|verlagen|verhogen|verzetten|laden|inladen|opslaan|bewaren|instellen|afstellen|klaarzetten|wisselen|verwisselen|vervangen|monteren|bijvullen|bijtanken|voorbereiden|repareren|zetten";
/** Surveiller, prévenir, retenir. */
const WATCH_INF =
  "waarschuwen|verwittigen|laten weten|weten laten|melden|doorgeven|volgen|bewaken|opletten|onthouden|herinneren|in de gaten houden|in het oog houden|op de hoogte houden|een seintje geven|zeggen wanneer|zeggen als";
/** « ik ga », « ga ik », « we zullen »… */
const WILL = "(?:(?:ik|we|wij) (?:zal|zullen|ga|gaan)|(?:zal|ga) ik|(?:zullen|gaan) we)";

const TYRES = "(?:banden|voorbanden|achterbanden|slicks)";
const FILL = "(?:zijn|hebben|staan|blijven|je|nog|steeds|allemaal|voor|achter|te|al|nu|erg|veel|echt|helemaal)";

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Nombres et ordinaux (1 à 60) en lettres : collés, ou en morceaux comme la dictée (« vijf en twintigste »). */
const CARDINALS = new Map<string, number>();
const ORDINALS = new Map<string, number>();
const IRREGULAR: Record<number, string> = { 1: "eerste", 3: "derde", 8: "achtste" };
function addWord(map: Map<string, number>, word: string, n: number): void {
  map.set(word, n);
  if (n <= 20 || n % 10 === 0) return;
  const unit = plain(nl99(n % 10));
  map.set(`${unit} en ${word.slice(unit.length + 2)}`, n);
}
for (let n = 1; n <= 60; n++) {
  const word = plain(nl99(n));
  // « een » seul est l'article (« mijn ronde een halve seconde trager »).
  if (n > 1) addWord(CARDINALS, word, n);
  addWord(ORDINALS, IRREGULAR[n] ?? `${word}${n < 20 ? "de" : "ste"}`, n);
}
const alt = (m: Map<string, number>) => [...m.keys()].sort((a, b) => b.length - a.length).join("|");
const LAP = "(?:ronde|rondje)";
const LAP_AFTER = new RegExp(
  `\\b${LAP} (?:nummer |nr )?(?:(\\d{1,3})(?![\\d.,:])|(${alt(CARDINALS)})\\b)(?! ?(?:s|sec|seconden?|tienden?|honderdsten?)\\b)`,
);
const LAP_BEFORE = new RegExp(`\\b(?:(\\d{1,3}) ?(?:e|de|ste)|(${alt(ORDINALS)})) ${LAP}\\b`);

/** Mots qu'aucune autre langue de l'app n'emploie : la phrase est du néerlandais. */
export const NL_MARK = /\b(?:het|niet|geen|waar|waarom|hoe|hoever|hoeveel|welke|wanneer|rijdt|zit|ronden|rondes|jij|jouw|achter|seconden)\b/;

export const GUARD_NL: GuardTable = {
  promise: new RegExp(
    [
      "\\bik (?:waarschuw|verwittig) (?:je|jou)\\b(?! (?:\\w+ )?niet\\b)|\\b(?:waarschuw|verwittig) ik (?:je|jou)\\b",
      "\\bik laat (?:het )?(?:je|jou) (?:het |dat |dan |meteen |direct )?weten\\b|\\blaat ik (?:het )?(?:je|jou) (?:het )?weten\\b",
      "\\b(?:ik geef|geef ik) (?:je |jou )?een seintje\\b|\\b(?:ik zeg|zeg ik|ik meld|meld ik) (?:het )?(?:je |jou )?(?:het |dat )?(?:wanneer|als|zodra)\\b|\\bik meld het\\b",
      "\\b(?:(?:ik|we) (?:hou|houd|houden)|(?:hou|houd|houden) (?:ik|we)) .{0,40}\\b(?:in de gaten|in het oog|op de hoogte)\\b",
      "\\b(?:ik onthoud|onthoud ik)\\b(?! (?:\\w+ )?niet\\b)|\\bik herinner je er\\w*\\b|\\bik (?:let|blijf) (?:op|erop|opletten|kijken|meekijken)\\b",
      `\\b${WILL}\\b(?!.{0,30}\\bniet\\b).{0,40}\\b(?:${WATCH_INF})\\b`,
      `\\b(?:ik (?:${SET_FINITE})|(?:${SET_FINITE}) ik)\\b(?!.{0,30}\\b(?:niet|geen)\\b).{0,40}\\b${OBJ}\\b`,
      `\\b${WILL}\\b(?!.{0,30}\\b(?:niet|geen)\\b).{0,40}\\b${OBJ}\\b.{0,30}\\b(?:${SET_INF})\\b`,
    ].join("|"),
  ),
  // « Je hebt 12 ronden gedaan » et « je blokkeert geregeld » ne sont pas des réglages faits.
  done: new RegExp(
    "^\\s*(?:gedaan|klaar|geregeld|gebeurd|voor elkaar|in orde)\\b" +
      "|\\b(?:is|zijn|staat|staan) (?:al |nu |weer )?(?:gedaan|geregeld|ingesteld|aangepast|gewijzigd|geladen|opgeslagen|voor elkaar)\\b" +
      "|\\b(?:setup|afstelling) (?:is|staat) (?:al |nu |weer )?klaar\\b" +
      "|\\bheb\\b(?! (?:je|jij)\\b).{0,40}\\b(?:ingesteld|aangepast|gewijzigd|veranderd|verlaagd|verhoogd|geregeld|geladen|opgeslagen|gemonteerd|gewisseld)\\b",
  ),
  doneObj: new RegExp(`\\b${OBJ}\\b`),
  doneIf: w("als|wanneer|zodra|indien|nadat|zeg|laat me"),
  // « Prima », « goed », « ja » : de vraies réponses à « hoe zijn mijn banden? ».
  ack: /^(?:ontvangen|begrepen|duidelijk|helder|oke|genoteerd|akkoord|doe ik|doen we|komt voor elkaar|goed begrepen)\b[\s,.!-]*(?:[a-z]+)?[\s.!]*$/,
  questionStart:
    /^(?:hoe|hoeveel|hoelang|hoever|waarom|waar|wat|welke|welk|wie|wanneer|kun je|kan je|kan ik|kunnen we|moet ik|moeten we|mag ik|zal ik|heb ik|heb je|ben ik|blijf ik|kom ik|ga ik|haal ik|halen we|rijd ik|zit ik|verlies ik|denk je|vind je|is het|is er|is mijn|is de|zijn de|zijn er|zijn mijn)\b/,
  demand: /^(?:zeg|vertel|geef|leg|help me|herinner|adviseer|noem)\b/,
  problem: w(
    "onderstuur\\w*|overstuur\\w*|glij|glijd\\w*|slipt|slippen|schuift|blokkeer\\w*|blokkeren\\w*|wielspin|instabiel|onstabiel|onrustig|breekt uit|uitbreken|(?:draait|stuurt) niet|wil niet (?:draaien|insturen|sturen)|remt niet|remmen doen het niet|rijdt niet|trekt niet|kapot|(?:is|gaat) stuk",
  ),
  where: w("ingang|insturen|instuurt|begin van de bocht|midden|halverwege|uitgang|uitkomen|bocht uit|uit de bocht|einde van de bocht|apex|remmen|aanremmen|remzone"),
  meta: [
    "(?:volgens|op basis van|afgaand op|afgaande op|te zien aan|als ik kijk naar|kijkend naar|gezien) (?:mijn |de |onze |jouw |je |deze |die |beschikbare )?(?:data|gegevens|cijfers|telemetrie|info|informatie|metingen)",
    "(?:in|uit) (?:mijn|de|onze|jouw|deze|bijgevoegde|aangeleverde) (?:data|gegevens)",
    "(?:de|mijn|onze|jouw) (?:data|gegevens|cijfers) (?:(?:laten|laat) (?:\\w+ ){0,4}zien|tonen|toont|zeggen|zegt|geven aan|geeft aan|wijzen|wijst|bevestigen|bevestigt)",
    "(?:bijgevoegde|aangeleverde|meegeleverde) (?:data|gegevens)",
    "(?:in|uit|volgens) de context",
  ],
  noDamage: w(
    "geen (?:enkele )?schade|niets kapot|niks kapot|niets beschadigd|niks beschadigd|onbeschadigd|niet beschadigd|zonder schade|schadevrij|(?:auto|wagen) (?:is )?(?:nog )?(?:helemaal |volledig )?(?:heel|intact|in orde)",
  ),
  noPenalty: w("geen (?:enkele |openstaande |lopende )?(?:tijd)?straf(?:fen)?|niet bestraft|zonder straf(?:fen)?|strafvrij"),
  coldTyres: w(`koude ${TYRES}|${TYRES} (?:${FILL} )*(?:koud|onderkoeld)`),
  hotTyres: w(`(?:hete|te warme|te hete) ${TYRES}|(?<!niet )oververhit\\w*|${TYRES} (?:${FILL} )*(?:heet|warm)`),
  causeAsk: w(
    "(?:is|was|komt|kwam) (?:dat|het|dit) (?:\\w+ )?door|(?:ligt|lag) (?:dat|het|dit) (?:\\w+ )?aan|vanwege|wegens|(?:de )?schuld van|omdat|(?:traag|trager|langzaam|langzamer|tijd|tempo|snelheid) door|komt (?:\\w+ ){1,4}door",
  ),
  causeShort: /^(?:is|was|zijn|waren) (?:het|dat) (?:de|het|mijn|m'n|die) [a-z-]+\s*\??$/,
  causeWords: {
    tyres: w("band|banden|bandenslijtage|voorbanden|achterbanden"),
    traffic: w("verkeer|achterblijvers?|gedubbelden?"),
    damage: w("schade|beschadig\\w*"),
    fuel: w("brandstof\\w*|benzine"),
    brakes: w("rem|remmen|remslijtage"),
    weather: w("regenbui|natte baan|weersomstandigheden"),
    penalty: w("straf|straffen|tijdstraf"),
  },
  yesStart: /^(?:jazeker|jawel|klopt|dat klopt|inderdaad|precies|zeker|absoluut|uiteraard|natuurlijk|jep)\b(?! niet\b)/,
  askTime: w("hoeveel (?:seconden?|tienden?)|hoeveel tijd (?:voorsprong|achterstand|verschil|zit|lig)|in seconden|verschil in tijd|gat in tijd|tijdsverschil"),
  askLaps: w("hoeveel (?:ronden|rondes|rondjes)|in (?:ronden|rondes)"),
  timeIn: /\d:\d{2}|\d ?(?:s|sec|min|uur)\b|\b(?:seconden?|tienden?|honderdsten?|duizendsten?|minuut|minuten|uren)\b/,
  lapsIn: w("ronden|rondes?|rondjes?"),
  oneSecond: w("een (?:halve )?seconde|halve seconde|een tiende"),
  carNo:
    /(?:^|[^a-z\d])(?:de|nummer|nr\.?|auto|wagen|#) ?(\d{1,3})(?![.,:]?\d| ?(?:e|de|ste)\b|\s?(?:%|s\b|sec|tiend|honderd|rond|liter|l\b|km|kilo|meter|m\b|min|uur|uren|graden|procent|punt|plaats|plek|posit|keer|pits|stops|banden|beste|snelste|bocht|auto|wagen|rijder|tegenst|sector|straf|klik|stint))/g,
  why: w("waarom|hoezo|hoe komt het|hoe komt"),
  lapNumber(p) {
    const m = p.match(LAP_AFTER);
    if (m) return m[1] ? Number(m[1]) : (CARDINALS.get(m[2]) ?? null);
    const b = p.match(LAP_BEFORE);
    return b ? (b[1] ? Number(b[1]) : (ORDINALS.get(b[2]) ?? null)) : null;
  },
};

/** Mots propres au néerlandais parmi les langues de l'app (jugement de langue). */
export const NL_STOP = [
  "het", "een", "geen", "niet", "nee", "nog", "voor", "naar", "maar", "deze", "ik", "jij", "jouw", "zijn", "hebt", "heb", "hebben", "heeft",
  "zit", "staat", "komt", "wordt", "worden", "blijf", "blijft", "kun", "kunt", "kan", "moet", "bij", "op", "ook", "wat", "waar", "hoeveel",
  "ronden", "rondes", "banden", "brandstof", "seconden", "tienden", "buiten", "achter", "genoeg", "goed", "rijdt", "rijd", "laatste",
  "minder", "veel", "snel", "sneller", "verschil", "einde", "nodig", "bocht", "bochten", "uit", "dichterbij", "tijd", "aan", "bent", "houd", "plek", "baan", "tijdens", "alleen",
];
/** Mots néerlandais qui existent aussi ailleurs : comptés dès que deux mots propres sont là. */
export const NL_SHARED = ["de", "je", "en", "is", "in", "van", "met", "te", "die", "dat", "er", "we", "al", "dan", "om", "over", "of", "nu", "ga"];

// ── Remise en ordre après « volgens mijn data … » ───────────────────────────

/** Verbe à la forme inversée → forme directe avec « je » (« heb je » → « je hebt »). */
const JE_FORM: Record<string, string> = {
  heb: "hebt", ben: "bent", kun: "kunt", kan: "kan", moet: "moet", zit: "zit", rijd: "rijdt", lig: "ligt", sta: "staat", verlies: "verliest",
  win: "wint", haal: "haalt", kom: "komt", ga: "gaat", loop: "loopt", rem: "remt", mag: "mag", gebruik: "gebruikt", verbruik: "verbruikt", hoef: "hoeft",
};
const FINITE =
  "is|zijn|heeft|hebben|heb|ben|wordt|worden|gaat|gaan|staat|staan|ligt|liggen|zit|zitten|blijft|blijven|komt|komen|moet|moeten|kan|kunnen|rijdt|rijden|verliest|verliezen|wint|winnen|houdt|houden|haalt|halen|duurt|loopt|lijkt|lijken";
const FINITE_ONLY = new RegExp(`^(?:${FINITE})$`);
const FINITE_START = new RegExp(`^(?:${FINITE})(?!\\p{L})`, "iu");

/**
 * Le complément de tête impose l'inversion : « Volgens mijn data heb je nog 14 ronden » →
 * « heb je nog 14 ronden », qui sonne comme une question. Sujet court remis devant ;
 * sujet plus long (« is de achterstand … ») : `null`, la phrase ne se répare pas.
 */
export function nlUninvert(rest: string): string | null {
  const m = /^(\p{L}+) (je|jij|we|er|ik)(?!\p{L})(.*)$/su.exec(rest);
  const verb = m?.[1].toLowerCase() ?? "";
  if (m && (m[2] === "je" || m[2] === "jij") && JE_FORM[verb]) return `${m[2]} ${JE_FORM[verb]}${m[3]}`;
  if (m && m[2] !== "je" && FINITE_ONLY.test(verb)) return `${m[2]} ${verb}${m[3]}`;
  return FINITE_START.test(rest) ? null : rest;
}
