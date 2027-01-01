/**
 * Trame normalisée du coach par virage (COACH-LIVE-SPEC.md §4).
 *
 * Adapte un instantané `LiveData` brut (flux `live-data`, 20 Hz) en une trame
 * aux **unités homogènes** attendues par le moteur. C'est le seul point du coach
 * qui connaît le schéma `LiveData` : le moteur (`engine.ts`) ne dépend que de
 * `CoachFrame`, ce qui le rend pur et rejouable hors Tauri (tests §14).
 *
 * Normalisations appliquées (les canaux live sont des fractions/valeurs brutes) :
 * - `brake`, `throttle` : fraction [0,1] → **pourcents [0,100]** (les seuils du
 *   coach et de `detectCorners` raisonnent en %). Cf. bug d'unités §0.4.
 * - `steer` : conservé brut [-1,1] (négatif = gauche).
 * - `dist` : **`lap_dist_est`** (dead-reckoning, ~±1 m) et non `lap_dist`
 *   (scoring ~5 Hz, ~±17 m) — prérequis P0.2 pour toute mesure par position.
 */

import type { LiveData } from "@/lib/api";
import { isSectorYellow } from "@/lib/sectorFlags";

/** Une trame de pilotage prête pour le moteur (unités homogènes). */
export interface CoachFrame {
  /** Combo logique (circuit × modèle de voiture) — clé de réf coach (§3.1). */
  track: string;
  carModel: string;
  carClass: string;
  gameBuild: string;

  /** Type de session rF2/LMU (`session`) — mode par défaut du coach (§8). */
  sessionNum: number;
  /** Numéro de tour (rF2 `total_laps`) — franchissement de ligne. */
  lapNum: number;
  /** Temps écoulé sur le tour courant (s) ; 0 hors piste. */
  lapTime: number;
  /** Temps du dernier tour bouclé (s). */
  lastLapTime: number;

  /** Distance curviligne sur le tour (m, dead-reckoning). */
  dist: number;
  /** Horodatage sim de la trame (s) — pas de temps réels entre trames. */
  elapsed: number;

  // ── 8 canaux du tampon (ordre fixe §3.1) ──
  speed: number; // km/h
  brake: number; // %  (0-100)
  throttle: number; // %  (0-100)
  steer: number; // [-1,1]
  gLat: number; // g
  gLong: number; // g
  gear: number;

  // ── Contexte (inhibiteurs §6 / éligibilité §3.2, exploités en P1.3/P2) ──
  connected: boolean;
  paused: boolean;
  inPits: boolean;
  gapAhead: number;
  gapBehind: number;
  /** Un drapeau jaune (FCY ou secteur local) est présent → tour non éligible réf (§3.2). */
  yellow: boolean;
  /** Pneus dans la fenêtre de fonctionnement (pas d'out-lap froid) → éligibilité réf (§3.2). */
  tiresReady: boolean;
  /** Compteur cumulé de coupures de piste (`extended.track_limits`) — delta sur fenêtre. */
  trackLimits: number;
  /** Une roue à plat ou détachée → virage muet (§6). */
  wheelFlat: boolean;
  /** Gomme restante mini des 4 roues (%) — < 30 % élargit les seuils (§6). */
  minWear: number;
  /** Map TC courante (réglage `extended.tc`) — comparée à la réf (verdicts blocage/patinage). */
  tcMap: number;
  /** Map ABS courante (réglage `extended.abs`). */
  absMap: number;
  /** Anti-calage actif → tête-à-queue probable, tour muet (§6). */
  antiStall: boolean;
  /** Magnitude du dernier impact, gardée par le jeu : seul un changement est un choc (`engine.ts`, §6). */
  impact: number;

  /**
   * Glissement longitudinal **le plus négatif** des 4 roues (fraction). Une roue
   * qui tourne nettement moins vite que le sol **bloque**. `0` si indisponible.
   */
  slipMin: number;
  /**
   * Glissement longitudinal **le plus positif** des 4 roues (fraction). Une roue
   * qui tourne nettement plus vite que le sol **patine**. `0` si indisponible.
   */
  slipMax: number;
  /** Le jeu a annulé le tour en cours (`extended.lap_invalidated`). */
  lapInvalidated: boolean;
  /** L'ABS / le TC intervient (`extended.abs_active` / `tc_active`). */
  absActive: boolean;
  tcActive: boolean;
  /**
   * Écart latéral du joueur à la trajectoire centrale du jeu (m, `mPathLateral`) et
   * bord de piste du même côté (`mTrackEdge`), lus au classement (~5 Hz). Absents
   * des anciennes charges utiles → la trajectoire (`line.ts`) se tait.
   */
  lateral?: number;
  trackEdge?: number;
}

/** Seuil de carcasse (°C) sous lequel les pneus sont jugés hors fenêtre (out-lap froid). */
const TIRE_MIN_C = 60;

/** Valeur d'écart signifiant « aucune voiture » (s) — piste libre. */
export const NO_CAR_GAP_S = 999;

