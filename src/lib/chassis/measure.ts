/**
 * Mesures châssis en piste (module pur, rejouable) : ce que la voiture fait vraiment,
 * pour appuyer — ou contredire — un réglage de setup.
 *
 * Quatre mesures, faites sur la télémétrie à 20 Hz :
 *  - **équilibre** par zone de 40 m : dérive moyenne des pneus avant moins arrière
 *    (avant qui glisse plus = sous-virage, règle classique de dynamique du véhicule)
 *    et part de contre-braquage (survirage). Phase (entrée / milieu / sortie) et type
 *    de virage (lent / moyen / rapide) déduits du freinage, des gaz et de la vitesse ;
 *  - **électronique** par tour : patinages (glissement arrière ≥ 8 % sous les gaz),
 *    blocages avant / arrière (glissement ≤ −35 % au freinage), dérives de caisse ≥ 7° ;
 *  - **talonnage** : hauteur de caisse ≤ 3 mm à l'avant ou à l'arrière, par zone ;
 *  - **vibreurs** : la voiture rebondit (≥ 3 rebonds de 3 mm dans la seconde) ou
 *    touche le sol en sortant d'un vibreur.
 *
 * Avant de proposer un réglage, chaque zone d'équilibre passe par « pilote ou
 * setup ? » : si le défaut n'apparaît qu'aux tours où le pilote entre plus vite
 * (+5 km/h), freine plus tard (+15 m) ou garde plus de frein en tournant, c'est le
 * pilotage, pas le setup. Une mesure n'est retenue qu'avec assez d'échantillons et
 * sur au moins 2 tours.
 */

import type { LiveData } from "@/lib/api";
import type { Phase, Regime, Severity, Symptom } from "@/lib/setupAssistant";
import { playerAtWheel } from "@/lib/engineer/driverSwap";

// ── Seuils ──────────────────────────────────────────────────────────────────
export const ZONE_M = 40;
const V_MIN_KMH = 40;
const G_LAT_MIN = 0.25; // g
const STEER_MIN = 0.03;
const ZONE_SAMPLES_MIN = 20;
/** Échantillons en virage pour une tendance générale (~4 s à 20 Hz). */
const STYLE_SAMPLES_MIN = 80;
const LAPS_MIN = 2;
/** Écart de dérive avant − arrière (°) au-delà duquel la zone est déséquilibrée. */
export const SLIP_DIFF_DEG = 1.0;
const SLIP_DIFF_STRONG_DEG = 2.0;
const COUNTER_STEER_MIN = 0.06;
const COUNTER_SAMPLES_MIN = 3; // ~0,15 s à 20 Hz
export const COUNTER_SHARE = 0.15;
const COUNTER_SHARE_STRONG = 0.3;
const SLOW_KMH = 110;
const FAST_KMH = 170;

/**
 * Patinage : glissement arrière. Proche de l'adhérence maximale d'un pneu (~0,08 à 0,12) : à
 * vérifier sur captures avant de le relever (audit 2026-12-22, M-02, à trancher en jeu).
 */
const SPIN_SLIP = 0.08;
const SPIN_FRAMES = 2;
const SPIN_LONG_FRAMES = 6;
/** Roue sous 65 % de la vitesse du sol : un vrai blocage, pas un pneu qui travaille fort. */
const LOCK_SLIP = -0.35;
const LOCK_FRAMES = 2;
const LOCK_V_MIN_KMH = 60;
/** Pédale au moment du blocage : au-delà, trop d'attaque ; en deçà, blocage au relâchement. */
const LOCK_HARD_BRAKE = 0.6;
/**
 * Freinage instable en ligne droite (à calibrer sur captures) : frein ≥ 0,5, ≥ 100 km/h,
 * volant ≤ 0,03, sans blocage, lacet ≥ 0,10 rad/s tenu 3 trames.
 */
const YAW_BRAKE = 0.5;
const YAW_V_KMH = 100;
const YAW_STEER = 0.03;
const YAW_RAD_S = 0.1;
const YAW_FRAMES = 3;
/**
 * Roue intérieure qui patine (à calibrer) : l'arrière la moins comprimée glisse 0,10 de
 * plus que l'extérieure, l'extérieure sous le seuil de patinage. Problème de différentiel,
 * compté à part du patinage des deux roues.
 */
const INNER_SPIN_GAP = 0.1;
const DRIFT_DEG = 7;
const DRIFT_FRAMES = 3;

const BOTTOM_M = 0.003;
const BOTTOM_FRAMES = 2;
const BOTTOM_ZONE_M = 50;
const KERB_SURFACE = 5;
const KERB_AFTER_S = 1.0;
const BOUNCE_M = 0.003;
const BOUNCES_MIN = 3;
const KERB_TOUCH_M = 0.004;

// Plateforme aéro (ligne droite rapide, sans frein).
const AERO_KMH = 200;
const AERO_BRAKE_MAX = 0.05;
const AERO_CONTACT_M = 0.006;
// Bosses : coups de débattement rapides hors vibreurs.
const BUMP_KMH = 140;
const BUMP_MS = 0.1; // m/s de vitesse de débattement
const BUMP_ZONE_M = 60;
const BUMP_HITS_MIN = 3;
// Histogramme des vitesses d'amortisseur (mm/s).
export const DAMPER_BINS_MM_S = [10, 25, 50, 100, 200];
const DAMPER_KMH = 20;
const DAMPER_GAP_S = 0.1;

