/**
 * Programme d'essais : suivi en direct, mémorisé par circuit × voiture
 * (`race_prep_map`). Monté une seule fois (App.tsx), passif : il ne travaille
 * qu'aux passages de ligne et aux sorties de stands.
 */

import { useEffect } from "react";
import { create } from "zustand";
import { config, isTauri, live, type LiveData } from "@/lib/api";
import { pitLossMapsOf, useAppStore } from "@/stores/app";
import { measuredPitLoss } from "@/lib/storedPitLoss";
import { engineer } from "@/lib/engineer/state";
import { TyreWearTracker, wheelWear } from "@/lib/engineer/tyres";
import { energyPerLap } from "@/lib/engineer/answers";
import { noteMeasure } from "@/lib/liveMeasures";
import { emptyPrep, mergeMeasures, migratePrepMap, PrepTracker, sessionMult, WetStreak, wetRun, type PrepState } from "./prep";

interface PrepStore {
  byCombo: Record<string, PrepState>;
  /** Combo en cours (`circuit::voiture`), "" hors séance. */
  current: string;
  set: (combo: string, s: PrepState) => void;
  /** Efface la progression d'un combo (recommencer la préparation). */
  clear: (combo: string) => void;
}

const KEY = "race_prep_map";

function save(map: Record<string, PrepState>): void {
  void config.set(KEY, JSON.stringify(map)).catch(() => {});
}

export const usePrepStore = create<PrepStore>((set, get) => ({
  byCombo: {},
  current: "",
  set: (combo, s) => {
    const byCombo = { ...get().byCombo, [combo]: s };
    set({ byCombo });
    save(byCombo);
  },
  clear: (combo) => {
    const byCombo = { ...get().byCombo };
    delete byCombo[combo];
    set({ byCombo });
    save(byCombo);
  },
}));

/** Multiplicateur d'usure de la séance (x1 si inconnu ou hors plage). */
export function wearMultOf(d: LiveData | null | undefined): number {
  return sessionMult(d?.extended?.tire_mult);
}

/** Multiplicateur de carburant de la séance (`mFuelMult`, x1 si inconnu ou hors plage). */
export function fuelMultOf(d: LiveData | null | undefined): number {
  return sessionMult(d?.extended?.fuel_mult);
}

export function useRacePrep(): void {
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let off: (() => void) | null = null;
    const tracker = new PrepTracker();
    const wear = new TyreWearTracker();
    const streak = new WetStreak();
    /** Le tour en cours est passé par les stands ou une neutralisation : absent de la conso. */
    let unmeasured = false;
    let combo = "";
    let laps = -1;

    void (async () => {
      const raw = await config.get(KEY).catch(() => null);
      try {
        // Consos d'avant la marque d'unité x1 : oubliées, le prochain tour d'essais les remesure.
        usePrepStore.setState({ byCombo: migratePrepMap(JSON.parse(raw || "{}") as Record<string, PrepState>) });
      } catch {
        /* carte illisible : on repart de zéro */
      }
      off = await live.onData((d: LiveData) => {
        if (disposed) return;
        const me = d.standings.find((s) => s.is_player);
        const p = d.player;
        const track = d.session?.track ?? "";
        if (!me || !p || !track) return;
        const car = me.vehicle_name || p.vehicle || "";
        const c = car ? `${track}::${car}` : "";
        if (c !== combo) {
          combo = c;
          tracker.reset();
          wear.reset();
          streak.reset();
          unmeasured = false;
          laps = -1;
          usePrepStore.setState({ current: c });
          // Usure relevée sur ce combo : estimation de l'ingénieur avant ses propres mesures.
          engineer.tyreWear.setPrior(usePrepStore.getState().byCombo[c]?.m?.wearPerLap ?? null);
        }
        if (!combo) return;
        const lapDone = laps >= 0 && p.total_laps > laps;
        if (me.in_pits || d.session?.game_phase === 6) unmeasured = true;
        let wet: boolean | null = null;
        if (lapDone) {
          wet = streak.lap(wetRun(d), !unmeasured);
          unmeasured = me.in_pits;
        }
        if (lapDone) {
          engineer.tyreWear.setMultiplier(d.extended?.tire_mult);
          const w = wheelWear(d.telemetry?.wheels);
          if (w) wear.push(w);
        }
        laps = p.total_laps;
        const store = usePrepStore.getState();
        const state = store.byCombo[combo] ?? emptyPrep();
        const cls = me.vehicle_class;
        const pitLoss = measuredPitLoss(pitLossMapsOf(useAppStore.getState()), combo) ?? undefined;
        const next = tracker.push(d, state, {
          pitLossKnown: pitLoss != null,
          warmupKnown: engineer.warmup.median(cls) != null || engineer.warmupPrior[`${track}::${cls}`] != null,
          wearKnown: wear.measuredPerLap().some((x) => x != null),
        });
        let out = next ?? state;
        // Valeurs mesurées : relevées à chaque tour bouclé (et la perte au stand dès qu'elle est connue).
        if (lapDone || (pitLoss != null && out.m?.pitLossS !== pitLoss)) {
          const tel = d.telemetry;
          const wears = wear.measuredPerLap().filter((x): x is number => x != null).map((x) => x / wearMultOf(d));
          const fuel = tel && tel.fuel_consumption > 0 ? tel.fuel_consumption / fuelMultOf(d) : undefined;
          const energy = (d.extended?.virtual_energy ?? 0) > 0 ? (energyPerLap(d) ?? 0) / fuelMultOf(d) || undefined : undefined;
          const m = mergeMeasures(out.m, {
            lapS: lapDone && tracker.lastClean ? p.last_lap_time : undefined,
            bestS: p.best_lap_time,
            // Conso et énergie rangées en x1, comme l'usure : la feuille de relais les
            // ramène au multiplicateur de carburant de la séance visée.
            // Sec et pluie à part (D-137) ; juste après un changement de temps, rien.
            fuelPerLap: wet === false ? fuel : undefined,
            fuelWetPerLap: wet === true ? fuel : undefined,
            fuelCap: tel?.fuel_capacity,
            energyPerLap: wet === false ? energy : undefined,
            energyWetPerLap: wet === true ? energy : undefined,
            // Rangée en x1 : à la course, l'ingénieur la ramène au multiplicateur de la séance.
            wearPerLap: wears.length ? Math.max(...wears) : undefined,
            wearWheels: wears.length === 4 ? wears : undefined,
            pitLossS: pitLoss,
          });
          if (m !== out.m) out = { ...out, m };
          // Énergie par tour : mesurée à la ligne, sur le sec, elle manque aux fichiers de résultats.
          const perE = engineer.energy.perLap();
          if (lapDone && perE && perE > 0 && !d.game_replay && (d.weather?.path_wetness_avg ?? 0) <= 0.1)
            noteMeasure(track, car, { energy: perE / fuelMultOf(d) });
        }
        if (out !== state) store.set(combo, out);
      });
    })();

    return () => {
      disposed = true;
      off?.();
    };
  }, []);
}
