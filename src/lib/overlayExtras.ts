/**
 * Calculs purs des options d'overlays ajoutées le 2026-12-14 : feux de départ et
 * limite de vitesse dans la voie des stands (`flags`), gomme de chaque voiture
 * (`relative`, `standings`), compteurs par classe (`standings`), delta sur
 * plusieurs références (`delta`), radar « voiture qui arrive vite » (`radar`),
 * carte zoomée centrée sur le joueur (`trackmap`), notes de piste (`tracknotes`),
 * fin de course au temps (« +1 tour probable », `dashboard`).
 *
 * Tout est dérivé des données live déjà lues dans la mémoire partagée : aucun
 * appel supplémentaire au jeu.
 */

import type { ApproachCar, LiveData, LiveFlags, LiveStanding, LivePlayer } from "@/lib/api";
import { timedRaceLaps } from "@/lib/strategy";
import { distToBox } from "@/lib/engineer/pitBox";

// ── Feux de départ ───────────────────────────────────────────────────────────

/** rF2 `mGamePhase` : 4 = compte à rebours (feux), 5 = vert. */
const PHASE_COUNTDOWN = 4;
const PHASE_GREEN = 5;

export interface StartLightsView {
  /** Feux rouges allumés. */
  lit: number;
  /** Nombre total de feux. */
  total: number;
  /** Tous verts : départ donné. */
  green: boolean;
}

/**
 * Feux de départ à afficher, ou null hors procédure de départ. Le jeu compte les
 * feux allumés dans `start_light` ; au-delà du total, le départ est donné.
 * `justWentGreen` : le widget le passe à vrai quelques secondes après le vert.
 */
export function startLightsView(flags: LiveFlags | null | undefined, justWentGreen = false): StartLightsView | null {
  if (!flags) return null;
  const total = Math.max(0, Math.min(10, flags.num_red_lights ?? 0));
  if (total <= 0) return null;
  const light = Math.max(0, flags.start_light ?? 0);
  if (flags.game_phase === PHASE_COUNTDOWN) {
    return { lit: Math.min(light, total), total, green: light > total };
  }
  if (flags.game_phase === PHASE_GREEN && justWentGreen) return { lit: 0, total, green: true };
  return null;
}

// ── Limite de vitesse dans la voie des stands ───────────────────────────────

export interface PitSpeedView {
  /** Limite (km/h, arrondie). */
  limitKmh: number;
  /** Vitesse actuelle (km/h, arrondie). */
  speedKmh: number;
  /** Au-dessus de la limite (tolérance 0,5 km/h). */
  over: boolean;
  /**
   * Distance (m) jusqu'à notre emplacement, quand on s'y rend (`pit_state` 2) et qu'il
   * est connu : donné par le jeu (`mPitLapDist`), sinon appris au premier arrêt par
   * l'ingénieur (`pit_boxes`, même source que son décompte « trois, deux, un, box »).
   */
  boxM: number | null;
}

/** Au-delà (m), la distance au stand n'est pas montrée : l'emplacement est encore loin. */
export const PIT_BOX_SHOW_M = 1000;

/**
 * Limite de vitesse de la voie des stands (`extended.pit_speed_limit`, m/s),
 * affichée seulement quand on y est ou qu'on y entre (`pit_state` ≥ 2 ou
 * `in_pits`). Null sinon, ou si le jeu ne donne pas la limite.
 * `learnedBox` : emplacement appris pour ce circuit (m sur le tour), si le jeu ne le donne pas.
 */
export function pitSpeedView(
  data: Pick<LiveData, "extended" | "telemetry" | "player" | "standings"> & { session?: LiveData["session"] },
  learnedBox: number | null = null,
): PitSpeedView | null {
  const limit = data.extended?.pit_speed_limit ?? 0;
  if (!(limit > 0)) return null;
  const me = data.standings.find((s) => s.is_player);
  const inLane = (me?.in_pits ?? false) || (data.player?.pit_state ?? 0) >= 2;
  if (!inLane || me?.in_garage) return null;
  const limitKmh = limit * 3.6;
  const speed = data.telemetry?.speed_kmh ?? 0;
  return { limitKmh: Math.round(limitKmh), speedKmh: Math.round(speed), over: speed > limitKmh + 0.5, boxM: pitBoxDistance(data, learnedBox) };
}

