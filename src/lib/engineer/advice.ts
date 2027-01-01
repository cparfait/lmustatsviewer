/**
 * Conseils locaux de l'ingénieur, sans IA : chaque conseil est un **calcul** sur les
 * mesures de la séance (essence, énergie, usure et température des pneus, écarts,
 * rythme du plateau), jamais une phrase inventée. Ce module est pur (testé par
 * `advice.suite.ts`) : `answers.ts` lui passe les mesures et dit le verdict.
 *
 * - « je peux pousser ? »          → `pushAdvice`
 * - « mon rythme est bon ? »        → `paceAdvice`
 * - « je peux allonger le relais ? » → `stintAdvice`
 */

import { SAVE_MAX_PCT } from "./pitWindow";
import { CLIFF_PCT, WHEELS, type WheelId } from "./tyres";

/** Marge d'essence (tours) sous laquelle pousser met l'arrivée en danger. */
export const PUSH_FUEL_MARGIN_LAPS = 0.6;
/** Part de la course : pousser consomme environ 2 à 3 % de plus. */
export const PUSH_FUEL_EXTRA = 0.03;
/** Gomme (%) gardée au-dessus de la falaise pour juger qu'un pneu tient en poussant. */
export const PUSH_TYRE_MARGIN_PCT = 5;
/** Surplus d'usure quand on pousse (+15 %). */
export const PUSH_WEAR_EXTRA = 0.15;
/** Pneu trop chaud : au-delà de la fenêtre de plus de 5 °C. */
export const HOT_OVER_C = 5;
/** Économie (%) jugée facile, proposée à la place de pousser quand elle retire un arrêt. */
export const EASY_SAVE_PCT = 3;
/** Écart au rythme de la classe jugé « dans la moyenne » (s). */
export const PACE_EVEN_S = 0.3;
/** Écart au meilleur tour personnel qui mérite d'être dit (s). */
export const PACE_OFF_BEST_S = 0.5;
/** Tours de plus chiffrés quand on allonge un relais. */
export const EXTRA_LAPS_MAX = 2;

/** Pneus : gomme restante (%) et usure par tour (% / tour, null = inconnue) des 4 roues. */
export interface TyreState {
  wear: number[];
  perLap: (number | null)[];
  /** Falaise de la gomme montée (%) ; absente = `CLIFF_PCT`. */
  cliff?: number;
}

/** Tour (relatif, depuis maintenant) où une roue passe sous la falaise ; la plus pressée. */
export function tyreLimit(t: TyreState | null, extra = 0): { wheel: WheelId; laps: number } | null {
  if (!t) return null;
  let best: { wheel: WheelId; laps: number } | null = null;
  t.wear.forEach((w, i) => {
    const per = t.perLap[i];
    if (!(per != null && per > 0) || !(w >= 0)) return;
    const laps = (w - (t.cliff ?? CLIFF_PCT)) / (per * (1 + extra));
    if (!best || laps < best.laps) best = { wheel: WHEELS[i], laps: Math.max(0, laps) };
  });
  return best;
}

// ── « Je peux pousser ? » ────────────────────────────────────────────────────

export interface Rival {
  driver: string;
  gap: number;
  /** s/tour, > 0 = l'écart se referme. */
  rate: number;
  trend: "closing" | "opening" | "stable" | "unknown";
}

export interface PushInput {
  /** Tours restants de la séance (null = inconnu). */
  lapsLeft: number | null;
  /** Autonomie (tours) en essence ou énergie, la plus courte. */
  rangeLaps: number | null;
  limitedBy: "fuel" | "energy";
  /** Économie (%) qui retire un arrêt, si elle existe. */
  savePct: number | null;
  tyres: TyreState | null;
  /** Températures des 4 pneus (°C) et fenêtre de travail. */
  temps: number[];
  window: [number, number];
  ahead: Rival | null;
  behind: Rival | null;
}

