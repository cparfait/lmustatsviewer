import { create } from "zustand";
import type { MainMenuKey } from "@/lib/mainMenu";

type HeaderTarget = MainMenuKey | "play";

/**
 * Visite guidée (GuidedTour) — état d'ouverture global.
 *
 * Ouverte automatiquement à la fin de l'onboarding (première configuration)
 * et après chaque mise à jour (`WhatsNewHost`), et relançable à tout moment depuis la modale d'aide « ? » du header.
 */
interface TourState {
  open: boolean;
  /** Après une mise à jour sans fenêtre des nouveautés : la visite commence par un écran de bienvenue, hors numérotation. */
  welcome: boolean;
  /** Cible de la barre du haut quand la visite conserve la page précédente. */
  headerTarget: HeaderTarget | null;
  setOpen: (v: boolean, welcome?: boolean) => void;
  setHeaderTarget: (target: HeaderTarget | null) => void;
}

export const useTourStore = create<TourState>((set) => ({
  open: false,
  welcome: false,
  headerTarget: null,
  setOpen: (v, welcome = false) => set({ open: v, welcome: v && welcome, headerTarget: null }),
  setHeaderTarget: (target) => set({ headerTarget: target }),
}));
