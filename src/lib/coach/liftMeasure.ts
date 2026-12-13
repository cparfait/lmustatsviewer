/**
 * Lever de pied (lift & coast) **mesuré en essais**, virage par virage.
 *
 * Le conseil de relais existant (`stint.fuelAdvice`) dit « lève le pied » quand on
 * finit juste ; il ne dit ni **où**, ni **ce que ça coûte**. Ici, en essais, on
 * mesure ce que le pilote obtient vraiment :
 *  - par virage, la distance parcourue **sans gaz ni frein** avant le freinage
 *    (`CornerMeasurement.liftDist`, mesurée par le moteur) ;
 *  - les passages « normaux » (au plus 10 m de plus que l'habitude basse du virage,
 *    1er quartile) et les passages « levés » (au moins 25 m de plus) ;
 *  - le **temps perdu** : médiane du temps de virage vs la réf, levés − normaux ;
 *  - l'**essence (ou l'énergie) économisée** : mètres levés en plus × consommation
 *    mesurée à pleins gaz par mètre (ce que le moteur aurait brûlé sur ces mètres).
 * D'où la phrase « lever 50 m avant le virage 5 coûte 0,1 s et économise 0,2 L par
 * tour ». Il faut au moins 3 passages de chaque sorte et 3 km de pleins gaz mesurés.
 *
 * Module pur : le service lui passe les passages (`corner-passed`) et les trames.
 */

import type { CornerMeasurement } from "./engine";
import type { StintAdvisory } from "./stint";
import { IMPACT_MUTE } from "./diagnostics";
import { sayMeters, saySeconds } from "@/lib/engineer/rounding";

/** Passages gardés par virage. */
const PASSES_MAX = 40;
/** Passages minimaux avant de situer l'habitude d'un virage. */
const BASELINE_MIN_PASSES = 6;
/** Au-delà de cette habitude (m), le virage n'a pas de pleins gaz avant (enchaînement). */
const BASELINE_MAX_M = 40;
/** Passage normal : au plus l'habitude + 10 m ; levé : au moins l'habitude + 25 m. */
const NORMAL_SLACK_M = 10;
const LIFTED_MIN_M = 25;
/** Passages minimaux de chaque sorte. */
const MIN_EACH = 3;
/** Distance minimale à pleins gaz mesurée pour la consommation au mètre (m). */
const WOT_MIN_M = 3000;
/** Pleins gaz (%). */
const WOT_PCT = 95;
/** Bornes de plausibilité d'une trame (m, L, fraction d'énergie). */
const MAX_STEP_M = 60;
const MAX_STEP_FUEL_L = 0.05;
const MAX_STEP_ENERGY = 0.005;

interface LiftPass {
  lap: number;
  lift: number;
  dt: number;
}

interface LiftCorner {
  n: number;
  passes: LiftPass[];
}

export interface LiftMeasureState {
  corners: Map<string, LiftCorner>;
  /** Cumul à pleins gaz : distance (m), essence (L), énergie virtuelle (fraction) et sa distance. */
  wot: { dist: number; fuel: number; energy: number; energyDist: number };
  last: { dist: number; throttle: number; fuel: number; energy: number | null } | null;
  /** Virages déjà annoncés (une fois par virage). */
  announced: Set<string>;
}

export function createLiftMeasure(): LiftMeasureState {
  return { corners: new Map(), wot: { dist: 0, fuel: 0, energy: 0, energyDist: 0 }, last: null, announced: new Set() };
}

/** Le passage compte-t-il ? (pas de trafic, de jaune ni de dégâts : un lever subi n'est pas un essai.) */
export function liftPassUsable(m: CornerMeasurement): boolean {
  const c = m.ctx;
  return (
    m.liftDist != null &&
    m.dtVsRef != null &&
    !m.tainted &&
    !m.noBrake &&
    !c.yellow &&
    !c.wheelFlat &&
    !c.spin &&
    c.gapAheadEntry >= 2 &&
    c.impact <= IMPACT_MUTE
  );
}

/** Enregistre un passage (ignoré s'il n'est pas exploitable). */
export function recordLiftPass(st: LiftMeasureState, m: CornerMeasurement): void {
  if (!liftPassUsable(m)) return;
  let c = st.corners.get(m.corner_uid);
  if (!c) {
    c = { n: m.n, passes: [] };
    st.corners.set(m.corner_uid, c);
  }
  c.n = m.n;
  c.passes.push({ lap: m.lapNum, lift: m.liftDist as number, dt: m.dtVsRef as number });
  if (c.passes.length > PASSES_MAX) c.passes.shift();
}

/**
 * Trame de conduite : cumule la consommation à pleins gaz (essence, et énergie
 * virtuelle si la voiture en a). `energy` = fraction restante (0-1) ou `null`.
 */
