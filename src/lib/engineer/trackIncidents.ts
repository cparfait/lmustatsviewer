/**
 * Incidents en piste déduits des positions (module pur) : voiture à contresens,
 * jaune par secteur.
 *
 * Pourquoi déduire : le jeu ne publie ni l'un ni l'autre de façon exploitable.
 * - `mSectorFlag` (jaunes locaux) est faux dans LMU (`lib/sectorFlags.ts`, SUIVI §7) ;
 * - le contresens n'arrive que par le message texte « Wrong Way », pour le joueur
 *   seul, et seulement si le jeu affiche ce texte-là.
 * Le classement donne en revanche la position de chaque voiture sur le tour
 * (`lap_dist`, ~5 Hz) : une voiture qui recule nettement roule à contresens ; une
 * voiture immobile hors des stands est ce qui fait sortir un jaune local.
 */

/** Recul cumulé (m) au-delà duquel une voiture roule à contresens. Une marche
 *  arrière pour sortir d'un bac reste bien en dessous. */
export const WRONG_WAY_M = 40;
/** Durée minimale (s) du recul avant d'annoncer. */
export const WRONG_WAY_S = 1.2;
/** Une avance de cette distance (m) clôt l'épisode de contresens. */
const FORWARD_RESET_M = 60;
/** Saut de position (m) traité comme une téléportation (garage, retour au stand). */
const TELEPORT_M = 250;
/** Voiture à contresens devant le joueur : annoncée jusqu'à cette distance (m). */
export const WRONG_WAY_AHEAD_M = 2500;

/**
 * Voiture en difficulté : elle avance de moins de `SLOW_M` en `YELLOW_STOPPED_S`
 * (≈ 17 km/h). Le jeu sort un jaune local dès qu'une voiture part en tête-à-queue et
 * repart au ralenti (relevé du 2026-12-08, Indianapolis) : attendre l'arrêt complet
 * ratait ces jaunes-là.
 */
const SLOW_M = 12;
/** Durée au ralenti (s) avant le jaune du secteur. */
export const YELLOW_STOPPED_S = 2.5;
/** Secteur dégagé depuis ce délai (s) avant de l'annoncer. */
export const CLEAR_AFTER_S = 5;

export interface IncidentCar {
  id?: number;
  driver: string;
  is_player: boolean;
  in_pits: boolean;
  /** Garée au garage : ni arrêtée en piste, ni à contresens. */
  in_garage?: boolean;
  finish_status: number;
  lap_dist: number;
}

export interface WrongWayEvent {
  driver: string;
  isPlayer: boolean;
  /** Position de la voiture sur le tour (m), pour nommer le virage. */
  atDist: number;
  /** Distance du joueur jusqu'à elle, en avançant (m) ; null pour le joueur. */
  aheadM: number | null;
}

export type SectorEvent =
  | { kind: "yellow"; sector: number; atDist: number; count: number }
  | { kind: "clear"; sector: number };

interface CarTrack {
  /** Dernière position (m). */
  dist: number;
  /** Repère du ralenti (m). */
  anchor: number;
  back: number;
  backSince: number;
  fwd: number;
  flagged: boolean;
  stillSince: number;
}

/** Écart signé entre deux positions sur un tour, ramené dans ]-L/2, L/2]. */
export function lapDelta(from: number, to: number, trackLength: number): number {
  let d = to - from;
  if (trackLength > 0) {
    if (d > trackLength / 2) d -= trackLength;
    else if (d <= -trackLength / 2) d += trackLength;
  }
  return d;
}

/** Secteur (1-3) d'une position, d'après les débuts de S2 et S3 ; null si inconnus. */
export function sectorOf(dist: number, bounds: readonly number[]): number | null {
  if (bounds.length < 2 || !(bounds[0] > 0) || !(bounds[1] > bounds[0])) return null;
  return dist < bounds[0] ? 1 : dist < bounds[1] ? 2 : 3;
}

const keyOf = (c: IncidentCar) => (c.id != null ? `#${c.id}` : c.driver);

export class TrackIncidentWatch {
  private cars = new Map<string, CarTrack>();
  /** Secteurs annoncés sous jaune → instant où ils ont été vus dégagés (0 = encore occupé). */
  private yellow = new Map<number, number>();
  private lastNow = -Infinity;

  reset(): void {
    this.cars.clear();
    this.yellow.clear();
    this.lastNow = -Infinity;
  }

