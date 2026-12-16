/**
 * Suite « questions du pilote » : politesses et test radio, « à chaque tour » hors des
 * sujets suivis, « tu aurais dû me prévenir », numéro seul, redite ciblée, boîte de
 * vitesses (rapports fixes), menu des stands quand un autre conduit, demandes hors rôle.
 * Modules purs d'abord, puis la chaîne complète `askEngineer` au banc de rejeu (sans IA).
 */

import { section, eq, ok } from "../assert";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData } from "@/lib/api";
import type { RecordedFrame, RecordedQuestion } from "@/lib/replay/format";
import { replayAsks } from "@/lib/replay/askBench";
import { useAppStore } from "@/stores/app";
import { isWatchRequest, normalize, parseWatch, route, extractEntities } from "@/lib/engineer/router";
import { isRadioCheck, isThanks } from "@/lib/engineer/courtesy";
import { firstRunReply } from "@/lib/engineer/firstRunReplies";
import { periodicOnceOnly } from "@/lib/engineer/lapReports";
import { parseWhyNotTold } from "@/lib/engineer/whyNotTold";
import { carOnly, parseCarPickReply } from "@/lib/engineer/carPick";
import { parseLapPrefReply } from "@/lib/engineer/lapPrefReply";
import { parseRecall, SpokenHistory, spokenHistory, RECALL_WINDOW_MS } from "@/lib/engineer/recall";
import { gearboxFixed } from "@/lib/engineer/gearing";
import { answerIntent } from "@/lib/engineer/answers";
import { engineer } from "@/lib/engineer/state";
import { notAtWheel } from "@/lib/engineer/pitVoice";
import { isOffRole } from "@/lib/engineer/offRole";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";
import ru from "@/i18n/ru";
import pl from "@/i18n/pl";

/** Clé renvoyée telle quelle (paramètres entre parenthèses) : assertions stables. */
const t = ((k: string, o?: Record<string, unknown>) =>
  o && Object.keys(o).length ? `${k}(${Object.entries(o).map(([a, b]) => `${a}=${b}`).join(",")})` : k) as never;

const n = (s: string, lang: string) => normalize(s, lang);
const intentOf = (s: string, lang: string) => route(s, lang).intent;

function courtesy(): void {
  section("questions du pilote — remerciements et test radio entourés de politesses");
  const thanks: [string, string][] = [
    ["merci chef", "fr"], ["merci pour l'info", "fr"], ["super, merci beaucoup", "fr"], ["merci merci", "fr"], ["ok merci l'ami", "fr"],
    ["thanks mate", "en"], ["thank you very much for the info", "en"], ["cheers boss", "en"], ["great, thanks a lot", "en"],
    ["gracias jefe", "es"], ["vale, muchas gracias", "es"], ["danke Chef", "de"], ["super, vielen Dank", "de"],
    ["grazie mille capo", "it"], ["valeu chefe", "pt"], ["muito obrigado pela informação", "pt"],
  ];
  for (const [q, l] of thanks) eq(intentOf(q, l), "thanks", `« ${q} » (${l}) → merci`);
  const notThanks: [string, string][] = [
    ["merci, et l'écart ?", "fr"], ["merci, combien d'essence ?", "fr"], ["thanks, what's the gap?", "en"], ["gracias, y la diferencia", "es"],
  ];
  for (const [q, l] of notThanks) ok(intentOf(q, l) !== "thanks" && !isThanks(n(q, l), l), `« ${q} » (${l}) reste une question`);
  ok(!isThanks(n("ok", "fr"), "fr") && !isThanks(n("chef", "fr"), "fr"), "politesse seule : pas un merci");
  eq(intentOf("oui merci", "fr") === "thanks", false, "« oui merci » n'avale pas le « oui » (ordre en attente)");
  const radio: [string, string][] = [
    ["tu m'entends bien ?", "fr"], ["chef, tu me reçois ?", "fr"], ["can you hear me ok?", "en"], ["radio check, mate", "en"],
    ["¿me oyes bien?", "es"], ["hörst du mich?", "de"], ["mi senti bene?", "it"], ["tá me ouvindo?", "pt"],
  ];
  for (const [q, l] of radio) eq(intentOf(q, l), "radioCheck", `« ${q} » (${l}) → test radio`);
  ok(!isRadioCheck(n("tu m'entends, combien d'essence ?", "fr"), "fr"), "test radio + vraie question : pas un simple test");
  eq(firstRunReply("merci chef", "fr"), "testThanks", "première prise en main : « merci chef »");
  eq(firstRunReply("tu m'entends bien ?", "fr"), "testRadio", "première prise en main : « tu m'entends bien ? »");
  eq(firstRunReply("thanks mate", "en"), "testThanks", "first run: « thanks mate »");
  eq(firstRunReply("can you hear me ok", "en"), "testRadio", "first run: « can you hear me ok »");
}

