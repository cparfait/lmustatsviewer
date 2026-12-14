/**
 * Graphique « Records par classe » de l'accueil : une ligne par classe, cadre de
 * classe (style du jeu), barre à la couleur de la classe, nombre et part des
 * records. Un clic filtre l'accueil sur la classe (`onSelect`).
 * (Avant : barres Recharts sans valeurs ; plus de Recharts ici.)
 */
import { useTranslation } from "react-i18next";
import { ClassFrame } from "@/components/CarRow";
import { cn } from "@/lib/utils";

export default function RecordsByClassChart({
  data,
  selected,
  onSelect,
}: {
  data: { class: string; records: number; fill: string }[];
  /** Classe filtrée (ligne mise en avant, les autres estompées). */
  selected?: string;
  onSelect?: (cls: string) => void;
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...data.map((d) => d.records));
  const total = data.reduce((n, d) => n + d.records, 0) || 1;
  return (
    <div className="flex flex-col gap-1.5">
      {data.map((d) => {
        const pct = Math.round((d.records / total) * 100);
        const on = !selected || selected === d.class;
        return (
          <button
            key={d.class}
            type="button"
            onClick={() => onSelect?.(selected === d.class ? "" : d.class)}
            title={t("dashboard.recordsByClassTip")}
            className={cn(
              "grid grid-cols-[5.5rem_1fr_7.5rem] items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent/50",
              !on && "opacity-40 hover:opacity-100",
            )}
          >
            <span className="flex">
              <ClassFrame carClass={d.class} />
            </span>
            <span className="h-3 overflow-hidden rounded-sm bg-muted">
              <span
                className="block h-full rounded-sm"
                style={{ width: `${(d.records / max) * 100}%`, background: d.fill }}
              />
            </span>
            <span className="flex items-baseline justify-end gap-2 tabular-nums">
              <span className="font-garage text-2xl font-semibold leading-none">{d.records}</span>
              <span className="w-10 text-right text-xs text-muted-foreground">{pct} %</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