const ENTRY_SPEED_KMH = 5;
const LATE_BRAKE_M = 15;
const TRAIL_MARGIN = 0.1;
const BRAKE_ON = 0.1;
const LAPS_KEPT = 12;

/** Une trame utile aux mesures (unités homogènes). */
export interface ChassisSample {
  t: number;
  lap: number;
  dist: number;
  speed: number; // km/h
  steer: number; // [-1,1]
  gLat: number; // g
  bodySlip: number; // °
  brake: number; // [0,1]
  throttle: number; // [0,1]
  slipFront: number | null; // ° (moyenne des deux avant), null si absent
  slipRear: number | null;
  ratio: [number, number, number, number];
  ride: [number, number, number, number] | null;
  defl: [number, number, number, number] | null;
  surface: [number, number, number, number];
  inPits: boolean;
  /** Lacet |rad/s| (valeur absolue du jeu) ; absent des anciennes captures. */
  yawRate?: number;
}

const avg2 = (a: number | undefined, b: number | undefined): number | null =>
  a === undefined || b === undefined ? null : (a + b) / 2;

/** Trame live → échantillon, ou null hors piste / sans télémétrie. */
export function sampleFromLive(d: LiveData, t: number): ChassisSample | null {
  const tel = d.telemetry;
  if (!d.connected || d.paused || !tel || !d.player) return null;
  // Tours d'un coéquipier ou de l'IA : pas les réglages du pilote à juger.
  if (!playerAtWheel(d.standings.find((s) => s.is_player)?.control)) return null;
  const w = tel.wheels;
  const me = d.standings.find((s) => s.is_player);
  const hasRide = w.every((x) => typeof x.ride_height === "number");
  const hasDefl = w.every((x) => typeof x.susp_deflection === "number");
  return {
    t,
    lap: d.player.total_laps,
    dist: tel.lap_dist_est || tel.lap_dist,
    speed: tel.speed_kmh,
    steer: tel.steering,
    gLat: tel.g_lat,
    bodySlip: tel.body_slip ?? 0,
    brake: tel.brake,
    throttle: tel.throttle,
    slipFront: avg2(w[0].slip_angle, w[1].slip_angle),
    slipRear: avg2(w[2].slip_angle, w[3].slip_angle),
    ratio: [w[0].slip_ratio, w[1].slip_ratio, w[2].slip_ratio, w[3].slip_ratio],
    ride: hasRide ? [w[0].ride_height!, w[1].ride_height!, w[2].ride_height!, w[3].ride_height!] : null,
    defl: hasDefl ? [w[0].susp_deflection!, w[1].susp_deflection!, w[2].susp_deflection!, w[3].susp_deflection!] : null,
    surface: [w[0].surface, w[1].surface, w[2].surface, w[3].surface],
    inPits: me?.in_pits ?? false,
    yawRate: tel.yaw_rate,
  };
}

// ── Résultats ─────────────────────────────────────────────────────────────

export type DriverCause = "entrySpeed" | "lateBraking" | "trailBraking";

export interface BalanceZone {
  /** Début de la zone sur le tour (m). */
  dist: number;
  kind: "understeer" | "oversteer";
  phase: Phase;
  regime: Regime;
  severity: Severity;
  /** Dérive avant − arrière, médiane (°). */
  slipDiff: number | null;
  /** Part des échantillons en contre-braquage. */
  counterShare: number;
  speed: number;
  laps: number;
  /** Cause pilotage trouvée (sinon : setup). */
  driver: DriverCause | null;
}

export interface ElectronicsReport {
  laps: number;
  spinsPerLap: number;
  longSpinsPerLap: number;
  lockFrontPerLap: number;
  lockRearPerLap: number;
  /** Blocages par tour pédale ≥ 60 % (le reste : au relâchement). */
  lockHardPerLap: number;
  driftsPerLap: number;
  /** Lacet au freinage en ligne droite, sans blocage (par tour). À calibrer. */
  yawBrakePerLap: number;
  /** Patinage de la seule roue arrière intérieure (par tour). À calibrer. */
  innerSpinsPerLap: number;
}

export interface PlatformZone {
  dist: number;
  axle: "front" | "rear";
  laps: number;
}

/** Assiette en ligne droite rapide (≥ 200 km/h, sans frein), en mm. */
export interface AeroPlatform {
  laps: number;
  frontMinMm: number;
  rearMinMm: number;
  /** Médiane de l'écart arrière − avant (rake). */
  rakeMm: number;
  /** Variation du rake (p90 − p10) : plateforme qui bouge. */
  rakeRangeMm: number;
  /** Tours où une hauteur est passée sous 6 mm. */
  contactLaps: number;
}

/** Zone où l'essieu encaisse des coups rapides hors vibreurs. */
export interface BumpZone {
  dist: number;
  axle: "front" | "rear";
  hits: number;
  laps: number;
}

