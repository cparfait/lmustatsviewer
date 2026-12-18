import { unitName, unitNum } from "@/lib/units";
import { useTranslation } from "react-i18next";

interface TyreCardProps {
  label: string; // FL / FR / RL / RR
  pressure?: number; // kPa
  tempL?: number;
  tempC?: number;
  tempR?: number;
  wear?: number; // % gomme restante
  compoundIdx?: number;
  carClass?: string;
  brakeTemp?: number; // °C
}

/** Compound (lettre + couleur) selon la classe. */
function compoundInfo(idx: number | undefined, carClass?: string): { label: string; color: string } {
  if (idx == null || isNaN(idx)) return { label: "—", color: "#9ca3af" };
  const r = Math.round(idx);
  const c = (carClass || "").toUpperCase();
  const hyper = ["HYPER", "GTP", "LMH", "LMDH", "LMP"].some((k) => c.includes(k));
  const hyperMap = [
    { label: "S", color: "#ef4444" },
    { label: "M", color: "#eab308" },
    { label: "H", color: "#e5e7eb" },
    { label: "W", color: "#3b82f6" },
  ];
  const otherMap = [
    { label: "M", color: "#eab308" },
    { label: "W", color: "#3b82f6" },
  ];
  return (hyper ? hyperMap : otherMap)[r] ?? { label: "?", color: "#9ca3af" };
}

/** Couleur de température pneu (bleu froid → vert OK → orange → rouge chaud). */
function tempColor(t: number | undefined): string {
  if (t == null || !isFinite(t)) return "#9ca3af";
  if (t < 70) return "#3b82f6";
  if (t > 105) return "#ef4444";
  if (t > 95) return "#f59e0b";
  return "#22c55e";
}

/** Une zone de la bande de roulement : teinte de sa température, chiffre dessus. */
function Zone({ t, big }: { t: number | undefined; big?: boolean }) {
  const c = tempColor(t);
  return (
    <div className="grid place-items-center" style={{ backgroundColor: `${c}24`, boxShadow: `inset 0 -3px 0 ${c}` }}>
      <span className={big ? "font-mono text-base font-bold tabular-nums text-foreground" : "font-mono text-xs font-semibold tabular-nums text-foreground/75"}>
        {t != null && isFinite(t) ? unitNum("temp", t) : "--"}
      </span>
    </div>
  );
}

/**
 * Carte pneu sobre (refonte 2026-12-14, « c'est pas très beau ») : en-tête roue +
 * gomme + usure, la bande de roulement vue de dessus en trois zones (gauche / centre
 * / droite) teintées par leur température, une jauge d'usure, puis pression et frein.
 */
export function TyreCard({
  label,
  pressure,
  tempL,
  tempC,
  tempR,
  wear,
  compoundIdx,
  carClass,
  brakeTemp,
}: TyreCardProps) {
  const { t } = useTranslation();
  const comp = compoundInfo(compoundIdx, carClass);
  const hasWear = wear != null && isFinite(wear);
  const wearPct = hasWear ? Math.round(wear) : 0;
  const wearColor = `hsl(${(wearPct / 100) * 120}, 70%, 45%)`;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-background/40 p-2.5">
      <div className="flex items-center gap-2">
        <span className="font-garage text-base font-semibold uppercase leading-none tracking-wide">{label}</span>
        <span
          className="grid h-5 min-w-5 place-items-center rounded-full border px-1 text-[11px] font-bold leading-none"
          style={{ color: comp.color, borderColor: comp.color }}
          title={t("telemetry.tyreCompound")}
        >
          {comp.label}
        </span>
        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">{hasWear ? `${wearPct} %` : "-- %"}</span>
      </div>

      {/* Bande de roulement : gauche / centre / droite. */}
      <div className="grid h-14 grid-cols-[1fr_1.3fr_1fr] gap-px overflow-hidden rounded-md border border-border bg-border">
        <Zone t={tempL} />
        <Zone t={tempC} big />
        <Zone t={tempR} />
      </div>

      {/* Usure (gomme restante). */}
      <div className="h-1 overflow-hidden rounded-full bg-muted" title={t("telemetry.tyreWear")}>
        <div className="h-full rounded-full" style={{ width: `${wearPct}%`, backgroundColor: wearColor }} />
      </div>

      <div className="flex flex-wrap justify-between gap-x-2 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
        <span className="font-mono">{pressure != null && isFinite(pressure) ? unitNum("pressure", pressure, 1) : "--"} {unitName("pressure")}</span>
        <span>
          {t("telemetry.tyreBrake")} <span className="font-mono text-foreground/80">{brakeTemp != null && isFinite(brakeTemp) ? unitNum("temp", brakeTemp) : "--"}°</span>
        </span>
      </div>
    </div>
  );
}
