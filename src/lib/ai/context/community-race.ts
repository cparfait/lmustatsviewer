/**
 * Ta course comparée à celle des autres pilotes (D-93, point 10), pour le Coach IA : conso,
 * usure et arrêts d'une séance face aux chiffres de la communauté sur la même voiture.
 *
 * Même calcul que le résumé envoyé au serveur (`race_summary`, `community.rs`), sinon l'écart
 * viendrait de la méthode. Le verdict est calculé ici : le modèle le lit, il ne le déduit pas.
 */
import { community, type LapRow, type SessionDetail } from "@/lib/api";
import { communityRace, wearFor, type CommunityFigure, type CommunityRace } from "@/lib/communityRace";
import { blockStopLosses, cleanLaps } from "@/lib/debrief/compute";
import { isWetCompound } from "@/lib/engineer/tyres";
import { compoundName } from "@/lib/sessionStints";

/** Tours propres minimum pour juger conso et usure (comme à l'envoi). */
const MIN_CLEAN = 5;
/**
 * Écarts en deçà desquels on est « comme les autres ». D'une course à l'autre, un même pilote
 * varie d'environ 2 % en conso et 15 à 25 % en usure (mesuré sur de vraies courses).
 */
const SAME = { fuel: 0.05, wear: 0.2, stopS: 3 };

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/**
 * Moyenne sans les tours à part (blocage, contact). Le jeu écrit conso et gomme sur 256
 * niveaux (pas de 0,4 %) : la médiane par tour tombe sur un palier, jusqu'à 8 % d'erreur.
 */
function steadyMean(xs: number[]): number | null {
  const m = median(xs);
  if (m == null) return null;
  const kept = xs.filter((x) => m <= 0 || x <= m * 2.5);
  return kept.reduce((a, x) => a + x, 0) / kept.length;
}

/** Usure par tour de la roue la plus sollicitée, sans les tours à part ; 3 tours au moins. */
function worstWheel(drops: number[][]): number | null {
  const m = median(drops.map((d) => Math.max(...d)));
  if (m == null) return null;
  const kept = drops.filter((d) => m <= 0 || Math.max(...d) <= m * 2.5);
  if (kept.length < 3) return null;
  const v = Math.max(...[0, 1, 2, 3].map((w) => kept.reduce((a, d) => a + d[w], 0) / kept.length));
  return v > 0 ? v : null;
}

export interface OwnRace {
  cleanLaps: number;
  /** Fraction du réservoir par tour, telle que consommée dans la séance. */
  fuelPerLap: number | null;
  /** Usure par tour du pneu le plus sollicité (%), telle que mesurée dans la séance. */
  wearPerLap: number | null;
  compound: string | null;
  /** Perte de chaque arrêt (s), service compris. */
  stops: number[];
}

/** Conso, usure et arrêts du joueur. Conso et usure nulles sous la pluie ou sur trop peu de tours. */
export function ownRaceFigures(laps: LapRow[]): OwnRace {
  const clean = cleanLaps(laps);
  const stops = blockStopLosses(laps);
  const count = new Map<string, number>();
  for (const l of clean) {
    const c = compoundName(l.fcompound);
    if (c) count.set(c, (count.get(c) ?? 0) + 1);
  }
  const compound = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  const out: OwnRace = { cleanLaps: clean.length, fuelPerLap: null, wearPerLap: null, compound, stops };
  if (clean.length < MIN_CLEAN || laps.some((l) => isWetCompound(l.fcompound) || isWetCompound(l.rcompound))) return out;

  out.fuelPerLap = steadyMean(clean.map((l) => l.fuel_used ?? 0).filter((f) => f > 0 && f < 0.5));
  const byNum = new Map(laps.map((l) => [l.lap_num, l]));
  const drops: number[][] = [];
  for (const l of clean) {
    const prev = byNum.get(l.lap_num - 1);
    // Une seule gomme : l'usure de la communauté est donnée par gomme.
    if (!prev || compoundName(l.fcompound) !== compound) continue;
    const d = (["twfl", "twfr", "twrl", "twrr"] as const).map((k) =>
      prev[k] != null && l[k] != null ? (prev[k]! - l[k]!) * 100 : Number.NaN,
    );
    if (d.every((x) => x >= 0 && x < 20)) drops.push(d);
  }
  out.wearPerLap = worstWheel(drops);
  return out;
}

