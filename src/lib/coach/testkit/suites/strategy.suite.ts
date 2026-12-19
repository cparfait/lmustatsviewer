/**
 * Suite « stratégie de course » : registre des arrêts du plateau (relais,
 * prochain arrêt, arrêts restants, « le leader rentre ») et questions vocales
 * associées. Tout est pur → rejouable sans le jeu.
 */

import { section, ok, eq, approx } from "../assert";
import { computeStrategy, finishVerdict, strategyToText } from "@/lib/strategy";
import { pitWindow, stopsNeeded, PitWindowTracker } from "@/lib/engineer/pitWindow";
import { energyNeed } from "@/lib/pitMenu";
import { pitCtxFrom } from "@/lib/engineer/pitVoice";
import { stintAdvice } from "@/lib/engineer/advice";
import type { LiveData, LiveStanding } from "@/lib/api";
import type { Tr } from "@/i18n";
import { StintRegistry, stintsOf, lapsLeftFor } from "@/lib/engineer/rivalStints";
import { route, normalize } from "@/lib/engineer/router";
import { getPhrases, matchIntent } from "@/lib/spotterCommands";
import { matchCards, radioCard, cardsContextText } from "@/lib/ai/knowledge/engineering-cards";
import { factsBlock } from "@/lib/ai/facts";
import { answerIntent } from "@/lib/engineer/answers";
import { buildAnswer } from "@/lib/spotter";
import { engineer } from "@/lib/engineer/state";
import { expectedUse, withExpected } from "@/lib/engineer/expected";
import { mergeMeasure, MEASURE_FRESH_S } from "@/lib/liveMeasures";
import { BrakeLapRecorder, brakeZones, type BrakeLap } from "@/lib/brakeZones";
import type { CoachFrame } from "@/lib/coach/frame";
import { RadioPolicy, qualiFlyingLap, type PolicyCtx } from "@/lib/engineer/policy";
import { RadioArbiter, type Candidate } from "@/lib/engineer/arbiter";
import { applyLapPref, lapBudgetExempt, parseLapPrefs, questionDue, sessionKind } from "@/lib/engineer/prefs";
import { TyreWearTracker, tyreChangePlan, WetnessTrend, WarmupTracker, isWetCompound } from "@/lib/engineer/tyres";

export const st = (o: Partial<LiveStanding>): LiveStanding =>
  ({
    position: 0,
    class_position: 0,
    driver: "",
    vehicle_name: "",
    vehicle_class: "GT3",
    last_lap_time: 100,
    best_lap_time: 100,
    time_behind_leader: 0,
    laps_behind_leader: 0,
    time_behind_next: 0,
    is_player: false,
    in_pits: false,
    current_sector: 1,
    last_s1: 0,
    last_s2: 0,
    last_s3: 0,
    num_pitstops: 0,
    total_laps: 0,
    lap_dist: 0,
    pit_state: 0,
    ...o,
  }) as LiveStanding;

export const data = (standings: LiveStanding[], extra: Partial<LiveData> = {}): LiveData =>
  ({
    connected: true,
    paused: false,
    session: { track: "Spa", session: 10, session_time: 600, end_et: 6000, max_laps: 2147483647, num_vehicles: standings.length, track_length: 7000, game_phase: 5 },
    player: { driver: "Me", position: 3, total_laps: 10, best_lap_time: 100, last_lap_time: 101, last_sectors: [0, 0, 0], best_sectors: [0, 0, 0], lap_delta: 0, num_pitstops: 0, num_penalties: 0, pit_state: 0, flag: 0 },
    telemetry: null,
    weather: null,
    extended: null,
    flags: null,
    standings,
    ...extra,
  }) as unknown as LiveData;

const t = ((k: string, v?: Record<string, unknown>) => (v ? `${k}${JSON.stringify(v)}` : k)) as unknown as Tr;

/** Course simulée : le leader s'arrête aux tours 20 et 40, le joueur jamais. */
function race(reg: StintRegistry, upToLap: number, pitState = 2) {
  let ev = null;
  for (let lap = 0; lap <= upToLap; lap++) {
    const stops = lap >= 40 ? 2 : lap >= 20 ? 1 : 0;
    const inPits = lap === 20 || lap === 40;
    const d = data([
      st({ driver: "Lead", class_position: 1, position: 1, total_laps: lap, num_pitstops: stops, in_pits: inPits, pit_state: inPits ? pitState : 0 }),
      st({ driver: "Me", class_position: 3, position: 3, total_laps: lap, is_player: true }),
    ]);
    ev = reg.push(d) ?? ev;
  }
  return ev;
}

