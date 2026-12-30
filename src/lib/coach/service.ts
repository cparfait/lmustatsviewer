/**
 * Service coach autonome (COACH-LIVE-SPEC.md §0.5, §4).
 *
 * Abonne le moteur pur au flux **`live-data` brut** (pas le flux d'affichage
 * lissé High FPS, qui contamine le tampon) et pilote le cycle de vie async que
 * le moteur, pur, ne peut pas faire lui-même :
 *  - au `combo-changed`, il charge la réf du combo (`coachRef.load`) et l'injecte
 *    via `setCoachRef` ;
 *  - au `lap-completed` **éligible** (§3.2), il construit une réf dense (`buildRefPayload`)
 *    et l'enregistre via `coachRef.save` si elle bat la meilleure de la session (P1.3).
 *
 * Le moteur reste pur : toute I/O (charge/sauvegarde de réf) vit ici.
 */

import { live, coachRef, type LiveData, type CoachRef } from "@/lib/api";
import { frameFromLive } from "./frame";
import {
  createCoachState,
  resetCoachSession,
  setCoachRef,
  stepCoach,
  type CoachEngineState,
  type CoachEvent,
  type CompletedLap,
  type CornerMeasurement,
} from "./engine";
import { buildRefPayload, captureMetaFromLive, conditionsFromCapture, rebuildRefCorners, REF_STEP_M } from "./capture";
import { conditionsFromMeta, diffConditions, type ConditionsDiff } from "./conditionsDiff";
import { createSilenceState, noteLap, noteVerdict, type SilenceReason, type SilenceState } from "./silence";
import { CONFIG_FLAG_EVENT, FLAG_FINE_CORNERS, cachedConfigFlag, readConfigFlag } from "@/lib/configFlag";
import {
  createDiagState,
  diagnoseCorner,
  type DiagState,
  type DiagResult,
  type DriverLevel,
  type DiagCode,
  type CoachDiagnostic,
} from "./diagnostics";
import {
  createCoachVoiceState,
  isCalmWindow,
  observeCorner,
  stepCoachVoice,
  unsayTip,
  voiceKeyForDiag,
  type CoachVoiceState,
  type CoachVoiceMsg,
} from "./voice";
import { modeFromSession, policyFor } from "./mode";
import { applyPresence, effectivePresence, sideAllowed, DISCREET_SIDE_KINDS, type CoachPresence } from "./presence";
import {
  macroForCombo,
  mapMacroToWindows,
  type MacroCorner,
} from "./apex";
import {
  buildPredictiveTargets,
  createPredictiveState,
  setPredictiveTargets,
  stepPredictive,
  windowsFromDetected,
  type PredictiveState,
  type PredictiveMsg,
  type PredictiveTarget,
} from "./predictive";
import {
  createDrillState,
  setDrillTargets,
  buildDrillPredictTargets,
  recordDrillPass,
  type DrillState,
  type DrillVerdictMsg,
} from "./drill";
import {
  createStintState,
  rebaseStint,
  resetStint,
  recordStintCorner,
  fuelAdvice,
  liftCoastMargin,
  type StintState,
  type StintAdvisory,
} from "./stint";
import { createLineJudge, judgeLine, type LineAdvisory, type LineJudgeState } from "./line";
import {
  cheapestLift,
  createLiftMeasure,
  liftAdvice,
  liftResults,
  noteLiftFrame,
  recordLiftPass,
  type LiftCornerResult,
  type LiftMeasureState,
} from "./liftMeasure";
import {
  createRiskState,
  resetRisk,
  noteCorner as noteRiskCorner,
  recordTrackLimit,
  holdRiskAdvice,
  otherSectorTipRecent,
  takeHeldRiskAdvice,
  classTargetAdvice,
  type RiskState,
  type RiskAdvisory,
} from "./risk";
import { computeStrategy, lapsBehindLeader, playerLapFraction, stopLapsToCover } from "@/lib/strategy";
import { pitWindow } from "@/lib/engineer/pitWindow";
import { energyLaps } from "@/lib/engineer/liveRange";
import { calibrateDriverLevel } from "./calibration";
import {
  createShortRefState,
  shortRefTargets,
  updateShortRef,
  type ShortRefState,
} from "./shortref";
import { refFreshness, WETNESS_TOL, type RefConditions, type RefMode } from "./staleness";
import {
  createSessionHistory,
  passFromResult,
  recordPass,
  summarizeSession,
  toHistoryRows,
  totalPasses,
  buildProgression,
  compareCorners,
  type CornerCompare,
  type CornerSessionStat,
  type SessionHistoryState,
  type CornerProgress,
} from "./history";
import {
  buildSessionReport,
  buildRecall,
  pickObjectives,
  nextCapMs,
  type SessionReport,
  type ReportLine,
  type CoachObjective,
} from "./report";
import { workVerdict } from "./cornerWork";
import {
  fetchBenchmarks,
  findBenchmark,
  liveClassToOhne,
  type PaceBenchmark,
} from "@/lib/ohne_speed";
import { sayLapTarget } from "@/lib/engineer/rounding";
import { engineer } from "@/lib/engineer/state";
import type { CoachFrame } from "./frame";
import { playerAtWheel } from "@/lib/engineer/driverSwap";
import { officialCornerDists } from "@/lib/engineer/cornerVoice";
import { matchBrakingTrackId } from "@/lib/ai/knowledge/braking-guide";

type Listener = (event: CoachEvent, state: CoachEngineState) => void;
type RefListener = (lapTime: number, refId: number) => void;
type DiagListener = (result: DiagResult, state: CoachEngineState) => void;
type SpeakListener = (msg: CoachVoiceMsg, state: CoachEngineState) => void;
type PredictListener = (msg: PredictiveMsg) => void;
type PredictTargetsListener = (targets: PredictiveTarget[]) => void;
type ReportListener = (report: SessionReport) => void;
type RecallListener = (line: ReportLine) => void;
type DrillVerdictListener = (msg: DrillVerdictMsg) => void;
type StintListener = (adv: StintAdvisory) => void;
type RiskListener = (adv: RiskAdvisory) => void;

let state: CoachEngineState = createCoachState();
let unlisten: (() => void) | null = null;
let started = false;
/**
 * Démarrage en cours : l'abonnement au flux live est asynchrone. Un arrêt puis
 * un redémarrage pendant l'attente (StrictMode du build de dev, Mute aller-retour)
 * laissaient deux abonnements actifs, chaque trame traitée deux fois.
 */
let startToken = 0;
const listeners = new Set<Listener>();
const refListeners = new Set<RefListener>();
const diagListeners = new Set<DiagListener>();
const speakListeners = new Set<SpeakListener>();
const predictListeners = new Set<PredictListener>();
const predictTargetsListeners = new Set<PredictTargetsListener>();
const reportListeners = new Set<ReportListener>();
const recallListeners = new Set<RecallListener>();
const drillVerdictListeners = new Set<DrillVerdictListener>();
const stintListeners = new Set<StintListener>();
const riskListeners = new Set<RiskListener>();
/** Conseils de trajectoire (corde, sortie — `line.ts`). */
export type LineListener = (adv: LineAdvisory) => void;
const lineListeners = new Set<LineListener>();
/** Combo pour lequel une charge de réf est en vol (évite les doublons). */
let loadingCombo = "";
/** Dernier instantané live (pour bâtir les métadonnées de réf à la clôture). */
let lastData: LiveData | null = null;
/** Meilleur temps déjà enregistré comme réf sur la session (anti-doublon). */
let sessionBestSaved = Infinity;
/** État du moteur de diagnostic (anneaux σ + hystérésis par virage, §7). */
let diag: DiagState = createDiagState();
/** État de restitution vocale (fenêtre de délivrance + anti-spam, §1/§9). */
let voice: CoachVoiceState = createCoachVoiceState();
/** Niveau pilote — auto-calibré par ohne_speed (§7, P3.2) sauf override manuel. */
let driverLevel: DriverLevel = "intermediate";
/** Niveau épinglé par `setDriverLevel` → l'auto-calibration ne le touche plus. */
let driverLevelPinned = false;
/** Réf *macro* ApexPoints du combo (corrigée/enrichie, §4.2) — [] si non couvert. */
let macro: MacroCorner[] = [];

// ── Auto-calibration niveau pilote (ohne_speed, §7, P3.2) ─────────────────────
/** Benchmarks ohne_speed (best-effort, cache module) — tours alien par combo. */
let benchmarks: PaceBenchmark[] | null = null;
/** Circuit courant (nom brut live) pour résoudre le benchmark. */
let comboTrack = "";
/** Classe ohne_speed du combo courant, ou `null` si non mappable. */
let comboOhneClass: string | null = null;
/** Tour alien (ms) du combo, résolu paresseusement ; 0 tant qu'indisponible. */
let comboAlienMs = 0;
/** Meilleur tour **propre** (ms) vu sur le combo — base de calibration (§7). */
let bestCleanLapMs = Infinity;

/** Réf **courte** : médiane glissante par virage des passages propres (§3.3, P3.2). */
let shortRef: ShortRefState = createShortRefState();
/** Humidité de la trajectoire pour laquelle « l'habitude » du pilote a été mesurée (null : pas lue). */
let wetBase: number | null = null;
/** Humidité au début du tour en cours : un tour entre deux pistes n'est pas une référence. */
let lapStartWet: number | null = null;

