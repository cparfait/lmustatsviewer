/**
 * Plafond du contexte envoyé au Coach IA.
 *
 * Le contexte post-course empile le tableau des tours, la télémétrie, l'historique
 * du pilote, la référence communautaire, le setup, les notes épinglées et jusqu'à
 * 6 000 caractères de transcription vidéo. Avec Ollama (`num_ctx = 16384`), un
 * contexte trop long ne provoque pas d'erreur : le moteur **coupe le début**, donc
 * le prompt système (les règles du coach).
 *
 * Trop long, le contexte perd d'abord ses rubriques les moins utiles, entières (audit
 * 2026-12-22, C-13) : couper au milieu enlevait la télémétrie et le setup, et gardait la
 * transcription vidéo. En dernier recours seulement, début et fin sont gardés.
 */

import type { AIMessage, AIProvider } from "../types";

/** ~6 000 jetons : laisse la place au prompt système et à la réponse (modèle local). */
export const CONTEXT_MAX_CHARS = 24_000;
/** Fournisseur payant à grande fenêtre (≥ 128 000 jetons) : ~20 000 jetons. */
export const CONTEXT_MAX_CHARS_LARGE = 80_000;

const LARGE = new Set(["anthropic", "openai", "google", "mistral", "deepseek"]);

/**
 * Plafond selon le fournisseur. Local, offres gratuites (quota par minute) et fournisseurs
 * personnalisés (souvent un serveur local) gardent le plafond bas.
 */
export function contextLimit(provider: AIProvider | null | undefined): number {
  return provider && !provider.custom && LARGE.has(provider.id) ? CONTEXT_MAX_CHARS_LARGE : CONTEXT_MAX_CHARS;
}

/** Rubriques retirées en premier, de la moins utile à la plus utile. */
const DROP_FIRST: RegExp[] = [
  /^## Video lap guide/,
  /^## Channels recorded/,
  /^## Your latest sessions/,
  /^## Your whole history/,
  /^## Your records on/,
  /^## Personal records/,
  /^## Community car index/,
  /^## Community leaderboard/,
  /^## Engineering notes/,
  /^## Ideal braking reference/,
  /^## Car class and track profile/,
  /^## OhneSpeed reference/,
  /^## Driver history/,
  /^## Lap-by-lap/,
];

/** Réduit un contexte trop long, en le disant au modèle. */
export function capContext(text: string, max = CONTEXT_MAX_CHARS): string {
  if (text.length <= max) return text;
  const parts = text.split(/\n(?=## )/);
  const dropped: string[] = [];
  const note = () =>
    `\n\n(Sections left out, context too long for the model: ${dropped.join("; ")}. Do not guess their content.)`;
  for (const re of DROP_FIRST) {
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!re.test(parts[i])) continue;
      dropped.push(parts[i].split("\n", 1)[0].replace(/^## /, "").slice(0, 60));
      parts.splice(i, 1);
    }
    if (dropped.length) {
      const out = parts.join("\n") + note();
      if (out.length <= max) return out;
    }
  }
  const rest = parts.join("\n") + (dropped.length ? note() : "");
  const head = Math.floor(max * 0.45);
  const tail = max - head;
  return [
    rest.slice(0, head),
    `\n\n… (${rest.length - max} characters left out here: context too long for the model) …\n\n`,
    rest.slice(-tail),
  ].join("");
}

const sizeOf = (messages: readonly AIMessage[]) => messages.reduce((n, m) => n + m.content.length, 0);

/**
 * Fait tenir une demande entière dans la limite d'un service (`maxInputChars`). Dans l'ordre :
 * les données jointes perdent leurs rubriques les moins utiles, puis les vieux échanges du fil
 * partent, puis les données sont réduites encore. Les consignes (message système) et la
 * dernière question ne sont jamais retirées.
 */
export function fitInput(messages: AIMessage[], max: number | undefined): AIMessage[] {
  if (!max || sizeOf(messages) <= max) return messages;
  const out = [...messages];
  // Message qui porte les données : le plus long du pilote (le premier du fil, ou le dernier en direct).
  const data = out.reduce((best, m, i) => (m.role === "user" && (best < 0 || m.content.length > out[best].content.length) ? i : best), -1);
  if (data < 0) return messages;
  const content = messages[data].content;
  let at = data;
  const shrink = (floor: number) => {
    const room = Math.max(floor, max - (sizeOf(out) - out[at].content.length));
    // 200 : place des mentions ajoutées par `capContext` quand il coupe.
    out[at] = { ...out[at], content: capContext(content, Math.max(200, room - 200)) };
  };
  shrink(Math.floor(max * 0.45));
  // Paires réponse + question : l'alternance des rôles reste valable.
  while (sizeOf(out) > max) {
    const i = out.findIndex((m, k) => m.role === "assistant" && k + 1 < out.length - 1 && k + 1 !== at);
    if (i < 0) break;
    out.splice(i, 2);
    if (i < at) at -= 2;
  }
  shrink(0);
  return out;
}
