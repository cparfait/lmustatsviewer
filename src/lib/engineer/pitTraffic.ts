/**
 * Stands : box partagé et trafic à la sortie (module pur, horloge en paramètre).
 *
 * - **Box partagé** : en endurance, deux voitures d'une même équipe se partagent
 *   parfois le box. On apprend la position du box du joueur (distance-tour à
 *   l'arrêt, `pit_state` 3) ; toute autre voiture arrêtée à moins de `BOX_M` est
 *   notée comme « partage le box ». Si l'une d'elles y est quand le joueur rentre,
 *   on le prévient.
 * - **Sortie des stands** : la position de la sortie est apprise sur les sorties
 *   observées (joueur et adversaires). Quand le joueur ressort, on prévient si une
 *   voiture arrive en piste juste derrière la sortie ; quand il approche de la
 *   sortie en piste, on prévient si un adversaire en sort devant lui.
 */

import type { LiveStanding } from "@/lib/api";

/** Écart de distance-tour pour considérer deux arrêts au même box (m). */
export const BOX_M = 3;
/** Fenêtre « voiture qui arrive » derrière la sortie (m). */
const EXIT_BEHIND_M = 250;
/** Fenêtre d'approche du joueur vers la sortie, en piste (m avant la sortie). */
const APPROACH_FROM_M = 450;
const APPROACH_TO_M = 60;
/** Anti-radotage par voiture (s). */
const CAR_COOLDOWN_S = 60;

/** Distance « en avant » de `from` vers `to` sur un tour bouclé (m). */
export function aheadDist(from: number, to: number, len: number): number {
  if (!(len > 0)) return to - from;
  return (((to - from) % len) + len) % len;
}

/** Écart le plus court entre deux distances-tour, dans un sens ou dans l'autre (m). */
export function loopGap(a: number, b: number, len: number): number {
  if (!(len > 0)) return Math.abs(a - b);
  const d = aheadDist(a, b, len);
  return Math.min(d, len - d);
}

/**
 * Médiane de distances-tour sur un tour bouclé. Les stands sont souvent à cheval sur
 * la ligne d'arrivée (entrée à 5 380 m, sortie à 20 m d'un tour de 5 400 m) : une
 * médiane ordinaire de 5 390, 5 395 et 10 donnerait 5 390 par chance, mais de 10, 15
 * et 5 395 elle donnerait 15 alors que la moitié des passages sont de l'autre côté.
 * On coupe le cercle au plus grand trou entre deux valeurs, on déroule, puis on
 * prend la médiane, ramenée dans [0, len). Sans longueur connue : médiane ordinaire.
 * `upper` : nombre pair de valeurs → la plus haute des deux du milieu (une position
 * vraiment vue) au lieu de leur moyenne.
 */
export function circularMedian(xs: readonly number[], len: number, upper = false): number | null {
  if (!xs.length) return null;
  const mid = (v: number[]) => {
    const m = v.length >> 1;
    return v.length % 2 || upper ? v[m] : (v[m - 1] + v[m]) / 2;
  };
  if (!(len > 0)) return mid([...xs].sort((a, b) => a - b));
  const s = xs.map((x) => ((x % len) + len) % len).sort((a, b) => a - b);
  // Plus grand trou : entre s[i-1] et s[i], ou entre la dernière et la première (par la ligne).
  let cut = 0;
  let gap = s[0] + len - s[s.length - 1];
  for (let i = 1; i < s.length; i++)
    if (s[i] - s[i - 1] > gap) {
      gap = s[i] - s[i - 1];
      cut = i;
    }
  const unrolled = [...s.slice(cut), ...s.slice(0, cut).map((x) => x + len)];
  return mid(unrolled) % len;
}

export type PitTrafficEvent =
  | { kind: "boxOccupied"; driver: string }
  | { kind: "exitTraffic"; driver: string }
  | { kind: "rivalExiting"; driver: string };

interface Sample {
  dist: number;
  t: number;
}

export class PitTrafficWatcher {
  private boxSamples: number[] = [];
  private sharers = new Set<string>();
  private exits: number[] = [];
  /** Longueur du tour vue à la dernière trame (m), pour les médianes à cheval sur la ligne. */
  private len = 0;
  private prevInPits = new Map<string, boolean>();
  private prevPitState = new Map<string, number>();
  private lastPos = new Map<string, Sample>();
  private speeds = new Map<string, number>();
  private said = new Map<string, number>();
  private playerWasExiting = false;

  reset() {
    this.boxSamples = [];
    this.sharers.clear();
    this.prevInPits.clear();
    this.prevPitState.clear();
    this.lastPos.clear();
    this.speeds.clear();
    this.said.clear();
    this.playerWasExiting = false;
    // La sortie des stands est propre au circuit : gardée tant qu'on ne change pas.
  }

  /** Nouveau circuit : la sortie apprise ne vaut plus. */
  resetTrack() {
    this.reset();
    this.exits = [];
  }