/** Part du temps (%) par tranche de vitesse d'amortisseur, par essieu. */
export interface DamperHistogram {
  axle: "front" | "rear";
  /** Tranches : < 10, 10–25, 25–50, 50–100, 100–200, ≥ 200 mm/s. */
  pct: number[];
}

export interface KerbReport {
  axle: "front" | "rear";
  passages: number;
  bounce: number;
  touch: number;
}

/** Un symptôme mesuré, prêt pour l'assistant setup. */
export interface MeasuredSymptom {
  symptom: Symptom;
  phase: Phase;
  regime: Regime;
  severity: Severity;
  /** Zone (m) quand le symptôme est localisé. */
  dist: number | null;
  /** Cause pilotage : ne pas toucher au setup pour ça. */
  driver: DriverCause | null;
}

export interface ChassisReport {
  laps: number;
  style: "understeer" | "oversteer" | "neutral" | null;
  zones: BalanceZone[];
  electronics: ElectronicsReport | null;
  bottoming: PlatformZone[];
  kerbs: KerbReport[];
  aero: AeroPlatform | null;
  bumps: BumpZone[];
  dampers: DamperHistogram[];
  symptoms: MeasuredSymptom[];
}

// ── Utilitaires ──────────────────────────────────────────────────────────

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function phaseOf(brake: number, throttle: number): Phase {
  if (brake > 0.1) return "entry";
  if (throttle > 0.5) return "exit";
  return "mid";
}

export function regimeOf(speedKmh: number): Regime {
  if (speedKmh < SLOW_KMH) return "slow";
  if (speedKmh > FAST_KMH) return "fast";
  return "medium";
}

interface BalancePoint {
  lap: number;
  zone: number;
  diff: number | null;
  sign: number; // signe de braquage × g latéral
  counter: boolean;
  phase: Phase;
  speed: number;
}

interface TracePoint {
  dist: number;
  speed: number;
  brake: number;
  steer: number;
}

interface LapCounts {
  spins: number;
  longSpins: number;
  lockFront: number;
  lockRear: number;
  /** Blocages (avant ou arrière) survenus pédale enfoncée à fond ou presque. */
  lockHard: number;
  drifts: number;
  yawBrake: number;
  innerSpins: number;
}

interface KerbPassage {
  axle: 0 | 1;
  lap: number;
  dist: number;
  until: number;
  last: number | null;
  dir: number;
  ext: number;
  bounces: number;
  touch: boolean;
}

/** Enregistreur : nourri trame par trame, il rend un bilan à la demande. */
export class ChassisRecorder {
  private points: BalancePoint[] = [];
  private traces = new Map<number, TracePoint[]>();
  private counts = new Map<number, LapCounts>();
  private lap = -1;
  private spin = 0;
  private innerSpin = 0;
  private yawRun = 0;
  private lockF = 0;
  private lockR = 0;
  private drift = 0;
  private counterRun = 0;
  private bottomF = 0;
  private bottomR = 0;
  private bottoms: { lap: number; zone: number; axle: 0 | 1 }[] = [];
  private onKerb: [boolean, boolean] = [false, false];
  private passages: KerbPassage[] = [];
  private open: (KerbPassage | null)[] = [null, null];
  private signSum = 0;
  private aeroLaps = new Map<number, { f: number; r: number; contact: boolean }>();
  private rakes: number[] = [];
  private prevDefl: { t: number; defl: [number, number, number, number] } | null = null;
  private bumpHits: { lap: number; zone: number; axle: 0 | 1 }[] = [];
  private bumpLast: [number, number] = [-1, -1];
  private damperBins: number[][] = [new Array(6).fill(0), new Array(6).fill(0)];

  reset(): void {
    this.points = [];
    this.traces.clear();
    this.counts.clear();
    this.lap = -1;
    this.spin = this.lockF = this.lockR = this.drift = this.counterRun = this.innerSpin = this.yawRun = 0;
    this.bottomF = this.bottomR = 0;
    this.bottoms = [];
    this.onKerb = [false, false];
    this.passages = [];
    this.open = [null, null];
    this.signSum = 0;
    this.aeroLaps.clear();
    this.rakes = [];
    this.prevDefl = null;
    this.bumpHits = [];
    this.bumpLast = [-1, -1];
    this.damperBins = [new Array(6).fill(0), new Array(6).fill(0)];
  }

  /** Tours terminés comptés (le tour en cours exclu). */
  get lapsDone(): number {
    return [...this.counts.keys()].filter((l) => l !== this.lap).length;
  }

  feed(s: ChassisSample): void {
    if (s.inPits) {
      this.spin = this.lockF = this.lockR = this.drift = this.counterRun = this.innerSpin = this.yawRun = 0;
      return;
    }
    if (s.lap !== this.lap) {
      this.lap = s.lap;
      if (!this.counts.has(s.lap)) this.counts.set(s.lap, { spins: 0, longSpins: 0, lockFront: 0, lockRear: 0, lockHard: 0, drifts: 0, yawBrake: 0, innerSpins: 0 });
      this.dropOldLaps();
    }
    this.trace(s);
    this.balance(s);
    this.electronics(s);
    this.platform(s);
    this.kerbs(s);
    this.aero(s);
    this.suspension(s);
  }

