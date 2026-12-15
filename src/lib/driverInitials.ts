/**
 * Initiales d'un pilote sans avatar (« Pierre Maria » → PM, « Kontos » → KO) : première et
 * dernière partie du nom, même calcul que `initialsOf` du site communautaire (`site.js`).
 */
export function driverInitials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/[\s._-]+/).filter(Boolean).map((w) => Array.from(w));
  if (!words.length) return "";
  const chars = words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2).join("");
  return chars.toUpperCase();
}
