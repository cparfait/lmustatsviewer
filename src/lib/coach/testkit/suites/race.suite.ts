/**
 * Suite « annonces de course » : centre de messages du jeu, pénalités, limites de
 * piste, pressions, neutralisations (ordre figé), stands (box partagé, sortie),
 * fin de course, pneus sales / blocages / choc, menu des stands à la voix, réveil,
 * cohabitation, noms de virages, spotter réglable, notes vocales.
 * Tout est pur (horloge passée en paramètre) → rejouable sans le jeu.
 */

import { section, ok, eq, approx } from "../assert";
import type { LiveData, LiveRules, LiveStanding, LiveWheel, PitMenuItem } from "@/lib/api";
import { GameMessageTracker, parseGameMessage } from "@/lib/engineer/gameMessages";
import { fmtLimitPoints, PenaltyTracker, TYPE_WAIT_S, uiPenaltyRise } from "@/lib/engineer/penalties";
import { DriverSwapTracker, playerAtWheel } from "@/lib/engineer/driverSwap";
import { PressureWatcher, convertPressure, formatPressure, outOfWindow } from "@/lib/engineer/pressures";
import { BrakeAxleWatcher } from "@/lib/engineer/brakes";
import { answerStale } from "@/lib/engineer/answerFreshness";
import { classifyCrashReply, damageFacts, damageReport, noDamage } from "@/lib/engineer/crashReply";
import { safetyIntentOf } from "@/lib/engineer/safetyTopic";
import { questionOfKey } from "@/lib/engineer/questions";
import { CancelledLapGate } from "@/lib/engineer/lapFlags";
import { LateralSignLearner, trackSide } from "@/lib/engineer/lateralSign";
import { FrozenOrderTracker, frozenState } from "@/lib/engineer/frozenOrder";
import { PitTrafficWatcher, aheadDist, circularMedian, loopGap } from "@/lib/engineer/pitTraffic";
import { EndgameWatcher, expectedFinish, pushWindowLaps } from "@/lib/engineer/endgame";
import { TyreEventWatcher } from "@/lib/engineer/tyreEvents";
import { StopBriefGate, stopBriefing, stopTasks } from "@/lib/engineer/stopBriefing";
import { amountFrom, describeMenu, leadingNumber, planPitCommand } from "@/lib/engineer/pitVoice";
import { parsePitCommand, route } from "@/lib/engineer/router";
import { AlarmClock, parseAlarm } from "@/lib/engineer/alarm";
import { coexistFilter, gameVoicesFilter, gameVoicesOn, overlapsGameDirector, overlapsOtherEngineer } from "@/lib/engineer/coexist";
import { apexFromUid, nearestCorner, spokenCorner } from "@/lib/engineer/cornerVoice";
import { cornerTableFor } from "@/lib/trackCorners";
import { ProximitySpotter, occupiedSides, carLengthOf, pairLength } from "@/lib/engineer/proximity";
import { parseExtras, parsePressureWindows, parseWheelActions, DEFAULT_EXTRAS, RADIO_EXTRAS } from "@/lib/radioSettings";
import { cornerForNote, noteDue } from "@/lib/useVoiceNotes";
import { PIT_ORDER_TTL_S, PitOrderBook } from "@/lib/engineer/pitOrder";
import { CautionPitCaller, cautionPitAdvice } from "@/lib/engineer/cautionPit";
import { quietUntilLap, RADIO_TOPICS, topicOf } from "@/lib/engineer/radioTopics";
import { CALL_TYPES, CALL_TYPE_EXTRAS, isTopicType, lapChoice } from "@/lib/engineer/callTypes";
import { radioSettingsBus } from "@/lib/engineer/radioSettingsBus";
import { PitWindowTracker, plannedPitLap } from "@/lib/engineer/pitWindow";
import { lapCovered } from "@/lib/coach/engine";
import { TyreWearTracker } from "@/lib/engineer/tyres";
import { RadioPolicy, type PolicyCtx } from "@/lib/engineer/policy";
import { PttGuard } from "@/lib/pttGuard";
import { isHandsFreeMic } from "@/lib/voicePolicy";
import { RivalPenaltyWatch, nextRival } from "@/lib/engineer/rivalEvents";
import { parsePitOrder } from "@/lib/engineer/pitRequest";
import { aiTopicChoices, mayPickTopic } from "@/lib/engineer/router";
import { raceLapsLeft } from "@/lib/strategy";
import { asksDetail, fillPromptVars, questionKind } from "@/lib/ai/prompts/briefs";
import { voiceUserMessage } from "@/lib/ai/prompts/radio";
import { followUp, hasPronoun, splitQuestions } from "@/lib/engineer/dialogue";
import { asksCurrentLap, fuelHorizonLaps, fuzzyCited, noSessionKey } from "@/lib/engineer/answers";
import { askedCar, pastLapAsked, wrongTarget } from "@/lib/ai/voiceGuard";
import { flagsOf, reviewDriver, type DriverUtterance } from "@/lib/engineer/driverRadio";
import { anonymize, hydrateRest, parseJsonl, parseMeta, parseQuestions, toJsonl, type RecordedFrame } from "@/lib/replay/format";
import { benchQuestions } from "@/lib/replay/bench";
import { pendingAiQuestion } from "@/lib/engineer/ask";
import { FuelEnergyWatch, fuelRunsOutFirst } from "@/lib/engineer/fuelEnergy";
import { PitEntryLearner, PitEntryReminder, distToLine, parseEntryLines } from "@/lib/engineer/pitEntry";
import { HazardWatch } from "@/lib/engineer/hazards";
import { LapReports, everyLaps, parseLapReport } from "@/lib/engineer/lapReports";
import { limitsOnPace } from "@/lib/engineer/penalties";
import { cornerAdvice } from "@/lib/telemetry/cornerAdvice";
import { axleLane } from "@/lib/telemetry/chassisLanes";
import type { Candidate } from "@/lib/engineer/arbiter";
import type { Tr } from "@/i18n";

const st = (o: Partial<LiveStanding>): LiveStanding =>
  ({
    position: 1,
    class_position: 1,
    driver: "",
    vehicle_name: "",
    vehicle_class: "GT3",
    last_lap_time: 0,
    best_lap_time: 0,
    time_behind_leader: 0,
    laps_behind_leader: 0,
    time_behind_next: 0,
    is_player: false,
    in_pits: false,
    current_sector: 1,
    last_s1: 0,
    last_s2: 0,
    last_s3: 0,
    is_class_best_lap: false,
    is_class_best_s1: false,
    is_class_best_s2: false,
    is_class_best_s3: false,
    total_laps: 10,
    num_pitstops: 0,
    num_penalties: 0,
    pos_x: 0,
    pos_z: 0,
    finish_status: 0,
    lap_dist: 0,
    pit_state: 0,
    id: 0,
    ...o,
  }) as LiveStanding;

const wheel = (o: Partial<LiveWheel>): LiveWheel =>
  ({
    temp: 80,
    temp3: [80, 80, 80],
    inner_temp: 80,
    wear: 90,
    brake_temp: 400,
    pressure: 180,
    camber: -3,
    grip_fract: 1,
    surface: 0,
    flat: false,
    detached: false,
    rotation: 0,
    lat_patch_vel: 0,
    long_patch_vel: 0,
    slip_ratio: 0,
    ...o,
  }) as LiveWheel;

function messages() {
  section("course — centre de messages du jeu");
  eq(parseGameMessage("Stop/Go Penalty: Cut Track"), { kind: "penalty", type: "stopGo", cause: "cutTrack" }, "stop & go coupure");
  eq(parseGameMessage("Drive-Thru Penalty: Speeding In Pitlane"), { kind: "penalty", type: "driveThrough", cause: "pitSpeeding" }, "drive-through stands");
  eq(parseGameMessage("Drive-Thru Penalty: Ignored Blue Flags"), { kind: "penalty", type: "driveThrough", cause: "blueIgnored" }, "drapeaux bleus");
  eq(parseGameMessage("Stop/Go Penalty: Illegally Passed Before Green"), { kind: "penalty", type: "stopGo", cause: "passBeforeGreen" }, "dépassement avant vert");
  eq(parseGameMessage("Stop/Go Penalty: Something New"), { kind: "penalty", type: "stopGo", cause: "other" }, "cause inconnue → other");
  eq(parseGameMessage("Wrong Way"), { kind: "warning", warning: "wrongWay" }, "mauvais sens");
  eq(parseGameMessage("Headlights Are Now Required"), { kind: "warning", warning: "headlights" }, "phares");
  eq(parseGameMessage("Blue Flag Warning: Move over soon or be penalized"), { kind: "warning", warning: "blueWarning" }, "bleu avant pénalité");
  eq(parseGameMessage("Warning: One Lap To Serve Drive-Thru Penalty"), { kind: "warning", warning: "oneLapDriveThrough" }, "un tour pour purger");
  eq(parseGameMessage("Disqualified: Ignored Stop/Go Penalty"), { kind: "dq", cause: "ignoredStopGo" }, "disqualification");
  eq(parseGameMessage("Crew Is Ready For Pitstop"), { kind: "warning", warning: "crewReady" }, "équipe prête");
  eq(parseGameMessage("Welcome to the server"), null, "message inconnu ignoré");
  eq(parseGameMessage(""), null, "vide");

  const g = new GameMessageTracker();
  eq(g.push("Wrong Way", 10), null, "1er message vu (séance précédente) ignoré");
  eq(g.push("Wrong Way", 10), null, "même texte, même horodatage : rien");
  eq(g.push("Wrong Way", 11), { kind: "warning", warning: "wrongWay" }, "même texte, nouvel horodatage : nouvel évènement");
  eq(g.push("Stop/Go Penalty: Cut Track", 12)?.kind, "penalty", "nouveau message");
}

function penalties() {
  section("course — pénalités");
  const p = new PenaltyTracker();
  eq(p.update(0, 0, null), [], "1re trame : base");
  // Message typé avant la hausse du compteur.
  eq(p.update(1, 0, parseGameMessage("Stop/Go Penalty: Cut Track")), [], "message seul : en attente de la hausse");
  eq(p.update(1.5, 1, null), [{ kind: "penalty", type: "stopGo", cause: "cutTrack" }], "hausse juste après : typée");
  // Hausse puis message.
  eq(p.update(10, 2, null), [], "hausse sans message : attente");
  eq(p.update(10.5, 2, parseGameMessage("Drive-Thru Penalty: False Start")), [{ kind: "penalty", type: "driveThrough", cause: "falseStart" }], "message dans le délai : typée");
  // Hausse sans message → générique après le délai.
  p.update(20, 3, null);
  eq(p.update(20 + TYPE_WAIT_S + 0.01, 3, null), [{ kind: "penalty", type: null, cause: null }], "sans message : annonce générique");
  eq(p.update(30, 2, null), [{ kind: "served" }], "baisse du compteur : purgée");
  eq(p.outstanding, 2, "pénalités en cours");
  eq(p.lastTyped, { type: "driveThrough", cause: "falseStart" }, "dernière typée");

  section("course — pénalités par le flux « interface »");
  const z = { drive_through: 0, stop_go: 0, time: 0 };
  eq(uiPenaltyRise(null, { ...z, stop_go: 1 }), "stopGo", "hausse stop-and-go");
  eq(uiPenaltyRise({ ...z, drive_through: 1 }, { ...z, drive_through: 1 }), null, "rien de neuf");
  eq(uiPenaltyRise(z, null), null, "flux muet");
  const u = new PenaltyTracker();
  u.update(0, 0, null, z);
  u.update(5, 0, null, { ...z, drive_through: 1 });
  u.update(5.2, 1, null, { ...z, drive_through: 1 });
  eq(u.update(5.2 + TYPE_WAIT_S + 0.01, 1, null, { ...z, drive_through: 1 }), [{ kind: "penalty", type: "driveThrough", cause: null }], "sans message du jeu : type donné par le flux");
  const v = new PenaltyTracker();
  v.update(0, 0, null, null);
  v.update(5, 1, null, null);
  eq(v.update(5 + TYPE_WAIT_S + 0.01, 1, null, null), [{ kind: "penalty", type: null, cause: null }], "réglage coupé : comportement d'avant");
  const w = new PenaltyTracker();
  w.update(0, 0, null, z);
  w.update(1, 0, parseGameMessage("Stop/Go Penalty: Cut Track"), { ...z, drive_through: 1 });
  eq(w.update(1.2, 1, null, { ...z, drive_through: 1 }), [{ kind: "penalty", type: "stopGo", cause: "cutTrack" }], "message du jeu prioritaire");

  section("course — relais pilote (SteamID)");
  const ds = new DriverSwapTracker();
  eq(ds.update(7, "111", "A. Un"), null, "1re valeur : base");
  eq(ds.update(7, "111", "A. Un"), null, "même pilote");
  eq(ds.update(7, "", "A. Un"), null, "lecture ratée : rien");
  eq(ds.update(7, "222", "B. Deux", 2), { driver: "B. Deux", self: false }, "relais annoncé");
  eq(ds.update(7, "111", "A. Un", 0), { driver: "A. Un", self: true }, "le joueur reprend le volant : « tu reprends le volant »");
  ok(!playerAtWheel(2) && !playerAtWheel(1) && playerAtWheel(0) && playerAtWheel(undefined), "coéquipier ou IA au volant : pas le joueur");
  eq(ds.update(9, "333", "C. Trois"), null, "autre voiture : base");
  eq(DEFAULT_EXTRAS.driverSwap, false, "désactivé par défaut");
  eq(DEFAULT_EXTRAS.penaltyDetail, true, "familles existantes inchangées");

  section("course — limites de piste");
  const q = new PenaltyTracker();
  eq(q.trackLimits(0, 4), null, "1re valeur : base");
  eq(q.trackLimits(1, 4), { kind: "trackLimits", count: 1, max: 4, points: 1, maxPoints: 4, last: false }, "1 sur 4 (facteur inconnu : pas bruts)");
  eq(q.trackLimits(1, 4), null, "inchangé : rien");
  eq(q.trackLimits(3, 4), { kind: "trackLimits", count: 3, max: 4, points: 3, maxPoints: 4, last: true }, "3 sur 4 : la prochaine coûte");
  eq(q.trackLimits(0, 4), null, "remise à zéro : rien");
  eq(q.trackLimits(2, 0), null, "seuil inconnu : rien");
  // Rapport 1.0.10 : 0,25 point en jeu, l'ingénieur disait « 13 sur 24 » (pas bruts).
  const qp = new PenaltyTracker();
  eq(qp.trackLimits(0, 24, 4), null, "points : base");
  eq(qp.trackLimits(1, 24, 4), { kind: "trackLimits", count: 1, max: 24, points: 0.25, maxPoints: 6, last: false }, "1 pas = 0,25 point sur 6");
  eq(qp.trackLimits(5, 24, 4), { kind: "trackLimits", count: 5, max: 24, points: 1.25, maxPoints: 6, last: false }, "1,25 point : marge");
  eq(qp.trackLimits(13, 24, 4), { kind: "trackLimits", count: 13, max: 24, points: 3.25, maxPoints: 6, last: false }, "coupure de 8 pas, il en reste 11 : encore une de marge");
  eq(qp.trackLimits(20, 24, 4), { kind: "trackLimits", count: 20, max: 24, points: 5, maxPoints: 6, last: true }, "coupure de 7 pas, il en reste 4 : la prochaine coûte");
  eq(qp.trackLimits(24, 24, 4), null, "seuil atteint : la pénalité prend le relais");
  eq(fmtLimitPoints(0.25), "0.25", "format 0.25");
  eq(fmtLimitPoints(6), "6", "format entier");
  eq(fmtLimitPoints(1 / 3), "0.33", "format arrondi");
}

