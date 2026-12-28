/**
 * Ordre du menu des stands en attente de confirmation (module pur).
 *
 * Toujours actif depuis le 2026-12-09 (ce n'est plus une option) : une commande
 * vocale du menu des stands n'écrit jamais tout de suite. L'ingénieur relit ce qu'il a
 * compris (« je mets 75 litres, dis oui ») et n'écrit qu'après un « oui ». Une dictée
 * mal comprise ne règle donc jamais le menu toute seule.
 *
 * L'ordre **périme** passé `PIT_ORDER_TTL_S` : le « oui » n'écrit rien. Un tour bouclé
 * ou l'entrée dans la voie des stands entre l'ordre et le « oui » ne le périment plus
 * (2026-12-11) : c'est justement là qu'on règle le menu. Seule la voiture arrêtée au
 * box (`pit_state` 3) le rend inutile, ce que vérifie l'appelant (`resolvePitOrder`).
 */

import type { PitChange } from "./pitVoice";

/** Durée de validité d'un ordre relu (s). */
export const PIT_ORDER_TTL_S = 30;

export interface PendingPitOrder {
  changes: PitChange[];
  /** Tours bouclés du joueur quand l'ordre a été donné (information, ne périme plus l'ordre). */
  lap: number;
  /** Instant de la relecture (s, horloge de la boucle). */
  at: number;
}

export type PitOrderTake =
  | { kind: "go"; changes: PitChange[] }
  /** Trop tard : délai dépassé. */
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

  /** Réglages de l'ordre en attente, s'il vaut encore (sans le retirer). */
  peek(nowS: number): PitChange[] {
    const p = this.pending;
    return p && nowS - p.at <= PIT_ORDER_TTL_S ? p.changes : [];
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
  take(nowS: number): PitOrderTake {
    const p = this.pending;
    this.pending = null;
    if (!p) return { kind: "none" };
    const fresh = nowS - p.at <= PIT_ORDER_TTL_S && nowS >= p.at - 1;
    if (!fresh) return { kind: "stale" };
    return { kind: "go", changes: p.changes };
  }
}
