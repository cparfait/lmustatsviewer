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
import { DAMPER_BINS_MM_S, type ChassisReport, type MeasuredSymptom } from "@/lib/chassis/measure";
import { useInsightsStore, type InsightsState } from "@/lib/insights/useRaceInsights";
import { topSpots } from "@/lib/insights/overtakes";
import { cornerNamer } from "@/lib/engineer/cornerVoice";

type T = ReturnType<typeof useTranslation>["t"];

/** Lieu lisible : nom du virage s'il est connu, sinon la distance. */
function placeAt(t: T, dist: number): string {
  return cornerNamer.labelAt(dist) ?? t("chassis.at", { m: dist });
}

/** Plateforme aéro, bosses, vitesses d'amortisseur. */
function PlatformLines({ report }: { report: ChassisReport }) {
  const { t } = useTranslation();
  const a = report.aero;
  const bins = ["<" + DAMPER_BINS_MM_S[0], ...DAMPER_BINS_MM_S.slice(1).map((b, i) => `${DAMPER_BINS_MM_S[i]}–${b}`), "≥" + DAMPER_BINS_MM_S[DAMPER_BINS_MM_S.length - 1]];
  return (
    <>
      {a && (
        <p className="text-[11px] text-muted-foreground">
          {t("chassis.aero", { f: a.frontMinMm, r: a.rearMinMm, rake: a.rakeMm, range: a.rakeRangeMm })}
          {a.contactLaps > 0 && <span className="text-amber-600"> {t("chassis.aeroContact", { count: a.contactLaps })}</span>}
        </p>
      )}
      {report.bumps.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          {t("chassis.bumps", {
            list: report.bumps.map((b) => t("chassis.bumpItem", { axle: t(`chassis.axle.${b.axle}`), where: placeAt(t, b.dist), n: b.hits })).join(", "),
          })}
        </p>
      )}
      {report.dampers.map((h) => (
        <p key={h.axle} className="text-[11px] text-muted-foreground">
          {t("chassis.dampers", { axle: t(`chassis.axle.${h.axle}`), list: h.pct.map((p, i) => `${bins[i]} ${p} %`).join(" · ") })}
        </p>
      ))}
    </>
  );
}

/** Analyses de séance : dégradation, tête-à-queue, arrêt, duel, virages face au plateau, dépassements. */
function InsightsLines({ s }: { s: InsightsState }) {
  const { t } = useTranslation();
  const lines: { key: string; text: string; warn?: boolean }[] = [];
  const d = s.deg;
  if (d && d.rate != null)
    lines.push({
      key: "deg",
      text: t("chassis.deg", { rate: `${d.rate >= 0 ? "+" : ""}${d.rate.toFixed(2)}`, n: d.clean }) + (d.reliable ? "" : ` ${t("chassis.degPending")}`),
    });
  if (d?.cliffLap != null && d.cliffLossS != null)
    lines.push({ key: "cliff", text: t("chassis.cliff", { lap: d.cliffLap, s: d.cliffLossS.toFixed(1) }), warn: true });
  const spin = s.spins.at(-1);
  if (spin)
    lines.push({ key: "spin", text: t("chassis.spin", { cause: t(`chassis.spinCause.${spin.cause}`), where: placeAt(t, spin.dist), lap: spin.lap }) });
  if (s.stop?.missed.length)
    lines.push({
      key: "stop",
      text: t("chassis.stopMissed", { wheels: s.stop.missed.map((i) => t(`live.wheelVoice.${["fl", "fr", "rl", "rr"][i]}`)).join(", ") }),
      warn: true,
    });
  const u = s.duel;
  if (u?.lose) lines.push({ key: "duelL", text: t("chassis.duelLose", { name: u.rival, s: u.lose.s, where: placeAt(t, u.lose.dist) }) });
  if (u?.gain) lines.push({ key: "duelG", text: t("chassis.duelGain", { name: u.rival, s: u.gain.s, where: placeAt(t, u.gain.dist) }) });
  const worst = [...s.ranks].filter((r) => r.lossS > 0.05).sort((a, b) => b.lossS - a.lossS).slice(0, 3);
  const made = topSpots(s.overtakes.sameClass, "made").map((x) => `${placeAt(t, x.dist)} ×${x.made}`);
  const lost = topSpots(s.overtakes.sameClass, "lost").map((x) => `${placeAt(t, x.dist)} ×${x.lost}`);
  if (made.length) lines.push({ key: "made", text: t("chassis.overtakesMade", { list: made.join(", ") }) });
  if (lost.length) lines.push({ key: "lost", text: t("chassis.overtakesLost", { list: lost.join(", ") }) });
  if (!lines.length && !worst.length) return null;
  return (
    <div className="flex flex-col gap-1 border-t border-border/40 pt-2">
      <h5 className="text-xs text-muted-foreground">{t("chassis.insights")}</h5>
      {lines.map((l) => (
        <p key={l.key} className={`text-[11px] ${l.warn ? "text-amber-600" : "text-muted-foreground"}`}>
          {l.text}
        </p>
      ))}
      {worst.length > 0 && (
        <>
          <p className="text-[11px] text-muted-foreground">{t("chassis.ranks", { how: t(s.pedalsSeen ? "chassis.ranksPedals" : "chassis.ranksSpeed") })}</p>
          <ul className="flex flex-col gap-0.5 pl-3 list-disc">
            {worst.map((r) => (
              <li key={r.corner} className="text-[11px] text-muted-foreground">
                {t("chassis.rankItem", { where: placeAt(t, r.apex), rank: r.rank, of: r.of, s: r.lossS.toFixed(2), v: `${r.vminDelta > 0 ? "+" : ""}${r.vminDelta}` })}
                {r.brakeLaterM != null && Math.abs(r.brakeLaterM) >= 5 &&
                  `, ${t(r.brakeLaterM > 0 ? "chassis.brakeLater" : "chassis.brakeEarlier", { m: Math.abs(r.brakeLaterM) })}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function ChassisMeasuresPanel({ onUse }: { onUse?: (s: MeasuredSymptom) => void }) {
  const { t } = useTranslation();
  const { report, trial, track, car } = useChassisStore();
  const insights = useInsightsStore();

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
        <h4 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">{t("chassis.title")}</h4>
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
          <PlatformLines report={report} />
        </>
      )}
      <InsightsLines s={insights} />

      {trial && (
        <p className="flex items-center gap-1.5 text-xs border-t border-border/40 pt-2">
          <Timer className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>
            {t(`chassis.trial.${trial.unsure ? "unsure" : trial.outcome}`)}{" "}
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
