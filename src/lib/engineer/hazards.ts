/**
 * Dangers devant, sur la piste (module pur, horloge en paramètre).
 *
 * Le jaune du jeu dit « attention » sans dire où. Le classement donne la position de
 * chaque voiture sur le tour et son écart latéral au centre de la piste ; le flux
 * d'événements du jeu donne les gros contacts. On en tire quatre annonces :
 *
 *  - **voiture arrêtée** : une voiture en piste (pas aux stands, pas arrivée) qui
 *    n'avance plus depuis `STOPPED_S`, atteinte dans moins de `WARN_S`. Hors de la piste
 *    (bac, herbe), l'annonce le dit : c'est moins pressant qu'un obstacle en trajectoire.
 *    Une fois dite, la voiture n'est réarmée qu'après avoir roulé `REARM_ROLL_M` (une
 *    épave qui se traîne n'est pas redite), et au plus `MAX_STOPPED_PER_CAR` fois ;
 *  - **voiture hors piste** qui roule : à plus de `OFF_EXCESS_M` au-delà du bord pendant
 *    `OFF_HOLD_S`, à moins de `OFF_RANGE_M` devant. Elle peut revenir en travers ;
 *  - **accident** : gros contact (`CRASH_CONTACT`) d'une autre voiture. On attend
 *    jusqu'à `CRASH_WAIT_S` qu'elle soit à portée (min(`CRASH_RANGE_M`, L/3)) ; si elle
 *    repart à vive allure, rien n'est dit ;
 *  - **c'est reparti** : les voitures d'un danger annoncé roulent de nouveau (ou sont
 *    aux stands, ou ont disparu) alors que le joueur n'y est pas encore.
 *
 * Une zone (`GROUP_M`) déjà annoncée n'est pas redite par un autre type de danger.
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
/** Deux voitures à moins de cette distance forment un seul accident (m). */
export const GROUP_M = 150;

/** Une voiture déjà annoncée arrêtée doit avoir roulé autant pour être redite (m). */
export const REARM_ROLL_M = 500;
/** Annonces « arrêtée » au plus par voiture et par séance. */
export const MAX_STOPPED_PER_CAR = 2;

/** Au-delà du bord de piste (m) : la voiture est sortie. */
export const OFF_EXCESS_M = 6;
/** … tenu ce temps (s). */
export const OFF_HOLD_S = 0.4;
/** Portée de l'annonce de sortie de piste (m). */
export const OFF_RANGE_M = 500;
/** Revenue en piste depuis ce délai : réarmée (s). */
const OFF_REARM_S = 5;
/** Plafonds : par voiture et par séance. */
export const MAX_OFF_PER_CAR = 2;
export const MAX_OFF_PER_SESSION = 12;
/** Bord de piste plus proche que ça du centre : donnée inexploitable (m). */
const MIN_EDGE_M = 1;
/** Écart au-delà du bord pour dire « arrêtée hors piste » plutôt qu'« en piste » (m). */
const STOPPED_OFF_M = 1;

/** Contact d'une autre voiture jugé comme un accident (magnitude du jeu). */
export const CRASH_CONTACT = 2000;
/** Délai d'attente d'un accident avant de l'oublier (s). */
export const CRASH_WAIT_S = 30;
/** Portée maximale de l'annonce d'accident (m), et au plus un tiers de tour. */
export const CRASH_RANGE_M = 1500;
/** Vitesse d'une voiture « repartie » (m/s, ≈ 60 km/h). */
export const ROLLING_MS = 60 / 3.6;
/** Vitesse tenue ce temps pour dire qu'elle est repartie (s). */
const ROLLING_HOLD_S = 1;
/** Grâce après un contact avant de juger qu'elle continue sans mal (s). */
const CRASH_GRACE_S = 1;

/** « C'est reparti » : le joueur doit être encore à cette distance de la zone (m)… */
export const CLEAR_MIN_AHEAD_M = 100;
/** … et l'annonce du danger dater de moins de ce délai (s). */
export const CLEAR_WITHIN_S = 45;
/** Voiture absente du classement depuis ce délai : considérée partie (s). */
const GONE_S = 2;

