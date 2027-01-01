/**
 * Ordres au stand en néerlandais (tables de `pitRequest.ts`), écrits sans accents comme le
 * texte normalisé. « niet » se dit souvent après le verbe et son complément (« wissel de
 * banden niet ») : `prep` le ramène devant. Les verbes séparables (« vul 20 liter bij »),
 * les mots soudés (« voorbanden ») et les tournures de Flandre sont compris. Question,
 * condition ou constat : aucun ordre. « een » peut arriver en mot ou en chiffre (« 1 »).
 */
import type { SlavicPit } from "./pitRequest";

const N = "(\\d{1,3}(?:\\.\\d+)?)";
const W = (src: string) => new RegExp(`(^| )(${src})( |$)`);
/** Quantités : seul le nombre est capturé (`numberIn`). */
const WN = (src: string) => new RegExp(`(^| )(?:${src})( |$)`);
/** Remplacement partout dans la phrase. */
const G = (src: string) => new RegExp(src, "g");

// ── Pneus ────────────────────────────────────────────────────────────────────
const TY = "(?:(?:linker|rechter)?(?:voor|achter)?(?:banden|band|bandjes|bandenset|wielen|wiel)|rubbers?|sloffen)";
const FIT_IMP = "(?:wissel|verwissel|vervang|verander|monteer|zet|doe|gooi|steek|leg|geef|pak|neem|haal|plaats|prik|regel)";
const FIT_INF = "(?:wisselen|verwisselen|vervangen|veranderen|monteren|zetten|opzetten|opleggen|steken|leggen|nemen|pakken|plaatsen)";
const FIT = `(?:${FIT_IMP}|${FIT_INF}|wil|willen|gaan|ga|kies|kiezen|moet|moeten)`;
const FILL_IN = "(?:er|mij|me|ons|mijn|onze|even|eens|maar|nu|ook|gewoon|toch|dan|snel|direct|meteen|deze|die|de|het|een|1|2|4|beide|alle|alleen|enkel|allemaal|nieuwe|nieuw|verse|andere|frisse|set|setje|stel|versleten|kapotte|lekke|naar|van|op|volledig|volledige|hele)";
const SOFT = "zachte(?! (?:bocht|berm|curb|aanpak|landing|setup|vering|veren|stabilisator|stem|toon|tik))|(?<!(?:praat|spreek|rij|rem|stuur|te) )zacht|softs?";
const MEDIUM = "mediums?(?! (?:tempo|snelheid|vleugel|downforce|druk))|middel ?harde?|mediumbanden|gemiddelde banden";
const HARD = "(?<!middel )harde(?! (?:klap|crash|botsing|wind|regen|rem|bocht|kern|cijfers|setup|vering|veren|stabilisator|woorden|stem|curb|tik))|hards|(?<=(?:op|de|naar|set|banden|wielen) )hard|hard(?= (?:banden|rubber|compound)(?: |$))";
const RAIN =
  "regenbanden|regenband|regen banden|regenrubbers?|regenset|natte banden|natweerbanden|nat weer banden|natte(?! (?:baan|weg|piste|plek|plekken|stukken|bocht|curb|lijn|track|omstandigheden))|(?:full )?wets?|intermediates?|inters?|tussenbanden|banden voor (?:de |in de )?(?:regen|nat)|(?<=(?:zet|doe|gooi|ga|gaan|wissel)(?: \\w+){0,2} op )regen";
const DRY = "slicks?|droogweerbanden|droogweer banden|droge banden|banden voor (?:het )?droge?";
const COMP = `(?:${SOFT}|${MEDIUM}|${HARD}|${RAIN}|${DRY})`;
const COMPB = `${COMP}(?: ${TY})?`;

// ── Carburant, réparations, pièces ───────────────────────────────────────────
const FUEL = "(?:brandstof|benzine|sprit|fuel|peut|nafte?|mazout|(?:virtuele )?energie)";
const FILL_IMP = "(?:tank|vul|gooi|giet|doe|pomp|steek|voeg|zet|geef)";
const FILL = `(?:${FILL_IMP}|tanken|vullen|bijvullen|bijtanken|gieten)`;
const FIX_IMP = "(?:repareer|herstel|fix|fiks|maak)";
const FIX_INF = "(?:repareren|herstellen|fixen|fiksen|oplappen|maken)";
const FIX = `(?:${FIX_IMP}|${FIX_INF})`;
const REPAIR = "(?:reparaties?|herstelling(?:en)?)";
const BODY = "(?:carrosserie|koetswerk|bodywork|aero|aerodynamica|voorvleugel|achtervleugel|vleugel|neus|spoiler)";
const CAR = "(?:alles|het allemaal|auto|wagen|bolide|schade|ophanging|motor|versnellingsbak|besturing|stuurinrichting|hem|m|het|boel)";
const WING = `(?<!${FIX}(?: \\w+){0,3} )`;
const NO_FIX = `(?! (?:niet )?(?:laten )?${FIX_INF}(?: |$))`;
const DUCT = "(?:remkoeling|remkanalen|remkanaal|remluchtkanalen|remventilatie|remducts|rem ducts|brake ducts|ducts|koeling van de remmen)";
/** Verbe seul qui ouvre un nouvel ordre (« … banden erop tank vol »). */
const IMP = `(?:wissel|verwissel|vervang|repareer|herstel|vul|verhoog|verlaag|zet|doe|gooi|monteer|steek|laat|hou|houd|voeg|haal|tank(?= (?:vol|niet|bij|tot|genoeg|maar|hem|m|nog|geen|\\d|${FUEL})))`;
const NEXT = `(?= (?:en|maar|dan|daarna|~|${IMP})(?: |$)|$)`;

