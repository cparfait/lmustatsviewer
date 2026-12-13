/**
 * Arrêts au stand de tout le plateau, relevés en direct par l'app pendant la séance
 * (`live_record.rs`, table `live_pit_stops`). Le XML des résultats ne donne que le
 * nombre d'arrêts ; ici, pour chaque passage : tour, temps dans la voie, temps à
 * l'arrêt et, quand le jeu les donne, carburant / énergie ajoutés et pneus changés.
 *
 * Module pur (hors `fetchFieldPitStops`) : regroupement par voiture, testable.
 */

import { invoke } from "@tauri-apps/api/core";
import type { ResultRow } from "@/lib/api";

/** Un arrêt relevé (`live_record::SessionPitStop`). */
export interface FieldPitStop {
  car_id: number;
  /** Pilote à l'entrée de la voie ; `driver_out` à la sortie (relais). */
  driver: string;
  driver_out: string;
  vehicle: string;
  car_class: string;
  is_player: boolean;
  /** Tour en cours à l'entrée dans la voie. */
  lap: number;
  /** Heure de séance à l'entrée (s). */
  entry_et: number;
  /** Temps total dans la voie des stands (s). */
  lane_s: number;
  /** Temps à l'arrêt (s) ; null si le jeu n'a pas donné l'état de stand. */
  stop_s: number | null;
  /** Carburant / énergie ajoutés (% du réservoir) ; null si inconnu. */
  fuel_added: number | null;
  energy_added: number | null;
  /** Roues changées (0-4) ; null si inconnu. */
  tyres_changed: number | null;
  tyres_fresh: number | null;
  compound: string | null;
  /** Arrêt fait pour purger une pénalité ; null si inconnu. */
  penalty: boolean | null;
}

export interface FieldPitStopsData {
  /** L'app a reconnu ses relevés pour cette séance. */
  recorded: boolean;
  stops: FieldPitStop[];
}

export const fetchFieldPitStops = (sessionId: number) =>
  invoke<FieldPitStopsData>("get_session_pit_stops", { sessionId });

/** Arrêts d'une voiture, prêts à afficher. */
export interface CarPitStops {
  carId: number;
  driver: string;
  carClass: string;
  carNumber: number | null;
  isPlayer: boolean;
  /** Place au classement final (Infinity si la voiture n'y est pas retrouvée). */
  position: number;
  stops: FieldPitStop[];
  /** Somme des temps dans la voie (s). */
  totalLane: number;
  /** Somme des temps à l'arrêt (s) ; null si un arrêt n'a pas de temps. */
  totalStop: number | null;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Regroupe les arrêts par voiture et les range dans l'ordre du classement final.
 * La voiture est retrouvée au classement par le nom d'un de ses pilotes.
 */
export function groupStopsByCar(stops: readonly FieldPitStop[], results: readonly ResultRow[]): CarPitStops[] {
  const byCar = new Map<number, FieldPitStop[]>();
  for (const s of stops) {
    const list = byCar.get(s.car_id) ?? [];
    list.push(s);
    byCar.set(s.car_id, list);
  }
  const out: CarPitStops[] = [];
  for (const [carId, list] of byCar) {
    list.sort((a, b) => a.entry_et - b.entry_et);
    const names = new Set(list.flatMap((s) => [norm(s.driver), norm(s.driver_out)]).filter(Boolean));
    const res = results.find((r) => names.has(norm(r.driver_name)));
    const last = list[list.length - 1];
    const totalStop = list.every((s) => s.stop_s != null) ? list.reduce((a, s) => a + (s.stop_s ?? 0), 0) : null;
    out.push({
      carId,
      driver: res?.driver_name ?? last.driver_out ?? last.driver,
      carClass: res?.car_class || last.car_class,
      carNumber: res?.car_number ?? null,
      isPlayer: list.some((s) => s.is_player) || !!res?.is_player,
      position: res && res.position > 0 ? res.position : Infinity,
      stops: list,
      totalLane: list.reduce((a, s) => a + s.lane_s, 0),
      totalStop,
    });
  }
  return out.sort((a, b) => a.position - b.position || a.driver.localeCompare(b.driver));
}

/** Durée en secondes, au dixième (`24.3`). */
export function formatStopSeconds(s: number | null): string {
  return s == null || !Number.isFinite(s) ? "—" : s.toFixed(1);
}
