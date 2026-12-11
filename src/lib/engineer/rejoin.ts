/**
 * Retour en piste après une sortie : « voiture qui arrive, attends » (module pur).
 *
 * Le joueur est arrêté ou au ralenti en piste (hors stands) depuis `OFF_HOLD_S` : il
 * va repartir. Si une voiture arrive derrière, nettement plus vite, et sera là dans
 * moins de `WARN_ETA_S`, l'ingénieur prévient — une fois par épisode. L'épisode se
 * termine quand le joueur a repris de la vitesse (`CLEAR_SPEED_MS`).
 *
 * La vitesse des autres voitures vient de l'avance de leur distance sur le tour
 * entre deux trames (le classement ne donne pas leur vitesse).
 */

/** En dessous (m/s, ≈ 50 km/h) : arrêté ou au ralenti. */
export const OFF_SPEED_MS = 14;
/** Durée au ralenti avant de surveiller l'arrivée (s). */
export const OFF_HOLD_S = 2;
/** Au-dessus (m/s, ≈ 90 km/h) : le joueur est reparti, l'épisode est fini. */
export const CLEAR_SPEED_MS = 25;
/** Regard en arrière (m). */
export const WARN_BEHIND_M = 400;
/** Préavis maximal (s). */
export const WARN_ETA_S = 6;
/** Écart de vitesse minimal pour parler d'une voiture « qui arrive » (m/s). */
const CLOSING_MS = 8;

export interface RejoinCar {
  id?: number;
  driver: string;
  is_player: boolean;
  in_pits: boolean;
  /** Garée au garage : jamais « une voiture qui arrive ». */
  in_garage?: boolean;
  finish_status: number;
  lap_dist: number;
}

/**
 * Saut de position (m) minimal en une trame : téléportation (retour au garage, sortie du
 * garage, chargement), pas une vitesse. Sans ce garde, une voiture renvoyée au garage
 * passait pour une voiture lancée derrière le joueur seul en piste (retour de Cris,
 * qualif du 2026-12-10).
 */
const JUMP_M = 60;

export class RejoinWatch {
  private cars = new Map<string, { dist: number; t: number; v: number }>();
  private slowSince: number | null = null;
  private said = false;
  /** Voiture qui a déclenché la dernière alerte (journal). */
  last: { driver: string; behindM: number; closingMs: number; lapDist: number } | null = null;

  reset(): void {
    this.cars.clear();
    this.slowSince = null;
    this.said = false;
  }

  /** Vrai quand il faut dire « voiture qui arrive, attends ». */
  update(nowS: number, cars: readonly RejoinCar[], speedMs: number, trackLength: number): boolean {
    const L = trackLength;
    const me = cars.find((c) => c.is_player);
    // Vitesse des autres voitures (lissée), mise à jour à chaque trame.
    for (const c of cars) {
      if (c.is_player) continue;
      const key = c.id != null ? `#${c.id}` : c.driver;
      const prev = this.cars.get(key);
      let v = prev?.v ?? 0;
      if (c.in_pits || c.in_garage) v = 0;
      else if (prev && nowS > prev.t && L > 0) {
        let dd = c.lap_dist - prev.dist;
        if (dd < -L / 2) dd += L;
        else if (dd > L / 2) dd -= L;
        const dt = nowS - prev.t;
        const inst = dd / dt;
        // Saut : plus de `JUMP_M`, et plus que ce qu'une voiture couvre à ~340 km/h en dt.
        if (Math.abs(dd) > Math.max(JUMP_M, 95 * dt) || inst < 0 || inst >= 120) v = 0; // saut : vitesse inconnue, on repart de zéro
        else v = prev.v ? prev.v * 0.6 + inst * 0.4 : inst;
      }
      this.cars.set(key, { dist: c.lap_dist, t: nowS, v });
    }
    if (!me || me.in_pits || !(L > 0)) {
      this.slowSince = null;
      return false;
    }
    if (speedMs >= CLEAR_SPEED_MS) {
      this.slowSince = null;
      this.said = false;
      return false;
    }
    if (speedMs >= OFF_SPEED_MS) return false;
    if (this.slowSince == null) this.slowSince = nowS;
    if (this.said || nowS - this.slowSince < OFF_HOLD_S) return false;
    for (const c of cars) {
      if (c.is_player || c.in_pits || c.in_garage || c.finish_status !== 0) continue;
      const v = this.cars.get(c.id != null ? `#${c.id}` : c.driver)?.v ?? 0;
      let behind = me.lap_dist - c.lap_dist;
      if (behind < 0) behind += L;
      if (behind <= 0 || behind > WARN_BEHIND_M) continue;
      const closing = v - speedMs;
      if (closing < CLOSING_MS) continue;
      if (behind / closing <= WARN_ETA_S) {
        this.said = true;
        this.last = { driver: c.driver, behindM: behind, closingMs: closing, lapDist: c.lap_dist };
        return true;
      }
    }
    return false;
  }
}

/** Clés qui passent encore quand le pilote a coupé les annonces en voiture (« tais-toi »). */
export const MUTED_PASS_KEYS: ReadonlySet<string> = new Set(["rejoin:wait"]);

/**
 * Coupure en voiture : seule l'alerte « attends, voiture qui arrive » reste (sécurité
 * au retour en piste, comme un ingénieur qui parle malgré la consigne de silence).
 */
export function mutedPass<T extends { key: string }>(cands: T[], safetyOnly: boolean): T[] {
  return safetyOnly ? cands.filter((c) => MUTED_PASS_KEYS.has(c.key)) : cands;
}
