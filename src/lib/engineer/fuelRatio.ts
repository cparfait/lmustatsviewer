/**
 * Ratio d'essence du menu des stands (module pur).
 *
 * Sur les voitures à énergie virtuelle (Hypercar, LMGT3), le menu des stands a une
 * ligne « FUEL RATIO: » : les litres d'essence embarqués par % d'énergie. Si ce
 * ratio est plus bas que ce que la voiture consomme vraiment, **l'essence lâche avant
 * l'énergie** : panne sèche avec de l'énergie dans la batterie virtuelle.
 *
 * Mesure en piste, tour par tour hors stands :
 *   k = litres consommés / % d'énergie consommée
 * Il faut au moins `MEASURE_MIN_ENERGY` d'énergie consommée pour que la mesure vaille,
 * et un résultat plausible (`RATIO_PLAUSIBLE`). Le ratio conseillé est k + `RATIO_MARGIN`.
 *
 * Unité vérifiée dans l'interface du jeu (`UI.zip`, écran des stands) : essence
 * embarquée = % d'énergie demandé × ratio, donc le ratio est en litres par % d'énergie.
 */

/** Ratios plausibles (en dehors : mesure faussée, ravitaillement manqué…). */
export const RATIO_PLAUSIBLE: readonly [number, number] = [0.5, 1.5];
/** Marge ajoutée au ratio mesuré pour le ratio conseillé. */
export const RATIO_MARGIN = 0.03;
/** Énergie consommée minimale (0-1) avant de croire la mesure. */
export const MEASURE_MIN_ENERGY = 0.08;
/** Au-dessus de k + cette valeur, le ratio fait porter de l'essence pour rien. */
export const RATIO_HIGH_EXCESS = 0.1;

/** Premier nombre d'un texte du menu (« 1.02 », « 1,02 », « x1.05 »), dans [0,3 ; 3]. */
export function parseRatio(text: string | null | undefined): number | null {
  const m = /(\d+(?:[.,]\d+)?)/.exec(text ?? "");
  if (!m) return null;
  const v = Number(m[1].replace(",", "."));
  return Number.isFinite(v) && v >= 0.3 && v <= 3 ? v : null;
}

/** Ligne « ratio » du menu des stands (nom + valeur courante), si la voiture en a une. */
export function findRatioLine(menu: readonly { name: string; text: string }[] | null | undefined): {
  name: string;
  ratio: number;
} | null {
  for (const it of menu ?? []) {
    if (!/ratio/i.test(it.name)) continue;
    const ratio = parseRatio(it.text);
    if (ratio != null) return { name: it.name, ratio };
  }
  return null;
}

/** Mesure du rapport essence / énergie sur les tours bouclés hors stands. */
export class FuelRatioMeter {
  private last: { fuel: number; energy: number } | null = null;
  private accFuel = 0;
  private accEnergy = 0;

  reset(): void {
    this.last = null;
    this.accFuel = 0;
    this.accEnergy = 0;
  }

  /** Le prochain tour repart d'une nouvelle base (passage aux stands, ravitaillement). */
  rebase(): void {
    this.last = null;
  }

  /**
   * À chaque tour bouclé : essence (L), réservoir (L), énergie (0-1). Un tour où
   * l'un des deux a monté (ravitaillement) est ignoré.
   */
  lap(fuelL: number, capacityL: number, energy: number): void {
    if (!(capacityL > 0) || !(fuelL >= 0) || !(energy > 0)) {
      this.last = null;
      return;
    }
    const prev = this.last;
    this.last = { fuel: fuelL, energy };
    if (!prev) return;
    // Litres consommés et % d'énergie consommée.
    const dF = prev.fuel - fuelL;
    const dE = (prev.energy - energy) * 100;
    if (dF <= 0 || dE <= 0) return;
    this.accFuel += dF;
    this.accEnergy += dE;
  }

