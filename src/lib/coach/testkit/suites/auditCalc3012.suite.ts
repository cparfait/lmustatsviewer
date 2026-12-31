/**
 * Corrections du 30 décembre 2026, calculs et données (audit du 28/12, C-3 à C-8, T-5, T-8) :
 * perte au stand (overlays, menu, simple passage, pluie), comparaison de pilotes, arrondis,
 * lissage des overlays, réglage enregistré du store.
 */
import { readFileSync } from "node:fs";
import { section, ok, eq, approx } from "../assert";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { startOverlayPitLoss } from "@/components/overlay/usePitLossSetting";
import type { LapRow, LiveData, ResultRow } from "@/lib/api";
import { samePilot } from "@/lib/driverName";
import { gapsToLeader } from "@/lib/leaderGaps";
import { enrichLive, raceStops, setRaceStopSource } from "@/lib/lmuRest";
import { smoothingFactor } from "@/lib/overlayCalc";
import { PitLaneTracker, type PitLaneEvent } from "@/lib/pitLoss";
import { nextPlannedStop, wholeStintLaps } from "@/lib/racePlan/stintPlan";
import { cleanStdDevs } from "@/lib/regularity";
import { computeSessionStints } from "@/lib/sessionStints";
import { addStops, PIT_LOSS_KEYS, pitLossMaps, pitLossSettings, storedPitLoss, type PitLossMaps } from "@/lib/storedPitLoss";
import { timedRaceLaps } from "@/lib/strategy";
import { stopTotals } from "@/lib/usePitLoss";
import { pitLossMapsOf, useAppStore } from "@/stores/app";

const COMBO = "Spa::Car #7";

/** Départ d'une course de 6 h : tour de 103 s, 33 tours par plein. `stopS` : arrêt prévu par le menu. */
function sixHours(stopS: number | null, wetness = 0): LiveData {
  return {
    connected: true,
    telemetry: { fuel_consumption: 3, fuel: 99, fuel_capacity: 99, fuel_laps_remaining: 33 },
    player: { vehicle: "Car #7" },
    weather: { path_wetness_avg: wetness, rain: 0, air_temp: 20 },
    standings: [{ driver: "Me", is_player: true, vehicle_name: "Car #7", position: 1, total_laps: 0, num_pitstops: 0, lap_dist: 0, last_lap_time: 103, best_lap_time: 103, finish_status: 0 }],
    session: { track: "Spa", session: 10, session_time: 0, end_et: 21600, max_laps: 2147483647, track_length: 7000, game_phase: 5 },
    rest: stopS == null ? null : { reachable: true, pit: { state: "fresh", data: { pit_stop_length_s: stopS, forecast: [], pit_menu: [] } } },
  } as unknown as LiveData;
}
const lapsOf = (d: LiveData): number | undefined => {
  const e = enrichLive(d);
  return timedRaceLaps(e.session, e.standings)?.lapsLeft;
};

/** Faux pont Tauri : réglages en mémoire. */
function fakeConfig(cfg: Record<string, string>): { cfg: Record<string, string>; restore: () => void } {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = Object.getOwnPropertyDescriptor(g, "window");
  const invoke = async (cmd: string, a: Record<string, unknown> = {}) => {
    if (cmd === "get_config") return cfg[a.key as string] ?? null;
    if (cmd === "get_all_config") return { ...cfg };
    if (cmd === "set_config") cfg[a.key as string] = a.value as string;
    return null;
  };
  Object.defineProperty(g, "window", {
    configurable: true,
    writable: true,
    value: {
      __TAURI_INTERNALS__: { invoke, transformCallback: () => 0 },
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
    },
  });
  return {
    cfg,
    restore: () => {
      if (before) Object.defineProperty(g, "window", before);
      else delete g.window;
    },
  };
}

const storeSource = () => {
  const s = useAppStore.getState();
  return { lossS: s.pitLossSeconds, laneLossS: s.pitLaneLoss };
};

