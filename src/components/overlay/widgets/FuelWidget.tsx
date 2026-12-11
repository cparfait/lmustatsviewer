/**
 * Overlay Carburant : carburant, conso, tours restants, à ajouter — et, sur les
 * voitures à énergie virtuelle (Hypercar, LMGT3), l'énergie restante en tours,
 * la consommation à viser pour finir et la fenêtre d'arrêt d'après la ressource
 * qui s'épuise en premier.
 */

import { Fuel } from "lucide-react";
import { Panel, PanelHeader, Stat } from "@/components/overlay/ui";
import { computeFuelToFinish } from "@/components/overlay/format";
import type { LiveData } from "@/lib/api";
import { EMPTY_LAP_RATE, ratePerLap, stepLapRate, type LapRateState } from "@/lib/overlayCalc";
import type { WidgetProps } from "./types";
import { toneColor, useOverlayLook } from "@/components/overlay/look";

/** Suivi de l'énergie virtuelle par tour, partagé par la fenêtre (survit au masquage). */
let veKey = "";
let veState: LapRateState = EMPTY_LAP_RATE;

/** Énergie virtuelle consommée par tour (fraction 0-1), ou null tant qu'inconnue. */
function veRate(data: LiveData): number | null {
  const ve = data.extended?.virtual_energy ?? 0;
  const sc = data.session;
  const p = data.player;
  if (!sc || !p || ve <= 0) return null;
  if (sc.track === "Sample") return 0.048;
  const key = `${sc.track}|${sc.session}`;
  if (key !== veKey) {
    veKey = key;
    veState = EMPTY_LAP_RATE;
  }
  veState = stepLapRate(veState, p.total_laps, ve);
  return ratePerLap(veState);
}

export function FuelWidget({ data, content, accent, t }: WidgetProps) {
  const look = useOverlayLook();
  const tel = data.telemetry;
  const ext = data.extended;
  const calc = computeFuelToFinish(data.session, data.player, tel);
  const ve = ext && ext.virtual_energy > 0 ? ext.virtual_energy : 0;
  const veUse = veRate(data);
  const veLaps = ve > 0 && veUse ? ve / veUse : null;
  const fuelLaps = tel && tel.fuel_laps_remaining > 0 ? tel.fuel_laps_remaining : null;
  // Ressource limitante : celle qui tient le moins de tours.
  const limitLaps =
    veLaps != null && fuelLaps != null ? Math.min(veLaps, fuelLaps) : (veLaps ?? fuelLaps);
  const sessionLeft = calc?.lapsLeft ?? null;
  const good = toneColor(look, "gain", "#4ade80");
  const bad = toneColor(look, "loss", "#f87171");

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      <PanelHeader accent={accent} icon={Fuel} title={t("overlays.items.fuel.title")} />
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3">
        <Stat
          label={t("overlays.elements.fuel")}
          value={tel ? tel.fuel.toFixed(1) : "—"}
          unit="L"
        />
        {content.consumption !== false && (
          <Stat
            label={t("overlays.elements.consumption")}
            value={tel && tel.fuel_consumption > 0 ? tel.fuel_consumption.toFixed(2) : "—"}
            unit={t("overlays.elements.litresPerLap")}
          />
        )}
        {content.lapsLeft !== false && (
          <Stat
            label={t("overlays.elements.lapsLeft")}
            value={fuelLaps != null ? fuelLaps.toFixed(1) : "—"}
          />
        )}
        {content.toAdd !== false && (
          <Stat
            label={t("overlays.elements.toAdd")}
            // Seuil « OK » = 0.05 L, cohérent avec la page Live et le Coach IA
            // (strategy.ts) — évite d'afficher « OK » à carburant pile-poil.
            value={calc ? (calc.fuelToAdd > 0.05 ? `+${calc.fuelToAdd.toFixed(1)}` : "OK") : "—"}
            unit={calc && calc.fuelToAdd > 0.05 ? "L" : undefined}
            color={calc ? (calc.fuelToAdd > 0.05 ? bad : good) : undefined}
          />
        )}
        {/* Énergie virtuelle (voitures hybrides WEC uniquement) */}
        {content.virtualEnergy !== false && ve > 0 && (
          <>
            <Stat label={t("overlays.elements.virtualEnergy")} value={(ve * 100).toFixed(1)} unit="%" />
            <Stat
              label={t("overlays.elements.veLapsLeft")}
              value={veLaps != null ? veLaps.toFixed(1) : "—"}
              unit={veUse ? `${(veUse * 100).toFixed(1)}%/${t("overlays.elements.lapUnit")}` : undefined}
            />
          </>
        )}
        {/* Consommation à viser pour finir sans s'arrêter (ressource limitante). */}
        {content.fuelTarget !== false && sessionLeft != null && sessionLeft > 0 && tel && (
          <Stat
            label={t("overlays.elements.targetPerLap")}
            value={
              ve > 0 && veUse
                ? ((ve * 100) / sessionLeft).toFixed(1)
                : (tel.fuel / sessionLeft).toFixed(2)
            }
            unit={ve > 0 && veUse ? `%/${t("overlays.elements.lapUnit")}` : t("overlays.elements.litresPerLap")}
            color={limitLaps != null && limitLaps >= sessionLeft ? good : undefined}
          />
        )}
        {content.pitWindow !== false && limitLaps != null && (
          <Stat
            label={t("overlays.elements.pitWindow")}
            value={
              sessionLeft != null && limitLaps >= sessionLeft
                ? t("overlays.elements.noStop")
                : t("overlays.elements.pitInLaps", { count: Math.max(0, Math.floor(limitLaps)) })
            }
            color={sessionLeft != null && limitLaps >= sessionLeft ? good : limitLaps < 2 ? bad : undefined}
          />
        )}
      </div>
    </Panel>
  );
}
