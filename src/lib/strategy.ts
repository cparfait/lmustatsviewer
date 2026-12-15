/**
 * Calculs de stratégie déterministes (source unique de vérité).
 *
 * Centralise l'estimation « tours restants de session » et le bilan carburant
 * pour finir, auparavant dupliqués (avec des règles divergentes) entre
 * `Live.tsx::computeFuelToFinish` et `ai/context/live-context.ts`. Consommé par
 * la page Live (KV + alertes vocales) et par le contexte du Coach IA — le LLM
 * reçoit ces chiffres calculés en code et ne doit PAS les recalculer.
 *
 * Conventions : conso = moyenne glissante 5 tours (backend `live.rs`) ; course au
 * temps = tours comptés jusqu'au drapeau du leader (`timedRaceLaps`), la marge de
 * sécurité étant à part (`lapsToCover`).
 */

import type { LiveData, LiveStanding } from "@/lib/api";

export interface StrategySnapshot {
  /** Conso moyenne (L/tour, moyenne glissante 5 tours côté backend). */
  fuelPerLap: number;
  /** Autonomie courante en tours (carburant restant / conso). */
  fuelLapsRemaining: number;
  /** Tours restants de session (au tour ou estimés au temps) — null si inestimable. */
  sessionLapsLeft: number | null;
  /**
   * Tours à couvrir en essence et en énergie pour finir : distance réelle jusqu'à
   * l'arrivée + marge de sécurité (course au temps), sinon `sessionLapsLeft`. À utiliser
   * pour toute décision d'arrêt ou de plein ; `sessionLapsLeft` sert à compter les tours.
   */
  lapsToCover: number | null;
  /** Litres nécessaires pour couvrir `lapsToCover` — null si inestimable. */
  fuelNeeded: number | null;
  /** Litres à ajouter pour finir (négatif = marge restante) — null si inestimable. */
  fuelToAdd: number | null;
}

/**
 * Tours de retard du joueur sur le leader (0 si inconnu). Course au nombre de tours :
 * la course finit quand le LEADER boucle le dernier tour, une voiture attardée en
 * fait donc moins que `max_laps - tours faits`.
 */
export function lapsBehindLeader(d: Pick<LiveData, "standings"> | null | undefined): number {
  const me = d?.standings.find((s) => s.is_player);
  return Math.max(0, me?.laps_behind_leader ?? 0);
}

/**
 * Tours restants d'une course au nombre de tours, pour une voiture qui a fait
 * `done` tours avec `behind` tours de retard ; null hors course au tour.
 */
export function raceLapsLeft(sc: LiveData["session"], done: number, behind = 0): number | null {
  if (!sc || !(sc.max_laps > 0 && sc.max_laps < 1000)) return null;
  return sc.max_laps - done - Math.max(0, behind);
}

/** Marge ajoutée à la distance à couvrir en course au temps (tours). */
export const FINISH_MARGIN_LAPS = 0.5;
/** Dérive de rythme envisagée d'ici la fin (part du temps restant)… */
const PACE_DRIFT = 0.01;
/** … au moins et au plus cette part d'un tour du leader. */
const DRIFT_MIN_LAPS = 0.05;
const DRIFT_MAX_LAPS = 0.5;

export interface TimedRaceLaps {
  /** Passages de ligne qu'il nous reste (tour en cours compris). */
  lapsLeft: number;
  /** Distance jusqu'à l'arrivée (tours, fraction) : fin du tour en cours + tours complets. */
  distance: number;
  /** Tours que le leader bouclera encore (tour en cours compris). */
  leaderLapsLeft: number;
  /** Le leader passe la ligne tout près de la fin du temps : un tour de plus ou de moins possible. */
  tight: boolean;
  /** Temps au tour retenus (s). */
  myPace: number;
  leaderPace: number;
}

/** Arrondi supérieur tolérant : 3,0000001 reste 3 (le leader et nous au même rythme). */
const ceilLaps = (x: number) => Math.max(0, Math.ceil(x - 1e-6));

/**
 * Course au temps : quand le temps s'arrête, le leader finit son tour, puis chacun finit
 * le sien. Passages de ligne restants d'après la place en piste et le rythme du leader et
 * les nôtres ; `extraS` repousse la fin du temps. Null hors course au temps, ou sans
 * rythme ou position connus.
 */
