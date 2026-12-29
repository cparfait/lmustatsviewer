/**
 * Essai de réglage dit à la radio (module pur) : verdict au chrono (`chassis/trial.ts`),
 * complété par l'effet mesuré sur la voiture (`chassis/effect.ts`), ou ce qu'il manque.
 *
 * - Annonce : une seule fois par essai (ancien → nouveau setup), au tour où le verdict tombe,
 *   hors course. Un nouvel essai réarme. Un essai pas tranché attend des tours en plus, puis
 *   se dit une fois comme tel ; un verdict net peut encore suivre.
 * - Question (« le réglage marche ? ») : le verdict, sinon les tours propres qui manquent,
 *   sinon « pas de changement de réglage à comparer ».
 *
 * L'effet choisi va dans le sens du verdict (mieux → un effet favorable ; pire → un
 * effet défavorable) ; un effet contraire au chrono n'est pas dit, il brouillerait la phrase.
 * À chrono égal, n'importe quel effet net est dit : c'est alors la seule différence.
 */

import type { Tr } from "@/i18n";
import { LAPS_PER_SIDE, type TrialProgress, type TrialVerdict } from "@/lib/chassis/trial";
import { GOOD_EFFECTS, type ChassisEffect } from "@/lib/chassis/effect";

/** Dixièmes dits pour un écart de chrono (au moins 1). */
const tenths = (s: number) => Math.max(1, Math.round(Math.abs(s) * 10));

/** Effet à citer avec ce verdict, ou null. */
export function effectFor(outcome: TrialVerdict["outcome"], effects: readonly ChassisEffect[]): ChassisEffect | null {
  if (outcome === "better") return effects.find((e) => GOOD_EFFECTS.has(e)) ?? null;
  if (outcome === "worse") return effects.find((e) => !GOOD_EFFECTS.has(e)) ?? null;
  return effects[0] ?? null;
}

/** Phrase du verdict (gabarit à variantes « a | b | c », tiré par l'appelant). */
export function trialLine(t: Tr, v: TrialVerdict, effects: readonly ChassisEffect[]): string {
  // Écart plus petit que la dispersion des tours : ni « mieux » ni « pareil ».
  if (v.unsure) return t("live.spTrialUnsure");
  const fx = effectFor(v.outcome, effects);
  const key = v.outcome === "better" ? "spTrialBetter" : v.outcome === "worse" ? "spTrialWorse" : "spTrialSame";
  // Pluriel porté par `count` (« 1 dixième », « 3 dixièmes »).
  const vars = { count: tenths(v.delta) };
  return fx ? t(`live.${key}Fx`, { ...vars, fx: t(`live.trialFx_${fx}`) }) : t(`live.${key}`, vars);
}

/** Réponse à « le nouveau réglage marche ? ». */
export function trialAnswer(t: Tr, v: TrialVerdict | null, p: TrialProgress | null, effects: readonly ChassisEffect[]): string {
  if (v) return trialLine(t, v, effects);
  if (!p) return t("live.spTrialNone");
  // Trop peu de tours propres avec l'ancien setup : le chrono ne départagera jamais.
  if (p.needBefore > 0) {
    const fx = effects[0];
    return fx ? t("live.spTrialNoBaseFx", { fx: t(`live.trialFx_${fx}`) }) : t("live.spTrialNoBase");
  }
  return t("live.spTrialPending", { count: Math.max(1, p.needAfter) });
}

/** Tours propres avec le nouveau réglage avant de dire que rien ne départage. */
const UNSURE_LAPS = 2 * LAPS_PER_SIDE;

/** Annonce du verdict, une fois par essai. */
export class TrialAnnouncer {
  private said = "";
  private unsureSaid = "";

  /** Texte à dire maintenant, ou null (déjà dit, ou pas de verdict). */
  next(t: Tr, v: TrialVerdict | null, effects: readonly ChassisEffect[]): string | null {
    if (!v) return null;
    const key = `${v.from}→${v.to}`;
    if (key === this.said) return null;
    if (v.unsure) {
      if (v.lapsAfter < UNSURE_LAPS || this.unsureSaid === key) return null;
      this.unsureSaid = key;
      return trialLine(t, v, effects);
    }
    this.said = key;
    return trialLine(t, v, effects);
  }

  reset(): void {
    this.said = "";
    this.unsureSaid = "";
  }
}