/** État des callouts prédictifs Découverte (cibles + fade, §8, P3.3). */
let predict: PredictiveState = createPredictiveState();

// ── Mode Drill (§8/§11, P4.2) ─────────────────────────────────────────────────
/** Drill actif ? (activé par la Config via le hook — corners = objectifs auto). */
let drillActive = false;
/** Compteurs par virage travaillé (§8). */
let drill: DrillState = createDrillState();
/** Ordonnanceur des callouts « ton virage » (réutilise `stepPredictive`, sans fade). */
let drillPredict: PredictiveState = createPredictiveState();

// ── Coaching de stint (§12 P2, P5.3) ──────────────────────────────────────────
/** Coaching de stint actif ? (interrupteur Config via le hook). */
let stintActive = false;
/** État du relais courant (dérive `vmin`/virage + cooldown lift & coast). */
let stint: StintState = createStintState();

// ── Coaching du risque + cible de classe (§12 P3, P5.4) ───────────────────────
/** Coaching du risque actif ? (interrupteur Config via le hook). */
let riskActive = false;
/** Niveau de présence choisi (Config) ; `normal` = comportement historique. */
let presenceChoice: CoachPresence = "normal";
/** Derniers tours propres (s), pour le niveau « auto ». */
let recentCleanLapsS: number[] = [];
const RECENT_CLEAN_MAX = 5;
/** État risque (coupures/virage + cooldown cible de classe). */
let risk: RiskState = createRiskState();

// ── Trajectoire (corde manquée, piste inutilisée en sortie) ───────────────────
/** Historique par virage + anti-répétition des conseils de trajectoire. */
let lineJudge: LineJudgeState = createLineJudge();

// ── Lever de pied mesuré en essais (`liftMeasure.ts`) ─────────────────────────
/** Mesures du combo : gardées d'une séance à l'autre (essais → course). */
let lift: LiftMeasureState = createLiftMeasure();

// ── Boucle d'apprentissage (§11, P4.1) ────────────────────────────────────────
/** Modèle de voiture du combo courant (clé combo avec `comboTrack`, pour l'historique). */
let comboCarModel = "";
/** Passages propres accumulés sur la session (résumés au débrief → `corner_history`). */
let hist: SessionHistoryState = createSessionHistory();
/** Progression chargée du combo (sessions **passées**) — base du rapport/rappel. */
let progression: CornerProgress[] = [];
/** Virages du dernier relais débriefé, pour la comparaison avec la dernière fois. */
let lastStats: CornerSessionStat[] = [];
/** Objectifs structurés déduits des faiblesses chroniques (§11) — lecture UI. */
let objectives: CoachObjective[] = [];
/** Rappel inter-sessions en attente (chargé) — délivré au 1ᵉʳ virage du combo. */
let recallLine: ReportLine | null = null;
/** Rappel déjà délivré sur ce combo (une fois par combo, §11). */
let recallDone = false;
/** Verdict sur le virage du rappel déjà donné cette séance (`cornerWork.ts`). */
let workDone = false;
/** « Pas encore de virage à travailler » déjà dit pour ce combo / cette séance ? */
let drillNoneSaid = false;
/** Historique du combo chargé (ou absent) : avant, `objectives` vide ne veut rien dire. */
let historyReady = false;
/** État `inPits` de la trame précédente (détection du front d'entrée aux stands). */
let lastInPits = false;
/**
 * Type de session rF2 de la trame précédente (`-1` = pas encore vu). Sert à
 * détecter le passage essais → qualif → course pour réinitialiser l'état de
 * session (cf. `maybeResetSession`).
 */
let lastSessionNum = -1;
/** Passages minimaux accumulés pour déclencher un débrief au retour stand. */
const MIN_REPORT_PASSES = 6;

/** Classe (brute live) du combo courant. */
let comboCarClass = "";

// ── « Pourquoi ? » vocal (§12, P4.3) ──────────────────────────────────────────
/** Un diagnostic récent (matière du « pourquoi ? » — les N derniers corner-passed). */
export interface RecentDiag {
  n: number;
  /** Identifiant stable du virage (`c<distance d'apex>`) : retrouve le virage officiel. */
  uid: string;
  code: DiagCode;
  magnitude: number;
  unit: CoachDiagnostic["unit"];
  sign: number;
  lapNum: number;
}
// ── Canaux vocaux secondaires : file d'attente de fenêtre calme (§1.1) ────────
//
// Le coaching de relais, le risque, le verdict de Drill et le rappel
// inter-sessions parlaient **immédiatement**, au moment où le calcul aboutit —
// c'est-à-dire en pleine sortie de virage pour les uns, à l'instant de la coupure
// de piste pour l'autre. Le message tombait donc régulièrement dans la zone de
// freinage suivante, exactement ce que §1.1 interdit (et ce que le retour
// utilisateur #150, « silence en freinage », demandait de corriger).
//
// Ils passent désormais par cette file : le message attend la même fenêtre calme
// que le coach par virage, et n'est prononcé que si aucun diagnostic n'est
// délivré sur la même trame (jamais deux messages coup sur coup).

/** Un message secondaire en attente de sa fenêtre de délivrance. */
type SideMsg =
  | { ch: "stint"; adv: StintAdvisory; at: number }
  | { ch: "risk"; adv: RiskAdvisory; at: number }
  | { ch: "drill"; msg: DrillVerdictMsg; at: number }
  | { ch: "recall"; line: ReportLine; at: number }
  | { ch: "line"; adv: LineAdvisory; at: number };

/** File des messages secondaires (ordre d'arrivée). */
let sideQueue: SideMsg[] = [];

/**
 * Fraîcheur des messages secondaires (s). Plus permissive que les 8 s du coach
 * par virage : un conseil de relais ou un rappel reste pertinent un peu plus
 * longtemps qu'un diagnostic ancré sur un passage précis.
 */
const SIDE_FRESH_MAX_S = 20;

/** Profondeur max de la file (au-delà, on jette le plus ancien). */
const SIDE_QUEUE_MAX = 3;

/** Met un message secondaire en attente de la fenêtre calme. */
function queueSide(msg: SideMsg): void {
  sideQueue.push(msg);
  if (sideQueue.length > SIDE_QUEUE_MAX) sideQueue.shift();
}

/**
 * Délivre au plus **un** message secondaire si la fenêtre est calme. Les messages
 * périmés sont abandonnés en silence (mieux vaut se taire qu'arriver après la
 * bataille). Renvoie `true` si un message a été prononcé.
 */
function drainSide(frame: CoachFrame, trackLengthM: number): boolean {
  if (sideQueue.length === 0) return false;
  // Purge des périmés.
  sideQueue = sideQueue.filter((m) => frame.elapsed - m.at <= SIDE_FRESH_MAX_S);
  if (sideQueue.length === 0) return false;
  // Séance où le coach se tait en roulage (qualification) : rien des canaux secondaires
  // non plus (rappel, pneus, cible de classe, lift & coast, verdicts de Drill).
  if (!policyFor(modeFromSession(frame.sessionNum, state.ref !== null)).live) {
    sideQueue = [];
    return false;
  }
  if (!isCalmWindow(frame, state.windows, state.nextWin, trackLengthM)) return false;

  // Présence « discret » : pneus qui fatiguent, coupures, cible de classe partagent le
  // budget des conseils par virage ; un message hors budget est abandonné (il serait
  // périmé avant la fin de l'attente).
  const level = effectivePresence(presenceChoice, presenceGapS(), recentCleanLapsS);
  const sideKind = (m: SideMsg) => (m.ch === "stint" || m.ch === "risk" || m.ch === "line" ? m.adv.kind : m.ch);
  sideQueue = sideQueue.filter((m) => sideAllowed(level, sideKind(m), frame.lapNum, voice.lastTipLap));
  const msg = sideQueue.shift();
  if (!msg) return false;
  if (DISCREET_SIDE_KINDS.has(sideKind(msg))) voice.lastTipLap = frame.lapNum;
  if (msg.ch === "risk" && msg.adv.kind === "class-target") engineer.sectorTip = { lap: frame.lapNum, by: "coach" };
  switch (msg.ch) {
    case "stint":
      for (const l of stintListeners) l(msg.adv);
      break;
    case "risk":
      for (const l of riskListeners) l(msg.adv);
      break;
    case "drill":
      for (const l of drillVerdictListeners) l(msg.msg);
      break;
    case "recall":
      for (const l of recallListeners) l(msg.line);
      break;
    case "line":
      for (const l of lineListeners) l(msg.adv);
      break;
  }
  return true;
}

/**
 * Virage **en cours de négociation** à la distance `dist`, ou `null` hors virage.
 *
 * `state.nextWin` désigne la prochaine fenêtre à clôturer : tant qu'on n'a pas
 * franchi sa sortie, c'est le virage que le pilote est en train de prendre. Sert
 * à attribuer une coupure de piste au bon virage — elle survient sur le vibreur
 * de sortie, donc **avant** la clôture de la fenêtre, et était jusqu'ici mise au
 * compte du virage précédent.
 */