  private aero(s: ChassisSample): void {
    if (!s.ride || s.ride.every((h) => h === 0) || s.speed < AERO_KMH || s.brake > AERO_BRAKE_MAX) return;
    const f = Math.min(s.ride[0], s.ride[1]);
    const r = Math.min(s.ride[2], s.ride[3]);
    const cur = this.aeroLaps.get(s.lap) ?? { f: Infinity, r: Infinity, contact: false };
    cur.f = Math.min(cur.f, f);
    cur.r = Math.min(cur.r, r);
    if (Math.min(f, r) < AERO_CONTACT_M) cur.contact = true;
    this.aeroLaps.set(s.lap, cur);
    this.rakes.push((s.ride[2] + s.ride[3]) / 2 - (s.ride[0] + s.ride[1]) / 2);
    if (this.rakes.length > 4000) this.rakes.shift();
  }

  /** Vitesse de débattement : histogramme d'amortisseurs et coups sur les bosses. */
  private suspension(s: ChassisSample): void {
    if (!s.defl) {
      this.prevDefl = null;
      return;
    }
    const prev = this.prevDefl;
    this.prevDefl = { t: s.t, defl: s.defl };
    if (!prev || s.speed < DAMPER_KMH) return;
    const dt = s.t - prev.t;
    if (dt <= 0 || dt > DAMPER_GAP_S * 3) return;
    for (const axle of [0, 1] as const) {
      const i = axle * 2;
      const v = Math.max(Math.abs(s.defl[i] - prev.defl[i]), Math.abs(s.defl[i + 1] - prev.defl[i + 1])) / dt; // m/s
      const mm = v * 1000;
      let bin = DAMPER_BINS_MM_S.findIndex((b) => mm < b);
      if (bin < 0) bin = DAMPER_BINS_MM_S.length;
      this.damperBins[axle][bin] += 1;
      const kerb = s.surface[i] === KERB_SURFACE || s.surface[i + 1] === KERB_SURFACE || this.onKerb[axle];
      if (s.speed >= BUMP_KMH && !kerb && v >= BUMP_MS) {
        const zone = Math.floor(s.dist / BUMP_ZONE_M);
        // Un seul coup par zone et par passage.
        if (this.bumpLast[axle] !== s.lap * 1000 + zone) {
          this.bumpLast[axle] = s.lap * 1000 + zone;
          this.bumpHits.push({ lap: s.lap, zone, axle });
          if (this.bumpHits.length > 2000) this.bumpHits.shift();
        }
      }
    }
  }

  private dropOldLaps(): void {
    const laps = [...this.traces.keys()].sort((a, b) => a - b);
    while (laps.length > LAPS_KEPT) {
      const old = laps.shift()!;
      this.traces.delete(old);
      this.points = this.points.filter((p) => p.lap !== old);
      this.bottoms = this.bottoms.filter((b) => b.lap !== old);
      this.passages = this.passages.filter((p) => p.lap !== old);
      this.counts.delete(old);
      // Garde au sol et talonnages des tours oubliés : plus lus comme actuels.
      this.aeroLaps.delete(old);
      this.bumpHits = this.bumpHits.filter((b) => b.lap !== old);
    }
  }

  private trace(s: ChassisSample): void {
    let tr = this.traces.get(s.lap);
    if (!tr) this.traces.set(s.lap, (tr = []));
    tr.push({ dist: s.dist, speed: s.speed, brake: s.brake, steer: s.steer });
  }

  private balance(s: ChassisSample): void {
    if (s.speed < V_MIN_KMH || Math.abs(s.steer) < STEER_MIN || Math.abs(s.gLat) < G_LAT_MIN) {
      this.counterRun = 0;
      return;
    }
    const sign = Math.sign(s.steer * s.gLat);
    this.points.push({
      lap: s.lap,
      zone: Math.floor(s.dist / ZONE_M),
      diff: s.slipFront !== null && s.slipRear !== null && (s.slipFront > 0 || s.slipRear > 0) ? s.slipFront - s.slipRear : null,
      sign,
      counter: false,
      phase: phaseOf(s.brake, s.throttle),
      speed: s.speed,
    });
    // Contre-braquage tenu : marqué a posteriori quand la série est assez longue.
    // Le signe « normal » (convention du jeu) est celui de la majorité des points.
    const normal = this.normalSign();
    if (normal !== 0 && sign === -normal && Math.abs(s.steer) >= COUNTER_STEER_MIN) {
      this.counterRun += 1;
      if (this.counterRun >= COUNTER_SAMPLES_MIN) {
        const n = this.points.length;
        for (let k = Math.max(0, n - this.counterRun); k < n; k++) this.points[k].counter = true;
      }
    } else {
      this.counterRun = 0;
    }
  }

  private normalSign(): number {
    const last = this.points[this.points.length - 1];
    if (last) this.signSum += last.sign;
    return Math.sign(this.signSum);
  }