function pressures() {
  section("course — pressions");
  eq(formatPressure(185, "kPa"), "185", "kPa entier");
  eq(formatPressure(185, "bar"), "1.85", "bar au centième");
  eq(formatPressure(185, "psi"), "26.8", "psi au dixième");
  approx(convertPressure(100, "psi"), 14.5, 0.01, "conversion psi");
  const w = new PressureWatcher();
  const four = (fl: number) => [wheel({ pressure: fl }), wheel({ pressure: 180 }), wheel({ pressure: 175 }), wheel({ pressure: 175 })];
  for (let i = 0; i < 4; i++) eq(w.frame(i, four(155), 150), [], `perte non encore tenue (${i} s)`);
  eq(w.frame(5, four(155), 150), [0], "perte avant gauche tenue 5 s");
  eq(w.frame(6, four(155), 150), [], "dite une seule fois");
  w.frame(7, four(178), 150);
  for (let i = 8; i < 13; i++) w.frame(i, four(150), 150);
  eq(w.frame(13, four(150), 150), [0], "réarmée après retour à la normale");
  eq(w.frame(30, four(150), 30), [], "lent : pas de jugement");
  eq(w.frame(31, [wheel({ pressure: 100, flat: true }), wheel({}), wheel({}), wheel({})], 150), [], "crevaison franche ignorée ici");

  eq(outOfWindow([190, 175, 160, 170], { min: 165, max: 185 }), [{ wheel: 0, off: 5 }, { wheel: 2, off: -5 }], "hors fenêtre signé");
  const v = new PressureWatcher();
  for (let i = 0; i < 20; i++) v.frame(i, four(200), 150);
  eq(v.lap({ min: 170, max: 190 }), null, "1er tour : chauffe");
  for (let i = 0; i < 20; i++) v.frame(i, four(200), 150);
  eq(v.lap({ min: 170, max: 190 })?.map((x) => x.wheel), [0], "2e tour : bilan (avant gauche trop haute)");
  for (let i = 0; i < 20; i++) v.frame(i, four(200), 150);
  eq(v.lap({ min: 170, max: 190 }), null, "une fois par relais");
  v.resetStint();
  for (let i = 0; i < 20; i++) v.frame(i, four(180), 150);
  v.lap({ min: 170, max: 190 });
  for (let i = 0; i < 20; i++) v.frame(i, four(180), 150);
  eq(v.lap({ min: 170, max: 190 }), [], "nouveau relais : tout dans la fenêtre");
  eq(new PressureWatcher().lap(null), null, "sans fenêtre : rien");

  section("course — fuite lente : chute sous le maximum du relais");
  {
    // Essieu avant déjà asymétrique (circuit) : 172 / 180. Une fuite de 13 kPa sur l'avant
    // gauche ne fait que 21 kPa d'écart à la voisine… au bout de longtemps ; ici, 13 suffit.
    const lw = new PressureWatcher();
    const set = (fl: number, fr = 180, rl = 175, rr = 176) => [wheel({ pressure: fl }), wheel({ pressure: fr }), wheel({ pressure: rl }), wheel({ pressure: rr })];
    for (let i = 0; i < 10; i++) lw.frame(i, set(172), 150);
    for (let i = 10; i < 15; i++) eq(lw.frame(i, set(159), 150), [], `chute de 13 kPa pas encore tenue (${i})`);
    eq(lw.frame(15, set(159), 150), [0], "chute de 13 kPa tenue 5 s, les autres stables : fuite avant gauche");
    const cool = new PressureWatcher();
    for (let i = 0; i < 10; i++) cool.frame(i, set(180, 182, 178, 178), 150);
    let said: number[] = [];
    for (let i = 10; i < 30; i++) said = said.concat(cool.frame(i, set(165, 168, 163, 164), 150));
    eq(said, [], "toutes les roues baissent ensemble (refroidissement) : pas de fuite");
    const flick = new PressureWatcher();
    for (let i = 0; i < 10; i++) flick.frame(i, set(175), 150);
    for (let i = 10; i < 14; i++) flick.frame(i, set(160), 150);
    flick.frame(14, set(170), 150);
    for (let i = 15; i < 19; i++) eq(flick.frame(i, set(160), 150), [], "chute interrompue : le compte repart de zéro");
  }

  section("course — freins chauds par essieu");
  {
    const bw = new BrakeAxleWatcher();
    const lim = { hot: 850 };
    const lapOf = (f: number, r: number) => { for (let i = 0; i < 40; i++) bw.frame([f, f - 30, r, r]); };
    lapOf(890, 700);
    eq(bw.lap(lim, false), [], "1 tour à 890 °C devant : pas encore");
    lapOf(900, 700);
    eq(bw.lap(lim, false), ["front"], "2e tour au-dessus de 875 °C : freins avant");
    lapOf(900, 700);
    eq(bw.lap(lim, false), [], "dit une fois");
    lapOf(820, 700);
    bw.lap(lim, false);
    lapOf(900, 700);
    bw.lap(lim, false);
    lapOf(900, 700);
    eq(bw.lap(lim, false), ["front"], "réarmé après être repassé sous 850 °C");
    const pw = new BrakeAxleWatcher();
    for (let k = 0; k < 2; k++) { for (let i = 0; i < 40; i++) pw.frame([700, 700, 900, 900]); }
    for (let i = 0; i < 40; i++) pw.frame([700, 700, 900, 900]);
    eq(pw.lap(lim, true), [], "tour passé aux stands : ignoré");
    for (let i = 0; i < 40; i++) pw.frame([700, 700, 900, 900]);
    eq(pw.lap(lim, false), [], "un seul tour valide derrière");
    for (let i = 0; i < 40; i++) pw.frame([700, 700, 900, 900]);
    eq(pw.lap(lim, false), ["rear"], "deux tours valides : freins arrière");
    const few = new BrakeAxleWatcher();
    for (let i = 0; i < 5; i++) few.frame([950, 950, 950, 950]);
    eq(few.lap(lim, false), [], "trop peu d'échantillons : pas jugé");
  }
}

function frozen() {
  section("course — ordre figé et voiture de sécurité");
  const rules = (o: Partial<LiveRules>): LiveRules => ({
    stage: 4,
    pole_column: 0,
    safety_car_exists: true,
    safety_car_active: true,
    safety_car_laps: 1,
    safety_car_lap_dist: 1000,
    safety_car_speed: 30,
    pit_lane_start_dist: 0,
    yellow_flag_state: 0,
    yellow_flag_laps: 0,
    message: "",
    player_message: "",
    participants: [],
    ...o,
  });
  const standings = [
    st({ id: 1, driver: "Leader", is_player: false, total_laps: 5, lap_dist: 900 }),
    st({ id: 2, driver: "Moi", is_player: true, total_laps: 5, lap_dist: 700 }),
    st({ id: 3, driver: "Derrière", total_laps: 5, lap_dist: 600 }),
  ];
  const caution = rules({
    participants: [
      { id: 1, place: 1, relative_laps: 0, column: 0, position_assignment: 0, pits_open: false },
      { id: 2, place: 2, relative_laps: 0, column: 2, position_assignment: 1, pits_open: false },
      { id: 3, place: 3, relative_laps: 0, column: 0, position_assignment: 2, pits_open: false },
    ],
  });
  const s = frozenState({ rules: caution, standings, trackLength: 5000, yellowState: 2 });
  eq(s?.target, { kind: "car", id: 1, name: "Leader" }, "neutralisation : file unique, suivre la place précédente");
  eq(s?.column, null, "file unique : pas de colonne");
  eq(s?.gapM, 200, "écart à la cible");
  eq(frozenState({ rules: rules({ stage: 2, participants: caution.participants }), standings, trackLength: 5000, yellowState: 0 }), null, "course normale : rien");

  const formation = rules({
    stage: 1,
    participants: [
      { id: 1, place: 1, relative_laps: 0, column: 0, position_assignment: 0, pits_open: false },
      { id: 3, place: 2, relative_laps: 0, column: 2, position_assignment: 0, pits_open: false },
      { id: 2, place: 3, relative_laps: 0, column: 0, position_assignment: 1, pits_open: false },
    ],
  });
  const f = frozenState({ rules: formation, standings, trackLength: 5000, yellowState: 0 });
  eq(f?.target, { kind: "car", id: 1, name: "Leader" }, "formation : même colonne");
  eq(f?.column, "left", "colonne de gauche");
  eq(f?.slot, 2, "place 2 dans la colonne");

  const lead = rules({
    participants: [{ id: 2, place: 1, relative_laps: 0, column: 0, position_assignment: 0, pits_open: false }],
  });
  eq(frozenState({ rules: lead, standings, trackLength: 5000, yellowState: 2 })?.target, { kind: "sc" }, "en tête : la voiture de sécurité");

  const tr = new FrozenOrderTracker();
  const inp = (o: { rules: LiveRules; yellow: number; standings?: LiveStanding[] }) => ({
    rules: o.rules,
    standings: o.standings ?? standings,
    trackLength: 5000,
    yellowState: o.yellow,
  });
  const k = (evs: { kind: string }[]) => evs.map((e) => e.kind);
  eq(k(tr.update(0, inp({ rules: caution, yellow: 1 }))), ["scOut"], "voiture de sécurité en piste");
  eq(k(tr.update(1, inp({ rules: caution, yellow: 2 }))), ["pitsClosed"], "stands fermés");
  eq(k(tr.update(3.5, inp({ rules: caution, yellow: 2 }))), ["follow"], "cible tenue 2 s : « suis Leader »");
  eq(k(tr.update(4, inp({ rules: caution, yellow: 2 }))), [], "pas de redite");
  // Le joueur est devant sa cible → « laisse passer ».
  const ahead = standings.map((x) => (x.is_player ? { ...x, lap_dist: 950 } : x));
  tr.update(10, inp({ rules: caution, yellow: 2, standings: ahead }));
  eq(k(tr.update(12.5, inp({ rules: caution, yellow: 2, standings: ahead }))), ["allowPass"], "devant la cible : laisse passer");
  eq(k(tr.update(13, inp({ rules: caution, yellow: 5 }))), ["scIn"], "dernier tour de la voiture de sécurité");
  eq(k(tr.update(14, inp({ rules: rules({ stage: 2, safety_car_active: false }), yellow: 6 }))), ["restart"], "relance");
}