export type PushAdvice =
  | { verdict: "fuelShort"; marginLaps: number; energy: boolean }
  | { verdict: "saveStop"; pct: number }
  | { verdict: "tyresLimit"; wheel: WheelId; laps: number; toFinish: boolean }
  | { verdict: "tyresHot"; wheel: WheelId; temp: number }
  | { verdict: "push"; toFinish: boolean; reason: "attack" | "defend" | "free"; rival: Rival | null }
  | { verdict: "unknown" };

/**
 * Pousser se juge sur ce qui casse en premier : l'essence pour finir (sans arrêt
 * prévu), un arrêt qu'une petite économie retirerait, les pneus jusqu'au prochain
 * arrêt ou l'arrivée, la surchauffe. Sinon : oui, avec la raison de course
 * (attaque si je reviens, défense si on revient sur moi).
 */
export function pushAdvice(i: PushInput): PushAdvice {
  if (i.rangeLaps == null && !i.tyres) return { verdict: "unknown" };
  const stopAhead = i.lapsLeft != null && i.rangeLaps != null && i.rangeLaps < i.lapsLeft;
  // 1. Fin de course sans arrêt : la marge d'essence couvre-t-elle le surplus d'une attaque ?
  if (i.lapsLeft != null && i.rangeLaps != null && !stopAhead) {
    const margin = i.rangeLaps - i.lapsLeft;
    if (margin < PUSH_FUEL_MARGIN_LAPS + i.lapsLeft * PUSH_FUEL_EXTRA)
      return { verdict: "fuelShort", marginLaps: Math.max(0, Math.round(margin * 10) / 10), energy: i.limitedBy === "energy" };
  }
  // 2. Un arrêt de moins pour une économie facile : mieux que pousser.
  if (stopAhead && i.savePct != null && i.savePct <= EASY_SAVE_PCT) return { verdict: "saveStop", pct: i.savePct };
  // 3. Pneus : tiennent-ils en poussant jusqu'au prochain arrêt (ou l'arrivée) ?
  const horizon = stopAhead ? i.rangeLaps : i.lapsLeft;
  const lim = tyreLimit(i.tyres, PUSH_WEAR_EXTRA);
  if (lim && horizon != null && i.tyres) {
    const idx = WHEELS.indexOf(lim.wheel);
    const per = (i.tyres.perLap[idx] ?? 0) * (1 + PUSH_WEAR_EXTRA);
    const end = i.tyres.wear[idx] - per * horizon;
    if (end < (i.tyres.cliff ?? CLIFF_PCT) + PUSH_TYRE_MARGIN_PCT)
      return { verdict: "tyresLimit", wheel: lim.wheel, laps: Math.max(0, Math.floor(lim.laps)), toFinish: !stopAhead };
  }
  // 4. Surchauffe : pousser l'aggrave.
  const hot = i.temps
    .map((temp, k) => ({ temp, wheel: WHEELS[k] }))
    .filter((x) => x.temp > i.window[1] + HOT_OVER_C && x.temp < 250)
    .sort((a, b) => b.temp - a.temp)[0];
  if (hot) return { verdict: "tyresHot", wheel: hot.wheel, temp: Math.round(hot.temp) };
  if (i.rangeLaps == null && i.lapsLeft == null && !lim) return { verdict: "unknown" };
  // 5. Oui : la raison de course d'abord (défendre passe avant attaquer).
  const threat = i.behind && i.behind.trend === "closing" && i.behind.gap < 3 ? i.behind : null;
  const prey = i.ahead && i.ahead.trend === "closing" ? i.ahead : null;
  const reason = threat ? "defend" : prey ? "attack" : "free";
  return { verdict: "push", toFinish: !stopAhead, reason, rival: threat ?? prey };
}

// ── « Mon rythme est bon ? » ─────────────────────────────────────────────────

export interface PaceInput {
  /** Mon dernier tour et mon meilleur (s, 0 = aucun). */
  last: number;
  best: number;
  /** Rythme des autres voitures de ma classe en piste (s/tour). */
  classPaces: number[];
  /** Part de l'écart au meilleur tour due au poids d'essence (s) ; null = inconnue. */
  massPenalty?: number | null;
}

