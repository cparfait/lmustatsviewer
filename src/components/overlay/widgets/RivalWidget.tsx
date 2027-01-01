/**
 * Overlay Rival : voiture devant & derrière **dans la classe du joueur** (écart,
 * dernier tour) et tendance : temps repris ou perdu au dernier tour, et nombre de
 * tours pour revenir sur la voiture devant à ce rythme.
 */

import { useRef } from "react";
import { Panel } from "@/components/overlay/ui";
import { fmtLap, liveClassColor } from "@/components/overlay/format";
import { SEMANTIC } from "@/components/overlay/look";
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
  const color = car ? liveClassColor(car.vehicle_class) : null;
  return (
    <div className="border-l-4 px-2.5 py-2 leading-none tabular-nums" style={{ borderLeftColor: color ?? "rgba(255,255,255,0.4)" }}>
      <div className="flex items-baseline justify-between text-[13px] text-white/75">
        <span className="text-[12px] font-semibold">{label}</span>
        {showLast && car && <span>{fmtLap(car.last_lap_time)}</span>}
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[16px] font-semibold leading-[22px]">{car ? car.driver || car.vehicle_name : "—"}</span>
        <span className="text-[22px] font-bold">{car && gap != null ? gap.toFixed(1) : car ? "1L+" : "—"}</span>
      </div>
      {trend != null && (
        <div className="mt-1 flex items-baseline justify-end gap-2 text-[14px] font-semibold">
          {catchIn != null && <span className="font-normal text-white/75">{t("overlays.elements.catchIn", { count: catchIn })}</span>}
          <span style={{ color: trend < 0 ? SEMANTIC.gain : SEMANTIC.loss }}>
            {trend < 0 ? "▼" : "▲"} {Math.abs(trend).toFixed(2)} {t("overlays.elements.perLap")}
          </span>
        </div>
      )}
    </div>
  );
}

export function RivalWidget({ data, content, accent, t }: WidgetProps) {
  const view = rivalView(data.standings, data.session?.track_length ?? 0);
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
      <div className="divide-y divide-white/10">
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
