/**
 * Mesures châssis de la séance en cours : écoute la télémétrie en continu (monté une
 * fois dans l'application), nourrit `ChassisRecorder` et publie le bilan toutes les
 * 2 s, avec le verdict du dernier essai de réglage. Tout repart de zéro quand le
 * circuit, la voiture ou la séance change.
 */

import { useEffect } from "react";
import { create } from "zustand";
import { isTauri, live, type LiveData } from "@/lib/api";
import { loadedSetup, setupKey } from "@/lib/loadedSetup";
import { ChassisRecorder, sampleFromLive, type ChassisReport } from "./measure";
import { trialProgress, trialVerdict, type LapRecord, type TrialProgress, type TrialVerdict } from "./trial";
import { chassisEffects, type ChassisEffect } from "./effect";

export interface ChassisState {
  track: string | null;
  car: string | null;
  report: ChassisReport | null;
  trial: TrialVerdict | null;
  /** Dernier changement de setup, même sans verdict (tours propres de chaque côté). */
  progress: TrialProgress | null;
  /** Effets mesurés du setup en cours face au précédent (talonnage, rebonds). */
  effects: ChassisEffect[];
  updatedAt: number;
}

export const useChassisStore = create<ChassisState>(() => ({
  track: null,
  car: null,
  report: null,
  trial: null,
  progress: null,
  effects: [],
  updatedAt: 0,
}));

const PUBLISH_S = 2;

/** État de la séance suivie (hors React : 20 trames par seconde). */
export class ChassisSession {
  readonly recorder = new ChassisRecorder();
  private combo = "";
  private lap = -1;
  private pitThisLap = false;
  /** Le jeu a annulé le tour en cours (coupure) : il ne compte pas comme tour propre. */
  private invalidThisLap = false;
  private laps: LapRecord[] = [];
  private lastPublish = 0;
  private setup = "";
  /** Bilan du setup précédent, gardé au changement de setup pour en mesurer l'effet. */
  private prev: { setup: string; report: ChassisReport } | null = null;

  frame(
    d: LiveData,
    t: number,
  ): { report: ChassisReport; trial: TrialVerdict | null; progress: TrialProgress | null; effects: ChassisEffect[] } | "reset" | null {
    const track = d.session?.track ?? "";
    const car = d.player?.vehicle ?? "";
    const combo = `${track}|${car}|${d.session?.session ?? ""}`;
    let reset = false;
    if (track && car && combo !== this.combo) {
      this.combo = combo;
      this.recorder.reset();
      this.laps = [];
      this.lap = -1;
      this.prev = null;
      reset = true;
    }
    const ls = loadedSetup(d.rest);
    if (ls) {
      const key = setupKey(ls.setup.folder, ls.setup.file) + (ls.setup.unsaved ? "*" : "");
      // Autre setup : les mesures (garde au sol mini, talonnages, amortisseurs) repartent
      // de zéro, sinon un contact du setup précédent restait lu comme actuel.
      // Le bilan de l'ancien est gardé pour l'effet du changement (`chassisEffects`).
      if (this.setup && key !== this.setup) {
        this.prev = { setup: this.setup, report: this.recorder.report() };
        this.recorder.reset();
      }
      this.setup = key;
    }

    const s = sampleFromLive(d, t);
    // Séance redémarrée (même type) : le compteur de tours repart en arrière. Les tours
    // de l'ancien run se mêlaient sinon aux nouveaux (même numéro, verdict d'essai faux).
    if (s && this.lap >= 0 && s.lap < this.lap) {
      this.recorder.reset();
      this.laps = [];
      this.lap = -1;
      this.pitThisLap = false;
      this.invalidThisLap = false;
      this.prev = null;
      reset = true;
    }
    if (s) {
      if (s.inPits) this.pitThisLap = true;
      if (d.extended?.lap_invalidated) this.invalidThisLap = true;
      if (this.lap >= 0 && s.lap > this.lap) {
        const time = d.player?.last_lap_time ?? 0;
        this.laps.push({ lap: this.lap, time, setup: this.setup, clean: !this.pitThisLap && !this.invalidThisLap && time > 0 });
        if (this.laps.length > 60) this.laps.shift();
        this.pitThisLap = s.inPits;
        this.invalidThisLap = false;
      }
      if (s.lap !== this.lap) this.lap = s.lap;
      this.recorder.feed(s);
    }
    if (reset) return "reset";
    if (t - this.lastPublish < PUBLISH_S) return null;
    this.lastPublish = t;
    const report = this.recorder.report();
    const progress = trialProgress(this.laps);
    // Effet seulement face au setup juste avant (A → B), jamais face à un plus ancien.
    const effects = progress && this.prev?.setup === progress.from ? chassisEffects(this.prev.report, report) : [];
    return { report, trial: trialVerdict(this.laps), progress, effects };
  }
}

export function useChassisMeasure(): void {
  useEffect(() => {
    if (!isTauri()) return;
    const session = new ChassisSession();
    let off: (() => void) | null = null;
    let disposed = false;
    let polling = false;
    const onFrame = (d: LiveData) => {
      const r = session.frame(d, performance.now() / 1000);
      if (r === "reset") {
        useChassisStore.setState({
          track: d.session?.track ?? null,
          car: d.player?.vehicle ?? null,
          report: null,
          trial: null,
          progress: null,
          effects: [],
          updatedAt: Date.now(),
        });
      } else if (r) {
        useChassisStore.setState({ report: r.report, trial: r.trial, progress: r.progress, effects: r.effects, updatedAt: Date.now() });
      }
    };
    live
      .startPolling()
      .then(() => {
        polling = true;
        if (disposed) void live.stopPolling().catch(() => {});
      })
      .catch(() => {});
    void live.onData(onFrame).then((fn) => {
      if (disposed) fn();
      else off = fn;
    });
    return () => {
      disposed = true;
      if (off) off();
      if (polling) void live.stopPolling().catch(() => {});
    };
  }, []);
}
