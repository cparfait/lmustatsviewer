/**
 * Corrections de l'audit du 1er janvier 2027 (`docs/audits/AUDIT-2027-01-01.md`), un test par
 * défaut : fin de course, pénalités, pneus, ordres au stand, Coach IA, graphiques, overlays
 * et profil.
 */
import { readdirSync, readFileSync } from "node:fs";
import type { TFunction } from "i18next";
import { section, ok, eq, approx } from "../assert";
import { computeFuelToFinish } from "@/components/overlay/format";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData, LiveStanding, PitMenuItem, TelemetryLapInfo } from "@/lib/api";
import { lastSeason, seasonBounds } from "@/lib/career";
import { createDiagState, diagnoseCorner } from "@/lib/coach/diagnostics";
import { frameFromLive, NO_CAR_GAP_S } from "@/lib/coach/frame";
import { pitOrderAnswer } from "@/lib/engineer/answerPick";
import { answerIntent, type AnswerOpts } from "@/lib/engineer/answers";
import { repairFromList } from "@/lib/engineer/commandPick";
import { finalPlace, gridStart } from "@/lib/engineer/debriefRadio";
import { EndgameWatcher, expectedFinish } from "@/lib/engineer/endgame";
import type { WetNode } from "@/lib/engineer/forecast";
import { penaltyCause } from "@/lib/engineer/gameEvents";
import { gridSlot } from "@/lib/engineer/gridBrief";
import { answerGrammar } from "@/lib/engineer/pitOrderFlow";
import { parsePitOrder, type PitOrder } from "@/lib/engineer/pitRequest";
import { planPitRequest, type PitCtx } from "@/lib/engineer/pitVoice";
import { nextRival } from "@/lib/engineer/rivalEvents";
import { RivalPitWatcher } from "@/lib/engineer/rivalPits";
import { normalize, route } from "@/lib/engineer/router";
import { closestRival } from "@/lib/engineer/sectorDuel";
import { engineer } from "@/lib/engineer/state";
import { classNeighbourGaps } from "@/lib/engineer/takeoverBrief";
import { closestClassRival } from "@/lib/insights/duelZones";
import { gapBetween, sameLap, scopeClass, scopedPosition } from "@/lib/livePosition";
import { rivalView, standingsView } from "@/lib/overlayCalc";
import { deltaDist } from "@/lib/overlayExtras";
import { pitExitView } from "@/lib/overlayPit";
import { replaySession } from "@/lib/replay/askBench";
import { buildStatus, predictPitExit } from "@/lib/spotter";
import { nearestRival } from "@/lib/rival";
import { computeStrategy, finishVerdict, stopLapsToCover } from "@/lib/strategy";
import { penaltyReasonKey } from "@/lib/streamEvents";
import { brakingBefore } from "@/lib/telemetry/brakeZone";
import { detectCorners } from "@/lib/telemetry/corners";
import { bestCompleteLap } from "@/lib/telemetry/officialLaps";
import { refFromLapFrames, replayEngine } from "../replay";
import { DEFAULT_SYNTH, synthMeasurement, synthSession } from "../synth";
import { talks } from "./audit3112.suite";
import de from "@/i18n/de";
import en from "@/i18n/en";
import es from "@/i18n/es";
import fr from "@/i18n/fr";
import it from "@/i18n/it";
import nl from "@/i18n/nl";
import pl from "@/i18n/pl";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";
import ru from "@/i18n/ru";

type Texts = Record<string, Record<string, string & Record<string, string>>>;
const BUNDLES = { fr, en, es, de, it, pt, "pt-PT": ptPT, nl, pl, ru } as unknown as Record<string, Texts>;
const source = (path: string) => readFileSync(path, "utf8");
/** Traduction factice : la clé, puis ses valeurs. */
const echo = ((k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k)) as unknown as TFunction;
const OPTS: AnswerOpts = { pitLossSec: 60, fuelReserveLaps: 1 };

// ── Calculs ─────────────────────────────────────────────────────────────────

/** Course au temps de 30 min : leader à 100 m de la ligne, nous à 40 % du tour, même rythme ; `fuel` litres à 3 L par tour. */
function timedRace(o: { t: number; fuel: number; leaderDone?: boolean }): LiveData {
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  d.session = { ...d.session!, session: 10, game_phase: 5, max_laps: 0, end_et: 1800, session_time: o.t, track_length: 6000, race_stops: undefined };
  const me = d.standings.find((s) => s.is_player)!;
  const lead: LiveStanding = { ...structuredClone(me), is_player: false, driver: "Leader", position: 1, laps_behind_leader: 0, total_laps: 15, lap_dist: 5900, last_lap_time: 120, best_lap_time: 119, finish_status: o.leaderDone ? 1 : 0 };
  Object.assign(me, { position: 2, laps_behind_leader: 0, total_laps: 15, lap_dist: 2400, last_lap_time: 120, best_lap_time: 119, finish_status: 0 });
  d.standings = [lead, me];
  d.player = { ...d.player!, total_laps: 15, last_lap_time: 120, best_lap_time: 119, finish_status: 0 };
  d.telemetry = { ...d.telemetry!, fuel: o.fuel, fuel_consumption: 3, fuel_laps_remaining: o.fuel / 3 };
  return d;
}

