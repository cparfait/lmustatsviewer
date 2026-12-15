/** Couleur de l'écart au 1er, selon sa part du record : ≤ 1 % vert, ≤ 3 % ambre, au-delà rouge. */
export function gapTone(ratio: number): string {
  if (ratio <= 0.01) return "font-semibold text-emerald-600 dark:text-emerald-400";
  if (ratio <= 0.03) return "font-semibold text-amber-600 dark:text-amber-400";
  return "font-semibold text-rose-600 dark:text-rose-400";
}
