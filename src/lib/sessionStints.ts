/**
 * Relais par relais d'une séance (module pur), pour l'onglet Stratégie de la fiche.
 *
 * Tout vient des tours du fichier de résultats (`LapRow`). Un relais se termine au
 * tour d'entrée aux stands (`is_pit`) ; le suivant commence au tour de sortie.
 *
 * Par relais : tours (de…à), pilote (équipiers de la même voiture), gomme, rythme
 * (médiane des tours propres), tendance (pente des tours propres, s/tour, via
 * `analyzeStint`), carburant par tour (`meanFuelUse`, sans le tour de sortie où le
 * jeu compte le plein, ni le tour d'entrée), énergie virtuelle par tour si le tour
 * la porte, usure des pneus sur le relais, temps perdu à l'arrêt qui suit
 * (`stopLosses` du débrief).
 *
 * Règle d'honnêteté du débrief : une valeur qu'on ne sait pas mesurer vaut `null`
 * (courses en ligne sans carburant ni usure : la ligne reste, les cases sont vides).
 */

import type { LapRow, ResultRow } from "@/lib/api";
import { cleanLaps, PIT_LOSS_BAND, stopLosses } from "@/lib/debrief/compute";
import { analyzeStint } from "@/lib/insights/degradation";
import { meanFuelUse, usableFuelUse } from "@/lib/utils";

/** Tour accepté : celui du fichier, plus l'énergie virtuelle si une source la fournit. */
export type StintLapInput = LapRow & {
  /** Énergie virtuelle consommée dans le tour (fraction 0..1), si connue. */
  ve_used?: number | null;
};

export interface SessionStint {
  /** Numéro du relais (1 = premier). */
  index: number;
  fromLap: number;
  toLap: number;
  laps: number;
  /** Pilote du relais (le plus présent sur ses tours). */
  driver: string;
  /** Gomme avant du relais (la plus présente), null si inconnue. */
  compound: string | null;
  /** Gomme arrière quand elle diffère de l'avant. */
  rearCompound: string | null;
  cleanLaps: number;
  /** Médiane des tours propres (s). */
  paceS: number | null;
  /** Pente des tours propres (s/tour, > 0 = plus lent) ; null sous 3 tours propres. */
  trendSPerLap: number | null;
  /** La pente repose sur assez de tours propres (cf. `RELIABLE_LAPS`). */
  trendReliable: boolean;
  /** Carburant par tour, % du réservoir. */
  fuelPerLapPct: number | null;
  /** Énergie virtuelle par tour, %. */
  vePerLapPct: number | null;
  /** Usure moyenne des 4 pneus sur le relais (% de gomme). */
  wearPct: number | null;
  /** Même usure, par tour. */
  wearPerLapPct: number | null;
  /** Le relais finit par un arrêt (sinon : dernier relais). */
  endsWithStop: boolean;
  /** Temps perdu à l'arrêt qui suit (s), brut. */
  pitLossS: number | null;
  /** La perte est dans la bande plausible (au-delà : réparations, ou donnée douteuse). */
  pitLossPlausible: boolean;
}

/** Nom de gomme depuis le champ du fichier (« 0,Medium » → « Medium »). */
export function compoundName(raw: string | null | undefined): string | null {
  const parts = (raw ?? "").split(",");
  const name = (parts.length > 1 ? parts[1] : parts[0]).trim();
  return name || null;
}

