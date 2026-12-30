/**
 * Suite « Routeur en néerlandais » : nombres soudés ou séparés, une ou plusieurs tournures
 * par intention, alertes, entités, silence, réveil, questions prises pour des ordres,
 * négations, phrases de la grammaire fermée.
 */

import { section, eq, ok } from "../assert";
import { extractEntities, normalize, parsePitCommand, route, type AnswerIntent } from "@/lib/engineer/router";
import { PIT_CMDS, amountFrom } from "@/lib/engineer/pitVoice";
import { parseAlarm } from "@/lib/engineer/alarm";
import { quietUntilLap, topicOf } from "@/lib/engineer/radioTopics";
import { buildGrammar, INTENTS, getPhrases, matchIntent } from "@/lib/spotterCommands";

const NL: Partial<Record<AnswerIntent, string>> = {
  status: "Hoe sta ik ervoor?|Geef me een samenvatting|Wat is de situatie?",
  ahead: "Wie rijdt er voor mij?|Wie zit er voor me?|Auto voor mij|Wie is mijn voorligger?",
  behind: "Wie zit er achter mij?|Wie volgt me?|De wagen achter me",
  gap: "Hoe groot is het gat?|Wat is mijn achterstand?|Hoeveel voorsprong heb ik?|Hoeveel lig ik achter?|Gat naar voren|Hoeveel seconden tot de leider?|Wat is het verschil met de auto voor mij?",
  closing: "Kom ik dichterbij?|Loop ik op hem in?|Loopt hij in?|Rijdt hij weg?",
  rival: "Mijn rivaal|Met wie vecht ik?",
  position: "Welke positie heb ik?|Op welke plaats lig ik?|Hoeveelste lig ik?|Liggen we aan de leiding?",
  classLeader: "Wie leidt?|Wie is de leider?|Wie ligt er op kop in LMP2?",
  sessionBest: "Snelste ronde van de sessie|Wie is de snelste?|Wie rijdt het snelst?",
  pace: "Mijn laatste ronde|Wat is mijn rondetijd?|Mijn beste ronde|Welk tempo rijd ik?",
  stopsDone: "Hoeveel stops heb ik al gemaakt?|Hoe vaak ben ik al gestopt?|Hoeveel pitstops heb ik gedaan?|Hoe vaak ben ik binnen geweest?",
  stops: "Hoeveel stops nog?|Hoe vaak moet ik nog stoppen?|Hoeveel pitstops moet ik nog maken?",
  pitWindow: "Wanneer moet ik binnenkomen?|Kom ik deze ronde binnen?|Wanneer is de pitstop?|In welke ronde moet ik naar binnen?|Zeg me wanneer ik moet stoppen|Zeg me wanneer ik naar binnen moet|Moet ik nu de pits in?|Pitvenster|Kom ik binnen?",
  pit: "Als ik nu stop, waar kom ik terug?|Waar kom ik eruit?|Als ik deze ronde binnenkom?|Op welke positie kom ik terug?",
  fuel: "Hoeveel brandstof heb ik nog?|Heb ik genoeg benzine tot het einde?|Haal ik de finish?|Is er genoeg brandstof tot de finish?|Wat is mijn verbruik?|Hoeveel ronden brandstof heb ik nog?|Hoeveel liter zit er nog in de tank?|Hoeveel moet ik tanken?|Kom ik rond met de brandstof?",
  tyreTemp: "Wat is de temperatuur van de banden?|Zijn mijn banden warm?|Bandentemperatuur|Zijn de banden al op temperatuur?",
  tyres: "Hoe zijn mijn banden?|Bandenslijtage|Hoe staat het met de banden?|Slijtage van de banden",
  forecast: "Gaat het regenen?|Komt er regen?|Wat is de voorspelling?|Wanneer begint het te regenen?",
  weather: "Hoe is het weer?|Regent het?|Temperatuur van de baan|Is de baan nat?",
  traffic: "Wanneer kom ik in het verkeer?|Is er verkeer?|Tragere auto's|Is het druk op de baan?",
  coachLess: "Minder tips|Laat me gewoon rijden",
  coachMore: "Meer tips graag|Geef me meer advies",
  spotterOff: "Zet de spotter uit|Geen spotter meer",
  spotterOn: "Zet de spotter weer aan|Schakel de spotter in",
  spotterStart: "Spotter alleen bij de start|Spotter enkel bij de start",
  thanks: "Bedankt|Dank je wel|Dat was het",
  damage: "Heb ik schade?|Is mijn auto beschadigd?|Hoe erg is de schade?",
  lapsDone: "Hoeveel ronden heb ik gereden?|In welke ronde zitten we?|Welke ronde is het?|De hoeveelste ronde is dit?",
  remaining: "Hoeveel ronden nog?|Hoeveel rondes zijn er nog te gaan?|Hoe lang nog?|Hoeveel tijd is er nog?|Is dit de laatste ronde?",
  battery: "Hoeveel energie heb ik nog?|Stand van de batterij|Virtuele energie|Hoeveel energie heeft de auto voor mij nog?",
  brakeBias: "Wat is mijn rembalans?|Balans van de remmen",
  brakeTemp: "Temperatuur van de remmen|Zijn de remmen te heet?|Oververhitten de remmen?",
  brakeWear: "Mijn remblokken|Remslijtage|Hoe staat het met de remmen?",
  rivalStops: "Wanneer stopt de leider?|Hoeveel stops heeft de leider gemaakt?|Is de leider al gestopt?|Wanneer komt hij binnen?",
  tyreChange: "Welke banden moet ik nemen?|Regenbanden of slicks?|Moet ik banden wisselen?|Wisselen we de banden?|Zacht of medium?",
  stayOut: "Ik blijf buiten|We komen niet binnen|Ik stop nog niet",
  watchCancel: "Annuleer de waarschuwingen|Wis alle meldingen",
  ackBox: "Begrepen|Duidelijk|Ontvangen",
  yes: "Ja|Klopt|Doe maar|Ja graag",
  no: "Nee|Laat maar|Liever niet|Negatief",
  radioBattle: "Ik ben in gevecht|We zijn aan het vechten",
  radioHome: "Breng de auto thuis|Gewoon uitrijden",
  radioEssential: "Alleen het belangrijkste|Praat minder|Minder meldingen over het weer",
  radioQuiet: "Radiostilte|Laat me met rust|Stil tot ronde tien|Praat niet over het weer|Wees stil voor drie ronden",
  radioNormal: "Je mag weer praten|Je kunt weer praten|Het gevecht is voorbij",
  lapPrefEvery: "Rondetijd elke ronde|Elke ronde",
  lapPrefBest: "Alleen mijn beste ronden|Alleen de beste",
  lapPrefNone: "Geen rondetijden meer|Geen rondetijden",
  lapPrefAuto: "Rondetijden zoals eerst|Zoals altijd",
  coachMe: "Help me sneller te worden|Hoe kan ik sneller rijden?|Geef me een tip",
  whereLose: "Waar verlies ik tijd?|In welke bocht verlies ik?",
  pressures: "Wat is mijn bandenspanning?|Druk voor|Spanning van mijn banden|Bandendruk achter",
  lapValid: "Is mijn ronde geldig?|Telt deze ronde?|Is mijn ronde geschrapt?",
  trackLimits: "Track limits|Hoeveel waarschuwingen heb ik?",
  topSpeed: "Wat is mijn topsnelheid?|Maximale snelheid",
  trackRecord: "Mijn record hier|Mijn beste ronde op dit circuit",
  sectorsVs: "Waar verlies ik op hem?|Waar is hij sneller?|Vergelijk de sectoren",
  penaltyStatus: "Heb ik een straf?|Welke straf heb ik?|Heb ik mijn straf uitgezeten?|Is de straf ingelost?",
  finishPosition: "Waar eindig ik?|Op welke plaats eindig ik?|Verwachte positie",
  canPush: "Kan ik pushen?|Mag ik aanvallen?|Kan ik het tempo verhogen?",
  paceVerdict: "Is mijn tempo goed?|Ben ik snel genoeg?|Ben ik te traag?",
  extendStint: "Kan ik mijn stint verlengen?|Kan ik langer buiten blijven?|Hoe lang kan ik nog doorrijden?|Hoe ver kom ik?",
  adviseTc: "Welke TC?|Minder tractiecontrole?|TC omhoog?",
  adviseAbs: "Welke ABS?|ABS lager?",
  adviseBias: "Welke rembalans?|Rembalans naar voren?|Moet ik de rembalans aanpassen?",
  adviseMap: "Welke motormap?|Welke map?",
  adviseWheel: "Wat moet ik veranderen op het stuur?|Wat moet ik op het stuur aanpassen?",
  whyLock: "Waarom blokkeer ik?|Mijn wielen blokkeren",
  canOvertake: "Kan ik hem inhalen?|Kom ik erlangs?|Haal ik hem in?",
  undercut: "Werkt een undercut?|Eerder stoppen dan hij?",
  gearing: "Zijn mijn versnellingen te kort?|Ik zit tegen de begrenzer",
  repeat: "Herhaal|Wat zei je?|Nog een keer|Zeg dat nog eens",
  mute: "Stil|Hou je mond|Wees stil",
  rateUseful: "Nuttig|Goede info",
  rateUseless: "Nutteloos|Niet nodig",
  rateLate: "Te laat",
  rateWrong: "Dat klopt niet|Fout",
  pitLoss: "Hoeveel tijd verlies ik in de pits?|Hoeveel kost een pitstop?",
  pitsOpen: "Zijn de pits open?|Is de pitstraat dicht?",
  stopTime: "Hoe lang duurt de pitstop?|Hoeveel tijd kost de reparatie?|Hoe lang staan we stil?",
  sideCheck: "Zit er iemand links?|Is het vrij rechts?|Iemand naast me?|Kan ik naar rechts?|Wie zit er links?|Is er plaats aan de binnenkant?",
  alarm: "Maak me wakker om half drie|Herinner me over tien minuten|Wek me om veertien uur dertig",
  voiceNote: "Notitie voor deze bocht: later remmen",
  positionOf: "Wie is derde?|Wie rijdt er op de vijfde plaats?|Wie is P6 in LMP2?|Wie ligt er twaalfde?|Gat met P3",
  carInfo: "Waar is auto zeven?|Wie is nummer veertien?|Wat is het gat met de veertien?|Waar rijdt de 51?",
  pitTyresAll: "Wissel alle vier de banden|Zet er nieuwe banden op|Alle banden wisselen|Kun je vier nieuwe banden zetten?",
  pitTyresNone: "Wissel de banden niet|Geen nieuwe banden|Laat de banden zitten|Wissel niet alle vier de banden",
  pitTyresFront: "Wissel alleen de voorbanden",
  pitTyresRear: "Nieuwe achterbanden",
  pitFuelEnd: "Tank tot het einde|Doe er genoeg brandstof in tot de finish",
  pitFuelAdd: "Doe er vijfentwintig liter bij|Vul twintig liter bij|Tien liter erbij",
  pitWet: "Zet er regenbanden op|Doe er regenbanden onder",
  pitDry: "Zet er slicks op|Geef me slicks",
  pitPlan: "Pitplan|Wat doen we in de pits?|Wat is het plan voor de pitstop?",
  pitUndo: "Annuleer de laatste opdracht|Maak de laatste wijziging ongedaan",
  pitServePenalty: "Los de straf in|Straf uitzitten",
  pitNextStop: "Bereid de volgende stop voor|Maak de volgende pitstop klaar|Pas de strategie toe|Box zoals gepland",
};