function pitTraffic() {
  section("course — box partagé et sortie des stands");
  eq(aheadDist(4900, 100, 5000), 200, "distance en avant à travers la ligne");
  eq(aheadDist(100, 4900, 5000), 4800, "et dans l'autre sens");
  const w = new PitTrafficWatcher();
  const frame = (t: number, me: Partial<LiveStanding>, mate: Partial<LiveStanding>, others: Partial<LiveStanding>[] = []) =>
    w.update(t, [st({ driver: "Moi", is_player: true, ...me }), st({ driver: "Equipier", ...mate }), ...others.map((o) => st(o))], 5000);
  // Le joueur s'arrête au box (4300 m), puis ressort à 4600 m.
  frame(0, { in_pits: true, pit_state: 2, lap_dist: 4250 }, { lap_dist: 2000 });
  frame(1, { in_pits: true, pit_state: 3, lap_dist: 4300 }, { lap_dist: 2050 });
  frame(2, { in_pits: true, pit_state: 4, lap_dist: 4500 }, { lap_dist: 2100 });
  frame(3, { in_pits: false, pit_state: 0, lap_dist: 4600 }, { lap_dist: 2150 });
  eq(w.box, 4300, "box du joueur appris");
  approx(w.exit ?? 0, 4600, 1, "sortie des stands apprise");
  // L'équipier s'arrête au même box.
  frame(10, { lap_dist: 1000 }, { in_pits: true, pit_state: 2, lap_dist: 4250 });
  frame(11, { lap_dist: 1050 }, { in_pits: true, pit_state: 3, lap_dist: 4301 });
  eq(w.boxSharers, ["Equipier"], "partage du box repéré");
  // Le joueur demande l'arrêt pendant que l'équipier est au box.
  const ev = frame(12, { lap_dist: 1100, pit_state: 1 }, { in_pits: true, pit_state: 3, lap_dist: 4301 });
  eq(ev, [{ kind: "boxOccupied", driver: "Equipier" }], "box occupé");
  // Le joueur ressort, une voiture arrive à 150 m de la sortie à 60 m/s.
  frame(20, { in_pits: true, pit_state: 3, lap_dist: 4300 }, { lap_dist: 2000 }, [{ driver: "Rapide", lap_dist: 4350 }]);
  const exitEv = frame(21, { in_pits: true, pit_state: 4, lap_dist: 4500 }, { lap_dist: 2000 }, [{ driver: "Rapide", lap_dist: 4410 }]);
  eq(exitEv, [{ kind: "exitTraffic", driver: "Rapide" }], "voiture qui arrive à la sortie");
  // En piste, le joueur approche de la sortie ; un rival en sort.
  const w2 = new PitTrafficWatcher();
  const f2 = (t: number, me: number, rival: Partial<LiveStanding>) =>
    w2.update(t, [st({ driver: "Moi", is_player: true, lap_dist: me }), st({ driver: "Rival", ...rival })], 5000);
  f2(0, 100, { in_pits: true, pit_state: 4, lap_dist: 590 });
  f2(1, 200, { in_pits: false, lap_dist: 600 }); // sortie apprise à 600 m
  // Autre voiture, vue pour la 1re fois dans la voie : vitesse encore inconnue.
  const g2 = (t: number, me: number, d: number) =>
    w2.update(t, [st({ driver: "Moi", is_player: true, lap_dist: me }), st({ driver: "Rival2", in_pits: true, pit_state: 4, lap_dist: d })], 5000);
  eq(g2(50, 300, 500), [], "vitesse du rival inconnue : on attend");
  eq(g2(51, 320, 520), [{ kind: "rivalExiting", driver: "Rival2" }], "rival qui sort devant");
  eq(g2(52, 340, 540), [], "une seule fois");
  // Médianes à cheval sur la ligne d'arrivée (stands sur la ligne droite de départ).
  eq(circularMedian([10, 15, 5395], 5400), 10, "médiane par-delà la ligne : pas 15");
  eq(circularMedian([5390, 5395, 10], 5400), 5395, "et dans l'autre sens");
  eq(circularMedian([5398, 4], 5400), 1, "deux passages de part et d'autre : au milieu");
  eq(circularMedian([300, 100, 200], 0), 200, "longueur inconnue : médiane ordinaire");
  eq(circularMedian([], 5400), null, "aucun passage");
  eq(loopGap(5399, 1, 5400), 2, "écart par-delà la ligne");
  const w3 = new PitTrafficWatcher();
  const f3 = (t: number, d: number, inPits: boolean) =>
    w3.update(t, [st({ driver: "Moi", is_player: true, lap_dist: 2000 }), st({ driver: "R", in_pits: inPits, lap_dist: d })], 5400);
  for (const [i, d] of [5395, 8, 12].entries()) {
    f3(i * 10, (d - 30 + 5400) % 5400, true);
    f3(i * 10 + 1, d, false);
  }
  eq(w3.exit, 8, "sortie apprise de part et d'autre de la ligne");
}

function endgame() {
  section("course — fin de course");
  eq(pushWindowLaps(13600), 1, "Le Mans : dernier tour");
  eq(pushWindowLaps(4000), 4, "circuit court : 4 tours");
  const field = [
    st({ driver: "Devant", class_position: 1, time_behind_leader: 0, last_lap_time: 101, best_lap_time: 100.5 }),
    st({ driver: "Moi", is_player: true, class_position: 2, time_behind_leader: 1.2, last_lap_time: 100.4, best_lap_time: 100.2 }),
    st({ driver: "Derriere", class_position: 3, time_behind_leader: 1.9, last_lap_time: 99.9, best_lap_time: 99.8 }),
  ];
  const w = new EndgameWatcher();
  eq(w.update(field, 10, 4000), [], "trop tôt");
  const calls = w.update(field, 3, 4000).map((c) => c.kind);
  eq(calls, ["attack", "defend"], "attaque possible et menace derrière");
  eq(w.update(field, 2, 4000), [], "une fois par course");
  const fin = expectedFinish(
    [
      st({ driver: "A", class_position: 1, total_laps: 20, lap_dist: 0, last_lap_time: 101, best_lap_time: 101 }),
      st({ driver: "Moi", is_player: true, class_position: 2, total_laps: 20, lap_dist: -50, last_lap_time: 99, best_lap_time: 99 }),
    ],
    4000,
    { remainingS: 1800 },
  );
  eq(fin, { pos: 1, of: 2 }, "plus rapide : finit devant");
}

function tyreEvents() {
  section("course — pneus sales et choc");
  const w = new TyreEventWatcher();
  const dirty = [wheel({ surface: 2 }), wheel({ surface: 3 }), wheel({}), wheel({})];
  eq(w.update(0, dirty, 120, false), [], "pas encore tenu");
  eq(w.update(0.5, dirty, 120, false), [{ kind: "dirty" }], "pneus sales");
  eq(w.update(0.6, dirty, 120, false), [], "anti-radotage");
  w.noteCrash(10);
  eq(w.update(10.5, undefined, 0, false), [], "sans roues : rien");
  w.update(11, [wheel({}), wheel({}), wheel({}), wheel({})], 2, false);
  eq(w.update(14.1, [wheel({}), wheel({}), wheel({}), wheel({})], 2, false), [{ kind: "crashCheck" }], "arrêté après un choc");
  eq(w.update(16, [wheel({}), wheel({}), wheel({}), wheel({})], 40, false), [{ kind: "crashResume" }], "reprise");
  // Choc puis arrêt au stand : pas de « ça va ? », ni en sortant du stand.
  const four = [wheel({}), wheel({}), wheel({}), wheel({})];
  w.noteCrash(30);
  w.update(31, four, 60, false);
  w.update(32, four, 0, true);
  eq(w.update(36, four, 0, true), [], "arrêté au stand après un choc : rien");
  eq(w.update(38, four, 0, false), [], "choc oublié après le stand");
  eq(w.update(42, four, 0, false), [], "toujours rien à l'arrêt");
  eq(w.update(44, four, 60, false), [], "ni reprise");
}

function stopBrief() {
  section("course — annonce de l'arrêt à l'entrée des stands");
  const menu = [
    { name: "VIRTUAL ENERGY:", text: "100%" },
    { name: "FUEL:", text: "No Change" },
    { name: "TIRES:", text: "Medium" },
    { name: "DAMAGE:", text: "Repair All" },
  ];
  eq(stopTasks(menu), ["repair", "tyres4", "energy"], "réparations, 4 pneus, énergie");
  eq(stopTasks([{ name: "FUEL:", text: "+20.0L" }, { name: "TIRES:", text: "No Change" }, { name: "DAMAGE:", text: "Do Not Repair" }]), ["fuel"], "carburant seul");
  eq(stopTasks([{ name: "FL TIRE:", text: "Hard" }, { name: "FR TIRE:", text: "Hard" }, { name: "RL TIRE:", text: "No Change" }, { name: "RR TIRE:", text: "No Change" }]), ["tyres2"], "deux pneus");
  eq(stopBriefing(2, menu), null, "menu vide (~2 s) : rien");
  eq(stopBriefing(null, menu), null, "durée inconnue : rien");
  eq(stopBriefing(86.4, menu), { seconds: 86, tasks: ["repair", "tyres4", "energy"] }, "86 s annoncées");
  const g = new StopBriefGate();
  eq(g.update(1, false), false, "demande seule : pas encore");
  eq(g.update(2, true), true, "entrée de la voie : annonce due");
  eq(g.update(2, true), true, "durée pas encore lue : on réessaie");
  g.markDone();
  eq(g.update(3, true), false, "une seule fois par passage");
  eq(g.update(4, true), false, "sortie : rien");
  g.update(0, false);
  eq(g.update(2, true), true, "passage suivant : à nouveau");
}

function pitVoice() {
  section("course — menu des stands à la voix");
  const menu: PitMenuItem[] = [
    { name: "VIRTUAL ENERGY:", current: 0, options: ["No Change", "40% 8.1 laps", "60% 12.1 laps", "100% 20.2 laps"] },
    { name: "TIRES:", current: 0, options: ["No Change", "Medium", "Hard", "Wet"] },
    { name: "DAMAGE:", current: 0, options: ["Do Not Repair", "Repair Body", "Repair All"] },
    { name: "STOP/GO", current: 0, options: ["NO", "YES"] },
  ];
  eq(planPitCommand("pitFuelEnd", menu, { energyNeed: 0.55 }), { changes: [{ name: "VIRTUAL ENERGY:", index: 2, label: "60% 12.1 laps" }] }, "énergie pour finir : 60 %");
  eq(planPitCommand("pitEnergy", menu, { amount: 85 }), { changes: [{ name: "VIRTUAL ENERGY:", index: 3, label: "100% 20.2 laps" }] }, "énergie 85 → 100 %");
  eq(planPitCommand("pitTyresAll", menu, { compound: "Hard" }), { changes: [{ name: "TIRES:", index: 2, label: "Hard" }] }, "4 pneus, gomme montée");
  eq(planPitCommand("pitTyresNone", menu), { changes: [{ name: "TIRES:", index: 0, label: "No Change" }] }, "pas de pneus");
  eq(planPitCommand("pitWet", menu), { changes: [{ name: "TIRES:", index: 3, label: "Wet" }] }, "pneus pluie");
  eq(planPitCommand("pitDry", menu, { compound: "Wet" }), { changes: [{ name: "TIRES:", index: 1, label: "Medium" }] }, "slicks depuis la pluie : medium");
  eq(planPitCommand("pitRepairAll", menu), { changes: [{ name: "DAMAGE:", index: 2, label: "Repair All" }] }, "répare tout");
  eq(planPitCommand("pitRepairBody", menu), { changes: [{ name: "DAMAGE:", index: 1, label: "Repair Body" }] }, "carrosserie");
  eq(planPitCommand("pitRepairNone", menu), { changes: [{ name: "DAMAGE:", index: 0, label: "Do Not Repair" }] }, "rien");
  eq(planPitCommand("pitServePenalty", menu), { changes: [{ name: "STOP/GO", index: 1, label: "YES" }] }, "purger la pénalité");
  eq(planPitCommand("pitFuelAdd", menu, { amount: 20 }), { error: "noItem" }, "pas d'élément carburant");
  eq(planPitCommand("pitTyresFront", [], {}), { error: "noData" }, "menu vide");

  const fuelMenu: PitMenuItem[] = [
    { name: "FUEL:", current: 0, options: ["+ 0.0L", "+ 10.0L", "+ 20.0L", "+ 30.0L"] },
    { name: "F TIRES:", current: 0, options: ["No Change", "Soft", "Medium"] },
    { name: "R TIRES:", current: 0, options: ["No Change", "Soft", "Medium"] },
  ];
  eq(planPitCommand("pitFuelAdd", fuelMenu, { amount: 15 }), { changes: [{ name: "FUEL:", index: 2, label: "+ 20.0L" }] }, "relatif : +15 → +20");
  eq(planPitCommand("pitFuelEnd", fuelMenu, { fuelNeedL: 25, fuelNow: 10 }), { changes: [{ name: "FUEL:", index: 3, label: "+ 30.0L" }] }, "relatif : besoin 25 L");
  eq(planPitCommand("pitTyresFront", fuelMenu, { compound: "Medium" }), { changes: [{ name: "F TIRES:", index: 2, label: "Medium" }] }, "avant seulement");
  const abs: PitMenuItem[] = [{ name: "FUEL:", current: 0, options: ["40l/18 laps", "60l/27 laps", "80l/37 laps"] }];
  eq(planPitCommand("pitFuelEnd", abs, { fuelNeedL: 30, fuelNow: 20 }), { changes: [{ name: "FUEL:", index: 1, label: "60l/27 laps" }] }, "absolu : niveau = bord + besoin");
  eq(leadingNumber("75l/37 laps"), 75, "nombre en tête");
  eq(amountFrom("ajoute 20 litres"), 20, "quantité citée");
  eq(amountFrom("energie a 85 pour cent"), 85, "pourcentage cité");
  const t = ((k: string, o?: Record<string, unknown>) => `${k}:${o?.v ?? ""}`) as unknown as Tr;
  ok(describeMenu(menu, t as never).includes("live.pitPlanEnergy:No Change"), "plan d'arrêt lu");

  section("course — commandes vocales du stand (routeur)");
  eq(parsePitCommand("plein jusqu a la fin", "fr"), "pitFuelEnd", "FR plein jusqu'à la fin");
  eq(parsePitCommand("ajoute 20 litres", "fr"), "pitFuelAdd", "FR ajoute 20 litres");
  eq(parsePitCommand("change les quatre pneus", "fr"), "pitTyresAll", "FR quatre pneus");
  eq(parsePitCommand("mets des pneus pluie", "fr"), "pitWet", "FR pneus pluie");
  eq(parsePitCommand("repare tout", "fr"), "pitRepairAll", "FR répare tout");
  eq(parsePitCommand("purge la penalite", "fr"), "pitServePenalty", "FR purge la pénalité");
  eq(parsePitCommand("j ai purge ma penalite", "fr"), null, "FR question : jamais une commande");
  eq(parsePitCommand("faut il changer les pneus", "fr"), null, "FR question pneus : pas une commande");
  eq(parsePitCommand("fuel to the end", "en"), "pitFuelEnd", "EN fuel to the end");
  eq(parsePitCommand("change all four tyres", "en"), "pitTyresAll", "EN four tyres");
  eq(parsePitCommand("do i need new tyres", "en"), null, "EN question");
  eq(parsePitCommand("repara todo", "es"), "pitRepairAll", "ES repara todo");
  eq(parsePitCommand("alles reparieren", "de"), "pitRepairAll", "DE alles reparieren");
  eq(parsePitCommand("ripara tutto", "it"), "pitRepairAll", "IT ripara tutto");
  eq(route("ajoute 20 litres", "fr").intent, "pitFuelAdd", "routé en commande");
  eq(route("quelles sont mes pressions", "fr").intent, "pressures", "FR pressions");
  eq(route("what are my pressures", "en").intent, "pressures", "EN pressures");
  eq(route("est ce que j ai une penalite", "fr").intent, "penaltyStatus", "FR pénalité ?");
  eq(route("where will i finish", "en").intent, "finishPosition", "EN finish");
  // « Je finis combien ? » (01/01) : incompris, et « je finis à quelle place ? » donnait la place du moment.
  for (const [l, q] of [["fr", "je finis combien ?"], ["fr", "je vais finir combien ?"], ["fr", "je finis à quelle place ?"], ["fr", "je vais terminer où ?"],
    ["en", "what position will I finish?"], ["es", "¿en qué puesto termino?"], ["de", "auf welchem Platz lande ich?"], ["it", "in che posizione finisco?"], ["pt", "em que lugar acabo?"]]) {
    eq(route(q, l).intent, "finishPosition", `${l} « ${q} » : place à l'arrivée`);
  }
  for (const [q, want] of [["je suis combien ?", "position"], ["combien de tours pour finir ?", "remaining"], ["combien d'essence pour finir ?", "fuel"], ["je finis dans combien de tours ?", "remaining"]]) {
    eq(route(q, "fr").intent, want, `« ${q} » : inchangé`);
  }
  eq(route("reveille moi a 14 h 30", "fr").intent, "alarm", "FR réveil");
  eq(route("note pour ce virage freine au panneau 100", "fr").intent, "voiceNote", "FR note vocale");
  eq(route("combien d essence", "fr").intent, "fuel", "question carburant inchangée");
}

