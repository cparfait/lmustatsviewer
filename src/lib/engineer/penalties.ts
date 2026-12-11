/**
 * Pénalités et limites de piste (module pur, horloge en paramètre).
 *
 * Trois sources, croisées :
 *  - le compteur de pénalités du scoring (`num_penalties`) : une de plus = une
 *    pénalité reçue, une de moins = une pénalité **purgée** ;
 *  - le centre de messages du jeu (`gameMessages.ts`) : type et cause exacts ;
 *  - le compteur de limites de piste de la mémoire native LMU (`track_limits`,
 *    `track_limits_per_penalty`) ;
 *  - (réglage, désactivé par défaut) les pénalités en attente lues sur le flux
 *    « interface » du jeu (`ui_penalties`) : quand le centre de messages se tait,
 *    la catégorie qui vient d'augmenter donne le type à la place de l'annonce
 *    générique.
 *
 * Le message du jeu et la hausse du compteur n'arrivent pas toujours dans la même
 * trame : la hausse attend `TYPE_WAIT_S` un message typé avant de se rabattre sur
 * l'annonce générique « pénalité reçue ».
 */

import type { GameMsg, PenaltyCause, PenaltyType } from "./gameMessages";

/** Délai d'attente d'un message typé après une hausse du compteur (s). */
export const TYPE_WAIT_S = 1.5;
/** Un message typé arrivé jusqu'à ce délai avant la hausse s'y rattache (s). */
const TYPE_BEFORE_S = 3;

/** Pénalités en attente du joueur selon le flux « interface » du jeu. */
export interface UiPenaltyCounts {
  drive_through: number;
  stop_go: number;
  time: number;
}

/** Catégorie qui vient d'augmenter entre deux lectures du flux (sinon `null`). */
export function uiPenaltyRise(prev: UiPenaltyCounts | null, cur: UiPenaltyCounts | null): PenaltyType | null {
  if (!cur) return null;
  const p = prev ?? { drive_through: 0, stop_go: 0, time: 0 };
  if (cur.stop_go > p.stop_go) return "stopGo";
  if (cur.drive_through > p.drive_through) return "driveThrough";
  if (cur.time > p.time) return "time";
  return null;
}

/**
 * Limites de piste projetées : au rythme des coupures depuis le départ, le compteur
 * atteindra-t-il le seuil de pénalité avant l'arrivée ? Faux sans assez de recul
 * (moins de 3 tours ou moins de 2 coupures) ou si les tours restants sont inconnus.
 */
/**
 * Pas de limites de piste → points affichés par le jeu. La mémoire native donne
 * `mTrackLimitsSteps` = points × `mTrackLimitsStepsPerPoint` : sans le facteur
 * (0 = inconnu, ancienne version du jeu), on garde les pas tels quels.
 */
export function trackLimitPoints(steps: number, perPoint: number | undefined): number {
  return perPoint != null && perPoint > 0 ? steps / perPoint : steps;
}

/** Points de limites de piste lisibles : 2 décimales au plus, sans zéros inutiles (0.25, 1.5, 3). */
export function fmtLimitPoints(points: number): string {
  return String(Math.round(points * 100) / 100);
}

export function limitsOnPace(count: number, max: number, lapsDone: number, lapsLeft: number | null): boolean {
  if (lapsLeft == null || lapsLeft <= 0 || lapsDone < 3 || count < 2 || !(max > 0) || count >= max) return false;
  return count + (count / lapsDone) * lapsLeft >= max;
}

export type PenaltyEvent =
  | { kind: "penalty"; type: PenaltyType | null; cause: PenaltyCause | null }
  | { kind: "served" }
  /** `count`/`max` en pas bruts (calculs) ; `points`/`maxPoints` en points du jeu (annonce). */
  | { kind: "trackLimits"; count: number; max: number; points: number; maxPoints: number; last: boolean };