/** Ce qu'on peut refuser d'un mot (« X hoeft niet », « laat X zitten », « annuleer X »). */
const THING = `(?:(?:nieuwe |verse |andere |volle |nieuw )*(?:${COMPB}|${TY}|${FUEL}|tankbeurt|tank|${REPAIR}|bandenwissel))`;

// ── Question, constat ────────────────────────────────────────────────────────
const LEAD = "(?:(?:en|maar|zeg|he|hey|oke|ok|dus|nou|derek|nina|allan) )*";
/** Verbe puis sujet en tête de phrase : « wissel je de banden », « kom ik binnen », « moet ik tanken ». */
const ASK = new RegExp(
  `^${LEAD}(?:` +
    `(?:wissel|vervang|monteer|zet|doe|tank|vul|gooi|repareer|herstel|maak|neem|pak|hou|houd|laat|ga|kom|stop|box|pit|rij|haal|red|verlies|win|blijf|geef|heb|ben|start|krijg|steek|leg) (?:ik|je|jij|jullie|gij|ge)` +
    `|(?:wisselen|vervangen|monteren|zetten|doen|tanken|vullen|gooien|repareren|herstellen|maken|nemen|pakken|houden|gaan|komen|stoppen|boxen|pitten|rijden|halen|redden|blijven|hebben|zijn|starten|krijgen|steken|leggen) (?:we|wij|ze|zij|jullie)` +
    `|(?:moet|moeten|mag|mogen|zal|zullen|hoef|hoeven|hoeft|kan|kunnen|is|zijn|was|waren|staat|staan|heeft|hebben|gaat|gaan|blijft|blijven|houden|houdt|werken|werkt|komt|komen|wordt|worden|zit(?! (?:de|mijn|die) (?:straf|tijdstraf|penalty))|zitten|liggen|ligt|dalen|stijgt|stijgen) (?:ik|we|wij|je|jij|jullie|ze|zij|er|de|het|deze|die|dat|mijn|onze|nog|al|${TY}|${COMP})` +
    `|(?:kun|kan|wil|kunt|wilt) (?:je|jij|ge|gij)(?!.* (?:${FIT_INF}|${FIX_INF}|tanken|bijtanken|voltanken|vullen|bijvullen|aftanken|doen|gooien|verhogen|verlagen)(?: |$))|wil (?:je|jij) dat` +
    `)(?: |$)`,
);
const ORDER_VERB = `(?:wissel|verwissel|vervang|monteer|zet|doe|gooi|steek|geef|repareer|herstel|vul|tank(?= (?:vol|bij|tot|\\d))|verhoog|verlaag|laat|hou|houd|annuleer|nodig|straf|~ \\w+)`;
const STATE =
  "is|zijn|was|waren|rij|rijd|rijdt|rijden|zit|zitten|sta|staat|staan|blokkeert|blokkeren|glijdt|glijden|glij|oververhit\\w*|warm|koud|versleten|lek|lekke|klapband|push|pushen|duw|blijft|blijven|houdt|houden|temperatu\\w+|verbruik\\w*|slijt|slijten|slijtage|per ronde|nog \\d+|over|achterstand|voorsprong|bedankt|bedank|dank|merci|voelt|voelen|rem|remmen|rook|brandt|genoeg gehad|bijna|leeg|stuk|kapot|dood";

/** Mots de correction entre deux valeurs. */
const FIXUP = "nee|neen|sorry|pardon|uh|euh|eh|ik bedoel|bedoel|wacht|liever|beter|eerder|eigenlijk|toch|toch maar|of nee|of beter|doe maar|doe toch maar|maak er|maak daar";

/** Essieu ou côté contraire (« alles behalve de voorbanden »). */
const OTHER: Record<string, string> = { voor: "achterbanden", achter: "voorbanden", linker: "rechterbanden", rechter: "linkerbanden", links: "rechterbanden", rechts: "linkerbanden" };
const other = (_: string, lead: string, side: string) => `${lead}alleen ${OTHER[side]}`;
/** « Alle banden behalve linksvoor » : les trois autres roues. */
const butWheel = (_: string, lead: string, side: string, axle: string) =>
  lead + ["linksvoor", "rechtsvoor", "linksachter", "rechtsachter"].filter((w) => w !== `${side.startsWith("l") ? "links" : "rechts"}${axle}`).join(" ");
const SIDE = "(voor|achter|linker|rechter|links|rechts)(?:aan|banden|wielen|kant|zijde| banden)?";

const squeeze = (s: string) => s.replace(/\s+/g, " ").trim();

/** « Verhoog de spanning niet », « niet meer vleugel » : réglage à crans refusé, retiré de la phrase. */
const SETTING = /(^| )(?:\w*spanning\w*|bandendruk|druk|lucht|\w*vleugels?|spoiler|splitter|downforce|\w*rooster|grille?|radiator\w*|koeler|rem(?:koeling|kana\w+|ventilatie|ducts)|\w*ratio|\w*verhouding)( |$)/;
const OTHER_TOPIC = new RegExp(`(^| )(?:${FIX}|ge(?:repareerd|maakt)|${REPAIR}|${FUEL}|${COMP}|tank)( |$)`);
const dropRefusedSettings = (s: string): string =>
  s
    .split(/ (?=(?:en|maar|dan|daarna|~)(?: |$))/)
    .filter((c) => !(/(^| )(?:niet|geen)( |$)/.test(c) && SETTING.test(c) && !OTHER_TOPIC.test(c)))
    .join(" ")
    .replace(/^(?:~|en|maar|dan) /, "");

