/**
 * Coût approximatif du Coach IA par durée de séance, montré à l'activation (guide et
 * avertissement). Chiffres MESURÉS : facture d'OpenRouter du 2026-12-30, avec les prompts de
 * l'app (`docs/analyses/ETUDE-MODELES-COACH-2026-12-30.md`). Un modèle non mesuré n'a pas
 * d'estimation : on ne devine pas un prix.
 */

import { getProvider } from "./providers";

export interface MeasuredModel {
  label: string;
  /** Dollars par million de tokens (entrée, sortie), relevé du même jour. */
  price: readonly [number, number];
  /** Dollars par question à la radio. */
  question: number;
  /** Dollars par remarque spontanée (`aiRemarks`). */
  remark: number;
  /** Dollars par analyse complète. */
  analysis: number;
  /** Dollars par question écrite à la suite d'une analyse. */
  followUp: number;
  /** Heures UTC où l'éditeur double ses prix, du lundi au vendredi. Montants ci-dessus : hors de ces heures. */
  peakUtc?: readonly (readonly [number, number])[];
}

/** Date du relevé des prix. */
export const COST_DATE = "2026-12-30";
/** Séance type de l'estimation : à dire à l'écran, ce sont des hypothèses. */
export const COST_SESSION = { questionsPerHour: 15, remarksPerHour: 8, followUps: 3 } as const;
export const COST_HOURS = [1, 6, 24] as const;

/** Clé : id normalisé (`modelKey`). Seulement les modèles dont l'analyse complète est revenue entière. */
const MEASURED: Record<string, MeasuredModel> = {
  "gpt-6-luna": { label: "GPT-6 Luna", price: [0.1, 0.5], question: 0.0003664, remark: 0.0001747, analysis: 0.00174, followUp: 0.001412 },
  "gemma-4-31b-it": { label: "Gemma 4 31B", price: [0.087, 0.146], question: 0.0003806, remark: 0.0001787, analysis: 0.001223, followUp: 0.001216 },
  "gemma-4-26b-a4b-it": { label: "Gemma 4 26B", price: [0.0455, 0.221], question: 0.0001442, remark: 0.0001075, analysis: 0.001249, followUp: 0.0008118 },
  "mistral-5-flash": { label: "Mistral 5 Flash", price: [0.084, 0.24], question: 0.000375, remark: 0.0002012, analysis: 0.002, followUp: 0.001474 },
  "mistral-5-nano": { label: "Mistral 5 Nano", price: [0.042, 0.12], question: 0.0002025, remark: 0.0001154, analysis: 0.001059, followUp: 0.0007639 },
  "deepseek-v4-1-flash-1214": { label: "DeepSeek V4.1 Flash", price: [0.15, 0.6], question: 0.0004829, remark: 0.000228, analysis: 0.00324, followUp: 0.002245, peakUtc: [[1, 4], [6, 10]] },
  "kimi-k3-2-flash": { label: "Kimi K3.2 Flash", price: [0.3, 1.2], question: 0.001097, remark: 0.0007143, analysis: 0.003919, followUp: 0.003359 },
  "claude-haiku-5-5": { label: "Claude Haiku 5.5", price: [0.1, 0.5], question: 0.0004837, remark: 0.000225, analysis: 0.003571, followUp: 0.002298 },
  "gemini-3-5-flash-lite": { label: "Gemini 3.5 Flash Lite", price: [0.3, 2.5], question: 0.0009527, remark: 0.000416, analysis: 0.004843, followUp: 0.003823 },
  "gpt-6-1-terra": { label: "GPT-6.1 Terra", price: [1, 5], question: 0.003649, remark: 0.001767, analysis: 0.01895, followUp: 0.01481 },
  "claude-sonnet-5-6": { label: "Claude Sonnet 5.6", price: [2, 10], question: 0.01171, remark: 0.004552, analysis: 0.05685, followUp: 0.03941 },
};

/** Prix publiés de modèles jamais mesurés : le coût d'un appel se compte, une séance ne s'estime pas. */
const PRICES: Record<string, readonly [number, number]> = {
  "claude-opus-5-6": [4, 20],
};

export type CostTier = "low" | "mid" | "high";
/** Un exemple par gamme de prix. */
export const COST_TIERS: { tier: CostTier; model: MeasuredModel }[] = [
  { tier: "low", model: MEASURED["gpt-6-luna"] },
  { tier: "mid", model: MEASURED["gemini-3-5-flash-lite"] },
  { tier: "high", model: MEASURED["claude-sonnet-5-6"] },
];

/** « anthropic/claude-sonnet-5.6 », « claude-sonnet-5-6-20261221 » → « claude-sonnet-5-6 ». */
function modelKey(id: string): string {
  return (id.trim().toLowerCase().split("/").pop() ?? "").replace(/[._]/g, "-").replace(/-20\d{2}-?\d{2}-?\d{2}$/, "");
}

