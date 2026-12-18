/**
 * Suite « spotter avancé » (T13). Teste les fonctions pures de réponse du spotter,
 * à commencer par la prédiction de position à la sortie des stands (#151).
 */

import { section, ok, eq, approx } from "../assert";
import { predictPitExit, spotterBeforeGreen } from "@/lib/spotter";
import { PitLaneTracker, referenceLap, type PitLaneEvent } from "@/lib/pitLoss";
import { nearestRival, classRelation, sectorEdge, buildRivalInfo } from "@/lib/rival";
import { fuelToEnd, paceLapTime, type StrategySnapshot } from "@/lib/strategy";
import { inCriticalZone } from "@/lib/driving";
import type { LiveData, LiveStanding } from "@/lib/api";

const mk = (standings: Partial<LiveStanding>[]): LiveData =>
  ({ standings } as unknown as LiveData);
const car = (o: Partial<LiveStanding>): Partial<LiveStanding> => ({
  is_player: false,
  position: 0,
  time_behind_leader: 0,
  laps_behind_leader: 0,
  ...o,
});

export function run(): void {
  section("spotter.predictPitExit");
  const data = mk([
    car({ is_player: true, position: 3, time_behind_leader: 10, laps_behind_leader: 0 }),
    car({ position: 4, time_behind_leader: 25, laps_behind_leader: 0 }), // 15 s derrière → dans 20 s → saute
    car({ position: 5, time_behind_leader: 40, laps_behind_leader: 0 }), // 30 s derrière → hors 20 s
    car({ position: 2, time_behind_leader: 5, laps_behind_leader: 0 }), // devant
    car({ position: 6, time_behind_leader: 12, laps_behind_leader: 1 }), // un tour derrière → ignoré
  ]);

  const p = predictPitExit(data, 20);
  ok(p !== null, "prédiction produite");
  eq(p!.currentPos, 3, "position actuelle P3");
  eq(p!.lost, 1, "une voiture passe devant (P4 à 15 s < 20 s)");
  eq(p!.newPos, 4, "nouvelle position P4");

  const p2 = predictPitExit(data, 5);
  eq(p2!.lost, 0, "faible perte au stand → personne ne saute");
  eq(p2!.newPos, 3, "garde P3");

  // Grosse perte : les deux voitures du même tour passent devant (15 s et 30 s < 35 s).
  const p3 = predictPitExit(data, 35);
  eq(p3!.lost, 2, "grosse perte → 2 voitures sautent");
  eq(p3!.newPos, 5, "nouvelle position P5");

  ok(predictPitExit(mk([car({ position: 1 })]), 20) === null, "pas de joueur → null");
  ok(predictPitExit(data, 0) === null, "perte ≤ 0 → null");

  // ── #152 benchmark temps d'arrêt ──
  section("pitLoss (horloge de la séance)");
  {
    // Chaque tour : durée, passages dans la voie [début, fin] et arrêts [début, fin]
    // en secondes depuis le début du tour (une fin au-delà du tour déborde sur le
    // suivant : ligne franchie dans la voie), garage éventuel.
    type Lap = { t: number; pit?: [number, number][]; stop?: [number, number][]; garage?: boolean };
    const sim = (laps: Lap[]) => {
      const pit: [number, number][] = [];
      const stop: [number, number][] = [];
      const gar: [number, number][] = [];
      const ends: number[] = [];
      let t0 = 0;
      for (const l of laps) {
        for (const [a, b] of l.pit ?? []) pit.push([t0 + a, t0 + b]);
        for (const [a, b] of l.stop ?? []) stop.push([t0 + a, t0 + b]);
        if (l.garage) gar.push([t0, t0 + 5]);
        t0 += l.t;
        ends.push(t0);
      }
      const inside = (xs: [number, number][], t: number) => xs.some(([a, b]) => t >= a && t < b);
      const tr = new PitLaneTracker();
      const evs: PitLaneEvent[] = [];
      for (let i = 0; i * 0.05 <= t0 + 1; i++) {
        const et = i * 0.05;
        const g = inside(gar, et);
        const e = tr.push({
          et,
          inPits: g || inside(pit, et),
          inGarage: g,
          speedKmh: inside(stop, et) || g ? 0 : 60,
          totalLaps: ends.filter((x) => x <= et + 1e-9).length,
        });
        if (e) evs.push(e);
      }
      return evs;
    };
    const measured = (evs: PitLaneEvent[]) => evs.flatMap((e) => (e.kind === "measured" ? e.measures : []));

    // Monza, course réelle (résultats du jeu, 26/10/2025) : 1er tour 121,30 (écarté),
    // 112,05, entrée 124,01, sortie 179,83 (ligne dans la voie), 113,06.
    // Perte = 124,01 + 179,83 − 2 × 112,05 = 79,74 s ; arrêt supposé de 55 s.
    const monza = measured(
      sim([
        { t: 121.3 },
        { t: 112.05 },
        { t: 124.01, pit: [[116, 124.01 + 80]] },
        { t: 179.83, stop: [[3, 58]] },
        { t: 113.06 },
      ]),
    );
    eq(monza.length, 1, "Monza : arrêt mesuré");
    approx(monza[0].total, 79.74, 0.15, "Monza : perte ≈ 79,7 s");
    approx(monza[0].stopped, 55, 0.15, "Monza : arrêt ≈ 55 s");
    approx(monza[0].lane, 24.74, 0.2, "Monza : voie ≈ 24,7 s");

    // Spa, course réelle (08/06/2026) : temps du tour de sortie absent dans le jeu,
    // l'horloge le donne (725,95 − 555,61 = 170,34). Simple passage.
    const spa = measured(
      sim([{ t: 69.64 }, { t: 151.1 }, { t: 168.11, pit: [[160, 185]] }, { t: 170.34 }, { t: 149.23 }]),
    );
    approx(spa[0].total, 168.11 + 170.34 - 2 * 151.1, 0.15, "Spa : perte ≈ 36,3 s sans temps au tour du jeu");

    // Ligne hors de la voie : un seul tour touché.
    const one = measured(sim([{ t: 100 }, { t: 100 }, { t: 100 }, { t: 130, pit: [[40, 75]], stop: [[50, 60]] }, { t: 100 }]));
    approx(one[0].total, 30, 0.15, "un seul tour touché : perte 30 s");
    approx(one[0].lane, 20, 0.2, "voie 20 s");

    // Sortie du garage puis trois arrêts enchaînés, sans tour propre : en attente,
    // chiffrés au premier tour propre (voie 20 s par arrêt, tour normal 100 s).
    const chain = sim([
      { t: 100, garage: true },
      { t: 140, pit: [[40, 75]], stop: [[50, 70]] },
      { t: 145, pit: [[40, 75]], stop: [[50, 75]] },
      { t: 120, pit: [[40, 75]] },
      { t: 100 },
      { t: 100 },
    ]);
    eq(chain.filter((e) => e.kind === "pending").length, 3, "trois arrêts notés en attente");
    const late = measured(chain);
    eq(late.length, 3, "les trois chiffrés au premier tour propre");
    ok(late.every((m) => Math.abs(m.lane - 20) < 0.3), "chacun : voie ≈ 20 s");
    approx(late[1].total, 45, 0.3, "2e arrêt : 20 + 25 s");

    // Arrêts dos à dos, ligne dans la voie : le tour de sortie est le tour d'entrée suivant.
    const b2b = measured(
      sim([
        { t: 100 },
        { t: 100 },
        { t: 100 },
        { t: 110, pit: [[90, 140]] },
        { t: 150, stop: [[5, 25]], pit: [[140, 165]] },
        { t: 110 },
        { t: 100 },
      ]),
    );
    eq(b2b.length, 2, "dos à dos : les deux arrêts mesurés");
    ok(b2b.every((m) => Math.abs(m.lane - 25) < 0.3), "dos à dos : (370 − 300 − 20) / 2 = 25 s de voie chacun");

    // Retour au garage pendant l'arrêt : ignoré, sans chiffre.
    const gar = sim([{ t: 100 }, { t: 100 }, { t: 100 }, { t: 130, pit: [[40, 75]], garage: false }, { t: 100, garage: true }, { t: 100 }]);
    ok(gar.every((e) => e.kind !== "measured" || e.measures.every((m) => Math.abs(m.total - 30) < 0.3)), "garage : jamais de chiffre faux");
    const gar2 = sim([{ t: 100 }, { t: 100 }, { t: 100 }, { t: 100, pit: [[90, 115]] }, { t: 100, garage: true }, { t: 100 }]);
    ok(measured(gar2).length === 0 && gar2.some((e) => e.kind === "skipped" && e.garage), "passage fini au garage : ignoré");

    // Arrêt sous neutralisation : pas de chiffre (rythme du peloton faussé).
    {
      const tr = new PitLaneTracker();
      const evs: PitLaneEvent[] = [];
      let lap = 0;
      for (let i = 0; i <= 5000; i++) {
        const et = i * 0.1;
        lap = Math.floor(et / 100);
        const inPits = et >= 340 && et < 370;
        const e = tr.push({ et, inPits, inGarage: false, caution: et >= 300 && et < 400, speedKmh: 60, totalLaps: lap });
        if (e) evs.push(e);
      }
      ok(measured(evs).length === 0 && evs.some((e) => e.kind === "skipped"), "arrêt sous drapeau jaune : non mesuré");
    }

    // Aucun passage aux stands → rien.
    eq(sim([{ t: 100 }, { t: 100 }, { t: 100 }]).length, 0, "pas d'arrêt → aucun événement");
    approx(referenceLap([100, 101, 99, 130])!, 100, 1e-9, "tour normal : tour lent écarté, médiane");
  }

  // ── #148 attack/defend + #149 multiclasse ──
  section("rival.classRelation");
  eq(classRelation("GT3", "GT3"), "same", "même classe");
  eq(classRelation("GT3", "Hyper"), "faster", "rival Hyper = plus rapide");
  eq(classRelation("Hyper", "GT3"), "slower", "rival GT3 = plus lente");
  eq(classRelation("Foo", "Bar"), "other", "classes inconnues = other");

  section("rival.sectorEdge");
  {
    const e = sectorEdge([30, 40, 25], [31, 39, 27]); // Δ = [-1, +1, -2]
    eq(e.strong, 3, "plus fort au S3 (Δ le plus négatif)");
    eq(e.weak, 2, "plus faible au S2 (Δ le plus positif)");
    const e2 = sectorEdge([30, 40, 25], [35, 45, 30]); // partout plus rapide
    eq(e2.weak, null, "aucun secteur faible");
    ok(e2.strong !== null, "a un secteur fort");
    eq(sectorEdge([0, 0, 0], [30, 40, 25]).strong, null, "sans temps → null");
  }

  section("rival.nearestRival + buildRivalInfo");
  {
    const mkD = (standings: Partial<LiveStanding>[], player: unknown): LiveData =>
      ({ standings, player } as unknown as LiveData);
    const data = mkD(
      [
        car({ is_player: true, position: 3, vehicle_class: "GT3", time_behind_next: 2.5 }),
        car({ position: 2, vehicle_class: "GT3", time_behind_next: 5 }), // devant, 2.5 s
        car({ position: 4, vehicle_class: "Hyper", time_behind_next: 1.2, last_s1: 28, last_s2: 36, last_s3: 24 }), // derrière, 1.2 s
      ],
      { last_sectors: [30, 40, 25] },
    );
    const near = nearestRival(data, 3);
    ok(near !== null && near.side === "behind", "le plus proche = derrière (1.2 < 2.5)");
    const info = buildRivalInfo(data, 3)!;
    ok(info !== null, "info produite");
    eq(info.side, "behind", "côté derrière");
    approx(info.gap, 1.2, 1e-6, "écart 1.2 s");
    eq(info.classRel, "faster", "Hyper derrière = classe plus rapide");
    eq(info.weakSector, 2, "plus faible au S2 vs la Hyper");
    eq(info.strongSector, null, "aucun secteur plus fort vs la Hyper");
    // Personne à portée → null.
    const far = mkD([car({ is_player: true, position: 1, time_behind_next: 0 })], {});
    ok(buildRivalInfo(far, 3) === null, "aucun rival à portée → null");
  }

  // ── #157 fuel-to-end avec réserve ──
  section("strategy.fuelToEnd");
  {
    const snap = (o: Partial<StrategySnapshot>): StrategySnapshot =>
      ({ fuelPerLap: 3, fuelLapsRemaining: 5, sessionLapsLeft: 10, fuelNeeded: 30, fuelToAdd: 15, ...o } as StrategySnapshot);
    const a = fuelToEnd(snap({}), 1)!; // toAdd = 15 + 1×3 = 18
    eq(a.toAdd, 18, "toAdd avec réserve 1 tour = 18");
    ok(!a.sufficient, "pas suffisant");
    const b = fuelToEnd(snap({ fuelToAdd: -6 }), 1)!; // surplus 2 tours ; toAdd = -6+3 = -3
    ok(b.sufficient, "surplus → suffisant");
    approx(b.marginLaps, 2, 1e-6, "marge 2 tours");
    ok(fuelToEnd(snap({ sessionLapsLeft: null }), 1) === null, "tours restants inconnus → null");
    ok(fuelToEnd(snap({ fuelPerLap: 0 }), 1) === null, "conso nulle → null");
  }

  section("strategy.paceLapTime (tours restants d'une course au temps)");
  eq(paceLapTime(102, 100), 102, "dernier tour normal : gardé");
  eq(paceLapTime(125, 100), 100, "tour d'entrée aux stands (lent) : meilleur tour");
  eq(paceLapTime(0, 100), 100, "pas de dernier tour : meilleur tour");
  eq(paceLapTime(101, 0), 101, "pas de meilleur tour : dernier tour");
  eq(paceLapTime(0, 0), 0, "rien de connu : 0");

  // ── #150 silence en zone de freinage/virage ──
  section("driving.inCriticalZone");
  ok(inCriticalZone(0.6, 0), "freinage appuyé → critique");
  ok(inCriticalZone(0, 0.5), "fort braquage → critique");
  ok(inCriticalZone(0, -0.5), "braquage gauche (abs) → critique");
  ok(!inCriticalZone(0.2, 0.1), "roulage calme → non critique");
  section("spotter — muet avant le drapeau vert");
  {
    ok(spotterBeforeGreen({ session: 10, game_phase: 3 }), "course, tour de formation : muet");
    ok(spotterBeforeGreen({ session: 10, game_phase: 4 }), "course, décompte : muet");
    ok(!spotterBeforeGreen({ session: 10, game_phase: 5 }), "course, vert : parle");
    ok(!spotterBeforeGreen({ session: 10, game_phase: 6 }), "course, FCY : parle");
    ok(!spotterBeforeGreen({ session: 2, game_phase: 3 }), "essais : pas concerné");
    ok(!spotterBeforeGreen(null), "hors séance");
  }
}
