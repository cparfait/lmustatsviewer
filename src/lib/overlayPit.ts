/**
 * Calculs purs des widgets « stands, carburant, trafic » :
 * - point de sortie des stands si l'on s'arrêtait maintenant (carte, classement) ;
 * - cibles de consommation pour tenir N tours de plus (widget Carburant) ;
 * - trafic toutes classes : voiture qu'on va rattraper, voiture qui arrive (en tours).
 */

import type { LiveData, LiveStanding } from "@/lib/api";
import { isMulticlass } from "@/lib/livePosition";
import { paceLapTime } from "@/lib/strategy";
import { pitScreen } from "@/lib/lmuRest";

const mod = (v: number, n: number) => ((v % n) + n) % n;

/** Rythme (s/tour) d'une voiture : dernier tour, ou meilleur si le dernier est lent ou absent. */
export function carPace(s: LiveStanding): number {
  return paceLapTime(s.last_lap_time, s.best_lap_time);
}

// ── Bon moment pour les infos d'arrêt ───────────────────────────────────────

/** En dessous de ce nombre de tours de carburant ou d'énergie, l'arrêt approche. */
export const PIT_SOON_LAPS = 3;

/** Tours restants sur la ressource qui s'épuise en premier (carburant ou énergie), ou null. */
export function lapsLeft(data: LiveData): number | null {
  const tel = data.telemetry;
  const pit = pitScreen(data.rest);
  let best: number | null = null;
  const fuelPerLap = pit?.fuel_per_lap ?? (tel && tel.fuel_consumption > 0 ? tel.fuel_consumption : null);
  if (tel && fuelPerLap && fuelPerLap > 0) best = tel.fuel / fuelPerLap;
  // Le Rust envoie 0,0 (pas null) sans énergie virtuelle lue : repli sur l'écran des stands (C-13).
  const xve = data.extended?.virtual_energy;
  const ve = xve != null && xve > 0 ? xve : (pit?.energy_fraction ?? null);
  const vePerLap = pit?.energy_per_lap ?? null;
  if (ve != null && ve > 0 && vePerLap && vePerLap > 0) {
    const l = ve / vePerLap;
    best = best == null ? l : Math.min(best, l);
  }
  return best;
}

/**
 * Les infos d'arrêt sont-elles utiles maintenant ? Arrêt demandé, voiture dans la
 * voie des stands, ou plus que quelques tours de carburant / d'énergie.
 */
export function pitMoment(data: LiveData): boolean {
  const me = data.standings.find((s) => s.is_player);
  if (!me || me.in_garage) return false;
  if (me.in_pits || (data.player?.pit_state ?? me.pit_state ?? 0) >= 1) return true;
  const left = lapsLeft(data);
  return left != null && left <= PIT_SOON_LAPS;
}

// ── Sortie des stands ───────────────────────────────────────────────────────

export interface PitExitView {
  /** Distance sur le tour (m) où l'on ressortirait. */
  exitDist: number;
  /** Voitures (id) qui passeraient devant pendant l'arrêt (même classe en multiclasse, même tour). */
  passing: Set<number>;
}

/**
 * Où l'on ressortirait si l'on rentrait maintenant : la perte au stand, convertie
 * en distance à notre rythme, en arrière de notre position (vitesse supposée
 * constante sur le tour). null aux stands, sans perte, longueur ou rythme connus.
 */
export function pitExitView(data: LiveData, pitLossSec: number, classScope = true): PitExitView | null {
  const me = data.standings.find((s) => s.is_player);
  const len = data.session?.track_length ?? 0;
  if (!me || me.in_pits || !(pitLossSec > 0) || !(len > 0)) return null;
  const pace = carPace(me);
  if (!(pace > 0)) return null;
  const back = Math.min(pitLossSec / pace, 0.98) * len;
  const exitDist = mod(me.lap_dist - back, len);
  const cls = classScope && isMulticlass(data.standings) ? me.vehicle_class : null;
  const passing = new Set<number>();
  for (const s of data.standings) {
    if (s.is_player || s.in_pits) continue;
    if (cls && s.vehicle_class !== cls) continue;
    if (s.laps_behind_leader !== me.laps_behind_leader) continue;
    const gap = s.time_behind_leader - me.time_behind_leader; // > 0 = derrière nous
    if (gap > 0 && gap < pitLossSec) passing.add(standingKey(s));
  }
  return { exitDist, passing };
}

/** Clé stable d'une ligne de classement (id du jeu, sinon position). */
export function standingKey(s: LiveStanding): number {
  return typeof s.id === "number" ? s.id : -s.position;
}

/** Index du point du tracé le plus proche d'une distance sur le tour (dists croissantes). */
export function nearestByDist(dists: readonly number[], d: number): number {
  if (dists.length === 0) return -1;
  let lo = 0;
  let hi = dists.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dists[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(dists[lo - 1] - d) < Math.abs(dists[lo] - d)) return lo - 1;
  return lo;
}

// ── Carburant / énergie : cibles pour tenir plus de tours ──────────────────

export interface SaverRow {
  /** Tours supplémentaires visés (0 = autonomie actuelle). */
  extra: number;
  /** Tours d'autonomie visés. */
  laps: number;
  /** Consommation à ne pas dépasser (unité de la ressource par tour). */
  target: number;
  /** Écart à la conso actuelle (> 0 = il faut économiser autant par tour). */
  delta: number;
}

