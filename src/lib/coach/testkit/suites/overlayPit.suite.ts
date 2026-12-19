/**
 * Suite « overlays stands, carburant, trafic » : point de sortie des stands, voitures
 * qui passeraient devant, cibles de consommation, rattrapage toutes classes,
 * occupation de la voie, tours après le plein.
 */

import { section, eq, ok, approx } from "../assert";
import type { LiveData, LiveStanding } from "@/lib/api";
import {
  lapsAfterFill,
  nearestByDist,
  pitExitView,
  pitMoment,
  pitOccupancy,
  saverTargets,
  trafficView,
} from "@/lib/overlayPit";

const car = (o: Partial<LiveStanding>): LiveStanding =>
  ({
    position: 1,
    class_position: 1,
    driver: "X",
    vehicle_name: "Car",
    vehicle_class: "GT3",
    last_lap_time: 100,
    best_lap_time: 100,
    time_behind_leader: 0,
    laps_behind_leader: 0,
    time_behind_next: 0,
    is_player: false,
    in_pits: false,
    total_laps: 5,
    num_pitstops: 0,
    pos_x: 0,
    pos_z: 0,
    lap_dist: 0,
    ...o,
  }) as LiveStanding;

const live = (standings: LiveStanding[]): LiveData =>
  ({ standings, session: { track_length: 5000 } }) as unknown as LiveData;

export function run() {
  section("Overlays — sortie des stands");
  {
    const me = car({ id: 1, is_player: true, position: 2, lap_dist: 3000, time_behind_leader: 10 });
    const d = live([
      car({ id: 0, position: 1, lap_dist: 3300 }),
      me,
      car({ id: 2, position: 3, time_behind_leader: 18 }),
      car({ id: 3, position: 4, time_behind_leader: 40 }),
      car({ id: 4, position: 5, time_behind_leader: 15, in_pits: true }),
    ]);
    const v = pitExitView(d, 25)!;
    approx(v.exitDist, 1750, 1, "25 s à 100 s/tour = 1/4 de tour en arrière");
    ok(v.passing.has(2) && !v.passing.has(3) && !v.passing.has(4), "seule la voiture à 8 s passe devant");
    eq(pitExitView(d, 0), null, "sans perte connue : rien");
    const wrap = pitExitView(live([car({ is_player: true, lap_dist: 500 })]), 25)!;
    approx(wrap.exitDist, 4250, 1, "repasse la ligne en arrière");
    eq(pitExitView(live([car({ is_player: true, in_pits: true })]), 25), null, "déjà aux stands : rien");
    eq(nearestByDist([0, 10, 20, 30], 14), 1, "point le plus proche");
    eq(nearestByDist([0, 10, 20, 30], 16), 2, "point le plus proche (au-dessus)");
  }

  section("Overlays — économie de carburant");
  {
    const rows = saverTargets(30, 3.2);
    eq(rows.length, 4, "autonomie actuelle + 3 cibles");
    eq(rows[0].laps, 9, "30 / 3,2 = 9 tours");
    approx(rows[1].target, 3.0, 0.001, "10 tours : 3,0 par tour");
    approx(rows[1].delta, 0.2, 0.001, "économiser 0,2 par tour");
    ok(rows[0].delta <= 0, "autonomie actuelle : rien à économiser");
    eq(saverTargets(0, 3).length, 0, "réservoir vide : rien");
  }

  section("Overlays — trafic toutes classes");
  {
    const me = car({ is_player: true, lap_dist: 1000, last_lap_time: 100, best_lap_time: 100, vehicle_class: "LMP2" });
    const slow = car({ driver: "Lent", lap_dist: 1500, last_lap_time: 110, best_lap_time: 110 });
    const fast = car({ driver: "Rapide", lap_dist: 0, last_lap_time: 92, best_lap_time: 92, vehicle_class: "Hypercar" });
    const same = car({ driver: "Pareil", lap_dist: 1200, last_lap_time: 100.1, best_lap_time: 100.1 });
    const v = trafficView(live([me, slow, fast, same]));
    eq(v.ahead?.car.driver, "Lent", "on rattrape la voiture lente");
    approx(v.ahead!.laps, 1, 0.01, "10 s d'écart, 10 s/tour plus lente : 1 tour");
    eq(v.behind?.car.driver, "Rapide", "la voiture rapide arrive");
    approx(v.behind!.laps, 18.4 / 8, 0.01, "écart 18,4 s à son rythme / 8 s/tour");
    const far = trafficView(live([me, car({ lap_dist: 4900, last_lap_time: 100.5, best_lap_time: 100.5 })]));
    eq(far.ahead, null, "rencontre trop lointaine : ignorée");
    const pit = trafficView(live([me, { ...slow, in_pits: true }]));
    eq(pit.ahead, null, "voiture aux stands : ignorée");
  }

  section("Overlays — au bon moment");
  {
    const withTel = (fuel: number, cons: number, me: Partial<LiveStanding> = {}): LiveData =>
      ({
        ...live([car({ is_player: true, ...me })]),
        telemetry: { fuel, fuel_consumption: cons },
      }) as unknown as LiveData;
    ok(!pitMoment(withTel(30, 3)), "10 tours de carburant : caché");
    ok(pitMoment(withTel(8, 3)), "moins de 3 tours : affiché");
    ok(pitMoment(withTel(30, 3, { pit_state: 1 })), "arrêt demandé : affiché");
    ok(pitMoment(withTel(30, 3, { in_pits: true })), "dans la voie des stands : affiché");
    ok(!pitMoment(withTel(2, 3, { in_pits: true, in_garage: true })), "au garage : caché");
    ok(!pitMoment(live([car({ is_player: true })])), "sans données de carburant : caché");
  }

  section("Overlays — arrêt au stand");
  {
    const occ = pitOccupancy(
      live([
        car({ in_pits: true, pit_state: 3 }),
        car({ in_pits: true, pit_state: 2 }),
        car({ in_pits: true, in_garage: true }),
        car({}),
      ]),
    );
    eq(occ.inLane, 2, "deux voitures dans la voie (garage exclu)");
    eq(occ.stopped, 1, "une arrêtée à son stand");
    approx(lapsAfterFill(10, 60, 65, 3.25)!, 20, 0.001, "plein plafonné au réservoir");
    approx(lapsAfterFill(10, null, null, 2.5)!, 4, 0.001, "sans plein : carburant actuel");
    eq(lapsAfterFill(10, 20, null, 0), null, "sans conso connue : rien");
    // C-5 (audit 2026-12-19) : menu en niveau visé — 10 L à bord, menu 40 L, 6,5 L/tour → 6,2 tours.
    approx(lapsAfterFill(10, 40, null, 6.5, false)!, 40 / 6.5, 0.001, "C-5 : niveau visé, pas un ajout");
    approx(lapsAfterFill(50, 40, null, 6.5, false)!, 50 / 6.5, 0.001, "C-5 : niveau sous l'essence à bord, pas de vidange");
  }
}