function drivingCorner(dist: number): { uid: string; n: number } | null {
  const w = state.windows[state.nextWin];
  if (!w) return null;
  return dist >= w.startDist && dist <= w.endDist
    ? { uid: w.corner_uid, n: w.n }
    : null;
}

/** Longueur du tour (m) déduite de la réf dense ; 0 si aucune réf chargée. */
function trackLengthFromRef(): number {
  const ref = state.ref;
  return ref && ref.n_points > 1 && ref.step_m > 0 ? ref.n_points * ref.step_m : 0;
}

/** Anneau des derniers diagnostics émis (injectés au contexte du « pourquoi ? »). */
let recentDiags: RecentDiag[] = [];
/** Dernier diagnostic par virage (matière du « coach-moi »). */
let lastDiagByUid = new Map<string, CoachDiagnostic>();
/** Taille de l'anneau des diagnostics récents (§12). */
const RECENT_DIAG_MAX = 6;


function dispatch(events: CoachEvent[], frame: CoachFrame): void {
  for (const ev of events) {
    if (ev.type === "combo-changed") {
      // On quitte l'ancien combo → persiste sa session (sans débrief vocal, on
      // n'est plus dessus) avant de tout réinitialiser (§11, P4.1).
      flushSession(comboTrack, comboCarModel, false);
      diag = createDiagState(); // nouvel combo → nouveaux anneaux σ
      voice = createCoachVoiceState(); // …et nouvelle file de délivrance
      shortRef = createShortRefState(); // …et nouvelle réf courte (conditions du combo)
      wetBase = null;
      lapStartWet = null;
      predict = createPredictiveState(); // …et nouvelles cibles prédictives (§8)
      drill = createDrillState(); // …et nouveaux compteurs de drill (§8, P4.2)
      drillPredict = createPredictiveState(); // …et nouvelles cibles « ton virage »
      resetStint(stint); // …et nouveau relais (dérive `vmin`/virage, §12, P5.3)
      resetRisk(risk); // …et remise à zéro du risque/cible de classe (§12, P5.4)
      lineJudge = createLineJudge(); // …et nouvelles trajectoires
      lift = createLiftMeasure(); // …et nouvelles mesures du lever de pied
      // Nouveau combo → nouvelle cible alien : on repart sur le défaut et on
      // re-calibrera dès le premier tour propre (§7, P3.2).
      comboTrack = ev.track;
      comboCarModel = ev.carModel;
      comboCarClass = frame.carClass;
      comboOhneClass = liveClassToOhne(frame.carClass);
      comboAlienMs = 0;
      // Diagnostics récents (§12) : neufs par combo.
      recentDiags = [];
  lastDiagByUid = new Map();
      sideQueue = []; // conseils du combo précédent : caducs
      bestCleanLapMs = Infinity;
      recentCleanLapsS = [];
      if (!driverLevelPinned) driverLevel = "intermediate";
      // Apprentissage (§11) : session neuve + charge de l'historique du combo
      // (progression/objectifs/rappel) — le rappel attend le 1ᵉʳ virage.
      progression = [];
      lastStats = [];
      objectives = [];
      recallLine = null;
      recallDone = false;
      workDone = false;
      drillNoneSaid = false;
      historyReady = false;
      loadHistoryFor(ev.track, ev.carModel);
      // Réf macro ApexPoints (§4.2) : résolue dès le combo (indépendante de la
      // réf dense).
      macro = macroForCombo({ track: ev.track, carClass: frame.carClass });
      loadRefFor(ev.track, ev.carModel);
    } else if (ev.type === "lap-completed") {
      // Silence motivé : jugé avant la capture (la réf de CE tour n'existait pas
      // encore quand les virages ont été mesurés).
      if (silenceActive) {
        const why = noteLap(silence, state.ref != null, ev.lap.eligibility);
        if (why) for (const l of silenceListeners) l(why);
      }
      maybeCaptureRef(ev.lap);
      lapStartWet = lastData?.weather?.path_wetness_avg ?? null;
      calibrateFromLap(ev.lap);
      refreshPredictiveTargets(ev.lap);
      // Cible de classe (§12, P5.4) : à la clôture d'un tour, compare tes meilleurs
      // secteurs au meilleur de ta classe présent en session (standings).
      // Un secteur désigné par l'ingénieur il y a peu : le coach ne propose pas l'autre.
      if (riskActive && !otherSectorTipRecent(engineer.sectorTip, "coach", frame.lapNum)) {
        const me = lastData?.player;
        if (me) {
          const adv = classTargetAdvice(risk, {
            playerBest: me.best_sectors,
            classBest: classBestSectors(),
            lapNum: frame.lapNum,
          });
          if (adv) queueSide({ ch: "risk", adv, at: frame.elapsed });
        }
      }
      maybeEmitDrillNone(frame.elapsed);
      maybeEmitRecall(frame.elapsed);
    } else if (ev.type === "corner-line") {
      // Trajectoire (corde, sortie) : jugée à la fin de la zone de sortie, contre la
      // trajectoire de la réf. Le Drill a sa propre cadence : pas de conseil de ligne.
      // Sous la pluie on ne va pas chercher la trajectoire du sec (A-6).
      if (!drillActive && sameWetness(frame)) {
        const adv = judgeLine(lineJudge, ev.line, state.refLines[ev.line.corner_uid], {
          calibrationLaps: state.validLaps,
          level: driverLevel,
        });
        if (adv) queueSide({ ch: "line", adv, at: frame.elapsed });
      }
    } else if (ev.type === "corner-passed") {
      runDiagnostic(ev.measurement, frame);
      // Lever de pied mesuré (essais seulement) : distance levée et temps du virage.
      if (stintActive && inPractice(frame) && sameWetness(frame)) {
        recordLiftPass(lift, ev.measurement);
        const adv = liftAdvice(lift, ev.measurement.corner_uid);
        if (adv) queueSide({ ch: "stint", adv, at: frame.elapsed });
      }
      // Coaching de stint (§12, P5.3) : dérive de la vitesse de passage au fil du
      // relais (une alerte par virage et par stint). Canal indépendant du nominal.
      if (stintActive) {
        const adv = recordStintCorner(stint, ev.measurement);
        if (adv) queueSide({ ch: "stint", adv, at: frame.elapsed });
      }
      // Risque (§12, P5.4) : mémorise le dernier virage franchi pour attribuer les
      // coupures de piste suivantes (elles surviennent en sortie de virage).
      if (riskActive) {
        noteRiskCorner(risk, ev.measurement);
        // Alerte gardée : dite dans la ligne droite qui précède son virage, au tour
        // suivant (jamais collée à l'annonce « n sur max » de l'ingénieur).
        const upcoming = state.windows[state.nextWin] ?? state.windows[0];
        const held = takeHeldRiskAdvice(risk, upcoming?.corner_uid);
        if (held) queueSide({ ch: "risk", adv: held, at: frame.elapsed });
      }
      maybeEmitRecall(frame.elapsed);
      maybeEmitWork(ev.measurement.corner_uid, frame.elapsed);
    }
    for (const l of listeners) l(ev, state);
  }
}

/**
 * Applique le moteur de diagnostic (§5/§6/§7), relaie le verdict et pilote la
 * pédagogie (§1.3-1.5) + les modes (§8) via `observeCorner` : **chaque** clôture de
 * virage (fautive, propre ou muette) alimente le focus collant / le dégressif / le
 * renforcement positif. Le message éventuel attend ensuite sa fenêtre (§1/§9).
 */
