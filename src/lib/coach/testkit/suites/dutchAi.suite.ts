/**
 * Suite « Coach IA et voix en néerlandais » : prompts et verrous de langue, contrôle des
 * réponses vocales, fiches d'ingénieur, nombres et sigles en toutes lettres.
 */

import { eq, ok, section } from "../assert";
import { isSetupQuestion as isSetupAsk } from "@/lib/ai/context/general-context";
import { isSetupQuestion } from "@/lib/ai/context/records-context";
import { CARDS, matchCards, radioCard } from "@/lib/ai/knowledge/engineering-cards";
import { NL_CARDS } from "@/lib/ai/knowledge/engineering-cards.nl";
import { asksDetail, detailReminder, questionKind } from "@/lib/ai/prompts/briefs";
import { communityComparePrompt, generalReportPrompt } from "@/lib/ai/prompts/general";
import { postRacePrompt } from "@/lib/ai/prompts/postrace";
import { languageLock, radioReminder, radioSystemPrompt, voiceUserMessage } from "@/lib/ai/prompts/radio";
import { systemPrompt } from "@/lib/ai/prompts/system";
import {
  askedCar,
  carNumbers,
  causeAsked,
  checkVoiceAnswer,
  contradictionIn,
  doneIn,
  emptyAck,
  factsFrom,
  guessLang,
  metaIn,
  pastLapAsked,
  promiseIn,
  repairVoiceAnswer,
  startsWithYes,
  stripMeta,
  unitMismatch,
  wrongLanguage,
  wrongTarget,
} from "@/lib/ai/voiceGuard";
import { assembleSegments, buildLexicon, numberSegments, segmentInventory, spokenNumbers, valueSegments } from "@/lib/cloudVoiceSegments";
import { buildAuditMessages } from "@/lib/setupAudit";
import { lexiconText } from "@/lib/setupCompareAi";
import { tourPronunciation } from "@/lib/tourNarration";
import { spokenSigles, unitWord } from "@/lib/ttsWords";
import { normalizeForTts } from "@/lib/voice";

const CAR = [
  "## Car",
  "Tyre rubber remaining: FL 82% FR 80% RL 85% RR 84%",
  "Tyre temp (carcass): FL 84°C FR 86°C RL 80°C RR 81°C",
  "Gap to car ahead: 1.234s",
  "Laps remaining 14",
].join("\n");
const DAMAGED = `${CAR}\nDamage: 12%`;
const PENALTY = `${CAR}\n\n## Pending penalties\ndrive-through ×1`;
const COLD = CAR.replace("FL 84°C FR 86°C RL 80°C RR 81°C", "FL 48°C FR 50°C RL 45°C RR 46°C");

