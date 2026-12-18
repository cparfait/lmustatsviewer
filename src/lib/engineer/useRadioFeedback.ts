/**
 * Persistance des notes radio (idée ④) : chargées depuis `config`
 * (`radio_feedback`) au démarrage, réécrites (différé 1 s) à chaque note.
 * Une annonce jugée « fausse » garde aussi l'extrait des 90 dernières secondes
 * (`replay/excerpt.ts`), sur ce PC seulement. Monté une fois dans `App`.
 */

import { useEffect } from "react";
import { config, isTauri } from "@/lib/api";
import { learnedPhrases } from "./didYouMean";
import { radioLog, type Stats } from "./radioFeedback";
import { keepWrongExcerpt } from "./wrongExcerpt";

export function useRadioFeedback(): void {
  useEffect(() => {
    if (!isTauri()) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    void config
      .get("radio_feedback")
      .then((raw) => {
        const parsed = raw ? (JSON.parse(raw) as Stats) : null;
        if (parsed && typeof parsed === "object") radioLog.stats = parsed;
      })
      .catch(() => {});
    // Tournures retenues après un « tu veux dire… ? » confirmé.
    void config
      .get("learned_phrases")
      .then((raw) => learnedPhrases.load(raw))
      .catch(() => {});
    learnedPhrases.onChanged = (items) => void config.set("learned_phrases", JSON.stringify(items)).catch(() => {});
    radioLog.onStatsChanged = (s) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void config.set("radio_feedback", JSON.stringify(s)).catch(() => {}), 1000);
    };
    radioLog.onWrong = (e) => {
      void keepWrongExcerpt(e).then((path) => {
        if (path) radioLog.setExcerpt(e.id, path);
      });
    };
    return () => {
      radioLog.onStatsChanged = null;
      radioLog.onWrong = null;
      learnedPhrases.onChanged = null;
      if (timer) clearTimeout(timer);
    };
  }, []);
}
