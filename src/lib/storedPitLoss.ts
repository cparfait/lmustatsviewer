/**
 * Perte au stand retenue pour un combo circuit × voiture (module pur), la même pour l'app
 * et pour les overlays (audit du 28/12, C-3) : mesurée, sinon celle de tes courses passées,
 * sinon celle de la communauté, sinon la valeur saisie, sinon 25 s.
 *
 * Sur piste mouillée, les mesures sont rangées à part (`pitLossKey`) : le tour normal n'y est
 * pas le même. Sans mesure sous la pluie, celle du sec sert, comme avant.
 */

import type { LiveData } from "@/lib/api";

export const DEFAULT_PIT_LOSS_S = 25;
/** Arrêts gardés par combo pour la médiane. */
export const RECENT_STOPS = 5;
/** Immobile moins longtemps : simple passage (menu vide = environ 2 s à l'arrêt, relevé du 16/10/2026). */
export const REAL_STOP_S = 1;
/** Piste mouillée (même seuil que l'ingénieur et les repères de freinage). */
const WET_MIN = 0.1;

export interface PitLossMaps {
  /** Valeur saisie à la main, si elle existe. */
  manual: number | null;
  byCombo: Record<string, number>;
  historyByCombo: Record<string, number>;
  communityByCombo: Record<string, number>;
  laneByCombo: Record<string, number>;
  communityLaneByCombo: Record<string, number>;
}

/** Réglages de l'app qui portent ces valeurs (relus par les overlays). */
export const PIT_LOSS_KEYS = [
  "pit_loss_manual",
  "pit_loss_map",
  "pit_loss_history_map",
  "pit_loss_community_map",
  "pit_lane_loss_map",
  "pit_lane_community_map",
] as const;
/** Évènement émis quand une de ces valeurs change (relayé aux pages de widget). */
export const PIT_LOSS_EVENT = "pit-loss-config";
export type PitLossKey = (typeof PIT_LOSS_KEYS)[number];

export function parsePitMap(raw: string | null | undefined): Record<string, number> {
  try {
    const m = JSON.parse(raw || "{}");
    return m && typeof m === "object" && !Array.isArray(m) ? (m as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Réglages bruts → valeurs. */
export function pitLossMaps(get: (key: PitLossKey) => string | null | undefined): PitLossMaps {
  const manual = Number(get("pit_loss_manual"));
  return {
    manual: manual > 0 ? manual : null,
    byCombo: parsePitMap(get("pit_loss_map")),
    historyByCombo: parsePitMap(get("pit_loss_history_map")),
    communityByCombo: parsePitMap(get("pit_loss_community_map")),
    laneByCombo: parsePitMap(get("pit_lane_loss_map")),
    communityLaneByCombo: parsePitMap(get("pit_lane_community_map")),
  };
}

/** Valeurs → réglages bruts, pour les pages de widget (elles ne lisent pas la base). */
export function pitLossSettings(m: PitLossMaps): Record<PitLossKey, string> {
  return {
    pit_loss_manual: m.manual != null ? String(m.manual) : "",
    pit_loss_map: JSON.stringify(m.byCombo),
    pit_loss_history_map: JSON.stringify(m.historyByCombo),
    pit_loss_community_map: JSON.stringify(m.communityByCombo),
    pit_lane_loss_map: JSON.stringify(m.laneByCombo),
    pit_lane_community_map: JSON.stringify(m.communityLaneByCombo),
  };
}

export const pitLossKey = (combo: string, wet: boolean): string => (wet ? `${combo}::wet` : combo);

export const wetForPit = (d: Pick<LiveData, "weather"> | null | undefined): boolean =>
  (d?.weather?.path_wetness_avg ?? 0) > WET_MIN;

/** Clé combo du direct (circuit × voiture du joueur), "" si inconnue. */
export function pitCombo(d: Pick<LiveData, "standings" | "session" | "player">): string {
  const track = d.session?.track ?? "";
  const car = d.standings.find((s) => s.is_player)?.vehicle_name || d.player?.vehicle || "";
  return track && car ? `${track}::${car}` : "";
}

/**
 * Perte mesurée d'une clé. Égale au temps de voie, elle vient d'un simple passage enregistré
 * comme un arrêt par une version précédente (C-5) : ignorée.
 */
export function measuredPitLoss(m: PitLossMaps, key: string): number | null {
  const v = m.byCombo[key];
  if (!(v > 0)) return null;
  const lane = m.laneByCombo[key];
  return lane > 0 && v <= lane + REAL_STOP_S ? null : v;
}

/** Perte d'un arrêt type et temps de voie (null si inconnu) pour ce combo. */
export function storedPitLoss(m: PitLossMaps, combo: string, wet = false): { loss: number; lane: number | null } {
  const pos = (v: number | undefined) => (v != null && v > 0 ? v : null);
  const wetKey = pitLossKey(combo, true);
  const own = (wet ? measuredPitLoss(m, wetKey) : null) ?? measuredPitLoss(m, combo) ?? pos(m.historyByCombo[combo]);
  const loss = own ?? pos(m.communityByCombo[combo]) ?? m.manual ?? DEFAULT_PIT_LOSS_S;
  // Le temps de voie de la communauté ne passe jamais devant une perte à toi.
  const lane =
    (wet ? pos(m.laneByCombo[wetKey]) : null) ??
    pos(m.laneByCombo[combo]) ??
    (own == null ? pos(m.communityLaneByCombo[combo]) : null);
  return { loss, lane };
}

const median = (xs: number[]): number => {
  const v = [...xs].sort((a, b) => a - b);
  const k = v.length >> 1;
  return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2;
};

/** Derniers arrêts d'un combo, nouveaux compris, et leur médiane (s, entière). */
export function addStops(prev: readonly number[] | undefined, totals: readonly number[]): { recent: number[]; loss: number | null } {
  const recent = [...(Array.isArray(prev) ? prev : []), ...totals]
    .filter((x) => Number.isFinite(x) && x > 0)
    .map((x) => Math.round(x * 10) / 10)
    .slice(-RECENT_STOPS);
  return { recent, loss: recent.length ? Math.round(median(recent)) : null };
}
