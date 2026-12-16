/**
 * Suite « Ordres au stand en néerlandais » : réglages en une phrase, verbes séparables,
 * « niet » après le complément, corrections, refus, questions et constats écartés,
 * réponses courtes, insultes ; et aucune fuite d'une langue vers l'autre.
 */

import { section, eq, ok } from "../assert";
import { normalize } from "@/lib/engineer/router";
import { asksAbout, mentionsPit, notAnOrder, parsePitOrder, type PitOrder } from "@/lib/engineer/pitRequest";
import { answerGrammar } from "@/lib/engineer/pitOrderFlow";
import { parseCornerCommand } from "@/lib/engineer/cornerMute";
import { dutchOrdinals } from "@/lib/engineer/dutchOrdinals";
import { everyLaps, parseLapReport, periodicOnceOnly } from "@/lib/engineer/lapReports";
import { carOnly, parseCarPickReply } from "@/lib/engineer/carPick";
import { parseRecall, topicsIn } from "@/lib/engineer/recall";
import { followUp, hasPronoun, splitQuestions } from "@/lib/engineer/dialogue";
import { isRadioCheck, isThanks } from "@/lib/engineer/courtesy";
import { classifyCrashReply } from "@/lib/engineer/crashReply";
import { parseLapPrefReply } from "@/lib/engineer/lapPrefReply";
import { isOffRole, offRole } from "@/lib/engineer/offRole";
import { hasRequest, isInsult, withoutInsults } from "@/lib/engineer/insults";
import { firstRunReply } from "@/lib/engineer/firstRunReplies";
import { parseWhyNotTold } from "@/lib/engineer/whyNotTold";
import { flagsOf, similar, vague } from "@/lib/engineer/driverRadio";

/** Phrase telle que le routeur la donne aux modules. */
const n = (s: string) => normalize(s, "nl");

const full = { kind: "full" } as const;
const none = { kind: "none" } as const;
const end = { kind: "end" } as const;
const all = (compound?: string) => ({ kind: "change", axle: "all", ...(compound ? { compound } : {}) }) as PitOrder["tyres"];
const axle = (a: string, compound?: string) => ({ kind: "change", axle: a, ...(compound ? { compound } : {}) }) as PitOrder["tyres"];
const wheels = (...w: string[]) => ({ kind: "change", axle: "all", wheels: w }) as PitOrder["tyres"];
const keep = { kind: "keep", axle: "all" } as const;
const litres = (value: number) => ({ kind: "litres", value }) as const;
const pct = (value: number) => ({ kind: "pct", value }) as const;
const laps = (value: number) => ({ kind: "laps", value }) as const;

type Case = [string, PitOrder | null];