function periodic(): void {
  section("questions du pilote — « à chaque tour » hors des sujets suivis");
  const q = (s: string, l: string, on: boolean) => periodicOnceOnly(n(s, l), l, route(s, l).intent, on);
  eq(q("donne-moi la météo à chaque tour", "fr", true), true, "météo à chaque tour : sujet non suivi → une fois, dit");
  eq(q("donne-moi l'écart à chaque tour", "fr", true), false, "écart à chaque tour, option active : suivi");
  eq(q("donne-moi l'écart à chaque tour", "fr", false), true, "écart à chaque tour, option coupée → une fois, dit");
  eq(q("mes chronos à chaque tour", "fr", false), false, "chronos à chaque tour : préférence radio, pas concernée");
  eq(q("combien d'essence", "fr", false), false, "sans « à chaque tour » : rien");
  eq(q("the weather every lap", "en", true), true, "weather every lap: not tracked → once, said");
  eq(q("give me the gap every lap", "en", true), false, "gap every lap: tracked");
  eq(q("give me the gap every lap", "en", false), true, "gap every lap, option off → once, said");
}

function whyNotTold(): void {
  section("questions du pilote — « tu aurais dû me prévenir »");
  eq(parseWhyNotTold(n("tu aurais dû me prévenir", "fr"), "fr"), null, "reproche sans sujet");
  eq(parseWhyNotTold(n("pourquoi tu m'as pas dit qu'il pleuvait", "fr"), "fr"), "rain", "reproche sur la pluie");
  eq(parseWhyNotTold(n("tu m'as pas prévenu que la voiture devant s'arrêtait", "fr"), "fr"), "rivalPit", "reproche sur un arrêt");
  eq(parseWhyNotTold(n("you should have told me about the rain", "en"), "en"), "rain", "regret: rain");
  eq(parseWhyNotTold(n("why didn't you warn me", "en"), "en"), null, "regret, no topic");
  eq(parseWhyNotTold(n("why didn't you tell me I was low on fuel", "en"), "en"), "fuelLaps", "regret: fuel");
  eq(parseWhyNotTold(n("¿por qué no me avisaste?", "es"), "es"), null, "es");
  eq(parseWhyNotTold(n("warum hast du mich nicht gewarnt", "de"), "de"), null, "de");
  eq(parseWhyNotTold(n("avresti dovuto avvisarmi della pioggia", "it"), "it"), "rain", "it");
  eq(parseWhyNotTold(n("por que você não me avisou", "pt"), "pt"), null, "pt");
  eq(parseWhyNotTold(n("préviens-moi quand il pleut", "fr"), "fr"), undefined, "« préviens-moi » n'est pas un reproche");
  eq(parseWhyNotTold(n("combien d'essence", "fr"), "fr"), undefined, "question ordinaire");
  // Chaque tournure citée est comprise comme l'alerte du même sujet, dans chaque langue.
  const dicts: [string, string, Record<string, unknown>][] = [
    ["fr", "fr", fr], ["en", "en", en], ["es", "es", es], ["de", "de", de], ["it", "it", it], ["pt", "pt", pt], ["pt-PT", "pt", ptPT], ["ru", "ru", ru], ["pl", "pl", pl],
  ];
  for (const [name, lang, d] of dicts) {
    const live = (d as { live: Record<string, string> }).live;
    for (const kind of ["rain", "fuelLaps", "rivalPit", "gapAhead", "gapBehind", "timeLeft"]) {
      const ex = live[`whyEx_${kind}`];
      const norm = n(ex ?? "", lang);
      const w = isWatchRequest(norm, lang) ? parseWatch(norm, extractEntities(norm, lang), lang) : null;
      eq(w?.kind, kind, `${name} : « ${ex} » pose l'alerte ${kind}`);
    }
    for (const k of ["spWhyNotTold", "spWhyNotToldEx", "spRadioCheck", "spLapReportOnceOnly", "spCarPick", "spRecallNone", "spOffRole", "pitCmdNotAtWheel", "spGearShortFixed"])
      ok((live[k] ?? "").split(" | ").length >= 2, `${name} : ${k} a des variantes`);
  }
}