/** Questions, négations et constats qui contiennent des mots du stand : jamais un ordre. */
const NOT_ORDERS = [
  "Moet ik alle vier de banden wisselen?", "Wisselen we alle vier de banden", "Zetten we regenbanden erop", "Wanneer wisselen we de vier banden?",
  "Misschien nieuwe banden erop?", "Vier nieuwe banden?", "Is er genoeg brandstof tot het einde?", "Hoeveel moet ik tanken tot het einde?",
  "Waarom wisselen we de banden niet?", "Als het gaat regenen, zet er regenbanden op", "Is het de moeite om slicks te nemen?",
  "Tank niet tot het einde", "Doe er geen twintig liter bij", "Tanken we tot het einde", "Heb ik de straf uitgezeten?", "Ik heb de straf uitgezeten",
  "Los de straf niet in", "Het begint te regenen", "De regen komt eraan", "De brandstof is bijna op", "Hoeveel liter tot het einde?",
  "Kun je zeggen of we alle vier de banden wisselen?", "Bereiden we de volgende stop voor?", "Doen we slicks of regenbanden?", "Hoe lang duurt tanken tot het einde?",
];
const STAND = (i: string | null) => !!i && (i === "pitOrder" || (PIT_CMDS.has(i as never) && i !== "pitPlan"));

