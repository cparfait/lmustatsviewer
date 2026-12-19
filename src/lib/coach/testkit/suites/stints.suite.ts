/**
 * Suite « relais par relais » (onglet Stratégie de la fiche de séance) : découpe aux
 * tours d'entrée, rythme et pente des tours propres, conso sans le tour de sortie
 * (plein compté par le jeu), usure, temps perdu à l'arrêt, équipiers, données absentes.
 */

import { section, eq, ok, approx } from "../assert";
import type { LapRow, ResultRow } from "@/lib/api";
import { compoundName, computeSessionStints, splitStints } from "@/lib/sessionStints";
import { blockStopLosses, pitLoss, pooledPitLoss, stopLosses } from "@/lib/debrief/compute";
import { loadCommunityRace, pickCommunityCar, wearFor, type CommunityRace } from "@/lib/communityRace";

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

export async function run(): Promise<void> {
  section("données de course de la communauté (D-93)");
  {
    const fig = (value: number) => ({ value, samples: 12, drivers: 4, from: "1.42", to: "1.50" });
    const r: CommunityRace = {
      version: "1.50",
      pit_loss: fig(60),
      cars: [
        { car: "BMW M4 LMGT3", fuel_per_lap: fig(0.027), wear: [{ compound: "Medium", ...fig(0.9) }, { compound: "Hard", ...fig(0.6) }] },
        { car: "BMW M4 LMGT3 Evo", fuel_per_lap: fig(0.026), wear: [] },
        { car: "Ferrari 296 LMGT3", fuel_per_lap: null, wear: [{ compound: "Medium", ...fig(1.1) }] },
      ],
    };
    eq(pickCommunityCar(r, "Team WRT 2026 #32:LM", [{ car: "BMW M4 LMGT3", livery: "Team WRT 2026 #32:LM" }])?.car, "BMW M4 LMGT3", "voiture reconnue par la livrée déjà roulée");
    eq(pickCommunityCar(r, "AF Corse Ferrari 296 LMGT3 #21")?.car, "Ferrari 296 LMGT3", "voiture reconnue par le nom du modèle");
    eq(pickCommunityCar(r, "Team WRT 2026 #32:LM"), null, "livrée inconnue : rien plutôt qu'une autre voiture");
    eq(pickCommunityCar(r, "BMW M4 LMGT3 Evo #46")?.car, "BMW M4 LMGT3 Evo", "le modèle le plus précis l'emporte");
    const bmw = r.cars[0];
    eq(wearFor(bmw, "Medium"), 0.9, "usure de la gomme roulée");
    eq(wearFor(bmw, "hard"), 0.6, "gomme sans casse");
    eq(wearFor(bmw, "Wet"), null, "gomme inconnue de la communauté : rien");
    eq(pickCommunityCar(null, "x"), null, "pas de données : rien");

    const combos = [
      { track: "Circuit de la Sarthe", track_course: "Circuit de la Sarthe Mulsanne", car_class: "GT3" },
      { track: "Circuit de la Sarthe", track_course: "Circuit de la Sarthe", car_class: "GT3" },
      { track: "Bahrain International Circuit", track_course: "Bahrain Outer Circuit", car_class: "GT3" },
    ];
    const asked: unknown[] = [];
    const get = async <T,>(route: string, q?: Record<string, string | number>): Promise<T | null> => {
      if (route === "combos") return { combos } as T;
      asked.push(q);
      return r as T;
    };
    eq((await loadCommunityRace("CIRCUIT DE LA SARTHE", "LMGT3", get))?.pit_loss?.value, 60, "classe et casse du direct reconnues");
    eq(asked[0], { course: "Circuit de la Sarthe", class: "GT3" }, "demandé sous les noms du serveur, tracé exact");
    eq(await loadCommunityRace("Bahrain Paddock Circuit", "LMGT3", get), null, "autre variante du circuit : rien");
  }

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
  // Audit 2026-12-19 (S-12) : 1 % par tour sur les 5 tours du relais (le 1er tour n'est pas relevé) = 5 %, plus 4 %.
  approx(s[1].wearPct!, 5, 1e-6, "usure du relais 2 (% de gomme), premier tour compris");
  approx(s[1].wearPerLapPct!, 1, 1e-6, "usure par tour");
  ok(s[0].endsWithStop && !s[1].endsWithStop, "seul le 1er relais finit par un arrêt");
  // Médiane des tours propres de la séance = 100,8 → 125 + 128 − 201,6 = 51,4.
  approx(s[0].pitLossS!, 51.4, 1e-6, "temps perdu à l'arrêt");
  ok(s[0].pitLossPlausible, "perte plausible");
  eq(s[1].pitLossS, null, "pas d'arrêt après le dernier relais");
  approx(pitLoss(laps)!, 51.4, 1e-6, "le débrief garde la même perte");

  // Courses réelles (résultats du jeu). Spa 08/06/2026 : tour de sortie sans temps
  // (« --.---- »), sa durée vient de l'horloge (et du tour suivant − et du tour).
  {
    const t = (n: number, time: number | null, et: number, o: Partial<LapRow> = {}) => lap(n, 0, { lap_time: time, et, ...o });
    const spa = [
      t(1, null, 69.6425),
      t(2, 151.1036, 236.3983),
      t(3, 168.1108, 387.5018, { is_pit: true }),
      t(4, null, 555.6126),
      t(5, 149.2262, 725.9468),
      t(6, 150.0, 875.1730),
    ];
    approx(stopLosses(spa).get(3)!, 168.1108 + (725.9468 - 555.6126) - 2 * 150.0, 1e-6, "Spa : tour de sortie chronométré à l'horloge");
    // Monza 26/10/2025 : 124,014 + 179,835 − 2 × médiane des tours propres.
    const monza = [121.2975, 112.0534, 124.014, 179.8349, 113.0573, 112.3435, 115.4453, 112.3651, 112.403, 112.0287, 111.9255].map((x, i) =>
      lap(i + 1, x, { is_pit: i === 2 }),
    );
    const ref = [112.0534, 113.0573, 112.3435, 115.4453, 112.3651, 112.403, 112.0287, 111.9255].sort((x, y) => x - y);
    approx(stopLosses(monza).get(3)!, 124.014 + 179.8349 - 2 * ((ref[3] + ref[4]) / 2), 1e-6, "Monza : perte ≈ 79,4 s");
    // Arrêts dos à dos (tours 4 et 5 au stand) : un bloc de 3 tours, perte partagée.
    const b2b = [100, 100, 100, 130, 150, 125, 100, 100].map((x, i) => lap(i + 1, x, { is_pit: i === 3 || i === 4 }));
    const l = stopLosses(b2b);
    approx(l.get(4)!, (130 + 150 + 125 - 300) / 2, 1e-6, "dos à dos : (Σ − 3 × 100) / 2 chacun");
    eq(l.get(5), l.get(4), "dos à dos : même perte pour les deux arrêts");
    eq(stopLosses([100, 100, 100].map((x, i) => lap(i + 1, x, { is_pit: i === 0 }))).get(1), null, "arrêt au 1er tour : pas de perte");

    // Regroupement de plusieurs courses : arrêt de réparation écarté, minimum 2 arrêts.
    eq(pooledPitLoss([60]), null, "un seul arrêt : pas assez sûr");
    eq(pooledPitLoss([60, 110]), null, "deux arrêts en désaccord : on ne sait pas lequel croire");
    approx(pooledPitLoss([60, 64])!, 62, 1e-9, "deux arrêts d'accord : médiane");
    approx(pooledPitLoss([26, 32])!, 29, 1e-9, "deux petits arrêts à 6 s près : d'accord");
    eq(blockStopLosses(b2b).length, 1, "arrêts dos à dos : un seul échantillon");
    approx(pooledPitLoss([58, 62, 60, 115])!, 60, 1e-9, "réparations (115 s) écartées");
    approx(pooledPitLoss([45, 70, 58, 62])!, 60, 1e-9, "plein seul et plein + pneus gardés");
    eq(pooledPitLoss([3, 200, 60]), null, "hors bande 8-120 s ignorés, il en reste un");
  }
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