const prep = (norm: string): string => {
  const said = squeeze(norm.replace(/(^| )(?:alsjeblieft|alstublieft|asjeblieft|als je blieft|als t je blieft|aub|als je wil|als je wilt)(?= |$)/g, "$1 "));
  // Une question reste telle quelle : rien à y réécrire.
  if (ASK.test(said)) return said;
  return dropRefusedSettings(squeeze(
    said
      .replace(/(^| )zo (\w+) (?:als )?mogelijk(?= |$)/g, "$1")
      // « Vergeet niet de banden te wisselen », « vergeet de regenbanden niet » : un ordre.
      .replace(/(^| )vergeet niet (?:om )?(?=\S)/g, "$1")
      .replace(/(^| )vergeet ((?:(?!niet |en |~)\S+ ){1,4})niet(?= |$)/g, "$1$2")
      .replace(/(^| )(?:(?:verlies|verspil) geen (?:tijd|seconde)|(?:wacht|treuzel|aarzel) niet(?: langer)?|niet (?:treuzelen|wachten|aarzelen)|geen (?:probleem|paniek|stress|zorgen))(?= |$)/g, "$1")
      .replace(G(`(^| )maar niet${NEXT}`), "$1niet")
      // La raison ne compte pas (« … want het regent »), l'ordre qui la suit si.
      .replace(G(`(^| )(?:want|omdat|aangezien)(?: (?!(?:${IMP}|~)(?: |$))\\S+)*`), "$1")
      // « Een liter of 20 », « een ronde of 5 ».
      .replace(/(^| )(?:een |1 )?(liter|ronde) of (\d{1,3})(?= |$)/g, "$1$3 $2")
      .replace(/(^| )(?:anderhalve?) (?=bar)/g, "$11.5 ")
      // « Geen banden of brandstof », « zonder banden en reparaties » : deux refus.
      .replace(G(`(^| )(geen|zonder) (${TY}|${FUEL}|${REPAIR}) of (?=${TY}|${FUEL}|${REPAIR})`), "$1$2 $3 en $2 ")
      .replace(G(`(^| )(geen|zonder) (${TY}) en (?=${REPAIR})`), "$1$2 $3 en $2 ")
      // « 20 liter, nee, 30 » : l'unité n'est pas redite.
      .replace(G(`(^| )\\d{1,3} (liters?|procent|ronden?s?) (?:${FIXUP})(?: (?:${FIXUP}))* (\\d{1,3})(?!\\d| \\w)`), "$1$3 $2")
      // « 25 en niet 20 liter », « niet 20 maar 25 liter », « 25 in plaats van 20 ».
      .replace(/(^| )niet \d{1,3}(?:\.\d+)?( \w+)? maar (?:wel )?(\d{1,3}(?:\.\d+)?)(?!\d|\.| \w)/g, "$1$3$2")
      .replace(/(^| )niet \d{1,3}(?:\.\d+)?(?: \w+)? maar (?:wel )?(?=\d)/g, "$1")
      .replace(/(\d)( (?!en |dus |maar |niet |in )\w+)? (?:(?:en |dus |maar )?niet|in plaats van) \d{1,3}(?:\.\d+)?( \w+)?(?= |$)/g, (_, d: string, u?: string, v?: string) => `${d}${u ?? v ?? ""}`)
      // « Niet de zachte maar de harde » ; « harde en geen zachte », « harde in plaats van zachte ».
      .replace(G(`(^| )(?:niet|geen) (?:op |naar )?(?:de |die )?${COMPB} maar (?:wel )?(?=(?:op |naar |de )*${COMP}(?: |$))`), "$1")
      .replace(G(`((?:^| )${COMPB})(?: erop)? (?:(?:en |dus |maar )?(?:niet|geen)|in plaats van) (?:de |die )?${COMPB}(?= |$)`), "$1")
      .replace(G(`(^| )(?:haal )?(?:de |die )?${COMPB} eraf (?:en )?(?=(?:.* )?${COMP}(?: |$))`), "$1")
      // « Repareer de vleugel, niet de ophanging » ; « niet de auto repareren » → « de auto niet repareren ».
      .replace(G(`(^| )(${FIX}(?: \\w+){0,3} (?:${BODY}|${CAR})) (?:en |maar )?niet (?:de |het |alles )?(?:${BODY}|${CAR})(?= |$)`), "$1$2")
      .replace(G(`(^| )niet ((?:(?:de|het|mijn|alle) )*(?:${CAR}|${BODY}))(?: te)? (${FIX_INF})(?= |$)`), "$1$2 niet $3")
      // « Het is niet nodig om banden te wisselen ».
      .replace(/(^| )(?:het |dat )?(?:is |hoeft )?niet nodig (?:om )?(?=(?:\S+ ){0,4}te )/g, "$1niet ")
      // « Ik wil dat je de banden wisselt ».
      .replace(/(^| )ik wil dat (?:je|jij|jullie) ((?:\S+ ){1,6}?)(wissel|vervang|repareer|herstel|tank)(?:t|en)?(?= |$)/g, "$1$3 $2")
      // « Voor en achter » : les quatre. « Alles behalve voor », « niet voor maar achter » : l'autre essieu.
      .replace(/(^| )(?:de )?(?:voor(?:aan|banden)? en (?:de )?achter(?:aan)?|links en rechts)(?= |$)/g, "$1")
      .replace(/(^| )voor en achter(?=banden|wielen)/g, "$1")
      .replace(/(^| )(?:alles|alle banden|alle 4(?: de)?(?: banden)?|allemaal) (?:behalve|uitgezonderd|maar niet) (?:de )?(links|rechts|linker|rechter) ?(voor|achter)(?:aan|band|wiel)?(?= |$)/g, butWheel)
      .replace(G(`(^| )(?:alles|alle banden|alle 4|allemaal) (?:behalve|uitgezonderd|maar niet|op) (?:de )?${SIDE}(?: na)?(?= |$)`), other)
      .replace(G(`(^| )(?:(?:${FIT_IMP}) )?(?:niet|geen) (?:de |nieuwe )*${SIDE} (?:maar )?(?:alleen |enkel |wel )(?:de )?(?=voor|achter|links|rechts|linker|rechter)`), "$1alleen ")
      .replace(G(`(^| )(?:(?:${FIT_IMP}) )?(?:niet|geen) (?:de )?${SIDE} maar (?:de )?(?=voor|achter|links|rechts|linker|rechter)`), "$1alleen ")
      // Quantité refusée : ni un ordre, ni un zéro.
      .replace(G(`(^| )(?:${FILL_IMP} )?(?:er )?(?:niet|geen) (?:${FILL} )?(?:er )?(?:\\d{1,3}(?:\\.\\d+)? (?:liters?|procent|ronden?)|tot (?:aan )?(?:het |de )?(?:einde|eind|finish|streep|meet))(?: ${FUEL})?(?: (?:bij|erbij|in|erin|tanken|bijtanken|bijvullen|vullen))?(?= |$)`), "$1")
      .replace(G(`(^| )(?:(?:tank|gooi|vul|doe|maak) )?(?:(?:hem|m|de tank|de auto|de wagen|maar) )*niet (?:helemaal )?(?:vol(?: ?(?:tanken|gooien|doen))?|aftanken)(?= |$)`), "$1geen volle tank")
      // « Hou de zachte », « we blijven op deze banden », « de banden blijven zitten » : on garde.
      // « Toch de banden houden en … » : infinitif d'ordre, en tête ; « kunnen de banden houden » reste une question.
      .replace(G(`(^ ?(?:(?:toch|maar|nee|eigenlijk|liever|dan|gewoon|oke|ok) )*)(?:(?:de|mijn|deze|die) )*${TY} houden(?= (?:en|maar|dan)(?: |$)|$)`), "$1geen banden")
      .replace(G(`(^| )(?:hou|houd|houden we|we houden|bewaar) (?:(?:nog|maar|gewoon|even|mijn|de|deze|die|dezelfde|huidige|oude) )*(?:${COMPB}|${TY})(?: (?:erop|er op|aan|zo))?(?= |$)`), "$1geen banden")
      .replace(G(`(^| )(?:(?:ik|we) )?(?:blijf|blijven)(?: (?:we|ik|nog|maar|gewoon))* (?:op|met) (?:(?:de|deze|die|dezelfde|mijn|onze|huidige|oude) )*(?:${COMPB}|${TY})(?: (?:rijden|staan))?(?= |$)`), "$1geen banden")
      .replace(G(`(^| )(?:(?:de|deze|mijn|die|huidige|oude) )*(?:${COMPB}|${TY}) (?:blijven|mogen blijven)(?: (?:zitten|erop|staan|liggen))?(?= |$)`), "$1geen banden")
      .replace(G(`(^| )(?:blijf|blijven) van (?:de )?(${TY}|${FUEL}) af(?= |$)`), "$1geen $2")
      .replace(G(`(^| )(${TY}|${FUEL}) (?:met rust laten|laten zoals ze zijn)(?= |$)`), "$1geen $2")
      .replace(G(`(^| )kom niet aan (?:de )?(${TY}|${FUEL})(?= |$)`), "$1geen $2")
      // « Zet de voorbanden op 165 » : une pression, pas un changement.
      .replace(/(^| )(?<!(?:druk|spanning) )(?:de )?(?:(voor|achter)(?:banden|wielen|aan)?|banden) op (\d{2,3}(?:\.\d+)?)(?= |$)(?! (?:liters?|procent|ronden?))/g, "$1druk $2 op $3")
      .replace(/(^| )(verhoog|verlaag) (?:de |alle )?(voor|achter)?(?:banden|wielen)(?= |$)/g, "$1$2 druk $3")
      .replace(/(\d{2,3}) (?=(?:links|rechts|linker|rechter|voor|achter) ?(?:voor|achter|aan|links|rechts)? (?:op )?\d{2,3}(?: |$))/g, "$1 en ")
      .replace(G(`(^| )(?:de )?(${THING}) (?:(?:gewoon|maar|lekker) )*laten (?:zitten|staan|erop|liggen)(?= |$)`), "$1geen $2")
      // « Schade laten zitten », « brandstof hoeft niet », « laat de reparatie maar », « annuleer de regenbanden ».
      .replace(/(^| )(?:laat (?:de )?schade(?: (?:maar|zitten|zo|voor wat het is))*|(?:de )?schade (?:maar )?laten (?:zitten|zo))(?= |$)/g, "$1geen reparatie")
      .replace(/(^| )(tanken|bijtanken|repareren|herstellen|wisselen|banden wisselen) (?:(?:hoeft|hoef) (?:ik |echt |voor mij |je )?niet|is niet nodig)(?= |$)/g, "$1niet $2")
      .replace(G(`(^| )(?:de |het |mijn )*(?:${CAR}|${BODY}) (?:hoeft|hoeven|hoef|moet|moeten) (?:echt |voor mij )?niet (?:gerepareerd|hersteld|gemaakt)(?: te)?(?: worden)?(?= |$)`), "$1geen reparatie")
      .replace(G(`(^| )(?:de |die |een |1 )?(${THING}) (?:(?:hoeft|hoeven|hoef) (?:ik |echt |voor mij |je )?(?:niet|geen)(?: meer)?|(?:is|zijn) niet nodig|heb ik niet nodig|hebben we niet nodig|wil ik niet|willen we niet)(?! te)(?: (?:gewisseld|vervangen|verwisseld|bijgevuld)(?: te)?(?: worden)?)?(?= |$)`), "$1geen $2")
      .replace(G(`(^| )laat (?:de |die |het )?(${THING}) (?:maar )?(?:zitten|zo|staan|erop|liggen|achterwege|weg|met rust|maar)(?= |$)`), "$1geen $2")
      .replace(G(`(^| )(?:annuleer|schrap|cancel|skip|vergeet) (?:maar )?(?:de |die |het )?(${THING})(?: maar)?(?= |$)`), "$1geen $2")
      .replace(G(`(^| )sla (?:de |die |het )?(${THING}) over(?= |$)`), "$1geen $2")
      .replace(G(`(^| )(?:de |die )?(${THING}) (?:annuleren|schrappen|weglaten|overslaan|cancelen)(?= |$)`), "$1geen $2")
      // « Wissel de banden niet » → « niet wissel de banden ».
      .replace(G(`(^| )(?<!(?:niet|geen) )((?:${IMP}|${FIT_IMP}|${FIX_IMP}|tank)(?= ))((?: (?!(?:~|en|maar|dan|niet|geen|niks|niets|alleen|enkel|${IMP})(?: |$))\\S+){0,6}) niet(?= |$)(?! (?:te |laten |${FIT_INF}|${FIX_INF}|tanken|bijtanken|bijvullen|voltanken)(?: |$)?)`), "$1~ niet $2$3")
      .replace(/^~ /, "")
      // « Regenbanden niet », en fin de proposition.
      .replace(G(`(^| )(?<!niet(?: \\S+){0,6} )(?:de |die )?(${THING}) niet${NEXT}`), "$1geen $2")
      .replace(/^(?:nee|neen|nou nee) (?=\S)/, "")
      // Deux ordres d'affilée, sans « en » : une coupure entre les deux.
      .replace(G(`(?<!(?:^| )(?:niet|geen|ik|we|wij|je|jij|de|een|1|halve|volle|half|mijn|hele|kwart|driekwart|en|dan|maar|om|te|~|gooi|vul|doe|toch|daarna|nu|eerst|kun|kan|wil)) (?=${IMP}(?: |$))`), " ~ "),
  ));
};

