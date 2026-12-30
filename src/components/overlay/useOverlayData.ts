/**
 * Hook de données live pour la fenêtre overlay.
 *
 * - Démarre le polling backend et s'abonne à `live-data`.
 * - En mode **High FPS**, lisse (interpolation linéaire) les champs scalaires de
 *   télémétrie qui pilotent les barres/jauges (vitesse, RPM, pédales, direction)
 *   à chaque image via requestAnimationFrame (même ressenti à 60, 144 ou 240 images/s), pour un rendu fluide entre deux trames
 *   backend (50 ms). Sinon, l'affichage suit directement les trames reçues.
 */

import { useEffect, useRef, useState } from "react";
import { isTauri, live as liveApi, type LiveData, type LiveTelemetry } from "@/lib/api";
import { widgetLink } from "@/lib/widgetLink";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { smoothingFactor } from "@/lib/overlayCalc";
import { useOverlayPitLossSource } from "./usePitLossSetting";

/** Instantané vide : les widgets s'affichent (placeholders « — ») même hors jeu. */
export const EMPTY_LIVE_DATA: LiveData = {
  connected: false,
  paused: false,
  telemetry: null,
  player: null,
  session: null,
  standings: [],
  weather: null,
  flags: null,
  extended: null,
  track_layout: null,
  track_points: [],
  track_dists: [],
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Interpole les champs scalaires « lisses » de la télémétrie. */
function smoothTelemetry(
  prev: LiveTelemetry,
  target: LiveTelemetry,
  t: number,
): LiveTelemetry {
  return {
    ...target,
    speed_kmh: lerp(prev.speed_kmh, target.speed_kmh, t),
    rpm: lerp(prev.rpm, target.rpm, t),
    throttle: lerp(prev.throttle, target.throttle, t),
    brake: lerp(prev.brake, target.brake, t),
    steering: lerp(prev.steering, target.steering, t),
    clutch: lerp(prev.clutch, target.clutch, t),
  };
}

/** Délai pendant lequel on conserve la dernière trame valide après une coupure. */
const GRACE_MS = 1500;

/** `active` faux (overlays masqués) : ni flux live ni boucle d'affichage. */
export function useOverlayData(highFps: boolean, active = true): LiveData | null {
  const [display, setDisplay] = useState<LiveData | null>(null);
  const latestRef = useRef<LiveData | null>(null);
  const displayRef = useRef<LiveData | null>(null);
  useOverlayPitLossSource();
  // Dernière trame « valide » (connectée avec télémétrie) + instant de perte.
  const lastGoodRef = useRef<LiveData | null>(null);
  const lostSinceRef = useRef<number>(0);
  const highFpsRef = useRef(highFps);
  highFpsRef.current = highFps;

  useEffect(() => {
    if (!active) return;
    let unlisten: UnlistenFn | null = null;
    let raf = 0;
    let mounted = true;

    // `startPolling` incrémente un compteur de consommateurs côté Rust : il DOIT
    // être relâché au démontage, sinon le thread de polling continue d'émettre à
    // 20 Hz vers toutes les fenêtres pour le reste de la session (saccades en
    // jeu). On ne relâche que si le démarrage a effectivement abouti, pour ne
    // pas décrémenter un compteur qu'on n'a jamais incrémenté.
    let polling = false;
    if (isTauri()) {
      liveApi
        .startPolling()
        .then(() => {
          polling = true;
          // Démonté pendant l'appel → on relâche tout de suite.
          if (!mounted) liveApi.stopPolling().catch(() => {});
        })
        .catch(() => {});
      liveApi
        .onData((d) => {
          latestRef.current = d;
        })
        .then((fn) => {
          if (mounted) unlisten = fn;
          else fn();
        });
    } else {
      // Page de widget servie (VR, OBS…) : trames reçues par WebSocket ; le
      // serveur garde lui-même le flux live actif tant qu'une page est ouverte.
      unlisten = widgetLink.onLive((d) => {
        latestRef.current = d ?? EMPTY_LIVE_DATA;
      });
    }

    let lastTick = 0;
    const tick = () => {
      const target = latestRef.current;
      const at = performance.now();
      const dt = lastTick ? at - lastTick : 0;
      lastTick = at;
      if (target) {
        const now = at;
        const good = target.connected && !!target.telemetry;
        if (good) {
          lastGoodRef.current = target;
          lostSinceRef.current = 0;
        } else if (lostSinceRef.current === 0) {
          lostSinceRef.current = now;
        }

        // Anti-clignotement : au lancement d'une course (chargement / grille), le
        // sim émet des trames vides/déconnectées entre deux trames valides → les
        // widgets basculeraient entre contenu et placeholder. Pendant un court
        // délai (GRACE_MS), on conserve la dernière trame valide.
        let effective = target;
        if (
          !good &&
          lastGoodRef.current &&
          now - lostSinceRef.current < GRACE_MS
        ) {
          effective = lastGoodRef.current;
        }

        const cur = displayRef.current;
        let next: LiveData = effective;
        if (
          highFpsRef.current &&
          cur &&
          cur.telemetry &&
          effective.telemetry &&
          cur.connected &&
          effective.connected
        ) {
          next = {
            ...effective,
            telemetry: smoothTelemetry(cur.telemetry, effective.telemetry, smoothingFactor(dt)),
          };
        }
        displayRef.current = next;
        setDisplay(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      mounted = false;
      cancelAnimationFrame(raf);
      if (unlisten) unlisten();
      if (polling) liveApi.stopPolling().catch(() => {});
      // Ne pas réafficher de vieilles valeurs à la réactivation.
      latestRef.current = null;
      displayRef.current = null;
      lastGoodRef.current = null;
      lostSinceRef.current = 0;
      setDisplay(null);
    };
  }, [active]);

  return display;
}
