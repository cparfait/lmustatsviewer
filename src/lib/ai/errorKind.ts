/**
 * Cause d'une erreur d'appel IA (module pur) : `friendlyError` en tire le
 * message détaillé de l'écran, l'ingénieur une phrase radio courte.
 */

export type AiErrorKind = "model" | "key" | "quota" | "rate" | "server" | "network" | "refusal" | "empty" | "tooLong" | "other";

/** Préfixes posés par `coach.ts` : réponse refusée ou vide malgré un appel réussi. */
export const REFUSED = "AI_REFUSED";
export const EMPTY = "AI_EMPTY";

/** Raison d'arrêt qui veut dire « refusé ou filtré » (et non « budget épuisé »). */
export function isRefusalReason(reason: string): boolean {
  return /refusal|content_filter|safety|blocklist|prohibited|recitation|spii|bloqu/i.test(reason);
}

/** Demande refusée car trop longue (OVHcloud sans clé : 1 000 caractères au plus). */
export function isPromptTooLong(msg: string): boolean {
  return /prompt too long/i.test(msg);
}

/** Demande plus grosse que la limite du service (Groq : 413 « Request too large »). */
export function isRequestTooLarge(msg: string): boolean {
  return /HTTP 413|request too large/i.test(msg);
}

/** Demande plus longue que ce que le modèle peut lire, dit par chaque fournisseur à sa façon. */
function isContextFull(msg: string): boolean {
  return /prompt (?:is )?too long|context[_ ]length|maximum context|context window|input token count.*exceed|too many (?:input )?tokens/i.test(msg);
}

/**
 * Part de la demande à garder après un refus pour sa taille. Groq donne les deux chiffres
 * (« Limit 7000, Requested 7158 ») : on retire juste ce qu'il faut, avec 5 % de marge. Sans
 * chiffres, 65 %.
 */
export function tooLargeKeep(msg: string): number {
  const m = /Limit (\d+), Requested (\d+)/i.exec(msg);
  const share = m ? (Number(m[1]) / Number(m[2])) * 0.95 : 0;
  return share > 0 && share < 1 ? share : 0.65;
}

/** Classe le message brut du proxy (`HTTP 404: …`, erreur réseau…). */
export function aiErrorKind(msg: string): { kind: AiErrorKind; code?: string } {
  if (msg.includes(REFUSED)) return { kind: "refusal" };
  if (msg.includes(EMPTY)) return { kind: "empty" };
  // Modèle inconnu, retiré ou hors périmètre de la clé : 404 chez Google comme
  // chez OpenAI, parfois 400 avec un libellé explicite (« no longer available
  // to new users » pour les Gemini 2.5). Sans ce cas, l'utilisateur voyait le
  // JSON brut du fournisseur sans comprendre qu'il doit changer de modèle.
  if (/no longer available|not found for API version|model.*(not found|does not exist)/i.test(msg)) {
    return { kind: "model" };
  }
  if (isRequestTooLarge(msg) || isContextFull(msg)) return { kind: "tooLong" };
  const m = /HTTP (\d{3})/.exec(msg);
  if (m) {
    const code = m[1];
    if (code === "401" || code === "403") return { kind: "key", code };
    if (code === "402") return { kind: "quota", code };
    if (code === "404") return { kind: "model", code };
    if (code === "429") return { kind: "rate", code };
    if (code.startsWith("5")) return { kind: "server", code };
  }
  if (/error sending request|connect|dns|timed out|timeout/i.test(msg)) return { kind: "network" };
  return { kind: "other" };
}
