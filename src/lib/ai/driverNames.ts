/**
 * Noms de pilotes cités dans le contexte envoyé au coach (tête du classement de la
 * communauté, meilleur tour de la classe), pour les mettre en valeur dans la réponse.
 * L'affichage ne sait pas reconnaître un nom : il ne marque que ceux-ci.
 */

/** Marqueurs privés posés autour d'un nom avant la mise en forme (jamais affichés). */
export const NAME_OPEN = "⟦";
export const NAME_CLOSE = "⟧";

const NOT_A_NAME = new Set(["you", "anonymous"]);

/** Noms relevés dans le texte du contexte, sans doublon. */
export function driverNamesOf(context: string): string[] {
  const names = new Set<string>();
  // « - 1. Pierre Maria, Porsche 911 GT3 R, 1:43.781 … » (Leaderboard top)
  for (const m of context.matchAll(/^- \d+\. ([^,\n]+),/gm)) names.add(m[1].trim());
  // « Class best lap: 1:43.781 by Pierre Maria »
  for (const m of context.matchAll(/^Class best lap: .* by (.+)$/gm)) names.add(m[1].trim());
  return [...names].filter((n) => n.length >= 3 && !NOT_A_NAME.has(n.toLowerCase()));
}

/** Entoure de marqueurs chaque nom connu trouvé dans `text` (mot entier, casse ignorée). */
export function markDriverNames(text: string, names: readonly string[] | undefined): string {
  if (!names || names.length === 0) return text;
  const alt = [...names]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const re = new RegExp(`(?<![\\p{L}\\p{N}${NAME_OPEN}])(${alt})(?![\\p{L}\\p{N}])`, "giu");
  return text.replace(re, `${NAME_OPEN}$1${NAME_CLOSE}`);
}
