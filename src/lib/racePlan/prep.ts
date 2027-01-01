/**
 * Programme d'essais coché tout seul (module pur).
 *
 * Avant une course, il faut avoir mesuré : le rythme, la conso, l'usure des
 * pneus, le rythme réservoir plein et la perte au stand ; en option un relais
 * long (dégradation), la chauffe des pneus et la pluie. Chaque tour bouclé fait
 * avancer les compteurs, par circuit × voiture, d'une séance à l'autre.
 * « Tour propre » = hors stands, pas le tour de sortie, ≤ 102 % du meilleur tour.
 */

import type { LiveData } from "@/lib/api";
import { isWetCompound } from "@/lib/engineer/tyres";

export type PrepTask = "pace" | "fuel" | "wear" | "fullTank" | "pitLoss" | "longRun" | "warmup" | "wet";

export const REQUIRED: PrepTask[] = ["pace", "fuel", "wear", "fullTank", "pitLoss"];
export const OPTIONAL: PrepTask[] = ["longRun", "warmup", "wet"];

/** Objectif de chaque tâche (tours, ou 1 pour une mesure faite/pas faite). */
export const GOALS: Record<PrepTask, number> = { pace: 3, fuel: 3, wear: 1, fullTank: 3, pitLoss: 1, longRun: 8, warmup: 1, wet: 3 };

/** Réservoir « plein » au départ d'un relais (fraction de la capacité). */
export const FULL_TANK_FRAC = 0.55;
/** Tour propre : au plus ce facteur du meilleur tour. */
export const CLEAN_FACTOR = 1.02;
/** Humidité de trajectoire à partir de laquelle un tour compte « pluie ». */
export const WET_MIN = 0.12;

export interface PrepState {
  pace: number;
  fuel: number;
  wear: number;
  fullTank: number;
  pitLoss: number;
  /** Plus long relais de tours propres d'affilée. */
  longRun: number;
  warmup: number;
  wet: number;
  /** Valeurs mesurées en essais (absentes tant que rien n'est mesuré). */
  m?: PrepMeasures;
}

/** Ce que les essais ont mesuré, réutilisé par la feuille de relais. */
export interface PrepMeasures {
  /** Moyenne des tours propres (s). */
  lapS?: number;
  /** Nombre de tours dans la moyenne (plafonné : la moyenne suit l'évolution). */
  lapN?: number;
  /** Meilleur tour (s). */
  bestS?: number;
  /** Conso de carburant (L/tour), rangée en x1 (divisée par le multiplicateur de la séance d'essais). */
  fuelPerLap?: number;
  /** Capacité du réservoir (L). */
  fuelCap?: number;
  /** Conso d'énergie virtuelle (fraction/tour), rangée en x1 comme le carburant. */
  energyPerLap?: number;
  /** Les deux mêmes sous la pluie, rangées à part (D-137) : on y consomme moins. */
  fuelWetPerLap?: number;
  energyWetPerLap?: number;
  /**
   * Marque d'unité : conso et énergie sont en x1. Absente = valeurs d'avant la
   * correction, mesurées à un multiplicateur inconnu, oubliées au chargement
   * (`migratePrepMap`) plutôt que devinées.
   */
  fuelX1?: true;
  /** Usure du pneu le plus sollicité (% de gomme / tour). */
  wearPerLap?: number;
  /** Usure de chaque roue (AVG, AVD, ARG, ARD), en x1 ; absente tant que les quatre ne sont pas mesurées. */
  wearWheels?: number[];
  /** Perte d'un arrêt complet (s). */
  pitLossS?: number;
}

/** Tours au plus dans la moyenne de rythme. */
export const LAP_AVG_MAX = 20;

/**
 * Fusionne une mesure dans les valeurs gardées : moyenne glissante du rythme,
 * meilleur tour au minimum, dernière valeur pour le reste. Renvoie l'objet
 * d'origine si rien ne change (pas d'écriture inutile).
 */
export function mergeMeasures(prev: PrepMeasures | undefined, x: PrepMeasures): PrepMeasures {
  const out: PrepMeasures = { ...prev };
  const pos = (v: number | undefined): v is number => v != null && isFinite(v) && v > 0;
  if (pos(x.lapS)) {
    const n = Math.min(out.lapN ?? 0, LAP_AVG_MAX - 1);
    out.lapS = pos(out.lapS) ? (out.lapS * n + x.lapS) / (n + 1) : x.lapS;
    out.lapN = n + 1;
  }
  if (pos(x.bestS)) out.bestS = pos(out.bestS) ? Math.min(out.bestS, x.bestS) : x.bestS;
  for (const k of ["fuelPerLap", "fuelCap", "energyPerLap", "fuelWetPerLap", "energyWetPerLap", "wearPerLap", "pitLossS"] as const) {
    if (pos(x[k])) out[k] = x[k];
  }
  const wheels = x.wearWheels;
  if (wheels?.length === 4 && wheels.every(pos) && !wheels.every((v, i) => v === out.wearWheels?.[i])) out.wearWheels = wheels;
  // Toute conso écrite ici est en x1 (contrat de l'appelant) : on marque l'unité.
  if (pos(x.fuelPerLap) || pos(x.energyPerLap) || pos(x.fuelWetPerLap) || pos(x.energyWetPerLap)) out.fuelX1 = true;
  const keys = new Set([...Object.keys(prev ?? {}), ...Object.keys(out)]) as Set<keyof PrepMeasures>;
  for (const k of keys) if ((prev ?? {})[k] !== out[k]) return out;
  return prev ?? out;
}