const CAR_OBJ = `(?:(?:me|mij|ons|even|eens|maar|dan|ook|nu|gewoon|toch|volledig|helemaal|meteen) )*(?:(?:de|mijn|onze|alle|al|die|hele) )*${CAR}(?: ${CAR})?`;
/** Réparation niée plus loin (« … niet ») : laissée à `repairNone`. */
const NOT_AFTER = `(?! (?:maar |dus )?niet(?: |$))`;
const NOT_BEFORE = "(?<!(?:^| )(?:niet|geen|zonder|niks|niets|nooit|niet te|niks te|niets te|zonder te|stop met|stoppen met|stop de) )";

export const PIT_NL: SlavicPit = {
  prep,
  breaks: new Set(["en", "maar", "dan", "daarna", "vervolgens", "~"]),
  clause: /^(?:en|maar|dan|daarna|~)$/,
  neg: /^(?:niet|geen|zonder|nooit)$/,
  carry: new RegExp(`^(?:${FIT}|${FILL_IN}|te|om|${TY}|volle)$`),
  cancel: /^(?:annuleer|annuleren|schrap|schrappen|cancel)$/,
  remove: /^(?:eraf|verwijder|verwijderen|demonteer|afhalen)$/,
  fuelWord: new RegExp(`(^| )(?:${FUEL}|tank|tanken|bijtanken|bijvullen|vullen|vul|liters?)( |$)`),
  lex: {
    notOrder: new RegExp(
      `${ASK.source}` +
        `|(^| )(?:als|indien|wanneer|mocht|zodra|tenzij|hoe|hoeveel|hoelang|wat(?! (?:meer|minder|hoger|lager|extra|lucht|druk|${FUEL})(?: |$))|welke?|waarom|waarmee|waar|wie|of(?! (?:nee|beter|liever|toch))|dat ik|misschien|eventueel|ik denk|denk je|denk jij|vind je|vind jij|volgens jou|raad je|stel je voor|zouden|zou(?! (?:graag|liever|het liefst))|advies|iemand|hij|zij|ze (?:hebben|rijden|zijn|staan|gaan|komen)|(?:de |het )?leiders?|koploper|teamgenoot|teammaat|ploegmaat|ploeggenoot|concurrent\\w*|tegenstander\\w*|achter (?:mij|me|ons)|(?:auto|wagen|gast|die) voor (?:mij|me|ons)|voor (?:mij|me) (?:zit|rijdt|heeft)|vorige|vorig|daarnet|daarstraks|zonet|het (?:nog )?(?:vol|uit)(?:houden)?|genoeg (?:is|hebben)|rijders?wissel|twijfel|twijfelen|vraag|${FUEL} genoeg|genoeg$|(?:auto|wagen|gast|iemand) (?:links|rechts)\\w*)( |$)` +
        `|(^| )(?:toch|he|niet waar|of niet|of wel|niet dan)$` +
        `|(^| )(?:heb|hebt|heeft|hebben|had|hadden|ben|is|zijn|was|waren|werd|werden) (?:\\S+ )*(?:ge\\w+(?:d|t)|vervangen|genomen|gekozen|bijgevuld|volgetankt|hersteld|verwisseld)$` +
        `|^(?!(?:.* )?${ORDER_VERB}(?: |$)).*(?:^| )(?:heb|hebt|hebben|had)(?: |$)` +
        `|^(?!(?:.* )?${ORDER_VERB}(?: |$)).*(?:^| )(?:${STATE})(?: |$)`,
    ),
    correction: FIXUP,
    full: W(
      `(?:${FILL_IMP}|maak) (?:(?:hem|m|em|de|die|auto|wagen|tank|bak|maar|nu|helemaal|gewoon|eens|even|me|mij|ons|weer|terug|${FUEL}) )*(?:vol(?! gas)|helemaal op|tot de rand|tot boven)|(?<!half )vol ?(?:tanken|gooien|doen)|aftanken|afvullen|volle tank|(?:de )?tank vol|helemaal vol|tot de rand|tjokvol|maximale? (?:${FUEL}|tanken)|maximaal tanken|voll?e(?:dige)? energie|^(?:maar )?vol(?: maar)?$|^(?:maar )?vol(?= (?:en|maar|~|geen|nieuwe|verse|4|${COMP})(?: |$))`,
    ),
    end: new RegExp(
      `(?<=(?:^| )(?:${FUEL}|tank|tanken|bijtanken|vul|vullen|bijvullen|liters?|genoeg)(?: \\S+)*)( )(?:tot|voor) (?:aan |op )?(?:het |de |t )?(?:einde|eind|finish|streep|meet|vlag|hele race|hele wedstrijd|rest van de (?:race|wedstrijd))(?! (?:van )?(?:de |deze |het |mijn )?(?:stint|ronde|sessie|uur|rechte))( |$)` +
        `|^(?:maar )?tot (?:aan |op )?(?:het |de )?(?:einde|eind|finish|meet)(?: van de (?:race|wedstrijd))?$` +
        `|(^| )(?:(?:genoeg |zodat we |net genoeg )(?:\\S+ )*?)?om (?:(?:de |het )?(?:finish|einde|eind|meet|race) (?:te halen|uit te rijden)|te finishen|uit te rijden)( |$)`,
    ),
    none: W(
      `(?:geen|zonder) (?:(?:druppel|extra|nieuwe|te) )*(?:${FUEL}(?! meer)|tankbeurt|tanken|volle tank|tank|bij te (?:tanken|vullen))|niet (?:te |bij |bij te )?(?:tanken|bijtanken|bijvullen|vullen)|niet (?:tank|vul)(?: (?:bij|${FUEL}|de tank|de auto|maar|er|nog))*|niet (?:doe|gooi|steek|voeg|giet|zet) (?:(?:er|nog|de|extra|maar) )*${FUEL}|(?:0|nul) (?:liters?|${FUEL})|(?:niks|niets) (?:bij)?tanken|tank (?:niks|niets)`,
    ),
    litres: WN(`${N} (?:l|liters?|litertjes)`),
    pct: WN(`${N} (?:procent|percent)`),
    laps: WN(`voor ${N} (?:ronden?|rondes|rondjes?|toeren|laps?)|${N} (?:ronden?|rondes|rondjes?|toeren|laps?) (?:extra )?${FUEL}`),
    fractions: [
      [W("halve tank|halve bak|half ?vol|tank half|(?:tot )?(?:de )?helft(?: van de tank)?|tot halverwege"), 50],
      [W("(?:driekwart|3 kwart|3 4e|drie vierde|3 vierden?)(?: (?:van de )?tank| vol)?"), 75],
      [W("(?:tweederde|2 derden?|2 3e)(?: (?:van de )?tank| vol)?"), 67],
      [W("(?<!(?:3|drie) )kwart (?:(?:van de )?tank|vol)|(?:een |1 )(?:kwart|vierde)(?: (?:van de )?tank| vol)?"), 25],
      [W("(?:een |1 )derde(?: (?:van de )?tank| vol)?"), 33],
    ],
    change: W(
      `${FIT}(?: ${FILL_IN})* (?:${TY}|setje)|${TY} (?:(?:allemaal|alle 4|nu|direct|laten|te) )*(?:${FIT_INF}|erop|eronder)|${TY} moeten (?:eraf|gewisseld|vervangen)(?: worden)?|(?:alle )?4 (?:(?:nieuwe|verse|andere|frisse) )?${TY}|(?:nieuwe|verse|frisse|andere) ${TY}|(?:nieuw|vers|nieuwe) (?:setje|set|rubber|stel)|wel ${TY}|bandenwissel|banden wissel|(?:wissel|vervang) ze|(?:wissel|vervang) (?:de |die |mijn )?oude ${TY}`,
    ),
    front: W(
      `voor(?:banden|wielen)|voor(?:ste)? (?:banden|wielen)|(?:${TY}|${COMP}) (?:aan de |op de )?(?:vooraan|voorkant|vooras)|(?:${TY}|${COMP}) voor(?= (?:en|maar|dan|~|erop)(?: |$)|$)|(?:alleen|enkel|slechts) (?:(?:de|aan|op) )*(?:voor|vooraan|voorste|voorkant|voorzijde|vooras)|(?:wissel|vervang)(?: \\w+){0,2} (?:vooraan|voorkant|vooras|voor(?=$))`,
    ),
    rear: W(
      `achter(?:banden|wielen)|achter(?:ste)? (?:banden|wielen)|(?:${TY}|${COMP}) (?:aan de |op de )?(?:achteraan|achterkant|achteras)|(?:${TY}|${COMP}) achter(?= (?:en|maar|dan|~|erop)(?: |$)|$)|(?:alleen|enkel|slechts) (?:(?:de|aan|op) )*(?:achter|achteraan|achterste|achterkant|achterzijde|achteras)|(?:wissel|vervang)(?: \\w+){0,2} (?:achteraan|achterkant|achteras|achter(?=$))`,
    ),
    left: W(`linker(?:banden|wielen)|linker (?:banden|wielen)|${TY} (?:aan de )?(?:links|linkerkant|linkerzijde)|(?:alleen|enkel) (?:(?:de|aan) )*(?:links|linker|linkerkant|linkerzijde|linkse)|(?:wissel|vervang)(?: \\w+){0,2} (?:links|linkerkant|linkerzijde)|links (?:maar |alleen |enkel )?(?:nieuwe|verse) ${TY}`),
    right: W(`rechter(?:banden|wielen)|rechter (?:banden|wielen)|${TY} (?:aan de )?(?:rechts|rechterkant|rechterzijde)|(?:alleen|enkel) (?:(?:de|aan) )*(?:rechts|rechter|rechterkant|rechterzijde|rechtse)|(?:wissel|vervang)(?: \\w+){0,2} (?:rechts|rechterkant|rechterzijde)|rechts (?:maar |alleen |enkel )?(?:nieuwe|verse) ${TY}`),
    wheels: [
      ["fl", wheel("links", "linker", "voor")],
      ["fr", wheel("rechts", "rechter", "voor")],
      ["rl", wheel("links", "linker", "achter")],
      ["rr", wheel("rechts", "rechter", "achter")],
    ],
    keep: W(
      `(?:geen|zonder) (?:(?:nieuwe|verse|andere|frisse|de|een|1|nieuw|te|om) )*(?:${TY}|bandenwissel|banden wissel|set|setje)(?: (?:te )?(?:wisselen|vervangen))?|niet ${FIT}(?: ${FILL_IN})* (?:${TY}|ze)|niet van banden wisselen|${TY} niet (?:te |laten )?${FIT_INF}|niet (?:te )?wisselen|dezelfde ${TY}|zelfde ${TY}|raak (?:(?:de|deze|mijn|die) )*${TY} niet aan|(?:kom|zit) niet aan (?:(?:de|deze|mijn|die) )*${TY}|laat (?:(?:de|deze|mijn|die) )*${TY} (?:zitten|erop|staan|zo)`,
    ),
    compounds: [
      ["soft", W(SOFT)],
      ["medium", W(MEDIUM)],
      ["hard", W(HARD)],
      ["wet", W(RAIN)],
      ["dry", W(DRY)],
    ],
    repairAll: new RegExp(
      `(^| )${NOT_BEFORE}(?:(?:repareer|herstel|fix|fiks) ${CAR_OBJ}${NOT_AFTER}|maak ${CAR_OBJ} (?:weer |terug |helemaal )*(?:heel|in orde|goed)|lap ${CAR_OBJ} op|(?:de |alle |mijn |hele )*${CAR} (?:(?:volledig|helemaal|even|laten|weer) )*(?:repareren|herstellen|fixen|fiksen|oplappen|heel maken)|(?:auto|wagen|schade|ophanging) moet(?:en)? (?:gerepareerd|hersteld|gemaakt)|(?:repareer|herstel|fix|repareren|herstellen)(?: (?:maar|ook|even))?${NEXT}|volledige? (?:${REPAIR}|repareren|herstellen)|(?:(?<!(?:stop|stoppen|wacht|wachten) )met|alleen|enkel|alle|doe|doe de|doe alle) (?:${REPAIR}|repareren|herstellen)|${REPAIR} (?:graag|uitvoeren|doen))( |$)`,
    ),
    repairBody: new RegExp(
      `(^| )${NOT_BEFORE}(?:(?:repareer|herstel|fix|fiks|maak) (?:(?:alleen|enkel|maar|even|de|het|mijn) )*${BODY}${NOT_AFTER}|(?:alleen|enkel) (?:(?:de|het) )?(?:carrosserie|koetswerk|bodywork|aero|aerodynamica)(?: ${FIX_INF})?|${BODY} (?:laten )?(?:repareren|herstellen|fixen|fiksen|maken))( |$)`,
    ),
    repairNone: W(
      `(?:niet|niks|niets) (?:te |laten )*(?:${FIX}|repareer)|niet doe (?:de |alle )*${REPAIR}|(?:repareer|herstel|fix) (?:niks|niets|niet)|(?:geen|zonder) (?:(?:enkele|te|de) )*(?:${REPAIR}|repareren|herstellen)|(?:repareer|herstel|fix) ${CAR_OBJ} niet`,
    ),
    penalty: W("(?:zit|los) (?:(?:de|mijn|die) )*(?:straf|penalty|tijdstraf) (?:uit|in)|(?:straf|penalty|tijdstraf) (?:uitzitten|inlossen|uitdienen|uitvoeren|nemen)|neem (?:(?:de|mijn) )*(?:straf|penalty)"),
    except: W(
      `alles (?:behalve|uitgezonderd|zonder|maar geen|maar niet|uitgenomen) (?:(?:de|het) )?(?:${FUEL}|tanken|${TY}|bandenwissel|${REPAIR}|repareren)|alles op (?:(?:de|het) )?(?:${FUEL}|tanken|${TY}|${REPAIR}) na`,
    ),
    exceptFuel: /brandstof|benzine|sprit|fuel|peut|naft|mazout|energie|tanken/,
    exceptTyres: /band|wiel|rubber|sloffen/,
    box: new RegExp(
      `^(?!(?:.* )?(?:(?:in|op|na) ronde \\d+|(?:over|nog|na|in) \\d+ (?:rond\\w+|toer\\w*|minu\\w+|lap\\w*)|(?:kom|komen|ga|gaan|stop|stoppen|box|pit|duik)(?: (?!binnen|in|en|maar|~)\\w+){0,3} niet(?! (?:tanken|${FIT_INF}|${FIX_INF})))(?: |$))(?:.* )?` +
        `(?:(?:ik kom|kom ik|we komen|komen we|ik ga|we gaan|ga ik|ik rij|ik duik)(?: (?!niet|over|en|maar)\\w+){0,3} (?:binnen(?! \\d)|(?:de )?(?:pits?|box|boxen|pitstraat) in|naar (?:de )?(?:pits?|box|boxen))|(?:box|boxen|pit|pitten|pitstop|pit stop|stop|binnen) (?:deze|volgende|nu deze|in deze|de volgende|einde) ronde|(?:deze|volgende) ronde (?:\\w+ )?(?:binnen|box|pit|de pits in|naar de pits)|ik (?:stop|box|pit) (?:nu|deze|volgende)|(?:ik ga|we gaan) (?:\\w+ ){0,3}(?:pitten|boxen)|ik maak (?:een |1 |mijn )?(?:pit ?)?stop|box box|box nu|ik (?:box|pit)(?=$| ~| en))(?: |$)`,
    ),
    parts: [
      ["frontWing", W(`${WING}(?:voor ?vleugel|voorste vleugel|frontvleugel|voorspoiler|splitter|vleugel (?:vooraan|aan de voorkant))${NO_FIX}`)],
      ["wing", W(`${WING}(?:achter ?vleugel|achterste vleugel|achterspoiler|vleugels?|vleugelstand|spoiler|downforce|neerwaartse druk)${NO_FIX}`)],
      ["grille", W("(?:radiator|koel|koeler)? ?(?:grille|grill|rooster)|radiatorrooster|radiator(?:tape|afdekking)?|tape op de (?:radiator|neus)|koeler")],
      ["ductsFront", W(`voorste ${DUCT}|${DUCT} (?:voor|vooraan|voorste|aan de voorkant|van de voorremmen|op de vooras)`)],
      ["ductsRear", W(`achterste ${DUCT}|${DUCT} (?:achter|achteraan|achterste|aan de achterkant|van de achterremmen|op de achteras)`)],
      ["ducts", W(DUCT)],
      ["ratio", W(`(?:brandstof|energie)? ?ratio|brandstofratio|energieratio|(?:brandstof|energie)verhouding|verhouding`)],
    ],
    up: W("meer|extra|verhoog|verhogen|omhoog|hoger|hogere|erbij|bij|plus|sluit|sluiten|dicht|dichter|dichtplakken|afplakken|plak|pomp|oppompen|voeg|toevoegen|opvoeren"),
    down: W("minder|verlaag|verlagen|omlaag|lager|lagere|eraf|af|weg|min|open|openen|opener|openzetten|verminder|verminderen|reduceer|haal|terug|lucht uit|leeg|leeglopen|aflaten"),
    steps: /(^| )(\d{1,2}) (?:klik\w*|clicks?|stap|stappen|standen|punt|punten|tikken|tikjes|tik|tandje|tandjes|graden|posities)( |$)/,
    advised: W("aanbevolen|aangeraden|geadviseerde?|gemeten|juiste|correcte|goede"),
    press: W("(?:banden|voorbanden|achterbanden)?(?:spanning|spanningen)|bandendruk|(?<!neerwaartse )druk(?! (?:bezig|verkeer|hier|achter (?:me|mij|ons)|op (?:hem|de (?:auto|wagen)))(?: |$))|drukken|oppompen|pomp(?= .*(?:banden|voor|achter|op))|lucht|kpa|kilopascal|(?<=\\d )bar|psi"),
    pressFront: W("voor(?! (?:de|het|mij|me|ons) )|vooraan|voorbanden|voorste|voorkant|vooras|voorwielen"),
    pressRear: W("achter|achteraan|achterbanden|achterste|achterkant|achteras|achterwielen"),
    pressTo: /^(?:op|naar|tot)$/,
    pressState: W("is|zijn|was|waren|stijgt|stijgen|zakt|zakken|daalt|dalen|loopt|lopen|blijft|blijven|heeft|heb|hebben|herinner|waarschuw|minuten?|minuut|seconden?|ronden?|rondes"),
  },
};

/** Roue nommée : « linksvoor », « voor links », « linkervoorband », « voorband links ». */
function wheel(side: string, adj: string, axle: string): RegExp {
  return W(
    `${side} ?${axle}(?:aan|band|wiel)?(?! (?:me|mij|ons|je|de|het|die|in)(?: |$))|${adj} ?${axle}(?:band|wiel|kant)?|${axle}(?:aan|band|wiel)? (?:aan de )?${side}|${axle}ste ${adj}(?: ?(?:band|wiel))?`,
  );
}
