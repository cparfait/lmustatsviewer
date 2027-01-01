/**
 * Duel par zones contre la voiture de la même classe la plus proche (module pur).
 *
 * Le Rust chronomètre déjà chaque voiture par zones d'environ 350 m (`mini`, cf.
 * `minisectors.rs`). À chaque tour bouclé au contact (moins de `GAP_MAX_S` d'écart avec
 * le même rival), on note l'écart zone par zone ; après `LAPS_MIN` tours, la médiane par
 * zone dit où le pilote perd et où il reprend du temps sur ce rival.
 */

import type { LiveStanding } from "@/lib/api";
import { gapBetween } from "@/lib/livePosition";

export const GAP_MAX_S = 2;
export const LAPS_MIN = 2;
export const ZONE_MIN_S = 0.1;
export const KEEP_LAPS = 6;

export interface DuelVerdict {
  rival: string;
  rivalId: number | string;
  /** Rival devant (true) ou derrière. */
  ahead: boolean;
  laps: number;
  /** Zone où le pilote perd le plus (écart > 0 = perdu), null si rien de net. */
  lose: { zone: number; dist: number; s: number } | null;
  /** Zone où il gagne le plus (s positif = gagné). */
  gain: { zone: number; dist: number; s: number } | null;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Voiture de la classe juste devant ou juste derrière, à moins de `GAP_MAX_S`, même tour. */
export function closestClassRival(standings: readonly LiveStanding[], trackLen = 0): { car: LiveStanding; ahead: boolean } | null {
  const me = standings.find((s) => s.is_player);
  if (!me || me.in_pits) return null;
  const cls = standings.filter((s) => s.vehicle_class === me.vehicle_class && !s.in_pits);
  let best: { car: LiveStanding; ahead: boolean; gap: number } | null = null;
  for (const c of cls) {
    if (c.is_player) continue;
    const front = gapBetween(c, me, standings, trackLen);
    const gap = front || gapBetween(me, c, standings, trackLen);
    if (!gap || gap > GAP_MAX_S) continue;
    if (!best || gap < best.gap) best = { car: c, ahead: !!front, gap };
  }
  return best ? { car: best.car, ahead: best.ahead } : null;
}

export class DuelZones {
  private rivalKey: string | number | null = null;
  private laps: number[][] = [];
  private lastLap = -1;
  /** Mon tour bouclé devant le rival : comparé quand il boucle le même (audit T-9). */
  private pending: { mine: number[]; rivalLaps: number } | null = null;

  reset(): void {
    this.rivalKey = null;
    this.laps = [];
    this.lastLap = -1;
    this.pending = null;
  }

  private push(mine: readonly number[], theirs: readonly number[]): void {
    if (mine.length !== theirs.length) return;
    const diff = mine.map((x, i) => (x > 0 && theirs[i] > 0 ? x - theirs[i] : NaN));
    if (diff.some(Number.isFinite)) {
      this.laps.push(diff);
      if (this.laps.length > KEEP_LAPS) this.laps.shift();
    }
  }

  /**
   * À appeler à chaque trame. Un tour bouclé au contact du même rival ajoute ses écarts.
   * Renvoie le verdict courant (ou null tant qu'il manque des tours).
   */
  update(standings: readonly LiveStanding[], zoneLen: number, trackLen = 0): DuelVerdict | null {
    const me = standings.find((s) => s.is_player);
    if (!me || zoneLen <= 0) return null;
    const r = closestClassRival(standings, trackLen);
    const lapDone = this.lastLap >= 0 && me.total_laps > this.lastLap;
    this.lastLap = me.total_laps;
    if (!r) return this.verdict(null, zoneLen);
    const key = r.car.id ?? r.car.driver;
    if (key !== this.rivalKey) {
      this.rivalKey = key;
      this.laps = [];
      this.pending = null;
    }
    // Rival derrière : son tour n'est pas fini quand je boucle le mien. Mon tour attend le
    // sien, au lieu d'être comparé à son tour précédent (audit 2026-12-19, T-9).
    if (this.pending && r.car.total_laps > this.pending.rivalLaps && r.car.mini) {
      this.push(this.pending.mine, r.car.mini);
      this.pending = null;
    }
    if (lapDone && me.mini && r.car.mini) {
      if (r.ahead) this.push(me.mini, r.car.mini);
      else this.pending = { mine: me.mini.slice(), rivalLaps: r.car.total_laps };
    }
    return this.verdict(r, zoneLen);
  }

  private verdict(r: { car: LiveStanding; ahead: boolean } | null, zoneLen: number): DuelVerdict | null {
    if (!r || this.laps.length < LAPS_MIN) return null;
    const n = this.laps[0].length;
    let lose: DuelVerdict["lose"] = null;
    let gain: DuelVerdict["gain"] = null;
    for (let z = 0; z < n; z++) {
      const vals = this.laps.map((l) => l[z]).filter(Number.isFinite);
      if (vals.length < LAPS_MIN) continue;
      const m = median(vals);
      const dist = Math.round((z + 0.5) * zoneLen);
      if (m >= ZONE_MIN_S && (!lose || m > lose.s)) lose = { zone: z, dist, s: Math.round(m * 10) / 10 };
      if (-m >= ZONE_MIN_S && (!gain || -m > gain.s)) gain = { zone: z, dist, s: Math.round(-m * 10) / 10 };
    }
    return { rival: r.car.driver, rivalId: r.car.id ?? r.car.driver, ahead: r.ahead, laps: this.laps.length, lose, gain };
  }
}