function lastLapOfTimedRace(): void {
  section("audit 01/01 — dernier tour d'une course au temps (C-1)");
  const plan = (d: LiveData) => computeStrategy(d.session, d.player, d.telemetry, 0, d.standings)!;
  // Horloge écoulée, 60 % du tour à finir, 0,8 tour d'essence : on passe la ligne. Le calcul
  // ajoutait un tour entier, et l'ingénieur criait « box, carburant critique ».
  const over = plan(timedRace({ t: 1803, fuel: 2.4 }));
  approx(stopLapsToCover(over)!, 0.6, 1e-6, "temps écoulé : il ne reste que la fin du tour en cours");
  ok(finishVerdict(0.8, over.lapsToCover, 0, over.finishMarginLaps)?.kind !== "short", "… 0,8 tour d'essence suffit");
  // Trois secondes plus tôt, le leader passe la ligne avant la fin du temps : un tour de plus.
  approx(stopLapsToCover(plan(timedRace({ t: 1797, fuel: 2.4 })))!, 1.6, 1e-6, "temps pas encore écoulé : le tour de plus reste compté");
  approx(stopLapsToCover(plan(timedRace({ t: 1830, fuel: 2.4, leaderDone: true })))!, 0.6, 1e-6, "leader arrivé : la fin du tour en cours");
  // Aucun tour chronométré (coupes) : vraie course du 31/12, « à peu près 2 tours » d'essence
  // dit dans le dernier tour. Le temps écoulé, la place en piste suffit.
  const untimed = (o: Parameters<typeof timedRace>[0]) => {
    const d = timedRace(o);
    const none = { last_lap_time: -1, best_lap_time: -1 };
    d.standings = d.standings.map((s) => (s.is_player ? { ...s, ...none } : s));
    d.player = { ...d.player!, ...none };
    return d;
  };
  approx(stopLapsToCover(plan(untimed({ t: 1803, fuel: 2.4 })))!, 0.6, 1e-6, "sans chrono, temps écoulé : la fin du tour en cours");
  approx(stopLapsToCover(plan(untimed({ t: 1830, fuel: 2.4, leaderDone: true })))!, 0.6, 1e-6, "sans chrono, leader arrivé : pareil");
  eq(plan(untimed({ t: 1797, fuel: 2.4 })).lapsToCover, null, "sans chrono, temps pas écoulé : inconnu, comme avant");
}

// ── Ingénieur ───────────────────────────────────────────────────────────────

const LAP_S = 120;
const LAP_M = 6000;
/** Course au temps de 31 min, voitures à 3 s l'une de l'autre, 2 min au tour : tout le monde finit au tour 16. */
function raceFrame(t: number, o: { rangeLaps: number; classes?: string[]; mine?: number }): LiveData {
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  const base = d.standings.find((s) => s.is_player)!;
  const mine = o.mine ?? 1;
  const inClass: Record<string, number> = {};
  const done = (i: number) => Math.min(16, Math.max(0, t - i * 3) / LAP_S);
  d.standings = (o.classes ?? ["GT3", "GT3", "GT3"]).map((c, i) => {
    inClass[c] = (inClass[c] ?? 0) + 1;
    const lap = done(i) >= 1 ? LAP_S : 0;
    return {
      ...structuredClone(base), id: i, is_player: i === mine, driver: i === mine ? "Moi" : `Voiture ${i}`, vehicle_class: c, position: i + 1, class_position: inClass[c],
      laps_behind_leader: 0, time_behind_leader: i * 3, time_behind_next: i ? 3 : 0, total_laps: Math.floor(done(i)), lap_dist: (done(i) % 1) * LAP_M,
      last_lap_time: lap, best_lap_time: lap, in_pits: false, pit_state: 0, num_pitstops: 0, finish_status: done(i) >= 16 ? 1 : 0, control: i === mine ? 0 : 1,
    } as LiveStanding;
  });
  const me = d.standings[mine];
  d.session = { ...d.session!, session: 10, game_phase: 5, max_laps: 0, end_et: 1860, session_time: t, track_length: LAP_M, num_vehicles: d.standings.length };
  d.player = { ...d.player!, position: me.position, total_laps: me.total_laps, last_lap_time: me.last_lap_time, best_lap_time: me.best_lap_time, num_pitstops: 0, finish_status: me.finish_status };
  const fuel = Math.max(0.1, (o.rangeLaps - done(mine)) * 3);
  d.telemetry = { ...d.telemetry!, fuel, fuel_capacity: 100, fuel_consumption: 3, fuel_laps_remaining: fuel / 3, speed_kmh: 180 };
  d.extended = { ...d.extended!, virtual_energy: 0 };
  return d;
}
const replay = async (from: number, to: number, o: Parameters<typeof raceFrame>[1]) => {
  const frames = Array.from({ length: (to - from) * 2 }, (_, i) => from + i / 2).map((t) => ({ t: t * 1000, d: raceFrame(t, o) }));
  return (await replaySession(frames, [], "fr")).announcements;
};

async function finishMargin(): Promise<void> {
  section("audit 01/01 — la marge de fin ne demande jamais un arrêt (C-3)");
  // 3,6 tours à faire, 3,8 tours d'essence : on finit. La marge (0,5 tour) s'ajoute à ce qu'on
  // remet ; comptée comme de la distance, elle faisait dire « il te faut un arrêt ».
  const d = timedRace({ t: 1500, fuel: 3.8 * 3 });
  const plan = computeFuelToFinish(d.session, d.player, d.telemetry, 0, d.standings)!;
  approx(plan.toCover, 3.6, 1e-6, "distance à couvrir : la vraie");
  approx(plan.aimLaps, 4.1, 1e-6, "consommation à viser : marge comprise");
  ok(plan.fuelToAdd <= 0, "widget Carburant : rien à ajouter, comme « Sans arrêt »");
  eq(answerIntent("stops", d, echo, OPTS), "live.spNoStopNeeded", "« combien d'arrêts ? » : aucun");
  const low = timedRace({ t: 1500, fuel: 3 * 3 });
  approx(computeFuelToFinish(low.session, low.player, low.telemetry, 0, low.standings)!.fuelToAdd, 1.1 * 3, 1e-6, "il manque vraiment de l'essence : marge comprise dans ce qu'on remet");
  // La course entière dans la vraie boucle d'annonces : 16 tours à faire, 16,2 tours d'essence.
  const said = (await replay(1500, 1926, { rangeLaps: 16.2 })).filter((a) => /^fuel:|^pit:/.test(a.key));
  eq(said.map((a) => a.key), [], "fin de course avec de quoi finir : ni « plus que 2 tours », ni « box »");
  ok((await replay(1500, 1926, { rangeLaps: 15.5 })).some((a) => /^fuel:|^pit:/.test(a.key)), "… il manque un demi-tour : l'ingénieur le dit");
}

