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
 * Tout part de la même distance que la fenêtre d'arrêt : sans la marge de fin de course
 * (D-103), et comptée depuis la place en piste. On rentre en fin de tour : le reste du tour
 * en cours n'est pas à couvrir après l'arrêt (audit 2026-12-22, C-01).
 *
 * Pneus (M-01) : un arrêt que l'essence ne demande pas est quand même conseillé quand des
 * pneus neufs rendent plus que la perte d'un arrêt **au vert**. Sous neutralisation l'arrêt
 * coûte moins : le conseil est donc prudent, places perdues comprises.
 *
 * Autonomie critique (≤ `BOX_CRITICAL_LAPS`) avec un arrêt dû : toujours « rentre ».
 * La fenêtre d'arrêt vient de dire « Box box, carburant critique » au même seuil ; un
 * « reste dehors » juste après la contredisait (relais à plein un peu court).
 */

import { wearPaceLoss } from "./advice";
import { BOX_CRITICAL_LAPS, stopsNeeded } from "./pitWindow";

/** `tyres` : rentrer pour les pneus, l'essence ne le demande pas. */
export type CautionAdvice = "box" | "tyres" | "stay";

export interface CautionPitInput {
  /** Les stands sont fermés (début de neutralisation). */
  pitsClosed: boolean;
  /** Un arrêt est encore nécessaire pour finir. */
  required: boolean;
  /** Autonomie actuelle (tours). */
  rangeLaps: number;
  /** Distance jusqu'à l'arrivée depuis la place en piste (tours, `stopLapsToCover`), null si inconnue. */
  lapsLeft: number | null;
  /** Longueur d'un relais à plein (tours), si connue. */
  fullStintLaps: number | null;
  /** Part du tour en cours déjà faite (0-1). */
  lapFrac?: number;
  /** Pneu le plus usé : gomme restante (%) et usure par tour (%), si mesurées. */
  tyre?: { wear: number; perLap: number } | null;
  /** Coût de chauffe d'un train neuf (s). */
  warmupS?: number;
  /** Perte d'un arrêt au vert (s). */
  pitLossS?: number | null;
}

/** Temps rendu par un train neuf sur `laps` tours (s), chauffe déduite. */
export function freshTyreGain(tyre: { wear: number; perLap: number }, laps: number, warmupS: number): number {
  let gain = 0;
  for (let k = 1; k <= Math.floor(laps); k++)
    gain += wearPaceLoss(Math.max(0, tyre.wear - k * tyre.perLap)) - wearPaceLoss(Math.max(0, 100 - k * tyre.perLap));
  return gain - warmupS;
}

/** Des pneus neufs valent-ils un arrêt de plus sur `laps` tours ? */
function tyresPay(i: CautionPitInput, laps: number): boolean {
  if (!i.tyre || !(i.tyre.perLap > 0) || !(i.tyre.wear > 0) || !i.pitLossS || !(i.pitLossS > 0)) return false;
  return freshTyreGain(i.tyre, laps, i.warmupS ?? 0) >= i.pitLossS;
}

export function cautionPitAdvice(i: CautionPitInput): CautionAdvice | null {
  if (i.pitsClosed || i.lapsLeft == null || !(i.rangeLaps > 0)) return null;
  const frac = Math.max(0, Math.min(1, i.lapFrac ?? 0));
  if (!i.required) return tyresPay(i, i.lapsLeft - (1 - frac)) ? "tyres" : "stay";
  if (i.rangeLaps <= BOX_CRITICAL_LAPS) return "box";
  if (!i.fullStintLaps || i.fullStintLaps <= 0) return null;
  // Arrêts au total si on rentre maintenant (celui-ci compris) ou si on attend.
  // Relais à plein comptés en tours entiers : on ne rentre qu'en fin de tour (C-3).
  const ifNow = Math.max(1, Math.ceil((i.lapsLeft - (1 - frac)) / Math.max(1, Math.floor(i.fullStintLaps + 1e-9)) - 1e-9));
  const ifLater = stopsNeeded(i.lapsLeft, i.rangeLaps, i.fullStintLaps, frac);
  if (ifLater == null) return null;
  if (ifNow <= ifLater) return "box";
  return tyresPay(i, i.rangeLaps - (1 - frac)) ? "tyres" : "stay";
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
