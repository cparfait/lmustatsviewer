/**
 * Mesures faites en direct et absentes des fichiers de résultats (D-93) : temps de voie,
 * chauffe des pneus, énergie virtuelle par tour, zones de freinage (D-96). Gardées ici par circuit × voiture ; la
 * synchro communautaire (`community.rs`) les envoie si le partage est actif, après les
 * avoir rattachées à une séance du jeu (version, tracé, modèle de voiture).
 */
import { config } from "@/lib/api";
import type { BrakeLap } from "@/lib/brakeZones";

export interface LiveMeasure {
  track: string;
  /** Livrée telle que le jeu la donne (« Team WRT 2026 #32:LM »). */
  vehicle: string;
  /** Heure de la mesure (s, Unix). */
  at: number;
  lane?: number;
  warm?: number;
  /** Énergie par tour (fraction), en x1. */
  energy?: number;
  /** Freinages du tour le plus rapide. */
  brakes?: BrakeLap;
}

const KEY = "live_measures_map";
/** Au-delà, on repart à neuf : une vieille valeur ne doit pas passer sur une nouvelle version du jeu. */
export const MEASURE_FRESH_S = 12 * 3600;
/** Écart en deçà duquel une mesure ne change rien (pas d'écriture ni d'envoi à chaque tour). */
const SAME = 0.02;

const FIELDS = ["lane", "warm", "energy"] as const;
type Values = Pick<LiveMeasure, (typeof FIELDS)[number] | "brakes">;

/** Fusionne une mesure ; rend `prev` tel quel si elle n'apporte rien. */
export function mergeMeasure(
  prev: LiveMeasure | undefined,
  track: string,
  vehicle: string,
  x: Values,
  now: number,
): LiveMeasure | undefined {
  const fresh = prev && now - prev.at < MEASURE_FRESH_S ? prev : undefined;
  let changed = false;
  const out: LiveMeasure = { ...fresh, track, vehicle, at: now };
  for (const k of FIELDS) {
    const v = x[k];
    if (v == null || !isFinite(v) || !(v > 0)) continue;
    const old = fresh?.[k];
    if (old != null && Math.abs(old - v) <= SAME * old) continue;
    out[k] = Math.round(v * 10_000) / 10_000;
    changed = true;
  }
  if (x.brakes && !(fresh?.brakes && fresh.brakes.lap_s <= x.brakes.lap_s)) {
    out.brakes = x.brakes;
    changed = true;
  }
  return changed ? out : prev;
}

let queue: Promise<void> = Promise.resolve();

export function noteMeasure(track: string, vehicle: string, x: Values): void {
  if (!track || !vehicle) return;
  queue = queue
    .then(async () => {
      const map = JSON.parse((await config.get(KEY)) || "{}") as Record<string, LiveMeasure>;
      const k = `${track}::${vehicle}`;
      const next = mergeMeasure(map[k], track, vehicle, x, Math.floor(Date.now() / 1000));
      if (!next || next === map[k]) return;
      await config.set(KEY, JSON.stringify({ ...map, [k]: next }));
    })
    .catch(() => {});
}
