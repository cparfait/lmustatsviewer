/** Petites règles d'affichage partagées par les pages (module pur, testé par `ui.suite.ts`). */

import type { Rect } from "@/lib/overlayCalc";

/** Plus petit chrono de la liste ; null si elle est vide (`Math.min()` rendrait Infinity). */
export function minOrNull(values: readonly number[]): number | null {
  return values.length ? Math.min(...values) : null;
}

/** Comparateur de tri : une valeur absente reste en fin de liste, dans les deux sens. */
export function compareNullsLast(a: string | number | null, b: string | number | null, dir: 1 | -1): number {
  if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
  if (typeof a === "number" && typeof b === "number") return (a - b) * dir;
  return String(a).localeCompare(String(b)) * dir;
}

/** Position dans une liste de `count` éléments, -1 = « tout le tour » ; boucle aux deux bouts. */
export function wrapNav(target: number, count: number): number {
  if (!count) return -1;
  const total = count + 1;
  return (((target + 1) % total) + total) % total - 1;
}

/** Bout de widget (px) qui doit rester à l'écran pour qu'on puisse encore l'attraper. */
export const GRAB_PX = 24;

/** Hauteur supposée (px, à l'échelle 1) d'un widget jamais affiché : large, pour ne rien couper. */
const UNSEEN_HEIGHT = 700;

/**
 * Place à garder à un widget, dans le repère de ses réglages : la plus grande taille vue
 * (`seen`), sinon sa largeur de référence et une hauteur large. Arrondie au pixel.
 */
export function widgetArea(
  pos: { x: number; y: number; scale: number },
  refWidth: number,
  seen: { w: number; h: number } | undefined,
): Rect {
  const w = seen?.w || refWidth * pos.scale;
  const h = seen?.h || UNSEEN_HEIGHT * pos.scale;
  return { x: Math.floor(pos.x), y: Math.floor(pos.y), w: Math.ceil(w), h: Math.ceil(h) };
}

/** Le widget dépasse-t-il assez d'un écran pour être vu et attrapé à la souris ? */
export function isOnScreen(r: Rect, screens: readonly Rect[]): boolean {
  const needW = Math.min(GRAB_PX, r.w);
  const needH = Math.min(GRAB_PX, r.h);
  return screens.some(
    (s) =>
      Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x) >= needW &&
      Math.min(r.y + r.h, s.y + s.h) - Math.max(r.y, s.y) >= needH,
  );
}