export class PenaltyTracker {
  private count = -1;
  /** Hausse du compteur en attente d'un message typé (date de la hausse). */
  private pendingSince: number | null = null;
  /** Dernier message de pénalité reçu (pour rattacher une hausse qui suit). */
  private typed: { type: PenaltyType; cause: PenaltyCause; at: number; used: boolean } | null = null;
  private limits = -1;
  /** Dernière lecture du flux « interface » et dernière hausse vue (type, date). */
  private ui: UiPenaltyCounts | null = null;
  private uiTyped: { type: PenaltyType; at: number } | null = null;

  reset() {
    this.ui = null;
    this.uiTyped = null;
    this.count = -1;
    this.pendingSince = null;
    this.typed = null;
    this.limits = -1;
  }

  /** Pénalités en cours selon le scoring (dernière valeur vue). */
  get outstanding(): number {
    return Math.max(0, this.count);
  }

  /** Dernière pénalité typée connue (réponse « quelle pénalité ? »). */
  get lastTyped(): { type: PenaltyType; cause: PenaltyCause } | null {
    return this.typed ? { type: this.typed.type, cause: this.typed.cause } : null;
  }

  /**
   * `ui` : pénalités en attente du joueur selon le flux « interface » (`null` si
   * le réglage est coupé ou le flux muet — comportement d'avant à l'identique).
   */
  update(nowS: number, numPenalties: number, msg: GameMsg | null, ui: UiPenaltyCounts | null = null): PenaltyEvent[] {
    const out: PenaltyEvent[] = [];
    if (ui) {
      const rise = uiPenaltyRise(this.ui, ui);
      if (rise && this.ui) this.uiTyped = { type: rise, at: nowS };
      this.ui = { ...ui };
    }
    if (msg?.kind === "penalty") {
      this.typed = { type: msg.type, cause: msg.cause, at: nowS, used: false };
      // Hausse déjà vue et en attente : elle devient typée tout de suite.
      if (this.pendingSince != null) {
        this.pendingSince = null;
        this.typed.used = true;
        out.push({ kind: "penalty", type: msg.type, cause: msg.cause });
      }
    }
    if (this.count < 0) {
      this.count = numPenalties;
    } else if (numPenalties > this.count) {
      const t = this.typed;
      if (t && !t.used && nowS - t.at <= TYPE_BEFORE_S) {
        t.used = true;
        out.push({ kind: "penalty", type: t.type, cause: t.cause });
      } else {
        this.pendingSince = nowS;
      }
      this.count = numPenalties;
    } else if (numPenalties < this.count) {
      this.count = numPenalties;
      this.pendingSince = null;
      out.push({ kind: "served" });
    }
    if (this.pendingSince != null && nowS - this.pendingSince >= TYPE_WAIT_S) {
      this.pendingSince = null;
      // Pas de message du jeu : le flux « interface » donne au moins le type.
      const u = this.uiTyped;
      if (u && nowS - u.at <= TYPE_WAIT_S + TYPE_BEFORE_S) {
        this.uiTyped = null;
        out.push({ kind: "penalty", type: u.type, cause: null });
      } else {
        out.push({ kind: "penalty", type: null, cause: null });
      }
    }
    return out;
  }

  /**
   * Limites de piste (mémoire native LMU) : une annonce à chaque nouvelle
   * coupure comptée, si le seuil de pénalité est connu. `last` = une coupure de
   * même poids que la dernière atteindrait le seuil (une coupure ne vaut pas
   * toujours un pas : le jeu compte en fractions de point).
   */
  trackLimits(count: number | undefined, max: number | undefined, perPoint?: number): PenaltyEvent | null {
    if (count == null || max == null || !(max > 0)) return null;
    const prev = this.limits;
    this.limits = count;
    // Première valeur vue, ou remise à zéro (pénalité donnée, nouvelle séance).
    if (prev < 0 || count <= prev || count >= max) return null;
    return {
      kind: "trackLimits",
      count,
      max,
      points: trackLimitPoints(count, perPoint),
      maxPoints: trackLimitPoints(max, perPoint),
      last: count + (count - prev) >= max,
    };
  }
}
