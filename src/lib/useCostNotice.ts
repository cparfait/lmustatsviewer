/**
 * Avertissement « coûts de tokens » : avant d'activer ou de choisir un service en ligne payant
 * (Coach IA avec clé, voix IA en ligne hors serveur local), une fenêtre rappelle que chaque
 * demande est facturée par le fournisseur sur le compte du joueur. Répondre « Annuler » laisse
 * le réglage tel quel. Les services locaux ou gratuits (Ollama, LM Studio, fournisseurs sans
 * clé, voix locale) ne déclenchent rien.
 */
import { create } from "zustand";
import { getProvider } from "@/lib/ai/providers";
import { getCloudVoiceProvider, type CloudVoiceProviderId } from "@/lib/cloudVoiceProviders";

export type CostKind = "coach" | "voice";

interface CostNoticeState {
  open: boolean;
  kind: CostKind;
  provider: string;
  resolve: ((ok: boolean) => void) | null;
  answer: (ok: boolean) => void;
}

export const useCostNoticeStore = create<CostNoticeState>((set, get) => ({
  open: false,
  kind: "coach",
  provider: "",
  resolve: null,
  answer: (ok) => {
    get().resolve?.(ok);
    set({ open: false, resolve: null });
  },
}));

function ask(kind: CostKind, provider: string): Promise<boolean> {
  // Une fenêtre déjà ouverte : la précédente demande est annulée.
  useCostNoticeStore.getState().resolve?.(false);
  return new Promise((resolve) => useCostNoticeStore.setState({ open: true, kind, provider, resolve }));
}

/** Fournisseur du Coach IA facturé à l'usage (clé obligatoire). */
export function coachProviderIsPaid(id: string): boolean {
  return getProvider(id)?.needsKey === true;
}

/** Vrai si on peut continuer : fournisseur gratuit/local, ou joueur prévenu qui accepte. */
export async function confirmCoachCost(providerId: string): Promise<boolean> {
  if (!coachProviderIsPaid(providerId)) return true;
  return ask("coach", getProvider(providerId)?.name ?? providerId);
}

/** Idem pour la voix IA en ligne (le serveur local ne coûte rien). */
export async function confirmVoiceCost(providerId: CloudVoiceProviderId): Promise<boolean> {
  const p = getCloudVoiceProvider(providerId);
  if (p.local) return true;
  return ask("voice", p.name);
}
