/**
 * Coût des contacts (module pur, sans IA) : secondes perdues et place d'arrivée sans eux.
 *
 * Le temps perdu est l'écart au tour propre médian du pilote, sur le tour du contact et le
 * suivant (voiture abîmée, retour en piste). Ce que toute la classe a perdu au même tour
 * (neutralisation, averse) est retiré : ce n'est pas le contact.
 *
 * Non mesurable, donc jamais chiffré : un contact au premier tour, dans un tour de stand ou
 * juste après. La place est une estimation **au temps** : elle ne dit rien du trafic.
 */
import type { LapRow, ResultRow } from "@/lib/api";

/** En dessous, l'écart d'un tour est celui d'un tour ordinaire (s). */
export const CONTACT_NOISE_S = 0.5;
/** Voitures de la classe nécessaires pour lire un ralentissement commun. */
const FIELD_MIN = 3;

export interface ContactCost {
  /** Temps perdu (s), arrondi au dixième. */
  lostS: number;
  /** Contacts dont le tour a pu être mesuré, et ceux qui ne l'ont pas été. */
  measured: number;
  unmeasured: number;
  /** Place en classe sans ce temps perdu ; null si elle ne peut pas être estimée. */
  classPosWithout: number | null;
}

type TimedLap = LapRow & { lap_time: number };

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Ralentissement commun de la classe à chaque tour (s, jamais négatif). */
function fieldSlowdown(laps: LapRow[], rivals: Set<string>, clean: (l: LapRow[]) => TimedLap[]): (lap: number) => number {
  const byDriver = new Map<string, LapRow[]>();
  for (const l of laps) {
    if (!rivals.has(l.driver_name)) continue;
    const arr = byDriver.get(l.driver_name) ?? [];
    arr.push(l);
    byDriver.set(l.driver_name, arr);
  }
  const gaps = new Map<number, number[]>();
  for (const mine of byDriver.values()) {
    const ref = clean(mine);
    if (ref.length < 3) continue;
    const m = median(ref.map((l) => l.lap_time));
    const pits = new Set(mine.filter((l) => l.is_pit).map((l) => l.lap_num));
    for (const l of mine) {
      if (!l.lap_time || l.lap_time <= 0 || pits.has(l.lap_num) || pits.has(l.lap_num - 1)) continue;
      const arr = gaps.get(l.lap_num) ?? [];
      arr.push(l.lap_time - m);
      gaps.set(l.lap_num, arr);
    }
  }
  return (lap) => {
    const g = gaps.get(lap) ?? [];
    return g.length >= FIELD_MIN ? Math.max(0, median(g)) : 0;
  };
}

/**
 * Coût des contacts du pilote, ou `null` s'il n'y en a pas ou si aucun n'est mesurable.
 * `clean` = tours propres d'un pilote (`cleanLaps` de `compute.ts`).
 */
export function contactCost(o: {
  me: ResultRow;
  finished: boolean;
  classRows: ResultRow[];
  laps: LapRow[];
  myLaps: LapRow[];
  contactLaps: Set<number>;
  clean: (l: LapRow[]) => TimedLap[];
}): ContactCost | null {
  if (!o.contactLaps.size) return null;
  const ref = o.clean(o.myLaps);
  if (ref.length < 3) return null;
  const base = median(ref.map((l) => l.lap_time));
  const byNum = new Map(o.myLaps.map((l) => [l.lap_num, l]));
  const pits = new Set(o.myLaps.filter((l) => l.is_pit).map((l) => l.lap_num));
  const usable = (n: number) => n > 1 && !pits.has(n) && !pits.has(n - 1) && (byNum.get(n)?.lap_time ?? 0) > 0;
  const field = fieldSlowdown(o.laps, new Set(o.classRows.filter((r) => !r.is_player).map((r) => r.driver_name)), o.clean);

  const counted = new Set<number>();
  let measured = 0;
  for (const lap of o.contactLaps) {
    if (!usable(lap)) continue;
    measured++;
    counted.add(lap);
    if (usable(lap + 1)) counted.add(lap + 1);
  }
  if (!measured) return null;
  let lost = 0;
  for (const n of counted) {
    const gap = byNum.get(n)!.lap_time! - base - field(n);
    if (gap >= CONTACT_NOISE_S) lost += gap;
  }
  const lostS = Math.round(lost * 10) / 10;
  return { lostS, measured, unmeasured: o.contactLaps.size - measured, classPosWithout: placeWithout(o, lostS) };
}

/** Place en classe si ces secondes n'avaient pas été perdues : arrivés dans le même tour seulement. */
function placeWithout(o: { me: ResultRow; finished: boolean; classRows: ResultRow[] }, lostS: number): number | null {
  const { me } = o;
  if (!o.finished || me.class_position <= 0 || !me.finish_time || me.finish_time <= 0) return null;
  const mine = me.finish_time - lostS;
  const passed = o.classRows.filter(
    (r) =>
      !r.is_player && r.class_position > 0 && r.class_position < me.class_position &&
      r.laps_count === me.laps_count && r.finish_time != null && r.finish_time > mine,
  ).length;
  return me.class_position - passed;
}
