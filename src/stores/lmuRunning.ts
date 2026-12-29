import { useEffect } from "react";
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/api";

/**
 * « Le Mans Ultimate tourne-t-il ? » — état partagé par l'en-tête (bouton « Lancer LMU »,
 * onglet Live). Un seul sondage `lmu_is_running` toutes les 5 s, quel que soit le nombre
 * de composants abonnés (instantané des processus, très léger).
 */
interface LmuRunningState {
  running: boolean;
  setRunning: (v: boolean) => void;
}

export const useLmuRunningStore = create<LmuRunningState>((set) => ({
  running: false,
  setRunning: (v) => set({ running: v }),
}));

/** État du jeu à l'instant (sans attendre le sondage). Illisible : on le tient pour fermé. */
export async function isLmuRunning(): Promise<boolean> {
  const v = await invoke<boolean>("lmu_is_running").catch(() => false);
  useLmuRunningStore.getState().setRunning(v);
  return v;
}

let subscribers = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function poll() {
  void invoke<boolean>("lmu_is_running")
    .then((v) => useLmuRunningStore.getState().setRunning(v))
    .catch(() => {});
}

/** S'abonne à l'état du jeu (démarre le sondage au premier abonné, l'arrête au dernier). */
export function useLmuRunning(): boolean {
  useEffect(() => {
    if (!isTauri()) return;
    subscribers += 1;
    if (!timer) {
      poll();
      timer = setInterval(poll, 5000);
    }
    return () => {
      subscribers -= 1;
      if (subscribers === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  return useLmuRunningStore((s) => s.running);
}