/**
 * Multiplicateur de séance lisible (conso ou usure, réglage du jeu), 1 si
 * inconnu, nul ou hors plage — jamais deviné.
 */
export function sessionMult(m: number | null | undefined): number {
  return m != null && isFinite(m) && m > 0 && m <= 10 ? m : 1;
}

/**
 * Conso et énergie des essais ramenées au multiplicateur de carburant de la
 * séance visée (`mult`, x1 si inconnu). Le multiplicateur « carburant » du jeu
 * s'applique aussi à l'énergie virtuelle. `wet` : les mesures prises sous la pluie.
 */
export function fuelAtMult(m: PrepMeasures | undefined, mult: number | null | undefined, wet = false): { fuelPerLap?: number; energyPerLap?: number } {
  if (!m?.fuelX1) return {};
  const k = sessionMult(mult);
  const fuel = wet ? m.fuelWetPerLap : m.fuelPerLap;
  const energy = wet ? m.energyWetPerLap : m.energyPerLap;
  return {
    fuelPerLap: fuel ? fuel * k : undefined,
    energyPerLap: energy ? Math.min(1, energy * k) : undefined,
  };
}

/** Humidité de trajectoire au-delà de laquelle la conso est celle de la pluie (même seuil que l'arrêt, D-123). */
const WET_RUN_MIN = 0.1;

/** On roule dans les conditions de la pluie : piste mouillée, ou pneus pluie montés. */
export function wetRun(d: Pick<LiveData, "weather" | "telemetry">): boolean {
  return (d.weather?.path_wetness_avg ?? 0) > WET_RUN_MIN || isWetCompound(d.telemetry?.front_compound);
}

/** Tours mesurés avant de croire la conso après un changement de conditions : la majorité des 5 de la médiane. */
export const MIX_LAPS = 3;

/**
 * Dit si la conso du moment (médiane des 5 derniers tours mesurés) appartient au sec ou à la
 * pluie. Juste après un changement, la médiane mélange les deux : `null`, on ne range rien.
 */
export class WetStreak {
  private wet: boolean | null = null;
  private laps = 0;

  reset(): void {
    this.wet = null;
    this.laps = 0;
  }

  /** Tour bouclé ; `measured` : ni passage aux stands ni neutralisation, le tour compte dans la conso. */
  lap(wet: boolean, measured: boolean): boolean | null {
    // Premières conditions de la séance : rien à mélanger, la mesure vaut tout de suite.
    if (this.wet !== wet) {
      this.laps = this.wet == null ? MIX_LAPS : 0;
      this.wet = wet;
    }
    if (measured) this.laps++;
    return this.laps >= MIX_LAPS ? wet : null;
  }
}

/**
 * Usure des essais (% de gomme / tour) ramenée au multiplicateur d'usure de la séance
 * visée (x1 si inconnu). `wheels` manque si les quatre roues n'ont pas été mesurées.
 */
export function wearAtMult(m: PrepMeasures | undefined, mult: number | null | undefined): { perLap?: number; wheels?: number[] } {
  if (!m?.wearPerLap) return {};
  const k = sessionMult(mult);
  // Roues d'une mesure plus ancienne que le pneu le plus usé : ne pas mélanger les deux.
  const same = m.wearWheels?.length === 4 && Math.abs(Math.max(...m.wearWheels) - m.wearPerLap) < 1e-6;
  return { perLap: m.wearPerLap * k, wheels: same ? m.wearWheels!.map((v) => v * k) : undefined };
}

/**
 * Usure par roue de la feuille : les quatre roues mesurées (`wheels`, « 1.2;0.9;1;0.8 »)
 * tant que la valeur affichée est bien la plus forte des quatre ; sinon (valeur tapée à
 * la main) la même usure partout.
 */
export function sheetWear(perLap: number | null, wheels: string | undefined): number[] | null {
  if (!(perLap != null && perLap > 0)) return null;
  const w = (wheels ?? "").split(";").map(Number);
  if (w.length === 4 && w.every((v) => v > 0) && Math.abs(Math.max(...w) - perLap) < 1e-6) return w;
  return [perLap, perLap, perLap, perLap];
}

