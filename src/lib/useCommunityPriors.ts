/**
 * Valeurs de départ de l'ingénieur (D-93), tenues à jour dès l'entrée en piste, sans
 * attendre un tour bouclé : conso et énergie attendues (essais, sinon communauté), usure
 * et chauffe de la communauté. Sous la pluie : seulement ta conso mesurée sous la pluie (D-137).
 * Monté une seule fois (App.tsx), passif.
 */
import { useEffect } from "react";
import { isTauri, live, type LiveData } from "@/lib/api";
import { communityCarSync, communityRaceSync, wearFor } from "@/lib/communityRace";
import { expectedUse } from "@/lib/engineer/expected";
import { engineer } from "@/lib/engineer/state";
import { fuelAtMult, wetRun } from "@/lib/racePlan/prep";
import { fuelMultOf, usePrepStore, wearMultOf } from "@/lib/racePlan/useRacePrep";

const EVERY_MS = 2000;

export function applyPriors(d: LiveData): void {
  const me = d.standings.find((s) => s.is_player);
  const track = d.session?.track ?? "";
  const vehicle = me?.vehicle_name || d.player?.vehicle || "";
  if (!me || !track || !vehicle) {
    engineer.expected = { fuel: null, energy: null };
    return;
  }
  const tel = d.telemetry;
  const wet = wetRun(d);
  const cls = me.vehicle_class;
  const car = wet ? null : communityCarSync(track, cls, vehicle);
  const mult = fuelMultOf(d);
  const hybrid = (d.extended?.virtual_energy ?? 0) > 0;
  // `car` est absent sous la pluie : la communauté ne mesure la conso que sur le sec.
  engineer.expected = expectedUse(fuelAtMult(usePrepStore.getState().byCombo[`${track}::${vehicle}`]?.m, mult, wet), {
    // Voiture à énergie virtuelle : c'est l'énergie qui limite, pas les litres.
    fuelPerLap: !hybrid && car?.fuel_per_lap && tel && tel.fuel_capacity > 0 ? car.fuel_per_lap.value * tel.fuel_capacity * mult : null,
    energyPerLap: car?.energy_per_lap ? Math.min(1, car.energy_per_lap.value * mult) : null,
  });
  engineer.tyreWear.setMultiplier(wearMultOf(d));
  engineer.tyreWear.setCommunity(wearFor(car, tel?.front_compound));
  const warm = wet ? null : communityRaceSync(track, cls)?.warmup?.value;
  engineer.warmupCommunity = warm != null ? { key: `${track}::${cls}`, s: warm } : null;
}

export function useCommunityPriors(): void {
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let off: (() => void) | null = null;
    let last = 0;
    void live
      .onData((d) => {
        const now = Date.now();
        if (disposed || now - last < EVERY_MS) return;
        last = now;
        applyPriors(d);
      })
      .then((f) => {
        if (disposed) f();
        else off = f;
      });
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
}
