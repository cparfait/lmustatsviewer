/**
 * Pilote qui touche souvent, tout près du joueur (module pur, horloge en paramètre).
 *
 * « Touche souvent » se lit de deux sources, sans aucun appel en ligne :
 *  - **passé** : ses contacts voiture contre voiture dans les séances du joueur (base
 *    locale, fichiers de résultats déjà indexés) ;
 *  - **séance en cours** : les contacts qu'il signale dans le flux d'événements du jeu
 *    (`LiveData.game_events`), reçus en direct.
 * « Tout près » : à moins de `NEAR_S` devant ou derrière sur la piste (écart de distance
 * dans le tour ramené à la vitesse du joueur), toutes classes confondues.
 *
 * Une annonce par pilote au plus toutes les `COOLDOWN_S`, une seule par trame (la
 * voiture la plus proche).
 */

export interface PastContacts {
  name: string;
  sessions: number;
  hours: number;
  car_contacts: number;
  hard_contacts: number;
}

/** Contacts passés au minimum pour parler de « touche souvent ». */
export const PAST_MIN_CONTACTS = 4;
/** …et au moins ce rythme : contacts par heure de roulage connue… */
export const PAST_RATE_PER_H = 3;
/** …ou, sans durée connue, par séance. */
export const PAST_RATE_PER_SESSION = 1;
/** Contacts voiture signalés dans la séance en cours pour être « à risque ». */
export const LIVE_MIN_CONTACTS = 3;
/** Écart (s) sous lequel la voiture est « tout près ». */
export const NEAR_S = 1.0;
/** Délai (s) avant de reparler du même pilote. */
export const COOLDOWN_S = 300;
/** Sous cette vitesse (m/s), pas d'écart en temps fiable (stands, tête-à-queue). */
export const MIN_SPEED_MS = 15;

export type RiskReason = "past" | "session";

/**
 * Premier tour d'une course (aucune voiture ne l'a encore bouclé) : les contacts
 * y sont souvent subis dans le peloton, ni comptés ni annoncés.
 */
export function raceFirstLap(data: {
  session: { session: number } | null;
  standings: ReadonlyArray<{ total_laps: number }>;
}): boolean {
  if (!data.session || data.session.session < 10) return false;
  return !data.standings.some((s) => s.total_laps >= 1);
}

/** Le passé du pilote suffit-il à le dire « touche souvent » ? */
export function frequentInPast(h: PastContacts | undefined): boolean {
  if (!h || h.car_contacts < PAST_MIN_CONTACTS) return false;
  if (h.hours >= 0.5) return h.car_contacts / h.hours >= PAST_RATE_PER_H;
  return h.sessions > 0 && h.car_contacts / h.sessions >= PAST_RATE_PER_SESSION;
}

export interface TrackCar {
  driver: string;
  is_player: boolean;
  in_pits: boolean;
  in_garage?: boolean;
  finish_status: number;
  lap_dist: number;
}

export interface NearCar {
  driver: string;
  /** Écart en temps : > 0 devant le joueur, < 0 derrière. */
  gapS: number;
}

/** Voitures en piste à moins de `nearS` du joueur (écart physique dans le tour). */
export function carsNear(cars: readonly TrackCar[], speedMs: number, trackLength: number, nearS = NEAR_S): NearCar[] {
  const me = cars.find((c) => c.is_player);
  if (!me || !(trackLength > 0) || !(speedMs >= MIN_SPEED_MS)) return [];
  const out: NearCar[] = [];
  for (const c of cars) {
    if (c.is_player || c.in_pits || c.in_garage || c.finish_status !== 0 || !c.driver) continue;
    let d = c.lap_dist - me.lap_dist;
    if (d > trackLength / 2) d -= trackLength;
    else if (d < -trackLength / 2) d += trackLength;
    const gapS = d / speedMs;
    if (Math.abs(gapS) <= nearS) out.push({ driver: c.driver, gapS });
  }
  return out.sort((a, b) => Math.abs(a.gapS) - Math.abs(b.gapS));
}

export interface RiskCall {
  driver: string;
  ahead: boolean;
  /** Écart en temps au moment de l'annonce (> 0 devant). */
  gapS: number;
  reason: RiskReason;
}

export class RiskyDriverWatch {
  private past = new Map<string, PastContacts>();
  private live = new Map<string, number>();
  private seen = new Set<string>();
  private lastCall = new Map<string, number>();

  /** Nouvelle séance : contacts en direct et délais oubliés (le passé reste). */
  reset(): void {
    this.live.clear();
    this.seen.clear();
    this.lastCall.clear();
  }

  setHistory(rows: readonly PastContacts[]): void {
    for (const r of rows) this.past.set(r.name.trim(), r);
  }

  hasHistory(name: string): boolean {
    return this.past.has(name.trim());
  }

  /**
   * Contact voiture signalé en direct par `driver` (une ligne n'arrive qu'une fois ;
   * `key` évite tout de même de compter deux fois la même).
   */
  noteContact(driver: string, key?: string): void {
    const name = driver.trim();
    if (!name) return;
    if (key) {
      if (this.seen.has(key)) return;
      this.seen.add(key);
    }
    this.live.set(name, (this.live.get(name) ?? 0) + 1);
  }

  reason(name: string): RiskReason | null {
    const n = name.trim();
    if ((this.live.get(n) ?? 0) >= LIVE_MIN_CONTACTS) return "session";
    return frequentInPast(this.past.get(n)) ? "past" : null;
  }

  /** Voiture à risque la plus proche à annoncer maintenant, sinon `null`. */
  update(nowS: number, near: readonly NearCar[]): RiskCall | null {
    for (const c of near) {
      const why = this.reason(c.driver);
      if (!why) continue;
      const last = this.lastCall.get(c.driver);
      if (last != null && nowS - last < COOLDOWN_S) continue;
      this.lastCall.set(c.driver, nowS);
      return { driver: c.driver, ahead: c.gapS > 0, gapS: c.gapS, reason: why };
    }
    return null;
  }
}
