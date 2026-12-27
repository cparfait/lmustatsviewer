/**
 * Zones de freinage de la communauté (D-96) : où les pilotes d'un tracé × classe commencent
 * à freiner. Une ligne par joueur, voiture et version du jeu : son tour propre le plus rapide.
 */
import type { BrakeLap } from "../../shared/src/session.js";
import type { Db } from "./db.js";
import { gameReference, latestVersion, versionsDesc } from "./gameversion.js";
import { MIN_DRIVERS } from "./racedata.js";

/** Deux débuts de freinage à moins que ça (m) du même point sont la même zone. */
const SAME_ZONE_M = 40;
/** Une zone compte si au moins cette part des pilotes y freine. */
const MIN_SHARE = 0.4;
/** Tours retenus : jusqu'à 107 % du plus rapide (au-delà, les repères ne sont plus comparables). */
const PACE_MAX = 1.07;
/** Longueur de tour tolérée autour de la médiane (un tracé modifié ne se mélange pas). */
const LENGTH_TOL = 0.01;
const MAX_DAYS = 365;

export interface DriverLap {
  install: string;
  lap_s: number;
  lap_m: number;
  zones: BrakeLap["zones"];
}

export interface BrakeZoneFigure {
  /** Début de freinage médian (m depuis la ligne), puis milieu de peloton (quarts). */
  at: number;
  early: number;
  late: number;
  /** Relâchement médian (m). */
  end: number;
  v_in: number;
  v_min: number;
  drivers: number;
}

const quantile = (xs: number[], q: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + ((s[lo + 1] ?? s[lo]) - s[lo]) * (i - lo);
};

/**
 * Regroupe les freinages par endroit : on prend le point où le plus de pilotes freinent à
 * ± `SAME_ZONE_M`, on le retire, et on recommence. Pas de chaînage de proche en proche :
 * avec beaucoup de pilotes, il finirait par souder deux virages voisins.
 */
export function groupZones(laps: DriverLap[]): BrakeZoneFigure[] {
  const need = Math.max(MIN_DRIVERS, Math.ceil(laps.length * MIN_SHARE));
  let left = laps
    .flatMap((l, driver) => l.zones.map((z) => ({ driver, z })))
    .sort((a, b) => a.z[0] - b.z[0]);
  const out: BrakeZoneFigure[] = [];
  while (left.length >= need) {
    let best: [number, number] = [0, 0];
    let bestN = 0;
    const inside = new Map<number, number>();
    let lo = 0;
    for (let hi = 0; hi < left.length; hi++) {
      inside.set(left[hi].driver, (inside.get(left[hi].driver) ?? 0) + 1);
      while (left[hi].z[0] - left[lo].z[0] > 2 * SAME_ZONE_M) {
        const d = left[lo++].driver;
        const n = inside.get(d)! - 1;
        if (n) inside.set(d, n);
        else inside.delete(d);
      }
      if (inside.size > bestN) {
        bestN = inside.size;
        best = [lo, hi];
      }
    }
    if (bestN < need) break;
    // Un pilote compte une fois par zone : son freinage le plus fort.
    const strongest = new Map<number, BrakeLap["zones"][number]>();
    for (const { driver, z } of left.slice(best[0], best[1] + 1)) {
      const prev = strongest.get(driver);
      if (!prev || z[1] - z[2] > prev[1] - prev[2]) strongest.set(driver, z);
    }
    const zs = [...strongest.values()];
    const col = (i: 0 | 1 | 2 | 3, q = 0.5) => Math.round(quantile(zs.map((z) => z[i]), q));
    const at = col(0);
    // Reste d'une zone déjà trouvée (retardataires) : pas une zone de plus.
    if (!out.some((z) => Math.abs(z.at - at) < 2 * SAME_ZONE_M && at < z.end))
      out.push({ at, early: col(0, 0.25), late: col(0, 0.75), end: col(3), v_in: col(1), v_min: col(2), drivers: zs.length });
    left = left.filter((_, i) => i < best[0] || i > best[1]);
  }
  return out.sort((a, b) => a.at - b.at);
}