function energyFirst(): void {
  section("audit 01/01 — l'énergie virtuelle plus courte que l'essence décide (Q-3)");
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  engineer.energy.reset();
  d.expected_energy_per_lap = 0.05; // 62 % à bord : 12,4 tours ; essence : 14,7 tours
  const ask = (q: string) => answerIntent("fuel", d, echo, { ...OPTS, norm: normalize(q, "fr"), lang: "fr" });
  eq(ask("on a assez pour 13 tours"), 'live.spEnergyHorizonShort {"laps":13,"need":65,"short":3}', "13 tours : il manque de l'énergie");
  eq(ask("on a assez pour 10 tours"), 'live.spEnergyHorizonOk {"laps":10,"count":2}', "10 tours : ça passe");
  const status = buildStatus(d, echo);
  ok(status.includes('live.spEnergyRange {"n":12}') && !status.includes("live.spFuel "), "point complet : 12 tours d'énergie, pas 14 d'essence");
  d.telemetry!.fuel = 20;
  d.telemetry!.fuel_laps_remaining = 20 / 2.9;
  ok(ask("on a assez pour 10 tours").startsWith("live.spFuelHorizonShort"), "essence plus courte : c'est elle");
  ok(buildStatus(d, echo).includes('live.spFuel {"n":6}'), "… au point complet aussi");
}