/**
 * Carte `race_prep_map` relue : les consos d'avant la marque d'unité (`fuelX1`)
 * ont été rangées brutes, à un multiplicateur inconnu — on les oublie (le
 * prochain tour d'essais les remesure). Le reste est gardé tel quel.
 */
export function migratePrepMap(map: Record<string, PrepState>): Record<string, PrepState> {
  const out: Record<string, PrepState> = {};
  for (const [k, s] of Object.entries(map ?? {})) {
    const m = s?.m;
    if (m && !m.fuelX1 && (m.fuelPerLap != null || m.energyPerLap != null)) {
      const rest = { ...m };
      delete rest.fuelPerLap;
      delete rest.energyPerLap;
      out[k] = { ...s, m: rest };
    } else out[k] = s;
  }
  return out;
}

export const emptyPrep = (): PrepState => ({ pace: 0, fuel: 0, wear: 0, fullTank: 0, pitLoss: 0, longRun: 0, warmup: 0, wet: 0 });

export function isDone(s: PrepState, task: PrepTask): boolean {
  return s[task] >= GOALS[task];
}

/** Toutes les tâches obligatoires sont faites. */
export function ready(s: PrepState): boolean {
  return REQUIRED.every((k) => isDone(s, k));
}

export interface PrepExtras {
  /** La perte au stand est connue pour ce circuit × voiture. */
  pitLossKnown: boolean;
  /** Le coût de chauffe est connu pour ce circuit × classe. */
  warmupKnown: boolean;
  /** L'usure par tour des pneus est mesurée. */
  wearKnown: boolean;
}

/** Suit les tours du joueur et fait avancer un `PrepState` (fusion par max). */
export class PrepTracker {
  private laps = -1;
  private stops = -1;
  /** Tours bouclés depuis la sortie des stands (0 = tour de sortie en cours). */
  private stintLap = 0;
  private run = 0;
  private fullTankStint = false;
  private fullTankLaps = 0;
  private wasInPits = true;
  /** Le tour bouclé lors du dernier `push` était propre (null : aucun tour bouclé). */
  lastClean: boolean | null = null;

  reset(): void {
    this.lastClean = null;
    this.laps = -1;
    this.stops = -1;
    this.stintLap = 0;
    this.run = 0;
    this.fullTankStint = false;
    this.fullTankLaps = 0;
    this.wasInPits = true;
  }

  /** Renvoie l'état mis à jour, ou null si rien n'a changé. */
  push(d: LiveData, state: PrepState, x: PrepExtras): PrepState | null {
    const me = d.standings.find((s) => s.is_player);
    const p = d.player;
    const tel = d.telemetry;
    this.lastClean = null;
    if (!me || !p) return null;
    let next: PrepState | null = null;
    const bump = (k: PrepTask, v: number) => {
      const cur = (next ?? state)[k];
      if (v > cur) next = { ...(next ?? state), [k]: v };
    };
    if (x.pitLossKnown) bump("pitLoss", 1);
    if (x.warmupKnown) bump("warmup", 1);
    if (x.wearKnown) bump("wear", 1);

    // Sortie des stands : nouveau relais, réservoir lu au départ.
    if (this.wasInPits && !me.in_pits) {
      this.stintLap = 0;
      this.run = 0;
      this.fullTankLaps = 0;
      this.fullTankStint = !!tel && tel.fuel_capacity > 0 && tel.fuel / tel.fuel_capacity >= FULL_TANK_FRAC;
    }
    this.wasInPits = me.in_pits;
    if (this.stops >= 0 && p.num_pitstops > this.stops) {
      this.stintLap = 0;
      this.run = 0;
    }
    this.stops = p.num_pitstops;

    if (this.laps >= 0 && p.total_laps > this.laps && !me.in_pits) {
      const lap = p.last_lap_time;
      const clean = this.stintLap >= 1 && lap > 0 && p.best_lap_time > 0 && lap <= p.best_lap_time * CLEAN_FACTOR;
      this.stintLap++;
      this.lastClean = clean;
      if (clean) {
        bump("pace", state.pace + 1);
        // Conso du sec : sous la pluie, elle est rangée à part (D-137).
        if (tel && tel.fuel_consumption > 0 && !wetRun(d)) bump("fuel", state.fuel + 1);
        this.run++;
        bump("longRun", this.run);
        if (this.fullTankStint) {
          this.fullTankLaps++;
          bump("fullTank", this.fullTankLaps);
        }
        if ((d.weather?.path_wetness_avg ?? 0) >= WET_MIN) bump("wet", state.wet + 1);
      } else if (this.stintLap > 1) {
        this.run = 0; // erreur, trafic : le relais long repart
      }
    }
    this.laps = p.total_laps;
    return next;
  }
}
