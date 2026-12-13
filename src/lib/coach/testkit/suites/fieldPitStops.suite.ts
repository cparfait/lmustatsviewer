/**
 * Suite « arrêts du plateau » : regroupement par voiture des arrêts relevés en
 * direct (onglet Stratégie de la fiche de séance). Module pur.
 */

import { section, ok, eq } from "../assert";
import type { ResultRow } from "@/lib/api";
import { formatStopSeconds, groupStopsByCar, type FieldPitStop } from "@/lib/fieldPitStops";

const stop = (o: Partial<FieldPitStop>): FieldPitStop => ({
  car_id: 1,
  driver: "A",
  driver_out: "A",
  vehicle: "Car",
  car_class: "GT3",
  is_player: false,
  lap: 10,
  entry_et: 100,
  lane_s: 50,
  stop_s: 25,
  fuel_added: null,
  energy_added: null,
  tyres_changed: null,
  tyres_fresh: null,
  compound: null,
  penalty: null,
  ...o,
});

const res = (o: Partial<ResultRow>): ResultRow => ({ driver_name: "", position: 0, car_class: "GT3", car_number: 0, is_player: false, ...o }) as ResultRow;

export function run(): void {
  section("Arrêts du plateau : regroupement par voiture");

  const results = [
    res({ driver_name: "Leader", position: 1, car_number: 7 }),
    res({ driver_name: "B", position: 2, car_number: 51, is_player: true }),
  ];
  const cars = groupStopsByCar(
    [
      stop({ car_id: 3, driver: "B", driver_out: "B", entry_et: 900, lap: 20, lane_s: 60, stop_s: 30 }),
      stop({ car_id: 3, driver: "B", driver_out: "B", entry_et: 300, lap: 8, lane_s: 50, stop_s: 20 }),
      stop({ car_id: 9, driver: "Co-pilote", driver_out: "Leader", entry_et: 500, lap: 12, lane_s: 70, stop_s: null }),
      stop({ car_id: 4, driver: "Parti", driver_out: "Parti", entry_et: 400 }),
    ],
    results,
  );
  eq(cars.map((c) => c.driver), ["Leader", "B", "Parti"], "ordre du classement final, voiture inconnue à la fin");
  eq(cars[0].carNumber, 7, "voiture retrouvée par le pilote de sortie (relais)");
  eq(cars[1].stops.map((s) => s.lap), [8, 20], "arrêts d'une voiture dans l'ordre de la séance");
  eq(cars[1].totalLane, 110, "total dans la voie");
  eq(cars[1].totalStop, 50, "total à l'arrêt");
  ok(cars[1].isPlayer, "voiture du joueur reconnue");
  eq(cars[0].totalStop, null, "un arrêt sans temps : total inconnu");
  eq(cars[2].position, Infinity, "voiture absente du classement");
  eq(groupStopsByCar([], results).length, 0, "aucun arrêt : liste vide");

  section("Arrêts du plateau : format des durées");
  eq(formatStopSeconds(24.349), "24.3", "dixième de seconde");
  eq(formatStopSeconds(null), "—", "inconnu");
}