async function overlays(): Promise<void> {
  section("audit 28/12 — les overlays comptent la perte au stand du circuit (C-3)");
  const fake = fakeConfig({ pit_loss_map: JSON.stringify({ [COMBO]: 60 }), pit_lane_loss_map: JSON.stringify({ [COMBO]: 25 }), pit_loss_seconds: "31" });
  setRaceStopSource(() => ({ lossS: 25, laneLossS: null }));
  eq(lapsOf(sixHours(null)), 209, "avant : 25 s par arrêt");
  let stop = () => {};
  await new Promise<void>((done) => {
    stop = startOverlayPitLoss(done);
  });
  eq(raceStops(sixHours(null))?.loss_s, 60, "perte mesurée du combo, lue dans la configuration");
  eq(lapsOf(sixHours(null)), 207, "6 h : le même compte que la page Live");
  // Même règle que l'app, sur un combo jamais roulé : ni la perte du circuit précédent, ni autre chose.
  const other = sixHours(null);
  other.session!.track = "Monza";
  eq(raceStops(other)?.loss_s, 25, "combo inconnu : 25 s, pas la dernière perte mesurée ailleurs");
  stop();
  fake.restore();
  setRaceStopSource(storeSource);
  const rust = readFileSync("src-tauri/src/commands/widget_server.rs", "utf8");
  for (const k of PIT_LOSS_KEYS) ok(rust.includes(`"${k}"`), `${k} envoyé aux pages de widget (VR, OBS)`);
  ok(rust.includes('"pit-loss-config"'), "mise à jour relayée en course");
  const m: PitLossMaps = { manual: 30, byCombo: { a: 1 }, historyByCombo: { b: 2 }, communityByCombo: { c: 3 }, laneByCombo: { d: 4 }, communityLaneByCombo: { e: 5 } };
  const raw = pitLossSettings(m);
  eq(pitLossMaps((k) => raw[k]), m, "valeurs relues à l'identique");
}

function menu(): void {
  section("audit 28/12 — le menu ne vaut que pour le prochain arrêt (C-4)");
  setRaceStopSource(() => ({ lossS: 60, laneLossS: 25 }));
  eq(lapsOf(sixHours(35)), 207, "menu normal");
  eq(raceStops(sixHours(186.6))?.next_loss_s, 211.6, "« tout réparer » : 25 + 186,6 s au prochain arrêt");
  eq(raceStops(sixHours(186.6))?.loss_s, 60, "les suivants : un arrêt type");
  eq(lapsOf(sixHours(186.6)), 205, "un seul long arrêt (151,6 s de plus) : 2 tours de moins, pas 8");
  setRaceStopSource(() => ({ lossS: 25, laneLossS: 40 }));
  eq(raceStops(sixHours(null))?.loss_s, 40, "un arrêt type coûte au moins le temps de voie");
  setRaceStopSource(storeSource);
}

/** Tours de 100 s ; l'arrêt a lieu au 5e. `stop` : secondes immobile ; `wet` : mouillé à partir de cette heure. */
function stopAt(stop: number, lapS: number, wet?: (et: number) => boolean): PitLaneEvent[] {
  const tr = new PitLaneTracker();
  const ends = [100, 200, 300, 400, 400 + lapS];
  for (let i = 0; i < 6; i++) ends.push(ends[ends.length - 1] + 100);
  const out: PitLaneEvent[] = [];
  for (let i = 0; i * 0.1 <= ends[ends.length - 1]; i++) {
    const et = i * 0.1;
    const e = tr.push({
      et,
      inPits: et >= 440 && et < 440 + stop + 20,
      inGarage: false,
      wet: wet?.(et),
      speedKmh: et >= 450 && et < 450 + stop ? 0 : 60,
      totalLaps: ends.filter((x) => x <= et + 1e-9).length,
    });
    if (e) out.push(e);
  }
  return out;
}
const measuredOf = (evs: PitLaneEvent[]) => evs.flatMap((e) => (e.kind === "measured" ? [e] : []));

