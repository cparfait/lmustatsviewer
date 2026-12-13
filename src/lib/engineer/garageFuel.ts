/**
 * Plein vérifié en sortant du garage, en essais et en qualification (module pur).
 *
 * En course, le brief de grille s'en charge (`gridBrief.ts`). Hors course, le pilote
 * repart du garage avec le plein qu'il a choisi : l'ingénieur ne parle qu'en cas de
 * **manque net**, une fois par sortie du garage.
 *
 *  - Besoin : le reste de la séance (tours estimés, `StrategySnapshot.sessionLapsLeft`),
 *    plafonné à un relais minimal `MIN_RUN_LAPS` (tour de sortie, un tour lancé, tour
 *    de rentrée). Un pilote qui part volontairement léger en qualif n'est pas repris.
 *  - Autonomie : la plus courte de l'essence et de l'énergie virtuelle (`pitWindow`).
 *  - Manque net : autonomie inférieure au besoin de plus de `SHORT_MARGIN_LAPS`.
 *  - Consommation inconnue (premier tour d'un combo) : rien.
 *  - La vérification attend `SETTLE_S` après la sortie du box (valeurs du plein
 *    stabilisées), toujours dans la même sortie ; un retour au garage la réarme.
 */

/** Relais minimal (tours) : tour de sortie, un tour lancé, tour de rentrée. */
export const MIN_RUN_LAPS = 3;
/** Manque (tours) en dessous duquel on se tait. */
export const SHORT_MARGIN_LAPS = 0.5;
/** Délai après la sortie du box avant de lire le plein (s). */
export const SETTLE_S = 2;

export interface GarageFuelInput {
  /** Autonomie (tours), essence ou énergie la plus courte ; null si inconnue. */
  rangeLaps: number | null;
  limitedBy: "fuel" | "energy";
  /** Tours restants de la séance, null si inconnus. */
  sessionLapsLeft: number | null;
  /** Consommation d'essence mesurée (sinon aucune annonce). */
  consumptionKnown: boolean;
}

export type GarageFuelShort = { kind: "fuel" | "energy"; laps: number };

/** Manque net à la sortie du garage, ou null. */
export function garageFuelShort(i: GarageFuelInput): GarageFuelShort | null {
  if (!i.consumptionKnown || i.rangeLaps == null || !(i.rangeLaps >= 0)) return null;
  const need = i.sessionLapsLeft != null && i.sessionLapsLeft > 0 ? Math.min(i.sessionLapsLeft, MIN_RUN_LAPS) : MIN_RUN_LAPS;
  if (i.rangeLaps >= need - SHORT_MARGIN_LAPS) return null;
  return { kind: i.limitedBy, laps: Math.floor(i.rangeLaps * 10) / 10 };
}

/** Une vérification par sortie du garage (hors course). */
export class GarageExitWatch {
  private wasInGarage = false;
  private exitAt: number | null = null;

  reset(): void {
    this.wasInGarage = false;
    this.exitAt = null;
  }

  /**
   * Une trame. Vrai à la trame où il faut vérifier le plein (une fois par sortie).
   * `isRace` vrai : jamais (la grille s'en charge).
   */
  update(nowS: number, inGarage: boolean, isRace: boolean): boolean {
    if (isRace) {
      this.reset();
      return false;
    }
    if (inGarage) {
      this.wasInGarage = true;
      this.exitAt = null;
      return false;
    }
    if (this.wasInGarage) {
      this.wasInGarage = false;
      this.exitAt = nowS;
    }
    if (this.exitAt != null && nowS - this.exitAt >= SETTLE_S) {
      this.exitAt = null;
      return true;
    }
    return false;
  }
}
