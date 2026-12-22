/**
 * Simulateur de course (audit du 22 décembre 2026, A-13) : une vraie course au temps est
 * déroulée tour après tour (arrêts, neutralisation, pluie, plusieurs classes), et ce que
 * l'app annonce en route est comparé à ce qui s'est passé. Les réglages des essais restent
 * simples et écrits ici : ce sont des cas de calcul, pas des mesures du jeu.
 */
import { section, ok, eq } from "../assert";
import type { LiveData, LiveStanding } from "@/lib/api";
import { computeStrategy, stopLapsToCover, timedRaceLaps } from "@/lib/strategy";
import { stopsNeeded } from "@/lib/engineer/pitWindow";

const LEN = 7000;

interface Car {
  driver: string;
  cls: string;
  /** Tour au vert (s). */
  lap: number;
  /** Tours d'un relais à plein. */
  stint: number;
  loss: number;
  player?: boolean;
}

interface Pass {
  /** Instant du passage de ligne. */
  at: number;
  /** Début du tour qui suit (après l'arrêt éventuel). */
  next: number;
  pits: number;
  range: number;
}

/** Vitesse relative à l'instant `t` (1 = au vert ; 0,5 = deux fois plus lent). */
type Speed = (t: number) => number;
const green: Speed = () => 1;

/** Durée d'un tour commencé à `t0`, intégrée par pas de 1 s. */
function lapFrom(t0: number, lap: number, speed: Speed): number {
  if (speed === green) return lap;
  let done = 0;
  let t = t0;
  while (done < lap) {
    const step = Math.min(1, (lap - done) / speed(t));
    done += step * speed(t);
    t += step;
  }
  return t - t0;
}

/** Passages de ligne d'une voiture jusqu'à `until` et un peu au-delà. */
function drive(c: Car, until: number, speed: Speed): Pass[] {
  const out: Pass[] = [];
  let t = 0;
  let range = c.stint;
  let pits = 0;
  while (t < until + 3 * c.lap) {
    t += lapFrom(t, c.lap, speed);
    range--;
    const at = t;
    if (range < 1 && at < until) {
      t += c.loss;
      range = c.stint;
      pits++;
    }
    out.push({ at, next: t, pits, range });
  }
  return out;
}

/** État d'une voiture à l'instant `t`. */
function standing(c: Car, passes: Pass[], t: number, position: number): { s: LiveStanding; range: number } {
  const done = passes.filter((p) => p.next <= t).length;
  const start = done ? passes[done - 1].next : 0;
  const frac = Math.min(0.999, (t - start) / (passes[done].at - start));
  return {
    s: {
      driver: c.driver,
      is_player: !!c.player,
      position,
      vehicle_class: c.cls,
      total_laps: done,
      num_pitstops: done ? passes[done - 1].pits : 0,
      lap_dist: frac * LEN,
      last_lap_time: c.lap,
      best_lap_time: c.lap,
      finish_status: 0,
    } as LiveStanding,
    range: (done ? passes[done - 1].range : c.stint) - frac,
  };
}

interface Result {
  /** Plus gros écart (tours) entre l'annonce et la réalité, sur toute la course. */
  worst: number;
  /** Manque d'essence (tours, marge comprise) dans les deux derniers relais : c'est là que se décide le dernier plein. */
  short: number;
  laps: number;
}

function simulate(raceS: number, leader: Car, me: Car, speed: Speed = green, everyS = 300): Result {
  const lp = drive(leader, raceS, speed);
  const flag = lp.find((p) => p.at >= raceS)!.at;
  const mp = me === leader ? lp : drive(me, flag, speed);
  const total = mp.findIndex((p) => p.at >= flag) + 1;
  let worst = 0;
  let short = 0;
  for (let t = 60; t < raceS; t += everyS) {
    const L = standing(leader, lp, t, 1);
    const M = me === leader ? L : standing(me, mp, t, 2);
    const session = {
      session: 10,
      session_time: t,
      end_et: raceS,
      max_laps: 2147483647,
      track_length: LEN,
      game_phase: 5,
      race_stops: { loss_s: me.loss, stint_laps: me.stint, range_laps: M.range },
    } as unknown as NonNullable<LiveData["session"]>;
    const cars = me === leader ? [M.s] : [L.s, M.s];
    const said = timedRaceLaps(session, cars);
    const real = total - M.s.total_laps;
    worst = Math.max(worst, Math.abs((said?.lapsLeft ?? 0) - real));
    const tel = { fuel_consumption: 3, fuel: 3 * M.range, fuel_laps_remaining: M.range } as LiveData["telemetry"];
    const strat = computeStrategy(session, null, tel, 0, cars);
    if (real <= 2 * me.stint) short = Math.max(short, real - M.s.lap_dist / LEN - (strat?.lapsToCover ?? 0));
  }
  return { worst, short, laps: total };
}

