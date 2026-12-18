/**
 * Gallons dits par le pilote (D-97, module pur) : « ajoute 10 gallons », dans les dix langues
 * et quel que soit le réglage d'unités. Les motifs d'ordre ne connaissent que le litre : le mot
 * est remplacé par celui du litre, et la quantité lue est convertie ensuite.
 */
import { litresFromGallons } from "@/lib/units";

/** Phrase normalisée (sans accents, russe latinisé). « galon » : ce qu'écrit la dictée en français. */
const GALLONS = /(^| |\d)(?:gallons?|gallone[ns]?|galloni|gallon(?:a|ov|y)|galones?|galons|galon(?:y|ow|a|ach)?|galao|galoes|gal)(?= |$)/g;

const LITRE: Record<string, string> = {
  fr: "litres",
  en: "litres",
  es: "litros",
  de: "liter",
  it: "litri",
  pt: "litros",
  ru: "litrov",
  pl: "litrow",
  nl: "liter",
};

export const saysGallons = (norm: string): boolean => norm.search(GALLONS) >= 0;

/** La phrase avec des litres à la place des gallons (nombres inchangés). */
export function gallonsAsLitres(norm: string, lang: string): string {
  const litre = LITRE[(lang || "en").slice(0, 2).toLowerCase()] ?? LITRE.en;
  return norm.replace(GALLONS, (_m, lead: string) => `${lead}${lead.trim() ? " " : ""}${litre}`);
}

/**
 * Quantité lue dans `norm`, en litres. Arrondie vers le bas au centième : « 10 gallons »
 * tombe sur l'option « 10 gal » du menu, pas sur la suivante.
 */
export const spokenLitres = (value: number, norm: string): number =>
  saysGallons(norm) ? Math.floor(litresFromGallons(value) * 100) / 100 : value;