export type PaceAdvice =
  | { verdict: "fastest"; delta: number; offBest: number | null }
  | { verdict: "faster"; delta: number; faster: number; of: number; offBest: number | null }
  | { verdict: "even"; faster: number; of: number; offBest: number | null }
  | { verdict: "slower"; delta: number; faster: number; of: number; offBest: number | null }
  | { verdict: "slowLap"; offBest: number }
  | { verdict: "ownOnly"; offBest: number }
  | { verdict: "unknown" };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Rythme jugé sur le **dernier tour** comparé au rythme médian de la classe et à
 * mon meilleur tour. Un dernier tour lent (stand, trafic, faute : > 7 % du meilleur)
 * n'est pas jugé : on le dit au lieu d'un faux verdict.
 */
export function paceAdvice(i: PaceInput): PaceAdvice {
  const best = i.best > 0 ? i.best : 0;
  const last = i.last > 0 ? i.last : 0;
  if (!last) return { verdict: "unknown" };
  if (best && last > best * 1.07) return { verdict: "slowLap", offBest: r1(last - best) };
  // Écart au meilleur tour à masse égale : l'essence en plus n'est pas un défaut de pilotage.
  const off = best ? last - best - Math.max(0, i.massPenalty ?? 0) : 0;
  const offBest = best && off >= PACE_OFF_BEST_S ? r1(off) : null;
  const others = i.classPaces.filter((x) => x > 0 && (!best || x < best * 1.2));
  if (others.length < 2) return best ? { verdict: "ownOnly", offBest: r1(Math.max(0, off)) } : { verdict: "unknown" };
  const ref = median(others);
  const delta = r1(last - ref);
  const faster = others.filter((x) => x < last).length;
  const of = others.length + 1;
  if (faster === 0 && delta <= -0.05) return { verdict: "fastest", delta: -delta, offBest };
  if (Math.abs(delta) < PACE_EVEN_S) return { verdict: "even", faster, of, offBest };
  return delta < 0
    ? { verdict: "faster", delta: -delta, faster, of, offBest }
    : { verdict: "slower", delta, faster, of, offBest };
}

// ── « Je peux allonger le relais ? » ─────────────────────────────────────────

export interface StintInput {
  /** Tours bouclés. */
  lap: number;
  lapsLeft: number | null;
  rangeLaps: number | null;
  limitedBy: "fuel" | "energy";
  tyres: TyreState | null;
  /** Part du tour en cours déjà faite (0-1) : l'autonomie part d'ici. */
  lapFrac?: number;
  /** Conso par tour de la ressource qui limite (litres, ou % d'énergie) ; absente = tours de plus non chiffrés. */
  perLap?: number | null;
}

/** Un tour de plus (ou deux) : ce qu'il faut consommer par tour, et l'effort que ça demande. */
export interface ExtraLap {
  /** Conso à ne pas dépasser, dans l'unité de `perLap`. */
  target: number;
  /** Économie demandée (%, entier supérieur). */
  pct: number;
}

export type StintAdvice =
  | { verdict: "noStop"; marginLaps: number }
  | { verdict: "fuel"; lastLap: number; extra: ExtraLap[]; tooMuchPct: number | null; energy: boolean }
  | { verdict: "tyres"; lastLap: number; fuelLap: number; wheel: WheelId }
  | { verdict: "unknown" };

/**
 * Jusqu'où le relais peut aller : la plus courte des limites essence/énergie et pneus
 * (falaise). Sans arrêt nécessaire pour finir, rien à allonger. Quand l'essence ou l'énergie
 * décide, `extra` chiffre un puis deux tours de plus (D-136) : jamais au-delà des pneus ni de
 * l'arrivée, et pas au-dessus de `SAVE_MAX_PCT` % d'économie. Si le premier tour de plus
 * demande déjà davantage, `tooMuchPct` dit combien.
 */
