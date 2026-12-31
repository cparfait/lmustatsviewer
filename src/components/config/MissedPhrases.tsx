/**
 * Questions que l'ingénieur n'a pas comprises (`engineer/missedPhrases.ts`) : à relire, à
 * expliquer, à effacer, et à envoyer si le pilote le veut. Le texte montré est celui qui part.
 */
import { useEffect, useMemo, useReducer, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Loader2, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { community, isTauri } from "@/lib/api";
import { isAskable, learnedPhrases } from "@/lib/engineer/didYouMean";
import { missedPhrases, type MissedPhrase } from "@/lib/engineer/missedPhrases";
import type { AnswerIntent } from "@/lib/engineer/router";
import { quoted } from "@/lib/quotes";
import { INTENTS } from "@/lib/spotterCommands";
import { toastError, toastSuccess } from "@/stores/dialogs";

export function MissedPhrases() {
  const { t, i18n } = useTranslation();
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [sending, setSending] = useState(false);
  useEffect(() => missedPhrases.subscribe(refresh), []);

  const topics = useMemo(() => {
    const label = (id: string) => t(`config.spotterCmd${id[0].toUpperCase()}${id.slice(1)}`).split(" (")[0];
    return INTENTS.filter((id) => isAskable(id))
      .map((id) => ({ id: id as AnswerIntent, label: label(id) }))
      .sort((a, b) => a.label.localeCompare(b.label, i18n.language));
  }, [t, i18n.language]);

  const items = missedPhrases.items.slice().sort((a, b) => b.last - a.last);
  const pending = missedPhrases.pending().length;

  const send = async () => {
    setSending(true);
    try {
      const n = await missedPhrases.send(community.sendPhrases);
      toastSuccess(t("missed.sentToast", { count: n }));
    } catch {
      toastError(t("missed.sendError"));
    } finally {
      setSending(false);
    }
  };

  const meaning = (x: MissedPhrase) => {
    if (x.topic) return <span className="text-muted-foreground">→ {topics.find((o) => o.id === x.topic)?.label ?? x.topic}</span>;
    // Réponse à côté : le routeur a déjà un sens pour cette phrase, la retenir ne changerait rien.
    if (x.why === "wrong") return <span className="text-muted-foreground">{t("missed.wrong")}</span>;
    return (
      <select
        value=""
        aria-label={t("missed.meant", { text: x.text })}
        onChange={(e) => missedPhrases.setTopic(x, e.target.value as AnswerIntent, learnedPhrases)}
        className="h-7 max-w-44 rounded border border-input bg-background px-1.5 text-xs"
      >
        <option value="" disabled>{t("missed.pick")}</option>
        {topics.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
    );
  };

  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <p className="text-xs font-medium">{t("missed.title")}</p>
      <p className="text-xs text-muted-foreground">{t(items.length ? "missed.desc" : "missed.empty")}</p>
      {items.length > 0 && (
        <ul className="max-h-60 space-y-1.5 overflow-y-auto">
          {items.map((x) => (
            <li key={`${x.lang}|${x.why}|${x.text}`} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="min-w-40 flex-1 break-words">
                {quoted(x.text, i18n.language)}{x.n > 1 && <span className="text-muted-foreground"> × {x.n}</span>}
                {x.n <= x.sent && !x.topicNew && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5 text-emerald-400"><Check className="h-3 w-3" />{t("missed.sent")}</span>
                )}
              </span>
              {meaning(x)}
              <button
                type="button"
                title={t("missed.delete")}
                aria-label={t("missed.delete")}
                onClick={() => missedPhrases.remove(x)}
                className="rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2 border-t border-border pt-2">
        <label className="flex items-start justify-between gap-3 text-xs">
          <span>
            <span className="font-medium">{t("missed.auto")}</span>
            <span className="block text-muted-foreground">{t("missed.autoDesc")}</span>
          </span>
          <Switch checked={missedPhrases.auto} onCheckedChange={(on) => missedPhrases.setAuto(on)} aria-label={t("missed.auto")} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={!pending || sending || !isTauri()} onClick={() => void send()}>
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {t("missed.send", { count: pending })}
          </Button>
          {items.length > 0 && (
            <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={() => missedPhrases.clear()}>
              {t("missed.clear")}
            </Button>
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t("missed.privacy")}</p>
      </div>
    </div>
  );
}
