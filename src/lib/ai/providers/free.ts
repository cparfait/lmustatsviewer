/**
 * Fournisseurs à offre gratuite permanente (sans carte bancaire), tous
 * compatibles OpenAI (`/chat/completions` + `/models`).
 *
 * Sélection faite d'après la liste publique « awesome-free-llm-apis »
 * (github.com/mnfst/awesome-free-llm-apis, revue le 2026-12-30, D-125). Écartés :
 * Cloudflare Workers AI (l'URL contient l'identifiant de compte → à ajouter en
 * fournisseur personnalisé), ModelScope et SiliconFlow (vérification d'identité
 * réservée aux pièces chinoises), Aion Labs (carte bancaire, 20 000 tokens/jour),
 * AxForge (carte bancaire demandée), Gonka Broker (SMS), Runcrate et Vaaya (compte
 * GitHub ancien exigé), CLōD et Inpherio (8 000 et 4 000 tokens au plus par demande :
 * une analyse n'y tient pas). Ollama Cloud, Hugging Face et Mistral n'ont plus
 * d'accès API gratuit : ils restent proposés, avec les fournisseurs classiques.
 *
 * Un seul répond **sans compte ni clé** : Kilo Gateway (irrégulier, essais du
 * 2026-12-30). OVHcloud et LLM7 ont été retirés le même jour (D-126) : cf.
 * `DROPPED_FREE_PROVIDERS` ; Z.ai n'est plus proposé comme gratuit (D-128). Les listes de repli ne servent que
 * hors-ligne : la vraie liste vient de `/models`.
 */

import i18next from "i18next";
import type { FreeTierInfo } from "../types";
import { makeOpenAICompatProvider } from "./openai-compat";

/** Limites à afficher : celles du fournisseur, ou « limites non publiées » s'il n'en donne pas. */
export function freeLimitsText(ft: FreeTierInfo, t: (key: string, vars?: Record<string, string>) => string, lang = i18next.language || "en"): string {
  if (!ft.limits.length) return t("config.aiFreeLimitsUnpublished");
  const list = ft.limits.map((l) =>
    l === "oneAtATime" ? t("config.aiLimit.oneAtATime") : t(`config.aiLimit.${l.of}_${l.per}`, { n: new Intl.NumberFormat(lang).format(l.n) }),
  );
  return list.join(" · ") + (ft.limitsNote ? ` (${t(`config.aiLimit.${ft.limitsNote}`)})` : "");
}

/**
 * Choix gratuit conseillé (D-128) : seul à réussir tout l'essai avec clé du 2026-12-30
 * (radio 0,3 s, analyse complète 3 s). Toujours en tête, y compris de la bascule.
 */
