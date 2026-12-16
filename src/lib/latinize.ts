/**
 * Écriture ramenée aux lettres latines de base (module pur), pour comparer ce que dit le
 * pilote. Tout le code de reconnaissance (`router.ts`, `pitRequest.ts`…) travaille sur
 * `a-z0-9` et sur le `\b` de JavaScript, qui ignorent le cyrillique ; le « ł » polonais, lui,
 * ne se décompose pas en NFD. Ce texte sert à comparer, jamais à afficher ni à dire.
 *
 * Les tables russes s'écrivent en cyrillique et passent par `latinize()` / `latinRx()` : elles
 * restent lisibles, et suivent toujours la même conversion que la phrase entendue.
 */

const MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  ł: "l",
};

/** Cyrillique russe et « ł » → lettres latines ; tout le reste (chiffres, accents) inchangé. */
export function latinize(s: string): string {
  return s.normalize("NFC").replace(/[а-яёł]/gi, (c) => MAP[c.toLowerCase()] ?? c);
}

/**
 * Expression écrite en cyrillique, comparée au texte latinisé. Pas de classe ni de
 * quantificateur sur une lettre cyrillique (« [жш] », « ь? ») : une lettre peut en donner
 * deux, ou aucune. Écrire une alternative ou un groupe : « (?:ж|ш) ».
 */
export function latinRx(source: string, flags = ""): RegExp {
  return new RegExp(latinize(source), flags);
}
