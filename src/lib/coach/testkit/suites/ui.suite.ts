/** Suite « interface » : règles d'affichage de `lib/uiLogic.ts` (audit du 27/12/2026). */
import { section, ok, eq } from "../assert";
import { compareNullsLast, isOnScreen, minOrNull, widgetArea, wrapNav } from "@/lib/uiLogic";

export function run(): void {
  section("interface : tri et minimum");
  const rows = [{ n: "A", v: 90 }, { n: "vide1", v: null }, { n: "B", v: 95 }, { n: "vide2", v: null }];
  const order = (dir: 1 | -1) => [...rows].sort((x, y) => compareNullsLast(x.v, y.v, dir)).map((x) => x.n).join(",");
  eq(order(1), "A,B,vide1,vide2", "croissant : sans temps à la fin");
  eq(order(-1), "B,A,vide1,vide2", "décroissant : sans temps à la fin aussi");
  ok(compareNullsLast("Monza", "Spa", 1) < 0 && compareNullsLast("Monza", "Spa", -1) > 0, "textes dans les deux sens");
  eq(minOrNull([]), null, "aucun tour valide : pas d'Infinity");
  eq(minOrNull([91.2, 90.5]), 90.5, "meilleur tour");

  section("interface : navigateur du Studio");
  eq(wrapNav(5, 12), 5, "virage demandé dans la liste des virages");
  eq(wrapNav(12, 12), -1, "après le dernier : tout le tour");
  eq(wrapNav(-2, 12), 11, "avant « tout le tour » : le dernier");
  eq(wrapNav(3, 0), -1, "liste vide");

  section("interface : widgets hors écran");
  const screen = [{ x: 0, y: 0, w: 1920, h: 1080 }];
  const at = (x: number, y: number) => isOnScreen({ x, y, w: 320, h: 120 }, screen);
  ok(at(-3, 200) && at(200, -10), "léger dépassement à gauche ou en haut : gardé");
  ok(at(1890, 200), "dépassement à droite, encore attrapable : gardé");
  ok(!at(-310, 200) && !at(1910, 200), "plus que 10 px visibles : ramené");
  ok(!at(2500, 200) && !at(200, -500), "hors de tout écran : ramené");
  ok(isOnScreen({ x: -400, y: 0, w: 320, h: 120 }, [...screen, { x: -1920, y: 0, w: 1920, h: 1080 }]), "écran de gauche : gardé");
  ok(isOnScreen({ x: 0, y: 0, w: 10, h: 10 }, screen), "widget plus petit que le seuil : gardé");

  section("interface : place gardée à un widget (D-134)");
  const area = (seen?: { w: number; h: number }) => JSON.stringify(widgetArea({ x: -398.5, y: 811, scale: 1.5 }, 300, seen));
  eq(area({ w: 380.2, h: 200 }), JSON.stringify({ x: -399, y: 811, w: 381, h: 200 }), "déjà vu : sa taille mesurée");
  eq(area(), JSON.stringify({ x: -399, y: 811, w: 450, h: 1050 }), "jamais vu : largeur de référence, hauteur large");
  eq(area({ w: 0, h: 0 }), area(), "mesuré vide : comme jamais vu");
}
