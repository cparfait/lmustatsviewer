/**
 * Fil de la conversation radio, sans IA (module pur).
 *
 *  - **Deux questions** dans une phrase (« combien d'essence et l'écart devant ? ») :
 *    découpe sur un lien (et / and / y / und / e…), deux morceaux au plus.
 *  - **Reprise courte** (« et la 7 ? », « and Martin? ») : la question précédente,
 *    appliquée à la nouvelle voiture citée.
 *  - **Pronom** (« il est à combien ? », « et lui ? ») : la voiture citée juste avant.
 */

import { latinRx, latinize } from "@/lib/latinize";

const LINKS: Record<string, string[]> = {
  fr: ["et", "puis", "aussi"],
  en: ["and", "then"],
  es: ["y", "tambien"],
  de: ["und"],
  it: ["e", "poi"],
  pt: ["e", "tambem"],
  ru: ["и", "а", "потом", "также", "еще"].map((w) => latinize(w)),
  pl: ["i", "a", "oraz", "potem", "tez"],
  // « Dan » n'y est pas : il veut aussi dire « que » (« sneller dan de leider »).
  nl: ["en"],
};
const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/** Phrase longue au-delà de laquelle on ne découpe pas (une explication, pas deux questions). */
const MAX_WORDS = 26;

/** Deux morceaux de question, ou null. Chaque morceau garde au moins deux mots. */
export function splitQuestions(norm: string, lang: string): [string, string] | null {
  const w = norm.split(" ").filter(Boolean);
  if (w.length < 4 || w.length > MAX_WORDS) return null;
  const links = LINKS[lng(lang)] ?? LINKS.en;
  for (let i = 2; i <= w.length - 2; i++) {
    if (links.includes(w[i])) return [w.slice(0, i).join(" "), w.slice(i + 1).join(" ")];
  }
  return null;
}

/** Phrase qui commence par un lien (« et la 7 ? ») : le reste, sinon null. */
export function followUp(norm: string, lang: string): string | null {
  const w = norm.split(" ").filter(Boolean);
  const links = LINKS[lng(lang)] ?? LINKS.en;
  return w.length >= 2 && w.length <= 6 && links.includes(w[0]) ? w.slice(1).join(" ") : null;
}

const PRONOUNS: Record<string, RegExp> = {
  fr: /\b(lui|il|elle)\b/,
  en: /\b(him|he|her|she|them|they)\b/,
  es: /\b(ella|ellos|ellas)\b/,
  de: /\b(ihn|er|sie|ihm)\b/,
  it: /\b(lui|lei|gli)\b/,
  pt: /\b(ele|ela|dele|dela)\b/,
  ru: latinRx("\\b(он|она|они|его|ее|их|него|нее|них|нему|ней|ним|ему)\\b"),
  pl: /\b(on|ona|oni|jego|jej|ich|niego|niej|nich|nim|nia|jemu)\b/,
  nl: /\b(hij|hem|zij|ze|haar|hen|hun)\b/,
};

/** La phrase désigne une voiture par un pronom. */
export function hasPronoun(norm: string, lang: string): boolean {
  return (PRONOUNS[lng(lang)] ?? PRONOUNS.en).test(` ${norm} `);
}

/** Délai pendant lequel une question peut être reprise (s). */
export const FOLLOW_UP_S = 60;

export interface LastAsk {
  intent: string;
  norm: string;
  at: number;
}
