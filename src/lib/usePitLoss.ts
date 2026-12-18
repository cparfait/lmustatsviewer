/**
 * Mesure automatique du temps perdu au stand (T13 #152).
 *
 * Abonné au flux `live-data`, il alimente un `PitLaneTracker` (tours touchés par
 * l'arrêt chronométrés à l'horloge de la séance, cf. `pitLoss.ts`) : à chaque passage, le temps de voie et la perte
 * totale sont **enregistrés par combo circuit×voiture** ; la perte devient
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
import { useAppStore } from "@/stores/app";
import { isTauri, live, type LiveData } from "@/lib/api";
import { MAX_TOTAL_S, PitLaneTracker } from "@/lib/pitLoss";
import { toast } from "@/stores/dialogs";
import { historyPitLoss } from "@/lib/engineer/trackRecall";
import { communityPitLoss } from "@/lib/communityRace";
import { noteMeasure } from "@/lib/liveMeasures";

const median = (xs: number[]): number => {
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

export function usePitLoss() {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const tracker = new PitLaneTracker();
    let lastCombo = "";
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
        const combo = track && carModel ? `${track}::${carModel}` : "";

        // Nouveau combo → applique les valeurs mesurées connues + réarme le détecteur.
        if (combo && combo !== lastCombo) {
          lastCombo = combo;
          useAppStore.getState().applyPitLossForCombo(combo);
          tracker.reset();
          // Point de départ : tes courses passées sur ce tracé avec cette classe.
          const forCombo = combo;
          void historyPitLoss(track, me.vehicle_class).then(async (v) => {
            if (disposed || lastCombo !== forCombo) return;
            if (v != null) return void useAppStore.getState().recordHistoryPitLoss(forCombo, v);
            // Rien dans tes courses : la communauté sur ce tracé × classe.
            const c = await communityPitLoss(track, me.vehicle_class);
            if (!disposed && lastCombo === forCombo) void useAppStore.getState().recordCommunityPitLoss(forCombo, c.total, c.lane);
          });
        }
        if (!combo || data.game_replay) return;

        const ev = tracker.push({
          et: sess.session_time,
          inPits: me.in_pits,
          inGarage: !!(data.player_in_garage_stall || me.in_garage),
          // Phase 6 : drapeau jaune sur tout le circuit (voiture de sécurité comprise).
          caution: sess.game_phase === 6,
          speedKmh: data.telemetry?.speed_kmh ?? Number.NaN,
          totalLaps: p.total_laps,
        });
        if (!ev) return;
        const tt = tRef.current;
        if (ev.kind === "pending") {
          toast(tt("live.pitLossPending"));
        } else if (ev.kind === "skipped") {
          if (!ev.garage) toast(tt("live.pitLossSkipped"));
        } else {
          const lane = median(ev.measures.map((m) => m.lane));
          const totals = ev.measures.filter((m) => m.total <= MAX_TOTAL_S).map((m) => m.total);
          const total = totals.length ? median(totals) : null;
          void useAppStore.getState().recordPitLoss(combo, total, lane);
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
