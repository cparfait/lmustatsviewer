/**
 * Récupération de la liste des modèles d'un fournisseur, avec cache + repli.
 *
 * Stratégie (cf. SUIVI « AI Coach — Phase 1 ») :
 *   1. appel `ai_list_models` (via Rust) → filtre/normalise par le provider ;
 *   2. succès → on met en cache (`config ai_models_cache_<id>`) + on renvoie ;
 *   3. échec (hors-ligne, 401, Ollama éteint…) → cache, puis repli statique.
 * Exception : pour Ollama, seuls les modèles installés sur le serveur actuel
 * comptent. Une liste vide est valide et une requête en échec renvoie `null`.
 *
 * ⚠️ Les endpoints `/models` ne renvoient PAS les prix : la table de coûts reste
 * maintenue séparément (`cost.ts`, à venir).
 */

import { ai, config } from "../api";
import type { AIProvider, ModelInfo } from "./types";

const cacheKey = (providerId: string) => `ai_models_cache_${providerId}`;

async function readCache(providerId: string): Promise<ModelInfo[] | null> {
  try {
    const raw = await config.get(cacheKey(providerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ModelInfo[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

async function writeCache(providerId: string, models: ModelInfo[]): Promise<void> {
  try {
    await config.set(cacheKey(providerId), JSON.stringify(models));
  } catch {
    // Le cache est best-effort : un échec d'écriture n'est pas bloquant.
  }
}

/** Trie par récence (récent d'abord) quand `createdAt` est disponible. */
function sortByRecency(models: ModelInfo[]): ModelInfo[] {
  return [...models].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

/**
 * Modèle choisi d'office quand le pilote n'en a pas encore : le premier de la liste
 * (le plus récent) qui n'est pas retiré. Offre mixte à modèles gratuits connus
 * (OpenRouter) : un modèle gratuit, car le plus récent y est souvent payant.
 * Offre gratuite : le plus récent parmi ceux que nous connaissons (`fallbackModels`), car
 * ces catalogues mêlent des modèles de code, de traduction ou d'appel d'outils.
 * Fournisseur payant : le premier de nos modèles connus qui est dans la liste. Le plus récent
 * peut être le plus cher (OpenAI, 2026-12-30 : 40 $ / 200 $ par million de tokens).
 */
export function defaultModel(provider: AIProvider, models: ModelInfo[]): string {
  const ft = provider.freeTier;
  if (ft?.partial && !ft.dropped && ft.isFreeModel && ft.fallbackModel) return ft.fallbackModel;
  if (ft && !ft.partial) {
    const known = sortByRecency(models).find((m) => provider.fallbackModels.some((k) => k.id === m.id));
    if (known) return known.id;
  }
  if (!ft) {
    const advised = provider.fallbackModels.find((k) => models.some((m) => m.id === k.id));
    if (advised) return advised.id;
  }
  return (models.find((m) => !provider.isRetiredModel?.(m.id)) ?? models[0])?.id ?? "";
}

/**
 * Liste les modèles utilisables d'un fournisseur. Pour Ollama, `null` signifie
 * que la présence des modèles n'a pas pu être vérifiée.
 */
export async function fetchModels(
  provider: AIProvider,
  apiKey: string,
): Promise<ModelInfo[] | null> {
  const isOllama = provider.id === "ollama";
  if (provider.needsKey && !apiKey) {
    return (await readCache(provider.id)) ?? provider.fallbackModels;
  }
  try {
    const raw = await ai.listModels(provider.modelsUrl(apiKey), provider.buildHeaders(apiKey));
    const models = sortByRecency(provider.parseModels(raw));
    if (isOllama) return models;
    if (models.length > 0) {
      await writeCache(provider.id, models);
      return models;
    }
  } catch (e) {
    console.warn(`[ai] listModels(${provider.id}) a échoué :`, e);
  }
  return isOllama ? null : (await readCache(provider.id)) ?? provider.fallbackModels;
}