/** Phrase entendue, normalisée comme le fait le routeur (sans en dépendre). */
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function prompts(): void {
  section("Néerlandais : prompts");
  const all = (l: string): [string, string][] => [
    ["radio", radioSystemPrompt(l)],
    ["analyse", systemPrompt(l)],
    ["rappel", radioReminder(l)],
    ["verrou", languageLock(l)],
    ["détail", detailReminder(l)],
    ["après-course court", postRacePrompt("quick", l)],
    ["après-course complet", postRacePrompt("full", l)],
    ["bilan", generalReportPrompt(l)],
    ["communauté", communityComparePrompt(l)],
  ];
  const en = new Map(all("en"));
  for (const [name, text] of all("nl-NL")) {
    ok(text !== en.get(name) && /\b(?:de|het|een|niet)\b/i.test(text), `nl : ${name} traduit`);
    ok(!/(?<![“\p{L}])(?:u|uw|uzelf)(?![”\p{L}])/iu.test(text), `nl : ${name} tutoie`);
  }
  for (const marker of ["Facts computed by the app", "Corners of this track", "Hybrid / virtual energy"])
    ok(radioSystemPrompt("nl").includes(marker), `nl : radio cite « ${marker} »`);
  for (const marker of ["## Not available", "Pending penalties", "Fixed setup", "Conditions vs coach reference", "Computed tyre/brake insights"])
    ok(systemPrompt("nl").includes(marker), `nl : analyse cite « ${marker} »`);
  const heads = (s: string) => (s.match(/^(#+ |\d+\. |- )/gm) ?? []).join("");
  eq(heads(systemPrompt("nl")), heads(systemPrompt("en")), "nl : même plan d'analyse que l'anglais");
  ok(heads(radioSystemPrompt("nl")).length > heads(radioSystemPrompt("en")).length, "nl : toutes les règles radio, plus celle de la langue parlée");
  for (const tag of ["[STRONGEST]", "[WEAKEST]", "Combo table"]) ok(communityComparePrompt("nl").includes(tag), `nl : ${tag} gardé`);
  eq((generalReportPrompt("nl").match(/^## /gm) ?? []).length, 5, "nl : cinq rubriques du bilan");
  for (const radio of [true, false])
    ok(voiceUserMessage({ question: "Hoeveel ronden nog?", contextText: CAR, lang: "nl", radio }).endsWith(languageLock("nl")), "nl : verrou de langue en dernier");
  ok(languageLock("nl").includes("nooit met “u”"), "nl : le verrou rappelle le tutoiement");
  ok(lexiconText("nl").includes("in Dutch") && lexiconText("nl").includes("onderstuur"), "nl : lexique de setup");
  const audit = buildAuditMessages({ settings: [], carClass: "", car: "", track: "", complaint: "", style: "", lang: "nl" })[0].content;
  ok(String(audit).includes("in Dutch"), "nl : langue de sortie de l'audit");
}

function guard(): void {
  section("Néerlandais : langue de la réponse");
  const nl = "Nee, blijf buiten, je brandstof is genoeg voor nog twaalf ronden en de auto voor je rijdt hetzelfde tempo.";
  const en = "You have twelve laps of fuel left and the car ahead is on the same pace as you.";
  const de = "Du hast noch Sprit für zwölf Runden und das Auto vor dir ist nicht schneller als du.";
  const fr = "Reste en piste, tu as de la marge et les pneus de la voiture devant sont en fin de vie.";
  eq(guessLang(nl), "nl", "néerlandais reconnu");
  eq(guessLang("Je zit op de vierde plek, de leider is in de pits en je hebt de snelste auto."), "nl", "beaucoup de « de » et « je » : pas du français");
  eq(guessLang(de), "de", "allemand pas pris pour du néerlandais");
  eq(guessLang(fr), "fr", "français pas pris pour du néerlandais");
  ok(!wrongLanguage(nl, "nl") && !wrongLanguage(nl, "nl-NL"), "bonne langue gardée");
  ok(wrongLanguage(en, "nl") && wrongLanguage(de, "nl") && wrongLanguage(fr, "nl"), "anglais, allemand, français écartés");
  ok(["fr", "en", "de", "es", "it", "pt", "pl", "ru"].every((l) => wrongLanguage(nl, l)), "néerlandais servi à un autre pilote écarté");
  ok(!wrongLanguage(de, "de") && !wrongLanguage(fr, "fr") && !wrongLanguage(en, "en"), "les autres langues gardées");
  ok(!wrongLanguage("Je zit in de undercut window, de pitstop is in de planning over vijf ronden.", "nl"), "mots anglais du milieu acceptés");
  for (const s of ["Je bent nu de leider van de race.", "Je tempo houdt je op je plek.", "In de community is de beste droge tijd in je klasse 1:42."])
    ok(!wrongLanguage(s, "nl"), `nl : pas pris pour du français : ${s}`);

  section("Néerlandais : réponses saines acceptées");
  const fine: [string, string][] = [
    ["Hoeveel ronden nog?", "Nog 14 ronden."],
    ["Wat is het gat naar voren?", "Het gat voor je is 1,2 seconden, je komt dichterbij."],
    ["Kom ik deze ronde binnen?", "Nee, blijf buiten, je banden hebben nog marge."],
    ["Hoe zijn mijn banden?", "Je banden zijn goed, minimaal 80 %."],
    ["Hoe zijn mijn banden?", "Prima."],
    ["Moet ik de rembalans aanpassen?", "Ja, zet de rembalans een klik naar voren."],
    ["Hoeveel seconden zit ik achter?", "1,2 seconden."],
    ["Wat adviseer je?", "Ik stel voor om de bandendruk iets te verlagen."],
  ];
  for (const [question, answer] of fine) {
    eq(checkVoiceAnswer({ answer, question, sources: CAR, lang: "nl" }), null, `nl : « ${answer} »`);
    eq(repairVoiceAnswer({ answer, question, sources: CAR, lang: "nl" }), answer, "nl : réponse rendue telle quelle");
  }
  eq(checkVoiceAnswer({ answer: "Nog 27 ronden.", question: "Hoeveel ronden nog?", sources: CAR, lang: "nl" })?.reason, "number", "nl : chiffre inventé");
  eq(
    repairVoiceAnswer({ answer: "Nog 14 ronden. Ik waarschuw je als het gaat regenen.", question: "Hoeveel ronden nog?", sources: CAR, lang: "nl" }),
    "Nog 14 ronden.",
    "nl : la promesse seule est retirée",
  );

  section("Néerlandais : promesses, réglages faits, accusés");
  for (const s of [
    "Ik waarschuw je als het gaat regenen.",
    "Dan waarschuw ik je.",
    "Ik laat het je weten.",
    "Ik laat je weten wanneer hij binnenkomt.",
    "Ik hou je banden in de gaten.",
    "Ik houd je op de hoogte.",
    "Ik geef je een seintje.",
    "We zullen de 14 in de gaten houden.",
    "Ik zal het onthouden voor de volgende keer.",
    "Ik verlaag de bandendruk.",
    "Ik ga de rembalans aanpassen.",
    "We gaan de banden wisselen.",
    "Ik pas de setup aan.",
  ])
    ok(promiseIn(s), `promesse : ${s}`);
  for (const s of [
    "Blijf buiten.",
    "Zet de TC een klik hoger.",
    "Houd je banden in de gaten.",
    "Zal ik de banden wisselen?",
    "Verlaag de rembalans.",
    "Ik stel voor om de druk te verlagen.",
    "Ik zou de achtervleugel niet veranderen.",
    "Ik waarschuw je niet.",
    "Zeg maar ‘waarschuw me als het gaat regenen’.",
    "We rijden tot het einde op deze banden.",
  ])
    ok(!promiseIn(s), `pas une promesse : ${s}`);
  for (const s of ["Gedaan, rembalans een klik naar voren.", "De bandendruk is aangepast.", "Ik heb de TC verlaagd.", "De setup staat klaar.", "De setup is geladen."])
    ok(doneIn(s), `réglage dit fait : ${s}`);
  for (const s of ["Zeg het als de setup is aangepast.", "Je hebt 12 ronden gedaan op deze banden.", "Je blokkeert geregeld de remmen.", "Je banden zijn klaar na deze stint."])
    ok(!doneIn(s), `pas un réglage fait : ${s}`);
  ok(emptyAck("Begrepen.", "Hoe is de auto?").empty && emptyAck("Duidelijk.", "Hoeveel ronden nog").empty, "accusé nu à une question");
  ok(!emptyAck("Duidelijk.", "Ik ga de baan op voor de kwalificatie").empty, "accusé à une info");
  ok(emptyAck("Begrepen.", "De achterkant glijdt weg").askWhere, "symptôme sans endroit");
  ok(!emptyAck("Begrepen.", "De achterkant glijdt weg bij het uitkomen").askWhere, "symptôme avec endroit");

  section("Néerlandais : données citées");
  for (const s of ["Volgens mijn data is alles goed.", "De gegevens laten slijtage zien.", "De data wijst op slijtage.", "In de data staat 14.", "Op basis van de telemetrie rem je te vroeg."])
    ok(metaIn(s), `formule : ${s}`);
  ok(!metaIn("Nog 14 ronden, zie je gegevens later.") && !metaIn("Nog 14 ronden."), "phrase normale");
  eq(stripMeta("Volgens de data: nog 14 ronden."), "Nog 14 ronden.", "formule de tête retirée");
  eq(stripMeta("Volgens mijn data heb je nog 14 ronden."), "Je hebt nog 14 ronden.", "ordre des mots remis (« heb je » → « je hebt »)");
  eq(stripMeta("Op basis van de telemetrie verlies je tijd in sector 2."), "Je verliest tijd in sector 2.", "« verlies je » → « je verliest »");
  eq(stripMeta("Volgens de data zijn er nog 14 ronden."), "Er zijn nog 14 ronden.", "« zijn er » → « er zijn »");
  eq(stripMeta("Volgens de data is de achterstand klein."), null, "sujet long : la phrase ne se répare pas");
  eq(stripMeta("Nog 14 ronden, volgens de data."), "Nog 14 ronden.", "formule de fin retirée");

  section("Néerlandais : faits contredits");
  eq(contradictionIn("Je hebt geen schade.", factsFrom(DAMAGED)), "damage", "dégâts niés");
  eq(contradictionIn("De auto is heel, ga door.", factsFrom(DAMAGED)), "damage", "« auto heel »");
  eq(contradictionIn("Je hebt schade aan de voorkant.", factsFrom(DAMAGED)), null, "dégâts dits");
  eq(contradictionIn("Geen schade.", factsFrom(CAR)), null, "sans dégâts, juste");
  eq(contradictionIn("Je hebt geen straf.", factsFrom(PENALTY)), "penalty", "pénalité niée");
  eq(contradictionIn("Je banden zijn nog koud.", factsFrom(CAR)), "tyresCold", "pneus « froids » à 80 °C");
  eq(contradictionIn("Je banden zijn nog koud.", factsFrom(COLD)), null, "froids mesurés, juste");
  eq(contradictionIn("Je banden zijn te heet.", factsFrom(COLD)), "tyresHot", "surchauffe à 48 °C");
  eq(contradictionIn("Je banden zijn nog niet warm.", factsFrom(COLD)), null, "« pas encore chauds », juste");

  section("Néerlandais : cause et unité");
  eq(causeAsked("Komt het door de banden?"), "tyres", "cause pneus");
  eq(causeAsked("Ligt het aan het verkeer?"), "traffic", "cause trafic");
  eq(causeAsked("Verlies ik tijd door de schade?"), "damage", "cause dégâts");
  eq(causeAsked("Zijn het de remmen?"), "brakes", "forme courte");
  eq(causeAsked("Kan ik door de regen rijden op slicks?"), null, "« door de regen » n'est pas une cause");
  ok(startsWithYes("Klopt, dat is het verkeer.", "nl") && startsWithYes("Ja.", "nl") && !startsWithYes("Nee.", "nl") && !startsWithYes("Zeker niet.", "nl"), "oui");
  eq(checkVoiceAnswer({ answer: "Ja, dat komt door het verkeer.", question: "Komt het door het verkeer?", sources: CAR, lang: "nl" })?.reason, "premise", "oui sans fait");
  eq(unitMismatch("Je zit 14 ronden achter.", "Hoeveel seconden zit ik achter?"), "time", "temps demandé, tours donnés");
  eq(unitMismatch("12 seconden.", "Hoeveel ronden zit ik achter?"), "laps", "tours demandés, temps donné");
  eq(unitMismatch("14 ronden.", "Hoeveel ronden nog?"), null, "tours donnés");

  section("Néerlandais : voiture visée, tour passé");
  eq(askedCar("Waar zit de 7?"), "7", "« de 7 »");
  eq(askedCar("Hoe ver is nummer 51?"), "51", "« nummer 51 »");
  eq(wrongTarget("De 12 rijdt 2 seconden achter je.", "Waar zit de 7?", "nl"), "12", "autre voiture");
  eq(wrongTarget("De 7 zit in de pits.", "Waar zit de 7?", "nl"), null, "bonne voiture");
  eq(wrongTarget("In de 12 ronden daarvoor was hij sneller.", "Waar zit de 7?", "nl"), null, "« de 12 ronden » n'est pas une voiture");
  eq(carNumbers("à moins de 7 de lui").length, 0, "« de 7 » en français : pas une voiture");
  const laps: [string, number | null][] = [
    ["Waarom verloor ik tijd in ronde 5?", 5],
    ["Waarom was de 5e ronde zo traag?", 5],
    ["waarom was mijn vijfde ronde zo langzaam", 5],
    ["waarom was ronde vijfentwintig traag", 25],
    ["waarom was de vijf en twintigste ronde traag", 25],
    ["hoezo was de tweeëntwintigste ronde langzaam", 22],
    ["waarom sta ik 3 ronden achter", null],
    ["waarom was mijn laatste ronde twee seconden trager", null],
    ["waarom was mijn ronde een halve seconde trager", null],
    ["hoe ging ronde 5", null],
  ];
  for (const [q, n] of laps) eq(pastLapAsked(q), n, `tour passé : ${q}`);
}

function cards(): void {
  section("Néerlandais : fiches et sujets");
  for (const c of CARDS) {
    ok(!!NL_CARDS[c.id]?.keywords.length, `${c.id} : fiche néerlandaise présente`);
    if (c.radio) ok(!!c.radio.nl, `${c.id} : phrase radio nl`);
  }
  const hits: [string, string][] = [
    ["ik heb onderstuur", "understeer_entry"],
    ["de auto stuurt niet in", "understeer_entry"],
    ["de achterkant breekt uit op het gas", "oversteer_exit"],
    ["ik heb veel wielspin", "oversteer_exit"],
    ["de auto is onstabiel bij het remmen", "oversteer_entry"],
    ["de binnenkant is warmer, temperatuurverschil", "tyre_temp_spread"],
    ["hoe moet ik rijden in de regen", "rain_driving"],
    ["hoe kan ik brandstof besparen", "fuel_saving"],
    ["mijn banden zijn koud", "cold_tyres_outlap"],
    ["hoe ga ik om met het verkeer", "traffic_multiclass"],
    ["mijn wielen blokkeren", "brake_bias"],
    ["welke bandenspanning", "tyre_pressure_lmu"],
  ];
  for (const [q, id] of hits) eq(matchCards(norm(q), 1)[0]?.id, id, `fiche : ${q}`);
  eq(matchCards(norm("ik wil weten hoe laat het is"), 1).length, 0, "« weten » n'est pas « wet »");
  eq(matchCards(norm("wat doe ik verkeerd"), 1).length, 0, "« verkeerd » n'est pas « verkeer »");
  ok((radioCard(norm("koude banden"), "nl") ?? "").startsWith("Koude banden"), "fiche dite en néerlandais");
  const kinds: [string, string][] = [
    ["welke setup is beter", "setup"],
    ["verander de achtervleugel", "setup"],
    ["heb ik een straf", "rules"],
    ["wat betekent de blauwe vlag", "rules"],
    ["hoe ver is de 14", "rivals"],
    ["wie rijdt er achter mij", "rivals"],
    ["wat is de stand", "rivals"],
    ["is er genoeg brandstof tot het einde", "strategy"],
    ["kom ik binnen deze ronde", "strategy"],
    ["hoe lang gaan mijn banden mee", "strategy"],
    ["waar verlies ik tijd in de bochten", "driving"],
    ["hoe kan ik later remmen", "driving"],
    ["toen ik begon met simracen", "general"],
  ];
  for (const [q, k] of kinds) eq(questionKind(norm(q)), k, `sujet : ${q}`);
  eq(questionKind(norm("leider habe ich keine ahnung")), "general", "de : « leider » n'est pas un rival");
  ok(asksDetail(norm("Leg me dat eens uit")) && asksDetail(norm("waarom ben ik zo traag")) && !asksDetail(norm("wat is het gat")), "détail demandé");
  ok(isSetupQuestion("moet ik de achtervleugel lager zetten?") && isSetupQuestion("de demper voor") && isSetupQuestion("meer toe-in?"), "question de réglage");
  ok(!isSetupQuestion("en toen ging het mis") && !isSetupQuestion("in de toekomst"), "« toen », « toekomst » : pas « toe »");
  ok(isSetupAsk("geef me een goede afstelling voor Spa") && isSetupAsk("welke instellingen voor Spa?"), "demande de setup");
}

const num = (n: number) => numberSegments(n, "nl")?.join(" ");
const say = (v: string) => valueSegments(v, "nl")?.map((s) => s.text).join(" ") ?? null;

function numbers(): void {
  section("Néerlandais : 0 à 199 en toutes lettres");
  // Référence écrite en toutes lettres, sans recomposer comme le code testé.
  const below100 = (
    "nul één twee drie vier vijf zes zeven acht negen tien elf twaalf dertien veertien vijftien zestien zeventien achttien negentien " +
    "twintig eenentwintig tweeëntwintig drieëntwintig vierentwintig vijfentwintig zesentwintig zevenentwintig achtentwintig negenentwintig " +
    "dertig eenendertig tweeëndertig drieëndertig vierendertig vijfendertig zesendertig zevenendertig achtendertig negenendertig " +
    "veertig eenenveertig tweeënveertig drieënveertig vierenveertig vijfenveertig zesenveertig zevenenveertig achtenveertig negenenveertig " +
    "vijftig eenenvijftig tweeënvijftig drieënvijftig vierenvijftig vijfenvijftig zesenvijftig zevenenvijftig achtenvijftig negenenvijftig " +
    "zestig eenenzestig tweeënzestig drieënzestig vierenzestig vijfenzestig zesenzestig zevenenzestig achtenzestig negenenzestig " +
    "zeventig eenenzeventig tweeënzeventig drieënzeventig vierenzeventig vijfenzeventig zesenzeventig zevenenzeventig achtenzeventig negenenzeventig " +
    "tachtig eenentachtig tweeëntachtig drieëntachtig vierentachtig vijfentachtig zesentachtig zevenentachtig achtentachtig negenentachtig " +
    "negentig eenennegentig tweeënnegentig drieënnegentig vierennegentig vijfennegentig zesennegentig zevenennegentig achtennegentig negenennegentig"
  ).split(" ");
  eq(below100.length, 100, "référence complète");
  for (let n = 0; n < 200; n++) {
    const want = n < 100 ? below100[n] : n === 100 ? "honderd" : `honderd ${below100[n - 100]}`;
    eq(num(n), want, `nl ${n}`);
    eq(say(String(n)), want, `nl ${n} (valeur)`);
    eq(spokenNumbers(`Nog ${n} liter`, "nl"), `Nog ${want} liter`, `nl ${n} (phrase)`);
  }
  eq(num(200), "tweehonderd", "200");
  eq(num(881), "achthonderd eenentachtig", "881");
  const all = Array.from({ length: 1000 }, (_, n) => num(n));
  eq(new Set(all).size, 1000, "0 à 999 tous différents");
  ok(all.every((x) => x && !/undefined|\d/.test(x)), "0 à 999 tous dits");

  section("Néerlandais : décimales, temps au tour, écarts");
  const values: [string, string][] = [
    ["0.4", "nul komma vier"],
    ["1,2", "één komma twee"],
    ["12.05", "twaalf komma nul vijf"],
    ["1.45", "één komma vijfenveertig"],
    ["0.456", "nul komma vierhonderd zesenvijftig"],
    ["+1.2s", "plus één komma twee seconden"],
    ["-0.3s", "min nul komma drie seconden"],
    ["1s", "één seconde"],
    ["+1s", "plus één seconde"],
    ["21s", "eenentwintig seconden"],
    ["1:42.881", "één tweeënveertig achthonderd eenentachtig"],
    ["2:03.007", "twee drie nul nul zeven"],
  ];
  for (const [v, want] of values) eq(say(v), want, `nl ${v}`);
  for (let d = 0; d < 100; d++) eq(say(`${Math.floor(d / 10)}.${d % 10}`), `${below100[Math.floor(d / 10)]} komma ${below100[d % 10]}`, `nl ${Math.floor(d / 10)}.${d % 10}`);
  eq(["1", "2", "21", "0.5", "1.0"].map((n) => unitWord("nl", "seconds", n)).join(" "), "seconde seconden seconden seconden seconden", "secondes accordées");
  eq([unitWord("nl", "degrees", "1"), unitWord("nl", "degrees", "90"), unitWord("nl", "percent", "1")].join(" "), "graad graden procent", "degrés, pour cent");

  section("Néerlandais : phrase entière");
  const full: [string, string][] = [
    ["Nog 1 ronde", "Nog één ronde"],
    ["Nog 1 ronden", "Nog één ronde"],
    ["Nog 1 rondes brandstof", "Nog één ronde brandstof"],
    ["Nog 22 ronden, 2 minuten", "Nog tweeëntwintig ronden, twee minuten"],
    ["Over 1 uur regen, over 2 uur droog", "Over één uur regen, over twee uur droog"],
    ["Gat 1.2s", "Gat één komma twee seconden"],
    ["Gat 1,2 seconden, nog 3, 4 ronden", "Gat één komma twee seconden, nog drie, vier ronden"],
    ["Je verliest elke ronde 1 seconden", "Je verliest elke ronde één seconde"],
    ["In bocht 1 banden sparen", "In bocht één banden sparen"],
    ["Gat 0.1s", "Gat nul komma één seconden"],
    ["Gat +1s", "Gat plus één seconde"],
    ["Gat 12.05s", "Gat twaalf komma nul vijf seconden"],
    ["Snelste ronde 1:42.081", "Snelste ronde één, tweeënveertig, nul eenentachtig"],
    ["Slijtage 85 %", "Slijtage vijfentachtig procent"],
    ["Baan 31°C, 280 km/h", "Baan eenendertig graden, tweehonderd tachtig kilometer per uur"],
    ["5e ronde, 1200 toeren, om 14:30", "5e ronde, 1200 toeren, om 14:30"],
    ["P3, de 14 zit achter je", "pee drie, de veertien zit achter je"],
    ["LMU 1.4.2", "el em uu één punt vier punt twee"],
    ["Een ronde nog", "Een ronde nog"],
  ];
  for (const [raw, want] of full) eq(normalizeForTts(raw, "nl"), want, `nl : ${raw}`);
  eq(spokenNumbers("Noch 1 Runden", "de") + spokenNumbers("Encore 1 tours", "fr"), "Noch 1 RundenEncore 1 tours", "autres langues inchangées");

  section("Néerlandais : phrases assemblées");
  const parts = (tpl: string, text: string) => {
    const lex = buildLexicon("nl", [{ key: "vLeft", text: tpl }], (x) => normalizeForTts(x, "nl"));
    const segs = assembleSegments(text, lex)?.map((s) => s.text) ?? null;
    const inv = new Set(segmentInventory(lex));
    for (const s of segs ?? []) ok(inv.has(s), `« ${s} » fait partie des morceaux préparés`);
    return segs?.join(" ") ?? null;
  };
  eq(parts("Nog {{n}} ronden", "Nog 1 ronde"), "Nog één ronde", "1 ronde, accordé");
  eq(parts("Nog {{n}} ronden", "Nog 1 ronden"), "Nog één ronde", "1 ronde, texte non accordé");
  eq(parts("Nog {{n}} ronden", "Nog 25 ronden"), "Nog vijfentwintig ronden", "25 ronden");
  eq(parts("Gat {{gap}} seconden", "Gat 1.2 seconden"), "Gat één komma twee seconden", "décimale au pluriel");
  eq(parts("Regen over {{n}} minuten", "Regen over 1 minuten"), "Regen over één minuut", "1 minuut");
  eq(parts("Gat {{gap}}", "Gat +1s"), "Gat plus één seconde", "écart signé");

  section("Néerlandais : sigles");
  eq(spokenSigles("Klasse LMP2, TC 4, ABS 3, P5", "nl"), "Klasse el em pee 2, tee see 4, aa bee es 3, pee 5", "sigles avant normalisation");
  eq(normalizeForTts("LMGT3 en LMP2", "nl"), "el em gee tee drie en el em pee twee", "sigles et chiffres");
  eq(normalizeForTts("LMDh, LMH, GTE", "nl"), "el em dee haa, el em haa, gee tee ee", "classes sans chiffre");
  eq(tourPronunciation("Welkom bij LMU Stats Viewer", "nl"), "Welkom bij el em uu Stats Viewer", "visite guidée");
  eq(spokenSigles("LMP2, TC 4", "de"), "LMP2, TC 4", "de : texte inchangé");
}

export function run(): void {
  prompts();
  guard();
  cards();
  numbers();
}