function extraLaps(): void {
  section("« un ou deux tours de plus » : chiffré à la voix, dix langues (D-136)");
  const d = timedRace({ t: 300, fuel: 30 * 3 });
  d.player!.total_laps = 3;
  const say = (x: LiveData) => answerIntent("extendStint", x, echo, { ...OPTS, lang: "fr" });
  const long = structuredClone(d) as LiveData;
  long.session!.end_et = 9000;
  long.telemetry!.fuel = 75;
  long.telemetry!.fuel_laps_remaining = 25;
  ok(/^live\.spStintFuel .*\. live\.spStintMoreFuel1 \{"a":"2\.\d+","pa":\d\}\. live\.spStintMoreFuel2 \{"b":"2\.\d+","pb":\d\}$/.test(say(long)), `essence : les deux cibles — ${say(long)}`);
  const few = structuredClone(long) as LiveData;
  few.telemetry!.fuel = 12;
  few.telemetry!.fuel_laps_remaining = 4;
  ok(/spStintMoreTooMuch \{"pct":\d+\}$/.test(say(few)), `quatre tours à bord : trop — ${say(few)}`);
  const ve = structuredClone(long) as LiveData;
  engineer.energy.reset();
  ve.extended!.virtual_energy = 0.9;
  ve.expected_energy_per_lap = 0.05;
  ok(/^live\.spStintEnergy .*\. live\.spStintMoreEnergy1 .*"now":"5"/.test(say(ve)), `énergie : en pour cent par tour — ${say(ve)}`);
  // Compris dans chaque langue, et chaque texte ne cite que les valeurs fournies.
  const asks: [string, string][] = [
    ["fr", "deux tours de plus"], ["fr", "quelle conso pour deux tours de plus"], ["fr", "on peut allonger de deux tours"], ["en", "can I do two more laps"], ["en", "can we extend by two laps"],
    ["es", "dos vueltas más"], ["de", "zwei Runden mehr"], ["de", "kann ich zwei Runden länger fahren"], ["it", "posso fare due giri in più"], ["pt", "posso fazer mais duas voltas"],
    ["nl", "twee rondes extra"], ["pl", "czy mogę zrobić dwa okrążenia więcej"], ["ru", "могу проехать ещё два круга"],
  ];
  for (const [l, q] of asks) eq(route(q, l).intent, "extendStint", `${l} « ${q} »`);
  const vars: Record<string, string[]> = { Fuel1: ["a", "pa"], Fuel2: ["b", "pb"], Energy1: ["a", "now"], Energy2: ["b"], TooMuch: ["pct"] };
  for (const [l, b] of Object.entries(BUNDLES))
    for (const [k, want] of Object.entries(vars)) {
      const variants = String(b.live[`spStintMore${k}`] ?? "").split(" | ");
      eq(variants.map((v) => [...v.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()), [want, want, want], `${l}.spStintMore${k} : trois tournures, toutes les valeurs`);
    }
}

function nothingToAdd(): void {
  section("audit 01/01 — « rien à ajouter » ne veut pas dire « tu finis » (Q-4)");
  const fuelMenu = [{ name: "FUEL:", current: 0, options: Array.from({ length: 76 }, (_, i) => `+${i}l/${Math.round(i / 3)} laps`) }] as unknown as PitMenuItem[];
  const energyMenu = [{ name: "VIRTUAL ENERGY:", current: 0, options: Array.from({ length: 101 }, (_, i) => `${i}% ${Math.round(i / 5)} laps`) }] as unknown as PitMenuItem[];
  // 42 L à bord, 14 tours ; `lapsLeft` compte la marge de fin.
  const ctx: PitCtx = { fuelNow: 42, fuelAtBox: 42, fuelPerLap: 3, capacityL: 75, reserveLaps: 1, finishMarginLaps: 0.5, lapsLeft: 20.5, fuelNeedL: 0, energyNow: 0.7, energyPerLap: 0.05 };
  const notes = (fuel: PitOrder["fuel"], lapsLeft: number, menu = fuelMenu) => planPitRequest({ fuel }, menu, { ...ctx, lapsLeft }, echo).notes.map((n) => `${n.key}${n.vars ? ` ${JSON.stringify(n.vars)}` : ""}`);
  const laps5: PitOrder["fuel"] = { kind: "laps", value: 5 };
  eq(notes(laps5, 20.5), ['live.pitReqShort {"n":14,"m":6}'], "5 tours demandés, 14 à bord, 20 à faire : il en manque 6");
  eq(notes(laps5, 12.5), ["live.pitReqNothingToAdd"], "… 12 à faire : de quoi finir");
  eq(notes({ kind: "end" }, 12.5), ["live.pitReqNothingToAdd"], "« jusqu'au bout » : inchangé");
  eq(notes({ kind: "litres", value: 12 }, 18.5), ["live.pitReqTight"], "18 tours pour 18 à faire : juste, sans arrêt de plus");
  eq(notes({ kind: "litres", value: 12 }, 20.5), ['live.pitReqShort {"n":18,"m":2}'], "… 20 à faire : un vrai manque");
  eq(notes({ kind: "pct", value: 40 }, 12.5, energyMenu), ["live.pitReqFinish"], "viser 40 % avec 70 % à bord n'enlève rien : 14 tours");
}

/** « Il pleut jusqu'à la fin ? » était lu « essence jusqu'à la fin » ; « la pluie va durer ? », « pneus pluie ». */
const RAIN_LASTS: Record<string, string[]> = {
  fr: ["la pluie va durer ?", "il pleut jusqu'à la fin ?", "la pluie s'arrête avant la fin ?", "est-ce qu'il va pleuvoir jusqu'à l'arrivée ?", "la pluie dure combien de temps ?"],
  en: ["will the rain last?", "is it raining until the end?", "when will the rain stop?", "how long will the rain last?"],
  es: ["¿va a durar la lluvia?", "¿llueve hasta el final?", "¿cuándo para la lluvia?"],
  de: ["hält der Regen an?", "regnet es bis zum Ende?", "wann hört der Regen auf?"],
  it: ["la pioggia dura?", "piove fino alla fine?", "quando smette di piovere?"],
  pt: ["a chuva vai durar?", "vai chover até o fim?", "quando para a chuva?"],
  nl: ["blijft het regenen?", "regent het tot het einde?"],
  pl: ["czy deszcz się utrzyma?", "pada do końca?"],
  ru: ["дождь надолго?", "дождь будет до конца гонки?"],
};
/** Ordres et questions voisins : leur sens ne change pas. */
const RAIN_KEEP: [lang: string, said: string, intent: string | null][] = [
  ["fr", "pluie jusqu'à la fin", "pitOrder"],
  ["fr", "mets les pluie, il pleut jusqu'à la fin", "pitWet"],
  ["fr", "essence jusqu'à la fin", "pitOrder"],
  ["fr", "il pleut ?", "weather"],
  ["fr", "préviens-moi quand la pluie s'arrête", "watch"],
  ["en", "wets to the end", "pitOrder"],
  ["es", "para la lluvia", "pitOrder"],
  ["de", "regenreifen", "pitOrder"],
  ["it", "gomme da pioggia", "pitOrder"],
  ["pt", "para a chuva", "pitOrder"],
];

function rainToTheEnd(): void {
  section("audit 01/01 — pluie annoncée jusqu'au bout (Q-5)");
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  const before = { forecast: engineer.forecast, valid: engineer.forecastValid };
  const ask = (...chance: number[]) => {
    const nodes: WetNode[] = chance.map((c) => ({ Humidity: 60, RainChance: c, Sky: c ? 8 : 2, Temperature: 22 }));
    engineer.forecast = { data: { Race: nodes }, file: "essai" };
    engineer.forecastValid = true;
    return answerIntent("forecast", d, echo, OPTS).split(" ")[0];
  };
  eq(ask(80, 80, 80, 80, 80), "live.spForecastRainToEnd", "il pleut et rien ne l'arrête : pas « rien d'annoncé »");
  eq(ask(80, 80, 0, 0, 0), "live.spForecastRainEnd", "fin connue : elle est dite");
  eq(ask(0, 0, 0, 80, 80), "live.spForecastRain", "pluie à venir : inchangé");
  eq(ask(0, 0, 0, 0, 0), "live.spForecastDry", "rien d'annoncé : inchangé");
  for (const [lang, asked] of Object.entries(RAIN_LASTS)) for (const q of asked) eq(route(q, lang).intent, "forecast", `${lang} « ${q} » : la prévision, pas un ordre au stand`);
  for (const [lang, said, intent] of RAIN_KEEP) eq(route(said, lang).intent, intent, `${lang} « ${said} » : inchangé`);
  engineer.forecast = before.forecast;
  engineer.forecastValid = before.valid;
}

/** « Les pneus vont durer jusqu'à la fin ? » était lu « essence jusqu'à la fin », et « les mediums vont tenir ? » « mets des mediums ». */
const LASTING_ASKS: Record<string, string[]> = {
  fr: ["les pneus vont durer jusqu'à la fin ?", "l'essence va tenir jusqu'à la fin ?", "les mediums vont tenir ?", "mes pneus avant gauche vont tenir ?", "est-ce que les freins vont encore tenir jusqu'à la fin ?"],
  es: ["¿los neumáticos van a durar hasta el final?", "¿la gasolina dura hasta el final?", "¿duran los frenos hasta el final?"],
  de: ["reichen die Reifen bis zum Ende?", "hält der Sprit bis zum Ende?", "wird der Sprit bis zum Ende reichen?", "gehen die Bremsen bis ins Ziel?"],
  it: ["la benzina dura fino alla fine?", "le gomme bastano fino alla fine?", "tengono i freni fino alla fine?"],
  pt: ["os pneus vão durar até o fim?", "o combustível vai durar até o fim?", "os médios duram até o fim?"],
};
/** La même tournure à côté d'un vrai ordre, et des ordres qui lui ressemblent. */
const LASTING_ORDERS: [lang: string, said: string, order: PitOrder][] = [
  ["fr", "les mediums vont tenir, 30 litres", { fuel: { kind: "litres", value: 30 } }],
  ["fr", "les pneus vont tenir jusqu'à la fin, juste de l'essence", { fuel: { kind: "end" } }],
  ["fr", "l'essence va suffire, change les pneus", { tyres: { kind: "change", axle: "all" } }],
  ["fr", "essence pour tenir jusqu'à la fin", { fuel: { kind: "end" } }],
  ["fr", "pneus durs jusqu'à la fin", { tyres: { kind: "change", axle: "all", compound: "hard" } }],
  ["it", "tieni le gomme, tengono fino alla fine", { tyres: { kind: "keep", axle: "all" } }],
  ["it", "gomma dura fino alla fine", { tyres: { kind: "change", axle: "all", compound: "hard" } }],
  ["de", "die Reifen halten, Sprit bis zum Ende", { fuel: { kind: "end" } }],
];

function lastingQuestions(): void {
  section("audit 01/01 — « les pneus vont durer jusqu'à la fin ? » n'est pas un ordre (suite de Q-5)");
  for (const [lang, asked] of Object.entries(LASTING_ASKS))
    for (const q of asked) {
      eq(parsePitOrder(normalize(q, lang), lang), null, `${lang} « ${q} » : aucun ordre`);
      ok(!/^pit/.test(route(q, lang).intent ?? ""), `${lang} « ${q} » : rien à relire`);
    }
  for (const [lang, said, order] of LASTING_ORDERS) eq(parsePitOrder(normalize(said, lang), lang), order, `${lang} « ${said} »`);
}

/** Les « non » des listes de réponses ; tout le reste y est un « oui ». */
const REFUSALS: Record<string, string[]> = {
  fr: ["non", "non non", "négatif", "annule", "laisse tomber"],
  en: ["no", "nope", "negative", "cancel"],
  es: ["no", "negativo", "cancela"],
  de: ["nein", "abbrechen", "negativ"],
  it: ["no", "negativo", "annulla"],
  pt: ["não", "negativo", "cancela"],
  ru: ["нет", "не надо", "нет нет", "отрицательно", "отмена", "отмени", "отставить", "забудь"],
  pl: ["nie", "nie nie", "negatywnie", "anuluj", "odwołaj", "zostaw"],
  nl: ["nee", "nee nee", "neen", "negatief", "annuleer", "laat maar", "toch niet"],
};

async function spokenReplies(): Promise<void> {
  section("audit 01/01 — « oui, ok » valide, « annule » juste après reprend l'ordre (Q-1, Q-2)");
  for (const [lang, no] of Object.entries(REFUSALS)) {
    const grammar = answerGrammar(lang);
    eq(no.filter((w) => !grammar.includes(w)), [], `${lang} : refus présents dans la liste`);
    const yes = grammar.filter((w) => !no.includes(w));
    const missed = (words: string[], want: "yes" | "no") =>
      words.flatMap((a) => ["", ...words].map((b) => (b ? `${a}, ${b}` : a))).filter((q) => pitOrderAnswer(normalize(q, lang), lang) !== want);
    eq(missed(yes, "yes"), [], `${lang} : chaque oui, et deux oui de suite`);
    eq(missed(no, "no"), [], `${lang} : chaque non, et deux non de suite`);
  }
  for (const q of ["oui mais rajoute 10 litres", "non mets les pneus", "ok et la pluie"]) eq(pitOrderAnswer(normalize(q, "fr"), "fr"), null, `« ${q} » : plus qu'une réponse`);
  // Ce que citent les nouveautés doit être compris tel quel.
  const notes = source("src/lib/changelog.ts");
  for (const [lang, yes, no] of [
    ["en", "yes, ok", "cancel"], ["fr", "oui, ok", "annule"], ["es", "sí, vale", "cancela"], ["de", "ja, ok", "abbrechen"], ["it", "sì, ok", "annulla"], ["pt", "sim, ok", "cancela"],
  ] as const) {
    ok(notes.includes(yes) && notes.includes(no), `${lang} « ${yes} », « ${no} » : cités dans les nouveautés`);
    // « La pluie va durer ? » y est citée aussi ; `rainToTheEnd` vérifie qu'elle est comprise.
    ok(notes.toLowerCase().includes(RAIN_LASTS[lang][0].toLowerCase()), `${lang} « ${RAIN_LASTS[lang][0]} » : citée dans les nouveautés`);
    eq([pitOrderAnswer(normalize(yes, lang), lang), pitOrderAnswer(normalize(no, lang), lang)], ["yes", "no"], `${lang} « ${yes} », « ${no} » : compris`);
  }
  await talks([
    ["fr", ["mets 30 litres", "oui, ok"], ["FUEL:30"], "deux oui : écrit"],
    ["de", ["30 Liter tanken", "ja, ja"], ["FUEL:30"], "deux oui : écrit"],
    ["pl", ["zatankuj 30 litrów", "no, dobra"], ["FUEL:30"], "« no » est un oui en polonais"],
    ["fr", ["mets 30 litres", "oui", "annule", "oui"], ["FUEL:30", "FUEL:0"], "annulé après coup : relu, puis remis"],
    ["en", ["put 30 litres", "yes", "cancel", "yes"], ["FUEL:30", "FUEL:0"], "annulé après coup : relu, puis remis"],
    ["fr", ["mets 30 litres", "oui", "annule", "non"], ["FUEL:30"], "… et gardé si le pilote se ravise"],
    ["fr", ["mets 30 litres", "la pluie va durer ?", "oui"], ["FUEL:30"], "question posée entre-temps : l'ordre relu reste celui des 30 litres"],
    ["fr", ["mets 30 litres", "les pneus vont durer jusqu'à la fin ?", "oui"], ["FUEL:30"], "… pareil pour une question sur les pneus"],
  ]);
}

function repairWords(): void {
  section("audit 01/01 — « répare tout » lu dans une phrase qui parle d'autre chose (Q-17)");
  eq(repairFromList("elle est partout", "répare tout", "fr"), "pitRepairAll", "trois mots mal entendus : réparation");
  eq(repairFromList("elle est partout cette poussière sur la piste", "répare tout", "fr"), null, "une vraie phrase : pas un ordre");
}

/**
 * Trois GT3 à 3 s l'une de l'autre, au 10e tour ; l'Hypercar de tête vient de passer les deux
 * dernières et roule juste derrière la première. `mine` : rang du joueur parmi les GT3 (1 à 3).
 */
function leaderBetweenCars(mine: number): LiveData {
  const d = raceFrame(600, { rangeLaps: 20, classes: ["Hyper", "GT3", "GT3", "GT3"], mine });
  // Retards « sans les tours » pour les deux voitures passées : le jeu ne dit pas s'il les compte.
  const at = [[11, 2930, 0, 0], [10, 3000, 0, 118], [10, 2850, 1, 1.6], [10, 2700, 1, 4.6]];
  d.standings.forEach((s, i) => Object.assign(s, { total_laps: at[i][0], lap_dist: at[i][1], laps_behind_leader: at[i][2], time_behind_leader: at[i][3], time_behind_next: [0, 118, 3, 3][i] }));
  return d;
}

function leaderBetween(): void {
  section("audit 01/01 — le leader général roule entre deux voitures d'une classe (C-2)");
  const first = leaderBetweenCars(1);
  const [, a, b, c] = first.standings;
  ok(sameLap(a, b) && sameLap(b, a), "3 s d'écart en piste : même tour, malgré le compte du jeu");
  eq([gapBetween(a, b, first.standings), gapBetween(a, c, first.standings)], [3, 6], "écart : de place en place");
  for (const s of first.standings) s.time_behind_next = 0;
  eq(gapBetween(a, c, first.standings), null, "écart inconnu : rien d'inventé");
  approx(gapBetween(a, c, first.standings, LAP_M)!, 6, 1e-9, "… sauf d'après la distance, piste connue");
  const on = (o: Partial<LiveStanding>): LiveStanding => ({ ...a, ...o });
  ok(!sameLap(a, on({ position: 9, total_laps: 9, lap_dist: 2990, laps_behind_leader: 2 })), "un tour et 10 m : pas le même tour");
  ok(!sameLap(on({ total_laps: 11 }), on({ position: 9, lap_dist: 2900, laps_behind_leader: 1 })), "un tour et 100 m, compteurs voisins : non plus");
  ok(sameLap(on({ total_laps: 11, lap_dist: 20 }), on({ position: 9, lap_dist: 5900, laps_behind_leader: 1 })), "de part et d'autre de la ligne : même tour");

  const d = leaderBetweenCars(1);
  eq(predictPitExit(d, 30)?.newPos, 3, "sortie des stands : tu ressors 3e, pas premier");
  eq(pitExitView(d, 30)?.passing.size, 2, "… deux voitures marquées dans l'overlay");
  eq(scopedPosition(d.standings, true)?.gapBehind, 3, "ingénieur : voiture de derrière à 3 s");
  eq(rivalView(d.standings).gapBehind, 3, "overlay Rival : 3 s");
  eq(nearestRival(d, 5)?.gap, 3, "rival le plus proche : à 3 s");
  const doubled = { ...d, standings: [a, on({ is_player: false, position: a.position + 1, total_laps: 9, lap_dist: 2990, laps_behind_leader: 2, time_behind_next: 0.4 })] };
  eq(nearestRival(doubled, 5), null, "… jamais une voiture à un tour, même à 0,4 s");
  eq(standingsView(d.standings, { max: 5, classOnly: true, classNumbers: true }).lines.map((l) => l.leaderGap?.v ?? 0), [0, 3, 6], "overlay Classement : des secondes, pas « +1L »");
  const close = leaderBetweenCars(1);
  close.standings[2].time_behind_next = 1.5;
  eq(closestClassRival(close.standings)?.ahead, false, "duel par zones : la voiture de derrière, à 1,5 s");
  ok(answerIntent("behind", d, echo, OPTS).includes("3.0"), "« qui est derrière ? » : à 3 secondes");
  const watcher = new RivalPitWatcher();
  watcher.push(d, 30);
  d.standings[2].in_pits = true;
  eq(watcher.push(d, 30).map((e) => [e.side, e.gap]), [["behind", 3]], "il rentre aux stands : annoncé");

  const mid = leaderBetweenCars(2);
  const me = mid.standings[2];
  eq(nextRival(mid.standings, me)?.gap, 3, "la suivante à portée : 3 s");
  eq(classNeighbourGaps(mid.standings, me), { ahead: 3, behind: 3 }, "reprise du volant : les deux voisins");
  eq(closestRival(d.standings, d.standings[1])?.id, d.standings[2].id, "duel de secteurs : la voiture de derrière");
  ok(!answerIntent("canOvertake", mid, echo, OPTS).startsWith("live.spPassLapAhead"), "« je peux le passer ? » : il n'a pas un tour d'avance");
  mid.standings[1].last_lap_time = mid.standings[1].best_lap_time = LAP_S + 2;
  eq(new EndgameWatcher().update(mid.standings, 2, LAP_M)[0]?.kind, "attack", "deux tours à faire, 2 s plus vite : attaque");

  // La règle n'est écrite qu'à un endroit : recopiée ailleurs, elle y serait corrigée sans l'autre.
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).map((f) => f.replace(/\\/g, "/"));
  const copies = files.filter((f) => /\.tsx?$/.test(f) && !f.includes("testkit/") && f !== "lib/livePosition.ts" && /laps_behind_leader\s*[!=]==|[!=]==\s*[\w.?]+laps_behind_leader/.test(source(`src/${f}`)));
  eq(copies, [], "aucune autre comparaison de tours de retard dans le code");
}

