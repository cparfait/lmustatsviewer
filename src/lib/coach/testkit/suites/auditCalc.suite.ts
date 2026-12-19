/**
 * Audit des modes de calcul du 19 décembre 2026 (`docs/audits/AUDIT-2026-12-19-CALCULS.md`) :
 * un test par correction qui n'en avait pas ailleurs.
 */
import { section, ok, eq } from "../assert";
import type { LapRow, LiveStanding, TelemetryLapInfo } from "@/lib/api";
import { cleanRegularityLaps, computeRegularity } from "@/lib/regularity";
import { classPositionsByLap, cleanLaps } from "@/lib/debrief/compute";
import { completeLaps } from "@/lib/telemetry/officialLaps";
import { compareSectors } from "@/lib/engineer/sectorDuel";
import { classRelation } from "@/lib/rival";
import { DuelZones } from "@/lib/insights/duelZones";
import { gDotOffset } from "@/components/overlay/widgets/GForceWidget";
import type { LiveData } from "@/lib/api";
import { computeStrategy, finishVerdict, playerLapFraction, stopLapsToCover, timedRaceLaps } from "@/lib/strategy";
import { lapsLeftFor } from "@/lib/engineer/rivalStints";
import { useAppStore } from "@/stores/app";
import { isDnf } from "@/lib/career";
import { answerIntent } from "@/lib/engineer/answers";
import type { Tr } from "@/i18n";
import { data as liveData, st as liveCar } from "./strategy.suite";
import type { CareerRace } from "@/lib/api";

const lr = (n: number, t: number | null, o: Partial<LapRow> = {}): LapRow => ({
  driver_name: "Me",
  lap_num: n,
  position: 1,
  lap_time: t,
  s1: t != null ? 30 : null,
  s2: t != null ? 30 : null,
  s3: t != null ? t - 60 : null,
  top_speed: null,
  fuel: null,
  fuel_used: null,
  twfl: null,
  twfr: null,
  twrl: null,
  twrr: null,
  fcompound: "",
  rcompound: "",
  is_pit: false,
  is_valid: true,
  et: null,
  ...o,
});

const seg = (lap: number, duration: number, game_time: number | null = duration): TelemetryLapInfo =>
  ({ lap, start_time: 0, end_time: duration, duration, game_time, valid: true, s1: null, s2: null, s3: null }) as TelemetryLapInfo;

const st = (o: Partial<LiveStanding>): LiveStanding => o as LiveStanding;

