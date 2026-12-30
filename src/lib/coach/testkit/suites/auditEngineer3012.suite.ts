/**
 * Points restants des audits, côté ingénieur (30 décembre 2026) : un test par défaut corrigé
 * (annonces perdues, questions mal comprises, ordres au stand, énergie, usure, gomme).
 */
import { section, ok, eq, approx } from "../assert";
import { fakeSpeech } from "./audit2712.suite";
import { fakeApp } from "./audit2812.suite";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData, PitMenuItem } from "@/lib/api";
import { answerIntent } from "@/lib/engineer/answers";
import { cancelHeldAnswer } from "@/lib/engineer/answerHold";
import { askEngineer } from "@/lib/engineer/ask";
import { pitsClosedNow } from "@/lib/engineer/frozenOrder";
import { parsePitOrder } from "@/lib/engineer/pitRequest";
import { EnergyTracker, pitWindow, PitWindowTracker } from "@/lib/engineer/pitWindow";
import { addsToOrder, quickAsk } from "@/lib/engineer/quickAsk";
import { normalize, route } from "@/lib/engineer/router";
import { engineer } from "@/lib/engineer/state";
import { crossoverPays, TyreWearTracker, tyreChangePlan, WetnessTrend } from "@/lib/engineer/tyres";
import { benchT } from "@/lib/replay/askBench";
import { isFinalTimedLap } from "@/lib/strategy";
import { announceAnswer, dropPendingDecisions, setDriverTalking, speak } from "@/lib/voice";
import { useAppStore } from "@/stores/app";

async function lostCalls(): Promise<void> {
  // Un an après la suite du 27/12 : ses silences radio simulés sont passés.
  const v = fakeSpeech(19);
  const call = { replayPrefix: "Encore :", retryIfLost: true };
  try {
    section("audit 30/12 — réponse coupée par le spotter : reprise (R-11)");
    await v.clear();
    announceAnswer("Tu es quatrième", "fr");
    await v.settle();
    speak("Voiture à gauche", "fr", "spotter", 1200, { replaceTag: "spotter" });
    await v.settle();
    eq(v.said, ["Tu es quatrième", "Voiture à gauche"], "le spotter coupe");
    await v.end();
    v.later(4100);
    await v.settle(200);
    eq(v.said.at(-1), "Tu es quatrième", "la réponse est redite");
    speak("Voiture à droite", "fr", "spotter", 1200, { replaceTag: "spotter" });
    await v.settle();
    await v.end();
    v.later(4100);
    await v.settle(200);
    eq(v.said.at(-1), "Tu es quatrième", "seconde coupure : redite encore");
    speak("Voiture à gauche", "fr", "spotter", 1200, { replaceTag: "spotter" });
    await v.settle();
    await v.end();
    v.later(4100);
    await v.settle(200);
    eq(v.said.at(-1), "Voiture à gauche", "troisième : on n'insiste plus");

    section("audit 30/12 — décision d'arrêt gardée pendant une question (R-12)");
    await v.clear();
    speak("Ta fenêtre se ferme", "fr", "normal", undefined, call);
    await v.settle();
    setDriverTalking(true);
    setDriverTalking(false);
    announceAnswer("Il pleut dans dix minutes", "fr");
    await v.settle();
    v.later(9000);
    await v.end();
    await v.settle(200);
    ok(v.said.at(-1)?.endsWith("Ta fenêtre se ferme") ?? false, `redite après la réponse (${v.said.join(" | ")})`);
    await v.clear();
    speak("Ta fenêtre se ferme", "fr", "normal", undefined, call);
    await v.settle();
    setDriverTalking(true);
    setDriverTalking(false);
    dropPendingDecisions();
    announceAnswer("Reçu", "fr");
    await v.settle();
    await v.end();
    await v.settle(200);
    eq(v.said.at(-1), "Reçu", "le pilote a répondu « box » : plus de rappel");
  } finally {
    setDriverTalking(false);
    v.restore();
  }
}

