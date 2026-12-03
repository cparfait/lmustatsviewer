/** Radar de pilotage (5 axes, 0-100) de la vue Studio, en SVG. Axe sans note : grisé. */

import { useTranslation } from "react-i18next";
import { RADAR_AXES, type RadarAxis } from "@/lib/telemetry/drivingRadar";

export function StudioRadar({ scores }: { scores: Record<RadarAxis, number | null> }) {
  const { t } = useTranslation();
  const size = 220;
  const c = size / 2;
  const r = 78;
  const angle = (k: number) => -Math.PI / 2 + (k * 2 * Math.PI) / RADAR_AXES.length;
  const at = (k: number, f: number) => [c + Math.cos(angle(k)) * r * f, c + Math.sin(angle(k)) * r * f] as const;
  const ring = (f: number) => RADAR_AXES.map((_, k) => at(k, f).join(",")).join(" ");
  const poly = RADAR_AXES.map((a, k) => at(k, Math.max(0.04, (scores[a] ?? 0) / 100)).join(",")).join(" ");
  const known = RADAR_AXES.some((a) => scores[a] != null);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-full max-w-[260px]" role="img" aria-label={t("studio.radar")}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" className="stroke-border" strokeWidth={1} />
      ))}
      {RADAR_AXES.map((_, k) => {
        const [x, y] = at(k, 1);
        return <line key={k} x1={c} y1={c} x2={x} y2={y} className="stroke-border" strokeWidth={1} />;
      })}
      {known && <polygon points={poly} className="fill-primary/25 stroke-primary" strokeWidth={2} />}
      {RADAR_AXES.map((a, k) => {
        const [x, y] = at(k, 1.22);
        const v = scores[a];
        return (
          <text
            key={a}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={10}
            className={v == null ? "fill-muted-foreground/50" : "fill-foreground"}
          >
            {t(`studio.axis_${a}`)}
            {v != null ? ` ${Math.round(v)}` : ""}
          </text>
        );
      })}
    </svg>
  );
}
