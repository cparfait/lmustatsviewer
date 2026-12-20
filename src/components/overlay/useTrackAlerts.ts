/**
 * Alertes de piste de l'overlay « Direction de course », tirées des mêmes modules que
 * l'ingénieur local pour que l'écran et la voix disent la même chose :
 *
 *  - emplacement au stand appris (`pit_boxes`, écrit par l'ingénieur au premier arrêt) ;
 *  - voitures lentes ou arrêtées devant (`HazardWatch.slowAhead`, mêmes seuils que
 *    « voiture arrêtée devant ») ;
 *  - retour en piste après une sortie (`RejoinWatch.view`, mêmes seuils que
 *    « attends, voiture qui arrive » / « c'est bon, vas-y »).
 *
 * Les instances sont propres à la fenêtre d'overlay : rien n'est partagé avec l'ingénieur,
 * dont les annonces ne changent pas. Une trame n'est traitée qu'une fois (garde sur
 * l'objet `data`), même si le widget est rendu deux fois.
 */

import { useEffect, useRef, useState } from "react";
import type { LiveData } from "@/lib/api";
import { appSetting } from "@/lib/widgetLink";
import { parseBoxes } from "@/lib/engineer/pitBox";
import { HazardWatch, type SlowCar } from "@/lib/engineer/hazards";
import { RejoinWatch, type RejoinView } from "@/lib/engineer/rejoin";
import { privateSession } from "@/lib/lmuRest";

/** Relecture des emplacements appris (un arrêt peut en ajouter un). */
const BOX_REFRESH_MS = 20_000;
/** rF2 `mGamePhase` : 5 vert, 6 neutralisation (voitures lentes à signaler aussi). */
const PHASE_GREEN = 5;
const PHASE_FCY = 6;

/** Emplacement au stand appris par l'ingénieur pour le circuit courant (m sur le tour). */
export function useLearnedPitBox(track: string | undefined, enabled = true): number | null {
  const [boxes, setBoxes] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () =>
      void appSetting("pit_boxes")
        .then((raw) => {
          if (alive) setBoxes(parseBoxes(raw));
        })
        .catch(() => {});
    load();
    const id = setInterval(load, BOX_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [enabled]);
  return track ? (boxes[track] ?? null) : null;
}

export interface TrackAlerts {
  slow: SlowCar[];
  rejoin: RejoinView | null;
}

const NONE: TrackAlerts = { slow: [], rejoin: null };

export function useTrackAlerts(data: LiveData, enabled: { slow: boolean; rejoin: boolean }): TrackAlerts {
  const hazards = useRef(new HazardWatch());
  const rejoin = useRef(new RejoinWatch());
  const last = useRef<{ data: LiveData | null; out: TrackAlerts; key: string }>({ data: null, out: NONE, key: "" });
  if (last.current.data === data) return last.current.out;

  const sc = data.session;
  const tel = data.telemetry;
  const me = data.standings.find((s) => s.is_player);
  // Changement de séance ou de circuit : on repart de zéro, comme l'ingénieur.
  const key = sc ? `${sc.track}|${sc.session}` : "";
  if (key !== last.current.key) {
    hazards.current.reset();
    rejoin.current.reset();
  }
  let out = NONE;
  if (data.connected && sc && tel && me && !privateSession(data.rest, sc.session)) {
    const nowS = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    const speedMs = tel.speed_kmh / 3.6;
    const L = sc.track_length;
    const phase = sc.game_phase;
    let slow: SlowCar[] = [];
    if (enabled.slow) {
      hazards.current.update(nowS, data.standings, L, speedMs);
      if ((phase === PHASE_GREEN || phase === PHASE_FCY) && !me.in_pits) slow = hazards.current.slowAhead(nowS, me.lap_dist, L);
    }
    let rj: RejoinView | null = null;
    if (enabled.rejoin && phase === PHASE_GREEN) {
      rejoin.current.update(nowS, data.standings, speedMs, L);
      rj = rejoin.current.view;
    }
    out = slow.length || rj ? { slow, rejoin: rj } : NONE;
  }
  last.current = { data, out, key };
  return out;
}
