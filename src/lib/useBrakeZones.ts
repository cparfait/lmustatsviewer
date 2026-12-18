/**
 * Relève les zones de freinage de chaque tour propre (D-96). Passif, monté une fois
 * (App.tsx) ; indépendant du coach, qui peut être coupé.
 */
import { useEffect } from "react";
import { isTauri, live, type LiveData } from "@/lib/api";
import { frameFromLive } from "@/lib/coach/frame";
import { BrakeLapRecorder } from "@/lib/brakeZones";
import { noteMeasure } from "@/lib/liveMeasures";

export function useBrakeZones() {
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let off: (() => void) | null = null;
    const rec = new BrakeLapRecorder();
    void (async () => {
      off = await live.onData((d: LiveData) => {
        if (disposed) return;
        const me = d.standings.find((s) => s.is_player);
        // Replay, ou voiture rendue au pilote automatique : ce n'est pas le joueur qui freine.
        if (d.game_replay || (me?.control ?? 0) !== 0) return rec.reset();
        const frame = frameFromLive(d);
        if (!frame?.track || !frame.carModel) return;
        const lap = rec.push({
          frame,
          trackLen: d.session?.track_length ?? 0,
          wetness: d.weather?.path_wetness_avg ?? 0,
          pos: me && { dist: me.lap_dist, x: me.pos_x, z: me.pos_z },
        });
        if (lap) noteMeasure(frame.track, frame.carModel, { brakes: lap });
      });
      if (disposed) off?.();
    })();
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
}