/**
 * Distance (m) jusqu'à notre emplacement au stand, en avant sur le tour, pendant qu'on
 * s'y rend (`pit_state` 2). Null s'il est inconnu, derrière, ou à plus de `PIT_BOX_SHOW_M`.
 * Même calcul que le décompte vocal de l'ingénieur (`distToBox`, `engineer/pitBox.ts`).
 */
export function pitBoxDistance(
  data: Pick<LiveData, "player" | "standings"> & { session?: LiveData["session"] },
  learnedBox: number | null = null,
): number | null {
  if ((data.player?.pit_state ?? 0) !== 2) return null;
  const me = data.standings.find((s) => s.is_player);
  const L = data.session?.track_length ?? 0;
  const gameBox = data.player?.pit_lap_dist ?? 0;
  const box = gameBox > 0 ? gameBox : learnedBox != null && learnedBox > 0 ? learnedBox : null;
  if (box == null || !me || !(L > 0)) return null;
  const d = distToBox(me.lap_dist, box, L);
  return d >= 0 && d <= PIT_BOX_SHOW_M ? Math.round(d) : null;
}

// ── Gomme de chaque voiture ─────────────────────────────────────────────────

/** Lettre courte d'un composé du jeu (« Soft » → S, « Wet » → W). */
function compoundLetter(name: string): string {
  const n = name.trim().toLowerCase();
  if (!n) return "";
  if (/wet|rain|pluie|lluvia|regen|pioggia|chuva/.test(n)) return "W";
  if (/inter/.test(n)) return "I";
  if (/hyper|ultra|super/.test(n)) return "U";
  if (/soft|tendre|blanda|weich|morbid|macio/.test(n)) return "S";
  if (/med/.test(n)) return "M";
  if (/hard|dur|hart/.test(n)) return "H";
  return name.trim().slice(0, 2).toUpperCase();
}

/** Couleur d'un composé (lettre courte). */
export function compoundColor(letter: string): string {
  switch (letter) {
    case "S":
    case "U":
      return "#f87171";
    case "M":
      return "#facc15";
    case "H":
      return "#e5e7eb";
    case "I":
      return "#4ade80";
    case "W":
      return "#60a5fa";
    default:
      return "rgba(255,255,255,0.6)";
  }
}

/** Lettre de la gomme d'un pneu d'après `mCompoundType` (0 tendre … 3 pluie) ; "" si inconnue. */
export function compoundTypeLetter(type: number | null | undefined): string {
  return type === 0 ? "S" : type === 1 ? "M" : type === 2 ? "H" : type === 3 ? "W" : "";
}

/**
 * Gomme courte d'une voiture : « M », ou « S/M » si l'avant et l'arrière
 * diffèrent ; "" si le jeu ne la donne pas.
 */
export function compoundShort(s: Pick<LiveStanding, "front_compound" | "rear_compound">): string {
  const f = compoundLetter(s.front_compound ?? "");
  const r = compoundLetter(s.rear_compound ?? "");
  if (f && r && f !== r) return `${f}/${r}`;
  return f || r;
}

// ── Secteurs du tour en cours ───────────────────────────────────────────────

export interface SectorCell {
  /** `done` : bouclé dans ce tour ; `running` : en cours ; `last` : tour précédent. */
  state: "done" | "running" | "last";
  /** Temps affiché (s), 0 si inconnu. */
  time: number;
  /** Écart à son meilleur secteur (s, négatif = gagné) ; null en cours ou sans référence. */
  delta: number | null;
}

/**
 * Les trois secteurs, du plus frais au plus ancien : ceux du tour en cours dès qu'ils sont
 * bouclés, le secteur en cours avec son chrono, et le tour précédent pour les suivants.
 * `sector` : 1, 2, puis 0 pour le troisième (valeur du jeu). Aux stands ou sans chrono en
 * cours, tout vient du tour précédent.
 */
