/**
 * Verdict automatique d'un essai de réglage (module pur).
 *
 * Quand le setup chargé change en cours de séance, on compare les tours propres faits
 * avec l'ancien et avec le nouveau : moyenne des 3 meilleurs de chaque côté. Plus
 * rapide d'au moins 0,05 s = mieux ; plus lent d'au moins 0,2 s = pire ; entre les
 * deux = pareil (l'écart est dans la dispersion normale d'un pilote). Il faut au
 * moins 3 tours propres de chaque côté.
 */

export interface LapRecord {
  lap: number;
  /** Temps du tour (s). */
  time: number;
  /** Clé du setup chargé pendant ce tour. */
  setup: string;
  /** Tour propre : ni entrée ni sortie des stands, temps lisible. */
  clean: boolean;
}

export type TrialOutcome = "better" | "same" | "worse";

export interface TrialVerdict {
  from: string;
  to: string;
  /** Moyenne des meilleurs tours avant / après (s). */
  before: number;
  after: number;
  /** Après − avant (s) : négatif = plus rapide. */
  delta: number;
  outcome: TrialOutcome;
  lapsBefore: number;
  lapsAfter: number;
}

export const LAPS_PER_SIDE = 3;
export const BETTER_S = 0.05;
export const WORSE_S = 0.2;
/** Un tour à plus de 7 % du meilleur du même setup est un tour à part (trafic, faute). */
const OUTLIER = 1.07;

function bestMean(times: number[]): number {
  const s = [...times].sort((a, b) => a - b).slice(0, LAPS_PER_SIDE);
  return s.reduce((a, b) => a + b, 0) / s.length;
}

function cleanTimes(laps: LapRecord[]): number[] {
  const t = laps.filter((l) => l.clean && l.time > 0).map((l) => l.time);
  if (!t.length) return [];
  const best = Math.min(...t);
  return t.filter((x) => x <= best * OUTLIER);
}

export function outcomeOf(delta: number): TrialOutcome {
  if (delta <= -BETTER_S) return "better";
  if (delta >= WORSE_S) return "worse";
  return "same";
}

/** Essai en cours : tours propres déjà faits avec l'ancien et le nouveau réglage. */
export interface TrialProgress {
  from: string;
  to: string;
  lapsBefore: number;
  lapsAfter: number;
  /** Tours propres qu'il manque encore avec le nouveau réglage. */
  needAfter: number;
  /** Tours propres qui ont manqué avec l'ancien réglage : jamais rattrapés, pas de verdict au chrono. */
  needBefore: number;
}

/** Dernier changement de setup et tours propres de chaque côté, même sans verdict. */
export function trialProgress(laps: LapRecord[]): TrialProgress | null {
  if (laps.length < 2) return null;
  const ordered = [...laps].sort((a, b) => a.lap - b.lap);
  const to = ordered[ordered.length - 1].setup;
  let i = ordered.length - 1;
  while (i >= 0 && ordered[i].setup === to) i--;
  if (i < 0) return null;
  const from = ordered[i].setup;
  let j = i;
  while (j >= 0 && ordered[j].setup === from) j--;
  const after = cleanTimes(ordered.slice(i + 1)).length;
  const before = cleanTimes(ordered.slice(j + 1, i + 1)).length;
  return { from, to, lapsBefore: before, lapsAfter: after, needAfter: Math.max(0, LAPS_PER_SIDE - after), needBefore: Math.max(0, LAPS_PER_SIDE - before) };
}

/** Verdict du dernier changement de setup, ou null s'il manque des tours. */
export function trialVerdict(laps: LapRecord[]): TrialVerdict | null {
  if (laps.length < 2) return null;
  const ordered = [...laps].sort((a, b) => a.lap - b.lap);
  const to = ordered[ordered.length - 1].setup;
  let i = ordered.length - 1;
  while (i >= 0 && ordered[i].setup === to) i--;
  if (i < 0) return null;
  const from = ordered[i].setup;
  let j = i;
  while (j >= 0 && ordered[j].setup === from) j--;
  const after = cleanTimes(ordered.slice(i + 1));
  const before = cleanTimes(ordered.slice(j + 1, i + 1));
  if (after.length < LAPS_PER_SIDE || before.length < LAPS_PER_SIDE) return null;
  const b = bestMean(before);
  const a = bestMean(after);
  const delta = Math.round((a - b) * 1000) / 1000;
  return { from, to, before: b, after: a, delta, outcome: outcomeOf(delta), lapsBefore: before.length, lapsAfter: after.length };
}
