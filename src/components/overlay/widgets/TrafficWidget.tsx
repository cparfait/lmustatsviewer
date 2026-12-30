/**
 * Overlay Trafic : toutes classes confondues, la voiture plus lente qu'on va
 * rattraper et la plus rapide qui va nous rattraper, en tours et en écart.
 */

import { classLabel } from "@/lib/staticData";
import { Panel } from "@/components/overlay/ui";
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
    <div className="border-l-4 px-2.5 py-2 leading-none" style={{ borderLeftColor: color ?? "rgba(255,255,255,0.4)" }}>
      <div className="flex items-baseline justify-between gap-2 text-[12px] text-white/75">
        <span className="font-semibold">{label}</span>
        {item && (
          <span className="truncate leading-[14px]" style={{ color: color ?? undefined }}>
            {classLabel(item.car.vehicle_class)}
          </span>
        )}
      </div>
      {item ? (
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="min-w-0 flex-1 truncate text-[16px] font-semibold leading-[20px]">
            {item.car.driver || item.car.vehicle_name}
          </span>
          <span className="shrink-0 text-[14px] text-white/75">{item.gapS.toFixed(1)} s</span>
          <span className="shrink-0 text-[18px] font-bold">
            {t("overlays.traffic.inLaps", { laps: item.laps < 1 ? "<1" : item.laps.toFixed(1) })}
          </span>
        </div>
      ) : (
        <div className="mt-1 text-[16px] leading-[20px] text-white/60">{t("overlays.traffic.none")}</div>
      )}
    </div>
  );
}

export function TrafficWidget({ data, content, accent, t, sample }: WidgetProps) {
  const view = sample ? SAMPLE : trafficView(data);
  const colors = content.classColors !== false;
  return (
    <Panel accent={accent} style={{ width: 340 }}>
      <div className="divide-y divide-white/10">
        {content.ahead !== false && <Row label={t("overlays.traffic.ahead")} item={view.ahead} t={t} colors={colors} />}
        {content.behind !== false && <Row label={t("overlays.traffic.behind")} item={view.behind} t={t} colors={colors} />}
      </div>
    </Panel>
  );
}