export function sectorCells(player: LivePlayer | null | undefined, sector: number, live: boolean): SectorCell[] {
  const last = player?.last_sectors ?? [0, 0, 0];
  const best = player?.best_sectors ?? [0, 0, 0];
  const cur = player?.cur_sectors ?? [0, 0];
  const lap = player?.current_lap_time ?? 0;
  const now = live && lap > 0 ? (sector === 0 ? 2 : sector - 1) : -1;
  return [0, 1, 2].map((i) => {
    const done = i < now && cur[i] > 0;
    // Secteur en cours : son chrono n'est juste que si les précédents sont connus.
    if (i === now && cur.slice(0, i).every((v) => v > 0)) {
      return { state: "running", time: Math.max(0, lap - cur.slice(0, i).reduce((a, b) => a + b, 0)), delta: null };
    }
    const time = done ? cur[i] : last[i];
    return { state: done ? "done" : "last", time, delta: time > 0 && best[i] > 0 ? time - best[i] : null };
  });
}

// ── Compteurs par classe ────────────────────────────────────────────────────

export interface ClassCount {
  cls: string;
  /** Voitures en piste (ni au garage, ni abandon, ni disqualifiée). */
  active: number;
  total: number;
  /** Classe du joueur. */
  mine: boolean;
}

/**
 * « GT3 12/18 » par classe, dans l'ordre de la meilleure position de la classe.
 * `finish_status` rF2 : 2 = abandon, 3 = disqualifié.
 */
export function classCounts(standings: LiveStanding[]): ClassCount[] {
  const by = new Map<string, ClassCount & { best: number }>();
  for (const s of standings) {
    const cls = s.vehicle_class || "?";
    let c = by.get(cls);
    if (!c) {
      c = { cls, active: 0, total: 0, mine: false, best: Number.MAX_SAFE_INTEGER };
      by.set(cls, c);
    }
    c.total++;
    if (!s.in_garage && s.finish_status !== 2 && s.finish_status !== 3) c.active++;
    if (s.is_player) c.mine = true;
    if (s.position > 0) c.best = Math.min(c.best, s.position);
  }
  return [...by.values()].sort((a, b) => a.best - b.best).map(({ cls, active, total, mine }) => ({ cls, active, total, mine }));
}

// ── Carte linéaire : une voie par classe ────────────────────────────────────

export interface LaneCar {
  /** Position sur le tour, 0 (ligne) à 1. */
  at: number;
  classPos: number;
  player: boolean;
  inPits: boolean;
}

export interface ClassLane {
  cls: string;
  mine: boolean;
  cars: LaneCar[];
}

/**
 * Voitures en piste rangées par classe, chacune à sa place sur le tour (0 → 1),
 * classes dans l'ordre de leur meilleure position. Sans les voitures au garage,
 * abandonnées ou disqualifiées ; celles aux stands seulement si `withPits`.
 */
export function classLanes(standings: LiveStanding[], trackLen: number, withPits = true): ClassLane[] {
  if (!(trackLen > 0)) return [];
  const by = new Map<string, ClassLane & { best: number }>();
  for (const s of standings) {
    if (s.in_garage || s.finish_status === 2 || s.finish_status === 3) continue;
    if (s.in_pits && !withPits && !s.is_player) continue;
    const cls = s.vehicle_class || "?";
    let lane = by.get(cls);
    if (!lane) {
      lane = { cls, mine: false, cars: [], best: Infinity };
      by.set(cls, lane);
    }
    const at = ((s.lap_dist % trackLen) + trackLen) % trackLen / trackLen;
    lane.cars.push({ at, classPos: s.class_position, player: s.is_player, inPits: s.in_pits });
    if (s.is_player) lane.mine = true;
    if (s.position > 0) lane.best = Math.min(lane.best, s.position);
  }
  return [...by.values()]
    .sort((a, b) => a.best - b.best)
    .map(({ cls, mine, cars }) => ({ cls, mine, cars: cars.sort((a, b) => Number(a.player) - Number(b.player)) }));
}

// ── Delta multi-références ──────────────────────────────────────────────────

export type DeltaRef = "session" | "stint" | "last";

interface LapTrace {
  dist: number[];
  time: number[];
  lapTime: number;
}

/** Trame utile à l'enregistrement des tours. */
export interface DeltaFrame {
  /** Tours bouclés par le joueur. */
  lap: number;
  /** Distance sur le tour (m). */
  dist: number;
  /** Temps écoulé sur le tour (s). */
  time: number;
  /** Dans la voie des stands ou au garage. */
  inPits: boolean;
  /** Temps du dernier tour bouclé (s), lu au franchissement de la ligne. */
  lastLap: number;
}

const MIN_SAMPLES = 40;

