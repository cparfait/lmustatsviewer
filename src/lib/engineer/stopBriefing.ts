/**
 * Annonce de l'arrêt à l'entrée de la voie des stands (module pur) : durée prévue
 * par le jeu (`pitStopLength`, écran des stands) et ce que l'équipe va faire
 * (réparations, pneus, carburant ou énergie), d'après le menu tel qu'il est réglé.
 *
 * Le jeu recalcule la durée à chaque changement du menu ; on la lit au moment où
 * la voiture entre dans la voie, menu figé en pratique. Un menu vide donne ~2 s :
 * sous `MIN_STOP_S` on ne dit rien (simple passage, pénalité, menu non lu).
 */

import { isTyreFit, MIXED, NO_CHANGE, NOT_AVAILABLE, REPAIR_ALL, REPAIR_BODY } from "@/lib/pitMenuText";

export const MIN_STOP_S = 4;

export type StopTask = "repair" | "tyres4" | "tyres2" | "fuel" | "energy";

export interface StopBriefing {
  seconds: number;
  tasks: StopTask[];
}

type Line = { name: string; text: string };

const set = (text: string) => {
  const v = text.trim();
  return !!v && !NO_CHANGE.test(v) && !NOT_AVAILABLE.test(v);
};

/** Ce que le menu fait faire, dans l'ordre où l'ingénieur le dit. */
export function stopTasks(menu: readonly Line[]): StopTask[] {
  const out: StopTask[] = [];
  const dmg = menu.find((m) => /damage|repair|dégât|répar/i.test(m.name));
  if (dmg && (REPAIR_ALL.test(dmg.text) || REPAIR_BODY.test(dmg.text))) out.push("repair");

  const tyres = menu.filter((m) => /tire|tyre|pneu/i.test(m.name) && !/press/i.test(m.name));
  const global = tyres.find((m) => /^(tires|tyres|pneus):?$/i.test(m.name.trim()));
  let n = 0;
  if (global && isTyreFit(global.text) && !MIXED.test(global.text)) n = 4;
  else {
    const wheels = tyres.filter((m) => /^(fl|fr|rl|rr)\b/i.test(m.name.trim()));
    const axles = tyres.filter((m) => m !== global && /^(f|r|front|rear)\b/i.test(m.name.trim()));
    n = wheels.length ? wheels.filter((m) => isTyreFit(m.text)).length : axles.filter((m) => isTyreFit(m.text)).length * 2;
  }
  if (n >= 3) out.push("tyres4");
  else if (n > 0) out.push("tyres2");

  const energy = menu.find((m) => /virtual energy|énergie virtuelle/i.test(m.name));
  const fuel = menu.find((m) => /^fuel:?$/i.test(m.name.trim()) || /^carburant:?$/i.test(m.name.trim()));
  if (energy && set(energy.text)) out.push("energy");
  else if (fuel && set(fuel.text)) out.push("fuel");
  return out;
}

/** « réparations, quatre pneus et carburant » (mots `live.stopWork_*`), ou "". */
export function stopWorkText(tasks: readonly StopTask[], t: (key: string) => string): string {
  const ws = tasks.map((k) => t(`live.stopWork_${k}`));
  return ws.length > 1 ? `${ws.slice(0, -1).join(", ")}${t("live.stopWorkAnd")}${ws[ws.length - 1]}` : (ws[0] ?? "");
}

/** Annonce à faire, ou null (durée inconnue ou trop courte pour un vrai arrêt). */
export function stopBriefing(seconds: number | null | undefined, menu: readonly Line[] | null | undefined): StopBriefing | null {
  if (seconds == null || !isFinite(seconds) || seconds < MIN_STOP_S) return null;
  return { seconds: Math.round(seconds), tasks: stopTasks(menu ?? []) };
}

/**
 * Une seule annonce par passage : dès que la voiture est engagée vers son box
 * (`pit_state` 2 entrée ou 3 arrêt) ; réarmé une fois ressortie (état 0 hors des stands).
 */
export class StopBriefGate {
  private done = false;
  /** Vrai tant que l'annonce est due (la durée peut manquer un instant : on réessaie). */
  update(pitState: number, inPits: boolean): boolean {
    if (pitState === 2 || pitState === 3) return !this.done;
    if (!inPits && pitState === 0) this.done = false;
    return false;
  }
  /** L'annonce est partie : plus rien jusqu'au prochain passage. */
  markDone() {
    this.done = true;
  }
  reset() {
    this.done = false;
  }
}
