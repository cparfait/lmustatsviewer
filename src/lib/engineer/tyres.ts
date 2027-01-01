/**
 * Pneus côté stratégie (module pur) :
 *  - usure par roue et par tour (tours bouclés, réinitialisée quand la gomme
 *    remonte de 10 points = pneus changés) ;
 *  - combien de pneus changer au prochain arrêt : on projette chaque roue sur
 *    le relais suivant ; une roue qui passerait sous le seuil de falaise est à
 *    changer, la plus usée d'abord. Aucune si le reste de la course tient ;
 *  - pneus pluie ou slicks : humidité de la trajectoire et sa tendance, avec
 *    hystérésis (on ne bascule pas sur un frémissement) ;
 *  - coût de chauffe mesuré : après chaque arrêt de n'importe quelle voiture,
 *    on compare la fin de son tour de sortie (S2 + S3) et le tour suivant à
 *    ses meilleurs temps. Médiane par classe : c'est le temps que coûtent des
 *    pneus froids au-delà de la perte au stand.
 */

import type { LiveData, LiveWheel } from "@/lib/api";

/**
 * Seuil de falaise (gomme medium) : sous ce % de gomme, le rythme s'effondre. Un seul seuil
 * pour les alertes, la stratégie et la courbe de perte (`WEAR_LOSS_CLIFF_PCT`) ; avant, 25 %
 * d'un côté et 20 % de l'autre (audit I-12, D-105). Le jeu ne publie pas sa courbe (fichiers
 * de pneus chiffrés) ; 20 / 22 / 18 % est la valeur des outils de télémétrie pour LMU.
 */
export const CLIFF_PCT = 20;

/**
 * Falaise selon la gomme : la tendre décroche plus tôt, la dure plus tard (± 2 points
 * autour de la medium). Gomme inconnue ou pluie : la valeur de base.
 */
export function cliffFor(compound: string | null | undefined): number {
  const c = compound ?? "";
  if (/soft|tendre|blando|weich|morbid|macio/i.test(c)) return CLIFF_PCT + 2;
  if (/hard|dur|duro|hart/i.test(c)) return CLIFF_PCT - 2;
  return CLIFF_PCT;
}
/** Remontée de gomme qui signe un changement de pneu (points de %). */
const FRESH_JUMP_PCT = 10;
/** Tours d'usure gardés pour la pente. */
const WEAR_WINDOW = 6;
/**
 * Chute brutale d'usure en un tour (choc, plat, sortie dans le gravier) : on la retire de
 * la pente, sinon elle gonflait l'usure par tour pendant tout le relais (6 tours). Chute
 * jugée anormale au-delà de 3 × l'usure habituelle (et d'au moins 1,5 point de plus), ou
 * de 5 points en un tour quand l'usure habituelle n'est pas encore connue.
 */
const JUMP_FACTOR = 3;
const JUMP_MARGIN_PCT = 1.5;
const JUMP_ABS_PCT = 5;

/** Ordre des roues dans `telemetry.wheels` : AVG, AVD, ARG, ARD. */
export const WHEELS = ["fl", "fr", "rl", "rr"] as const;
export type WheelId = (typeof WHEELS)[number];

/**
 * Poids de l'a priori face à la mesure : après n tours mesurés **dans le relais**, la mesure
 * pèse n / (n + `PRIOR_WEIGHT_LAPS`) jusqu'à 4 tours (moitié-moitié), puis n² / (n² + 4²) :
 * presque seule après 10 tours.
 */
export const PRIOR_WEIGHT_LAPS = 4;

/** Fusion a priori / mesure (% / tour). */
export function fuseWear(prior: number | null, measured: number | null, laps: number): number | null {
  if (measured == null) return prior;
  if (prior == null) return measured;
  const k = laps > PRIOR_WEIGHT_LAPS ? 2 : 1;
  const w = laps ** k / (laps ** k + PRIOR_WEIGHT_LAPS ** k);
  return (1 - w) * prior + w * measured;
}

// ── Usure attendue avant toute mesure ────────────────────────────────────────

