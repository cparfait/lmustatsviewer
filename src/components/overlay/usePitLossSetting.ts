/**
 * Perte au stand vue depuis une fenêtre d'overlay (contexte séparé de l'app) :
 * relue dans la configuration (perte et temps de voie mesurés par combo, sinon celle
 * des courses passées, sinon celle de la communauté, sinon la perte réglée), puis complétée par la durée d'arrêt prévue par le jeu.
 */

import { useEffect, useState } from "react";
import type { LiveData } from "@/lib/api";
import { appSetting } from "@/lib/widgetLink";
import { effectivePitLoss } from "@/lib/lmuRest";

interface PitLossConfig {
  seconds: number;
  byCombo: Record<string, number>;
  /** Perte tirée des courses passées, si aucune mesure directe. */
  historyByCombo: Record<string, number>;
  /** Perte de la communauté (D-93), sans mesure ni historique. */
  communityByCombo: Record<string, number>;
  communityLaneByCombo: Record<string, number>;
  laneByCombo: Record<string, number>;
}

const DEFAULT: PitLossConfig = { seconds: 25, byCombo: {}, historyByCombo: {}, communityByCombo: {}, communityLaneByCombo: {}, laneByCombo: {} };
/** Relecture périodique : la perte mesurée change après un arrêt. */
const REFRESH_MS = 20_000;

function parseMap(raw: string | null): Record<string, number> {
  try {
    const m = JSON.parse(raw || "{}");
    return m && typeof m === "object" ? (m as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Clé combo identique à celle du suivi de perte (`usePitLoss`). */
export function pitCombo(data: LiveData): string {
  const me = data.standings.find((s) => s.is_player);
  const track = data.session?.track ?? "";
  const car = me?.vehicle_name || data.player?.vehicle || "";
  return track && car ? `${track}::${car}` : "";
}

export function usePitLossSetting(data: LiveData, sample = false): { loss: number; lane: number | null } {
  const [cfg, setCfg] = useState<PitLossConfig>(DEFAULT);
  useEffect(() => {
    if (sample) return;
    let alive = true;
    const load = () =>
      void Promise.all([
        appSetting("pit_loss_seconds"),
        appSetting("pit_loss_map"),
        appSetting("pit_lane_loss_map"),
        appSetting("pit_loss_history_map"),
        appSetting("pit_loss_community_map"),
        appSetting("pit_lane_community_map"),
      ])
        .then(([s, m, l, h, c, cl]) => {
          if (!alive) return;
          const n = Number(s);
          setCfg({ seconds: n > 0 ? n : 25, byCombo: parseMap(m), historyByCombo: parseMap(h), communityByCombo: parseMap(c), communityLaneByCombo: parseMap(cl), laneByCombo: parseMap(l) });
        })
        .catch(() => {});
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [sample]);
  const combo = pitCombo(data);
  const stored = (combo && (cfg.byCombo[combo] || cfg.historyByCombo[combo] || cfg.communityByCombo[combo])) || cfg.seconds;
  const own = combo && (cfg.byCombo[combo] || cfg.historyByCombo[combo]);
  const lane = combo ? (cfg.laneByCombo[combo] ?? (own ? null : cfg.communityLaneByCombo[combo]) ?? null) : null;
  return { loss: effectivePitLoss(data, stored, lane), lane };
}
