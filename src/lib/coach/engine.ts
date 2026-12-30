/**
 * Moteur du coach par virage — module **pur** `(state, frame) → (state, events)`
 * (COACH-LIVE-SPEC.md §4, P1.2). Aucune dépendance React ni Tauri : il consomme
 * des `CoachFrame` normalisées et émet des événements. C'est le composant
 * central testable par rejeu (§14) : même séquence de trames → mêmes événements.
 *
 * Rôle en P1.2 : **mesure** seule. Il bufferise les 8 canaux du tour courant,
 * projette les fenêtres curvilignes de la réf, et à la **clôture de chaque
 * fenêtre** (sortie franchie) émet un `corner-passed` avec les métriques
 * mesurées vs réf. À la ligne, il émet un `lap-completed` portant le tour
 * complet et les virages auto-détectés (matière première de la réf, P1.3).
 * Aucun diagnostic, inhibiteur ni voix ici (P2).
 *
 * L'état est **muté en place** puis renvoyé (mêmes réf.) : à 20 Hz sur un tour
 * de plusieurs minutes, recréer les tampons à chaque trame serait O(n²). Le
 * déterminisme (seul critère des tests) est préservé.
 */

import type { CoachRef } from "@/lib/api";
import type { CoachFrame } from "./frame";
import {
  windowsFromRef,
  detectAllCorners,
  assignUid,
  refValueAt,
  type CoachWindow,
  type DetectedCorner,
  type LapBuffer,
  type KnownApex,
} from "./windows";
import { lineEndFor, measureLine, refLinesFromMeta, type CornerLinePass, type RefCornerLine } from "./line";

/** Seuil d'appui frein « significatif » (%). */
const BRAKE_ON_PCT = 5;
/** Seuil « plein gaz » pour la mesure de réaccélération (%). */
const FULL_THROTTLE_PCT = 95;
/** Nombre d'échantillons minimum pour considérer un tour exploitable. */
const MIN_LAP_SAMPLES = 50;
/** Écart minimal à la voiture devant, tenu sur tout le tour, pour être éligible réf (s, §3.2). */
const GAP_MIN_S = 2.0;
/** Seuil de relâché du frein pour la mesure du trail (%). */
const BRAKE_RELEASE_PCT = 8;
/** Vitesse (km/h) sous laquelle on suspecte un tête-à-queue. */
const SPIN_KMH = 30;
// ── Blocage / patinage : mesurés sur le **glissement réel** des roues ─────────
//
// Ces deux verdicts reposaient sur des proxys d'accélération longitudinale :
// « frein fort + faible décélération » et « plein gaz + faible accélération ».
// Le second se déclenchait dans toute situation où l'on est à fond sans
// accélérer beaucoup, c'est-à-dire en virage rapide et à chaque passage de
// rapport — du patinage annoncé en permanence à un pilote qui n'en fait pas.
// Le premier, à l'inverse, exigeait une décélération si faible qu'il ne
// détectait presque rien (une roue bloquée décélère encore fort).
//
// On utilise désormais `slip_ratio`, calculé côté Rust depuis les vitesses de
// patch et de sol de chaque roue. Si le canal est indisponible il vaut 0, donc
// le coach se tait — un silence vaut mieux qu'un diagnostic faux.

/** Appui frein minimal (%) pour envisager un blocage (on bloque aussi léger, à froid). */
const LOCKUP_BRAKE_PCT = 20;
/** Glissement (fraction) sous lequel la roue est considérée bloquée. */
const LOCKUP_SLIP = -0.2;
/** Vitesse minimale (km/h) — sous ce seuil, le glissement est du bruit de stand. */
const LOCKUP_MIN_KMH = 40;
/** Gaz minimal (%) pour envisager du patinage. */
const WHEELSPIN_THROTTLE_PCT = 60;
/** Glissement (fraction) au-delà duquel la roue motrice patine. */
const WHEELSPIN_SLIP = 0.15;
/** Vitesse minimale (km/h) — évite les faux positifs à l'arrêt / au départ. */
const WHEELSPIN_MIN_KMH = 30;
/** Gaz (%) sous lequel le pilote a levé le pied (mesure du lever avant freinage). */
const LIFT_THROTTLE_PCT = 10;

/** Gaz remis (%) au-delà duquel un relâché qui suit compte comme une hésitation. */
const REAPPLY_PCT = 50;
/** Gaz (%) sous lequel la remise est considérée relâchée. */
const DIP_PCT = 25;
/** Durée mini du relâché (s) : un lever bref au passage de rapport ne compte pas. */
const DIP_MIN_S = 0.15;

/** Tampon de contexte parallèle au tampon 8 canaux (inhibiteurs §6, non persisté). */
interface CtxBuffer {
  gapAhead: number[];
  gapBehind: number[];
  trackLimits: number[];
  wheelFlat: number[]; // 0/1
  minWear: number[];
  antiStall: number[]; // 0/1
  impact: number[];
  yellow: number[]; // 0/1
  tcMap: number[];
  absMap: number[];
  /** Glissement le plus négatif des 4 roues (blocage). */
  slipMin: number[];
  /** Glissement le plus positif des 4 roues (patinage). */
  slipMax: number[];
  /** L'ABS / le TC intervient (0/1, `mABSActive` / `mTCActive`). */
  absActive: number[];
  tcActive: number[];
  /** Position latérale / bord de piste du joueur (m, NaN = inconnu) — trajectoire (`line.ts`). */
  lat: number[];
  edge: number[];
}

