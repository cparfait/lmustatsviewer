/**
 * Arrêts du joueur comparés aux arrêts semblables de sa classe (module pur).
 *
 * La perte d'un arrêt (tours d'entrée et de sortie − 2 × tour propre médian de la voiture)
 * n'a de sens que face à un arrêt du même genre. Un arrêt n'est donc comparé que si :
 *
 * - de l'essence a été ajoutée ou des pneus changés (un drive-through ou une réparation
 *   seule n'en est pas un) ;
 * - il est isolé (pas deux passages de suite) et sa perte est plausible ;
 * - la classe roulait normalement (ni neutralisation, ni pluie soudaine) ;
 * - au moins `MIN_CARS` autres voitures ont fait le même service, avec un plein proche.
 *
 * Limite : le fichier ne dit pas si une réparation ou une pénalité s'est ajoutée au plein.
 */

import type { LapRow, ResultRow } from "@/lib/api";

/** Gomme qui remonte d'au moins 1 % sur une roue d'un tour au suivant : pneu changé. */
const TYRE_RISE = 0.01;
export const tyreChanged = (a: LapRow, b: LapRow) =>
  (["twfl", "twfr", "twrl", "twrr"] as const).some((k) => (b[k] ?? 0) - (a[k] ?? 0) >= TYRE_RISE - 1e-9);

/** Essence en hausse d'au moins 2 % du réservoir d'un tour au suivant : plein. */
const FUEL_RISE = 0.02;
/** Pleins « proches » : au plus 10 % du réservoir d'écart (le temps de remplissage compte). */
const FUEL_MATCH = 0.1;
/** Autres voitures comparables, au moins. */
export const MIN_CARS = 3;
/** Tour médian de la classe au-delà de 107 % de son rythme : neutralisation ou pluie. */
const SLOW_FIELD = 1.07;
/** Sous 2 s, l'écart se confond avec le trafic des tours d'entrée et de sortie. */
export const STOP_DELTA_MIN_S = 2;

export interface StopCompare {
  /** Tour d'entrée aux stands. */
  lap: number;
  /** Perte de cet arrêt (s), et perte médiane des arrêts semblables. */
  lossS: number;
  refS: number;
  /** > 0 = plus long que les autres. */
  deltaS: number;
  /** Autres voitures comparées. */
  cars: number;
}

interface Service {
  lap: number;
  lossS: number;
  tyres: boolean;
  fuel: number;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Arrêts du joueur face aux semblables de la classe, dans l'ordre des tours ([] = rien de comparable). */
export function compareStops(o: {
  me: ResultRow;
  classRows: ResultRow[];
  laps: LapRow[];
  /** `stopLosses` et `cleanLaps` du débrief (passés pour éviter un import en boucle). */
  losses: (laps: LapRow[]) => Map<number, number | null>;
  clean: (laps: LapRow[]) => { lap_time: number }[];
  /** Perte plausible (s). */
  band: [number, number];
}): StopCompare[] {
  const names = new Set(o.classRows.map((r) => r.driver_name));
  if (names.size !== o.classRows.length) return [];
  const byCar = new Map<string, LapRow[]>();
  for (const l of o.laps) {
    if (!names.has(l.driver_name)) continue;
    const arr = byCar.get(l.driver_name);
    if (arr) arr.push(l);
    else byCar.set(l.driver_name, [l]);
  }
  if (!byCar.get(o.me.driver_name)?.some((l) => l.is_pit)) return [];

  // Rythme de la classe à chaque tour, hors tours d'entrée et de sortie des stands.
  const field = new Map<number, number[]>();
  for (const laps of byCar.values()) {
    laps.sort((a, b) => a.lap_num - b.lap_num);
    const clean = o.clean(laps).map((l) => l.lap_time);
    if (!clean.length) continue;
    const ref = median(clean);
    const pits = new Set(laps.filter((l) => l.is_pit).map((l) => l.lap_num));
    for (const l of laps) {
      if (!(l.lap_time != null && l.lap_time > 0) || pits.has(l.lap_num) || pits.has(l.lap_num - 1)) continue;
      const arr = field.get(l.lap_num);
      if (arr) arr.push(l.lap_time / ref);
      else field.set(l.lap_num, [l.lap_time / ref]);
    }
  }
  const slow = (lap: number) => {
    const xs = field.get(lap);
    return !!xs?.length && median(xs) > SLOW_FIELD;
  };

  const servicesOf = (laps: LapRow[]): Service[] => {
    const byNum = new Map(laps.map((l) => [l.lap_num, l]));
    const out: Service[] = [];
    for (const [lap, loss] of o.losses(laps)) {
      if (loss == null || loss < o.band[0] || loss > o.band[1]) continue;
      if (byNum.get(lap - 1)?.is_pit || byNum.get(lap + 1)?.is_pit) continue;
      if (slow(lap) || slow(lap + 1)) continue;
      // Stand avant la ligne : le tour d'entrée porte déjà le plein ; après : le tour de sortie.
      let fuel = 0;
      let tyres = false;
      for (const n of [lap - 1, lap]) {
        const a = byNum.get(n);
        const b = byNum.get(n + 1);
        if (!a || !b) continue;
        if (a.fuel != null && b.fuel != null) fuel = Math.max(fuel, b.fuel - a.fuel);
        if (a.twfl != null && b.twfl != null) tyres ||= tyreChanged(a, b);
      }
      if (fuel < FUEL_RISE) fuel = 0;
      if (fuel > 0 || tyres) out.push({ lap, lossS: loss, tyres, fuel });
    }
    return out;
  };

  const rivals = [...byCar].filter(([name]) => name !== o.me.driver_name).map(([, laps]) => servicesOf(laps));
  const out: StopCompare[] = [];
  for (const s of servicesOf(byCar.get(o.me.driver_name)!)) {
    // Une valeur par voiture : celle qui s'arrête souvent ne pèse pas plus que les autres.
    const refs = rivals
      .map((xs) => xs.filter((x) => x.tyres === s.tyres && Math.abs(x.fuel - s.fuel) <= FUEL_MATCH).map((x) => x.lossS))
      .filter((xs) => xs.length > 0)
      .map(median);
    if (refs.length < MIN_CARS) continue;
    const refS = median(refs);
    out.push({ lap: s.lap, lossS: s.lossS, refS, deltaS: s.lossS - refS, cars: refs.length });
  }
  return out.sort((a, b) => a.lap - b.lap);
}
