/**
 * Fabrique de fournisseurs compatibles OpenAI (`/chat/completions`).
 *
 * OpenAI, DeepSeek et Mistral partagent le même format de requête/réponse et
 * le même endpoint de liste (`/models`) → un seul code paramétré par l'URL de
 * base, le nom et la liste de repli.
 */

import type { AIProvider, FreeTierInfo, ModelInfo } from "../types";

interface OAChatResponse {
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
  /** Erreur renvoyée dans un corps HTTP 200 (certaines passerelles). */
  error?: { message?: string };
}
interface OAStreamChunk {
  choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
  /** Certaines passerelles renvoient une erreur dans un corps HTTP 200. */
  error?: { message?: string; type?: string };
}
interface OAModel {
  id?: string;
  created?: number;
  [field: string]: unknown;
}
interface OAModelsResponse {
  data?: OAModel[];
}

/**
 * Exclut les modèles non conversationnels (embeddings, audio, image, filtres de
 * sécurité…). Les catalogues des hébergeurs gratuits mélangent tout : OVHcloud
 * liste ses voix (`nvr-tts-*`), ses embeddings (`bge-*`) et Stable Diffusion à
 * côté des modèles de chat.
 */
const NON_CHAT =
  /embedding|whisper|tts|dall|moderation|audio|realtime|image|vision-?embed|rerank|(?:^|\/)bge-|guard|content-safety|stable-diffusion|sdxl/i;

/**
 * Marge pour les tokens de raisonnement (cf. commentaire de `buildBody`). Restée basse par
 * défaut : les offres gratuites décomptent le plafond demandé de leur quota par minute et
 * certains modèles refusent un plafond trop haut. Plus large pour un modèle qui raisonne.
 */
const THINKING_HEADROOM = 1024;
const REASONING_HEADROOM = 4096;
/** Modèles qui raisonnent toujours, chez les fournisseurs payants d'origine. */
const REASONS = /^(?:o\d|gpt-(?:[5-9]|\d\d)|deepseek-reasoner|magistral)/i;

interface OpenAICompatConfig {
  id: string;
  name: string;
  chatEndpoint: string;
  modelsEndpoint: string;
  fallbackModels: ModelInfo[];
  /** Lien vers la doc des modèles du fournisseur. */
  docsUrl: string;
  /** Filtre optionnel des id de modèles (en plus de l'exclusion non-chat). */
  modelFilter?: (id: string) => boolean;
  /**
   * Nom du champ de plafond de sortie. OpenAI a déprécié `max_tokens` : les
   * modèles de raisonnement (o-séries, GPT-5.x) le REJETTENT en 400
   * `unsupported_parameter` — alors que `max_completion_tokens` est accepté par
   * tous les modèles OpenAI actuels. Les autres fournisseurs compatibles
   * (DeepSeek, Mistral, OpenRouter, passerelles locales) ne connaissent pas
   * forcément le nouveau nom → `max_tokens` reste le défaut.
   */
  maxTokensField?: "max_tokens" | "max_completion_tokens";
  /**
   * Règle le raisonnement via `reasoning: { effort }` — paramètre propre à OpenRouter :
   *  - appels courts (test, question vocale, aiguillage, banque de phrases) : `none` ;
   *  - analyses (streaming) : `low` et une marge plus large. Laissé libre, le modèle
   *    pouvait réfléchir jusqu'au plafond : 8 modèles sur 18 rendaient une analyse
   *    complète vide, et facturée (mesuré le 2026-12-30).
   * Valeur refusée en 400 → `fallbackBody` renvoie la variante suivante.
   */
  quickNoReasoning?: boolean;
  /**
   * Champs qui coupent la réflexion, chez un fournisseur sans l'option `reasoning` (NVIDIA) :
   * envoyés sur les appels courts et à la relance d'une réponse vide. Les analyses ont en
   * plus la marge large. Champs refusés en 400 → `fallbackBody` les enlève.
   */
  thinkingOff?: Record<string, unknown>;
  /** Sortie maximale acceptée par le modèle : un plafond plus haut serait refusé (Cohere). */
  maxOutput?: (model: string) => number;
  /**
   * Le décompte des tokens n'arrive en streaming que sur demande (OpenAI, DeepSeek). Les autres
   * l'envoient d'eux-mêmes, ou l'estimation s'en charge (`usage.ts`).
   */
  streamUsage?: boolean;
  /** Taille maximale d'une demande, en caractères (cf. `AIProvider.maxInputChars`). */
  maxInputChars?: number;
  /**
   * Clé facultative : le fournisseur répond sans clé (offre gratuite anonyme) ;
   * `Authorization` n'est envoyé que si l'utilisateur en a saisi une.
   */
  keyOptional?: boolean;
  /** Offre gratuite permanente (étiquette « Gratuit » + précisions). */
  freeTier?: FreeTierInfo;
  /** Page de création de la clé API. */
  keyUrl?: string;
  /** Modèle arrêté par l'éditeur (cf. `AIProvider.isRetiredModel`). */
  isRetiredModel?: (id: string) => boolean;
  /**
   * Filtre sur la fiche BRUTE de `/models` (champs propres au fournisseur :
   * palier gratuit, type de modèle…), appliqué avant l'exclusion non-chat.
   */
  rawModelFilter?: (m: Record<string, unknown>) => boolean;
}

