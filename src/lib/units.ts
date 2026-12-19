/**
 * Unités d'affichage (D-97, module pur) : métrique ou impérial, comme dans le jeu.
 *
 * **Tout est calculé, enregistré et envoyé en métrique** (km/h, m, °C, L, kPa) ; seul ce
 * qui est montré, saisi ou dit passe par ici. LMU a deux réglages séparés : la vitesse
 * (`Speed Units`) et le reste (`Measurement Units`), d'où les deux drapeaux.
 * Gallons américains et °F : mêmes conversions que l'interface du jeu.
 */

/** Réglage du joueur, pour la vitesse et pour le reste : celui du jeu (défaut), ou imposé. */
export type UnitChoice = "game" | "metric" | "imperial";

/** Unités en service. */
export interface Units {
  /** Vitesses en mph. */
  mph: boolean;
  /** Distances, températures, volumes et pressions en impérial. */
  imperial: boolean;
}

/**
 * Grandeur convertie : `temp` = température, `dtemp` = écart de température ; `sayDist` =
 * distance dite (pieds arrondis comme à la radio) ; `perVol` = par litre ; `volRate` et
 * `perLap` : volumes fins (L/s, L par tour).
 */
export type UnitKind =
  | "speed"
  | "dist"
  | "sayDist"
  | "km"
  | "mm"
  | "temp"
  | "dtemp"
  | "vol"
  | "perLap"
  | "perVol"
  | "pressure";

export const KMH_PER_MPH = 1.609344;
export const M_PER_FT = 0.3048;
export const GAL_PER_L = 0.264172;
export const KPA_PER_PSI = 6.894757;

export const METRIC: Units = { mph: false, imperial: false };

let active: Units = METRIC;
const listeners = new Set<() => void>();

export const activeUnits = (): Units => active;

/** Pose les unités de cette fenêtre. Vrai si elles ont changé. */
export function setUnits(u: Units): boolean {
  if (u.mph === active.mph && u.imperial === active.imperial) return false;
  active = { mph: !!u.mph, imperial: !!u.imperial };
  listeners.forEach((f) => f());
  return true;
}

export function onUnitsChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function parseUnitChoice(raw: string | null | undefined): UnitChoice {
  return raw === "metric" || raw === "imperial" ? raw : "game";
}

/** Réglages lus dans le jeu : `speedKph` faux = mph, `measurement` 1 = impérial. */
export interface GameUnits {
  speedKph: boolean | null | undefined;
  measurement: number | null | undefined;
}

/** Unités du jeu ; un réglage illisible garde la dernière valeur connue. */
export const gameUnits = (g: GameUnits, last: Units): Units => ({
  mph: g.speedKph == null ? last.mph : !g.speedKph,
  imperial: g.measurement == null ? last.imperial : g.measurement === 1,
});

/** Unités en service : deux choix séparés, comme dans LMU (vitesse, et tout le reste). */
export const resolveUnits = (speed: UnitChoice, rest: UnitChoice, game: Units): Units => ({
  mph: speed === "game" ? game.mph : speed === "imperial",
  imperial: rest === "game" ? game.imperial : rest === "imperial",
});

/** Cette grandeur est-elle convertie avec ces unités ? */
export const converts = (kind: UnitKind, u: Units = active): boolean => (kind === "speed" ? u.mph : u.imperial);

/** Pieds dits à la radio : au pied près sous 15, à 5 près sous 60, puis à la dizaine. */
function sayFeet(ft: number): number {
  const a = Math.abs(ft);
  const step = a < 15 ? 1 : a < 60 ? 5 : 10;
  return Math.sign(ft) * Math.round(a / step) * step;
}

/** Valeur métrique → valeur à montrer. */
export function toUnit(kind: UnitKind, v: number, u: Units = active): number {
  if (!converts(kind, u)) return v;
  switch (kind) {
    case "speed":
      return v / KMH_PER_MPH;
    case "dist":
      return v / M_PER_FT;
    case "sayDist":
      return sayFeet(v / M_PER_FT);
    case "km":
      return v / KMH_PER_MPH;
    case "mm":
      return v / 25.4;
    case "temp":
      return v * 1.8 + 32;
    case "dtemp":
      return v * 1.8;
    case "vol":
    case "perLap":
      return v * GAL_PER_L;
    case "perVol":
      return v / GAL_PER_L;
    case "pressure":
      return v / KPA_PER_PSI;
  }
}

/** Valeur saisie dans l'unité montrée → métrique. */
export function fromUnit(kind: UnitKind, v: number, u: Units = active): number {
  if (!converts(kind, u)) return v;
  if (kind === "temp") return (v - 32) / 1.8;
  return v / toUnit(kind === "sayDist" ? "dist" : kind, 1, u);
}

const NAMES: Record<Exclude<UnitKind, "perVol">, [metric: string, imperial: string]> = {
  speed: ["km/h", "mph"],
  dist: ["m", "ft"],
  sayDist: ["m", "ft"],
  km: ["km", "mi"],
  mm: ["mm", "in"],
  temp: ["°C", "°F"],
  dtemp: ["°C", "°F"],
  vol: ["L", "gal"],
  perLap: ["L", "gal"],
  pressure: ["kPa", "psi"],
};

/** Symbole de l'unité montrée. */
export function unitName(kind: Exclude<UnitKind, "perVol">, u: Units = active): string {
  return NAMES[kind][converts(kind, u) ? 1 : 0];
}

/** Décimales à montrer : une unité plus grande (gallon, psi, pouce) en demande davantage. */
export function unitDigits(kind: UnitKind, digits: number, u: Units = active): number {
  if (!converts(kind, u)) return digits;
  if (kind === "vol" || kind === "pressure") return Math.max(1, digits);
  if (kind === "perLap" || kind === "mm") return Math.max(2, digits);
  return digits;
}

/** Nombre converti, sans unité. */
export function unitNum(kind: UnitKind, v: number, digits = 0, u: Units = active): string {
  return toUnit(kind, v, u).toFixed(unitDigits(kind, digits, u));
}

/** Nombre converti et son unité (« 212 km/h », « 132 mph », « 85°F »). */
export function fmtUnit(kind: Exclude<UnitKind, "perVol">, v: number, digits = 0, u: Units = active): string {
  const name = unitName(kind, u);
  return `${unitNum(kind, v, digits, u)}${name.startsWith("°") ? "" : " "}${name}`;
}

/** Litres d'un texte du jeu qui affiche des gallons (« 10.6gal/18 laps »), sinon inchangé. */
export const GALLON_RX = /(\d+(?:[.,]\d+)?)\s*(?:gal(?:lons?)?|g)(?![a-z])/i;
export const litresFromGallons = (gal: number): number => gal / GAL_PER_L;