  /** Position du box du joueur (médiane des arrêts), ou null. */
  get box(): number | null {
    return circularMedian(this.boxSamples, this.len, true);
  }

  /** Position de la sortie des stands (médiane des sorties vues), ou null. */
  get exit(): number | null {
    return circularMedian(this.exits, this.len, true);
  }

  /** Voitures qui partagent le box du joueur. */
  get boxSharers(): string[] {
    return [...this.sharers];
  }

  /** Une voiture qui partage le box y est-elle en ce moment ? */
  occupant(standings: LiveStanding[]): string | null {
    const s = standings.find((x) => !x.is_player && this.sharers.has(x.driver) && x.in_pits && (x.pit_state ?? 0) >= 2);
    return s?.driver ?? null;
  }

  private cool(key: string, nowS: number): boolean {
    const last = this.said.get(key) ?? -Infinity;
    if (nowS - last < CAR_COOLDOWN_S) return false;
    this.said.set(key, nowS);
    return true;
  }

  update(nowS: number, standings: LiveStanding[], trackLength: number): PitTrafficEvent[] {
    const out: PitTrafficEvent[] = [];
    const len = trackLength > 0 ? trackLength : 0;
    if (len > 0) this.len = len;
    const me = standings.find((s) => s.is_player);
    // Vitesses estimées (m/s) par voiture, à partir de la distance-tour.
    const prevDist = new Map<string, number>();
    for (const s of standings) {
      const prev = this.lastPos.get(s.driver);
      if (prev) prevDist.set(s.driver, prev.dist);
      if (prev && nowS > prev.t) {
        const d = aheadDist(prev.dist, s.lap_dist, len);
        const v = d / (nowS - prev.t);
        if (v >= 0 && v < 120) this.speeds.set(s.driver, v);
      }
      this.lastPos.set(s.driver, { dist: s.lap_dist, t: nowS });
    }
    for (const s of standings) {
      const ps = s.pit_state ?? 0;
      // Arrêt au box : apprentissage (joueur) ou repérage d'un partage (autres).
      if (ps === 3 && this.prevPitState.get(s.driver) !== 3) {
        if (s.is_player) this.boxSamples.push(s.lap_dist);
        else if (this.box != null && loopGap(s.lap_dist, this.box, len) < BOX_M) this.sharers.add(s.driver);
      }
      // Sortie de la voie des stands : position de la sortie.
      // Une voiture renvoyée du garage en piste « sort » loin des stands : on exige un
      // déplacement plausible depuis la trame d'avant (comme pour l'entrée).
      const pd = prevDist.get(s.driver);
      const moved = pd != null && loopGap(pd, s.lap_dist, len) < 150;
      if (this.prevInPits.get(s.driver) === true && !s.in_pits && s.lap_dist > 0 && moved) {
        this.exits.push(s.lap_dist);
        if (this.exits.length > 25) this.exits.shift();
      }
      this.prevPitState.set(s.driver, ps);
      this.prevInPits.set(s.driver, s.in_pits);
    }
    if (!me) return out;

    // Le joueur rentre (demande d'arrêt ou entrée dans la voie) : box occupé ?
    const myState = me.pit_state ?? 0;
    if (myState === 1 || myState === 2) {
      const who = this.occupant(standings);
      if (who && this.cool(`box:${who}`, nowS)) out.push({ kind: "boxOccupied", driver: who });
    }

    const exit = this.exit;
    if (exit == null) return out;
    // Le joueur ressort : voiture qui arrive juste derrière la sortie ?
    const exiting = me.in_pits && myState === 4;
    if (exiting && !this.playerWasExiting) {
      const coming = standings
        .filter((s) => !s.is_player && !s.in_pits)
        .map((s) => ({ s, d: aheadDist(s.lap_dist, exit, len) }))
        .filter(({ s, d }) => d > 0 && d < EXIT_BEHIND_M && (this.speeds.get(s.driver) ?? 0) > 25)
        .sort((a, b) => a.d - b.d)[0];
      if (coming && this.cool(`exit:${coming.s.driver}`, nowS)) out.push({ kind: "exitTraffic", driver: coming.s.driver });
    }
    this.playerWasExiting = exiting;

    // Le joueur approche de la sortie en piste : un adversaire en sort devant lui ?
    if (!me.in_pits) {
      const toExit = aheadDist(me.lap_dist, exit, len);
      if (toExit > APPROACH_TO_M && toExit < APPROACH_FROM_M) {
        const rival = standings.find(
          (s) => !s.is_player && s.in_pits && (s.pit_state ?? 0) === 4 && (this.speeds.get(s.driver) ?? 0) > 8,
        );
        if (rival && this.cool(`rival:${rival.driver}`, nowS)) out.push({ kind: "rivalExiting", driver: rival.driver });
      }
    }
    return out;
  }
}