export interface HazardCar {
  id?: number;
  driver: string;
  vehicle_class?: string;
  is_player: boolean;
  in_pits: boolean;
  finish_status: number;
  lap_dist: number;
  path_lateral?: number;
  track_edge?: number;
}

/** Portée de `slowAhead` (m), et au plus un demi-tour. */
export const SLOW_RANGE_M = 1500;
/** Suivi minimal avant de juger une voiture lente (s). */
export const SLOW_KNOWN_S = 1;

/** Voiture lente ou arrêtée devant (`HazardWatch.slowAhead`). */
export interface SlowCar {
  driver: string;
  cls?: string;
  aheadM: number;
  speedKmh: number;
  /** Immobile depuis `STOPPED_S`. */
  stopped: boolean;
  offTrack: boolean | null;
  lateral?: number;
  edge?: number;
}

export type HazardKind = "stopped" | "offTrack" | "crash" | "clear";

export interface HazardEvent {
  kind: HazardKind;
  driver: string;
  /** Classe de la voiture en cause (brute), si connue. */
  cls?: string;
  /** Distance jusqu'au danger (m). */
  aheadM: number;
  /** Position du danger sur le tour (m), pour nommer le virage. */
  atDist: number;
  /** Voitures arrêtées au même endroit (« stopped » seulement). */
  count: number;
  /** Voiture arrêtée hors de la piste (bac, herbe) ; null si on ne sait pas. */
  offTrack?: boolean | null;
  /** Position latérale et bord de piste de la voiture en cause (côté : `lateralSign.ts`). */
  lateral?: number;
  edge?: number;
}

interface Track {
  /** Ancre d'immobilité. */
  dist: number;
  since: number;
  /** Dernière position vue, pour la vitesse. */
  lastDist: number;
  lastAt: number;
  speedMs: number;
  fastSince: number | null;
  seenAt: number;
  /** Annonce « arrêtée » en cours (non réarmée). */
  said: boolean;
  saidCount: number;
  /** Distance roulée depuis la dernière annonce « arrêtée » (m). */
  rolledM: number;
  offSince: number | null;
  offBackSince: number | null;
  offArmed: boolean;
  offCount: number;
  /** Gros contact en attente (heure du contact). */
  hitAt: number | null;
  inPits: boolean;
  /** Première trame vue (s) : sa vitesse n'est connue qu'après. */
  bornAt: number;
  /** Dernière ligne du classement vue (lecture seule, overlay `slowAhead`). */
  car: HazardCar;
}

interface Zone {
  at: number;
  saidAt: number;
  ids: string[];
  cleared: boolean;
}

/** Hors de la piste au-delà du bord (m), null si la donnée manque. */
export function beyondEdge(c: Pick<HazardCar, "path_lateral" | "track_edge">): number | null {
  if (c.path_lateral == null || c.track_edge == null) return null;
  const edge = Math.abs(c.track_edge);
  if (!(edge >= MIN_EDGE_M) || !Number.isFinite(c.path_lateral)) return null;
  return Math.abs(c.path_lateral) - edge;
}

function lateralOf(c: HazardCar): { lateral?: number; edge?: number } {
  return c.path_lateral != null && c.track_edge != null ? { lateral: c.path_lateral, edge: c.track_edge } : {};
}

export class HazardWatch {
  private cars = new Map<string, Track>();
  private zones: Zone[] = [];
  private offSession = 0;

  reset(): void {
    this.cars.clear();
    this.zones = [];
    this.offSession = 0;
  }

  /** Gros contact d'une autre voiture (flux d'événements du jeu). */
  noteContact(nowS: number, car: { id?: number | null; driver?: string }, magnitude: number): void {
    if (!(magnitude >= CRASH_CONTACT)) return;
    const key = car.id != null ? `#${car.id}` : car.driver;
    if (!key) return;
    const tr = this.cars.get(key);
    if (tr) tr.hitAt = nowS;
  }

