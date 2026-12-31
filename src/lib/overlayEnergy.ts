/** Énergie virtuelle par tour des overlays (Carburant). */
import type { LiveData } from "@/lib/api";
import { neutralisedNow } from "@/lib/engineer/neutralised";
import { EnergyTracker } from "@/lib/engineer/pitWindow";
import { guardPerLap, officialEnergyPerLap } from "@/lib/lmuRest";
import { LapQuality } from "@/lib/overlayCalc";

/** Suivi de l'énergie virtuelle par tour, partagé par la fenêtre (survit au masquage). */
let veKey = "";
let veTrack = new EnergyTracker();
let veLap = new LapQuality();

/**
 * Énergie virtuelle consommée par tour (fraction 0-1), ou null tant qu'inconnue. Même mesure et
 * même garde-fou que l'ingénieur (`liveRange.energyPerLap`) : trois tours neutralisés doublaient
 * l'autonomie affichée (audit du 31/12, C-1).
 */
export function veRate(data: LiveData): number | null {
  const ve = data.extended?.virtual_energy ?? 0;
  const sc = data.session;
  const p = data.player;
  if (!sc || !p || ve <= 0) return null;
  if (sc.track === "Sample") return 0.048;
  const key = `${sc.track}|${sc.session}`;
  if (key !== veKey) {
    veKey = key;
    veTrack = new EnergyTracker();
    veLap = new LapQuality();
  }
  const done = veLap.update(p.total_laps, neutralisedNow(data), data.standings.find((s) => s.is_player)?.in_pits ?? false);
  if (done) veTrack.push(ve, done.neutral, done.pitted);
  return guardPerLap(veTrack.perLap(), officialEnergyPerLap(data.rest))?.perLap ?? null;
}
