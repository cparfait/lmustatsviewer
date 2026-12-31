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

/**
 * Option « laisser réfléchir le modèle local » (désactivée par défaut, posée par le
 * store). Mesuré le 2026-12-05 (gemma4:12b, question libre, contexte ≈ 5 700 jetons) :
 * la réflexion a pris de 2 600 à plus de 4 000 jetons. Quand elle est permise, on lui
 * laisse `OLLAMA_THINK_HEADROOM` jetons et une fenêtre plus grande
 * (`OLLAMA_NUM_CTX_THINK`), pour que réflexion et données tiennent sans pousser le
 * prompt système hors du contexte. Fenêtre identique pour tous les appels tant que
 * l'option ne change pas : pas de rechargement du modèle d'un appel à l'autre.
 */
let think = false;
export const OLLAMA_THINK_HEADROOM = 6144;
export const OLLAMA_NUM_CTX_THINK = 24576;

/** Réflexion permise pour les prochains appels (appelé par le store). */
export function setOllamaThink(on: boolean): void {
  think = on;
}

/** Fenêtre de contexte des prochains appels, chargement compris (voir `OLLAMA_NUM_CTX`). */
export function ollamaNumCtx(): number {
  return think ? OLLAMA_NUM_CTX_THINK : OLLAMA_NUM_CTX;
}

/**
 * Durée pendant laquelle Ollama garde le modèle en mémoire après un appel. Sans
 * elle, Ollama le retire après 5 min sans question : pendant un relais, le Coach IA
 * repartait à froid (retour joueur, 2026-12-25). Envoyée au chargement **et** à
 * chaque question, sinon la question suivante rabat le délai à 5 min.
 */
export const OLLAMA_KEEP_ALIVE = "2h";

/**
 * Corps du chargement sans génération (`/api/generate` sans prompt). Même fenêtre
 * de contexte que les questions : avec la fenêtre par défaut, Ollama rechargeait le
 * modèle à la première question.
 */
export function ollamaLoadBody(model: string) {
  return { model, keep_alive: OLLAMA_KEEP_ALIVE, options: { num_ctx: ollamaNumCtx() } };
}

/** Corps qui retire tout de suite un modèle de la mémoire (`/api/generate`, `keep_alive: 0`). */
export function ollamaUnloadBody(model: string) {
  return { model, keep_alive: 0 };
}

/**
 * Modèles Ollama du Coach IA (texte, voix), à libérer quand on le coupe ou qu'on en change : sans cela, la
 * mémoire vidéo restait prise jusqu'à la fin de `OLLAMA_KEEP_ALIVE`, pendant le jeu.
 */
export function ollamaModelsUsed(st: { aiProvider: string; aiModel: string; aiVoiceProvider: string; aiVoiceModel: string }): string[] {
  const voice = st.aiVoiceProvider || st.aiProvider;
  const used = [st.aiProvider === "ollama" ? st.aiModel : "", voice === "ollama" ? st.aiVoiceModel : ""];
  return [...new Set(used.filter(Boolean))];
}

/** Modèles actuellement en mémoire (`GET /api/ps`). */
export const ollamaLoadedUrl = () => `${base()}/api/ps`;
/** Chargement d'un modèle sans rien générer (`POST /api/generate` sans prompt). */
export const ollamaLoadUrl = () => `${base()}/api/generate`;

function matchesOllamaModel(id: string, model: string): boolean {
  return id === model || id === `${model}:latest`;
}

/** Modèles de `before` qui ne servent plus dans `now` : à retirer de la mémoire (« x » et « x:latest » = le même). */
export function ollamaModelsLeft(before: string[], now: string[]): string[] {
  return before.filter((m) => !now.some((n) => matchesOllamaModel(m, n) || matchesOllamaModel(n, m)));
}

/** Retrouve aussi les anciens choix enregistrés sans le tag implicite latest. */
export function findOllamaModel(models: ModelInfo[], model: string): ModelInfo | undefined {
  return models.find((entry) => matchesOllamaModel(entry.id, model));
}

/** Le modèle `model` est-il en mémoire, d'après la réponse de `/api/ps` ? */
export function ollamaIsLoaded(raw: unknown, model: string): boolean {
  const r = raw as { models?: { name?: string; model?: string }[] };
  return (r.models ?? []).some((m) => matchesOllamaModel(m.name ?? m.model ?? "", model));
}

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

  // `num_predict` est un plafond, pas une cible : la longueur de la réponse reste
  // dictée par le prompt.
  buildBody: (messages, model, maxTokens, stream = false, opts) => {
    // Par défaut, pas de « réflexion » en local. Vérifié (2026-12-03, radio) : un
    // modèle qui réfléchit épuisait tout le budget (1 184 jetons, 67 s) et répondait
    // vide. Re-vérifié le 2026-12-05 sur une question libre du coach télémétrie
    // (contexte ≈ 5 600 jetons, gemma4:12b) : 1 624 jetons tous passés à réfléchir →
    // réponse vide ; avec 4 024, réponse coupée après deux lignes (24 s) ; et sur le
    // journal d'Ollama du mainteneur (« qui est le meilleur sur ce combo ? ») : 2 524
    // jetons, tout le budget, en réflexion. Sans réflexion : réponse complète en 4 à
    // 14 s. `think: false` est accepté sans erreur par les modèles qui ne réfléchissent
    // pas (qwen3.5, gemma4 ; gpt-oss le tolère). Réponse radio courte (≤ 300 jetons)
    // ou JSON seul (audit de réglage) : jamais de réflexion, même avec l'option.
    const reflect = think && maxTokens > 300 && !opts?.json;
    return {
      model,
      messages, // Ollama accepte le rôle "system" tel quel.
      stream,
      keep_alive: OLLAMA_KEEP_ALIVE,
      // Option active : champ omis (et non `think: true`, refusé par les modèles
      // qui ne réfléchissent pas) → le modèle réfléchit s'il sait le faire.
      ...(reflect ? {} : { think: false }),
      ...(opts?.json ? { format: "json" } : {}),
      options: {
        num_predict: maxTokens + (reflect ? OLLAMA_THINK_HEADROOM : 1024),
        num_ctx: ollamaNumCtx(),
        // JSON (audit) : température basse, des propositions stables d'un essai à l'autre.
        ...(opts?.json ? { temperature: 0.3 } : opts?.temperature ? { temperature: opts.temperature } : {}),
      },
    };
  },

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

  parseStop: (raw) => {
    const r = raw as OllamaChatResponse;
    if (r.error) return { kind: "error", message: r.error };
    return r.done_reason && r.done_reason !== "stop" ? { kind: "stop", reason: r.done_reason } : null;
  },

  parseStreamChunk: (line) => {
    // NDJSON : chaque ligne est un objet complet { message: { content }, done }.
    try {
      const c = JSON.parse(line) as OllamaChatResponse;
      if (c.error) return { kind: "error", message: c.error };
      const text = c.message?.content;
      // `done_reason: "length"` = budget de sortie épuisé, réponse tronquée.
      const cut = c.done && c.done_reason && c.done_reason !== "stop" ? c.done_reason : undefined;
      if (text) return { kind: "text", text, ...(cut ? { stop: cut } : {}) };
      return cut ? { kind: "stop", reason: cut } : null;
    } catch {
      return null;
    }
  },

  parseModels: (raw) => {
    const r = raw as OllamaTagsResponse;
    if (!Array.isArray(r?.models)) throw new Error("Réponse Ollama invalide pour la liste des modèles");
    return r.models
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
