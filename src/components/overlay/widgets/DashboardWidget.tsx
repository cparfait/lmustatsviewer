/**
 * Overlay « Séance » (ex-Tableau de bord + Endurance) : position, tours, temps ou
 * tours restants, chronos, tours du relais en cours, arrêts, carburant.
 */

import { LayoutGrid } from "lucide-react";
import { Panel, PanelHeader, Stat } from "@/components/overlay/ui";
import { fmtLap, positionStat } from "@/components/overlay/format";
import { trackStint } from "@/components/overlay/stintTracker";
import type { LiveData } from "@/lib/api";
import type { WidgetProps } from "./types";

/** « 1:23:45 » / « 12:05 ». */
function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Temps restant (course au temps) ou tours restants (course aux tours) ; null sinon. */
function remaining(data: LiveData, t: WidgetProps["t"]): string | null {
  const sc = data.session;
  if (!sc) return null;
  if (sc.end_et > 0 && sc.end_et > sc.session_time) return fmtClock(sc.end_et - sc.session_time);
  if (sc.max_laps > 0 && sc.max_laps < 1000 && data.player) {
    return t("overlays.elements.lapsCount", { count: Math.max(0, sc.max_laps - data.player.total_laps) });
  }
  return null;
}

export function DashboardWidget({ data, content, accent, t }: WidgetProps) {
  const p = data.player;
  const tel = data.telemetry;
  const stint = trackStint(data);
  const left = remaining(data, t);
  return (
    <Panel accent={accent} style={{ width: 340 }}>
      <PanelHeader accent={accent} icon={LayoutGrid} title={t("overlays.items.dashboard.title")} />
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3">
        {content.position !== false && (
          <Stat label={t("overlays.elements.position")} {...positionStat(data, t)} />
        )}
        {content.laps !== false && (
          <Stat label={t("overlays.elements.laps")} value={p ? String(p.total_laps) : "—"} />
        )}
        {content.timeLeft !== false && (
          <Stat label={t("overlays.elements.timeLeft")} value={left ?? "—"} />
        )}
        {content.lastLap !== false && (
          <Stat label={t("overlays.elements.lastLap")} value={fmtLap(p?.last_lap_time ?? 0)} />
        )}
        {content.bestLap !== false && (
          <Stat label={t("overlays.elements.bestLap")} value={fmtLap(p?.best_lap_time ?? 0)} />
        )}
        {content.stint !== false && (
          <Stat
            label={t("overlays.elements.stintN", { n: stint.stint })}
            value={t("overlays.elements.lapsCount", { count: stint.laps.length })}
          />
        )}
        {content.pitstops !== false && (
          <Stat label={t("overlays.elements.pitstops")} value={String(p?.num_pitstops ?? 0)} />
        )}
        {content.fuel !== false && (
          <Stat
            label={t("overlays.elements.fuel")}
            value={tel ? tel.fuel.toFixed(1) : "—"}
            unit="L"
          />
        )}
      </div>
    </Panel>
  );
}
