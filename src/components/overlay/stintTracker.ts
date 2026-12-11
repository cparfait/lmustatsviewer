/**
 * Suivi du relais en cours, partagé par les widgets « Tours du relais » et
 * « Séance » de la même fenêtre : survit au masquage d'un widget (stands, séance).
 */

import {
  createStintLaps,
  stepStintLaps,
  type StintLapsState,
} from "@/lib/stintLaps";
import type { LiveData } from "@/lib/api";

/** Suivi partagé par la fenêtre : survit au masquage du widget (stands, séance). */
let tracker: StintLapsState = createStintLaps();

/** Relais d'exemple pour les vignettes et l'aperçu (données `sampleLiveData`). */
const SAMPLE: StintLapsState = {
  ...createStintLaps(),
  stint: 2,
  laps: [
    { lap: 8, time: 231.4, pit: true },
    { lap: 9, time: 214.9, pit: false },
    { lap: 10, time: 214.3, pit: false },
    { lap: 11, time: 214.6, pit: false },
    { lap: 12, time: 214.7, pit: false },
  ],
  previous: [{ stint: 1, laps: 7, avg: 215.2, best: 214.5 }],
};

export function trackStint(data: LiveData): StintLapsState {
  const p = data.player;
  const sc = data.session;
  if (!p || !sc) return tracker;
  if (sc.track === "Sample") return SAMPLE;
  const me = data.standings.find((s) => s.is_player);
  tracker = stepStintLaps(tracker, {
    key: `${sc.track}|${sc.session}`,
    sessionTime: sc.session_time,
    totalLaps: p.total_laps,
    lastLapTime: p.last_lap_time,
    numPitstops: p.num_pitstops,
    inPits: me ? me.in_pits : p.pit_state >= 2,
  });
  return tracker;
}
