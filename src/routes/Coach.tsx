/**
 * Page Coach : parler au coach IA hors séance (ni séance, ni télémétrie, ni jeu
 * lancé). Même panneau que partout (fil, écoute, micro, cartes colorées), sans les
 * tuiles d'analyse de séance. Le contexte est reconstruit à chaque question : les
 * circuits cités y ajoutent tout l'historique du pilote dessus.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CoachPanel, type CoachPreset } from "@/components/AICoachPanel";
import { useAppStore } from "@/stores/app";
import {
  allTracksSummaryText,
  buildGeneralCoachContext,
  communityCompareText,
  followUpGeneralContext,
} from "@/lib/ai/context/general-context";
import {
  COMMUNITY_COMPARE_MAX_TOKENS,
  GENERAL_REPORT_MAX_TOKENS,
  communityComparePrompt,
  generalReportPrompt,
} from "@/lib/ai/prompts/general";
import { loadRecurring } from "@/lib/debrief/load";
import { recurringContextText } from "@/lib/debrief/recurring";
import { keptLapLinks, type LapLinks } from "@/lib/ai/lapLinks";

/** Demande transmise à la page Coach par la page Setups. */
export interface CoachSetupAsk {
  question: string;
  forced?: { car: string; carClass: string; circuit: string | null };
  /** Nouvelle discussion pour cette question (dictée au volant hors séance). */
  fresh?: boolean;
}

/** Circuits déjà envoyés dans le fil en cours : gardés avec lui quand on quitte la page. */
const generalSent = new Set<string>();

export function Coach() {
  const { t, i18n } = useTranslation();
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  // Demande de setup venue de la page Setups (« Créer avec le coach ») : gardée le temps
  // de la page, retirée de l'historique pour qu'un retour arrière ne la renvoie pas.
  const location = useLocation();
  const navigate = useNavigate();
  const [initialAsk] = useState(() => (location.state as { coachSetup?: CoachSetupAsk } | null)?.coachSetup);
  useEffect(() => {
    if (initialAsk) navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Temps cités dans le contexte → leur séance (liens dans les réponses).
  // Gardés le temps de la session de l'app, comme le fil : au retour sur la page, les
  // noms et temps de la réponse restent cliquables.
  const lapLinks = useMemo<LapLinks>(() => keptLapLinks("general"), []);
  // Circuits dont le bilan a déjà été envoyé dans le fil (pas de renvoi à chaque question).
  const sent = generalSent;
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

  // « Bilan complet » : tout l'historique, tous les circuits, rapport en rubriques.
  // « Comparer à la communauté » : records des combos les plus roulés face au serveur communautaire.
  const presets = useMemo<CoachPreset[]>(
    () => [
      {
        label: t("coachPage.report"),
        desc: t("coachPage.reportDesc"),
        prompt: generalReportPrompt(i18n.language),
        maxTokens: GENERAL_REPORT_MAX_TOKENS,
        extraContext: () => allTracksSummaryText(lapLinks, sent),
      },
      {
        label: t("coachPage.community"),
        desc: t("coachPage.communityDesc"),
        prompt: communityComparePrompt(i18n.language),
        maxTokens: COMMUNITY_COMPARE_MAX_TOKENS,
        extraContext: () => communityCompareText(lapLinks),
      },
    ],
    [t, i18n.language, lapLinks, sent],
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <div>
        <h1 className="font-garage text-3xl font-semibold uppercase tracking-wide">{t("coachPage.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("coachPage.intro")}</p>
      </div>
      {aiCoachEnabled ? (
        <CoachPanel
          getContext={(question, opts) => {
            // Nouveau fil (première question ou aperçu) : tout est renvoyé.
            if (question) sent.clear();
            return buildGeneralCoachContext({
              question,
              recurringText,
              links: lapLinks,
              sent,
              skipSetupRequest: opts?.skipSetupRequest,
            });
          }}
          followUpContext={(question) => followUpGeneralContext(question, lapLinks, sent)}
          resetKey="general"
          showVideoGuide={false}
          lapLinks={lapLinks}
          modes={false}
          presets={presets}
          questionScope="general"
          initialAsk={initialAsk}
          inline
          history
          onThreadSwitch={() => sent.clear()}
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
