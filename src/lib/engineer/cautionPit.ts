/**
 * Arrêt sous neutralisation : « rentre » ou « reste dehors » (module pur).
 *
 * Sous voiture de sécurité ou drapeau jaune complet, un arrêt coûte bien moins de
 * temps qu'en course. L'ingénieur annonçait l'état des stands (`frozenOrder.ts`)
 * sans dire quoi en faire. Règle, volontairement prudente :
 *  - stands fermés, ou données manquantes → rien (jamais un conseil deviné) ;
 *  - l'autonomie va au bout → « reste dehors » ;
 *  - un arrêt est encore dû → « rentre » si s'arrêter maintenant ne coûte **pas un
 *    arrêt de plus** que d'attendre la fin du relais (relais à plein connu), sinon
 *    « reste dehors ».
 * Une annonce par neutralisation, quand les stands sont ouverts.
 *
 * Autonomie critique (≤ `BOX_CRITICAL_LAPS`) avec un arrêt dû : toujours « rentre ».
 * La fenêtre d'arrêt vient de dire « Box box, carburant critique » au même seuil ; un
 * « reste dehors » juste après la contredisait (relais à plein un peu court).
 */

import { BOX_CRITICAL_LAPS, stopsNeeded } from "./pitWindow";

export type CautionAdvice = "box" | "stay";

export interface CautionPitInput {
  /** Les stands sont fermés (début de neutralisation). */
  pitsClosed: boolean;
  /** Un arrêt est encore nécessaire pour finir. */
  required: boolean;
  /** Autonomie actuelle (tours). */
  rangeLaps: number;
  /** Tours restants dans la course (null si inconnu). */
  lapsLeft: number | null;
  /** Longueur d'un relais à plein (tours), si connue. */
  fullStintLaps: number | null;
  /** Part du tour en cours déjà faite (0-1). */
  lapFrac?: number;
}

export function cautionPitAdvice(i: CautionPitInput): CautionAdvice | null {
  if (i.pitsClosed || i.lapsLeft == null || !(i.rangeLaps > 0)) return null;
  if (!i.required) return "stay";
  if (i.rangeLaps <= BOX_CRITICAL_LAPS) return "box";
  if (!i.fullStintLaps || i.fullStintLaps <= 0) return null;
  // Arrêts au total si on rentre maintenant (celui-ci compris) ou si on attend.
  // Relais à plein comptés en tours entiers : on ne rentre qu'en fin de tour (C-3).
  const ifNow = Math.max(1, Math.ceil(i.lapsLeft / Math.max(1, Math.floor(i.fullStintLaps + 1e-9)) - 1e-9));
  const ifLater = stopsNeeded(i.lapsLeft, i.rangeLaps, i.fullStintLaps, i.lapFrac ?? 0);
  if (ifLater == null) return null;
  return ifNow <= ifLater ? "box" : "stay";
}

/** Une seule annonce par neutralisation, dès que le conseil est calculable. */
export class CautionPitCaller {
  private said = false;

  reset(): void {
    this.said = false;
  }

  update(neutralised: boolean, inPits: boolean, input: CautionPitInput): CautionAdvice | null {
    if (!neutralised) {
      this.said = false;
      return null;
    }
    if (this.said || inPits) return null;
    const advice = cautionPitAdvice(input);
    if (advice) this.said = true;
    return advice;
  }
}
