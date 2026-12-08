/**
 * Pneus des rivaux après leur arrêt, et stock de pneus neufs du joueur (module pur).
 *
 * - `strategy/overall` donne, par équipe, le dernier relais et les roues changées à
 *   l'arrêt. Quand un rival direct (même classe, juste devant ou derrière) vient de
 *   s'arrêter : « la 7 a pris 4 pneus », « n'a mis que de l'essence », « 2 pneus ».
 * - L'écran `TireManagement` donne le nombre de pneus neufs restants : annoncé quand
 *   il baisse jusqu'à un seul train (4) ou moins.
 */

import type { LiveStanding, RestRival, RestTeamStop } from "@/lib/api";

export interface RivalTyreEvent {
  driver: string;
  side: "ahead" | "behind";
  changed: number;
  fresh: number;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Équipe du classement qui correspond à une entrée de `strategy/overall`. Comme
 * l'interface du jeu : `teamName` de `watch/standings` → slot ; à défaut, le pilote
 * du dernier arrêt (pilote en piste), puis le nom.
 */
export function standingOfStop(
  stop: RestTeamStop,
  standings: readonly LiveStanding[],
  rivals?: readonly RestRival[] | null,
): LiveStanding | null {
  const team = norm(stop.team);
  const driver = norm(stop.driver);
  const slot = rivals?.find((r) => r.team && norm(r.team) === team)?.slot_id;
  const bySlot = slot != null ? standings.find((s) => s.id === slot) : undefined;
  if (bySlot) return bySlot;
  return (
    standings.find((s) => driver && norm(s.driver) === driver) ??
    standings.find((s) => norm(s.driver) === team || norm(s.vehicle_name) === team) ??
    standings.find((s) => team && (team.includes(norm(s.driver)) || norm(s.vehicle_name).includes(team))) ??
    null
  );
}

export class RivalTyreWatch {
  private stints = new Map<string, number>();

  reset(): void {
    this.stints.clear();
  }

  update(stops: readonly RestTeamStop[], standings: readonly LiveStanding[], rivals?: readonly RestRival[] | null): RivalTyreEvent[] {
    const me = standings.find((s) => s.is_player);
    const out: RivalTyreEvent[] = [];
    for (const st of stops) {
      const prev = this.stints.get(st.team);
      this.stints.set(st.team, st.stints);
      if (prev == null || st.stints <= prev || !me || st.penalty) continue; // 1re vue, pénalité : rien
      const car = standingOfStop(st, standings, rivals);
      if (!car || car.is_player || car.vehicle_class !== me.vehicle_class) continue;
      const dir = car.class_position - me.class_position;
      if (dir !== 1 && dir !== -1) continue;
      out.push({ driver: car.driver, side: dir < 0 ? "ahead" : "behind", changed: st.changed, fresh: st.fresh });
    }
    return out;
  }
}

/** Seuil d'annonce : un train complet de pneus neufs. */
export const STOCK_ONE_SET = 4;

export class TyreStockWatch {
  private last: number | null = null;

  reset(): void {
    this.last = null;
  }

  /** Nombre de pneus neufs à annoncer (il vient de baisser jusqu'à ≤ 4), sinon null. */
  update(newTires: number | null | undefined): number | null {
    if (newTires == null || newTires < 0) return null;
    const prev = this.last;
    this.last = newTires;
    if (prev == null || newTires >= prev || newTires > STOCK_ONE_SET) return null;
    return newTires;
  }
}
