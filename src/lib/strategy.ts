/**
 * Calculs de stratégie déterministes (source unique de vérité).
 *
 * Centralise l'estimation « tours restants de session » et le bilan carburant
 * pour finir, auparavant dupliqués (avec des règles divergentes) entre
 * `Live.tsx::computeFuelToFinish` et `ai/context/live-context.ts`. Consommé par
 * la page Live (KV + alertes vocales) et par le contexte du Coach IA — le LLM
 * reçoit ces chiffres calculés en code et ne doit PAS les recalculer.
 *
 * Conventions : conso = médiane glissante des 5 derniers tours au vert (backend `live.rs`) ; course au
 * temps = tours comptés jusqu'au drapeau du leader (`timedRaceLaps`), la marge de
 * sécurité étant à part (`lapsToCover`).
 */

import type { LiveData, LiveStanding, RaceStops } from "@/lib/api";
import { stopsNeeded } from "@/lib/engineer/pitWindow";

export interface StrategySnapshot {
  /** Conso (L/tour, médiane glissante de 5 tours au vert côté backend). */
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
  /**
   * Part de marge de sécurité dans `lapsToCover` (tours) : `FINISH_MARGIN_LAPS` en course au
   * temps, 0 sinon. Elle compte dans ce qu'on remet au stand, jamais pour décider d'un arrêt
   * (D-103) : `stopLapsToCover` = `lapsToCover − finishMarginLaps`.
   */
  finishMarginLaps?: number;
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
 * Part du tour en cours déjà faite par le joueur (0-1), d'après sa place en piste ;
 * 0 si inconnue. L'autonomie (tours) part d'ici, pas de la ligne.
 */
export function playerLapFraction(d: Pick<LiveData, "standings" | "session"> | null | undefined): number {
  const me = d?.standings.find((s) => s.is_player);
  const len = d?.session?.track_length ?? 0;
  // Avant le vert d'une course (grille, tour de formation) : le tour en cours n'est pas un
  // tour de course, rien n'est encore fait sur la distance (revue 2026-12-19).
  if (d?.session && isPreGreenRace(d.session)) return 0;
  return me && len > 0 ? Math.max(0, Math.min(1, me.lap_dist / len)) : 0;
}

/** Course pas encore lancée : phases rF2 1 à 4 (reconnaissance, grille, formation, décompte). */
export function isPreGreenRace(sc: Pick<NonNullable<LiveData["session"]>, "session" | "game_phase">): boolean {
  return sc.session >= 10 && sc.game_phase >= 1 && sc.game_phase <= 4;
}

/** Phase rF2 du tour de formation : il se roule sur l'essence de la course. */
const FORMATION_PHASE = 3;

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
  /** Temps au tour retenus (s) ; 0 = inconnu, après le drapeau seulement. */
  myPace: number;
  leaderPace: number;
}

/** Arrondi supérieur tolérant : 3,0000001 reste 3 (le leader et nous au même rythme). */
const ceilLaps = (x: number) => Math.max(0, Math.ceil(x - 1e-6));

/** Plus petit nombre de tours `n` tel que `n × pace + arrêts(n)` couvre `time` secondes. */
function lapsUntil(time: number, pace: number, stopS: (laps: number) => number): number {
  let n = ceilLaps(time / pace);
  while (n > 0 && (n - 1) * pace + stopS(n - 1) >= time - 1e-6 * pace) n--;
  return n;
}

/** Durée d'un relais à plein du joueur (s), référence pour les voitures dont on ne sait rien. */
function myStintS(stops: RaceStops | null | undefined, standings: readonly LiveStanding[], pace: number): number | null {
  const me = standings.find((s) => s.is_player);
  const own = me ? paceLapTime(me.last_lap_time, me.best_lap_time) : pace;
  return stops && stops.stint_laps >= 1 && own > 0 ? stops.stint_laps * own : null;
}

/**
 * Relais d'une voiture : autonomie restante et relais à plein (tours). Le joueur : mesuré.
 * Une autre : même durée de relais que nous, ramenée entre les bornes que donnent ses
 * arrêts déjà faits (`n` arrêts en `L` tours → relais entre L/(n+1) et L/n).
 */
