/**
 * Page Coach : parler au coach IA hors séance (ni séance, ni télémétrie, ni jeu
 * lancé). Même panneau que partout (fil, écoute, micro, cartes colorées), sans les
 * tuiles d'analyse de séance. Le contexte est reconstruit à chaque question : les
 * circuits cités y ajoutent tout l'historique du pilote dessus.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CoachPanel } from "@/components/AICoachPanel";
import { useAppStore } from "@/stores/app";
import { buildGeneralCoachContext, trackSummariesForQuestion } from "@/lib/ai/context/general-context";
import { loadRecurring } from "@/lib/debrief/load";
import { recurringContextText } from "@/lib/debrief/recurring";
import type { LapLinks } from "@/lib/ai/lapLinks";

export function Coach() {
  const { t } = useTranslation();
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  // Temps cités dans le contexte → leur séance (liens dans les réponses).
  const lapLinks = useMemo<LapLinks>(() => new Map(), []);
  // Circuits dont le bilan a déjà été envoyé dans le fil (pas de renvoi à chaque question).
  const sent = useMemo(() => new Set<string>(), []);
  const [recurringText, setRecurringText] = useState("");
  useEffect(() => {
    let cancelled = false;
    loadRecurring()
      .then((r) => !cancelled && setRecurringText(recurringContextText(r.defect)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("coachPage.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("coachPage.intro")}</p>
      </div>
      {aiCoachEnabled ? (
        <CoachPanel
          getContext={(question) => {
            // Nouveau fil (première question ou aperçu) : tout est renvoyé.
            if (question) sent.clear();
            return buildGeneralCoachContext({ question, recurringText, links: lapLinks, sent });
          }}
          followUpContext={(question) => trackSummariesForQuestion(question, lapLinks, sent)}
          resetKey="general"
          showVideoGuide={false}
          lapLinks={lapLinks}
          modes={false}
          inline
          title={t("coachPage.title")}
        />
      ) : (
        <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
          <p>{t("coachPage.disabled")}</p>
          <Button asChild variant="outline" size="sm" className="mt-2">
            <Link to="/config?cat=ai">{t("coach.goConfig")}</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
