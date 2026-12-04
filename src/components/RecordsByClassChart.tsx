/**
 * Graphique « Records par classe » du Dashboard. Fichier à part, chargé à la demande :
 * Recharts ne fait ainsi plus partie de ce que l'app charge au démarrage (audit 5.2).
 */
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { chartTooltipStyle } from "@/lib/utils";

export default function RecordsByClassChart({
  data,
}: {
  data: { class: string; records: number; fill: string }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 5, right: 16, left: 50, bottom: 0 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--color-border)"
          horizontal={false}
        />
        <XAxis
          type="number"
          allowDecimals={false}
          tick={{
            fontSize: 10,
            fill: "var(--color-muted-foreground)",
          }}
        />
        <YAxis
          type="category"
          dataKey="class"
          tick={{
            fontSize: 10,
            fill: "var(--color-muted-foreground)",
          }}
          width={80}
        />
        <Tooltip {...chartTooltipStyle} />
        <Bar dataKey="records" radius={[0, 4, 4, 0]}>
          {data.map((entry, idx) => (
            <Cell
              key={idx}
              fill={entry.fill}
              fillOpacity={0.65}
              stroke={entry.fill}
              strokeOpacity={0.85}
              strokeWidth={1}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