async function aloneInClass(): Promise<void> {
  section("audit 01/01 — seul de sa classe : la place du général (V-2)");
  const classes = ["LMP2", "LMP2", "LMP2", "GT3"];
  const d = raceFrame(600, { rangeLaps: 20, classes, mine: 3 });
  eq([scopeClass(d.standings), scopeClass(d.standings, false)], [null, null], "pas de classement de classe");
  const rival = raceFrame(600, { rangeLaps: 20, classes: [...classes, "GT3"], mine: 3 });
  eq([scopeClass(rival.standings), scopeClass(rival.standings, false)], ["GT3", null], "un adversaire : la classe revient, sauf réglage coupé");
  eq(gridSlot(d.standings), { p: 4, c: null }, "grille : pas de « premier de ta classe »");
  const second = raceFrame(600, { rangeLaps: 20, classes: ["LMP2", "GT3", "LMP2", "LMP2"], mine: 1 });
  eq(pitExitView(second, 30)?.passing.size, 2, "sortie des stands : les deux voitures qui suivent passeraient");
  eq(finalPlace(d.standings, gridStart(d.standings)), { classPos: 4, classCount: 4, startClassPos: 4, overall: true }, "bilan : 4e sur 4 au général");
  eq(finalPlace(d.standings, { classPos: 1, overall: 4, classCount: 2 }).classPos, 1, "adversaire parti avant la fin : la victoire de classe reste");
  eq(answerIntent("finishPosition", d, echo, OPTS).split(" ")[0].endsWith("All"), true, "« je finis combien ? » : au général");
  eq(expectedFinish(d.standings, LAP_M, { remainingS: 1260, lapsLeft: null })?.of, 4, "… sur toutes les voitures");
  const end = (await replay(1700, 1935, { rangeLaps: 20, classes, mine: 3 })).filter((a) => a.key === "race:debrief").map((a) => a.text);
  eq(end.length, 1, "un bilan au damier");
  ok(/P4 sur 4/.test(end[0] ?? "") && !/victoire|podium|P1|classe/i.test(end[0] ?? ""), `… « P4 sur 4 », sans victoire : ${end[0]}`);
}