function mostFrequent(xs: (string | null)[]): string | null {
  const n = new Map<string, number>();
  for (const x of xs) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  let best: string | null = null;
  for (const [k, c] of n) if (best == null || c > n.get(best)!) best = k;
  return best;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const hasWear = (l: LapRow) => l.twfl != null && l.twfr != null && l.twrl != null && l.twrr != null;
/** Gomme qui remonte d'au moins 1 % sur une roue d'un tour au suivant : pneu changé. */
const TYRE_RISE = 0.01;
const tyreChanged = (a: LapRow, b: LapRow) =>
  (["twfl", "twfr", "twrl", "twrr"] as const).some((k) => (b[k] ?? 0) - (a[k] ?? 0) >= TYRE_RISE - 1e-9);
const avgWear = (l: LapRow) => ((l.twfl ?? 0) + (l.twfr ?? 0) + (l.twrl ?? 0) + (l.twrr ?? 0)) / 4;

/**
 * Pilotes de la voiture du joueur : même numéro, même voiture, même équipe. Le joueur
 * seul si le numéro est inconnu.
 */
export function carDrivers(results: ResultRow[]): Set<string> {
  const me = results.find((r) => r.is_player);
  if (!me) return new Set();
  if (!(me.car_number > 0)) return new Set([me.driver_name]);
  return new Set(
    results
      .filter(
        (r) =>
          r.is_player ||
          (r.car_number === me.car_number && r.car_type === me.car_type && (r.team_name ?? "") === (me.team_name ?? "")),
      )
      .map((r) => r.driver_name),
  );
}

/**
 * Tours de la voiture, un par numéro (le tour avec un temps l'emporte si deux pilotes
 * portent le même numéro), triés.
 */
export function carLaps(laps: readonly StintLapInput[], drivers: Set<string>): StintLapInput[] {
  const byNum = new Map<number, StintLapInput>();
  for (const l of laps) {
    if (!drivers.has(l.driver_name)) continue;
    const prev = byNum.get(l.lap_num);
    if (!prev || (!(prev.lap_time && prev.lap_time > 0) && l.lap_time != null && l.lap_time > 0)) byNum.set(l.lap_num, l);
  }
  return [...byNum.values()].sort((a, b) => a.lap_num - b.lap_num);
}

/** Découpe en relais : chacun se clôt sur un tour d'entrée aux stands. */
export function splitStints<T extends LapRow>(laps: readonly T[]): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  for (const l of laps) {
    cur.push(l);
    if (l.is_pit) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Relais de la voiture du joueur ; [] sans joueur ni tour. */
export function computeSessionStints(results: ResultRow[], laps: readonly StintLapInput[]): SessionStint[] {
  const drivers = carDrivers(results);
  if (!drivers.size) return [];
  const all = carLaps(laps, drivers);
  if (!all.length) return [];

  // Tours propres sur toute la séance (même règle que le débrief), sans tour de sortie.
  const outLaps = new Set(all.filter((l) => l.is_pit).map((l) => l.lap_num + 1));
  const clean = new Map(
    cleanLaps(all)
      .filter((l) => !outLaps.has(l.lap_num))
      .map((l) => [l.lap_num, l.lap_time]),
  );
  const losses = stopLosses(all);

  return splitStints(all).map((stint, i): SessionStint => {
    const first = stint[0];
    const last = stint[stint.length - 1];
    const times = stint.map((l) => clean.get(l.lap_num)).filter((t): t is number => t != null);

    // Pente : les tours non propres passent sans temps (écartés par `analyzeStint`) ;
    // pas de correction du poids d'essence (le fichier ne donne pas de litres).
    const deg = analyzeStint(
      stint.map((l) => ({ lap: l.lap_num, time: clean.get(l.lap_num) ?? 0, fuel: null, pit: l.is_pit })),
    );

    // Conso : ni tour de sortie (le plein y est compté), ni tour d'entrée.
    const burnLaps = stint.filter((l) => !outLaps.has(l.lap_num) && !l.is_pit);
    const fuel = meanFuelUse(burnLaps.map((l) => ({ ...l, is_valid: true })));
    const ves = burnLaps.map((l) => usableFuelUse(l.ve_used ?? null)).filter((v): v is number => v != null);

    // Usure : du premier au dernier tour renseigné du relais (pneus à la fin du tour).
    // Box avant la ligne : le tour d'entrée se finit sur les pneus neufs, il est écarté (C-8).
    const known = stint.filter(hasWear);
    const boxFirst = last.is_pit && known.length >= 2 && known[known.length - 1] === last && tyreChanged(known[known.length - 2], last);
    const worn = boxFirst ? known.slice(0, -1) : known;
    let wearPct: number | null = null;
    let wearPerLapPct: number | null = null;
    if (worn.length >= 2) {
      const a = worn[0];
      const b = worn[worn.length - 1];
      const pct = (avgWear(a) - avgWear(b)) * 100;
      const n = b.lap_num - a.lap_num;
      if (pct >= 0 && n > 0) {
        wearPerLapPct = pct / n;
        // Les relevés sont pris en fin de tour : le premier tour du relais n'est pas mesuré.
        // Usure du relais = rythme × tours du relais (10 tours à 1 % → 10 %, pas 9 %, audit S-12).
        wearPct = wearPerLapPct * ((boxFirst ? last.lap_num : b.lap_num) - stint[0].lap_num + 1);
      }
    }

    const front = mostFrequent(stint.map((l) => compoundName(l.fcompound)));
    const rear = mostFrequent(stint.map((l) => compoundName(l.rcompound)));
    const loss = last.is_pit ? (losses.get(last.lap_num) ?? null) : null;
    const pitLossS = loss != null && loss >= 0 ? loss : null;

    return {
      index: i + 1,
      fromLap: first.lap_num,
      toLap: last.lap_num,
      laps: stint.length,
      driver: mostFrequent(stint.map((l) => l.driver_name)) ?? first.driver_name,
      compound: front,
      rearCompound: rear && rear !== front ? rear : null,
      cleanLaps: times.length,
      paceS: median(times),
      trendSPerLap: deg.rate,
      trendReliable: deg.reliable,
      fuelPerLapPct: fuel ? fuel.avg * 100 : null,
      vePerLapPct: ves.length ? (ves.reduce((s, v) => s + v, 0) / ves.length) * 100 : null,
      wearPct,
      wearPerLapPct,
      endsWithStop: last.is_pit,
      pitLossS,
      pitLossPlausible: pitLossS != null && pitLossS >= PIT_LOSS_BAND[0] && pitLossS <= PIT_LOSS_BAND[1],
    };
  });
}