export interface BrakeFigures {
  version: string | null;
  /** Pilotes retenus ; sous `min_drivers`, pas de zones. */
  drivers: number;
  min_drivers: number;
  lap_m: number | null;
  /** Repère médian : [distance m, x, z]. */
  mark: number[] | null;
  zones: BrakeZoneFigure[];
}

export async function brakeFigures(db: Db, combo: { course: string; carClass: string; car?: string; lengthM?: number }, reference?: string): Promise<BrakeFigures> {
  const all = await db.query<{ install: string; version: string; lap_s: number; lap_m: number; mark: number[]; zones: BrakeLap["zones"] }>(
    `select b.install_id as install, b.game_minor as version, b.lap_s, b.lap_m, b.mark, b.zones
     from brake_laps b join installs i on i.id = b.install_id
     where not i.hidden and lower(b.track_course) = lower($1) and b.car_class = $2
       and ($3::text is null or b.car_model = $3)
       and b.measured_on >= current_date - $4::int
     order by b.measured_on desc
     limit 5000`,
    [combo.course, combo.carClass, combo.car ?? null, MAX_DAYS],
  );
  // Un circuit de mod peut porter le nom de tracé d'un circuit du jeu : sa longueur le trahit.
  const rows = combo.lengthM ? all.filter((r) => Math.abs(Number(r.lap_m) / combo.lengthM! - 1) <= 0.025) : all;
  const version = latestVersion(rows.map((r) => r.version), reference ?? (await gameReference(db)));
  const none = { version, drivers: 0, min_drivers: MIN_DRIVERS, lap_m: null, mark: null, zones: [] };
  if (!rows.length) return none;
  const lap_m = quantile(rows.map((r) => Number(r.lap_m)), 0.5);
  // Un joueur = un tour : sa version du jeu la plus récente, puis son meilleur temps.
  const rank = new Map(versionsDesc(rows.map((r) => r.version)).map((v, i) => [v, i]));
  const mine = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    if (Math.abs(Number(r.lap_m) - lap_m) > LENGTH_TOL * lap_m) continue;
    const p = mine.get(r.install);
    if (!p || rank.get(r.version)! < rank.get(p.version)! || (r.version === p.version && Number(r.lap_s) < Number(p.lap_s))) mine.set(r.install, r);
  }
  const fastest = Math.min(...[...mine.values()].map((r) => Number(r.lap_s)));
  const laps = [...mine.values()].filter((r) => Number(r.lap_s) <= fastest * PACE_MAX).map((r) => ({ ...r, lap_s: Number(r.lap_s), lap_m: Number(r.lap_m) }));
  if (laps.length < MIN_DRIVERS) return { ...none, drivers: laps.length };
  const mark = [0, 1, 2].map((i) => Math.round(quantile(laps.map((l) => Number(l.mark[i])), 0.5)));
  return { ...none, drivers: laps.length, lap_m: Math.round(lap_m), mark, zones: groupZones(laps) };
}

/** Garde le tour s'il bat celui déjà reçu (même joueur, tracé, voiture et version du jeu). */
export async function saveBrakeLap(
  db: Db,
  key: { install: string; course: string; carClass: string; car: string; version: string; day: string },
  b: BrakeLap,
): Promise<void> {
  await db.query(
    `insert into brake_laps (install_id, track_course, car_class, car_model, game_minor, measured_on, lap_s, lap_m, mark, zones)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::real[], $10::jsonb)
     on conflict (install_id, track_course, car_class, car_model, game_minor) do update set
       measured_on = excluded.measured_on, lap_s = excluded.lap_s, lap_m = excluded.lap_m, mark = excluded.mark, zones = excluded.zones
     where excluded.lap_s <= brake_laps.lap_s`,
    [key.install, key.course, key.carClass, key.car, key.version, key.day, b.lap_s, b.lap_m, b.mark, JSON.stringify(b.zones)],
  );
}
