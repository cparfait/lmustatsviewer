import { useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { Download, PackageOpen, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { config, isTauri } from "@/lib/api";
import { resetPiperAvailability } from "@/lib/voice";
import { useAppStore } from "@/stores/app";
import { confirmDialog, toastError, toastSuccess } from "@/stores/dialogs";

type Sim = "install" | "update" | "v1010";

/**
 * Config › Outils de développement (D-81) : rejouer l'arrivée de la voix comme un joueur
 * qui n'a pas encore les nouvelles voix. Efface la voix de la langue de l'app sur ce PC.
 * - « install » : nouvelle installation, l'assistant de démarrage s'ouvre tout de suite ;
 * - « update » : mise à jour depuis une version sans la voix, au prochain lancement ;
 * - « v1010 » : mise à jour depuis la 1.0.10 (voix Piper d'origine + paquet Cartesia
 *   « Derek », moteur Windows choisi), au prochain lancement.
 */
export function VoiceUpdateSim() {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState<Sim | null>(null);
  if (!isTauri()) return null;
  const lang = (i18n.language || "en").slice(0, 2).toLowerCase();

  const run = async (sim: Sim) => {
    const ok = await confirmDialog({
      title: t(`config.devVoiceSim_${sim}`),
      message: t(`config.devVoiceSimMsg_${sim}`, { lang }),
      confirmLabel: t("config.devVoiceSimGo"),
    });
    if (!ok) return;
    setBusy(sim);
    try {
      await invoke<number>("dev_simulate_old_voice", { lang, mode: sim === "v1010" ? "v1010" : "none" });
      resetPiperAvailability();
      if (sim === "install") {
        useAppStore.getState().setOnboardingActive(true);
      } else {
        // Les nouveautés de la version s'ouvriront au lancement, comme après une vraie mise à jour.
        await config.set("last_seen_version", "1.0.10");
        await config.set("engineer_picked", "");
        if (sim === "v1010") await config.set("voice_engine", "system");
        toastSuccess(t("config.devVoiceSimRestart"));
      }
    } catch (e) {
      toastError(String(e));
    } finally {
      setBusy(null);
    }
  };

  const row = (sim: Sim, icon: React.ReactNode) => (
    <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
      <div className="min-w-0">
        <div className="text-sm font-medium leading-tight">{t(`config.devVoiceSim_${sim}`)}</div>
        <div className="cfg-desc mt-0.5 text-xs text-muted-foreground/80">{t(`config.devVoiceSimDesc_${sim}`)}</div>
      </div>
      <Button variant="outline" size="sm" className="h-8 shrink-0 gap-1.5" disabled={busy !== null} onClick={() => void run(sim)}>
        {icon}
        {t("config.devVoiceSimGo")}
      </Button>
    </div>
  );

  return (
    <div className="space-y-2">
      {row("install", <PackageOpen className="h-3.5 w-3.5" />)}
      {row("update", <Download className="h-3.5 w-3.5" />)}
      {row("v1010", <RotateCcw className="h-3.5 w-3.5" />)}
    </div>
  );
}