const multOf = (m: number) => (m > 0 && m <= 10 ? m : null);
const origin = (f: CommunityFigure) =>
  `${f.drivers} drivers, game ${f.from === f.to ? f.to : `${f.from}–${f.to}`}`;

/** Section du contexte ; "" s'il n'y a rien à comparer. */
export function summarizeCommunityRace(own: OwnRace, s: { fuel_mult: number; tire_mult: number }, race: CommunityRace | null, car: string): string {
  if (!race) return "";
  const lines: string[] = [];
  const c = race.cars.find((x) => x.car === car) ?? null;
  const rate = (label: string, mine: number, f: CommunityFigure, mult: number, same: number, digits: number, unit: string) => {
    const ref = f.value * mult;
    const d = mine / ref - 1;
    const verdict = Math.abs(d) < same ? "IN LINE with the others" : `${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? "MORE" : "LESS"} than the others`;
    lines.push(`- ${label}: you ${mine.toFixed(digits)}${unit} · community ${ref.toFixed(digits)}${unit} (${origin(f)}) → ${verdict}`);
  };
  const fuelMult = multOf(s.fuel_mult);
  if (own.fuelPerLap && c?.fuel_per_lap && fuelMult)
    rate("Fuel per clean lap (% of tank)", own.fuelPerLap * 100, { ...c.fuel_per_lap, value: c.fuel_per_lap.value * 100 }, fuelMult, SAME.fuel, 2, "%");
  const tireMult = multOf(s.tire_mult);
  const wear = own.compound ? c?.wear.find((w) => wearFor({ ...c, wear: [w] }, own.compound) != null) : undefined;
  if (own.wearPerLap && wear && tireMult)
    rate(`Wear per lap of the most worn tyre (${own.compound})`, own.wearPerLap, wear, tireMult, SAME.wear, 2, "%");
  if (own.stops.length && race.pit_loss) {
    const mine = median(own.stops)!;
    const ref = race.pit_loss.value;
    const d = mine - ref;
    const list = own.stops.length > 1 ? ` (stops: ${own.stops.map((x) => `${x.toFixed(0)}s`).join(", ")})` : "";
    const verdict = Math.abs(d) < SAME.stopS ? "IN LINE with the others" : `${Math.abs(d).toFixed(0)}s ${d > 0 ? "LONGER" : "SHORTER"} per stop than the others`;
    lines.push(`- Time lost per pit stop, service included: you ${mine.toFixed(0)}s${list} · community ${ref.toFixed(0)}s (${origin(race.pit_loss)}, all cars of the class) → ${verdict}`);
  }
  if (!lines.length) return "";
  return [
    "## Race figures vs community (same track; fuel and wear: same car, dry, at this session's multipliers)",
    ...lines,
    "How to use: the verdicts are computed by the app, never change them. Mention a figure only when it is not in line, with both numbers. " +
      "A longer stop can come from more fuel, new tyres, repairs or a penalty: never call it a driving mistake. " +
      "Lower fuel or wear can simply mean a slower pace: check the pace before praising it.",
  ].join("\n");
}

/**
 * Comparaison d'une séance ; "" en qualification, hors ligne ou sans assez de pilotes.
 * Seulement si le pilote partage ses données : sans partage (ou statut illisible), aucune comparaison.
 */
export async function buildCommunityRaceText(
  detail: SessionDetail,
  sharing: () => Promise<boolean> = () => community.status().then((st) => st.enabled),
  load: typeof communityRace = communityRace,
): Promise<string> {
  if (!(await sharing().catch(() => false))) return "";
  const s = detail.session;
  const me = detail.results.find((r) => r.is_player);
  if (!me?.car_class || /^qual/i.test(s.session_type)) return "";
  const own = ownRaceFigures(detail.laps.filter((l) => l.driver_name === me.driver_name));
  if (!own.fuelPerLap && !own.wearPerLap && !own.stops.length) return "";
  const race = await load(s.track_course || s.track, me.car_class);
  return summarizeCommunityRace(own, s, race, me.unique_car_name || me.car_type);
}