function pitCalls(): void {
  section("audit 30/12 — fenêtre d'arrêt (R-13, R-14, R-19)");
  const w = (lap: number, range: number) => pitWindow(lap, range, null, 30);
  const a = new PitWindowTracker();
  a.update(w(10, 9), 10, 0, false);
  a.plan(12);
  a.stayOut(10);
  eq(a.planned, null, "« je reste dehors » efface le tour prévu");
  eq(a.update(w(11, 8), 11, 0, false), [], "… et « c'est le tour prévu » n'est plus dit");

  const b = new PitWindowTracker();
  eq(b.update(w(20, 1.4), 20, 0, false, true), ["boxClosed"], "stands fermés : pas de « box »");
  eq(b.update(w(20, 1.3), 20, 0, false, true), [], "dit une fois");
  eq(b.update(w(20, 1.2), 20, 0, false, false), ["box"], "ouverture : box");
  const p = new PitWindowTracker();
  p.update(w(10, 9), 10, 0, false);
  p.plan(11);
  eq(p.update(w(10, 9), 10, 0, false, true), ["boxClosed"], "tour prévu, stands fermés");
  eq(p.update(w(10, 9), 10, 0, false, false), ["planned"], "ouverture : le tour prévu est rappelé");

  const c = new PitWindowTracker();
  eq(c.update(w(20, 1.4), 20, 0, false), ["box"], "box");
  eq(c.update(w(20, 1.1), 20, 0, false), [], "même tour : une fois");
  eq(c.update(w(21, 0.9), 21, 0, false), ["box"], "tour suivant sans arrêt : redit");
  eq(c.update(w(22, 0.5), 22, 0, false), ["box"], "encore un tour");
  eq(c.update(w(23, 0.2), 23, 0, false), [], "trois fois au plus");
  eq(c.update(w(24, 12), 24, 1, false), [], "arrêt fait : rien");

  const d = structuredClone(sampleLiveData(0)) as LiveData;
  d.rules = null as never;
  d.flags = { game_phase: 6, yellow_flag_state: 2, sector_flags: [0, 0, 0] } as never;
  ok(pitsClosedNow(d), "neutralisation, état 2 : fermés");
  d.flags = { game_phase: 5, yellow_flag_state: 0, sector_flags: [0, 0, 0] } as never;
  ok(!pitsClosedNow(d), "drapeau vert : ouverts");
}

function finalLap(): void {
  section("audit 30/12 — dernier tour en course au temps (R-19)");
  const base = structuredClone(sampleLiveData(0)) as LiveData;
  const car = (o: object) => ({ ...base.standings[0], is_player: false, in_pits: false, finish_status: 0, last_lap_time: 100, best_lap_time: 100, laps_behind_leader: 0, num_pitstops: 0, total_laps: 20, ...o });
  const at = (left: number, frac: number, o: object = {}) =>
    isFinalTimedLap({ ...base.session!, session: 10, max_laps: 0, end_et: 3600, session_time: 3600 - left, track_length: 5000, race_stops: null } as never, [
      car({ position: 1, is_player: true, lap_dist: frac * 5000, ...o }),
    ] as never);
  ok(at(60, 0.02), "leader, 60 s restantes pour un tour de 100 s : dernier tour");
  ok(!at(150, 0.02), "150 s restantes : il en reste un autre");
  ok(!at(99, 0.02), "trop serré pour trancher : rien");
  ok(!at(10, 0.8), "en fin de tour : pas encore");
  ok(!at(60, 0.02, { in_pits: true }), "aux stands : rien");
}

