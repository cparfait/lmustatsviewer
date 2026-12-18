import { useEffect, useLayoutEffect } from "react";
import { isTauri } from "@/lib/api";
import { setUnits } from "@/lib/units";
import { useAppStore } from "@/stores/app";
import { useLmuRunning } from "@/stores/lmuRunning";
import { useOverlaysStore } from "@/stores/overlays";

/** Relecture des unités du jeu : délai minimal au retour sur l'app, et cadence pendant qu'il tourne (ms). */
const REREAD_MS = 20_000;

/**
 * Unités de l'app (D-97), monté une fois dans la fenêtre principale : relit celles du jeu quand il
 * se lance, pendant qu'il tourne, quand il se ferme et au retour sur l'app, puis les diffuse aux overlays (fenêtre, OBS, VR).
 */
export function useUnitsSync(): void {
  const units = useAppStore((s) => s.units);
  const ready = useAppStore((s) => s.configLoaded);
  const overlaysLoaded = useOverlaysStore((s) => s.loaded);

  useEffect(() => {
    if (!isTauri() || !ready) return;
    if (!overlaysLoaded) void useOverlaysStore.getState().load();
    else useOverlaysStore.getState().setUnits(units);
  }, [units, ready, overlaysLoaded]);

  // L'app est souvent lancée avant le jeu, et l'option peut changer en pleine partie.
  const running = useLmuRunning();
  useEffect(() => {
    if (!ready) return;
    void useAppStore.getState().refreshGameUnits();
    if (!running) return;
    const id = setInterval(() => void useAppStore.getState().refreshGameUnits(), REREAD_MS);
    return () => clearInterval(id);
  }, [ready, running]);

  useEffect(() => {
    let last = Date.now();
    const reread = () => {
      if (Date.now() - last < REREAD_MS) return;
      last = Date.now();
      void useAppStore.getState().refreshGameUnits();
    };
    window.addEventListener("focus", reread);
    return () => window.removeEventListener("focus", reread);
  }, []);
}

/** Côté overlays et widgets : prend les unités de la config reçue, avant l'affichage. */
export function useServedUnits(): void {
  const units = useOverlaysStore((s) => s.cfg.units);
  useLayoutEffect(() => {
    setUnits(units);
  }, [units]);
}