function runDiagnostic(measurement: CornerMeasurement, frame: CoachFrame): void {
  const refMaps = parseRefMaps(state.ref?.meta_json);
  // Péremption de la réf dense (§3.3) : conditions courantes vs conditions de la réf.
  // Périmée → cible = réf courte (deltas relatifs « que d'habitude »).
  const refMode = currentRefMode(frame);
  // Réf courte du virage (médiane des passages **antérieurs** : on la lit avant de
  // pousser le passage courant, pour comparer à l'habitude et non à soi-même).
  const short = shortRefTargets(shortRef, measurement.corner_uid) ?? undefined;
  const result = diagnoseCorner(measurement, diag, {
    level: driverLevel,
    calibrationLaps: state.validLaps,
    refTcMap: refMaps.tc,
    refAbsMap: refMaps.abs,
    refMode,
    shortRef: short,
    muted: mutedCodes,
  });
  // Le passage courant nourrit l'habitude pour les virages suivants (§3.3).
  // Passages mis en silence (trafic, jaune, tête-à-queue…) : pas « l'habitude » du pilote.
  if (result.kind !== "muted") updateShortRef(shortRef, measurement);
  const calibrating = result.kind === "none" && result.unjudged === "calibrating";
  noteVerdict(silence, calibrating ? "muted" : result.kind, result.kind === "muted" ? result.reason : calibrating ? "calibrating" : undefined);
  // « Pourquoi ? » (§12) : mémorise les derniers diagnostics chiffrés pour les
  // injecter au contexte live si le pilote demande une explication vocale (Alt+C).
  if (result.kind === "diagnostic") {
    const d = result.diag;
    lastDiagByUid.set(d.corner_uid, d);
    recentDiags.push({
      n: d.n,
      uid: d.corner_uid,
      code: d.code,
      magnitude: d.magnitude,
      unit: d.unit,
      sign: d.sign,
      lapNum: d.lapNum,
    });
    if (recentDiags.length > RECENT_DIAG_MAX) recentDiags.shift();
  }
  if (drillActive) {
    // Mode Drill (§8) : verdict à **chaque** passage sur un virage travaillé,
    // silence ailleurs. Court-circuite la pédagogie nominale (focus/dégressif) —
    // le drill a sa propre cadence (feedback systématique + compteur).
    const verdict = recordDrillPass(drill, measurement, result);
    if (verdict) queueSide({ ch: "drill", msg: verdict, at: frame.elapsed });
  } else {
    const policy = applyPresence(
      policyFor(modeFromSession(frame.sessionNum, state.ref !== null)),
      effectivePresence(presenceChoice, presenceGapS(), recentCleanLapsS),
    );
    observeCorner(
      voice,
      {
        corner_uid: measurement.corner_uid,
        n: measurement.n,
        lapNum: measurement.lapNum,
        dtVsRef: measurement.dtVsRef,
      },
      result,
      frame.elapsed,
      policy,
    );
  }
  // Progression inter-sessions (§11, P4.1) : accumule les passages propres mesurés
  // (réf présente, non muet) pour le résumé de session au débrief.
  // Piste mouillée contre réf sèche (ou l'inverse) : l'écart vient de la piste, il fausserait
  // la progression, le bilan et le rappel de la prochaine séance (A-6).
  const pass = sameWetness(frame) ? passFromResult(measurement, result) : null;
  if (pass) recordPass(hist, pass);
  for (const l of diagListeners) l(result, state);
}

/**
 * (Re)construit les cibles prédictives Découverte (§8, P3.3) à la clôture d'un
 * tour. Réservé à la **Découverte pure** (pas de réf dense → mode `discovery`) :
 * les fenêtres viennent des virages **auto-détectés** du tour (pas de coordonnée
 * piste dans ApexPoints §3.3). On ne remplace que par une géométrie **plus
 * complète** (plus de virages détectés) pour éviter qu'un tour partiel dégrade des
 * cibles déjà bonnes. À chaque (re)construction, on notifie les abonnés pour la
 * **pré-synthèse TTS** (le hook localise puis `prewarmSpeech`).
 */
function refreshPredictiveTargets(lap: CompletedLap): void {
  if (state.ref !== null) return; // réf présente → pas de mode Découverte (§8)
  if (macro.length === 0) return; // circuit non couvert par ApexPoints
  // Tour propre seulement : un tour de sortie des stands ou un tête-à-queue ajoutait un
  // « virage » parasite, et ces cibles (plus de virages = mieux) devenaient définitives.
  if (!lap.eligibility.clean || !lap.eligibility.noYellow) return;
  const corners = lap.corners;
  if (corners.length === 0 || corners.length <= predict.builtFromCount) return;
  const windows = windowsFromDetected(corners, state.knownApex);
  // Position officielle de chaque virage sur le tracé du jeu : sans elle, aucun nom n'est
  // sûr et le coach se tait (nouvel essai au tour suivant).
  const session = lastData?.session;
  const lapLen = session?.track_length ?? 0;
  const official = session ? officialCornerDists(session.track, lastData?.track_points ?? [], lastData?.track_dists ?? [], lapLen) : [];
  if (!official.length) return;
  const mapped = mapMacroToWindows(matchBrakingTrackId(session?.track ?? ""), macro, windows, official, lapLen);
  const targets = buildPredictiveTargets(mapped, windows);
  if (targets.length === 0) return;
  setPredictiveTargets(predict, targets, corners.length);
  for (const l of predictTargetsListeners) l(targets);
}

/** Conditions comparables d'une réf dense (méta + build + kind) pour la péremption. */
function refConditions(ref: CoachRef): RefConditions {
  let m: {
    trackTemp?: number;
    wetness?: number;
    compoundF?: string;
    compoundR?: string;
  } = {};
  try {
    m = JSON.parse(ref.meta_json) as typeof m;
  } catch {
    /* méta illisible → conditions neutres (pas de fausse péremption) */
  }
  return {
    gameBuild: ref.game_build ?? "",
    trackTemp: typeof m.trackTemp === "number" ? m.trackTemp : 0,
    wetness: typeof m.wetness === "number" ? m.wetness : 0,
    compoundF: typeof m.compoundF === "string" ? m.compoundF : "",
    compoundR: typeof m.compoundR === "string" ? m.compoundR : "",
  };
}

/** Conditions courantes (dernier instantané live) pour la comparaison de péremption. */
function liveConditions(frame: CoachFrame): RefConditions {
  const meta = lastData ? captureMetaFromLive(lastData, frame) : null;
  return {
    gameBuild: frame.gameBuild,
    trackTemp: meta?.trackTemp ?? 0,
    wetness: meta?.wetness ?? 0,
    compoundF: meta?.compoundF ?? "",
    compoundR: meta?.compoundR ?? "",
  };
}

/** Piste aussi mouillée (ou sèche) que pour la réf : ses temps et sa trajectoire se comparent. */
function sameWetness(frame: CoachFrame): boolean {
  const ref = state.ref;
  return !ref || Math.abs(refConditions(ref).wetness - liveConditions(frame).wetness) <= WETNESS_TOL;
}

/**
 * Pluie qui arrive, piste qui sèche : « l'habitude » du pilote, la dispersion par virage et la
 * vitesse de début de relais viennent d'une autre piste. On repart de zéro, au lieu de dire
 * « que d'habitude » ou « pneus fatigués » à qui ralentit sous l'eau (A-6).
 */
function rebaseOnTrackChange(data: LiveData): void {
  const wet = data.weather?.path_wetness_avg;
  if (wet == null || !Number.isFinite(wet)) return;
  if (wetBase == null || Math.abs(wet - wetBase) <= WETNESS_TOL) {
    wetBase ??= wet;
    return;
  }
  wetBase = wet;
  shortRef = createShortRefState();
  diag = createDiagState();
  voice.samples.clear();
  if (voice.focus?.before) voice.focus = null;
  rebaseStint(stint);
}

/** Mode de la réf dense courante (§3.3) : `fresh` par défaut, `indicative` si périmée. */
function currentRefMode(frame: CoachFrame): RefMode {
  const ref = state.ref;
  if (!ref) return "fresh"; // sans réf, le diag renvoie déjà `muted: no-ref`
  return refFreshness(refConditions(ref), liveConditions(frame), ref.kind).mode;
}

/**
 * Auto-calibration du niveau pilote (§7, P3.2) à la clôture d'un tour **éligible** :
 * met à jour le meilleur tour propre puis re-situe le pilote vs le tour alien.
 */
function calibrateFromLap(lap: CompletedLap): void {
  if (!lap.eligibility.eligible || lap.lapTime <= 0) return;
  // Présence « auto » : régularité des derniers tours propres (niveau épinglé ou non).
  recentCleanLapsS.push(lap.lapTime);
  if (recentCleanLapsS.length > RECENT_CLEAN_MAX) recentCleanLapsS.shift();
  if (driverLevelPinned) return;
  const ms = lap.lapTime * 1000; // `lapTime` en secondes → ms (échelle ohne_speed)
  if (ms >= bestCleanLapMs) return;
  bestCleanLapMs = ms;
  recalibrateLevel();
}

/** Résout le tour alien (paresseux) puis fixe le niveau pilote depuis le best propre. */
function recalibrateLevel(): void {
  if (driverLevelPinned || bestCleanLapMs === Infinity) return;
  if (comboAlienMs <= 0) {
    if (!benchmarks || !comboTrack || !comboOhneClass) return;
    const bm = findBenchmark(benchmarks, comboTrack, comboOhneClass);
    comboAlienMs = bm?.racePaceMs.alien ?? 0;
    if (comboAlienMs <= 0) return;
  }
  const lvl = calibrateDriverLevel(bestCleanLapMs, comboAlienMs);
  if (lvl) driverLevel = lvl;
}

// ── Boucle d'apprentissage (§11, P4.1) ────────────────────────────────────────

/**
 * Charge l'historique par virage du combo (best-effort) et en tire la progression,
 * les objectifs structurés et le rappel inter-sessions. Le rappel n'est **pas**
 * délivré ici (on peut être en garage) mais mémorisé pour le 1ᵉʳ virage roulé.
 */
async function loadHistoryFor(track: string, carModel: string): Promise<void> {
  const combo = `${track}::${carModel}`;
  try {
    const rows = await coachRef.historyLoad(track, carModel);
    if (state.combo !== combo) return; // combo changé pendant la charge → périmé
    progression = buildProgression(rows);
    objectives = pickObjectives(progression);
    recallLine = buildRecall(progression);
    if (drillActive) applyDrillTargets(); // Drill = objectifs auto (§11)
  } catch {
    /* pas d'historique → rien à rappeler (nouveau combo) */
  }
  if (state.combo === combo) historyReady = true;
}

// ── Mode Drill (§8/§11, P4.2) ─────────────────────────────────────────────────

