/**
 * « Préparer la voix » (voix en ligne) : devis puis génération des phrases fixes
 * et des morceaux d'annonces chiffrées — partagé par le bloc « Voix IA en ligne »
 * et le banc d'écoute (seul endroit du banc qui envoie quelque chose).
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { HelpTip } from "@/components/ui/tooltip";
import { useTranslation } from "react-i18next";
import { Check, CheckCircle2, Play, Zap } from "lucide-react";
import { announce } from "@/lib/voice";
import { getMessageText } from "@/lib/voiceMessages";
import { Button } from "@/components/ui/button";
import {
  cancelCloudPrep,
  cloudVoiceSnapshot,
  effectiveModel,
  effectiveVoice,
  planCloudPrep,
  runCloudPrep,
  subscribeCloudVoice,
  type CloudPrepPlan,
} from "@/lib/cloudVoice";
import { estimateCostUsd } from "@/lib/cloudVoicePrep";
import { buildPrepList, usePrepTrackNames } from "@/lib/cloudVoicePrepList";
import { explainCloudError, getCloudVoiceProvider } from "@/lib/cloudVoiceProviders";
import { isTauri } from "@/lib/api";
import { useAppStore } from "@/stores/app";
import { toastError, toastSuccess } from "@/stores/dialogs";

export function Row({
  label,
  desc,
  tip,
  children,
}: {
  label: string;
  desc?: string;
  /** Explication au survol du titre (petit « ? »). */
  tip?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-medium leading-tight">
          <HelpTip content={tip}>{label}</HelpTip>
        </div>
        {desc && <div className="text-xs text-muted-foreground/80 mt-0.5">{desc}</div>}
      </div>
      <div className="flex items-center gap-2 shrink-0">{children}</div>
    </div>
  );
}

/**
 * « Préparer la voix » : devis (phrases, caractères, coût) calculé localement,
 * puis génération des phrases fixes absentes du cache — seulement sur clic.
 */
/**
 * Devis de préparation de la voix en ligne (phrases déjà en cache ou à générer),
 * recalculé quand la voix, la langue ou la vitesse change et après chaque préparation.
 */
function useCloudPrepPlan() {
  const { t, i18n: i18nInst } = useTranslation();
  const snap = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const { settings, hasKey, prep } = snap;
  const lang = i18nInst.language;
  const rate = useAppStore((s) => s.voiceRate);
  const running = prep?.running === true;
  const [plan, setPlan] = useState<CloudPrepPlan | null>(null);
  const [segmentCount, setSegmentCount] = useState(0);
  const trackNames = usePrepTrackNames();
  // Devis recalculé quand la voix (fournisseur, modèle, voix), la langue ou la
  // vitesse change, et après chaque préparation : un devis périmé n'est jamais affiché.
  useEffect(() => {
    if (!isTauri() || !hasKey || running) return;
    let alive = true;
    const list = buildPrepList(
      lang,
      (k, o) => t(k, o),
      i18nInst.getResourceBundle(lang.slice(0, 2), "translation")?.live,
      trackNames,
    );
    setSegmentCount(list.segments.length);
    planCloudPrep(list.all, list.code, list.rate)
      .then((p) => alive && setPlan(p))
      .catch(() => alive && setPlan(null));
    return () => {
      alive = false;
      setPlan(null);
    };
  }, [settings, hasKey, lang, rate, running, prep?.outcome, t, i18nInst, trackNames]);
  return { plan, segmentCount, running, ready: !running && !!plan && plan.missing.length === 0 };
}

/**
 * Voix en ligne choisie (`VoiceChooser`) : coche verte et « Tester » à côté du prénom,
 * seulement une fois la voix préparée — le test lit alors une phrase du cache, sans
 * appel payant au fournisseur.
 */
export function CloudVoiceQuick() {
  const { t, i18n: i18nInst } = useTranslation();
  const { ready } = useCloudPrepPlan();
  if (!ready) return null;
  const lang = i18nInst.language.slice(0, 2);
  return (
    <span className="flex items-center gap-1.5">
      <span title={t("config.cloudVoicePrepReadyBadge")}>
        <Check className="h-3.5 w-3.5 text-success" aria-label={t("config.cloudVoicePrepReadyBadge")} />
      </span>
      <Button
        variant="outline"
        size="sm"
        className="h-6 gap-1 px-2 text-xs"
        onClick={() => announce(getMessageText(lang, "vFlagGreen").split("|")[0].trim(), i18nInst.language)}
      >
        <Play className="h-3 w-3" />
        {t("config.voiceTest")}
      </Button>
    </span>
  );
}

// ── Préparation demandée ailleurs (fenêtre affichée au choix du fournisseur Local) ──
let prepRequested = false;
const prepRequestListeners = new Set<() => void>();

/** Lance « Préparer la voix » dès que le devis est prêt (`PrepareVoice` l'exécute). */
export function requestCloudPrep() {
  prepRequested = true;
  prepRequestListeners.forEach((f) => f());
}

