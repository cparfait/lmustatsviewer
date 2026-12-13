/**
 * « Pilotes à risque » de la séance (onglet Incidents) : score de sécurité de chaque
 * pilote, même barème que celui du joueur (D-69), et les moins bien notés avec leurs
 * contacts, limites de piste et pénalités.
 */

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { TableTitle } from "@/components/TableTitle";
import { CarNumber } from "@/components/CarNumber";
import { Tip } from "@/components/ui/tooltip";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SessionDetail } from "@/lib/api";
import { fieldSafety, riskyDrivers } from "@/lib/debrief/fieldSafety";
import { cn } from "@/lib/utils";

function scoreCls(score: number | null): string {
  if (score == null) return "text-muted-foreground";
  return score < 40 ? "text-destructive font-semibold" : score < 70 ? "text-amber-600 dark:text-amber-400 font-semibold" : "";
}

export function RiskyDrivers({ detail, numberByDriver }: { detail: SessionDetail; numberByDriver: Map<string, number> }) {
  const { t } = useTranslation();
  const list = useMemo(
    () => riskyDrivers(fieldSafety(detail.stream, detail.results, detail.laps)),
    [detail.stream, detail.results, detail.laps],
  );
  if (list.length === 0) return null;
  return (
    <Card className="mb-4 overflow-hidden">
      <TableTitle
        title={
          <span className="inline-flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5" />
            <Tip content={t("riskyDrivers.titleTip")}>{t("riskyDrivers.title")}</Tip>
          </span>
        }
      />
      <CardContent className="p-0 overflow-x-auto">
        <Table className="text-xs">
          <TableHeader>
            <TableRow>
              <TableHead>{t("riskyDrivers.colDriver")}</TableHead>
              <TableHead className="text-center">
                <Tip content={t("riskyDrivers.colScoreTip")}>{t("riskyDrivers.colScore")}</Tip>
              </TableHead>
              <TableHead className="text-center">{t("riskyDrivers.colContacts")}</TableHead>
              <TableHead className="text-center">
                <Tip content={t("riskyDrivers.colLimitsTip")}>{t("riskyDrivers.colLimits")}</Tip>
              </TableHead>
              <TableHead className="text-center">{t("riskyDrivers.colPenalties")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((d, i) => {
              const s = d.safety;
              return (
                <TableRow key={d.driver} className={cn(i % 2 === 1 && "bg-muted/30", d.isPlayer && "bg-sky-500/10")}>
                  <TableCell className={cn("whitespace-nowrap", d.isPlayer && "font-medium text-sky-600 dark:text-sky-300")}>
                    <span className="inline-flex items-center gap-1.5">
                      <CarNumber n={numberByDriver.get(d.driver) ?? null} />
                      {d.driver}
                    </span>
                  </TableCell>
                  <TableCell className={cn("text-center font-mono", scoreCls(s.score))}>
                    {s.score != null ? s.score : <Tip content={t(`riskyDrivers.missing_${s.missing}`)}>—</Tip>}
                  </TableCell>
                  <TableCell className="text-center font-mono">
                    {s.contacts}
                    {s.hardestContact != null && s.hardestContact >= 1000 && (
                      <span className="ml-1.5 text-muted-foreground">{t("riskyDrivers.hard", { n: Math.round(s.hardestContact) })}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-center font-mono">
                    {s.cutPoints > 0 ? t("riskyDrivers.limits", { pts: s.cutPoints.toFixed(1), laps: s.laps }) : "0"}
                  </TableCell>
                  <TableCell className="text-center">
                    {s.driveThroughs + s.stopGos === 0
                      ? "0"
                      : [
                          s.driveThroughs > 0 ? t("riskyDrivers.driveThrough", { n: s.driveThroughs }) : "",
                          s.stopGos > 0 ? t("riskyDrivers.stopGo", { n: s.stopGos }) : "",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