function penaltyReasons(): void {
  section("audit 01/01 — une pénalité de départ n'est pas une vitesse dans les stands (V-1)");
  const same: [string, string, string][] = [
    ["Speeding", "startSpeed", "startSpeeding"],
    ["Speeding In Pitlane", "speeding", "pitSpeeding"],
    ["Jumped the start", "jumpStart", "falseStart"],
  ];
  for (const [said, screen, voice] of same) {
    eq(penaltyReasonKey(said), screen as never, `« ${said} » : motif écrit`);
    eq(penaltyCause(said), voice as never, `« ${said} » : motif dit`);
  }
  eq(penaltyReasonKey("超出能量使用限制。"), "energy", "motif chinois, point compris");
  // Chaque motif connu a son texte à l'écran et sa phrase, dans les dix langues.
  const reasons = ["speeding", "startSpeed", "trackLimits", "redLight", "erratic", "outOfPosition", "tooSlow", "jumpStart", "illegalPass", "energy"];
  const causes = ["pitSpeeding", "startSpeeding", "cutTrack", "exitRed", "erratic", "outOfPosition", "tooSlow", "falseStart", "illegalPass", "virtualEnergy"];
  for (const [lang, b] of Object.entries(BUNDLES)) {
    eq(reasons.filter((r) => !b.sessionDetail[`penReason_${r}`]), [], `${lang} : tous les motifs écrits`);
    eq(causes.filter((c) => !(b.live.penCause as Record<string, string>)[c]), [], `${lang} : tous les motifs dits`);
    ok(b.sessionDetail.penReason_startSpeed !== b.sessionDetail.penReason_speeding, `${lang} : deux textes différents`);
  }
}

