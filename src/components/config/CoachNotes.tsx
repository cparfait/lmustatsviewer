/** Mémoire du coach par circuit (`engineer/coachNotes.ts`) : à relire, à oublier. */
import { useEffect, useReducer } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { coachNotes } from "@/lib/engineer/coachNotes";

export function CoachNotes() {
  const { t } = useTranslation();
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => coachNotes.subscribe(refresh), []);
  const items = coachNotes.items;
  return (
    <div className="space-y-1.5 rounded-md border border-border p-3">
      <p className="text-xs font-medium">{t("config.coachNotesTitle")}</p>
      <p className="text-xs text-muted-foreground">{t("config.coachNotesHint")}</p>
      {items.length > 0 && (
        <ul className="max-h-40 space-y-1 overflow-y-auto">
          {items
            .slice()
            .reverse()
            .map((n) => (
              <li key={`${n.track}:${n.cls}:${n.at}`} className="flex items-center gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate" title={n.text}>
                  {n.text}{" "}
                  <span className="text-muted-foreground">
                    · {n.track} · {n.cls}
                  </span>
                </span>
                <button
                  type="button"
                  title={t("config.coachNotesForget")}
                  aria-label={t("config.coachNotesForget")}
                  onClick={() => coachNotes.forget(n)}
                  className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
