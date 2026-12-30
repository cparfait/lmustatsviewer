/**
 * Perte au stand vue depuis une fenêtre d'overlay (contexte séparé de l'app, où le store
 * n'est pas chargé) : relue dans la configuration avec la même règle que l'app
 * (`storedPitLoss`), puis complétée par la durée d'arrêt prévue par le jeu.
 *
 * `useOverlayPitLossSource` branche aussi le compte des arrêts à venir (`race_stops`, D-109) :
 * sans lui, les overlays comptaient 25 s par arrêt quel que soit le circuit (audit du 28/12, C-3).
 */

import { useEffect, useState } from "react";
import type { LiveData } from "@/lib/api";
import { appSetting, onAppEvent } from "@/lib/widgetLink";
import { effectivePitLoss, setRaceStopSource } from "@/lib/lmuRest";
import { PIT_LOSS_EVENT, PIT_LOSS_KEYS, pitCombo, pitLossMaps, storedPitLoss, wetForPit, type PitLossMaps } from "@/lib/storedPitLoss";

/** Relecture périodique : la perte mesurée change après un arrêt. */
const REFRESH_MS = 20_000;

/** Valeurs partagées par toute la fenêtre (une seule relecture, quel que soit le nombre de widgets). */
let maps: PitLossMaps = pitLossMaps(() => null);
const listeners = new Set<() => void>();
let stopReading: (() => void) | null = null;

async function read(): Promise<void> {
  const raw = await Promise.all(PIT_LOSS_KEYS.map((k) => appSetting(k)));
  maps = pitLossMaps((k) => raw[PIT_LOSS_KEYS.indexOf(k)]);
  listeners.forEach((cb) => cb());
}

/** Perte d'un arrêt type et temps de voie du combo affiché. */
export const overlayPitLoss = (d: LiveData) => storedPitLoss(maps, pitCombo(d), wetForPit(d));

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (!stopReading) {
    const load = () => void read().catch(() => {});
    load();
    const id = setInterval(load, REFRESH_MS);
    const off = onAppEvent(PIT_LOSS_EVENT, load);
    stopReading = () => {
      clearInterval(id);
      void off.then((f) => f()).catch(() => {});
    };
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size) {
      stopReading?.();
      stopReading = null;
    }
  };
}

/** Branche le compte des arrêts à venir sur la perte du circuit ; renvoie de quoi arrêter la relecture. */
export function startOverlayPitLoss(onRead: () => void = () => {}): () => void {
  setRaceStopSource((d) => {
    const { loss, lane } = overlayPitLoss(d);
    return { lossS: loss, laneLossS: lane };
  });
  return subscribe(onRead);
}

/** À monter dans toute fenêtre d'overlay ou page de widget (jamais dans l'app : son store fait foi). */
export function useOverlayPitLossSource(): void {
  useEffect(() => startOverlayPitLoss(), []);
}

export function usePitLossSetting(data: LiveData, sample = false): { loss: number; lane: number | null } {
  const [, refresh] = useState(0);
  useEffect(() => (sample ? undefined : subscribe(() => refresh((n) => n + 1))), [sample]);
  const { loss, lane } = storedPitLoss(sample ? pitLossMaps(() => null) : maps, pitCombo(data), wetForPit(data));
  return { loss: effectivePitLoss(data, loss, lane), lane };
}