  /**
   * Un relevé du classement. `green` : séance en piste (phase verte) ; hors vert,
   * aucun jaune de secteur (grille, fin de séance) et les secteurs annoncés sont oubliés.
   * `nowS` : **horloge de la séance du jeu**. Avec l'horloge du PC, un jeu figé (sortie
   * vers les menus, chargement) faisait de chaque voiture une voiture arrêtée : un jaune
   * annoncé dans chaque secteur en quittant (retour de Cris, 2026-12-10). Horloge qui
   * recule (séance relancée) : tout repart de zéro.
   */
  update(
    nowS: number,
    cars: readonly IncidentCar[],
    trackLength: number,
    sectorBounds: readonly number[],
    green: boolean,
  ): { wrongWay: WrongWayEvent[]; sectors: SectorEvent[] } {
    if (nowS < this.lastNow) this.reset();
    this.lastNow = nowS;
    const wrongWay: WrongWayEvent[] = [];
    const me = cars.find((c) => c.is_player);
    const seen = new Set<string>();
    const stopped: IncidentCar[] = [];

    for (const c of cars) {
      const key = keyOf(c);
      seen.add(key);
      const tr = this.cars.get(key);
      const off = c.in_pits || c.in_garage === true || c.finish_status !== 0;
      if (!tr || off) {
        this.cars.set(key, { dist: c.lap_dist, anchor: c.lap_dist, back: 0, backSince: nowS, fwd: 0, flagged: false, stillSince: nowS });
        continue;
      }
      const d = lapDelta(tr.dist, c.lap_dist, trackLength);
      if (Math.abs(d) > TELEPORT_M) {
        Object.assign(tr, { dist: c.lap_dist, anchor: c.lap_dist, back: 0, backSince: nowS, fwd: 0, flagged: false, stillSince: nowS });
        continue;
      }
      if (d < -0.5) {
        if (tr.back === 0) tr.backSince = nowS;
        tr.back += -d;
        tr.fwd = 0;
      } else if (d > 2) {
        tr.fwd += d;
        tr.back = 0;
        if (tr.fwd >= FORWARD_RESET_M) tr.flagged = false;
      }
      tr.dist = c.lap_dist;
      // Ralenti mesuré depuis un repère fixe : les petits pas ne s'additionnent pas en mouvement.
      if (Math.abs(lapDelta(tr.anchor, c.lap_dist, trackLength)) > SLOW_M) {
        tr.anchor = c.lap_dist;
        tr.stillSince = nowS;
      }

      if (!tr.flagged && tr.back >= WRONG_WAY_M && nowS - tr.backSince >= WRONG_WAY_S) {
        tr.flagged = true;
        let aheadM: number | null = null;
        if (!c.is_player && me && trackLength > 0) {
          aheadM = c.lap_dist - me.lap_dist;
          if (aheadM < 0) aheadM += trackLength;
        }
        if (c.is_player || (aheadM != null && aheadM <= WRONG_WAY_AHEAD_M && me && !me.in_pits)) {
          wrongWay.push({ driver: c.driver, isPlayer: c.is_player, atDist: c.lap_dist, aheadM });
        }
      }
      if (!c.is_player && nowS - tr.stillSince >= YELLOW_STOPPED_S) stopped.push(c);
    }
    for (const k of [...this.cars.keys()]) if (!seen.has(k)) this.cars.delete(k);

    // ── Jaune par secteur : une voiture au ralenti ou arrêtée en piste ──────────────────────
    const sectors: SectorEvent[] = [];
    if (!green) {
      this.yellow.clear();
      return { wrongWay, sectors };
    }
    const bySector = new Map<number, IncidentCar[]>();
    for (const c of stopped) {
      const s = sectorOf(c.lap_dist, sectorBounds);
      if (s == null) continue;
      bySector.set(s, [...(bySector.get(s) ?? []), c]);
    }
    for (const [s, list] of bySector) {
      if (this.yellow.has(s)) {
        this.yellow.set(s, 0);
        continue;
      }
      this.yellow.set(s, 0);
      sectors.push({ kind: "yellow", sector: s, atDist: list[0].lap_dist, count: list.length });
    }
    for (const [s, clearedAt] of [...this.yellow]) {
      if (bySector.has(s)) continue;
      if (clearedAt === 0) this.yellow.set(s, nowS);
      else if (nowS - clearedAt >= CLEAR_AFTER_S) {
        this.yellow.delete(s);
        sectors.push({ kind: "clear", sector: s });
      }
    }
    return { wrongWay, sectors };
  }
}
