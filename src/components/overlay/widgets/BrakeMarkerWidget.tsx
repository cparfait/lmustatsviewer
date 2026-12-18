/**
 * Overlay « Repère de freinage » : barre qui se remplit à l'approche du point où
 * ta référence du coach commence à freiner (3 s avant), turquoise puis orange
 * puis rouge, avec la distance. Les repères viennent de l'app à chaque tour
 * (`useDriveCues`, évènement `brake-points`).
 */

import { fmtUnit } from "@/lib/units";
import { useEffect, useState } from "react";
import { Octagon } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { onAppEvent } from "@/lib/widgetLink";
import { listenerBag } from "@/lib/listenerBag";
import { BRAKE_POINTS_EVENT, brakeMarkerView, type BrakePointsPayload } from "@/lib/brakeCue";
import type { WidgetProps } from "./types";

export function BrakeMarkerWidget({ data, content, accent, t, sample }: WidgetProps) {
  const [ref, setRef] = useState<BrakePointsPayload | null>(null);
  useEffect(() => {
    if (sample) return;
    const bag = listenerBag();
    onAppEvent<BrakePointsPayload>(BRAKE_POINTS_EVENT, setRef).then(bag.add);
    return () => bag.dispose();
  }, [sample]);

  const tel = data.telemetry;
  const track = data.session?.track ?? "";
  const points = ref && ref.track === track ? ref.points : [];
  const view = sample
    ? { gapM: 85, fill: 0.7, color: "#f59e0b" }
    : tel
      ? brakeMarkerView(points, tel.lap_dist_est || tel.lap_dist, tel.speed_kmh / 3.6, data.session?.track_length ?? 0)
      : null;

  return (
    <Panel accent={accent} style={{ width: 300 }}>
      <PanelHeader accent={accent} icon={Octagon} title={t("overlays.items.brakemarker.title")} />
      <div className="flex min-h-[40px] items-center gap-3 px-3 py-2">
        {view ? (
          <>
            <div className="relative h-3 flex-1 overflow-hidden rounded bg-white/10">
              <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.round(view.fill * 100)}%`, background: view.color }} />
            </div>
            {content.gap !== false && (
              <span className="w-14 shrink-0 text-right font-mono text-[13px] font-bold tabular-nums" style={{ color: view.color }}>
                {fmtUnit("dist", view.gapM)}
              </span>
            )}
          </>
        ) : (
          <span className="text-[11px] text-white/35">
            {points.length ? t("overlays.extras.brakeWaiting") : t("overlays.extras.brakeNoRef")}
          </span>
        )}
      </div>
    </Panel>
  );
}