/**
 * Fixe les virages travaillés depuis les **objectifs** chroniques du combo (§11 :
 * « le coach propose ») — les 1-2 faiblesses les plus fortes déjà calculées à la
 * charge de l'historique. Recalcule ensuite les cibles prédictives « ton virage ».
 */
function applyDrillTargets(): void {
  setDrillTargets(
    drill,
    objectives.map((o) => ({ corner_uid: o.corner_uid, n: o.n })),
  );
  refreshDrillPredict();
}

/**
 * (Re)pose les cibles prédictives « ton virage » (§8) : chaque virage travaillé
 * apparié à sa fenêtre dense. Sans fade (feedback à chaque tour). Notifie les
 * abonnés pour la **pré-synthèse TTS** (réutilise le canal Découverte).
 */
function refreshDrillPredict(): void {
  if (!drillActive) return;
  const targets = buildDrillPredictTargets(drill.targets, state.windows);
  setPredictiveTargets(drillPredict, targets, drill.targets.length);
  if (targets.length) for (const l of predictTargetsListeners) l(targets);
}

/**
 * Mode Drill sans virage à travailler (combo neuf, historique trop court) : le dire
 * une fois, au premier tour bouclé, au lieu d'un silence qui fait croire à une panne.
 */
function maybeEmitDrillNone(elapsed: number): void {
  if (!drillActive || drillNoneSaid || !historyReady || objectives.length > 0) return;
  drillNoneSaid = true;
  queueSide({
    ch: "drill",
    msg: { suffix: "vDrillNone", vars: {}, corner: 0, corner_uid: "", code: "clean", clean: false, streak: 0, magnitude: 0, unit: "", sign: 0 },
    at: elapsed,
  });
}

/** Délivre le rappel inter-sessions une seule fois, au 1ᵉʳ virage/tour du combo. */
function maybeEmitRecall(elapsed: number): void {
  if (recallDone || !recallLine) return;
  recallDone = true;
  queueSide({ ch: "recall", line: recallLine, at: elapsed });
}

/**
 * Virage du rappel, trois passages propres plus tard : mieux, pareil ou moins bien que la
 * dernière fois. Le Drill a déjà son retour à chaque passage.
 */
function maybeEmitWork(uid: string, elapsed: number): void {
  if (drillActive || workDone || !recallDone || !recallLine || recallLine.uid !== uid) return;
  const v = workVerdict(summarizeSession(hist), progression, uid);
  if (!v) return;
  workDone = true;
  const suffix = { better: "vWorkBetter", same: "vWorkSame", worse: "vWorkWorse" }[v.kind];
  queueSide({ ch: "recall", line: { suffix, vars: { n: v.n, d: v.d }, corner: v.n, kind: "recall" }, at: elapsed });
}

/** Benchmark ohne_speed du combo courant (best-effort) — cap chiffré du rapport. */
function comboBenchmark(): PaceBenchmark | null {
  if (!benchmarks || !comboTrack || !comboOhneClass) return null;
  return findBenchmark(benchmarks, comboTrack, comboOhneClass) ?? null;
}

/** Prochain cap ohne_speed sous le meilleur tour (« sous X », dixième vers le bas), ou `null`. */
function computeCapTime(): string | null {
  if (bestCleanLapMs === Infinity) return null;
  const bm = comboBenchmark();
  if (!bm) return null;
  const r = bm.racePaceMs;
  const tiers = [
    r.alien,
    r.competitive,
    r.good,
    r.pct103,
    r.midpack,
    r.pct105,
    r.tailEnder,
    r.offline,
  ];
  const capMs = nextCapMs(bestCleanLapMs, tiers);
  return capMs ? sayLapTarget(capMs / 1000) : null;
}

/**
 * Débrief de session (§11) : résume les passages accumulés, les **persiste** dans
 * `corner_history` (best-effort), et — si `speak` — émet le rapport « 1+1+1 »
 * (progrès / chantier / cap). L'accumulateur est **toujours** vidé (une session =
 * un débrief), même si rien n'est persisté (session trop courte).
 */
function flushSession(track: string, carModel: string, speak: boolean): void {
  const stats = summarizeSession(hist);
  // L'historique n'est vidé QUE s'il a produit quelque chose. `summarizeSession`
  // exige 3 passages par virage : avec des sorties de deux tours entrecoupées de
  // retours au garage, aucun virage n'atteignait ce seuil et les passages étaient
  // jetés à chaque passage aux stands. L'historique du combo restait donc vide en
  // permanence, ce qui privait le rappel, la progression et le mode Drill de
  // toute matière. On continue désormais d'accumuler entre deux sorties courtes.
  if (stats.length === 0 || !track || !carModel) return;
  hist = createSessionHistory();
  lastStats = stats;
  void coachRef.historyUpsert(track, carModel, toHistoryRows(stats)).catch(() => {
    /* écriture best-effort ; l'absence d'historique dégrade juste le rappel suivant */
  });
  if (!speak) return;
  const report = buildSessionReport(stats, progression, computeCapTime());
  if (report.lines.length) for (const l of reportListeners) l(report);
}

/**
 * Meilleurs secteurs (s) des **rivaux de la même classe** présents en session
 * (§12, P5.4) : minimum positif de `last_sN` parmi les standings de la classe du
 * joueur (hors joueur). `null` par secteur si aucun rival n'a de temps.
 */
function classBestSectors(): (number | null)[] {
  const data = lastData;
  if (!data) return [null, null, null];
  const myClass = data.standings.find((s) => s.is_player)?.vehicle_class ?? "";
  // Meilleurs secteurs gardés sur la séance : le jeu ne donne que les derniers des rivaux,
  // et mon meilleur secteur était comparé à leur dernier (audit 2026-12-19, T-13).
  const key = `${data.session?.track ?? ""}|${data.session?.session ?? ""}|${myClass}`;
  if (key !== classBest.key) classBest = { key, best: [null, null, null] };
  const out = classBest.best;
  for (const s of data.standings) {
    if (s.is_player || s.vehicle_class !== myClass) continue;
    const secs = [s.last_s1, s.last_s2, s.last_s3];
    for (let i = 0; i < 3; i++) {
      if (secs[i] > 0 && (out[i] == null || secs[i] < (out[i] as number))) out[i] = secs[i];
    }
  }
  return out.slice();
}

/** Meilleurs secteurs des rivaux de la classe, cumulés sur la séance en cours. */
let classBest: { key: string; best: (number | null)[] } = { key: "", best: [null, null, null] };

/** Extrait les maps TC/ABS des métadonnées de réf (péremption des verdicts §6). */
function parseRefMaps(metaJson: string | undefined): { tc?: number; abs?: number } {
  if (!metaJson) return {};
  try {
    const m = JSON.parse(metaJson) as { tcMap?: number; absMap?: number };
    return { tc: m.tcMap, abs: m.absMap };
  } catch {
    return {};
  }
}

async function loadRefFor(track: string, carModel: string): Promise<void> {
  const combo = `${track}::${carModel}`;
  loadingCombo = combo;
  try {
    // Références d'une autre version du jeu : périmées d'abord, sinon l'ancienne, plus rapide,
    // passait toujours devant celle prise sur la version actuelle (A-7).
    const build = lastData?.extended?.game_version ?? "";
    if (build) await coachRef.markStale(track, carModel, build).catch(() => 0);
    const stored = await coachRef.load(track, carModel);
    // Option « détection fine des virages » : fenêtres recalculées depuis la grille
    // dense de la réf (rien n'est réécrit en base ; les virages déjà connus gardent
    // leur identité). Coupée : fenêtres enregistrées, comme avant.
    const ref =
      stored && cachedConfigFlag(FLAG_FINE_CORNERS)
        ? { ...stored, corners: rebuildRefCorners(stored, { fine: true }) }
        : stored;
    // Le combo peut avoir changé pendant la charge → on ignore les réponses périmées.
    if (state.combo === combo && loadingCombo === combo) {
      // Nouvelle référence : les écarts par virage changent de base. Les anneaux σ, les
      // échantillons et le chantier en vérification (avant / après) mêlaient sinon deux
      // bases (« oublie mon conseil » alors qu'il avait marché, fausse « constance »).
      const prev = state.ref;
      if (prev && ref && prev.id !== ref.id) {
        diag = createDiagState();
        voice.samples.clear();
        if (voice.focus?.before) voice.focus = null;
      }
      setCoachRef(state, ref);
      // Drill (§8, P4.2) : les cibles « ton virage » s'ancrent aux nouvelles fenêtres.
      refreshDrillPredict();
    }
  } catch {
    /* pas de réf → mode sans référence (découverte) */
  }
}

/**
 * Enregistre le tour comme réf s'il est éligible (§3.2) et bat la meilleure réf
 * connue. Purge côté backend (3/combo). Recharge ensuite la réf pour aligner les
 * fenêtres du moteur sur la nouvelle capture.
 */