/** Usure de base (% / tour) par classe, pneu medium au sec sur un circuit moyen. */
const WEAR_BASE: [RegExp, number][] = [
  [/hyper|lmh|lmdh/i, 2.1],
  [/p2/i, 1.2],
  [/p3/i, 0.95],
  [/gt/i, 1.4],
];
const WEAR_BASE_DEFAULT = 1.5;
/** Gomme : la tendre s'use plus vite, la dure moins. */
const WEAR_COMPOUND: [RegExp, number][] = [
  [/soft|tendre|blando|weich|morbid|macio/i, 1.4],
  [/hard|dur|duro|hart/i, 0.72],
];
/** Pluie : moins d'énergie dans le pneu. */
const WEAR_WET = 0.7;
/** Sévérité du circuit (1 = moyen). */
const WEAR_TRACK: [RegExp, number][] = [
  [/ricard/i, 0.7],
  [/monza/i, 0.81],
  [/imola/i, 0.89],
  [/bahrain|sakhir/i, 0.94],
  [/fuji/i, 0.95],
  [/interlagos|carlos pace/i, 0.99],
  [/lusail|losail|qatar/i, 1.02],
  [/portim|algarve/i, 1.08],
  [/spa/i, 1.33],
  [/silverstone/i, 1.5],
  [/barcelon|catalun/i, 1.56],
  [/sarthe|le mans/i, 1.59],
  // ESTIMATIONS, non mesurées (longueur du tour et type de tracé, audit 2026-12-22, M-04) :
  // à remplacer par des relevés. Sans elles, ces circuits valaient tous 1.
  [/sebring/i, 1.25],
  [/americas|cota|austin/i, 1.2],
  [/watkins|glen/i, 1.15],
  [/road atlanta/i, 0.9],
  [/daytona/i, 0.9],
  [/laguna|seca/i, 0.8],
  [/long beach/i, 0.65],
];

const pick = (table: [RegExp, number][], s: string, dflt: number) => table.find(([re]) => re.test(s))?.[1] ?? dflt;

/**
 * Usure attendue (% / tour) quand rien n'a encore été mesuré, ni aux essais ni en piste :
 * classe × gomme × pluie × circuit. Une estimation de départ, que la mesure remplace vite.
 */
export function defaultWearPrior(cls: string, compound: string, track: string, wet: boolean): number {
  const base = pick(WEAR_BASE, cls ?? "", WEAR_BASE_DEFAULT);
  const comp = wet || isWetCompound(compound) ? 1 : pick(WEAR_COMPOUND, compound ?? "", 1);
  const v = base * comp * (wet ? WEAR_WET : 1) * pick(WEAR_TRACK, track ?? "", 1);
  return Math.round(v * 1000) / 1000;
}

export class TyreWearTracker {
  private samples: number[][] = [[], [], [], []];
  /** Tours mesurés dans le relais, par roue (la pente, elle, ne garde que les derniers). */
  private lapsSeen = [0, 0, 0, 0];
  /** Usure attendue (% / tour) avant mesure : celle relevée aux essais sur ce combo. */
  private prior: number | null = null;
  /** Multiplicateur d'usure de la séance (x1 = normal) : l'a priori est rangé en x1. */
  private mult = 1;
  /** À défaut d'essais : usure relevée par la communauté sur cette voiture et cette gomme (D-93). */
  private community: number | null = null;
  /** À défaut de tout : estimation par classe, gomme et circuit. */
  private fallback: number | null = null;

  reset(): void {
    this.samples = [[], [], [], []];
    this.lapsSeen = [0, 0, 0, 0];
  }

  /** Usure a priori (pneu le plus sollicité du combo), null pour l'oublier. */
  /**
   * Multiplicateur d'usure de la séance. Nos estimations par défaut et l'usure reprise
   * des essais sont en x1 : à x3, elles sous-estimaient l'usure, et la mesure ne
   * corrigeait qu'en partie (l'a priori garde au moins 40 % du poids).
   */
  setMultiplier(m: number | null | undefined): void {
    this.mult = m != null && m > 0 && m <= 10 ? m : 1;
  }

  /** A priori (essais, sinon estimation) ramené au multiplicateur de la séance. */
  private scaledPrior(): number | null {
    const p = this.prior ?? this.community ?? this.fallback;
    return p != null ? p * this.mult : null;
  }

  /** D'où vient l'usure tant que rien n'est mesuré ; null si mesurée, ou simple estimation. */
  expectedSource(): "practice" | "community" | null {
    if (this.measuredPerLap().some((x) => x != null)) return null;
    return this.prior != null ? "practice" : this.community != null ? "community" : null;
  }

  setPrior(perLap: number | null): void {
    this.prior = perLap != null && perLap > 0 && perLap < 20 ? perLap : null;
  }

  /** Usure de la communauté (x1), utilisée sans usure d'essais, avant l'estimation de repli. */
  setCommunity(perLap: number | null): void {
    this.community = perLap != null && perLap > 0 && perLap < 20 ? perLap : null;
  }