function timeAt(tr: LapTrace, d: number): number | null {
  const { dist, time } = tr;
  const n = dist.length;
  if (n < 2 || d < dist[0]) return null;
  if (d >= dist[n - 1]) return time[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] <= d) lo = mid;
    else hi = mid;
  }
  const span = dist[hi] - dist[lo];
  const f = span > 0 ? (d - dist[lo]) / span : 0;
  return time[lo] + (time[hi] - time[lo]) * f;
}

/**
 * Distance sur le tour à lire en face du chrono. `lap_dist` n'avance que 5 fois par seconde,
 * le chrono 20 fois : entre deux, le delta montait puis retombait (jusqu'à +0,17 s contre
 * soi-même). `lap_dist_est` comble l'intervalle (audit 2027-01-01, T-15).
 */
export const deltaDist = (tel: { lap_dist: number; lap_dist_est: number }): number =>
  tel.lap_dist_est > 0 ? tel.lap_dist_est : tel.lap_dist;

/**
 * Enregistre les tours du joueur (distance → temps) et donne le delta à la même
 * distance sur trois références : meilleur tour de la séance, meilleur tour du
 * relais en cours, dernier tour. Un tour passé par les stands ne sert pas de
 * référence ; un passage aux stands ouvre un nouveau relais.
 */
export class DeltaRefRecorder {
  private cur: LapTrace = { dist: [], time: [], lapTime: 0 };
  private tainted = false;
  private lastLapNum = -1;
  private wasInPits = false;
  session: LapTrace | null = null;
  stint: LapTrace | null = null;
  last: LapTrace | null = null;

  push(f: DeltaFrame): void {
    if (f.inPits && !this.wasInPits) this.stint = null; // nouveau relais
    this.wasInPits = f.inPits;
    if (f.inPits) this.tainted = true;

    if (this.lastLapNum < 0) {
      this.lastLapNum = f.lap;
      this.tainted = true; // tour pris en route : pas de référence
    } else if (f.lap > this.lastLapNum) {
      this.finish(f.lastLap);
      this.lastLapNum = f.lap;
      this.tainted = f.inPits;
    } else if (f.lap < this.lastLapNum) {
      this.reset();
      this.lastLapNum = f.lap;
      return;
    }

    const cd = this.cur.dist;
    if (f.dist > 0 && f.time > 0 && (cd.length === 0 || f.dist > cd[cd.length - 1])) {
      cd.push(f.dist);
      this.cur.time.push(f.time);
    }
  }

  private finish(lapTime: number): void {
    const valid = !this.tainted && lapTime > 0 && this.cur.dist.length >= MIN_SAMPLES;
    if (valid) {
      const tr: LapTrace = { dist: this.cur.dist, time: this.cur.time, lapTime };
      this.last = tr;
      if (!this.session || lapTime < this.session.lapTime) this.session = tr;
      if (!this.stint || lapTime < this.stint.lapTime) this.stint = tr;
    } else {
      this.last = null;
    }
    this.cur = { dist: [], time: [], lapTime: 0 };
  }

  /** Nouvelle séance : tout est oublié. */
  reset(): void {
    this.cur = { dist: [], time: [], lapTime: 0 };
    this.tainted = true;
    this.lastLapNum = -1;
    this.session = null;
    this.stint = null;
    this.last = null;
  }

  /** Delta (s, + = plus lent) à la distance `dist`, temps de tour `time` ; null sans référence. */
  delta(ref: DeltaRef, dist: number, time: number): number | null {
    const tr = this[ref];
    if (!tr || !(dist > 0) || !(time > 0)) return null;
    const t = timeAt(tr, dist);
    return t == null ? null : time - t;
  }
}

// ── Radar : voiture qui arrive vite ─────────────────────────────────────────

/** Écart de vitesse minimal (m/s) : ~30 km/h de plus que nous. */
export const CLOSING_MIN_DV = 8;
/** Délai avant de nous rejoindre (s) au-delà duquel on ne signale rien. */
export const CLOSING_MAX_TTC = 3;

/**
 * Voitures qui arrivent par derrière beaucoup plus vite (écart ≥ `minDv` m/s)
 * et qui nous rejoignent dans moins de `maxTtc` s, de la plus pressante à la
 * moins pressante. `lon` < 0 = derrière.
 */