function usePrepRequest(): [boolean, () => void] {
  const [asked, setAsked] = useState(prepRequested);
  useEffect(() => {
    const on = () => setAsked(true);
    prepRequestListeners.add(on);
    if (prepRequested) setAsked(true);
    return () => {
      prepRequestListeners.delete(on);
    };
  }, []);
  return [
    asked,
    () => {
      prepRequested = false;
      setAsked(false);
    },
  ];
}

export function PrepareVoice() {
  const { t, i18n: i18nInst } = useTranslation();
  const snap = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const { settings, prep, lastError } = snap;
  const lang = i18nInst.language;
  const { plan, segmentCount, running } = useCloudPrepPlan();
  /** Erreur du fournisseur en clair (jamais le JSON brut du service). */
  const explain = (raw: string) => explainCloudError(raw, getCloudVoiceProvider(settings.provider).name, t);


  const start = async () => {
    if (!plan) return;
    const wasLocal = settings.alertsLocal;
    const outcome = await runCloudPrep(plan, { freeLocalAlerts: true });
    const st = cloudVoiceSnapshot().prep;
    const made = st ? st.done - st.failed : 0;
    if (outcome === "done" && st?.failed) toastError(t("config.cloudVoicePrepFailed", { n: st.failed }));
    else if (outcome === "done") {
      const freed = wasLocal && !cloudVoiceSnapshot().settings.alertsLocal;
      toastSuccess(t(freed ? "config.cloudVoicePrepDoneAlerts" : "config.cloudVoicePrepDone", { n: made }));
    }
    else if (outcome === "paused")
      toastError(t("config.cloudVoicePrepPaused", { error: explain(cloudVoiceSnapshot().lastError) || "—" }));
    else if (outcome === "changed") toastError(t("config.cloudVoicePrepChanged"));
    else toastSuccess(t("config.cloudVoicePrepCancelled", { n: made }));
  };

  // Demande venue de la fenêtre « voix locale » : exécutée une fois le devis calculé.
  const [asked, clearAsked] = usePrepRequest();
  useEffect(() => {
    if (!asked || running || !plan) return;
    clearAsked();
    if (plan.missing.length > 0 && effectiveVoice()) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, running, plan]);

  const money = (usd: number) =>
    new Intl.NumberFormat(lang, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: usd < 0.1 ? 3 : 2,
    }).format(usd);

  let desc = t("config.cloudVoicePrepDesc");
  if (running && prep)
    desc = prep.ready
      ? t("config.cloudVoicePrepProgressResume", { done: prep.done, total: prep.total, ready: prep.ready })
      : t("config.cloudVoicePrepProgress", { done: prep.done, total: prep.total });
  else if (plan && plan.missing.length === 0) desc = t("config.cloudVoicePrepReady", { total: plan.total });
  else if (plan)
    desc = t("config.cloudVoicePrepPlan", {
      n: plan.missing.length,
      total: plan.total,
      chars: plan.chars.toLocaleString(lang),
      cost: money(estimateCostUsd(settings.provider, effectiveModel(), plan.chars)),
    });

  // Tout est déjà dans le cache : un repère vert « Voix prête » à la place d'un
  // bouton grisé (qui laissait croire à un blocage).
  const allReady = !running && !!plan && plan.missing.length === 0;
  // Tout est prêt : la ligne disparaît (demande de Cris, comme pour Piper).
  if (allReady) return null;

  return (
    <div className="space-y-1.5">
      {/* Pourquoi préparer : visible tant que la voix n'est pas prête (l'explication de la
          ligne n'apparaît qu'au survol du « ? »). */}
      {!allReady && !running && (
        <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
          <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <span>{t("config.cloudVoicePrepWhy")}</span>
        </div>
      )}
      <Row tip={t("config.cloudVoicePrepTip")} label={t("config.cloudVoicePrep")} desc={desc}>
        {allReady ? (
          <span
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-600 dark:text-emerald-400"
            title={t("config.cloudVoicePrepReadyHint")}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("config.cloudVoicePrepReadyBadge")}
          </span>
        ) : running ? (
          <Button variant="outline" size="sm" className="h-8" onClick={cancelCloudPrep}>
            {t("config.cloudVoicePrepCancel")}
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            disabled={!plan || plan.missing.length === 0 || !effectiveVoice()}
            title={t(settings.alertsLocal ? "config.cloudVoicePrepHintLocal" : "config.cloudVoicePrepHint")}
            onClick={() => void start()}
          >
            {t("config.cloudVoicePrep")}
          </Button>
        )}
      </Row>
      {segmentCount > 0 && !running && (
        <div className="text-xs text-muted-foreground/70">{t("config.cloudVoicePrepSegments", { n: segmentCount })}</div>
      )}
      {running && prep && prep.total > 0 && (
        <div
          className="h-1.5 w-full overflow-hidden rounded bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={prep.total}
          aria-valuenow={prep.done}
          aria-label={t("config.cloudVoicePrep")}
        >
          <div className="h-full bg-primary transition-all" style={{ width: `${(100 * prep.done) / prep.total}%` }} />
        </div>
      )}
      {running && lastError && <div className="text-xs text-amber-500 break-words">{explain(lastError)}</div>}
    </div>
  );
}
