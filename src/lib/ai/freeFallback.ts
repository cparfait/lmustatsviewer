/**
 * Bascule automatique entre fournisseurs gratuits : quand l'offre gratuite du
 * fournisseur actif est épuisée (HTTP 429 / 402), l'appel est rejoué chez un
 * AUTRE fournisseur gratuit que le pilote a déjà configuré, au lieu d'échouer.
 *
 * Garde-fous :
 *  - seulement si le fournisseur actif est lui-même gratuit (un 429 chez un
 *    fournisseur payant reste une erreur, comme avant) ;
 *  - seulement vers des fournisseurs configurés par le pilote (aucun envoi vers
 *    un service qu'il n'a pas ajouté) ;
 *  - jamais vers un modèle payant : une offre mixte n'est prise qu'avec son
 *    `fallbackModel` sûrement gratuit, et une clé qui déclenche la facturation
 *    (`keyBills`) n'est pas envoyée ;
 *  - réglage « Bascule » (activé par défaut) : coupé, l'erreur s'affiche comme
 *    avant.
 *
 * Le module ne lit pas le store (cycle d'imports) : le store y injecte sa
 * source (`setFreeFallbackSource`).
 */

import i18next from "i18next";
import { toast } from "@/stores/dialogs";
import { PROVIDERS, getProvider } from "./providers";
import { aiErrorKind, isPromptTooLong } from "./errorKind";
import type { AIProvider } from "./types";

export interface AiTarget {
  provider: AIProvider;
  model: string;
  apiKey: string;
}

export interface FreeFallbackSource {
  enabled: boolean;
  /** Fournisseurs intégrés configurés, dans l'ordre de la page Config. */
  configured: string[];
  /** Clé par fournisseur. */
  keys: Record<string, string>;
}

let source: (() => FreeFallbackSource) | null = null;

/** Branché par le store au démarrage. */
export function setFreeFallbackSource(fn: () => FreeFallbackSource): void {
  source = fn;
}

/**
 * Vrai si l'erreur vient de la limite d'une offre gratuite. Offre mixte : seulement
 * sur un de ses modèles gratuits (`isFreeModel`) — sur un modèle payant, c'est le
 * forfait du pilote, et on ne bascule pas vers un service gratuit à son insu.
 */
export function isFreeLimitError(message: string, provider: AIProvider, model: string): boolean {
  const ft = provider.freeTier;
  if (!ft) return false;
  if (ft.partial && !ft.isFreeModel?.(model)) return false;
  // Fournisseur retiré (D-126) : sa demande trop longue passe aussi au relais.
  if (ft.dropped && isPromptTooLong(message)) return true;
  const { kind } = aiErrorKind(message);
  return kind === "rate" || kind === "quota";
}

/** Vrai si le fournisseur peut être le point de départ d'une bascule. */
function canStartFallback(p: AIProvider): boolean {
  return !!p.freeTier && (!p.freeTier.partial || !!p.freeTier.isFreeModel);
}

/** Modèle sûrement gratuit pour la bascule, ou `null` (fournisseur exclu). */
export function freeFallbackModel(p: AIProvider): string | null {
  const ft = p.freeTier;
  if (!ft || ft.dropped) return null;
  if (ft.fallbackModel) return ft.fallbackModel;
  if (ft.partial) return null;
  return p.fallbackModels[0]?.id ?? null;
}

/** Cibles de bascule (pures) : autres fournisseurs gratuits configurés et utilisables. */
export function freeFallbackTargets(currentId: string, src: FreeFallbackSource): AiTarget[] {
  if (!src.enabled) return [];
  const out: AiTarget[] = [];
  for (const p of PROVIDERS) {
    if (p.id === currentId || !src.configured.includes(p.id)) continue;
    const model = freeFallbackModel(p);
    if (!model) continue;
    const key = p.freeTier?.keyBills ? "" : (src.keys[p.id] ?? "");
    if (p.needsKey && !key) continue;
    out.push({ provider: p, model, apiKey: key });
  }
  return out;
}

/**
 * Vrai si une bascule peut avoir lieu : un fournisseur gratuit configuré ET
 * utilisable (clé présente si exigée) a au moins un relais. Sert à n'afficher
 * le réglage que lorsqu'il a un effet.
 */
export function freeRelayPossible(src: Omit<FreeFallbackSource, "enabled">): boolean {
  const full = { ...src, enabled: true };
  return src.configured.some((id) => {
    const p = getProvider(id);
    if (!p || !canStartFallback(p) || (p.needsKey && !src.keys[id])) return false;
    return freeFallbackTargets(id, full).length > 0;
  });
}

/** Cibles de bascule d'après le store (vide si la source n'est pas branchée). */
export function currentFreeFallbacks(provider: AIProvider): AiTarget[] {
  if (!source || !provider.freeTier || !getProvider(provider.id)) return [];
  return freeFallbackTargets(provider.id, source());
}

/** Prévient le pilote qu'une réponse vient d'un autre fournisseur. */
export function notifyFreeFallback(from: AIProvider, to: AiTarget): void {
  toast(i18next.t("coach.freeFallbackUsed", { from: from.name, to: to.provider.name, model: to.model }));
}

/** Durée pendant laquelle un modèle vu saturé n'est plus essayé en premier. */
const BUSY_MS = 5 * 60_000;
/** Modèles saturés (`fournisseur|modèle` → fin de mise à l'écart). */
const busyUntil = new Map<string, number>();

