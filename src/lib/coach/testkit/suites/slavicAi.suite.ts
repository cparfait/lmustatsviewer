/**
 * Suite « Coach IA et voix en russe et en polonais » : prompts et verrous de langue,
 * contrôle des réponses vocales, fiches d'ingénieur, nombres en toutes lettres.
 */

import { eq, ok, section } from "../assert";
import { latinize } from "@/lib/latinize";
import { CARDS, matchCards, radioCard } from "@/lib/ai/knowledge/engineering-cards";
import { SLAVIC_CARDS } from "@/lib/ai/knowledge/engineering-cards.slavic";
import { asksDetail, detailReminder, questionKind } from "@/lib/ai/prompts/briefs";
import { communityComparePrompt, generalReportPrompt } from "@/lib/ai/prompts/general";
import { postRacePrompt } from "@/lib/ai/prompts/postrace";
import { languageLock, radioReminder, radioSystemPrompt, voiceUserMessage } from "@/lib/ai/prompts/radio";
import { systemPrompt } from "@/lib/ai/prompts/system";
import {
  askedCar,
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
import { assembleSegments, buildLexicon, formBefore, numberSegments, segmentInventory, spokenNumbers, valueSegments, words99, type NumForm } from "@/lib/cloudVoiceSegments";
import { buildAuditMessages } from "@/lib/setupAudit";
import { lexiconText } from "@/lib/setupCompareAi";
import { sayGameName, tourPronunciation } from "@/lib/tourNarration";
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
  latinize(s.toLowerCase())
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const CYR = /[а-яё]/i;

function prompts(): void {
  section("Russe et polonais : prompts");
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
  for (const l of ["ru-RU", "pl"]) {
    for (const [name, text] of all(l)) {
      ok(text !== en.get(name), `${l} : ${name} traduit`);
      ok(l === "pl" ? /[ąćęłńóśźż]/.test(text) : CYR.test(text), `${l} : ${name} dans la bonne écriture`);
    }
    for (const marker of ["Facts computed by the app", "Corners of this track", "Hybrid / virtual energy"])
      ok(radioSystemPrompt(l).includes(marker), `${l} : radio cite « ${marker} »`);
    for (const marker of ["## Not available", "Pending penalties", "Fixed setup", "Conditions vs coach reference", "Computed tyre/brake insights"])
      ok(systemPrompt(l).includes(marker), `${l} : analyse cite « ${marker} »`);
    const heads = (s: string) => (s.match(/^(#+ |\d+\. |- )/gm) ?? []).join("");
    eq(heads(radioSystemPrompt(l)).length > heads(radioSystemPrompt("en")).length, true, `${l} : toutes les règles radio, plus celle de la langue parlée`);
    eq(heads(systemPrompt(l)), heads(systemPrompt("en")), `${l} : même plan d'analyse que l'anglais`);
    for (const tag of ["[STRONGEST]", "[WEAKEST]", "Combo table"]) ok(communityComparePrompt(l).includes(tag), `${l} : ${tag} gardé`);
    eq((generalReportPrompt(l).match(/^## /gm) ?? []).length, 5, `${l} : cinq rubriques du bilan`);
  }
  for (const radio of [true, false]) {
    const ru = voiceUserMessage({ question: "Сколько кругов?", contextText: CAR, lang: "ru", radio });
    ok(ru.endsWith(languageLock("ru")) && ru.includes("Сколько кругов?"), "ru : verrou de langue en dernier");
    ok(voiceUserMessage({ question: "Ile okrążeń?", contextText: CAR, lang: "pl", radio }).endsWith(languageLock("pl")), "pl : verrou de langue en dernier");
  }
  ok(lexiconText("ru").includes("in Russian") && lexiconText("pl").includes("podsterowność"), "lexique de setup ru, pl");
  const audit = (lang: string) => buildAuditMessages({ settings: [], carClass: "", car: "", track: "", complaint: "", style: "", lang })[0].content;
  ok(String(audit("ru")).includes("in Russian") && String(audit("pl")).includes("in Polish"), "audit de setup : langue de sortie");
}

function guard(): void {
  section("Russe et polonais : langue de la réponse");
  const ru = "Нет, оставайся на трассе, топлива хватит ещё на двенадцать кругов, и машина впереди в том же темпе.";
  const pl = "Nie, zostań na torze, paliwa wystarczy na dwanaście okrążeń, a samochód z przodu jedzie tym samym tempem.";
  const en = "You have twelve laps of fuel left and the car ahead is on the same pace as you.";
  eq(guessLang(ru), "ru", "cyrillique : russe");
  eq(guessLang("Nie, opony masz jeszcze dobre, zostań na torze, strata jest mała."), "pl", "polonais reconnu");
  ok(!wrongLanguage(ru, "ru") && !wrongLanguage(pl, "pl"), "bonne langue gardée");
  ok(wrongLanguage(en, "ru") && wrongLanguage(en, "pl"), "anglais écarté");
  ok(wrongLanguage(ru, "pl") && wrongLanguage(ru, "fr") && wrongLanguage(pl, "ru"), "langue slave servie à un autre pilote écartée");
  ok(!wrongLanguage("Ferrari Pier Guidi впереди, Porsche Estre и Corvette Catsburg сзади.", "ru"), "ru : noms en lettres latines");
  ok(!wrongLanguage("Przewaga do rywala na prostej to 2 sekundy, do mety na tym paliwie.", "pl"), "pl : « do », « na » pas pris pour du portugais");
  ok(!wrongLanguage("Não, fica na pista, você tem combustível para mais doze voltas do carro na frente.", "pt"), "pt : pas pris pour du polonais");

  section("Russe et polonais : réponses saines acceptées");
  const fine: [string, string, string][] = [
    ["ru", "Сколько кругов осталось?", "Осталось 14 кругов."],
    ["ru", "Какой отрыв впереди?", "Впереди 1,2 секунды, ты его догоняешь."],
    ["ru", "Мне заезжать?", "Нет, оставайся на трассе, у шин ещё есть запас."],
    ["ru", "Как шины?", "Шины в порядке, осталось минимум 80 %."],
    ["pl", "Ile okrążeń zostało?", "Zostało 14 okrążeń."],
    ["pl", "Jaka różnica z przodu?", "Z przodu 1,2 sekundy, zbliżasz się."],
    ["pl", "Mam zjechać?", "Nie, zostań na torze, opony mają jeszcze zapas."],
    ["pl", "Co z oponami?", "Opony są dobre, minimum 80 %."],
  ];
  for (const [lang, question, answer] of fine) {
    eq(checkVoiceAnswer({ answer, question, sources: CAR, lang }), null, `${lang} : « ${answer} »`);
    eq(repairVoiceAnswer({ answer, question, sources: CAR, lang }), answer, `${lang} : réponse rendue telle quelle`);
  }
  eq(checkVoiceAnswer({ answer: "Осталось 27 кругов.", question: "Сколько кругов?", sources: CAR, lang: "ru" })?.reason, "number", "ru : chiffre inventé");
  eq(checkVoiceAnswer({ answer: "Zostało 27 okrążeń.", question: "Ile okrążeń?", sources: CAR, lang: "pl" })?.reason, "number", "pl : chiffre inventé");

  section("Russe et polonais : promesses, réglages faits, accusés");
  for (const s of ["Я предупрежу тебя.", "Скажу, когда пойдёт дождь.", "Буду следить за шинами.", "Сейчас поменяю баланс тормозов.", "Dam ci znać.", "Powiem ci, gdy zacznie padać.", "Będę pilnować opon.", "Zmienię balans hamulców."])
    ok(promiseIn(s), `promesse : ${s}`);
  for (const s of ["Оставайся на трассе.", "Подними TC на один.", "Следи за шинами.", "Поменять шины?", "Zostań na torze.", "Podnieś TC o jeden.", "Pilnuj opon.", "Obniż balans hamulców."])
    ok(!promiseIn(s), `pas une promesse : ${s}`);
  ok(doneIn("Готово, баланс тормозов изменено.") && doneIn("Gotowe, balans hamulców zmieniony."), "réglage dit fait");
  ok(!doneIn("Скажи, когда настройка будет готово.") && !doneIn("Powiedz, gdy ustawienie będzie gotowe."), "demande : pas un réglage fait");
  ok(emptyAck("Принято.", "Как тебе машина?").empty && emptyAck("Przyjęte.", "Jak samochód?").empty, "accusé nu à une question");
  ok(!emptyAck("Понятно.", "Выезжаю на квалификацию").empty && !emptyAck("Jasne.", "Jadę na kwalifikacje").empty, "accusé à une info");
  ok(emptyAck("Понятно.", "Машину заносит").askWhere && emptyAck("Jasne.", "Tył ucieka").askWhere, "symptôme sans endroit");
  ok(!emptyAck("Понятно.", "Машину заносит на выходе").askWhere && !emptyAck("Jasne.", "Tył ucieka na wyjściu").askWhere, "symptôme avec endroit");

  section("Russe et polonais : données citées");
  ok(metaIn("По моим данным, всё хорошо.") && metaIn("Według danych jest dobrze.") && metaIn("Данные показывают износ."), "formule détectée");
  ok(!metaIn("Осталось 14 кругов.") && !metaIn("Zostało 14 okrążeń."), "phrase normale");
  eq(stripMeta("По моим данным, осталось 14 кругов."), "Осталось 14 кругов.", "ru : formule de tête retirée");
  eq(stripMeta("Осталось 14 кругов, судя по данным."), "Осталось 14 кругов.", "ru : formule de fin retirée");
  eq(stripMeta("Жёсткие держат ещё 14 кругов, по данным."), "Жёсткие держат ещё 14 кругов.", "ru : positions justes malgré « ж » → « zh »");
  eq(stripMeta("Według danych, zostało 14 okrążeń."), "Zostało 14 okrążeń.", "pl : formule de tête retirée");

  section("Russe et polonais : faits contredits");
  eq(contradictionIn("Повреждений нет, продолжай.", factsFrom(DAMAGED)), "damage", "ru : dégâts niés");
  eq(contradictionIn("Nie masz uszkodzeń.", factsFrom(DAMAGED)), "damage", "pl : dégâts niés");
  eq(contradictionIn("Повреждений нет.", factsFrom(CAR)), null, "ru : sans dégâts, juste");
  eq(contradictionIn("Штрафов нет.", factsFrom(PENALTY)), "penalty", "ru : pénalité niée");
  eq(contradictionIn("Brak kary.", factsFrom(PENALTY)), "penalty", "pl : pénalité niée");
  eq(contradictionIn("Шины ещё холодные.", factsFrom(CAR)), "tyresCold", "ru : pneus « froids » à 80 °C");
  eq(contradictionIn("Opony są jeszcze zimne.", factsFrom(CAR)), "tyresCold", "pl : pneus « froids » à 80 °C");
  eq(contradictionIn("Шины ещё холодные.", factsFrom(COLD)), null, "ru : froids mesurés, juste");
  eq(contradictionIn("Шины перегреваются.", factsFrom(COLD)), "tyresHot", "ru : surchauffe à 48 °C");
  eq(contradictionIn("Opony są za gorące.", factsFrom(COLD)), "tyresHot", "pl : surchauffe à 48 °C");

  section("Russe et polonais : cause et unité");
  eq(causeAsked("Это из-за шин?"), "tyres", "ru : cause pneus");
  eq(causeAsked("Я медленный из-за трафика?"), "traffic", "ru : cause trafic");
  eq(causeAsked("To przez opony?"), "tyres", "pl : cause pneus");
  eq(causeAsked("Czy to z powodu ruchu?"), "traffic", "pl : cause trafic");
  eq(causeAsked("Przez ile okrążeń wytrzymają opony?"), null, "pl : « przez ile » n'est pas une cause");
  ok(startsWithYes("Да, это трафик.", "ru") && startsWithYes("Tak, to ruch.", "pl") && !startsWithYes("Нет.", "ru"), "oui");
  eq(checkVoiceAnswer({ answer: "Да, это трафик.", question: "Это из-за трафика?", sources: CAR, lang: "ru" })?.reason, "premise", "ru : oui sans fait");
  eq(checkVoiceAnswer({ answer: "Tak, to przez ruch.", question: "To przez ruch?", sources: CAR, lang: "pl" })?.reason, "premise", "pl : oui sans fait");
  eq(unitMismatch("У тебя 14 кругов.", "Сколько секунд до машины впереди?"), "time", "ru : temps demandé, tours donnés");
  eq(unitMismatch("1,2 секунды.", "Сколько секунд впереди?"), null, "ru : temps donné");
  eq(unitMismatch("12 sekund.", "Ile okrążeń do lidera?"), "laps", "pl : tours demandés, temps donné");
  eq(unitMismatch("14 okrążeń.", "Ile okrążeń zostało?"), null, "pl : tours donnés");

  section("Russe et polonais : voiture visée, tour passé");
  eq(askedCar("Где номер 7?"), "7", "ru : voiture demandée");
  eq(askedCar("Gdzie jest numer 7?"), "7", "pl : voiture demandée");
  eq(wrongTarget("Номер 12 в 2 секундах.", "Где номер 7?", "ru"), "12", "ru : autre voiture");
  eq(wrongTarget("12-й позади на 2 секунды.", "Где номер 7?", "ru"), "12", "ru : « 12-й »");
  eq(wrongTarget("На 12-м круге номер 7 был в боксах.", "Где номер 7?", "ru"), null, "ru : « 12-м круге » n'est pas une voiture");
  eq(wrongTarget("Jesteś o 14 dziesiątych za nim.", "Gdzie jest numer 7?", "pl"), null, "pl : « o 14 » n'est pas une voiture");
  eq(wrongTarget("Numer 12 traci 2 sekundy.", "Gdzie jest numer 7?", "pl"), "12", "pl : autre voiture");
  const laps: [string, number | null][] = [
    ["Почему я потерял время на 5 круге?", 5],
    ["Почему пятый круг такой медленный?", 5],
    ["почему на двадцать пятом круге медленно", 25],
    ["почему у меня 3 круга отставания", null],
    ["сколько было на пятом круге", null],
    ["Dlaczego było wolno na 5 okrążeniu?", 5],
    ["dlaczego piąte okrążenie było wolne", 5],
    ["czemu na dwudziestym piątym okrążeniu było wolno", 25],
    ["dlaczego mam 3 okrążenia straty", null],
  ];
  for (const [q, n] of laps) eq(pastLapAsked(q), n, `tour passé : ${q}`);
}

function cards(): void {
  section("Russe et polonais : fiches et sujets");
  for (const c of CARDS) {
    ok(!!SLAVIC_CARDS[c.id], `${c.id} : fiche slave présente`);
    if (c.radio) ok(CYR.test(c.radio.ru ?? "") && !!c.radio.pl, `${c.id} : phrase radio ru, pl`);
  }
  const hits: [string, string][] = [
    ["У меня недостаточная поворачиваемость", "understeer_entry"],
    ["машину заносит на выходе", "oversteer_exit"],
    ["нестабильно на торможении", "oversteer_entry"],
    ["как ехать в дождь", "rain_driving"],
    ["как сэкономить топливо", "fuel_saving"],
    ["холодные шины", "cold_tyres_outlap"],
    ["как обгонять круговых", "traffic_multiclass"],
    ["mam podsterowność", "understeer_entry"],
    ["tył ucieka na wyjściu", "oversteer_exit"],
    ["jak jechać w deszczu", "rain_driving"],
    ["jak oszczędzać paliwo", "fuel_saving"],
    ["zimne opony", "cold_tyres_outlap"],
    ["jak wyprzedzać wolniejszych", "traffic_multiclass"],
  ];
  for (const [q, id] of hits) eq(matchCards(norm(q), 1)[0]?.id, id, `fiche : ${q}`);
  eq(matchCards(norm("недостаточно топлива"), 1).length, 0, "« недостаточно топлива » n'est pas du sous-virage");
  ok(CYR.test(radioCard(norm("холодные шины"), "ru") ?? ""), "fiche dite en russe");
  const kinds: [string, string][] = [
    ["какой сетап лучше", "setup"],
    ["у меня есть штрафы", "rules"],
    ["какой отрыв впереди", "rivals"],
    ["топлива хватит до финиша", "strategy"],
    ["где я теряю время в поворотах", "driving"],
    ["zmień ustawienia skrzydła", "setup"],
    ["czy mam karę", "rules"],
    ["kto jest za mną", "rivals"],
    ["czy paliwa wystarczy do mety", "strategy"],
    ["jak szybciej wyjść z zakrętu", "driving"],
  ];
  for (const [q, k] of kinds) eq(questionKind(norm(q)), k, `sujet : ${q}`);
  ok(asksDetail(norm("Объясни подробнее")) && asksDetail(norm("wyjaśnij mi to")) && !asksDetail(norm("какой отрыв")), "détail demandé");
}

const num = (n: number, lang: string, form: NumForm = "plain") => numberSegments(n, lang, form)?.join(" ");
const say = (v: string, lang: string, form: NumForm = "plain") => valueSegments(v, lang, form)?.map((s) => s.text).join(" ") ?? null;

function numbers(): void {
  section("Russe et polonais : 0 à 199 en toutes lettres");
  // Référence écrite à part : unités et dizaines recombinées, sans appeler le code testé.
  const ref = {
    ru: {
      u: "ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать".split(" "),
      t: "двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто".split(" "),
    },
    pl: {
      u: "zero jeden dwa trzy cztery pięć sześć siedem osiem dziewięć dziesięć jedenaście dwanaście trzynaście czternaście piętnaście szesnaście siedemnaście osiemnaście dziewiętnaście".split(" "),
      t: "dwadzieścia trzydzieści czterdzieści pięćdziesiąt sześćdziesiąt siedemdziesiąt osiemdziesiąt dziewięćdziesiąt".split(" "),
    },
  };
  for (const lang of ["ru", "pl"] as const) {
    const { u, t } = ref[lang];
    const below100 = (n: number) => (n < 20 ? u[n] : t[Math.floor(n / 10) - 2] + (n % 10 ? ` ${u[n % 10]}` : ""));
    const hundred = lang === "ru" ? "сто" : "sto";
    for (let n = 0; n < 200; n++) {
      const want = n < 100 ? below100(n) : n === 100 ? hundred : `${hundred} ${below100(n - 100)}`;
      eq(num(n, lang), want, `${lang} ${n}`);
      eq(say(String(n), lang), want, `${lang} ${n} (valeur)`);
    }
    const all = Array.from({ length: 1000 }, (_, n) => num(n, lang));
    eq(new Set(all).size, 1000, `${lang} : 0 à 999 tous différents`);
    ok(all.every((x) => x && !/undefined|\d/.test(x)), `${lang} : 0 à 999 tous dits`);
  }

  section("Russe et polonais : accord du nombre");
  const cases: [string, number, NumForm, string][] = [
    ["ru", 1, "fem", "одна"], ["ru", 2, "fem", "две"], ["ru", 21, "fem", "двадцать одна"], ["ru", 22, "fem", "двадцать две"],
    ["ru", 1, "neut", "одно"], ["ru", 2, "neut", "два"], ["ru", 1, "femAcc", "одну"], ["ru", 11, "fem", "одиннадцать"],
    ["ru", 12, "fem", "двенадцать"], ["ru", 101, "fem", "сто одна"], ["ru", 112, "fem", "сто двенадцать"],
    ["ru", 2, "gen", "двух"], ["ru", 1, "genFem", "одной"], ["ru", 45, "gen", "сорока пяти"], ["ru", 250, "gen", "двухсот пятидесяти"],
    ["pl", 1, "fem", "jedna"], ["pl", 2, "fem", "dwie"], ["pl", 1, "neut", "jedno"], ["pl", 2, "neut", "dwa"], ["pl", 1, "femAcc", "jedną"],
    ["pl", 21, "fem", "dwadzieścia jeden"], ["pl", 21, "neut", "dwadzieścia jeden"], ["pl", 22, "fem", "dwadzieścia dwie"],
    ["pl", 101, "neut", "sto jeden"], ["pl", 102, "fem", "sto dwie"], ["pl", 12, "fem", "dwanaście"],
    ["pl", 2, "gen", "dwóch"], ["pl", 1, "genFem", "jednej"], ["pl", 25, "gen", "dwudziestu pięciu"], ["pl", 21, "gen", "dwudziestu jeden"],
  ];
  for (const [lang, n, form, want] of cases) eq(num(n, lang, form), want, `${lang} ${n} ${form}`);
  const nouns: [string, string, NumForm][] = [
    ["ru", " кругов", "masc"], ["ru", " минуты", "fem"], ["ru", " секунду", "femAcc"], ["ru", " место", "neut"], ["ru", " десятых", "fem"],
    ["pl", " okrążeń", "neut"], ["pl", " okrążenie", "neut"], ["pl", " litrów", "masc"], ["pl", " sekundy", "fem"], ["pl", " minutę", "femAcc"], ["pl", " miejsca", "neut"],
  ];
  for (const [lang, after, form] of nouns) eq(formBefore(after, lang), form, `${lang} : nom « ${after.trim()} »`);

  section("Russe et polonais : décimales, temps au tour, écarts");
  const values: [string, string, string][] = [
    ["0.4", "ноль запятая четыре", "zero przecinek cztery"],
    ["1,2", "один запятая два", "jeden przecinek dwa"],
    ["12.05", "двенадцать запятая ноль пять", "dwanaście przecinek zero pięć"],
    ["0.456", "ноль запятая четыреста пятьдесят шесть", "zero przecinek czterysta pięćdziesiąt sześć"],
    ["+1.2s", "плюс один запятая два секунды", "plus jeden przecinek dwa sekundy"],
    ["-0.3s", "минус ноль запятая три секунды", "minus zero przecinek trzy sekundy"],
    ["+1s", "плюс одна секунда", "plus jedna sekunda"],
    ["2s", "две секунды", "dwie sekundy"],
    ["5s", "пять секунд", "pięć sekund"],
    ["12s", "двенадцать секунд", "dwanaście sekund"],
    ["21s", "двадцать одна секунда", "dwadzieścia jeden sekund"],
    ["34s", "тридцать четыре секунды", "trzydzieści cztery sekundy"],
    ["1:42.881", "одна сорок два восемьсот восемьдесят один", "jedna czterdzieści dwa osiemset osiemdziesiąt jeden"],
    ["2:03.007", "две три ноль ноль семь", "dwie trzy zero zero siedem"],
  ];
  for (const [v, ru, pl] of values) {
    eq(say(v, "ru"), ru, `ru ${v}`);
    eq(say(v, "pl"), pl, `pl ${v}`);
  }
  for (let d = 0; d < 100; d++) {
    const v = `${Math.floor(d / 10)}.${d % 10}`;
    eq(say(v, "ru"), `${num(Math.floor(d / 10), "ru")} запятая ${num(d % 10, "ru")}`, `ru ${v}`);
    eq(say(v, "pl"), `${num(Math.floor(d / 10), "pl")} przecinek ${num(d % 10, "pl")}`, `pl ${v}`);
  }
  eq(["1", "3", "5", "11", "22", "85", "101", "2.5"].map((n) => unitWord("ru", "percent", n)).join(" "), "процент процента процентов процентов процента процентов процент процента", "ru : pour cent accordé");
  eq(["1", "3", "5", "12", "22", "0.5"].map((n) => unitWord("pl", "seconds", n)).join(" "), "sekunda sekundy sekund sekund sekundy sekundy", "pl : secondes accordées");
  eq(["1", "4", "90", "21.5"].map((n) => unitWord("pl", "degrees", n)).join(" "), "stopień stopnie stopni stopnia", "pl : degrés accordés");
  eq(unitWord("fr", "seconds", "1"), "secondes", "fr : mot inchangé");
  ok(normalizeForTts("Износ 85 %", "ru").endsWith("восемьдесят пять процентов") && normalizeForTts("Zużycie 85 %", "pl").endsWith("osiemdziesiąt pięć procent"), "pour cent dit en toutes lettres");
  ok(normalizeForTts("Отрыв 0.5s", "ru").includes("ноль запятая пять секунды") && normalizeForTts("Strata 0.5s", "pl").includes("zero przecinek pięć sekundy"), "écart dit en toutes lettres");

  section("Russe et polonais : phrases assemblées");
  const parts = (lang: string, key: string, tpl: string, text: string) => {
    const lex = buildLexicon(lang, [{ key, text: tpl }], (x) => normalizeForTts(x, lang));
    const segs = assembleSegments(text, lex)?.map((s) => s.text) ?? null;
    const inv = new Set(segmentInventory(lex));
    if (segs) for (const s of segs) ok(inv.has(s), `${lang} : « ${s} » fait partie des morceaux préparés`);
    return segs?.join(" ") ?? null;
  };
  const laps = "Осталось {{n}} кругов";
  eq(parts("ru", "vLeft", laps, "Осталось 1 круг"), "Осталось один круг", "ru : 1 круг");
  eq(parts("ru", "vLeft", laps, "Осталось 3 круга"), "Осталось три круга", "ru : 3 круга");
  eq(parts("ru", "vLeft", laps, "Осталось 25 кругов"), "Осталось двадцать пять кругов", "ru : 25 кругов");
  eq(parts("ru", "vLeft", laps, "Осталось 2 кругов"), "Осталось два круга", "ru : texte non accordé, dit accordé");
  eq(parts("ru", "vIn", "Дождь через {{n}} минут", "Дождь через 1 минуту"), "Дождь через одну минуту", "ru : accusatif");
  eq(parts("ru", "vAbout", "Топлива около {{n}} кругов", "Топлива около 2 кругов"), "Топлива около двух кругов", "ru : génitif");
  eq(parts("ru", "vWear", "Износ {{n}} %", "Износ 22 %"), "Износ двадцать два процента", "ru : pour cent accordé");
  eq(parts("ru", "vCorner", "В повороте {{n}} машина едет в обратную сторону", "В повороте 2 машина едет в обратную сторону"), "В повороте два машина едет в обратную сторону", "ru : numéro de virage, nom non compté");
  eq(parts("ru", "vLapN", "{{n}}-й круг", "5-й круг"), null, "ru : ordinal non assemblé");
  eq(parts("pl", "vLeft", "Zostało {{n}} okrążeń", "Zostało 1 okrążenie"), "Zostało jedno okrążenie", "pl : 1 okrążenie");
  eq(parts("pl", "vLeft", "Zostało {{n}} okrążeń", "Zostało 22 okrążenia"), "Zostało dwadzieścia dwa okrążenia", "pl : 22 okrążenia");
  eq(parts("pl", "vIn", "Deszcz za {{n}} minut", "Deszcz za 2 minuty"), "Deszcz za dwie minuty", "pl : 2 minuty");
  eq(parts("pl", "vAbout", "Paliwa na około {{n}} okrążeń", "Paliwa na około 5 okrążeń"), "Paliwa na około pięciu okrążeń", "pl : génitif");
  eq(parts("pl", "vLapN", "{{n}}. okrążenie", "5. okrążenie"), null, "pl : ordinal non assemblé");
  eq(words99(1, "fr", "fem") + words99(2, "pt", "fem") + words99(21, "es", "masc"), "uneduasveintiún", "autres langues inchangées");

  section("Russe et polonais : nombres d'une phrase entière");
  const full: [string, string, string][] = [
    ["ru", "Осталось 2 минуты", "Осталось две минуты"],
    ["ru", "Через 1 минуту дождь", "Через одну минуту дождь"],
    ["ru", "Топлива около 5 кругов", "Топлива около пяти кругов"],
    ["ru", "Отрыв 1.2s", "Отрыв один запятая два секунды"],
    ["ru", "Отрыв 12.05s", "Отрыв двенадцать запятая ноль пять секунды"],
    ["ru", "Лучший круг 1:42.081", "Лучший круг одна, сорок два, ноль восемьдесят один"],
    ["ru", "Износ 85 %", "Износ восемьдесят пять процентов"],
    ["ru", "5-й круг, 1200 об/мин", "5-й круг, 1200 об/мин"],
    ["pl", "Zostało 2 okrążenia, 2 minuty", "Zostało dwa okrążenia, dwie minuty"],
    ["pl", "Za 1 minutę deszcz", "Za jedną minutę deszcz"],
    ["pl", "Strata 0.5s", "Strata zero przecinek pięć sekundy"],
    ["pl", "Najlepsze okrążenie 2:03.007", "Najlepsze okrążenie dwie, zero trzy, zero zero siedem"],
    ["pl", "5. okrążenie", "5. okrążenie"],
    ["fr", "Encore 2 tours", "Encore 2 tours"],
  ];
  for (const [l, raw, want] of full) eq(spokenNumbers(normalizeForTts(raw, l), l), want, `${l} : ${raw}`);

  section("Russe et polonais : sigles et nom du jeu");
  eq(spokenSigles("Класс LMP2, TC 4, P5", "ru"), "Класс эл-эм-пэ 2, ти-си 4, пи 5", "ru : sigles avant normalisation");
  eq(spokenSigles(normalizeForTts("LMGT3", "ru"), "ru"), "эл-эм джи-ти три", "ru : sigles après normalisation");
  eq(spokenSigles("LMP dwa, TC 4", "pl"), "el em pe dwa, te ce 4", "pl : sigles");
  eq(spokenSigles("LMP2, TC 4", "fr"), "LMP2, TC 4", "fr : texte inchangé");
  eq(tourPronunciation("Добро пожаловать в Le Mans Ultimate.", "ru"), "Добро пожаловать в Ле-Ман Алтимейт.", "ru : nom du jeu");
  eq(sayGameName("Le Mans Ultimate", "pl"), "Le Mans Ultimate", "pl : nom du jeu inchangé");
}

export function run(): void {
  prompts();
  guard();
  cards();
  numbers();
}
