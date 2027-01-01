/**
 * Rang annoncé dans une réponse sur la communauté (D-139). Le contrôle des chiffres vérifie
 * qu'un nombre existe dans les données, pas qu'il est le rang : « tu es 2e » (sa place en
 * course) passait. Phrases ramenées par `plain` (minuscules, sans accents, latin).
 */

export interface RankFacts {
  /** Rang du pilote ; null : aucun temps à lui sur ce classement. */
  rank: number | null;
  drivers: number;
  /** Rangs cités dans les données (premiers, même voiture). */
  listed: readonly number[];
}

/** Rangs écrits dans le bloc joint à l'IA (« - 1. Nom », « (rank 12) »). */
export function listedRanks(text: string): number[] {
  return [...text.matchAll(/^(?:- )?(\d+)\. |\brank (\d+)/gm)].map((m) => Number(m[1] ?? m[2]));
}

const WORD = "(?:place|position|rang|rank|puesto|posicion|platz|posto|posizione|posicao|lugar|plaats|plek|miejsc\\w*|pozycj\\w*|mest\\w*)";
/** « 42e », « P42 », « place 42 » ; « 3e secteur » n'est pas un rang. */
const ORDINAL = new RegExp(
  `\\bp(\\d+)\\b|\\b(\\d+)(?:e|eme|er|ere|st|nd|rd|th|o|a|[º°ª])(?![a-z])(?! (?:se[ck]?t\\w*|virage|turn|curva|kurve|bocht))|\\b${WORD} (?:numero |number |nummer )?(\\d+)\\b`,
  "g",
);
/** Le pilote est le sujet, juste avant le rang. */
const YOU =
  /\b(?:tu (?:es|te|as|occupes|pointes)|te (?:met|place)|you(?: a|')?re|you (?:sit|are|stand|rank)|puts you|estas|eres|vas|tienes|du (?:bist|liegst|stehst)|bist du|liegst du|sei|hai|voce (?:esta|e)|tu estas|je (?:staat|bent|zit|ligt)|sta je|jestes|masz|zajmujesz|ty|u tebya)\b[^.,;:]*$/;

/** Le pilote, et rien entre lui et le rang. */
const YOU_BARE = /\b(?:tu es|you(?: a|')?re|estas|eres|du bist|sei|voce (?:esta|e)|tu estas|je (?:staat|bent)|jestes|ty)$/;
/** Rang écrit en lettres (« treizième ») : invérifiable, et un petit modèle s'y trompe d'un cran. */
const SPELLED =
  /\b(?!premi|deuxi|secon|troisi|centieme|millieme|dixieme)[a-z-]+ieme\b|\b(?:fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|[a-z]+teenth|[a-z]*tieth|(?:twen|thir|for|fif|six|seven|eigh|nine)ty[- ](?:first|second|third|[a-z]+th))\b|\b(?:decimo|undecimo|duodecimo|decimo\w+|vigesimo\w*|trigesimo\w*|\w+esimo|\w+(?:ceavo|avo))\b|\b\w+(?:zehnte|zigste)\w*\b/;
/** « Tu es premier », « you're first » : vrai seulement au rang 1. */
const ON_TOP = /^ ?(?:le |the |el |il |o |der |de )?(?:premiere?|first|primer[oa]?|erste\w*|prim[oa]|primeir[oa]|eerste|pierwszy|pervy\w*)\b/;

/** Le rang dit dans cette phrase est-il faux ? */
export function wrongRank(sentence: string, f: RankFacts): boolean {
  const outOf = new RegExp(`\\b(\\d+)(?:e|eme|er|ere|st|nd|rd|th|o|a|[º°ª.])? (?:sur|out of|of|de|von|su|em|van|van de|na|z|iz) (?:les |the |los |i |os )?${f.drivers}\\b`);
  const m = outOf.exec(sentence);
  if (m && Number(m[1]) !== f.rank) return true;
  if (SPELLED.test(sentence)) return true;
  if (f.rank !== 1) for (const o of sentence.matchAll(/ /g)) if (ON_TOP.test(sentence.slice(o.index)) && YOU_BARE.test(sentence.slice(0, o.index))) return true;
  for (const o of sentence.matchAll(ORDINAL)) {
    const n = Number(o[1] ?? o[2] ?? o[3]);
    if (n === f.rank) continue;
    if (!f.listed.includes(n) || YOU.test(sentence.slice(0, o.index))) return true;
  }
  return false;
}