/** Réponses à « tes chronos : à chaque tour, les meilleurs, ou aucun ? » (retour d'un pilote, 1.0.10). */
function lapPrefReply(): void {
  section("driverAsks.lapPrefReply");
  const cases: [string, string | null, string[]][] = [
    ["en", "every", ["all", "all of them", "all lap times", "all laptimes please", "every lap please", "yeah, every lap", "every one", "I want all lap times", "no, every lap", "not only the best, every lap"]],
    ["en", "best", ["only my personal best", "personal best", "personal bests only", "just my PB", "only the best ones", "best lap", "my best lap", "all my best laps", "not every lap, only the best"]],
    ["en", "none", ["none", "none please", "none of them", "nothing", "no thanks", "no lap times"]],
    ["en", "auto", ["as before", "as usual"]],
    ["en", null, ["what's my best lap", "give me my gap every lap", "change all tyres", "how many laps left", "box this lap", "ok", "yes", "no", "the last lap", "what is the best lap of the leader"]],
    ["fr", "every", ["tous", "à chaque tour s'il te plaît", "tous les tours", "je veux tous les chronos"]],
    ["fr", "best", ["seulement les meilleurs", "juste mon meilleur tour", "que mes records", "pas à chaque tour, seulement les meilleurs"]],
    ["fr", "none", ["aucun merci", "rien", "pas de chronos", "non merci"]],
    ["fr", null, ["c'est quoi mon meilleur tour", "mon écart à chaque tour", "change tous les pneus", "ok"]],
    ["es", "every", ["todos", "en cada vuelta por favor"]],
    ["es", "best", ["solo los mejores", "mi mejor vuelta"]],
    ["es", "none", ["ninguno gracias", "nada"]],
    ["es", null, ["cuál es mi mejor vuelta", "cambia todos los neumáticos"]],
    ["de", "every", ["alle", "jede Runde bitte"]],
    ["de", "best", ["nur die besten", "nur meine beste Runde", "nicht jede Runde, nur die besten"]],
    ["de", "none", ["keine bitte", "nichts"]],
    ["de", null, ["was ist meine beste Runde", "alle Reifen wechseln"]],
    ["it", "every", ["tutti", "a ogni giro per favore"]],
    ["it", "best", ["solo i migliori", "il mio miglior giro"]],
    ["it", "none", ["nessuno grazie", "niente"]],
    ["it", null, ["qual è il mio miglior giro", "cambia tutte le gomme"]],
    ["pt", "every", ["todos", "toda volta por favor", "todas as voltas"]],
    ["pt", "best", ["só os melhores", "minha melhor volta"]],
    ["pt", "none", ["nenhum obrigado", "nada"]],
    ["pt", null, ["qual é a minha melhor volta", "troca todos os pneus"]],
  ];
  for (const [lang, want, phrases] of cases)
    for (const p of phrases) eq(parseLapPrefReply(n(p, lang), lang), want, `${lang} : « ${p} »`);
  // Sans question ouverte : la demande explicite est reconnue, la vraie question reste une question.
  eq(route("only my personal best", "en").intent, "lapPrefBest", "hors question : seulement mes records");
  eq(route("all lap times", "en").intent, "lapPrefEvery", "hors question : tous les chronos");
  eq(route("my best lap", "en").intent, "pace", "hors question : « my best lap » lit le temps");
}

