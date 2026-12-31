/**
 * Feuille de relais d'une course d'endurance (module pur).
 *
 * Découpe la course en relais à autonomie pleine (le dernier, plus court, va
 * jusqu'au damier), compte la perte au stand dans le temps de course, place les
 * changements de pneus (tous les N relais) et répartit les pilotes :
 *  - `rotate`  : rotation stricte, `perDriver` relais d'affilée (doubles par défaut) ;
 *  - `balance` : le pilote le moins chargé prend le bloc suivant.
 * Un relais peut être épinglé à un pilote (`pins`). Le temps de volant maximal
 * est signalé, jamais corrigé tout seul (c'est au pilote de décider).
 */

import { isNight } from "./sun";

/** Marge embarquée à chaque relais (tours de conso). */
export const FUEL_MARGIN_LAPS = 1;

/** Roues changées à un arrêt : les quatre, aucune, un essieu ou un côté. */
export type TyreSet = "all" | "none" | "front" | "rear" | "left" | "right";

/** Nombre de roues changées. */
export function tyreCount(set: TyreSet): number {
  return set === "all" ? 4 : set === "none" ? 0 : 2;
}

export interface PlanInput {
  /** Durée de course (s). */
  raceS: number;
  /** Heure locale du départ (heures décimales, ex. 15.5). */
  startHour: number;
  /** Tour de référence (s). */
  lapS: number;
  /** Tours par relais à autonomie pleine. */
  stintLaps: number;
  /** Perte d'un arrêt (s), comptée dans le temps de course. */
  pitLossS: number;
  drivers: string[];
  mode: "rotate" | "balance";
  /** Relais d'affilée par pilote (rotation) ou au plus (équilibrage). */
  perDriver: number;
  /** Pneus changés tous les N relais (1 = à chaque arrêt). */
  tyreEvery: number;
  /** Temps de volant maximal par pilote (s), null = sans limite. */
  maxDriveS: number | null;
  sun: { rise: number; set: number } | null;
  /** Relais épinglés : index → pilote. */
  pins?: Record<number, string>;
  /**
   * Roues choisies à la main pour l'arrêt avant un relais (index → jeu de roues),
   * à la place de « tous les N relais » (ex. un côté à chaque arrêt en Hypercar).
   */
  tyreSets?: Record<number, TyreSet>;
  /** Conso de carburant (L/tour), si connue : carburant de chaque relais. */
  fuelPerLap?: number | null;
  /**
   * Effet du poids d'essence sur le chrono (s/L par tour), avec `fuelPerLap` : le tour de
   * référence vaut pour un relais plein, un relais court tourne plus vite (audit 2026-12-22,
   * M-05). Absent : même tour partout (ancien calcul).
   */
  fuelSPerL?: number | null;
  /** Capacité du réservoir (L), plafond du carburant d'un relais. */
  fuelCap?: number | null;
  /** Conso d'énergie virtuelle (fraction/tour), si la voiture en a. */
  energyPerLap?: number | null;
  /**
   * Usure par tour de chaque roue (points de gomme, AVG, AVD, ARG, ARD), si connue :
   * gomme prévue à la fin de chaque relais.
   */
  wearPerLap?: number[] | null;
  /**
   * Tour de formation avant le départ lancé : il consomme un tour de carburant et
   * d'énergie, ajouté au **premier** relais (défaut : non, ancien calcul).
   */
  formationLap?: boolean;
  /**
   * Perte d'un arrêt selon ce qu'on y fait (carburant mis, pneus changés) : temps de
   * voie + durée modélisée (`stopTime.ts`). Absent : `pitLossS` à chaque arrêt.
   */
  stopLoss?: ((addedL: number | null, tyres: number, addedEnergy: number | null) => number) | null;
}

export interface Stint {
  index: number;
  driver: string;
  startS: number;
  endS: number;
  laps: number;
  /** Pneus neufs au début de ce relais (l'arrêt qui le précède). */
  newTyres: boolean;
  /** Roues changées à l'arrêt qui précède (« none » pour le premier relais). */
  tyres: TyreSet;
  /** Plus de la moitié du relais se court de nuit. */
  night: boolean;
  /** Dernier relais (plein partiel jusqu'au damier). */
  last: boolean;
  /** Carburant à bord au départ du relais (L, marge comprise), si la conso est connue. */
  fuelL: number | null;
  /** Énergie virtuelle au départ du relais (0-1, marge comprise), si connue. */
  energy: number | null;
  /** Perte de l'arrêt qui précède ce relais (s), null pour le premier. */
  stopBeforeS?: number | null;
  /** Gomme restante prévue à la fin du relais (%, AVG, AVD, ARG, ARD), null sans usure connue. */
  tyreLeft?: number[] | null;
}

export interface Plan {
  stints: Stint[];
  stops: number;
  /** Temps de volant par pilote (s). */
  driveS: Record<string, number>;
  /** Pilotes au-delà du temps de volant maximal. */
  overLimit: string[];
  /** Tours estimés sur toute la course. */
  totalLaps: number;
  /** Carburant brûlé sur toute la course (L), si la conso est connue. */
  fuelTotalL: number | null;
}

