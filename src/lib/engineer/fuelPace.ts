/**
 * Rythme à masse égale : une voiture plus lourde d'essence tourne plus lentement. Pour
 * comparer deux tours (le dernier et le meilleur), on retire ce que pèse l'écart
 * d'essence entre leurs départs, sinon des pneus encore bons passent pour usés en
 * début de relais, et un meilleur tour fait à vide passe pour inatteignable.
 */

import { fuelSPerL } from "@/lib/insights/degradation";

/** Tours gardés. */
const KEEP = 40;

interface FuelLap {
  time: number;
  /** Essence au départ du tour (L). */
  fuel: number;
  clean: boolean;
  /** Tours faits sur ces pneus au début du tour ; null si inconnu. */
  tyreAge: number | null;
}

/** Tours propres nécessaires pour mesurer l'effet du poids. */
const LEARN_MIN = 10;
/** Essence et âge des pneus trop liés (relais simples) : les deux effets sont inséparables. */
const MAX_CORR = 0.85;

/**
 * Effet du poids d'essence mesuré ici (s/L), par régression du chrono sur l'essence et l'âge
 * des pneus (audit 2026-12-22, A-08). Dans un relais simple, l'essence baisse au rythme où
 * les pneus s'usent : rien ne les sépare, on rend null et la valeur théorique reste. Il faut
 * des pneus gardés à un arrêt ou des pleins différents. Résultat retenu seulement s'il est
 * net (erreur type ≤ 30 %) et plausible (0,5 à 2 fois la théorie).
 */
export function learnFuelEffect(laps: readonly { time: number; fuel: number; tyreAge: number | null }[], theory: number): number | null {
  const all = laps.filter((l): l is { time: number; fuel: number; tyreAge: number } => l.tyreAge != null && l.time > 0);
  if (all.length < LEARN_MIN) return null;
  // Tours ralentis (trafic, faute) : au-delà de 102 % du médian.
  const sorted = all.map((l) => l.time).sort((a, b) => a - b);
  const med = sorted[sorted.length >> 1];
  const x = all.filter((l) => l.time < med * 1.02);
  const n = x.length;
  if (n < LEARN_MIN) return null;
  const mean = (f: (l: (typeof x)[number]) => number) => x.reduce((s, l) => s + f(l), 0) / n;
  const [mf, ma, mt] = [mean((l) => l.fuel), mean((l) => l.tyreAge), mean((l) => l.time)];
  let [ff, aa, fa, ft, at, tt] = [0, 0, 0, 0, 0, 0];
  for (const l of x) {
    const [f, a, t] = [l.fuel - mf, l.tyreAge - ma, l.time - mt];
    ff += f * f; aa += a * a; fa += f * a; ft += f * t; at += a * t; tt += t * t;
  }
  if (!(ff > 0) || !(aa > 0) || Math.abs(fa) / Math.sqrt(ff * aa) > MAX_CORR) return null;
  const det = ff * aa - fa * fa;
  const bf = (ft * aa - at * fa) / det;
  const ba = (at * ff - ft * fa) / det;
  const rss = Math.max(0, tt - bf * ft - ba * at);
  const se = Math.sqrt(((rss / (n - 3)) * aa) / det);
  return bf > theory * 0.5 && bf < theory * 2 && se <= bf * 0.3 ? bf : null;
}

export class FuelPaceTracker {
  private laps: FuelLap[] = [];
  private startFuel: number | null = null;
  private startAge: number | null = null;
  private rubber: number | null = null;

  reset(): void {
    this.laps = [];
    this.startFuel = null;
    this.startAge = null;
    this.rubber = null;
  }

  /** Tours propres mesurés. */
  count(): number {
    return this.laps.filter((l) => l.clean).length;
  }

  /**
   * Tour bouclé : son chrono, l'essence à la ligne (qui devient le départ du suivant)
   * et s'il est représentatif (ni tour de sortie, ni passage aux stands). `rubberLeft` :
   * gomme restante moyenne (%), qui donne l'âge des pneus.
   */
  push(time: number, fuelNow: number, clean: boolean, rubberLeft: number | null = null): void {
    if (this.startFuel != null && time > 0 && fuelNow >= 0 && this.startFuel >= fuelNow) {
      this.laps.push({ time, fuel: this.startFuel, clean, tyreAge: this.startAge });
      if (this.laps.length > KEEP) this.laps.shift();
    }
    this.startFuel = fuelNow >= 0 ? fuelNow : null;
    // Âge des pneus : il repart de zéro quand la gomme remonte (pneus changés).
    if (rubberLeft == null) this.startAge = null;
    else if (this.rubber == null || rubberLeft > this.rubber + 1) this.startAge = 0;
    else this.startAge = (this.startAge ?? 0) + 1;
    this.rubber = rubberLeft;
  }

  /**
   * Ce que l'écart d'essence explique entre le dernier tour et le meilleur tour propre
   * (s ; positif = le dernier était plus lourd). null tant que l'un des deux manque.
   */
  massPenalty(trackM?: number | null): number | null {
    const last = this.laps[this.laps.length - 1];
    const clean = this.laps.filter((l) => l.clean);
    if (!last || !clean.length) return null;
    const best = clean.reduce((a, b) => (b.time < a.time ? b : a));
    const theory = fuelSPerL(trackM);
    const perL = learnFuelEffect(clean, theory) ?? theory;
    return Math.round((last.fuel - best.fuel) * perL * 1000) / 1000;
  }
}
