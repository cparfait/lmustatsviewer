/**
 * Avertissement « coûts de tokens » : avant d'activer ou de choisir un service en ligne payant
 * (Coach IA avec clé, voix IA en ligne hors serveur local), une fenêtre rappelle que chaque
 * demande est facturée par le fournisseur sur le compte du joueur. Répondre « Annuler » laisse
 * le réglage tel quel. Les services locaux ou gratuits (Ollama, LM Studio, fournisseurs sans
 * clé, voix locale) ne déclenchent rien.
 */
import { create } from "zustand";
import { getProvider } from "@/lib/ai/providers";
import { useAppStore } from "@/stores/app";
import { getCloudVoiceProvider, type CloudVoiceProviderId } from "@/lib/cloudVoiceProviders";

export type CostKind = "coach" | "voice";

interface CostNoticeState {
  open: boolean;
  kind: CostKind;
  provider: string;
  providerId: string;
  resolve: ((ok: boolean) => void) | null;
  answer: (ok: boolean) => void;
}

export const useCostNoticeStore = create<CostNoticeState>((set, get) => ({
  open: false,
  kind: "coach",
  provider: "",
  providerId: "",
  resolve: null,
  answer: (ok) => {
    get().resolve?.(ok);
    set({ open: false, resolve: null });
  },
}));

function ask(kind: CostKind, provider: string, providerId: string): Promise<boolean> {
  // Une fenêtre déjà ouverte : la précédente demande est annulée.
  useCostNoticeStore.getState().resolve?.(false);
  return new Promise((resolve) => useCostNoticeStore.setState({ open: true, kind, provider, providerId, resolve }));
}

/** Fournisseur du Coach IA facturé à l'usage : clé obligatoire, et pas une offre entièrement gratuite (Groq…). */
export function coachProviderIsPaid(id: string): boolean {
  const p = getProvider(id);
  return p?.needsKey === true && !(p.freeTier && !p.freeTier.partial);
}

/** Vrai si on peut continuer : fournisseur gratuit/local, ou joueur prévenu qui accepte. */
export async function confirmCoachCost(providerId: string): Promise<boolean> {
  // Fournisseur pas encore ajouté (valeur par défaut « google » sans clé) : rien ne sera
  // facturé tant qu'il n'est pas dans la liste, pas d'avertissement (retour de Cris).
  const st = useAppStore.getState();
  const configured = st.aiProviderList.includes(providerId) || st.aiCustomProviders.some((d) => d.id === providerId);
  if (!configured || !coachProviderIsPaid(providerId)) return true;
  return ask("coach", getProvider(providerId)?.name ?? providerId, providerId);
}

/** Idem pour la voix IA en ligne (le serveur local ne coûte rien). */
export async function confirmVoiceCost(providerId: CloudVoiceProviderId): Promise<boolean> {
  const p = getCloudVoiceProvider(providerId);
  if (p.local) return true;
  return ask("voice", p.name, providerId);
}
