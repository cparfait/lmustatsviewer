/**
 * Coaching de stint (COACH-LIVE-SPEC.md §12 P2, P5.3) — module **pur** (types +
 * arithmétique seuls, aucune dépendance React/i18n/Tauri), rejouable (§14).
 *
 * Personne ne coache LMU **par virage au fil du relais**. Deux signaux, tous
 * calculables sans référence externe :
 *  1. **Dérive de la vitesse de passage** (`vmin` qui baisse tour après tour sur un
 *     virage = pneus qui fatiguent) — alerte **une fois par virage et par stint**,
 *     dès qu'une baisse confirmée dépasse le seuil (anti-nag).
 *  2. **Lift & coast** quand on finit sans arrêt mais juste (§12) — délivré sur
 *     une **fenêtre haute charge** (fin de ligne droite), avec cooldown en tours.
 *
 * Les pneus froids en sortie de stand ne sont plus dits ici : l'ingénieur les annonce
 * déjà, et seulement quand la mesure les dit froids (doublon retiré le 12/12/2026).
 *
 * Un « stint » = la période entre deux passages aux stands. `resetStint` (sortie de
 * stand / changement de combo) repart des mesures à zéro : la fatigue se juge
 * **relativement au début du relais courant**, jamais entre relais.
 */

import type { CornerMeasurement } from "./engine";
import { IMPACT_MUTE } from "./diagnostics";
import type { LiftCornerResult } from "./liftMeasure";
import { sayMeters, saySeconds } from "@/lib/engineer/rounding";
import { PUSH_FUEL_EXTRA, PUSH_FUEL_MARGIN_LAPS } from "@/lib/engineer/advice";

/** Accumulateur de `vmin` d'un virage sur le relais courant. */
interface StintCornerAcc {
  n: number;
  /** `vmin` (km/h) de chaque passage propre, dans l'ordre du relais. */
  vmins: number[];
  /** Dérive déjà signalée sur ce virage pour ce stint (une alerte suffit). */
  alerted: boolean;
}

export interface StintState {
  /** `corner_uid` → historique de `vmin` du relais. */
  corners: Map<string, StintCornerAcc>;
  /** Dernier tour où un conseil lift & coast a été donné (−1 = jamais). */
  lastLiftLap: number;
}

/** Un conseil de stint prêt à formater (voix + widget). */
export interface StintAdvisory {
  /** `lift-measure` : lever de pied mesuré en essais (`liftMeasure.ts`). */
  kind: "stint-drift" | "lift-coast" | "lift-measure";
  /** Suffixe i18n sous `live.`. */
  suffix: string;
  vars: Record<string, string | number>;
  /** Numéro de virage (0 si le conseil n'est pas lié à un virage). */
  corner: number;
  corner_uid: string;
  /** Écart chiffré exact (baisse de `vmin` en km/h pour la dérive ; 0 sinon). */
  magnitude: number;
  unit: "km/h" | "m" | "";
}

/**
 * Passages de **chauffe** ignorés en début de relais. Les deux premiers tours se
 * font sur des pneus qui ne sont pas encore dans leur fenêtre : la vitesse de
 * passage y est basse pour une raison qui n'a rien à voir avec la fatigue.
 * Les prendre comme base rendait la dérive négative, donc invisible, sur un vrai
 * relais — et la rendait détectable à tort dès qu'un tour de chauffe était rapide.
 */
const WARMUP_PASSES = 2;
/** Fenêtre « début de relais » (médiane) — pneus enfin en température. */
const BASELINE_N = 3;
/** Fenêtre « récente » (médiane) — état courant des pneus. */
const RECENT_N = 3;
/**
 * Passages minimaux avant de juger une dérive. Chauffe + base + récent : on ne
 * conclut jamais sur deux mesures, qui étaient au niveau du bruit tour à tour.
 */
const MIN_SAMPLES = WARMUP_PASSES + BASELINE_N + RECENT_N;
/** Baisse minimale de `vmin` (km/h) pour parler de fatigue. */
const MIN_DROP_KMH = 3;
/** …ou 2,5 % de la vitesse de passage de base (seuil relatif §7). */
const DROP_PCT = 0.025;
/**
 * Écart minimal à la voiture devant (s) pour retenir un passage. Deux passages
 * derrière une voiture plus lente suffisaient à simuler une chute de vitesse de
 * passage, et le coach annonçait des pneus fatigués à cause du trafic.
 */
const CLEAN_GAP_S = 1.5;
/** Cooldown (tours) entre deux rappels lift & coast. */
const LIFT_COOLDOWN_LAPS = 3;

export function createStintState(): StintState {
  return { corners: new Map(), lastLiftLap: -1 };
}

/**
 * Démarre un nouveau relais : oublie l'historique de `vmin` (la fatigue se juge par
 * rapport au **début du relais courant**) et réarme le cooldown lift & coast.
 */
export function resetStint(st: StintState): void {
  st.corners.clear();
  st.lastLiftLap = -1;
}

/**
 * La piste a changé (pluie, ou piste qui sèche) : les vitesses de passage d'avant ne se
 * comparent plus. Les mesures repartent de zéro ; une alerte déjà dite ne se redit pas, et
 * le délai du lift & coast continue.
 */
