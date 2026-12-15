/** Vitesse de pointe du joueur : tour en cours, dernier tour, séance (module pur). */

/** Au-delà (km/h), trame aberrante. */
const MAX_KMH = 450;

export class TopSpeed {
  private lap = -1;
  private cur = 0;
  /** Pointe du dernier tour bouclé (km/h) ; 0 = inconnue. */
  last = 0;
  /** Pointe de la séance (km/h) ; 0 = inconnue. */
  best = 0;

  reset(): void {
    this.lap = -1;
    this.cur = 0;
    this.last = 0;
    this.best = 0;
  }

  push(lap: number, kmh: number): void {
    if (lap !== this.lap) {
      this.last = this.lap >= 0 && lap === this.lap + 1 ? this.cur : 0;
      this.lap = lap;
      this.cur = 0;
    }
    if (!isFinite(kmh) || kmh <= 0 || kmh > MAX_KMH) return;
    this.cur = Math.max(this.cur, kmh);
    this.best = Math.max(this.best, kmh);
  }
}