  /** Ratio mesuré, s'il est assez sûr. */
  get k(): number | null {
    if (this.accEnergy < MEASURE_MIN_ENERGY * 100) return null;
    const k = this.accFuel / this.accEnergy;
    return k >= RATIO_PLAUSIBLE[0] && k <= RATIO_PLAUSIBLE[1] ? k : null;
  }
}

export type RatioVerdict =
  | { kind: "ok" }
  /** Ratio trop bas : l'essence lâchera avant l'énergie. */
  | { kind: "low"; need: number }
  /** Ratio bien trop haut : de l'essence portée pour rien. */
  | { kind: "high"; need: number };

/** Ratio conseillé : k + marge, arrondi au centième supérieur. */
export function neededRatio(k: number): number {
  return Math.ceil((k + RATIO_MARGIN) * 100 - 1e-6) / 100;
}

/** Compare le ratio du menu au ratio mesuré. */
export function ratioVerdict(menu: number, k: number): RatioVerdict {
  const need = neededRatio(k);
  if (menu < k - 0.005) return { kind: "low", need };
  if (menu > k + RATIO_HIGH_EXCESS) return { kind: "high", need };
  return { kind: "ok" };
}

/**
 * Tours d'avance de l'énergie sur l'essence, pour un relais à plein : avec
 * `energyLapsFull` tours d'énergie, l'essence ne tient que menu / k de ce relais.
 */
export function lapsShort(menu: number, k: number, energyLapsFull: number): number {
  if (!(k > 0) || !(energyLapsFull > 0) || menu >= k) return 0;
  return Math.max(0, Math.floor(energyLapsFull * (1 - menu / k)));
}

/** Index de l'option du menu la plus basse ≥ `need` (sinon la plus haute). */
export function pickRatioOption(options: readonly string[], need: number): number | null {
  let best: { i: number; v: number } | null = null;
  let top: { i: number; v: number } | null = null;
  options.forEach((o, i) => {
    const v = parseRatio(o);
    if (v == null) return;
    if (!top || v > top.v) top = { i, v };
    if (v >= need - 1e-6 && (!best || v < best.v)) best = { i, v };
  });
  const pick = (best ?? top) as { i: number; v: number } | null;
  return pick ? pick.i : null;
}

/** Ratio mesuré gardé par voiture et circuit (il sert sur la grille de la course). */
const STORE_KEY = "lmu.fuelRatio";

export function loadRatio(combo: string): number | null {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Record<string, number>;
    const v = all[combo];
    return typeof v === "number" && v >= RATIO_PLAUSIBLE[0] && v <= RATIO_PLAUSIBLE[1] ? v : null;
  } catch {
    return null;
  }
}

export function saveRatio(combo: string, k: number): void {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Record<string, number>;
    all[combo] = Math.round(k * 1000) / 1000;
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
  } catch {
    /* stockage indisponible : la mesure reste en mémoire */
  }
}

/** Ratio dit à la radio : deux décimales, virgule hors anglais (« 1,05 »). */
export function fmtRatio(v: number, lang: string): string {
  const s = v.toFixed(2);
  return lang.startsWith("en") ? s : s.replace(".", ",");
}

/**
 * Surveillance du ratio pendant une course : la mesure, et un verdict dit une seule
 * fois par valeur du menu (un nouveau réglage du menu réarme l'annonce).
 */
export class FuelRatioCaller {
  readonly meter = new FuelRatioMeter();
  private said = "";
  /** Vérification de la grille déjà faite pour cette séance. */
  gridDone = false;

  reset(): void {
    this.meter.reset();
    this.said = "";
    this.gridDone = false;
  }

  check(menu: number | null, k: number | null): (Exclude<RatioVerdict, { kind: "ok" }> & { menu: number }) | null {
    if (menu == null || k == null) return null;
    const v = ratioVerdict(menu, k);
    if (v.kind === "ok") {
      this.said = "";
      return null;
    }
    const key = `${v.kind}:${menu}`;
    if (key === this.said) return null;
    this.said = key;
    return { ...v, menu };
  }
}
