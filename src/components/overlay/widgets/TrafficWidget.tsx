/**
 * Overlay Trafic : toutes classes confondues, la voiture plus lente qu'on va
 * rattraper et la plus rapide qui va nous rattraper, en tours et en écart.
 */

import { classLabel } from "@/lib/staticData";
import { ArrowLeftRight } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { liveClassColor } from "@/components/overlay/format";
import { trafficView, type TrafficCar } from "@/lib/overlayPit";
import type { LiveStanding } from "@/lib/api";
import type { WidgetProps } from "./types";

const SAMPLE_CAR = (driver: string, cls: string): LiveStanding =>
  ({ driver, vehicle_class: cls, vehicle_name: "", position: 0 }) as unknown as LiveStanding;
const SAMPLE = {
  ahead: { car: SAMPLE_CAR("M. Rossi", "GT3"), gapS: 6.4, laps: 1.8 },
  behind: { car: SAMPLE_CAR("A. Laurent", "Hypercar"), gapS: 9.1, laps: 2.6 },
};

function Row({ label, item, t, colors }: { label: string; item: TrafficCar | null; t: WidgetProps["t"]; colors: boolean }) {
  const color = item && colors ? liveClassColor(item.car.vehicle_class) : null;
  return (
    <div className="flex items-center gap-2 py-1">
      <span className="w-[68px] shrink-0 text-[10px] font-semibold uppercase tracking-wide text-white/45">{label}</span>
      {item ? (
        <>
          <span className="inline-block h-3 w-1 shrink-0 rounded-sm" style={{ background: color ?? "rgba(255,255,255,0.4)" }} />
          <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
            {item.car.driver || item.car.vehicle_name}
            <span className="ml-1 text-[9px] text-white/40">{classLabel(item.car.vehicle_class)}</span>
          </span>
          <span className="shrink-0 text-right font-mono text-[11px] tabular-nums">
            {t("overlays.traffic.inLaps", { laps: item.laps < 1 ? "<1" : item.laps.toFixed(1) })}
          </span>
          <span className="w-10 shrink-0 text-right font-mono text-[10px] text-white/50 tabular-nums">
            {item.gapS.toFixed(1)}s
          </span>
        </>
      ) : (
        <span className="text-[11px] text-white/35">{t("overlays.traffic.none")}</span>
      )}
    </div>
  );
}

export function TrafficWidget({ data, content, accent, t, sample }: WidgetProps) {
  const view = sample ? SAMPLE : trafficView(data);
  const colors = content.classColors !== false;
  return (
    <Panel accent={accent} style={{ width: 340 }}>
      <PanelHeader accent={accent} icon={ArrowLeftRight} title={t("overlays.items.traffic.title")} />
      <div className="px-3 py-1.5">
        {content.ahead !== false && <Row label={t("overlays.traffic.ahead")} item={view.ahead} t={t} colors={colors} />}
        {content.behind !== false && <Row label={t("overlays.traffic.behind")} item={view.behind} t={t} colors={colors} />}
      </div>
    </Panel>
  );
}
