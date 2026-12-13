/**
 * Setup avec lequel un enregistrement de télémétrie a été fait (clé `CarSetup`
 * du `.duckdb`) et, quand une autre référence est choisie, les réglages qui
 * diffèrent entre les deux. Rien n'est affiché si aucun des deux fichiers ne
 * porte de setup.
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Elec, SECTION_TITLE } from "@/components/telemetry/viewParts";
import { isTauri, telemetry, type TelemetrySetup, type TelemetrySetupCompare } from "@/lib/api";
import { garageCarOf, groupByGarage } from "@/lib/setupParams";
import { displayOf, isFixedParam, keyFigures } from "@/lib/setupView";
import { recordingSetupDiffs } from "@/lib/telemetry/recordingSetup";
import { cn } from "@/lib/utils";

export function TelemetrySetupCard({ path, refPath, carName }: { path: string; refPath: string | null; carName?: string }) {
  const { t, i18n } = useTranslation();
  // `undefined` : en cours de lecture ; `null` : pas de setup dans le fichier.
  const [setup, setSetup] = useState<TelemetrySetup | null | undefined>(undefined);
  const [cmp, setCmp] = useState<TelemetrySetupCompare | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    setSetup(undefined);
    telemetry
      .getSetup(path)
      .then((s) => !cancelled && setSetup(s))
      .catch(() => !cancelled && setSetup(null));
    return () => {
      cancelled = true;
    };
  }, [path]);

  useEffect(() => {
    setCmp(null);
    if (!isTauri() || !refPath || refPath === path) return;
    let cancelled = false;
    telemetry
      .compareSetups(path, refPath)
      .then((c) => !cancelled && setCmp(c))
      .catch(() => !cancelled && setCmp(null));
    return () => {
      cancelled = true;
    };
  }, [path, refPath]);

  const car = useMemo(() => (setup ? garageCarOf(setup.svm.header, carName) : undefined), [setup, carName]);
  const figures = useMemo(() => (setup ? keyFigures(setup.svm) : []), [setup]);
  const blocks = useMemo(
    () => (setup && all ? groupByGarage(setup.svm.sections, (p) => p.key, i18n.language, car) : []),
    [setup, all, i18n.language, car],
  );
  const diffs = useMemo(
    () => (cmp?.a && cmp.b ? recordingSetupDiffs(cmp.diffs, i18n.language, car) : null),
    [cmp, i18n.language, car],
  );

  if (!setup && !(cmp && (cmp.a || cmp.b))) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-2 p-3">
        {setup && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className={SECTION_TITLE}>{t("telemetry.setupTitle")}</span>
              <button
                type="button"
                onClick={() => setAll((v) => !v)}
                className="text-micro text-muted-foreground hover:text-foreground"
              >
                {all ? t("telemetry.setupLess") : t("telemetry.setupAll", { n: setup.count })}
              </button>
            </div>
            {figures.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {figures.map((f) => (
                  <Elec key={f.id} l={t(`setups.key.${f.id}`)} v={f.notch ? t("setupDetail.notch", { n: f.value }) : f.value} />
                ))}
              </div>
            )}
            {all && (
              <div className="flex max-h-80 flex-col gap-1.5 overflow-y-auto pr-1">
                {blocks.flatMap((b) =>
                  b.groups.map((g) => {
                    const rows = g.rows.filter((r) => !isFixedParam(r.item) && displayOf(r.item));
                    if (!rows.length) return null;
                    return (
                      <div key={`${b.tab}-${g.group}`}>
                        <div className="text-micro font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</div>
                        {rows.map((r) => (
                          <div key={`${r.section}|${r.key}`} className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="truncate text-muted-foreground" title={`[${r.section}] ${r.key}`}>{r.info.label}</span>
                            <span className="shrink-0 font-medium tabular-nums">{displayOf(r.item)}</span>
                          </div>
                        ))}
                      </div>
                    );
                  }),
                )}
              </div>
            )}
          </>
        )}

        {cmp && (cmp.a || cmp.b) && (
          <div className={cn("flex flex-col gap-1", setup && "border-t border-border/60 pt-2")}>
            <span className={SECTION_TITLE}>{t("telemetry.setupDiffTitle")}</span>
            {!cmp.a || !cmp.b ? (
              <p className="text-xs text-muted-foreground">{t(cmp.a ? "telemetry.setupDiffNoRef" : "telemetry.setupDiffNoMain")}</p>
            ) : diffs && diffs.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("telemetry.setupDiffSame")}</p>
            ) : (
              diffs && (
                <>
                  <div className="flex items-baseline justify-between gap-2 text-micro uppercase tracking-wide text-muted-foreground">
                    <span>{t("telemetry.setupDiffCount", { count: diffs.length })}</span>
                    <span>
                      {t("telemetry.setupDiffThis")} → {t("telemetry.setupDiffRef")}
                    </span>
                  </div>
                  <div className="flex max-h-72 flex-col gap-0.5 overflow-y-auto pr-1">
                    {diffs.map((d) => (
                      <div key={`${d.section}|${d.key}`} className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate text-muted-foreground" title={`[${d.section}] ${d.key}`}>{d.label}</span>
                        <span className="shrink-0 tabular-nums">
                          <span className="font-medium">{d.a ?? "—"}</span>
                          <span className="px-1 text-muted-foreground">→</span>
                          <span className="font-semibold text-primary">{d.b ?? "—"}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