async function driveThrough(): Promise<void> {
  section("audit 28/12 — un drive-through ne remplace pas la perte d'un arrêt (C-5)");
  const pass = measuredOf(stopAt(0, 122))[0];
  approx(pass.measures[0].lane, 22, 0.3, "simple passage : 22 s de voie");
  eq(stopTotals(pass.measures), [], "aucun arrêt réel");
  const real = measuredOf(stopAt(38, 160))[0];
  approx(stopTotals(real.measures)[0], 60, 0.3, "vrai arrêt : 60 s");

  const before = useAppStore.getState();
  const fake = fakeConfig({});
  useAppStore.setState({ pitLossByCombo: {}, pitLossRecentByCombo: {}, pitLaneLossByCombo: {}, pitLossHistoryByCombo: {}, pitLossCommunityByCombo: {}, pitLaneCommunityByCombo: {}, pitLossManual: null });
  const st = () => useAppStore.getState();
  st().applyPitLossForCombo(COMBO);
  await st().recordPitLoss(COMBO, [60], 22);
  await st().recordPitLoss(COMBO, stopTotals(pass.measures), 21.8);
  eq([st().pitLossSeconds, st().pitLaneLoss], [60, 21.8], "après le drive-through : 60 s gardées, voie mise à jour");
  await st().recordPitLoss(COMBO, [64], 22);
  await st().recordPitLoss(COMBO, [130], 22);
  eq(st().pitLossSeconds, 64, "médiane des derniers arrêts : une réparation ne l'emporte pas");
  eq(JSON.parse(fake.cfg.pit_loss_map), { [COMBO]: 64 }, "enregistrée");
  eq(JSON.parse(fake.cfg.pit_loss_recent_map), { [COMBO]: [60, 64, 130] }, "avec ses arrêts");
  eq(addStops([1, 2, 3, 4, 5], [6]).recent, [2, 3, 4, 5, 6], "cinq arrêts au plus");
  eq(addStops(undefined, []).loss, null, "aucun arrêt : pas de valeur");
  // Valeur laissée par une version précédente : perte = temps de voie.
  const old: PitLossMaps = { ...pitLossMaps(() => null), byCombo: { [COMBO]: 22 }, laneByCombo: { [COMBO]: 22.3 }, historyByCombo: { [COMBO]: 58 } };
  eq(storedPitLoss(old, COMBO), { loss: 58, lane: 22.3 }, "ancien drive-through enregistré : ignoré");

  section("audit 28/12 — perte au stand : sec et pluie séparés (C-8)");
  eq(measuredOf(stopAt(38, 160, () => true))[0]?.wet, true, "arrêt sous la pluie : rangé à part");
  const mixed = stopAt(38, 160, (et) => et >= 420);
  ok(!measuredOf(mixed).length || measuredOf(mixed)[0].wet, "la pluie arrive : jamais comparé à des tours secs");
  const rain = measuredOf(mixed)[0]?.measures[0];
  ok(rain == null || Math.abs(rain.total - 60) < 0.5, "comparé aux tours mouillés suivants");
  await st().recordPitLoss(`${COMBO}::wet`, [75], 30);
  eq(st().pitLossSeconds, 64, "sur le sec : la perte du sec");
  st().applyPitLossForCombo(COMBO, true);
  eq([st().pitLossSeconds, st().pitLaneLoss], [75, 30], "sur le mouillé : celle du mouillé");
  eq(storedPitLoss(pitLossMapsOf(st()), COMBO, false).loss, 64, "de retour sur le sec");
  eq(storedPitLoss({ ...pitLossMapsOf(st()), byCombo: { [COMBO]: 64 } }, COMBO, true).loss, 64, "jamais arrêté sous la pluie : celle du sec");

  fake.restore();
  st().applyPitLossForCombo("");
  useAppStore.setState(before);
}

const lap = (n: number, o: Partial<LapRow> = {}): LapRow =>
  ({ driver_name: "Me", lap_num: n, position: 1, lap_time: 100, s1: 30, s2: 30, s3: 40, twfl: 1, twfr: 1, twrl: 1, twrr: 1, fcompound: "0,Medium", rcompound: "0,Medium", is_pit: false, is_valid: true, et: n * 100, fuel: 0.5, fuel_used: 0.03, ...o }) as LapRow;
const tyres = (w: number) => ({ twfl: w, twfr: w, twrl: w, twrr: w });

function sessions(): void {
  section("audit 28/12 — comparaison de pilotes (C-7)");
  const laps = [lap(1, { lap_time: 130 }), lap(2, { lap_time: 100 }), lap(3, { lap_time: 101 }), lap(4, { lap_time: 170, is_pit: true }), lap(5, { lap_time: 102 })];
  approx(cleanStdDevs(new Map([["Me", laps]])).get("Me")!, 1, 1e-9, "écart-type sans l'arrêt ni le premier tour");
  eq(cleanStdDevs(new Map([["X", laps.slice(0, 2)]])).get("X"), null, "trop peu de tours propres : N/A");
  const src = readFileSync("src/routes/SessionDetail.tsx", "utf8");
  for (const n of [1, 2, 3]) ok(src.includes(`value: (r) => r.abs_best_s${n} ?? Infinity`), `« Meilleur secteur ${n} » : le meilleur de la séance, pas celui du meilleur tour`);

  section("audit 28/12 — limites de piste au nom complet (C-8)");
  ok(samePilot(" Alex Martin ", "Alex Martin"), "mon nom");
  ok(!samePilot("Alex Durand", "Alex Martin") && !samePilot("Alexandre Petit", "Alex Martin"), "même prénom : un autre pilote");
  ok(!samePilot(null, "Alex Martin") && !samePilot("", ""), "nom absent : personne");

  section("audit 28/12 — usure d'un relais, pneus changés avant la ligne (C-8)");
  const me = [{ driver_name: "Me", is_player: true, car_number: 7, car_type: "Car", team_name: "T", pitstops: 1 } as ResultRow];
  const run = [lap(1, tyres(0.99)), lap(2, tyres(0.98)), lap(3, tyres(0.97)), lap(4, tyres(0.96)), lap(5, { ...tyres(1), is_pit: true }), lap(6, tyres(0.99)), lap(7, tyres(0.98))];
  const s = computeSessionStints(me, run);
  approx(s[0].wearPerLapPct ?? -1, 1, 1e-6, "1 % par tour (avant : rien)");
  approx(s[0].wearPct ?? -1, 5, 1e-6, "5 % sur les 5 tours, tour d'entrée compris");
  const left = run.map((l) => (l.lap_num === 5 ? { ...l, ...tyres(0.95), twfl: 1, twrl: 1 } : l));
  approx(computeSessionStints(me, left)[0].wearPerLapPct ?? -1, 1, 1e-6, "deux pneus changés : même usure");

  section("audit 28/12 — écart au leader (C-1, T-5)");
  const g = gapsToLeader(new Map([
    ["A", [{ lap_num: 1, lap_time: null, et: 0 }, { lap_num: 2, lap_time: 100, et: 105 }]],
    ["B", [{ lap_num: 1, lap_time: 107, et: 0 }, { lap_num: 2, lap_time: 101, et: 107 }]],
  ]));
  eq([g.get("B")?.get(1), g.get("B")?.get(2), g.get("A")?.get(2)], [2, 3, 0], "un tour sans chrono ne compte pas pour zéro");
}