export function closingThreats(
  approaching: ApproachCar[] | undefined,
  minDv = CLOSING_MIN_DV,
  maxTtc = CLOSING_MAX_TTC,
): { id: number; ttc: number; lat: number }[] {
  const out: { id: number; ttc: number; lat: number }[] = [];
  for (const a of approaching ?? []) {
    if (!(a.dv >= minDv) || !(a.lon < 0)) continue;
    const ttc = -a.lon / a.dv;
    if (ttc <= maxTtc) out.push({ id: a.id, ttc, lat: a.lat });
  }
  return out.sort((a, b) => a.ttc - b.ttc);
}

// ── Carte zoomée ─────────────────────────────────────────────────────────────

export type Proj = (p: [number, number]) => [number, number];

/** Facteur de zoom de la carte « navigation ». */
export const NAV_ZOOM = 4;

/**
 * Projection zoomée centrée sur `center` (déjà projeté) : le point du joueur
 * tombe au milieu d'une vue `size` × `size`, agrandie `zoom` fois.
 */
export function zoomProject(project: Proj, center: [number, number], size: number, zoom = NAV_ZOOM): Proj {
  const half = size / 2;
  return (p) => {
    const [x, y] = project(p);
    return [half + (x - center[0]) * zoom, half + (y - center[1]) * zoom];
  };
}

/** Point dans la vue (marge `m`). */
export function inView(pt: [number, number], size: number, m = 0): boolean {
  return pt[0] >= -m && pt[0] <= size + m && pt[1] >= -m && pt[1] <= size + m;
}

// ── Notes de piste ──────────────────────────────────────────────────────────

export interface TrackNote {
  /** Distance sur le tour (m). */
  dist: number;
  text: string;
}

/** Notes par circuit (clé `track_notes` de la configuration). */
export type TrackNotesMap = Record<string, TrackNote[]>;

/** Clé de réglage des notes de piste. */
export const TRACK_NOTES_KEY = "track_notes";