/** Roues (AVG, AVD, ARG, ARD) changées par chaque choix. */
const CHANGED: Record<TyreSet, readonly boolean[]> = {
  all: [true, true, true, true],
  none: [false, false, false, false],
  front: [true, true, false, false],
  rear: [false, false, true, true],
  left: [true, false, true, false],
  right: [false, true, false, true],
};

/** Garde-fou : jamais plus de relais que ça (saisie absurde). */
const MAX_STINTS = 200;

function nightShare(startS: number, endS: number, startHour: number, sun: { rise: number; set: number }): number {
  const step = 60;
  let n = 0;
  let tot = 0;
  for (let t = startS; t < endS; t += step) {
    tot++;
    if (isNight(startHour + t / 3600, sun)) n++;
  }
  return tot ? n / tot : 0;
}

/** Tour moyen d'un relais de `laps` tours : moins d'essence embarquée qu'un relais plein. */
function stintLapS(i: PlanInput, laps: number): number {
  const perLap = i.fuelPerLap ?? 0;
  if (!(i.fuelSPerL && i.fuelSPerL > 0 && perLap > 0) || laps >= i.stintLaps) return i.lapS;
  return i.lapS - (((i.stintLaps - laps) * perLap) / 2) * i.fuelSPerL;
}

/** Tours du dernier relais : premier passage de ligne après le temps restant. */
function lastStintLaps(i: PlanInput, leftS: number): number {
  let laps = Math.max(1, Math.ceil(leftS / i.lapS));
  while (laps < i.stintLaps && laps * stintLapS(i, laps) < leftS - 1e-6) laps++;
  return laps;
}

export function planStints(i: PlanInput): Plan | null {
  if (!(i.raceS > 0 && i.lapS > 0 && i.stintLaps >= 1) || !i.drivers.length) return null;
  const per = Math.max(1, Math.round(i.perDriver));
  const stints: Stint[] = [];
  const driveS: Record<string, number> = Object.fromEntries(i.drivers.map((d) => [d, 0]));
  let t = 0;
  let streak = 0;
  let prev = "";
  let lossBefore = i.pitLossS;
  // Départ en pneus neufs, usure régulière : une roue gardée cumule ses relais.
  const wear = i.wearPerLap?.length === 4 ? i.wearPerLap : null;
  let rubber = [100, 100, 100, 100];
  while (t < i.raceS && stints.length < MAX_STINTS) {
    const idx = stints.length;
    // Tour de formation : il se roule sur l'essence du premier relais, qui a donc un tour de
    // course de moins quand le réservoir ou l'énergie ne tiendraient pas (audit 2026-12-19, C-7).
    const ownLaps = idx === 0 && i.formationLap && formationOverflows(i) ? Math.max(1, i.stintLaps - 1) : i.stintLaps;
    const end = Math.min(t + ownLaps * i.lapS, i.raceS);
    const last = end >= i.raceS;
    // Le dernier relais finit au premier passage de ligne après le temps écoulé.
    const laps = last ? lastStintLaps(i, end - t) : ownLaps;
    let driver: string;
    if (i.pins?.[idx]) driver = i.pins[idx];
    else if (i.mode === "rotate") driver = i.drivers[Math.floor(idx / per) % i.drivers.length];
    else {
      const ok = i.drivers.filter((d) => !(d === prev && streak >= per));
      const pool = ok.length ? ok : i.drivers;
      driver = pool.reduce((a, b) => (driveS[b] < driveS[a] ? b : a));
    }
    streak = driver === prev ? streak + 1 : 1;
    prev = driver;
    driveS[driver] = (driveS[driver] ?? 0) + (end - t);
    const night = i.sun ? nightShare(t, end, i.startHour, i.sun) > 0.5 : false;
    const tyres = tyreSetAt(i, idx);
    const newTyres = tyres !== "none";
    const burnLaps = laps + (idx === 0 && i.formationLap ? 1 : 0);
    const fuelL = need(burnLaps, i.fuelPerLap, i.fuelCap ?? null);
    const energy = need(burnLaps, i.energyPerLap, 1);
    if (wear) rubber = rubber.map((r, w) => Math.max(0, (CHANGED[tyres][w] ? 100 : r) - laps * wear[w]));
    stints.push({ index: idx, driver, startS: t, endS: end, laps, newTyres, tyres, night, last, fuelL, energy, stopBeforeS: idx > 0 ? lossBefore : null, tyreLeft: wear ? rubber : null });
    // Arrêt suivant : ce qu'il faudra mettre pour le relais d'après (tours restants plafonnés).
    const nextLaps = Math.min(i.stintLaps, Math.max(1, Math.ceil((i.raceS - end) / i.lapS)));
    const nextTyres = tyreCount(tyreSetAt(i, idx + 1));
    // Carburant mis = plein du relais suivant − la marge qui reste dans le réservoir.
    const nextFuel = need(nextLaps, i.fuelPerLap, i.fuelCap ?? null);
    const addL = nextFuel != null ? Math.max(0, nextFuel - FUEL_MARGIN_LAPS * (i.fuelPerLap ?? 0)) : null;
    // Idem pour l'énergie virtuelle (fraction du plein).
    const nextEnergy = need(nextLaps, i.energyPerLap, 1);
    const addE = nextEnergy != null ? Math.max(0, nextEnergy - FUEL_MARGIN_LAPS * (i.energyPerLap ?? 0)) : null;
    lossBefore = i.stopLoss ? i.stopLoss(addL, nextTyres, addE) : i.pitLossS;
    t = end + lossBefore;
  }
  // Temps écoulé pendant le dernier arrêt : la voiture ressort et boucle encore un tour pour
  // passer le drapeau (audit 2026-12-19, C-10).
  const tail = stints[stints.length - 1];
  if (tail && !tail.last && stints.length < MAX_STINTS) {
    const fuelL = need(1, i.fuelPerLap, i.fuelCap ?? null);
    const energy = need(1, i.energyPerLap, 1);
    const tyres = tyreSetAt(i, stints.length);
    if (wear) rubber = rubber.map((r, w) => Math.max(0, (CHANGED[tyres][w] ? 100 : r) - wear[w]));
    driveS[tail.driver] = (driveS[tail.driver] ?? 0) + i.lapS;
    stints.push({ index: stints.length, driver: tail.driver, startS: t, endS: t + i.lapS, laps: 1, newTyres: tyres !== "none", tyres, night: tail.night, last: true, fuelL, energy, stopBeforeS: lossBefore, tyreLeft: wear ? rubber : null });
  }
  const overLimit = i.maxDriveS != null ? Object.keys(driveS).filter((d) => driveS[d] > i.maxDriveS!) : [];
  const totalLaps = stints.reduce((a, s) => a + s.laps, 0);
  const burnTotal = totalLaps + (i.formationLap && stints.length ? 1 : 0);
  const fuelTotalL = i.fuelPerLap && i.fuelPerLap > 0 ? burnTotal * i.fuelPerLap : null;
  return { stints, stops: Math.max(0, stints.length - 1), driveS, overLimit, totalLaps, fuelTotalL };
}

