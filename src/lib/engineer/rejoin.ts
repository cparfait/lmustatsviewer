/**
 * Retour en piste après une sortie : « voiture qui arrive, attends » (module pur).
 *
 * Le joueur est arrêté ou au ralenti en piste (hors stands) depuis `OFF_HOLD_S` : il
 * va repartir. Si une voiture arrive derrière, nettement plus vite, et sera là dans
 * moins de `WARN_ETA_S`, l'ingénieur prévient — une fois par épisode. L'épisode se
 * termine quand le joueur a repris de la vitesse (`CLEAR_SPEED_MS`).
 *
 * Après un « attends », et seulement après : « c'est bon, vas-y » une fois, quand la
 * voiture annoncée n'est plus derrière (passée, ou rentrée aux stands) et qu'aucune
 * autre ne remplit les conditions de l'alerte, le tout tenu `GO_HOLD_S`, tant que le
 * joueur est encore arrêté ou au ralenti (`goNow`).
 *
 * La vitesse des autres voitures vient de l'avance de leur distance sur le tour (le
 * classement ne donne pas leur vitesse), mesurée sur `SPEED_WINDOW_S` et tenue sur deux
 * mesures : d'une trame à l'autre, un petit saut de position en ligne ou deux trames
 * rapprochées donnaient une voiture à 399 km/h (séance de Cris du 2026-12-31).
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
/**
 * Voiture proche derrière (m), en mouvement et pas plus lente que le joueur : trop lente
 * pour un « attends », mais jamais « voie libre ».
 */
export const NEAR_BEHIND_M = 60;
const NEAR_MOVING_MS = 2;
/** « C'est bon, vas-y » : fenêtre vide tenue au moins ce temps (s) après un « attends ». */
export const GO_HOLD_S = 0.5;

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
/** Durée d'une mesure de vitesse (s). */
const SPEED_WINDOW_S = 0.25;
/** Vitesse maximale retenue (m/s, 360 km/h) ; à partir de `ABSURD_MS`, c'est un saut. */
const MAX_SPEED_MS = 100;
const ABSURD_MS = 120;

interface CarTrack {
  dist: number;
  t: number;
  /** Mesure en cours : début et distance parcourue depuis. */
  fromT: number;
  moved: number;
  /** Mesure précédente ; null après un saut ou à l'arrivée de la voiture. */
  last: number | null;
  /** Vitesse retenue : la plus basse des deux dernières mesures (0 = inconnue). */
  v: number;
}

/** Retour en piste vu par l'overlay : attendre (voiture qui arrive) ou voie libre. */
export type RejoinView =
  | { kind: "wait"; driver: string; behindM: number | null; etaS: number | null }
  | { kind: "clear" };

export class RejoinWatch {
  private cars = new Map<string, CarTrack>();
  private slowSince: number | null = null;
  private said = false;
  /** Clé de la voiture annoncée par le dernier « attends ». */
  private warnedKey: string | null = null;
  /** Début de la fenêtre vide après « attends » (s). */
  private clearSince: number | null = null;
  private goSaid = false;
  /** Vrai à la trame où il faut dire « c'est bon, vas-y » (lu après `update`). */
  goNow = false;
  /**
   * État pour l'overlay (lecture seule, mis à jour par `update`) : null tant que le
   * joueur roule ; une fois arrêté ou au ralenti depuis `OFF_HOLD_S`, « attends » avec la
   * voiture qui arrive (ou celle déjà annoncée, encore derrière), rien si une autre roule
   * juste derrière (`NEAR_BEHIND_M`), sinon « voie libre ».
   * Mêmes seuils que la voix : l'écran et l'ingénieur disent la même chose.
   */
  view: RejoinView | null = null;
  /** Voiture qui a déclenché la dernière alerte (journal). */
  last: { driver: string; behindM: number; closingMs: number; lapDist: number } | null = null;

  reset(): void {
    this.cars.clear();
    this.slowSince = null;
    this.endEpisode();
  }

  private endEpisode(): void {
    this.said = false;
    this.warnedKey = null;
    this.clearSince = null;
    this.goSaid = false;
  }

