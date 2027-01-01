/**
 * Consigne « s'il pleut, pneus pluie » dont la condition est arrivée : ce que l'ingénieur dit,
 * et le réglage à écrire **après** le « oui » (D-42, D-144). Lit le menu du jeu, n'y écrit rien.
 */

import type { TFunction } from "i18next";
import type { LiveData } from "@/lib/api";
import type { Plan } from "./conditionalOrder";
import { orderSize } from "./pitRequest";
import { changesLabel, preparePitOrderFrom, type PitChange } from "./pitVoice";

/** Mêmes règles de radio que les alertes « préviens-moi » (`watch:`). */
const PLAN_KEY = "watch:plan:";
export const isPlanKey = (key: string): boolean => key.startsWith(PLAN_KEY);

export interface PlanOffer {
  id: number;
  key: string;
  text: string;
  /** Vide : simple rappel (écritures coupées, menu illisible, « on rentre »). */
  changes: PitChange[];
  notes?: string;
}

export async function preparePlanOffer(
  plan: Plan,
  data: LiveData | null,
  t: TFunction,
  o: { gameWrites: boolean; reserveLaps: number },
): Promise<PlanOffer> {
  const now = t(`live.planNow_${plan.cond}`);
  const sized = orderSize(plan.order) > 0;
  const prep = o.gameWrites && sized
    ? await preparePitOrderFrom(plan.order, data, plan.norm, t, { allowed: true, reserveLaps: o.reserveLaps, lang: plan.lang }).catch(() => null)
    : null;
  if (!prep?.changes?.length)
    return { id: plan.id, key: `${PLAN_KEY}say`, text: t("live.vPlanRemind", { now, what: plan.said }), changes: [] };
  return { id: plan.id, key: `${PLAN_KEY}ask`, text: t("live.vPlanAsk", { now, what: changesLabel(prep.changes, t) }), changes: prep.changes, notes: prep.notes };
}