/** Modèle saturé chez le fournisseur : 503, 504, 529, ou aucune réponse dans le délai. */
export function isBusyError(message: string): boolean {
  return /HTTP (?:503|504|529)\b|timed out|timeout/i.test(message);
}

/**
 * Modèle saturé : même demande, même clé, avec le modèle de secours du fournisseur
 * (`busyModel`, Google : Flash → Flash-Lite). Le modèle saturé est ensuite mis de côté
 * 5 minutes, pour ne pas refaire attendre chaque question en course ; le pilote n'est
 * prévenu qu'une fois. Si le secours échoue aussi, la première erreur est rendue.
 */
export async function withBusyRelay<T>(origin: AiTarget, run: (target: AiTarget) => Promise<T>): Promise<T> {
  const spare = origin.provider.busyModel?.(origin.model);
  if (!spare || spare === origin.model) return run(origin);
  const id = `${origin.provider.id}|${origin.model}`;
  const relay = { ...origin, model: spare };
  const known = (busyUntil.get(id) ?? 0) > Date.now();
  const [first, second] = known ? [relay, origin] : [origin, relay];
  try {
    return await run(first);
  } catch (e) {
    if (!isBusyError(e instanceof Error ? e.message : String(e))) throw e;
    if (!known) busyUntil.set(id, Date.now() + BUSY_MS);
    try {
      const res = await run(second);
      if (known) busyUntil.delete(id);
      else toast(i18next.t("coach.busyModelUsed", { name: origin.provider.name, from: origin.model, model: spare }));
      return res;
    } catch (e2) {
      console.warn(`[ai] ${second.model} a échoué après ${first.model} saturé :`, e2);
      throw e;
    }
  }
}

/** Modèles au quota gratuit épuisé (`fournisseur|modèle` → heure où il se libère). */
const quotaUntil = new Map<string, number>();

/** Attente annoncée par un refus de quota (« try again in 7m12.5s »), en ms ; 1 min à défaut, 1 h au plus. */
export function quotaWaitMs(message: string): number {
  const m = /try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i.exec(message);
  const ms = m ? (Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60) * 1000 + Number(m[3] ?? 0) * (m[4] === "ms" ? 1 : 1000) : 0;
  return ms > 0 ? Math.min(ms, 3_600_000) : 60_000;
}

/**
 * Quota propre à chaque modèle (`perModelQuota`, Groq) : limite atteinte sur le modèle
 * choisi, la demande passe à un autre modèle connu du même service, même clé. Le modèle
 * épuisé est mis de côté le temps annoncé, puis repris. Aucun modèle libre : l'erreur de
 * limite est rendue, et `withFreeFallback` passe à un autre service. Coupé avec le réglage
 * « Bascule », comme les autres relais de quota.
 */
export async function withModelQuota<T>(origin: AiTarget, run: (target: AiTarget) => Promise<T>): Promise<T> {
  const p = origin.provider;
  if (!p.freeTier?.perModelQuota || source?.().enabled === false) return run(origin);
  const id = (model: string) => `${p.id}|${model}`;
  const freeAt = (model: string) => quotaUntil.get(id(model)) ?? 0;
  const now = Date.now();
  const models = [origin.model, ...p.fallbackModels.map((m) => m.id).filter((m) => m !== origin.model)];
  // Modèles libres d'abord, puis les épuisés, celui qui se libère le plus tôt en tête.
  const order = [...models.filter((m) => freeAt(m) <= now), ...models.filter((m) => freeAt(m) > now).sort((a, b) => freeAt(a) - freeAt(b))];
  let limit: unknown;
  let other: unknown;
  let warn = false;
  for (const model of order) {
    try {
      const res = await run({ ...origin, model });
      quotaUntil.delete(id(model));
      if (warn && model !== origin.model) notifyFreeFallback({ ...p, name: `${p.name} (${origin.model})` }, { ...origin, model });
      return res;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (isFreeLimitError(msg, p, model)) {
        // Prévenu une fois par mise de côté du modèle choisi, pas à chaque question.
        if (model === origin.model && freeAt(model) <= now) warn = true;
        quotaUntil.set(id(model), Date.now() + quotaWaitMs(msg));
        limit ??= e;
      } else if (model === origin.model) {
        throw limit ?? e;
      } else {
        console.warn(`[ai] ${model} a échoué en relais de ${origin.model} :`, e);
        other ??= e;
      }
    }
  }
  throw limit ?? other;
}

/**
 * Exécute `run` sur la cible d'origine, puis, si la limite gratuite est
 * atteinte, sur chaque autre fournisseur gratuit configuré jusqu'au premier
 * succès. L'erreur d'origine est relancée si aucune bascule n'aboutit.
 */
export async function withFreeFallback<T>(
  origin: AiTarget,
  attempt: (target: AiTarget) => Promise<T>,
): Promise<T> {
  // Modèle qui a répondu : un relais a pu remplacer celui qui était prévu (A-9).
  let used = origin;
  const run = (target: AiTarget) =>
    withModelQuota(target, (tg) =>
      withBusyRelay(tg, (x) => {
        used = x;
        return attempt(x);
      }),
    );
  try {
    return await run(origin);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!isFreeLimitError(msg, origin.provider, origin.model)) throw e;
    for (const target of currentFreeFallbacks(origin.provider)) {
      try {
        const res = await run(target);
        notifyFreeFallback(origin.provider, used);
        return res;
      } catch (e2) {
        console.warn(`[ai] bascule gratuite vers ${target.provider.id} a échoué :`, e2);
      }
    }
    throw e;
  }
}
