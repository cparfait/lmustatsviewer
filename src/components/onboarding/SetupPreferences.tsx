/**
 * Réglages du premier lancement (assistant `Onboarding`), faits **pendant l'import** des
 * sessions : choisir Derek ou Nina, activer ou non l'ingénieur vocal et, s'il l'est, vérifier le
 * nom du pilote (D-83). Ingénieur éteint : le prénom trouvé dans le jeu est gardé sans question.
 * Rien d'autre : sons, micro, thème et le reste se règlent ensuite dans Configuration.
 * La voix choisie se télécharge après « Terminer » (`VoiceDownloads` dans `Onboarding`), ou
 * avant si le joueur veut entendre son prénom.
 *
 * Chargé à la demande (`React.lazy`) : ne pèse pas sur le démarrage de l'app.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle, HelpCircle, Loader2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/app";
import { isTauri } from "@/lib/api";
import { stopVoicePreviews } from "@/lib/voiceSamples";
import { toastError } from "@/stores/dialogs";
import { ensureVoice, useMissingVoiceMb, useVoiceBusy, useVoicesRev, VoiceDownloads } from "@/components/VoiceDownloads";
import { usePiperPick } from "@/lib/usePiperPick";
import { CloudVoiceGuide } from "@/components/CloudVoiceGuide";
import { CloudVoiceSettings } from "@/components/CloudVoiceSettings";
import { EngineerPicker } from "@/components/onboarding/EngineerPicker";
import { VoiceChooser } from "@/components/VoiceChooser";
import { useVoiceChoice } from "@/lib/useVoiceChoice";
import { FirstNameField, ToggleRow, usePrefillFirstName } from "@/components/config/VoiceSetupRows";
import { cn } from "@/lib/utils";
import { cloudVoiceSnapshot, subscribeCloudVoice } from "@/lib/cloudVoice";
import { TITLE_SECTION } from "@/lib/titles";

export default function SetupPreferences({
  importing,
  sessions,
  driverName,
  onDone,
}: {
  /** Import des sessions encore en cours. */
  importing: boolean;
  /** Sessions créées, une fois l'import terminé. */
  sessions: number | null;
  /** Nom de pilote retenu à la détection (l'import ne l'a pas encore enregistré). */
  driverName: string;
  /** Écran validé : la visite guidée s'ouvre une fois l'import et la voix prêts. */
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const { settings: cloudVoice, hasKey } = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const { choice } = useVoiceChoice();
  const piperPick = usePiperPick(useVoicesRev());
  const voiceBusy = useVoiceBusy();
  const missingMb = useMissingVoiceMb(i18n.language || "en");
  usePrefillFirstName(driverName);
  // Écran quitté : une phrase d'essai en cours ne parle pas par-dessus la visite.
  useEffect(() => stopVoicePreviews, []);
  const prepareVoice = async () => {
    try {
      return choice === "online" || (await ensureVoice(i18n.language || "en"));
    } catch (e) {
      toastError(t("config.assetDlError", { msg: String(e) }));
      return false;
    }
  };
  const missingAllanKey = voiceOn && cloudVoice.enabled && !hasKey;

  return (
    <div className="space-y-3">
      {/* « Écouter » sans voix installée : elle se télécharge, avec sa fenêtre. */}
      <VoiceDownloads kind="tts" variant="automatic" windowOnly />
      {/* Où en est l'import (il continue pendant les réglages). */}
      <div
        className={cn(
          "flex items-center gap-2 rounded-md border px-3 py-2 text-xs",
          importing ? "border-primary/30 bg-primary/5" : "border-success/40 bg-success/10",
        )}
        role="status"
      >
        {importing ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        ) : (
          <CheckCircle className="h-3.5 w-3.5 shrink-0 text-success" />
        )}
        <span>
          {importing
            ? t("onboarding.prefsImporting")
            : t("onboarding.prefsImported", { n: sessions ?? 0 })}
        </span>
      </div>

      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
              <Volume2 className="h-4 w-4" />
            </div>
            <h2 className={TITLE_SECTION}>{t("onboarding.prefs_voice")}</h2>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{t("onboarding.prefs_voiceDesc")}</p>
        </div>

        <div className="space-y-3 px-5 py-4">
          {/* Toujours visible, ingénieur éteint compris : Derek ou Nina est la nouveauté (Cris). */}
          {choice === "online" ? <VoiceChooser piperPick={piperPick} offerOnline={false} /> : <EngineerPicker />}
          <ToggleRow
            icon={<Volume2 className="h-4 w-4" />}
            label={t("onboarding.prefsVoiceOn")}
            desc={t("onboarding.prefsVoiceOnDesc")}
            checked={voiceOn}
            onChange={(v) => void useAppStore.getState().setVoiceAnnouncements(v)}
          />
          {voiceOn ? (
            <>
              {choice === "online" && isTauri() && <OnlineVoice />}
              <div className="rounded-md border border-border p-3">
                <FirstNameField
                  withPhonetic
                  detectedName={driverName}
                  prepareVoice={prepareVoice}
                  listenBusy={voiceBusy}
                  missingMb={choice === "online" ? null : missingMb}
                />
              </div>
            </>
          ) : (
            <p className="px-1 text-xs text-muted-foreground">{t("onboarding.prefsVoiceOffHint")}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
          {missingAllanKey && (
            <p id="onboarding-allan-key" role="status" className="text-right text-xs text-muted-foreground">
              {t("onboarding.prefsAllanKeyRequired")}
            </p>
          )}
          <Button
            disabled={missingAllanKey}
            aria-describedby={missingAllanKey ? "onboarding-allan-key" : undefined}
            onClick={onDone}
          >
            {t("onboarding.prefsFinish")}
          </Button>
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground">{t("onboarding.prefsLater")}</p>
    </div>
  );
}

/** Allan déjà choisi avant l'assistant : sa clé et son guide. */
function OnlineVoice() {
  const { t } = useTranslation();
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <>
      <div className="flex justify-end">
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setGuideOpen(true)}>
          <HelpCircle className="h-3.5 w-3.5" />
          {t("cloudGuide.button")}
        </Button>
      </div>
      <CloudVoiceSettings hideToggle />
      {guideOpen && <CloudVoiceGuide onClose={() => setGuideOpen(false)} />}
    </>
  );
}
