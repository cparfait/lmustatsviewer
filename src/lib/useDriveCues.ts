/**
 * Bips de pilotage (réglages de veille, désactivés par défaut) :
 *  - **freinage** : « 3-2-1 » puis un bip au repère de freinage de la référence
 *    du coach (`brakeCue.ts`) ;
 *  - **angle mort** : double bip quand une voiture arrive à côté, avec la même
 *    détection que le spotter vocal (`ProximitySpotter`), sans la voix ;
 *  - **rapport** : un bip à 97 % du régime maxi (`shiftCue.ts`).
 * Envoie aussi les repères de freinage au widget « Repère de freinage » s'il est
 * affiché. Monté une fois dans `App` ; ne lit rien tant que tout est coupé.
 */

import { useEffect } from "react";
import { emit } from "@tauri-apps/api/event";
import { coachRef, isTauri, live, type LiveData } from "@/lib/api";
import { FLAG_BLIND_SPOT_BEEP, FLAG_BRAKE_CUES, FLAG_SHIFT_BEEP, useConfigFlag } from "@/lib/configFlag";
import { blindSpotCue, brakeCue, shiftCue } from "@/lib/radioFx";
import { BRAKE_POINTS_EVENT, createBrakeCueState, stepBrakeCue, type BrakePointsPayload } from "@/lib/brakeCue";
import { createShiftCueState, stepShiftCue } from "@/lib/shiftCue";
import { useOverlaysStore } from "@/stores/overlays";
import { ProximitySpotter, pairLength } from "@/lib/engineer/proximity";
import { privateSession } from "@/lib/lmuRest";

/** Délai minimal entre deux bips d'angle mort (s). */
const BLIND_SPOT_COOLDOWN_S = 1.5;

export function useDriveCues(): void {
  const brakeOn = useConfigFlag(FLAG_BRAKE_CUES);
  const spotOn = useConfigFlag(FLAG_BLIND_SPOT_BEEP);
  const shiftOn = useConfigFlag(FLAG_SHIFT_BEEP);
  // Widget « Repère de freinage » affiché : il a besoin des repères de la référence.
  const markerOn = useOverlaysStore((s) => s.cfg.overlays.brakemarker?.enabled === true);
  const overlaysLoaded = useOverlaysStore((s) => s.loaded);
  useEffect(() => {
    if (!overlaysLoaded && isTauri()) void useOverlaysStore.getState().load();
  }, [overlaysLoaded]);
  const pointsOn = brakeOn || markerOn;

  useEffect(() => {
    if ((!pointsOn && !spotOn && !shiftOn) || !isTauri()) return;
    let disposed = false;
    let polling = false;
    let off: (() => void) | null = null;
    const cue = createBrakeCueState();
    const spot = new ProximitySpotter();
    let lastSpotAt = -Infinity;
    const shift = createShiftCueState();
    let lastBrakeCueAt = -Infinity;
    // Référence du combo, chargée ici : les bips ne dépendent pas du coach vocal.
    let combo = "";
    let points: number[] = [];
    let laps = -1;
    const loadRef = (track: string, carModel: string) => {
      points = [];
      void coachRef
        .load(track, carModel)
        .then((ref) => {
          if (disposed || `${track}::${carModel}` !== combo) return;
          points = (ref?.corners ?? [])
            .map((c) => c.brake_dist)
            .filter((x) => Number.isFinite(x) && x > 0)
            .sort((a, b) => a - b);
          // Repères envoyés au widget (relayés aux pages servies), à chaque tour.
          if (markerOn) void emit(BRAKE_POINTS_EVENT, { track, points } satisfies BrakePointsPayload).catch(() => {});
        })
        .catch(() => {});
    };

    const onFrame = (d: LiveData) => {
      const tel = d.telemetry;
      if (!d.connected || d.paused || !tel || !d.session) return;
      const me = d.standings.find((s) => s.is_player);
      const nowS = performance.now() / 1000;
      const speed = tel.speed_kmh / 3.6;
      const carModel = me?.vehicle_name ?? d.player?.vehicle ?? "";
      const key = `${d.session.track}::${carModel}`;
      // Nouveau combo, ou tour bouclé (le coach a pu enregistrer une meilleure réf).
      const lapsNow = d.player?.total_laps ?? 0;
      if (pointsOn && d.session.track && carModel && (key !== combo || lapsNow !== laps)) {
        combo = key;
        laps = lapsNow;
        loadRef(d.session.track, carModel);
      }
      if (brakeOn && !me?.in_pits) {
        const c = stepBrakeCue(cue, tel.lap_dist_est || tel.lap_dist, speed, d.session.track_length, points);
        if (c) {
          brakeCue(c);
          lastBrakeCueAt = nowS;
        }
      }
      if (shiftOn && stepShiftCue(shift, tel.rpm, tel.max_rpm, tel.gear, tel.max_gears, nowS, lastBrakeCueAt)) shiftCue();
      // Essais / qualif privés : les voitures voisines sont des fantômes (autre séance).
      if (spotOn && !privateSession(d.rest, d.session.session)) {
        const classById = new Map(d.standings.map((s) => [s.id, s.vehicle_class]));
        const mine = d.standings.find((s) => s.is_player)?.vehicle_class;
        const call = spot.update(d.nearby ?? [], speed, !!d.spotter_calibrated, nowS, (c) =>
          pairLength(mine, c.id != null ? classById.get(c.id) : mine),
        );
        if ((call === "left" || call === "right" || call === "three") && nowS - lastSpotAt >= BLIND_SPOT_COOLDOWN_S) {
          lastSpotAt = nowS;
          blindSpotCue();
        }
      }
    };

    live
      .startPolling()
      .then(() => {
        polling = true;
        if (disposed) void live.stopPolling().catch(() => {});
      })
      .catch(() => {});
    void live.onData(onFrame).then((fn) => {
      if (disposed) fn();
      else off = fn;
    });
    return () => {
      disposed = true;
      if (off) off();
      if (polling) void live.stopPolling().catch(() => {});
    };
  }, [brakeOn, spotOn, shiftOn, markerOn, pointsOn]);
}
