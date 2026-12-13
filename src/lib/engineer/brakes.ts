/**
 * Plage de fonctionnement des disques selon la classe (module pur).
 * Sources (recherche du 06/10/2026, cf. SUIVI) :
 *  - Brembo, 24 h du Mans 2025 : Hypercar et LMP2 = carbone, 250–850 °C ;
 *    LMGT3 = fonte, 250–750 °C. LMP3 = acier imposé (règlement LMP3 art. 12.3).
 *  - Seuils par matériau d'un ingénieur vocal communautaire : fonte course
 *    « chaud » au-delà de 700 °C, carbone au-delà de 1 200 °C.
 * La moyenne restant sous les pics, son dépassement du HAUT de la plage de
 * fonctionnement signale une vraie surchauffe, pas un gros freinage.
 * Classe inconnue (GTE, autres) : 750 °C, valeur d'origine.
 */

import { radioClass } from "./text";

/** Bas de la plage de fonctionnement (°C) : en dessous, les disques sont froids. */
export const BRAKE_COLD_C = 250;

export function brakeAvgLimits(vehicleClass: string): { hot: number; rearm: number } {
  const cls = radioClass(vehicleClass);
  if (cls === "Hypercar" || cls === "LMP2") return { hot: 850, rearm: 800 }; // carbone
  return { hot: 750, rearm: 700 }; // fonte/acier (LMP3, GT3) et repli
}

// ── Surchauffe par essieu, confirmée sur deux tours ──────────────────────────

/** Marge au-dessus du haut de plage pour la médiane d'un tour (°C). */
export const BRAKE_AXLE_MARGIN_C = 25;
/** Tours consécutifs au-dessus pour annoncer. */
export const BRAKE_AXLE_LAPS = 2;
/** Échantillons minimum dans un tour pour le juger. */
const BRAKE_AXLE_MIN_SAMPLES = 20;

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Freins par essieu : sur chaque tour, la médiane du disque le plus chaud de l'essieu
 * (gauche ou droite). Au-dessus du haut de plage + 25 °C deux tours de suite, l'essieu
 * surchauffe vraiment (pas un gros freinage isolé) ; on dit lequel, donc quelles écopes
 * ouvrir. Réarmé quand l'essieu repasse sous le haut de plage. Tours aux stands ignorés.
 */
export class BrakeAxleWatcher {
  private samples: [number[], number[]] = [[], []];
  private hotLaps = [0, 0];
  private said = [false, false];

  reset(): void {
    this.samples = [[], []];
    this.hotLaps = [0, 0];
    this.said = [false, false];
  }

  /** Trame en piste : températures des 4 disques (AVG, AVD, ARG, ARD). */
  frame(temps: number[]): void {
    if (temps.length !== 4) return;
    const ok = (x: number) => x > 0 && x < 2000;
    const f = [temps[0], temps[1]].filter(ok);
    const r = [temps[2], temps[3]].filter(ok);
    if (f.length) this.samples[0].push(Math.max(...f));
    if (r.length) this.samples[1].push(Math.max(...r));
  }

  /** Tour bouclé (`pitted` : passé par les stands) : essieux qui viennent d'être confirmés. */
  lap(limits: { hot: number }, pitted: boolean): ("front" | "rear")[] {
    const out: ("front" | "rear")[] = [];
    for (const a of [0, 1]) {
      const s = this.samples[a];
      if (pitted || s.length < BRAKE_AXLE_MIN_SAMPLES) {
        this.hotLaps[a] = 0;
        continue;
      }
      const m = median(s);
      if (m > limits.hot + BRAKE_AXLE_MARGIN_C) this.hotLaps[a]++;
      else {
        this.hotLaps[a] = 0;
        if (m < limits.hot) this.said[a] = false;
      }
      if (this.hotLaps[a] >= BRAKE_AXLE_LAPS && !this.said[a]) {
        this.said[a] = true;
        out.push(a === 0 ? "front" : "rear");
      }
    }
    this.samples = [[], []];
    return out;
  }
}