function carPick(): void {
  section("questions du pilote — numéro seul");
  eq(carOnly(n("la 7 ?", "fr"), "fr"), "7", "« la 7 ? »");
  eq(carOnly(n("et la 12", "fr"), "fr"), "12", "« et la 12 »");
  eq(carOnly(n("la numéro 7", "fr"), "fr"), "7", "« la numéro 7 »");
  eq(carOnly(n("car 7", "en"), "en"), "7", "« car 7 »");
  eq(carOnly(n("number 7?", "en"), "en"), "7", "« number 7? »");
  eq(carOnly(n("y el 7", "es"), "es"), "7", "« y el 7 »");
  eq(carOnly(n("7", "fr"), "fr"), null, "chiffre seul : trop ambigu");
  eq(carOnly(n("la 7 elle est où", "fr"), "fr"), null, "vraie question sur la 7 : pas un numéro seul");
  eq(parseCarPickReply(n("l'écart", "fr"), "fr"), "gap", "« l'écart »");
  eq(parseCarPickReply(n("son chrono", "fr"), "fr"), "lap", "« son chrono »");
  eq(parseCarPickReply(n("ses pneus", "fr"), "fr"), "tyres", "« ses pneus »");
  eq(parseCarPickReply(n("the gap", "en"), "en"), "gap", "« the gap »");
  eq(parseCarPickReply(n("lap time", "en"), "en"), "lap", "« lap time »");
  eq(parseCarPickReply(n("tyres", "en"), "en"), "tyres", "« tyres »");
  eq(parseCarPickReply(n("combien d'essence il me reste à la fin", "fr"), "fr"), null, "phrase sans rapport");
}

function recall(): void {
  section("questions du pilote — redite ciblée");
  eq(parseRecall(n("répète ce que tu as dit sur les pneus", "fr"), "fr"), ["tyres"], "« répète … sur les pneus »");
  eq(parseRecall(n("c'était quoi ton conseil sur l'avant ?", "fr"), "fr"), ["front"], "« ton conseil sur l'avant »");
  eq(parseRecall(n("redis-moi ce que tu as dit sur l'essence", "fr"), "fr"), ["fuel"], "« … sur l'essence »");
  eq(parseRecall(n("répète", "fr"), "fr"), null, "« répète » seul : redite habituelle");
  eq(parseRecall(n("combien d'essence", "fr"), "fr"), null, "question ordinaire");
  eq(parseRecall(n("what did you say about the fuel", "en"), "en"), ["fuel"], "« what did you say about the fuel »");
  eq(parseRecall(n("repeat what you said about the gap", "en"), "en"), ["gap"], "« repeat … the gap »");
  eq(intentOf("répète", "fr"), "repeat", "« répète » reste la commande");
  const h = new SpokenHistory();
  h.add("Tes pneus avant chauffent trop, calme les entrées", 1_000);
  h.add("Il te reste 5 tours d'essence", 2_000);
  eq(h.find(["tyres"], "fr", 3_000)?.text, "Tes pneus avant chauffent trop, calme les entrées", "pneus : la phrase sur les pneus");
  eq(h.find(["fuel"], "fr", 3_000)?.text, "Il te reste 5 tours d'essence", "essence : la phrase sur l'essence");
  eq(h.find(["tyres", "front"], "fr", 3_000)?.text?.startsWith("Tes pneus avant"), true, "pneus avant : les deux sujets");
  eq(h.find(["brakes"], "fr", 3_000), null, "freins : rien dit");
  eq(h.find(["tyres"], "fr", 1_000 + RECALL_WINDOW_MS + 1), null, "plus de 10 minutes : oubliée");
  h.add("Your rear tyres are overheating", 5_000);
  eq(h.find(["rear"], "en", 6_000)?.text, "Your rear tyres are overheating", "en: rear");
}