  private electronics(s: ChassisSample): void {
    const c = this.counts.get(s.lap)!;
    const traction = s.throttle >= 0.5 && s.brake < 0.05 && s.speed >= V_MIN_KMH && s.speed <= 220;
    const rear = (s.ratio[2] + s.ratio[3]) / 2;
    // Roue intérieure = l'arrière la moins comprimée (débattement, sinon hauteur la plus haute).
    let inner = -1;
    if (s.defl && s.defl[2] !== s.defl[3]) inner = s.defl[2] < s.defl[3] ? 2 : 3;
    else if (s.ride && s.ride[2] !== s.ride[3]) inner = s.ride[2] > s.ride[3] ? 2 : 3;
    const outer = inner === 2 ? 3 : 2;
    // Filtres (comme la mesure de référence) : en appui (|g lat| ≥ 0,4) et gaz ≥ 0,8.
    const innerOnly =
      traction && s.throttle >= 0.8 && Math.abs(s.gLat) >= 0.4 && inner >= 0 && s.ratio[inner] - s.ratio[outer] >= INNER_SPIN_GAP && s.ratio[outer] < SPIN_SLIP;
    if (innerOnly) {
      this.innerSpin += 1;
      if (this.innerSpin === SPIN_FRAMES) c.innerSpins += 1;
    } else this.innerSpin = 0;
    if (traction && rear >= SPIN_SLIP && !innerOnly) {
      this.spin += 1;
      if (this.spin === SPIN_FRAMES) c.spins += 1;
      if (this.spin === SPIN_LONG_FRAMES) c.longSpins += 1;
    } else this.spin = 0;

    const braking = s.brake >= BRAKE_ON && s.speed >= LOCK_V_MIN_KMH;
    if (braking && Math.min(s.ratio[0], s.ratio[1]) <= LOCK_SLIP) {
      this.lockF += 1;
      if (this.lockF === LOCK_FRAMES) {
        c.lockFront += 1;
        if (s.brake >= LOCK_HARD_BRAKE) c.lockHard += 1;
      }
    } else this.lockF = 0;
    if (braking && Math.min(s.ratio[2], s.ratio[3]) <= LOCK_SLIP) {
      this.lockR += 1;
      if (this.lockR === LOCK_FRAMES) {
        c.lockRear += 1;
        if (s.brake >= LOCK_HARD_BRAKE) c.lockHard += 1;
      }
    } else this.lockR = 0;

    const straightBrake =
      s.brake >= YAW_BRAKE && s.speed >= YAW_V_KMH && Math.abs(s.steer) <= YAW_STEER && this.lockF === 0 && this.lockR === 0;
    // Lacet dû à la trajectoire (courbe rapide prise volant presque droit) retiré :
    // |lacet| − |a_lat| / v. Sans ça, freiner dans une courbe de 700 m à 250 km/h
    // comptait 0,10 rad/s à chaque tour.
    const pathYaw = s.speed > 1 ? (Math.abs(s.gLat) * 9.81) / (s.speed / 3.6) : 0;
    if (straightBrake && (s.yawRate ?? 0) - pathYaw >= YAW_RAD_S) {
      this.yawRun += 1;
      if (this.yawRun === YAW_FRAMES) c.yawBrake += 1;
    } else this.yawRun = 0;

    if (traction && s.bodySlip >= DRIFT_DEG) {
      this.drift += 1;
      if (this.drift === DRIFT_FRAMES) c.drifts += 1;
    } else this.drift = 0;
  }

  private platform(s: ChassisSample): void {
    if (!s.ride || s.speed < V_MIN_KMH) {
      this.bottomF = this.bottomR = 0;
      return;
    }
    // Hauteur nulle sur les 4 roues : donnée absente (voiture ou capture), pas un talonnage.
    if (s.ride.every((h) => h === 0)) return;
    const zone = Math.floor(s.dist / BOTTOM_ZONE_M);
    // Talonnage = les DEUX roues de l'essieu en butée, hors vibreur. Une seule roue basse
    // ou un vibreur tapé à chaque tour donnaient un faux « monte la caisse ».
    const kerb = (axle: 0 | 1) =>
      s.surface?.[axle * 2] === KERB_SURFACE || s.surface?.[axle * 2 + 1] === KERB_SURFACE || this.onKerb[axle];
    if (Math.max(s.ride[0], s.ride[1]) <= BOTTOM_M && !kerb(0)) {
      this.bottomF += 1;
      if (this.bottomF === BOTTOM_FRAMES) this.bottoms.push({ lap: s.lap, zone, axle: 0 });
    } else this.bottomF = 0;
    if (Math.max(s.ride[2], s.ride[3]) <= BOTTOM_M && !kerb(1)) {
      this.bottomR += 1;
      if (this.bottomR === BOTTOM_FRAMES) this.bottoms.push({ lap: s.lap, zone, axle: 1 });
    } else this.bottomR = 0;
  }

