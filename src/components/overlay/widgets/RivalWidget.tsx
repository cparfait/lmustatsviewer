/**
 * Overlay Rival : voiture devant & derrière **dans la classe du joueur** (écart,
 * dernier tour) et tendance : temps repris ou perdu au dernier tour, et nombre de
 * tours pour revenir sur la voiture devant à ce rythme.
 */

import { useRef } from "react";
import { Swords } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { fmtLap, liveClassColor } from "@/components/overlay/format";
import { toneColor, useOverlayLook } from "@/components/overlay/look";
import type { LiveStanding } from "@/lib/api";
import { catchLaps, rivalView } from "@/lib/overlayCalc";
import type { WidgetProps } from "./types";

/** Écart relevé au passage du joueur sur la ligne, par voiture rivale. */
interface TrendMemo {
  lap: number;
  gaps: Record<string, number>;
  trend: Record<string, number>;
}

function Row({
  label,
  car,
  gap,
  showLast,
  trend,
  catchIn,
  t,
}: {
  label: string;
  car: LiveStanding | null;
  gap: number | null;
  showLast: boolean;
  /** Variation de l'écart au dernier tour (s, négatif = l'écart se réduit). */
  trend: number | null;
  catchIn: number | null;
  t: WidgetProps["t"];
}) {
  const look = useOverlayLook();
  const color = car ? liveClassColor(car.vehicle_class) : null;
  return (
    <div className="py-1">
      <div className="flex items-center gap-2">
        <span className="w-12 text-[10px] uppercase tracking-wide text-white/45">{label}</span>
        <span className="inline-block h-3 w-1 rounded-sm" style={{ background: color ?? "transparent" }} />
        <span className="flex-1 truncate text-[12px] font-medium">
          {car ? car.driver || car.vehicle_name : "—"}
        </span>
        {showLast && (
          <span className="font-mono text-[11px] text-white/60">{fmtLap(car?.last_lap_time ?? 0)}</span>
        )}
        <span className="w-12 text-right font-mono text-[12px] font-semibold tabular-nums">
          {car && gap != null ? gap.toFixed(1) : car ? "1L+" : "—"}
        </span>
      </div>
      {trend != null && (
        <div className="mt-0.5 flex items-center justify-end gap-2 font-mono text-[10px] tabular-nums">
          <span style={{ color: trend < 0 ? toneColor(look, "gain", "#4ade80") : toneColor(look, "loss", "#f87171") }}>
            {trend < 0 ? "▼" : "▲"} {Math.abs(trend).toFixed(2)} {t("overlays.elements.perLap")}
          </span>
          {catchIn != null && (
            <span className="text-white/55">{t("overlays.elements.catchIn", { count: catchIn })}</span>
          )}
        </div>
      )}
    </div>
  );
}

export function RivalWidget({ data, content, accent, t }: WidgetProps) {
  const view = rivalView(data.standings);
  const me = data.standings.find((s) => s.is_player);

  // Tendance : l'écart est relevé à chaque tour bouclé par le joueur ; la variation
  // d'un tour sur l'autre donne le rythme relatif (réinitialisé si le rival change).
  const memo = useRef<TrendMemo>({ lap: -1, gaps: {}, trend: {} });
  const keyOf = (c: LiveStanding | null) => (c ? String(c.id ?? c.driver) : "");
  if (me && me.total_laps !== memo.current.lap) {
    const m = memo.current;
    const next: TrendMemo = { lap: me.total_laps, gaps: {}, trend: {} };
    for (const [car, gap] of [
      [view.ahead, view.gapAhead],
      [view.behind, view.gapBehind],
    ] as const) {
      const k = keyOf(car);
      if (!k || gap == null) continue;
      next.gaps[k] = gap;
      if (m.lap >= 0 && me.total_laps === m.lap + 1 && m.gaps[k] != null) next.trend[k] = gap - m.gaps[k];
    }
    memo.current = next;
  }
  const showTrend = content.trend !== false;
  const trendAhead = showTrend ? (memo.current.trend[keyOf(view.ahead)] ?? null) : null;
  // Derrière : l'écart qui se réduit est une menace → on inverse pour lire « il reprend ».
  const trendBehind = showTrend ? (memo.current.trend[keyOf(view.behind)] ?? null) : null;

  return (
    <Panel accent={accent} style={{ width: 380 }}>
      <PanelHeader accent={accent} icon={Swords} title={t("overlays.items.rival.title")} />
      <div className="px-3 py-1.5">
        {content.ahead !== false && (
          <Row
            label={t("overlays.elements.ahead")}
            car={view.ahead}
            gap={view.gapAhead}
            showLast={content.lastLap !== false}
            trend={trendAhead}
            catchIn={catchLaps(view.gapAhead, trendAhead)}
            t={t}
          />
        )}
        <div className="my-1 h-px bg-white/10" />
        {content.behind !== false && (
          <Row
            label={t("overlays.elements.behind")}
            car={view.behind}
            gap={view.gapBehind}
            showLast={content.lastLap !== false}
            trend={trendBehind == null ? null : -trendBehind}
            catchIn={null}
            t={t}
          />
        )}
      </div>
    </Panel>
  );
}
