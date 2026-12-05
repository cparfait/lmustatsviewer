/**
 * Fournisseur Ollama (local, hors-ligne) — `http://localhost:<port>`, 11434 par
 * défaut. Le port se règle sur sa carte (`ai_ollama_port`, posé ici par le store).
 *
 * Aucune clé. La liste des modèles (`/api/tags`) = les modèles réellement
 * téléchargés par l'utilisateur (`ollama pull …`) → pas de repli statique
 * pertinent. En Phase 1 on appelle `/api/chat` avec `stream:false` : la réponse
 * est un JSON unique (le NDJSON du streaming sera géré en Phase 3).
 */

import type { AIProvider, ModelInfo } from "../types";

export const OLLAMA_DEFAULT_PORT = 11434;

let port = OLLAMA_DEFAULT_PORT;

const base = () => `http://localhost:${port}`;

/** Port saisi ou enregistré : vide = défaut, `null` s'il n'est pas valide. */
export function parseOllamaPort(raw: string): number | null {
  const s = raw.trim();
  if (!s) return OLLAMA_DEFAULT_PORT;
  if (!/^\d{1,5}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 65535 ? n : null;
}

/** Port utilisé par les prochains appels (appelé par le store). */
export function setOllamaPort(value: number): void {
  port = value;
}

/**
 * Fenêtre de contexte demandée à Ollama (jetons). Sans elle, Ollama garde sa
 * valeur par défaut (souvent 4 096) : une analyse complète (prompt système +
 * tours + télémétrie + communauté) la dépasse et Ollama coupe le **début**, donc
 * les instructions du coach. Même valeur pour tous les appels : un changement de
 * fenêtre forcerait Ollama à recharger le modèle.
 */
export const OLLAMA_NUM_CTX = 16384;

/** Budget de réponse jusqu'auquel la « réflexion » du modèle est coupée (cf. `buildBody`). */
export const OLLAMA_NO_THINK_MAX = 1500;

interface OllamaChatResponse {
  message?: { content?: string };
  done?: boolean;
  done_reason?: string;
  error?: string;
}
interface OllamaTag {
  name?: string;
  model?: string;
}
interface OllamaTagsResponse {
  models?: OllamaTag[];
}

export const ollamaProvider: AIProvider = {
  id: "ollama",
  name: "Ollama (local)",
  needsKey: false,

  chatUrl: () => `${base()}/api/chat`,
  streamChatUrl: () => `${base()}/api/chat`,
  modelsUrl: () => `${base()}/api/tags`,
  buildHeaders: () => [["Content-Type", "application/json"]],

  // Marge « thinking » comme chez Google/OpenAI-compat : vérifié en local,
  // gemma4:12b dépense un budget court en champ `thinking` et renvoie un
  // `content` vide (done_reason: length). Plafond, pas cible.
  buildBody: (messages, model, maxTokens, stream = false, opts) => ({
    model,
    messages, // Ollama accepte le rôle "system" tel quel.
    stream,
    // Réponse courte (radio, ≤ 300 jetons) ou JSON seul : pas de « réflexion ». Vérifié
    // en local (2026-12-03, 2026-12-05) : un modèle qui réfléchit épuisait tout le budget
    // (1 184 puis 1 724 jetons) et renvoyait une réponse vide ; gemma4 / qwen3.5
    // répondent alors direct (audit : 1 s au lieu d'un échec).
    // Étendu aux questions de conversation et à l'analyse rapide (≤ 1 500 jetons) le
    // 2026-12-05 : journal d'Ollama du mainteneur, gemma4:12b, question « qui est le
    // meilleur sur ce combo ? » — 2 524 jetons écrits (tout le budget) en réflexion,
    // réponse vide. Seule l'analyse complète garde la réflexion.
    ...(maxTokens <= OLLAMA_NO_THINK_MAX || opts?.json ? { think: false } : {}),
    ...(opts?.json ? { format: "json" } : {}),
    // JSON (audit) : température basse, des propositions stables d'un essai à l'autre.
    options: { num_predict: maxTokens + 1024, num_ctx: OLLAMA_NUM_CTX, ...(opts?.json ? { temperature: 0.3 } : {}) },
  }),

  // Modèle qui refuse `think: false` (raisonnement obligatoire) : relance sans l'option.
  fallbackBody: (body) => {
    const b = body as Record<string, unknown>;
    if (b.think !== false) return null;
    const { think: _think, ...rest } = b;
    return rest;
  },

  parseResponse: (raw) => {
    const r = raw as OllamaChatResponse;
    return (r.message?.content ?? "").trim();
  },

  parseStreamChunk: (line) => {
    // NDJSON : chaque ligne est un objet complet { message: { content }, done }.
    try {
      const c = JSON.parse(line) as OllamaChatResponse;
      if (c.error) return { kind: "error", message: c.error };
      const text = c.message?.content;
      if (text) return { kind: "text", text };
      // `done_reason: "length"` = budget de sortie épuisé, réponse tronquée.
      if (c.done && c.done_reason && c.done_reason !== "stop") {
        return { kind: "stop", reason: c.done_reason };
      }
      return null;
    } catch {
      return null;
    }
  },

  parseModels: (raw) => {
    const r = raw as OllamaTagsResponse;
    return (r.models ?? [])
      .map<ModelInfo>((m) => ({
        id: m.name ?? m.model ?? "",
        label: m.name ?? m.model ?? "",
      }))
      .filter((m) => m.id.length > 0);
  },

  // Dépend de ce que l'utilisateur a installé localement → pas de repli figé.
  fallbackModels: [],
  docsUrl: "https://ollama.com/library",
};
