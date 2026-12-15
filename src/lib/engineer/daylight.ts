/**
 * Jour, nuit, phares et gomme de la piste (module pur, testé par `radioGaps.suite.ts`).
 *
 *  - **Bascule jour / nuit** : heure du jeu (`extended.time_of_day`, `mTimeOfDay` de
 *    LMU). Nuit de 20 h 30 à 7 h. La première lecture sert de référence (rien dit en
 *    arrivant de nuit) ; une bascule tenue 30 s est dite une fois.
 *  - **Phares éteints la nuit** : nuit confirmée, hors stands, phares éteints depuis
 *    10 s, au moins 60 km/h. Une alerte, puis un seul rappel au tour suivant ; réarmé
 *    quand les phares s'allument ou au jour. Muet 60 s après l'avertissement du jeu
 *    (« phares obligatoires »), qui a sa propre annonce.
 *  - **Gomme de la piste** : `mTrackGripLevel` (0 verte … 4 saturée). Première lecture
 *    = référence ; un changement tenu 20 s est dit (monte, baisse, redevenue verte).
 *
 * L'unité de `mTimeOfDay` n'est pas documentée : une valeur ≤ 24 est lue en heures,
 * au-delà (≤ 86 400) en secondes depuis minuit. 0 = inconnu (rF2 seul, ou bloc LMU
 * absent) : jamais deviné.
 */

/** Début et fin de la nuit (heure du jeu). */
export const NIGHT_FROM_H = 20.5;
export const NIGHT_UNTIL_H = 7;
/** Bascule jour / nuit tenue avant d'être dite (s). */
export const DAYLIGHT_HOLD_S = 30;
/** Phares : vitesse minimale et durée d'extinction avant l'alerte. */
export const HEADLIGHTS_MIN_KMH = 60;
export const HEADLIGHTS_HOLD_S = 10;
/** Silence après l'avertissement « phares obligatoires » du jeu (s). */
export const HEADLIGHTS_GAME_QUIET_S = 60;
/** Alertes par nuit : la première, puis un rappel au tour suivant. */
export const HEADLIGHTS_MAX_ALERTS = 2;
/** Changement de niveau de gomme tenu avant d'être dit (s). */
export const RUBBER_HOLD_S = 20;

/** Heure du jeu (0–24, décimale), `null` si inconnue. */
export function hourOfDay(raw: number | null | undefined): number | null {
  if (raw == null || !Number.isFinite(raw) || raw <= 0) return null;
  if (raw <= 24) return raw;
  if (raw <= 86_400) return raw / 3600;
  return null;
}

export function isNightHour(h: number): boolean {
  return h >= NIGHT_FROM_H || h < NIGHT_UNTIL_H;
}

export type DaylightEvent = "nightfall" | "daybreak";

/** Bascule jour / nuit, dite une fois quand elle tient. */
export class DaylightWatch {
  private state: boolean | null = null;
  private pending: { night: boolean; since: number } | null = null;

  reset() {
    this.state = null;
    this.pending = null;
  }

  /** Nuit confirmée (`null` tant que l'heure est inconnue). */
  get night(): boolean | null {
    return this.state;
  }

  update(rawTimeOfDay: number | null | undefined, nowS: number): DaylightEvent | null {
    const h = hourOfDay(rawTimeOfDay);
    if (h == null) return null;
    const night = isNightHour(h);
    if (this.state == null) {
      this.state = night;
      return null;
    }
    if (night === this.state) {
      this.pending = null;
      return null;
    }
    if (!this.pending || this.pending.night !== night) {
      this.pending = { night, since: nowS };
      return null;
    }
    if (nowS - this.pending.since < DAYLIGHT_HOLD_S) return null;
    this.state = night;
    this.pending = null;
    return night ? "nightfall" : "daybreak";
  }
}

export interface HeadlightInput {
  nowS: number;
  lap: number;
  /** Nuit confirmée (`DaylightWatch.night`). */
  night: boolean | null;
  headlights: boolean;
  speedKmh: number;
  inPits: boolean;
}

/** Phares éteints la nuit en roulant : alerte, puis un rappel au tour suivant. */
export class HeadlightWatch {
  private offSince: number | null = null;
  private alerts = 0;
  private lastAlertLap = -1;
  private gameWarnedAt = -Infinity;

