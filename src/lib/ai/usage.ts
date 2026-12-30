/**
 * Utilisation du Coach IA : tokens de chaque réponse, gardés par jour sur ce PC (table
 * `ai_usage`), et totaux de l'écran (D-132). Ne compte que les appels de cette app.
 *
 * Le décompte vient du service quand il le donne (`usageOf`, toutes les formes connues) ; sinon
 * il est estimé d'après la longueur des textes, et l'écran le dit. Le coût est fixé au moment de
 * l'appel, au prix du jour : un changement de prix ne réécrit pas l'historique.
 */

import { aiUsage, type AiUsageRow } from "@/lib/api";
import { coachBilling, tokensCost } from "./costEstimate";
import { getProvider } from "./providers";
import type { AIMessage, AIProvider, AiUse } from "./types";

export interface TokenUsage {
  input: number;
  output: number;
  /** Coût réel donné par le service (OpenRouter), en dollars. */
  usd?: number;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" ? (v as Obj) : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** Tokens annoncés par une réponse, ou une ligne de flux déjà décodée. `null` : rien d'annoncé. */
export function usageOf(raw: unknown): TokenUsage | null {
  const r = obj(raw);
  if (!r) return null;
  // Gemini : la réflexion est facturée comme de la sortie.
  const g = obj(r.usageMetadata);
  if (g) return known({ input: num(g.promptTokenCount), output: num(g.candidatesTokenCount) + num(g.thoughtsTokenCount) });
  // Ollama : compteurs à la racine.
  if (r.prompt_eval_count != null || r.eval_count != null) return known({ input: num(r.prompt_eval_count), output: num(r.eval_count) });
  // Groq en flux (`x_groq`), Claude en flux (`message`), sinon `usage` à la racine.
  const u = obj(r.usage) ?? obj(obj(r.x_groq)?.usage) ?? obj(obj(r.message)?.usage);
  if (!u) return null;
  const input = u.prompt_tokens != null
    ? num(u.prompt_tokens)
    : num(u.input_tokens) + num(u.cache_read_input_tokens) + num(u.cache_creation_input_tokens);
  const output = num(u.completion_tokens ?? u.output_tokens);
  const usd = typeof u.cost === "number" && u.cost >= 0 ? u.cost : undefined;
  return known({ input, output, ...(usd != null ? { usd } : {}) });
}

const known = (u: TokenUsage): TokenUsage | null => (u.input || u.output ? u : null);

/** Décompte d'un flux : la dernière valeur annoncée compte (Claude donne l'entrée puis la sortie). */
export class UsageMeter {
  usage: TokenUsage | null = null;

  feed(line: string): void {
    if (!/usage|eval_count/.test(line)) return;
    try {
      const u = usageOf(JSON.parse(line.startsWith("data:") ? line.slice(5) : line));
      if (!u) return;
      const was = this.usage;
      const usd = u.usd ?? was?.usd;
      this.usage = { input: Math.max(u.input, was?.input ?? 0), output: Math.max(u.output, was?.output ?? 0), ...(usd != null ? { usd } : {}) };
    } catch {
      /* ligne qui n'est pas du JSON */
    }
  }
}

/** Caractères par token de nos demandes (Groq, 2026-12-30 : 19 219 caractères, 6 674 tokens). */
const CHARS_PER_TOKEN = 2.9;
export const estimateTokens = (chars: number): number => Math.ceil(chars / CHARS_PER_TOKEN);

/** Jour du PC, « 2026-12-30 ». */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface AiCall {
  provider: AIProvider;
  model: string;
  use?: AiUse;
  hasKey?: boolean;
}

/** Ligne à ajouter à l'historique pour une réponse reçue (pur). */
export function callRow(call: AiCall, usage: TokenUsage | null, messages: readonly AIMessage[], text: string, now = new Date()): AiUsageRow {
  const input = usage?.input || estimateTokens(messages.reduce((n, m) => n + m.content.length, 0));
  const output = usage?.output || estimateTokens(text.length);
  const id = call.provider.id;
  const billing = coachBilling(id, call.model, !!call.hasKey);
  // Prix inconnu, ou offre dont on ne sait pas si la clé est facturée (Google) : jamais deviné.
  const usd = billing === "free" ? 0 : (usage?.usd ?? (billing === "paid" ? tokensCost(call.model, id, input, output, now) : null));
  return {
    day: localDay(now), provider: id, model: call.model, kind: call.use ?? "other",
    calls: 1, failed: 0, tokens_in: input, tokens_out: output,
    estimated: usage?.input && usage.output ? 0 : 1, usd: usd ?? 0, unpriced: usd == null ? 1 : 0,
  };
}

const listeners = new Set<() => void>();
/** Prévenu après chaque ajout (l'écran se relit). */
export function onAiUsage(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Jamais bloquant : un compteur qui échoue ne doit pas coûter sa réponse au pilote. */
function save(row: AiUsageRow): void {
  void aiUsage
    .add(row)
    .then(() => listeners.forEach((fn) => fn()))
    .catch((e) => console.warn("[ai] utilisation non enregistrée :", e));
}

export function noteAiUse(call: AiCall, usage: TokenUsage | null, messages: readonly AIMessage[], text: string): void {
  save(callRow(call, usage, messages, text));
}

/** Demande refusée ou sans réponse : comptée à part, sans token. */
export function noteAiFailure(call: AiCall): void {
  save({
    day: localDay(), provider: call.provider.id, model: call.model, kind: call.use ?? "other",
    calls: 0, failed: 1, tokens_in: 0, tokens_out: 0, estimated: 0, usd: 0, unpriced: 0,
  });
}

// ── Totaux de l'écran ────────────────────────────────────────────────────────

export type UsageTotal = Omit<AiUsageRow, "day" | "provider" | "model" | "kind">;

/** Additionne des lignes regroupées par `key`, les plus utilisées d'abord. */
export function groupUsage(rows: readonly AiUsageRow[], key: (r: AiUsageRow) => string): { key: string; first: AiUsageRow; total: UsageTotal }[] {
  const by = new Map<string, { key: string; first: AiUsageRow; total: UsageTotal }>();
  for (const r of rows) {
    const k = key(r);
    let g = by.get(k);
    if (!g) by.set(k, (g = { key: k, first: r, total: { calls: 0, failed: 0, tokens_in: 0, tokens_out: 0, estimated: 0, usd: 0, unpriced: 0 } }));
    for (const f of Object.keys(g.total) as (keyof UsageTotal)[]) g.total[f] += r[f];
  }
  return [...by.values()].sort((a, b) => b.total.calls - a.total.calls || b.total.failed - a.total.failed);
}

/**
 * Demandes gratuites restantes d'après l'historique, ou `null` si le service ne publie pas de
 * nombre. Approché : le service remet son compteur à zéro à son heure à lui.
 */
export function quotaLeft(rows: readonly AiUsageRow[], providerId: string, model: string, today = localDay()): { left: number; total: number; per: "day" | "month" } | null {
  const ft = getProvider(providerId)?.freeTier;
  if (!ft?.quota || (ft.partial && !ft.isFreeModel?.(model))) return null;
  const { calls, per } = ft.quota;
  const from = per === "day" ? today : today.slice(0, 7);
  const used = rows
    .filter((r) => r.provider === providerId && r.day.startsWith(from))
    .filter((r) => (ft.perModelQuota ? r.model === model : !ft.partial || !!ft.isFreeModel?.(r.model)))
    .reduce((n, r) => n + r.calls, 0);
  return { left: Math.max(0, calls - used), total: calls, per };
}
