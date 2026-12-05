/**
 * Chat texte du jeu (module pur) : mise en forme des messages lus par le pont
 * REST (`rest.chat`) pour l'overlay « Chat du jeu ».
 */

import type { RestChatLine } from "@/lib/api";

/** Durée d'affichage d'un message quand l'effacement est actif. */
export const CHAT_FADE_AFTER_MS = 60_000;

/** « Pilote: message » → nom et texte (le jeu les colle dans une seule chaîne). */
export function splitChatLine(text: string): { name: string; body: string } {
  const i = text.indexOf(": ");
  if (i <= 0 || i > 40) return { name: "", body: text };
  return { name: text.slice(0, i), body: text.slice(i + 2) };
}

/** Messages à afficher : les `max` plus récents, sans ceux trop anciens si `fade`. */
export function visibleChatLines(
  lines: readonly RestChatLine[],
  nowMs: number,
  max: number,
  fade: boolean,
): RestChatLine[] {
  const kept = fade ? lines.filter((l) => !(l.at_ms > 0) || nowMs - l.at_ms < CHAT_FADE_AFTER_MS) : lines;
  return kept.slice(-max);
}
