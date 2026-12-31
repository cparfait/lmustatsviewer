/**
 * Mesure automatique du temps perdu au stand (T13 #152).
 *
 * Abonné au flux `live-data`, il alimente un `PitLaneTracker` (tours touchés par
 * l'arrêt chronométrés à l'horloge de la séance, cf. `pitLoss.ts`) : à chaque passage, le temps de voie et la perte
 * totale sont **enregistrés par combo circuit×voiture** (piste mouillée à part) ; un passage sans
 * arrêt (drive-through) ne donne que le temps de voie. La médiane des derniers arrêts devient
 * l'estimation `pitLossSeconds` (prédiction de sortie des stands, #151), le temps
 * de voie s'ajoute à la durée d'arrêt prévue par le jeu (`effectivePitLoss`).
 * Au changement de combo, les valeurs connues sont ré-appliquées ; sans mesure
 * directe, la perte de tes courses passées sur ce tracé sert de point de départ, et à
 * défaut celle de la communauté (D-93).
 *
 * Monté une seule fois (App.tsx). Passif et léger.
 */

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { emit } from "@tauri-apps/api/event";
import { pitLossMapsOf, useAppStore } from "@/stores/app";
import { isTauri, live, type LiveData } from "@/lib/api";
import { MAX_TOTAL_S, PitLaneTracker, type PitLaneMeasure } from "@/lib/pitLoss";
import { toast } from "@/stores/dialogs";
import { historyPitLoss } from "@/lib/engineer/trackRecall";
import { communityPitLoss } from "@/lib/communityRace";
import { PIT_LOSS_EVENT, pitCombo, pitLossKey, pitLossSettings, REAL_STOP_S, wetForPit } from "@/lib/storedPitLoss";
import { noteMeasure } from "@/lib/liveMeasures";

const median = (xs: number[]): number => {
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/**
 * Pertes des arrêts types : ni simple passage (C-5), ni pénalité purgée, ni réparation. Le
 * premier arrêt d'un circuit devient sa perte connue : une pénalité y restait (audit du 31/12, C-3).
 */
export function stopTotals(measures: readonly PitLaneMeasure[]): number[] {
  return measures.filter((m) => !m.odd && m.stopped >= REAL_STOP_S && m.total <= MAX_TOTAL_S).map((m) => m.total);
}

/** Prévient les overlays et les pages de widget : perte au stand mise à jour. */
const announce = () => void emit(PIT_LOSS_EVENT, pitLossSettings(pitLossMapsOf(useAppStore.getState()))).catch(() => {});

export function usePitLoss() {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const tracker = new PitLaneTracker();
    let lastCombo = "";
    let lastWet = false;
    let off: (() => void) | null = null;

    void (async () => {
      off = await live.onData((data: LiveData) => {
        if (disposed) return;
        const me = data.standings.find((s) => s.is_player);
        const p = data.player;
        const sess = data.session;
        if (!me || !p || !sess) return;

        const track = sess.track ?? "";
        const carModel = me.vehicle_name || p.vehicle || "";
        const combo = pitCombo(data);
        const wet = wetForPit(data);

        // Nouveau combo → applique les valeurs mesurées connues + réarme le détecteur.
        if (combo && combo !== lastCombo) {
          lastCombo = combo;
          lastWet = wet;
          useAppStore.getState().applyPitLossForCombo(combo, wet);
          tracker.reset();
          // Point de départ : tes courses passées sur ce tracé avec cette classe.
          const forCombo = combo;
          void historyPitLoss(track, me.vehicle_class).then(async (v) => {
            if (disposed || lastCombo !== forCombo) return;
            if (v != null) return void useAppStore.getState().recordHistoryPitLoss(forCombo, v).then(announce);
            // Rien dans tes courses : la communauté sur ce tracé × classe.
            const c = await communityPitLoss(track, me.vehicle_class);
            if (!disposed && lastCombo === forCombo) void useAppStore.getState().recordCommunityPitLoss(forCombo, c.total, c.lane).then(announce);
          });
        }
        if (!combo || data.game_replay) return;
        // La piste change (sec / mouillé) : autre perte connue.
        if (wet !== lastWet) {
          lastWet = wet;
          useAppStore.getState().applyPitLossForCombo(combo, wet);
        }

        const ev = tracker.push({
          et: sess.session_time,
          inPits: me.in_pits,
          inGarage: !!(data.player_in_garage_stall || me.in_garage),
          // Phase 6 : drapeau jaune sur tout le circuit (voiture de sécurité comprise).
          caution: sess.game_phase === 6,
          wet,
          speedKmh: data.telemetry?.speed_kmh ?? Number.NaN,
          totalLaps: p.total_laps,
          penalties: me.num_penalties,
          damage: data.telemetry?.damage_total,
        });
        if (!ev) return;
        const tt = tRef.current;
        if (ev.kind === "pending") {
          toast(tt("live.pitLossPending"));
        } else if (ev.kind === "skipped") {
          if (!ev.garage) toast(tt("live.pitLossSkipped"));
        } else {
          const lane = median(ev.measures.map((m) => m.lane));
          const totals = stopTotals(ev.measures);
          const total = totals.length ? median(totals) : null;
          void useAppStore.getState().recordPitLoss(pitLossKey(combo, ev.wet), totals, lane).then(announce);
          noteMeasure(track, carModel, { lane });
          toast(
            total != null
              ? tt("live.pitLossMeasured", { s: Math.round(total), lane: Math.round(lane) })
              : tt("live.pitLaneMeasured", { lane: Math.round(lane) }),
          );
        }
      });
    })();

    return () => {
      disposed = true;
      off?.();
    };
  }, []);
}