export function stintAdvice(i: StintInput): StintAdvice {
  if (i.rangeLaps == null || !(i.rangeLaps > 0)) return { verdict: "unknown" };
  if (i.lapsLeft != null && i.rangeLaps >= i.lapsLeft) return { verdict: "noStop", marginLaps: r1(i.rangeLaps - i.lapsLeft) };
  const f = Math.max(0, Math.min(1, i.lapFrac ?? 0));
  // Tour en cours déjà entamé : l'autonomie ne recule pas d'un tour en cours de tour (C-9).
  const fuelLap = i.lap + Math.floor(i.rangeLaps + f + 1e-9);
  const lim = tyreLimit(i.tyres);
  const tyreLap = lim ? i.lap + Math.floor(lim.laps + f + 1e-9) : null;
  if (lim && tyreLap != null && tyreLap < fuelLap) return { verdict: "tyres", lastLap: tyreLap, fuelLap, wheel: lim.wheel };
  const last = Math.min(tyreLap ?? Infinity, i.lapsLeft != null ? i.lap + Math.floor(i.lapsLeft + f + 1e-9) : Infinity);
  const extra: ExtraLap[] = [];
  let tooMuchPct: number | null = null;
  if (i.perLap != null && i.perLap > 0) {
    for (let n = 1; n <= EXTRA_LAPS_MAX && fuelLap + n <= last; n++) {
      // Distance d'ici à la ligne visée : ce qui reste à bord doit la couvrir.
      const share = i.rangeLaps / (fuelLap + n - i.lap - f);
      const pct = Math.max(1, Math.ceil((1 - share) * 100 - 1e-9));
      if (pct > SAVE_MAX_PCT) {
        if (n === 1) tooMuchPct = pct;
        break;
      }
      extra.push({ target: i.perLap * share, pct });
    }
  }
  return { verdict: "fuel", lastLap: fuelLap, extra, tooMuchPct, energy: i.limitedBy === "energy" };
}

// ── Réglages du volant : TC, ABS, répartiteur, map ───────────────────────────

/** Patinages et blocages par tour, mesurés par les mesures châssis (`chassis/measure.ts`). */
export interface Electronics {
  laps: number;
  spinsPerLap: number;
  longSpinsPerLap: number;
  lockFrontPerLap: number;
  lockRearPerLap: number;
  /** Blocages par tour pédale ≥ 60 % ; absent des anciennes mesures. */
  lockHardPerLap?: number;
}

/** Tours mesurés avant de conseiller un cran. */
export const AID_LAPS_MIN = 2;
/** Patinages par tour qui appellent un cran de TC en plus (ou un long patinage par tour sur deux). */
export const SPIN_UP = 2;
export const LONG_SPIN_UP = 0.5;
/** En dessous, le TC peut descendre d'un cran (sur le sec). */
export const SPIN_DOWN = 0.3;
/** Blocages par tour qui appellent un cran d'ABS en plus. */
export const LOCK_UP = 1.5;
export const LOCK_DOWN = 0.3;
/** Blocages arrière par tour : plus dangereux, seuil plus bas. */
export const LOCK_REAR_UP = 1;
/** Pas de répartition proposé (points de % vers l'avant). */
export const BIAS_STEP = 0.5;

export interface AidInput {
  el: Electronics | null;
  /** Cran actuel et nombre de crans (0 = pas réglable sur cette voiture). */
  level: number;
  max: number;
  wet: boolean;
}

export type AidAdvice =
  | { verdict: "none" }
  | { verdict: "unknown" }
  | { verdict: "up"; from: number; to: number; perLap: number }
  | { verdict: "max"; from: number; perLap: number }
  | { verdict: "down"; from: number; to: number }
  | { verdict: "keep"; from: number; perLap: number };

const r2 = (x: number) => Math.round(x * 10) / 10;

/** Un cran de plus, de moins, ou rien, d'après ce que la mesure voit (patinages ou blocages). */
function aidStep(i: AidInput, perLap: number, up: boolean, down: boolean): AidAdvice {
  if (!(i.max > 0)) return { verdict: "none" };
  if (!i.el || i.el.laps < AID_LAPS_MIN) return { verdict: "unknown" };
  if (up) return i.level >= i.max ? { verdict: "max", from: i.level, perLap: r2(perLap) } : { verdict: "up", from: i.level, to: i.level + 1, perLap: r2(perLap) };
  if (down && !i.wet && i.level > 1) return { verdict: "down", from: i.level, to: i.level - 1 };
  return { verdict: "keep", from: i.level, perLap: r2(perLap) };
}

