/**
 * Contrôle d'un arrêt aux stands : les pneus prévus ont-ils été changés ? (module pur)
 *
 * À l'entrée des stands, on note la gomme restante de chaque roue et ce que demande le
 * menu des stands (pneus changés ou non). À la sortie, une roue dont la gomme a bondi
 * d'au moins `JUMP_PCT` a été changée ; une roue stable à `STABLE_PCT` près est restée.
 * Si le menu demandait un changement qui n'a pas eu lieu, on le dit : le pilote repart
 * sinon sur un pneu usé sans le savoir.
 */

import { MIXED, NO_CHANGE, NOT_AVAILABLE } from "@/lib/pitMenuText";

export const JUMP_PCT = 8;
export const STABLE_PCT = 2;
/** Délai après la sortie avant de juger (la gomme lue doit être à jour), s. */
export const SETTLE_S = 3;

/** Roues : avant gauche, avant droit, arrière gauche, arrière droit. */
export type Expect = (boolean | null)[];

const WHEELS = ["FL", "FR", "RL", "RR"] as const;

/**
 * Ce que le menu des stands demande pour chaque roue (true = changer, false = garder,
 * null = on ne sait pas). Lit les lignes « TIRES », « FRONT TIRES », « FL TIRE »…
 */
export function expectedChanges(menu: readonly { name: string; text: string }[] | null | undefined): Expect {
  const out: Expect = [null, null, null, null];
  if (!menu) return out;
  for (const m of menu) {
    const name = m.name.toUpperCase();
    if (!/TIRE|TYRE/.test(name) || /PRESS/.test(name)) continue;
    // Libellés traduits par le jeu (« Aucun changement », « Keine Veränderung »…) ;
    // « Pneus mixtes » : ce sont les lignes par roue qui décident.
    if (!m.text || NOT_AVAILABLE.test(m.text) || MIXED.test(m.text)) continue;
    const change = !NO_CHANGE.test(m.text.trim());
    const set = (idx: number[]) => idx.forEach((i) => (out[i] = change));
    const one = WHEELS.findIndex((w) => new RegExp(`\\b${w}\\b`).test(name));
    if (one >= 0) set([one]);
    else if (/FRONT/.test(name)) set([0, 1]);
    else if (/REAR/.test(name)) set([2, 3]);
    else if (/LEFT/.test(name)) set([0, 2]);
    else if (/RIGHT/.test(name)) set([1, 3]);
    else if (out.every((x) => x === null)) set([0, 1, 2, 3]);
  }
  return out;
}

/** Roues demandées mais non changées (indices), et roues changées constatées. */
export function judgeStop(before: number[], after: number[], expect: Expect): { missed: number[]; changed: number[] } {
  const missed: number[] = [];
  const changed: number[] = [];
  for (let i = 0; i < 4; i++) {
    const d = after[i] - before[i];
    if (d >= JUMP_PCT) changed.push(i);
    else if (Math.abs(d) <= STABLE_PCT && expect[i] === true && before[i] < 100 - JUMP_PCT) missed.push(i);
  }
  return { missed, changed };
}

export interface StopFrame {
  t: number;
  inPits: boolean;
  wear: number[] | null;
  menu: readonly { name: string; text: string }[] | null;
}

/** Suit les arrêts ; renvoie un verdict une fois par arrêt, quand il y a quelque chose à dire. */
export class StopChecker {
  private entry: { wear: number[]; expect: Expect } | null = null;
  private exitAt: number | null = null;
  private wasIn = false;

  reset(): void {
    this.entry = null;
    this.exitAt = null;
    this.wasIn = false;
  }

  frame(f: StopFrame): { missed: number[]; changed: number[] } | null {
    if (f.inPits && !this.wasIn && f.wear) this.entry = { wear: [...f.wear], expect: expectedChanges(f.menu) };
    // Le menu peut changer pendant l'arrêt : on garde la dernière lecture faite aux stands.
    if (f.inPits && this.entry && f.menu) {
      const e = expectedChanges(f.menu);
      if (e.some((x) => x !== null)) this.entry.expect = e;
    }
    if (!f.inPits && this.wasIn) this.exitAt = f.t;
    this.wasIn = f.inPits;
    if (this.exitAt == null || !this.entry || f.t - this.exitAt < SETTLE_S || !f.wear) return null;
    const r = judgeStop(this.entry.wear, f.wear, this.entry.expect);
    this.entry = null;
    this.exitAt = null;
    return r;
  }
}

export const WHEEL_KEYS = WHEELS;
