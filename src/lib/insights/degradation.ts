/**
 * Dégradation des pneus sur un relais (module pur).
 *
 * Le chrono d'un tour mêle deux effets qui se compensent : la voiture s'allège en
 * brûlant son carburant (plus rapide) et les pneus s'usent (plus lent). Pour voir
 * l'usure seule, on ramène chaque tour au poids du réservoir le plus bas du relais :
 * chrono corrigé = chrono − effet par litre (`fuelSPerL`) × (carburant au départ du tour − minimum).
 *
 * Puis :
 *  - tours écartés : tour de sortie (1ᵉʳ du relais), tours par les stands, sans temps,
 *    pic isolé (plus lent de `SPIKE_S` que ses deux voisins : trafic, faute) ;
 *  - pente = régression linéaire sur les `LINEAR_SHARE` premiers tours propres (la
 *    partie régulière, avant une éventuelle falaise) → s perdues par tour ;
 *  - falaise = dans la 2ᵉ moitié du relais, deux tours propres de suite à plus de
 *    `CLIFF_S` au-dessus de la droite ;
 *  - fiable à partir de `RELIABLE_LAPS` tours propres.
 */

export interface DegLap {
  /** Numéro du tour dans la séance. */
  lap: number;
  /** Chrono (s) ; 0 = sans temps. */
  time: number;
  /** Carburant au départ du tour (L), null si inconnu. */
  fuel: number | null;
  /** Tour passé par la voie des stands. */
  pit: boolean;
  /** Usure moyenne restante des pneus à la fin du tour (%), null si inconnue. */
  wear?: number | null;
}

export interface DegResult {
  /** Tours du relais. */
  n: number;
  /** Tours propres retenus. */
  clean: number;
  reliable: boolean;
  /** Secondes perdues par tour à poids constant (null : pas assez de tours). */
  rate: number | null;
  /** Écart-type des résidus de la droite (s). */
  rmse: number | null;
  /** Premier tour de la falaise (numéro de séance), null si aucune. */
  cliffLap: number | null;
  /** Usure restante au moment de la falaise (%), si connue. */
  cliffWear: number | null;
  /** Perte au-dessus de la droite au tour de la falaise (s). */
  cliffLossS: number | null;
}

/**
 * Effet du poids du carburant sur le chrono (s par litre) : ordre de grandeur classique
 * de 0,03 s par kg et par tour, × 0,74 kg/L d'essence, sur un circuit de 5 km. L'effet se
 * paie à chaque mètre : il suit la longueur du tour (audit 2026-12-22, C-05).
 */
export const FUEL_S_PER_L = 0.022;
const FUEL_REF_M = 5000;

/** Effet du carburant sur un circuit donné (s/L par tour) ; longueur inconnue : 5 km. */
export function fuelSPerL(trackM: number | null | undefined): number {
  return trackM != null && trackM > 500 && trackM < 30_000 ? (FUEL_S_PER_L * trackM) / FUEL_REF_M : FUEL_S_PER_L;
}
export const SPIKE_S = 1.0;
export const CLIFF_S = 0.6;
export const LINEAR_SHARE = 0.6;
export const RELIABLE_LAPS = 5;

function regression(xs: number[], ys: number[]): { a: number; b: number } | null {
  const n = xs.length;
  if (n < 2) return null;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
  }
  if (sxx <= 1e-9) return null;
  const a = sxy / sxx;
  return { a, b: my - a * mx };
}

export function analyzeStint(laps: readonly DegLap[], sPerL = FUEL_S_PER_L): DegResult {
  const out: DegResult = { n: laps.length, clean: 0, reliable: false, rate: null, rmse: null, cliffLap: null, cliffWear: null, cliffLossS: null };
  const fuels = laps.map((l) => l.fuel).filter((f): f is number => f != null && f >= 0);
  const minFuel = fuels.length ? Math.min(...fuels) : null;
  const pts = laps.map((l, i) => {
    const corr = l.time > 0 ? l.time - (minFuel != null && l.fuel != null ? sPerL * (l.fuel - minFuel) : 0) : null;
    return { i, lap: l.lap, y: corr, wear: l.wear ?? null, ok: corr != null && !l.pit && i > 0 };
  });
  const cand = pts.filter((p) => p.ok);
  // Pic isolé : plus lent que ses deux voisins propres de plus de SPIKE_S.
  for (let j = 1; j < cand.length - 1; j++) {
    const y0 = cand[j - 1].y!;
    const y1 = cand[j].y!;
    const y2 = cand[j + 1].y!;
    if (y1 - y0 > SPIKE_S && y1 - y2 > SPIKE_S) cand[j].ok = false;
  }
  const fit = cand.filter((p) => p.ok);
  out.clean = fit.length;
  out.reliable = fit.length >= RELIABLE_LAPS;
  if (fit.length < 3) return out;
  const k = Math.max(3, Math.ceil(LINEAR_SHARE * fit.length));
  const lin = fit.slice(0, k);
  const r = regression(lin.map((p) => p.i), lin.map((p) => p.y!)) ?? regression(fit.map((p) => p.i), fit.map((p) => p.y!));
  if (!r) return out;
  out.rate = Math.round(r.a * 1000) / 1000;
  const res = lin.map((p) => p.y! - (r.a * p.i + r.b));
  out.rmse = Math.round(Math.sqrt(res.reduce((s, x) => s + x * x, 0) / res.length) * 1000) / 1000;
  if (!out.reliable) return out;
  const mid = (fit[0].i + fit[fit.length - 1].i) / 2;
  for (let j = 0; j < fit.length - 1; j++) {
    const p = fit[j];
    if (p.i < mid) continue;
    const r0 = p.y! - (r.a * p.i + r.b);
    const q = fit[j + 1];
    const r1 = q.y! - (r.a * q.i + r.b);
    if (r0 > CLIFF_S && r1 > CLIFF_S) {
      out.cliffLap = p.lap;
      out.cliffWear = p.wear;
      out.cliffLossS = Math.round(r0 * 10) / 10;
      break;
    }
  }
  return out;
}
