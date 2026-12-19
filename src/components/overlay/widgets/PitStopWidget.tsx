/**
 * Overlay Arrêt au stand : durée prévue de l'arrêt (menu des stands du jeu),
 * temps de traversée de la voie (mesuré au premier passage), perte totale, tours
 * et minutes tenus après le plein, position à la sortie, voitures dans la voie.
 */

import { Timer } from "lucide-react";
import { Panel, PanelHeader, Stat } from "@/components/overlay/ui";
import { toneColor, useOverlayLook } from "@/components/overlay/look";
import { usePitLossSetting } from "@/components/overlay/usePitLossSetting";
import { pitScreen, plannedStopSeconds } from "@/lib/lmuRest";
import { litresFromText } from "@/lib/racePlan/stopTime";
import { predictPitExit } from "@/lib/spotter";
import { lapsAfterFill, carPace, pitOccupancy, isRelativeFuelText, energyLapsAfterStop } from "@/lib/overlayPit";
import type { WidgetProps } from "./types";

/** Au-delà, l'arrêt est long (réparations) : affiché en alerte. */
export const LONG_STOP_S = 60;

const SAMPLE = { stop: 34.5, lane: 23.8, after: 14.2, mins: 49, exitPos: 6, inLane: 2, stopped: 1 };

export function PitStopWidget({ data, content, accent, t, sample }: WidgetProps) {
  const look = useOverlayLook();
  const bad = toneColor(look, "loss", "#f87171");
  const { lane } = usePitLossSetting(data, sample);
  const pit = pitScreen(data.rest);
  const stop = sample ? SAMPLE.stop : plannedStopSeconds(data.rest);
  const laneS = sample ? SAMPLE.lane : lane;
  const total = stop != null && laneS != null ? stop + laneS : null;
  const loss = total ?? null;

  const tel = data.telemetry;
  const fuelItem = pit?.pit_menu.find((m) => /FUEL/i.test(m.name));
  const added = fuelItem ? litresFromText(fuelItem.text) : null;
  const perLap = pit?.fuel_per_lap ?? (tel && tel.fuel_consumption > 0 ? tel.fuel_consumption : null);
  const fuelAfter = sample
    ? SAMPLE.after
    : tel && perLap
      ? lapsAfterFill(tel.fuel, added, pit?.max_fuel ?? null, perLap, isRelativeFuelText(fuelItem?.text ?? "+"))
      : null;
  // Voiture à énergie virtuelle : la ressource qui tient le moins après l'arrêt (C-5).
  const energyAfter = sample ? null : energyLapsAfterStop(data);
  const afterLaps = energyAfter != null && (fuelAfter == null || energyAfter < fuelAfter) ? energyAfter : fuelAfter;
  const me = data.standings.find((s) => s.is_player);
  const pace = me ? carPace(me) : 0;
  const afterMins = sample ? SAMPLE.mins : afterLaps != null && pace > 0 ? (afterLaps * pace) / 60 : null;
  const exit = sample ? { newPos: SAMPLE.exitPos } : loss != null ? predictPitExit(data, loss, true) : null;
  const occ = sample ? { inLane: SAMPLE.inLane, stopped: SAMPLE.stopped } : pitOccupancy(data);
  const s1 = (v: number | null) => (v != null ? v.toFixed(1) : "—");

  return (
    <Panel accent={accent} style={{ width: 300 }}>
      <PanelHeader accent={accent} icon={Timer} title={t("overlays.items.pitstop.title")} />
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3">
        {content.stop !== false && (
          <Stat
            label={t("overlays.pitstop.stop")}
            value={s1(stop)}
            unit="s"
            color={stop != null && stop >= LONG_STOP_S ? bad : undefined}
          />
        )}
        {content.lane !== false && <Stat label={t("overlays.pitstop.lane")} value={s1(laneS)} unit="s" />}
        {content.total !== false && <Stat label={t("overlays.pitstop.total")} value={s1(total)} unit="s" />}
        {content.exitPos !== false && (
          <Stat label={t("overlays.pitstop.exitPos")} value={exit ? `P${exit.newPos}` : "—"} />
        )}
        {content.afterFill !== false && (
          <Stat
            label={t("overlays.pitstop.afterFill")}
            value={afterLaps != null ? afterLaps.toFixed(1) : "—"}
            unit={afterMins != null ? t("overlays.pitstop.minutes", { count: Math.floor(afterMins) }) : undefined}
          />
        )}
        {content.occupancy !== false && (
          <Stat
            label={t("overlays.pitstop.occupancy")}
            value={`${occ.inLane}`}
            unit={occ.stopped > 0 ? t("overlays.pitstop.stopped", { count: occ.stopped }) : undefined}
          />
        )}
      </div>
      {stop != null && stop >= LONG_STOP_S && content.stop !== false && (
        <div className="px-3 pb-2 text-[10px] font-semibold" style={{ color: bad }}>
          {t("overlays.pitstop.longStop")}
        </div>
      )}
    </Panel>
  );
}
