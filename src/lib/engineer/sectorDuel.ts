/**
 * Secteurs contre un rival nommé (module pur).
 *
 * En course, face au rival direct de classe le plus proche (moins de `MAX_GAP_S`,
 * même tour) : « Face à Martin, tu gagnes deux dixièmes au secteur 1, il te prend
 * quatre dixièmes au secteur 3 ». Calculé sur le dernier tour bouclé des deux voitures
 * (temps de secteur séparés, classement), au plus tous les `EVERY_LAPS` tours.
 */

import type { LiveStanding } from "@/lib/api";
import { gapWith } from "@/lib/livePosition";

/** Écart minimal (s) pour parler d'un secteur. */
export const MIN_DIFF_S = 0.15;
/** Écart maximal (s) avec le rival pour que la comparaison serve. */
export const MAX_GAP_S = 3;
/** Une comparaison au plus tous les N tours. */
export const EVERY_LAPS = 5;

export interface SectorDuel {
  rival: LiveStanding;
  /** Secteur où le joueur gagne le plus (1-3) et gain en dixièmes. */
  gain: { s: number; tenths: number } | null;
  /** Secteur où le rival prend le plus et perte en dixièmes. */
  loss: { s: number; tenths: number } | null;
}

const sectors = (c: LiveStanding) => [c.last_s1, c.last_s2, c.last_s3];

/** Comparaison secteur par secteur (null si un temps manque ou rien de notable). */
export function compareSectors(me: LiveStanding, rival: LiveStanding): Omit<SectorDuel, "rival"> | null {
  const a = sectors(me);
  const b = sectors(rival);
  if (![...a, ...b].every((x) => x > 0)) return null;
  // Comparaison sur l'écart exact, arrondi en dixièmes seulement à la fin : 0,24 s (S1) puis
  // 0,21 s (S2) annonçait le secteur 2, car 2,1 > 2 (arrondi) (audit 2026-12-19, I-7).
  let gain: { s: number; d: number } | null = null;
  let loss: { s: number; d: number } | null = null;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i]; // positif : le joueur est plus rapide
    if (d >= MIN_DIFF_S && (!gain || d > gain.d)) gain = { s: i + 1, d };
    if (-d >= MIN_DIFF_S && (!loss || -d > loss.d)) loss = { s: i + 1, d: -d };
  }
  const out = (x: { s: number; d: number } | null) => (x ? { s: x.s, tenths: Math.round(x.d * 10) } : null);
  return gain || loss ? { gain: out(gain), loss: out(loss) } : null;
}

/** Rival direct le plus proche (même classe, même tour, ±1 place, moins de MAX_GAP_S). */
export function closestRival(standings: readonly LiveStanding[], me: LiveStanding, trackLen = 0): LiveStanding | null {
  let best: { s: LiveStanding; gap: number } | null = null;
  for (const s of standings) {
    if (s.is_player || s.vehicle_class !== me.vehicle_class) continue;
    if (Math.abs(s.class_position - me.class_position) !== 1) continue;
    const gap = gapWith(me, s, standings, trackLen);
    if (gap != null && gap <= MAX_GAP_S && (!best || gap < best.gap)) best = { s, gap };
  }
  return best?.s ?? null;
}

export class SectorDuelCaller {
  private lastLap = -99;

  reset(): void {
    this.lastLap = -99;
  }

  /** À chaque tour bouclé. */
  lap(lap: number, standings: readonly LiveStanding[], me: LiveStanding, trackLen = 0): SectorDuel | null {
    if (lap - this.lastLap < EVERY_LAPS) return null;
    const rival = closestRival(standings, me, trackLen);
    if (!rival || rival.in_pits || me.in_pits) return null;
    const c = compareSectors(me, rival);
    if (!c) return null;
    this.lastLap = lap;
    return { rival, ...c };
  }
}