function tyresLeft(): void {
  section("audit 01/01 — « pneus » donne la gomme qui reste, pas une usure (Q-12)");
  const worn = /usure|worn by|wear (?:is|at)|desgaste|verschlei|usura(?!t)|slijtage|zużyci|износ/i;
  for (const [lang, b] of Object.entries(BUNDLES))
    for (const k of ["spTyres", "spTyresWear"]) {
      const variants = b.live[k].split("|");
      ok(variants.length >= 2, `${lang} ${k} : plusieurs tournures`);
      eq(variants.filter((v) => worn.test(v) || !v.includes("{{wear}}")), [], `${lang} ${k} : gomme restante`);
    }
}

// ── Coach et télémétrie ─────────────────────────────────────────────────────

function carAhead(): void {
  section("audit 01/01 — le coach voit la voiture de devant (K-2)");
  const gaps = (ahead: number, behind: number) => {
    const d = structuredClone(sampleLiveData(0)) as LiveData;
    d.extended = { ...d.extended!, gap_ahead: ahead, gap_behind: behind };
    const f = frameFromLive(d)!;
    return [f.gapAhead, f.gapBehind];
  };
  eq(gaps(-0.8, 1.2), [0.8, 1.2], "le jeu donne −0,8 s devant : voiture à 0,8 s");
  eq(gaps(0, 0), [NO_CAR_GAP_S, NO_CAR_GAP_S], "zéro : personne, piste libre");
  const rust = source("src-tauri/src/commands/live.rs");
  ok(/gap_ahead: lmu_elec[^\n]*sane_gap\(e\.gap_ahead\.abs\(\)\)/.test(rust), "le signe est retiré à la lecture du jeu");
  ok(!/ext\.gap_(?:ahead|behind)/.test(source("src/routes/Live.tsx")), "page Live : la voiture la plus proche en piste n'est pas la place au classement");
}

function brakingPoint(): void {
  section("audit 01/01 — un tour comparé à lui-même ne donne aucun conseil (K-1)");
  // Chaque freinage en deux appuis : frein, 50 m sans pédale, frein. L'un des tours était lu au
  // second appui, l'autre au premier : « freine 120 mètres plus tard » à tort.
  const frames = synthSession(6).map((f) => {
    const c = DEFAULT_SYNTH.corners.find((x) => f.dist >= x.dist - 90 && f.dist <= x.dist - 40);
    return c ? { ...f, brake: 0, throttle: 0 } : f;
  });
  const ref = refFromLapFrames(frames)!;
  const passes = replayEngine(frames, ref).measurements.filter((m) => !m.tainted);
  ok(passes.length >= 9, "tous les virages mesurés");
  eq(passes.filter((m) => Math.abs(m.brakeDist - m.refBrakeDist) > 8).map((m) => [m.n, Math.round(m.brakeDist - m.refBrakeDist)]), [], "même point de freinage");
  eq(passes.filter((m) => Math.abs(m.vexit - m.refVexit) > 5 || Math.abs(m.vmin - m.refVmin) > 5 || Math.abs(m.fullThrottleDist - m.refFullThrottleDist) > 12).map((m) => m.n), [], "même vitesse mini, même sortie, même reprise des gaz");
  // Référence enregistrée par une ancienne version (début du dernier appui) : relue, pas crue.
  const old = { ...ref, corners: ref.corners.map((c) => ({ ...c, brake_dist: c.apex_dist - 40 })) };
  eq(replayEngine(frames, old).measurements.filter((m) => !m.tainted && Math.abs(m.brakeDist - m.refBrakeDist) > 8).length, 0, "ancienne référence : son freinage est relu sur ses courbes");
  const diag = createDiagState();
  const said = passes.map((m) => diagnoseCorner(m, diag, { level: "fast", calibrationLaps: 9, refMode: "fresh" })).filter((r) => r.kind === "diagnostic");
  eq(said, [], "aucun conseil");

  // La définition commune : carte de la Télémétrie, virages détectés, coach.
  const dist = Array.from({ length: 101 }, (_, i) => i * 10);
  const lap = (speed: (x: number) => number, brake: (x: number) => boolean) => ({ dist, speed: dist.map(speed), brake: dist.map((x) => (brake(x) ? 60 : 0)) });
  const slowing = (x: number) => 250 - Math.max(0, x - 300) * 0.3;
  eq(dist[brakingBefore(lap(slowing, (x) => (x >= 300 && x < 360) || (x >= 480 && x <= 600)), 0, 60)], 300, "120 m sans frein, vitesse qui baisse : un seul freinage");
  eq(dist[brakingBefore(lap((x) => (x < 400 ? slowing(x) : x < 450 ? 260 : 260 - (x - 450)), (x) => (x >= 300 && x < 360) || (x >= 450 && x <= 600)), 0, 60)], 450, "vitesse reprise entre les deux : c'est le second freinage");
  eq(dist[brakingBefore(lap((x) => (x < 500 ? slowing(x) : x < 580 ? 200 : 198), (x) => (x >= 300 && x < 480) || x === 590), 0, 60)], 300, "pédale effleurée à l'apex : pas un freinage");
  eq(brakingBefore(lap(slowing, () => false), 0, 60), -1, "aucun appui : aucun freinage");
  const two = synthSession(1).map((f) => (f.dist >= 310 && f.dist <= 360 ? { ...f, brake: 0 } : f));
  approx(detectCorners(two.map((f) => f.speed), two.map((f) => f.brake), two.map((f) => f.dist))[0].brakeDist, 240, 12, "virages détectés : début du premier appui");

  // Écart invraisemblable, ou référence qui ne freine pas : rien plutôt qu'un chiffre faux.
  const judge = (over: Parameters<typeof synthMeasurement>[0]) => {
    const st = createDiagState();
    let out = "";
    for (let k = 1; k <= 4; k++) {
      const r = diagnoseCorner(synthMeasurement({ lapNum: k, dtVsRef: 0.3, ...over }), st, { level: "intermediate", calibrationLaps: 9, refMode: "fresh" });
      if (r.kind === "diagnostic") out = r.diag.code;
    }
    return out;
  };
  eq(judge({ brakeDist: 270 }), "brake-timing", "30 m trop tôt : conseil donné");
  ok(judge({ brakeDist: 220 }) !== "brake-timing", "80 m d'écart : pas de conseil de freinage");
  ok(judge({ brakeDist: 270, refNoBrake: true }) !== "brake-timing", "la référence passe sans freiner : pas de conseil de freinage");
}

