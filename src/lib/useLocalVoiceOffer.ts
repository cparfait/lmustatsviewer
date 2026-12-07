import { useEffect } from "react";
import { create } from "zustand";
import { useAppStore } from "@/stores/app";
import {
  cloudVoiceSnapshot,
  localVoiceSelected,
  refreshLocalInstall,
  refreshLocalServer,
  startLocalServer,
} from "@/lib/cloudVoice";

/** Fenêtre de la proposition (`LocalVoiceOfferDialog`) : ouverte par `ask`, fermée par la réponse. */
interface OfferState {
  open: boolean;
  resolve: ((ok: boolean) => void) | null;
  answer: (ok: boolean) => void;
}
export const useLocalVoiceOfferStore = create<OfferState>((set, get) => ({
  open: false,
  resolve: null,
  answer: (ok) => {
    get().resolve?.(ok);
    set({ open: false, resolve: null });
  },
}));

const offerAnswer = () => new Promise<boolean>((resolve) => useLocalVoiceOfferStore.setState({ open: true, resolve }));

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
  const ok = await offerAnswer();
  if (ok) void startLocalServer().catch(() => {});
}
