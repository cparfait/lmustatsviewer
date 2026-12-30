/** Le Coach IA du pilote est-il gratuit, tel qu'il est réglé ? (guide du Coach IA) */
import { coachBilling } from "@/lib/ai/costEstimate";
import { getProvider } from "@/lib/ai/providers";
import { useAppStore } from "@/stores/app";

/** Nom du fournisseur si RIEN n'est facturé (analyses et voix), sinon `null`. */
export function useFreeCoachProvider(): string | null {
  const id = useAppStore((s) => s.aiProvider);
  const model = useAppStore((s) => s.aiModel);
  const voiceId = useAppStore((s) => s.aiVoiceProvider);
  const voiceModel = useAppStore((s) => s.aiVoiceModel);
  const keys = useAppStore((s) => s.aiProviderKeys);
  const listed = useAppStore((s) => s.aiProviderList);
  const customs = useAppStore((s) => s.aiCustomProviders);
  if (!listed.includes(id) && !customs.some((d) => d.id === id)) return null;
  if (coachBilling(id, model, !!keys[id]) !== "free") return null;
  // Voix réglée à part (fournisseur ou modèle) : elle peut être payante, elle.
  const v = voiceId || id;
  if ((voiceId || voiceModel) && coachBilling(v, voiceModel || (v === id ? model : ""), !!keys[v]) !== "free") return null;
  return getProvider(id)?.name ?? null;
}
