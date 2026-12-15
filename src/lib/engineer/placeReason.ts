/**
 * Pourquoi une place est gagnée (module pur, horloge en paramètre).
 *
 * « Dépassement réussi » se disait aussi quand le rival venait de rentrer au stand.
 * Chaque voiture qui passe de devant à derrière le joueur est notée avec la raison
 * visible à cet instant : au stand, hors course, très ralentie, ou vrai dépassement.
 * Au moment de l'annonce (place tenue, `PositionHold`), on relit les voitures notées
 * qui sont toujours derrière. Raisons différentes, ou rien de vu : aucune raison dite.
 */

import type { LiveStanding } from "@/lib/api";

export type PlaceReason = "pass" | "pit" | "slow" | "out";

/** Sortie des stands récente (s) : la place vient encore de l'arrêt. */
export const PIT_RECENT_S = 5;
/** « Ralentie » : moins de cette fraction de la vitesse du joueur… */
export const SLOW_RATIO = 0.5;
/** … quand le joueur, lui, roule au moins à cette vitesse (m/s, ≈ 90 km/h). */
export const SLOW_MIN_MS = 25;
/** Base de mesure de la vitesse d'une autre voiture (s), d'après sa distance sur le tour. */
const SPEED_BASE_S = 1;
/** Au-delà (s), la mesure est trop vieille pour juger. */
const SPEED_MAX_AGE_S = 3;

export interface PlaceGain {
  reason: PlaceReason;
  /** Pilote passé, s'il n'y en a qu'un. */
  driver: string | null;
  /** Abandon ou disqualification vus au classement (annoncés par `RetirementWatch`). */
  retired: boolean;
}

interface Car {
  ahead: boolean;
  pitAt: number;
  t: number;
  dist: number;
  /** Vitesse moyenne récente (m/s), ou null. */
  speed: number | null;
}

interface Crossing {
  reason: PlaceReason;
  driver: string;
  retired: boolean;
}

const keyOf = (c: LiveStanding) => (c.id != null ? `#${c.id}` : `n:${c.driver}`);
const isOut = (c: LiveStanding) => c.finish_status === 2 || c.finish_status === 3;
const inPit = (c: LiveStanding) => c.in_pits || !!c.in_garage || ((c.pit_state ?? 0) >= 2 && (c.pit_state ?? 0) <= 4);

export class PlaceReasonTracker {
  private cars = new Map<string, Car>();
  private crossed = new Map<string, Crossing>();

  reset(): void {
    this.cars.clear();
    this.crossed.clear();
  }

  /** Nouvelle base de position (annonce faite, stands, grille) : les passages notés sont oubliés. */
  clear(): void {
    this.crossed.clear();
  }

  /** `scopeClass` : classe du joueur quand les places se comptent dans la classe, sinon null. */
  update(nowS: number, standings: readonly LiveStanding[], scopeClass: string | null, mySpeedMs: number, trackLength: number): void {
    const me = standings.find((s) => s.is_player);
    if (!me) return;
    const posOf = (c: LiveStanding) => (scopeClass ? c.class_position : c.position);
    const present = new Set<string>();
    for (const c of standings) {
      if (c.is_player || (scopeClass && c.vehicle_class !== scopeClass)) continue;
      const k = keyOf(c);
      present.add(k);
      const ahead = posOf(c) > 0 && posOf(c) < posOf(me);
      const prev = this.cars.get(k);
      const car: Car = prev ?? { ahead, pitAt: -Infinity, t: nowS, dist: c.lap_dist, speed: null };
      if (inPit(c)) car.pitAt = nowS;
      const dt = nowS - car.t;
      if (dt >= SPEED_BASE_S) {
        let dd = c.lap_dist - car.dist;
        if (trackLength > 0 && dd < -trackLength / 2) dd += trackLength;
        car.speed = dt <= SPEED_MAX_AGE_S && dd >= 0 ? dd / dt : null;
        car.t = nowS;
        car.dist = c.lap_dist;
      }
      if (prev && prev.ahead && !ahead) {
        const slow = car.speed != null && mySpeedMs >= SLOW_MIN_MS && car.speed < mySpeedMs * SLOW_RATIO;
        const reason: PlaceReason = isOut(c) ? "out" : nowS - car.pitAt <= PIT_RECENT_S ? "pit" : slow ? "slow" : "pass";
        this.crossed.set(k, { reason, driver: c.driver, retired: isOut(c) });
      } else if (ahead) this.crossed.delete(k); // repassée devant : plus de place gagnée sur elle
      car.ahead = ahead;
      this.cars.set(k, car);
    }
    for (const [k, car] of [...this.cars]) {
      if (present.has(k)) continue;
      // Voiture disparue du classement (serveur quitté) alors qu'elle était devant.
      if (car.ahead) this.crossed.set(k, { reason: "out", driver: "", retired: false });
      this.cars.delete(k);
    }
  }

  /**
   * Raison des `places` places gagnées depuis la dernière base, ou null si on ne peut
   * pas la dire (rien de vu, raisons mêlées, compte différent).
   */
  take(places: number): PlaceGain | null {
    const all = [...this.crossed.values()];
    this.crossed.clear();
    if (!all.length || all.length !== places) return null;
    const reason = all[0].reason;
    if (all.some((c) => c.reason !== reason)) return null;
    return { reason, driver: all.length === 1 && all[0].driver ? all[0].driver : null, retired: all.every((c) => c.retired) };
  }
}