  /** Estimation de repli (classe × gomme × circuit), utilisée sans usure d'essais. */
  setFallback(perLap: number | null): void {
    this.fallback = perLap != null && perLap > 0 && perLap < 20 ? perLap : null;
  }

  /** Tour bouclé : gomme restante (%) des 4 roues. */
  push(wear: number[]): void {
    wear.forEach((w, i) => {
      if (!(w >= 0 && w <= 100)) return;
      const s = this.samples[i];
      const last = s[s.length - 1];
      if (last != null && w > last + FRESH_JUMP_PCT) {
        s.length = 0; // pneu changé
        this.lapsSeen[i] = 0;
      } else if (last != null) {
        this.lapsSeen[i]++;
        const drop = last - w;
        const typical = this.typicalDrop(i);
        const limit = typical != null ? Math.max(JUMP_FACTOR * typical, typical + JUMP_MARGIN_PCT) : JUMP_ABS_PCT;
        if (drop > limit) {
          // Le niveau de gomme reste le vrai (on le garde), mais la pente ignore le saut :
          // les points précédents descendent de l'excès.
          const excess = drop - (typical ?? 0);
          for (let k = 0; k < s.length; k++) s[k] -= excess;
        }
      }
      s.push(w);
      if (s.length > WEAR_WINDOW + 1) s.shift();
    });
  }

  /** Usure habituelle d'un tour pour la roue `i` (%) : médiane des tours mesurés, sinon l'a priori. */
  private typicalDrop(i: number): number | null {
    const s = this.samples[i];
    const d: number[] = [];
    for (let k = 1; k < s.length; k++) if (s[k - 1] - s[k] >= 0) d.push(s[k - 1] - s[k]);
    if (d.length >= 2) {
      d.sort((a, b) => a - b);
      const m = d.length >> 1;
      return d.length % 2 ? d[m] : (d[m - 1] + d[m]) / 2;
    }
    const prior = this.scaledPrior();
    return prior != null && prior > 0 ? prior : null;
  }

  /**
   * Usure par tour (% / tour) de chaque roue : mesure (dès 2 tours) fusionnée avec
   * l'a priori du combo (essais, sinon estimation par classe/gomme/circuit).
   */
  perLap(): (number | null)[] {
    return this.samples.map((s, i) => {
      const laps = this.lapsSeen[i];
      let measured: number | null = null;
      if (s.length >= 3) {
        const per = (s[0] - s[s.length - 1]) / (s.length - 1);
        measured = per > 0 ? per : null;
      }
      const f = fuseWear(this.scaledPrior(), measured, laps);
      return f != null ? Math.round(f * 1000) / 1000 : null;
    });
  }

  /** Usure mesurée seule (sans a priori), comme `perLap` avant la fusion. */
  measuredPerLap(): (number | null)[] {
    return this.samples.map((s) => {
      if (s.length < 3) return null;
      const per = (s[0] - s[s.length - 1]) / (s.length - 1);
      return per > 0 ? per : null;
    });
  }
}

export interface TyreChangePlan {
  /** Roues à changer, la plus usée d'abord. */
  change: WheelId[];
  /** Le reste de la course tient sans changer (aucun relais après l'arrêt n'en a besoin). */
  toFinish: boolean;
}

/**
 * Roues à changer pour couvrir `stintLaps` tours après l'arrêt, qui a lieu dans
 * `lapsToStop` tours : l'usure d'ici l'arrêt compte aussi (audit 2026-12-19, C-8).
 * `lapsToFinish` part de maintenant. Une roue sans pente mesurée est jugée sur sa
 * gomme actuelle seulement.
 */
export function tyreChangePlan(
  wear: number[],
  perLap: (number | null)[],
  stintLaps: number,
  lapsToFinish: number | null,
  cliff = CLIFF_PCT,
  lapsToStop = 0,
): TyreChangePlan {
  const toStop = Math.max(0, lapsToFinish != null ? Math.min(lapsToStop, lapsToFinish) : lapsToStop);
  const after = lapsToFinish != null ? Math.max(0, lapsToFinish - toStop) : null;
  const laps = toStop + (after != null ? Math.min(stintLaps, after) : stintLaps);
  const order = WHEELS.map((id, i) => ({ id, i, end: wear[i] - (perLap[i] ?? 0) * laps })).sort((a, b) => a.end - b.end);
  const change = order.filter((w) => w.end < cliff).map((w) => w.id);
  return { change, toFinish: after != null && after <= stintLaps };
}

// ── Pluie / slicks ───────────────────────────────────────────────────────────