function emptyCtx(): CtxBuffer {
  return {
    gapAhead: [],
    gapBehind: [],
    trackLimits: [],
    wheelFlat: [],
    minWear: [],
    antiStall: [],
    impact: [],
    yellow: [],
    tcMap: [],
    absMap: [],
    slipMin: [],
    slipMax: [],
    absActive: [],
    tcActive: [],
    lat: [],
    edge: [],
  };
}

/**
 * Verdict d'éligibilité d'un tour comme référence coach (§3.2) : tour propre,
 * sans aspiration, sans jaune et pneus en fenêtre. Chaque critère est exposé
 * pour permettre un message de diagnostic (« non retenu : trafic »).
 */
export interface LapEligibility {
  eligible: boolean;
  /** Tour non taint (ni pit, ni reset, ni recul de distance). */
  clean: boolean;
  /** `gap_ahead > 2 s` sur tout le tour (pas d'aspiration). */
  gapOk: boolean;
  /** Aucun drapeau jaune vu sur le tour. */
  noYellow: boolean;
  /** Pneus dans la fenêtre sur tout le tour. */
  tiresOk: boolean;
  /** Écart mini à la voiture devant observé sur le tour (s). */
  minGapAhead: number;
  /**
   * Aucune coupure de piste comptée par le jeu pendant le tour. Un tour que le
   * jeu chronomètre quand même est dit « suspect » : il n'entre dans `eligible`
   * qu'avec le réglage « Écarter les tours suspects » (`strictLimits`).
   */
  limitsOk: boolean;
  /** Coupures de piste comptées pendant le tour (hausses du compteur du jeu). */
  limitsGained: number;
  /**
   * Le jeu a annulé le tour (`mLapInvalidated` sur la dernière trame du tour) :
   * jamais une référence, quel que soit le réglage `strictLimits`. Compté aussi
   * dans `limitsOk` (même motif de silence).
   */
  gameInvalidated: boolean;
  /**
   * Tour vu en entier : capté dès la ligne (≤ 60 m ou ≤ 1 s), jusqu'à la ligne
   * (≤ 1,5 s avant le chrono) et sans trou de plus d'1 s. Un coach lancé en milieu de
   * tour enregistrait sinon une référence à moitié vide avec le chrono complet du jeu.
   */
  complete?: boolean;
}

const LAP_START_MAX_M = 60;
const LAP_START_MAX_S = 1;
const LAP_END_MAX_S = 1.5;
const LAP_GAP_MAX_S = 1;

/** Le tampon couvre-t-il tout le tour chronométré `lapTime` ? */
export function lapCovered(buf: { dist: number[]; time: number[] }, lapTime: number): boolean {
  const n = buf.time.length;
  if (n < 2 || !(lapTime > 0)) return false;
  if (!(buf.dist[0] <= LAP_START_MAX_M || buf.time[0] <= LAP_START_MAX_S)) return false;
  if (lapTime - buf.time[n - 1] > LAP_END_MAX_S) return false;
  for (let i = 1; i < n; i++) if (buf.time[i] - buf.time[i - 1] > LAP_GAP_MAX_S) return false;
  return true;
}

/** Hausses cumulées d'un compteur de coupures (une remise à zéro n'en est pas une). */
export function limitsGainedOn(counts: readonly number[]): number {
  let gained = 0;
  for (let i = 1; i < counts.length; i++) {
    const d = (counts[i] ?? 0) - (counts[i - 1] ?? 0);
    if (d > 0) gained += d;
  }
  return gained;
}

/**
 * Contexte d'inhibiteurs agrégé sur la fenêtre du virage (§6). Le taint est **par
 * fenêtre**, pas par tour : un dépassement en T1 ne mute pas T9.
 */
export interface CornerContext {
  /** Écart à la voiture devant à l'entrée de la fenêtre (s). */
  gapAheadEntry: number;
  /** Écart mini à la voiture derrière sur la fenêtre (s). */
  gapBehindMin: number;
  /** Un jaune a été vu dans la fenêtre. */
  yellow: boolean;
  /** Coupure(s) de piste dans la fenêtre (delta du compteur). */
  trackLimits: boolean;
  /** Roue à plat/détachée dans la fenêtre. */
  wheelFlat: boolean;
  /** Gomme restante mini sur la fenêtre (%). */
  minWear: number;
  /** Anti-calage/tête-à-queue (anti-stall ou Vmin < 30 km/h). */
  spin: boolean;
  /** Impact max sur la fenêtre. */
  impact: number;
  /** Maps TC/ABS courantes (comparées aux maps de la réf pour les verdicts). */
  tcMap: number;
  absMap: number;
}

/** Gestes aux pédales dans un virage (frein, transition, remise des gaz). */
export interface PedalUse {
  /** Frein le plus fort (%). */
  peakBrake: number;
  /** Temps sans frein ni gaz entre le freinage et le plein gaz (s). */
  coastS: number;
  /** Gaz remis après la corde, puis relâchés avant la sortie. */
  throttleDip: boolean;
}

