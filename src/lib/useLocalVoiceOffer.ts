import { useEffect } from "react";
import i18n from "@/i18n";
import { useAppStore } from "@/stores/app";
import { confirmDialog } from "@/stores/dialogs";
import {
  cloudVoiceSnapshot,
  localVoiceSelected,
  refreshLocalInstall,
  refreshLocalServer,
  startLocalServer,
} from "@/lib/cloudVoice";

// Une seule proposition par lancement de l'app.
let offered = false;

/** Au lancement : si la voix locale est choisie et que son serveur ne tourne pas, propose de
 *  le démarrer tout de suite (sinon il démarre à la première demande). Pas de démarrage
 *  automatique : le serveur occupe plusieurs Go de mémoire vidéo. */
export function useLocalVoiceOffer(): void {
  const configLoaded = useAppStore((s) => s.configLoaded);
  useEffect(() => {
    if (!configLoaded) return;
    // Après l'animation de lancement (2,6 s) : la question ne passe pas dessous.
    const id = setTimeout(() => void ask(), 4000);
    return () => clearTimeout(id);
  }, [configLoaded]);
}

async function ask(): Promise<void> {
  if (offered) return;
  offered = true;
  await refreshLocalInstall();
  if (!localVoiceSelected()) return;
  await refreshLocalServer();
  if (cloudVoiceSnapshot().localServer.state === "ready") return;
  const ok = await confirmDialog({
    title: i18n.t("config.localVoiceOfferTitle"),
    message: i18n.t("config.localVoiceOfferMessage"),
    confirmLabel: i18n.t("config.cloudVoiceLocalStart"),
    cancelLabel: i18n.t("config.localVoiceOfferLater"),
  });
  if (ok) void startLocalServer().catch(() => {});
}