const car = (o: Partial<Car>): Car => ({ driver: "Me", cls: "GT3", lap: 122, stint: 28, loss: 65, ...o });

export function run(): void {
  section("simulateur — course au temps, arrêts compris");
  {
    const cases: [string, number, Car, number][] = [
      ["1 h, sans arrêt décisif", 1, car({ player: true, lap: 103, stint: 33, loss: 60 }), 35],
      ["6 h, Hypercar", 6, car({ player: true, lap: 103, stint: 33, loss: 60 }), 207],
      ["6 h, GT3", 6, car({ player: true, lap: 122, stint: 28, loss: 65 }), 174],
      ["24 h", 24, car({ player: true, lap: 210, stint: 12, loss: 65 }), 402],
    ];
    for (const [name, h, me, laps] of cases) {
      const r = simulate(h * 3600, me, me);
      eq(r.laps, laps, `${name} : tours de la simulation`);
      ok(r.worst <= 1, `${name} : tours restants justes à 1 près toute la course (écart ${r.worst})`);
      ok(r.short <= 1e-6, `${name} : essence jamais prévue trop courte (${r.short.toFixed(2)} tour)`);
    }
  }

  section("simulateur — multiclasse");
  {
    const hyper = car({ driver: "H", cls: "Hypercar", lap: 103, stint: 33, loss: 60 });
    const gt = car({ player: true });
    for (const h of [1, 6, 24]) {
      const r = simulate(h * 3600, hyper, gt);
      ok(r.worst <= 1, `${h} h, GT3 derrière une Hypercar : juste à 1 tour près (écart ${r.worst})`);
      ok(r.short <= 1e-6, `${h} h : distance à couvrir jamais trop courte (${r.short.toFixed(2)} tour)`);
    }
    // Un leader aux relais plus courts que les nôtres : ses arrêts vus corrigent l'estimation.
    const thirsty = car({ driver: "H", cls: "Hypercar", lap: 103, stint: 22, loss: 60 });
    const r = simulate(6 * 3600, thirsty, gt);
    ok(r.worst <= 2, `relais du leader plus courts : 2 tours au plus (écart ${r.worst})`);
    ok(r.short <= 1e-6, `relais du leader plus courts : essence suffisante (${r.short.toFixed(2)} tour)`);
  }

  section("simulateur — neutralisation et pluie");
  {
    // Une demi-heure à mi-vitesse : le calcul ne peut pas la prévoir, mais il se recale ensuite.
    const sc: Speed = (t) => (t > 7200 && t < 9000 ? 0.5 : 1);
    const me = car({ player: true });
    const lp = drive(me, 6 * 3600, sc);
    const total = lp.findIndex((p) => p.at >= 6 * 3600) + 1;
    const after = standing(me, lp, 10000, 1);
    const session = { session: 10, session_time: 10000, end_et: 21600, max_laps: 0, track_length: LEN, game_phase: 5, race_stops: { loss_s: 65, stint_laps: 28, range_laps: after.range } } as unknown as NonNullable<LiveData["session"]>;
    const left = timedRaceLaps(session, [after.s])?.lapsLeft ?? 0;
    ok(Math.abs(left - (total - after.s.total_laps)) <= 1, "après la neutralisation : de nouveau juste à 1 tour près");
    // Pluie jusqu'au bout : tours 15 % plus lents, rythme lu sur les derniers tours.
    const wet = simulate(6 * 3600, car({ player: true, lap: 140, stint: 30 }), car({ player: true, lap: 140, stint: 30 }));
    ok(wet.short <= 1e-6, "course sous la pluie : essence suffisante");
  }

  section("simulateur — durée des arrêts inconnue : ancien calcul");
  {
    const me = { is_player: true, position: 1, lap_dist: 0, last_lap_time: 100, best_lap_time: 100, total_laps: 0, num_pitstops: 0 } as LiveStanding;
    const sc = { session: 10, session_time: 0, end_et: 3600, max_laps: 0, track_length: LEN, game_phase: 5 } as unknown as NonNullable<LiveData["session"]>;
    eq(timedRaceLaps(sc, [me])?.lapsLeft, 36, "sans `race_stops` : temps / tour");
    eq(timedRaceLaps({ ...sc, race_stops: { loss_s: 60, range_laps: 50, stint_laps: 50 } }, [me])?.lapsLeft, 36, "aucun arrêt à faire : rien à retirer");
    const st = computeStrategy({ ...sc, race_stops: { loss_s: 60, range_laps: 20, stint_laps: 20 } }, null, { fuel_consumption: 3, fuel: 60, fuel_laps_remaining: 20 } as LiveData["telemetry"], 0, [me]);
    eq(stopsNeeded(stopLapsToCover(st), 20, 20), 1, "un seul arrêt annoncé");
  }
}
