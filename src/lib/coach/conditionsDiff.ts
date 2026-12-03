/**
 * Conditions de la référence comparées à celles du moment (module pur).
 *
 * `staleness.ts` décide seulement si la réf reste une cible absolue ; ce module
 * **explique** au pilote ce qui diffère et dans quel sens, pour qu'il ne prenne
 * pas pour une erreur de pilotage un écart qui vient des conditions :
 *  - plus dur : plus d'essence (voiture plus lourde), piste plus mouillée,
 *    pneus plus usés ;
 *  - plus facile : l'inverse ;
 *  - neutre (« différent ») : températures de piste et d'air, composé, vent —
 *    l'effet dépend de la voiture et du circuit, on ne prétend pas le connaître.
 *
 * Chaque écart reçoit un palier 1 (petit) à 3 (grand) selon des seuils fixes.
 * Une donnée absente (0 / vide côté réf ancienne) ne produit jamais de ligne.
 */

export interface ConditionsSnapshot {
  trackTemp: number;
  airTemp: number;
  /** Humidité de la trajectoire (0-1). */
  wetness: number;
  /** Carburant à bord (L). */
  fuel: number;
  compoundF: string;
  compoundR: string;
  /** Gomme restante moyenne des 4 pneus (%, 0 = inconnu). */
  tyreLeft: number;
  /** Vent (km/h, comme `LiveWeather.wind_speed`) et cap (degrés, 0-360). */
  windSpeed: number;
  windDir: number;
}

export type ConditionsField = "trackTemp" | "airTemp" | "fuel" | "wetness" | "tyres" | "compound" | "wind";
/** Effet sur le chrono du moment, comparé à la réf. */
export type ConditionsEffect = "harder" | "easier" | "neutral";

export interface ConditionsRow {
  field: ConditionsField;
  /** Sens de l'écart (+1 = plus que la réf, −1 = moins) ; 0 pour le composé. */
  sign: 1 | -1 | 0;
  /** Écart absolu, dans l'unité du champ (°C, L, %, km/h). */
  amount: number;
  tier: 1 | 2 | 3;
  effect: ConditionsEffect;
}

export type ConditionsVerdict = "none" | "harder" | "easier" | "mixed" | "different";

export interface ConditionsDiff {
  rows: ConditionsRow[];
  verdict: ConditionsVerdict;
  /** Palier le plus fort (0 = rien). */
  maxTier: 0 | 1 | 2 | 3;
}

/** Seuils des paliers 1/2/3 par champ (unité du champ). */
export const CONDITION_TIERS: Record<Exclude<ConditionsField, "compound">, [number, number, number]> = {
  trackTemp: [3, 6, 10],
  airTemp: [3, 6, 10],
  fuel: [10, 25, 45],
  wetness: [10, 33, 66],
  tyres: [5, 10, 20],
  wind: [10, 20, 35],
};

function tierOf(field: Exclude<ConditionsField, "compound">, amount: number): 0 | 1 | 2 | 3 {
  const [a, b, c] = CONDITION_TIERS[field];
  return amount >= c ? 3 : amount >= b ? 2 : amount >= a ? 1 : 0;
}

/** Écart angulaire (0-180°). */
export function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function diffConditions(ref: ConditionsSnapshot, cur: ConditionsSnapshot): ConditionsDiff {
  const rows: ConditionsRow[] = [];
  const add = (
    field: Exclude<ConditionsField, "compound">,
    delta: number,
    effectIfMore: ConditionsEffect,
  ) => {
    const amount = Math.abs(delta);
    const tier = tierOf(field, amount);
    if (!tier) return;
    const sign = delta > 0 ? 1 : -1;
    const effect: ConditionsEffect =
      effectIfMore === "neutral" ? "neutral" : sign > 0 ? effectIfMore : effectIfMore === "harder" ? "easier" : "harder";
    rows.push({ field, sign, amount, tier, effect });
  };
  if (ref.trackTemp > 0 && cur.trackTemp > 0) add("trackTemp", cur.trackTemp - ref.trackTemp, "neutral");
  if (ref.airTemp !== 0 && cur.airTemp !== 0) add("airTemp", cur.airTemp - ref.airTemp, "neutral");
  if (ref.fuel > 0 && cur.fuel > 0) add("fuel", cur.fuel - ref.fuel, "harder");
  add("wetness", (cur.wetness - ref.wetness) * 100, "harder");
  // Moins de gomme restante = pneus plus usés = plus dur.
  if (ref.tyreLeft > 0 && cur.tyreLeft > 0) add("tyres", ref.tyreLeft - cur.tyreLeft, "harder");
  if (ref.windSpeed > 0 || cur.windSpeed > 0) {
    const speedGap = Math.abs(cur.windSpeed - ref.windSpeed);
    // Un vent tourné de plus de 45° change les lignes droites où il aide ou freine.
    const turned = ref.windSpeed >= 10 && cur.windSpeed >= 10 && angleGap(ref.windDir, cur.windDir) > 45;
    const tier = Math.max(tierOf("wind", speedGap), turned ? 1 : 0) as 0 | 1 | 2 | 3;
    if (tier) {
      rows.push({
        field: "wind",
        sign: cur.windSpeed >= ref.windSpeed ? 1 : -1,
        amount: Math.round(speedGap),
        tier,
        effect: "neutral",
      });
    }
  }
  const compoundChanged =
    (ref.compoundF && cur.compoundF && ref.compoundF !== cur.compoundF) ||
    (ref.compoundR && cur.compoundR && ref.compoundR !== cur.compoundR);
  if (compoundChanged) rows.push({ field: "compound", sign: 0, amount: 0, tier: 2, effect: "neutral" });

  rows.sort((a, b) => b.tier - a.tier);
  const harder = rows.some((r) => r.effect === "harder");
  const easier = rows.some((r) => r.effect === "easier");
  const verdict: ConditionsVerdict = !rows.length
    ? "none"
    : harder && easier
      ? "mixed"
      : harder
        ? "harder"
        : easier
          ? "easier"
          : "different";
  const maxTier = (rows.length ? Math.max(...rows.map((r) => r.tier)) : 0) as 0 | 1 | 2 | 3;
  return { rows, verdict, maxTier };
}

/** Lecture tolérante des conditions rangées dans `meta_json` d'une réf. */
export function conditionsFromMeta(metaJson: string): ConditionsSnapshot {
  let m: Record<string, unknown> = {};
  try {
    m = JSON.parse(metaJson) as Record<string, unknown>;
  } catch {
    /* méta illisible → rien à comparer */
  }
  const num = (k: string) => (typeof m[k] === "number" && Number.isFinite(m[k]) ? (m[k] as number) : 0);
  const str = (k: string) => (typeof m[k] === "string" ? (m[k] as string) : "");
  return {
    trackTemp: num("trackTemp"),
    airTemp: num("airTemp"),
    wetness: num("wetness"),
    fuel: num("fuelAtStart"),
    compoundF: str("compoundF"),
    compoundR: str("compoundR"),
    tyreLeft: num("tyreLeft"),
    windSpeed: num("windSpeed"),
    windDir: num("windDir"),
  };
}

/** Clé de phrase (i18n `coach.cond_*`) d'une ligne : champ + sens. */
export function rowPhraseKey(r: ConditionsRow): string {
  if (r.field === "compound") return "cond_compound";
  return `cond_${r.field}_${r.sign > 0 ? "more" : "less"}`;
}

/** Valeur dite pour une ligne (arrondie « radio »). */
export function rowAmount(r: ConditionsRow): number {
  return Math.round(r.amount);
}