export function rebaseStint(st: StintState): void {
  for (const acc of st.corners.values()) acc.vmins = [];
}

/** Médiane d'un tableau non vide (copie triée). */
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Enregistre le `vmin` d'un passage et signale une **dérive** confirmée (baisse de
 * vitesse de passage entre le début du relais et les passages récents), une seule
 * fois par virage et par stint. `null` si passage douteux (`tainted`/`vmin`≤0),
 * échantillons insuffisants, déjà signalé, ou dérive sous le seuil.
 */
export function recordStintCorner(
  st: StintState,
  m: CornerMeasurement,
): StintAdvisory | null {
  if (m.tainted || m.vmin <= 0) return null;
  // Jaune / FCY, tête-à-queue, choc, crevaison : vitesse de passage sans rapport avec les pneus.
  const c = m.ctx;
  if (c.yellow || c.spin || c.wheelFlat || c.impact > IMPACT_MUTE) return null;
  // Trafic : un passage ralenti derrière une autre voiture ne dit rien des pneus.
  if (m.ctx.gapAheadEntry < CLEAN_GAP_S) return null;
  let acc = st.corners.get(m.corner_uid);
  if (!acc) {
    acc = { n: m.n, vmins: [], alerted: false };
    st.corners.set(m.corner_uid, acc);
  }
  acc.n = m.n;
  acc.vmins.push(m.vmin);
  if (acc.alerted || acc.vmins.length < MIN_SAMPLES) return null;

  // Base = passages qui suivent la chauffe ; récent = fin de fenêtre observée.
  const base = median(acc.vmins.slice(WARMUP_PASSES, WARMUP_PASSES + BASELINE_N));
  const recent = median(acc.vmins.slice(-RECENT_N));
  const drop = base - recent;
  if (drop >= Math.max(MIN_DROP_KMH, DROP_PCT * base)) {
    acc.alerted = true;
    return {
      kind: "stint-drift",
      suffix: "vStintTireFade",
      vars: { n: acc.n },
      corner: acc.n,
      corner_uid: m.corner_uid,
      magnitude: drop,
      unit: "km/h",
    };
  }
  return null;
}

/**
 * Marge (tours) quand on **finit sans arrêt, mais juste** : c'est là, et seulement
 * là, que lever le pied a un sens. `rangeLaps` est l'autonomie effective de
 * l'ingénieur (`pitWindow` : essence ou énergie virtuelle, la plus courte).
 *
 * `null` si l'information manque, si la marge est confortable, ou si un arrêt est
 * requis. Ce dernier cas est celui de l'ingénieur (fenêtre d'arrêt, « box box ») :
 * l'ancien déclencheur (« manque de 2 tours au plus ») disait « lève le pied »
 * pendant que l'ingénieur disait « rentre ». Le seuil est celui de « je peux
 * pousser ? » (`pushAdvice`, verdict `fuelShort`) : les deux voix disent la même
 * chose au même moment.
 */
export function liftCoastMargin(
  sessionLapsLeft: number | null,
  rangeLaps: number | null,
): number | null {
  if (sessionLapsLeft == null || sessionLapsLeft <= 0) return null;
  if (rangeLaps == null || !(rangeLaps > 0)) return null;
  const margin = rangeLaps - sessionLapsLeft;
  if (margin < 0) return null; // arrêt requis : la fenêtre d'arrêt de l'ingénieur s'en charge
  return margin < PUSH_FUEL_MARGIN_LAPS + sessionLapsLeft * PUSH_FUEL_EXTRA ? margin : null;
}

/**
 * Conseil **lift & coast** (§12) quand on finit sans arrêt mais juste
 * (`marginLaps`, cf. `liftCoastMargin`) et qu'on est à haute charge
 * (`onThrottle`, fin de ligne droite = fenêtre calme). Rythmé par un cooldown en
 * tours pour ne pas répéter à chaque ligne droite. `best` : virage où lever coûte
 * le moins, mesuré en essais sur ce combo (`cheapestLift`) → la phrase le cite.
 */
export function fuelAdvice(
  st: StintState,
  o: { marginLaps: number | null; lapNum: number; onThrottle: boolean; energy?: boolean; best?: LiftCornerResult | null },
): StintAdvisory | null {
  if (o.marginLaps == null || !o.onThrottle) return null;
  if (st.lastLiftLap >= 0 && o.lapNum - st.lastLiftLap < LIFT_COOLDOWN_LAPS) {
    return null;
  }
  st.lastLiftLap = o.lapNum;
  const b = o.best;
  if (b) {
    return {
      kind: "lift-coast",
      suffix: o.energy ? "vStintLiftCoastWhereEnergy" : "vStintLiftCoastWhere",
      vars: { n: b.n, d: sayMeters(b.extraM), s: saySeconds(b.costS, 2) },
      corner: b.n,
      corner_uid: b.corner_uid,
      magnitude: b.extraM,
      unit: "m",
    };
  }
  return {
    kind: "lift-coast",
    // Énergie virtuelle qui limite (voitures WEC) : « énergie juste », pas « carburant ».
    suffix: o.energy ? "vStintLiftCoastEnergy" : "vStintLiftCoast",
    vars: {},
    corner: 0,
    corner_uid: "",
    magnitude: 0,
    unit: "",
  };
}