async function maybeCaptureRef(lap: CompletedLap): Promise<void> {
  if (!lap.eligibility.eligible || lap.lapTime <= 0) return;
  if (lap.lapTime >= sessionBestSaved) return;
  // Ne remplace une réf existante que si on est plus rapide — ou si elle n'est
  // plus exploitable comme cible absolue. `kind === "stale"` ne suffit pas : il ne
  // couvre que la version du jeu (`markStale`, au chargement). On s'appuie sur le
  // verdict de fraîcheur réel (build, température, humidité, gomme).
  const data = lastData;
  if (!data) return;
  const frame = frameFromLive(data);
  if (!frame) return;

  // Averse pendant le tour : pris au sec, il serait rangé comme un tour mouillé (A-6).
  const wet = data.weather?.path_wetness_avg;
  if (wet != null && lapStartWet != null && Math.abs(wet - lapStartWet) > WETNESS_TOL) return;

  const ref = state.ref;
  const refUsable = ref != null && currentRefMode(frame) === "fresh";
  if (ref && refUsable && lap.lapTime >= ref.lap_time) return;

  const payload = buildRefPayload(lap, captureMetaFromLive(data, frame), "best", REF_STEP_M, state.knownApex);
  if (!payload) return;

  sessionBestSaved = lap.lapTime;
  const combo = state.combo;
  try {
    const id = await coachRef.save(payload);
    // Recharge pour réaligner les fenêtres, sauf si le combo a changé entre-temps.
    if (state.combo === combo) {
      loadRefFor(payload.track, payload.car_model);
      for (const l of refListeners) l(lap.lapTime, id);
    }
  } catch {
    // Échec d'enregistrement → on autorise une nouvelle tentative au prochain best.
    sessionBestSaved = Infinity;
  }
}

/**
 * Détecte une **nouvelle session** sur le combo courant et remet à zéro tout ce
 * qui est propre à une session (§8).
 *
 * Deux signaux : le type de session rF2 change (`sessionNum` : essais → qualif →
 * course) ou le compteur de tours du jeu recule (redémarrage de la même session).
 *
 * Sans ce reset, le coach s'éteignait purement et simplement : `total_laps`
 * repartant à 0, le moteur n'émettait plus aucun `lap-completed` (il n'accepte
 * qu'un compteur croissant), donc plus de capture de référence ni de calibration,
 * et tous les compteurs exprimés en tours (lift & coast, cible de classe,
 * anti-répétition, expiration du focus) devenaient négatifs.
 *
 * On conserve ce qui appartient au **combo** : réf dense, fenêtres, apex connus,
 * anneaux σ du diagnostic, historique/objectifs, niveau pilote calibré.
 */
function maybeResetSession(frame: CoachFrame): void {
  const first = lastSessionNum < 0;
  const sessionChanged = !first && frame.sessionNum !== lastSessionNum;
  // `state.lapNum >= 0` : le moteur est initialisé (sinon rien à réinitialiser).
  const lapWentBackwards = state.lapNum >= 0 && frame.lapNum < state.lapNum;
  lastSessionNum = frame.sessionNum;
  if (first || (!sessionChanged && !lapWentBackwards)) return;

  // Persiste la session qui s'achève (sans débrief vocal : on n'est plus dessus).
  flushSession(comboTrack, comboCarModel, false);
  resetCoachSession(state, frame);
  voice = createCoachVoiceState(); // file de délivrance + focus/dégressif
  shortRef = createShortRefState(); // « l'habitude » se rejuge dans les nouvelles conditions
  wetBase = null;
  lapStartWet = null;
  predict = createPredictiveState();
  drillPredict = createPredictiveState();
  resetStint(stint);
  resetRisk(risk);
  lineJudge = createLineJudge();
  hist = createSessionHistory();
  recentDiags = [];
  lastDiagByUid = new Map();
  sideQueue = []; // conseils de la session précédente : caducs
  conditionsNotedRef = null; // conditions de la nouvelle séance : à redire
  conditionsNotedTier = 0;
  silence = createSilenceState();
  lastInPits = frame.inPits;
  sessionBestSaved = Infinity; // la meilleure réf de session se rejoue à neuf
  recallDone = false; // le rappel inter-sessions se redonne une fois
  workDone = false;
  drillNoneSaid = false;
  // Les cibles « ton virage » du Drill se reconstruisent pour la nouvelle séance
  // (sinon elles ne revenaient qu'au prochain chargement de référence).
  refreshDrillPredict();
}

/** Le relais précédent était celui d'un coéquipier (ou de l'IA). */
let teammateStint = false;

function onLive(data: LiveData): void {
  lastData = data;
  // Coéquipier (ou IA) au volant pendant son relais : ses tours ne nourrissent ni les
  // références du coach, ni la dérive par virage.
  if (!playerAtWheel(data.standings.find((s) => s.is_player)?.control)) {
    teammateStint = true;
    return;
  }
  if (teammateStint) {
    // Reprise du volant : les coupures de piste comptées pendant le relais du
    // coéquipier ne sont pas les tiennes (le compteur du jeu est par voiture).
    teammateStint = false;
    risk.lastTrackLimits = -1;
  }
  const frame = frameFromLive(data);
  if (!frame) return;
  // Le coach parle aussi hors page Live : c'est lui qui nourrit alors la garde « pilote
  // occupé » de la file vocale (200 m avant un freinage connu, frein, volant).
  if (data.telemetry && data.session) {
    engineer.noteDriving(data.telemetry, data.session.track, data.session.track_length, frame.lapNum, performance.now());
  }
  // Nouvelle session sur le même combo (essais → qualif → course, ou
  // redémarrage) : à traiter AVANT le pas moteur, qui va écraser `state.lapNum`.
  maybeResetSession(frame);
  state.strictLimits = strictLimitsActive;
  rebaseOnTrackChange(data);
  const { events } = stepCoach(state, frame);
  if (events.length) dispatch(events, frame);
  if (conditionsActive && events.some((e) => e.type === "lap-completed")) noteConditions(data, frame);

  // Débrief de relais (§11, P4.1) : sur le **front** d'entrée aux stands, si assez
  // de passages ont été accumulés, résume + persiste + délivre le rapport « 1+1+1 ».
  if (frame.inPits && !lastInPits && totalPasses(hist) >= MIN_REPORT_PASSES) {
    flushSession(comboTrack, comboCarModel, true);
  }
  // Nouveau relais au **front de sortie** des stands (§12, P5.3) : la dérive `vmin`
  // se juge par rapport au début de ce relais.
  if (stintActive && lastInPits && !frame.inPits) {
    resetStint(stint);
  }
  lastInPits = frame.inPits;

  // Coaching de stint (§12, P5.3) : lift & coast quand on finit sans arrêt mais
  // juste (essence ou énergie virtuelle, comme l'ingénieur), délivré sur une fenêtre haute charge (fin de ligne
  // droite). Hors chemin critique — canal `coach` distinct du diagnostic par virage.
  // Consommation à pleins gaz (essais) : base de l'économie du lever de pied mesuré.
  if (stintActive && inPractice(frame) && data.telemetry) {
    const ve = data.extended?.virtual_energy ?? 0;
    noteLiftFrame(lift, {
      dist: frame.dist,
      throttle: frame.throttle,
      fuel: data.telemetry.fuel,
      energy: ve > 0 ? ve : null,
      inPits: frame.inPits,
    });
  }
  if (stintActive && !frame.inPits) {
    const strat = computeStrategy(data.session, data.player, data.telemetry, lapsBehindLeader(data), data.standings);
    // Autonomie effective de l'ingénieur (`pitWindow`). Arrêt requis → c'est sa
    // fenêtre d'arrêt qui parle, le coach se tait (cf. `liftCoastMargin`).
    const lapsLeft = strat?.lapsToCover ?? null;
    const pw =
      data.player && data.telemetry
        ? pitWindow(data.player.total_laps, data.telemetry.fuel_laps_remaining, energyLaps(data), stopLapsToCover(strat), playerLapFraction(data))
        : null;
    const marginLaps = liftCoastMargin(lapsLeft, pw?.rangeLaps ?? null);
    const fuel = fuelAdvice(stint, {
      marginLaps,
      energy: pw?.limitedBy === "energy",
      lapNum: frame.lapNum,
      onThrottle: frame.throttle > 90,
      // En course : le virage le moins coûteux mesuré en essais sur ce combo.
      best: inPractice(frame) ? null : cheapestLift(lift, pw?.limitedBy === "energy"),
    });
    if (fuel) queueSide({ ch: "stint", adv: fuel, at: frame.elapsed });
  }

  // Coaching du risque (§12, P5.4) : coupures de piste répétées sur un même virage
  // → « pas rentable ». Compteur cumulé lu à chaque trame, attribué au dernier virage.
  if (riskActive) {
    const adv = recordTrackLimit(risk, frame.trackLimits, drivingCorner(frame.dist));
    if (adv) holdRiskAdvice(risk, adv);
  }
  // Fenêtre de délivrance (§1) : évaluée **après** le pas moteur, `state.nextWin`
  // pointe alors le prochain virage à venir (borne de la fenêtre calme).
  const trackLengthM = trackLengthFromRef();
  // Découverte : pas de réf → longueur du tour annoncée par le jeu.
  const lapLengthM = trackLengthM > 0 ? trackLengthM : (lastData?.session?.track_length ?? 0);
  const msg = stepCoachVoice(voice, frame, state.windows, state.nextWin, trackLengthM);
  if (msg) for (const l of speakListeners) l(msg, state);
  // Canaux secondaires (relais, risque, drill, rappel) : même fenêtre calme, et
  // jamais sur la trame où un diagnostic vient d'être prononcé (§1.1/§9).
  else drainSide(frame, trackLengthM);

  // Callouts prédictifs Découverte (§8, P3.3) : uniquement sans réf joueur **et**
  // hors Drill. Jamais de prédictif permanent quand une réf existe (dépendance §8)
  // → gate `ref === null` (= mode `discovery`, seul mode qui porte `predictive`).
  if (!drillActive && state.ref === null && policyFor(modeFromSession(frame.sessionNum, false)).predictive) {
    const pmsg = stepPredictive(predict, { ...frame, trackLength: lapLengthM });
    if (pmsg) for (const l of predictListeners) l(pmsg);
  }

  // Callouts prédictifs Drill (§8, P4.2) : « ton virage » avant chaque virage
  // travaillé, à **chaque** tour (sans fade). Fonctionne avec réf présente.
  if (drillActive && drillPredict.targets.length) {
    const dmsg = stepPredictive(drillPredict, { ...frame, trackLength: lapLengthM }, Infinity);
    if (dmsg) for (const l of predictListeners) l(dmsg);
  }
}