/** TC : un cran de plus si l'arrière patine souvent, un de moins sur le sec s'il ne patine jamais. */
export function tcAdvice(i: AidInput): AidAdvice {
  const el = i.el;
  const spins = el ? el.spinsPerLap : 0;
  return aidStep(i, spins, !!el && (spins >= SPIN_UP || el.longSpinsPerLap >= LONG_SPIN_UP), !!el && spins < SPIN_DOWN && el.longSpinsPerLap === 0);
}

/** ABS : un cran de plus si les roues bloquent souvent, un de moins sur le sec si elles ne bloquent jamais. */
export function absAdvice(i: AidInput): AidAdvice {
  const el = i.el;
  const locks = el ? el.lockFrontPerLap + el.lockRearPerLap : 0;
  return aidStep(i, locks, !!el && (locks >= LOCK_UP || el.lockRearPerLap >= LOCK_REAR_UP), !!el && locks < LOCK_DOWN);
}

export type BiasAdvice =
  | { verdict: "unknown" }
  | { verdict: "rearward" | "forward"; front: number; to: number; perLap: number }
  | { verdict: "keep"; front: number };

/**
 * Répartiteur : l'avant bloque nettement plus que l'arrière → reculer d'un demi-point ;
 * l'arrière bloque (instable) → avancer. `rearBias` = part arrière (0..1).
 */
export function biasAdvice(el: Electronics | null, rearBias: number | null): BiasAdvice {
  if (!(rearBias != null && rearBias > 0 && rearBias < 1) || !el || el.laps < AID_LAPS_MIN) return { verdict: "unknown" };
  const front = r2((1 - rearBias) * 100);
  const lf = el.lockFrontPerLap;
  const lr = el.lockRearPerLap;
  if (lr >= LOCK_REAR_UP && lr >= lf) return { verdict: "forward", front, to: r2(front + BIAS_STEP), perLap: r2(lr) };
  if (lf >= LOCK_UP && lf >= 2 * lr) return { verdict: "rearward", front, to: r2(front - BIAS_STEP), perLap: r2(lf) };
  return { verdict: "keep", front };
}

export type MapAdvice = { verdict: "save"; marginLaps: number } | { verdict: "saveStop"; pct: number } | { verdict: "power" } | { verdict: "unknown" };

/** Map moteur : l'économe quand l'essence (ou l'énergie) manque ou retire un arrêt, sinon la plus puissante. */
export function mapAdvice(i: PushInput): MapAdvice {
  const p = pushAdvice({ ...i, tyres: null, temps: [], ahead: null, behind: null });
  if (p.verdict === "fuelShort") return { verdict: "save", marginLaps: p.marginLaps };
  if (p.verdict === "saveStop") return { verdict: "saveStop", pct: p.pct };
  if (i.rangeLaps == null) return { verdict: "unknown" };
  return { verdict: "power" };
}

// ── « Pourquoi je bloque ? » ─────────────────────────────────────────────────

export interface LockInput {
  el: Electronics | null;
  absLevel: number;
  absMax: number;
  rearBias: number | null;
  wet: boolean;
  tyresCold: boolean;
  brakesCold: boolean;
  /** Virages où le coach a vu des blocages, du plus fréquent au moins fréquent. */
  corners: number[];
}

export type LockCause = "wet" | "coldTyres" | "coldBrakes" | "pedal" | "absLow" | "biasFront" | "biasRear" | "release" | "driving";

/** Part des blocages pédale enfoncée au-delà de laquelle c'est l'attaque de la pédale. */
export const LOCK_HARD_SHARE = 0.6;

export type LockAdvice =
  | { verdict: "unknown" }
  | { verdict: "none" }
  | { verdict: "locks"; axle: "front" | "rear"; perLap: number; cause: LockCause; corner: number | null; absTo: number | null; biasTo: number | null };

