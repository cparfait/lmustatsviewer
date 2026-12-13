/**
 * Tableau « relais par relais » de la voiture du joueur (onglet Stratégie de la fiche
 * de séance). Calcul dans `lib/sessionStints.ts` ; ici, l'affichage seul. Une valeur
 * absente (courses en ligne sans carburant ni usure) s'affiche « — ».
 */

import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableTitle } from "@/components/TableTitle";
import { Tip } from "@/components/ui/tooltip";
import type { LapRow, ResultRow } from "@/lib/api";
import { computeSessionStints, type StintLapInput } from "@/lib/sessionStints";
import { cn, formatTime } from "@/lib/utils";

const DASH = <span className="text-muted-foreground/60">—</span>;

function pct(v: number | null, digits: number): ReactNode {
  return v == null ? DASH : `${v.toFixed(digits)}%`;
}

export function SessionStintsTable({ results, laps }: { results: ResultRow[]; laps: readonly (LapRow | StintLapInput)[] }) {
  const { t } = useTranslation();
  const stints = useMemo(() => computeSessionStints(results, laps), [results, laps]);
  if (stints.length === 0) return null;

  const multiDriver = new Set(stints.map((s) => s.driver)).size > 1;
  const hasVe = stints.some((s) => s.vePerLapPct != null);

  return (
    <Card className="overflow-hidden">
      <TableTitle title={t("sessionStints.title")} />
      <CardContent className="p-0 overflow-x-auto">
        <Table className="text-xs">
          <TableHeader>
            <TableRow>
              <TableHead className="text-center">{t("sessionStints.colStint")}</TableHead>
              <TableHead>{t("sessionStints.colLaps")}</TableHead>
              {multiDriver && <TableHead>{t("sessionStints.colDriver")}</TableHead>}
              <TableHead>{t("sessionStints.colCompound")}</TableHead>
              <TableHead className="text-right">
                <Tip content={t("sessionStints.colPaceTip")}>{t("sessionStints.colPace")}</Tip>
              </TableHead>
              <TableHead className="text-right">
                <Tip content={t("sessionStints.colTrendTip")}>{t("sessionStints.colTrend")}</Tip>
              </TableHead>
              <TableHead className="text-right">
                <Tip content={t("sessionStints.colFuelTip")}>{t("sessionStints.colFuel")}</Tip>
              </TableHead>
              {hasVe && (
                <TableHead className="text-right">
                  <Tip content={t("sessionStints.colEnergyTip")}>{t("sessionStints.colEnergy")}</Tip>
                </TableHead>
              )}
              <TableHead className="text-right">
                <Tip content={t("sessionStints.colWearTip")}>{t("sessionStints.colWear")}</Tip>
              </TableHead>
              <TableHead className="text-right">
                <Tip content={t("sessionStints.colPitLossTip")}>{t("sessionStints.colPitLoss")}</Tip>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {stints.map((s) => (
              <TableRow key={s.index}>
                <TableCell className="text-center font-semibold">{s.index}</TableCell>
                <TableCell className="font-mono whitespace-nowrap">
                  {s.fromLap === s.toLap ? s.fromLap : `${s.fromLap}–${s.toLap}`}
                  <span className="text-muted-foreground"> ({s.laps})</span>
                </TableCell>
                {multiDriver && <TableCell className="whitespace-nowrap">{s.driver}</TableCell>}
                <TableCell className="whitespace-nowrap">
                  {s.compound ?? DASH}
                  {s.rearCompound && <span className="text-muted-foreground"> / {s.rearCompound}</span>}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {s.paceS != null ? (
                    <>
                      {formatTime(s.paceS)}
                      <span className="text-muted-foreground"> ({s.cleanLaps})</span>
                    </>
                  ) : (
                    DASH
                  )}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right font-mono",
                    !s.trendReliable && "text-muted-foreground",
                    s.trendReliable && s.trendSPerLap != null && s.trendSPerLap > 0.05 && "text-amber-500",
                  )}
                >
                  {s.trendSPerLap != null
                    ? t("sessionStints.perLapS", { v: `${s.trendSPerLap > 0 ? "+" : ""}${s.trendSPerLap.toFixed(2)}` })
                    : DASH}
                </TableCell>
                <TableCell className="text-right font-mono">{pct(s.fuelPerLapPct, 1)}</TableCell>
                {hasVe && <TableCell className="text-right font-mono">{pct(s.vePerLapPct, 1)}</TableCell>}
                <TableCell className="text-right font-mono whitespace-nowrap">
                  {s.wearPct != null && s.wearPerLapPct != null ? (
                    <>
                      {s.wearPct.toFixed(1)}%
                      <span className="text-muted-foreground"> ({t("sessionStints.perLapPct", { v: s.wearPerLapPct.toFixed(2) })})</span>
                    </>
                  ) : (
                    DASH
                  )}
                </TableCell>
                <TableCell className={cn("text-right font-mono", s.pitLossS != null && !s.pitLossPlausible && "text-muted-foreground")}>
                  {!s.endsWithStop ? "" : s.pitLossS != null ? `${s.pitLossS.toFixed(1)} s` : DASH}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