export function noteLiftFrame(
  st: LiftMeasureState,
  f: { dist: number; throttle: number; fuel: number; energy: number | null; inPits: boolean },
): void {
  const prev = st.last;
  st.last = f.inPits ? null : { dist: f.dist, throttle: f.throttle, fuel: f.fuel, energy: f.energy };
  if (!prev || f.inPits || f.throttle < WOT_PCT || prev.throttle < WOT_PCT) return;
  const dd = f.dist - prev.dist;
  if (!(dd > 0 && dd < MAX_STEP_M)) return;
  const df = prev.fuel - f.fuel;
  if (df >= 0 && df < MAX_STEP_FUEL_L) {
    st.wot.dist += dd;
    st.wot.fuel += df;
  }
  if (f.energy != null && prev.energy != null && f.energy > 0) {
    const de = prev.energy - f.energy;
    if (de >= 0 && de < MAX_STEP_ENERGY) {
      st.wot.energyDist += dd;
      st.wot.energy += de;
    }
  }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Résultat mesuré d'un virage. */
export interface LiftCornerResult {
  corner_uid: string;
  n: number;
  /** Mètres levés en plus de l'habitude (médianes). */
  extraM: number;
  /** Temps perdu par tour (s, ≥ 0). */
  costS: number;
  /** Essence économisée par tour (L), null si la consommation n'est pas mesurée. */
  fuelL: number | null;
  /** Énergie virtuelle économisée par tour (points de %), null sans énergie mesurée. */
  energyPct: number | null;
  lifted: number;
  normal: number;
}

/** Mesure d'un virage, ou `null` tant qu'il manque des passages. */
export function liftResultFor(st: LiftMeasureState, uid: string): LiftCornerResult | null {
  const c = st.corners.get(uid);
  if (!c || c.passes.length < BASELINE_MIN_PASSES) return null;
  const lifts = c.passes.map((p) => p.lift).sort((a, b) => a - b);
  const base = lifts[Math.floor((lifts.length - 1) / 4)];
  if (base > BASELINE_MAX_M) return null;
  const normal = c.passes.filter((p) => p.lift <= base + NORMAL_SLACK_M);
  const lifted = c.passes.filter((p) => p.lift >= base + LIFTED_MIN_M);
  if (normal.length < MIN_EACH || lifted.length < MIN_EACH) return null;
  const extraM = median(lifted.map((p) => p.lift)) - median(normal.map((p) => p.lift));
  const costS = Math.max(0, median(lifted.map((p) => p.dt)) - median(normal.map((p) => p.dt)));
  const w = st.wot;
  const fuelL = w.dist >= WOT_MIN_M && w.fuel > 0 ? (extraM * w.fuel) / w.dist : null;
  const energyPct = w.energyDist >= WOT_MIN_M && w.energy > 0 ? (extraM * w.energy * 100) / w.energyDist : null;
  return { corner_uid: uid, n: c.n, extraM, costS, fuelL, energyPct, lifted: lifted.length, normal: normal.length };
}

/** Tous les virages mesurés, du moins cher au plus cher (temps perdu par unité économisée). */
export function liftResults(st: LiftMeasureState): LiftCornerResult[] {
  const out: LiftCornerResult[] = [];
  for (const uid of st.corners.keys()) {
    const r = liftResultFor(st, uid);
    if (r) out.push(r);
  }
  const eff = (r: LiftCornerResult) => {
    const gain = r.energyPct ?? r.fuelL ?? 0;
    return gain > 0 ? r.costS / gain : Infinity;
  };
  return out.sort((a, b) => eff(a) - eff(b));
}

/**
 * Virage où lever coûte le moins par unité économisée (essence, ou énergie
 * virtuelle si `energy`), pour le conseil de course ; `null` sans mesure utile.
 */
export function cheapestLift(st: LiftMeasureState, energy: boolean): LiftCornerResult | null {
  const eff = (r: LiftCornerResult) => {
    const gain = energy ? r.energyPct : r.fuelL;
    return gain != null && gain > 0 ? r.costS / gain : Infinity;
  };
  let best: LiftCornerResult | null = null;
  for (const r of liftResults(st)) if (eff(r) < (best ? eff(best) : Infinity)) best = r;
  return best;
}

/** Quantité dite : deux décimales sous 0,1, une au-delà. */
function sayAmount(x: number): string {
  return x < 0.095 ? x.toFixed(2) : x.toFixed(1);
}

/**
 * Conseil « mesure du lever » pour le virage `uid`, une fois par virage, dès que la
 * mesure est complète (passages + consommation). Énergie virtuelle si la voiture
 * en a, essence sinon.
 */
export function liftAdvice(st: LiftMeasureState, uid: string): StintAdvisory | null {
  if (st.announced.has(uid)) return null;
  const r = liftResultFor(st, uid);
  if (!r) return null;
  const useEnergy = r.energyPct != null;
  const gain = useEnergy ? r.energyPct : r.fuelL;
  if (gain == null || !(gain > 0)) return null;
  st.announced.add(uid);
  return {
    kind: "lift-measure",
    suffix: useEnergy ? "vStintLiftMeasuredEnergy" : "vStintLiftMeasured",
    vars: { n: r.n, d: sayMeters(r.extraM), s: saySeconds(r.costS, 2), f: sayAmount(gain) },
    corner: r.n,
    corner_uid: uid,
    magnitude: r.extraM,
    unit: "m",
  };
}