/**
 * Le blocage, son essieu, son virage et sa cause la plus probable, dans l'ordre :
 * piste mouillée, pneus froids, freins froids ; puis la pédale au moment du blocage :
 * enfoncée (≥ 60 %) la plupart du temps → trop d'attaque, aucun réglage n'y changera
 * rien ; sinon blocage au relâchement → ABS bas, répartition (selon l'essieu), ou la
 * façon de relâcher. Sans mesure de la pédale : ABS, répartition, sinon le pilotage.
 */
export function lockAdvice(i: LockInput): LockAdvice {
  if (!i.el || i.el.laps < AID_LAPS_MIN) return { verdict: "unknown" };
  const lf = i.el.lockFrontPerLap;
  const lr = i.el.lockRearPerLap;
  if (lf + lr < LOCK_DOWN * 2) return { verdict: "none" };
  const axle = lr > lf ? "rear" : "front";
  const perLap = r2(axle === "rear" ? lr : lf);
  const corner = i.corners[0] ?? null;
  const bias = biasAdvice(i.el, i.rearBias);
  let cause: LockCause = "driving";
  let absTo: number | null = null;
  let biasTo: number | null = null;
  if (i.wet) cause = "wet";
  else if (i.tyresCold) cause = "coldTyres";
  else if (i.brakesCold) cause = "coldBrakes";
  else if (i.el.lockHardPerLap != null && i.el.lockHardPerLap >= LOCK_HARD_SHARE * (lf + lr)) cause = "pedal";
  else if (i.absMax > 0 && i.absLevel < i.absMax && lf + lr >= LOCK_UP) {
    cause = "absLow";
    absTo = i.absLevel + 1;
  } else if (bias.verdict === "rearward" && axle === "front") {
    cause = "biasFront";
    biasTo = bias.to;
  } else if (bias.verdict === "forward" && axle === "rear") {
    cause = "biasRear";
    biasTo = bias.to;
  } else if (i.el.lockHardPerLap != null) cause = "release";
  return { verdict: "locks", axle, perLap, cause, corner, absTo, biasTo };
}

// ── « Je peux le dépasser ? » ────────────────────────────────────────────────

export interface OvertakeInput {
  /** Voiture devant dans ma classe : écart (s), tendance, tours pour la rejoindre. */
  ahead: (Rival & { lapsToCatch: number | null }) | null;
  /** Rythmes (s/tour), 0 = inconnu. */
  myPace: number;
  rivalPace: number;
  lapsLeft: number | null;
}

/** Collé derrière (s) : la question est l'attaque, pas la remontée. */
export const ATTACK_GAP_S = 1.2;
/** Rythme d'avance (s/tour) qui rend une attaque crédible. */
export const ATTACK_EDGE_S = 0.3;

export type OvertakeAdvice =
  | { verdict: "noCar" }
  | { verdict: "attack"; driver: string; edge: number }
  | { verdict: "even"; driver: string }
  | { verdict: "slower"; driver: string; edge: number }
  | { verdict: "catching"; driver: string; laps: number; gap: number }
  | { verdict: "notInTime"; driver: string; laps: number; lapsLeft: number }
  | { verdict: "noGain"; driver: string; gap: number };

export function overtakeAdvice(i: OvertakeInput): OvertakeAdvice {
  const a = i.ahead;
  if (!a) return { verdict: "noCar" };
  const edge = i.myPace > 0 && i.rivalPace > 0 ? r2(i.rivalPace - i.myPace) : null;
  if (a.gap <= ATTACK_GAP_S) {
    if (edge != null && edge >= ATTACK_EDGE_S) return { verdict: "attack", driver: a.driver, edge };
    if (edge != null && edge <= -ATTACK_EDGE_S) return { verdict: "slower", driver: a.driver, edge: -edge };
    return { verdict: "even", driver: a.driver };
  }
  let laps: number | null = a.trend === "closing" ? a.lapsToCatch : null;
  if (laps == null && edge != null && edge >= 0.1) laps = Math.ceil((a.gap - ATTACK_GAP_S) / edge);
  if (laps == null) return { verdict: "noGain", driver: a.driver, gap: r2(a.gap) };
  if (i.lapsLeft != null && laps > i.lapsLeft) return { verdict: "notInTime", driver: a.driver, laps, lapsLeft: Math.floor(i.lapsLeft) };
  return { verdict: "catching", driver: a.driver, laps, gap: r2(a.gap) };
}

