/**
 * Virage par virage contre la dernière fois (même circuit, même voiture) : point de freinage
 * en mètres, vitesse à la corde en km/h (ou unités du pilote, D-97), temps dans le virage. Rien à montrer (pas de séance
 * d'avant mesurée, moins de 3 passages) : le bloc ne s'affiche pas.
 */
import { toUnit, unitDigits, unitName } from "@/lib/units";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { coachCornerCompare, type CornerCompare } from "@/lib/coach";
import { cn } from "@/lib/utils";

const REFRESH_MS = 3000;

const signed = (v: number, digits: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`;

/** Couleur d'un gain (vert) ou d'une perte (ambre) ; neutre sous le seuil. */
const tone = (gain: number, min: number) => (gain >= min ? "text-success" : gain <= -min ? "text-amber-600" : "text-muted-foreground");

export function CornerComparePanel({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<CornerCompare[]>(() => coachCornerCompare());
  useEffect(() => {
    const id = setInterval(() => setRows(coachCornerCompare()), REFRESH_MS);
    return () => clearInterval(id);
  }, []);
  if (!rows.length) return null;
  return (
    <section className={cn("rounded-lg border border-border bg-card p-3", className)}>
      <h3 className="text-sm font-semibold">{t("live.cmpTitle")}</h3>
      <p className="mb-2 text-xs text-muted-foreground">{t("live.cmpHint")}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-1 text-left font-medium">{t("live.cmpCorner")}</th>
              <th className="py-1 text-right font-medium">{t("live.cmpBrake")}</th>
              <th className="py-1 text-right font-medium">{t("live.cmpApex")}</th>
              <th className="py-1 text-right font-medium">{t("live.cmpTime")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.corner_uid} className="border-t border-border/60">
                <td className="py-1 text-left font-medium">T{r.n}</td>
                <td className="py-1 text-right">{r.brakeM == null ? "—" : `${signed(toUnit("dist", r.brakeM), 0)} ${unitName("dist")}`}</td>
                <td className="py-1 text-right">{r.apexKmh == null ? "—" : `${signed(toUnit("speed", r.apexKmh), unitDigits("speed", 1))} ${unitName("speed")}`}</td>
                <td className={cn("py-1 text-right font-medium", tone(-r.dt, 0.03))}>{signed(r.dt, 2)} s</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