export function makeOpenAICompatProvider(cfg: OpenAICompatConfig): AIProvider {
  return {
    id: cfg.id,
    name: cfg.name,
    needsKey: !cfg.keyOptional,
    ...(cfg.freeTier ? { freeTier: cfg.freeTier } : {}),
    ...(cfg.keyUrl ? { keyUrl: cfg.keyUrl } : {}),
    ...(cfg.maxInputChars ? { maxInputChars: cfg.maxInputChars } : {}),
    ...(cfg.isRetiredModel ? { isRetiredModel: cfg.isRetiredModel } : {}),

    chatUrl: () => cfg.chatEndpoint,
    streamChatUrl: () => cfg.chatEndpoint,
    modelsUrl: () => cfg.modelsEndpoint,
    buildHeaders: (apiKey) =>
      cfg.keyOptional && !apiKey
        ? [["Content-Type", "application/json"]]
        : [
            ["Content-Type", "application/json"],
            ["Authorization", `Bearer ${apiKey}`],
          ],

    // Même marge que chez Google : les modèles de raisonnement (o-séries,
    // GPT-5.x, deepseek-reasoner, gemma "thinking" local…) décomptent leurs
    // tokens de réflexion du plafond de sortie. Vérifié en local : gemma4:12b
    // via Ollama dépense tout un budget de 16 tokens en `reasoning` et renvoie
    // un `content` VIDE (finish_reason: length). Plafond, pas cible : la
    // longueur de la réponse reste dictée par le prompt.
    buildBody: (messages, model, maxTokens, stream = false) => ({
      model,
      messages, // rôles system/user/assistant acceptés tels quels
      [cfg.maxTokensField ?? "max_tokens"]:
        Math.min(
          maxTokens +
            (REASONS.test(model) || ((cfg.quickNoReasoning || cfg.thinkingOff) && stream) ? REASONING_HEADROOM : THINKING_HEADROOM),
          cfg.maxOutput?.(model) ?? Infinity,
        ),
      stream,
      ...(cfg.quickNoReasoning ? { reasoning: { effort: stream ? "low" : "none" } } : {}),
      ...(stream ? {} : cfg.thinkingOff),
      ...(stream && cfg.streamUsage ? { stream_options: { include_usage: true } } : {}),
    }),

    fallbackBody: (body) => {
      if (cfg.thinkingOff && body && typeof body === "object") {
        const off = Object.keys(cfg.thinkingOff);
        if (!off.some((k) => k in body)) return null;
        return Object.fromEntries(Object.entries(body).filter(([k]) => !off.includes(k)));
      }
      if (!cfg.quickNoReasoning || !body || typeof body !== "object" || !("reasoning" in body)) {
        return null;
      }
      const b = body as Record<string, unknown>;
      // Raisonnement obligatoire (« Reasoning is mandatory ») : `none` refusé → on
      // demande un raisonnement court plutôt que de le laisser libre (sinon un
      // modèle de ce type épuise le plafond en réflexion et ne répond rien) ;
      // `low` refusé à son tour → requête sans l'option.
      if ((b.reasoning as { effort?: string } | undefined)?.effort === "none") {
        return { ...b, reasoning: { effort: "low" } };
      }
      const { reasoning: _dropped, ...rest } = b;
      return rest;
    },

    // Tout le budget est parti en réflexion : la même requête, sans réflexion.
    noReasoningBody: (body) => {
      const b = body as Record<string, unknown> | null;
      if (cfg.thinkingOff && b && typeof b === "object") {
        return Object.keys(cfg.thinkingOff).some((k) => k in b) ? null : { ...b, ...cfg.thinkingOff };
      }
      if (!cfg.quickNoReasoning || !b || typeof b !== "object") return null;
      if ((b.reasoning as { effort?: string } | undefined)?.effort === "none") return null;
      return { ...b, reasoning: { effort: "none" } };
    },

    parseResponse: (raw) => {
      const r = raw as OAChatResponse;
      return (r.choices?.[0]?.message?.content ?? "").trim();
    },

    parseStop: (raw) => {
      const r = raw as OAChatResponse;
      if (r.error) return { kind: "error", message: r.error.message ?? "erreur du fournisseur" };
      const c = r.choices?.[0];
      if (c?.message?.refusal) return { kind: "stop", reason: "refusal" };
      return c?.finish_reason && c.finish_reason !== "stop" ? { kind: "stop", reason: c.finish_reason } : null;
    },

    parseStreamChunk: (line) => {
      if (!line.startsWith("data:")) return null;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") return null;
      try {
        const c = JSON.parse(payload) as OAStreamChunk;
        // Plusieurs passerelles (OpenRouter, DeepSeek…) renvoient un objet
        // d'erreur DANS un corps HTTP 200 : sans ce test, le flux se terminait
        // sur une réponse vide et sans aucune explication.
        if (c.error) {
          return { kind: "error", message: c.error.message ?? "erreur du fournisseur" };
        }
        const choice = c.choices?.[0];
        const text = choice?.delta?.content;
        // Fin anticipée : plafond de sortie atteint, ou filtrage du fournisseur.
        const finish = choice?.finish_reason;
        if (text) return { kind: "text", text, ...(finish && finish !== "stop" ? { stop: finish } : {}) };
        if (finish && finish !== "stop") return { kind: "stop", reason: finish };
        return null;
      } catch {
        return null;
      }
    },

    parseModels: (raw) => {
      const r = raw as OAModelsResponse;
      return (r.data ?? [])
        .filter((m) => (cfg.rawModelFilter ? cfg.rawModelFilter(m) : true))
        .map((m) => m.id ?? "")
        .filter((id) => id.length > 0 && !NON_CHAT.test(id))
        .filter((id) => (cfg.modelFilter ? cfg.modelFilter(id) : true))
        .map<ModelInfo>((id) => {
          const created = (r.data ?? []).find((m) => m.id === id)?.created;
          return { id, label: id, createdAt: created };
        });
    },

    fallbackModels: cfg.fallbackModels,
    docsUrl: cfg.docsUrl,
  } satisfies AIProvider;
}