function carStint(
  stops: RaceStops | null | undefined,
  s: LiveStanding,
  pace: number,
  stintS: number | null,
): { range: number; stint: number; lossS: number; nextS: number } | null {
  if (!stops || !(stops.loss_s > 0) || stintS == null) return null;
  if (s.is_player) return stops.range_laps > 0 ? { range: stops.range_laps, stint: stops.stint_laps, lossS: stops.loss_s, nextS: stops.next_loss_s ?? stops.loss_s } : null;
  const n = Math.max(0, s.num_pitstops || 0);
  const done = Math.max(0, s.total_laps || 0);
  let stint = Math.max(1, stintS / pace, done / (n + 1));
  if (n >= 2) stint = Math.max(1, Math.min(stint, done / n));
  const used = Math.max(0, Math.min(stint, done - n * stint));
  return { range: Math.max(0.01, stint - used), stint, lossS: stops.loss_s, nextS: stops.loss_s };
}

/**
 * Course au temps : quand le temps s'arrête, le leader finit son tour, puis chacun finit
 * le sien. Passages de ligne restants d'après la place en piste et le rythme du leader et
 * les nôtres ; `extraS` repousse la fin du temps. Null hors course au temps, ou sans
 * rythme ou position connus.
 *
 * Le temps des arrêts à venir (`sc.race_stops`, D-109) est retiré, pour le leader comme pour
 * nous : sans lui, 6 h de course comptaient 3 tours de trop. `spareLeaderStops` arrêts du
 * leader ne sont pas comptés (prudence : ses relais sont estimés, pas connus).
 */
export function timedRaceLaps(
  sc: LiveData["session"],
  standings: readonly LiveStanding[],
  extraS = 0,
  car?: LiveStanding,
  spareLeaderStops = 0,
): TimedRaceLaps | null {
  // Horloge à zéro : le leader finit son tour, puis chacun le sien — il reste 1 à 2 tours,
  // comptés comme si le temps venait de s'arrêter (audit 2026-12-19, C-12).
  if (!sc || sc.session < 10 || !(sc.end_et > 0)) return null;
  if (sc.max_laps > 0 && sc.max_laps < 1000) return null; // course aux tours
  const lapLen = sc.track_length;
  // `car` : une autre voiture que la nôtre (relais des rivaux, même calcul).
  const me = car ?? standings.find((s) => s.is_player);
  const leader = standings.find((s) => s.position === 1);
  if (!me || !leader || !(lapLen > 0)) return null;
  const T = Math.max(0, sc.end_et - sc.session_time) + extraS;
  const leaderPace = paceLapTime(leader.last_lap_time, leader.best_lap_time);
  // Pas un tour chronométré (coupes, départ raté) : une fois le temps écoulé, seule la place en
  // piste compte encore, et le rythme du leader donne la distance la plus longue possible. Sans
  // lui, « environ 2 tours d'essence » tombait dans le dernier tour (course du 31/12, C-1).
  const myPace = paceLapTime(me.last_lap_time, me.best_lap_time) || (T <= 0 ? leaderPace : 0);
  const left = (s: LiveStanding) => 1 - Math.max(0, Math.min(1, s.lap_dist / lapLen));
  // Arrivées déjà jugées (rF2 `mFinishStatus` ≠ 0) : la voiture a fini, ou le drapeau est
  // déjà sorti et elle n'a plus que son tour en cours (revue 2026-12-19).
  if (me.finish_status) return { lapsLeft: 0, distance: 0, leaderLapsLeft: 0, tight: false, myPace, leaderPace };
  if (leader.finish_status === 1) return { lapsLeft: 1, distance: left(me), leaderLapsLeft: 0, tight: false, myPace, leaderPace };
  if (!(leaderPace > 0) || !(myPace > 0)) return null;

  // Passages du leader : 1er à la fin de son tour, puis un par tour ; drapeau au premier après T.
  const first = left(leader) * leaderPace;
  const stopTime = (s: LiveStanding, pace: number, spare = 0) => {
    const st = carStint(sc.race_stops, s, pace, myStintS(sc.race_stops, standings, myPace));
    const frac = 1 - left(s);
    return (laps: number) => {
      const n = st ? Math.max(0, (stopsNeeded(left(s) + laps, st.range, st.stint, frac) ?? 0) - spare) : 0;
      // Menu du jeu : pour le prochain arrêt seulement (C-4), un arrêt type ensuite.
      return st && n > 0 ? st.nextS + (n - 1) * st.lossS : 0;
    };
  };
  // Nos propres arrêts sont mesurés : pas de prudence à ajouter quand c'est nous qui menons.
  const leaderStops = stopTime(leader, leaderPace, leader.is_player ? 0 : spareLeaderStops);
  const k = lapsUntil(T - first, leaderPace, leaderStops);
  const flag = first + k * leaderPace + leaderStops(k);
  const tight = Math.min(flag - T, T - (flag - leaderPace)) < 0.05 * leaderPace;
  // Nous : arrivée à notre premier passage après le drapeau du leader.
  const j = lapsUntil(flag - left(me) * myPace, myPace, me === leader ? leaderStops : stopTime(me, myPace));
  return { lapsLeft: j + 1, distance: left(me) + j, leaderLapsLeft: k + 1, tight, myPace, leaderPace };
}