// ── Undercut / overcut ───────────────────────────────────────────────────────

export interface CutInput {
  /** Un arrêt reste à faire. */
  stopAhead: boolean;
  ahead: { driver: string; gap: number } | null;
  behind: { driver: string; gap: number } | null;
  /** Mon dernier tour et mon meilleur (s) : l'écart dit ce que des pneus neufs rendent. */
  last: number;
  best: number;
  /** Coût de chauffe des pneus neufs (s), mesuré sur le plateau ; null = inconnu. */
  warmupS: number | null;
  /** Part de « dernier − meilleur » due au poids d'essence (s) ; null = inconnue. */
  massPenalty?: number | null;
  /** Gomme restante moyenne (%) ; null = inconnue (on se rabat sur dernier − meilleur tour). */
  wearPct?: number | null;
  /** Piste mouillée (chauffe plus longue quand elle n'est pas mesurée). */
  wet?: boolean;
}
/** Tours avant que la voiture devant réponde à mon arrêt. */
export const UNDERCUT_LAPS = 2;
/** Gain des pneus neufs plafonné (s/tour) : au-delà, le tour lent n'est pas l'usure. */
export const FRESH_GAIN_MAX_S = 2.5;

export type CutAdvice =
  | { verdict: "noStop" }
  | { verdict: "unknown" }
  | { verdict: "undercut"; driver: string; gain: number; gap: number }
  | { verdict: "overcut"; warmup: number; loss: number }
  | { verdict: "neither"; gain: number; gap: number | null };

/**
 * Undercut : en rentrant le premier, des pneus neufs rendent par tour ce que l'usure
 * coûte (modèle d'usure, sinon `last − best`) pendant `UNDERCUT_LAPS` tours, moins la
 * chauffe (mesurée, sinon 4 s + 2 s pour un train sec) ; il passe si ce gain dépasse
 * l'écart avec la voiture devant. Overcut : si, sur ces mêmes tours, mes pneus usés
 * perdent moins que la chauffe n'en coûte, rester dehors quand l'autre rentre fait gagner.
 */
export function cutAdvice(i: CutInput): CutAdvice {
  if (!i.stopAhead) return { verdict: "noStop" };
  const byWear = i.wearPct != null && i.wearPct >= 0;
  if (!byWear && (!(i.last > 0 && i.best > 0) || i.last > i.best * 1.07)) return { verdict: "unknown" };
  const fresh = byWear ? wearPaceLoss(i.wearPct!) : Math.min(FRESH_GAIN_MAX_S, Math.max(0, i.last - i.best - Math.max(0, i.massPenalty ?? 0)));
  const warm = i.warmupS != null && i.warmupS > 0 ? i.warmupS : warmupCost(4, !!i.wet);
  const gain = r2(fresh * UNDERCUT_LAPS - warm);
  if (i.ahead && gain > i.ahead.gap + 0.2) return { verdict: "undercut", driver: i.ahead.driver, gain, gap: r2(i.ahead.gap) };
  // Overcut : sur les mêmes tours, la chauffe de l'autre coûte plus que l'usure des miens.
  if (gain < -0.3) return { verdict: "overcut", warmup: r2(warm), loss: r2(fresh) };
  return { verdict: "neither", gain: Math.max(0, gain), gap: i.ahead ? r2(i.ahead.gap) : null };
}

// ── Rapports de boîte ────────────────────────────────────────────────────────

/** Rupteur par tour (s) qui signe une boîte trop courte. */
export const LIMITER_S = 0.8;
/** Régime maximal atteint sur le dernier rapport sous lequel la boîte est trop longue. */
export const TOP_PEAK_MIN = 0.93;

