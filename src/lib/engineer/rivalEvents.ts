/**
 * Rivaux directs : pénalité reçue, prochain rival après un dépassement (module pur).
 *
 *  - Pénalité d'un rival direct (même classe, à deux places au plus) : le compteur
 *    `num_penalties` du jeu monte → une annonce par pénalité.
 *  - Place gagnée : la voiture désormais devant (même classe, même tour) et son écart,
 *    si elle est à portée (≤ `NEXT_RIVAL_MAX_S`).
 */

import type { LiveStanding } from "@/lib/api";

/** Rang d'écart (places) qui fait d'une voiture un rival direct. */
export const RIVAL_PLACES = 2;
/** Écart maximal pour nommer la voiture suivante après un dépassement (s). */
export const NEXT_RIVAL_MAX_S = 5;

export class RivalPenaltyWatch {
  private seen = new Map<string, number>();

  reset(): void {
    this.seen.clear();
  }

  /** Rivaux directs nouvellement pénalisés. La première lecture ne fait que mémoriser. */
  update(standings: readonly LiveStanding[], me: LiveStanding | null): LiveStanding[] {
    const out: LiveStanding[] = [];
    for (const s of standings) {
      // Par voiture (id), pas par pilote : un relais change le nom, pas le compteur.
      const k = s.id != null ? `#${s.id}` : s.driver;
      const before = this.seen.get(k);
      this.seen.set(k, s.num_penalties ?? 0);
      if (before == null || s.is_player || !me) continue;
      if ((s.num_penalties ?? 0) <= before) continue;
      if (s.vehicle_class !== me.vehicle_class) continue;
      if (Math.abs(s.class_position - me.class_position) > RIVAL_PLACES) continue;
      out.push(s);
    }
    return out;
  }
}

/** Voiture désormais devant dans la classe, au même tour et à portée, avec son écart (s). */
export function nextRival(standings: readonly LiveStanding[], me: LiveStanding): { car: LiveStanding; gap: number } | null {
  const ahead = standings.find((s) => s.vehicle_class === me.vehicle_class && s.class_position === me.class_position - 1);
  if (!ahead || ahead.in_pits || ahead.laps_behind_leader !== me.laps_behind_leader) return null;
  const gap = me.time_behind_leader - ahead.time_behind_leader;
  return gap > 0 && gap <= NEXT_RIVAL_MAX_S ? { car: ahead, gap } : null;
}
