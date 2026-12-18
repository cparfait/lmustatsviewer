/**
 * Durée d'un arrêt selon ce qu'on y fait (module pur).
 *
 * Arrêt immobile ≈ fixe + carburant × s/L + pneus × s/pneu. Le jeu recalcule la durée
 * prévue (`pitStopLength`, écran des stands) à chaque changement du menu : chaque
 * lecture (litres demandés, pneus changés, durée) est un point de mesure. Une
 * régression à trois coefficients, bornés à des valeurs plausibles, en tire le modèle
 * de la voiture. La perte totale d'un arrêt = temps de voie (mesuré) + cette durée.
 *
 * Mieux : le jeu donne ses **règles d'arrêt** pour la voiture (`pitStopTimes`) ;
 * quand on les connaît, la durée en découle exactement (`rulesStop`) et la
 * régression ne sert plus que de repli.
 */

import { GALLON_RX, litresFromGallons } from "@/lib/units";
import type { RestPitRules } from "@/lib/api";

export interface StopSample {
  litres: number;
  tyres: number;
  seconds: number;
}

export interface StopModel {
  fixedS: number;
  perLitreS: number;
  perTyreS: number;
  n: number;
  /** Règles du jeu : prioritaires sur les coefficients ci-dessus. */
  rules?: RestPitRules;
}

/**
 * Durée d'arrêt selon les règles du jeu. Les opérations « concurrentes » se
 * chevauchent (la plus longue compte), les autres s'ajoutent — vérifié sur
 * `pitstop-estimate` (réparation 25 s + max(carburant 2,15, énergie 1,10) = 27,15 s).
 * Délais aléatoires du jeu ignorés (quelques secondes au plus).
 */
export function rulesStop(r: RestPitRules, litres: number | null, tyres: number, energy: number | null = null): number {
  const t = Math.max(0, Math.min(4, Math.round(tyres)));
  const parts: { s: number; concurrent: boolean }[] = [];
  if ((litres ?? 0) > 0 && r.fuel_rate > 0) parts.push({ s: r.fuel_insert_s + litres! / r.fuel_rate, concurrent: r.fuel_concurrent });
  if ((energy ?? 0) > 0 && r.energy_rate) parts.push({ s: r.energy_insert_s + energy! / r.energy_rate, concurrent: r.energy_concurrent });
  if (t > 0) parts.push({ s: t <= 2 ? r.two_tyres_s : r.four_tyres_s, concurrent: r.tyres_concurrent });
  const sum = parts.filter((p) => !p.concurrent).reduce((a, p) => a + p.s, 0);
  const overlap = Math.max(0, ...parts.filter((p) => p.concurrent).map((p) => p.s));
  return Math.round((sum + overlap) * 10) / 10;
}

/** Modèle issu des règles du jeu (coefficients indicatifs pour l'affichage). */
export function rulesModel(r: RestPitRules): StopModel {
  return { fixedS: r.fuel_insert_s, perLitreS: r.fuel_rate > 0 ? 1 / r.fuel_rate : 0, perTyreS: r.four_tyres_s / 4, n: 0, rules: r };
}

export const FIXED_RANGE: [number, number] = [0, 30];
export const PER_LITRE_RANGE: [number, number] = [0, 1.5];
export const PER_TYRE_RANGE: [number, number] = [0, 15];
export const MIN_SAMPLES = 3;
export const KEEP_SAMPLES = 40;

const clamp = (x: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, x));

/** Litres demandés d'après le libellé du menu (« 45.0L », « +20 L », « 45 litres », « 11.9gal »). */
export function litresFromText(text: string): number | null {
  const gal = GALLON_RX.exec(text);
  if (gal) return litresFromGallons(Number(gal[1].replace(",", ".")));
  const m = /(\d+(?:[.,]\d+)?)\s*(?:l\b|litres?|liters?)/i.exec(text);
  return m ? Number(m[1].replace(",", ".")) : null;
}

/** Résout un système 3×3 (Cramer) ; null si dégénéré. */
function solve3(a: number[][], b: number[]): number[] | null {
  const det = (m: number[][]) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(a);
  if (Math.abs(d) < 1e-9) return null;
  return [0, 1, 2].map((k) => det(a.map((row, i) => row.map((v, j) => (j === k ? b[i] : v)))) / d);
}

/** Modèle tiré des mesures ; null s'il en manque ou si elles ne varient pas assez. */
export function fitStopModel(samples: readonly StopSample[]): StopModel | null {
  const s = samples.filter((x) => x.seconds > 0 && x.seconds < 300 && x.litres >= 0 && x.tyres >= 0 && x.tyres <= 4);
  if (s.length < MIN_SAMPLES) return null;
  const varL = new Set(s.map((x) => Math.round(x.litres))).size > 1;
  const varT = new Set(s.map((x) => x.tyres)).size > 1;
  // Normal equations sur [1, L, T].
  const cols = (x: StopSample) => [1, varL ? x.litres : 0, varT ? x.tyres : 0];
  const a = [0, 1, 2].map(() => [0, 0, 0]);
  const b = [0, 0, 0];
  for (const x of s) {
    const c = cols(x);
    for (let i = 0; i < 3; i++) {
      b[i] += c[i] * x.seconds;
      for (let j = 0; j < 3; j++) a[i][j] += c[i] * c[j];
    }
  }
  if (!varL) a[1][1] = 1;
  if (!varT) a[2][2] = 1;
  const r = solve3(a, b);
  if (!r) return null;
  return {
    fixedS: Math.round(clamp(r[0], FIXED_RANGE) * 10) / 10,
    perLitreS: Math.round(clamp(r[1], PER_LITRE_RANGE) * 1000) / 1000,
    perTyreS: Math.round(clamp(r[2], PER_TYRE_RANGE) * 10) / 10,
    n: s.length,
  };
}

/** `energy` : fraction du plein d'énergie virtuelle remise (0-1), voitures concernées. */
export function predictStop(m: StopModel, litres: number | null, tyres: number, energy: number | null = null): number {
  if (m.rules) return rulesStop(m.rules, litres, tyres, energy);
  return m.fixedS + m.perLitreS * Math.max(0, litres ?? 0) + m.perTyreS * Math.max(0, Math.min(4, tyres));
}

/** Ajoute une mesure si elle diffère de la dernière (le menu a changé). */
export function addSample(list: readonly StopSample[], x: StopSample): StopSample[] {
  const last = list[list.length - 1];
  if (last && last.litres === x.litres && last.tyres === x.tyres && Math.abs(last.seconds - x.seconds) < 0.05) return list as StopSample[];
  return [...list, x].slice(-KEEP_SAMPLES);
}