  update(nowS: number, cars: readonly HazardCar[], trackLength: number, playerSpeedMs: number): HazardEvent[] {
    const L = trackLength;
    const me = cars.find((c) => c.is_player);
    const seen = new Set<string>();
    const tracked: { c: HazardCar; key: string; tr: Track }[] = [];
    for (const c of cars) {
      if (c.is_player) continue;
      const key = c.id != null ? `#${c.id}` : c.driver;
      seen.add(key);
      let tr = this.cars.get(key);
      if (!tr) {
        tr = {
          dist: c.lap_dist, since: nowS, lastDist: c.lap_dist, lastAt: nowS, speedMs: 0, fastSince: null, seenAt: nowS,
          said: false, saidCount: 0, rolledM: 0, offSince: null, offBackSince: null, offArmed: true, offCount: 0, hitAt: null, inPits: c.in_pits,
          bornAt: nowS, car: c,
        };
        this.cars.set(key, tr);
        continue;
      }
      // Vitesse : progression sur le tour depuis la dernière trame (tour bouclé compris).
      const dt = nowS - tr.lastAt;
      if (dt > 0) {
        let d = c.lap_dist - tr.lastDist;
        if (L > 0 && d < -L / 2) d += L;
        if (L > 0 && d > L / 2) d -= L;
        if (dt < 5) tr.speedMs = Math.max(0, d) / dt;
        if (d > 0 && tr.said) tr.rolledM += d;
        tr.lastDist = c.lap_dist;
        tr.lastAt = nowS;
      }
      tr.seenAt = nowS;
      tr.inPits = c.in_pits;
      tr.car = c;
      if (tr.speedMs >= ROLLING_MS) tr.fastSince ??= nowS;
      else tr.fastSince = null;
      if (tr.said && tr.rolledM >= REARM_ROLL_M && tr.saidCount < MAX_STOPPED_PER_CAR) tr.said = false;
      const moved = Math.abs(c.lap_dist - tr.dist) > STILL_M;
      if (moved || c.in_pits || c.finish_status !== 0) {
        tr.dist = c.lap_dist;
        tr.since = nowS;
      }
      tracked.push({ c, key, tr });
    }
    for (const [key, tr] of this.cars) if (!seen.has(key) && nowS - tr.seenAt > 60) this.cars.delete(key);

    const out: HazardEvent[] = [];
    const playerOk = !!me && !me.in_pits && L > 0 && playerSpeedMs >= MIN_PLAYER_MS;
    const aheadOf = (d: number) => {
      let a = d - (me?.lap_dist ?? 0);
      if (a < 0) a += L;
      return a;
    };

    // ── C'est reparti : zones annoncées dont toutes les voitures sont reparties ──
    for (const z of this.zones) {
      if (z.cleared || nowS - z.saidAt > CLEAR_WITHIN_S) continue;
      const gone = z.ids.every((k) => {
        const tr = this.cars.get(k);
        if (!tr || nowS - tr.seenAt > GONE_S || tr.inPits) return true;
        return tr.fastSince != null && nowS - tr.fastSince >= ROLLING_HOLD_S;
      });
      if (!gone) continue;
      z.cleared = true;
      if (!playerOk) continue;
      const a = aheadOf(z.at);
      if (a >= CLEAR_MIN_AHEAD_M && a <= L / 2) out.push({ kind: "clear", driver: "", aheadM: a, atDist: z.at, count: 0 });
    }
    this.zones = this.zones.filter((z) => nowS - z.saidAt <= CLEAR_WITHIN_S + 30);

    if (!playerOk) {
      // Sorties de piste : l'état suit la voiture même quand le joueur ne roule pas.
      for (const { c, tr } of tracked) this.trackOff(nowS, c, tr);
      return out;
    }
    const zoneNear = (d: number) =>
      this.zones.some((z) => {
        const x = Math.abs(z.at - d);
        return Math.min(x, L - x) <= GROUP_M;
      });
    const addZone = (at: number, keys: string[], nowAt: number) => this.zones.push({ at, saidAt: nowAt, ids: keys, cleared: false });

    // ── Accident : gros contact, voiture lente à portée ──
    const crashRange = Math.min(CRASH_RANGE_M, L / 3);
    let crash: { c: HazardCar; key: string; tr: Track; ahead: number } | null = null;
    for (const t of tracked) {
      const { c, tr } = t;
      if (tr.hitAt == null) continue;
      const age = nowS - tr.hitAt;
      const fine = tr.fastSince != null && nowS - tr.fastSince >= ROLLING_HOLD_S && age > CRASH_GRACE_S + ROLLING_HOLD_S;
      if (age > CRASH_WAIT_S || c.in_pits || fine || tr.said) {
        tr.hitAt = null;
        continue;
      }
      if (tr.speedMs >= ROLLING_MS) continue;
      const ahead = aheadOf(c.lap_dist);
      if (ahead > crashRange || ahead / playerSpeedMs < TOO_LATE_S) continue;
      if (!crash || ahead < crash.ahead) crash = { ...t, ahead };
    }
    if (crash) {
      crash.tr.hitAt = null;
      if (!zoneNear(crash.c.lap_dist)) {
        // L'accident vaut annonce d'arrêt pour cette voiture : pas de doublon 3 s plus tard.
        crash.tr.said = true;
        crash.tr.saidCount++;
        crash.tr.rolledM = 0;
        addZone(crash.c.lap_dist, [crash.key], nowS);
        out.push({ kind: "crash", driver: crash.c.driver, cls: crash.c.vehicle_class, aheadM: crash.ahead, atDist: crash.c.lap_dist, count: 1, ...lateralOf(crash.c) });
      }
    }

    // ── Voiture arrêtée ──
    let stop: { c: HazardCar; key: string; tr: Track; ahead: number } | null = null;
    for (const t of tracked) {
      const { c, tr } = t;
      if (tr.said || c.in_pits || c.finish_status !== 0 || nowS - tr.since < STOPPED_S) continue;
      const ahead = aheadOf(c.lap_dist);
      const eta = ahead / playerSpeedMs;
      if (eta > WARN_S || eta < TOO_LATE_S) continue;
      // Déjà couverte par une zone annoncée : dite avec elle.
      if (zoneNear(c.lap_dist)) {
        tr.said = true;
        tr.saidCount++;
        tr.rolledM = 0;
        continue;
      }
      // Seule la plus proche est retenue ; les autres, plus loin, restent à dire.
      if (!stop || ahead < stop.ahead) stop = { ...t, ahead };
    }
    if (stop) {
      // Épaves groupées : toutes les voitures immobiles près de la première.
      const at = stop.c.lap_dist;
      const keys: string[] = [];
      for (const { key, tr } of tracked) {
        if (nowS - tr.since < STOPPED_S || tr.inPits) continue;
        const d = Math.abs(tr.dist - at);
        if (Math.min(d, L - d) <= GROUP_M) {
          keys.push(key);
          tr.said = true;
          tr.saidCount++;
          tr.rolledM = 0;
        }
      }
      stop.tr.said = true;
      if (!keys.includes(stop.key)) {
        stop.tr.saidCount++;
        stop.tr.rolledM = 0;
      }
      const off = beyondEdge(stop.c);
      addZone(at, keys.length ? keys : [stop.key], nowS);
      out.push({
        kind: "stopped",
        driver: stop.c.driver,
        cls: stop.c.vehicle_class,
        aheadM: stop.ahead,
        atDist: at,
        count: Math.max(1, keys.length),
        offTrack: off == null ? null : off > STOPPED_OFF_M,
        ...lateralOf(stop.c),
      });
    }

    // ── Voiture hors piste qui roule ──
    let off: { c: HazardCar; key: string; ahead: number } | null = null;
    for (const t of tracked) {
      const { c, tr } = t;
      if (!this.trackOff(nowS, c, tr)) continue;
      const ahead = aheadOf(c.lap_dist);
      if (ahead > OFF_RANGE_M || ahead / playerSpeedMs < TOO_LATE_S) continue;
      if (this.offSession >= MAX_OFF_PER_SESSION || tr.offCount >= MAX_OFF_PER_CAR || zoneNear(c.lap_dist)) continue;
      tr.offArmed = false;
      tr.offCount++;
      this.offSession++;
      if (!off || ahead < off.ahead) off = { c, key: t.key, ahead };
    }
    if (off) {
      addZone(off.c.lap_dist, [off.key], nowS);
      out.push({ kind: "offTrack", driver: off.c.driver, cls: off.c.vehicle_class, aheadM: off.ahead, atDist: off.c.lap_dist, count: 1, ...lateralOf(off.c) });
    }
    return out;
  }

