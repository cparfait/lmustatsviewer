/**
 * Graphique d'une réponse du Coach IA (bloc ```chart```, cf. `lib/ai/coachCharts.ts`) :
 * barres ou courbes, 4 séries au plus, temps au tour affichés m:ss.mmm.
 */
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CoachChart as Spec } from "@/lib/ai/coachCharts";
import { formatTime } from "@/lib/utils";

// Variables du thème : `--color-*` (Tailwind 4). Sans le préfixe, la couleur est
// invalide et le SVG retombe sur du noir (barres noires, axes invisibles).
const COLORS = ["var(--color-primary)", "#0ea5e9", "#10b981", "#f59e0b"];
const TICK = { fontSize: 11, fill: "var(--color-muted-foreground)" };
const AXIS_LINE = { stroke: "var(--color-border)" };
const LABEL_STYLE = { fontSize: 11, fill: "var(--color-foreground)" };

function formatValue(v: number, unit: string): string {
  if (unit === "lap") return formatTime(v);
  const n =
    Math.abs(v) >= 100
      ? v.toFixed(1)
      : Math.abs(v) >= 10
        ? v.toFixed(2)
        : v.toFixed(3);
  return unit ? `${n} ${unit}` : n;
}

export function CoachChart({ chart }: { chart: Spec }) {
  const data = chart.labels.map((label, i) => {
    const row: Record<string, string | number | null> = { label };
    chart.series.forEach((s, k) => (row[`s${k}`] = s.values[i]));
    return row;
  });
  const all = chart.series
    .flatMap((s) => s.values)
    .filter((v): v is number => v != null);
  const min = Math.min(...all);
  const max = Math.max(...all);
  // Temps au tour : axe resserré autour des valeurs (des barres à zéro écraseraient les écarts).
  const tight = chart.unit === "lap" || (min > 0 && (max - min) / max < 0.15);
  const pad = (max - min) * 0.15 || Math.abs(max) * 0.01 || 1;
  const domain: [number | string, number | string] = tight
    ? [Math.max(0, min - pad), max + pad]
    : ["auto", "auto"];
  // Valeur écrite sur chaque point tant que ça reste lisible (au-delà : axes et infobulle).
  const labelled = data.length * chart.series.length <= 16;
  const labelText = (v: number) =>
    formatValue(v, chart.unit === "lap" ? "lap" : "");
  const dense = data.length > 30;
  const slanted = data.length > 6 && !dense;
  const common = {
    data,
    margin: { top: 20, right: 12, bottom: 4, left: 4 },
  };
  // Tableau et non fragment : recharts 2 ne voit pas les enfants d'un fragment sous
  // React 19 (axes, grille et infobulle n'étaient pas dessinés du tout).
  const axes = [
    <CartesianGrid
      key="grid"
      strokeDasharray="3 3"
      stroke="var(--color-border)"
      opacity={0.5}
    />,
    <XAxis
      key="x"
      dataKey="label"
      tick={TICK}
      axisLine={AXIS_LINE}
      tickLine={AXIS_LINE}
      // Courbe de télémétrie (plus de 30 points) : quelques repères, à plat.
      interval={dense ? 9 : 0}
      angle={slanted ? -25 : 0}
      textAnchor={slanted ? "end" : "middle"}
      height={slanted ? 50 : 24}
    />,
    <YAxis
      key="y"
      domain={domain}
      allowDataOverflow={tight}
      tick={TICK}
      axisLine={AXIS_LINE}
      tickLine={AXIS_LINE}
      width={chart.unit === "lap" ? 64 : 52}
      tickFormatter={(v: number) =>
        formatValue(v, chart.unit === "lap" ? "lap" : "")
      }
    />,
    <Tooltip
      key="tip"
      formatter={(v: number) => formatValue(v, chart.unit)}
      contentStyle={{
        background: "var(--color-popover)",
        border: "1px solid var(--color-border)",
        borderRadius: 6,
        fontSize: 12,
      }}
      labelStyle={{ color: "var(--color-popover-foreground)" }}
      cursor={{ fill: "var(--color-muted-foreground)", opacity: 0.12 }}
    />,
    chart.series.length > 1 ? (
      <Legend
        key="legend"
        wrapperStyle={{ fontSize: 11, color: "var(--color-muted-foreground)" }}
      />
    ) : null,
  ];
  return (
    <figure className="mt-3 rounded-lg border border-border/60 bg-background/60 p-3">
      {chart.title && (
        <figcaption className="mb-2 text-xs font-semibold text-foreground">
          {chart.title}
        </figcaption>
      )}
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chart.type === "line" ? (
            <LineChart {...common}>
              {axes}
              {chart.series.map((s, k) => (
                <Line
                  key={k}
                  dataKey={`s${k}`}
                  name={s.name}
                  stroke={COLORS[k]}
                  strokeWidth={2}
                  dot={dense ? false : { r: 3 }}
                  connectNulls
                >
                  {labelled && (
                    <LabelList
                      dataKey={`s${k}`}
                      position="top"
                      formatter={labelText}
                      style={LABEL_STYLE}
                    />
                  )}
                </Line>
              ))}
            </LineChart>
          ) : (
            <BarChart {...common}>
              {axes}
              {chart.series.map((s, k) => (
                <Bar
                  key={k}
                  dataKey={`s${k}`}
                  name={s.name}
                  fill={COLORS[k]}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={56}
                >
                  {/* Valeur au-dessus de chaque barre tant que le graphique reste lisible. */}
                  {labelled && (
                    <LabelList
                      dataKey={`s${k}`}
                      position="top"
                      formatter={labelText}
                      style={LABEL_STYLE}
                    />
                  )}
                </Bar>
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
