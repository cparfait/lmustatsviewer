/**
 * Temps perdu au stand, mesuré à l'**horloge de la séance** (T13 #152, D-92).
 *
 * Les tours touchés par un passage dans la voie (tour d'entrée, et tour de sortie si
 * la ligne est franchie dans la voie) sont chronométrés à l'horloge de la séance, au
 * passage de la ligne, puis comparés au rythme normal :
 *
 *   perte totale = Σ durée des tours touchés − (nombre de ces tours × tour normal)
 *   temps à l'arrêt = voiture immobile (< 2 km/h) dans la voie
 *   temps de voie = perte totale − temps à l'arrêt
 *
 * Tour normal = médiane des 5 derniers tours propres (sans stands, garage ni
 * neutralisation, hors premier tour de la séance, pas plus de 7 % au-dessus du plus rapide d'entre eux).
 *
 * Pourquoi l'horloge et pas autre chose (vérifié sur les données du jeu, 18/12/2026) :
 * - la distance sur le tour vaut **0 dans la voie** (télémétrie LMU enregistrée) :
 *   inutilisable pour situer l'entrée et la sortie ;
 * - le temps au tour du jeu peut manquer sur le tour de sortie (« --.---- » dans les
 *   résultats de Spa), l'horloge de la séance, elle, est toujours là ;
 * - les secteurs (ancienne méthode) exigeaient un tour propre avant, le tour de
 *   sortie bouclé, et ratait un arrêt sur deux s'ils s'enchaînaient.
 *
 * Arrêts enchaînés : un seul bloc de tours touchés, la perte de voie est partagée
 * entre les arrêts du bloc. Sans tour propre encore, le bloc attend le premier.
 *
 * Module **pur**, sans React ni Tauri → testable (§14).
 */

/** Vitesse sous laquelle la voiture est considérée à l'arrêt (km/h). */
const STOPPED_KMH = 2;
/** Temps de voie plausible par arrêt (s). */
const MIN_LANE_S = 3;
const MAX_LANE_S = 90;
/** Perte au-delà de laquelle l'arrêt n'est pas pris comme perte type (réparations). */
export const MAX_TOTAL_S = 150;
/** Tours propres gardés pour le tour normal. */
const REF_LAPS = 5;
/** Tour propre retenu s'il ne dépasse pas le plus rapide de ce facteur. */
const REF_MAX_RATIO = 1.07;
/** Blocs gardés en attente d'un tour propre. */
const MAX_PENDING = 6;
/** Écart d'horloge au-delà duquel le suivi repart de zéro (rechargement, autre séance). */
const MAX_DT_S = 5;

export interface PitLaneSample {
  /** Horloge de la séance (s). */
  et: number;
  inPits: boolean;
  /** Dans son box du garage (Échap, retour au stand). */
  inGarage: boolean;
  /** Neutralisation (drapeau jaune sur tout le circuit, voiture de sécurité) : facultatif. */
  caution?: boolean;
  /** Piste mouillée : un arrêt n'est comparé qu'à des tours de la même piste. Facultatif. */
  wet?: boolean;
  /** Vitesse (km/h) ; `NaN` si la télémétrie manque. */
  speedKmh: number;
  totalLaps: number;
  /** Pénalités à purger et dégâts (0-100) : un arrêt pour ça n'est pas un arrêt type. Facultatifs. */
  penalties?: number;
  damage?: number;
}

export interface PitLaneMeasure {
  /** Temps perdu dans la voie, arrêt exclu (s). */
  lane: number;
  /** Temps immobile (s). */
  stopped: number;
  /** Perte totale = voie + arrêt (s). */
  total: number;
  /** Pénalité à purger ou réparation : la voie compte, pas la durée de l'arrêt. */
  odd?: true;
}