function alarm() {
  section("course — réveil radio");
  const now = new Date(2026, 9, 18, 14, 0, 0).getTime();
  eq(parseAlarm("dans 20 minutes", now)?.at, now + 20 * 60_000, "dans 20 minutes");
  eq(parseAlarm("in 2 hours", now)?.at, now + 2 * 3_600_000, "in 2 hours");
  eq(new Date(parseAlarm("reveille moi a 14 h 30", now)!.at).getHours(), 14, "à 14 h 30 : heure");
  eq(new Date(parseAlarm("reveille moi a 14 h 30", now)!.at).getMinutes(), 30, "à 14 h 30 : minutes");
  ok(parseAlarm("reveille moi a 9 h", now)!.at > now, "heure passée : demain");
  eq(parseAlarm("reveille moi", now), null, "sans heure");
  const c = new AlarmClock();
  c.add({ at: now + 1000, label: "a" });
  c.add({ at: now + 1500, label: "doublon" });
  eq(c.pending.length, 1, "doublon ignoré");
  eq(c.due(now), [], "pas encore");
  eq(c.due(now + 2000).map((a) => a.label), ["a"], "échue");
  eq(c.pending.length, 0, "retirée");
}

function coexistAndCorners() {
  section("course — cohabitation");
  const c = (key: string): Candidate => ({ key, text: key, prio: "normal" });
  const cands = [c("flag:yellow"), c("pit:box"), c("forecast:soon"), c("gap:ahead"), c("battery:critical"), c("sc:out")];
  eq(coexistFilter(cands, false).length, 6, "inactif : tout passe");
  eq(coexistFilter(cands, true).map((x) => x.key), ["pit:box", "forecast:soon", "battery:critical"], "actif : stratégie, météo, batterie gardées");
  ok(overlapsOtherEngineer("penalty"), "pénalités en doublon");
  // Voix du jeu (profil LMU) : directeur de course 1.5 et spotter.
  eq(gameVoicesOn({ raceDirectorAudio: 2, spotterDetail: 2, spotterVolume: 0.7 }), { director: true, directorFull: true, spotter: true }, "les deux parlent");
  eq(gameVoicesOn({ raceDirectorAudio: 0, spotterDetail: 2, spotterVolume: 0 }), { director: false, directorFull: false, spotter: false }, "spotter au volume zéro = coupé");
  eq(gameVoicesOn({ raceDirectorAudio: null, spotterDetail: 0, spotterVolume: null }), { director: false, directorFull: false, spotter: false }, "réglages absents ou à zéro");
  eq(gameVoicesOn({ raceDirectorAudio: 0, spotterDetail: 2, spotterVolume: 0.7 }), { director: false, directorFull: false, spotter: false }, "directeur coupé : le spotter se tait aussi");
  // Cohabitation avec le directeur de course du jeu : il garde ses annonces, l'app le reste.
  const rd = [c("flag:yellow"), c("penalty"), c("pen:served"), c("limits:3"), c("limits:pace"), c("msg:wrongWay"), c("msg:oneLapStopGo"), c("pit:box"), c("sector:clear:2"), c("formation")];
  eq(gameVoicesFilter(rd, false).length, rd.length, "directeur muet : tout passe");
  eq(
    gameVoicesFilter(rd, true).map((x) => x.key),
    ["pen:served", "limits:pace", "msg:oneLapStopGo", "pit:box", "formation"],
    "directeur actif : pas de doublon sur pénalité, limites et DQ ; purge, rythme, stratégie et briefing gardés",
  );
  ok(
    overlapsGameDirector("penalty") && overlapsGameDirector("msg:dq") && overlapsGameDirector("limits:3"),
    "directeur actif : pénalité, disqualification et avertissement de limites sont à lui",
  );
  ok(
    overlapsGameDirector("pen:served") === false && overlapsGameDirector("limits:pace") === false,
    "la confirmation de purge et le rythme des coupures restent à l'app",
  );
  eq(gameVoicesOn({ raceDirectorAudio: 1, spotterDetail: 0, spotterVolume: 1 }).directorFull, false, "directeur limité : pas « complet »");
  eq(
    gameVoicesFilter(rd, true, false).map((x) => x.key),
    ["pen:served", "limits:3", "limits:pace", "msg:oneLapStopGo", "pit:box", "formation"],
    "directeur limité : le jeu ne dit pas les limites de piste, l'app les garde",
  );
  ok(!overlapsGameDirector("limits:3", false) && overlapsGameDirector("penalty", false), "limité : limites à l'app, pénalité au jeu");
  ok(overlapsGameDirector("blue:Dupont") && overlapsGameDirector("race:start") && overlapsGameDirector("weather:grip"), "bleu nommé, décompte, piste glissante");
  ok(!overlapsGameDirector("weather:rain") && !overlapsGameDirector("race:debrief"), "météo à venir et bilan gardés");

  section("course — noms de virages");
  eq(apexFromUid("c1234"), 1234, "sommet depuis l'identifiant");
  eq(apexFromUid("x"), null, "identifiant inconnu");
  const list = [
    { dist: 300, n: "1", name: "La Source" },
    { dist: 4950, n: "19", name: null },
  ];
  eq(nearestCorner(list, 340, 5000)?.n, "1", "repère le plus proche");
  eq(nearestCorner(list, 20, 5000)?.n, "19", "à travers la ligne");
  eq(nearestCorner(list, 2000, 5000), null, "trop loin : rien");
  eq(spokenCorner(list[0]), "La Source", "le nom seul quand il existe (choix de Cris, 2026-12-18)");
  eq(spokenCorner(list[1]), "19", "numéro seul");
  // Bug relevé en comparant aux repères d'un autre outil : « carlos pace »
  // contient « spa » → Interlagos prenait la fiche de Spa.
  ok(cornerTableFor("Autodromo Jose Carlos Pace")?.match.includes("interlagos") ?? false, "Interlagos : sa propre fiche");
  ok(cornerTableFor("Circuit de Spa-Francorchamps")?.match.includes("francorchamps") ?? false, "Spa : toujours la sienne");
  ok(cornerTableFor("Circuit de la Sarthe")?.match.includes("sarthe") ?? false, "Le Mans : sa propre fiche");
}

function spotterAndSettings() {
  section("course — spotter : longueur selon la classe");
  const car = { lat: -2.5, lon: 4.8, dv: 0, id: 7 };
  eq(occupiedSides([car], { left: false, right: false }).left, false, "4,8 m devant : hors chevauchement (référence)");
  eq(occupiedSides([car], { left: false, right: false }, () => 5.0).left, true, "voitures longues : chevauchement");
  eq(carLengthOf("Hypercar"), 5.0, "Hypercar ≈ 5 m");
  eq(carLengthOf("LMP2_ELMS"), 4.75, "LMP2 ≈ 4,75 m");
  eq(carLengthOf("LMGT3"), 4.6, "GT ≈ 4,6 m");
  eq(carLengthOf(undefined), 4.6, "classe inconnue : 4,6 m");
  eq(pairLength("Hypercar", "LMGT3"), 4.8, "Hypercar à côté d'une GT3 : 4,8 m");
  const s = new ProximitySpotter();
  const side = [{ lat: -2.5, lon: 0, dv: 0 }];
  s.update(side, 40, true, 0);
  eq(s.update(side, 40, true, 0.05), "left", "voiture à gauche après 2 trames");
  s.update([], 40, true, 0.1);
  eq(s.update([], 40, true, 0.15), "clear", "« libre » après 2 trames");
  eq(new ProximitySpotter().update(side, 9, true, 0), null, "sous 36 km/h : muet");
  const h = new ProximitySpotter();
  const hyper = (c: { id?: number }) => pairLength("Hypercar", c.id === 7 ? "Hypercar" : "LMGT3");
  h.update([car], 40, true, 0, hyper);
  eq(h.update([car], 40, true, 0.05, hyper), "left", "Hypercar à 4,8 m à côté d'une Hypercar : annoncée");

  section("course — réglages stockés");
  eq(parseExtras(null), DEFAULT_EXTRAS, "défauts");
  eq(parseExtras('{"pressure":false,"x":true}').pressure, false, "valeur lue");
  eq(parseExtras("{abîmé").pressure, true, "JSON abîmé : défauts");
  eq(parsePressureWindows('{"GT3":{"min":170,"max":190},"bad":{"min":200,"max":100}}'), { GT3: { min: 170, max: 190 } }, "fenêtres valides seulement");
  eq(parseWheelActions('{"mute":{"kind":"winmm","joy":0,"button":3,"label":"B3"},"bad":1}'), { mute: { kind: "winmm", joy: 0, button: 3, label: "B3" } }, "liaisons de volant");

  section("course — notes vocales");
  const corners = [300, 1200, 3000];
  eq(cornerForNote(corners, 1000, 4000), 2, "prochain virage proche");
  eq(cornerForNote(corners, 1500, 4000), 2, "sinon le dernier passé");
  eq(cornerForNote([], 0, 4000), null, "sans virage");
  eq(noteDue(corners, new Set([2]), 1000, 4000, 70), 2, "note due ~3 s avant");
  eq(noteDue(corners, new Set([2]), 600, 4000, 70), null, "trop tôt");
  eq(noteDue(corners, new Set([3]), 1000, 4000, 70), null, "virage sans note");
}

