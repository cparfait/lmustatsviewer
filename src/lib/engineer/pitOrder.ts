/**
 * Ordre du menu des stands en attente de confirmation (module pur).
 *
 * Réglage « Relire l'ordre avant de l'écrire » (désactivé par défaut) : une commande
 * vocale du menu des stands n'écrit plus tout de suite. L'ingénieur relit ce qu'il a
 * compris (« je mets 75 litres, dis oui ») et n'écrit qu'après un « oui ». Une dictée
 * mal comprise ne règle donc jamais le menu toute seule.
 *
 * L'ordre **périme** : passé `PIT_ORDER_TTL_S`, ou si le tour a changé, ou si la
 * voiture est entrée aux stands entre-temps (l'arrêt a commencé : le réglage calculé
 * au tour d'avant n'est plus forcément le bon), le « oui » n'écrit rien.
 */

import type { PitChange } from "./pitVoice";

/** Durée de validité d'un ordre relu (s). */
export const PIT_ORDER_TTL_S = 30;

export interface PendingPitOrder {
  changes: PitChange[];
  /** Tours bouclés du joueur quand l'ordre a été donné. */
  lap: number;
  /** Instant de la relecture (s, horloge de la boucle). */
  at: number;
}

export type PitOrderTake =
  | { kind: "go"; changes: PitChange[] }
  /** Trop tard : tour changé, voiture aux stands ou délai dépassé. */
  | { kind: "stale" }
  | { kind: "none" };

export class PitOrderBook {
  private pending: PendingPitOrder | null = null;

  reset(): void {
    this.pending = null;
  }

  get waiting(): boolean {
    return this.pending != null;
  }

  /** Un nouvel ordre remplace le précédent (le pilote s'est repris). */
  open(order: PendingPitOrder): void {
    this.pending = order.changes.length ? order : null;
  }

  /** « Non » : l'ordre est abandonné. Vrai s'il y en avait un. */
  cancel(): boolean {
    const had = this.pending != null;
    this.pending = null;
    return had;
  }

  /** « Oui » : rend l'ordre s'il vaut encore, et le retire dans tous les cas. */
  take(nowS: number, lap: number, inPits: boolean): PitOrderTake {
    const p = this.pending;
    this.pending = null;
    if (!p) return { kind: "none" };
    const fresh = nowS - p.at <= PIT_ORDER_TTL_S && nowS >= p.at - 1;
    if (!fresh || lap !== p.lap || inPits) return { kind: "stale" };
    return { kind: "go", changes: p.changes };
  }
}