/** Noms propres à l'éditeur, absents d'OpenRouter (documentation du 2026-12-30). */
const DIRECT_NAMES: Record<string, Record<string, string>> = {
  deepseek: { "deepseek-flash": "deepseek-v4-1-flash-1214", "deepseek-v4-flash": "deepseek-v4-1-flash-1214" },
  mistral: { "mistral-5-0-flash": "mistral-5-flash", "mistral-5-0-nano": "mistral-5-nano" },
};
/**
 * Prix chez l'éditeur ÷ prix chez OpenRouter, où les mesures ont été faites. Le même rapport en
 * entrée, en sortie et en cache (Mistral : 0,21 / 0,60 $ contre 0,084 / 0,24 $) : le coût
 * mesuré se multiplie tel quel. Absent : même prix des deux côtés.
 */
const DIRECT_FACTOR: Record<string, Record<string, number>> = {
  mistral: { "mistral-5-flash": 2.5, "mistral-5-nano": 2.5 },
};

/**
 * Mesure du modèle choisi, au prix du fournisseur utilisé, ou `undefined` (jamais mesuré, ou
 * variante : « :batch », « -pro »…).
 */
export function measuredModel(id: string, providerId = "openrouter"): MeasuredModel | undefined {
  const key = DIRECT_NAMES[providerId]?.[modelKey(id)] ?? modelKey(id);
  if (!Object.hasOwn(MEASURED, key)) return undefined;
  const m = MEASURED[key];
  const k = DIRECT_FACTOR[providerId]?.[key];
  return k ? { ...m, price: [m.price[0] * k, m.price[1] * k], question: m.question * k, remark: m.remark * k, analysis: m.analysis * k, followUp: m.followUp * k } : m;
}

/** Heures pleines à l'heure du PC : « 02:00 – 05:00, 07:00 – 11:00 ». */
export function peakHoursText(m: MeasuredModel, lang: string, now = new Date()): string {
  const f = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" });
  const at = (h: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h));
  return (m.peakUtc ?? []).map(([a, b]) => `${f.format(at(a))} – ${f.format(at(b))}`).join(", ");
}

/**
 * Dollars d'un appel d'après ses tokens, ou `null` si le prix du modèle n'est pas connu. Heures
 * pleines comprises (prix doublé en semaine). Les remises du cache ne sont pas déduites.
 */
export function tokensCost(id: string, providerId: string, input: number, output: number, now = new Date()): number | null {
  const m = measuredModel(id, providerId);
  if (!m) {
    const p = Object.hasOwn(PRICES, modelKey(id)) ? PRICES[modelKey(id)] : null;
    return p ? (input * p[0] + output * p[1]) / 1e6 : null;
  }
  const h = now.getUTCHours();
  const week = now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
  const peak = week && (m.peakUtc ?? []).some(([a, b]) => h >= a && h < b);
  return ((input * m.price[0] + output * m.price[1]) / 1e6) * (peak ? 2 : 1);
}

/** Dollars pour une séance : les appels en piste, puis une analyse complète et ses questions. */
export function sessionCost(m: MeasuredModel, hours: number, remarks: boolean): number {
  const perHour = COST_SESSION.questionsPerHour * m.question + (remarks ? COST_SESSION.remarksPerHour * m.remark : 0);
  return hours * perHour + m.analysis + COST_SESSION.followUps * m.followUp;
}

/** « 0,05 $ », « < 0,01 $ » : au centime, l'estimation n'est pas plus précise. */
export function formatCost(usd: number, lang: string): string {
  const f = new Intl.NumberFormat(lang, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" });
  return usd < 0.005 ? `< ${f.format(0.01)}` : f.format(usd);
}

/** Serveur du pilote : ce PC ou son réseau (LM Studio, vLLM… en fournisseur personnalisé). */
function isOwnServer(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
    return host === "localhost" || host === "::1" || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.[\d.]+$/.test(host);
  } catch {
    return false;
  }
}

/**
 * Ce que le fournisseur facture avec ce modèle. `unknown` : fournisseur personnalisé en ligne,
 * modèle d'Ollama hébergé en ligne (« …-cloud »), ou offre
 * mixte sans moyen de reconnaître un modèle gratuit (Google).
 */
export function coachBilling(providerId: string, modelId: string, hasKey: boolean): "free" | "paid" | "unknown" {
  const p = getProvider(providerId);
  if (!p) return "unknown";
  if (p.id === "ollama") return /[-:]cloud$/i.test(modelId.trim()) ? "unknown" : "free";
  if (p.custom) return isOwnServer(p.chatUrl(modelId, "")) ? "free" : "unknown";
  const ft = p.freeTier;
  if (ft?.keyBills && hasKey) return "paid";
  if (ft && !ft.partial) return "free";
  if (ft?.partial) return ft.isFreeModel && modelId ? (ft.isFreeModel(modelId) ? "free" : "paid") : "unknown";
  return p.needsKey ? "paid" : "unknown";
}
