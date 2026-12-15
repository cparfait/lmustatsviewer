import { create } from "zustand";
import { useAppStore } from "@/stores/app";

/**
 * Animation de lancement : finie (ou coupée dans les réglages) pour ce lancement de l'app ?
 * Les fenêtres et les voix du démarrage (visite, nouveautés, accueil) l'attendent : elle
 * couvre tout l'écran, on les entendait avant de les voir (retour de Cris, 2026-12-15).
 */
export const useLaunchIntroStore = create<{ done: boolean; finish: () => void }>((set) => ({
  done: false,
  finish: () => set({ done: true }),
}));

/** Vrai tant que l'animation de lancement occupe l'écran. */
export function useLaunchIntroPlaying(): boolean {
  const enabled = useAppStore((s) => s.launchIntro);
  const done = useLaunchIntroStore((s) => s.done);
  return enabled && !done;
}
