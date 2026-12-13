/**
 * Ce qu'un setup a roulé (reconnu en piste) : tours, sec / pluie, course / qualif /
 * essais, meilleur tour propre et ses secteurs. Aperçu rapide et fiche setup.
 * Setup à plusieurs versions : liste dépliable des versions (date de 1re apparition).
 * Conseils de setup donnés par l'app pour ce setup : suivis ou non, et le rythme qui a suivi.
 */
import { useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChevronRight, Gauge } from "lucide-react";
import type { SetupStats } from "@/lib/api";
import { SetupAdviceFollow } from "@/components/SetupAdviceFollow";
import { formatDateShort, formatDateTime, formatSectorSeconds, formatTime } from "@/lib/utils";

export function SetupUsageSummary({ stats }: { stats: SetupStats | null | undefined }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [showVersions, setShowVersions] = useState(false);
  if (!stats || stats.laps === 0) return null;
  const parts = (pairs: [number, string][]) =>
    pairs
      .filter(([n]) => n > 0)
      .map(([n, k]) => `${t(k)} ${n}`)
      .join(" · ");
  const weather = parts([
    [stats.dry_laps, "lab.stats.dry"],
    [stats.wet_laps, "lab.stats.wet"],
  ]);
  const kinds = parts([
    [stats.race_laps, "lab.stats.race"],
    [stats.quali_laps, "lab.stats.quali"],
    [stats.practice_laps, "lab.stats.practice"],
  ]);
  return (
    <div className="space-y-1 text-xs">
      <p className="text-xs text-muted-foreground">
        {t("lab.stats.title")}
        {(stats.versions ?? 1) > 1 && stats.version_since != null && (
          <span className="ml-2 normal-case tracking-normal font-normal" title={t("lab.stats.versionTip", { laps: stats.all_laps ?? 0 })}>
            {t("lab.stats.version", { n: stats.version ?? 1, date: formatDateShort(stats.version_since) })}
          </span>
        )}
      </p>
      {(stats.versions_detail?.length ?? 0) > 1 && (
        <div>
          <button
            type="button"
            onClick={() => setShowVersions((v) => !v)}
            aria-expanded={showVersions}
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary"
            title={t("lab.stats.versionsListTip")}
          >
            <ChevronRight className={`h-3.5 w-3.5 transition-transform ${showVersions ? "rotate-90" : ""}`} />
            {showVersions
              ? t("lab.stats.versionsHide")
              : t("lab.stats.versionsShow", { count: stats.versions_detail!.length })}
          </button>
          {showVersions && (
            <ul className="mt-1 space-y-0.5 border-l border-border pl-3" title={t("lab.stats.versionsListTip")}>
              {stats.versions_detail!.map((v) => (
                <li key={v.version} className={v.current ? "" : "text-muted-foreground"}>
                  <span className={`font-semibold ${v.current ? "text-primary" : ""}`}>v{v.version}</span>
                  {" · "}
                  {formatDateShort(v.since)}
                  {" · "}
                  {t("lab.stats.laps", { count: v.laps })}
                  {v.dry_laps > 0 && ` · ${t("lab.stats.dry")} ${v.dry_laps}`}
                  {v.wet_laps > 0 && ` · ${t("lab.stats.wet")} ${v.wet_laps}`}
                  {v.best_lap != null && (
                    <>
                      {" · "}
                      {t("lab.stats.versionBest")}{" "}
                      <span className="font-mono tabular-nums">{formatTime(v.best_lap)}</span>
                    </>
                  )}
                  {v.current && (
                    <span className="ml-2 rounded bg-primary/10 px-1 text-micro font-semibold uppercase tracking-wide text-primary">
                      {t("lab.stats.versionCurrent")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p>
        {t("lab.stats.laps", { count: stats.laps })} · {t("lab.stats.clean", { count: stats.clean_laps })} ·{" "}
        {t("lab.stats.sessions", { count: stats.sessions })}
      </p>
      {weather && <p className="text-muted-foreground">{weather}</p>}
      {kinds && <p className="text-muted-foreground">{kinds}</p>}
      {stats.best_lap != null && (
        <button
          type="button"
          onClick={() => stats.best_session_id != null && navigate(`/sessions/${stats.best_session_id}`)}
          className="inline-flex flex-wrap items-center gap-x-2 text-left hover:text-primary"
          title={t("lab.stats.openBest")}
        >
          <Gauge className="h-3.5 w-3.5 text-primary" />
          <span>{t("lab.stats.best")}</span>
          <span className="font-mono font-semibold tabular-nums">{formatTime(stats.best_lap)}</span>
          {stats.best_sectors && (
            <span className="font-mono text-muted-foreground tabular-nums">
              {stats.best_sectors.map((s, i) => `S${i + 1} ${formatSectorSeconds(s)}`).join(" · ")}
            </span>
          )}
        </button>
      )}
      {stats.unsaved_laps > 0 && (
        <p className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          {t("lab.stats.unsaved", { count: stats.unsaved_laps })}
        </p>
      )}
      {stats.last_driven != null && (
        <p className="text-muted-foreground">{t("lab.stats.last", { date: formatDateTime(stats.last_driven) })}</p>
      )}
      <SetupAdviceFollow setupId={stats.setup_id} />
    </div>
  );
}
