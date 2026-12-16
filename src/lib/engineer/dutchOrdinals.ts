/**
 * Ordinaux néerlandais restés en mots ou suffixés (« in de derde bocht », « 3e bocht »,
 * « de eenentwintigste ronde ») → chiffres, sur un texte normalisé (sans accents).
 * Les cardinaux sont déjà en chiffres (`router.normalize`).
 */

const ORDINALS: Record<string, number> = {
  eerste: 1, tweede: 2, derde: 3, vierde: 4, vijfde: 5, zesde: 6, zevende: 7, achtste: 8, negende: 9, tiende: 10,
  elfde: 11, twaalfde: 12, dertiende: 13, veertiende: 14, vijftiende: 15, zestiende: 16, zeventiende: 17, achttiende: 18,
  negentiende: 19, twintigste: 20, dertigste: 30,
};
["een", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen"].forEach((u, i) => {
  ORDINALS[`${u}entwintigste`] = 21 + i;
  ORDINALS[`${u}endertigste`] = 31 + i;
});

/** Ordinaux en chiffres (néerlandais seulement ; les autres langues sont rendues telles quelles). */
export function dutchOrdinals(norm: string, lang: string): string {
  if (!/^nl/i.test(lang)) return norm;
  return norm
    .split(" ")
    .map((w) => ORDINALS[w] ?? w.replace(/^(\d{1,2})(?:e|de|ste)$/, "$1"))
    .join(" ");
}
