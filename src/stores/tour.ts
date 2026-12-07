import { create } from "zustand";
import type { MainMenuKey } from "@/lib/mainMenu";

type HeaderTarget = MainMenuKey | "play";

/**
 * Visite guidée (GuidedTour) — état d'ouverture global.
 *
 * Ouverte automatiquement à la fin de l'onboarding (première configuration),
 * et relançable à tout moment depuis la modale d'aide « ? » du header.
 */
interface TourState {
  open: boolean;
  /** Cible de la barre du haut quand la visite conserve la page précédente. */
  headerTarget: HeaderTarget | null;
  setOpen: (v: boolean) => void;
  setHeaderTarget: (target: HeaderTarget | null) => void;
}

export const useTourStore = create<TourState>((set) => ({
  open: false,
  headerTarget: null,
  setOpen: (v) => set({ open: v, headerTarget: null }),
  setHeaderTarget: (target) => set({ headerTarget: target }),
}));