/** Lit la carte des notes stockée (JSON), en écartant les entrées invalides. */
export function parseTrackNotes(raw: string | null | undefined): TrackNotesMap {
  try {
    const m = JSON.parse(raw || "{}");
    if (!m || typeof m !== "object" || Array.isArray(m)) return {};
    const out: TrackNotesMap = {};
    for (const [track, list] of Object.entries(m as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const notes = list
        .filter((n): n is TrackNote => !!n && typeof n.dist === "number" && n.dist >= 0 && typeof n.text === "string" && !!n.text.trim())
        .map((n) => ({ dist: Math.round(n.dist), text: n.text.trim().slice(0, 120) }))
        .sort((a, b) => a.dist - b.dist);
      if (notes.length) out[track] = notes;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Note écrite à dire maintenant : la plus proche devant soi, entre 20 m et
 * l'anticipation (3 s à la vitesse du moment, bornée à 120-450 m), pas encore dite
 * à ce tour (`saidLap` : distance de la note → tour où elle a été dite).
 */
export function spokenNoteDue(
  notes: TrackNote[] | undefined,
  dist: number,
  lapLen: number,
  speedMs: number,
  lap: number,
  saidLap: Map<number, number>,
): TrackNote | null {
  const lead = Math.min(450, Math.max(120, speedMs * 3));
  const next = upcomingNote(notes, dist, lapLen, lead, 0);
  if (!next || next.inM < 20 || saidLap.get(next.note.dist) === lap) return null;
  return next.note;
}

/** Distance (m) devant soi à laquelle une note s'affiche. */
export const NOTE_AHEAD_M = 250;
/** Distance (m) après la note pendant laquelle elle reste affichée. */
export const NOTE_AFTER_M = 30;

/**
 * Prochaine note à afficher à la distance `dist` : la plus proche devant soi
 * dans les `ahead` m (passage de la ligne compris), ou celle qu'on vient de
 * passer (moins de `after` m). `inM` : distance restante (≤ 0 = dépassée).
 */
export function upcomingNote(
  notes: TrackNote[] | undefined,
  dist: number,
  lapLen: number,
  ahead = NOTE_AHEAD_M,
  after = NOTE_AFTER_M,
): { note: TrackNote; inM: number } | null {
  if (!notes?.length || !(dist >= 0)) return null;
  let best: { note: TrackNote; inM: number } | null = null;
  for (const n of notes) {
    let d = n.dist - dist;
    if (lapLen > 0) {
      if (d < -lapLen / 2) d += lapLen;
      else if (d > lapLen / 2) d -= lapLen;
    }
    if (d > ahead || d < -after) continue;
    // Préfère la note à venir la plus proche ; sinon celle qu'on vient de passer.
    const better = !best || (d >= 0 ? best.inM < 0 || d < best.inM : best.inM < 0 && d > best.inM);
    if (better) best = { note: n, inM: d };
  }
  return best;
}

/** Ajoute (ou remplace à moins de 10 m) une note, liste triée. */
export function addTrackNote(notes: TrackNote[], note: TrackNote): TrackNote[] {
  const text = note.text.trim();
  if (!text || !(note.dist >= 0)) return notes;
  const dist = Math.round(note.dist);
  return [...notes.filter((n) => Math.abs(n.dist - dist) >= 10), { dist, text }].sort((a, b) => a.dist - b.dist);
}

// ── Fin d'une course au temps ───────────────────────────────────────────────

export interface FinishEstimate {
  /** Tours qu'il nous reste à boucler (tour en cours compris). */
  lapsLeft: number;
  /** Un tour de plus que le calcul « temps restant / mon rythme ». */
  extraLap: boolean;
  /** Le leader passe la ligne à moins de 5 % d'un tour de la fin du temps : à surveiller. */
  tight: boolean;
  /** Carburant d'un tour (L), si mesuré. */
  fuelPerLap: number | null;
  /** Tours que le leader bouclera encore (tour en cours compris) avant son drapeau. */
  leaderLapsLeft: number;
  /** Carburant pour finir (L) : fin du tour en cours + tours complets ; null sans conso. */
  fuelNeeded: number | null;
  /** Carburant à bord moins le besoin (L) : négatif = il en manque. Null sans conso ni niveau. */
  fuelMargin: number | null;
}

/**
 * Course au temps : quand le temps s'arrête, le leader finit son tour, puis chacun
 * finit le sien. On cherche combien de fois on passera encore la ligne, avec le
 * rythme du leader et le nôtre (dernier tour, ou meilleur s'il était lent). Null
 * hors course au temps ou sans rythme connu.
 */
export function finishEstimate(data: Pick<LiveData, "session" | "standings" | "telemetry">): FinishEstimate | null {
  const sc = data.session;
  // Widget de fin de course : il disparaît quand l'horloge est à zéro, comme avant.
  if (!sc || sc.end_et <= sc.session_time) return null;
  const laps = timedRaceLaps(sc, data.standings);
  if (!laps) return null;
  const naive = Math.ceil((sc.end_et - sc.session_time) / laps.myPace);
  const fpl = data.telemetry?.fuel_consumption ?? 0;
  const fuelNeeded = fpl > 0 ? laps.distance * fpl : null;
  const onBoard = data.telemetry?.fuel;
  const fuelMargin = fuelNeeded != null && onBoard != null && onBoard >= 0 ? onBoard - fuelNeeded : null;
  return {
    lapsLeft: laps.lapsLeft,
    extraLap: laps.lapsLeft > naive,
    tight: laps.tight,
    fuelPerLap: fpl > 0 ? fpl : null,
    leaderLapsLeft: laps.leaderLapsLeft,
    fuelNeeded,
    fuelMargin,
  };
}

// ── Pneus : fenêtre de température du jeu ────────────────────────────────────

/** Couleur d'une température de gomme. Avec la température optimale donnée par
 *  le jeu : bleu sous la fenêtre (−15 °C), vert à ±10 °C, jaune jusqu'à +20 °C,
 *  rouge au-delà. Sans elle : l'ancienne échelle fixe (60 / 85 / 105 °C). */
export function tyreTempColor(temp: number, optimal?: number | null): string {
  if (optimal != null && Number.isFinite(optimal) && optimal > 0) {
    const d = temp - optimal;
    if (d < -15) return "#60a5fa";
    if (d <= 10) return "#4ade80";
    if (d <= 20) return "#facc15";
    return "#f87171";
  }
  if (temp < 60) return "#60a5fa";
  if (temp < 85) return "#4ade80";
  if (temp < 105) return "#facc15";
  return "#f87171";
}