export function timedRaceLaps(sc: LiveData["session"], standings: readonly LiveStanding[], extraS = 0): TimedRaceLaps | null {
  if (!sc || sc.session < 10 || !(sc.end_et > 0) || sc.end_et <= sc.session_time) return null;
  if (sc.max_laps > 0 && sc.max_laps < 1000) return null; // course aux tours
  const lapLen = sc.track_length;
  const me = standings.find((s) => s.is_player);
  const leader = standings.find((s) => s.position === 1);
  if (!me || !leader || !(lapLen > 0)) return null;
  const leaderPace = paceLapTime(leader.last_lap_time, leader.best_lap_time);
  const myPace = paceLapTime(me.last_lap_time, me.best_lap_time);
  if (!(leaderPace > 0) || !(myPace > 0)) return null;
  const T = sc.end_et - sc.session_time + extraS;
  const left = (s: LiveStanding) => 1 - Math.max(0, Math.min(1, s.lap_dist / lapLen));

  // Passages du leader : 1er à la fin de son tour, puis un par tour ; drapeau au premier après T.
  const first = left(leader) * leaderPace;
  const k = ceilLaps((T - first) / leaderPace);
  const flag = first + k * leaderPace;
  const tight = Math.min(flag - T, T - (flag - leaderPace)) < 0.05 * leaderPace;
  // Nous : arrivée à notre premier passage après le drapeau du leader.
  const j = ceilLaps((flag - left(me) * myPace) / myPace);
  return { lapsLeft: j + 1, distance: left(me) + j, leaderLapsLeft: k + 1, tight, myPace, leaderPace };
}

/**
 * Distance à couvrir pour finir une course au temps, marge comprise : celle d'un leader
 * un peu plus rapide que prévu (un tour de plus quand c'est serré) + `FINISH_MARGIN_LAPS`.
 */
function timedLapsToCover(sc: NonNullable<LiveData["session"]>, standings: readonly LiveStanding[], t: TimedRaceLaps): number {
  const drift = Math.min(DRIFT_MAX_LAPS * t.leaderPace, Math.max(DRIFT_MIN_LAPS * t.leaderPace, PACE_DRIFT * (sc.end_et - sc.session_time)));
  return Math.max(t.distance, timedRaceLaps(sc, standings, drift)?.distance ?? 0) + FINISH_MARGIN_LAPS;
}

/**
 * Bilan stratégie depuis un snapshot live. `null` tant que la conso n'est pas
 * mesurée (< 2 franchissements de ligne) ou hors session.
 */
export function computeStrategy(
  sc: LiveData["session"],
  player: LiveData["player"],
  tel: LiveData["telemetry"],
  lapsBehind = 0,
  standings: readonly LiveStanding[] = [],
): StrategySnapshot | null {
  if (!sc || !tel || tel.fuel_consumption <= 0) return null;

  // Tours restants : course au tour, sinon au temps, jusqu'au drapeau du leader.
  // max_laps >= 1000 = sentinelle « course au temps ».
  let sessionLapsLeft: number | null = null;
  let lapsToCover: number | null = null;
  if (sc.max_laps > 0 && sc.max_laps < 1000) {
    const left = sc.max_laps - (player?.total_laps ?? 0) - Math.max(0, lapsBehind);
    if (left > 0) sessionLapsLeft = left;
  } else if (sc.end_et > 0 && sc.end_et > sc.session_time) {
    const timed = timedRaceLaps(sc, standings);
    const lapTime = paceLapTime(player?.last_lap_time ?? 0, player?.best_lap_time ?? 0);
    if (timed) {
      sessionLapsLeft = timed.lapsLeft;
      lapsToCover = timedLapsToCover(sc, standings, timed);
    } else if (lapTime > 0) {
      // Essais, qualif, ou leader sans chrono : notre seul rythme, +1 pour le tour entamé.
      sessionLapsLeft = Math.ceil((sc.end_et - sc.session_time) / lapTime) + 1;
    }
  }

  lapsToCover ??= sessionLapsLeft;

  const fuelNeeded = lapsToCover != null ? lapsToCover * tel.fuel_consumption : null;
  return {
    fuelPerLap: tel.fuel_consumption,
    fuelLapsRemaining: tel.fuel_laps_remaining,
    sessionLapsLeft,
    lapsToCover,
    fuelNeeded,
    fuelToAdd: fuelNeeded != null ? fuelNeeded - tel.fuel : null,
  };
}

