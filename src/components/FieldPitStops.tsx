/**
 * Arrêts au stand de tout le plateau (onglet Stratégie de la fiche de séance) :
 * par voiture, le tour, le temps dans la voie des stands et le temps à l'arrêt,
 * relevés en direct par l'app pendant la séance. Calcul dans `lib/fieldPitStops.ts`.
 */

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableTitle } from "@/components/TableTitle";
import { Tip } from "@/components/ui/tooltip";
import { ClassBadge } from "@/components/ClassBadge";
import { CarNumber } from "@/components/CarNumber";
import { isTauri, type ResultRow } from "@/lib/api";
import {
  fetchFieldPitStops,
  formatStopSeconds,
  groupStopsByCar,
  type FieldPitStop,
  type FieldPitStopsData,
} from "@/lib/fieldPitStops";
import { cn } from "@/lib/utils";

const DASH = <span className="text-muted-foreground/60">—</span>;

function secs(v: number | null): ReactNode {
  return v == null ? DASH : `${formatStopSeconds(v)} s`;
}

function added(v: number | null): ReactNode {
  if (v == null) return DASH;
  return v > 0 ? `+${v.toFixed(0)}%` : "0";
}

export function FieldPitStops({ sessionId, results }: { sessionId: number; results: ResultRow[] }) {
  const { t } = useTranslation();
  const [data, setData] = useState<FieldPitStopsData | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    setData(null);
    fetchFieldPitStops(sessionId)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch(() => {
        if (!cancelled) setData({ recorded: false, stops: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const cars = useMemo(() => groupStopsByCar(data?.stops ?? [], results), [data, results]);
  if (!data) return null;

  const all: FieldPitStop[] = data.stops;
  const hasFuel = all.some((s) => s.fuel_added != null);
  const hasEnergy = all.some((s) => s.energy_added != null);
  const hasTyres = all.some((s) => s.tyres_changed != null);

  return (
    <Card className="overflow-hidden">
      <TableTitle title={t("fieldPitStops.title")} />
      <CardContent className="p-0 overflow-x-auto">
        {cars.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {data.recorded ? t("fieldPitStops.none") : t("fieldPitStops.notRecorded")}
          </p>
        ) : (
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead>{t("fieldPitStops.colDriver")}</TableHead>
                <TableHead>{t("fieldPitStops.colClass")}</TableHead>
                <TableHead className="text-center">{t("fieldPitStops.colLap")}</TableHead>
                <TableHead className="text-right">
                  <Tip content={t("fieldPitStops.colLaneTip")}>{t("fieldPitStops.colLane")}</Tip>
                </TableHead>
                <TableHead className="text-right">
                  <Tip content={t("fieldPitStops.colStopTip")}>{t("fieldPitStops.colStop")}</Tip>
                </TableHead>
                {hasFuel && (
                  <TableHead className="text-right">
                    <Tip content={t("fieldPitStops.colFuelTip")}>{t("fieldPitStops.colFuel")}</Tip>
                  </TableHead>
                )}
                {hasEnergy && (
                  <TableHead className="text-right">
                    <Tip content={t("fieldPitStops.colEnergyTip")}>{t("fieldPitStops.colEnergy")}</Tip>
                  </TableHead>
                )}
                {hasTyres && (
                  <TableHead className="text-center">
                    <Tip content={t("fieldPitStops.colTyresTip")}>{t("fieldPitStops.colTyres")}</Tip>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {cars.map((car) => (
                <Fragment key={car.carId}>
                  {car.stops.map((s, i) => (
                    <TableRow key={`${car.carId}-${s.entry_et}`} className={cn(car.isPlayer && "bg-sky-500/15")}>
                      {i === 0 && (
                        <>
                          <TableCell rowSpan={car.stops.length} className="align-top">
                            <div className={cn("inline-flex items-center gap-1.5 font-medium", car.isPlayer && "text-sky-400")}>
                              <CarNumber n={car.carNumber} />
                              {car.driver}
                            </div>
                            <div className="text-muted-foreground mt-0.5">
                              {t("fieldPitStops.totals", {
                                n: car.stops.length,
                                lane: formatStopSeconds(car.totalLane),
                                stop: formatStopSeconds(car.totalStop),
                              })}
                            </div>
                          </TableCell>
                          <TableCell rowSpan={car.stops.length} className="align-top">
                            <ClassBadge carClass={car.carClass} size="sm" />
                          </TableCell>
                        </>
                      )}
                      <TableCell className="text-center font-mono">
                        {s.lap}
                        {s.penalty && (
                          <span className="ml-1.5 text-amber-500 font-sans">{t("fieldPitStops.penalty")}</span>
                        )}
                        {s.driver_out && s.driver_out !== s.driver && (
                          <span className="ml-1.5 text-muted-foreground font-sans">→ {s.driver_out}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono">{secs(s.lane_s)}</TableCell>
                      <TableCell className="text-right font-mono">{secs(s.stop_s)}</TableCell>
                      {hasFuel && <TableCell className="text-right font-mono">{added(s.fuel_added)}</TableCell>}
                      {hasEnergy && <TableCell className="text-right font-mono">{added(s.energy_added)}</TableCell>}
                      {hasTyres && (
                        <TableCell className="text-center font-mono">
                          {s.tyres_changed == null ? DASH : s.tyres_changed}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
