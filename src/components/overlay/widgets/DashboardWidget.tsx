/**
 * Overlay « Séance » (ex-Tableau de bord + Endurance) : position, tours, temps ou
 * tours restants, chronos, tours du relais en cours, arrêts, carburant.
 */

import { unitName, unitNum } from "@/lib/units";
import { LayoutGrid } from "lucide-react";
import { Panel, PanelHeader, Stat } from "@/components/overlay/ui";
import { fmtLap, positionStat } from "@/components/overlay/format";
import { trackStint } from "@/components/overlay/stintTracker";
import type { LiveData } from "@/lib/api";
import type { WidgetProps } from "./types";
import { finishEstimate } from "@/lib/overlayExtras";
import { lapsBehindLeader, raceLapsLeft } from "@/lib/strategy";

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
    // Tours de retard compris : la course finit quand le leader boucle le dernier (audit L-10).
    return t("overlays.elements.lapsCount", { count: Math.max(0, raceLapsLeft(sc, data.player.total_laps, lapsBehindLeader(data)) ?? 0) });
  }
  return null;
}

export function DashboardWidget({ data, content, accent, t }: WidgetProps) {
  const p = data.player;
  const tel = data.telemetry;
  const stint = trackStint(data);
  const left = remaining(data, t);
  const fin = content.finish === true ? finishEstimate(data) : null;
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
            value={tel ? unitNum("vol", tel.fuel, 1) : "—"}
            unit={unitName("vol")}
          />
        )}
      </div>
      {fin && (
        // Course au temps : tours qu'il reste à boucler, tour en plus, carburant d'un tour.
        <div className="flex flex-wrap items-baseline gap-x-2 border-t border-white/10 px-3 py-1.5 text-[11px]">
          <span className="text-[9px] uppercase tracking-wide text-white/45">{t("overlays.extras.finishLabel")}</span>
          <span className="font-mono font-semibold">{t("overlays.extras.finishLaps", { count: fin.lapsLeft })}</span>
          {fin.extraLap && <span className="font-bold text-amber-400">{t("overlays.extras.finishExtra")}</span>}
          {fin.tight && <span className="text-white/55">{t("overlays.extras.finishTight")}</span>}
          <span className="text-white/55">{t("overlays.extras.finishLeader", { count: fin.leaderLapsLeft })}</span>
          {fin.fuelNeeded != null ? (
            // Besoin pour finir, et la marge à bord : rouge s'il en manque, ambre sous un tour.
            <span
              className={`ml-auto font-mono ${
                fin.fuelMargin == null ? "text-white/55"
                  : fin.fuelMargin < 0 ? "font-bold text-red-400"
                  : fin.fuelPerLap != null && fin.fuelMargin < fin.fuelPerLap ? "text-amber-400"
                  : "text-emerald-400"
              }`}
            >
              {t("overlays.extras.finishNeed", { fuel: fin.fuelNeeded.toFixed(1) })}
              {fin.fuelMargin != null && ` (${fin.fuelMargin >= 0 ? "+" : "−"}${unitNum("vol", Math.abs(fin.fuelMargin), 1)})`}
            </span>
          ) : null}
        </div>
      )}
    </Panel>
  );
}