/**
 * Cibles de consommation : avec `left` en réserve et une conso de `perLap`, on
 * tient `floor(left / perLap)` tours ; pour 1, 2, 3 tours de plus, il faut
 * consommer au plus `left / (tours + n)`.
 */
export function saverTargets(left: number, perLap: number, maxExtra = 3): SaverRow[] {
  if (!(left > 0) || !(perLap > 0)) return [];
  const base = Math.floor(left / perLap);
  const rows: SaverRow[] = [];
  for (let extra = 0; extra <= maxExtra; extra++) {
    const laps = base + extra;
    if (laps <= 0) continue;
    const target = left / laps;
    rows.push({ extra, laps, target, delta: perLap - target });
  }
  return rows;
}

// ── Trafic toutes classes ───────────────────────────────────────────────────

export interface TrafficCar {
  car: LiveStanding;
  /** Écart en piste (s), à notre rythme pour une voiture devant, au sien derrière. */
  gapS: number;
  /** Tours (des nôtres) avant de se retrouver ensemble. */
  laps: number;
}

export interface TrafficView {
  /** Voiture plus lente devant, qu'on rattrapera le plus tôt. */
  ahead: TrafficCar | null;
  /** Voiture plus rapide derrière, qui nous rattrapera le plus tôt. */
  behind: TrafficCar | null;
}

/** Au-delà, la rencontre est trop lointaine pour être utile. */
export const TRAFFIC_MAX_LAPS = 15;
/** Écart de rythme minimal (s/tour) pour parler de rattrapage. */
const MIN_CLOSING_S = 0.3;

/**
 * Qui l'on va rattraper et qui va nous rattraper, toutes classes confondues :
 * écart en piste divisé par l'écart de rythme par tour. Les voitures aux stands
 * et celles qui ne peuvent pas recoller avant `maxLaps` tours sont ignorées.
 */
export function trafficView(data: LiveData, maxLaps = TRAFFIC_MAX_LAPS): TrafficView {
  const out: TrafficView = { ahead: null, behind: null };
  const me = data.standings.find((s) => s.is_player);
  const len = data.session?.track_length ?? 0;
  if (!me || me.in_pits || !(len > 0)) return out;
  const myPace = carPace(me);
  if (!(myPace > 0)) return out;
  for (const s of data.standings) {
    if (s.is_player || s.in_pits || s.in_garage) continue;
    const pace = carPace(s);
    if (!(pace > 0)) continue;
    // Devant : plus lente que nous.
    const closingAhead = pace - myPace;
    if (closingAhead > MIN_CLOSING_S) {
      const gapS = (mod(s.lap_dist - me.lap_dist, len) / len) * myPace;
      const laps = gapS / closingAhead;
      if (laps < maxLaps && (!out.ahead || laps < out.ahead.laps)) out.ahead = { car: s, gapS, laps };
    }
    // Derrière : plus rapide que nous.
    const closingBehind = myPace - pace;
    if (closingBehind > MIN_CLOSING_S) {
      const gapS = (mod(me.lap_dist - s.lap_dist, len) / len) * pace;
      const laps = gapS / closingBehind;
      if (laps < maxLaps && (!out.behind || laps < out.behind.laps)) out.behind = { car: s, gapS, laps };
    }
  }
  return out;
}

// ── Arrêt au stand ──────────────────────────────────────────────────────────

/** Le texte d'une ligne de menu carburant est un ajout (« +40 L ») plutôt qu'un niveau visé. */
export const isRelativeFuelText = (text: string): boolean => /^\s*\+/.test(text);

/** Tours tenus après l'arrêt en énergie virtuelle : niveau visé du menu (« 55% ») / conso. */
export function energyLapsAfterStop(data: LiveData): number | null {
  const pit = pitScreen(data.rest);
  const item = pit?.pit_menu.find((m) => /energy/i.test(m.name));
  const per = pit?.energy_per_lap ?? null;
  const m = item ? /(\d{1,3}(?:[.,]\d+)?)\s*%/.exec(item.text) : null;
  if (!m || !per || !(per > 0)) return null;
  return Number(m[1].replace(",", ".")) / 100 / per;
}

/** Voitures dans la voie des stands (hors garage) et arrêtées à leur stand. */
export function pitOccupancy(data: LiveData): { inLane: number; stopped: number } {
  let inLane = 0;
  let stopped = 0;
  for (const s of data.standings) {
    if (!s.in_pits || s.in_garage) continue;
    inLane++;
    if (s.pit_state === 3) stopped++;
  }
  return { inLane, stopped };
}

/**
 * Tours tenus après le plein : carburant à la sortie (plafonné au réservoir) / conso.
 * `relative` : le menu donne un ajout (« +40 L ») ; sinon c'est le niveau visé (« 40l/6 laps »),
 * comme dans les relevés LMU, et l'essence déjà à bord n'est pas retirée (audit 2026-12-19, C-5).
 */
export function lapsAfterFill(
  current: number,
  added: number | null,
  maxFuel: number | null,
  perLap: number,
  relative = true,
): number | null {
  if (!(perLap > 0) || !(current >= 0)) return null;
  let after = relative ? current + Math.max(0, added ?? 0) : Math.max(current, added ?? 0);
  if (maxFuel != null && maxFuel > 0) after = Math.min(after, maxFuel);
  return after / perLap;
}