function watch1202() {
  section("course — ordre du menu relu avant écriture");
  const change = [{ name: "FUEL:", index: 3, label: "75L" }];
  const b = new PitOrderBook();
  eq(b.take(10), { kind: "none" }, "aucun ordre : rien");
  b.open({ changes: change, lap: 5, at: 10 });
  ok(b.waiting, "ordre en attente");
  eq(b.take(20), { kind: "go", changes: change }, "« oui » dans le délai : écrit");
  ok(!b.waiting, "ordre retiré après le oui");
  b.open({ changes: change, lap: 5, at: 10 });
  eq(b.take(10 + PIT_ORDER_TTL_S + 1), { kind: "stale" }, "délai dépassé : périmé");
  b.open({ changes: change, lap: 5, at: 10 });
  eq(b.take(15), { kind: "go", changes: change }, "tour bouclé ou voie des stands entre l'ordre et le oui : écrit quand même");
  b.open({ changes: change, lap: 5, at: 10 });
  ok(b.cancel() && !b.waiting, "« non » : abandonné");
  b.open({ changes: [], lap: 5, at: 10 });
  ok(!b.waiting, "ordre vide ignoré");

  section("course — arrêt sous neutralisation");
  const base = { pitsClosed: false, required: true, rangeLaps: 6, lapsLeft: 20, fullStintLaps: 20 };
  eq(cautionPitAdvice(base), "box", "un arrêt dû, le plein va au bout : rentre");
  eq(cautionPitAdvice({ ...base, lapsLeft: 30 }), "box", "même nombre d'arrêts en rentrant maintenant : rentre");
  // 41 tours : un tour pour rentrer, puis 40 = deux pleins ; attendre coûte aussi deux arrêts (audit 2026-12-22, C-01).
  eq(cautionPitAdvice({ ...base, lapsLeft: 41 }), "box", "le tour de rentrée ne compte pas dans le plein");
  eq(cautionPitAdvice({ ...base, lapsLeft: 42 }), "stay", "rentrer maintenant coûterait un arrêt de plus");
  eq(cautionPitAdvice({ ...base, required: false, rangeLaps: 25 }), "stay", "autonomie suffisante : reste");
  eq(cautionPitAdvice({ ...base, pitsClosed: true }), null, "stands fermés : rien");
  eq(cautionPitAdvice({ ...base, fullStintLaps: null }), null, "relais à plein inconnu : rien");
  eq(cautionPitAdvice({ ...base, lapsLeft: null }), null, "tours restants inconnus : rien");
  eq(cautionPitAdvice({ ...base, lapsLeft: 21, rangeLaps: 1.2 }), "box", "carburant critique : jamais « reste dehors » après « box box »");
  eq(cautionPitAdvice({ ...base, lapsLeft: 22, rangeLaps: 3 }), "stay", "autonomie confortable : le calcul d'arrêts décide");

  section("radio — bouton, micro, rivaux, dialogue, spotter");
  ok(PttGuard.accidental(120), "appui de 120 ms : accidentel");
  ok(!PttGuard.accidental(600), "appui de 600 ms : volontaire");
  {
    const g = new PttGuard();
    eq(g.capture(0, 2), false, "1er appui muet : rien encore");
    eq(g.capture(0, 2), true, "2e appui muet : « micro muet » dit");
    eq(g.capture(0, 2), false, "… une seule fois");
    eq(g.capture(0.4, 2), false, "le micro capte : réarmé");
    eq(g.capture(0, 0.5), false, "appui court muet : non compté");
    eq(g.failure(), false, "1er échec d'écoute : rien");
    eq(g.failure(), true, "2e échec : « écoute en panne » dit");
  }
  ok(isHandsFreeMic("Casque (WH-1000XM4 Hands-Free AG Audio)"), "micro Bluetooth mains libres reconnu");
  ok(isHandsFreeMic("Headset (Jabra Elite)"), "« Headset (…) » : profil mains libres");
  ok(!isHandsFreeMic("Microphone (Blue Yeti)"), "micro USB : non");
  {
    const me = st({ id: 4, driver: "Moi", is_player: true, class_position: 4, position: 4 });
    const w = new RivalPenaltyWatch();
    const rivals = (n: number) => [me, st({ id: 5, driver: n > 1 ? "Relayeur" : "Paul Martin", class_position: 5, position: 5, num_penalties: Math.min(n, 1) }), st({ id: 9, driver: "Loin", class_position: 9, position: 9, num_penalties: Math.min(n, 1) })];
    eq(w.update(rivals(0), me).length, 0, "1re lecture : mémorise seulement");
    const got = w.update(rivals(1), me);
    eq(got.map((x) => x.driver), ["Paul Martin"], "pénalité du rival direct (P5) annoncée, pas celle de P9");
    eq(w.update(rivals(1), me).length, 0, "même compteur : rien de plus");
    eq(w.update(rivals(2), me).length, 0, "relais (autre nom, même voiture) : pas de fausse pénalité");
    const next = nextRival([st({ driver: "Devant", class_position: 3, time_behind_leader: 10 }), { ...me, time_behind_leader: 11.8 }], { ...me, time_behind_leader: 11.8 });
    approx(next?.gap ?? 0, 1.8, 0.01, "place gagnée : la suivante à 1,8 s");
    eq(nextRival([st({ driver: "Loin", class_position: 3, time_behind_leader: 0 }), { ...me, time_behind_leader: 12 }], { ...me, time_behind_leader: 12 }), null, "trop loin : non nommée");
  }
  eq(splitQuestions("combien d essence et l ecart devant", "fr"), ["combien d essence", "l ecart devant"], "deux questions : découpées sur « et »");
  eq(splitQuestions("combien d essence", "fr"), null, "une question : pas de découpe");
  eq(followUp("et la 7", "fr"), "la 7", "reprise « et la 7 ? »");
  eq(followUp("combien d essence", "fr"), null, "pas une reprise");
  ok(hasPronoun("il est a combien", "fr"), "pronom « il »");
  {
    const d = { standings: [st({ driver: "Max Verstappen", class_position: 2 }), st({ driver: "Lewis Hamilton", class_position: 3 })] } as unknown as LiveData;
    eq(fuzzyCited(d, "ecart avec verstapen")?.driver, "Max Verstappen", "nom mal dicté retrouvé");
    eq(fuzzyCited(d, "ecart avec voiture devant"), null, "mots courants : aucune correction");
  }
  eq(route("coupe le spotter", "fr").intent, "spotterOff", "« coupe le spotter »");
  eq(route("remets le spotter", "fr").intent, "spotterOn", "« remets le spotter »");
  eq(route("spotter seulement au depart", "fr").intent, "spotterStart", "« spotter seulement au départ »");
  eq(route("turn off the spotter", "en").intent, "spotterOff", "en : spotter off");
  eq(route("laisse moi rouler", "fr").intent, "coachLess", "« laisse-moi rouler » : coach discret");
  eq(route("coach me more", "en").intent, "coachMore", "en : coach me more");
  ok(route("la pluie arrive et je suis en slicks", "fr").intent !== "pitOrder", "constat « la pluie arrive » : pas un ordre de stand");
  ok(route("la benzina e sufficiente fino alla fine", "it").intent !== "pitOrder", "it : constat carburant, pas un ordre");
  eq(route("mets des pneus pluie", "fr").intent, "pitWet", "l'ordre « pneus pluie » reste un ordre");
  eq(route("meno consigli", "it").intent, "coachLess", "it : « meno consigli »");
  {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const p1 = new RadioPolicy(store);
    p1.muteTopic("weather");
    p1.muteTopic("gaps", 12);
    const p2 = new RadioPolicy(store);
    eq(p2.mutedTopicList(), ["weather"], "sujet coupé sans fin retenu d'une course à l'autre, pas celui à durée");
    p2.setRegime("battle", 5, 0);
    p2.setRegime("normal", 8, 0);
    eq(new RadioPolicy(store).mutedTopicList(), ["weather"], "fin automatique d'un régime : les sujets coupés restent");
    p2.clearTopics();
    eq(new RadioPolicy(store).mutedTopicList(), [], "« reprends les annonces » : sujets rouverts");
  }

  section("menu « Ce que dit ton ingénieur »");
  {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const pol = new RadioPolicy(store);
    const ctx = { nowS: 1000, lap: 12, isRace: false, racing: true, finished: false, inPits: false, remainingS: null, lapsLeft: null, pitstops: 0, nearestGapS: Infinity, phases: false, budgets: false } as unknown as PolicyCtx;
    const c = (key: string, prio = "normal") => ({ key, text: key, prio }) as unknown as Candidate;
    const said = (...keys: string[]) => pol.filter(keys.map((k) => c(k)), ctx).map((x) => x.key);
    const rev = radioSettingsBus.rev();
    pol.setTopicEnabled("delta", false);
    ok(radioSettingsBus.rev() > rev, "le menu est prévenu d'un changement");
    eq(said("delta", "lap:time", "sector:worst:2"), ["lap:time", "sector:worst:2"], "delta coupé : chronos et secteurs restent");
    pol.setTopicEnabled("sectors", false);
    eq(said("sector:weak", "lap:bestsector", "sector:yellow:2", "sector:clear:2"), ["sector:yellow:2", "sector:clear:2"], "secteurs coupés : un jaune de secteur passe");
    pol.muteTopic("laptimes");
    eq(said("lap:time", "fastest", "lap:cancelled"), ["lap:cancelled"], "chronos coupés à la voix : tour annulé toujours dit");
    eq(said("sector:yellow:1"), ["sector:yellow:1"], "chronos coupés : un jaune de secteur passe");
    pol.setTopicEnabled("traffic", false);
    eq(said("faster:Martin", "traffic:pack", "blue:Martin", "vigie:wait"), ["blue:Martin", "vigie:wait"], "trafic coupé : bleu et retour en piste restent");
    pol.setTopicEnabled("fuel", false);
    eq(said("fuel:refuel", "fuel:laps", "battery:critical"), ["fuel:laps", "battery:critical"], "carburant coupé : panne proche toujours dite");
    pol.setTopicEnabled("penalties", false);
    eq(said("limits:3", "penalty", "pen:served"), ["penalty", "pen:served"], "limites coupées : ma pénalité toujours dite");
    pol.clearTopics();
    eq(pol.mutedTopicList().sort(), ["delta", "fuel", "penalties", "sectors", "traffic"], "« reprends les annonces » ne recoche pas le menu");
    eq(new RadioPolicy(store).mutedTopicList().length, 5, "choix du menu retenus");
    pol.muteTopic("weather");
    pol.setTopicEnabled("weather", true);
    ok(!pol.mutedTopicList().includes("weather"), "cocher rouvre un sujet coupé à la voix");

    eq(Object.values(CALL_TYPE_EXTRAS).flat().sort(), [...RADIO_EXTRAS].sort(), "chaque annonce au choix est rangée une seule fois");
    ok(CALL_TYPES.filter(isTopicType).length === RADIO_TOPICS.length, "chaque sujet a sa ligne");
    eq(lapChoice({}, false), "auto", "chronos : auto par défaut");
    eq(lapChoice({ practice: "best", quali: "best", race: "best" }, false), "best", "records partout");
    eq(lapChoice({ practice: "best" }, false), null, "choix différents par séance");
    eq(lapChoice({ practice: "best", quali: "best", race: "best" }, true), "none", "sujet coupé : aucun");
    eq(topicOf("no more delta times"), "delta", "en : delta");
    eq(topicOf("ne me parle plus du trafic"), "traffic", "fr : trafic");
    eq(topicOf("ne me parle plus des secteurs"), "sectors", "fr : secteurs");
    eq(topicOf("stop talking about track limits"), "penalties", "en : track limits");
  }

  section("questions non reconnues, tours, énergie, prompt");
  {
    const rt = (q: string, l = "fr") => route(q, l).intent;
    eq(rt("on est a quel tour"), "lapsDone", "« on est à quel tour »");
    eq(rt("what lap is it", "en"), "lapsDone", "en : what lap is it");
    eq(rt("a che giro siamo", "it"), "lapsDone", "it : a che giro siamo");
    eq(rt("j ai combien d avance"), "gap", "« j'ai combien d'avance »");
    eq(rt("how far ahead am i", "en"), "gap", "en : how far ahead");
    eq(rt("on est en tete"), "position", "« on est en tête ? » : ma position");
    eq(rt("qui est en tete"), "classLeader", "« qui est en tête » : toujours le leader");
    eq(rt("where s the 7", "en"), "carInfo", "en : where's the 7");
    eq(rt("il est ou le 7"), "carInfo", "« il est où le 7 »");
    ok(asksCurrentLap("on est a quel tour") && !asksCurrentLap("combien de tours j ai fait"), "quel tour ≠ tours faits");
    const sc = { max_laps: 30 } as LiveData["session"];
    eq(raceLapsLeft(sc, 20, 0), 10, "course au tour : 10 restants");
    eq(raceLapsLeft(sc, 20, 1), 9, "un tour de retard : un de moins");
    eq(raceLapsLeft({ max_laps: 0 } as LiveData["session"], 20, 1), null, "course au temps : null");
    eq(parsePitOrder(route("change 2 pneus", "fr").norm, "fr")?.tyres?.axleUnclear, true, "« change 2 pneus » : essieu demandé");
    eq(parsePitOrder(route("change les 2 pneus avant", "fr").norm, "fr")?.tyres?.axleUnclear, undefined, "« 2 pneus avant » : clair");
    ok(!("coachMe" in aiTopicChoices()) && !("rateWrong" in aiTopicChoices()) && "fuel" in aiTopicChoices(), "sujets choisis par l'IA : données seulement");
    ok(mayPickTopic("on en est ou") && !mayPickTopic("ok"), "tri : questions courtes seulement");
    eq(fillPromptVars("Appelle-moi {{pilote}} en {{ voiture }}, {{inconnue}}", { pilote: "Cris", voiture: "" }), "Appelle-moi Cris en ?, {{inconnue}}", "variables du prompt");
    eq(questionKind("comment je freine au virage 3"), "driving", "sujet pilotage");
    eq(questionKind("on rentre au stand ou on tient"), "strategy", "sujet stratégie");
    eq(questionKind("je monte l aileron"), "setup", "sujet setup");
    eq(questionKind("bonjour"), "general", "sujet général");
    ok(asksDetail("explique moi pourquoi je perds") && !asksDetail("mon ecart"), "détail demandé");
    const msg = voiceUserMessage({ question: "q", contextText: "c", lang: "fr", radio: true, brief: "Topic: setup.", detail: true });
    ok(msg.includes("Topic: setup.") && msg.includes("3 à 6 phrases"), "message : consigne du sujet et mode détaillé");
  }

  section("IA : voiture visée, oui à sa question, hors séance");
  {
    eq(wrongTarget("La 12 est à 2,3 s.", "où est la 7"), "12", "réponse sur la 12 à une question sur la 7 : écartée");
    eq(wrongTarget("La 7 est P3, 2 s derrière la 12.", "où est la 7"), null, "la bonne voiture citée : gardée");
    eq(pastLapAsked("pourquoi j'ai perdu du temps au tour 5"), 5, "tour passé : FR");
    eq(pastLapAsked("pourquoi j'étais lent au 3e tour"), 3, "tour passé : ordinal");
    eq(pastLapAsked("why was lap 12 so slow"), 12, "tour passé : EN");
    eq(pastLapAsked("warum war runde 4 langsam"), 4, "tour passé : DE");
    eq(pastLapAsked("pourquoi j'ai 2 tours de retard"), null, "« 2 tours de retard » n'est pas un tour passé");
    eq(pastLapAsked("why am I 3 laps down"), null, "« 3 laps down » n'est pas un tour passé");
    eq(pastLapAsked("combien au tour 5"), null, "sans « pourquoi » : rien");
    eq(askedCar("où est la 7"), "7", "voiture visée pour le repli ciblé");
    eq(wrongTarget("La 12 te reprend 0,3 s", "mon écart"), null, "question sans voiture : pas de contrôle");
    const now = 1_000_000;
    eq(pendingAiQuestion(now, [{ q: "q", a: "Tu veux qu'on passe aux Medium ?", at: now - 5000, clarify: false }]), "Tu veux qu'on passe aux Medium ?", "question de l'IA ouverte");
    eq(pendingAiQuestion(now, [{ q: "q", a: "Tu veux qu'on passe aux Medium ?", at: now - 90_000, clarify: false }]), null, "trop vieille");
    eq(pendingAiQuestion(now, [{ q: "q", a: "Garde tes Medium.", at: now - 5000, clarify: false }]), null, "pas une question");
    eq(noSessionKey(null), "live.spNoGame", "jeu non relié");
    eq(noSessionKey({ connected: true, paused: true } as LiveData), "live.spPausedSession", "pause");
    eq(noSessionKey({ connected: true, paused: false, session: null } as unknown as LiveData), "live.spInMenus", "menus");
  }

  section("revue radio du pilote, banc de rejeu v2");
  {
    const u = (at: number, text: string, extra: Partial<DriverUtterance> = {}): DriverUtterance => ({ at, text, confidence: 0.9, via: "local", answered: true, cancelled: false, ...extra });
    ok(flagsOf(u(0, "combien d essence il me reste", { confidence: 0.4 }), null).includes("unsure"), "dictée douteuse");
    ok(flagsOf(u(0, "quel est mon ecart devant"), u(10_000, "mon ecart devant c est combien")).includes("rephrase"), "même demande redite");
    ok(flagsOf(u(0, "mets des tendres"), u(5000, "non je voulais dire des mediums")).includes("corrected"), "corrigée");
    ok(flagsOf(u(0, "mets en vingt"), null).includes("vague"), "nombre sans unité");
    ok(!flagsOf(u(0, "mets vingt litres"), null).includes("vague"), "avec l'unité : clair");
    ok(flagsOf(u(0, "blabla", { answered: false, via: "fallback" }), null).includes("noAnswer"), "sans réponse");
    const rv = reviewDriver([u(0, "mets en vingt"), u(40_000, "ecart devant et puis la meteo")]);
    ok(rv.flagged.length === 2 && rv.tips.includes("unitWithNumber") && rv.tips.includes("oneAtATime"), "conseils de la revue");
    const base = { connected: true, standings: [{ is_player: false, driver: "Jean Dupont", id: 7, position: 2, steam_id: "123" }, { is_player: true, driver: "Moi", id: 3, position: 1 }] } as unknown as LiveData;
    const fr: RecordedFrame[] = [{ t: 0, d: { ...base, rest: { a: 1 } as unknown as NonNullable<LiveData["rest"]> } }, { t: 500, d: { ...base, rest: null } }];
    eq(hydrateRest(fr)[1].d.rest as unknown, { a: 1 }, "REST reporté sur les trames où il n'a pas changé");
    const an = anonymize(fr);
    eq(an[0].d.standings.map((x) => x.driver), ["Pilote 7", "Joueur"], "noms masqués à l'export");
    eq(an[0].d.standings[0].steam_id, "", "SteamID retiré");
    const txt = toJsonl([...fr, { t: 200, q: { text: "on est a quel tour", confidence: 0.9, via: "local", answered: true, cancelled: false } }], { version: 2, dropped: 3, longestGapMs: 2500, anonymized: true });
    eq(parseJsonl(txt).length, 2, "trames relues sans les questions ni le bilan");
    eq(parseQuestions(txt).length, 1, "questions relues");
    eq(parseMeta(txt)?.dropped, 3, "trames perdues relues");
    ok(benchQuestions(parseQuestions(txt), "fr")[0].text.includes("lapsDone"), "banc : question rejouée dans le routeur");
  }

  section("ordres du stand — négations, politesse, « pour N tours »");
  {
    const po = (q: string, l = "fr") => parsePitOrder(route(q, l).norm, l);
    eq(po("ne fais pas le plein")?.fuel?.kind, "none", "« ne fais pas le plein » : pas le plein");
    eq(po("don't fill it up", "en")?.fuel?.kind, "none", "en : don't fill it up");
    eq(po("ne mets pas de pneus neufs")?.tyres?.kind, "keep", "« ne mets pas de pneus neufs » : on garde");
    eq(po("no new tyres", "en")?.tyres?.kind, "keep", "en : no new tyres");
    eq(po("no fuel new tyres", "en")?.tyres?.kind, "change", "« no fuel, new tyres » : la négation ne déborde pas");
    eq(po("le plein s il te plait")?.fuel?.kind, "full", "« s'il te plaît » n'annule plus l'ordre");
    eq(po("mets des tendres pour finir")?.fuel, undefined, "« des tendres pour finir » : pas d'essence ajoutée");
    eq(po("mets de l essence pour 8 tours")?.fuel?.kind, "laps", "essence pour 8 tours : gardé");
    eq(route("tais toi pour 3 tours", "fr").intent, "radioQuiet", "« tais-toi pour 3 tours » : silence, pas un ordre");
    ok(route("je pousse pour 3 tours", "fr").intent !== "pitOrder", "« je pousse pour 3 tours » : pas un ordre d'essence");
    eq(route("pon veintidos litros", "es").intent, "pitFuelAdd", "es : veintidós");
    ok(route("rappelle moi la pression des pneus", "fr").intent !== "alarm", "« rappelle-moi la pression » : une question, pas un réveil");
    eq(parseLapReport(route("arrete de me donner l ecart a chaque tour", "fr").norm, "fr", "gap")?.kind, "remove", "« arrête de me donner l'écart à chaque tour » : retiré");
    const hd = { standings: [st({ is_player: true, best_lap_time: 90 })] } as unknown as LiveData;
    eq(fuelHorizonLaps("combien d essence pour 20 tours", hd), 20, "« pour 20 tours » : horizon lu");
    eq(fuelHorizonLaps("how much fuel for 45 minutes", hd), 30, "« 45 minutes » à 1:30 : 30 tours");
    eq(fuelHorizonLaps("combien d essence", hd), null, "sans horizon : la fin de course, comme avant");
    const lr = new LapReports();
    lr.add("gap", 1, 0);
    eq(lr.remove("gap"), true, "point régulier retiré");
  }

  section("radio — arrêt prévu, merci, dégâts, tours faits");
  eq(plannedPitLap("je rentre au tour 17", 10), 17, "au tour 17");
  eq(plannedPitLap("je rentre au 17e tour", 10), 17, "au 17e tour");
  eq(plannedPitLap("je rentre dans 3 tours", 10), 14, "dans 3 tours : tour en cours 11, +3");
  eq(plannedPitLap("je rentre", 10), null, "sans tour");
  eq(plannedPitLap("je rentre au tour 8", 10), null, "tour passé : ignoré");
  {
    const pw = new PitWindowTracker();
    const info = { required: true, rangeLaps: 4, lastLap: 14, limitedBy: "fuel" as const };
    pw.update(info, 10, 0, false);
    pw.plan(13);
    eq(pw.update({ ...info, rangeLaps: 2 }, 11, 0, false), [], "arrêt prévu : rappels « se ferme » tus");
    eq(pw.update({ ...info, rangeLaps: 1.8 }, 12, 0, false), ["planned"], "début du tour prévu : « box ce tour, comme prévu »");
    // 1,2 tour au tour 12 : le dernier tour bouclable est le 13 (le « box » se compte depuis `lastLap`, M-2).
    eq(pw.update({ ...info, rangeLaps: 1.2, lastLap: 13 }, 12, 0, false), ["box"], "le box critique reste");
    const pw2 = new PitWindowTracker();
    pw2.update(info, 10, 0, false);
    pw2.plan(12);
    pw2.update(info, 11, 0, false);
    pw2.update({ ...info, rangeLaps: 3 }, 13, 0, false);
    eq(pw2.planned, null, "tour prévu passé sans arrêt : oublié, les rappels reprennent");
    pw.update(info, 13, 1, false);
    eq(pw.planned, null, "arrêt fait : tour prévu oublié");
  }
  eq(route("merci", "fr").intent, "thanks", "« merci » : accusé");
  eq(route("ok merci", "fr").intent, "thanks", "« ok merci »");
  eq(route("thanks", "en").intent, "thanks", "EN thanks");
  eq(route("ok", "fr").intent === "thanks", false, "« ok » reste un oui / reçu");
  eq(route("j'ai des dégâts ?", "fr").intent, "damage", "« j'ai des dégâts ? »");
  eq(route("any damage?", "en").intent, "damage", "EN any damage");
  eq(route("combien de tours j'ai faits", "fr").intent, "lapsDone", "tours faits");
  eq(route("combien de tours il reste", "fr").intent, "remaining", "tours restants inchangé");
  {
    const tt = ((k: string) => k) as never;
    const wheels = [0, 1, 2, 3].map(() => ({ flat: false, detached: false }));
    ok(!damageReport({ telemetry: { wheels } } as unknown as LiveData, tt, false).includes("spDamageBox"), "dégâts à la demande : pas de conseil de rentrer");
  }
  const lapBuf = (t0: number, t1: number) => {
    const time: number[] = [];
    const dist: number[] = [];
    for (let t = t0; t <= t1 + 1e-9; t += 0.5) {
      time.push(t);
      dist.push(t * 50);
    }
    return { dist, time };
  };
  eq(lapCovered(lapBuf(0.2, 99.5), 100), true, "tour vu en entier : référence possible");
  eq(lapCovered(lapBuf(50, 99.5), 100), false, "coach lancé en milieu de tour : pas une référence");
  eq(lapCovered({ dist: [10, 4990], time: [0.2, 99.5] }, 100), false, "trou de plus d'1 s : pas une référence");
  eq(lapCovered({ dist: [10, 2000, 3000], time: [0.2, 40, 60] }, 100), false, "fin du tour manquante");
  {
    const w = new TyreWearTracker();
    w.setFallback(1);
    w.setMultiplier(3);
    eq(w.perLap()[0], 3, "a priori x1 ramené au multiplicateur x3");
    w.setMultiplier(null);
    eq(w.perLap()[0], 1, "multiplicateur inconnu : x1");
  }

  section("radio — silence par sujet et durée");
  eq(topicOf("ne me parle plus de la meteo"), "weather", "sujet météo");
  eq(topicOf("moins de messages sur la strategie"), "strategy", "sujet stratégie");
  eq(topicOf("stop telling me the lap times"), "laptimes", "sujet chronos (EN)");
  eq(topicOf("ne me parle plus"), null, "sans sujet");
  eq(quietUntilLap("silence radio pendant 3 tours", 12), 15, "pendant 3 tours");
  eq(quietUntilLap("tais toi jusqu au 10e tour", 4), 10, "jusqu'au 10e tour");
  eq(quietUntilLap("quiet until lap 20", 4), 20, "until lap 20");
  eq(quietUntilLap("silence jusqu au tour 3", 8), null, "tour passé : ignoré");
  eq(route("ne me parle plus de la météo", "fr").intent, "radioQuiet", "routé : silence météo");
  eq(route("moins de messages sur la stratégie", "fr").intent, "radioEssential", "routé : moins de stratégie");
  eq(route("tais-toi pendant 3 tours", "fr").intent, "radioQuiet", "routé : silence avec durée");
  eq(route("quel temps fait-il", "fr").intent, "weather", "la question météo reste une question");
  {
    const pol = new RadioPolicy();
    pol.muteTopic("weather", 15);
    const ctx = { nowS: 1000, lap: 12, isRace: false, racing: true, finished: false, inPits: false, remainingS: null, lapsLeft: null, pitstops: 0, nearestGapS: Infinity, phases: false, budgets: false } as unknown as PolicyCtx;
    const c = (key: string) => ({ key, text: key, prio: "normal" }) as unknown as Candidate;
    eq(pol.filter([c("forecast:rain"), c("tyres:temp")], ctx).map((x) => x.key), ["tyres:temp"], "météo coupée, le reste passe");
    eq(pol.filter([{ ...c("weather:rain"), prio: "critical" } as Candidate], ctx).length, 1, "une alerte critique passe toujours");
    eq(pol.filter([c("forecast:rain")], { ...ctx, lap: 15 } as PolicyCtx).length, 1, "au tour 15 : la météo revient");
    pol.muteTopic("gaps");
    pol.setRegime("normal", 16, 0);
    pol.clearTopics();
    eq(pol.mutedTopicList(), [], "« reprends les annonces » rouvre les sujets");
  }
  const cp = new CautionPitCaller();
  eq(cp.update(false, false, base), null, "pas de neutralisation");
  eq(cp.update(true, false, { ...base, pitsClosed: true }), null, "stands fermés : attend");
  eq(cp.update(true, false, base), "box", "stands ouverts : conseil");
  eq(cp.update(true, false, base), null, "une fois par neutralisation");
  cp.update(false, false, base);
  eq(cp.update(true, true, base), null, "déjà aux stands : rien");
  eq(DEFAULT_EXTRAS.cautionPit, true, "activé par défaut");

  section("course — essence avant énergie");
  ok(fuelRunsOutFirst(4, 6), "essence plus courte que l'énergie");
  ok(!fuelRunsOutFirst(5.6, 6), "écart sous la marge");
  ok(!fuelRunsOutFirst(4, null), "sans énergie virtuelle");
  const fe = new FuelEnergyWatch();
  ok(!fe.lap(4, 6, 0), "premier passage : attend");
  ok(fe.lap(3, 5, 0), "tenu deux tours : annonce");
  ok(!fe.lap(2, 4, 0), "une fois par relais");
  ok(!fe.lap(4, 6, 1), "nouveau relais : repart");
  ok(fe.lap(3, 5, 1), "annonce de nouveau après l'arrêt");

  section("course — ligne d'entrée des stands apprise");
  const car = (id: number, in_pits: boolean, lap_dist: number) => ({ id, driver: `d${id}`, in_pits, lap_dist });
  const le = new PitEntryLearner();
  le.setTrack(null);
  eq(le.observe([car(1, true, 50)], 5000), null, "vue d'abord aux stands : ne compte pas");
  for (const [id, d] of [[2, 4800], [3, 4810], [4, 4790]] as const) {
    le.observe([car(id, false, d - 40)], 5000);
    le.observe([car(id, true, d)], 5000);
  }
  eq(le.line, 4800, "médiane de trois entrées");
  le.observe([car(5, false, 2000)], 5000);
  le.observe([car(5, true, 30)], 5000);
  eq(le.line, 4800, "téléportation au garage ignorée");
  const le3 = new PitEntryLearner();
  le3.setTrack(null);
  for (const [id, d] of [[1, 5396], [2, 3], [3, 6]] as const) {
    le3.observe([car(id, false, (d - 40 + 5400) % 5400)], 5400);
    le3.observe([car(id, true, d)], 5400);
  }
  eq(le3.line, 3, "entrée sur la ligne d'arrivée : médiane par-delà la ligne");
  const le2 = new PitEntryLearner();
  le2.setTrack(4700);
  eq(le2.line, 4700, "ligne mémorisée reprise");
  eq(distToLine(4900, 100, 5000), 200, "distance par-delà la ligne de départ");
  eq(parseEntryLines('{"Spa":4800,"x":"bad"}'), { Spa: 4800 }, "lignes valides seulement");
  eq(parseEntryLines("{abîmé"), {}, "JSON abîmé");
  const rem = new PitEntryReminder();
  const at = (lapDist: number, requested = true, inPits = false) =>
    rem.update({ requested, inPits, lapDist, speedMs: 50, line: 4800, trackLength: 5000 });
  ok(!at(3000), "trop loin (36 s)");
  ok(at(4400), "8 s avant la ligne : rappel");
  ok(!at(4500), "une fois par approche");
  ok(!at(4400, false), "sans demande d'arrêt : rien");
  ok(!rem.update({ requested: true, inPits: false, lapDist: 4400, speedMs: 50, line: null, trackLength: 5000 }), "ligne inconnue : rien");

  section("course — voiture arrêtée devant");
  type HcOpts = { is_player?: boolean; in_pits?: boolean; finish_status?: number; path_lateral?: number; track_edge?: number; vehicle_class?: string };
  const hc = (id: number, lap_dist: number, o: HcOpts = {}) => ({
    id,
    driver: `d${id}`,
    is_player: false,
    in_pits: false,
    finish_status: 0,
    lap_dist,
    ...o,
  });
  const kinds = (ev: { kind: string }[]) => ev.map((e) => e.kind).join(",");
  const hz = new HazardWatch();
  const me = hc(0, 1000, { is_player: true });
  eq(hz.update(0, [me, hc(1, 1400)], 5000, 60), [], "première vue");
  eq(hz.update(2, [me, hc(1, 1401)], 5000, 60), [], "immobile depuis 2 s : attend");
  eq(hz.update(3.5, [me, hc(1, 1401)], 5000, 60)[0]?.driver, "d1", "immobile 3 s, à 6,7 s devant : alerte");
  eq(hz.update(4, [me, hc(1, 1401)], 5000, 60), [], "une fois par arrêt");
  const hz2 = new HazardWatch();
  hz2.update(0, [me, hc(2, 1400, { in_pits: true })], 5000, 60);
  eq(hz2.update(5, [me, hc(2, 1400, { in_pits: true })], 5000, 60), [], "aux stands : ignorée");
  const hz3 = new HazardWatch();
  hz3.update(0, [me, hc(3, 1400)], 5000, 10);
  eq(hz3.update(5, [me, hc(3, 1400)], 5000, 10), [], "joueur au ralenti : rien");
  const hz4 = new HazardWatch();
  hz4.update(0, [me, hc(4, 3000)], 5000, 60);
  eq(hz4.update(5, [me, hc(4, 3000)], 5000, 60), [], "trop loin (33 s)");
  const hz5 = new HazardWatch();
  hz5.update(0, [hc(0, 4900, { is_player: true }), hc(5, 200)], 5000, 60);
  eq(hz5.update(5, [hc(0, 4900, { is_player: true }), hc(5, 200)], 5000, 60)[0]?.aheadM, 300, "par-delà la ligne de départ");

  section("course — voiture arrêtée : réarmement, hors piste");
  {
    const w = new HazardWatch();
    const p0 = hc(0, 1000, { is_player: true });
    w.update(0, [p0, hc(1, 1400)], 5000, 60);
    eq(kinds(w.update(3.5, [p0, hc(1, 1400)], 5000, 60)), "stopped", "1re annonce");
    // L'épave se traîne de 30 m puis s'arrête : pas redite (avant : réarmée dès 4 m).
    w.update(5, [p0, hc(1, 1415)], 5000, 60);
    w.update(6, [p0, hc(1, 1430)], 5000, 60);
    eq(w.update(10, [p0, hc(1, 1430)], 5000, 60), [], "épave qui se traîne : pas redite");
    // Elle roule 600 m puis s'arrête de nouveau devant le joueur : redite.
    for (let i = 1; i <= 6; i++) w.update(10 + i, [p0, hc(1, 1430 + i * 100)], 5000, 60);
    const p1 = hc(0, 1700, { is_player: true });
    eq(kinds(w.update(30, [p1, hc(1, 2030)], 5000, 60)), "stopped", "repartie 600 m puis arrêtée : redite");
    for (let i = 1; i <= 6; i++) w.update(34 + i, [p1, hc(1, 2030 + i * 100)], 5000, 60);
    const p2 = hc(0, 2300, { is_player: true });
    const third = [...w.update(50, [p2, hc(1, 2630)], 5000, 60), ...w.update(54, [p2, hc(1, 2630)], 5000, 60)];
    eq(third.filter((e) => e.kind === "stopped"), [], "au plus 2 fois par voiture");
    const g = new HazardWatch();
    g.update(0, [p0, hc(2, 1400, { path_lateral: -12, track_edge: -6 })], 5000, 60);
    eq(g.update(4, [p0, hc(2, 1400, { path_lateral: -12, track_edge: -6 })], 5000, 60)[0]?.offTrack, true, "arrêtée 6 m au-delà du bord : hors piste");
    const n = new HazardWatch();
    n.update(0, [p0, hc(3, 1400, { path_lateral: 2, track_edge: 6 })], 5000, 60);
    eq(n.update(4, [p0, hc(3, 1400, { path_lateral: 2, track_edge: 6 })], 5000, 60)[0]?.offTrack, false, "dans la largeur de piste : en piste");
  }

  section("course — voiture hors piste devant");
  {
    const w = new HazardWatch();
    const p0 = hc(0, 1000, { is_player: true });
    const out = (t: number, d: number, lat: number) => w.update(t, [p0, hc(7, d, { path_lateral: lat, track_edge: 6 })], 5000, 60);
    out(0, 1200, 3);
    eq(out(0.2, 1206, 14), [], "8 m au-delà du bord : à confirmer");
    eq(out(0.4, 1212, 14), [], "tenu 0,2 s : pas encore");
    eq(kinds(out(0.7, 1221, 14)), "offTrack", "tenu 0,5 s, à 220 m devant : annoncée");
    eq(out(0.9, 1227, 14), [], "une fois par sortie");
    const far = new HazardWatch();
    const o2 = (t: number, d: number) => far.update(t, [p0, hc(8, d, { path_lateral: 14, track_edge: 6 })], 5000, 60);
    o2(0, 1800);
    o2(0.3, 1809);
    eq(o2(0.8, 1824), [], "à 820 m : trop loin");
    const still = new HazardWatch();
    const o3 = (t: number) => still.update(t, [p0, hc(9, 1300, { path_lateral: 14, track_edge: 6 })], 5000, 60);
    o3(0);
    o3(0.3);
    eq(o3(1).filter((e) => e.kind === "offTrack"), [], "immobile hors piste : relève de « arrêtée »");
  }

  section("course — accident devant, puis « c'est reparti »");
  {
    const w = new HazardWatch();
    const p0 = hc(0, 1000, { is_player: true });
    const car = (t: number, d: number) => w.update(t, [p0, hc(4, d, { vehicle_class: "LMP2" })], 5000, 60);
    car(0, 1800);
    car(0.5, 1815);
    w.noteContact(0.6, { id: 4 }, 3500);
    eq(car(1, 1830), [], "encore rapide juste après le choc : on attend");
    const ev = car(2, 1835);
    eq(kinds(ev), "crash", "lente après un gros choc, à 835 m : accident devant");
    eq(ev[0]?.cls, "LMP2", "classe de la voiture");
    eq(car(7, 1837).filter((e) => e.kind === "stopped"), [], "pas de doublon « arrêtée » ensuite");
    eq(kinds([...car(8, 1857), ...car(9, 1877), ...car(10, 1897)]), "clear", "elle roule de nouveau, le joueur n'y est pas : c'est reparti");
    const ok2 = new HazardWatch();
    const c2 = (t: number, d: number) => ok2.update(t, [p0, hc(5, d)], 5000, 60);
    c2(0, 1800);
    ok2.noteContact(0.1, { id: 5 }, 3500);
    for (let t = 1; t <= 4; t++) eq(c2(t, 1800 + t * 40), [], `continue à 40 m/s après le choc (${t} s) : rien`);
    const small = new HazardWatch();
    small.update(0, [p0, hc(6, 1800)], 5000, 60);
    small.noteContact(0.1, { id: 6 }, 800);
    eq(small.update(1, [p0, hc(6, 1802)], 5000, 60), [], "petit contact : rien");
  }

  section("course — sens gauche/droite appris, jaune dédoublonné");
  {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const lrn = new LateralSignLearner(store);
    eq(lrn.sign, null, "rien appris au départ");
    const meC = { id: 0, is_player: true, path_lateral: 0 };
    // Voiture à droite du joueur (spotter : lat > 0) avec un path_lateral plus grand : « + = droite ».
    for (let i = 0; i < 5; i++) lrn.observe(i * 20, [{ lat: 3, lon: 1, dv: 0, id: i + 1 }], true, [meC, { id: i + 1, is_player: false, path_lateral: 3.2 }]);
    eq(lrn.sign, null, "5 votes : pas encore");
    lrn.observe(200, [{ lat: -3, lon: 0, dv: 0, id: 9 }], true, [meC, { id: 9, is_player: false, path_lateral: -2.8 }]);
    eq(lrn.sign, 1, "6 votes concordants : + = droite");
    eq(mem.get("lmu.pathLateralSign"), "1", "retenu d'une séance à l'autre");
    eq(new LateralSignLearner(store).sign, 1, "relu au démarrage");
    const raw = new LateralSignLearner(null);
    for (let i = 0; i < 10; i++) raw.observe(i * 20, [{ lat: 3, lon: 1, dv: 0, id: 1 }], false, [meC, { id: 1, is_player: false, path_lateral: 3 }]);
    eq(raw.sign, null, "spotter non calibré : aucun vote");
    const mixed = new LateralSignLearner(null);
    for (let i = 0; i < 10; i++) mixed.observe(i * 20, [{ lat: 3, lon: 1, dv: 0, id: 1 }], true, [meC, { id: 1, is_player: false, path_lateral: i % 2 ? 3 : -3 }]);
    eq(mixed.sign, null, "votes contradictoires : on ne tranche pas");
    const once = new LateralSignLearner(null);
    for (let i = 0; i < 10; i++) once.observe(i, [{ lat: 3, lon: 1, dv: 0, id: 1 }], true, [meC, { id: 1, is_player: false, path_lateral: 3 }]);
    eq(once.sign, null, "même voiture côte à côte 10 s : un seul vote");
    eq(trackSide(1, 4, 6), "right", "+ = droite, lat 4 : à droite");
    eq(trackSide(-1, 4, 6), "left", "+ = gauche, lat 4 : à gauche");
    eq(trackSide(1, -9, -6), "left", "hors piste à gauche");
    eq(trackSide(1, 1, 6), "middle", "près du centre : en pleine piste");
    eq(trackSide(null, 4, 6), null, "sens inconnu : pas de côté");
    // Jaune de secteur : se tait près d'une épave annoncée depuis moins de 30 s.
    const w = new HazardWatch();
    const p0 = hc(0, 1000, { is_player: true });
    w.update(0, [p0, hc(1, 1400)], 5000, 60);
    w.update(4, [p0, hc(1, 1400)], 5000, 60);
    eq(w.announcedNear(1450, 6, 5000), true, "épave dite à 50 m de là il y a 2 s : jaune tu");
    eq(w.announcedNear(3000, 6, 5000), false, "ailleurs sur la piste : jaune dit");
    eq(w.announcedNear(1450, 40, 5000), false, "plus de 30 s après : jaune dit");
  }

  section("radio — réponse de l'IA périmée");
  eq(answerStale(5000, { track: "Spa", session: 10 }, { track: "Spa", session: 10 }), null, "5 s, même séance : dite");
  eq(answerStale(13000, { track: "Spa", session: 10 }, { track: "Spa", session: 10 }), "late", "13 s : trop tardive");
  eq(answerStale(2000, { track: "Spa", session: 10 }, { track: "Spa", session: 11 }), "session", "séance changée : jetée");
  eq(answerStale(2000, null, null), null, "séance inconnue : jugée au délai seul");
  eq(answerStale(3000, { track: "Spa", session: 10 }, { track: "Spa", session: 10, servicing: true }), "pitStop", "arrêt commencé : jetée");
  eq(answerStale(3000, { track: "Spa", session: 10, servicing: true }, { track: "Spa", session: 10, servicing: true }), null, "question posée à l'arrêt : dite");

  section("radio — réponse à « ça va ? » après un choc");
  eq(classifyCrashReply("ca va", "fr"), "ok", "FR ça va");
  eq(classifyCrashReply("oui je repars", "fr"), "ok", "FR oui je repars");
  eq(classifyCrashReply("ca va pas", "fr"), "damage", "FR ça va pas");
  eq(classifyCrashReply("non ca tire a droite", "fr"), "damage", "FR ça tire à droite");
  eq(classifyCrashReply("l aileron est casse", "fr"), "damage", "FR aileron cassé");
  eq(classifyCrashReply("rien de casse", "fr"), "ok", "FR rien de cassé");
  eq(classifyCrashReply("combien d essence", "fr"), null, "FR vraie question : chemin habituel");
  eq(classifyCrashReply("all good", "en"), "ok", "EN all good");
  eq(classifyCrashReply("no problem", "en"), "ok", "EN no problem");
  eq(classifyCrashReply("its pulling left", "en"), "damage", "EN pulling");
  eq(classifyCrashReply("todo bien", "es"), "ok", "ES todo bien");
  eq(classifyCrashReply("tira a la izquierda", "es"), "damage", "ES tira");
  eq(classifyCrashReply("alles gut", "de"), "ok", "DE alles gut");
  eq(classifyCrashReply("das auto zieht nach rechts", "de"), "damage", "DE zieht");
  eq(classifyCrashReply("tutto bene", "it"), "ok", "IT tutto bene");
  eq(classifyCrashReply("vibra tanto", "it"), "damage", "IT vibra");
  eq(classifyCrashReply("tudo bem", "pt-PT"), "ok", "PT tudo bem");
  eq(classifyCrashReply("esta puxando", "pt"), "damage", "PT puxando");
  {
    const wheel = (o: { flat?: boolean; detached?: boolean } = {}) => ({ flat: false, detached: false, ...o });
    const f = damageFacts({ telemetry: { wheels: [wheel({ flat: true }), wheel(), wheel(), wheel()] } } as unknown as LiveData);
    eq(f.flat, [0], "crevaison avant gauche relevée");
    eq(noDamage(f), false, "dégât connu");
    eq(noDamage(damageFacts({ telemetry: { wheels: [wheel(), wheel(), wheel(), wheel()] } } as unknown as LiveData)), null, "sans donnée du jeu : on ne sait pas");
    const tt = ((k: string) => k) as never;
    ok(damageReport({ telemetry: { wheels: [wheel({ flat: true }), wheel(), wheel(), wheel()] } } as unknown as LiveData, tt).includes("live.vPunctureWheel"), "point des dégâts : la crevaison");
    ok(damageReport({ telemetry: { wheels: [wheel(), wheel(), wheel(), wheel()] } } as unknown as LiveData, tt).includes("live.spDamageUnknown"), "point des dégâts : donnée absente dite");
    const torn = damageReport({ telemetry: { part_detached: true, wheels: [wheel(), wheel(), wheel(), wheel()] } } as unknown as LiveData, tt);
    ok(torn.includes("live.spPartDetached") && !torn.includes("spDamageNone"), "élément détaché : dit, jamais « aucun dégât »");
    eq(questionOfKey("crash:check"), "crashCheck", "« ça va ? » ouvre une question");
  }

  section("qualif — tour annulé : une fois par sortie");
  {
    const g = new CancelledLapGate();
    eq(g.onCancelled(3, true), false, "tour de sortie : jamais");
    eq(g.onCancelled(4, false), true, "1er tour annulé de la sortie : dit");
    eq(g.onCancelled(4, false), false, "seconde source, même tour : pas de doublon");
    eq(g.onCancelled(6, false), false, "2e tour annulé de la sortie : tu");
    eq(g.onLapDone(6, 101.2, 102.0), true, "… mais il aurait été le meilleur : dit à la ligne");
    eq(g.onCancelled(7, false), false, "3e tour annulé");
    eq(g.onLapDone(7, 103.5, 102.0), false, "plus lent que le meilleur : rien");
    eq(g.onLapDone(4, 100, 102.0), false, "le tour déjà annoncé n'est pas redit");
    g.newStint();
    eq(g.onCancelled(12, false), true, "nouvelle sortie : de nouveau dit");
  }

  section("course — points réguliers à la voix");
  eq(everyLaps("donne moi mon ecart a chaque tour", "fr"), 1, "FR chaque tour");
  eq(everyLaps("l essence tous les trois tours", "fr"), 3, "FR tous les trois tours");
  eq(everyLaps("fuel every 2 laps", "en"), 2, "EN every 2 laps");
  eq(everyLaps("abstand jede runde", "de"), 1, "DE jede runde");
  eq(everyLaps("distacco ogni giro", "it"), 1, "IT ogni giro");
  eq(everyLaps("gasolina cada vuelta", "es"), 1, "ES cada vuelta");
  eq(everyLaps("diferenca a cada volta", "pt"), 1, "PT a cada volta");
  eq(everyLaps("combustivel a cada 3 voltas", "pt"), 3, "PT a cada 3 voltas");
  eq(everyLaps("mon ecart", "fr"), null, "sans cadence");
  eq(parseLapReport("mon ecart a chaque tour", "fr", "gap"), { kind: "add", topic: "gap", every: 1 }, "abonnement à l'écart");
  eq(parseLapReport("mes chronos a chaque tour", "fr", "lapPrefEvery"), null, "le chrono garde son propre réglage");
  eq(parseLapReport("mon ecart", "fr", "gap"), null, "question simple : pas d'abonnement");
  eq(parseLapReport("arrete les rappels", "fr", null), { kind: "clear" }, "FR arrêt des rappels");
  eq(parseLapReport("stop the lap reports", "en", null), { kind: "clear" }, "EN arrêt des rappels");
  const lr = new LapReports();
  lr.add("gap", 1, 10);
  lr.add("fuel", 3, 10);
  eq(lr.due(10), [], "rien au tour de la demande");
  eq(lr.due(11), ["gap"], "écart au tour suivant");
  eq(lr.due(13), ["gap", "fuel"], "essence tous les trois tours");
  lr.add("gap", 2, 13);
  eq(lr.due(14), [], "cadence remplacée");
  lr.add("tyres", 1, 13);
  lr.add("position", 1, 13);
  eq(lr.size, 3, "trois points au plus");
  eq(lr.clear(), 3, "tout effacé");
  eq(lr.due(20), [], "plus rien après l'effacement");

  section("course — limites de piste projetées");
  ok(limitsOnPace(3, 5, 6, 10), "3 coupures en 6 tours, 10 restants : seuil atteint");
  ok(!limitsOnPace(2, 8, 10, 5), "rythme faible : pas d'alerte");
  ok(!limitsOnPace(1, 4, 10, 30), "une seule coupure : pas de projection");
  ok(!limitsOnPace(3, 5, 2, 30), "moins de 3 tours : pas de recul");
  ok(!limitsOnPace(3, 5, 6, null), "tours restants inconnus");

  section("télémétrie — bulle de l'ingénieur par virage");
  const bz = { brakeDist: 1000, refBrakeDist: 1022, minSpeed: 90, refMinSpeed: 95, exitSpeed: 140, refExitSpeed: 146, zoneDelta: 0.2 };
  const lost = cornerAdvice({ timeLost: 0.21, speedDelta: -5, phaseLoss: { braking: 0.15, mid: 0.04, exit: 0.02 } }, bz);
  eq(lost?.verdict, "lost", "virage perdu");
  eq(lost?.facts, [{ key: "brakeEarlier", m: 20 }, { key: "slowerApex", kmh: 5 }, { key: "slowerExit", kmh: 6 }], "faits mesurés, arrondis");
  eq(lost?.tip, "brakeLater", "freinage trop tôt : retarder");
  eq(cornerAdvice({ timeLost: 0.1, speedDelta: -1, phaseLoss: { braking: 0.08, mid: 0.01, exit: 0.01 } }, { ...bz, refBrakeDist: 1003 })?.tip, "brakeShorter", "freinage au même point mais plus long");
  eq(cornerAdvice({ timeLost: 0.1, speedDelta: -4, phaseLoss: { braking: 0.01, mid: 0.08, exit: 0.01 } }, null)?.tip, "carrySpeed", "perte au milieu");
  eq(cornerAdvice({ timeLost: 0.1, speedDelta: 0, phaseLoss: { braking: 0, mid: 0.01, exit: 0.09 } }, null)?.tip, "throttleEarlier", "perte en sortie");
  eq(cornerAdvice({ timeLost: 0.1, speedDelta: 0, phaseLoss: null }, null)?.tip, "cleanLine", "aucun écart net : trajectoire");
  const gained = cornerAdvice({ timeLost: -0.12, speedDelta: 3, phaseLoss: null }, null);
  eq([gained?.verdict, gained?.tip], ["gained", null], "virage gagné : pas de conseil");
  eq(cornerAdvice({ timeLost: 0.01, speedDelta: 0, phaseLoss: null }, null)?.verdict, "even", "à niveau");
  eq(cornerAdvice({ timeLost: null, speedDelta: null, phaseLoss: null }, null), null, "sans référence : rien");

  section("télémétrie — voies châssis et pneus par essieu");
  const w4 = [[0.05, 0.052], [0.054, NaN], [0.07, 0.07], [0.072, 0.074]];
  eq(axleLane(w4, "front", 1000)?.map((v) => Math.round(v)), [52, 52], "avant : moyenne, une roue muette ne fausse rien");
  eq(axleLane(w4, "rear", 1000)?.map((v) => Math.round(v)), [71, 72], "arrière : moyenne en mm");
  ok(Number.isNaN(axleLane([[NaN], [NaN], [1], [1]], "front")![0]), "deux roues muettes : pas de valeur");
  eq(axleLane([[1], [2]], "front"), null, "canal sans 4 roues : rien");
  eq(axleLane(undefined, "rear"), null, "canal absent : rien");
}