export function run(): void {
  section("strategy.stints");
  {
    const reg = new StintRegistry();
    const ev = race(reg, 45);
    const lead = reg.get("Lead")!;
    eq(lead.stopLaps, [20, 40], "tours des arrêts du leader");
    eq(stintsOf(lead), [20, 20], "relais mesurés (vu dès le départ)");
    ok(!!ev && ev.driver === "Lead" && ev.stop === 2 && ev.stintLaps === 20, "le leader rentre : 2e arrêt après 20 tours");
    const d = data([st({ driver: "Lead", class_position: 1, total_laps: 45, num_pitstops: 2 }), st({ driver: "Me", class_position: 3, is_player: true, total_laps: 45 })]);
    const e = reg.estimate(d, d.standings[0]);
    eq(e.stintLaps, 20, "relais type");
    eq(e.lapsToNext, 15, "prochain arrêt dans 15 tours");
    // Temps restant 5400 s / 100 s → 54 tours, +1 en cours = 55 ; 55 − 15 = 40 → 2 relais de 20.
    eq(lapsLeftFor(d, d.standings[0]), 55, "tours restants (course au temps)");
    eq(e.stopsLeft, 2, "arrêts restants");
  }
  {
    // Énergie et conso données par le jeu : une mesure, prioritaire sur l'historique.
    const rival = { slot_id: 7, driver: "Lead", fuel_pct: 60, energy_pct: 40, pit_state: "none", pitstops: 0, penalties: 0, energy_per_lap_pct: 4, energy_laps: 5 };
    const withRest = (rivals: unknown, state = "fresh") =>
      ({ rest: { rivals: { state, age_ms: 0, data: rivals } } }) as unknown as Partial<LiveData>;
    const lead = (o: Partial<LiveStanding> = {}) => st({ driver: "Lead", class_position: 1, total_laps: 10, best_lap_time: 100, ...o });
    const reg = new StintRegistry();
    const d = data([lead(), st({ driver: "Me", class_position: 3, is_player: true })], withRest([rival]));
    const e = reg.estimate(d, d.standings[0]);
    ok(e.fromGame === true, "jeu : prochain arrêt tiré de l'énergie");
    eq(e.lapsToNext, 10, "40 % à 4 % par tour : 10 tours");
    eq(e.stintLaps, 25, "sans historique : relais d'un plein");
    eq(e.stopsLeft, 2, "55 tours restants : (55 − 10) / 25, soit 2 arrêts");
    eq(e.energyPct, 40, "énergie restante transmise");
    const noUse = data([lead()], withRest([{ ...rival, energy_per_lap_pct: null, energy_laps: null }]));
    const e2 = reg.estimate(noUse, noUse.standings[0]);
    ok(!e2.fromGame && e2.lapsToNext == null && e2.energyPct === 40, "sans conso : énergie dite, aucun tour inventé");
    const inPits = data([lead({ in_pits: true })], withRest([rival]));
    ok(!reg.estimate(inPits, inPits.standings[0]).fromGame, "aux stands : l'énergie va changer, pas de calcul");
    const stale = data([lead()], withRest([rival], "stale"));
    eq(reg.estimate(stale, stale.standings[0]).energyPct, null, "donnée périmée : ignorée");
    const other = data([lead()], withRest([{ ...rival, driver: "Autre" }]));
    eq(reg.estimate(other, other.standings[0]).energyPct, null, "autre pilote : jamais attribué");
    const twins = data([lead({ id: 8 })], withRest([rival, { ...rival, slot_id: 8, energy_pct: 20 }]));
    eq(reg.estimate(twins, twins.standings[0]).energyPct, 20, "même nom : départagé par le numéro de voiture");
    ok(reg.contextLines(d).some((l) => l.includes("virtual energy 40%") && l.includes("4.0%/lap")), "coach IA : énergie et conso");
  }
  {
    // Demande d'arrêt (pit_state 1) sans entrée réelle : pas d'annonce.
    const reg = new StintRegistry();
    const ev = race(reg, 21, 1);
    ok(ev === null, "pit_state 1 (demande) : pas de « leader rentre »");
  }
  {
    // Voiture vue en cours de course avec un arrêt déjà fait : 1er relais inconnu.
    const reg = new StintRegistry();
    reg.push(data([st({ driver: "Late", class_position: 1, total_laps: 30, num_pitstops: 1 }), st({ driver: "Me", is_player: true, class_position: 2 })]));
    reg.push(data([st({ driver: "Late", class_position: 1, total_laps: 52, num_pitstops: 2 }), st({ driver: "Me", is_player: true, class_position: 2 })]));
    eq(stintsOf(reg.get("Late")!), [], "relais inconnus sans deux arrêts observés");
    // Repli : relais type de la classe, mesuré sur une autre voiture.
    race(reg, 41);
    const d = data([st({ driver: "Late", class_position: 2, total_laps: 52, num_pitstops: 2 })]);
    const e = reg.estimate(d, d.standings[0]);
    ok(e.fromClass && e.stintLaps === 20, "repli sur le relais type de la classe");
  }
  {
    // Relais trop court (dégâts / splash) ignoré.
    eq(stintsOf({ driver: "x", cls: "GT3", stopLaps: [20, 21, 41], fromStart: true }), [20, 20], "relais < 3 tours ignoré");
  }

  section("strategy.tyres");
  {
    const w = new TyreWearTracker();
    for (let lap = 0; lap < 5; lap++) w.push([90 - lap * 3, 90 - lap * 2, 90 - lap, 90 - lap]);
    const per = w.perLap();
    ok(Math.abs(per[0]! - 3) < 1e-9 && Math.abs(per[1]! - 2) < 1e-9, "usure par tour par roue");
    w.push([99, 99, 99, 99]);
    eq(w.perLap(), [null, null, null, null], "pneus changés : pente réinitialisée");

    // Choc au 4e tour : l'avant gauche perd 12 points d'un coup ; la pente reste ~2 %/tour.
    const j = new TyreWearTracker();
    for (const fl of [90, 88, 86, 74, 72, 70]) j.push([fl, 90, 90, 90]);
    ok(Math.abs(j.measuredPerLap()[0]! - 2) < 1e-9, `chute brutale écartée de la pente — ${j.measuredPerLap()[0]}`);
    // Usure forte mais régulière (4 %/tour) : rien n'est écarté.
    const r = new TyreWearTracker();
    for (let lap = 0; lap < 5; lap++) r.push([90 - 4 * lap, 90, 90, 90]);
    ok(Math.abs(r.measuredPerLap()[0]! - 4) < 1e-9, "usure forte et régulière gardée");

    // A priori d'usure (D-93) : essais, sinon communauté, sinon estimation ; ramené au multiplicateur.
    const pr = new TyreWearTracker();
    pr.setFallback(1.5);
    eq(pr.perLap()[0], 1.5, "rien : estimation par classe et gomme");
    pr.setCommunity(0.8);
    eq(pr.perLap()[0], 0.8, "la communauté passe devant l'estimation");
    pr.setMultiplier(2);
    eq(pr.perLap()[0], 1.6, "communauté (x1) ramenée au multiplicateur x2");
    pr.setPrior(0.6);
    eq(pr.perLap()[0], 1.2, "tes essais passent devant la communauté");

    // 20 tours de relais : AVG 70 − 3×20 = 10 (falaise), AVD 70 − 40 = 30 (tient).
    const plan = tyreChangePlan([70, 70, 80, 85], [3, 2, 1, 1], 20, null);
    eq(plan.change, ["fl"], "seul l'avant gauche passe sous la falaise");
    eq(tyreChangePlan([70, 70, 80, 85], [3, 2, 1, 1], 20, 8), { change: [], toFinish: true }, "fin de course proche : rien à changer");
    eq(tyreChangePlan([30, 30, 30, 30], [1, 1, 1, 1], 20, null).change.length, 4, "quatre pneus usés");

    const wt = new WetnessTrend();
    wt.push(0, 0.05);
    wt.push(60, 0.13);
    eq(wt.call(false, 0.3), "toWets", "piste qui se mouille + pluie : pneus pluie");
    eq(wt.call(true, 0.3), null, "déjà en pneus pluie");
    const dry = new WetnessTrend();
    dry.push(0, 0.4);
    dry.push(100, 0.1);
    eq(dry.call(true, 0), "toSlicks", "piste qui sèche : slicks");
    eq(dry.call(false, 0), null, "déjà en slicks");
    ok(isWetCompound("Wet") && !isWetCompound("Medium"), "gomme pluie reconnue");
  }
  {
    // Chauffe : référence = médiane des tours 3 à 5 après l'arrêt (plein comparable),
    // pas le meilleur tour de la séance (fait réservoir vide). Tour de sortie S2/S3 = 33/31,
    // tour suivant 103 ; tours 3 à 5 : 102 / 101,8 / 102,2 (S2 31, S3 30,5).
    const wu = new WarmupTracker();
    const frame = (laps: number, stops: number, s2: number, s3: number, last: number, inPits = false) =>
      data([st({ driver: "A", vehicle_class: "GT3", total_laps: laps, num_pitstops: stops, last_s2: s2, last_s3: s3, last_lap_time: last, best_lap_time: 99, in_pits: inPits })]);
    wu.push(frame(5, 0, 30, 30, 100), true);
    wu.push(frame(7, 0, 31, 40, 110), true); // tour d'entrée
    wu.push(frame(7, 1, 31, 40, 110, true), true); // arrêt compté
    wu.push(frame(8, 1, 33, 31, 125), true); // tour de sortie
    eq(wu.push(frame(9, 1, 31, 30.5, 103), true).length, 0, "tour suivant : on attend la référence");
    wu.push(frame(10, 1, 31, 30.5, 102), true);
    wu.push(frame(11, 1, 31.2, 30.4, 101.8), true);
    const got = wu.push(frame(12, 1, 30.9, 30.6, 102.2), true);
    eq(got.length, 1, "une mesure de chauffe après le 5e tour");
    ok(Math.abs(got[0].seconds - 3.5) < 1e-9, `chauffe = 2 s (S2) + 0,5 s (S3) + 1 s (tour suivant), sans l'effet du plein — ${got[0]?.seconds}`);
    // Le meilleur tour de la séance (99 s) n'entre plus en compte : l'ancienne méthode aurait donné 2,5 + 0,5 + 4 = 7 s.
    const wu2 = new WarmupTracker();
    const f2 = (laps: number, stops: number, last: number, inPits = false) => data([st({ driver: "B", vehicle_class: "GT3", total_laps: laps, num_pitstops: stops, last_s2: 31, last_s3: 30.5, last_lap_time: last, best_lap_time: 99, in_pits: inPits })]);
    wu2.push(f2(3, 0, 100), true);
    wu2.push(f2(3, 1, 100, true), true);
    wu2.push(f2(4, 1, 120), true);
    wu2.push(f2(5, 1, 103), false);
    eq([wu2.push(f2(6, 1, 102), true), wu2.push(f2(7, 1, 102), true), wu2.push(f2(8, 1, 102), true)].flat().length, 0, "neutralisation pendant la mesure : rien");
    eq(wu.median("GT3"), null, "médiane : 2 mesures minimum");
  }

  section("radio.concise");
  {
    const ctx = (nowS: number, o: Partial<PolicyCtx> = {}): PolicyCtx => ({
      nowS, lap: 10, isRace: true, racing: true, inPits: false, finished: false, remainingS: 3600, lapsLeft: null,
      pitstops: 0, nearestGapS: 10, phases: true, budgets: false, ...o,
    });
    const cand = (key: string, prio: Candidate["prio"] = "normal"): Candidate => ({ key, text: key, prio });
    const pol = new RadioPolicy();
    pol.noteCrash(100);
    // `mech:damage` est critique dans le vrai code (`useRaceEngineer`) : il compte quand même.
    const a = [cand("mech:damage", "critical"), cand("mech:aero")];
    eq(pol.filter(a, ctx(101)).length, 2, "constat + bilan passent");
    pol.commit(a, ctx(101));
    eq(pol.filter([cand("mech:suspension")], ctx(120)).length, 0, "3e annonce d'incident coupée");
    eq(pol.filter([cand("mech:puncture", "critical")], ctx(120)).length, 1, "une crevaison (critique) passe toujours");
    eq(pol.filter([cand("mech:suspension")], ctx(170)).length, 1, "épisode fini après 60 s");
    eq(pol.filter([cand("mech:suspension")], ctx(120, { phases: false })).length, 1, "couche phases coupée : ancien comportement");

    // Dégâts, suspension et aéro au même instant : le candidat retenu par l'arbitre
    // (`retryS`) ne repasse pas par `filter`, il doit quand même respecter le plafond.
    const crash = new RadioPolicy();
    const arb = new RadioArbiter();
    const heard: string[] = [];
    const frame = (cs: Candidate[], nowS: number) => {
      const c = ctx(nowS);
      const allowed = crash.filter(cs, c);
      arb.dropPending((x) => crash.incidentCapped(x, c));
      const { spoken } = arb.decide(allowed, nowS, 10);
      crash.commit(spoken, c);
      heard.push(...spoken.map((s) => s.key));
    };
    crash.noteCrash(100);
    frame(
      [cand("mech:damage", "critical"), { ...cand("mech:suspension"), score: 60, retryS: 20 }, { ...cand("mech:aero"), score: 50, retryS: 20 }],
      100,
    );
    frame([], 101);
    frame([], 102);
    eq(heard, ["mech:damage", "mech:suspension"], "un choc : constat + un bilan, pas trois annonces");
    frame([cand("mech:puncture", "critical")], 103);
    eq(heard[heard.length - 1], "mech:puncture", "plafond atteint : une crevaison passe toujours");

    // Phrase fusionnée dominée : le chrono demandé revient, le fragment sans `retryS` meurt.
    const merged = new RadioArbiter();
    const lapCand = { ...cand("lap:time"), group: "lap", order: 0, score: 20, retryS: 10, exempt: true };
    const sectorCand = { ...cand("sector:purple"), group: "lap", order: 1, score: 20 };
    const first = merged.decide([lapCand, sectorCand, { ...cand("pit:box"), score: 95 }], 100, 10);
    eq(first.spoken.map((s) => s.key), ["pit:box"], "radio plus urgente : elle passe seule");
    eq(first.rejected.map((r) => r.c.key), ["sector:purple"], "le secteur, sans nouvel essai, est abandonné");
    eq(merged.decide([], 101, 10).spoken.map((s) => s.key), ["lap:time"], "le chrono n'est pas perdu");

    // Budget « confort » : chrono demandé par le pilote ou record.
    const bud = new RadioPolicy();
    const race = (lap: number) => ctx(1000 + lap, { lap, phases: false, budgets: true });
    bud.commit([cand("sector:weak")], race(10));
    eq(bud.filter([cand("lap:time")], race(11)).length, 0, "auto : le chrono ordinaire reste dans le budget");
    const exempt: Candidate = { ...cand("lap:time"), exempt: true };
    eq(bud.filter([exempt], race(11)).length, 1, "« à chaque tour » ou record : passe le budget");
    bud.commit([exempt], race(11));
    eq(bud.filter([cand("sector:weak")], race(13)).length, 1, "… sans le consommer");
    bud.setRegime("essential", 11, 0);
    eq(bud.filter([exempt], race(12)).length, 0, "« juste l'essentiel » garde le dernier mot");
    ok(lapBudgetExempt(undefined, "pb") && lapBudgetExempt("every", "last") && lapBudgetExempt("best", "pb"), "record ou préférence : hors budget");
    ok(!lapBudgetExempt(undefined, "last") && !lapBudgetExempt("auto", "last"), "chrono ordinaire en auto : dans le budget");
    const again = new RadioArbiter();
    again.textRepeatLaps = 5;
    const lap: Candidate = { key: "lap:time", text: "Dernier tour 1:42.8", prio: "chatty" };
    again.decide([lap], 0, 10);
    eq(again.decide([lap], 100, 11).spoken.length, 0, "auto : même phrase, anti-redite");
    eq(again.decide([{ ...lap, exempt: true }], 200, 12).spoken.length, 1, "« à chaque tour » : deux chronos identiques au dixième restent dits");

    const q = new RadioPolicy();
    const qc = (o: Partial<PolicyCtx>) => ctx(500, { isRace: false, ...o });
    eq(q.filter([cand("gap:ahead"), cand("lap:time")], qc({ qualiFlying: true })).length, 0, "tour lancé de qualif : silence situation/confort");
    eq(q.filter([cand("flag:yellow")], qc({ qualiFlying: true })).length, 1, "la sécurité passe");
    eq(q.filter([cand("lap:time")], qc({ qualiFlying: false })).length, 1, "hors tour lancé : chrono dit");
    eq(q.filter([cand("pressure:hot"), cand("insights:brake")], qc({ qualiFlying: true })).length, 0, "tour lancé : les conseils attendent la fin du tour");
    eq(q.filter([cand("lap:cancelled"), cand("fuel:low")], qc({ qualiFlying: true })).length, 2, "tour lancé : tour annulé et carburant passent");
    const ql = { session: 6, inPits: false, outLap: false, lapDist: 2500, trackLen: 5000, elapsedS: 52, refLapS: 100 };
    eq(qualiFlyingLap(ql), true, "tour lancé dans le rythme");
    eq(qualiFlyingLap({ ...ql, elapsedS: 56 }), false, "tour manifestement perdu (> réf × part × 1,05 + 2,5 s) : radio normale");
    eq(qualiFlyingLap({ ...ql, session: 10 }), false, "en course : jamais");
    const rc = (o: Partial<PolicyCtx>) => ctx(500, { isRace: true, ...o });
    eq(new RadioPolicy().filter([cand("lap:time")], rc({ raceOutLap: true })).length, 0, "tour de sortie après l'arrêt : le confort attend");
    eq(new RadioPolicy().filter([cand("flag:yellow")], rc({ raceOutLap: true })).length, 1, "… la sécurité passe");
  }

  section("radio.prefs");
  {
    eq(applyLapPref(undefined, null, false, true), null, "auto : décision habituelle");
    eq(applyLapPref("every", null, false, true), "last", "chaque tour lancé");
    eq(applyLapPref("every", null, false, false), null, "pas un tour lancé");
    eq(applyLapPref("best", "last", false, true), null, "seulement les meilleurs");
    eq(applyLapPref("best", null, true, true), "pb", "meilleur tour dit");
    eq(applyLapPref("none", "pb", true, true), null, "aucun chrono");
    eq(sessionKind(3), "practice", "essais");
    eq(sessionKind(6), "quali", "qualif");
    eq(sessionKind(10), "race", "course");
    const p = parseLapPrefs('{"prefs":{"race":"best"},"asked":["race"]}');
    ok(!questionDue(p, "race") && questionDue(p, "quali"), "question due seulement pour un type jamais demandé");
    eq(parseLapPrefs("pas du json").asked, [], "JSON illisible : préférences vides");
    eq(route("seulement mes meilleurs tours", "fr").intent, "lapPrefBest", "FR : meilleurs tours");
    eq(route("aucun", "fr").intent, "lapPrefNone", "FR : réponse « aucun »");
    eq(route("chaque tour", "fr").intent, "lapPrefEvery", "FR : réponse « chaque tour »");
    eq(route("every lap", "en").intent, "lapPrefEvery", "EN : every lap");
    eq(route("keine rundenzeiten", "de").intent, "lapPrefNone", "DE : keine");

    engineer.resetSession();
    const saved = engineer.lapPrefs;
    let persisted = 0;
    engineer.onPrefsChanged = () => persisted++;
    const d = data([st({ driver: "Me", is_player: true, class_position: 1 })]);
    const txt = answerIntent("lapPrefNone", d, t, { pitLossSec: 60, fuelReserveLaps: 1 });
    eq(engineer.lapPrefs.prefs.race, "none", "préférence posée pour la course");
    ok(persisted === 1 && txt.startsWith("live.spLapPrefSet"), "persistée et confirmée");
    engineer.onPrefsChanged = null;
    engineer.lapPrefs = saved;
  }

  section("radio.sessionBest");
  {
    const me = st({ driver: "Me", is_player: true, vehicle_class: "GT3", class_position: 1, best_lap_time: 120 });
    const quick = st({ driver: "Quick", vehicle_class: "Hypercar", class_position: 1, best_lap_time: 100 });
    const multi = data([quick, me]);
    const o = { pitLossSec: 60, fuelReserveLaps: 1 };
    ok(answerIntent("sessionBest", multi, t, { ...o, classPositions: true }).startsWith("live.spSessionBestMeClass"), "multiclasse : le meilleur temps de ma classe");
    ok(answerIntent("sessionBest", multi, t, { ...o, classPositions: false }).startsWith("live.spSessionBest{"), "réglage coupé : toutes classes");
    ok(answerIntent("sessionBest", multi, t, { ...o, classPositions: true, entities: { overall: true } }).startsWith("live.spSessionBest{"), "« au général » : toutes classes");
    ok(answerIntent("sessionBest", data([me]), t, { ...o, classPositions: true }).startsWith("live.spSessionBestMe{"), "une seule classe : phrase d'avant");
    // « Qui est P1 ? » et « qui mène ? » suivent le même réglage « positions dans la classe ».
    const multi2 = data([{ ...quick, position: 1 }, { ...me, position: 2 }]);
    const pos1 = { ...o, entities: { pos: 1 } };
    ok(answerIntent("positionOf", multi2, t, { ...pos1, classPositions: true }).startsWith("live.spPositionMe"), "P1 dans ma classe : moi");
    ok(answerIntent("positionOf", multi2, t, { ...pos1, classPositions: false }).startsWith("live.spPositionOf"), "réglage coupé : P1 au général");
    ok(answerIntent("classLeader", multi2, t, { ...o, classPositions: false }).startsWith("live.spClassLeader{"), "réglage coupé : leader au général");
    ok(answerIntent("classLeader", multi2, t, { ...o, classPositions: true }).startsWith("live.spClassLeaderMe"), "réglage actif : leader de ma classe");
  }

  section("radio.fuelEnergy");
  {
    // Hypercar : « combien d'essence ? » parle d'énergie quand c'est elle qui limite.
    engineer.energy.reset();
    const hyper = (done: number, behind = 0) =>
      data([st({ driver: "Me", is_player: true, laps_behind_leader: behind, total_laps: done })], {
        session: { track: "Spa", session: 10, session_time: 600, end_et: 0, max_laps: 30, num_vehicles: 1, track_length: 7000, game_phase: 5 },
        player: { driver: "Me", position: 1, total_laps: done, best_lap_time: 100, last_lap_time: 101, last_sectors: [0, 0, 0], best_sectors: [0, 0, 0], lap_delta: 0, num_pitstops: 0, num_penalties: 0, pit_state: 0, flag: 0 },
        telemetry: { fuel: 60, fuel_consumption: 3, fuel_laps_remaining: 20 },
        extended: { virtual_energy: 0.5, boost_state: 1, state_of_charge: 50 },
        rest: { pit: { state: "fresh", age_ms: 0, data: { energy_per_lap: 0.05 } } },
      } as unknown as Partial<LiveData>);
    const o = { pitLossSec: 60, fuelReserveLaps: 1 };
    eq(answerIntent("fuel", hyper(22), t, o), 'live.spEnergyToEnd{"count":2}', "énergie : 10 tours pour 8 restants");
    eq(answerIntent("fuel", hyper(21, 1), t, o), 'live.spEnergyToEnd{"count":2}', "attardé d'un tour : un tour de moins à faire");
    // D-99 : l'énergie à remettre comprend la réserve du pilote (1 tour = 5 %), comme les litres.
    eq(answerIntent("fuel", hyper(15), t, o), 'live.spEnergyShort{"pct":30}', "énergie courte : 25 % pour finir + 5 % de réserve");
    eq(answerIntent("fuel", hyper(20), t, o), "live.spEnergyTight", "énergie : 10 tours pour 10, sous la réserve, pas d'arrêt");
  }

  section("radio.expected (D-93)");
  {
    // Avant toute mesure : essais, sinon communauté, et la réponse dit d'où vient le chiffre.
    const saved = engineer.expected;
    engineer.energy.reset();
    const car = (x: Record<string, unknown>) =>
      data([st({ driver: "Me", is_player: true, total_laps: 0 })], {
        session: { track: "Spa", session: 10, session_time: 60, end_et: 0, max_laps: 30, num_vehicles: 1, track_length: 7000, game_phase: 5 },
        player: { driver: "Me", position: 1, total_laps: 0, best_lap_time: 0, last_lap_time: 0, last_sectors: [0, 0, 0], best_sectors: [0, 0, 0], lap_delta: 0, num_pitstops: 0, num_penalties: 0, pit_state: 0, flag: 0 },
        telemetry: { fuel: 60, fuel_capacity: 100, fuel_consumption: 0, fuel_laps_remaining: 0 },
        ...x,
      } as unknown as Partial<LiveData>);
    const o = { pitLossSec: 60, fuelReserveLaps: 1 };
    const gt = car({});
    engineer.expected = { fuel: null, energy: null };
    const without = answerIntent("fuel", gt, t, o);
    ok(!without.includes("spFrom"), "rien d'attendu : pas d'origine annoncée");
    engineer.expected = expectedUse({}, { fuelPerLap: 3 });
    const com = answerIntent("fuel", gt, t, o);
    ok(com.includes("live.spFromCommunity") && com !== without, "communauté : réponse et origine");
    engineer.expected = expectedUse({ fuelPerLap: 3 }, { fuelPerLap: 4 });
    ok(answerIntent("fuel", gt, t, o).includes("live.spFromPractice"), "les essais passent avant la communauté");
    ok(answerIntent("stops", gt, t, o).includes("live.spFromPractice"), "nombre d'arrêts : origine dite aussi");
    ok(!answerIntent("position", gt, t, o).includes("spFrom"), "autre question : rien d'ajouté");
    eq(withExpected(gt, engineer.expected)?.data.telemetry?.fuel_laps_remaining, 20, "autonomie calculée sur la copie");
    eq(gt.telemetry?.fuel_consumption, 0, "la trame du direct n'est jamais modifiée (alertes, commandes de stand)");
    const measured = car({ telemetry: { fuel: 60, fuel_capacity: 100, fuel_consumption: 2.5, fuel_laps_remaining: 24 } });
    ok(withExpected(measured, engineer.expected) === null, "conso mesurée : l'attendu ne sert plus");
    // Voiture à énergie virtuelle, sans mesure ni table du jeu.
    const hyper = car({ extended: { virtual_energy: 0.9, boost_state: 1, state_of_charge: 50 }, telemetry: { fuel: 60, fuel_capacity: 100, fuel_consumption: 3, fuel_laps_remaining: 20 } });
    engineer.expected = expectedUse({}, { energyPerLap: 0.05 });
    const e = answerIntent("fuel", hyper, t, o);
    ok(e.includes("Energy") && e.includes("live.spFromCommunity"), "énergie attendue : réponse et origine");
    const table = { ...hyper, rest: { pit: { state: "fresh", age_ms: 0, data: { energy_per_lap: 0.04 } } } } as unknown as LiveData;
    ok(withExpected(table, engineer.expected) === null, "la table du jeu passe avant");
    engineer.expected = saved;

    // Chauffe : séance, sinon retenue d'avant, sinon communauté (même circuit et même classe).
    const prior = engineer.warmupPrior;
    engineer.warmup.reset();
    engineer.warmupPrior = {};
    engineer.warmupCommunity = { key: "Spa::GT3", s: 6 };
    eq(engineer.warmupFor("Spa", "GT3")?.community, true, "chauffe de la communauté");
    eq(engineer.warmupFor("Monza", "GT3"), null, "pas pour un autre circuit");
    engineer.warmupPrior = { "Spa::GT3": 4 };
    eq(engineer.warmupFor("Spa", "GT3")?.s, 4, "la tienne passe avant");
    engineer.warmupPrior = prior;
    engineer.warmupCommunity = null;

    const w = new TyreWearTracker();
    eq(w.expectedSource(), null, "usure : estimation par défaut, sans origine");
    w.setCommunity(0.8);
    eq(w.expectedSource(), "community", "usure de la communauté dès le départ");
    w.setPrior(1);
    eq(w.expectedSource(), "practice", "usure des essais d'abord");
    for (const x of [100, 99, 98, 97]) w.push([x, x, x, x]);
    eq(w.expectedSource(), null, "usure mesurée : plus d'origine annoncée");

    // Mesures gardées pour l'envoi : écrites seulement quand elles changent.
    const m1 = mergeMeasure(undefined, "Spa", "BMW #32:LM", { lane: 24 }, 1000);
    eq(m1?.lane, 24, "première mesure");
    ok(mergeMeasure(m1, "Spa", "BMW #32:LM", { lane: 24.2 }, 1100) === m1, "écart minime : rien à écrire");
    const m2 = mergeMeasure(m1, "Spa", "BMW #32:LM", { energy: 0.05 }, 1200);
    ok(m2?.lane === 24 && m2?.energy === 0.05 && m2?.at === 1200, "les mesures s'ajoutent");
    const m3 = mergeMeasure(m2, "Spa", "BMW #32:LM", { warm: 5 }, 1200 + MEASURE_FRESH_S);
    ok(m3?.lane === undefined && m3?.warm === 5, "trop vieux : on repart à neuf");
    ok(mergeMeasure(m2, "Spa", "BMW #32:LM", { lane: Number.NaN }, 1300) === m2, "valeur invalide ignorée");

    // Freinages : seul le tour le plus rapide est gardé.
    const bl = (lap_s: number): BrakeLap => ({ lap_s, lap_m: 5000, mark: [505, 1, 2], zones: [[600, 250, 90, 700]] });
    const b1 = mergeMeasure(m2, "Spa", "BMW #32:LM", { brakes: bl(120) }, 1300);
    ok(b1?.brakes?.lap_s === 120 && b1?.lane === 24, "freinages ajoutés aux autres mesures");
    ok(mergeMeasure(b1, "Spa", "BMW #32:LM", { brakes: bl(121) }, 1400) === b1, "tour plus lent : rien à écrire");
    eq(mergeMeasure(b1, "Spa", "BMW #32:LM", { brakes: bl(119) }, 1400)?.brakes?.lap_s, 119, "tour plus rapide : remplace");
  }

  section("zones de freinage (D-96)");
  {
    // Tour de synthèse : 5 000 m, freinages à 1 000 m (250 → 90) et 3 000 m (200 → 120), effleurement à 4 000 m.
    const at = (d: number): [number, number] => {
      if (d >= 1000 && d < 1120) return [250 - ((d - 1000) / 120) * 160, d >= 1050 && d < 1060 ? 0 : 80];
      if (d >= 3000 && d < 3080) return [200 - ((d - 3000) / 80) * 80, 60];
      if (d >= 4000 && d < 4010) return [199, 10];
      if (d >= 1120 && d < 1600) return [90 + ((d - 1120) / 480) * 110, 0];
      return [d < 1000 ? 250 : d < 3000 || d > 3400 ? 200 : 120 + ((d - 3080) / 320) * 80, 0];
    };
    /** Roule `laps` tours à 20 Hz et rend les tours relevés. */
    const drive = (laps: number, o: { pit?: boolean; invalid?: boolean; wet?: number } = {}) => {
      const rec = new BrakeLapRecorder();
      const got: BrakeLap[] = [];
      let last = 0;
      for (let lap = 0; lap <= laps; lap++) {
        let d = 2;
        let time = 0.05;
        while (d < 5000) {
          const [speed, brake] = at(d);
          const frame = { track: "T", carModel: "C", lapNum: lap, lapTime: time, lastLapTime: last, dist: d, speed, brake, inPits: !!o.pit && d < 50, yellow: false, lapInvalidated: !!o.invalid } as CoachFrame;
          const r = rec.push({ frame, trackLen: 5000, wetness: o.wet ?? 0, pos: { dist: d, x: d, z: -d } });
          if (r) got.push(r);
          d += speed / 3.6 / 20;
          time += 0.05;
          if (lap === laps && d > 100) break;
        }
        last = time;
      }
      return got;
    };
    const one = drive(1);
    eq(one.length, 1, "un tour propre = un relevé");
    const z = one[0]?.zones ?? [];
    eq(z.length, 2, "deux freinages, l'effleurement est ignoré, la pédale relâchée un instant ne coupe pas");
    ok(Math.abs(z[0][0] - 1000) <= 4 && z[0][1] === 250 && Math.abs(z[0][2] - 90) <= 4, `1er freinage (${z[0]})`);
    ok(one[0].mark[0] >= 500 && one[0].mark[0] <= 505 && one[0].mark[1] === one[0].mark[0], "repère de position vers 500 m");
    eq(drive(1, { pit: true }).length, 0, "tour passé par les stands : rien");
    eq(drive(1, { invalid: true }).length, 0, "tour annulé : rien");
    eq(drive(1, { wet: 0.5 }).length, 0, "piste humide : rien");
    ok(JSON.stringify(one[0]).length < 200, "moins de 200 octets pour deux zones");
    // Course de 12 h (360 tours) : le relevé gardé ne grossit pas.
    let kept: ReturnType<typeof mergeMeasure>;
    for (const b of drive(360)) kept = mergeMeasure(kept, "T", "C", { brakes: b }, 1000);
    ok(JSON.stringify(kept).length < 300, `course longue : ${JSON.stringify(kept).length} octets gardés`);
    const many = { d: [] as number[], s: [] as number[], b: [] as number[] };
    for (let i = 0; i < 30; i++) for (let k = 0; k < 40; k++) { many.d.push(i * 400 + k * 10 + 1); many.s.push(k < 10 ? 200 : k < 20 ? 200 - (k - 9) * 10 : 200); many.b.push(k >= 10 && k < 20 ? 80 : 0); }
    eq(brakeZones(many.d, many.s, many.b).length, 0, "relevé incohérent (30 freinages) : écarté");
  }

  section("ai.knowledge");
  {
    eq(matchCards(normalize("j'ai du sous-virage à l'entrée", "fr"))[0]?.id, "understeer_entry", "FR : sous-virage");
    eq(matchCards(normalize("ich habe Untersteuern", "de"))[0]?.id, "understeer_entry", "DE : préfixe de mot");
    ok(radioCard(normalize("comment piloter sous la pluie", "fr"), "fr")?.startsWith("Sous la pluie") ?? false, "fiche sûre dite à la radio");
    eq(radioCard(normalize("quelle pression de pneus", "fr"), "fr"), null, "fiche peu sûre jamais dite");
    eq(radioCard(normalize("répartition de freinage", "fr"), "fr"), null, "fiche moyenne : IA seulement");
    ok(radioCard(normalize("como pilotar na chuva", "pt"), "pt")?.startsWith("Na chuva") ?? false, "PT : fiche sûre dite en portugais");
    ok(radioCard(normalize("o carro tem subesterço na entrada", "pt"), "pt")?.startsWith("Subesterço") ?? false, "PT : subesterço reconnu");
    const txt = cardsContextText(matchCards(normalize("tyre pressure", "en")));
    ok(txt.includes("confidence low"), "confiance transmise à l'IA");
    eq(cardsContextText([]), "", "aucune fiche : rien");

    const d = data([st({ driver: "Me", is_player: true, class_position: 3 })]);
    const f = factsBlock(["fuel", "ackBox", "lapPrefNone", "tyreChange"], d, t, { pitLossSec: 60, fuelReserveLaps: 1 });
    ok(f.includes("- status:") && f.includes("- fuel:") && f.includes("- tyreChange: UNKNOWN"), `faits calculés + inconnus — ${f}`);
    ok(!f.includes("ackBox") && !f.includes("lapPrefNone"), "aucune commande exécutée");
  }

  section("brakes.temp");
  {
    eq(route("ingénieur, température des freins", "fr").intent, "brakeTemp", "FR : température des freins");
    eq(route("mes freins sont chauds ?", "fr").intent, "brakeTemp", "FR : freins chauds");
    eq(route("plaquettes", "fr").intent, "brakeWear", "FR : plaquettes restent l'usure");
    eq(route("brake temps", "en").intent, "brakeTemp", "EN");
    eq(route("temperatura de frenos", "es").intent, "brakeTemp", "ES");
    eq(route("Bremstemperatur", "de").intent, "brakeTemp", "DE");
    eq(route("temperatura dei freni", "it").intent, "brakeTemp", "IT");
    const wheels = (f: number, r: number) => [f, f - 40, r, r - 20].map((b) => ({ brake_temp: b }));
    const at = (f: number, r: number, cls = "Hypercar") =>
      answerIntent("brakeTemp", data([st({ driver: "Me", is_player: true, vehicle_class: cls })], { telemetry: { wheels: wheels(f, r) } } as never), t, { pitLossSec: 60, fuelReserveLaps: 1 });
    ok(at(500, 420).includes("live.spBrakeTempOk") && at(500, 420).includes('"f":500') && at(500, 420).includes('"r":420'), "carbone à 500 °C : dans la fenêtre");
    ok(at(180, 150).includes("live.spBrakeTempCold"), "sous 250 °C : froids");
    ok(at(800, 600, "LMGT3").includes("live.spBrakeTempHot"), "fonte à 800 °C : trop chauds");
    ok(at(800, 600, "Hypercar").includes("live.spBrakeTempOk"), "carbone à 800 °C : encore dans la fenêtre");
    ok(at(-1, -1).startsWith("live.spBrakeTempNone"), "donnée absente");
    eq(route("température de mes freins", "fr").intent, "brakeTemp", "FR : « mes freins » ne capte pas la température");
    eq(route("temperature of my brakes", "en").intent, "brakeTemp", "EN : my brakes ne capte pas la température");
    // Grammaire fermée du push-to-talk : chaque phrase donne la même intention
    // par le routeur libre et par la reconnaissance à grammaire fermée.
    for (const lang of ["fr", "en", "es", "de", "it", "pt"])
      for (const ph of getPhrases(lang, "brakeTemp")) {
        eq(matchIntent(ph, lang), "brakeTemp", `grammaire ${lang} « ${ph} »`);
        eq(route(ph, lang).intent, "brakeTemp", `routeur ${lang} « ${ph} »`);
      }
  }

  section("strategy.voice");
  {
    eq(route("quand s'arrête le leader ?", "fr").intent, "rivalStops", "FR : quand s'arrête le leader");
    eq(route("combien d'arrêts pour la voiture devant", "fr").intent, "rivalStops", "FR : arrêts de la voiture devant");
    eq(route("combien d'arrêts", "fr").intent, "stops", "FR : mes arrêts restent « stops »");
    eq(route("when does the leader pit", "en").intent, "rivalStops", "EN");
    eq(route("cuando para el lider", "es").intent, "rivalStops", "ES");
    eq(route("wann stoppt der führende", "de").intent, "rivalStops", "DE");
    eq(route("quando si ferma il leader", "it").intent, "rivalStops", "IT");
    eq(route("quels pneus je change ?", "fr").intent, "tyreChange", "FR : quels pneus");
    eq(route("pneus pluie ou slicks", "fr").intent, "tyreChange", "FR : pluie ou slicks");
    eq(route("mes pneus", "fr").intent, "tyres", "FR : « mes pneus » reste l'état des pneus");
    for (const [l, qs] of Object.entries({"fr": ["combien d'arrêts j'ai fait", "combien de fois je me suis arrêté"], "en": ["how many stops have I made", "how many times have I pitted"], "es": ["cuántas paradas he hecho", "cuántas paradas llevo"], "de": ["wie viele Stopps habe ich gemacht", "wie oft war ich in der Box"], "it": ["quante soste ho fatto", "quante volte mi sono fermato"], "pt": ["quantas paradas eu fiz", "quantas paradas fiz"]})) for (const q of qs) eq(route(q, l).intent, "stopsDone", `${l} : « ${q} »`);
    for (const [l, qs] of Object.entries({"fr": ["combien d'arrêts j'ai encore à faire", "combien d'arrêts j'ai à faire"], "en": ["how many stops do I have left"], "es": ["cuántas paradas"], "de": ["wie viele Stopps"], "it": ["quante soste"], "pt": ["quantas paradas"]})) for (const q of qs) eq(route(q, l).intent, "stops", `${l} : « ${q} »`);
    ok(answerIntent("stopsDone", data([st({ driver: "Me", is_player: true, num_pitstops: 2 })]), t, { pitLossSec: 60, fuelReserveLaps: 1 }).includes("live.spStopsDone"), "arrêts faits : le compte du jeu");
    ok(answerIntent("stopsDone", data([st({ driver: "Me", is_player: true, num_pitstops: 0 })]), t, { pitLossSec: 60, fuelReserveLaps: 1 }).includes("live.spStopsDoneNone"), "aucun arrêt fait");
    eq(route("which tyres to change", "en").intent, "tyreChange", "EN : tyres");
    eq(route("wie viele reifen", "de").intent, "tyreChange", "DE : reifen");

    engineer.resetSession();
    race(engineer.stints, 45);
    const d = data([
      st({ driver: "Lead", class_position: 1, total_laps: 45, num_pitstops: 2 }),
      st({ driver: "Me", class_position: 3, is_player: true, total_laps: 45 }),
    ]);
    const txt = answerIntent("rivalStops", d, t, { pitLossSec: 60, fuelReserveLaps: 1, norm: "quand s arrete le leader" });
    ok(txt.includes("live.spRStops") && txt.includes("live.spRStint") && txt.includes("live.spRNext") && txt.includes("live.spRLeft"), `réponse complète — ${txt}`);
    engineer.resetSession();
  }

  section("point de piste : gomme");
  {
    const w = { air_temp: 21, track_temp: 30, rain: 0 } as unknown as LiveData["weather"];
    const me = [st({ driver: "Me", is_player: true })];
    const ans = (lvl: number | null, rain = 0) =>
      buildAnswer("weather", data(me, { weather: { ...w!, rain }, extended: { track_grip_level: lvl } as unknown as LiveData["extended"] }), t);
    ok(ans(3).endsWith(", live.spRubber3"), "piste sèche : niveau de gomme ajouté");
    ok(ans(0).endsWith(", live.spRubber0"), "piste verte dite");
    ok(!ans(null).includes("spRubber"), "gomme inconnue : rien");
    ok(!ans(9).includes("spRubber"), "hors bornes : rien");
    ok(!ans(3, 0.5).includes("spRubber"), "sous la pluie : la pluie seulement");
  }

  section("Stratégie — audit du 2026-12-19 (C-1, C-3, C-8, C-9)");
  {
    // C-1 : 20 tours, 19 bouclés, mi-tour, 1,8 L à 3,0 L/tour → il manque 0, marge 0,3 L.
    const sc = { session: 10, max_laps: 20, end_et: 0, session_time: 500, track_length: 1000 } as LiveData["session"];
    const me = { is_player: true, position: 1, lap_dist: 500 } as LiveStanding;
    const st = computeStrategy(sc, { total_laps: 19 } as LiveData["player"], { fuel_consumption: 3, fuel: 1.8, fuel_laps_remaining: 0.6 } as LiveData["telemetry"], 0, [me]);
    eq(st?.sessionLapsLeft, 1, "C-1 : un passage de ligne reste");
    approx(st?.lapsToCover ?? 0, 0.5, 1e-9, "C-1 : un demi-tour à couvrir");
    approx(st?.fuelToAdd ?? 0, -0.3, 1e-9, "C-1 : marge de 0,3 L, pas d'arrêt");
    // C-3 : 30 tours, autonomie 5,9, relais 12,4 → 5 + 12 + 12 = 29 < 30 → 3 arrêts.
    eq(stopsNeeded(30, 5.9, 12.4), 3, "C-3 : on ne rentre qu'en fin de tour");
    eq(stopsNeeded(29.5, 5.9, 12.4, 0.5), 2, "C-3 : mi-tour, le relais en cours va jusqu'au 6e passage (5,5 tours)");
    eq(stopsNeeded(10, 12, 20), 0, "C-3 : autonomie suffisante");
    // C-9 : 12 bouclés, mi-tour, 1,6 tour d'autonomie → le tour 14 est encore bouclé.
    eq(pitWindow(12, 1.6, null, 20)?.lastLap, 13, "C-9 : sur la ligne, tour 13");
    eq(pitWindow(12, 1.6, null, 20, 0.5)?.lastLap, 14, "C-9 : à mi-tour, tour 14");
    eq((stintAdvice({ lap: 12, lapsLeft: 20, rangeLaps: 1.6, limitedBy: "fuel", tyres: null, lapFrac: 0.5 }) as { lastLap: number }).lastLap, 14, "C-9 : conseil de relais aligné");
    // C-8 : 60 %, 2 %/tour, arrêt dans 8 tours, relais suivant 12 → 20 %, sous la falaise.
    eq(tyreChangePlan([60, 60, 60, 60], [2, 2, 2, 2], 12, null, 25, 8).change.length, 4, "C-8 : usure d'ici l'arrêt comptée");
    eq(tyreChangePlan([60, 60, 60, 60], [2, 2, 2, 2], 12, null, 25).change.length, 0, "C-8 : arrêt maintenant, on garde");
  }

  section("Réserve de carburant — un seul verdict (D-99)");
  {
    // Course au tour : 20 tours, 10 bouclés ; conso 3 L/tour ; réserve 1 tour.
    const race = (fuel: number, lapDist = 0) =>
      data([st({ driver: "Me", is_player: true, total_laps: 10, lap_dist: lapDist })], {
        session: { track: "Spa", session: 10, session_time: 600, end_et: 0, max_laps: 20, num_vehicles: 1, track_length: 7000, game_phase: 5 },
        player: { driver: "Me", position: 1, total_laps: 10, best_lap_time: 100, last_lap_time: 100, last_sectors: [0, 0, 0], best_sectors: [0, 0, 0], lap_delta: 0, num_pitstops: 0, num_penalties: 0, pit_state: 0, flag: 0 },
        telemetry: { fuel, fuel_consumption: 3, fuel_capacity: 100, fuel_laps_remaining: fuel / 3 },
      } as unknown as Partial<LiveData>);
    const o = { pitLossSec: 30, fuelReserveLaps: 1, expected: "practice" as const };
    engineer.energy.reset();
    // Audit M-1 : 10,5 tours pour 10 → plus de « il te faut 1,5 L » à côté de « pas d'arrêt ».
    const tight = race(31.5);
    eq(buildAnswer("fuel", tight, t, 30, 1), "live.spFuelTight", "sous la réserve : ça passe, sans arrêt");
    eq(answerIntent("pitWindow", tight, t, o), "live.spNoStopNeeded", "fenêtre : pas d'arrêt");
    ok(strategyToText(computeStrategy(tight.session, tight.player, tight.telemetry, 0, tight.standings)!, { reserveLaps: 1 }).includes("do NOT call a pit stop"), "Coach IA : même verdict, sans arrêt");
    // Mi-tour, 9,5 tours pour 9,5 : toujours sans arrêt, sous la réserve.
    eq(buildAnswer("fuel", race(28.5, 3500), t, 30, 1), "live.spFuelTight", "mi-tour, marge nulle : sous la réserve");
    // Assez avec la réserve : la marge.
    eq(buildAnswer("fuel", race(36), t, 30, 1), 'live.spFuelToEnd{"count":2}', "12 tours pour 10 : marge 2");
    // Il manque : litres à remettre, réserve comprise ; la fenêtre demande l'arrêt.
    const short = race(27);
    eq(buildAnswer("fuel", short, t, 30, 1), 'live.spFuelShort{"n":"6.0"}', "9 tours pour 10 : 3 L + 3 L de réserve");
    ok(answerIntent("pitWindow", short, t, o).startsWith("live.spPitWindow"), "fenêtre : arrêt nécessaire");
    ok(strategyToText(computeStrategy(short.session, short.player, short.telemetry, 0, short.standings)!, { reserveLaps: 1 }).includes("ADD 6.0 L"), "Coach IA : mêmes litres que la radio");
    // Réserve à 0 : jamais « sous la réserve ».
    eq(buildAnswer("fuel", tight, t, 30, 0), 'live.spFuelToEnd{"count":0}', "réserve 0 : marge dite");
    eq(finishVerdict(10.5, 10, 1)?.kind, "tight", "verdict : sous la réserve");
    eq(finishVerdict(9.9, 10, 1)?.kind, "short", "verdict : il manque, comme pitWindow.required");
    eq(finishVerdict(null, 10, 1), null, "autonomie inconnue : null");
    // Audit M-4 : énergie limitante → le Coach IA juge l'énergie, pas l'essence.
    const txt = strategyToText(computeStrategy(short.session, short.player, { fuel: 90, fuel_consumption: 3, fuel_laps_remaining: 30 } as LiveData["telemetry"], 0, short.standings)!, { reserveLaps: 1, energyLaps: 8, energyPerLap: 0.05 });
    ok(txt.includes("Limiting resource: VIRTUAL ENERGY") && txt.includes("ENERGY SHORT") && !txt.includes("OVER-FUELED"), "Coach IA : énergie courte, pas « trop d'essence »");
    ok(txt.includes("~15 %"), "Coach IA : énergie à remettre, réserve comprise (2 + 1 tours × 5 %)");
  }

  section("Fenêtre d'arrêt : annonces et réponse sur le même tour (audit M-2)");
  {
    // Tour 10 bouclé, mi-tour, 2,7 tours d'autonomie : on boucle encore les tours 11, 12 et 13.
    const info = pitWindow(10, 2.7, null, 11, 0.5)!;
    eq(info.lastLap, 13, "réponse : jusqu'au tour 13");
    eq(new PitWindowTracker().update(info, 10, 0, false), ["open"], "3 passages de ligne : « ouverte jusqu'au tour 13 », plus « dans 2 tours »");
    eq(new PitWindowTracker().update(pitWindow(11, 1.7, null, 10, 0.5)!, 11, 0, false), ["closing"], "2 passages : « se ferme, au plus tard au tour 13 »");
    // 90 % du tour, 1,4 tour : le tour suivant se boucle encore, pas de « rentre ce tour ».
    const tr = new PitWindowTracker();
    eq(tr.update(pitWindow(10, 1.4, null, 11, 0.9)!, 10, 0, false), ["closing"], "pas de « box » quand la réponse dit tour 12");
    eq(tr.update(pitWindow(11, 1.3, null, 10, 0)!, 11, 0, false), ["box"], "« box » au début du dernier tour bouclable");
    // Sur la ligne, 1,9 tour : seul le tour en cours se boucle encore → box tout de suite.
    eq(new PitWindowTracker().update(pitWindow(20, 1.9, null, 10, 0)!, 20, 0, false), ["box"], "1,9 tour sur la ligne : ce tour est le dernier");
    eq(pitWindow(20, 1.9, null, 10, 0, )?.limitedBy, "fuel", "ressource nommée : essence");
    eq(pitWindow(20, 5, 1.9, 10, 0)?.limitedBy, "energy", "ressource nommée : énergie (« Box box, énergie critique »)");
  }

  section("Ordres « pour finir » : même niveau que l'énergie automatique (audit M-9, D-99)");
  {
    approx(energyNeed(9, 0.05, 1)!, 0.5, 1e-9, "réserve d'un tour : 9 + 1 tours à 5 %");
    approx(energyNeed(9, 0.05)!, 0.475, 1e-9, "sans réserve donnée : ½ tour, comme avant");
    engineer.energy.reset();
    // 20 tours, 10 bouclés, mi-tour ; 3 L/tour, 20 L à bord ; énergie 5 %/tour.
    const d = data([st({ driver: "Me", is_player: true, total_laps: 10, lap_dist: 3500 })], {
      session: { track: "Spa", session: 10, session_time: 600, end_et: 0, max_laps: 20, num_vehicles: 1, track_length: 7000, game_phase: 5 },
      player: { driver: "Me", position: 1, total_laps: 10, best_lap_time: 100, last_lap_time: 100, last_sectors: [0, 0, 0], best_sectors: [0, 0, 0], lap_delta: 0, num_pitstops: 0, num_penalties: 0, pit_state: 0, flag: 0 },
      telemetry: { fuel: 20, fuel_consumption: 3, fuel_capacity: 100, fuel_laps_remaining: 20 / 3 },
      extended: { virtual_energy: 0.3, boost_state: 1, state_of_charge: 50 },
      rest: { pit: { state: "fresh", age_ms: 0, data: { energy_per_lap: 0.05 } } },
    } as unknown as Partial<LiveData>);
    const ctx = pitCtxFrom(d, "", 1);
    // 9,5 tours à couvrir, dont le demi-tour avant le box : 9 tours après, + 1 de réserve.
    approx(ctx.energyNeed ?? 0, 0.5, 1e-9, "énergie visée au box : tours après l'arrêt + réserve");
    approx(ctx.fuelNeedL ?? 0, 11.5, 1e-9, "litres à ajouter : (9,5 + 1) × 3 − 20");
    approx((ctx.fuelNeedL ?? 0) + (ctx.fuelAtBox ?? 0), 30, 1e-9, "niveau absolu : (9 + 1) × 3, pas un demi-tour de trop");
  }
}