export const openaiProvider = makeOpenAICompatProvider({
  id: "openai",
  name: "OpenAI (GPT)",
  chatEndpoint: "https://api.openai.com/v1/chat/completions",
  modelsEndpoint: "https://api.openai.com/v1/models",
  // Garde uniquement les familles conversationnelles connues (la liste réelle
  // vient de l'API ; ceci n'est que le repli hors-ligne).
  modelFilter: (id) => /^(gpt-|o\d|chatgpt)/i.test(id),
  fallbackModels: [
    // Le premier est posé d'office : 21/21 à la radio, le moins cher (étude du 2026-12-30).
    { id: "gpt-6-luna", label: "GPT-6 Luna" },
    { id: "gpt-6.1-terra", label: "GPT-6.1 Terra" },
    { id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
  ],
  // Arrêté le 2026-12-11 (page « deprecations » d'OpenAI).
  isRetiredModel: (id) => /^gpt-5-mini(-2025-08-07)?$/i.test(id.trim()),
  docsUrl: "https://platform.openai.com/docs/models",
  maxTokensField: "max_completion_tokens",
  streamUsage: true,
});

export const deepseekProvider = makeOpenAICompatProvider({
  id: "deepseek",
  name: "DeepSeek",
  chatEndpoint: "https://api.deepseek.com/chat/completions",
  modelsEndpoint: "https://api.deepseek.com/models",
  streamUsage: true,
  fallbackModels: [
    { id: "deepseek-flash", label: "DeepSeek V4.1 Flash" },
    { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro" },
  ],
  // Arrêt annoncé pour le 2026-07-24 (journal de l'API DeepSeek).
  isRetiredModel: (id) => /^deepseek-(chat|reasoner)$/i.test(id.trim()),
  // Ces modèles réfléchissent par défaut, `deepseek-chat` non : coupé sur les appels courts.
  thinkingOff: { thinking: { type: "disabled" } },
  docsUrl: "https://api-docs.deepseek.com/quick_start/pricing",
});

// Mode gratuit par défaut sur les nouveaux comptes (crédits mensuels), sans
// carte ; les requêtes gratuites peuvent entraîner les modèles (désactivable
// dans la console Mistral).
export const mistralProvider = makeOpenAICompatProvider({
  id: "mistral",
  name: "Mistral",
  keyUrl: "https://console.mistral.ai/api-keys",
  chatEndpoint: "https://api.mistral.ai/v1/chat/completions",
  modelsEndpoint: "https://api.mistral.ai/v1/models",
  fallbackModels: [
    // Le premier est posé d'office : 21/21 à la radio (étude du 2026-12-30). Medium 3.5 s'arrête
    // le 2027-04-30, Large 4 le remplace.
    { id: "mistral-5-flash", label: "Mistral 5 Flash" },
    { id: "mistral-5-nano", label: "Mistral 5 Nano" },
    { id: "mistral-large-4-0", label: "Mistral Large 4" },
  ],
  docsUrl: "https://docs.mistral.ai/getting-started/models/models_overview/",
});

// OpenRouter : passerelle vers des centaines de modèles (dont des gratuits,
// suffixés « :free »). API compatible OpenAI. Les ids sont préfixés du vendeur
// (`anthropic/claude-…`, `deepseek/…`) — à recopier depuis openrouter.ai/models.
// Raisonnement coupé sur les appels courts : certains hébergeurs de Qwen 3.5
// écrivent la réflexion DANS le texte, sans balise ouvrante ; le budget court
// s'épuisait avant le `</think>` final et le pilote lisait le brouillon anglais.
export const openrouterProvider = makeOpenAICompatProvider({
  quickNoReasoning: true,
  id: "openrouter",
  name: "OpenRouter",
  chatEndpoint: "https://openrouter.ai/api/v1/chat/completions",
  modelsEndpoint: "https://openrouter.ai/api/v1/models",
  // `openrouter/free` : routeur qui choisit lui-même un modèle gratuit disponible.
  // Offre mixte : seuls les modèles « :free » sont gratuits.
  freeTier: {
    limits: [{ n: 20, of: "req", per: "min" }, { n: 50, of: "req", per: "day" }],
    limitsNote: "freeModels",
    quota: { calls: 50, per: "day" },
    mayLog: true,
    partial: true,
    fallbackModel: "openrouter/free",
    isFreeModel: (id) => id.endsWith(":free") || id === "openrouter/free",
  },
  keyUrl: "https://openrouter.ai/keys",
  fallbackModels: [
    { id: "openrouter/free", label: "openrouter/free (routeur gratuit)" },
    { id: "nvidia/nemotron-3-ultra-550b-a55b:free", label: "Nemotron 3 Ultra 550B (gratuit)" },
    { id: "google/gemma-4-31b-it:free", label: "Gemma 4 31B (gratuit)" },
  ],
  docsUrl: "https://openrouter.ai/models",
});