export function run(): void {
  section("Audit S-1/S-3/S-7 — une seule définition des tours propres");
  {
    // Tour 1 (départ, 110 s) et tour de stand (130 s) hors du calcul.
    const laps = [lr(1, 110), lr(2, 100), lr(3, 100.4), lr(4, 130, { is_pit: true }), lr(5, 100.2), lr(6, 100.6)];
    eq(cleanRegularityLaps(laps).map((l) => l.lap_num), [2, 3, 5, 6], "ni tour 1, ni stand");
    eq(cleanLaps(laps).map((l) => l.lap_num), [2, 3, 5, 6], "débrief : même liste");
    const r = computeRegularity(laps)!;
    eq(r.laps, 4, "régularité sur 4 tours propres");
    ok(r.stdDev < 0.3, "écart-type sans le tour de stand");
  }

  section("Audit T-6 — position en classe avec un tour sans chrono");
  {
    const drivers = new Set(["Me", "B"]);
    const laps = [
      lr(3, 100, { driver_name: "Me", et: 200 }),
      lr(4, 101, { driver_name: "Me", et: 300 }),
      // B : tour 3 sans chrono (invalidé), fini quand le tour 4 commence (299 s), avant moi.
      lr(3, null, { driver_name: "B", et: 199 }),
      lr(4, 100, { driver_name: "B", et: 299 }),
    ];
    eq(classPositionsByLap(laps, drivers, "Me").get(3), 2, "B finit le tour 3 devant : P2, plus P1");
  }

  section("Audit T-1 — tours entiers d'un fichier de télémétrie");
  {
    eq(completeLaps([seg(0, 15.67, 120), seg(1, 120), seg(2, 119), seg(3, 40, null)]).map((l) => l.lap), [1, 2], "premier bout et dernier écartés");
    eq(completeLaps([seg(0, 120, 120.2), seg(1, 119), seg(2, 50, null)]).map((l) => l.lap), [0, 1], "premier tour gardé si son chrono colle");
  }

  section("Audit I-7 — duel de secteurs sur l'écart exact");
  {
    const me = st({ last_s1: 30, last_s2: 40, last_s3: 50 });
    const rival = st({ last_s1: 30.24, last_s2: 40.21, last_s3: 50 });
    eq(compareSectors(me, rival)?.gain, { s: 1, tenths: 2 }, "0,24 s au S1 bat 0,21 s au S2");
  }

  section("Audit I-9 — classes de même rang");
  eq(classRelation("LMP2", "LMP2_ELMS"), "other", "LMP2 et LMP2_ELMS : ni plus rapide ni plus lente");

  section("Audit T-9 — duel par zones avec un rival derrière");
  {
    const dz = new DuelZones();
    const me = (laps: number, mini: number[]) => st({ is_player: true, total_laps: laps, time_behind_leader: 10, vehicle_class: "GT3", mini, id: 1, driver: "Me" });
    const rv = (laps: number, mini: number[]) => st({ is_player: false, total_laps: laps, time_behind_leader: 11, vehicle_class: "GT3", mini, id: 2, driver: "R" });
    dz.update([me(5, [10, 10]), rv(5, [11, 11])], 100);
    // Je boucle le tour 6 : le rival, derrière, est encore dans son tour 6 (mini du tour 5).
    dz.update([me(6, [10, 10]), rv(5, [11, 11])], 100);
    const pending = (dz as unknown as { pending: { mine: number[] } | null }).pending;
    ok(pending != null, "mon tour attend celui du rival");
    dz.update([me(6, [10, 10]), rv(6, [10.5, 10.5])], 100);
    const laps = (dz as unknown as { laps: number[][] }).laps;
    eq(laps[laps.length - 1], [-0.5, -0.5], "comparé au même tour du rival");
  }
  section("Revue du 19/12 : formation, drapeau sorti, perte au stand saisie");
  {
    const car = (o: Partial<LiveStanding>) => st({ driver: "Me", is_player: true, position: 2, total_laps: 0, lap_dist: 3500, last_lap_time: 100, best_lap_time: 100, finish_status: 0, ...o });
    const sess = (o: Partial<NonNullable<LiveData["session"]>>) =>
      ({ track: "Spa", session: 10, session_time: 600, end_et: 0, max_laps: 20, num_vehicles: 2, track_length: 7000, game_phase: 5, ...o }) as NonNullable<LiveData["session"]>;
    const tel = { fuel: 61, fuel_consumption: 3, fuel_capacity: 100, fuel_laps_remaining: 61 / 3 } as LiveData["telemetry"];
    const p = { total_laps: 0, last_lap_time: 100, best_lap_time: 100 } as LiveData["player"];
    // Mi-tour de formation : 20 tours de course + le demi-tour de formation qui reste.
    const formation = computeStrategy(sess({ game_phase: 3 }), p, tel, 0, [car({})]);
    eq(formation?.lapsToCover, 20.5, "formation : la course entière + le reste du tour de formation");
    eq(computeStrategy(sess({ game_phase: 4 }), p, tel, 0, [car({ lap_dist: 6900 })])?.lapsToCover, 20, "décompte sur la grille : la course entière");
    eq(computeStrategy(sess({}), p, tel, 0, [car({})])?.lapsToCover, 19.5, "vert : le tour entamé est retranché");
    eq(playerLapFraction({ session: sess({ game_phase: 3 }), standings: [car({})] }), 0, "formation : aucune part de tour de course faite");
    // Course au temps, horloge à zéro, leader arrivé : il ne reste que notre tour en cours.
    const timed = sess({ max_laps: 2147483647, end_et: 3600, session_time: 3610 });
    const leader = st({ driver: "L", position: 1, lap_dist: 500, last_lap_time: 100, best_lap_time: 100, finish_status: 1 });
    const t1 = timedRaceLaps(timed, [leader, car({ total_laps: 30 })]);
    eq([t1?.lapsLeft, t1?.distance], [1, 0.5], "drapeau sorti : un passage, le demi-tour restant");
    eq(timedRaceLaps(timed, [leader, car({ finish_status: 1 })])?.lapsLeft, 0, "voiture arrivée : plus rien");
    const d = { session: timed, standings: [leader, car({})] } as unknown as LiveData;
    eq(lapsLeftFor(d, leader), 0, "rival arrivé : plus d'arrêt à prévoir");
    // Perte au stand : saisie à la main gardée sur un combo sans mesure, 25 s sinon.
    const saved = useAppStore.getState();
    useAppStore.setState({ pitLossByCombo: {}, pitLossHistoryByCombo: {}, pitLossCommunityByCombo: {}, pitLossManual: 38, pitLossSeconds: 31 });
    useAppStore.getState().applyPitLossForCombo("Le Mans::Car");
    eq(useAppStore.getState().pitLossSeconds, 38, "combo sans mesure : la valeur saisie, pas 25 s");
    useAppStore.setState({ pitLossManual: null, pitLossSeconds: 31 });
    useAppStore.getState().applyPitLossForCombo("Le Mans::Car");
    eq(useAppStore.getState().pitLossSeconds, 25, "rien de saisi : 25 s, pas la perte du circuit précédent");
    useAppStore.setState({ pitLossByCombo: saved.pitLossByCombo, pitLossHistoryByCombo: saved.pitLossHistoryByCombo, pitLossCommunityByCombo: saved.pitLossCommunityByCombo, pitLossManual: saved.pitLossManual, pitLossSeconds: saved.pitLossSeconds });
  }
  section("Abandons : le DNF du jeu seul (D-102)");
  {
    const r = (finish_status: string) => ({ finish_status }) as CareerRace;
    eq(["DNF", "DQ", "Driver Swap", "None", "Finished Normally"].map((f) => isDnf(r(f))), [true, false, false, false, false], "DQ, changement de pilote, sans statut : pas des abandons");
  }
  section("Marge de fin de course au temps : jamais seule cause d'un arrêt (D-103)");
  {
    // 10 tours réels + 0,5 de marge ; 10,3 tours d'essence : sans arrêt, on lève le pied.
    eq(finishVerdict(10.3, 10.5, 1, 0.5)?.kind, "tight", "dans la marge : pas d'arrêt");
    eq(finishVerdict(9.9, 10.5, 1, 0.5)?.kind, "short", "sous la vraie distance : arrêt");
    eq(finishVerdict(10.3, 10.5, 1)?.kind, "short", "course au tour (sans marge) : inchangé");
    eq(stopLapsToCover({ lapsToCover: 10.5, finishMarginLaps: 0.5 }), 10, "fenêtre d'arrêt : vraie distance");
    eq(stopLapsToCover({ lapsToCover: 10, finishMarginLaps: 0 }), 10, "course au tour : identique");
  }
  section("Freins : essieu sans mesure, pas « 0 degré » (audit I-12)");
  {
    const tr = ((k: string, v?: Record<string, unknown>) => (v ? `${k}${JSON.stringify(v)}` : k)) as unknown as Tr;
    const wheel = (brake_temp: number) => ({ brake_temp });
    const d = (temps: number[]) =>
      liveData([liveCar({ driver: "Me", is_player: true, vehicle_class: "GT3" })], { telemetry: { wheels: temps.map(wheel) } } as unknown as Partial<LiveData>);
    const o = { pitLossSec: 30, fuelReserveLaps: 1, expected: "practice" as const };
    ok(String(answerIntent("brakeTemp", d([400, 410, -1, -1]), tr, o)).startsWith('live.spBrakeTempFront{"f":410}'), "arrière sans mesure : avant seul");
    ok(String(answerIntent("brakeTemp", d([-1, -1, 380, 390]), tr, o)).startsWith('live.spBrakeTempRear{"r":390}'), "avant sans mesure : arrière seul");
    ok(String(answerIntent("brakeTemp", d([400, 410, 380, 390]), tr, o)).startsWith('live.spBrakeTemp{"f":410,"r":390}'), "les deux : inchangé");
  }

  section("Overlay G-Force : force ressentie par défaut, accélération au choix");
  {
    // g_long < 0 au freinage, g_lat < 0 dans un virage à gauche (audit L-7).
    const brake = gDotOffset(0, -0.5, true);
    ok(brake.y < 0, "ressenti : freinage → point en haut");
    ok(gDotOffset(-0.5, 0, true).x > 0, "ressenti : virage à gauche → point à droite");
    ok(gDotOffset(0, -0.5, false).y > 0, "accélération : freinage → point en bas");
    ok(gDotOffset(-0.5, 0, false).x < 0, "accélération : virage à gauche → point à gauche");
  }
}