  /** Vitesse d'une autre voiture, suivie à chaque trame. */
  private track(c: RejoinCar, nowS: number, L: number): void {
    const key = c.id != null ? `#${c.id}` : c.driver;
    const p = this.cars.get(key);
    const restart = () => this.cars.set(key, { dist: c.lap_dist, t: nowS, fromT: nowS, moved: 0, last: null, v: 0 });
    if (!p || c.in_pits || c.in_garage || !(L > 0)) return void restart();
    if (nowS <= p.t) return;
    let dd = c.lap_dist - p.dist;
    if (dd < -L / 2) dd += L;
    else if (dd > L / 2) dd -= L;
    // Saut : plus de `JUMP_M`, et plus que ce qu'une voiture couvre à ~340 km/h entre les trames.
    if (Math.abs(dd) > Math.max(JUMP_M, 95 * (nowS - p.t))) return void restart();
    p.dist = c.lap_dist;
    p.t = nowS;
    p.moved += dd;
    const dt = nowS - p.fromT;
    // Le classement arrive moins souvent que les trames : la mesure finit sur une position
    // nouvelle (ou au double du temps, voiture arrêtée), sinon elle serait fausse d'un cran.
    if (dt < SPEED_WINDOW_S || (dd === 0 && dt < 2 * SPEED_WINDOW_S)) return;
    const speed = p.moved / dt;
    if (speed < 0 || speed >= ABSURD_MS) return void restart();
    const now = Math.min(speed, MAX_SPEED_MS);
    p.v = p.last == null ? 0 : Math.min(p.last, now);
    p.last = now;
    p.fromT = nowS;
    p.moved = 0;
  }

  /** Vrai quand il faut dire « voiture qui arrive, attends ». */
  update(nowS: number, cars: readonly RejoinCar[], speedMs: number, trackLength: number): boolean {
    const L = trackLength;
    const me = cars.find((c) => c.is_player);
    this.goNow = false;
    this.view = null;
    for (const c of cars) if (!c.is_player) this.track(c, nowS, L);
    if (!me || me.in_pits || !(L > 0)) {
      this.slowSince = null;
      return false;
    }
    if (speedMs >= CLEAR_SPEED_MS) {
      this.slowSince = null;
      this.endEpisode();
      return false;
    }
    if (speedMs >= OFF_SPEED_MS) return false;
    if (this.slowSince == null) this.slowSince = nowS;
    if (nowS - this.slowSince < OFF_HOLD_S) return false;
    const keyOf = (c: RejoinCar) => (c.id != null ? `#${c.id}` : c.driver);
    const behindOf = (c: RejoinCar) => {
      let behind = me.lap_dist - c.lap_dist;
      if (behind < 0) behind += L;
      return behind;
    };
    let threat: { c: RejoinCar; behind: number; closing: number } | null = null;
    let warnedBehind = false;
    let near = false;
    for (const c of cars) {
      if (c.is_player || c.in_pits || c.in_garage || c.finish_status !== 0) continue;
      const behind = behindOf(c);
      if (behind <= 0 || behind > WARN_BEHIND_M) continue;
      if (keyOf(c) === this.warnedKey) warnedBehind = true;
      const v = this.cars.get(keyOf(c))?.v ?? 0;
      const closing = v - speedMs;
      if (behind <= NEAR_BEHIND_M && v >= NEAR_MOVING_MS && closing > -NEAR_MOVING_MS) near = true;
      if (!threat && closing >= CLOSING_MS && behind / closing <= WARN_ETA_S) threat = { c, behind, closing };
    }
    if (threat) this.view = { kind: "wait", driver: threat.c.driver, behindM: threat.behind, etaS: threat.behind / threat.closing };
    else if (warnedBehind) this.view = { kind: "wait", driver: this.last?.driver ?? "", behindM: null, etaS: null };
    else if (!near) this.view = { kind: "clear" };
    if (!this.said) {
      if (!threat) return false;
      this.said = true;
      this.warnedKey = keyOf(threat.c);
      this.clearSince = null;
      this.last = { driver: threat.c.driver, behindM: threat.behind, closingMs: threat.closing, lapDist: threat.c.lap_dist };
      return true;
    }
    // Après « attends » : « vas-y » une fois, voiture annoncée partie et fenêtre vide tenue.
    if (this.goSaid) return false;
    if (threat || warnedBehind || near) {
      this.clearSince = null;
      return false;
    }
    if (this.clearSince == null) this.clearSince = nowS;
    if (nowS - this.clearSince >= GO_HOLD_S) {
      this.goSaid = true;
      this.goNow = true;
    }
    return false;
  }
}

/** Clés qui passent encore quand le pilote a coupé les annonces en voiture (« tais-toi »). */
export const MUTED_PASS_KEYS: ReadonlySet<string> = new Set(["rejoin:wait", "rejoin:go"]);

/**
 * Coupure en voiture : seules les alertes de retour en piste (« attends, voiture qui
 * arrive », puis « c'est bon, vas-y ») restent (sécurité, comme un ingénieur qui parle
 * malgré la consigne de silence).
 */
export function mutedPass<T extends { key: string }>(cands: T[], safetyOnly: boolean): T[] {
  return safetyOnly ? cands.filter((c) => MUTED_PASS_KEYS.has(c.key)) : cands;
}
