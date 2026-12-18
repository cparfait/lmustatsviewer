/**
 * Données de course de la communauté (D-93) : perte au stand, conso et usure, regroupées
 * par circuit × classe (arrêts) ou par voiture (conso, usure).
 *
 * Fraîcheur : on part de la version du jeu la plus récente du combo et on remonte version
 * par version tant que les chiffres ne bougent pas ; on s'arrête à la première version
 * qui diffère, ou quand l'une des deux a trop peu de données pour comparer (prudence).
 * Chaque sujet a sa propre coupure : un équilibrage qui change la conso n'efface pas la
 * perte au stand. Un joueur pèse 5 séances au plus par sujet ; il faut 3 pilotes.
 */
import type { Db } from "./db.js";

/** Séances retenues par joueur et par sujet (un joueur ne fait pas la valeur). */
export const PER_DRIVER = 5;
/** Pilotes distincts minimum pour donner une valeur. */
export const MIN_DRIVERS = 3;
/** Échantillons minimum, de chaque côté, pour comparer deux versions. */
export const MIN_COMPARE = 5;
/** Écart de médiane toléré entre deux versions (au-delà : la version a changé le sujet). */
export const TOLERANCE = { pit: 0.1, fuel: 0.05, wear: 0.15 } as const;
/** La perte au stand remonte loin (les circuits changent rarement) : 12 mois au plus. */
const PIT_MAX_DAYS = 365;
/** Échantillons gardés par sujet (les plus récents). */
const MAX_SAMPLES = 200;

export interface Sample {
  version: string;
  install: string;
  value: number;
}

export const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** « 1.50 » avant « 1.42 » avant « 1.5 »… : tri numérique, la plus récente d'abord. */
export function versionsDesc(vs: Iterable<string>): string[] {
  const n = (v: string) => v.split(".").map(Number);
  return [...new Set(vs)].sort((a, b) => {
    const [a1, a2 = 0] = n(a);
    const [b1, b2 = 0] = n(b);
    return b1 - a1 || b2 - a2;
  });
}

/**
 * Remontée des versions. `samples` les plus récents d'abord. `emptyHead` : si la version
 * la plus récente n'a encore rien, on part de la précédente (perte au stand seulement).
 */
export function walkBack(
  samples: Sample[],
  latest: string,
  tol: number,
  emptyHead = false,
): { samples: Sample[]; from: string | null; to: string | null } {
  const byVersion = new Map<string, Sample[]>();
  for (const s of samples) byVersion.set(s.version, [...(byVersion.get(s.version) ?? []), s]);
  const order = versionsDesc([latest, ...byVersion.keys()]).filter((v) => versionsDesc([v, latest])[0] === latest);
  let i = 0;
  if (!byVersion.get(order[0])?.length) {
    if (!emptyHead) return { samples: [], from: null, to: null };
    while (i < order.length && !byVersion.get(order[i])?.length) i++;
    if (i >= order.length) return { samples: [], from: null, to: null };
  }
  let acc = byVersion.get(order[i])!;
  const to = order[i];
  let from = order[i];
  for (let j = i + 1; j < order.length; j++) {
    const older = byVersion.get(order[j]) ?? [];
    if (!older.length) continue;
    if (older.length < MIN_COMPARE || acc.length < MIN_COMPARE) break;
    const a = median(acc.map((s) => s.value))!;
    const b = median(older.map((s) => s.value))!;
    if (Math.abs(a - b) > tol * a) break;
    acc = acc.concat(older);
    from = order[j];
  }
  return { samples: acc, from, to };
}

/** Au plus `PER_DRIVER` séances par joueur (les plus récentes : l'entrée est triée ainsi). */
export function capPerDriver<T extends { install: string }>(rows: T[], per = PER_DRIVER): T[] {
  const seen = new Map<string, number>();
  return rows.filter((r) => {
    const n = seen.get(r.install) ?? 0;
    seen.set(r.install, n + 1);
    return n < per;
  });
}

/**
 * Perte au stand regroupée : écarte les arrêts loin de la médiane (réparations, pénalité,
 * pause au box), garde la médiane du reste. Même règle que l'historique du joueur dans l'app.
 */
export function pooledLoss(values: number[]): number | null {
  const m = median(values);
  if (m == null) return null;
  const kept = values.filter((v) => v >= m * 0.6 && v <= m * 1.5);
  return kept.length >= 2 ? median(kept) : null;
}

export interface Figure {
  value: number;
  samples: number;
  drivers: number;
  /** Versions du jeu couvertes (de → à). */
  from: string;
  to: string;
}