/** Mesure d'un virage à la clôture de sa fenêtre. */
export interface CornerMeasurement {
  corner_uid: string;
  n: number;
  lapNum: number;
  entryDist: number;
  /** Point de freinage mesuré (interpolé sous-trame), m. */
  brakeDist: number;
  apexDist: number;
  exitDist: number;
  vmin: number;
  ventry: number;
  vexit: number;
  gLatMax: number;
  fullThrottleDist: number;
  /** Distance de relâché du frein (dernier appui avant l'apex), m — trail-braking. */
  brakeReleaseDist: number;
  /** Blocage au freinage : une roue glisse nettement moins vite que le sol. */
  lockupProxy: boolean;
  /** Patinage en sortie : une roue motrice tourne nettement plus vite que le sol. */
  wheelspinProxy: boolean;
  /** L'ABS est intervenu de façon soutenue au freinage (`mABSActive`). */
  absActive: boolean;
  /** Le TC est intervenu de façon soutenue en sortie (`mTCActive`). */
  tcActive: boolean;
  /** Δt sur la fenêtre vs réf (s, + = plus lent) ; `null` sans réf temps. */
  dtVsRef: number | null;
  /** Fenêtre partiellement/non fiable (pit, reset, hors couverture tampon). */
  tainted: boolean;

  // ── Cibles de réf projetées dans la fenêtre (0/false si pas de réf) ──
  hasRef: boolean;
  refBrakeDist: number;
  refVmin: number;
  refVentry: number;
  refVexit: number;
  refFullThrottleDist: number;
  refGLatMax: number;
  refBrakeReleaseDist: number;
  /** Temps de réf passé dans la fenêtre (s) — base des seuils relatifs (§7). */
  refCornerTime: number;

  /** Contexte d'inhibiteurs agrégé sur la fenêtre (§6). */
  ctx: CornerContext;
  /**
   * Aucun appui de frein mesuré dans la fenêtre (virage passé à fond) : `brakeDist`
   * vaut alors le début de fenêtre, ce n'est pas un point de freinage.
   */
  noBrake?: boolean;
  /**
   * Lever de pied avant le freinage (m) : distance parcourue sans gaz ni frein entre
   * le relâché de l'accélérateur et le point de freinage. Absent sans freinage.
   */
  liftDist?: number;
  /** Gestes aux pédales, mesurés de la même façon sur le tour et sur la réf. Absents sans freinage ou sans réf. */
  pedals?: PedalUse;
  refPedals?: PedalUse;
}

/** Tour bouclé : tampon complet + virages auto-détectés (pour bâtir une réf). */
export interface CompletedLap {
  lapNum: number;
  lapTime: number;
  tainted: boolean;
  buf: LapBuffer;
  corners: DetectedCorner[];
  /** Éligibilité comme réf coach (§3.2) — décidée par le service (capture P1.3). */
  eligibility: LapEligibility;
  /** Position latérale et bord de piste alignés sur `buf` (NaN = inconnu). */
  lateral?: { lat: number[]; edge: number[] };
}

export type CoachEvent =
  | { type: "corner-passed"; measurement: CornerMeasurement }
  /** Trajectoire d'un virage, mesurée à la fin de sa zone de sortie (`line.ts`). */
  | { type: "corner-line"; line: CornerLinePass }
  | { type: "lap-completed"; lap: CompletedLap }
  | { type: "lap-reset" }
  | { type: "combo-changed"; track: string; carModel: string };

export interface CoachEngineState {
  /** Combo courant `track::carModel` ("" tant qu'inconnu). */
  combo: string;
  ref: CoachRef | null;
  windows: CoachWindow[];
  lapNum: number;
  lastDist: number;
  tainted: boolean;
  buf: LapBuffer;
  /** Contexte d'inhibiteurs aligné sur `buf` (non persisté). */
  ctx: CtxBuffer;
  /** Prochaine fenêtre à clôturer (indice dans `windows`). */
  nextWin: number;
  /** UIDs émis sur le tour courant (anti-doublon). */
  passed: Set<string>;
  /** Tours propres bouclés (calibration §7). */
  validLaps: number;
  /** Apex connus pour la stabilité des `corner_uid` (§4.2). */
  knownApex: KnownApex[];
  /** Éligibilité du tour courant (accumulée trame par trame, §3.2). */
  lapMinGap: number;
  lapYellow: boolean;
  lapTiresOk: boolean;
  /** Tour annulé par le jeu, d'après la dernière trame en piste du tour. */
  lapInvalidated: boolean;
  /** Réglage : un tour avec coupures de piste n'est pas une référence (défaut : non). */
  strictLimits: boolean;
  /** Trajectoires de réf par virage (`meta_json.line`). */
  refLines: Record<string, RefCornerLine>;
  /** Fin de zone de sortie de chaque fenêtre (même ordre que `windows`). */
  lineEnds: number[];
  /** Prochaine fenêtre dont la trajectoire reste à mesurer. */
  nextLine: number;
  /** Magnitude du dernier choc publiée par le jeu à la trame précédente (−1 : pas encore lue). */
  lastImpact: number;
  /** Choc nouveau pas encore écrit dans le tampon (0 : aucun). */
  newImpact: number;
}

function emptyBuffer(): LapBuffer {
  return {
    dist: [],
    time: [],
    speed: [],
    brake: [],
    throttle: [],
    steer: [],
    gLat: [],
    gLong: [],
    gear: [],
  };
}