/** Démarre le service (idempotent). */
export async function startCoachService(): Promise<void> {
  if (started) return;
  started = true;
  const token = ++startToken;
  state = createCoachState();
  diag = createDiagState();
  voice = createCoachVoiceState();
  silence = createSilenceState();
  shortRef = createShortRefState();
  wetBase = null;
  lapStartWet = null;
  predict = createPredictiveState();
  drill = createDrillState();
  drillPredict = createPredictiveState();
  stint = createStintState();
  risk = createRiskState();
  lineJudge = createLineJudge();
  lift = createLiftMeasure();
  hist = createSessionHistory();
  progression = [];
  lastStats = [];
  objectives = [];
  recallLine = null;
  recallDone = false;
  workDone = false;
  drillNoneSaid = false;
  historyReady = false;
  lastInPits = false;
  lastSessionNum = -1;
  sessionBestSaved = Infinity;
  lastData = null;
  macro = [];
  comboTrack = "";
  comboCarModel = "";
  comboCarClass = "";
  comboOhneClass = null;
  comboAlienMs = 0;
  bestCleanLapMs = Infinity;
  recentCleanLapsS = [];
  recentDiags = [];
  lastDiagByUid = new Map();
  sideQueue = [];
  if (!driverLevelPinned) driverLevel = "intermediate";
  // Benchmarks ohne_speed (best-effort) pour l'auto-calibration §7 — sans bloquer.
  void fetchBenchmarks()
    .then((b) => {
      benchmarks = b;
      recalibrateLevel(); // au cas où un best propre serait déjà arrivé
    })
    .catch(() => {
      /* hors-ligne / parsing → on garde le niveau par défaut */
    });
  // Option « détection fine des virages » lue avant la première réf, puis suivie à
  // chaud : la réf du combo est rechargée (fenêtres fines ou d'origine).
  await readConfigFlag(FLAG_FINE_CORNERS);
  // Arrêté pendant la lecture : pas d'écouteur posé (il ne serait jamais retiré).
  if (!started || token !== startToken) return;
  // Environnement sans fenêtre (tests node) : pas de suivi à chaud.
  globalThis.window?.addEventListener?.(CONFIG_FLAG_EVENT, onFineCornersChanged);
  const off = await live.onData(onLive);
  // Arrêté (ou arrêté puis relancé) pendant l'abonnement : celui-ci est de trop.
  if (!started || token !== startToken) {
    off();
    return;
  }
  unlisten = off;
}

/** L'option « détection fine des virages » a changé : recharge la réf du combo. */
function onFineCornersChanged(e: Event): void {
  const d = (e as CustomEvent<{ key: string }>).detail;
  if (d?.key !== FLAG_FINE_CORNERS || !comboTrack || !comboCarModel) return;
  void loadRefFor(comboTrack, comboCarModel);
}

/** Arrête le service et libère l'abonnement. */
export function stopCoachService(): void {
  started = false;
  globalThis.window?.removeEventListener?.(CONFIG_FLAG_EVENT, onFineCornersChanged);
  if (unlisten) {
    unlisten();
    unlisten = null;
  }
  // Persiste la session en cours (sans débrief vocal — on ferme) pour ne pas
  // perdre la progression accumulée (§11, P4.1).
  flushSession(comboTrack, comboCarModel, false);
  state = createCoachState();
  diag = createDiagState();
  voice = createCoachVoiceState();
  shortRef = createShortRefState();
  wetBase = null;
  lapStartWet = null;
  predict = createPredictiveState();
  drill = createDrillState();
  drillPredict = createPredictiveState();
  stint = createStintState();
  risk = createRiskState();
  lineJudge = createLineJudge();
  lift = createLiftMeasure();
  hist = createSessionHistory();
  progression = [];
  lastStats = [];
  objectives = [];
  recallLine = null;
  recallDone = false;
  workDone = false;
  drillNoneSaid = false;
  historyReady = false;
  lastInPits = false;
  lastSessionNum = -1;
  loadingCombo = "";
  lastData = null;
  sessionBestSaved = Infinity;
  macro = [];
  comboTrack = "";
  comboCarModel = "";
  comboCarClass = "";
  comboOhneClass = null;
  comboAlienMs = 0;
  bestCleanLapMs = Infinity;
  recentCleanLapsS = [];
  recentDiags = [];
  lastDiagByUid = new Map();
  sideQueue = [];
}

/** Abonne un auditeur aux événements du coach ; renvoie le désabonnement. */
export function onCoachEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Abonne un auditeur aux **messages vocaux prêts à délivrer** (P2.2) : un
 * diagnostic qui a franchi sa fenêtre de délivrance (§1) et l'anti-spam (§9).
 * L'appelant formate via `t(live.<suffix>, vars)` et prononce (`speak`, priorité
 * `coach`). Renvoie le désabonnement.
 */
/** L'interface n'a pas prononcé ce conseil : le coach l'oublie (pas de vérification ni de verdict). */
export function coachTipUnsaid(msg: CoachVoiceMsg): void {
  unsayTip(voice, msg);
}

export function onCoachSpeak(listener: SpeakListener): () => void {
  speakListeners.add(listener);
  return () => speakListeners.delete(listener);
}

/**
 * Abonne un auditeur aux **callouts prédictifs** (§8, P3.3) : un repère ApexPoints
 * déclenché avant le point de freinage (mode Découverte). L'appelant formate via
 * `t(live.<suffix>, vars)` et prononce (`speak`, priorité `coach`). Renvoie le
 * désabonnement.
 */
export function onCoachPredict(listener: PredictListener): () => void {
  predictListeners.add(listener);
  return () => predictListeners.delete(listener);
}

/**
 * Abonne un auditeur au (re)calcul des **cibles prédictives** d'un combo (§8,
 * P3.3) : l'appelant localise les textes fixes et les **pré-synthétise**
 * (`prewarmSpeech`) pour une lecture sans latence. Renvoie le désabonnement.
 */
export function onPredictTargets(listener: PredictTargetsListener): () => void {
  predictTargetsListeners.add(listener);
  return () => predictTargetsListeners.delete(listener);
}

/**
 * Abonne un auditeur au **rapport de fin de session « 1+1+1 »** (§11, P4.1) émis au
 * débrief de relais (retour aux stands). L'appelant localise chaque ligne
 * (`t(live.<suffix>, vars)`), les prononce (priorité `coach`) et miroir widget.
 */
export function onCoachReport(listener: ReportListener): () => void {
  reportListeners.add(listener);
  return () => reportListeners.delete(listener);
}

/**
 * Abonne un auditeur au **rappel inter-sessions** (§11, P4.1) : le chantier du
 * dernier passage sur le combo, délivré une fois au 1ᵉʳ virage roulé.
 */
export function onCoachRecall(listener: RecallListener): () => void {
  recallListeners.add(listener);
  return () => recallListeners.delete(listener);
}

/**
 * Abonne un auditeur aux **verdicts de drill** (§8, P4.2) : le retour à chaque
 * passage sur un virage travaillé (propre / série / diagnostic chiffré). L'appelant
 * localise (`t(live.<suffix>, vars)`), prononce (priorité `coach`) et miroir widget.
 */
export function onCoachDrillVerdict(listener: DrillVerdictListener): () => void {
  drillVerdictListeners.add(listener);
  return () => drillVerdictListeners.delete(listener);
}

/**
 * Abonne un auditeur aux **conseils de stint** (§12, P5.3) : dérive de la vitesse
 * de passage (pneus qui fatiguent), lift & coast (carburant juste).
 * L'appelant localise (`t(live.<suffix>, vars)`), prononce (priorité
 * `coach`) et miroir widget. Renvoie le désabonnement.
 */
export function onCoachStint(listener: StintListener): () => void {
  stintListeners.add(listener);
  return () => stintListeners.delete(listener);
}

