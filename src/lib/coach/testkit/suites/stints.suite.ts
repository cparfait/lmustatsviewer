/**
 * Suite « relais par relais » (onglet Stratégie de la fiche de séance) : découpe aux
 * tours d'entrée, rythme et pente des tours propres, conso sans le tour de sortie
 * (plein compté par le jeu), usure, temps perdu à l'arrêt, équipiers, données absentes.
 */

import { section, eq, ok, approx } from "../assert";
import type { LapRow, ResultRow } from "@/lib/api";
import { compoundName, computeSessionStints, splitStints } from "@/lib/sessionStints";
import { pitLoss } from "@/lib/debrief/compute";

const lap = (n: number, time: number, o: Partial<LapRow> = {}): LapRow => ({
  driver_name: "Me",
  lap_num: n,
  position: 1,
  lap_time: time,
  s1: 30,
  s2: 30,
  s3: time - 60,
  top_speed: 250,
  fuel: 0.5,
  fuel_used: 0.03,
  twfl: 1 - n * 0.01,
  twfr: 1 - n * 0.01,
  twrl: 1 - n * 0.01,
  twrr: 1 - n * 0.01,
  fcompound: "0,Medium",
  rcompound: "0,Medium",
  is_pit: false,
  is_valid: true,
  et: n * 100,
  ...o,
});

const row = (o: Partial<ResultRow>): ResultRow =>
  ({
    id: 1,
    driver_name: "Me",
    is_player: true,
    car_type: "Car",
    car_class: "GT3",
    car_number: 7,
    team_name: "Team",
    pitstops: 1,
    ...o,
  }) as ResultRow;

export function run(): void {
  section("relais par relais");

  eq(compoundName("0,Medium"), "Medium", "gomme lue après la virgule");
  eq(compoundName(""), null, "gomme vide = inconnue");
  eq(splitStints([lap(1, 100), lap(2, 100, { is_pit: true }), lap(3, 130)]).map((s) => s.length), [2, 1], "coupure au tour d'entrée");

  // Relais 1 : tours 1..6 (6 = entrée), relais 2 : 7..12 (7 = sortie, plein compté).
  const laps: LapRow[] = [
    lap(1, 105),
    lap(2, 100.0),
    lap(3, 100.2),
    lap(4, 100.4),
    lap(5, 100.6),
    lap(6, 125, { is_pit: true, fuel_used: 0.02 }),
    lap(7, 128, { fuel_used: -0.6, fcompound: "0,Hard", rcompound: "0,Hard", twfl: 1, twfr: 1, twrl: 1, twrr: 1 }),
    lap(8, 101, { fcompound: "0,Hard", rcompound: "0,Hard", fuel_used: 0.04, twfl: 0.99, twfr: 0.99, twrl: 0.99, twrr: 0.99 }),
    lap(9, 101, { fcompound: "0,Hard", rcompound: "0,Hard", fuel_used: 0.04, twfl: 0.98, twfr: 0.98, twrl: 0.98, twrr: 0.98 }),
    lap(10, 101, { fcompound: "0,Hard", rcompound: "0,Hard", fuel_used: 0.04, twfl: 0.97, twfr: 0.97, twrl: 0.97, twrr: 0.97 }),
    lap(11, 101, { fcompound: "0,Hard", rcompound: "0,Hard", fuel_used: 0.04, twfl: 0.96, twfr: 0.96, twrl: 0.96, twrr: 0.96 }),
  ];
  const s = computeSessionStints([row({})], laps);
  eq(s.length, 2, "deux relais");
  eq([s[0].fromLap, s[0].toLap, s[1].fromLap, s[1].toLap], [1, 6, 7, 11], "tours de…à");
  eq(s[0].compound, "Medium", "gomme du 1er relais");
  eq(s[1].compound, "Hard", "gomme du 2e relais");
  approx(s[0].paceS!, 100.3, 1e-6, "rythme = médiane des tours propres (tour 1 et entrée exclus)");
  approx(s[0].trendSPerLap!, 0.2, 1e-3, "pente +0,2 s/tour");
  approx(s[1].trendSPerLap!, 0, 1e-3, "pente nulle");
  eq(s[1].cleanLaps, 4, "tour de sortie hors des tours propres");
  approx(s[0].fuelPerLapPct!, 3, 1e-6, "conso relais 1 sans le tour d'entrée");
  approx(s[1].fuelPerLapPct!, 4, 1e-6, "conso relais 2 sans le tour de sortie (plein)");
  eq(s[0].vePerLapPct, null, "énergie virtuelle absente du fichier");
  approx(s[1].wearPct!, 4, 1e-6, "usure du relais 2 (% de gomme)");
  approx(s[1].wearPerLapPct!, 1, 1e-6, "usure par tour");
  ok(s[0].endsWithStop && !s[1].endsWithStop, "seul le 1er relais finit par un arrêt");
  // Médiane des tours propres de la séance = 100,8 → 125 + 128 − 201,6 = 51,4.
  approx(s[0].pitLossS!, 51.4, 1e-6, "temps perdu à l'arrêt");
  ok(s[0].pitLossPlausible, "perte plausible");
  eq(s[1].pitLossS, null, "pas d'arrêt après le dernier relais");
  approx(pitLoss(laps)!, 51.4, 1e-6, "le débrief garde la même perte");
  eq(new Set(s.map((x) => x.driver)).size, 1, "un seul pilote");

  // Course en ligne : ni carburant ni usure → null, la ligne reste.
  const online = laps.map((l) => ({ ...l, fuel: null, fuel_used: null, twfl: null, twfr: null, twrl: null, twrr: null }));
  const so = computeSessionStints([row({})], online);
  eq(so.length, 2, "relais présents sans carburant ni usure");
  ok(so.every((x) => x.fuelPerLapPct == null && x.wearPct == null), "carburant et usure absents = null");
  ok(so[0].paceS != null, "rythme toujours calculé");

  // Énergie virtuelle fournie : sortie exclue, comme le carburant.
  const withVe = laps.map((l) => ({ ...l, ve_used: l.lap_num === 7 ? -0.5 : 0.05 }));
  approx(computeSessionStints([row({})], withVe)[1].vePerLapPct!, 5, 1e-6, "énergie virtuelle par tour");

  // Équipier : même voiture, relais 2 à son nom.
  const mate = laps.map((l) => (l.lap_num >= 7 ? { ...l, driver_name: "Mate" } : l));
  const sm = computeSessionStints([row({}), row({ id: 2, driver_name: "Mate", is_player: false })], mate);
  eq(sm.map((x) => x.driver), ["Me", "Mate"], "pilote par relais");
  const other = computeSessionStints([row({}), row({ id: 2, driver_name: "Mate", is_player: false, car_number: 8 })], mate);
  eq(other.length, 1, "une autre voiture n'est pas un équipier");

  eq(computeSessionStints([row({ is_player: false })], laps).length, 0, "sans joueur : rien");
}
