/**
 * Suite « modules purs » (COACH-LIVE-SPEC.md §14) — consolide les tests
 * déterministes des extensions P5 (heatmap des pertes, stint, risque, ghost) en
 * régression permanente. Aucune I/O, aucun aléa.
 */

import { section, ok, approx, eq } from "../assert";
import { analyzeLap, lossColor, lapLossHeatColors } from "@/lib/telemetry/analysis";
import { migrateLegacyOverlays, overlayHidden, overlaySessionKind, overlaySituation } from "@/lib/overlays";
import {
  catchLaps,
  placePanel,
  ratePerLap,
  relativeView,
  rivalView,
  snapRect,
  standingsView,
  stepLapRate,
  EMPTY_LAP_RATE,
} from "@/lib/overlayCalc";
import type { LiveStanding } from "@/lib/api";
import { createStintLaps, stepStintLaps, stintStats } from "@/lib/stintLaps";
import { splitChatLine, visibleChatLines, CHAT_FADE_AFTER_MS } from "@/lib/gameChat";
import { dropIndex, moveItem } from "@/lib/useDragReorder";
import { guessCircuit, rememberKey } from "@/lib/setupFileGuess";
import type { Corner } from "@/lib/telemetry/corners";
import {
  createStintState,
  resetStint,
  recordStintCorner,
  fuelAdvice,
  liftCoastMargin,
} from "../../stint";
import {
  createRiskState,
  resetRisk,
  noteCorner,
  recordTrackLimit,
  holdRiskAdvice,
  takeHeldRiskAdvice,
  classTargetAdvice,
} from "../../risk";
import {
  buildLapBufferFromChannels,
  buildLapBufferFromLd,
  resolveChannel,
  pickBestLap,
} from "../../ghost";
import type { CornerMeasurement } from "../../engine";
import type { LdChannel, TelemetryChannelData, TelemetryMeta } from "@/lib/api";

/**
 * Mesure de virage synthétique. Le `ctx` reçoit des valeurs « piste libre » par
 * défaut : sans elles, les modules qui filtrent le trafic verraient un écart
 * indéfini et le test ne prouverait rien.
 */
const cm = (o: Partial<CornerMeasurement>) =>
  ({
    ...o,
    ctx: { gapAheadEntry: 999, gapBehindMin: 999, ...(o.ctx ?? {}) },
  }) as unknown as CornerMeasurement;