/**
 * Abonne un auditeur au **coaching du risque / cible de classe** (§12, P5.4) :
 * coupures de piste répétées (« pas rentable ») et écart de secteur vs le meilleur
 * de ta classe présent en session. L'appelant localise (`t(live.<suffix>, vars)`),
 * prononce (priorité `coach`) et miroir widget. Renvoie le désabonnement.
 */
export function onCoachRisk(listener: RiskListener): () => void {
  riskListeners.add(listener);
  return () => riskListeners.delete(listener);
}

/** Abonnement aux conseils de trajectoire (corde manquée, piste inutilisée en sortie). */
export function onCoachLine(listener: LineListener): () => void {
  lineListeners.add(listener);
  return () => lineListeners.delete(listener);
}

/**
 * Lever de pied mesuré en essais, virage par virage (du moins cher au plus cher) :
 * mètres levés en plus, temps perdu et essence / énergie économisées par tour.
 */
export function coachLiftReport(): LiftCornerResult[] {
  return liftResults(lift);
}

/** Essais libres / test / warm-up (pas de qualif ni de course). */
function inPractice(frame: CoachFrame): boolean {
  return modeFromSession(frame.sessionNum, true) === "practice";
}

/**
 * Active/désactive le **mode Drill** (§8/§11, P4.2). Les virages travaillés sont
 * les **objectifs** chroniques du combo (§11 « le coach propose ») : à l'activation,
 * on (re)pose les cibles depuis les objectifs déjà chargés ; à la désactivation, on
 * vide les cibles prédictives. Le service reprend alors sa restitution nominale.
 */
export function setDrillMode(active: boolean): void {
  if (drillActive === active) return;
  drillActive = active;
  if (active) {
    applyDrillTargets();
  } else {
    drill = createDrillState();
    drillPredict = createPredictiveState();
  }
}

/**
 * Active/désactive le **coaching de stint** (§12, P5.3). À la désactivation, le
 * relais courant est oublié (aucune alerte de dérive en attente). Canal indépendant
 * du diagnostic par virage et du mode Drill.
 */
export function setStintMode(active: boolean): void {
  if (stintActive === active) return;
  stintActive = active;
  if (!active) stint = createStintState();
}

/**
 * Active/désactive le **coaching du risque / cible de classe** (§12, P5.4). À la
 * désactivation, l'état (coupures/virage, cooldown cible) est remis à zéro.
 */
export function setRiskMode(active: boolean): void {
  if (riskActive === active) return;
  riskActive = active;
  if (!active) risk = createRiskState();
}

/**
 * Conditions de la réf vs maintenant (`conditionsDiff.ts`) : dites une fois par
 * réf, au premier tour bouclé, si un écart atteint le palier 2 ; redites seulement
 * si l'écart grandit (pluie qui arrive…). Désactivé par défaut (veille).
 */
let conditionsActive = false;
let conditionsNotedRef: number | null = null;
let conditionsNotedTier = 0;
type ConditionsListener = (d: ConditionsDiff) => void;
const conditionsListeners = new Set<ConditionsListener>();
export function setCoachConditionsNote(active: boolean): void {
  conditionsActive = active;
}
export function onCoachConditions(listener: ConditionsListener): () => void {
  conditionsListeners.add(listener);
  return () => conditionsListeners.delete(listener);
}
function noteConditions(data: LiveData, frame: CoachFrame): void {
  const ref = state.ref;
  if (!ref) return;
  const diff = diffConditions(conditionsFromMeta(ref.meta_json), conditionsFromCapture(captureMetaFromLive(data, frame)));
  if (diff.maxTier < 2) return;
  if (conditionsNotedRef === ref.id && diff.maxTier <= conditionsNotedTier) return;
  conditionsNotedRef = ref.id;
  conditionsNotedTier = diff.maxTier;
  for (const l of conditionsListeners) l(diff);
}

/**
 * Conditions de la réf dense chargée vs maintenant (contexte du coach IA).
 * `null` sans réf ni données live.
 */
export function coachConditionsNow(): ConditionsDiff | null {
  const ref = state.ref;
  if (!ref || !lastData) return null;
  const frame = frameFromLive(lastData);
  if (!frame) return null;
  return diffConditions(conditionsFromMeta(ref.meta_json), conditionsFromCapture(captureMetaFromLive(lastData, frame)));
}

/** Silence motivé (`silence.ts`) : désactivé par défaut (veille). */
let silenceActive = false;
let silence: SilenceState = createSilenceState();
type SilenceListener = (why: SilenceReason) => void;
const silenceListeners = new Set<SilenceListener>();
export function setCoachSilenceNote(active: boolean): void {
  silenceActive = active;
  if (!active) silence = createSilenceState();
}
export function onCoachSilence(listener: SilenceListener): () => void {
  silenceListeners.add(listener);
  return () => silenceListeners.delete(listener);
}

/** Tours « suspects » (coupures de piste comptées pendant le tour) écartés des références. */
let strictLimitsActive = false;
export function setCoachStrictLimits(active: boolean): void {
  strictLimitsActive = active;
}

/** Conseils coupés par le pilote (codes de diagnostic, cf. `tipFamilies.ts`). */
let mutedCodes: ReadonlySet<string> = new Set();
export function setCoachMutedCodes(codes: ReadonlySet<string>): void {
  mutedCodes = codes;
}

/** Niveau de présence du coach en roulant (`presence.ts`). */
export function setCoachPresence(p: CoachPresence): void {
  presenceChoice = p;
}

/** Écart (s) du meilleur tour propre au prochain objectif de chrono, ou null. */
function presenceGapS(): number | null {
  if (bestCleanLapMs === Infinity) return null;
  const bm = comboBenchmark();
  if (!bm) return null;
  const r = bm.racePaceMs;
  const capMs = nextCapMs(bestCleanLapMs, [r.alien, r.competitive, r.good, r.pct103, r.midpack, r.pct105, r.tailEnder, r.offline]);
  return capMs ? (bestCleanLapMs - capMs) / 1000 : null;
}

/**
 * Fixe le niveau pilote **manuellement** et **épingle** le réglage : l'auto-calibration
 * ohne_speed (§7) ne le modifie plus jusqu'au prochain `start`/`stop`. Défaut : niveau
 * auto-calibré (`intermediate` tant qu'aucun tour propre n'a été mesuré).
 */
export function setDriverLevel(level: DriverLevel): void {
  driverLevel = level;
  driverLevelPinned = true;
}

// ── Combo courant ─────────────────────────────────────────────────────────────

/**
 * Virage par virage contre la dernière fois (même circuit, même voiture) : le relais en
 * cours dès 3 passages par virage, sinon le dernier relais terminé.
 */
export function coachCornerCompare(): CornerCompare[] {
  if (!progression.length) return [];
  const now = summarizeSession(hist);
  const fresh = new Set(now.map((s) => s.corner_uid));
  const stats = [...now, ...lastStats.filter((s) => !fresh.has(s.corner_uid))].sort((a, b) => a.n - b.n);
  return compareCorners(stats, progression);
}

/** Combo courant + virages macro (Config : import de ghost, enregistrement). */
export function coachComboInfo(): {
  track: string;
  carModel: string;
  carClass: string;
  macro: MacroCorner[];
} {
  return { track: comboTrack, carModel: comboCarModel, carClass: comboCarClass, macro };
}

// ── « Pourquoi ? » vocal (§12, P4.3) ──────────────────────────────────────────

/** Les N derniers diagnostics chiffrés émis (matière du « pourquoi ? », §12). */
/** Perte moyenne mesurée sur un virage (réponses « coach-moi » / « où je perds »). */
export interface CornerLoss {
  n: number;
  uid: string;
  /** Perte moyenne vs la réf sur les derniers passages (s, + = plus lent). */
  meanDt: number;
  passes: number;
  /** Dernier conseil chiffré du virage (gabarit `live.vCorner*`), s'il y en a un. */
  tip: { suffix: string; vars: Record<string, string | number> } | null;
}

/** Passages récents pris en compte dans la perte moyenne d'un virage. */
const LOSS_RECENT = 5;

/**
 * Virages classés du plus coûteux au moins coûteux, d'après les passages
 * mesurés de la séance (au moins 2). Vide sans réf ou sans passages.
 */
export function coachCornerLosses(): CornerLoss[] {
  const out: CornerLoss[] = [];
  for (const [uid, list] of voice.samples) {
    if (list.length < 2) continue;
    const recent = list.slice(-LOSS_RECENT);
    const d = lastDiagByUid.get(uid);
    const n = state.windows.find((w) => w.corner_uid === uid)?.n ?? d?.n;
    if (!n) continue;
    out.push({
      n,
      uid,
      meanDt: recent.reduce((a, b) => a + b, 0) / recent.length,
      passes: list.length,
      tip: d ? voiceKeyForDiag(d) : null,
    });
  }
  return out.sort((a, b) => b.meanDt - a.meanDt);
}

export function coachRecentDiagnostics(): RecentDiag[] {
  return recentDiags;
}

/** Passages mis en silence par le trafic (devant ou derrière) depuis le dernier diagnostic. */
export function coachTrafficMutes(): number {
  return (silence.muted["traffic-ahead"] ?? 0) + (silence.muted["traffic-behind"] ?? 0);
}