function gearbox(): void {
  section("questions du pilote — boîte de vitesses (rapports fixes)");
  eq(gearboxFixed("GT3"), true, "GT3 : rapports fixes (svm : « Fixed »)");
  eq(gearboxFixed("LMP3"), true, "LMP3 : rapports fixes (svm : « Fixed »)");
  eq(gearboxFixed("Hypercar"), false, "Hypercar : jeux de rapports au garage");
  eq(gearboxFixed("LMP2"), false, "LMP2 : jeux de rapports au garage");
  const fixedSvm = { sections: [{ params: [{ key: "FinalDriveSetting", comment: "Fixed" }, { key: "Gear1Setting", comment: "Fixed" }] }] };
  const freeSvm = { sections: [{ params: [{ key: "FinalDriveSetting", comment: "3.29:1" }, { key: "Gear1Setting", comment: "2.69 (8.85)" }] }] };
  eq(gearboxFixed("Hypercar", fixedSvm), true, "setup lu « Fixed » : fixe, quelle que soit la classe");
  eq(gearboxFixed("GT3", freeSvm), false, "setup lu avec rapports chiffrés : réglable");
  const hist = engineer.gearing.history;
  engineer.gearing.history = () => [
    { limiterS: 1.4, topUsed: true, topPeak: 1 },
    { limiterS: 1.0, topUsed: true, topPeak: 1 },
  ];
  try {
    const opts = { pitLossSec: 30, fuelReserveLaps: 1 };
    const lmp2 = sampleLiveData(300);
    ok(answerIntent("gearing", lmp2, t, opts).startsWith("live.spGearShort("), "LMP2 : conseil d'étagement (au garage)");
    ok(answerIntent("gearing", lmp2, t, { ...opts, gearFixed: true }).startsWith("live.spGearShortFixed("), "LMP2, setup lu fixe : constat");
    const gt3 = sampleLiveData(300);
    const me = gt3.standings.find((s) => s.is_player)!;
    me.vehicle_class = "GT3";
    ok(answerIntent("gearing", gt3, t, opts).startsWith("live.spGearShortFixed("), "GT3 : constat seulement");
    ok(/garage/.test((fr as unknown as { live: Record<string, string> }).live.spGearShort), "fr : le conseil réglable dit « au garage »");
    ok(!/rallonge/i.test((fr as unknown as { live: Record<string, string> }).live.spGearShortFixed), "fr : rapports fixes, pas de « rallonge »");
  } finally {
    engineer.gearing.history = hist;
  }
}

function wheel(): void {
  section("questions du pilote — menu des stands quand un autre conduit");
  const d = sampleLiveData(300);
  const me = d.standings.find((s) => s.is_player)!;
  eq(notAtWheel(d), false, "contrôle inconnu : le joueur conduit");
  me.control = 0;
  eq(notAtWheel(d), false, "contrôle 0 : joueur local");
  me.control = 2;
  eq(notAtWheel(d), true, "contrôle 2 : coéquipier en relais");
  me.control = 1;
  eq(notAtWheel(d), true, "contrôle 1 : IA locale");
}

