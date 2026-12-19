import { useEffect, useLayoutEffect } from "react";
import { isTauri } from "@/lib/api";
import { setUnits } from "@/lib/units";
import { useAppStore } from "@/stores/app";
import { useLmuRunning } from "@/stores/lmuRunning";
import { useOverlaysStore } from "@/stores/overlays";

/** Délai minimal entre deux relectures des unités du jeu au retour sur l'app (ms). */
const REREAD_MS = 20_000;

/**
 * Unités de l'app (D-97), monté une fois dans la fenêtre principale : relit celles du jeu quand il
 * se lance, quand il se ferme et au retour sur l'app (et à l'ouverture de Configuration ›
 * Affichage), puis les diffuse aux overlays (fenêtre, OBS, VR). Pas de relecture en boucle.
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

  // L'app est souvent lancée avant le jeu.
  const running = useLmuRunning();
  useEffect(() => {
    if (ready) void useAppStore.getState().refreshGameUnits();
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