  reset() {
    this.offSince = null;
    this.alerts = 0;
    this.lastAlertLap = -1;
    this.gameWarnedAt = -Infinity;
  }

  /** Le jeu vient d'exiger les phares (son annonce suffit). */
  noteGameWarning(nowS: number) {
    this.gameWarnedAt = nowS;
  }

  update(i: HeadlightInput): boolean {
    if (i.headlights) {
      this.offSince = null;
      this.alerts = 0;
      return false;
    }
    if (i.night === false) this.alerts = 0;
    if (i.night !== true || i.inPits) {
      this.offSince = null;
      return false;
    }
    if (this.offSince == null) this.offSince = i.nowS;
    if (i.nowS - this.offSince < HEADLIGHTS_HOLD_S || i.speedKmh < HEADLIGHTS_MIN_KMH) return false;
    if (this.alerts >= HEADLIGHTS_MAX_ALERTS) return false;
    if (this.alerts > 0 && i.lap <= this.lastAlertLap) return false;
    if (i.nowS - this.gameWarnedAt < HEADLIGHTS_GAME_QUIET_S) return false;
    this.alerts++;
    this.lastAlertLap = i.lap;
    return true;
  }
}

export type RubberEvent = "up" | "down" | "green";

/** Niveau de gomme de la piste (0 verte … 4 saturée) : changement tenu, dit une fois. */
/** Niveau de gomme lisible (0 verte … 4 saturée), `null` si inconnu ou hors bornes. */
export function rubberLevel(level: number | null | undefined): 0 | 1 | 2 | 3 | 4 | null {
  if (level == null || !Number.isInteger(level) || level < 0 || level > 4) return null;
  return level as 0 | 1 | 2 | 3 | 4;
}

export class RubberWatch {
  private level: number | null = null;
  private pending: { level: number; since: number } | null = null;

  reset() {
    this.level = null;
    this.pending = null;
  }

  update(raw: number | null | undefined, nowS: number): RubberEvent | null {
    const level = rubberLevel(raw);
    if (level == null) return null;
    if (this.level == null) {
      this.level = level;
      return null;
    }
    if (level === this.level) {
      this.pending = null;
      return null;
    }
    if (!this.pending || this.pending.level !== level) {
      this.pending = { level, since: nowS };
      return null;
    }
    if (nowS - this.pending.since < RUBBER_HOLD_S) return null;
    const prev = this.level;
    this.level = level;
    this.pending = null;
    if (level === 0) return "green";
    return level > prev ? "up" : "down";
  }
}

/** Allumages comptés dans la fenêtre glissante. */
export const FLASH_WINDOW_S = 10;
/** Allumages (phares éteints → allumés) au-delà desquels on prévient. */
export const FLASH_COUNT = 4;
/** Un rappel au plus toutes les … secondes. */
export const FLASH_COOLDOWN_S = 120;

/**
 * Appels de phares répétés (directeur de course LMU 1.5 : « excessive headlight flashing ») :
 * vrai quand le pilote allume ses phares `FLASH_COUNT` fois en `FLASH_WINDOW_S` secondes, en
 * roulant hors des stands. Un appel ou deux pour signaler un dépassement ne déclenche rien.
 */
export class HeadlightFlashWatch {
  private prev: boolean | null = null;
  private ons: number[] = [];
  private lastWarnS = -Infinity;

  reset() {
    this.prev = null;
    this.ons = [];
    this.lastWarnS = -Infinity;
  }

  update(i: { nowS: number; headlights: boolean; speedKmh: number; inPits: boolean }): boolean {
    const was = this.prev;
    this.prev = i.headlights;
    if (i.inPits || i.speedKmh < 30) {
      this.ons = [];
      return false;
    }
    if (was === false && i.headlights) this.ons.push(i.nowS);
    this.ons = this.ons.filter((t) => i.nowS - t <= FLASH_WINDOW_S);
    if (this.ons.length < FLASH_COUNT || i.nowS - this.lastWarnS < FLASH_COOLDOWN_S) return false;
    this.lastWarnS = i.nowS;
    this.ons = [];
    return true;
  }
}