const ORDERS: Case[] = [
  // Pneus : changer, gomme, essieu, roue.
  ["Wissel de banden", { tyres: all() }],
  ["Banden wisselen", { tyres: all() }],
  ["Zet er nieuwe banden op", { tyres: all() }],
  ["Doe maar 4 nieuwe banden", { tyres: all() }],
  ["We wisselen alle 4 de banden", { tyres: all() }],
  ["Verse banden graag", { tyres: all() }],
  ["Nieuw setje banden erop", { tyres: all() }],
  ["Kun je de banden wisselen?", { tyres: all() }],
  ["Ik heb een lekke band, wissel de banden", { tyres: all() }],
  ["Ik heb nieuwe banden nodig", { tyres: all() }],
  ["De banden moeten gewisseld worden", { tyres: all() }],
  ["Zet er zachte banden op", { tyres: all("soft") }],
  ["Doe de zachte maar", { tyres: all("soft") }],
  ["Gooi er softs op", { tyres: all("soft") }],
  ["Zet er mediums onder", { tyres: all("medium") }],
  ["Medium banden alsjeblieft", { tyres: all("medium") }],
  ["Doe middelharde banden", { tyres: all("medium") }],
  ["Steek er harde banden op", { tyres: all("hard") }],
  ["We gaan op de harde", { tyres: all("hard") }],
  ["Regenbanden erop", { tyres: all("wet") }],
  ["Zet me op regen", { tyres: all("wet") }],
  ["Zet de natte banden klaar", { tyres: all("wet") }],
  ["Leg er inters op", { tyres: all("wet") }],
  ["Slicks", { tyres: all("dry") }],
  ["Monteer droogweerbanden", { tyres: all("dry") }],
  ["Ik zou graag zachte banden willen", { tyres: all("soft") }],
  ["Zo snel mogelijk regenbanden", { tyres: all("wet") }],
  ["Regenbanden, want het giet", { tyres: all("wet") }],
  ["Wissel alleen de voorbanden", { tyres: axle("front") }],
  ["Alleen achter", { tyres: axle("rear") }],
  ["Vervang de achterbanden", { tyres: axle("rear") }],
  ["Zachte banden vooraan", { tyres: axle("front", "soft") }],
  ["Nieuwe banden voor en achter", { tyres: all() }],
  ["Alleen de linkerbanden", { tyres: axle("left") }],
  ["Wissel alleen rechts", { tyres: axle("right") }],
  ["Alles behalve de voorbanden", { tyres: axle("rear") }],
  ["Niet de voorbanden, alleen de achterbanden", { tyres: axle("rear") }],
  ["Wissel linksvoor", { tyres: wheels("fl") }],
  ["Vervang de rechterachterband", { tyres: wheels("rr") }],
  ["Wissel linksvoor en rechtsachter", { tyres: wheels("fl", "rr") }],
  ["Wissel 2 banden", { tyres: { kind: "change", axleUnclear: true, axle: "all" } }],
  // Garder.
  ["Geen banden", { tyres: keep }],
  ["Wissel de banden niet", { tyres: keep }],
  ["De banden niet wisselen", { tyres: keep }],
  ["Geen nieuwe banden", { tyres: keep }],
  ["Je hoeft de banden niet te wisselen", { tyres: keep }],
  ["Banden hoeven niet", { tyres: keep }],
  ["Hou deze banden", { tyres: keep }],
  ["Hou de zachte", { tyres: keep }],
  ["Laat de banden zitten", { tyres: keep }],
  ["We blijven op deze banden", { tyres: keep }],
  ["Dezelfde banden", { tyres: keep }],
  ["Zonder bandenwissel", { tyres: keep }],
  ["Zet de regenbanden er niet op", { tyres: keep }],
  ["Zet er geen regenbanden op", { tyres: keep }],
  ["Ik wil geen zachte banden", { tyres: keep }],
  ["Annuleer de regenbanden", { tyres: keep }],
  ["Laat die regenbanden maar", { tyres: keep }],
  ["Wissel de voorbanden niet", { tyres: keep }],
  ["Haal de regenbanden eraf", { tyres: all("dry") }],
  ["Regenbanden eraf, slicks erop", { tyres: all("dry") }],
  // Carburant, énergie.
  ["Tank vol", { fuel: full }],
  ["Voltanken", { fuel: full }],
  ["Gooi hem maar vol", { fuel: full }],
  ["Volle tank", { fuel: full }],
  ["Doe de tank vol", { fuel: full }],
  ["Vul de tank helemaal op", { fuel: full }],
  ["Vul brandstof bij tot het einde", { fuel: end }],
  ["Vul 20 liter bij", { fuel: litres(20) }],
  ["Doe er 20 liter bij", { fuel: litres(20) }],
  ["Doe een liter of 20", { fuel: litres(20) }],
  ["Tank 50 procent", { fuel: pct(50) }],
  ["80 procent energie", { fuel: pct(80) }],
  ["Halve tank", { fuel: pct(50) }],
  ["Doe de tank half vol", { fuel: pct(50) }],
  ["Driekwart tank", { fuel: pct(75) }],
  ["Een kwart tank", { fuel: pct(25) }],
  ["Brandstof voor 8 ronden", { fuel: laps(8) }],
  ["Energie voor 5 rondjes", { fuel: laps(5) }],
  ["Tank tot de finish", { fuel: end }],
  ["Genoeg om te finishen", { fuel: end }],
  ["Tot de meet", { fuel: end }],
  ["Geen brandstof", { fuel: none }],
  ["Niet tanken", { fuel: none }],
  ["Tank niet", { fuel: none }],
  ["Doe er geen benzine bij", { fuel: none }],
  ["Tank hem niet vol", { fuel: none }],
  ["Niet voltanken", { fuel: none }],
  ["Vul de tank niet bij", { fuel: none }],
  ["Brandstof hoeft niet", { fuel: none }],
  ["Je hoeft niet te tanken", { fuel: none }],
  // Réparations, pénalité.
  ["Repareer alles", { repair: "all" }],
  ["Repareer de auto", { repair: "all" }],
  ["De auto repareren", { repair: "all" }],
  ["Maak de auto weer in orde", { repair: "all" }],
  ["Herstel de schade", { repair: "all" }],
  ["Repareer", { repair: "all" }],
  ["Volledige reparatie", { repair: "all" }],
  ["Kun je de ophanging repareren", { repair: "all" }],
  ["Alleen de carrosserie", { repair: "body" }],
  ["Repareer alleen het koetswerk", { repair: "body" }],
  ["Repareer de voorvleugel", { repair: "body" }],
  ["Repareer de auto niet", { repair: "none" }],
  ["Repareer niet", { repair: "none" }],
  ["De auto niet repareren", { repair: "none" }],
  ["Repareer de schade maar niet", { repair: "none" }],
  ["Repareer de vleugel niet", { repair: "none" }],
  ["Je hoeft niks te repareren", { repair: "none" }],
  ["Geen reparatie", { repair: "none" }],
  ["Zonder reparaties", { repair: "none" }],
  ["Laat de schade zitten", { repair: "none" }],
  ["Reparatie is niet nodig", { repair: "none" }],
  ["Repareer niet alles, alleen de carrosserie", { repair: "body" }],
  ["Zit de straf uit", { penalty: true }],
  // Plusieurs réglages.
  ["Tank vol, 4 nieuwe banden en geen reparatie", { fuel: full, tyres: all(), repair: "none" }],
  ["Zet er mediums op en vul 40 liter bij", { fuel: litres(40), tyres: all("medium") }],
  ["Wissel de banden en repareer", { tyres: all(), repair: "all" }],
  ["Wissel de banden niet, tank vol", { fuel: full, tyres: keep }],
  ["Repareer de auto niet, wissel de banden", { tyres: all(), repair: "none" }],
  ["Wissel de banden, niet repareren", { tyres: all(), repair: "none" }],
  ["Geen banden of brandstof, alleen reparatie", { fuel: none, tyres: keep, repair: "all" }],
  ["Hou de banden en doe er 15 liter bij", { fuel: litres(15), tyres: keep }],
  ["Alles behalve brandstof", { fuel: none, tyres: all(), repair: "all" }],
  ["Alles behalve banden", { tyres: keep, fuel: end, repair: "all" }],
  ["Vergeet niet de banden te wisselen", { tyres: all() }],
  ["Vergeet de regenbanden niet", { tyres: all("wet") }],
  ["Verlies geen tijd, wissel de 4 banden", { tyres: all() }],
  ["Wissel banden, repareer niet, tank vol", { fuel: full, tyres: all(), repair: "none" }],
  ["Banden laten zitten en alles repareren", { tyres: keep, repair: "all" }],
  ["Repareer alleen de vleugel, niet de ophanging", { repair: "body" }],
  ["Niet alles repareren", { repair: "none" }],
  ["Niet de auto repareren", { repair: "none" }],
  ["Doe de reparatie niet", { repair: "none" }],
  ["Laten we regenbanden nemen", { tyres: all("wet") }],
  ["Het is niet nodig om banden te wisselen", { tyres: keep }],
  ["Ik wil dat je de banden wisselt", { tyres: all() }],
  ["Vervang de versleten banden", { tyres: all() }],
  ["Zet de zachte banden niet op, zet de harde erop", { tyres: all("hard") }],
  ["Er is schade, repareer alles", { repair: "all" }],
  ["Niet tanken, nieuwe banden", { fuel: none, tyres: all() }],
  ["Niet tanken, wel banden", { fuel: none, tyres: all() }],
  ["Niet wisselen, tank vol", { fuel: full, tyres: keep }],
  ["Geen nieuwe voorbanden, wel achterbanden", { tyres: axle("rear") }],
  ["Tanken hoeft niet", { fuel: none }],
  ["De vleugel hoeft niet gerepareerd te worden", { repair: "none" }],
  ["Verhoog de spanning niet en tank vol", { fuel: full }],
  ["Alle banden behalve linksvoor", { tyres: wheels("fr", "rl", "rr") }],
  ["Vol, zachte banden", { fuel: full, tyres: all("soft") }],
  ["Verlaag de voorbanden met 2", { adjust: [{ part: "pressure", wheels: ["fl", "fr"], dir: -1, steps: 2 }] }],
  ["Druk linksvoor 165, rechtsvoor 163", { adjust: [
    { part: "pressure", wheels: ["fl"], value: 165, unit: "kpa" },
    { part: "pressure", wheels: ["fr"], value: 163, unit: "kpa" },
  ] }],
  ["Boxen deze ronde", { box: true }],
  // Nombres en lettres : soudés et inversés.
  ["Vul vijfentwintig liter bij", { fuel: litres(25) }],
  ["Vul vijf en twintig liter bij", { fuel: litres(25) }],
  ["Doe er tweeëntwintig liter bij", { fuel: litres(22) }],
  ["Brandstof voor twaalf ronden", { fuel: laps(12) }],
  ["Tank tachtig procent", { fuel: pct(80) }],
  ["Zet er vier nieuwe mediums op", { tyres: all("medium") }],
  // Corrections.
  ["Doe er 20 nee 25 liter bij", { fuel: litres(25) }],
  ["20 liter, sorry, 30 liter", { fuel: litres(30) }],
  ["20 liter, nee, 30", { fuel: litres(30) }],
  ["20 liter, of nee, 25 liter", { fuel: litres(25) }],
  ["Niet 20 maar 25 liter", { fuel: litres(25) }],
  ["25 en niet 20 liter", { fuel: litres(25) }],
  ["25 liter in plaats van 20", { fuel: litres(25) }],
  ["Zachte, nee, harde", { tyres: all("hard") }],
  ["Niet de zachte maar de harde", { tyres: all("hard") }],
  ["Harde en geen zachte", { tyres: all("hard") }],
  ["Nee, tank vol", { fuel: full }],
  ["Niet vol, 30 liter", { fuel: litres(30) }],
  ["Vul geen 20 liter bij", null],
  ["Tank niet tot het einde", null],
  // Réglages à crans, pressions.
  ["2 klikken meer achtervleugel", { adjust: [{ part: "wing", dir: 1, steps: 2 }] }],
  ["Doe er 2 klikken vleugel bij, tank vol", { adjust: [{ part: "wing", dir: 1, steps: 2 }], fuel: full }],
  ["Wat minder voorvleugel", { adjust: [{ part: "frontWing", dir: -1 }] }],
  ["Zet de vleugel op 7", { adjust: [{ part: "wing", value: 7 }] }],
  ["Doe de radiator dicht", { adjust: [{ part: "grille", dir: 1 }] }],
  ["Zet de remkoeling vooraan open", { adjust: [{ part: "ductsFront", dir: -1 }] }],
  ["Verhoog de bandenspanning met 2", { adjust: [{ part: "pressure", dir: 1, steps: 2 }] }],
  ["Bandenspanning voor op 165", { adjust: [{ part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" }] }],
  ["Zet de druk achter op 170", { adjust: [{ part: "pressure", wheels: ["rl", "rr"], value: 170, unit: "kpa" }] }],
  ["Spanning voor 165 en achter 170", { adjust: [
    { part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" },
    { part: "pressure", wheels: ["rl", "rr"], value: 170, unit: "kpa" },
  ] }],
  ["Verlaag de druk vooraan met 0,1 bar", { adjust: [{ part: "pressure", wheels: ["fl", "fr"], dir: -1, delta: 0.1, unit: "bar" }] }],
  ["Druk op 1 komma 7 bar", { adjust: [{ part: "pressure", value: 1.7, unit: "bar" }] }],
  ["Zet de voorbanden op 165 en de achterbanden op 170", { adjust: [
    { part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" },
    { part: "pressure", wheels: ["rl", "rr"], value: 170, unit: "kpa" },
  ] }],
  ["Linksvoor op 24 psi", { adjust: [{ part: "pressure", wheels: ["fl"], value: 24, unit: "psi" }] }],
  // Rentrer.
  ["Ik kom binnen", { box: true }],
  ["Ik kom deze ronde binnen", { box: true }],
  ["Deze ronde kom ik binnen", { box: true }],
  ["Box deze ronde", { box: true }],
  ["Ik ga de pits in", { box: true }],
  ["Ik kom binnen, tank vol en zet er zachte op", { fuel: full, tyres: all("soft"), box: true }],
  ["Ik kom binnen, niet tanken", { fuel: none, box: true }],
];

/** Questions, conditions, constats, autres pilotes : aucun ordre. */
const NOT_ORDERS = [
  "Kom ik deze ronde binnen?", "Moet ik banden wisselen?", "Moeten we tanken?", "Wissel je de banden?", "Wisselen we de banden?", "Zetten we regenbanden op?",
  "Kan ik zachte banden nemen?", "Zal ik regenbanden nemen", "Zullen we voltanken?", "Heb je de banden gewisseld?", "Zijn de banden gewisseld?", "Is de auto gerepareerd?",
  "Hoeveel brandstof heb ik nog", "Hoeveel liter moet erin", "Welke banden zetten we erop", "Wat denk je van de zachte", "Wanneer wisselen we de banden", "Waarom geen nieuwe banden",
  "Houden de banden het vol?", "Houden de banden tot het einde?", "Halen we het einde met deze brandstof", "Hoe zijn de voorbanden", "Zacht of medium", "Moet de auto gerepareerd worden?",
  "Als het regent, zet er regenbanden op", "Misschien zachte banden", "Regenbanden of slicks", "We wisselen banden, toch?", "Wil je dat ik banden wissel", "Kan er 20 liter bij?",
  "Ik rij op zachte banden", "Ik zit op de harde", "Ik heb mediums", "Ik heb de banden gewisseld", "De voorbanden zijn oververhit", "De banden zijn versleten", "De voorbanden blokkeren",
  "Er zit nog 20 liter in", "Nog 20 liter over", "Ik verbruik 3 liter per ronde", "De leider zit op harde banden", "Hij heeft nieuwe banden", "Achter me iemand op zachte",
  "Slijtage van de 4 banden", "De bandenspanning is te hoog", "De druk stijgt", "Ik kom niet binnen", "Over 3 ronden kom ik binnen", "Ik ga niet naar de box", "Ik push tot het einde",
  "Wissel van rijder", "Medium tempo", "Bedankt voor de zachte banden", "Zachte bocht", "Harde klap gehad", "Auto links voor me", "Het regent hard", "Wie ligt er vooraan", "Vol gas",
  "Ik push voor 3 ronden", "Linksvoor is lek", "Praat zachter",
  "Verhoog de bandenspanning niet", "Verlaag de vleugel niet", "Doe de radiator niet dicht", "Niet meer vleugel", "De druk niet verhogen", "Geen extra vleugel",
  "Ik twijfel tussen zacht en medium", "Brandstof genoeg tot het einde?", "Auto rechtsachter", "Ik kom in ronde 12 binnen", "Tank 20 liter minder", "Stop met repareren",
];

export function run(): void {
  section("néerlandais — ordres au stand");
  for (const [said, want] of ORDERS) eq(parsePitOrder(n(said), "nl"), want, `${said} [${n(said)}]`);
  for (const said of NOT_ORDERS) eq(parsePitOrder(n(said), "nl"), null, `${said} [${n(said)}]`);

  /** Même vérification sur une liste de phrases. */
  const each = <T>(fn: (norm: string, lang: string) => T, want: T, list: string[]) => {
    for (const x of list) eq(fn(n(x), "nl"), want, `${x} [${n(x)}]`);
  };

  section("néerlandais — motifs partagés entre langues");
  each(asksAbout, true, ["Zachte banden, wat denk je", "Wat vind je van de harde", "Slijtage van de banden"]);
  each(asksAbout, false, ["Zet er zachte op", "Tank vol", "Vervang de versleten banden"]);
  each(notAnOrder, true, ["Als het regent", "Hoeveel brandstof", "Kom ik binnen", "Moet ik tanken"]);
  each(notAnOrder, false, ["Zet er zachte op alsjeblieft", "Repareer de auto niet"]);
  each(mentionsPit, true, ["Iets met de banden", "Doe iets met de brandstof", "De vleugel"]);
  each(mentionsPit, false, ["Wat wordt het weer", "Wie ligt er voor me"]);
  for (const l of ["fr", "en", "es", "de", "it", "pt", "ru", "pl"])
    for (const said of ["Wissel de banden", "Tank vol", "Repareer niet", "Geen brandstof", "Zet er zachte banden op", "Zet de vleugel op 7", "Ik kom deze ronde binnen"])
      eq(parsePitOrder(normalize(said, l), l), null, `${l} lit « ${said} »`);
  for (const said of ["le plein et quatre pneus", "fill it up", "llena el deposito", "volltanken", "die Reifen wechseln", "il pieno", "enche o tanque", "repair everything", "Zmień opony", "Поменяй шины"])
    eq(parsePitOrder(n(said), "nl"), null, `nl lit « ${said} »`);

  section("néerlandais — virages muets");
  eq(dutchOrdinals("in de derde bocht", "nl"), "in de 3 bocht", "derde");
  eq(dutchOrdinals("de 12de ronde en de eenentwintigste", "nl"), "de 12 ronde en de 21", "12de, eenentwintigste");
  eq(dutchOrdinals("derde 3e", "de"), "derde 3e", "autre langue intacte");
  const cc: [string, ReturnType<typeof parseCornerCommand>][] = [
    ["Praat niet tegen me in bocht 3", { mute: true, n: "3" }],
    ["Niet praten in de derde bocht", { mute: true, n: "3" }],
    ["Praat in bocht 3 niet", { mute: true, n: "3" }],
    ["Stilte in bocht nummer 7", { mute: true, n: "7" }],
    ["Hou je mond in deze bocht", { mute: true, n: null }],
    ["Zeg niks in bocht 10a", { mute: true, n: "10A" }],
    ["Je mag weer praten in bocht 3", { mute: false, n: "3" }],
    ["Geen stilte meer in bocht 3", { mute: false, n: "3" }],
    ["Zwijg tot bocht 5", { mute: true, n: "5", until: true }],
    ["Geen woord tot de volgende bocht", { mute: true, n: null, until: true }],
    ["Hou je mond tot na de vijfde bocht", { mute: true, n: "5", until: true }],
    ["Praat niet in de Parabolica", { mute: true, n: null, name: "Curva Alboreto" }],
    ["Hoe ging bocht 3", null],
    ["Waar verlies ik tijd in deze bocht", null],
  ];
  for (const [said, want] of cc) eq(parseCornerCommand(n(said), "nl"), want, `${said} [${n(said)}]`);

  section("néerlandais — points réguliers");
  const every: [string, number | null][] = [
    ["Verschil elke ronde", 1], ["Brandstof iedere ronde", 1], ["Brandstof om de 3 ronden", 3], ["Brandstof om de drie ronden", 3], ["Verschil elke tweede ronde", 2],
    ["Elke 5 rondjes", 5], ["Verschil om de ronde", 1], ["Wat is het verschil", null], ["Verbruik per ronde", null],
  ];
  for (const [said, want] of every) eq(everyLaps(n(said), "nl"), want, `${said} [${n(said)}]`);
  eq(parseLapReport(n("Geef me elke ronde het verschil"), "nl", "gap"), { kind: "add", topic: "gap", every: 1 }, "ajouter");
  eq(parseLapReport(n("Hou op met het verschil elke ronde"), "nl", "gap"), { kind: "remove", topic: "gap" }, "retirer");
  eq(parseLapReport(n("Het verschil hoeft niet elke ronde"), "nl", "gap"), { kind: "remove", topic: "gap" }, "hoeft niet");
  eq(parseLapReport(n("Stop met die herinneringen"), "nl", null), { kind: "clear" }, "tout effacer");
  eq(periodicOnceOnly(n("Het weer elke ronde"), "nl", "weather", true), true, "une seule fois");

  section("néerlandais — voiture citée, redite, fil");
  for (const [said, no] of [["En de 7", "7"], ["Auto 12", "12"], ["En nummer 51", "51"], ["Wat met de 7", "7"], ["7", null], ["De 7 is snel", null]] as const) eq(carOnly(n(said), "nl"), no, said);
  eq(["Het verschil", "Zijn rondetijd", "Tempo", "Zijn banden", "Geen idee"].map((x) => parseCarPickReply(n(x), "nl")), ["gap", "lap", "lap", "tyres", null], "réponses courtes");
  eq(parseRecall(n("Herhaal wat je zei over de banden"), "nl"), ["tyres"], "redite pneus");
  eq(parseRecall(n("Wat was je advies over de brandstof"), "nl"), ["fuel"], "redite carburant");
  eq(parseRecall(n("Wat heb je gezegd over de voorremmen"), "nl"), ["front", "brakes"], "deux sujets");
  eq(parseRecall(n("Herhaal"), "nl"), null, "répète sans sujet");
  eq(topicsIn(n("Wie rijdt er voor me"), "nl"), [], "« voor me » n'est pas le train avant");
  eq(splitQuestions(n("hoeveel brandstof en wat is het verschil"), "nl"), ["hoeveel brandstof", "wat is het verschil"], "deux questions");
  eq(splitQuestions(n("ben ik sneller dan de leider"), "nl"), null, "« dan » (que) ne coupe pas");
  eq(followUp(n("en de 7"), "nl"), "de 7", "reprise");
  ok(hasPronoun(n("hoe ver ligt hij"), "nl") && hasPronoun(n("en hem"), "nl"), "pronoms");
  ok(!hasPronoun(n("wat is het verschil"), "nl") && !hasPronoun(n("hoe zijn de banden"), "nl"), "pas de pronom");

  section("néerlandais — réponses courtes");
  each(isThanks, true, ["Bedankt", "Dank je wel, chef", "Top, bedankt voor de info", "Oké, dankjewel", "Heel erg bedankt", "Merci hè", "Bedankt hoor"]);
  each(isThanks, false, ["Bedankt, en wat is het verschil", "Prima", "Begrepen"]);
  each(isRadioCheck, true, ["Hoor je me?", "Kun je me goed horen", "Ben je daar nog?", "Hallo, radiocheck", "Hoor je mij goed"]);
  each(isRadioCheck, false, ["Hoor je dat geluid", "Ben je er klaar voor"]);
  each(classifyCrashReply, "ok", ["Ja", "Het gaat", "Alles goed", "Niks aan de hand", "Geen schade", "Valt mee", "Nee, alles in orde", "We rijden verder"]);
  each(classifyCrashReply, "damage", ["Nee", "Hij trekt naar rechts", "Voorvleugel is eraf", "Ik heb een lekke band", "Het stuur staat scheef", "Hij trilt", "Gaat niet goed"]);
  each(classifyCrashReply, null, ["Wat is het verschil", "Hoeveel ronden nog"]);
  each(parseLapPrefReply, "every", ["Elke ronde", "Alle tijden graag", "Geef elke ronde", "Doe maar allemaal"]);
  each(parseLapPrefReply, "best", ["Alleen de beste", "Alleen mijn beste ronde", "Niet elke ronde, alleen de beste", "Enkel mijn snelste rondes"]);
  each(parseLapPrefReply, "none", ["Geen", "Hoeft niet", "Nee, bedankt", "Geen enkele"]);
  each(parseLapPrefReply, "auto", ["Zoals eerder"]);
  each(parseLapPrefReply, null, ["Wat is mijn beste ronde", "Het verschil elke ronde", "Wissel alle banden"]);
  ok(["ja", "nee", "oké", "doe maar"].every((x) => answerGrammar("nl").includes(x)), "grammaire oui / non en orthographe normale");

  section("néerlandais — hors rôle, insultes, premiers mots");
  each(offRole, "topic", ["Vertel me een mop", "Ken je een goeie grap", "Zing een liedje", "Wat vind je van de politiek", "Vertel eens een verhaal"]);
  each(offRole, "sport", ["Wie wint de Formule 1", "Wat is de uitslag van het voetbal"]);
  each(offRole, "city", ["Wat is het weer in Amsterdam", "Regent het in Brussel"]);
  each(offRole, null, ["Wat wordt het weer", "Wie wint de race", "Gaat het regenen", "Ik ben weer thuis", "De banden koken", "Welke serie rijden we"]);
  eq(isOffRole(n("Wat is het weer in Amsterdam"), "nl", "weather"), true, "météo d'une ville");
  for (const x of ["Klootzak", "Jij bent een idioot", "Rot op", "Godverdomme, waar was je", "Wat een sukkel", "Je bent dom"]) eq(isInsult(x, "nl"), true, x);
  for (const x of [...ORDERS.map(([x]) => x), ...NOT_ORDERS, "Hou je mond", "Kop dicht", "De banden zijn naar de kloten", "Stomme fout", "Het lampje flikkert", "Wat een dikke mist", "Achter me", "Rotbocht"])
    eq(isInsult(x, "nl"), false, x);
  eq(withoutInsults("Godverdomme, wissel de banden", "nl"), "wissel de banden", "juron retiré");
  eq(hasRequest(withoutInsults("Kut, hoeveel brandstof heb ik", "nl")), true, "juron + demande");
  const first: [string, ReturnType<typeof firstRunReply>][] = [
    ["Hallo", "testGreeting"], ["Goedemorgen", "testGreeting"], ["Wie ben jij?", "testIdentity"], ["Hoe heet je?", "testIdentity"], ["Wat kun je allemaal doen?", "testCapabilities"],
    ["Waarmee kun je me helpen?", "testCapabilities"], ["Hoor je me?", "testRadio"], ["Dank je wel", "testThanks"], ["Hallo, wat is het verschil?", undefined],
  ];
  for (const [said, want] of first) eq(firstRunReply(said, "nl"), want, said);

  section("néerlandais — reproche et revue du pilote");
  const why: [string, ReturnType<typeof parseWhyNotTold>][] = [
    ["Waarom heb je niet gezegd dat het ging regenen", "rain"], ["Je had me moeten waarschuwen", null], ["Je had moeten zeggen dat de brandstof op was", "fuelLaps"],
    ["Waarom heb je me niet gewaarschuwd dat er iemand achter me zat", "gapBehind"], ["Je hebt me niks gezegd", null], ["Waarom zei je niet dat hij de pits in ging", "rivalPit"],
    ["Gaat het regenen", undefined], ["Waarschuw me als het regent", undefined],
  ];
  for (const [said, want] of why) eq(parseWhyNotTold(n(said), "nl"), want, `${said} [${n(said)}]`);
  const u = (text: string, at: number) => ({ at, text, confidence: 1, via: "local", answered: true, cancelled: false });
  ok(flagsOf(u("doe er twintig liter bij", 0), u("Nee, dertig liter", 5000)).includes("corrected"), "correction");
  ok(!flagsOf(u("wat is het verschil", 0), u("Hoeveel brandstof heb ik", 5000)).includes("corrected"), "autre demande");
  ok(vague("doe er twintig bij") && !vague("doe er 20 liter bij") && !vague("nog 20 ronden") && !vague("wat doet de auto 20") && vague("tank vol en dan nieuwe banden"), "nombre sans unité, deux demandes");
  ok(similar("wissel de voorbanden nu", "de voorbanden wissel alsjeblieft"), "même demande");
}
