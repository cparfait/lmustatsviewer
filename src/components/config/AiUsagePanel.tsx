/**
 * Utilisation du Coach IA (D-132) : demandes, tokens, coût estimé et reste gratuit, par service
 * et modèle, puis jour par jour. Ne compte que cette app. Calculs : `lib/ai/usage.ts`.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { aiUsage, isTauri, type AiUsageRow } from "@/lib/api";
import { formatCost } from "@/lib/ai/costEstimate";
import { getProvider } from "@/lib/ai/providers";
import { groupUsage, localDay, onAiUsage, quotaLeft, type UsageTotal } from "@/lib/ai/usage";
import { cloudVoiceSnapshot, resetCloudVoiceUsage, subscribeCloudVoice } from "@/lib/cloudVoice";
import { estimateCostUsd } from "@/lib/cloudVoicePrep";
import { cn } from "@/lib/utils";
import { confirmDialog, toastError } from "@/stores/dialogs";

type Period = "day" | "month" | "all";
const PERIODS: Period[] = ["day", "month", "all"];
/** Usages affichés, dans cet ordre. */
const USES = ["radio", "routing", "remark", "analysis", "setup", "test", "other"];
const DAYS_SHOWN = 31;

export function AiUsagePanel() {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<AiUsageRow[]>([]);
  const [period, setPeriod] = useState<Period>("month");
  const voice = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const read = () => void aiUsage.list().then((r) => alive && setRows(r)).catch(() => {});
    read();
    const off = onAiUsage(read);
    return () => {
      alive = false;
      off();
    };
  }, []);

  const nf = new Intl.NumberFormat(i18n.language);
  const compact = new Intl.NumberFormat(i18n.language, { notation: "compact", maximumFractionDigits: 1 });
  const today = localDay();
  const from = period === "day" ? today : period === "month" ? today.slice(0, 7) : "";
  const shown = rows.filter((r) => r.day.startsWith(from));
  const cost = (u: UsageTotal) => {
    if (u.unpriced && !u.usd) return t("aiUsage.unpriced");
    if (!u.usd) return t("aiUsage.free");
    return `${u.unpriced ? "> " : "≈ "}${formatCost(u.usd, i18n.language)}`;
  };
  const tokens = (u: UsageTotal) => `${u.estimated ? "≈ " : ""}${compact.format(u.tokens_in + u.tokens_out)}`;

  const models = groupUsage(shown, (r) => `${r.provider}|${r.model}`);
  const uses = groupUsage(shown, (r) => r.kind).sort((a, b) => USES.indexOf(a.key) - USES.indexOf(b.key));
  const days = groupUsage(rows, (r) => r.day).sort((a, b) => b.key.localeCompare(a.key)).slice(0, DAYS_SHOWN);
  const all = groupUsage(shown, () => "")[0]?.total;
  const v = voice.usage;
  const voiceUsd = estimateCostUsd(voice.settings.provider, voice.settings.model, v.chars);

  /** Remet à zéro ce que le joueur désigne, après confirmation. */
  const reset = async (what: string, only: { day?: string; provider?: string; model?: string }) => {
    if (!(await confirmDialog({ title: t("aiUsage.reset"), message: t("aiUsage.resetAsk", { what }), confirmLabel: t("aiUsage.reset"), destructive: true }))) return;
    await aiUsage.clear(only).then(() => aiUsage.list()).then(setRows).catch(() => {});
  };
  /** Tout, depuis le début, compteur de la voix en ligne compris. */
  const resetAll = async () => {
    if (!(await confirmDialog({ title: t("aiUsage.clear"), message: t("aiUsage.clearAsk"), confirmLabel: t("aiUsage.clear"), destructive: true }))) return;
    try {
      await aiUsage.clear();
      setRows([]);
      await resetCloudVoiceUsage();
    } catch (e) {
      toastError(String(e));
    }
  };
  const resetButton = (what: string, only: { day?: string; provider?: string; model?: string }) => (
    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title={t("aiUsage.reset")} aria-label={`${t("aiUsage.reset")} : ${what}`} onClick={() => void reset(what, only)}>
      <Trash2 className="h-3.5 w-3.5" />
    </Button>
  );

  return (
    <div className="space-y-3 rounded-md border border-border p-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={t("aiUsage.period")} className="flex gap-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === period}
              onClick={() => setPeriod(p)}
              className={cn("rounded-md border px-2.5 py-1 text-xs", p === period ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}
            >
              {t(`aiUsage.${p}`)}
            </button>
          ))}
        </div>
        {/* Toujours visible, grisé quand tout est déjà à zéro : caché, on le croyait absent. */}
        <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" disabled={!rows.length && !v.chars} onClick={() => void resetAll()}>
          <Trash2 className="h-3.5 w-3.5" />
          {t("aiUsage.clear")}
        </Button>
      </div>

      {!all ? (
        <p className="text-xs text-muted-foreground">{t("aiUsage.empty")}</p>
      ) : (
        <>
          <p>
            <strong className="font-semibold">{t("aiUsage.calls", { count: all.calls, n: nf.format(all.calls) })}</strong>
            {" · "}{t("aiUsage.tokensN", { n: tokens(all) })}{" · "}{cost(all)}
            {all.failed > 0 && <span className="text-muted-foreground">{" · "}{t("aiUsage.failed", { count: all.failed, n: nf.format(all.failed) })}</span>}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full tabular-nums">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-1 pr-2 font-normal">{t("aiUsage.model")}</th>
                  <th scope="col" className="py-1 pr-2 text-right font-normal">{t("aiUsage.requests")}</th>
                  <th scope="col" className="py-1 pr-2 text-right font-normal">{t("aiUsage.tokens")}</th>
                  <th scope="col" className="py-1 text-right font-normal">{t("aiUsage.cost")}</th>
                  <th scope="col" className="w-8"><span className="sr-only">{t("aiUsage.reset")}</span></th>
                </tr>
              </thead>
              <tbody>
                {models.map(({ key, first, total }) => {
                  const q = quotaLeft(rows, first.provider, first.model, today);
                  return (
                    <tr key={key} className="border-b border-border/50">
                      <th scope="row" className="py-1.5 pr-2 text-left font-medium leading-tight">
                        {getProvider(first.provider)?.name ?? first.provider}
                        <span className="block break-all text-xs font-normal text-muted-foreground">{first.model}</span>
                        {q && (
                          <span className={cn("block text-xs font-normal", q.left <= q.total * 0.1 ? "text-amber-400" : "text-emerald-400")}>
                            {t(q.per === "day" ? "aiUsage.leftDay" : "aiUsage.leftMonth", { left: nf.format(q.left), total: nf.format(q.total) })}
                          </span>
                        )}
                      </th>
                      <td className="py-1.5 pr-2 text-right">{nf.format(total.calls)}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right">{tokens(total)}</td>
                      <td className="whitespace-nowrap py-1.5 text-right font-medium">{cost(total)}</td>
                      <td className="pl-1 text-right">
                        {resetButton(`${first.model} (${t(`aiUsage.${period}`)})`, { day: from || undefined, provider: first.provider, model: first.model })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            {uses.filter((u) => u.total.calls).map((u) => `${t(`aiUsage.use_${USES.includes(u.key) ? u.key : "other"}`)} ${nf.format(u.total.calls)}`).join(" · ")}
          </p>
        </>
      )}

      {v.chars > 0 && (
        <p className="text-xs">
          {t("aiUsage.voice", { n: nf.format(v.chars), cost: voiceUsd > 0 ? `≈ ${formatCost(voiceUsd, i18n.language)}` : t("aiUsage.free") })}
        </p>
      )}

      {days.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-medium">{t("aiUsage.byDay")}</summary>
          <div className="mt-2 max-h-56 overflow-y-auto">
            <table className="w-full text-xs tabular-nums">
              <tbody>
                {days.map(({ key, total }) => {
                  const date = new Date(`${key}T12:00:00`).toLocaleDateString(i18n.language, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
                  return (
                  <tr key={key} className="border-b border-border/50">
                    <th scope="row" className="py-1 pr-2 text-left font-normal">{date}</th>
                    <td className="py-1 pr-2 text-right">{t("aiUsage.calls", { count: total.calls, n: nf.format(total.calls) })}</td>
                    <td className="py-1 pr-2 text-right">{t("aiUsage.tokensN", { n: tokens(total) })}</td>
                    <td className="whitespace-nowrap py-1 text-right">{cost(total)}</td>
                    <td className="w-8 pl-1 text-right">{resetButton(date, { day: key })}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">{t("aiUsage.note")}</p>
    </div>
  );
}