/** État initial du moteur. */
export function createCoachState(): CoachEngineState {
  return {
    combo: "",
    ref: null,
    windows: [],
    lapNum: -1,
    lastDist: 0,
    tainted: false,
    buf: emptyBuffer(),
    ctx: emptyCtx(),
    nextWin: 0,
    passed: new Set(),
    validLaps: 0,
    knownApex: [],
    lapMinGap: Infinity,
    lapYellow: false,
    lapTiresOk: true,
    lapInvalidated: false,
    strictLimits: false,
    refLines: {},
    lineEnds: [],
    nextLine: 0,
    lastImpact: -1,
    newImpact: 0,
  };
}

/**
 * Injecte la réf du combo (chargée hors moteur, car async). Recalcule les
 * fenêtres et alimente les apex connus (stabilité des UID).
 */
export function setCoachRef(state: CoachEngineState, ref: CoachRef | null): void {
  state.ref = ref;
  state.windows = ref ? windowsFromRef(ref) : [];
  state.refLines = refLinesFromMeta(ref?.meta_json);
  state.lineEnds = state.windows.map((w, i) =>
    lineEndFor(w.apexDist, w.exitDist, state.windows[i + 1]?.brakeDist ?? null),
  );
  if (ref) {
    for (const w of state.windows) {
      if (!state.knownApex.some((k) => k.corner_uid === w.corner_uid)) {
        state.knownApex.push({ corner_uid: w.corner_uid, apexDist: w.apexDist });
      }
    }
  }
  // Réaligne le pointeur de fenêtre sur la position courante.
  state.nextWin = firstWindowAtOrAfter(state.windows, state.lastDist);
  state.nextLine = firstLineAtOrAfter(state, state.lastDist);
}

/** Indice de la première fenêtre dont la zone de sortie finit à ≥ `d`. */
function firstLineAtOrAfter(state: CoachEngineState, d: number): number {
  let i = 0;
  while (i < state.lineEnds.length && state.lineEnds[i] < d) i++;
  return i;
}

/**
 * Réinitialise le suivi de **session** sans toucher au combo : tour courant
 * abandonné, compteur de tours réaligné, calibration remise à zéro. La réf
 * dense, les fenêtres et les apex connus (propriétés du combo) sont conservés.
 *
 * À appeler quand le jeu repart d'une nouvelle session sur le même combo :
 * essais → qualif → course, ou redémarrage de session. Le compteur `total_laps`
 * du jeu repart alors à 0 : sans ce reset, le moteur (qui ne clôture un tour que
 * sur `lapNum` **croissant**) n'émettait plus jamais de `lap-completed` — donc
 * plus de capture de référence, plus de calibration, et tous les compteurs
 * exprimés en tours devenaient négatifs (le coach se taisait pour de bon).
 */
export function resetCoachSession(state: CoachEngineState, frame: CoachFrame): void {
  state.lapNum = frame.lapNum;
  state.lastDist = 0;
  state.validLaps = 0;
  resetLap(state, frame.inPits);
}

/** Indice de la première fenêtre dont la sortie est ≥ `d`. */
function firstWindowAtOrAfter(windows: CoachWindow[], d: number): number {
  let i = 0;
  while (i < windows.length && windows[i].endDist < d) i++;
  return i;
}

