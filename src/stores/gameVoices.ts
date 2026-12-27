import { useEffect } from "react";
import { create } from "zustand";
import { config, isTauri } from "@/lib/api";
import { gameVoicesOn } from "@/lib/engineer/coexist";

/**
 * Voix du jeu actives (directeur de course LMU 1.5, spotter), en lecture seule : valeurs
 * en mémoire du jeu quand il peut être interrogé (lancé depuis une minute au moins, pas
 * en chargement), sinon le profil (`Settings.JSON`), sans requête. Partagé par le bandeau
 * d'avertissement et l'ingénieur (cohabitation avec les voix du jeu).
 */
/** `directorFull` : directeur au niveau « complet » (il dit aussi les limites de piste). */
export type GameVoices = { director: boolean; directorFull: boolean; spotter: boolean };

interface GameVoicesState {
  voices: GameVoices | null;
  set: (v: GameVoices | null) => void;
}

export const useGameVoicesStore = create<GameVoicesState>((set) => ({
  voices: null,
  set: (v) => set({ voices: v }),
}));

/** Relit les réglages voix du profil LMU (résout avec l'état lu, null si illisible). */
export function refreshGameVoices(lmuPath: string | null | undefined): Promise<GameVoices | null> {
  if (!isTauri() || !lmuPath) return Promise.resolve(useGameVoicesStore.getState().voices);
  return config
    .gameVoiceStatus(lmuPath)
    .then((s) => gameVoicesOn(s))
    .catch(() => null)
    .then((v) => {
      useGameVoicesStore.getState().set(v);
      return v;
    });
}

/**
 * Tant que `active` : relecture immédiate, au retour sur la fenêtre et toutes les
 * 20 s (le joueur change le réglage dans le jeu, l'app n'a pas le focus).
 */
export function useGameVoicesWatch(active: boolean, lmuPath: string | null | undefined): GameVoices | null {
  useEffect(() => {
    if (!active) return;
    const check = () => void refreshGameVoices(lmuPath);
    check();
    window.addEventListener("focus", check);
    const timer = setInterval(check, 20_000);
    return () => {
      window.removeEventListener("focus", check);
      clearInterval(timer);
    };
  }, [active, lmuPath]);
  return useGameVoicesStore((s) => s.voices);
}