export const groqProvider = makeOpenAICompatProvider({
  id: "groq",
  name: "Groq",
  chatEndpoint: "https://api.groq.com/openai/v1/chat/completions",
  modelsEndpoint: "https://api.groq.com/openai/v1/models",
  // Abaissé à la mi-décembre 2026 (30 req/min et 1 000 req/jour avant).
  freeTier: { limits: [{ n: 10, of: "req", per: "min" }, { n: 100, of: "req", per: "day" }, { n: 8000, of: "tokens", per: "min" }], limitsNote: "perModel", recommended: true, perModelQuota: true, quota: { calls: 100, per: "day" } },
  // 7 000 tokens en entrée par minute (refus réel du 2026-12-30). Une demande de 19 219
  // caractères en fait 6 674 ; marge gardée pour un texte plus dense en chiffres.
  maxInputChars: 17_000,
  keyUrl: "https://console.groq.com/keys",
  fallbackModels: [
    { id: "openai/gpt-oss-120b", label: "gpt-oss-120b" },
    { id: "openai/gpt-oss-20b", label: "gpt-oss-20b" },
    { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B" },
  ],
  docsUrl: "https://console.groq.com/docs/models",
});

/** Gratuit avec le programme développeur NVIDIA ; limites propres à chaque modèle, non publiées. */
export const nvidiaProvider = makeOpenAICompatProvider({
  id: "nvidia",
  name: "NVIDIA NIM",
  chatEndpoint: "https://integrate.api.nvidia.com/v1/chat/completions",
  modelsEndpoint: "https://integrate.api.nvidia.com/v1/models",
  freeTier: { limits: [], mayLog: true },
  // Nemotron réfléchit par défaut : 400 tokens d'analyse rapide + la marge courte y
  // passaient en entier, réponse vide (essai avec clé du 2026-12-30).
  thinkingOff: { chat_template_kwargs: { enable_thinking: false } },
  keyUrl: "https://build.nvidia.com/settings/api-keys",
  fallbackModels: [
    { id: "nvidia/nemotron-3-ultra-550b-a55b", label: "Nemotron 3 Ultra 550B" },
    { id: "nvidia/nemotron-3.5-lightning-30b-a3b", label: "Nemotron 3.5 Lightning 30B" },
  ],
  docsUrl: "https://build.nvidia.com/models",
});

/**
 * Routeur vers des milliers de modèles ouverts. Plus de crédit offert aux comptes
 * gratuits (« Monthly Credits: None ») : classé avec les classiques.
 */
export const huggingfaceProvider = makeOpenAICompatProvider({
  id: "huggingface",
  name: "Hugging Face",
  chatEndpoint: "https://router.huggingface.co/v1/chat/completions",
  modelsEndpoint: "https://router.huggingface.co/v1/models",
  keyUrl: "https://huggingface.co/settings/tokens",
  fallbackModels: [
    { id: "meta-llama/Llama-3.1-8B-Instruct", label: "Llama 3.1 8B" },
  ],
  docsUrl: "https://huggingface.co/inference/models",
});

/** Seuls modèles gratuits de Z.ai. Les autres « Flash » (GLM-5.3-Flash, FlashX) sont facturés. */
const ZAI_FREE_MODELS = new Set(["glm-4.7-flash", "glm-4.5-flash", "glm-4.6v-flash"]);

/**
 * Plus proposé comme gratuit (D-128) : ses modèles gratuits étaient saturés à chaque
 * essai du 2026-12-30 (429 « overloaded »). Reste dans la liste classique, pour ses
 * modèles payants. Un pilote déjà sur un modèle gratuit garde la bascule vers les autres.
 */
export const zaiProvider = makeOpenAICompatProvider({
  id: "zai",
  name: "Z.ai (GLM)",
  chatEndpoint: "https://api.z.ai/api/paas/v4/chat/completions",
  modelsEndpoint: "https://api.z.ai/api/paas/v4/models",
  freeTier: {
    limits: ["oneAtATime"],
    partial: true,
    dropped: true,
    isFreeModel: (id) => ZAI_FREE_MODELS.has(id.trim().toLowerCase()),
  },
  keyUrl: "https://z.ai/manage-apikey/apikey-list",
  fallbackModels: [
    { id: "glm-4.7-flash", label: "GLM-4.7-Flash" },
    { id: "glm-4.6v-flash", label: "GLM-4.6V-Flash" },
  ],
  docsUrl: "https://docs.z.ai/guides/overview/pricing",
});

/** Sortie maximale par modèle (docs.cohere.com/docs/models, 2026-12-30) : au-delà, refus 400. */
function cohereMaxOutput(model: string): number {
  if (/^command-a-plus/i.test(model)) return 64_000;
  if (/^command-a-reasoning/i.test(model)) return 32_000;
  return /^command-a/i.test(model) ? 8192 : 4096;
}

/** Clé d'essai gratuite, usage non commercial (point d'accès compatible OpenAI). */
export const cohereProvider = makeOpenAICompatProvider({
  id: "cohere",
  name: "Cohere",
  chatEndpoint: "https://api.cohere.ai/compatibility/v1/chat/completions",
  modelsEndpoint: "https://api.cohere.ai/compatibility/v1/models",
  freeTier: { limits: [{ n: 20, of: "req", per: "min" }, { n: 1000, of: "req", per: "month" }], nonCommercial: true, quota: { calls: 1000, per: "month" } },
  maxOutput: cohereMaxOutput,
  keyUrl: "https://dashboard.cohere.com/api-keys",
  fallbackModels: [
    { id: "command-a-03-2025", label: "Command A" },
    // Command A+ retiré : réponse vide à l'analyse rapide (essai du 2026-12-30).
    { id: "command-r7b-12-2024", label: "Command R7B" },
  ],
  docsUrl: "https://docs.cohere.com/docs/models",
});

/**
 * Grands modèles ouverts hébergés par Ollama (distinct d'Ollama en local).
 * Plus d'offre gratuite depuis fin octobre 2026 : classé avec les classiques.
 */
export const ollamaCloudProvider = makeOpenAICompatProvider({
  id: "ollama-cloud",
  name: "Ollama Cloud",
  chatEndpoint: "https://ollama.com/v1/chat/completions",
  modelsEndpoint: "https://ollama.com/v1/models",
  keyUrl: "https://ollama.com/settings/keys",
  fallbackModels: [
    { id: "gpt-oss:120b", label: "gpt-oss 120B" },
    { id: "deepseek-v4-flash", label: "DeepSeek V4 Flash" },
    { id: "qwen3.5:397b", label: "Qwen 3.5 397B" },
  ],
  docsUrl: "https://ollama.com/search?c=cloud",
});

/**
 * Retiré de l'ajout (D-126) : sans clé, une demande est refusée au-delà de 1 000
 * caractères (« Prompt too long », 2026-12-30). Avec une clé, facturé au token.
 */
export const ovhcloudProvider = makeOpenAICompatProvider({
  id: "ovhcloud",
  name: "OVHcloud AI Endpoints",
  chatEndpoint: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions",
  modelsEndpoint: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models",
  keyOptional: true,
  // Avec une clé, l'usage est facturé au token : la bascule appelle sans clé.
  freeTier: {
    limits: [{ n: 2, of: "req", per: "min" }],
    limitsNote: "perModelNoKey",
    dropped: true,
    noKey: true,
    eu: true,
    keyBills: true,
    // Mistral Small 3.2 (ancien repli) : fin de vie le 2026-11-04 chez OVHcloud.
    fallbackModel: "Meta-Llama-3_3-70B-Instruct",
  },
  fallbackModels: [
    { id: "Meta-Llama-3_3-70B-Instruct", label: "Llama 3.3 70B" },
    { id: "gpt-oss-120b", label: "gpt-oss-120b" },
    { id: "Qwen3.8-27B", label: "Qwen 3.8 27B" },
    { id: "Qwen3.5-397B-A17B", label: "Qwen 3.5 397B" },
  ],
  docsUrl: "https://www.ovhcloud.com/en/public-cloud/ai-endpoints/catalog/",
});

/**
 * Passerelle sans clé vers un lot de modèles gratuits qui change souvent ;
 * `kilo-auto/free` choisit lui-même un modèle disponible. Seuls les modèles
 * gratuits sont listés (le reste du catalogue est payant).
 */
export const kiloProvider = makeOpenAICompatProvider({
  id: "kilo",
  name: "Kilo Gateway",
  chatEndpoint: "https://api.kilo.ai/api/gateway/chat/completions",
  modelsEndpoint: "https://api.kilo.ai/api/gateway/models",
  keyOptional: true,
  // Passerelle au format OpenRouter : raisonnement coupé sur les appels courts.
  // Certains modèles gratuits le rendent obligatoire (refus de `none`) : le repli
  // passe alors en effort `low`, sinon ils épuisent le plafond sans répondre.
  quickNoReasoning: true,
  freeTier: {
    limits: [{ n: 200, of: "req", per: "hour" }],
    limitsNote: "noKey",
    noKey: true,
    mayLog: true,
    fallbackModel: "kilo-auto/free",
  },
  keyUrl: "https://app.kilo.ai/profile",
  modelFilter: (id) => id.endsWith(":free") || id.endsWith("/free"),
  fallbackModels: [
    { id: "kilo-auto/free", label: "kilo-auto/free (routeur gratuit)" },
    // Nemotron 3 Ultra retiré : refusé par Kilo (404) le 2026-12-30.
    { id: "nvidia/nemotron-3.5-super-vl:free", label: "Nemotron 3.5 Super VL" },
    // Nemotron 3.5 Lightning retiré : aucune réponse en 2 min, deux essais sur deux (D-128).
  ],
  docsUrl: "https://kilo.ai/docs/gateway/models-and-providers",
});

/**
 * Retiré de l'ajout (D-126) : quota gratuit épuisé à chaque essai du 2026-12-30.
 * Passerelle sans clé, sur le palier `turbo` ; les modèles `pro` (payants) sont
 * masqués. Cet accès n'est plus documenté par LLM7 et peut s'arrêter ; une clé
 * (dash.llm7.io) est facturée au token : la bascule appelle donc sans clé.
 */
export const llm7Provider = makeOpenAICompatProvider({
  id: "llm7",
  name: "LLM7.io",
  chatEndpoint: "https://api.llm7.io/v1/chat/completions",
  modelsEndpoint: "https://api.llm7.io/v1/models",
  keyOptional: true,
  freeTier: {
    limits: [],
    dropped: true,
    noKey: true,
    keyBills: true,
    fallbackModel: "gpt-oss:20b",
  },
  rawModelFilter: (m) =>
    (m.tier === undefined || m.tier === "turbo") &&
    (m.model_type === undefined || m.model_type === "chat"),
  fallbackModels: [
    { id: "gpt-oss:20b", label: "gpt-oss 20B" },
  ],
  docsUrl: "https://docs.llm7.io/guides/models-api",
});

/** Projet communautaire d'où vient la sélection (mis en avant dans la page Config). */
export const FREE_LIST_URL = "https://github.com/mnfst/awesome-free-llm-apis";

/**
 * Fournisseurs de la section gratuite, dans l'ordre d'affichage et de bascule :
 * le conseillé d'abord, Kilo (sans clé, irrégulier) en dernier.
 */
export const FREE_PROVIDERS = [
  groqProvider,
  cohereProvider,
  nvidiaProvider,
  kiloProvider,
];

/** Retirés de l'ajout et de la bascule, gardés pour les pilotes qui les avaient déjà (D-126). */
export const DROPPED_FREE_PROVIDERS = [ovhcloudProvider, llm7Provider];

/** Vrai pour un fournisseur de la liste gratuite, retirés compris (section dédiée de la page Config). */
export function isFreeListProvider(id: string): boolean {
  return [...FREE_PROVIDERS, ...DROPPED_FREE_PROVIDERS].some((p) => p.id === id);
}