/**
 * Normalise un écart (`gap_ahead` / `gap_behind`) en secondes.
 *
 * ⚠️ Le backend renvoie **0** dans deux cas très différents : « personne devant /
 * derrière » (piste libre, tête de course, dernier) et « `LMU_Data` illisible »
 * (jeu non lancé avec l'interface, patch du jeu, `unwrap_or(0.0)` de `live.rs`).
 * Lu tel quel, ce 0 signifiait « 0 seconde d'écart » pour le coach :
 *  - l'éligibilité d'un tour de référence exige `gap > 2 s` (§3.2) → en essais
 *    libres **seul en piste**, aucun tour n'était jamais retenu comme référence,
 *    donc le coach restait muet à vie (mode Découverte, sans explication) ;
 *  - l'inhibiteur « trafic » (`< 1,5 s`) mutait tous les virages.
 * On traite donc un écart **nul** comme *piste libre*. Le seul coût est de ne
 * plus muter un virage où l'on serait exactement roue contre roue à 0,000 s.
 *
 * Le signe ne compte pas : le jeu donne un écart **négatif** pour la voiture de devant
 * (1 249 images sur 1 249, Spa le 31/12). Lu « ≤ 0 = libre », le coach ne voyait jamais
 * personne devant et conseillait de freiner plus tard à 0,8 s d'une voiture (audit
 * 2027-01-01, K-2). `live.rs` le rend positif ; les enregistrements d'avant le gardent négatif.
 */
function gapOrFree(raw: number | undefined | null): number {
  const gap = Math.abs(raw ?? 0);
  return gap > 0 ? gap : NO_CAR_GAP_S;
}

/**
 * Extrait une `CoachFrame` d'un instantané `LiveData`, ou `null` si la trame est
 * inexploitable (déconnecté, en pause, sans télémétrie/joueur).
 */
export function frameFromLive(data: LiveData | null): CoachFrame | null {
  if (!data || !data.connected || data.paused) return null;
  const tel = data.telemetry;
  const p = data.player;
  if (!tel || !p) return null;

  const me = data.standings.find((s) => s.is_player) ?? null;
  const ext = data.extended;
  const flags = data.flags;

  // Jaune = FCY global ou drapeau local sur un secteur (§3.2).
  const yellow =
    (flags?.yellow_flag_state ?? 0) > 0 ||
    (flags?.sector_flags?.some(isSectorYellow) ?? false);

  // Pneus en fenêtre : carcasse mini des 4 roues ≥ seuil. Heuristique conservatrice
  // (attrape l'out-lap froid, tolère le chaud) en attendant des fenêtres par gomme (P3).
  const tiresReady =
    tel.wheels.length === 4 && tel.wheels.every((w) => w.temp >= TIRE_MIN_C);
  const wheelFlat = tel.wheels.some((w) => w.flat || w.detached);
  // Glissement réel des roues (§5) : extrêmes sur les 4 roues. Le maximum
  // positif capte la roue motrice qui patine (sans avoir à savoir quel essieu
  // est moteur, ce qui varie avec l'hybride) ; le minimum capte le blocage.
  const slips = tel.wheels.map((w) => w.slip_ratio ?? 0);
  const slipMin = slips.length ? Math.min(...slips) : 0;
  const slipMax = slips.length ? Math.max(...slips) : 0;
  const minWear = tel.wheels.length
    ? Math.min(...tel.wheels.map((w) => w.wear))
    : 100;

  return {
    track: data.session?.track ?? "",
    carModel: me?.vehicle_name ?? p.vehicle ?? "",
    carClass: me?.vehicle_class ?? "",
    gameBuild: ext?.game_version ?? "",

    sessionNum: data.session?.session ?? 0,
    lapNum: p.total_laps,
    lapTime: p.current_lap_time,
    lastLapTime: p.last_lap_time,

    dist: tel.lap_dist_est > 0 ? tel.lap_dist_est : tel.lap_dist,
    // `m_elapsed_time` n'est pas exposé côté front : on approxime l'horloge sim
    // par le temps de session, monotone à 20 Hz. Suffisant pour la fenêtre de
    // fraîcheur ; le dead-reckoning fin est déjà fait côté Rust (P0.2).
    elapsed: data.session?.session_time ?? 0,

    speed: tel.speed_kmh,
    brake: tel.brake * 100,
    throttle: tel.throttle * 100,
    steer: tel.steering,
    gLat: tel.g_lat,
    gLong: tel.g_long,
    gear: tel.gear,

    connected: data.connected,
    paused: data.paused,
    inPits: me?.in_pits ?? false,
    gapAhead: gapOrFree(ext?.gap_ahead),
    gapBehind: gapOrFree(ext?.gap_behind),
    yellow,
    tiresReady,
    trackLimits: ext?.track_limits ?? 0,
    wheelFlat,
    minWear,
    tcMap: ext?.tc ?? 0,
    absMap: ext?.abs ?? 0,
    antiStall: tel.anti_stall,
    impact: tel.last_impact_magnitude,
    slipMin,
    slipMax,
    lapInvalidated: !!ext?.lap_invalidated,
    absActive: !!ext?.abs_active,
    tcActive: !!ext?.tc_active,
    ...(me?.path_lateral != null && me.track_edge != null && Number.isFinite(me.path_lateral) && Number.isFinite(me.track_edge)
      ? { lateral: me.path_lateral, trackEdge: me.track_edge }
      : {}),
  };
}