export type PitLaneEvent =
  | { kind: "measured"; measures: PitLaneMeasure[]; wet: boolean }
  /** Arrêt chiffré au premier tour propre. */
  | { kind: "pending" }
  /** Passage non mesurable : par le garage, ou valeur hors plage. */
  | { kind: "skipped"; garage: boolean };

/** Bloc de tours touchés par un ou plusieurs arrêts enchaînés. */
interface Chain {
  laps: number[];
  stopped: number[];
  /** Arrêts avec pénalité à purger ou réparation (même ordre que `stopped`). */
  odd: boolean[];
  /** Tours sur piste mouillée ; null avant le premier tour bouclé. */
  wet: boolean | null;
}

const median = (xs: number[]): number => {
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** Tour normal : médiane des tours propres proches du plus rapide ; `null` sans tour. */
export function referenceLap(clean: number[]): number | null {
  if (!clean.length) return null;
  const best = Math.min(...clean);
  return median(clean.filter((t) => t <= best * REF_MAX_RATIO));
}

/** Chiffre un bloc ; `null` si une valeur sort de la plage plausible. */
export function measureChain(laps: number[], stopped: number[], ref: number): PitLaneMeasure[] | null {
  const k = stopped.length;
  if (!k || !laps.length || !(ref > 0)) return null;
  const total = laps.reduce((a, b) => a + b, 0) - laps.length * ref;
  const lane = (total - stopped.reduce((a, b) => a + b, 0)) / k;
  if (!(lane >= MIN_LANE_S && lane <= MAX_LANE_S)) return null;
  return stopped.map((s) => ({ lane, stopped: s, total: lane + s }));
}

/** Dégâts en moins (points) à partir desquels l'arrêt a servi à réparer (comme `stopReason.ts`). */
const REPAIRED = 5;

/** `measureChain`, arrêts atypiques marqués. */
const settled = (c: Chain, ref: number): PitLaneMeasure[] | null =>
  measureChain(c.laps, c.stopped, ref)?.map((m, i) => (c.odd[i] ? { ...m, odd: true as const } : m)) ?? null;

export class PitLaneTracker {
  private last: PitLaneSample | null = null;
  private lapStart = -1;
  private lapPits = false;
  private lapGarage = false;
  private lapCaution = false;
  private chainCaution = false;
  private lapWet = false;
  /** La piste a changé (sec / mouillé) pendant le bloc : perte non comparable. */
  private chainMixed = false;
  private clean: number[] = [];
  private cleanWet = false;
  private chain: Chain | null = null;
  private chainBroken = false;
  private inLane = false;
  /** Dégâts à l'entrée du dernier passage dans la voie. */
  private entryDamage = 0;
  private pending: Chain[] = [];

  reset(): void {
    this.last = null;
    this.lapStart = -1;
    this.lapPits = false;
    this.lapGarage = false;
    this.lapCaution = false;
    this.chainCaution = false;
    this.lapWet = false;
    this.chainMixed = false;
    this.clean = [];
    this.cleanWet = false;
    this.chain = null;
    this.chainBroken = false;
    this.inLane = false;
    this.pending = [];
  }

  push(s: PitLaneSample): PitLaneEvent | null {
    const prev = this.last;
    this.last = s;
    if (!prev) {
      this.inLane = s.inPits;
      return null;
    }
    const dt = s.et - prev.et;
    if (dt < 0 || dt > MAX_DT_S || s.totalLaps < prev.totalLaps) {
      // Horloge interrompue : rien de ce qui est en cours n'est fiable.
      this.lapStart = -1;
      this.chain = null;
      this.chainBroken = false;
      this.chainCaution = false;
      this.chainMixed = false;
      this.inLane = s.inPits;
      return null;
    }

    let event: PitLaneEvent | null = null;

    // ── Voie des stands : arrêts et temps immobile ──
    if (s.inPits && !prev.inPits && !s.inGarage && !prev.inGarage) {
      this.chain ??= { laps: [], stopped: [], odd: [], wet: null };
      this.chain.stopped.push(0);
      this.chain.odd.push((s.penalties ?? 0) > 0);
      this.entryDamage = s.damage ?? 0;
      this.inLane = true;
    } else if (!s.inPits) {
      this.inLane = false;
    }
    // Vitesse inconnue dans la voie : impossible de séparer voie et arrêt.
    if (this.inLane && this.chain && !Number.isFinite(s.speedKmh)) this.chainBroken = true;
    if (this.inLane && this.chain && s.speedKmh < STOPPED_KMH) {
      this.chain.stopped[this.chain.stopped.length - 1] += dt;
    }
    // Réparation : vue dans la voie ou juste après la sortie.
    if (this.chain?.odd.length && (s.inPits || prev.inPits) && this.entryDamage - (s.damage ?? this.entryDamage) >= REPAIRED)
      this.chain.odd[this.chain.odd.length - 1] = true;
    if (s.inPits) this.lapPits = true;
    if (s.inGarage) this.lapGarage = true;
    if (s.caution) this.lapCaution = true;
    if (s.wet) this.lapWet = true;

    // ── Passage de la ligne ──
    if (s.totalLaps > prev.totalLaps) {
      const known = this.lapStart >= 0;
      const lapTime = s.et - this.lapStart;
      if (this.lapGarage) {
        if (this.chain) event = { kind: "skipped", garage: true };
        this.chain = null;
        this.chainBroken = false;
        this.chainCaution = false;
        this.chainMixed = false;
      } else if (this.lapPits || this.chain) {
        if (this.chain) {
          if (known) this.chain.laps.push(lapTime);
          else this.chainBroken = true;
          if (this.lapCaution) this.chainCaution = true;
          if (this.chain.wet != null && this.chain.wet !== this.lapWet) this.chainMixed = true;
          this.chain.wet = this.lapWet;
        }
      } else if (known && prev.totalLaps >= 1 && !this.lapCaution) {
        // Tour propre (le premier tour de la séance n'est jamais représentatif).
        if (this.lapWet !== this.cleanWet) this.clean = [];
        this.cleanWet = this.lapWet;
        this.clean.push(lapTime);
        if (this.clean.length > REF_LAPS) this.clean.shift();
      }
      // Bloc terminé : le nouveau tour commence hors de la voie.
      if (this.chain && !s.inPits) {
        const c = this.chain;
        this.chain = null;
        if (this.chainBroken) event = null;
        // Sous neutralisation, tout le peloton ralentit : la perte n'est pas comparable.
        else if (this.chainCaution || this.chainMixed) event = { kind: "skipped", garage: false };
        else event = this.settle(c);
        this.chainBroken = false;
        this.chainCaution = false;
        this.chainMixed = false;
      }
      // Blocs en attente : chiffrés dès qu'un tour normal existe.
      const ref = referenceLap(this.clean);
      const same = this.pending.filter((c) => !!c.wet === this.cleanWet);
      if (ref != null && same.length && !event) {
        const all = same.flatMap((c) => settled(c, ref) ?? []);
        this.pending = this.pending.filter((c) => !same.includes(c));
        event = all.length ? { kind: "measured", measures: all, wet: this.cleanWet } : { kind: "skipped", garage: false };
      }
      this.lapStart = s.et;
      this.lapPits = s.inPits;
      this.lapGarage = s.inGarage;
      this.lapCaution = !!s.caution;
      this.lapWet = !!s.wet;
    }
    return event;
  }

  private settle(c: Chain): PitLaneEvent {
    const ref = !!c.wet === this.cleanWet ? referenceLap(this.clean) : null;
    if (ref == null) {
      this.pending.push(c);
      if (this.pending.length > MAX_PENDING) this.pending.shift();
      return { kind: "pending" };
    }
    const m = settled(c, ref);
    return m ? { kind: "measured", measures: m, wet: !!c.wet } : { kind: "skipped", garage: false };
  }
}
