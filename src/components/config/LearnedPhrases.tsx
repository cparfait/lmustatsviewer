/** Tournures du pilote retenues après un « oui » (`engineer/didYouMean.ts`) : à relire, à oublier. */
import { useEffect, useReducer } from "react";
import { useTranslation } from "react-i18next";
import { quoted } from "@/lib/quotes";
import { X } from "lucide-react";
import { learnedPhrases } from "@/lib/engineer/didYouMean";

export function LearnedPhrases() {
  const { t, i18n } = useTranslation();
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => learnedPhrases.subscribe(refresh), []);
  const items = learnedPhrases.items;
  if (!items.length) return null;
  return (
    <div className="space-y-1.5 rounded-md border border-border p-3">
      <p className="text-xs font-medium">{t("config.learnedTitle")}</p>
      <ul className="max-h-40 space-y-1 overflow-y-auto">
        {items.slice().reverse().map((x) => {
          const topic = t(`config.spotterCmd${x.intent[0].toUpperCase()}${x.intent.slice(1)}`).split(" (")[0];
          return (
            <li key={`${x.lang}:${x.norm}`} className="flex items-center gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate">
                {quoted(x.norm, i18n.language)} <span className="text-muted-foreground">→ {topic}</span>
              </span>
              <button
                type="button"
                title={t("config.learnedForget")}
                aria-label={t("config.learnedForget")}
                onClick={() => learnedPhrases.forget(x.norm, x.lang)}
                className="rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