/** Le premier relais plus le tour de formation dépasse le réservoir ou 100 % d'énergie. */
function formationOverflows(i: PlanInput): boolean {
  const n = i.stintLaps + 1;
  const fuel = i.fuelPerLap && i.fuelPerLap > 0 && i.fuelCap && i.fuelCap > 0 ? n * i.fuelPerLap > i.fuelCap + 1e-9 : false;
  const energy = i.energyPerLap && i.energyPerLap > 0 ? n * i.energyPerLap > 1 + 1e-9 : false;
  return fuel || energy;
}

/** Roues de l'arrêt avant le relais `idx` : choix à la main, sinon tous les N relais. */
function tyreSetAt(i: PlanInput, idx: number): TyreSet {
  if (idx <= 0) return "none";
  const pick = i.tyreSets?.[idx];
  if (pick) return pick;
  return idx % Math.max(1, i.tyreEvery) === 0 ? "all" : "none";
}

/** Quantité à avoir au départ d'un relais : ses tours + la marge, plafonnée au plein. */
function need(laps: number, perLap: number | null | undefined, cap: number | null): number | null {
  if (!(perLap != null && perLap > 0)) return null;
  const v = (laps + FUEL_MARGIN_LAPS) * perLap;
  return cap != null && cap > 0 ? Math.min(cap, v) : v;
}

/** « 15:30 » (heure locale) depuis l'heure de départ et un temps de course. */
export function clock(startHour: number, s: number): string {
  const h = (((startHour + s / 3600) % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60 + 1e-6);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Tours d'un relais à plein : la limite la plus courte entre le réservoir (`fuelLaps`)
 * et l'énergie virtuelle (`energyPerLap`, fraction par tour), si elle est connue.
 */
export function fullStintLaps(fuelLaps: number | null, energyPerLap: number | null): number | null {
  const energyLaps = energyPerLap && energyPerLap > 0 ? 1 / energyPerLap : null;
  if (fuelLaps != null && energyLaps != null) return Math.min(fuelLaps, energyLaps);
  return energyLaps ?? fuelLaps;
}

/**
 * Tours **entiers** d'un relais à plein, avec la même marge que les autres relais (`need`) :
 * 110 L à 2,2 L/tour font 50 tours à sec, donc 49 prévus (audit du 31/12, C-6). Tolérant à
 * l'arrondi de la machine (audit du 28/12, C-8). Au moins 1 tour dès que le plein en couvre un.
 */
export function wholeStintLaps(fuelLaps: number | null, energyPerLap: number | null): number | null {
  const l = fullStintLaps(fuelLaps, energyPerLap);
  const n = l != null ? Math.floor(l + 1e-9) : 0;
  return n >= 1 ? Math.max(1, n - FUEL_MARGIN_LAPS) : null;
}

/** Rang de l'arrêt du plan à proposer après `done` arrêts ; null si tous sont faits. */
export function nextPlannedStop(done: number | null, count: number): number | null {
  const i = done ?? 0;
  return i < count ? i : null;
}

/** « 2:05 » (h:mm) d'une durée. */
export function hm(s: number): string {
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
