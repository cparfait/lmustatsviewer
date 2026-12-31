/**
 * Fournisseur Google (Gemini) — API `generateContent`.
 *
 * Particularités vs OpenAI :
 *  - le modèle ET la clé sont dans l'URL (pas dans le corps / les en-têtes) ;
 *  - le prompt système est un champ dédié `systemInstruction` ;
 *  - le rôle "assistant" s'appelle "model" ;
 *  - la liste des modèles expose `supportedGenerationMethods` → on filtre sur
 *    ceux qui supportent réellement `generateContent`.
 */

import type { AIProvider, ModelInfo } from "../types";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

interface GeminiPart {
  text?: string;
  /** Partie « raisonnement » d'un modèle thinking : jamais affichée. */
  thought?: boolean;
}

/** Texte de réponse seul : les parties de raisonnement (`thought`) sont écartées. */
function answerText(parts: GeminiPart[]): string {
  return parts
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("");
}
interface GeminiContent {
  role?: string;
  parts?: GeminiPart[];
}
interface GeminiResponse {
  candidates?: { content?: GeminiContent; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}
interface GeminiModel {
  name?: string;
  displayName?: string;
  inputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}
interface GeminiModelsResponse {
  models?: GeminiModel[];
}

/**
 * Rang d'un modèle dans le sélecteur — le premier de la liste sert de modèle
 * par défaut. L'API liste pêle-mêle les Gemini, leurs variantes spécialisées
 * (image, voix, temps réel…) et les Gemma hébergés : sans tri, un Gemma se
 * retrouvait proposé d'office à la saisie de la clé.
 *   0 Gemini Flash stable · 1 Flash-Lite stable · 2 autres Gemini stables ·
 *   3 préversions · 4 variantes spécialisées · 5 le reste (Gemma…).
 */
export function modelRank(id: string): number {
  const s = id.toLowerCase();
  if (!s.startsWith("gemini-")) return 5;
  if (/(image|tts|audio|live|embedding|robotics|computer-use)/.test(s)) return 4;
  if (/(preview|exp)/.test(s)) return 3;
  if (s.includes("flash-lite")) return 1;
  if (s.includes("flash")) return 0;
  return 2;
}

/** Numéro de version d'un id (`gemini-3.7-flash` → 3.7), 0 pour un alias. */
function modelVersion(id: string): number {
  const m = /^gemini-(\d+(?:\.\d+)?)/i.exec(id);
  return m ? Number(m[1]) : 0;
}

/** Modèle léger : repli hors-ligne et secours quand un Flash est saturé. */
const FLASH_LITE = "gemini-3.5-flash-lite";

export const googleProvider: AIProvider = {
  id: "google",
  name: "Google (Gemini)",
  needsKey: true,
  // Offre gratuite d'AI Studio (modèles Flash / Flash-Lite). Dans l'UE, les
  // requêtes de l'offre gratuite ne servent pas à améliorer les produits Google.
  // Offre mixte : gratuite sur une clé sans facturation, payante sinon → jamais
  // prise par la bascule automatique (pas de modèle sûrement gratuit).
  // Google ne publie plus ses limites par modèle (à lire dans AI Studio).
  freeTier: { limits: [], partial: true },
  keyUrl: "https://aistudio.google.com/app/apikey",

  // La clé passe par l'en-tête `x-goog-api-key` et NON par l'URL. En paramètre
  // d'URL, elle se retrouvait recopiée dans les messages d'erreur réseau
  // (reqwest y joint l'URL complète) : la moindre capture d'écran envoyée pour
  // signaler un bug exposait la clé.
  chatUrl: (model) =>
    `${BASE}/models/${encodeURIComponent(model)}:generateContent`,

  streamChatUrl: (model) =>
    `${BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,

  modelsUrl: () => `${BASE}/models`,

  buildHeaders: (apiKey) => [
    ["Content-Type", "application/json"],
    ...(apiKey ? ([["x-goog-api-key", apiKey]] as [string, string][]) : []),
  ],

  buildBody: (messages, _model, maxTokens) => {
    // Chez Gemini, les tokens de raisonnement sont décomptés de
    // `maxOutputTokens`. Avec nos petits budgets (160 pour le vocal, 400 pour
    // l'analyse rapide), un modèle « thinking » (toute la génération 3) peut
    // tout consommer et renvoyer une réponse VIDE. On ajoute donc une marge :
    // c'est un plafond, pas une cible — la longueur reste dictée par le prompt.
    const THINKING_HEADROOM = 4096;
    const systemText = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const contents = messages
      // Un tour vide (réponse arrêtée avant le premier mot) ferait refuser toute la demande.
      .filter((m) => m.role !== "system" && m.content.trim())
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
    return {
      ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
      contents,
      generationConfig: { maxOutputTokens: maxTokens + THINKING_HEADROOM },
    };
  },

  parseResponse: (raw) => {
    const r = raw as GeminiResponse;
    return answerText(r.candidates?.[0]?.content?.parts ?? []).trim();
  },

  parseStop: (raw) => {
    const r = raw as GeminiResponse;
    const blocked = r.promptFeedback?.blockReason;
    if (blocked) return { kind: "stop", reason: `invite bloquée (${blocked})` };
    const finish = r.candidates?.[0]?.finishReason;
    return finish && finish !== "STOP" ? { kind: "stop", reason: finish } : null;
  },

  parseStreamChunk: (line) => {
    if (!line.startsWith("data:")) return null;
    try {
      const r = JSON.parse(line.slice(5).trim()) as GeminiResponse;
      // Requête refusée d'emblée (filtre de sécurité sur l'invite).
      const blocked = r.promptFeedback?.blockReason;
      if (blocked) return { kind: "error", message: `invite bloquée (${blocked})` };
      const cand = r.candidates?.[0];
      const parts = cand?.content?.parts ?? [];
      const text = answerText(parts);
      // Fin anticipée : plafond de sortie atteint ou réponse filtrée.
      const finish = cand?.finishReason;
      const cut = finish && finish !== "STOP" ? finish : undefined;
      if (text) return { kind: "text", text, ...(cut ? { stop: cut } : {}) };
      if (finish && cut) return { kind: "stop", reason: finish };
      return null;
    } catch {
      return null;
    }
  },

  parseModels: (raw) => {
    const r = raw as GeminiModelsResponse;
    const models = r.models ?? [];
    return models
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map<ModelInfo>((m) => ({
        id: (m.name ?? "").replace(/^models\//, ""),
        label: m.displayName || (m.name ?? "").replace(/^models\//, ""),
        contextTokens: m.inputTokenLimit,
      }))
      .filter((m) => m.id.length > 0)
      .map((m, i) => ({ m, i, rank: modelRank(m.id), version: modelVersion(m.id) }))
      .sort((a, b) => a.rank - b.rank || b.version - a.version || a.i - b.i)
      .map((x) => x.m);
  },

  // Repli best-effort si la clé n'est pas encore saisie. À garder à jour :
  // Google retire vite les générations précédentes (les `gemini-2.5-*` renvoient
  // un 404 « no longer available to new users » pour les clés créées après
  // juillet 2026). La liste réelle vient de `/models` dès que la clé est saisie.
  fallbackModels: [
    { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
    // Successeur conseillé par Google pour les Flash 3.6 et 3.8 (2026-12-18).
    { id: "gemini-helium", label: "Gemini Helium" },
    { id: FLASH_LITE, label: "Gemini 3.5 Flash Lite" },
  ],
  // Gemini 3.8 Flash saturé (503 ou plus de 2 min) sur deux clés le 2026-12-30, alors que
  // Flash-Lite répondait en 7 s. Moins cher que Flash : aucune surprise sur une clé payante.
  busyModel: (model) => (/^(models\/)?gemini-(?:[\d.]+-)?flash(?:-latest)?$/i.test(model.trim()) ? FLASH_LITE : null),
  docsUrl: "https://ai.google.dev/gemini-api/docs/models",

  // Générations 1.x et 2.x : arrêtées ou en cours de retrait (les 2.5 renvoient
  // déjà 404 pour les clés récentes, arrêt annoncé au 16/10/2026).
  isRetiredModel: (id) => /^(models\/)?gemini-[012](\D|$)/i.test(id.trim()),
};
