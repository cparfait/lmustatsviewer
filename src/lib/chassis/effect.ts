/**
 * Effet d'un changement de réglage sur la voiture (module pur) : compare le bilan châssis
 * du réglage d'avant à celui du réglage en cours.
 *
 * Deux faits seulement, mesurés par essieu, qui se lisent sans interprétation :
 *  - **talonnage** (hauteur de caisse ≤ 3 mm hors vibreur, sur au moins 2 tours au même
 *    endroit, `ChassisReport.bottoming`) : il apparaît ou disparaît ;
 *  - **rebonds sur les vibreurs** (`ChassisReport.kerbs`) : la part des passages qui
 *    rebondissent est divisée ou multipliée par deux, au-dessus d'un quart des passages.
 *
 * Il faut au moins 2 tours bouclés de chaque côté, et 4 passages de vibreur pour les rebonds.
 */

import type { ChassisReport, KerbReport } from "./measure";

export type ChassisEffect =
  | "frontNoTouch"
  | "rearNoTouch"
  | "frontTouchNow"
  | "rearTouchNow"
  | "frontBounceLess"
  | "rearBounceLess"
  | "frontBounceMore"
  | "rearBounceMore";

/** Effets qui vont dans le bon sens (moins de contact, moins de rebonds). */
export const GOOD_EFFECTS: ReadonlySet<ChassisEffect> = new Set<ChassisEffect>([
  "frontNoTouch",
  "rearNoTouch",
  "frontBounceLess",
  "rearBounceLess",
]);

/** Tours bouclés de chaque côté avant de comparer. */
export const EFFECT_LAPS_MIN = 2;
/** Passages de vibreur de chaque côté avant de comparer les rebonds. */
const KERB_PASSAGES_MIN = 4;
/** Part des passages qui rebondissent au-delà de laquelle le rebond est net. */
const BOUNCE_HIGH = 0.25;

const AXLES = ["front", "rear"] as const;

function bounceRate(k: readonly KerbReport[], axle: "front" | "rear"): number | null {
  const r = k.find((x) => x.axle === axle);
  return r && r.passages >= KERB_PASSAGES_MIN ? r.bounce / r.passages : null;
}

/**
 * Effets mesurés du réglage en cours (`after`) face au précédent (`before`), du plus net au
 * moins net (contact d'abord). Vide s'il manque des tours ou s'il ne change rien de visible.
 */
export function chassisEffects(before: ChassisReport | null, after: ChassisReport | null): ChassisEffect[] {
  if (!before || !after || before.laps < EFFECT_LAPS_MIN || after.laps < EFFECT_LAPS_MIN) return [];
  const out: ChassisEffect[] = [];
  for (const axle of AXLES) {
    const was = before.bottoming.some((z) => z.axle === axle);
    const now = after.bottoming.some((z) => z.axle === axle);
    if (was && !now) out.push(`${axle}NoTouch`);
    if (!was && now) out.push(`${axle}TouchNow`);
  }
  for (const axle of AXLES) {
    const b = bounceRate(before.kerbs, axle);
    const a = bounceRate(after.kerbs, axle);
    if (b == null || a == null) continue;
    if (b >= BOUNCE_HIGH && a <= b / 2) out.push(`${axle}BounceLess`);
    else if (a >= BOUNCE_HIGH && a >= b * 2) out.push(`${axle}BounceMore`);
  }
  return out;
}