  private kerbs(s: ChassisSample): void {
    if (!s.defl || s.speed < V_MIN_KMH) return;
    for (const axle of [0, 1] as const) {
      const i = axle * 2;
      const on = s.surface[i] === KERB_SURFACE || s.surface[i + 1] === KERB_SURFACE;
      const defl = (s.defl[i] + s.defl[i + 1]) / 2;
      const p = this.open[axle];
      if (on) {
        this.onKerb[axle] = true;
        if (s.ride && Math.min(s.ride[i], s.ride[i + 1]) > 0 && Math.min(s.ride[i], s.ride[i + 1]) <= KERB_TOUCH_M && p) p.touch = true;
        if (!p) this.open[axle] = { axle, lap: s.lap, dist: s.dist, until: 0, last: defl, dir: 0, ext: defl, bounces: 0, touch: false };
        continue;
      }
      if (this.onKerb[axle] && p) {
        this.onKerb[axle] = false;
        p.until = s.t + KERB_AFTER_S;
      }
      if (!p || !p.until) continue;
      // Rebonds : changements de sens d'au moins BOUNCE_M du débattement.
      if (p.dir === 0) {
        if (defl - p.ext >= BOUNCE_M) [p.dir, p.ext] = [1, defl];
        else if (p.ext - defl >= BOUNCE_M) [p.dir, p.ext] = [-1, defl];
      } else if (p.dir > 0) {
        if (defl > p.ext) p.ext = defl;
        else if (p.ext - defl >= BOUNCE_M) [p.bounces, p.dir, p.ext] = [p.bounces + 1, -1, defl];
      } else {
        if (defl < p.ext) p.ext = defl;
        else if (defl - p.ext >= BOUNCE_M) [p.bounces, p.dir, p.ext] = [p.bounces + 1, 1, defl];
      }
      if (s.t >= p.until) {
        this.passages.push(p);
        this.open[axle] = null;
      }
    }
  }

  // ── Bilan ──────────────────────────────────────────────────────────────

  report(): ChassisReport {
    const doneLaps = new Set([...this.counts.keys()].filter((l) => l !== this.lap));
    const zones = this.balanceZones();
    const electronics = this.electronicsReport(doneLaps);
    const bottoming = this.bottomingZones();
    const kerbs = this.kerbReport();
    const aero = this.aeroReport();
    const bumps = this.bumpReport();
    const dampers = this.damperReport();
    const und = zones.filter((z) => z.kind === "understeer" && !z.driver).length;
    const ove = zones.filter((z) => z.kind === "oversteer" && !z.driver).length;
    const enough = this.points.length >= STYLE_SAMPLES_MIN && new Set(this.points.map((p) => p.lap)).size >= LAPS_MIN;
    const style = !enough ? null : und > ove ? "understeer" : ove > und ? "oversteer" : "neutral";
    return {
      laps: doneLaps.size,
      style,
      zones,
      electronics,
      bottoming,
      kerbs,
      aero,
      bumps,
      dampers,
      symptoms: symptomsOf(zones, electronics, bottoming, kerbs, aero),
    };
  }

  private aeroReport(): AeroPlatform | null {
    const laps = [...this.aeroLaps.entries()].filter(([l]) => l !== this.lap).map(([, v]) => v);
    if (laps.length < LAPS_MIN || this.rakes.length < 20) return null;
    const sorted = [...this.rakes].sort((a, b) => a - b);
    const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
    const mm = (x: number) => Math.round(x * 1000 * 10) / 10;
    return {
      laps: laps.length,
      frontMinMm: mm(Math.min(...laps.map((l) => l.f))),
      rearMinMm: mm(Math.min(...laps.map((l) => l.r))),
      rakeMm: mm(median(this.rakes)),
      rakeRangeMm: mm(q(0.9) - q(0.1)),
      contactLaps: laps.filter((l) => l.contact).length,
    };
  }

  private bumpReport(): BumpZone[] {
    const m = new Map<string, { hits: number; laps: Set<number> }>();
    for (const h of this.bumpHits) {
      if (h.lap === this.lap) continue;
      const k = `${h.axle}:${h.zone}`;
      const e = m.get(k) ?? { hits: 0, laps: new Set<number>() };
      e.hits += 1;
      e.laps.add(h.lap);
      m.set(k, e);
    }
    const out: BumpZone[] = [];
    for (const [k, e] of m) {
      if (e.hits < BUMP_HITS_MIN || e.laps.size < LAPS_MIN) continue;
      const [axle, zone] = k.split(":").map(Number);
      out.push({ dist: zone * BUMP_ZONE_M, axle: axle === 0 ? "front" : "rear", hits: e.hits, laps: e.laps.size });
    }
    return out.sort((a, b) => b.hits - a.hits).slice(0, 6);
  }

  private damperReport(): DamperHistogram[] {
    return ([0, 1] as const)
      .map((axle) => {
        const c = this.damperBins[axle];
        const tot = c.reduce((a, b) => a + b, 0);
        return tot < 200 ? null : { axle: axle === 0 ? ("front" as const) : ("rear" as const), pct: c.map((x) => Math.round((x / tot) * 1000) / 10) };
      })
      .filter((x): x is DamperHistogram => x != null);
  }