function planAndOverlay(): void {
  section("audit 28/12 — plan de course (C-8, T-5)");
  eq(wholeStintLaps(110 / 2.2, null), 49, "110 L à 2,2 L/tour : 50 tours à sec, 49 avec la marge");
  eq(wholeStintLaps(110 / 2.21, null), 48, "un peu plus gourmand : 48");
  eq(wholeStintLaps(50, 0.05), 19, "l'énergie limite");
  eq(wholeStintLaps(0.8, null), null, "moins d'un tour : inconnu");
  eq([0, 1, 2, 3].map((n) => nextPlannedStop(n, 2)), [0, 1, null, null], "tous les arrêts faits : le dernier n'est plus proposé");
  eq([nextPlannedStop(null, 2), nextPlannedStop(null, 0)], [0, null], "hors course : le premier");

  section("overlays — lissage indépendant du nombre d'images par seconde");
  approx(smoothingFactor(1000 / 60), 0.25, 1e-9, "60 images/s : comme avant");
  for (const fps of [30, 144, 240]) {
    let left = 1;
    for (let i = 0; i < fps; i++) left *= 1 - smoothingFactor(1000 / fps);
    approx(Math.log(left) / Math.log(0.75), 60, 1e-6, `${fps} images/s : même amorti en une seconde`);
  }
  eq(smoothingFactor(0), 0, "aucun temps écoulé : rien ne bouge");
  ok(smoothingFactor(5000) > 0.999, "après une longue pause : la vraie valeur tout de suite");
  ok(sampleLiveData(0).telemetry != null, "trame d'exemple lisible");
}

async function settings(): Promise<void> {
  section("réglage enregistré du store (T-8)");
  const before = useAppStore.getState();
  const fake = fakeConfig({
    results_dir: "C:/x", player_name: "Alex Martin", ai_provider_list: "[]", ai_coach_enabled: "false", regie_enabled: "0", last_seen_version: "1.2.0",
    pit_loss_map: JSON.stringify({ [COMBO]: 61 }), pit_loss_recent_map: JSON.stringify({ [COMBO]: [60, 62] }), pit_lane_loss_map: "cassé", pit_loss_manual: "38",
    fuel_reserve_laps: "1.5", menu_modules: "{abîmé", game_writes: "true", voice_volume: "99",
  });
  // Catalogues livrés avec l'app, lus sur le disque ; tout autre appel réseau échoue.
  const netFetch = globalThis.fetch;
  globalThis.fetch = (async (u: unknown) => {
    if (!String(u).startsWith("/data/")) throw new Error("hors ligne");
    return new Response(readFileSync(`public${String(u)}`, "utf8"));
  }) as typeof fetch;
  await before.init();
  globalThis.fetch = netFetch;
  const s = useAppStore.getState();
  eq([s.configLoaded, s.isConfigured, s.playerName, s.gameWrites], [true, true, "Alex Martin", true], "réglages relus");
  eq([s.pitLossByCombo, s.pitLossRecentByCombo, s.pitLossManual], [{ [COMBO]: 61 }, { [COMBO]: [60, 62] }, 38], "pertes au stand relues");
  eq([s.pitLaneLossByCombo, s.menuModules], [{}, {}], "valeur abîmée : réglage par défaut, l'app démarre");
  ok(s.voiceVolume < 99, "volume hors limites : ramené au maximum");
  eq(fake.cfg.voice_driver_name, "Alex", "prénom proposé puis enregistré");
  eq(s.fuelReserveLaps, 1.5, "réserve de carburant relue");
  await s.setGameWrites(false);
  eq([useAppStore.getState().gameWrites, fake.cfg.game_writes], [false, "false"], "réglage changé : appliqué et écrit");
  fake.restore();
  useAppStore.setState(before);
}

export async function run(): Promise<void> {
  await overlays();
  menu();
  await driveThrough();
  sessions();
  planAndOverlay();
  await settings();
}
