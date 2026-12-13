/**
 * Ligne d'entrée des stands apprise + rappel à l'approche (module pur).
 *
 * Le jeu ne donne pas la position de la ligne d'entrée des stands. On l'apprend en
 * regardant le plateau : la distance sur le tour (`lap_dist`) à la première trame où
 * une voiture passe « aux stands ». La médiane de plusieurs passages donne la ligne,
 * gardée par circuit d'une séance à l'autre.
 *
 * Usage : quand le pilote a demandé l'arrêt et arrive à quelques secondes de la
 * ligne, un rappel « entrée des stands, prépare le limiteur » — avant la faute, là où
 * la vigie (`vigie.ts`) ne parle qu'une fois la ligne franchie.
 */

import { circularMedian, loopGap } from "./pitTraffic";

/** Passages nécessaires avant de faire confiance à la ligne. */
export const MIN_SAMPLES = 3;
const MAX_SAMPLES = 15;
/** Rappel entre ces deux délais avant la ligne (s). */
export const SOON_MAX_S = 9;
export const SOON_MIN_S = 2;

interface Seen {
  inPits: boolean;
  lapDist: number;
}

export interface EntryCar {
  id?: number;
  driver: string;
  in_pits: boolean;
  lap_dist: number;
}

export class PitEntryLearner {
  private seen = new Map<string, Seen>();
  private samples: number[] = [];
  private known: number | null = null;

  /** Nouveau circuit : repart de la ligne mémorisée (ou de rien). */
  setTrack(saved: number | null): void {
    this.seen.clear();
    this.samples = [];
    this.known = saved != null && saved > 0 ? saved : null;
  }

  /**
   * Une trame du classement. Renvoie la ligne quand elle vient de changer (à
   * mémoriser), sinon null. Les voitures qui apparaissent déjà aux stands (garage,
   * début de séance) ne comptent pas : il faut les avoir vues en piste juste avant.
   */
  observe(cars: readonly EntryCar[], trackLength: number): number | null {
    let added = false;
    for (const c of cars) {
      const key = c.id != null ? `#${c.id}` : c.driver;
      const prev = this.seen.get(key);
      if (prev && !prev.inPits && c.in_pits && trackLength > 0 && c.lap_dist > 0 && c.lap_dist <= trackLength) {
        // Entrée vue : la voiture n'a pas sauté (téléportation au garage = bond de distance).
        const jump = Math.abs(c.lap_dist - prev.lapDist);
        if (Math.min(jump, trackLength - jump) < 150) {
          this.samples.push(c.lap_dist);
          if (this.samples.length > MAX_SAMPLES) this.samples.shift();
          added = true;
        }
      }
      this.seen.set(key, { inPits: c.in_pits, lapDist: c.lap_dist });
    }
    if (!added || this.samples.length < MIN_SAMPLES) return null;
    // Médiane sur le tour bouclé : une entrée juste avant la ligne d'arrivée donne des
    // passages vus des deux côtés (5 395 m et 3 m) selon la trame.
    const line = Math.round(circularMedian(this.samples, trackLength) ?? 0) % trackLength;
    if (this.known != null && loopGap(line, this.known, trackLength) < 5) return null;
    this.known = line;
    return line;
  }

  /** Ligne d'entrée (m sur le tour), ou null tant qu'elle n'est pas apprise. */
  get line(): number | null {
    return this.known;
  }
}

/** Distance restante jusqu'à la ligne, dans le sens de la piste (m). */
export function distToLine(lapDist: number, line: number, trackLength: number): number {
  const d = line - lapDist;
  return d >= 0 ? d : d + trackLength;
}

/** Un rappel par approche, seulement si l'arrêt est demandé. */
export class PitEntryReminder {
  private armed = true;

  reset(): void {
    this.armed = true;
  }

  update(i: { requested: boolean; inPits: boolean; lapDist: number; speedMs: number; line: number | null; trackLength: number }): boolean {
    if (i.inPits || !i.requested || i.line == null || !(i.trackLength > 0) || !(i.speedMs > 5)) {
      // Réarmé une fois dans la voie ou la demande annulée.
      if (i.inPits || !i.requested) this.armed = true;
      return false;
    }
    const s = distToLine(i.lapDist, i.line, i.trackLength) / i.speedMs;
    if (s > SOON_MAX_S * 2) this.armed = true;
    if (!this.armed || s > SOON_MAX_S || s < SOON_MIN_S) return false;
    this.armed = false;
    return true;
  }
}

/**
 * Temps avant la ligne (s), freinage compris : si le pilote freine déjà
 * (décélération ≥ 1,5 m/s²), on suppose qu'il garde ce freinage jusqu'à la vitesse
 * de la voie, puis roule à cette vitesse ; sinon, vitesse constante.
 */
export function timeToLine(distM: number, speedMs: number, decelMs2: number, laneMs = PIT_LANE_MS): number {
  if (distM <= 0) return 0;
  if (!(speedMs > 0)) return Infinity;
  if (decelMs2 < 1.5 || speedMs <= laneMs) return distM / speedMs;
  const brakeDist = (speedMs * speedMs - laneMs * laneMs) / (2 * decelMs2);
  if (brakeDist <= distM) return (speedMs - laneMs) / decelMs2 + (distM - brakeDist) / laneMs;
  const rest = speedMs * speedMs - 2 * decelMs2 * distM;
  return rest <= 0 ? Infinity : (speedMs - Math.sqrt(rest)) / decelMs2;
}

/** Vitesse de la voie des stands supposée (m/s, ~80 km/h). */
export const PIT_LANE_MS = 22;
/** Avance pour la latence de la voix (s). */
export const COUNT_LEAD_S = 0.35;

export type CountMark = 3 | 2 | 1;

/**
 * Décompte jusqu'à la ligne d'entrée des stands : « trois », « deux », « limiteur »,
 * une fois par approche, seulement si l'arrêt est demandé et le limiteur pas encore
 * enclenché. Chaque marque part un peu en avance pour la latence de la voix.
 */
export class PitLimiterCountdown {
  private next: CountMark | 0 = 3;

  reset(): void {
    this.next = 3;
  }

  update(i: {
    requested: boolean;
    inPits: boolean;
    limiter: boolean;
    lapDist: number;
    speedMs: number;
    decelMs2: number;
    line: number | null;
    trackLength: number;
  }): CountMark | null {
    if (i.inPits || !i.requested || i.line == null || !(i.trackLength > 0) || !(i.speedMs > 5)) {
      if (i.inPits || !i.requested) this.next = 3;
      return null;
    }
    const t = timeToLine(distToLine(i.lapDist, i.line, i.trackLength), i.speedMs, i.decelMs2);
    if (t > SOON_MAX_S * 2) this.next = 3;
    if (i.limiter || !this.next) return null;
    let mark: CountMark | null = null;
    while (this.next && t <= this.next + COUNT_LEAD_S) {
      mark = this.next;
      this.next = (this.next - 1) as CountMark | 0;
    }
    // Trop tard pour « trois » ou « deux » : on ne dit que la dernière marque franchie.
    return mark;
  }
}

/** Lignes mémorisées par circuit (JSON en configuration). */
export function parseEntryLines(raw: string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const v = JSON.parse(raw || "{}") as Record<string, unknown>;
    for (const [k, n] of Object.entries(v)) if (typeof n === "number" && n > 0) out[k] = n;
  } catch {
    /* valeur abîmée : rien de mémorisé */
  }
  return out;
}