  private balanceZones(): BalanceZone[] {
    const byZone = new Map<number, BalancePoint[]>();
    for (const p of this.points) {
      let a = byZone.get(p.zone);
      if (!a) byZone.set(p.zone, (a = []));
      a.push(p);
    }
    const out: BalanceZone[] = [];
    for (const [zone, pts] of byZone) {
      const laps = new Set(pts.map((p) => p.lap));
      if (pts.length < ZONE_SAMPLES_MIN || laps.size < LAPS_MIN) continue;
      const diffs = pts.map((p) => p.diff).filter((d): d is number => d !== null);
      const diff = diffs.length >= ZONE_SAMPLES_MIN ? median(diffs) : null;
      const counterShare = pts.filter((p) => p.counter).length / pts.length;
      let kind: BalanceZone["kind"] | null = null;
      if (counterShare >= COUNTER_SHARE || (diff !== null && diff <= -SLIP_DIFF_DEG)) kind = "oversteer";
      else if (diff !== null && diff >= SLIP_DIFF_DEG) kind = "understeer";
      if (!kind) continue;
      const phases = new Map<Phase, number>();
      for (const p of pts) phases.set(p.phase, (phases.get(p.phase) ?? 0) + 1);
      const phase = [...phases.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const speed = median(pts.map((p) => p.speed));
      const strong =
        (diff !== null && Math.abs(diff) >= SLIP_DIFF_STRONG_DEG) || counterShare >= COUNTER_SHARE_STRONG;
      const dist = zone * ZONE_M;
      out.push({
        dist,
        kind,
        phase,
        regime: regimeOf(speed),
        severity: strong ? "strong" : "light",
        slipDiff: diff === null ? null : Math.round(diff * 10) / 10,
        counterShare: Math.round(counterShare * 100) / 100,
        speed: Math.round(speed),
        laps: laps.size,
        driver: this.driverCause(zone, kind, pts),
      });
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  /** Tour par tour : la zone est-elle en défaut ce tour-là ? */
  private lapsWithFault(pts: BalancePoint[], kind: BalanceZone["kind"]): { bad: Set<number>; good: Set<number> } {
    const byLap = new Map<number, BalancePoint[]>();
    for (const p of pts) {
      let a = byLap.get(p.lap);
      if (!a) byLap.set(p.lap, (a = []));
      a.push(p);
    }
    const bad = new Set<number>();
    const good = new Set<number>();
    for (const [lap, a] of byLap) {
      const diffs = a.map((p) => p.diff).filter((d): d is number => d !== null);
      const d = diffs.length ? median(diffs) : 0;
      const counter = a.filter((p) => p.counter).length / a.length;
      const faulty =
        kind === "understeer" ? d >= SLIP_DIFF_DEG : counter >= COUNTER_SHARE || d <= -SLIP_DIFF_DEG;
      (faulty ? bad : good).add(lap);
    }
    return { bad, good };
  }

  /** Geste du pilote à l'approche de la zone, sur un tour donné. */
  private gesture(lap: number, d0: number): { entry: number; brakeAt: number | null; trail: number } | null {
    const tr = this.traces.get(lap);
    if (!tr || tr.length < 10) return null;
    const before = tr.filter((p) => p.dist >= d0 - 300 && p.dist <= d0 + ZONE_M);
    if (!before.length) return null;
    let brakeAt: number | null = null;
    for (let k = 1; k < before.length; k++) {
      if (before[k].brake >= BRAKE_ON && before[k - 1].brake < BRAKE_ON) {
        brakeAt = before[k].dist;
        break;
      }
    }
    const at = brakeAt ?? d0;
    const entryPt = before.reduce((best, p) => (Math.abs(p.dist - at) < Math.abs(best.dist - at) ? p : best), before[0]);
    const inZone = tr.filter((p) => p.dist >= d0 && p.dist < d0 + ZONE_M);
    const trail = inZone.length ? inZone.reduce((s, p) => s + p.brake * Math.min(1, Math.abs(p.steer) * 4), 0) / inZone.length : 0;
    return { entry: entryPt.speed, brakeAt, trail };
  }

  /**
   * « Pilote ou setup ? » : compare les tours où la zone est en défaut aux tours où
   * elle ne l'est pas. Sans tour propre, le défaut est constant : c'est le setup.
   */
  private driverCause(zone: number, kind: BalanceZone["kind"], pts: BalancePoint[]): DriverCause | null {
    const { bad, good } = this.lapsWithFault(pts, kind);
    if (!bad.size || !good.size) return null;
    const d0 = zone * ZONE_M;
    const g = (laps: Set<number>) =>
      [...laps].map((l) => this.gesture(l, d0)).filter((x): x is NonNullable<typeof x> => x !== null);
    const gb = g(bad);
    const gg = g(good);
    if (!gb.length || !gg.length) return null;
    const entry = median(gb.map((x) => x.entry)) - median(gg.map((x) => x.entry));
    const bA = gb.map((x) => x.brakeAt).filter((x): x is number => x !== null);
    const bG = gg.map((x) => x.brakeAt).filter((x): x is number => x !== null);
    const late = bA.length && bG.length ? median(bA) - median(bG) : 0;
    const trail = median(gb.map((x) => x.trail)) - median(gg.map((x) => x.trail));
    const tests: [DriverCause, boolean][] = [
      ["entrySpeed", entry >= ENTRY_SPEED_KMH],
      ["lateBraking", late >= LATE_BRAKE_M],
      ["trailBraking", trail >= TRAIL_MARGIN],
    ];
    // Survirage : le frein gardé en tournant d'abord ; sous-virage : la vitesse d'entrée.
    const order: DriverCause[] =
      kind === "oversteer" ? ["trailBraking", "lateBraking", "entrySpeed"] : ["entrySpeed", "lateBraking", "trailBraking"];
    for (const c of order) if (tests.find(([k]) => k === c)?.[1]) return c;
    return null;
  }

  private electronicsReport(done: Set<number>): ElectronicsReport | null {
    if (!done.size) return null;
    const per = (k: keyof LapCounts) =>
      Math.round(([...done].reduce((s, l) => s + (this.counts.get(l)?.[k] ?? 0), 0) / done.size) * 10) / 10;
    return {
      laps: done.size,
      spinsPerLap: per("spins"),
      longSpinsPerLap: per("longSpins"),
      lockFrontPerLap: per("lockFront"),
      lockRearPerLap: per("lockRear"),
      lockHardPerLap: per("lockHard"),
      driftsPerLap: per("drifts"),
      yawBrakePerLap: per("yawBrake"),
      innerSpinsPerLap: per("innerSpins"),
    };
  }

  private bottomingZones(): PlatformZone[] {
    const m = new Map<string, Set<number>>();
    for (const b of this.bottoms) {
      const k = `${b.axle}:${b.zone}`;
      let s = m.get(k);
      if (!s) m.set(k, (s = new Set()));
      s.add(b.lap);
    }
    const out: PlatformZone[] = [];
    for (const [k, laps] of m) {
      if (laps.size < LAPS_MIN) continue;
      const [axle, zone] = k.split(":").map(Number);
      out.push({ dist: zone * BOTTOM_ZONE_M, axle: axle === 0 ? "front" : "rear", laps: laps.size });
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  private kerbReport(): KerbReport[] {
    const out: KerbReport[] = [];
    for (const axle of [0, 1] as const) {
      const ps = this.passages.filter((p) => p.axle === axle);
      if (ps.length < 2 || new Set(ps.map((p) => p.lap)).size < LAPS_MIN) continue;
      out.push({
        axle: axle === 0 ? "front" : "rear",
        passages: ps.length,
        bounce: ps.filter((p) => p.bounces >= BOUNCES_MIN).length,
        touch: ps.filter((p) => p.touch).length,
      });
    }
    return out;
  }
}

/** Bilan → symptômes de l'assistant setup (sans les défauts dus au pilotage). */
export function symptomsOf(
  zones: BalanceZone[],
  el: ElectronicsReport | null,
  bottoming: PlatformZone[],
  kerbs: KerbReport[],
  aero: AeroPlatform | null = null,
): MeasuredSymptom[] {
  const out: MeasuredSymptom[] = [];
  // Le défaut d'équilibre le plus marqué par (sens, phase, type de virage).
  const seen = new Set<string>();
  const ranked = [...zones].sort(
    (a, b) => Math.abs(b.slipDiff ?? 0) + b.counterShare * 10 - (Math.abs(a.slipDiff ?? 0) + a.counterShare * 10),
  );
  for (const z of ranked) {
    const k = `${z.kind}:${z.phase}:${z.regime}:${z.driver ?? ""}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ symptom: z.kind, phase: z.phase, regime: z.regime, severity: z.severity, dist: z.dist, driver: z.driver });
  }
  if (el) {
    // Blocages, ou arrière qui se dérobe au freinage en ligne droite sans bloquer.
    // L'essieu décide du remède : l'avant seul demande l'inverse de l'arrière (cf. `biasAdvice`).
    const front = el.lockFrontPerLap;
    const rear = el.lockRearPerLap + (el.yawBrakePerLap ?? 0);
    const locks = front + rear;
    const symptom: Symptom = rear >= front ? "brakeInstability" : front >= 2 * rear ? "frontLocking" : "wheelLocking";
    if (locks >= 1)
      out.push({ symptom, phase: "entry", regime: "slow", severity: locks >= 3 ? "strong" : "light", dist: null, driver: null });
    // La roue intérieure seule (`innerSpinsPerLap`) n'est PAS un survirage : mesurée,
    // gardée à part tant que les seuils ne sont pas calibrés (pas de conseil d'antipatinage).
    if (el.spinsPerLap >= 1 && !out.some((s) => s.symptom === "oversteer" && s.phase === "exit"))
      out.push({ symptom: "oversteer", phase: "exit", regime: "slow", severity: el.longSpinsPerLap >= 1 ? "strong" : "light", dist: null, driver: null });
  }
  if (bottoming.length)
    out.push({ symptom: "bottoming", phase: "mid", regime: "fast", severity: bottoming.length >= 3 ? "strong" : "light", dist: bottoming[0].dist, driver: null });
  else if (aero && aero.contactLaps >= LAPS_MIN)
    // Sous 6 mm en ligne droite rapide, tour après tour : la plateforme frôle le sol.
    out.push({ symptom: "bottoming", phase: "mid", regime: "fast", severity: "light", dist: null, driver: null });
  const kerbBad = kerbs.filter((k) => (k.bounce + k.touch) * 2 >= k.passages);
  if (kerbBad.length)
    out.push({ symptom: "kerbs", phase: "mid", regime: "slow", severity: kerbBad.length > 1 ? "strong" : "light", dist: null, driver: null });
  return out;
}