function figure(w: { samples: Sample[]; from: string | null; to: string | null }, value: number | null): Figure | null {
  const drivers = new Set(w.samples.map((s) => s.install)).size;
  if (value == null || drivers < MIN_DRIVERS || !w.from || !w.to) return null;
  return { value: Math.round(value * 1000) / 1000, samples: w.samples.length, drivers, from: w.from, to: w.to };
}

interface Row {
  install: string;
  version: string;
  car: string;
  wet: boolean;
  recent: boolean;
  stops: number[];
  fuel: number | null;
  wear: number | null;
  compound: string | null;
}

/** Ramené au multiplicateur x1 (conso et usure sont proportionnelles au multiplicateur). */
const atX1 = (v: number | null, mult: number | null) => (v == null ? null : mult != null && mult > 0 ? v / mult : v);

export interface RaceFigures {
  version: string | null;
  pit_loss: Figure | null;
  cars: { car: string; fuel_per_lap: Figure | null; wear: ({ compound: string } & Figure)[] }[];
}

/**
 * Chiffres d'un tracé × classe. Le tracé suffit (le jeu en direct ne donne que lui) ;
 * comparaison sans casse.
 */
export async function raceFigures(db: Db, combo: { course: string; carClass: string }): Promise<RaceFigures> {
  const rows = (
    await db.query<{
      install_id: string; game_minor: string; car_model: string; wet: boolean; recent: boolean;
      stops: number[]; fuel_per_lap: number | null; wear_per_lap: number | null;
      fuel_mult: number | null; tire_mult: number | null; compound: string | null;
    }>(
      `select s.install_id, s.game_minor, s.car_model, s.wet, s.played_on >= current_date - $3::int as recent,
              r.stops, r.fuel_per_lap, r.wear_per_lap, r.fuel_mult, r.tire_mult, r.compound
       from race_data r
       join sessions s on s.id = r.session_id
       join installs i on i.id = s.install_id
       where not i.hidden and s.status <> 'hidden'
         and lower(s.track_course) = lower($1) and s.car_class = $2
       order by s.played_on desc, s.id desc
       limit 20000`,
      [combo.course, combo.carClass, PIT_MAX_DAYS],
    )
  ).map<Row>((r) => ({
    install: r.install_id,
    version: r.game_minor,
    car: r.car_model,
    wet: r.wet,
    recent: r.recent,
    stops: (r.stops ?? []).map(Number),
    fuel: atX1(r.fuel_per_lap, r.fuel_mult),
    wear: atX1(r.wear_per_lap, r.tire_mult),
    compound: r.compound,
  }));
  const latest = versionsDesc(rows.map((r) => r.version))[0] ?? null;
  if (!latest) return { version: null, pit_loss: null, cars: [] };

  // Arrêts : une valeur par arrêt, 5 séances par joueur, 12 mois.
  const pitRows = capPerDriver(rows.filter((r) => r.recent && r.stops.length));
  const pitSamples = pitRows.flatMap((r) => r.stops.map((v) => ({ version: r.version, install: r.install, value: v }))).slice(0, MAX_SAMPLES);
  const pitWalk = walkBack(pitSamples, latest, TOLERANCE.pit, true);
  const pit_loss = figure(pitWalk, pooledLoss(pitWalk.samples.map((s) => s.value)));

  // Conso et usure : par voiture, sur le sec ; l'usure par gomme.
  const cars: RaceFigures["cars"] = [];
  for (const car of [...new Set(rows.map((r) => r.car))].sort()) {
    const dry = rows.filter((r) => r.car === car && !r.wet);
    const fuelSamples = capPerDriver(dry.filter((r) => r.fuel != null))
      .slice(0, MAX_SAMPLES)
      .map((r) => ({ version: r.version, install: r.install, value: r.fuel! }));
    const fuelWalk = walkBack(fuelSamples, latest, TOLERANCE.fuel);
    const fuel_per_lap = figure(fuelWalk, median(fuelWalk.samples.map((s) => s.value)));
    const wear: RaceFigures["cars"][number]["wear"] = [];
    for (const compound of [...new Set(dry.map((r) => r.compound).filter((c): c is string => !!c))].sort()) {
      const ws = capPerDriver(dry.filter((r) => r.compound === compound && r.wear != null))
        .slice(0, MAX_SAMPLES)
        .map((r) => ({ version: r.version, install: r.install, value: r.wear! }));
      const ww = walkBack(ws, latest, TOLERANCE.wear);
      const f = figure(ww, median(ww.samples.map((s) => s.value)));
      if (f) wear.push({ compound, ...f });
    }
    if (fuel_per_lap || wear.length) cars.push({ car, fuel_per_lap, wear });
  }
  return { version: latest, pit_loss, cars };
}
