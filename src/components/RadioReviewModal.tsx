/**
 * Radio de la séance (idée ④) : les annonces de l'ingénieur de la dernière
 * séance, à noter après coup (utile / inutile / trop tard / faux), et le cumul
 * des notes par type d'annonce. Une famille surtout jugée inutile ou fausse est
 * signalée « plus rare » (malus appliqué par `radioFeedback.adjust`).
 */

import { useEffect, useReducer } from "react";
import { useTranslation } from "react-i18next";
import { quoted } from "@/lib/quotes";
import { Radio, RotateCcw, ThumbsUp, ThumbsDown, Clock, XCircle, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalCard, ModalHeader } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { penalized, radioLog, RATINGS, type Rating } from "@/lib/engineer/radioFeedback";
import { driverRadio, reviewDriver } from "@/lib/engineer/driverRadio";
import { TITLE_PANEL } from "@/lib/titles";

const ICON: Record<Rating, React.ComponentType<{ className?: string }>> = {
  useful: ThumbsUp,
  useless: ThumbsDown,
  late: Clock,
  wrong: XCircle,
};

const TONE: Record<Rating, string> = {
  useful: "text-emerald-400 border-emerald-500/60 bg-emerald-500/10",
  useless: "text-amber-400 border-amber-500/60 bg-amber-500/10",
  late: "text-sky-400 border-sky-500/60 bg-sky-500/10",
  wrong: "text-red-400 border-red-500/60 bg-red-500/10",
};

/** Montre le fichier de l'extrait dans l'explorateur. */
async function revealExcerpt(path: string): Promise<void> {
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  await revealItemInDir(path).catch(() => {});
}

export function RadioReviewModal({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => radioLog.subscribe(refresh), []);
  useEffect(() => driverRadio.subscribe(refresh), []);
  const mine = reviewDriver(driverRadio.entries);

  const entries = radioLog.lastSession().slice().reverse();
  const stats = Object.entries(radioLog.stats).sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <Modal label={t("live.rrTitle")} onClose={onClose} speech={false} className="p-4">
      <ModalCard size="lg">
        <ModalHeader icon={Radio} title={t("live.rrTitle")} subtitle={t("live.rrSubtitle")} onClose={onClose} />

        <div className="overflow-y-auto px-5 py-4 space-y-5">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("live.rrEmpty")}</p>
          ) : (
            <ul className="space-y-2">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 rounded-md border border-border px-3 py-2">
                  <span className="font-mono text-xs text-muted-foreground w-16 shrink-0">
                    {new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                  <span className="flex-1 min-w-[12rem] text-sm">
                    {e.text}
                    {e.excerpt && (
                      <button
                        type="button"
                        title={t("live.rrExcerptTip")}
                        onClick={() => void revealExcerpt(e.excerpt!)}
                        className="ml-2 inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
                      >
                        <FolderOpen className="h-3 w-3" />
                        {t("live.rrExcerpt")}
                      </button>
                    )}
                  </span>
                  <span className="flex gap-1">
                    {RATINGS.map((r) => {
                      const Icon = ICON[r];
                      return (
                        <button
                          key={r}
                          type="button"
                          title={t(`live.rate_${r}`)}
                          aria-label={t(`live.rate_${r}`)}
                          aria-pressed={e.rating === r}
                          onClick={() => radioLog.rate(e.id, r)}
                          className={cn(
                            "rounded border px-2 py-1 transition-colors",
                            e.rating === r ? TONE[r] : "border-border text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      );
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <section className="space-y-2">
            <h3 className={TITLE_PANEL}>{t("live.rrDriverTitle")}</h3>
            {mine.count === 0 ? (
              <p className="text-xs text-muted-foreground">{t("live.rrDriverEmpty")}</p>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">{t("live.rrDriverCount", { count: mine.count, flagged: mine.flagged.length })}</p>
                {mine.tips.length > 0 && (
                  <ul className="space-y-1">
                    {mine.tips.map((tip) => (
                      <li key={tip} className="text-sm rounded-md border border-primary/30 bg-primary/5 px-2 py-1">
                        {t(`live.rrTip_${tip}`)}
                      </li>
                    ))}
                  </ul>
                )}
                {mine.flagged.length > 0 && (
                  <ul className="space-y-1 max-h-48 overflow-y-auto">
                    {mine.flagged.slice(-8).reverse().map(({ u, flags }) => (
                      <li key={u.at} className="text-xs">
                        <span className="text-foreground">{quoted(u.text, i18n.language)}</span>{" "}
                        <span className="text-amber-400">{flags.map((f) => t(`live.rrFlag_${f}`)).join(", ")}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className={TITLE_PANEL}>{t("live.rrStats")}</h3>
              {stats.length > 0 && (
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5" onClick={() => radioLog.resetStats()}>
                  <RotateCcw className="h-3 w-3" />
                  {t("live.rrReset")}
                </Button>
              )}
            </div>
            {stats.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("live.rrStatsEmpty")}</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="text-left font-medium py-1">{t("live.rrFamily")}</th>
                    {RATINGS.map((r) => (
                      <th key={r} className="text-right font-medium py-1">{t(`live.rate_${r}`)}</th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {stats.map(([fam, c]) => (
                    <tr key={fam} className="border-t border-border">
                      <td className="py-1 font-mono">{fam}</td>
                      {RATINGS.map((r) => (
                        <td key={r} className="py-1 text-right font-mono">{c[r]}</td>
                      ))}
                      <td className="py-1 pl-3 text-amber-400">{penalized(c) ? t("live.rrRarer") : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="text-xs text-muted-foreground">{t("live.rrHowVoice")}</p>
            <p className="text-xs text-muted-foreground">{t("live.rrExcerptHow")}</p>
          </section>
        </div>
      </ModalCard>
    </Modal>
  );
}
