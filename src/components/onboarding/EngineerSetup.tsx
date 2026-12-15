/**
 * Choix de l'ingénieur : Derek ou Nina, interrupteur, prénom écoutable. Partagé par le premier
 * lancement (`SetupPreferences`) et la page qui suit une mise à jour (`EngineerPickModal`).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { HelpCircle, Volume2 } from "lucide-react";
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
import { FirstNameField, ToggleRow } from "@/components/config/VoiceSetupRows";
import { cloudVoiceSnapshot, subscribeCloudVoice } from "@/lib/cloudVoice";

/** Allan choisi sans sa clé, ingénieur allumé : il ne pourrait pas parler. */
export function useMissingAllanKey(): boolean {
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const { settings, hasKey } = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  return voiceOn && settings.enabled && !hasKey;
}

export function EngineerSetup({ driverName }: { /** Nom retenu à la détection, avant son enregistrement. */ driverName?: string }) {
  const { t, i18n } = useTranslation();
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const { choice } = useVoiceChoice();
  const piperPick = usePiperPick(useVoicesRev());
  const voiceBusy = useVoiceBusy();
  const missingMb = useMissingVoiceMb(i18n.language || "en");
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

  return (
    <div className="space-y-3">
      {/* « Écouter » sans voix installée : elle se télécharge, avec sa fenêtre. */}
      <VoiceDownloads kind="tts" variant="automatic" windowOnly />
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