/** Gomme pluie d'après le nom du composé (LMU : « Wet », « Rain »…). */
export function isWetCompound(name: string | undefined | null): boolean {
  return /wet|rain|pluie|intermed|inter\b/i.test(name ?? "");
}

/** Humidité (0-1) au-delà de laquelle des pneus pluie s'imposent. */
export const WET_ON = 0.4;
/** … en dessous de laquelle des slicks reprennent l'avantage (piste qui sèche). */
export const WET_OFF = 0.12;
/** Piste repassée sous `WET_ON` dans ce délai (min) : pas de conseil de pneus pluie. */
const DRYING_SOON_MIN = 5;
/** Variation minimale sur la fenêtre pour parler de tendance. */
const TREND_EPS = 0.02;

export type Crossover = "toWets" | "toSlicks" | null;

/** Humidité de la trajectoire sur ~2 min : tendance + recommandation de gomme. */
export class WetnessTrend {
  private pts: { t: number; w: number }[] = [];

  reset(): void {
    this.pts = [];
  }

  push(nowS: number, wetness: number): void {
    if (!(wetness >= 0)) return;
    this.pts.push({ t: nowS, w: wetness });
    while (this.pts.length && nowS - this.pts[0].t > 120) this.pts.shift();
  }

  trend(): "rising" | "falling" | "stable" {
    if (this.pts.length < 2) return "stable";
    const d = this.pts[this.pts.length - 1].w - this.pts[0].w;
    return d > TREND_EPS ? "rising" : d < -TREND_EPS ? "falling" : "stable";
  }

  /** Pente de l'humidité (fraction par minute) ; null sous 30 s de mesure. */
  slopePerMin(): number | null {
    const [a, b] = [this.pts[0], this.pts[this.pts.length - 1]];
    return a && b.t - a.t >= 30 ? ((b.w - a.w) / (b.t - a.t)) * 60 : null;
  }

  /** Recommandation pour la gomme montée, ou null si elle convient. */
  call(onWets: boolean, rain: number): Crossover {
    const w = this.pts.length ? this.pts[this.pts.length - 1].w : 0;
    const tr = this.trend();
    // Piste encore mouillée mais qui sèche vite, sans pluie : le temps de rentrer, les pneus
    // pluie seraient déjà les mauvais.
    const slope = this.slopePerMin();
    if (!onWets && tr === "falling" && rain < 0.05 && slope != null && slope < 0 && (w - WET_ON) / -slope <= DRYING_SOON_MIN) return null;
    if (!onWets && (w >= WET_ON || (w >= WET_OFF && tr === "rising" && rain > 0.1))) return "toWets";
    // Il pleut vraiment : la piste ne va pas rester sèche, on garde les pneus pluie.
    if (onWets && rain <= 0.1 && (w <= WET_OFF / 2 || (w <= WET_OFF && tr === "falling" && rain < 0.05))) return "toSlicks";
    return null;
  }
}

/**
 * Gain par tour d'une gomme adaptée à la piste (part du temps au tour). ESTIMATIONS
 * prudentes, non mesurées : elles ne servent qu'à écarter un arrêt perdu d'avance.
 */
const CROSSOVER_GAIN = { toWets: 0.08, toSlicks: 0.04 };

/**
 * Un arrêt pour changer de gomme peut-il se rembourser d'ici l'arrivée ? Toujours vrai si un
 * arrêt est de toute façon à faire, ou si une donnée manque (hors course comprise).
 */
export function crossoverPays(
  call: "toWets" | "toSlicks",
  o: { stopDue: boolean; lapsLeft: number | null; lapS: number | null; pitLossS: number | null; warmupS?: number | null },
): boolean {
  if (o.stopDue || o.lapsLeft == null || !(o.lapS && o.lapS > 0) || !(o.pitLossS && o.pitLossS > 0)) return true;
  // Le tour de rentrée se fait encore sur la mauvaise gomme.
  return Math.max(0, o.lapsLeft - 1) * o.lapS * CROSSOVER_GAIN[call] > o.pitLossS + (o.warmupS ?? 0);
}

// ── Coût de chauffe mesuré (toutes les voitures) ─────────────────────────────

/** Plage plausible du coût de chauffe (s) : au-delà, incident ou trafic. */
const WARMUP_MIN_S = 0.2;
const WARMUP_MAX_S = 25;

/**
 * Référence d'un tour chaud : médiane des tours 3 à 5 après l'arrêt (même plein, même
 * gomme). Comparer au meilleur tour de la séance (souvent fait réservoir presque vide)
 * comptait le poids d'essence du plein comme de la chauffe et gonflait le coût.
 */