/** Premier indice du tampon dont la distance est ≥ `d` (dist monotone ↑). */
function idxAtDist(dist: number[], d: number): number {
  // Recherche linéaire depuis la fin (les fenêtres se clôturent près du bord).
  let lo = 0;
  let hi = dist.length - 1;
  if (hi < 0) return 0;
  if (dist[hi] < d) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function resetLap(state: CoachEngineState, inPits: boolean): void {
  state.buf = emptyBuffer();
  state.ctx = emptyCtx();
  state.tainted = inPits;
  state.passed = new Set();
  state.nextWin = firstWindowAtOrAfter(state.windows, 0);
  state.nextLine = 0;
  state.lapMinGap = Infinity;
  state.lapYellow = false;
  state.lapTiresOk = true;
  state.lapInvalidated = false;
}

/** Distance après la sortie où l'on cherche encore la reprise du plein gaz (m). */
const THROTTLE_LOOKAHEAD_M = 120;

/** Fin de la recherche du plein gaz : un peu après la sortie, jamais dans la fenêtre suivante. */
function throttleSearchEnd(state: CoachEngineState, w: CoachWindow): number {
  const k = state.windows.indexOf(w);
  const next = k >= 0 ? state.windows[k + 1] : undefined;
  if (!next) return w.endDist;
  return Math.max(w.endDist, Math.min(w.endDist + THROTTLE_LOOKAHEAD_M, next.startDist));
}

/**
 * Mesure une fenêtre `[i0, i1]` du tampon vs réf. `i0/i1` bornés au tampon.
 * `covered` = la fenêtre est entièrement couverte par le tampon (sinon tainted).
 */
function measureWindow(
  state: CoachEngineState,
  w: CoachWindow,
  lapNum: number,
): CornerMeasurement | null {
  const buf = state.buf;
  const N = buf.dist.length;
  if (N < 5) return null;
  const i0 = idxAtDist(buf.dist, w.startDist);
  const i1 = Math.min(N - 1, idxAtDist(buf.dist, w.endDist));
  if (i1 <= i0) return null;

  // Apex = vitesse minimale dans la fenêtre.
  let apexIdx = i0;
  let vmin = Infinity;
  let gLatMax = 0;
  for (let k = i0; k <= i1; k++) {
    if (buf.speed[k] < vmin) {
      vmin = buf.speed[k];
      apexIdx = k;
    }
    const m = Math.abs(buf.gLat[k] ?? 0);
    if (m > gLatMax) gLatMax = m;
  }

  // Point de freinage : 1er franchissement du seuil, interpolé sous-trame.
  let brakeDist = buf.dist[i0];
  let ventry = buf.speed[i0];
  let noBrake = true;
  for (let k = i0 + 1; k <= apexIdx; k++) {
    if (buf.brake[k] >= BRAKE_ON_PCT) {
      noBrake = false;
      const b0 = buf.brake[k - 1];
      const b1 = buf.brake[k];
      const f = b1 > b0 ? (BRAKE_ON_PCT - b0) / (b1 - b0) : 0;
      const ff = Math.max(0, Math.min(1, f));
      brakeDist = buf.dist[k - 1] + (buf.dist[k] - buf.dist[k - 1]) * ff;
      ventry = buf.speed[k - 1] + (buf.speed[k] - buf.speed[k - 1]) * ff;
      break;
    }
  }

  // Réaccélération : 1re distance à plein gaz soutenu après l'apex, cherchée au-delà de la
  // sortie de la référence — elle s'y arrêtait, et un plein gaz tardif n'était jamais vu
  // (audit 2026-12-19, T-5).
  const iT = Math.min(N - 1, idxAtDist(buf.dist, throttleSearchEnd(state, w)));
  let fullThrottleDist = buf.dist[iT];
  for (let k = apexIdx; k <= iT; k++) {
    if (buf.throttle[k] >= FULL_THROTTLE_PCT) {
      fullThrottleDist = buf.dist[k];
      break;
    }
  }

  // Relâché du frein : dernier appui significatif avant l'apex (trail-braking §5.8).
  let brakeReleaseDist = brakeDist;
  for (let k = apexIdx; k >= i0; k--) {
    if (buf.brake[k] >= BRAKE_RELEASE_PCT) {
      brakeReleaseDist = buf.dist[k];
      break;
    }
  }

  // Proxies blocage/patinage (sans slip exporté au tampon) — requièrent 2 trames.
  const lockupProxy = sustained(
    i0,
    apexIdx,
    (k) =>
      buf.brake[k] >= LOCKUP_BRAKE_PCT &&
      (state.ctx.slipMin[k] ?? 0) <= LOCKUP_SLIP &&
      buf.speed[k] > LOCKUP_MIN_KMH,
  );
  const wheelspinProxy = sustained(
    apexIdx,
    i1,
    (k) =>
      buf.throttle[k] >= WHEELSPIN_THROTTLE_PCT &&
      (state.ctx.slipMax[k] ?? 0) >= WHEELSPIN_SLIP &&
      buf.speed[k] > WHEELSPIN_MIN_KMH,
  );
  // Interventions réelles des aides, publiées par le jeu.
  const absActive = sustained(
    i0,
    apexIdx,
    (k) => buf.brake[k] >= LOCKUP_BRAKE_PCT && (state.ctx.absActive[k] ?? 0) === 1,
  );
  const tcActive = sustained(apexIdx, i1, (k) => (state.ctx.tcActive[k] ?? 0) === 1);

  // ── Cibles de réf projetées dans la fenêtre ──
  const ref = state.ref;
  const hasRef = !!ref && ref.n_points >= 2;
  let dtVsRef: number | null = null;
  let refCornerTime = 0;
  let refGLatMax = 0;
  let refBrakeReleaseDist = 0;
  if (ref && hasRef) {
    refCornerTime = refTimeAt(ref, w.endDist) - refTimeAt(ref, w.startDist);
    const curDelta = buf.time[i1] - buf.time[i0];
    if (refCornerTime > 0) dtVsRef = curDelta - refCornerTime;
    refGLatMax = refMaxAbsGLat(ref, w.startDist, w.endDist);
    refBrakeReleaseDist = refLastBrakeRelease(ref, w.startDist, w.apexDist);
  }

  // ── Contexte d'inhibiteurs agrégé sur la fenêtre (§6) ──
  const ctx = windowCtx(state, i0, i1, vmin);

  // Lever de pied avant le freinage : du relâché de l'accélérateur au point de freinage.
  let liftDist: number | undefined;
  if (!noBrake) {
    let k = i0;
    while (k <= apexIdx && buf.brake[k] < BRAKE_ON_PCT) k++;
    let j = k - 1;
    while (j >= i0 && buf.throttle[j] < LIFT_THROTTLE_PCT) j--;
    // Accélérateur jamais enfoncé dans la fenêtre : lever au moins depuis son début.
    const liftStart = j >= i0 ? buf.dist[Math.min(j + 1, k)] : buf.dist[i0];
    liftDist = Math.max(0, brakeDist - liftStart);
  }

  const pedals = noBrake ? null : pedalUse(buf.time, buf.brake, buf.throttle, buf.speed, i0, i1);
  const refPedals = pedals && ref && hasRef ? refPedalUse(ref, w.startDist, w.endDist) : null;

  const covered = buf.dist[i0] <= w.startDist + 8;
  return {
    corner_uid: w.corner_uid,
    n: w.n,
    lapNum,
    entryDist: w.startDist,
    brakeDist,
    ...(noBrake ? { noBrake: true } : {}),
    apexDist: buf.dist[apexIdx],
    exitDist: buf.dist[i1],
    vmin: vmin === Infinity ? buf.speed[i0] : vmin,
    ventry,
    vexit: buf.speed[i1],
    gLatMax,
    fullThrottleDist,
    brakeReleaseDist,
    lockupProxy,
    wheelspinProxy,
    absActive,
    tcActive,
    dtVsRef,
    tainted: state.tainted || !covered,
    hasRef,
    refBrakeDist: w.brakeDist,
    refVmin: w.refVmin,
    refVentry: w.refVentry,
    refVexit: w.refVexit,
    refFullThrottleDist: w.refFullThrottleDist,
    refGLatMax,
    refBrakeReleaseDist,
    refCornerTime,
    ctx,
    ...(liftDist !== undefined ? { liftDist } : {}),
    ...(pedals && refPedals ? { pedals, refPedals } : {}),
  };
}

/** Contexte d'inhibiteurs agrégé sur `[i0, i1]` du tampon (§6). */
function windowCtx(state: CoachEngineState, i0: number, i1: number, vmin: number): CornerContext {
  const ctxBuf = state.ctx;
  let gapBehindMin = Infinity;
  let yellow = false;
  let wheelFlat = false;
  let minWear = Infinity;
  let spin = vmin < SPIN_KMH;
  let impact = 0;
  for (let k = i0; k <= i1; k++) {
    if (ctxBuf.gapBehind[k] < gapBehindMin) gapBehindMin = ctxBuf.gapBehind[k];
    if (ctxBuf.yellow[k]) yellow = true;
    if (ctxBuf.wheelFlat[k]) wheelFlat = true;
    if (ctxBuf.minWear[k] < minWear) minWear = ctxBuf.minWear[k];
    if (ctxBuf.antiStall[k]) spin = true;
    if (ctxBuf.impact[k] > impact) impact = ctxBuf.impact[k];
  }
  return {
    gapAheadEntry: ctxBuf.gapAhead[i0] ?? 999,
    gapBehindMin: gapBehindMin === Infinity ? 999 : gapBehindMin,
    yellow,
    trackLimits: (ctxBuf.trackLimits[i1] ?? 0) > (ctxBuf.trackLimits[i0] ?? 0),
    wheelFlat,
    minWear: minWear === Infinity ? 100 : minWear,
    spin,
    impact,
    // Maps TC/ABS : réglage ~constant, on prend la valeur à la sortie de fenêtre.
    tcMap: ctxBuf.tcMap[i1] ?? 0,
    absMap: ctxBuf.absMap[i1] ?? 0,
  };
}

/**
 * Trajectoire de la fenêtre `wi` : mesurée de l'entrée à la fin de sa zone de sortie
 * contre la trajectoire de réf du virage. Rien sans trajectoire de réf, sans donnée
 * latérale, ou si le virage a déjà été mesuré ce tour-ci.
 */
function emitLine(state: CoachEngineState, wi: number, lapNum: number, events: CoachEvent[]): void {
  const w = state.windows[wi];
  const refLine = w ? state.refLines[w.corner_uid] : undefined;
  if (!w || !refLine) return;
  const buf = state.buf;
  const N = buf.dist.length;
  if (N < 5) return;
  const end = state.lineEnds[wi] ?? w.exitDist;
  const i0 = idxAtDist(buf.dist, w.startDist);
  const i1 = Math.min(N - 1, idxAtDist(buf.dist, end));
  if (i1 <= i0) return;
  const series = { dist: buf.dist, lat: state.ctx.lat, edge: state.ctx.edge };
  const metrics = measureLine(series, { brakeDist: w.brakeDist, apexDist: w.apexDist, lineEnd: end }, refLine.s, refLine);
  if (!Number.isFinite(metrics.apexIn) && !Number.isFinite(metrics.exitOut)) return;
  let vmin = Infinity;
  for (let k = i0; k <= i1; k++) if (buf.speed[k] < vmin) vmin = buf.speed[k];
  let dt: number | null = null;
  const ref = state.ref;
  if (ref && ref.n_points >= 2) {
    const refT = refTimeAt(ref, buf.dist[i1]) - refTimeAt(ref, buf.dist[i0]);
    if (refT > 0) dt = buf.time[i1] - buf.time[i0] - refT;
  }
  events.push({
    type: "corner-line",
    line: {
      corner_uid: w.corner_uid,
      n: w.n,
      lapNum,
      metrics,
      dt,
      tainted: state.tainted || buf.dist[i0] > w.startDist + 8,
      ctx: windowCtx(state, i0, i1, vmin),
    },
  });
}

/** Vrai si `pred` est satisfait sur ≥ 2 indices consécutifs de `[a, b]`. */
function sustained(a: number, b: number, pred: (k: number) => boolean): boolean {
  let run = 0;
  for (let k = a; k <= b; k++) {
    if (pred(k)) {
      if (++run >= 2) return true;
    } else run = 0;
  }
  return false;
}

/** Max |gLat| de la réf échantillonné sur `[d0, d1]` (grille dense). */
function refMaxAbsGLat(ref: CoachRef, d0: number, d1: number): number {
  let m = 0;
  for (let d = d0; d <= d1; d += ref.step_m) {
    const v = Math.abs(refValueAt(ref, "gLat", d));
    if (v > m) m = v;
  }
  return m;
}

/**
 * Gestes aux pédales sur `[i0, i1]`, ou `null` sans appui de frein. Même calcul pour le
 * tour du pilote et pour la réf (`refPedalUse`) : seul l'écart entre les deux compte.
 */
export function pedalUse(
  time: number[],
  brake: number[],
  throttle: number[],
  speed: number[],
  i0: number,
  i1: number,
): PedalUse | null {
  let apex = i0;
  for (let k = i0; k <= i1; k++) if (speed[k] < speed[apex]) apex = k;
  let on = i0;
  while (on <= apex && brake[on] < BRAKE_ON_PCT) on++;
  if (on > apex) return null;

  let peakBrake = 0;
  for (let k = on; k <= apex; k++) peakBrake = Math.max(peakBrake, brake[k]);

  let coastS = 0;
  for (let k = on + 1; k <= i1 && throttle[k] < FULL_THROTTLE_PCT; k++) {
    if (brake[k] < BRAKE_ON_PCT && throttle[k] < LIFT_THROTTLE_PCT) coastS += Math.max(0, time[k] - time[k - 1]);
  }

  let throttleDip = false;
  let reapplied = false;
  let dipFrom = -1;
  for (let k = apex; k <= i1 && !throttleDip; k++) {
    if (throttle[k] >= REAPPLY_PCT) reapplied = true;
    if (!reapplied || throttle[k] > DIP_PCT) dipFrom = -1;
    else if (dipFrom < 0) dipFrom = k;
    else throttleDip = time[k] - time[dipFrom] >= DIP_MIN_S;
  }
  return { peakBrake, coastS, throttleDip };
}

/** Les mêmes gestes sur la réf, relue sur sa grille. */
function refPedalUse(ref: CoachRef, d0: number, d1: number): PedalUse | null {
  if (ref.step_m <= 0) return null;
  const time: number[] = [];
  const brake: number[] = [];
  const throttle: number[] = [];
  const speed: number[] = [];
  for (let d = d0; d <= d1; d += ref.step_m) {
    time.push(refTimeAt(ref, d));
    brake.push(refValueAt(ref, "brake", d));
    throttle.push(refValueAt(ref, "throttle", d));
    speed.push(refValueAt(ref, "speed", d));
  }
  return time.length > 1 ? pedalUse(time, brake, throttle, speed, 0, time.length - 1) : null;
}

/** Dernière distance de réf < `apexDist` où le frein est encore appuyé (trail). */
function refLastBrakeRelease(ref: CoachRef, d0: number, apexDist: number): number {
  let rel = d0;
  for (let d = d0; d <= apexDist; d += ref.step_m) {
    if (refValueAt(ref, "brake", d) >= BRAKE_RELEASE_PCT) rel = d;
  }
  return rel;
}

/** Temps de réf interpolé à la distance `d` (canal 0 de la grille). */
function refTimeAt(ref: CoachRef, d: number): number {
  const step = ref.step_m;
  if (step <= 0 || ref.n_points < 2) return 0;
  const g = d / step;
  const i = Math.max(0, Math.min(ref.n_points - 2, Math.floor(g)));
  const f = Math.max(0, Math.min(1, g - i));
  const t0 = ref.channels[i] ?? 0; // canal time = index 0
  const t1 = ref.channels[i + 1] ?? t0;
  return t0 + (t1 - t0) * f;
}

/** Clôture le tour courant : détecte les virages, stabilise les UID, émet. */
function finalizeLap(
  state: CoachEngineState,
  lapNum: number,
  lapTime: number,
  events: CoachEvent[],
): void {
  const buf = state.buf;
  // Dernier(s) virage(s) du tour : leur zone de sortie s'arrête à la ligne.
  const lastD = buf.dist[buf.dist.length - 1] ?? 0;
  while (state.nextLine < state.windows.length && state.windows[state.nextLine].apexDist + 60 <= lastD) {
    emitLine(state, state.nextLine++, lapNum, events);
  }
  if (buf.dist.length >= MIN_LAP_SAMPLES && lapTime > 0) {
    const corners = detectAllCorners(buf);
    // Stabilise/enrichit les apex connus (indexe la mémoire chronique §4.2).
    for (const c of corners) {
      const uid = assignUid(c.apexDist, state.knownApex);
      if (!state.knownApex.some((k) => k.corner_uid === uid)) {
        state.knownApex.push({ corner_uid: uid, apexDist: c.apexDist });
      }
    }
    if (!state.tainted) state.validLaps++;
    const clean = !state.tainted;
    const gapOk = state.lapMinGap > GAP_MIN_S;
    const noYellow = !state.lapYellow;
    const tiresOk = state.lapTiresOk;
    const limitsGained = limitsGainedOn(state.ctx.trackLimits);
    const gameInvalidated = state.lapInvalidated;
    const limitsOk = limitsGained === 0 && !gameInvalidated;
    const complete = lapCovered(buf, lapTime);
    const eligibility: LapEligibility = {
      eligible:
        complete && clean && gapOk && noYellow && tiresOk && !gameInvalidated && (limitsOk || !state.strictLimits),
      clean,
      gapOk,
      noYellow,
      tiresOk,
      minGapAhead: state.lapMinGap === Infinity ? 999 : state.lapMinGap,
      limitsOk,
      limitsGained,
      gameInvalidated,
      complete,
    };
    events.push({
      type: "lap-completed",
      lap: { lapNum, lapTime, tainted: state.tainted, buf, corners, eligibility, lateral: { lat: state.ctx.lat, edge: state.ctx.edge } },
    });
  }
}

/**
 * Avance le moteur d'une trame. Renvoie l'état (muté) et les événements émis.
 */
export function stepCoach(
  state: CoachEngineState,
  frame: CoachFrame,
): { state: CoachEngineState; events: CoachEvent[] } {
  const events: CoachEvent[] = [];

  // ── Changement de combo → reset ; le host rechargera la réf (async) ──
  if (frame.track && frame.carModel) {
    const combo = `${frame.track}::${frame.carModel}`;
    if (combo !== state.combo) {
      state.combo = combo;
      state.ref = null;
      state.windows = [];
      state.refLines = {};
      state.lineEnds = [];
      state.knownApex = [];
      state.lapNum = frame.lapNum;
      state.lastDist = 0;
      resetLap(state, frame.inPits);
      events.push({ type: "combo-changed", track: frame.track, carModel: frame.carModel });
      return { state, events };
    }
  }

  const d = frame.dist;
  const t = frame.lapTime;

  // ── Franchissement de ligne / reset ──
  if (state.lapNum < 0) {
    state.lapNum = frame.lapNum;
  } else if (frame.lapNum > state.lapNum) {
    finalizeLap(state, state.lapNum, frame.lastLapTime, events);
    state.lapNum = frame.lapNum;
    resetLap(state, frame.inPits);
  } else if (frame.lapNum < state.lapNum) {
    // Le compteur de tours du jeu a RECULÉ : nouvelle session sur le même combo
    // (essais → qualif → course) ou redémarrage. Le tour courant est caduc et ne
    // doit pas être clôturé ; on réaligne le moteur sur le nouveau compteur.
    // Sans cette branche, `lapNum` restait figé au maximum atteint et plus aucun
    // tour n'était jamais clôturé pour le reste de la partie.
    resetCoachSession(state, frame);
    events.push({ type: "lap-reset" });
  } else if (state.lastDist > 0 && d + 5 < state.lastDist) {
    // Recul de distance franc (pit/téléport/reset session) → tour avorté.
    resetLap(state, frame.inPits);
    events.push({ type: "lap-reset" });
  }
  state.lastDist = d;
  if (frame.inPits) state.tainted = true;

  // ── Accumulation de l'éligibilité du tour (§3.2), sur les trames en piste ──
  if (d > 0 && t > 0) {
    if (frame.gapAhead < state.lapMinGap) state.lapMinGap = frame.gapAhead;
    if (frame.yellow) state.lapYellow = true;
    if (!frame.tiresReady) state.lapTiresOk = false;
    // La dernière trame du tour fait foi : le jeu remet le drapeau à zéro au tour suivant.
    state.lapInvalidated = frame.lapInvalidated;
  }

  // Le jeu garde la magnitude du DERNIER choc : seul un changement de valeur est un choc.
  // Lue telle quelle, elle éteignait le coach jusqu'à la fin de la séance (A-5). La première
  // valeur vue date d'avant le lancement : elle ne compte pas.
  if (state.lastImpact >= 0 && frame.impact !== state.lastImpact) state.newImpact = Math.max(state.newImpact, frame.impact);
  state.lastImpact = frame.impact;

  // ── Accumulation du tour courant (distance strictement croissante) ──
  const buf = state.buf;
  const last = buf.dist.length - 1;
  if (d > 0 && t > 0 && (last < 0 || d > buf.dist[last])) {
    buf.dist.push(d);
    buf.time.push(t);
    buf.speed.push(frame.speed);
    buf.brake.push(frame.brake);
    buf.throttle.push(frame.throttle);
    buf.steer.push(frame.steer);
    buf.gLat.push(frame.gLat);
    buf.gLong.push(frame.gLong);
    buf.gear.push(frame.gear);
    const c = state.ctx;
    c.gapAhead.push(frame.gapAhead);
    c.gapBehind.push(frame.gapBehind);
    c.trackLimits.push(frame.trackLimits);
    c.wheelFlat.push(frame.wheelFlat ? 1 : 0);
    c.minWear.push(frame.minWear);
    c.antiStall.push(frame.antiStall ? 1 : 0);
    c.impact.push(state.newImpact);
    state.newImpact = 0;
    c.yellow.push(frame.yellow ? 1 : 0);
    c.tcMap.push(frame.tcMap);
    c.absMap.push(frame.absMap);
    c.slipMin.push(frame.slipMin);
    c.slipMax.push(frame.slipMax);
    c.absActive.push(frame.absActive ? 1 : 0);
    c.tcActive.push(frame.tcActive ? 1 : 0);
    c.lat.push(frame.lateral ?? NaN);
    c.edge.push(frame.trackEdge ?? NaN);
  }

  // ── Clôture des fenêtres franchies (sortie + recherche du plein gaz ≤ distance courante) ──
  while (
    state.nextWin < state.windows.length &&
    d >= throttleSearchEnd(state, state.windows[state.nextWin])
  ) {
    const w = state.windows[state.nextWin];
    state.nextWin++;
    if (state.passed.has(w.corner_uid)) continue;
    const m = measureWindow(state, w, state.lapNum);
    if (m) {
      state.passed.add(w.corner_uid);
      events.push({ type: "corner-passed", measurement: m });
    }
  }

  // ── Trajectoire : à la fin de la zone de sortie (après la clôture de fenêtre) ──
  while (state.nextLine < state.windows.length && d >= state.lineEnds[state.nextLine]) {
    emitLine(state, state.nextLine++, state.lapNum, events);
  }

  return { state, events };
}
