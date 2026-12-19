/**
 * Anecdotes de carrière (section Saison du Profil), calculées en Rust
 * (`career_facts.rs`) sur la base locale. Ici : appel et mise en forme des
 * paramètres de chaque phrase.
 */

import { invoke } from "@tauri-apps/api/core";
import type { OnlineFilter } from "@/lib/career";
import { activeUnits, toUnit, type Units } from "@/lib/units";

export type CareerFactKind =
  | "mostRegular"
  | "cleanStreak"
  | "bestComeback"
  | "favoriteTrack"
  | "favoriteCar"
  | "distance"
  | "busiestDay";

export interface CareerFact {
  kind: CareerFactKind;
  session_id: number | null;
  timestamp: number;
  track: string;
  text: string;
  value: number;
  value2: number;
}

export interface FactQuery {
  from: number | null;
  to: number | null;
  online: OnlineFilter;
  cls: string;
}

export const getCareerFacts = (q: FactQuery) =>
  invoke<CareerFact[]>("get_career_facts", {
    from: q.from,
    to: q.to,
    online: q.online === "all" ? null : q.online === "online",
    carClass: q.cls || null,
  });

/** Ordre d'affichage (les plus parlantes d'abord). */
export const FACT_ORDER: CareerFactKind[] = [
  "bestComeback",
  "cleanStreak",
  "mostRegular",
  "favoriteTrack",
  "favoriteCar",
  "distance",
  "busiestDay",
];

export function sortFacts(facts: CareerFact[]): CareerFact[] {
  const rank = (k: string) => {
    const i = FACT_ORDER.indexOf(k as CareerFactKind);
    return i < 0 ? FACT_ORDER.length : i;
  };
  return [...facts].sort((a, b) => rank(a.kind) - rank(b.kind));
}

/**
 * Paramètres de la phrase `career.facts.<kind>` (nombres arrondis, date locale). Les distances sont
 * converties ici, avant la mise en forme : une fois les milliers séparés (« 12 346 »), le nombre ne
 * se relit plus (audit 2026-12-19, U-3).
 */
export function factParams(f: CareerFact, lang: string, u: Units = activeUnits()): Record<string, string | number> {
  const nf = (x: number, d = 0) => x.toLocaleString(lang, { maximumFractionDigits: d, minimumFractionDigits: d });
  const date = f.timestamp > 0 ? new Date(f.timestamp * 1000).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" }) : "";
  switch (f.kind) {
    case "mostRegular":
      return { track: f.track, date, pct: nf(f.value, 1), laps: f.value2 };
    case "cleanStreak":
      return { count: f.value, laps: f.value, km: nf(toUnit("km", f.value2, u)) };
    case "bestComeback":
      return { track: f.track, date, from: f.value, to: f.value2, places: f.value - f.value2 };
    case "favoriteTrack":
      return { track: f.track, count: f.value, sessions: f.value, laps: f.value2 };
    case "favoriteCar":
      return { car: f.text, count: f.value, laps: f.value, sessions: f.value2 };
    case "distance":
      return { km: nf(toUnit("km", f.value, u)), hours: nf(f.value2, 1), count: Math.round(f.value) };
    case "busiestDay":
      return { date, count: f.value, laps: f.value };
    default:
      return {};
  }
}