const ASK: [string, string, string][] = [
  ["fr", "quel écart avec le leader ?", "classLeader"], ["en", "gap to the leader", "classLeader"], ["de", "Abstand zum Führenden", "classLeader"], ["it", "distacco dal leader", "classLeader"], ["ru", "отрыв от лидера", "classLeader"], ["pl", "strata do lidera", "classLeader"],
  ["fr", "combien de temps je perds aux stands", "pitLoss"], ["en", "how much time do I lose in the pits", "pitLoss"], ["es", "cuánto tiempo pierdo en boxes", "pitLoss"], ["de", "wie viel Zeit verliere ich an der Box", "pitLoss"], ["it", "quanto tempo perdo ai box", "pitLoss"], ["pt", "quanto tempo eu perco no box", "pitLoss"],
  ["fr", "c'est le dernier tour ?", "remaining"], ["en", "is this the last lap", "remaining"], ["es", "es la última vuelta", "remaining"], ["de", "ist das die letzte Runde", "remaining"], ["it", "è l'ultimo giro", "remaining"], ["pt", "é a última volta", "remaining"], ["ru", "это последний круг", "remaining"], ["pl", "czy to ostatnie okrążenie", "remaining"], ["nl", "is dit de laatste ronde", "remaining"],
  ["fr", "c'est quoi la stratégie", "pitWindow"], ["en", "what's the strategy", "pitWindow"], ["nl", "wat is de strategie", "pitWindow"],
  ["fr", "je peux tenir jusqu'au bout", "fuel"], ["es", "llego hasta el final", "fuel"], ["de", "schaffe ich es bis zum Ende", "fuel"], ["it", "arrivo fino alla fine", "fuel"], ["pt", "dá para ir até o fim", "fuel"],
  ["fr", "les stands sont ouverts", "pitsOpen"], ["en", "are the pits open", "pitsOpen"], ["pt", "os boxes estão abertos", "pitsOpen"],
  ["fr", "annule l'arrêt", "stayOut"], ["en", "cancel the stop", "stayOut"], ["pl", "anuluj postój", "stayOut"],
  ["fr", "juste l'essence", "pitTyresNone"], ["en", "just fuel", "pitTyresNone"], ["fr", "décoche les pneus", "pitTyresNone"],
  ["fr", "la 92 est à combien", "carInfo"], ["es", "a cuánto está el 92", "carInfo"], ["de", "wie weit ist die 92 weg", "carInfo"], ["ru", "как далеко 92", "carInfo"],
];
/** Phrases voisines qui gardent leur sens d'avant. */
const KEEP: [string, string, string][] = [
  ["fr", "mon dernier tour", "pace"], ["fr", "combien de temps il reste", "remaining"], ["fr", "où je ressors", "pit"], ["fr", "je rentre", "pitOrder"], ["fr", "mon écart", "gap"], ["en", "last lap time", "pace"],
];

function questions(): void {
  section("audit 30/12 — questions mal comprises (R-16, R-17, R-19)");
  for (const [l, q, id] of ASK) eq(route(q, l).intent, id, `${l} « ${q} »`);
  for (const [l, q, id] of KEEP) eq(route(q, l).intent, id, `${l} « ${q} » : inchangé`);
  eq(route("la 92 est à combien", "fr").entities.carNo, "92", "numéro retenu");
  eq(quickAsk(normalize("dis lui que c'est le dernier tour pour changer les pneus", "fr"), "fr"), null, "phrase longue : pas concernée");
  const t = ((k: string, o?: Record<string, unknown>) => (o?.s != null ? `${k}(${o.s})` : k)) as never;
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  const opts = { pitLossSec: 41.6, classPositions: true } as never;
  eq(answerIntent("pitLoss", d, t, opts), "live.spPitLoss(42)", "perte au stand en secondes");
  eq(answerIntent("pitsOpen", d, t, opts), "live.vPitsOpen", "stands ouverts au vert");

  section("audit 30/12 — « 30 litres, non en fait 35 » (R-18)");
  for (const [l, q] of [["fr", "mets 30 litres non en fait 35"], ["en", "add 30 litres no make it 35"], ["es", "pon 30 litros no mejor 35"], ["de", "30 liter nein besser 35"], ["it", "metti 30 litri no anzi 35"]] as const) {
    const f = parsePitOrder(normalize(q, l), l)?.fuel;
    eq(f && "value" in f ? f.value : null, 35, `${l} « ${q} »`);
  }
  eq((parsePitOrder(normalize("mets 30 litres et change les pneus", "fr"), "fr")?.fuel as { value: number }).value, 30, "sans correction : 30");
  ok(addsToOrder("et change les pneus", "fr") && !addsToOrder("change les pneus", "fr"), "« et » en tête complète l'ordre");
}

