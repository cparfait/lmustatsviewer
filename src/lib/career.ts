/**
 * Carrière et saison (module pur) : bilan d'une période, temps forts, défaut
 * récurrent.
 */

import type { CareerRace } from "@/lib/api";

export type OnlineFilter = "all" | "online" | "offline";

export interface CareerFilter {
  online: OnlineFilter;
  /** Classe (vide = toutes). */
  cls: string;
  /** Bornes en epoch secondes (incluses), null = sans borne. */
  from: number | null;
  to: number | null;
}

/**
 * Année ouverte d'office : la dernière où l'on a couru. Prendre l'année du calendrier vidait la
 * page chaque 1er janvier (audit 2027-01-01, S-1). Heure locale, comme les dates affichées.
 */
export function lastSeason(races: readonly Pick<CareerRace, "timestamp">[], now = new Date()): number {
  const last = races.reduce((m, r) => Math.max(m, r.timestamp), 0);
  return (last > 0 ? new Date(last * 1000) : now).getFullYear();
}

/** Bornes d'une année (epoch secondes, heure locale) ; « all » = sans borne. */
export function seasonBounds(year: string): { from: number | null; to: number | null } {
  if (year === "all") return { from: null, to: null };
  const y = Number(year);
  return { from: new Date(y, 0, 1).getTime() / 1000, to: new Date(y + 1, 0, 1).getTime() / 1000 - 1 };
}

export const isFinished = (r: CareerRace) => /finished/i.test(r.finish_status);
/**
 * Abandon = statut « DNF » du jeu seul (D-102), comme le profil (`queries.rs`). Une
 * disqualification, un changement de pilote ou une course sans statut n'en sont pas.
 */
export const isDnf = (r: CareerRace) => r.finish_status === "DNF";

export function filterRaces(races: CareerRace[], f: CareerFilter): CareerRace[] {
  return races.filter(
    (r) =>
      (f.online === "all" || (f.online === "online") === r.online) &&
      (!f.cls || r.car_class === f.cls) &&
      (f.from == null || r.timestamp >= f.from) &&
      (f.to == null || r.timestamp <= f.to),
  );
}

export interface Summary {
  races: number;
  tracks: number;
  wins: number;
  podiums: number;
  /** Meilleur résultat en classe (le plus récent à égalité). */
  best: CareerRace | null;
  /** Courses terminées / courses (0-1). */
  finishRate: number;
  /** Places gagnées en classe par course terminée (grille − arrivée), null sans grille. */
  gainedPerRace: number | null;
  /** Progression : position relative dans la classe (0 = 1er), début vs fin de période. */
  progress: { before: number; after: number } | null;
}

/** Position relative en classe : 0 = vainqueur, 1 = dernier. */
const rel = (r: CareerRace) => (r.class_size > 1 ? (r.class_position - 1) / (r.class_size - 1) : 0);

/** Fenêtre de comparaison de la progression (courses). */
export const PROGRESS_WINDOW = 5;

export function summarize(races: CareerRace[]): Summary {
  const fin = races.filter(isFinished);
  let best: CareerRace | null = null;
  for (const r of fin) if (r.class_position > 0 && (!best || r.class_position <= best.class_position)) best = r;
  const withGrid = fin.filter((r) => r.class_grid_pos > 0 && r.class_position > 0);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const ranked = fin.filter((r) => r.class_position > 0);
  const progress =
    ranked.length >= PROGRESS_WINDOW * 2
      ? { before: avg(ranked.slice(0, PROGRESS_WINDOW).map(rel)), after: avg(ranked.slice(-PROGRESS_WINDOW).map(rel)) }
      : null;
  return {
    races: races.length,
    tracks: new Set(races.map((r) => r.track)).size,
    wins: fin.filter((r) => r.class_position === 1).length,
    podiums: fin.filter((r) => r.class_position >= 1 && r.class_position <= 3).length,
    best,
    finishRate: races.length ? fin.length / races.length : 0,
    gainedPerRace: withGrid.length ? avg(withGrid.map((r) => r.class_grid_pos - r.class_position)) : null,
    progress,
  };
}

export type Highlight =
  | { kind: "bestFinish"; race: CareerRace }
  | { kind: "mostGained"; race: CareerRace; places: number }
  | { kind: "longest"; race: CareerRace }
  | { kind: "win"; race: CareerRace };

/** 3 ou 4 faits marquants de la période (pas de chiffre inventé : tout vient des courses). */
export function highlights(races: CareerRace[]): Highlight[] {
  const fin = races.filter(isFinished);
  const out: Highlight[] = [];
  const lastWin = [...fin].reverse().find((r) => r.class_position === 1);
  if (lastWin) out.push({ kind: "win", race: lastWin });
  const s = summarize(races);
  if (s.best && s.best.class_position > 1) out.push({ kind: "bestFinish", race: s.best });
  let gained: { race: CareerRace; places: number } | null = null;
  for (const r of fin) {
    const g = r.class_grid_pos > 0 && r.class_position > 0 ? r.class_grid_pos - r.class_position : 0;
    if (g > 0 && (!gained || g >= gained.places)) gained = { race: r, places: g };
  }
  if (gained && gained.places >= 2) out.push({ kind: "mostGained", ...gained });
  const longest = fin.reduce<CareerRace | null>((a, r) => (!a || r.laps > a.laps ? r : a), null);
  if (longest && longest.laps > 0) out.push({ kind: "longest", race: longest });
  return out.slice(0, 4);
}

/** Défaut récurrent : assez de courses, et le défaut revient souvent. */
export const RECURRING_MIN_RACES = 5;
export const RECURRING_SHARE = 0.3;

export type Recurring = { kind: "dnf"; share: number } | { kind: "lostPlaces"; share: number };

export function recurring(races: CareerRace[]): Recurring | null {
  if (races.length < RECURRING_MIN_RACES) return null;
  const dnf = races.filter(isDnf).length / races.length;
  if (dnf >= RECURRING_SHARE) return { kind: "dnf", share: dnf };
  const fin = races.filter((r) => isFinished(r) && r.class_grid_pos > 0 && r.class_position > 0);
  if (fin.length >= RECURRING_MIN_RACES) {
    const lost = fin.filter((r) => r.class_position - r.class_grid_pos >= 2).length / fin.length;
    if (lost >= RECURRING_SHARE) return { kind: "lostPlaces", share: lost };
  }
  return null;
}
