/**
 * Alertes « préviens-moi quand… » posées à la voix (module pur).
 *
 * Le pilote pose une condition au push-to-talk ; elle est évaluée à chaque
 * trame et annoncée **une seule fois** quand elle devient vraie, puis retirée. Seule
 * exception : l'écart derrière demandé « à chaque fois », qui se réarme quand la voiture
 * s'éloigne. Les écarts suivent la classe ou le général, comme les autres réponses.
 * La cible d'une alerte de rival est résolue **à la pose** (nom du pilote) :
 * « quand la voiture devant s'arrête » vise celle qui est devant maintenant.
 */

import type { LiveData } from "@/lib/api";
import { scopedPosition } from "@/lib/livePosition";
import { lapsBehindLeader, raceLapsLeft } from "@/lib/strategy";

export type WatchCond =
  | { kind: "timeLeft"; minutes: number }
  | { kind: "lapsLeft"; laps: number }
  | { kind: "fuelLaps"; laps: number }
  | { kind: "rivalPit"; driver: string }
  | { kind: "gapAhead"; seconds: number }
  /** `repeat` : redite à chaque retour sous le seuil. */
  | { kind: "gapBehind"; seconds: number; repeat?: boolean }
  | { kind: "charge"; of: "battery" | "energy"; side: "below" | "above"; pct: number }
  | { kind: "rain" };

export interface Watch {
  id: number;
  cond: WatchCond;
  /** Alerte répétée déjà dite : attend que l'écart se rouvre. */
  waiting?: boolean;
}

/** Réouverture nécessaire avant de redire une alerte répétée (s au-dessus du seuil). */
export const REARM_S = 1;

/** Seuils par défaut quand le pilote n'en donne pas. */
export const DEFAULTS = { timeLeftMin: 10, lapsLeft: 5, fuelLaps: 3, gapS: 1 };
/** Nombre max d'alertes simultanées (au-delà, la plus ancienne saute). */
export const MAX_WATCHES = 8;

/** Charge de la batterie ou énergie virtuelle (%), ou null si la voiture n'en a pas. */
export function chargePct(data: LiveData, of: "battery" | "energy"): number | null {
  const x = data.extended;
  if (!x) return null;
  if (of === "battery") return x.boost_state > 0 ? x.state_of_charge : null;
  return x.virtual_energy > 0 ? x.virtual_energy * 100 : null;
}

export class WatchList {
  private list: Watch[] = [];
  private nextId = 1;
  private pitSeen = new Map<string, { inPits: boolean; stops: number }>();

  get size(): number {
    return this.list.length;
  }

  all(): readonly Watch[] {
    return this.list;
  }

  add(cond: WatchCond): Watch {
    const w: Watch = { id: this.nextId++, cond };
    // Une seule alerte répétée derrière : la nouvelle demande remplace l'ancienne.
    if (cond.kind === "gapBehind" && cond.repeat) this.list = this.list.filter((x) => !(x.cond.kind === "gapBehind" && x.cond.repeat));
    this.list.push(w);
    if (this.list.length > MAX_WATCHES) this.list.shift();
    return w;
  }

  /** Efface tout ; renvoie le nombre d'alertes annulées. */
  clear(): number {
    const n = this.list.length;
    this.list = [];
    return n;
  }

  /** Évalue les alertes ; renvoie celles qui se déclenchent (retirées de la liste). */
  evaluate(data: LiveData, fuelLaps: number | null, classPositions = true): Watch[] {
    const sc = data.session;
    const p = data.player;
    const me = data.standings.find((s) => s.is_player);
    // Arrêts des rivaux : front montant (entrée aux stands ou arrêt compté).
    const pitted = new Set<string>();
    for (const s of data.standings) {
      const prev = this.pitSeen.get(s.driver);
      if (prev && ((!prev.inPits && s.in_pits) || s.num_pitstops > prev.stops)) pitted.add(s.driver);
      this.pitSeen.set(s.driver, { inPits: s.in_pits, stops: s.num_pitstops });
    }
    if (!this.list.length || !sc || !p) return [];

    const near = scopedPosition(data.standings, classPositions, sc.track_length);
    const fired: Watch[] = [];
    const keep: Watch[] = [];
    for (const w of this.list) {
      const c = w.cond;
      let hit = false;
      switch (c.kind) {
        case "timeLeft":
          hit = sc.end_et > 0 && sc.end_et > sc.session_time && sc.end_et - sc.session_time <= c.minutes * 60;
          break;
        case "lapsLeft":
          hit = (raceLapsLeft(sc, p.total_laps, lapsBehindLeader(data)) ?? Infinity) <= c.laps;
          break;
        case "fuelLaps":
          hit = fuelLaps != null && fuelLaps > 0 && fuelLaps <= c.laps;
          break;
        case "rivalPit":
          hit = pitted.has(c.driver);
          break;
        case "gapAhead":
          hit = !!me && !me.in_pits && near?.gapAhead != null && near.gapAhead <= c.seconds;
          break;
        case "gapBehind": {
          const gap = near?.gapBehind ?? null;
          const close = !!near?.behind && !near.behind.in_pits && gap != null && gap <= c.seconds;
          if (!c.repeat) {
            hit = close;
            break;
          }
          if (w.waiting && gap != null && gap > c.seconds + REARM_S) w.waiting = false;
          if (close && !w.waiting && !me?.in_pits) {
            w.waiting = true;
            fired.push(w);
          }
          keep.push(w);
          continue;
        }
        case "charge": {
          const v = chargePct(data, c.of);
          hit = v != null && (c.side === "below" ? v <= c.pct : v >= c.pct);
          break;
        }
        case "rain":
          hit = !!data.weather && data.weather.rain > 0.1;
          break;
      }
      (hit ? fired : keep).push(w);
    }
    this.list = keep;
    return fired;
  }
}