/**
 * Course au temps : le joueur est-il dans son dernier tour ? Vrai en début de tour seulement
 * (l'estimation bouge en cours de tour) et jamais quand un tour de plus reste possible.
 */
export function isFinalTimedLap(sc: LiveData["session"], standings: readonly LiveStanding[]): boolean {
  const r = timedRaceLaps(sc, standings);
  const me = standings.find((s) => s.is_player);
  if (!sc || !r || !me || me.in_pits || r.lapsLeft !== 1) return false;
  if (r.leaderLapsLeft === 0) return true; // le leader a pris le drapeau
  return !r.tight && me.total_laps > 0 && me.lap_dist / sc.track_length < 0.5;
}

/**
 * Distance à couvrir pour finir une course au temps, marge comprise : celle d'un leader
 * un peu plus rapide que prévu (un tour de plus quand c'est serré), qui s'arrêterait une
 * fois de moins que nous l'estimons, + `FINISH_MARGIN_LAPS`.
 */
function timedLapsToCover(sc: NonNullable<LiveData["session"]>, standings: readonly LiveStanding[], t: TimedRaceLaps): number {
  // Temps écoulé : le leader finit son tour et nous le nôtre. Plus rien à gagner ni à perdre sur
  // l'horloge, donc pas de réserve de rythme : elle ajoutait un tour dans le dernier, et
  // l'ingénieur criait « box, carburant critique » à quelques secondes du drapeau (audit 2027-01-01, C-1).
  if (sc.end_et <= sc.session_time) return t.distance + FINISH_MARGIN_LAPS;
  const drift = Math.min(DRIFT_MAX_LAPS * t.leaderPace, Math.max(DRIFT_MIN_LAPS * t.leaderPace, PACE_DRIFT * Math.max(0, sc.end_et - sc.session_time)));
  return Math.max(t.distance, timedRaceLaps(sc, standings, drift, undefined, 1)?.distance ?? 0) + FINISH_MARGIN_LAPS;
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
  let finishMarginLaps = 0;
  if (sc.max_laps > 0 && sc.max_laps < 1000) {
    const left = sc.max_laps - (player?.total_laps ?? 0) - Math.max(0, lapsBehind);
    if (left > 0) {
      sessionLapsLeft = left;
      // Distance réelle : le tour en cours est déjà entamé, et l'autonomie part d'ici
      // (audit 2026-12-19, C-1). Sans place en piste connue, le tour entier, par prudence.
      const me = standings.find((x) => x.is_player);
      const frac = me && sc.track_length > 0 ? Math.max(0, Math.min(1, me.lap_dist / sc.track_length)) : 0;
      // Tour de formation : pas un tour de course, et ce qu'il en reste se roule encore sur
      // cette essence ; grille et décompte : la course entière (revue 2026-12-19).
      const done = isPreGreenRace(sc) ? (sc.game_phase === FORMATION_PHASE && me ? -(1 - frac) : 0) : frac;
      lapsToCover = Math.max(0, left - done);
    }
  } else if (sc.end_et > 0 && (sc.end_et > sc.session_time || (sc.session >= 10 && !(player?.finish_status ?? 0)))) {
    const timed = timedRaceLaps(sc, standings);
    const lapTime = paceLapTime(player?.last_lap_time ?? 0, player?.best_lap_time ?? 0);
    if (timed) {
      sessionLapsLeft = timed.lapsLeft;
      lapsToCover = timedLapsToCover(sc, standings, timed);
      finishMarginLaps = FINISH_MARGIN_LAPS;
    } else if (lapTime > 0) {
      // Essais, qualif, ou leader sans chrono : notre seul rythme, +1 pour le tour entamé.
      sessionLapsLeft = Math.ceil(Math.max(0, sc.end_et - sc.session_time) / lapTime) + 1;
    }
  }

  lapsToCover ??= sessionLapsLeft;

  const fuelNeeded = lapsToCover != null ? lapsToCover * tel.fuel_consumption : null;
  return {
    fuelPerLap: tel.fuel_consumption,
    fuelLapsRemaining: tel.fuel_laps_remaining,
    sessionLapsLeft,
    lapsToCover,
    finishMarginLaps,
    fuelNeeded,
    fuelToAdd: fuelNeeded != null ? fuelNeeded - tel.fuel : null,
  };
}