/** Deux ordres de suite, « tais-toi » deux fois : la chaîne complète. */
async function chain(): Promise<void> {
  const frame = structuredClone(sampleLiveData(0)) as LiveData;
  if (frame.player) frame.player.pit_state = 0;
  if (frame.telemetry) Object.assign(frame.telemetry, { fuel: 8, fuel_capacity: 75 });
  for (const s of frame.standings) if (s.is_player) s.control = 0;
  const menu: PitMenuItem[] = [
    { name: "FUEL:", current: 0, options: Array.from({ length: 76 }, (_, i) => `${i}l/${Math.round(i / 3)} laps`) },
    { name: "TIRES:", current: 0, options: ["No Change", "New Medium"] },
  ] as never;
  const app = fakeApp(menu, frame);
  const st = useAppStore.getState();
  const saved = { aiCoachEnabled: st.aiCoachEnabled, localAnswers: st.localAnswers, gameWrites: st.gameWrites, voiceAnnouncements: st.voiceAnnouncements };
  useAppStore.setState({ aiCoachEnabled: false, localAnswers: true, gameWrites: true, voiceAnnouncements: true });
  try {
    const t = await benchT("fr");
    const ask = (q: string) => askEngineer(q, { lang: "fr", t });
    const reset = () => {
      cancelHeldAnswer();
      engineer.pitOrders.reset();
      engineer.questions.reset();
      engineer.driver = null;
      app.writes.length = 0;
      for (const m of menu) m.current = 0;
    };
    section("audit 30/12 — deux ordres de suite : le second complète le premier (§8)");
    reset();
    await ask("mets 40 litres");
    await ask("et change les pneus");
    await ask("oui");
    eq(app.writes.map((x) => x.split(":")[0]).sort(), ["FUEL", "TIRES"], "essence et pneus écrits");
    reset();
    await ask("mets 40 litres");
    await ask("change les pneus");
    await ask("oui");
    eq(app.writes.map((x) => x.split(":")[0]), ["TIRES"], "sans « et » : le second remplace, comme avant");
    reset();

    section("audit 30/12 — « tais-toi » coupe, « tu peux reparler » rallume (R-15)");
    const on = async () => {
      await new Promise((r) => setTimeout(r, 0));
      return useAppStore.getState().voiceAnnouncements;
    };
    await ask("tais-toi");
    eq(await on(), false, "coupé");
    await ask("tais-toi");
    eq(await on(), false, "redit : toujours coupé");
    await ask("tu peux reparler");
    eq(await on(), true, "rallumé");
  } finally {
    cancelHeldAnswer();
    engineer.pitOrders.reset();
    engineer.questions.reset();
    useAppStore.setState(saved);
    app.restore();
  }
}

function measures(): void {
  section("audit 30/12 — énergie : médiane, tours aux stands écartés (E-1, C-2)");
  const e = new EnergyTracker();
  let ve = 0.95;
  e.push(ve);
  for (const use of [0.045, 0.045, 0.02, 0.045, 0.045]) e.push((ve -= use));
  approx(e.perLap()!, 0.045, 1e-9, "un tour en économie ne change rien");
  e.push(ve - 0.045 + 0.04, false, true);
  approx(e.perLap()!, 0.045, 1e-9, "+4 % au stand : le tour ne compte pas");
  e.push(1, false, true);
  approx(e.perLap()!, 0.045, 1e-9, "plein fait : la conso mesurée reste");

  section("audit 30/12 — usure : la mesure du relais l'emporte (C-6)");
  const w = new TyreWearTracker();
  w.setFallback(3.28);
  for (let i = 0; i <= 20; i++) w.push(Array(4).fill(100 - 1.58 * i));
  const per = w.perLap();
  ok(per[0]! < 1.7, `20 tours à 1,58 % : ${per[0]} %/tour retenu`);
  eq(tyreChangePlan(Array(4).fill(100 - 1.58 * 20), per, 25, 25).change, [], "aucun pneu à changer pour 25 tours");
  w.push([100, 100, 100, 100]);
  approx(w.perLap()[0]!, 3.28, 1e-9, "pneus neufs : retour à l'estimation");

  section("audit 30/12 — pluie ou slicks : seulement si l'arrêt se rembourse");
  const pays = (o: object) => crossoverPays("toSlicks", { stopDue: false, lapsLeft: 20, lapS: 120, pitLossS: 40, warmupS: 5, ...o });
  ok(pays({}), "20 tours : oui");
  ok(!pays({ lapsLeft: 3 }), "3 tours : non");
  ok(pays({ lapsLeft: 3, stopDue: true }), "arrêt dû de toute façon : oui");
  ok(pays({ lapsLeft: null }), "distance inconnue ou essais : comme avant");
  const dry = new WetnessTrend();
  for (let i = 0; i <= 12; i++) dry.push(i * 10, 0.55 - i * 0.008);
  eq(dry.call(false, 0), null, "piste mouillée qui sèche vite, sans pluie : pas de pneus pluie");
  eq(dry.call(false, 0.3), "toWets", "il pleut encore : pneus pluie");
  const wet = new WetnessTrend();
  for (let i = 0; i <= 12; i++) wet.push(i * 10, 0.6);
  eq(wet.call(false, 0), "toWets", "piste mouillée stable : pneus pluie");
}

export async function run(): Promise<void> {
  await lostCalls();
  pitCalls();
  finalLap();
  questions();
  await chain();
  measures();
}
