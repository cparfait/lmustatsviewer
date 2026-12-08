/**
 * Où se font les dépassements (module pur).
 *
 * Pour chaque autre voiture, on suit l'écart physique avec le pilote sur la piste
 * (distance-tour ramenée à ± un demi-tour). Quand il change de signe à moins de `CLOSE_M`, hors
 * stands, il y a eu dépassement : le pilote a doublé (l'autre passe derrière) ou a été
 * doublé. Le lieu est rangé par tranche de `BIN_M` ; on compte séparément la classe du
 * pilote (vrais duels) et les autres classes (trafic). Mémorisé par circuit.
 */

import type { LiveStanding } from "@/lib/api";

export const CLOSE_M = 60;
export const BIN_M = 100;

export interface PassSpot {
  /** Début de la tranche (m). */
  dist: number;
  made: number;
  lost: number;
}

export interface OvertakeMap {
  /** Dépassements dans la classe du pilote, par tranche. */
  sameClass: Record<number, { made: number; lost: number }>;
  /** Doublages (autres classes). */
  otherClass: Record<number, { made: number; lost: number }>;
}

export function emptyOvertakeMap(): OvertakeMap {
  return { sameClass: {}, otherClass: {} };
}

export class OvertakeWatch {
  private gaps = new Map<string, number>();
  private lapLen = 0;
  map: OvertakeMap = emptyOvertakeMap();

  reset(lapLen: number, map?: OvertakeMap): void {
    this.gaps.clear();
    this.lapLen = lapLen;
    this.map = map ?? emptyOvertakeMap();
  }

  /** Une trame ; renvoie les dépassements constatés (pour le journal). */
  feed(standings: readonly LiveStanding[]): { made: boolean; same: boolean; dist: number }[] {
    const L = this.lapLen;
    const me = standings.find((s) => s.is_player);
    if (!me || L <= 0 || me.in_pits) {
      this.gaps.clear();
      return [];
    }
    const out: { made: boolean; same: boolean; dist: number }[] = [];
    const seen = new Set<string>();
    for (const s of standings) {
      if (s.is_player) continue;
      const key = String(s.id ?? s.driver);
      seen.add(key);
      if (s.in_pits) {
        this.gaps.delete(key);
        continue;
      }
      // Écart physique sur la piste (un retardataire à un tour compte aussi).
      const raw = s.lap_dist - me.lap_dist;
      const gap = ((((raw + L / 2) % L) + L) % L) - L / 2;
      if (gap === 0) continue; // côte à côte : on attend que l'un passe devant
      const prev = this.gaps.get(key);
      this.gaps.set(key, gap);
      if (prev == null || Math.abs(gap) > CLOSE_M || Math.abs(prev) > CLOSE_M) continue;
      if (Math.sign(prev) === Math.sign(gap)) continue;
      const made = prev > 0 && gap < 0;
      const same = s.vehicle_class === me.vehicle_class;
      const bin = Math.floor(me.lap_dist / BIN_M) * BIN_M;
      const table = same ? this.map.sameClass : this.map.otherClass;
      const cell = (table[bin] ??= { made: 0, lost: 0 });
      if (made) cell.made += 1;
      else cell.lost += 1;
      out.push({ made, same, dist: bin });
    }
    for (const k of [...this.gaps.keys()]) if (!seen.has(k)) this.gaps.delete(k);
    return out;
  }
}

/** Les tranches les plus fréquentes (dépassements faits ou subis). */
export function topSpots(table: Record<number, { made: number; lost: number }>, kind: "made" | "lost", n = 3): PassSpot[] {
  return Object.entries(table)
    .map(([d, c]) => ({ dist: Number(d), made: c.made, lost: c.lost }))
    .filter((x) => x[kind] > 0)
    .sort((a, b) => b[kind] - a[kind])
    .slice(0, n);
}