export function run(): void {
  const got = (q: string) => {
    const r = route(q, "nl");
    return `${r.intent ?? `— (${r.ambiguous ? `ambigu ${r.candidates.slice(0, 3).join("/")}` : `devinée ${r.guess}`})`}`;
  };

  section("routeur nl — une tournure au moins par intention");
  for (const [intent, qs] of Object.entries(NL)) {
    for (const q of qs.split("|")) {
      // Tel quel (dictée ponctuée), puis comme Vosk : ni majuscule ni ponctuation.
      const bare = q.toLowerCase().replace(/[.,:?!]/g, "");
      for (const s of new Set([q, bare])) {
        const r = route(s, "nl");
        // Un ordre complet passe aussi bien par `pitOrder` (même réglage, autre chemin).
        const good = r.intent === intent || (intent.startsWith("pit") && intent !== "pitPlan" && PIT_CMDS.has(intent as never) && r.intent === "pitOrder");
        ok(good, `nl « ${s} » → ${intent} — reçu ${got(s)} [${r.norm}]`);
      }
    }
  }

  section("nl — jamais un ordre");
  for (const q of NOT_ORDERS) ok(!STAND(route(q, "nl").intent), `nl « ${q} » n'est pas un ordre — reçu ${got(q)}`);
  eq(parsePitCommand(normalize("los de straf niet in", "nl"), "nl"), null, "nl : négation après le complément");
  ok(STAND(route("Vergeet niet alle vier de banden te wisselen", "nl").intent), `nl : « vergeet niet » reste un ordre — reçu ${got("Vergeet niet alle vier de banden te wisselen")}`);

  section("nombres néerlandais");
  const n = (s: string) => normalize(s, "nl");
  eq(n("vijfentwintig liter"), "25 liter", "composé soudé");
  eq(n("tweeëntwintig"), "22", "tréma");
  eq(n("drieënnegentig"), "93", "tréma, 93");
  eq(n("vijf en twintig liter"), "25 liter", "composé séparé");
  eq(n("één ronde"), "1 ronde", "« één »");
  eq(n("honderdvijfenzestig"), "165", "centaine soudée");
  eq(n("honderd vijf en zestig"), "165", "centaine séparée");
  eq(n("twee honderd"), "200", "deux cents");
  eq(n("honderd en vijf"), "105", "« honderd en vijf »");
  eq(n("vijf zes"), "5 6", "deux unités ne s'additionnent pas");
  eq(n("twintig vijf"), "20 5", "dizaine puis unité : deux nombres");
  eq(n("zachte en harde"), "zachte en harde", "« en » reste");
  eq(n("in de derde bocht"), "in de 3 bocht", "ordinal devant « bocht »");
  eq(n("de vijfentwintigste ronde"), "de 25 ronde", "ordinal composé");
  eq(n("vijf en twintigste ronde"), "25 ronde", "ordinal séparé");
  eq(n("de 25e ronde"), "de 25 ronde", "« 25e »");
  eq(n("wie is derde"), "wie is derde", "ordinal seul : une place");
  eq(n("twee tiende"), "2 tiende", "dixièmes");
  eq(n("een half uur"), "30 minuten", "demi-heure");
  eq(n("anderhalf uur"), "90 minuten", "une heure et demie");
  eq(n("twee en een half uur"), "150 minuten", "deux heures et demie");
  eq(n("drie kwartier"), "45 minuten", "trois quarts d'heure");
  eq(n("twee en een halve seconde"), "2.5 seconde", "décimale");
  eq(n("1,5 seconden"), "1.5 seconden", "virgule décimale");
  eq(n("een liter of twintig"), "20 liter", "« een liter of twintig »");
  eq(n("twintig litertjes"), "20 liter", "diminutif");
  eq(n("vijftig procent"), n("50%"), "« % » comme dit");
  eq(amountFrom(n("doe er vijfendertig liter bij")), 35, "quantité lue");
  eq(normalize("dreiundneunzig", "de"), "93", "de inchangé");
  eq(normalize("een zes", "fr"), "een zes", "fr : pas de nombres néerlandais");

  section("entités néerlandaises");
  const e = (s: string) => extractEntities(n(s), "nl");
  eq(e("wie is tweede in l m p twee"), { cls: "LMP2", pos: 2 }, "LMP2 épelé, pas P2");
  eq(e("wie is vijfde in GT3"), { cls: "GT3", pos: 5 }, "cinquième en GT3");
  eq(e("wagen nummer zesenveertig").carNo, "46", "n° 46");
  eq(e("wie is vijfentwintigste").pos, 25, "25e");
  eq(e("mijn positie in het algemeen klassement").overall, true, "au général");
  eq(e("wissel de vier banden").carNo, undefined, "« de vier banden » : pas la voiture n° 4");
  eq(e("nog de drie ronden").carNo, undefined, "« de drie ronden » : pas la voiture n° 3");
  eq(e("achterstand twee tiende").pos, undefined, "dixièmes, pas une place");

  section("alertes néerlandaises");
  const w = (s: string) => {
    const r = route(s, "nl");
    return r.intent === "watch" ? r.watch : r.intent;
  };
  eq(w("Zeg me als het gaat regenen"), { kind: "rain" }, "pluie");
  eq(w("Waarschuw me als de leider stopt"), { kind: "rivalPit", target: "leader" }, "arrêt du leader");
  eq(w("Laat me weten wanneer de auto achter mij binnenkomt"), { kind: "rivalPit", target: "behind" }, "arrêt derrière");
  eq(w("Zeg het als de veertien de pits in gaat"), { kind: "rivalPit", target: "entity" }, "arrêt de la 14");
  eq(w("Waarschuw me als de batterij onder de 30% zakt"), { kind: "charge", of: "battery", below: 30 }, "batterie sous 30 %");
  eq(w("Waarschuw me als de batterij vol is"), { kind: "charge", of: "battery", above: 95 }, "batterie pleine");
  eq(w("Zeg me als de energie boven negentig procent komt"), { kind: "charge", of: "energy", above: 90 }, "énergie au-dessus de 90 %");
  eq(w("Waarschuw me als ik nog drie ronden brandstof heb"), { kind: "fuelLaps", laps: 3 }, "3 tours d'essence");
  eq(w("Geef me een seintje als er nog tien minuten zijn"), { kind: "timeLeft", minutes: 10 }, "10 minutes");
  eq(w("Zeg me als er nog een half uur te gaan is"), { kind: "timeLeft", minutes: 30 }, "une demi-heure");
  eq(w("Zeg me als er nog een uur te gaan is"), { kind: "timeLeft", minutes: 60 }, "une heure");
  eq(w("Verwittig me als er nog vijf rondes zijn"), { kind: "lapsLeft", laps: 5 }, "5 tours (Flandre)");
  eq(w("Waarschuw me als de auto achter mij binnen twee seconden zit"), { kind: "gapBehind", seconds: 2 }, "« binnen 2 seconden » : un écart");
  eq(w("Zeg me als ik binnen één seconde van de auto voor mij zit"), { kind: "gapAhead", seconds: 1 }, "à moins d'une seconde devant");
  eq(w("Waarschuw me vijf minuten voor het einde"), { kind: "timeLeft", minutes: 5 }, "5 minutes avant la fin");
  eq(w("sag mir wenn es regnet"), null, "de : pas une alerte néerlandaise");

  section("silence, sujets et durées en néerlandais");
  const q = (s: string, lap = 4) => quietUntilLap(n(s), lap);
  eq(q("stil tot ronde tien"), 10, "jusqu'au tour 10");
  eq(q("stil tot de tiende ronde"), 10, "jusqu'au dixième tour");
  eq(q("wees stil voor drie ronden"), 7, "pendant 3 tours");
  eq(q("praat niet de komende drie rondes"), 7, "les 3 prochains tours");
  eq(q("wees stil voor één ronde"), 5, "un tour");
  eq(q("stil tot ronde twee"), null, "tour déjà passé");
  eq(topicOf(n("praat niet over het weer")), "weather", "météo");
  eq(topicOf(n("je mag weer praten")), null, "« weer » = « encore »");
  eq(topicOf(n("niets meer over brandstof")), "fuel", "carburant");
  eq(topicOf(n("geen berichten over de banden")), "tyres", "pneus");
  eq(topicOf(n("praat minder over de straffen")), "penalties", "pénalités");

  section("réveil néerlandais");
  const now = new Date(2026, 0, 10, 12, 0, 0).getTime();
  const at = (s: string) => {
    const a = parseAlarm(n(s), now);
    if (!a) return null;
    const d = new Date(a.at);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  eq(at("maak me wakker om veertien uur dertig"), "14:30", "14 h 30");
  eq(at("wek me om 14:30"), "14:30", "« 14:30 »");
  eq(at("wek me om half drie"), "14:30", "« half drie » = 2 h 30");
  eq(at("wek me om drie uur"), "15:00", "la prochaine des deux heures");
  eq(at("wek me om drie uur 's nachts"), "3:00", "de la nuit");
  eq(at("wek me om kwart voor drie"), "14:45", "moins le quart");
  eq(at("wek me om tien over half vier"), "15:40", "dix après la demie");
  eq(at("wek me om vijf voor acht 's avonds"), "19:55", "du soir");
  eq(at("herinner me over twintig minuten"), "12:20", "dans 20 minutes");
  eq(at("herinner me over een half uur"), "12:30", "dans une demi-heure");
  eq(at("herinner me over een uur"), "13:00", "dans une heure");
  eq(at("herinner me over een uur en tien minuten"), "13:10", "dans 1 h 10");
  eq(at("wek me in ronde twintig"), null, "un tour n'est pas une heure");
  eq(at("herinner me over twintig ronden"), null, "des tours ne sont pas un délai");

  section("grammaire fermée néerlandaise");
  for (const i of INTENTS) {
    for (const p of getPhrases("nl", i)) {
      eq(matchIntent(p, "nl"), i, `nl « ${p} »`);
      // « Geluid aan » : bascule du son, seulement dans la grammaire fermée (comme « Ton an »).
      if (p !== "geluid aan") ok(route(p, "nl").intent !== null || route(p, "nl").guess !== null, `nl « ${p} » : connue du routeur — reçu ${got(p)}`);
    }
  }
  ok(buildGrammar("nl").every((p) => p === p.toLowerCase() && !/[?!.,]/.test(p)), "nl : minuscules, sans ponctuation");
  eq(matchIntent("en hoeveel brandstof heb ik nog", "nl"), "fuel", "phrase libre");

  section("le néerlandais ne déborde pas sur les autres langues");
  eq(route("Wie ist es links, frei?", "de").intent, "sideCheck", "de : « wie » = « comment »");
  eq(route("Wer ist vor mir?", "de").intent, "ahead", "de inchangé");
  eq(topicOf(normalize("stille bis runde 10", "de")), null, "de : pas de sujet");
}