const REF_LAPS = 3;

interface CarWarm {
  stops: number;
  laps: number;
  /** Tour (compté en tours bouclés) qui sera le tour de sortie ; 0 = aucun. */
  outLap: number;
  /** Tour de sortie : S2 et S3 (le S1 est déjà dans la perte au stand). */
  outS2: number;
  outS3: number;
  /** Tour suivant le tour de sortie (s), ou 0. */
  next: number;
  /** Tours de référence (tours 3 à 5 après l'arrêt) : chrono, S2, S3. */
  ref: { lap: number; s2: number; s3: number }[];
}

const median = (xs: number[]): number => {
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** Coût de chauffe (s) : surcoût S2 + S3 du tour de sortie et du tour suivant, face aux tours 3 à 5. */
export function warmupCost(outS2: number, outS3: number, next: number, ref: { lap: number; s2: number; s3: number }[]): number | null {
  if (ref.length < REF_LAPS || !(outS2 > 0 && outS3 > 0 && next > 0)) return null;
  const lap = median(ref.map((r) => r.lap));
  const s2 = median(ref.map((r) => r.s2));
  const s3 = median(ref.map((r) => r.s3));
  return Math.max(0, outS2 - s2) + Math.max(0, outS3 - s3) + Math.max(0, next - lap);
}

export class WarmupTracker {
  private cars = new Map<string, CarWarm>();
  private samples = new Map<string, number[]>();

  reset(): void {
    this.cars.clear();
    this.samples.clear();
  }

  /** Mesures de la séance par classe (s). */
  measured(cls: string): number[] {
    return this.samples.get(cls) ?? [];
  }

  /** Coût de chauffe médian de la classe (s), ou null (moins de 2 mesures). */
  median(cls: string): number | null {
    const xs = this.measured(cls);
    return xs.length < 2 ? null : median(xs);
  }

  /** À chaque trame ; renvoie les mesures nouvellement bouclées (piste verte seulement). */
  push(d: LiveData, green: boolean): { cls: string; seconds: number }[] {
    const out: { cls: string; seconds: number }[] = [];
    for (const s of d.standings) {
      let c = this.cars.get(s.driver);
      if (!c) {
        c = { stops: s.num_pitstops, laps: s.total_laps, outLap: 0, outS2: 0, outS3: 0, next: 0, ref: [] };
        this.cars.set(s.driver, c);
      }
      const drop = () => {
        c!.outLap = 0;
        c!.ref = [];
      };
      if (s.num_pitstops > c.stops) {
        // Arrêt compté : le prochain tour bouclé est le tour de sortie.
        drop();
        c.outLap = green ? s.total_laps + 1 : 0;
      }
      c.stops = s.num_pitstops;
      if (s.total_laps > c.laps) {
        const lap = s.total_laps;
        const k = c.outLap > 0 ? lap - c.outLap : -1;
        // Neutralisation pendant la mesure : elle ne vaut plus rien.
        if (k >= 0 && !green) drop();
        else if (k === 0) {
          c.outS2 = s.last_s2;
          c.outS3 = s.last_s3;
          if (!(c.outS2 > 0 && c.outS3 > 0)) drop();
        } else if (k === 1) {
          c.next = s.last_lap_time;
          if (!(c.next > 0)) drop();
        } else if (k >= 2 && k < 2 + REF_LAPS) {
          if (s.last_lap_time > 0 && s.last_s2 > 0 && s.last_s3 > 0) c.ref.push({ lap: s.last_lap_time, s2: s.last_s2, s3: s.last_s3 });
          else drop();
          if (c.ref.length === REF_LAPS) {
            const total = warmupCost(c.outS2, c.outS3, c.next, c.ref);
            if (total != null && total >= WARMUP_MIN_S && total <= WARMUP_MAX_S) {
              const arr = this.samples.get(s.vehicle_class) ?? [];
              arr.push(total);
              this.samples.set(s.vehicle_class, arr);
              out.push({ cls: s.vehicle_class, seconds: total });
            }
            drop();
          }
        } else if (k >= 2 + REF_LAPS) drop();
        c.laps = lap;
      }
    }
    return out;
  }
}

/** Gomme restante des 4 roues (télémétrie), ou null. */
export function wheelWear(wheels: LiveWheel[] | undefined | null): number[] | null {
  if (!wheels || wheels.length !== 4) return null;
  const w = wheels.map((x) => x.wear);
  return w.every((x) => x >= 0 && x <= 100) ? w : null;
}
