/** Graphe des positions de la course, tour par tour, tout le plateau ; le joueur en
 *  couleur, les autres en gris (survol = place de chacun). Données : `positionChart.ts`. */

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TableTitle } from "@/components/TableTitle";
import type { LapRow, ResultRow } from "@/lib/api";
import { buildPositionChart } from "@/lib/positionChart";

const PLAYER_COLOR = "#5c9ce6";

export function RacePositionChart({ results, laps }: { results: ResultRow[]; laps: LapRow[] }) {
  const { t } = useTranslation();
  const player = results.find((r) => r.is_player) ?? null;
  const multiClass = new Set(results.map((r) => r.car_class)).size > 1;
  const [classOnly, setClassOnly] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const chart = useMemo(
    () => buildPositionChart(results, laps, { classOf: classOnly && player ? player.car_class : null }),
    [results, laps, classOnly, player],
  );
  if (chart.rows.length < 2 || chart.drivers.length < 2) return null;
  // Joueur dessiné en dernier : au-dessus des autres courbes.
  const order = [...chart.drivers].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer));

  return (
    <Card className="overflow-hidden">
      <TableTitle
        title={
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span>{t("sessionDetail.positionChartTitle")}</span>
            {multiClass && player && (
              <div className="flex gap-1">
                <Button size="sm" variant={classOnly ? "outline" : "default"} onClick={() => setClassOnly(false)}>
                  {t("sessionDetail.positionChartOverall")}
                </Button>
                <Button size="sm" variant={classOnly ? "default" : "outline"} onClick={() => setClassOnly(true)}>
                  {t("sessionDetail.positionChartClass")}
                </Button>
              </div>
            )}
          </div>
        }
      />
      <CardContent className="p-4">
        <ResponsiveContainer width="100%" height={360}>
          <LineChart data={chart.rows} onMouseLeave={() => setHover(null)}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
            <XAxis
              dataKey="lap"
              tick={{ fontSize: 11 }}
              label={{ value: t("sessionDetail.axisLap"), position: "insideBottom", offset: -4, fontSize: 11 }}
            />
            <YAxis
              tick={{ fontSize: 11 }}
              reversed
              allowDecimals={false}
              domain={[1, Math.max(2, chart.maxPos)]}
              width={36}
            />
            <Tooltip
              content={({ active, label, payload }) => {
                if (!active || !payload?.length) return null;
                // Joueur et courbe survolée seulement : 20 à 60 lignes seraient illisibles.
                const shown = payload.filter((p) => p.value != null && (p.dataKey === player?.driver_name || p.dataKey === hover));
                return (
                  <div className="rounded border border-border bg-background px-2 py-1 text-xs shadow">
                    <div className="font-medium">
                      {Number(label) === 0 ? t("sessionDetail.positionChartGrid") : t("sessionDetail.tooltipLap", { n: label })}
                    </div>
                    {shown.map((p) => (
                      <div key={String(p.dataKey)} className="tabular-nums">
                        P{String(p.value)} · {String(p.dataKey)}
                      </div>
                    ))}
                  </div>
                );
              }}
            />
            {order.map((d) => {
              const on = d.isPlayer || hover === d.name;
              return (
                <Line
                  key={d.name}
                  type="linear"
                  dataKey={d.name}
                  stroke={d.isPlayer ? PLAYER_COLOR : "var(--color-muted-foreground)"}
                  strokeOpacity={on ? 1 : 0.3}
                  strokeWidth={d.isPlayer ? 3 : on ? 2 : 1}
                  dot={false}
                  activeDot={on ? { r: 3 } : false}
                  isAnimationActive={false}
                  onMouseEnter={() => setHover(d.name)}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
        {player && (
          <p className="mt-1 text-micro text-muted-foreground">
            <span className="mr-1 inline-block h-0.5 w-4 align-middle" style={{ background: PLAYER_COLOR }} />
            {player.driver_name} · {t("sessionDetail.positionChartHint")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