function bestLap(): void {
  section("audit 01/01 — le meilleur tour est un tour entier (T-3, K-8)");
  const lap = (l: number, duration: number, game: number | null = null) =>
    ({ lap: l, start_time: 0, end_time: duration, duration, game_time: game, valid: game != null ? true : null, s1: null, s2: null, s3: null }) as TelemetryLapInfo;
  // Sortie des stands (un bout de tour), deux vrais tours, puis un tour coupé à la fin.
  eq(bestCompleteLap([lap(1, 23.4), lap(2, 125.1), lap(3, 124.2), lap(4, 61)])?.lap, 3, "un bout de tour n'est jamais le meilleur");
  eq(bestCompleteLap([lap(1, 98), lap(2, 125.1, 125.1), lap(3, 124.2, 124.2), lap(4, 61)])?.lap, 3, "chronos officiels : le plus rapide d'entre eux");
  eq(bestCompleteLap([lap(1, 23.4), lap(2, 61)]), null, "aucun tour entier : aucun meilleur tour");
  for (const f of ["src/routes/TelemetryView.tsx", "src/lib/ai/context/telemetry-context.ts", "src/lib/ai/context/session-telemetry.ts", "src/components/AICoachPanel.tsx"])
    ok(source(f).includes("bestCompleteLap("), `${f} : la règle commune`);
}

// ── Graphiques et affichage ─────────────────────────────────────────────────

function charts(): void {
  section("audit 01/01 — lignes du graphique des secteurs, delta par virage (T-14, T-15)");
  // recharts ne lit pas le contenu d'un fragment : les lignes n'étaient jamais tracées.
  const records = source("src/routes/Records.tsx");
  const chart = /<LineChart[\s\S]*?<\/LineChart>/.exec(records)?.[0] ?? "";
  ok(chart.includes("SECTOR_LINES"), "secteurs : le graphique est trouvé");
  ok(!/<>|<Fragment|<React\.Fragment/.test(chart), "secteurs : aucun fragment dans le graphique");
  eq(deltaDist({ lap_dist: 1000, lap_dist_est: 1007 }), 1007, "position estimée, au même rythme que le chrono");
  eq(deltaDist({ lap_dist: 1000, lap_dist_est: 0 }), 1000, "pas d'estimation : la position mesurée");
  for (const f of ["DeltaWidget.tsx", "useLiveDelta.ts"]) ok(source(`src/components/overlay/widgets/${f}`).includes("deltaDist("), `${f} : lit la position estimée`);
}

function pages(): void {
  section("audit 01/01 — volet des overlays et saison du profil (U-1, S-1)");
  // Le haut du volet passait sous la barre de titre : son bouton de fermeture était masqué.
  const drawer = source("src/routes/Overlays.tsx").split("\n").filter((l) => l.includes("justify-end") && l.includes("overlayClassName"));
  ok(drawer.length === 0 || drawer.every((l) => l.includes("pt-8")), "volet des overlays : sous la barre de titre");
  ok(source("src/routes/Overlays.tsx").includes("p-0 pt-8 [:fullscreen_&]:pt-0"), "… et collé en haut en plein écran");
  const at = (iso: string) => ({ timestamp: new Date(iso).getTime() / 1000 });
  const newYear = new Date(2027, 0, 1, 9, 0);
  eq(lastSeason([at("2026-12-31T18:00:00"), at("2025-05-01T10:00:00")], newYear), 2026, "1er janvier : la saison où l'on a couru, pas une page vide");
  eq(lastSeason([], newYear), 2027, "aucune course : l'année en cours");
  const y = seasonBounds("2026");
  eq([y.from, y.to], [new Date(2026, 0, 1).getTime() / 1000, new Date(2027, 0, 1).getTime() / 1000 - 1], "bornes en heure locale, comme les dates affichées");
  eq(seasonBounds("all"), { from: null, to: null }, "toutes les saisons : sans borne");
}

export async function run(): Promise<void> {
  lastLapOfTimedRace();
  await finishMargin();
  energyFirst();
  extraLaps();
  nothingToAdd();
  rainToTheEnd();
  lastingQuestions();
  await spokenReplies();
  repairWords();
  leaderBetween();
  await aloneInClass();
  penaltyReasons();
  tyresLeft();
  carAhead();
  brakingPoint();
  bestLap();
  charts();
  pages();
}