/** Distance qui décide d'un arrêt : `lapsToCover` sans la marge de sécurité (D-103). */
export function stopLapsToCover(s: Pick<StrategySnapshot, "lapsToCover" | "finishMarginLaps"> | null | undefined): number | null {
  if (s?.lapsToCover == null) return null;
  return Math.max(0, s.lapsToCover - (s.finishMarginLaps ?? 0));
}

/**
 * « À ajouter pour finir », tel qu'on l'affiche (L). Vraie distance couverte : négatif ou nul
 * (le surplus). Sinon le manque, **marge comprise** : elle s'ajoute à ce qu'on remet, elle ne
 * fait jamais afficher un manque à elle seule (D-103), comme la fenêtre d'arrêt.
 */
export function fuelToAddShown(s: Pick<StrategySnapshot, "fuelToAdd" | "fuelPerLap" | "finishMarginLaps"> | null | undefined): number | null {
  if (s?.fuelToAdd == null) return null;
  const real = s.fuelToAdd - (s.finishMarginLaps ?? 0) * s.fuelPerLap;
  return real > 0 ? s.fuelToAdd : real;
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
 * Verdict « assez pour finir » (D-99), le même pour la radio, la fenêtre d'arrêt et le
 * Coach IA. `rangeLaps` = autonomie de la ressource jugée (essence ou énergie), depuis
 * la place en piste ; `lapsToCover` = distance à couvrir (`StrategySnapshot`).
 *  - `short` : il en manque pour finir → arrêt nécessaire (= `pitWindow().required`) ;
 *  - `tight` : ça passe sans arrêt, mais sous la réserve du pilote → pas d'arrêt pour ça,
 *    lever le pied ;
 *  - `ok` : ça passe avec la réserve.
 * La réserve ne déclenche jamais d'arrêt ; elle s'ajoute à ce qu'on remet au stand.
 */
export interface FinishVerdict {
  kind: "short" | "tight" | "ok";
  /** Autonomie − distance à couvrir (tours ; négatif = manque). */
  marginLaps: number;
  /** Tours à remettre pour finir **avec** la réserve (0 si inutile). */
  toReserveLaps: number;
}

export function finishVerdict(rangeLaps: number | null, lapsToCover: number | null, reserveLaps: number, finishMarginLaps = 0): FinishVerdict | null {
  if (lapsToCover == null || rangeLaps == null || !(rangeLaps > 0)) return null;
  const marginLaps = rangeLaps - lapsToCover;
  const reserve = Math.max(0, reserveLaps);
  // Dans la marge de sécurité de fin de course au temps : ça passe sans arrêt, on lève le
  // pied ; l'arrêt n'est demandé que pour la vraie distance (D-103).
  const stopMargin = Math.max(0, finishMarginLaps);
  return {
    kind: marginLaps < -stopMargin ? "short" : marginLaps < reserve ? "tight" : "ok",
    marginLaps,
    toReserveLaps: Math.max(0, reserve - marginLaps),
  };
}

/** Autonomie en essence (tours) d'un bilan : celle du flux, sinon carburant / conso. */
export function fuelRangeLaps(s: StrategySnapshot): number | null {
  if (s.fuelLapsRemaining > 0) return s.fuelLapsRemaining;
  if (s.fuelNeeded == null || s.fuelToAdd == null || !(s.fuelPerLap > 0)) return null;
  const fuel = s.fuelNeeded - s.fuelToAdd;
  return fuel > 0 ? fuel / s.fuelPerLap : null;
}

/** Réserve et énergie pour le résumé du Coach IA (D-99). */
export interface StrategyTextOpts {
  /** Réserve du pilote (tours), réglage `fuelReserveLaps`. */
  reserveLaps?: number;
  /** Autonomie en énergie virtuelle (tours), si la voiture en a une et qu'elle est mesurée. */
  energyLaps?: number | null;
  /** Conso d'énergie virtuelle (fraction / tour). */
  energyPerLap?: number | null;
}

/**
 * Résumé compact (anglais) pour le contexte du Coach IA, sous le marqueur
 * `--- STRATEGY COMPUTER ---` : le prompt indique au modèle de faire confiance
 * à ces chiffres plutôt que de les déduire. Verdict de `finishVerdict`, le même que
 * la radio : ressource limitante (essence ou énergie) et réserve du pilote (D-99).
 */
export function strategyToText(s: StrategySnapshot, o: StrategyTextOpts = {}): string {
  const reserve = Math.max(0, o.reserveLaps ?? 1);
  const fuelRange = fuelRangeLaps(s);
  const lines: string[] = [];
  lines.push(
    `Avg consumption: ${s.fuelPerLap.toFixed(2)} L/lap · fuel range: ~${(fuelRange ?? s.fuelLapsRemaining).toFixed(1)} laps`,
  );
  if (s.sessionLapsLeft != null) {
    lines.push(`Session laps remaining: ~${s.sessionLapsLeft}`);
  }
  if (s.lapsToCover != null) {
    lines.push(`Distance still to cover (from the car's position, safety margin included): ~${s.lapsToCover.toFixed(1)} laps`);
  }
  const energy = o.energyLaps != null && o.energyLaps > 0 && (fuelRange == null || o.energyLaps < fuelRange);
  if (energy) {
    const v = finishVerdict(o.energyLaps!, s.lapsToCover, reserve, s.finishMarginLaps);
    lines.push(`Limiting resource: VIRTUAL ENERGY (~${o.energyLaps!.toFixed(1)} laps of energy, ~${(fuelRange ?? 0).toFixed(1)} laps of fuel) — judge the stint on energy, not on fuel.`);
    if (v) {
      const pct = o.energyPerLap ? Math.ceil(v.toReserveLaps * o.energyPerLap * 100 - 1e-9) : null;
      if (v.kind === "short")
        lines.push(`Verdict: ENERGY SHORT — a pit stop is required${pct != null ? `; energy to add with the driver's ${reserve}-lap reserve: ~${pct} %` : ""}. Do not advise removing fuel.`);
      else if (v.kind === "tight")
        lines.push(`Verdict: energy enough to finish WITHOUT stopping, but below the driver's ${reserve}-lap reserve (margin ${v.marginLaps.toFixed(1)} laps) — advise saving energy (lift and coast), do NOT call a pit stop for it.`);
      else lines.push(`Verdict: energy sufficient to the end (margin ${v.marginLaps.toFixed(1)} laps).`);
    }
    return lines.join("\n");
  }
  const v = finishVerdict(fuelRange, s.lapsToCover, reserve, s.finishMarginLaps);
  if (v) {
    const litres = (laps: number) => (laps * s.fuelPerLap).toFixed(1);
    if (v.kind === "short") {
      lines.push(
        `Verdict: FUEL SHORT — a pit stop is required: ADD ${litres(v.toReserveLaps)} L (driver's ${reserve}-lap reserve included), or save fuel`,
      );
    } else if (v.kind === "tight") {
      lines.push(
        `Verdict: fuel enough to finish WITHOUT stopping, but below the driver's ${reserve}-lap reserve (margin ${v.marginLaps.toFixed(1)} laps, ${litres(v.marginLaps)} L) — advise lift and coast, do NOT call a pit stop for it.`,
      );
    } else {
      // Sur-remplissage notable : surpoids inutile → conseiller d'alléger, réserve gardée.
      const excess = v.marginLaps * s.fuelPerLap;
      const keep = Math.max(reserve * s.fuelPerLap, Math.max(s.fuelPerLap, 1));
      if (excess > keep + Math.max(s.fuelPerLap, 1)) {
        lines.push(
          `Verdict: OVER-FUELED — carrying ~${excess.toFixed(1)} L more than needed to finish. Recommend removing ~${(excess - keep).toFixed(1)} L to save weight (keep the driver's ${reserve}-lap reserve). This is NOT "fine" — excess fuel = dead weight and lost lap time.`,
        );
      } else {
        lines.push(`Verdict: fuel sufficient to the end, reserve included (margin ${v.marginLaps.toFixed(1)} laps, ${excess.toFixed(1)} L)`);
      }
    }
  }
  return lines.join("\n");
}
