/**
 * Voiture arrêtée devant, sur la piste (module pur).
 *
 * Le jaune du jeu dit « attention » sans dire où. Le classement donne la position de
 * chaque voiture sur le tour : une voiture en piste (pas aux stands, pas arrivée) qui
 * n'avance plus depuis `STOPPED_S` est un obstacle. Si le joueur roule et va l'atteindre
 * dans moins de `WARN_S`, l'ingénieur prévient, une fois par voiture et par arrêt.
 *
 * Rien sur la grille ni au ralenti : le joueur doit rouler (`MIN_PLAYER_MS`).
 */

/** Immobilité (m) tolérée sur la durée d'observation. */
const STILL_M = 4;
/** Durée d'immobilité avant de considérer la voiture arrêtée (s). */
export const STOPPED_S = 3;
/** Préavis : on prévient si l'obstacle est à moins de ce délai (s). */
export const WARN_S = 12;
/** Trop près pour qu'une phrase serve (s) : le pilote la voit déjà. */
const TOO_LATE_S = 1.5;
/** Vitesse minimale du joueur pour parler (m/s, ≈ 70 km/h). */
export const MIN_PLAYER_MS = 20;

export interface HazardCar {
  id?: number;
  driver: string;
  is_player: boolean;
  in_pits: boolean;
  finish_status: number;
  lap_dist: number;
}

interface Track {
  dist: number;
  since: number;
  said: boolean;
}

export interface HazardEvent {
  driver: string;
  /** Distance jusqu'à la voiture arrêtée (m). */
  aheadM: number;
  /** Position de la voiture arrêtée sur le tour (m), pour nommer le virage. */
  atDist: number;
  /** Voitures arrêtées au même endroit (à moins de `GROUP_M` l'une de l'autre). */
  count: number;
}

/** Deux voitures arrêtées à moins de cette distance forment un seul accident (m). */
export const GROUP_M = 150;

export class HazardWatch {
  private cars = new Map<string, Track>();

  reset(): void {
    this.cars.clear();
  }

  update(nowS: number, cars: readonly HazardCar[], trackLength: number, playerSpeedMs: number): HazardEvent | null {
    const me = cars.find((c) => c.is_player);
    let out: HazardEvent | null = null;
    for (const c of cars) {
      if (c.is_player) continue;
      const key = c.id != null ? `#${c.id}` : c.driver;
      const tr = this.cars.get(key);
      const moved = !tr || Math.abs(c.lap_dist - tr.dist) > STILL_M;
      if (moved || c.in_pits || c.finish_status !== 0) {
        this.cars.set(key, { dist: c.lap_dist, since: nowS, said: false });
        continue;
      }
      if (tr.said || nowS - tr.since < STOPPED_S) continue;
      if (!me || me.in_pits || !(trackLength > 0) || playerSpeedMs < MIN_PLAYER_MS) continue;
      let ahead = c.lap_dist - me.lap_dist;
      if (ahead < 0) ahead += trackLength;
      const eta = ahead / playerSpeedMs;
      if (eta > WARN_S || eta < TOO_LATE_S) continue;
      tr.said = true;
      if (!out || ahead < out.aheadM) out = { driver: c.driver, aheadM: ahead, atDist: c.lap_dist, count: 1 };
    }
    if (out && trackLength > 0) {
      // Épaves groupées : toutes les voitures immobiles près de la première.
      const at = out.atDist;
      out.count = 0;
      for (const tr of this.cars.values()) {
        if (nowS - tr.since < STOPPED_S) continue;
        let d = Math.abs(tr.dist - at);
        d = Math.min(d, trackLength - d);
        if (d <= GROUP_M) out.count++;
      }
      out.count = Math.max(1, out.count);
    }
    return out;
  }
}