/** Au-delà de ce rapport au meilleur tour, le dernier tour n'est pas un tour de course. */
export const SLOW_LAP_RATIO = 1.07;

/**
 * Tour de référence pour compter les tours restants d'une course au temps : le dernier
 * tour s'il est représentatif, sinon le meilleur. Un tour d'entrée ou de sortie des
 * stands (la ligne est souvent dans la voie des stands), un tour sous drapeau jaune ou
 * après une sortie gonflerait le temps et ferait **sous-estimer** les tours restants,
 * donc l'essence pour finir (relevé du 2026-12-11). Le meilleur tour, lui, surestime un
 * peu : on embarque un peu trop, jamais trop peu.
 */
export function paceLapTime(last: number, best: number): number {
  if (best > 0 && (!(last > 0) || last > best * SLOW_LAP_RATIO)) return best;
  return last > 0 ? last : 0;
}

/** Bilan « carburant pour finir » avec réserve (T13 #157). */
export interface FuelToEnd {
  /** Litres à ajouter pour finir **avec la réserve** ; ≤ 0 = suffisant. */
  toAdd: number;
  sufficient: boolean;
  /** Tours de marge au-delà du besoin exact (positif = surplus). */
  marginLaps: number;
}

/**
 * « Carburant pour finir » avec une **réserve** configurable (en tours), T13 #157.
 * `null` si les tours restants ou la conso ne sont pas connus.
 */
export function fuelToEnd(s: StrategySnapshot, reserveLaps: number): FuelToEnd | null {
  if (s.sessionLapsLeft == null || s.fuelToAdd == null || s.fuelPerLap <= 0) return null;
  const toAdd = s.fuelToAdd + Math.max(0, reserveLaps) * s.fuelPerLap;
  return {
    toAdd,
    sufficient: toAdd <= 0,
    marginLaps: -s.fuelToAdd / s.fuelPerLap,
  };
}

/**
 * Résumé compact (anglais) pour le contexte du Coach IA, sous le marqueur
 * `--- STRATEGY COMPUTER ---` : le prompt indique au modèle de faire confiance
 * à ces chiffres plutôt que de les déduire.
 */
export function strategyToText(s: StrategySnapshot): string {
  const lines: string[] = [];
  lines.push(
    `Avg consumption: ${s.fuelPerLap.toFixed(2)} L/lap · fuel range: ~${s.fuelLapsRemaining.toFixed(1)} laps`,
  );
  if (s.sessionLapsLeft != null) {
    lines.push(`Session laps remaining: ~${s.sessionLapsLeft}`);
  }
  if (s.fuelNeeded != null && s.fuelToAdd != null) {
    const excess = -s.fuelToAdd; // litres en trop (>0 = excédent embarqué)
    // Marge de sécurité « normale » = ~1 tour de conso (min 1 L).
    const safety = Math.max(s.fuelPerLap, 1);
    if (s.fuelToAdd > 0.05) {
      lines.push(
        `Verdict: FUEL SHORT — need ${s.fuelNeeded.toFixed(1)} L total, ADD ${s.fuelToAdd.toFixed(1)} L (or save fuel)`,
      );
    } else if (excess > safety * 2) {
      // Sur-remplissage notable : surpoids inutile → conseiller d'alléger.
      const couldDrop = excess - safety; // on garde ~1 tour de marge
      lines.push(
        `Verdict: OVER-FUELED — carrying ~${excess.toFixed(1)} L more than needed for the remaining ${s.sessionLapsLeft} laps. Recommend removing ~${couldDrop.toFixed(1)} L to save weight (keep ~1 lap safety margin). This is NOT "fine" — excess fuel = dead weight and lost lap time.`,
      );
    } else {
      lines.push(
        `Verdict: fuel sufficient to the end (healthy margin ${excess.toFixed(1)} L)`,
      );
    }
  }
  return lines.join("\n");
}
