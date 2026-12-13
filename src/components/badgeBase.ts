/**
 * Taille/forme commune à TOUTES les pastilles des tableaux (ClassBadge,
 * SessionBadge, TierBadge). Source unique pour garantir une hauteur identique.
 *
 * `leading-none` est essentiel : `text-micro` ne fixe que la taille de police,
 * pas la hauteur de ligne — sans lui, la hauteur de la pastille dépendrait du
 * contexte de la cellule et varierait d'une colonne à l'autre.
 *
 * Pilote design 2026-12-13 : hauteur fixe, coins droits (rectangle arrondi, plus « tableau
 * de chronométrage » que bulle) et largeur minimale commune, pour que les pastilles d'une
 * même colonne forment une ligne nette.
 */
export const BADGE_BASE =
  "inline-flex h-[18px] min-w-[3rem] items-center justify-center rounded-[4px] border px-1.5 text-micro font-semibold uppercase leading-none tracking-wide whitespace-nowrap";
