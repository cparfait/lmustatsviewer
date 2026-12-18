import { create } from "zustand";

/**
 * Invitation au partage dans l'enchaînement du premier lancement et des mises à jour (D-88) :
 * après le choix de l'ingénieur, avant la visite guidée.
 */
interface ShareInviteState {
  /** Son tour est venu (`WhatsNewHost`) : la proposer sans attendre. */
  due: boolean;
  /** Fenêtre à l'écran. */
  open: boolean;
  /** Réponse donnée, ou rien à proposer : la visite peut commencer. */
  settled: boolean;
  setDue: () => void;
  setOpen: () => void;
  settle: () => void;
}

export const useShareInviteStore = create<ShareInviteState>((set) => ({
  due: false,
  open: false,
  settled: false,
  setDue: () => set({ due: true }),
  setOpen: () => set({ open: true }),
  settle: () => set({ due: false, open: false, settled: true }),
}));