  /**
   * Voitures lentes ou arrêtées devant, de la plus proche à la plus loin (overlay
   * « Direction de course »). Lecture seule de l'état tenu par `update` : aucune annonce
   * n'est consommée ni réarmée. Une voiture n'est jugée qu'après `SLOW_KNOWN_S` de suivi
   * (sa vitesse n'est pas connue à la première trame).
   */
  slowAhead(nowS: number, playerLapDist: number, trackLength: number, rangeM = SLOW_RANGE_M, max = 3): SlowCar[] {
    const L = trackLength;
    if (!(L > 0)) return [];
    const range = Math.min(rangeM, L / 2);
    const out: SlowCar[] = [];
    for (const tr of this.cars.values()) {
      const c = tr.car;
      if (c.is_player || tr.inPits || c.finish_status !== 0) continue;
      if (nowS - tr.seenAt > GONE_S || nowS - tr.bornAt < SLOW_KNOWN_S) continue;
      if (tr.speedMs >= ROLLING_MS) continue;
      let ahead = c.lap_dist - playerLapDist;
      if (ahead < 0) ahead += L;
      if (ahead <= 0 || ahead > range) continue;
      const off = beyondEdge(c);
      out.push({
        driver: c.driver,
        cls: c.vehicle_class,
        aheadM: ahead,
        speedKmh: tr.speedMs * 3.6,
        stopped: nowS - tr.since >= STOPPED_S,
        offTrack: off == null ? null : off > STOPPED_OFF_M,
        ...lateralOf(c),
      });
    }
    return out.sort((a, b) => a.aheadM - b.aheadM).slice(0, max);
  }