export function run(): void {
  section("setups.fileImport.guessCircuit");
  {
    const F = ["Bahrain", "COTA", "Circuit Of The Americas", "Le Mans", "Lemans", "Monza", "Road Atlanta", "Silverstone", "Silverstonewec", "Spa", "Watkins Glen International", "Watkinsglen Short"];
    eq(guessCircuit("GO_Spa_963_v2.zip", "Q.svm", F), "Spa", "Spa dans le nom de l'archive");
    eq(guessCircuit("pack.zip", "Le Mans/Porsche/Race.svm", F), "Lemans", "Le Mans → dossier du jeu « Lemans »");
    eq(guessCircuit("COTA_GT3.zip", "q.svm", F), "Circuit Of The Americas", "COTA → vrai dossier, pas l'ancien « COTA »");
    eq(guessCircuit("HYMO-watkins-glen_bmw.zip", "r.svm", F), "Watkins Glen International", "Watkins Glen");
    eq(guessCircuit("Silverstone_LMP2.svm", "Silverstone_LMP2.svm", F), "Silverstone", "Silverstone, pas la variante WEC");
    eq(guessCircuit("RoadAtlanta_Q.svm", "RoadAtlanta_Q.svm", F), "Road Atlanta", "repli : dossier écrit tel quel");
    eq(guessCircuit("space_setup.zip", "a.svm", F), null, "« space » n'est pas Spa : non reconnu");
    eq(guessCircuit("Ferrari_499P.zip", "Q.svm", F), null, "aucun indice : non reconnu");
    eq(guessCircuit("Ferrari_499P_v3.zip", "Q.svm", F, { [rememberKey("Ferrari_499P_v1.zip")]: "Monza" }), "Monza", "choix manuel retenu, même archive en nouvelle version");
    eq(guessCircuit("Ferrari.zip", "Q.svm", F, { ferrari: "Imola" }), null, "choix retenu d'un dossier disparu : ignoré");
  }
  // ── P5.1 heatmap des pertes ──
  section("analysis.lossColor");
  eq(lossColor(null), "#94a3b8", "null → grey");
  eq(lossColor(0), "#22c55e", "0 → green");
  eq(lossColor(-0.5), "#22c55e", "negative → green");
  eq(lossColor(0.25), "#ef4444", "0.25 → red");
  eq(lossColor(0.125), "#eab308", "0.125 → yellow");
  eq(lossColor(1), lossColor(0.25), "clamped at 0.25");

  section("analysis.lapLossHeatColors");
  {
    const n = 20;
    const speed = Array.from({ length: n }, (_, i) => (i === 5 ? 100 : i === 14 ? 120 : 200));
    const dist = Array.from({ length: n }, (_, i) => i * 10);
    const corners: Corner[] = [
      { n: 1, brakeIdx: 3, brakeDist: 30, apexIdx: 5, minSpeed: 100 },
      { n: 2, brakeIdx: 12, brakeDist: 120, apexIdx: 14, minSpeed: 120 },
    ];
    const delta = Array.from({ length: n }, (_, i) => (i <= 3 ? 0 : i <= 12 ? (i - 3) * 0.03 : 0.27 - (i - 12) * 0.05));
    const refSpeed = speed.map((s) => s + 5);
    const withRef = analyzeLap(corners, speed, dist, delta, refSpeed, null, null);
    const heat = lapLossHeatColors(withRef, n);
    ok(heat !== null && heat.length === n, "heat length n");
    ok(heat![5] !== null && heat![5] !== "#94a3b8" && heat![5] !== "#22c55e", "corner1 is a loss");
    eq(heat![15], "#22c55e", "corner2 gain → green");
    eq(heat![0], null, "pre-corner null");
    const noRef = analyzeLap(corners, speed, dist, null, null, null, null);
    eq(lapLossHeatColors(noRef, n), null, "no ref → null");
  }

  // ── P5.3 coaching de stint ──
  section("stint.recordStintCorner");
  {
    const pass = (st: ReturnType<typeof createStintState>, vmin: number, gap = 999) =>
      recordStintCorner(
        st,
        cm({ corner_uid: "b", n: 7, vmin, tainted: false, ctx: { gapAheadEntry: gap } as never }),
      );

    let st = createStintState();
    ok(recordStintCorner(st, cm({ corner_uid: "a", n: 3, vmin: 100, tainted: true })) === null, "tainted → null");

    // Relais type : 2 tours de chauffe (pneus froids, donc lents), puis 3 passages
    // de référence à 120, puis 3 passages dégradés à 110.
    st = createStintState();
    const seq = [115, 118, 120, 120, 120, 110, 110];
    for (const v of seq) ok(pass(st, v) === null, `pré-alerte null (${v})`);
    const adv = pass(st, 110);
    ok(adv != null && adv.kind === "stint-drift" && adv.corner === 7, "8ᵉ passage → dérive T7");
    approx(adv!.magnitude, 10, 1e-6, "dérive 10 km/h");
    ok(pass(st, 108) === null, "une seule alerte par virage");

    // Les tours de chauffe ne servent PAS de base : sinon la « dérive » mesurée
    // serait l'échauffement des pneus, pas leur fatigue.
    st = createStintState();
    for (const v of [100, 105, 120, 120, 120, 119, 119, 119]) pass(st, v);
    ok(st.corners.get("b")!.alerted === false, "montée en température → pas de dérive");

    // Trafic : un passage ralenti derrière une voiture n'est pas comptabilisé.
    st = createStintState();
    for (let i = 0; i < 8; i++) ok(pass(st, 80, 0.5) === null, "trafic → passage ignoré");
    eq(st.corners.has("b"), false, "aucun échantillon retenu sous trafic");
  }
  section("stint.liftCoastMargin");
  {
    eq(liftCoastMargin(null, 10), null, "tours restants inconnus → null");
    eq(liftCoastMargin(12, 0), null, "autonomie inconnue → null");
    eq(liftCoastMargin(12, null), null, "autonomie absente → null");
    eq(liftCoastMargin(10, 14), null, "marge confortable → null");
    // Arrêt requis : l'ingénieur dit « rentre », le coach ne dit pas « lève le pied ».
    eq(liftCoastMargin(120, 14), null, "endurance à ravitaillement → null");
    eq(liftCoastMargin(12, 11.5), null, "manque d'un demi-tour → arrêt, null");
    // Seuil de « je peux pousser ? » : 0,6 tour + 3 % des tours restants (10 → 0,9).
    eq(liftCoastMargin(10, 10.5), 0.5, "finit sans arrêt mais juste → marge");
    eq(liftCoastMargin(10, 10), 0, "pile à l'arrivée → marge nulle");
    eq(liftCoastMargin(10, 11), null, "marge d'un tour → null");
  }
  section("stint.fuel");
  {
    const st = createStintState();
    ok(fuelAdvice(st, { marginLaps: null, lapNum: 5, onThrottle: true }) === null, "pas de manque → null");
    ok(fuelAdvice(st, { marginLaps: 2, lapNum: 5, onThrottle: false }) === null, "hors haute charge → null");
    ok(fuelAdvice(st, { marginLaps: 2, lapNum: 5, onThrottle: true })?.kind === "lift-coast", "manque → lift-coast");
    ok(fuelAdvice(st, { marginLaps: 2, lapNum: 6, onThrottle: true }) === null, "cooldown blocks");
    ok(fuelAdvice(st, { marginLaps: 2, lapNum: 8, onThrottle: true })?.kind === "lift-coast", "after cooldown");
    eq(fuelAdvice(createStintState(), { marginLaps: 0.5, lapNum: 1, onThrottle: true })?.suffix, "vStintLiftCoast", "essence → phrase carburant");
    eq(fuelAdvice(createStintState(), { marginLaps: 0.5, lapNum: 1, onThrottle: true, energy: true })?.suffix, "vStintLiftCoastEnergy", "énergie → phrase énergie");
    resetStint(st);
    ok(fuelAdvice(st, { marginLaps: 2, lapNum: 9, onThrottle: true })?.kind === "lift-coast", "reset → cooldown réarmé");
  }

  // ── P5.4 risque + cible classe ──
  section("risk.trackLimits");
  {
    const st = createRiskState();
    ok(recordTrackLimit(st, 6) === null, "prime counter");
    noteCorner(st, cm({ corner_uid: "t7", n: 7, tainted: false }));
    ok(recordTrackLimit(st, 7) === null, "hit1");
    ok(recordTrackLimit(st, 8) === null, "hit2");
    const r = recordTrackLimit(st, 9);
    ok(r != null && r.kind === "risk-limits" && r.corner === 7, "hit3 → risk-limits T7");
    ok(recordTrackLimit(st, 10) === null, "one alert per corner");
    ok(recordTrackLimit(st, 0) === null, "counter reset ignored");
  }
  section("risk.trackLimits.attribution");
  {
    // Le cas corrigé : la coupure a lieu sur le vibreur de sortie, AVANT que la
    // fenêtre du virage ne se ferme. `lastCorner` pointe alors le virage
    // précédent ; le virage réellement négocié doit primer.
    const st = createRiskState();
    ok(recordTrackLimit(st, 0) === null, "amorce du compteur");
    noteCorner(st, cm({ corner_uid: "t8", n: 8, tainted: false })); // dernier clôturé
    const driving = { uid: "t9", n: 9 }; // virage réellement en cours
    ok(recordTrackLimit(st, 1, driving) === null, "hit1 sur T9");
    ok(recordTrackLimit(st, 2, driving) === null, "hit2 sur T9");
    const r = recordTrackLimit(st, 3, driving);
    ok(r != null && r.corner === 9, "coupures attribuées à T9, pas à T8");
    eq(st.corners.has("t8"), false, "T8 n'a rien accumulé");
  }
  section("risk.trackLimits.held");
  {
    // L'alerte n'est pas dite sur la coupure (l'ingénieur vient d'annoncer
    // « n sur max ») : gardée, elle sort à l'approche de son virage.
    const st = createRiskState();
    const r = recordTrackLimit(st, 0) ?? recordTrackLimit(st, 3, { uid: "t5", n: 5 });
    ok(r != null && r.corner === 5, "alerte T5");
    holdRiskAdvice(st, r!);
    ok(takeHeldRiskAdvice(st, "t6") === null, "pas avant T6");
    ok(takeHeldRiskAdvice(st, undefined) === null, "virage inconnu → rien");
    ok(takeHeldRiskAdvice(st, "t5")?.corner === 5, "dite à l'approche de T5");
    ok(takeHeldRiskAdvice(st, "t5") === null, "une seule fois");
    holdRiskAdvice(st, r!);
    resetRisk(st);
    ok(takeHeldRiskAdvice(st, "t5") === null, "oubliée au reset");
  }
  section("risk.classTarget");
  {
    const st = createRiskState();
    const a = classTargetAdvice(st, { playerBest: [30.0, 40.3, 25.0], classBest: [29.95, 40.0, 25.05], lapNum: 3 });
    ok(a != null && a.kind === "class-target" && a.vars.s === 2, "worst sector S2");
    approx(a!.magnitude, 0.3, 1e-6, "gap 0.30s");
    ok(classTargetAdvice(st, { playerBest: [30, 41, 25], classBest: [29, 40, 24], lapNum: 5 }) === null, "cooldown blocks");
    resetRisk(st);
    ok(classTargetAdvice(st, { playerBest: [30, 40, 25], classBest: [29.95, 39.95, 24.98], lapNum: 3 }) === null, "small gaps → null");
  }

  // ── P5.5 ghost mapping (duckdb + ld) ──
  section("ghost.duckdb");
  {
    const N = 100;
    const chan = (name: string, vals: number[]) => ({ name, unit: "", dims: 1, values: [vals] });
    const data: TelemetryChannelData = {
      time: Array.from({ length: N }, (_, i) => 50 + i * 0.02),
      dist: Array.from({ length: N }, (_, i) => 1000 + i * 2),
      channels: [
        chan("Ground Speed", new Array(N).fill(100)),
        chan("Brake Pos", Array.from({ length: N }, (_, i) => (i >= 40 && i < 50 ? 80 : 0))),
        chan("Throttle Pos", Array.from({ length: N }, (_, i) => (i >= 40 && i < 50 ? 0 : 1))),
        chan("Steering Pos", Array.from({ length: N }, (_, i) => Math.sin(i / 5) * 80)),
        chan("G Force Lat", new Array(N).fill(0.5)),
        chan("Gear", new Array(N).fill(4)),
      ],
    };
    const dk = buildLapBufferFromChannels(data);
    ok(dk != null, "duckdb build ok");
    eq(dk!.buf.dist[0], 0, "dist rebased");
    approx(dk!.buf.brake[45], 80, 1e-6, "brake % passthrough");
    approx(dk!.buf.throttle[10], 100, 1e-6, "throttle fraction→%");
    ok(dk!.buf.steer.every((v) => v >= -1.0001 && v <= 1.0001), "steer [-1,1]");
    ok(dk!.buf.gLong.every((v) => v === 0), "missing gLong → 0");
    ok(buildLapBufferFromChannels({ time: [0], dist: [0], channels: [] }) === null, "short → null");
    const meta = (ds: number[]): TelemetryMeta => ({
      info: {} as never, metadata: {}, channels: [],
      laps: ds.map((d, i) => ({ lap: i + 1, start_time: 0, end_time: d, duration: d, game_time: null, valid: null, s1: null, s2: null, s3: null })),
      t0: 0, duration: 0,
    });
    eq(pickBestLap(meta([95, 92, 99])), 2, "pick fastest lap");
    eq(pickBestLap(meta([])), null, "no laps → null");
  }
  section("ghost.ld");
  {
    const N = 100;
    const ch = (name: string, unit: string, freq: number, d: number[]): LdChannel => ({ name, unit, freq, data: d });
    const lchans: LdChannel[] = [
      ch("Ground Speed", "km/h", 50, new Array(N).fill(100)),
      ch("Brake Pos", "", 50, Array.from({ length: N }, (_, i) => (i >= 40 && i < 50 ? 0.8 : 0))),
      ch("G Force Lat", "m/s^2", 50, new Array(N).fill(9.81)),
    ];
    ok(resolveChannel(lchans, ["ground speed", "speed"])?.name === "Ground Speed", "resolve speed");
    ok(resolveChannel(lchans, ["nope"]) === null, "resolve miss");
    const ld = buildLapBufferFromLd(lchans);
    ok(ld != null, "ld build ok");
    approx(ld!.buf.brake[45], 80, 1, "ld brake fraction→80%");
    approx(ld!.buf.gLat[10], 1, 0.01, "ld gLat m/s²→g");
    ok(buildLapBufferFromLd([ch("Brake", "%", 50, [1, 2, 3])]) === null, "ld no-speed → null");
    const ld2 = buildLapBufferFromLd([ch("Ground Speed", "m/s", 50, new Array(N).fill(30))]);
    approx(ld2!.buf.speed[10], 108, 1, "ld m/s→km/h");
  }

  // ── Overlays : masquage aux stands / par type de séance ──
  section("overlays.visibility");
  {
    const sit = (session: number | null, inPits: boolean, pitState = 0) =>
      overlaySituation({
        session: session == null ? null : { session },
        player: { pit_state: pitState },
        standings: [{ is_player: true, in_pits: inPits }],
      });
    const all = { practice: true, qualify: true, race: true };
    eq(overlaySessionKind(2), "practice", "essais");
    eq(overlaySessionKind(6), "qualify", "qualif");
    eq(overlaySessionKind(9), "practice", "warm-up = essais");
    eq(overlaySessionKind(11), "race", "course");
    eq(overlayHidden(undefined, sit(10, true)), false, "sans réglages : toujours affiché");
    eq(overlayHidden({ hideInPits: false, sessions: all }, sit(10, true)), false, "défaut : affiché aux stands");
    eq(overlayHidden({ hideInPits: true, sessions: all }, sit(10, true)), true, "masqué aux stands");
    eq(overlayHidden({ hideInPits: true, sessions: all }, sit(10, false, 3)), true, "arrêt au stand (pit_state) : masqué");
    eq(overlayHidden({ hideInPits: true, sessions: all }, sit(10, false, 1)), false, "simple demande d'arrêt : affiché");
    eq(overlayHidden({ hideInPits: true, sessions: all }, sit(10, false)), false, "en piste : affiché");
    eq(overlayHidden({ sessions: { ...all, race: false } }, sit(12, false)), true, "course décochée : masqué en course");
    eq(overlayHidden({ sessions: { ...all, race: false } }, sit(6, false)), false, "course décochée : affiché en qualif");
    eq(overlayHidden({ sessions: { practice: false, qualify: false, race: false } }, sit(null, false)), false, "hors session : rien filtré");
    const auto = (garage = true, pitLane = false) => ({ enabled: true, garage, pitLane });
    const off = (o: { connected?: boolean; paused?: boolean; noPlayer?: boolean; stall?: boolean; pits?: boolean }) =>
      overlaySituation({
        connected: o.connected ?? true,
        paused: o.paused ?? false,
        player_in_garage_stall: o.stall ?? false,
        session: { session: 10 },
        player: { pit_state: 0 },
        standings: o.noPlayer ? [] : [{ is_player: true, in_pits: o.pits ?? false }],
      });
    eq(overlayHidden(undefined, sit(null, false), auto()), true, "masquage auto : hors séance");
    eq(overlayHidden(undefined, off({ connected: false }), auto()), true, "masquage auto : jeu fermé");
    eq(overlayHidden(undefined, off({ paused: true }), auto()), true, "masquage auto : pause / séance quittée");
    eq(overlayHidden(undefined, off({ noPlayer: true }), auto()), true, "masquage auto : pas de voiture joueur");
    eq(overlayHidden(undefined, off({}), auto()), false, "masquage auto : en piste, affiché");
    eq(overlayHidden(undefined, off({ stall: true, pits: true }), auto()), true, "masquage auto : box du garage (défaut)");
    eq(overlayHidden(undefined, off({ stall: true, pits: true }), auto(false)), false, "masquage auto sans garage : box affiché");
    eq(overlayHidden(undefined, off({ pits: true }), auto()), false, "masquage auto : voie des stands affichée (défaut)");
    eq(overlayHidden(undefined, off({ pits: true }), auto(true, true)), true, "masquage auto + voie des stands : masqué");
    eq(overlayHidden(undefined, sit(10, false, 3), auto(true, true)), true, "masquage auto + voie des stands : arrêt au stand");
    eq(overlayHidden(undefined, off({ paused: true }), { enabled: false, garage: true, pitLane: true }), false, "masquage auto OFF : rien");
    eq(overlayHidden({ sessions: { ...all, race: false } }, sit(12, false), auto()), true, "masquage auto + course décochée");
  }

  section("Overlays : calculs des widgets (classement, relatif, rival, conso)");
  {
    const car = (o: Partial<LiveStanding> & { position: number }): LiveStanding =>
      ({
        class_position: o.position,
        driver: `P${o.position}`,
        vehicle_name: "",
        vehicle_class: "GT3",
        last_lap_time: 100,
        best_lap_time: 100,
        time_behind_leader: (o.position - 1) * 2,
        laps_behind_leader: 0,
        time_behind_next: 2,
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
        ...o,
      }) as LiveStanding;

    // Classement : joueur 20e sur 30, 10 lignes → 3 premiers + fenêtre autour de lui.
    const grid = Array.from({ length: 30 }, (_, i) => car({ position: i + 1, is_player: i === 19 }));
    const v = standingsView(grid, { max: 10, classOnly: false, classNumbers: false });
    eq(v.lines.length, 10, "classement : nombre de lignes respecté");
    eq(v.lines.slice(0, 3).map((l) => l.pos).join(","), "1,2,3", "classement : les 3 premiers d'abord");
    ok(v.lines.some((l) => l.s.is_player), "classement : joueur toujours visible");
    eq(v.splitAfter, 2, "classement : séparateur après les premiers");
    eq(standingsView(grid.slice(0, 8), { max: 10, classOnly: false, classNumbers: false }).splitAfter, -1, "classement court : pas de séparateur");
    const mixed = [
      car({ position: 1, vehicle_class: "HY" }),
      car({ position: 2, vehicle_class: "GT3", class_position: 1 }),
      car({ position: 3, vehicle_class: "HY", class_position: 2 }),
      car({ position: 4, vehicle_class: "GT3", class_position: 2, is_player: true }),
    ];
    const mine = standingsView(mixed, { max: 10, classOnly: true, classNumbers: true });
    eq(mine.lines.map((l) => l.pos).join(","), "1,2", "ma classe : seulement GT3, numérotées dans la classe");
    eq(mine.lines[1].leaderGap?.kind === "time" ? mine.lines[1].leaderGap.v : -1, 4, "ma classe : écart au leader de classe");
    eq(mine.lines[1].interval?.kind === "time" ? mine.lines[1].interval.v : -1, 4, "ma classe : écart à la voiture devant dans la classe");
    const lapped = standingsView([car({ position: 1 }), car({ position: 2, laps_behind_leader: 2, is_player: true })], { max: 5, classOnly: false, classNumbers: false });
    eq(lapped.lines[1].leaderGap?.kind, "laps", "classement : écart en tours");

    // Relatif : piste de 1000 m, joueur juste après la ligne (30 m).
    const me = car({ position: 5, is_player: true, lap_dist: 30, total_laps: 10, best_lap_time: 100 });
    const ahead = car({ position: 1, lap_dist: 80, total_laps: 11 }); // 50 m devant, un tour d'avance
    const behind = car({ position: 8, lap_dist: 10, total_laps: 9 }); // 20 m derrière, un tour de retard
    const wrap = car({ position: 6, lap_dist: 980, total_laps: 9 }); // 50 m derrière, avant la ligne : même tour
    const rel = relativeView([me, ahead, behind, wrap], 1000, 3);
    eq(rel.map((l) => l.s.position).join(","), "1,5,8,6", "relatif : ordre physique sur la piste");
    approx(rel[0].gap, -5, 1e-9, "relatif : 50 m devant ≈ −5 s sur un tour de 100 s");
    eq(rel[0].lapDiff, 1, "relatif : un tour d'avance");
    eq(rel[2].lapDiff, -1, "relatif : un tour de retard");
    eq(rel[3].lapDiff, 0, "relatif : passage de ligne, même tour");
    eq(relativeView([me, ahead, behind, wrap], 1000, 1).length, 3, "relatif : une voiture de chaque côté");

    // Rival : même classe en multiclasse.
    const r = rivalView(mixed);
    eq(r.ahead?.position, 2, "rival : la GT3 devant, pas l'Hypercar");
    eq(r.behind, null, "rival : personne derrière dans la classe");
    eq(r.gapAhead, 4, "rival : écart avec la GT3 devant");
    eq(catchLaps(3, -0.5), 6, "rival : rejoint en 6 tours à 0,5 s/tour");
    eq(catchLaps(3, 0.2), null, "rival : écart qui grandit, pas d'estimation");

    // Conso par tour : énergie relevée à chaque tour, plein = remise à zéro.
    let st = EMPTY_LAP_RATE;
    st = stepLapRate(st, 1, 0.9);
    st = stepLapRate(st, 1, 0.88);
    eq(ratePerLap(st), null, "conso : rien avant un tour complet");
    st = stepLapRate(st, 2, 0.85);
    st = stepLapRate(st, 3, 0.8);
    approx(ratePerLap(st)!, 0.05, 1e-9, "conso : moyenne par tour");
    st = stepLapRate(st, 4, 1);
    eq(ratePerLap(st), null, "conso : plein → remise à zéro");

    // Audit 2026-12-19 : premier relevé en cours de tour (L-4), essais (L-5), ligne entre deux voitures (L-11).
    let half = stepLapRate(EMPTY_LAP_RATE, 7, 0.6); // app lancée à mi-tour
    half = stepLapRate(half, 8, 0.575); // demi-tour seulement
    eq(ratePerLap(half), null, "L-4 : le premier relevé en route ne compte pas");
    half = stepLapRate(half, 9, 0.525);
    approx(ratePerLap(half)!, 0.05, 1e-9, "L-4 : 5 %/tour mesurés de ligne à ligne");
    eq(relativeView([me, ahead, behind, wrap], 1000, 3, false)[0].lapDiff, 0, "L-5 : pas de tours d'écart en essais");
    // Places en piste données : c'est sur elles que se juge « même tour » (audit 01/01, C-2).
    const split = standingsView(
      [
        car({ position: 1, best_lap_time: 100, total_laps: 11, lap_dist: 70 }),
        car({ position: 2, laps_behind_leader: 1, time_behind_leader: 12, time_behind_next: 12, best_lap_time: 100, total_laps: 10, lap_dist: 950, is_player: true }),
      ],
      { max: 5, classOnly: false, classNumbers: false },
    );
    eq(split.lines[1].interval, { kind: "time", v: 12 }, "L-11 : 12 s d'écart, pas « +1L »");

    // Panneau de réglage : toujours entier sur l'écran du widget.
    const screens = [{ x: 0, y: 0, w: 1920, h: 1080 }, { x: 1920, y: 0, w: 1920, h: 1080 }];
    const panel = { w: 300, h: 400 };
    eq(placePanel({ x: 100, y: 100, w: 300, h: 200 }, panel, screens).side, "below", "panneau : dessous s'il y a la place");
    eq(placePanel({ x: 100, y: 800, w: 300, h: 200 }, panel, screens).side, "above", "panneau : au-dessus en bas d'écran");
    const tall = placePanel({ x: 100, y: 100, w: 300, h: 900 }, panel, screens);
    eq(tall.side, "right", "panneau : à droite d'un widget haut comme l'écran");
    const edge = placePanel({ x: 1700, y: 100, w: 210, h: 950 }, panel, screens);
    ok(edge.x + panel.w <= 1920 - 8 && edge.x >= 8, "panneau : jamais à cheval sur l'écran voisin");
    const second = placePanel({ x: 3700, y: 900, w: 120, h: 100 }, panel, screens);
    ok(second.x >= 1920 && second.x + panel.w <= 3840 - 8, "panneau : reste sur le second écran");

    // Aimantation : bord d'écran et bord d'un autre widget.
    eq(JSON.stringify(snapRect({ x: 5, y: 300, w: 100, h: 50 }, [], screens)), JSON.stringify({ x: 0, y: 300 }), "aimant : bord gauche de l'écran");
    eq(snapRect({ x: 400, y: 300, w: 100, h: 50 }, [{ x: 200, y: 296, w: 195, h: 40 }], screens).x, 395, "aimant : collé au widget voisin");
    eq(snapRect({ x: 400, y: 300, w: 100, h: 50 }, [], screens).x, 400, "aimant : loin de tout, rien ne bouge");
  }

  section("Overlays : conversion des widgets fusionnés");
  {
    const frame = (enabled: boolean, x = 0, content: Record<string, boolean> = {}) => ({ enabled, x, y: 10, scale: 1, opacity: 1, content });
    const a = migrateLegacyOverlays({ endurance: frame(true, 77), dashboard: frame(false) } as Record<string, ReturnType<typeof frame>>)!;
    eq(a.endurance, undefined, "endurance : ancienne clé retirée");
    eq(a.dashboard.enabled, true, "endurance seule → Séance activée");
    eq(a.dashboard.x, 77, "endurance seule → Séance à sa place");
    eq(a.dashboard.content.stint && !a.dashboard.content.fuel, true, "endurance seule → contenu du relais, sans carburant");
    const b = migrateLegacyOverlays({ tracklimits: frame(true, 5), flags: frame(true, 9) })!;
    eq(b.flags.x, 9, "drapeaux déjà affichés : gardent leur place");
    eq(b.flags.content.trackLimits, true, "limites de piste ajoutées aux drapeaux");
    const c = migrateLegacyOverlays({ coach: frame(true, 3, { coachHideIdle: true }), radio: frame(false) })!;
    eq(c.radio.enabled && c.radio.content.coachAnswers && !c.radio.content.radioLines, true, "coach seul → Radio sans annonces");
    eq(c.radio.content.hideIdle, true, "coach : « masquer hors demande » conservé");
    const d = migrateLegacyOverlays({ radio: frame(true), coach: frame(false) })!;
    eq(d.radio.content.coachAnswers, false, "radio seule : pas d'échanges coach ajoutés");
    const e = migrateLegacyOverlays({ speed: frame(true, 4), telemetry: frame(false) })!;
    eq(e.telemetry.content.minMax && !e.telemetry.content.pedals, true, "vitesse seule → télémétrie réduite à Vmax / Vmin");
    const same = { dashboard: frame(true) };
    eq(migrateLegacyOverlays(same), same, "config récente : inchangée");
  }

  section("Overlay Tours du relais : liste, moyenne, relais");
  {
    let s = createStintLaps();
    let t = 0;
    const feed = (totalLaps: number, lastLapTime: number, numPitstops: number, inPits: boolean, key = "Spa|10") => {
      t += 10;
      s = stepStintLaps(s, { key, sessionTime: t, totalLaps, lastLapTime, numPitstops, inPits });
    };
    feed(3, 130, 0, false); // arrivée en cours de séance
    eq(s.laps.length, 0, "première trame : aucun tour inventé");
    feed(4, 125.5, 0, false);
    feed(4, 125.5, 0, false);
    feed(5, 124.5, 0, false);
    eq(s.laps.map((l) => l.lap).join(","), "4,5", "deux tours bouclés, numérotés");
    approx(stintStats(s.laps).avg, 125, 1e-9, "moyenne du relais");
    eq(stintStats(s.laps).best, 124.5, "meilleur du relais");
    // Stand après la ligne : le tour d'entrée finit le relais, grisé.
    feed(5, 124.5, 0, true);
    feed(6, 140, 0, true);
    eq(s.laps[2].pit, true, "tour d'entrée marqué stand");
    approx(stintStats(s.laps).avg, 125, 1e-9, "tour d'entrée hors moyenne");
    feed(6, 140, 1, true); // arrêt compté, encore dans la voie
    // Audit 2026-12-19 (L-12) : le relais change à la sortie de la voie, plus à l'arrêt compté.
    eq(s.stint, 1, "arrêt compté dans la voie : relais gardé jusqu'à la sortie");
    feed(6, 140, 1, false); // sortie des stands
    eq(s.stint, 2, "sortie : relais suivant");
    eq(s.laps.length, 0, "sortie : liste vidée");
    eq(s.previous[0]?.laps, 3, "relais précédent : 3 tours");
    approx(s.previous[0]?.avg ?? 0, 125, 1e-9, "relais précédent : moyenne gardée");
    feed(6, 140, 1, false);
    eq(s.stint, 2, "sortie après un arrêt compté : pas de relais en double");
    feed(7, 150, 1, false);
    eq(s.laps[0].pit, true, "tour de sortie marqué stand");
    feed(8, 124, 1, false);
    eq(stintStats(s.laps).clean, 1, "un seul tour lancé dans le nouveau relais");
    // Retour au garage en essais : le jeu ne compte pas d'arrêt.
    feed(8, 124, 1, true);
    feed(8, 124, 1, false);
    eq(s.stint, 3, "sortie des stands sans arrêt compté : nouveau relais");
    // Tour sans temps.
    feed(9, -1, 1, false);
    eq(s.laps[0].time, 0, "tour sans temps : 0");
    // Nouvelle séance.
    feed(0, 0, 0, true, "Spa|5");
    eq(s.stint, 1, "nouvelle séance : relais 1");
    eq(s.previous.length, 0, "nouvelle séance : historique vidé");
    const same = s;
    feed(0, 0, 0, true, "Spa|5");
    ok(s === same, "trame sans changement : même état (pas de rendu)");
    // L-12 : ligne dans la voie après le stand — arrêt compté, puis passage de la ligne dans la voie.
    s = createStintLaps();
    feed(3, 130, 0, false);
    feed(4, 125, 0, false);
    feed(4, 125, 0, true);
    feed(4, 125, 1, true); // arrêt compté avant la ligne
    feed(5, 160, 1, true); // ligne passée dans la voie : tour d'entrée
    feed(5, 160, 1, false);
    eq(s.previous[0]?.laps, 2, "L-12 : le tour d'entrée reste dans son relais");
    eq(s.laps.length, 0, "L-12 : pas de relais fantôme d'un tour");
  }

  section("Overlay Chat du jeu : nom, tri, effacement");
  {
    eq(splitChatLine("C Tof: hi").name, "C Tof", "nom du pilote séparé");
    eq(splitChatLine("C Tof: hi").body, "hi", "texte séparé");
    eq(splitChatLine("C Tof: a: b").body, "a: b", "seul le premier séparateur compte");
    eq(splitChatLine("Session restarted").name, "", "message sans pilote : texte seul");
    const now = 1_000_000;
    const lines = [
      { at_ms: now - CHAT_FADE_AFTER_MS - 1, text: "A: vieux" },
      { at_ms: now - 5000, text: "B: un" },
      { at_ms: 0, text: "C: sans heure" },
      { at_ms: now - 1000, text: "D: deux" },
    ];
    eq(visibleChatLines(lines, now, 5, true).map((l) => l.text[0]).join(""), "BCD", "effacement : le message trop ancien disparaît");
    eq(visibleChatLines(lines, now, 5, false).length, 4, "sans effacement : tout reste");
    eq(visibleChatLines(lines, now, 2, false).map((l) => l.text[0]).join(""), "CD", "seuls les plus récents");
    eq(visibleChatLines([], now, 5, true).length, 0, "chat vide");
  }

  section("Listes réordonnables (Mes outils, régie) : déplacement et place visée");
  {
    eq(moveItem(["a", "b", "c"], 0, 2).join(""), "bca", "vers le bas");
    eq(moveItem(["a", "b", "c"], 2, 0).join(""), "cab", "vers le haut");
    eq(moveItem(["a", "b", "c"], 1, 1).join(""), "abc", "même place : inchangé");
    eq(moveItem(["a", "b"], 0, 5).join(""), "ab", "place hors liste : inchangé");
    const src = ["a", "b"];
    moveItem(src, 0, 1);
    eq(src.join(""), "ab", "la liste d'origine n'est pas modifiée");
    const rows = [{ top: 0, bottom: 20 }, { top: 24, bottom: 44 }, { top: 48, bottom: 68 }];
    eq(dropIndex(5, rows), 0, "pointeur sur la première ligne");
    eq(dropIndex(40, rows), 1, "pointeur sur la deuxième ligne");
    eq(dropIndex(500, rows), 2, "pointeur sous la liste : dernière place");
    eq(dropIndex(-50, rows), 0, "pointeur au-dessus : première place");
    eq(dropIndex(10, []), -1, "liste vide : aucune place");
  }
}
