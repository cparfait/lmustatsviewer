/**
 * Abandon d'une voiture devant le joueur (module pur, horloge en paramètre).
 *
 * Demande d'un utilisateur (2026-12-09) : « dis-moi si quelqu'un devant moi
 * abandonne ». Le classement donne `finish_status` pour chaque voiture : 0 en
 * course, 1 arrivée, 2 abandon, 3 disqualification. Une voiture qui passe de 0 à
 * 2 ou 3 alors qu'elle était **devant** le joueur (dans sa classe en multiclasse) :
 * le joueur gagne une place.
 *
 * « Devant » est pris sur l'image d'avant le changement : une fois hors course, la
 * voiture recule au classement. Le nouvel état doit tenir `CONFIRM_S` (un
 * rechargement de course peut le faire clignoter).
 */

/** Durée (s) pendant laquelle l'abandon doit tenir avant d'être annoncé. */
export const CONFIRM_S = 2;

export interface RetireCar {
  id?: number;
  driver: string;
  is_player: boolean;
  finish_status: number;
  position: number;
  class_position: number;
  vehicle_class: string;
}

export interface RetireEvent {
  driver: string;
  /** Disqualifiée plutôt qu'abandon. */
  dq: boolean;
  /** C'était la voiture juste devant. */
  direct: boolean;
}

interface Seen {
  status: number;
  /** Places devant le joueur (1 = juste devant), 0 si pas devant. */
  ahead: number;
  /** Abandon vu, en attente de confirmation : instant et état d'avant. */
  pending?: { at: number; ahead: number; driver: string };
}

const keyOf = (c: RetireCar) => (c.id != null ? `#${c.id}` : `n:${c.driver}`);

export class RetirementWatch {
  private cars = new Map<string, Seen>();

  reset(): void {
    this.cars.clear();
  }

  /**
   * `scopeClass` : classe du joueur quand les positions se comptent dans la classe
   * (multiclasse), null pour le classement général.
   */
  update(nowS: number, standings: readonly RetireCar[], scopeClass: string | null): RetireEvent[] {
    const me = standings.find((s) => s.is_player);
    const myPos = me ? (scopeClass ? me.class_position : me.position) : 0;
    const out: RetireEvent[] = [];
    const present = new Set<string>();
    for (const c of standings) {
      if (c.is_player) continue;
      const k = keyOf(c);
      present.add(k);
      const inScope = !scopeClass || c.vehicle_class === scopeClass;
      const pos = scopeClass ? c.class_position : c.position;
      const ahead = me && inScope && pos > 0 && myPos > 0 && pos < myPos ? myPos - pos : 0;
      const prev = this.cars.get(k);
      const out_ = c.finish_status === 2 || c.finish_status === 3;
      if (!prev) {
        this.cars.set(k, { status: c.finish_status, ahead });
        continue;
      }
      if (prev.pending) {
        if (!out_) prev.pending = undefined;
        else if (nowS - prev.pending.at >= CONFIRM_S) {
          if (prev.pending.ahead > 0) out.push({ driver: prev.pending.driver, dq: c.finish_status === 3, direct: prev.pending.ahead === 1 });
          prev.pending = undefined;
          prev.status = c.finish_status;
        }
        continue;
      }
      if (prev.status === 0 && out_) {
        prev.pending = { at: nowS, ahead: prev.ahead, driver: c.driver };
        continue;
      }
      prev.status = c.finish_status;
      prev.ahead = ahead;
    }
    for (const k of [...this.cars.keys()]) if (!present.has(k)) this.cars.delete(k);
    return out;
  }
}
