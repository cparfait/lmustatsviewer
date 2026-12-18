/**
 * Familles de conseils du coach de pilotage, coupables une à une (module pur).
 * Un joueur voulait garder le coach sans « virage 5, tu bloques les roues ».
 */
export const COACH_TIP_FAMILIES = ["lockup", "wheelspin", "braking", "speed", "exit", "line"] as const;
export type CoachTipFamily = (typeof COACH_TIP_FAMILIES)[number];

/** Codes des conseils (diagnostics, `diagnostics.ts` ; trajectoire, `line.ts`) par famille. */
export const TIP_CODES: Record<CoachTipFamily, readonly string[]> = {
  lockup: ["lockup"],
  wheelspin: ["wheelspin"],
  braking: ["brake-timing", "no-trail", "brake-light"],
  speed: ["over-slow", "entry-too-fast", "grip-unused", "consistency"],
  exit: ["late-throttle", "throttle-dip", "coasting"],
  line: ["line-apex", "line-exit"],
};

export function parseMutedTips(raw: string | null | undefined): CoachTipFamily[] {
  try {
    const v = JSON.parse(raw || "[]") as unknown;
    return Array.isArray(v) ? COACH_TIP_FAMILIES.filter((f) => v.includes(f)) : [];
  } catch {
    return [];
  }
}

export function mutedTipCodes(families: readonly CoachTipFamily[]): ReadonlySet<string> {
  return new Set(families.flatMap((f) => TIP_CODES[f]));
}