export type GearAdvice =
  | { verdict: "unknown" }
  | { verdict: "short"; limiterS: number }
  | { verdict: "topUnused"; gears: number }
  | { verdict: "long"; pct: number }
  | { verdict: "ok" };

export function gearAdvice(laps: { limiterS: number; topUsed: boolean; topPeak: number }[], gears: number): GearAdvice {
  if (laps.length < AID_LAPS_MIN) return { verdict: "unknown" };
  const limiter = laps.reduce((a, l) => a + l.limiterS, 0) / laps.length;
  if (limiter >= LIMITER_S) return { verdict: "short", limiterS: r2(limiter) };
  const used = laps.filter((l) => l.topUsed);
  if (!used.length) return gears > 0 ? { verdict: "topUnused", gears } : { verdict: "unknown" };
  const peak = median(used.map((l) => l.topPeak));
  if (peak < TOP_PEAK_MIN) return { verdict: "long", pct: Math.round(peak * 100) };
  return { verdict: "ok" };
}

// ── Fenêtre de température des pneus, par classe ─────────────────────────────

/**
 * Fenêtre (°C) où le pneu travaille : les GT plus bas que les prototypes, et bien plus
 * bas sous la pluie. Classe inconnue → fenêtre des prototypes.
 */
export function tyreWindow(cls: string | null | undefined, wet: boolean): [number, number] {
  const c = (cls ?? "").toLowerCase();
  if (/gt/.test(c)) return wet ? [40, 75] : [65, 95];
  if (/p3/.test(c)) return wet ? [40, 75] : [70, 100];
  return wet ? [45, 80] : [75, 105];
}

// ── Pneus neufs : ce qu'ils rendent, ce que coûte leur chauffe ───────────────

/** Usure (gomme restante, %) à partir de laquelle le pneu perd du temps. */
export const WEAR_LOSS_START_PCT = 70;
/** Perte au tour à la falaise (s) et forme de la courbe jusque-là. */
export const WEAR_LOSS_AT_CLIFF_S = 2.2;
export const WEAR_LOSS_EXP = 1.3;
/** Gomme restante (%) où la courbe atteint sa perte de falaise : la même que les alertes (D-105). */
export const WEAR_LOSS_CLIFF_PCT = CLIFF_PCT;
/** Au-delà de la falaise : perte supplémentaire par point de gomme (s). */
export const WEAR_LOSS_PAST_CLIFF_S = 0.25;

/** Temps perdu au tour par des pneus usés (s), d'après la gomme restante (%) ; 0 si inconnue. */
export function wearPaceLoss(remainingPct: number | null): number {
  if (remainingPct == null || !(remainingPct >= 0)) return 0;
  if (remainingPct >= WEAR_LOSS_START_PCT) return 0;
  if (remainingPct <= WEAR_LOSS_CLIFF_PCT)
    return WEAR_LOSS_AT_CLIFF_S + (WEAR_LOSS_CLIFF_PCT - remainingPct) * WEAR_LOSS_PAST_CLIFF_S;
  const frac = (WEAR_LOSS_START_PCT - remainingPct) / (WEAR_LOSS_START_PCT - WEAR_LOSS_CLIFF_PCT);
  return WEAR_LOSS_AT_CLIFF_S * frac ** WEAR_LOSS_EXP;
}

/** Chauffe d'un train neuf (s) : tour de sortie puis tour suivant ; sous la pluie, bien plus long. */
export const WARMUP_LAP1_S = 4;
export const WARMUP_LAP2_S = 2;
export const WARMUP_WET_MULT = 2.5;

/** Coût de chauffe (s) quand il n'est pas mesuré, au prorata des pneus changés. */
export function warmupCost(tyresChanged: number, wet: boolean): number {
  const n = Math.max(0, Math.min(4, Math.round(tyresChanged)));
  return r2(((WARMUP_LAP1_S + WARMUP_LAP2_S) * n * (wet ? WARMUP_WET_MULT : 1)) / 4);
}