function offRole(): void {
  section("questions du pilote — demandes hors du rôle d'ingénieur");
  const yes: [string, string][] = [
    ["raconte-moi une blague", "fr"], ["quel temps fait-il à Paris ?", "fr"], ["qui va gagner la F1 cette année ?", "fr"],
    ["écris-moi un poème", "fr"], ["parle-moi de politique", "fr"], ["donne-moi une recette de crêpes", "fr"],
    ["tell me a joke", "en"], ["what's the weather in London?", "en"], ["who will win the Champions League?", "en"],
    ["write me a poem", "en"], ["talk to me about politics", "en"],
    ["cuéntame un chiste", "es"], ["erzähl mir einen Witz", "de"], ["raccontami una barzelletta", "it"], ["conta uma piada", "pt"],
  ];
  for (const [q, l] of yes) ok(isOffRole(n(q, l), l, route(q, l).intent), `« ${q} » (${l}) : hors rôle`);
  const no: [string, string][] = [
    ["quel temps fait-il ?", "fr"], ["il va pleuvoir ?", "fr"], ["qui est devant ?", "fr"], ["la météo au Mans", "fr"],
    ["qui va gagner la course ?", "fr"], ["c'est une blague cette pénalité", "fr"], ["quelle est la règle des limites de piste ?", "fr"],
    ["mon setup sous-vire, je change quoi ?", "fr"], ["il y a un film d'huile au virage 3", "fr"], ["qui gagne en GT3 ?", "fr"],
    ["what's the weather?", "en"], ["is it going to rain?", "en"], ["who's ahead?", "en"], ["this penalty is a joke", "en"],
    ["who is winning in GT3?", "en"], ["keep my foot down and win", "en"], ["what's the track temperature?", "en"],
    ["¿va a llover?", "es"], ["die Bremsen kochen", "de"], ["die Wahl der Reifen", "de"], ["chi è davanti?", "it"], ["vai chover?", "pt"],
  ];
  for (const [q, l] of no) ok(!isOffRole(n(q, l), l, route(q, l).intent), `« ${q} » (${l}) : question de course, laissée passer`);
}

/** Trames de la course d'exemple ; la voiture de J. Weber porte le numéro 7. */
function frames(untilMs: number, tweak?: (d: LiveData) => void): RecordedFrame[] {
  const out: RecordedFrame[] = [];
  for (let k = 0; k * 500 <= untilMs; k++) {
    const d = sampleLiveData(300 + k * 10);
    const weber = d.standings.find((s) => s.driver === "J. Weber");
    if (weber) weber.vehicle_name = "Team Test 2026 #7:ELMS";
    tweak?.(d);
    out.push({ t: k * 500, d });
  }
  return out;
}

const ask = (at: number, text: string): RecordedQuestion => ({
  t: at,
  q: { text, confidence: 0.9, via: "", answered: true, cancelled: false },
});