  /**
   * Un danger a-t-il été annoncé près de ce point du tour depuis moins de `withinS` ?
   * Le jaune de secteur se tait alors : l'épave a déjà été dite, plus précisément.
   */
  announcedNear(atDist: number, nowS: number, trackLength: number, withinS = 30, rangeM = 300): boolean {
    const L = trackLength;
    return this.zones.some((z) => {
      if (nowS - z.saidAt > withinS) return false;
      const x = Math.abs(z.at - atDist);
      return (L > 0 ? Math.min(x, L - x) : x) <= rangeM;
    });
  }

  /** Suit l'état « hors piste » d'une voiture ; vrai si la sortie est confirmée et armée. */
  private trackOff(nowS: number, c: HazardCar, tr: Track): boolean {
    const x = beyondEdge(c);
    if (x == null || c.in_pits) {
      tr.offSince = null;
      return false;
    }
    if (x >= OFF_EXCESS_M) {
      tr.offBackSince = null;
      tr.offSince ??= nowS;
      // Une voiture immobile hors piste relève de « arrêtée », pas de « sortie ».
      return tr.offArmed && nowS - tr.offSince >= OFF_HOLD_S && tr.speedMs >= 5;
    }
    tr.offSince = null;
    if (!tr.offArmed) {
      tr.offBackSince ??= nowS;
      if (nowS - tr.offBackSince >= OFF_REARM_S) tr.offArmed = true;
    }
    return false;
  }
}
