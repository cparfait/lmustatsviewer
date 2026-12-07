/**
 * « Mesuré en piste » : ce que la télémétrie de la séance en cours dit de la voiture
 * (équilibre par zone, TC/ABS, talonnage, vibreurs), avec le verdict du dernier essai
 * de réglage. Chaque symptôme dû au setup peut remplir l'assistant d'un clic ; un
 * défaut qui vient du pilotage est signalé sans réglage proposé.
 */
import { useTranslation } from "react-i18next";
import { Activity, Gauge, Hand, Timer, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChassisStore } from "@/lib/chassis/useChassisMeasure";
import type { MeasuredSymptom } from "@/lib/chassis/measure";

export function ChassisMeasuresPanel({ onUse }: { onUse?: (s: MeasuredSymptom) => void }) {
  const { t } = useTranslation();
  const { report, trial, track, car } = useChassisStore();

  const where = (s: MeasuredSymptom) =>
    [
      s.phase && s.symptom !== "bottoming" && s.symptom !== "kerbs" ? t(`setupAssistant.phase.${s.phase}`) : null,
      t(`setupAssistant.regime.${s.regime}`),
      s.dist != null ? t("chassis.at", { m: s.dist }) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="rounded-md border border-border/60 p-3 flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-2">
        <Activity className="h-4 w-4 text-primary" />
        <h4 className="text-xs font-bold uppercase tracking-wide text-primary">{t("chassis.title")}</h4>
        {report && (
          <span className="ml-auto text-[11px] text-muted-foreground truncate">
            {[car, track, t("chassis.laps", { count: report.laps })].filter(Boolean).join(" · ")}
          </span>
        )}
      </div>

      {!report || report.laps < 2 ? (
        <p className="text-xs text-muted-foreground">{t("chassis.waiting")}</p>
      ) : (
        <>
          {report.style && <p className="text-xs">{t(`chassis.style.${report.style}`)}</p>}
          {report.symptoms.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("chassis.nothing")}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {report.symptoms.map((s, i) => (
                <li key={i} className="flex items-center gap-2 rounded border border-border/40 px-2 py-1.5">
                  {s.driver ? <Hand className="h-3.5 w-3.5 text-amber-600 shrink-0" /> : <Gauge className="h-3.5 w-3.5 text-primary shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium">
                      {t(`setupAssistant.symptom.${s.symptom}`)}
                      {s.severity === "strong" && <span className="text-muted-foreground"> · {t("setupAssistant.sev.strong")}</span>}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {where(s)}
                      {s.driver && <span className="text-amber-600"> — {t(`chassis.driver.${s.driver}`)}</span>}
                    </div>
                  </div>
                  {!s.driver && onUse && (
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onUse(s)}>
                      <Wand2 className="h-3.5 w-3.5 mr-1" />
                      {t("chassis.use")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {report.electronics && (
            <p className="text-[11px] text-muted-foreground">
              {t("chassis.electronics", {
                spins: report.electronics.spinsPerLap,
                lockF: report.electronics.lockFrontPerLap,
                lockR: report.electronics.lockRearPerLap,
                drifts: report.electronics.driftsPerLap,
              })}
            </p>
          )}
        </>
      )}

      {trial && (
        <p className="flex items-center gap-1.5 text-xs border-t border-border/40 pt-2">
          <Timer className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>
            {t(`chassis.trial.${trial.outcome}`)}{" "}
            <span className="text-muted-foreground">
              {t("chassis.trialDetail", {
                d: `${trial.delta > 0 ? "+" : ""}${trial.delta.toFixed(3)}`,
                a: trial.lapsBefore,
                b: trial.lapsAfter,
              })}
            </span>
          </span>
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">{t("chassis.note")}</p>
    </div>
  );
}