async function bench(lang: "fr" | "en"): Promise<void> {
  section(`questions du pilote — banc askEngineer (${lang})`);
  const L = lang === "fr"
    ? {
        thanks: "merci chef", radio: "tu m'entends bien ?", weather: "donne-moi la météo à chaque tour", why: "tu aurais dû me prévenir pour la pluie",
        whyBare: "pourquoi tu m'as rien dit", car: "la 7 ?", gap: "l'écart", car2: "et la 7", lap: "son chrono", late: "chrono", unknown: "la 99 ?",
        recall: "c'était quoi ton conseil sur l'avant ?", recallNone: "répète ce que tu as dit sur les freins", joke: "raconte-moi une blague",
        city: "quel temps fait-il à Paris ?", repeat: "répète",
      }
    : {
        thanks: "thanks mate", radio: "can you hear me ok?", weather: "give me the weather every lap", why: "you should have warned me about the rain",
        whyBare: "why didn't you tell me", car: "car 7?", gap: "the gap", car2: "and car 7", lap: "lap time", late: "lap time", unknown: "car 99?",
        recall: "what was your advice about the front?", recallNone: "repeat what you said about the brakes", joke: "tell me a joke",
        city: "what's the weather in London?", repeat: "repeat",
      };
  const said = lang === "fr" ? "Tes pneus avant chauffent, calme tes entrées de virage" : "Your front tyres are overheating, ease your corner entries";
  const st = useAppStore.getState();
  const savedExtras = st.radioExtras;
  useAppStore.setState({ radioExtras: { ...savedExtras, lapReports: true } });
  spokenHistory.reset();
  // Phrase dite une seconde après le début (horloge du banc : 2026-01-01 + t).
  spokenHistory.add(said, Date.UTC(2026, 0, 1) + 1_000);
  try {
    const qs = [
      ask(2_000, L.thanks),
      ask(3_000, L.radio),
      ask(4_000, L.weather),
      ask(5_000, L.why),
      ask(6_000, L.whyBare),
      ask(7_000, L.car),
      ask(8_000, L.gap),
      ask(9_000, L.car2),
      ask(10_000, L.lap),
      ask(11_000, L.car),
      ask(60_000, L.late),
      ask(61_000, L.unknown),
      ask(62_000, L.recall),
      ask(63_000, L.recallNone),
      ask(64_000, L.joke),
      ask(65_000, L.city),
      ask(66_000, L.repeat),
    ];
    const r = await replayAsks(frames(70_000), qs, lang, t);
    const [thanks, radio, weather, why, whyBare, car, gap, , lap, , late, unknown, rec, recNone, joke, city, repeat] = r;
    eq(thanks.text, "live.spThanks", `« ${L.thanks} » : merci local`);
    eq(radio.text, "live.spRadioCheck", `« ${L.radio} » : test radio local`);
    ok(weather.text.startsWith("live.spLapReportOnceOnly "), `« ${L.weather} » : « pas à chaque tour » devant la réponse (${weather.text})`);
    eq(why.text, "live.spWhyNotToldEx(ex=live.whyEx_rain)", `« ${L.why} » : tournure de l'alerte pluie citée`);
    eq(whyBare.text, "live.spWhyNotTold", `« ${L.whyBare} » : réponse honnête, sans IA`);
    ok(!why.ai && !whyBare.ai, "reproches : jamais à l'IA");
    eq(car.text, "live.spCarPick(car=live.spCarNo(no=7))", `« ${L.car} » : écart, chrono ou pneus ?`);
    ok(gap.text.startsWith("live.spCarInfo("), `« ${L.gap} » : fiche de la 7 (${gap.text})`);
    ok(lap.text.startsWith("live.spCarLap(car=live.spCarNo(no=7)"), `« ${L.lap} » après une reprise : chrono de la 7 (${lap.text})`);
    ok(!late.text.startsWith("live.spCarLap"), `45 s passées : « ${L.late} » n'est plus une réponse à la question (${late.text})`);
    eq(unknown.text, "live.spCarUnknown(no=99)", `« ${L.unknown} » : voiture inconnue`);
    eq(rec.text, said, `« ${L.recall} » : la phrase dite sur l'avant`);
    eq(recNone.text, "live.spRecallNone", `« ${L.recallNone} » : rien dit là-dessus`);
    eq(joke.text, "live.spOffRole", `« ${L.joke} » : hors rôle, sans IA`);
    eq(city.text, "live.spOffRole", `« ${L.city} » : météo d'une ville, hors rôle`);
    ok(!joke.ai && !city.ai, "hors rôle : l'IA n'aurait pas été appelée");
    eq(repeat.intent, "repeat", `« ${L.repeat} » : toujours la redite`);
    eq(repeat.via, "command", `« ${L.repeat} » : commande`);
  } finally {
    useAppStore.setState({ radioExtras: savedExtras });
    spokenHistory.reset();
  }

  // Menu des stands : coéquipier au volant → refus dit, rien d'écrit.
  const savedWrites = useAppStore.getState().gameWrites;
  useAppStore.setState({ gameWrites: true });
  try {
    const order = lang === "fr" ? "mets des pneus neufs" : "fit new tyres";
    const r = await replayAsks(
      frames(3_000, (d) => {
        const me = d.standings.find((s) => s.is_player);
        if (me) me.control = 2;
      }),
      [ask(2_000, order)],
      lang,
      t,
    );
    eq(r[0].text, "live.pitCmdNotAtWheel", `« ${order} », coéquipier au volant : refus dit`);
    ok(!r[0].ipc.some((c) => /set_pit|pit_menu_set/.test(c)), `aucune écriture au menu (${r[0].ipc.join(", ")})`);
  } finally {
    useAppStore.setState({ gameWrites: savedWrites });
  }
}

export async function run(): Promise<void> {
  courtesy();
  periodic();
  whyNotTold();
  carPick();
  lapPrefReply();
  recall();
  gearbox();
  wheel();
  offRole();
  await bench("fr");
  await bench("en");
}