function safetyTopics(): void {
  section("sujets de sécurité : jamais sans réponse locale");
  const cases: [string, string | null][] = [
    ["est ce que j ai creve a l arriere", "damage"],
    ["la voiture est bien abimee non", "damage"],
    ["did i get a puncture", "damage"],
    ["i think i have a flat tire", "damage"],
    ["tengo un pinchazo", "damage"],
    ["habe ich einen platten", "damage"],
    ["ho una foratura", "damage"],
    ["o pneu esta furado", "damage"],
    ["j ai pris une penalite pour quoi", "penaltyStatus"],
    ["is that a drive through", "penaltyStatus"],
    ["penalite pour avoir abime le mur", "penaltyStatus"],
    ["habe ich eine strafe bekommen", "penaltyStatus"],
    ["je durcis la suspension arriere", null],
    ["la roue avant gauche est froide", null],
    ["c est quoi l ecart avec la 7", null],
  ];
  for (const [q, want] of cases) eq(safetyIntentOf(q), want, q);
}

export function run(): void {
  watch1202();
  safetyTopics();
  messages();
  penalties();
  pressures();
  frozen();
  pitTraffic();
  endgame();
  tyreEvents();
  stopBrief();
  pitVoice();
  alarm();
  coexistAndCorners();
  spotterAndSettings();
}
