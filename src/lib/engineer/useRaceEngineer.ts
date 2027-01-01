/**
 * Annonces vocales en course — l'ingénieur de course (page Live).
 *
 * N'énonce qu'aux *transitions* pour ne pas spammer ; tout est localisé via `t`
 * (gabarits `live.v*`, personnalisables en Config). Chaque émetteur ne parle
 * plus directement : il dépose un **candidat** ; à la fin de chaque trame,
 * l'**arbitre** (`arbiter.ts`) décide ce qui est dit — sécurité toujours, une
 * seule radio dominante sinon, fragments du passage de ligne fusionnés en un
 * « point de tour », anti-radotage par clé, débit borné.
 *
 * Couvre : drapeaux · carburant / fenêtre d'arrêt · pneus · mécanique ·
 * positions · rapprochement chiffré · trafic multiclasse · arrêts des rivaux ·
 * chronos et secteurs · pénalités · stands et limiteur · batterie hybride ·
 * météo (et prévision `.wet` validée) · tour de formation · alertes
 * « préviens-moi » posées au push-to-talk. Publie aussi le ton « pousse /
 * gère » lu par le coach par virage.
 */

import { otherSectorTipRecent } from "@/lib/coach/risk";
import { spokenDriverName } from "@/lib/driverName";
import type { TFunction } from "i18next";
import { useEffect, useMemo, useRef } from "react";
import { effectiveExtras, raceKindOf } from "@/lib/radioAuto";
import { radioSettingsBus } from "./radioSettingsBus";
import { community, config, live as liveApi, queries, type LiveData } from "@/lib/api";
import { openPitOrder } from "./pitOrderFlow";
import { heldOrder } from "./answerHold";
import type { Tr } from "@/i18n";
import {
  speak as rawSpeak,
  cancelSpeech,
  setSpeechGate,
  prewarmSpeech,
  warmupVoice,
  type SpeakOpts,
  type VoicePriority,
} from "@/lib/voice";
import { inCriticalZone } from "@/lib/driving";
import { computeStrategy, isFinalTimedLap, lapsBehindLeader, playerLapFraction, raceLapsLeft, stopLapsToCover } from "@/lib/strategy";
import { adjust as adjustRated, radioLog } from "./radioFeedback";
import { aeroDamage, AERO_CLEAR, brakePads, damagedSuspensionsOrNull, effectivePitLoss, fresh as restFresh, pitScreen, plannedStopSeconds, privateSession, WHEELS } from "@/lib/lmuRest";
import { AlertLatch } from "./alertLatch";
import { useAppStore } from "@/stores/app";
import { trackMood } from "@/lib/pitAmbience";
import { NEWS_REPEAT_S, RAIN_REPEAT_S, RadioArbiter, TEXT_REPEAT_LAPS, type Candidate } from "./arbiter";
import { classOf, qualiFlyingLap, type PolicyCtx } from "./policy";
import { driverBusy } from "./focus";
import { NameDoser, VariantPicker, splitVariants } from "./variants";
import { spotPan } from "./spotPan";
import { excerptBuffer } from "@/lib/replay/excerpt";
import { ProximitySpotter, pairLength, playerOnTrack, skipCallAtStart } from "./proximity";
import { ToneArbiter, setSharedTone, BATTLE_GAP_S } from "./tone";
import { decideLapCallout, SectorTracker, LEADER_GAP_EVERY, CLASS_GAPS_EVERY, CLASS_GAPS_MAX_S, FLYING_FACTOR } from "./lapPolicy";
import { applyLapPref, lapBudgetExempt, parseLapPrefs, questionDue, sessionKind } from "./prefs";
import { denseTrafficAhead, onTrack, slowerPackAhead, fasterBehind } from "./traffic";
import { TrafficPredictor, fasterContact, carKey } from "./trafficPredict";
import { questionOfKey } from "./questions";
import { loadPaceTiers, tierLoadDue, tierProgress, tierRetryDelayMs, type PaceTier, type TierRetry } from "./paceTiers";
import { RivalPitWatcher } from "./rivalPits";
import { BatteryWatcher, CRITICAL_PCT } from "./battery";
import { VigieTracker } from "./vigie";
import { BOX_CRITICAL_LAPS, CautionSaving } from "./pitWindow";
import { consistentWithLive, parseWet, pickWetFile, wetSession } from "./forecast";
import { isOnlineSession } from "./forecastGuard";
import { engineer } from "./state";
import { brakeAvgLimits } from "./brakes";
import { noteMeasure } from "@/lib/liveMeasures";
import { cliffFor, crossoverPays, defaultWearPrior, isWetCompound, wheelWear } from "./tyres";
import { carNumber, radioClass, radioName } from "./text";
import { spotterBeforeGreen } from "@/lib/spotter";
import { gapWith, scopeClass, scopedPosition } from "@/lib/livePosition";
import { CautionPitCaller } from "./cautionPit";
import { warmupCost } from "./advice";
import { FuelEnergyWatch } from "./fuelEnergy";
import { PitEntryLearner, PitEntryReminder, PitLimiterCountdown, parseEntryLines } from "./pitEntry";
import { HazardWatch, type HazardEvent } from "./hazards";
import { LateralSignLearner, trackSide } from "./lateralSign";
import { TrackIncidentWatch } from "./trackIncidents";
import { RetirementWatch } from "./retirements";
import { RiskyDriverWatch, carsNear, raceFirstLap } from "./riskyDrivers";
import { PitBoxCountdown, parseBoxes, pitExitCall } from "./pitBox";
import { mutedPass, RejoinWatch } from "./rejoin";
import { RivalPenaltyWatch, nextRival } from "./rivalEvents";
import { CancelledLapGate, LapCancelWatch, TyresReadyWatch } from "./lapFlags";
import { PositionHold } from "./positionHold";
import { PlaceReasonTracker } from "./placeReason";
import { ContactVerdict } from "./contactVerdict";
import { damageReport } from "./crashReply";
import { matchCombo } from "@/lib/briefing";
import { classNeighbourGaps, takeoverItems, takeoverPhrase } from "./takeoverBrief";
import { mutedCornerBusy, noteMutedCornerFrame, useMutedCorners } from "./mutedCornerStore";
// Alias : la garde nommée des virages muets (le bloc d'import voisin peut aussi l'importer).
import { setExtraSpeechGate as setNamedSpeechGate } from "@/lib/voice";
import { ApproachCaller } from "./approachSide";
import { wheelsOffTrack } from "@/lib/liveEvents";
import { RivalTyreWatch, TyreStockWatch } from "./rivalTyres";
import { SectorDuelCaller } from "./sectorDuel";
import { gridBrief, gridSlot } from "./gridBrief";
import { GarageExitWatch, garageFuelShort } from "./garageFuel";
import { startPlace, StartTyreWatch, wetsFitted } from "./startTyres";
import { sideClockS, sideReader } from "./sideCheck";
import { StopLog } from "./stopReason";
import { HARD_CONTACT, RIVAL_HIT_CONTACT, concerns, parseGameEvents, penaltyCause, penaltyType } from "./gameEvents";
import { FuelRatioCaller, findRatioLine, fmtRatio, lapsShort, loadRatio, pickRatioOption, saveRatio } from "./fuelRatio";
import { fmtLimitPoints, limitsOnPace } from "./penalties";
import { driverRadio } from "./driverRadio";
import { clearDeferredMenu, hasDeferredMenu, planPitCommand, resetPitUndo, restoreDeferredMenu, servePenaltyInMenu, type PitChange } from "./pitVoice";
import { notAtWheel } from "./pitVoice";
import { isPlanKey, preparePlanOffer, type PlanOffer } from "./planOffer";
import {
  answerIntent,
  energyPerLap,
  currentForecast,
  currentPitWindow,
  rankGap,
  watchText,
  whenLaps,
  whenMinutes,
} from "./answers";
import { GameMessageTracker, type GameMsg, type GameWarning } from "./gameMessages";
import { FcyPrepWatch, StartCountdownWatch, TrackGripWatch } from "./raceDirector";
import { DaylightWatch, HeadlightFlashWatch, HeadlightWatch, RubberWatch } from "./daylight";
import { FrozenOrderTracker, pitsClosedNow, type Column, type FoTarget } from "./frozenOrder";
import { EndgameWatcher } from "./endgame";
import { CallCheck, callLine } from "./callCheck";
import { PaceOutlook } from "./paceOutlook";
import { chequeredPhrase, clockJumped, dnfStillDriving, finalPlace, type GridStart, gridStart, RaceSeen, SAVE_RETRY_MS, saveVerdict } from "./debriefRadio";
import { arrivalPhrase, ArrivalPrep, arrivalRearms, arrivalWindow, loadTrackArrival, within } from "./trackRecall";
import { TyreEventWatcher } from "./tyreEvents";
import { StopBriefGate, stopBriefing, stopWorkText } from "./stopBriefing";
import { formatPressure } from "./pressures";
import { cornerNamer } from "./cornerVoice";
import { coachNotes, notesBlock, spokenNotes } from "./coachNotes";
import { REMARK_MAX_MS, REMARK_TASK, RemarkWatch, remarkContext, remarkToSay } from "./aiRemarks";
import { resolveVoiceTarget } from "./ask";
import { diagLine } from "./recentDiag";
import { spokenHistory } from "./recall";
import { askCoachRemark } from "@/lib/ai/coach";
import { coachRecentDiagnostics } from "@/lib/coach/service";
import { fillSlots, slotValues } from "@/lib/ai/voiceSlots";
import { coexistFilter, gameVoicesFilter } from "./coexist";
import { useGameVoicesWatch } from "@/stores/gameVoices";
import { useInsightsStore } from "@/lib/insights/useRaceInsights";
import { useChassisStore } from "@/lib/chassis/useChassisMeasure";
import { TrialAnnouncer } from "./setupTrial";
import { useVoiceChatHold } from "@/lib/voiceChatHold";
import {
  flagFromPhase,
  greenIsNews,
  fmtLapVoice,
  WARMUP_MS,
  QUIET_TTL_MS,
  trace,
  ARRIVAL_TTL_MS,
  ARRIVAL_PREWARM_MAX_MS,
  BLUE_FLAG,
  BLUE_AFTER_PREVIEW_S,
  RACE_SAVE_MAX_AGE_S,
  FASTER_CONTACT_WARN_S,
  FASTER_SCAN_S,
  saveWarmup,
  sustainedAlert,
  SPOT_KEYS,
  SPOT_HOLD_MS,
  PREWARM_KEYS,
  WHEEL_KEYS,
  GAP_MIN_SPEED_KMH,
  VIGIE_PHRASE,
  BRAKE_HOT_C,
  type FlagKind,
} from "./calloutRules";

export { flagFromPhase, fmtLapVoice, greenIsNews, type FlagKind } from "./calloutRules";
export { brakeAvgLimits } from "./brakes";

/** Avertissement du centre de messages du jeu → phrase et priorité. */
function warningCall(w: GameWarning, t: Tr): [string, VoicePriority] | null {
  switch (w) {
    case "oneLapDriveThrough":
    case "oneLapStopGo":
      return [t("live.vPenOneLap"), "critical"];
    case "enterPitsToServe":
      return [t("live.vPenEnterPits"), "critical"];
    case "wrongWay":
      return [t("live.vWrongWay"), "critical"];
    case "blueWarning":
      return [t("live.vBlueWarning"), "critical"];
    case "enterPitsLapAllowance":
      return [t("live.vLapAllowance"), "normal"];
    case "drivingTooSlow":
      return [t("live.vTooSlow"), "normal"];
    case "unsportsmanlike":
      return [t("live.vUnsportsmanlike"), "normal"];
    case "headlights":
      return [t("live.vHeadlights"), "normal"];
    case "crewReady":
      return [t("live.vCrewReady"), "normal"];
  }
  return null;
}

export function useVoiceCallouts(data: LiveData | null, enabled: boolean, lang: string, t: Tr, safetyOnly = false) {
  const prevFlag = useRef<FlagKind>("none");
  const fuelBucket = useRef<number>(99);
  const tyreWarned = useRef(false);
  /** Plaquettes : 0 = rien dit, 1 = alerte 25 % dite, 2 = alerte 10 % dite. */
  const padsLevel = useRef(0);
  // Alertes de dégâts : annoncées une fois, réarmées après un vrai retour à la
  // normale (cf. alertLatch.ts — rafales sur le bas-côté, 2026-10-16).
  const dmgLatch = useRef({
    damage: new AlertLatch(),
    puncture: new AlertLatch(),
    detached: new AlertLatch(),
    aero: new AlertLatch(),
    susp: [0, 1, 2, 3].map(() => new AlertLatch()),
  });
  const tyreSeenFresh = useRef(false);
  const coldWarned = useRef(false);
  const prevPos = useRef<number>(0);
  /** Place gagnée / perdue : annoncée seulement une fois tenue (roue dans roue). */
  const posHold = useRef(new PositionHold());
  /** Pourquoi une place est gagnée : dépassement, stand, abandon, voiture ralentie. */
  const placeReason = useRef(new PlaceReasonTracker());
  /** « Rien de cassé » / « dégâts légers » quelques secondes après un contact. */
  const contactVerdict = useRef(new ContactVerdict());
  /** Périmètre de `prevPos` (classe brute, ou "" = général). */
  const prevScope = useRef<string>("");
  const prevLaps = useRef<number>(-1);
  const prevBest = useRef<number>(0);
  const prevPenalties = useRef<number>(0);
  const overheatWarned = useRef(false);
  const prevDamage = useRef<number>(0);
  const lastDamageAt = useRef(0);
  const rainWet = useRef<boolean | null>(null);
  const announcedFinal = useRef(false);
  const announcedHalf = useRef(false);
  const prevFastest = useRef<number>(0);
  /** Périmètre de `prevFastest` : classe du joueur, ou `null` = toutes classes. */
  const prevFastestScope = useRef<string | null>(null);
  const prevPitState = useRef<number>(0);
  const prevLeader = useRef(false);
  const podiumWarned = useRef(false);
  const gapAheadWarned = useRef(false);
  const underAttackWarned = useRef(false);
  const prevPitstops = useRef(0);
  // Surchauffes : état « seuil tenu » (since = début au-dessus du seuil, last = dernière annonce).
  const tyreHot = useRef({ since: 0, last: 0 });
  const brakeHot = useRef({ since: 0, last: 0 });
  // Freins (débit Ingénieur) : moyenne glissante de la température du frein le
  // plus chaud, pour juger la tendance et non chaque pic de freinage.
  // Usure : état « sous le seuil tenu » (filtre les frames de télémétrie
  // corrompues au lancement → fausse « usure pneus critique »).
  const tyreLow = useRef({ since: 0, last: 0 });
  const crossoverHold = useRef({ since: 0, last: 0 });
  const crossoverSaid = useRef<"toWets" | "toSlicks" | null>(null);
  /** Tour de sortie des stands en cours (qualif : ce n'est pas un tour lancé). */
  const outLap = useRef(true);
  const outLapPrevPits = useRef(false);
  /** Le dernier tour bouclé était un tour de sortie : son chrono n'est pas un « meilleur temps ». */
  const lastLapWasOut = useRef(false);
  const engineTempWarned = useRef(false);
  const rainHeavy = useRef(false);
  const blueWarned = useRef(false);
  const timeBucket = useRef(99999);
  const refuelWarned = useRef(false);
  const prevSector = useRef(-1);
  const prevBestSectors = useRef<[number, number, number]>([0, 0, 0]);
  const prevPurple = useRef(false);
  // Débrief de secteur suspendu pour le tour en cours (out-lap après un arrêt /
  // passage par la voie des stands : secteurs non représentatifs).
  const debriefSkip = useRef(false);
  const warmupStart = useRef(0);
  const prevSessionTime = useRef(0);
  // Callouts non-critiques différés en zone de freinage/virage (§150, T13).
  const deferred = useRef<{ text: string; prio: VoicePriority; ttl?: number; at: number; opts?: SpeakOpts }[]>([]);

  // ── Ingénieur : arbitre, ton, suivis ──────────────────────────────────────
  const arbiter = useRef(new RadioArbiter());
  const tone = useRef(new ToneArbiter());
  const sectors = useRef(new SectorTracker());
  const rivalPits = useRef(new RivalPitWatcher());
  const battery = useRef(new BatteryWatcher());
  const vigie = useRef(new VigieTracker());
  // Veille du 2026-12-02 (réglages désactivés par défaut).
  const cautionPit = useRef(new CautionPitCaller());
  const cautionSaving = useRef(new CautionSaving());
  /** Le tour en cours a vu une neutralisation : sa conso n'est pas celle du vert. */
  const lapNeutralised = useRef(false);
  /** Passé par les stands pendant le tour en cours (la mesure d'énergie l'écarte). */
  const lapPitted = useRef(false);
  const fuelEnergy = useRef(new FuelEnergyWatch());
  const entryLearner = useRef(new PitEntryLearner());
  const entryReminder = useRef(new PitEntryReminder());
  const limiterCount = useRef(new PitLimiterCountdown());
  const entryTrack = useRef("");
  /** Lignes d'entrée des stands mémorisées par circuit (null = pas encore lues). */
  const entryLines = useRef<Record<string, number> | null>(null);
  const hazards = useRef(new HazardWatch());
  /** Sens de `path_lateral` appris en roulant (côté gauche/droite des dangers). */
  const lateralSign = useRef(new LateralSignLearner(typeof localStorage !== "undefined" ? localStorage : null));
  const incidents = useRef(new TrackIncidentWatch());
  const retirements = useRef(new RetirementWatch());
  // Pilote qui touche souvent, tout près : passé lu dans la base locale, une fois par nom.
  const risky = useRef(new RiskyDriverWatch());
  const riskyFetch = useRef({ names: new Set<string>(), at: -1e9, busy: false });
  const fcyPrep = useRef(new FcyPrepWatch());
  const startCount = useRef(new StartCountdownWatch());
  const trackGrip = useRef(new TrackGripWatch());
  /** Bascule jour / nuit, phares éteints la nuit, gomme de la piste (`daylight.ts`). */
  const daylight = useRef(new DaylightWatch());
  const headlightWatch = useRef(new HeadlightWatch());
  const headlightFlash = useRef(new HeadlightFlashWatch());
  const rubber = useRef(new RubberWatch());
  const chequeredSaid = useRef(false);
  const ratioCaller = useRef(new FuelRatioCaller());
  const boxCount = useRef(new PitBoxCountdown());
  /** Emplacements au stand mémorisés par circuit (null = pas encore lus). */
  const boxes = useRef<Record<string, number> | null>(null);
  const boxTrack = useRef("");
  const rejoin = useRef(new RejoinWatch());
  /** Plein vérifié à la sortie du garage (essais, qualif). */
  const garageExit = useRef(new GarageExitWatch());
  const lapCancel = useRef(new LapCancelWatch());
  /** Pénalités des rivaux directs (compteur du jeu par voiture). */
  const rivalPens = useRef(new RivalPenaltyWatch());
  /** Tour annulé : une annonce par sortie, les deux sources confondues. */
  const lapCancelGate = useRef(new CancelledLapGate());
  const tyresReady = useRef(new TyresReadyWatch());
  const approach = useRef(new ApproachCaller());
  const rivalTyres = useRef(new RivalTyreWatch());
  const tyreStock = useRef(new TyreStockWatch());
  const sectorDuel = useRef(new SectorDuelCaller());
  /** Raison de chaque arrêt (débrief). */
  const stopLog = useRef(new StopLog());
  /** Dernière pénalité du joueur lue dans le flux du jeu (type et cause). */
  const streamPen = useRef<{ type: ReturnType<typeof penaltyType>; cause: ReturnType<typeof penaltyCause>; at: number } | null>(null);
  const limitsPaceSaid = useRef(false);
  /** « Tour annulé » vu par `extended.lap_invalidated` : même délai de grâce que `mCountLapFlag`. */
  const lapInvalid = useRef(new LapCancelWatch());
  /** Annonces issues d'une action asynchrone (écriture au menu), dites à la trame suivante. */
  const lateSays = useRef<{ key: string; text: string; prio: VoicePriority; score: number; ttlMs?: number; fill?: (d: LiveData) => string }[]>([]);
  /** Correction du ratio proposée : l'ordre s'ouvre quand la question est entendue. */
  const ratioOffer = useRef<{ changes: PitChange[]; lap: number } | null>(null);
  /** Pneus du départ (pluie ou slicks) : conseil, puis menu proposé comme pour le ratio. */
  const startTyres = useRef(new StartTyreWatch());
  const startTyreOffer = useRef<{ changes: PitChange[]; lap: number } | null>(null);
  /** Consigne « s'il pleut… » dont la condition est arrivée : ordre proposé, ou simple rappel. */
  const planOffer = useRef<(PlanOffer & { lap: number }) | null>(null);
  /** Un ordre du pilote attend son « oui » (ou sa relecture attend la fin du freinage). */
  const pilotOrdering = () => engineer.pitOrders.waiting || heldOrder() != null;
  /** Remarques spontanées du coach IA (réglage, coupé par défaut). */
  const remarks = useRef(new RemarkWatch());
  // Verdict d'un essai de réglage, dit une fois par essai (`setupTrial.ts`).
  const trialSay = useRef(new TrialAnnouncer());
  const lastAnnouncedPb = useRef(0);
  const lapsSinceLapCallout = useRef(99);
  const formationSaid = useRef(false);
  // Horloge de session vue en marche depuis le (re)démarrage : LMU FIGE le buffer
  // Scoring en quittant une session ; au lancement de l'app (annonces sur toutes les
  // pages), ces données figées ressemblent à une course en cours pendant ~2 s, le
  // temps que la détection de pause les reconnaisse. Rien n'est annoncé avant.
  const clockRunning = useRef(false);
  const postureSaid = useRef(false);
  const forecastSaid = useRef({ first: false, soon: false, end: false });
  // Analyses de séance déjà dites (ids croissants du store ; relais de la falaise ; duel).
  const insightsSaid = useRef({ spin: -1, stop: -1, cliffStint: 0, duelKey: "", duelLap: -99 });
  const forecastTrack = useRef("");
  const variants = useRef(new VariantPicker());
  // Virages muets choisis par le pilote : la parole non critique attend la sortie du
  // virage (sans périmer) ; la sécurité et le spotter passent.
  useEffect(() => {
    setNamedSpeechGate("mutedCorner", () => mutedCornerBusy(), true);
    return () => setNamedSpeechGate("mutedCorner", null);
  }, []);
  const names = useRef(new NameDoser());

  // Prévision `.wet` : rechargée au changement de circuit (lecture disque).
  const track = data?.session?.track ?? "";
  const lmuPath = useAppStore((s) => s.lmuPath);
  // Débit « complet » : chaque annonce historique garde sa fréquence d'avant.
  const full = useAppStore((s) => s.radioMode) === "full";
  // Multiclasse : positions/écarts annoncés dans la classe (réglage, défaut oui).
  const classPositions = useAppStore((s) => s.classPositions);
  // Réglages de diffusion (chacun garde l'ancien comportement accessible).
  const quietZones = useAppStore((s) => s.radioQuietZones);
  const phases = useAppStore((s) => s.radioPhases);
  const askPrefs = useAppStore((s) => s.radioAskPrefs);
  const budgets = useAppStore((s) => s.radioBudgets);
  const replay = useAppStore((s) => s.radioReplay);
  const tenth = useAppStore((s) => s.voiceLapPrecision) === "tenth";
  // Nom tel que la voix le dit : prononciation, sinon prénom, sinon nom de joueur.
  const driverName = useAppStore((s) => spokenDriverName(s.radioDriverName, s.radioDriverPhonetic, s.playerName));
  const proximity = useAppStore((s) => s.proximitySpotter);
  const coexistMode = useAppStore((s) => s.coexistMode);
  // Cohabitation avec les voix du jeu, automatique : ce qui est activé dans LMU
  // (profil relu) décide. Directeur actif : il garde ses annonces ; spotter du jeu
  // actif : il remplace celui de l'app. Coupés dans LMU : l'app parle à leur place.
  const gameVoices = useGameVoicesWatch(enabled, lmuPath);
  const leaveToDirector = !!gameVoices?.director;
  const directorFull = !!gameVoices?.directorFull;
  const leaveToSpotter = !!gameVoices?.spotter;
  // « Auto » : familles d'annonces du profil de la séance (course courte, endurance, en ligne).
  const storedExtras = useAppStore((s) => s.radioExtras);
  const radioPreset = useAppStore((s) => s.radioPreset);
  const raceKind = raceKindOf(data?.session);
  const extras = useMemo(
    () => effectiveExtras(radioPreset, storedExtras, data?.session),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seul le profil de la séance compte
    [radioPreset, storedExtras, raceKind],
  );
  const pressureUnit = useAppStore((s) => s.pressureUnit);
  const pressureWindows = useAppStore((s) => s.pressureWindows);
  const spot = useRef(new ProximitySpotter());
  const gameMsgs = useRef(new GameMessageTracker());
  const frozen = useRef(new FrozenOrderTracker());
  const endgame = useRef(new EndgameWatcher());
  /** Prévisions « il ressortira derrière / devant toi », vérifiées pour le bilan. */
  const callCheck = useRef(new CallCheck());
  const tyreEv = useRef(new TyreEventWatcher());
  const stopBrief = useRef(new StopBriefGate());
  const lastTrack = useRef("");
  /** Type de séance de la trame précédente (-1 : rien vu). */
  const prevSessionKind = useRef(-1);
  // Bilan au damier, rappel du circuit, tendance de rythme (réglages, défaut oui).
  const debriefRadio = useAppStore((s) => s.debriefRadio);
  const trackRecallRadio = useAppStore((s) => s.trackRecallRadio);
  const paceOutlookRadio = useAppStore((s) => s.paceOutlookRadio);
  const pace = useRef(new PaceOutlook());
  /** Place en classe vue sur la grille (tour 0), null si le départ n'a pas été vu. */
  const startGrid = useRef<GridStart | null>(null);
  const debriefSaid = useRef(false);
  /** La course a été vue rouler (tour ≥ 1 sans arrivée) : condition du bilan au damier. */
  const raceSeen = useRef(new RaceSeen());
  /** Abandon vu par le jeu (`finish_status` 2) : sauvegarde de course ou vrai abandon ?
   *  `pending` le temps de lire `UserData/Saves`, `save` = on se tait. */
  /** Profils de vitesse par classe appris en roulant (préavis de trafic prédit). */
  const trafficPredictor = useRef(new TrafficPredictor());
  /** Paliers de chrono de la communauté pour `circuit|classe` (null = pas de repère fiable). */
  const tierKey = useRef("");
  const paceTiers = useRef<PaceTier[] | null>(null);
  const tierTargetSaid = useRef(false);
  /** Dernier échec de chargement des paliers : nouvel essai espacé, pas à chaque trame. */
  const tierRetry = useRef<TierRetry | null>(null);
  /** Meilleur tour vu par `circuit|classe`, toutes séances : un repère passé n'est pas redit. */
  const tierBests = useRef(new Map<string, number>());
  const saveCheck = useRef<"none" | "pending" | "retry" | "save" | "dnf">("none");
  const saveRetryAt = useRef(0);
  /** Début du statut « abandon » (ms) et voiture vue rouler depuis : course rechargée. */
  const dnfSince = useRef(0);
  const dnfRolled = useRef(false);
  /** Dernier tour où la tendance de rythme a été évaluée. */
  const paceLap = useRef(-1);
  /** Tracé + classe déjà rappelés (une réplique par combo et par lancement). */
  const recallPrep = useRef(new ArrivalPrep());
  /** Dernière séance vue, pour réarmer l'accueil à une nouvelle épreuve (`arrivalRearms`). */
  const recallSession = useRef<number | null>(null);
  /** Moment où l'accueil a été prêt (ms) : le journal mesure ce qu'il attend ensuite. */
  const recallReadyAt = useRef(0);
  /** Réplique d'arrivée prête (chargée en arrière-plan), dite à la trame suivante. */
  const recallText = useRef<string | null>(null);
  /** Notes du pilote pour ce circuit, à dire une fois après l'accueil (`coachNotes.ts`). */
  const recallNotes = useRef<string | null>(null);
  /**
   * Premier envoi de l'accueil à la file radio (ms, `performance.now`) : il est
   * reproposé à chaque trame tant qu'aucune règle ne le laisse partir, au plus
   * `ARRIVAL_TTL_MS` (avant, une seule trame écartée le perdait sans trace).
   */
  const recallSentAt = useRef<number | null>(null);
  /** Dernière raison notée au journal (une ligne par changement, pas par trame). */
  const recallHeldWhy = useRef("");
  /** Dernier journal de rejets critiques (ms) : une ligne par 10 s au plus. */
  const lastRejectLog = useRef(0);

  // Voix prête avant la première annonce : moteur Piper démarré, alertes fixes
  // (et phrases du spotter) synthétisées d'avance.
  useEffect(() => {
    if (!enabled) return;
    warmupVoice(lang);
    const keys = proximity ? [...PREWARM_KEYS, ...Object.values(SPOT_KEYS)] : PREWARM_KEYS;
    // Chaque variante « A | B » : l'alerte dira l'une ou l'autre.
    // Crevaison / roue arrachée nommées : leurs 4 roues aussi.
    const wheels = ["live.vPunctureWheel", "live.vWheelDetachedWheel"].flatMap((k) =>
      WHEEL_KEYS.flatMap((w) => splitVariants(t(k, { wheel: t(`live.wheelVoice.${w}`) }))),
    );
    void prewarmSpeech([...keys.flatMap((k) => splitVariants(t(k))), ...wheels], lang);
  }, [enabled, proximity, lang, t]);

  // Jeu relié : Piper redémarré d'avance s'il avait rendu sa mémoire au repos (D-134).
  const gameOn = !!data?.connected;
  useEffect(() => {
    if (enabled && gameOn) warmupVoice(lang);
  }, [enabled, gameOn, lang]);

  // Coûts de chauffe et préférences radio mémorisés : chargés une fois ; les
  // préférences changées à la voix sont réécrites aussitôt.
  useEffect(() => {
    if (!enabled) return;
    void config
      .get("tyre_warmup_map")
      .then((raw) => {
        engineer.warmupPrior = JSON.parse(raw || "{}") as Record<string, number>;
      })
      .catch(() => {});
    void config
      .get("radio_lap_prefs")
      .then((raw) => {
        engineer.lapPrefs = parseLapPrefs(raw);
        radioSettingsBus.bump();
      })
      .catch(() => {});
    engineer.onPrefsChanged = () => void config.set("radio_lap_prefs", JSON.stringify(engineer.lapPrefs)).catch(() => {});
    return () => {
      engineer.onPrefsChanged = null;
    };
  }, [enabled]);

  // « J'ai quelqu'un à gauche ? » : côtés lus à chaque trame, quel que soit le réglage du
  // spotter ou « tais-toi » (question de sécurité, `sideCheck.ts`). Sans trame, la lecture
  // vieillit et la réponse devient « je n'ai pas le côté ».
  useEffect(() => {
    if (!data) return;
    // 90 dernières secondes en mémoire : gardées si le pilote juge une annonce fausse.
    if (!data.paused) excerptBuffer.push(data, Date.now());
    const me = data.standings.find((s) => s.is_player);
    // Essais / qualif privés : les voisines sont des fantômes d'une autre séance.
    const ghosts = !!data.session && privateSession(data.rest, data.session.session);
    const classById = new Map(data.standings.map((s) => [s.id, s.vehicle_class]));
    sideReader.observe(sideClockS(), ghosts ? [] : (data.nearby ?? []), !!data.spotter_calibrated, playerOnTrack(data), (c) =>
      pairLength(me?.vehicle_class, c.id != null ? classById.get(c.id) : me?.vehicle_class),
    );
  }, [data]);

  // Spotter de proximité : à chaque trame, hors arbitre (sa priorité passe avant
  // tout et tient le canal quelques secondes).
  useEffect(() => {
    // Cohabitation : un autre ingénieur radio, ou le spotter du jeu, fait déjà le spotter.
    // Mode « Complet » : la cohabitation ne coupe pas le spotter (comportement historique).
    if (
      !enabled ||
      safetyOnly ||
      !proximity ||
      (!full && (leaveToSpotter || (coexistMode && engineer.otherEngineer)))
    ) {
      spot.current.reset();
      return;
    }
    const tel = data?.telemetry;
    if (
      !data ||
      !tel ||
      // Pause, garage, voie des stands : les voitures garées passaient pour des voisines
      // et « voiture à droite » coupait le décompte du box.
      !playerOnTrack(data) ||
      // Gros dégâts : la voiture ne se bat plus, le spotter se tait.
      engineer.cripple.active ||
      // Essais / qualif privés : les voitures voisines sont des fantômes (autre séance).
      (data.session && privateSession(data.rest, data.session.session)) ||
      // Réglé à la voix : coupé, ou seulement au départ (jusqu'à la fin du 1er tour).
      engineer.spotterMode === "off" ||
      (engineer.spotterMode === "start" && (data.player?.total_laps ?? 0) >= 1) ||
      // Type « Trafic et spotter » coupé dans le menu des annonces (ou à la voix).
      // « Annonce seulement les voitures à côté » le rouvre : le pilote vient de le demander.
      (engineer.spotterMode !== "sides" && engineer.policy.mutedTopicList((data.session?.session ?? 0) >= 10).includes("traffic")) ||
      // Course avant le drapeau vert (grille, tour de formation, décompte) : voitures
      // côte à côte en file, rien à signaler ; le spotter reprend au vert.
      spotterBeforeGreen(data.session)
    ) {
      // Oublie les voitures vues : sinon « toujours là » puis « libre » à la reprise.
      spot.current.reset();
      return;
    }
    const nowS = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    // Longueur de chevauchement d'après les classes (le jeu ne donne pas les dimensions).
    const classById = new Map(data.standings.map((s) => [s.id, s.vehicle_class]));
    const mine = data.standings.find((s) => s.is_player)?.vehicle_class;
    const call = spot.current.update(data.nearby ?? [], tel.speed_kmh / 3.6, !!data.spotter_calibrated, nowS, (c) =>
      pairLength(mine, c.id != null ? classById.get(c.id) : mine),
    );
    if (!call || skipCallAtStart(call, data.session?.session, data.player?.total_laps ?? 0)) return;
    const ttl = call === "left" || call === "right" || call === "three" ? 1200 : 3000;
    // « Gauche / droite / trois de front » coupent tout ; « toujours là » et « libre » ne
    // coupent jamais une alerte critique (« box box », jaune), seulement le reste.
    const urgent = call === "left" || call === "right" || call === "three";
    rawSpeak(t(SPOT_KEYS[call]), lang, urgent ? "spotter" : "critical", ttl, {
      holdChannelMs: SPOT_HOLD_MS,
      replaceTag: "spotter",
      pan: spotPan(call, useAppStore.getState().spotterStereo),
    });
  }, [data, enabled, safetyOnly, proximity, coexistMode, leaveToSpotter, full, lang, t]);

  // Garde « pilote occupé » de la file vocale : revérifiée juste avant chaque
  // prise de parole non critique (ingénieur ET coach : fenêtres coordonnées).
  // Elle suit l'interrupteur vocal, pas `enabled` : le coach par virage parle dès
  // qu'il est actif, même hors page Live, et nourrit lui-même `engineer.driver`.
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  useEffect(() => {
    if (!voiceOn || !quietZones) {
      setSpeechGate(null);
      return;
    }
    const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    setSpeechGate((text) => driverBusy(engineer.driver, clock(), text));
    return () => setSpeechGate(null);
  }, [voiceOn, quietZones]);
  // Amis qui parlent sur Discord / TeamSpeak / Mumble : la radio non critique attend.
  const waitVoiceChat = useAppStore((s) => s.waitForVoiceChat);
  useVoiceChatHold(voiceOn && waitVoiceChat);
  useEffect(() => {
    if (!enabled || !track || !lmuPath || forecastTrack.current === track) return;
    forecastTrack.current = track;
    let cancelled = false;
    liveApi
      .weatherFiles(lmuPath)
      .then((files) => {
        if (cancelled) return;
        const f = pickWetFile(files, track);
        const parsed = f ? parseWet(f.content) : null;
        engineer.forecast = f && parsed ? { data: parsed, file: `${f.folder}/${f.file_name}` } : null;
        engineer.forecastValid = false;
      })
      .catch(() => {
        engineer.forecast = null;
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, track, lmuPath]);

  useEffect(() => {
    if (!enabled) {
      cancelSpeech();
      return;
    }
    // Ambiance du stand (D-113) : des voitures en fond seulement s'il en roule.
    if (data) trackMood.push(data, Date.now());
    // Accueil au circuit : préparé dès que le tracé et la voiture sont connus, même jeu en
    // pause ou horloge arrêtée, audio compris. Il partira sans délai quand la séance tourne.
    if (data?.connected && data.session?.track) {
      const { track, session: sessionNum } = data.session;
      const mine = data.standings.find((s) => s.is_player);
      const myClass = mine?.vehicle_class ?? "";
      const myCar = mine?.vehicle_name ?? "";
      const key = `${track}|${radioClass(myClass)}|${myCar}`;
      const ticket = myClass ? recallPrep.current.start(key) : null;
      if (ticket != null) {
        recallText.current = null;
        recallNotes.current = null;
        // Course comprise : une course seule (sans essais avant) n'avait jamais d'accueil.
        // Dans un week-end, la clé (même combo) le garde à la première séance.
        const speak = trackRecallRadio;
        const startedAt = performance.now();
        void loadTrackArrival(track, myClass, myCar, speak)
          .then(async (a) => {
            if (!speak || !recallPrep.current.isLast(ticket)) return;
            const text = arrivalPhrase(a, t, (s) => fmtLapVoice(s, t), (k, x) => variants.current.pick(k, x));
            const dataAt = performance.now();
            // Voix en ligne ou paquet : seuls ses morceaux sont chargés (disque), pas de Piper.
            if (text) {
              const warm = prewarmSpeech([text], lang, "arrival", { piperOnlyIfSpoken: true });
              await within(warm.catch(() => {}), ARRIVAL_PREWARM_MAX_MS, undefined);
            }
            if (!recallPrep.current.isLast(ticket)) return;
            recallText.current = text;
            const kept = coachNotes.here(track, myClass);
            recallNotes.current = kept.length ? variants.current.pick("live.spNotesHere", t("live.spNotesHere", { notes: spokenNotes(kept) })) : null;
            recallReadyAt.current = performance.now();
            trace(
              "info",
              `accueil préparé : séance ${sessionNum}, données ${Math.round(dataAt - startedAt)} ms, audio ${Math.round(recallReadyAt.current - dataAt)} ms`,
            );
          })
          .catch((e) => trace("warn", `accueil non préparé : ${String(e)}`));
      }
    }
    if (!data || !data.connected || data.paused || !data.session) return;
    const { telemetry: tel, player, session: sc, weather } = data;
    const playerStanding = data.standings.find((s) => s.is_player) ?? null;
    const isRace = sc.session >= 10;
    // Record personnel du circuit et de la classe (base locale), pour « c'est quoi mon record ici ? ».
    if (sc.track && playerStanding?.vehicle_class) {
      const recKey = `${sc.track}|${playerStanding.vehicle_class}`;
      if (engineer.record.key !== recKey) {
        engineer.record = { key: recKey, best: null, loaded: false };
        const { track } = sc;
        const cls = playerStanding.vehicle_class;
        void community
          .myCombos()
          .then((mine) => {
            if (engineer.record.key !== recKey) return;
            const c = matchCombo(mine, track, cls);
            // Une ligne par modèle de voiture : le record est le meilleur de la classe.
            const bests = c ? mine.filter((m) => m.track === c.track && m.track_course === c.track_course && m.car_class === c.car_class && m.best > 0).map((m) => m.best) : [];
            engineer.record = { key: recKey, best: bests.length ? Math.min(...bests) : null, loaded: true };
          })
          .catch(() => {});
      }
    }
    // Essais / qualif privés : les autres voitures roulent dans leur propre séance. Le jeu
    // publie leurs positions, mais aucune n'est sur la piste du joueur : pas de trafic.
    const ghosts = privateSession(data.rest, sc.session);

    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const nowS = now / 1000;
    const lapNow = player?.total_laps ?? 0;

    // ── Candidats de la trame (arbitrés en fin d'effet) ──────────────────────
    const cands: Candidate[] = [];
    // Variante tirée dès le dépôt (chaque fragment d'une phrase fusionnée a la
    // sienne) ; le gabarit complet reste pour l'anti-redite.
    const say = (key: string, text: string, prio: VoicePriority, opts: Partial<Candidate> = {}) => {
      if (!text || !clockRunning.current) return;
      const picked = variants.current.pick(key, text);
      cands.push({ key, text: picked, prio, ...opts, canon: picked !== text ? text : undefined });
    };
    // Annonces différées (résultat d'une écriture au menu des stands).
    // Le pilote a donné un ordre entre-temps : la proposition du ratio s'efface devant lui.
    if (ratioOffer.current && pilotOrdering()) {
      ratioOffer.current = null;
      lateSays.current = lateSays.current.filter((d) => d.key !== "ratio:ask");
    }
    if (startTyreOffer.current && pilotOrdering()) {
      startTyreOffer.current = null;
      lateSays.current = lateSays.current.filter((d) => d.key !== "tyres:startAsk");
    }
    if (planOffer.current && pilotOrdering()) {
      planOffer.current = null;
      lateSays.current = lateSays.current.filter((d) => !isPlanKey(d.key));
    }
    if (lateSays.current.length) {
      for (const d of lateSays.current.splice(0)) say(d.key, d.fill ? d.fill(data) : d.text, d.prio, { score: d.score, ...(d.ttlMs ? { ttlMs: d.ttlMs } : {}) });
    }

    // ── (Re)démarrage de session + warm-up ───────────────────────────────────
    // Au tout début d'une course (grille / formation), la télémétrie n'est pas
    // stabilisée → de fausses alertes de seuil (usure, surchauffe, dégâts…).
    // 1) On détecte un (re)démarrage : 1er passage, chute du nombre de tours,
    //    ou chute du temps de session (mCurrentET repart à ~0).
    // 2) On réinitialise TOUT l'état des alertes (les refs ne doivent pas fuir
    //    d'une course à l'autre) et on relance une temporisation `WARMUP_MS`
    //    pendant laquelle les alertes de seuil sont suspendues.
    const sessionReset =
      prevLaps.current < 0 ||
      (player != null && player.total_laps < prevLaps.current) ||
      sc.session_time + 1 < prevSessionTime.current ||
      // Autre séance ou autre circuit (course finie → endurance rejointe en cours) :
      // pénalités, arrêts, fenêtre et drapeaux de l'ancienne ne doivent pas fuir.
      (prevSessionKind.current >= 0 && sc.session !== prevSessionKind.current) ||
      (lastTrack.current !== "" && sc.track !== lastTrack.current);
    if (sessionReset) {
      warmupStart.current = now;
      tyreSeenFresh.current = false;
      tyreWarned.current = false;
      coldWarned.current = false;
      {
        const l = dmgLatch.current;
        [l.damage, l.puncture, l.detached, l.aero, ...l.susp].forEach((x) => x.rearm());
      }
      tyreHot.current = { since: 0, last: 0 };
      brakeHot.current = { since: 0, last: 0 };
      tyreLow.current = { since: 0, last: 0 };
      engineTempWarned.current = false;
      overheatWarned.current = false;
      rainHeavy.current = false;
      rainWet.current = null;
      fuelBucket.current = 99;
      prevDamage.current = 0;
      lastDamageAt.current = 0;
      refuelWarned.current = false;
      gapAheadWarned.current = false;
      underAttackWarned.current = false;
      arbiter.current.reset();
      tone.current.reset();
      sectors.current.reset();
      rivalPits.current.reset();
      crossoverSaid.current = null;
      outLap.current = true;
      battery.current.reset();
      vigie.current.reset();
      cautionPit.current.reset();
      cautionSaving.current.reset();
      lapNeutralised.current = false;
      lapPitted.current = false;
      fuelEnergy.current.reset();
      entryReminder.current.reset();
      hazards.current.reset();
      incidents.current.reset();
      retirements.current.reset();
      placeReason.current.reset();
      contactVerdict.current.reset();
      risky.current.reset();
      fcyPrep.current.reset();
      startCount.current.reset();
      trackGrip.current.reset();
      daylight.current.reset();
      headlightWatch.current.reset();
      headlightFlash.current.reset();
      rubber.current.reset();
      chequeredSaid.current = false;
      ratioCaller.current.reset();
      boxCount.current.reset();
      rejoin.current.reset();
      garageExit.current.reset();
      lapCancel.current.reset();
      lapInvalid.current.reset();
      lapCancelGate.current.reset();
      rivalPens.current.reset();
      tyresReady.current.reset();
      approach.current.reset();
      rivalTyres.current.reset();
      tyreStock.current.reset();
      sectorDuel.current.reset();
      stopLog.current.reset();
      streamPen.current = null;
      clearDeferredMenu();
      limitsPaceSaid.current = false;
      lateSays.current = [];
      ratioOffer.current = null;
      startTyres.current.reset();
      startTyreOffer.current = null;
      planOffer.current = null;
      remarks.current.reset();
      trialSay.current.reset();
      engineer.resetSession();
      engineer.restoreHabits(sessionKind(sc.session), player?.total_laps ?? 0);
      callCheck.current.reset();
      resetPitUndo();
      driverRadio.reset();
      lastAnnouncedPb.current = 0;
      lapsSinceLapCallout.current = 99;
      formationSaid.current = false;
      postureSaid.current = false;
      forecastSaid.current = { first: false, soon: false, end: false };
      {
        // Ce qui est déjà au store appartient à la séance précédente : rien n'est redit.
        const ins = useInsightsStore.getState();
        insightsSaid.current = { spin: ins.spins.at(-1)?.id ?? 0, stop: ins.stop?.id ?? 0, cliffStint: ins.stint, duelKey: "", duelLap: -99 };
      }
      variants.current.reset();
      names.current.reset();
      gameMsgs.current.reset();
      frozen.current.reset();
      endgame.current.reset();
      tyreEv.current.reset();
      stopBrief.current.reset();
      pace.current.reset();
      paceLap.current = -1;
      startGrid.current = null;
      raceSeen.current.restart(now);
      lastLapWasOut.current = false;
      debriefSaid.current = false;
      saveCheck.current = "none";
      tierTargetSaid.current = false;
    }
    if (sc.track !== lastTrack.current) trafficPredictor.current.reset();
    if (sc.track !== lastTrack.current) {
      lastTrack.current = sc.track;
      engineer.pitTraffic.resetTrack();
    }
    // Sauvegarde rechargée plus loin dans la course : l'horloge saute en avant, sans
    // redémarrage ; le « abandon » qui suit n'en est pas un.
    if (!sessionReset && clockJumped(prevSessionTime.current, sc.session_time)) {
      raceSeen.current.restart(now);
      debriefSaid.current = false;
      saveCheck.current = "none";
    }
    if (sessionReset) clockRunning.current = false;
    else if (sc.session_time > prevSessionTime.current + 1e-3) clockRunning.current = true;
    prevSessionTime.current = sc.session_time;
    prevSessionKind.current = sc.session;
    // Télémétrie stabilisée ? (seuils suspendus pendant le warm-up)
    const warmedUp = now - warmupStart.current > WARMUP_MS;

    // Repères officiels des virages (coach : « virage 1, La Source »).
    // Virages muets : position de la voiture pour la garde vocale.
    if (tel) {
      useMutedCorners.getState().seeTrack(sc.track);
      noteMutedCornerFrame(sc.track, tel.lap_dist_est || tel.lap_dist, sc.track_length, tel.speed_kmh / 3.6);
    }
    cornerNamer.update(sc.track, data.track_points, data.track_dists, sc.track_length, extras.cornerNames);

    // ── Concentration : freinages appris + état de pilotage pour la file vocale ─
    if (tel) engineer.noteDriving(tel, sc.track, sc.track_length, lapNow, now);
    let nearestGap = Infinity;

    // Stratégie commune (carburant, énergie virtuelle, tours restants).
    const strat = player ? computeStrategy(sc, player, tel, lapsBehindLeader(data), data.standings) : null;
    const pw = player ? currentPitWindow(data).info : null;
    const effRange = pw?.rangeLaps ?? null;

    // ── Drapeaux — au changement ─────────────────────────────────────────────
    const flag = data.flags
      ? flagFromPhase(data.flags.game_phase, data.flags.yellow_flag_state)
      : "none";
    if (flag !== prevFlag.current) {
      // Vert = simple info (normal) ; jaune / FCY / rouge = sécurité (critique).
      const phrase: Partial<Record<FlagKind, { text: string; prio: VoicePriority }>> = {
        green: { text: t("live.vFlagGreen"), prio: "normal" },
        yellow: { text: t("live.vFlagYellow"), prio: "critical" },
        fcy: { text: t("live.vFlagFcy"), prio: "critical" },
        stopped: { text: t("live.vFlagStopped"), prio: "critical" },
      };
      // Neutralisation en attente pendant le vert : le préavis (plus bas) la dit mieux.
      const fcyPending = flag === "yellow" && data.flags?.game_phase === 5 && data.flags?.yellow_flag_state === 1;
      const p = fcyPending && extras.safetyCar ? undefined : phrase[flag];
      if (p && (flag !== "green" || greenIsNews(prevFlag.current, isRace, sessionReset))) {
        say(`flag:${flag}`, p.text, p.prio, { score: 90, repeatS: NEWS_REPEAT_S });
      }
      prevFlag.current = flag;
    }

    // ── Directeur de course : préavis FCY, décompte avant la formation ───────
    if (data.flags && extras.safetyCar) {
      const ev = fcyPrep.current.update(nowS, data.flags.game_phase, data.flags.yellow_flag_state);
      if (ev === "prep") say("flag:fcyPrep", t("live.vFcyPrep"), "critical");
      else if (ev === "count") say("flag:fcyCount", t("live.vFcyCount"), "critical", { ttlMs: 3000 });
    }
    if (isRace) {
      const ev = startCount.current.update(sc.game_phase, restFresh(data.rest?.session)?.time_remaining_in_phase);
      if (ev) say("race:start", t(ev === "start30" ? "live.vStart30" : "live.vStart10"), "normal", { score: 80, ttlMs: 5000 });
    }

    // ── Carburant — autonomie descendant à 3, 2 puis 1 tour ──────────────────
    // Seulement quand on ne sait pas si l'autonomie suffit : si un arrêt est
    // requis, la fenêtre d'arrêt (plus bas) prend le relais ; si elle suffit pour
    // finir, « 2 tours d'essence » à 2 tours de l'arrivée n'est que du bruit.
    const laps =
      tel && tel.fuel_laps_remaining > 0 ? Math.floor(tel.fuel_laps_remaining) : 99;
    // Vraie distance, comme la fenêtre d'arrêt : la marge de fin ne fait pas alerter (D-103).
    const toCover = stopLapsToCover(strat);
    const enoughToFinish = toCover != null && !!tel && tel.fuel_laps_remaining >= toCover;
    const windowHandles = isRace && !!pw?.required;
    if (warmedUp && laps >= 1 && laps <= 3 && laps < fuelBucket.current && (full || (!enoughToFinish && !windowHandles))) {
      say("fuel:laps", t("live.vFuelLaps", { n: laps }), "critical");
    }
    fuelBucket.current = laps;

    // ── Pneus froids — au départ / sortie de stands (gomme neuve froide) ─────
    // Températures plausibles seulement (exclut les valeurs non initialisées).
    const temps = tel
      ? tel.wheels.map((w) => w.temp).filter((x) => x > 0 && x < 250)
      : [];
    // Aux stands l'annonce serait refusée mais notée comme dite : jugée une fois ressorti.
    const boxed = data.standings.find((s) => s.is_player)?.in_pits ?? false;
    if (boxed) coldWarned.current = false;
    else if (temps.length === 4) {
      const minTemp = Math.min(...temps);
      if (minTemp < 50 && !coldWarned.current) {
        say("tyres:cold", t("live.vColdTyres"), "normal", { score: 40 });
        coldWarned.current = true;
      } else if (minTemp >= 65) {
        coldWarned.current = false; // réarme pour le prochain relais
      }
    }

    // ── Usure pneus — alerte sous la falaise de la gomme (`cliffFor` : 20 %, 18 % en dur,
    // 22 % en tendre), le seuil du plan « change tes pneus » (audit M-7), mais SEULEMENT après
    // avoir vu des pneus neufs (≥ 50 %, évite la fausse alerte au démarrage).
    // Réarmement UNIQUEMENT quand les pneus redeviennent frais (≥ 50 % = passage
    // aux stands) — pas à 30 % : un pneu en fin de relais oscille dans la zone
    // 20-30 % (bruit télémétrie) et faisait répéter l'alerte en boucle.
    const minWear = tel ? Math.min(...tel.wheels.map((w) => w.wear)) : 100;
    if (minWear >= 50) {
      tyreSeenFresh.current = true;
      tyreWarned.current = false; // pneus (re)frais → on pourra ré-alerter au prochain relais
    }
    // Debounce : l'usure doit rester sous la falaise pendant ≥ 4 s avant l'annonce.
    const wearLow =
      warmedUp && tyreSeenFresh.current && minWear > 0 && minWear < cliffFor(tel?.front_compound);
    if (sustainedAlert(tyreLow.current, wearLow, now, 4000, 0) && !tyreWarned.current) {
      say("tyres:wear", t("live.vTyreWear"), "normal", { score: 55, retryS: 20 });
      tyreWarned.current = true;
    }

    // ── Plaquettes (donnée du jeu, absente de la mémoire partagée) — alerte à
    // 25 % puis 10 % de la plus usée ; réarmée quand elles sont changées.
    const pads = brakePads(data.rest);
    if (pads) {
      const minPad = Math.min(...pads);
      if (minPad >= 0.6) padsLevel.current = 0;
      const level = minPad < 0.1 ? 2 : minPad < 0.25 ? 1 : 0;
      if (warmedUp && level > padsLevel.current) {
        say(`brakes:pads${level}`, t("live.vBrakePads", { pct: Math.round(minPad * 100) }), "normal", {
          score: level === 2 ? 65 : 50,
          retryS: 30,
        });
        padsLevel.current = level;
      }
    }

    // ── Dégâts détaillés (donnée du jeu) : quelle suspension, aéro ────────────
    // Donnée inconnue (REST muet un instant) : ne réarme rien.
    const susp = damagedSuspensionsOrNull(data.rest);
    const newSusp = [0, 1, 2, 3].filter((i) =>
      dmgLatch.current.susp[i].update(susp == null ? null : susp.includes(i), now),
    );
    if (newSusp.length) contactVerdict.current.noteAlert();
    if (warmedUp && newSusp.length) {
      const wheels = newSusp.map((i) => t(`live.wheelVoice.${WHEELS[i].toLowerCase()}`)).join(", ");
      say("mech:suspension", t("live.vSuspensionDamage", { wheels }), "normal", { score: 60, retryS: 20 });
    }
    const aero = aeroDamage(data.rest);
    // Hystérésis : annonce ≥ 0,1, réarmement < 0,02, entre les deux inchangé.
    const aeroActive = aero == null ? null : aero >= 0.1 ? true : aero < 0.02 ? false : null;
    if (dmgLatch.current.aero.update(aeroActive, now) && warmedUp && aero != null) {
      contactVerdict.current.noteAlert();
      say("mech:aero", t(aero >= AERO_CLEAR ? "live.vAeroHeavy" : "live.vAeroLight"), "normal", { score: 50, retryS: 20 });
    }

    const inPits = playerStanding?.in_pits ?? false;
    // Raison de l'arrêt (débrief) : état noté à l'entrée, raison tranchée à la sortie.
    if (isRace && player && tel && inPits !== outLapPrevPits.current) {
      const onWetsNow = isWetCompound(tel.front_compound) || isWetCompound(tel.rear_compound);
      if (inPits) {
        const perE = energyPerLap(data);
        const ve = data.extended?.virtual_energy ?? 0;
        stopLog.current.enter({
          lap: player.total_laps,
          penaltyPending: player.num_penalties > 0,
          damage: tel.damage_total,
          onWets: onWetsNow,
          fuelLaps: tel.fuel_laps_remaining > 0 ? tel.fuel_laps_remaining : null,
          energyLaps: ve > 0 && perE ? ve / perE : null,
          minWear: tel.wheels.length ? Math.min(...tel.wheels.map((w) => w.wear)) : null,
        });
      } else stopLog.current.exit({ onWets: onWetsNow, damage: tel.damage_total });
    }
    // Tour de sortie : de la sortie des stands jusqu'à la ligne suivante.
    if (inPits) lapPitted.current = true;
    if (outLapPrevPits.current && !inPits) outLap.current = true;
    outLapPrevPits.current = inPits;

    if (player) {
      // Réinitialisation des suivis joueur/positions sur (re)démarrage de
      // session (les alertes télémétrie sont déjà réinitialisées plus haut).
      if (sessionReset) {
        prevBest.current = 0;
        prevPenalties.current = player.num_penalties;
        announcedFinal.current = false;
        announcedHalf.current = false;
        prevFastest.current = 0;
        coldWarned.current = false;
        prevPitstops.current = player.num_pitstops;
        prevLeader.current = (scopedPosition(data.standings, classPositions)?.pos ?? player.position) === 1;
        podiumWarned.current = false;
        refuelWarned.current = false;
        timeBucket.current = 99999;
        blueWarned.current = false;
        prevBestSectors.current = [...player.best_sectors];
        prevPurple.current = false;
        prevSector.current = -1;
        debriefSkip.current = false;
        // Baseline de position = position de grille courante (évite un faux
        // « place gagnée/perdue » dû au saut depuis la position de la session
        // précédente — prevPos fuyait d'une session à l'autre).
        prevPos.current = scopedPosition(data.standings, classPositions)?.pos ?? player.position;
        posHold.current.sync(prevPos.current);
      }

      // Position annoncée : dans la classe en multiclasse (réglage), sinon au
      // général. Changement de périmètre (réglage basculé, classes qui
      // apparaissent) → nouvelle base, pas de fausse « place gagnée/perdue ».
      const sp = scopedPosition(data.standings, classPositions, sc.track_length);
      const scopeKey = sp?.cls ?? "";
      if (scopeKey !== prevScope.current) {
        prevScope.current = scopeKey;
        prevPos.current = sp?.pos ?? player.position;
        posHold.current.sync(prevPos.current);
        prevLeader.current = (sp?.pos ?? player.position) === 1;
      }
      const leader = (sp?.pos ?? player.position) === 1;
      // Course réellement lancée (drapeau vert ou ≥ 1 tour) : avant cela, la
      // grille / le tour de formation réordonnent les positions → ce ne sont
      // pas de vrais dépassements à annoncer.
      const racing = flag === "green" || player.total_laps >= 1;
      const lapDone = prevLaps.current >= 0 && player.total_laps > prevLaps.current;

      // ── Positions — place gagnée / perdue ────────────────────────────────
      // Aux stands : positions, écarts et chronos sont distordus → silence ;
      // les baselines continuent de se mettre à jour.
      // Annonce seulement une fois la place tenue ~3 s (ou un passage de secteur) :
      // un roue dans roue ne donne plus « gagnée » puis « perdue » (`PositionHold`).
      const pos = sp?.pos ?? player.position;
      const posSector = playerStanding?.current_sector ?? -1;
      const posCh = warmedUp && racing && !inPits && pos > 0 ? posHold.current.update(pos, nowS, posSector) : null;
      placeReason.current.update(nowS, data.standings, sp?.cls ?? null, (tel?.speed_kmh ?? 0) / 3.6, sc.track_length);
      if (!(warmedUp && racing && !inPits)) {
        posHold.current.sync(pos, posSector);
        placeReason.current.clear();
      }
      // Raison de la place gagnée, en course seulement : en essais, c'est un chrono.
      const why = posCh && posCh.to < posCh.from ? placeReason.current.take(posCh.from - posCh.to) : null;
      if (posCh && posCh.to > posCh.from) placeReason.current.clear();
      const gain = isRace ? why : null;
      const whyName = gain?.driver && extras.rivalNames ? radioName(gain.driver) : "";
      // Abandon déjà annoncé avec sa place (plus bas) : pas une seconde fois.
      if (posCh && !(gain?.reason === "out" && gain.retired && extras.retirements)) {
        // Place gagnée : la suivante est nommée si elle est à portée (même tour, ≤ 5 s).
        const next = posCh.to < posCh.from && playerStanding && isRace && extras.rivalNames ? nextRival(data.standings, playerStanding, sc.track_length) : null;
        say(
          "pos:change",
          gain?.reason === "pit"
            ? t(whyName ? "live.vPosGainPit" : "live.vPosGainPitAnon", { p: pos, name: whyName })
            : gain?.reason === "slow"
            ? t(whyName ? "live.vPosGainSlow" : "live.vPosGainSlowAnon", { p: pos, name: whyName })
            : gain?.reason === "out"
            ? t("live.vPosGainOut", { p: pos })
            : posCh.to < posCh.from
            ? next
              ? t("live.vPosGainNext", { p: pos, name: radioName(next.car.driver), gap: next.gap.toFixed(1) })
              : t(gain?.reason === "pass" ? "live.vPosGainPass" : "live.vPosGain", { p: pos })
            : t("live.vPosLoss", { p: pos }),
          "chatty",
          full ? { score: 30 } : { score: 30, cooldownS: 8 },
        );
      }
      if (pos > 0) prevPos.current = pos;

      // ── Pénalité d'un rival direct (classe, deux places au plus) ─────────
      {
        const pens = rivalPens.current.update(data.standings, playerStanding);
        if (warmedUp && isRace && racing) {
          for (const r of pens)
            say(
              `rivalpen:${r.driver}`,
              extras.rivalNames
                ? t("live.vRivalPenalty", { name: radioName(r.driver), p: r.class_position })
                : t("live.vRivalPenaltyPos", { p: r.class_position }),
              "normal",
              { score: 45 },
            );
        }
      }

      // ── Abandon d'une voiture devant (dans la classe en multiclasse) ─────
      // Suivi même hors annonce : la base « devant / derrière » reste à jour.
      for (const r of retirements.current.update(nowS, data.standings, sp?.cls ?? null)) {
        if (!(extras.retirements && isRace && warmedUp && racing)) continue;
        const name = extras.rivalNames ? radioName(r.driver) : "";
        const text = r.dq
          ? name
            ? t("live.vDqAhead", { name })
            : t("live.vDqAheadAnon")
          : name
            ? t("live.vRetiredAhead", { name })
            : r.direct
              ? t("live.vRetiredAheadDirect")
              : t("live.vRetiredAheadAnon");
        say(`retired:${r.driver}`, text, "normal", { score: 55, ttlMs: 20000 });
      }

      // ── Pilote qui touche souvent, tout près (réglage, désactivé par défaut) ─
      // Passé : base locale (fichiers de résultats indexés), lue une fois par nom, au
      // plus une requête par minute. Aucun appel au jeu ni en ligne.
      if (extras.riskyDrivers) {
        const rf = riskyFetch.current;
        const fresh = data.standings
          .filter((c) => !c.is_player && c.driver && !rf.names.has(c.driver.trim()))
          .map((c) => c.driver.trim());
        if (fresh.length && !rf.busy && nowS - rf.at >= 60) {
          rf.busy = true;
          rf.at = nowS;
          for (const n of fresh) rf.names.add(n);
          void queries
            .getDriverContactHistory(fresh)
            .then((rows) => risky.current.setHistory(rows))
            .catch(() => {})
            .finally(() => {
              rf.busy = false;
            });
        }
        // Pas au premier tour de course : les touchettes y sont souvent subies.
        if (warmedUp && racing && !inPits && tel && !raceFirstLap(data)) {
          const call = risky.current.update(nowS, carsNear(data.standings, tel.speed_kmh / 3.6, sc.track_length));
          if (call) {
            // Nom (réglage « noms des rivaux »), sinon numéro de course, sinon phrase fixe.
            const name = radioName(call.driver);
            const no = carNumber(data.standings.find((s) => s.driver === call.driver)?.vehicle_name ?? "");
            const text = extras.rivalNames
              ? t(call.ahead ? "live.vRiskyAhead" : "live.vRiskyBehind", { name })
              : no
                ? t(call.ahead ? "live.vRiskyAheadNo" : "live.vRiskyBehindNo", { no })
                : t(call.ahead ? "live.vRiskyAheadAnon" : "live.vRiskyBehindAnon");
            say(`risky:${call.driver}`, text, "normal", { score: 40, ttlMs: 6000 });
          }
        }
      }

      // ── Prise de tête de la course ───────────────────────────────────────
      if (isRace && warmedUp && racing && !inPits && leader && !prevLeader.current) {
        say(
          "pos:lead",
          sp?.cls ? t("live.vTakeClassLead", { cls: radioClass(sp.cls) }) : t("live.vTakeLead"),
          "normal",
          { score: 60, moment: "pos:lead" },
        );
      }
      prevLeader.current = leader;

      // ── Entrée en position de podium (P2 / P3) ───────────────────────────
      if (isRace && warmedUp && racing && !inPits && pos >= 2 && pos <= 3 && !podiumWarned.current) {
        say("pos:podium", t("live.vPodium", { p: pos }), "normal", { score: 45, moment: "pos:podium" });
        podiumWarned.current = true;
      } else if (pos > 3 || pos === 1) {
        podiumWarned.current = false;
      }

      // ── Rivaux — écart au pilote devant / sous attaque ───────────────────
      // Les écarts < 1 s ne sont annoncés qu'après **au moins 1 tour bouclé** :
      // sur la grille ET pendant tout le 1er tour, le peloton est collé.
      // Ni à l'arrêt ni au ralenti (accident, tête-à-queue, retour lent) : les voitures
      // qui passent ne sont pas un écart à annoncer.
      const rolling = (tel?.speed_kmh ?? 0) >= GAP_MIN_SPEED_KMH;
      const gapsReady = warmedUp && player.total_laps >= 1 && rolling;
      // Hors course, le classement suit le meilleur tour : « dans ta seconde »
      // y compare des chronos, pas des voitures en piste (fausse alerte en essais
      // et en qualif privée). Le mode Complet garde l'ancien comportement.
      if (inPits || (!isRace && !full)) {
        gapAheadWarned.current = false;
        underAttackWarned.current = false;
      } else {
        if (gapsReady && playerStanding && !leader) {
          const gAhead = sp?.gapAhead ?? 0;
          if (gAhead > 0 && gAhead < 1 && !gapAheadWarned.current) {
            // Nom du pilote devant (même classement) si le réglage le demande.
            const nb = extras.rivalNames
              ? data.standings.find(
                  (s) =>
                    !s.is_player &&
                    (sp?.cls ? s.vehicle_class === playerStanding.vehicle_class : true) &&
                    (sp?.cls ? s.class_position : s.position) === pos - 1,
                )
              : undefined;
            say("gap:ahead", nb ? t("live.vGapAheadName", { name: radioName(nb.driver) }) : t("live.vGapAhead"), "chatty", {
              score: 25,
            });
            gapAheadWarned.current = true;
          } else if (gAhead <= 0 || gAhead > 1.6) {
            gapAheadWarned.current = false;
          }
        }
        // Voiture derrière dans le même classement (classe ou général).
        const behind = gapsReady ? sp?.behind : undefined;
        if (behind) {
          const gBehind = sp?.gapBehind ?? 0;
          if (gBehind > 0 && gBehind < 1 && !underAttackWarned.current) {
            say(
              "gap:behind",
              extras.rivalNames ? t("live.vUnderAttackName", { name: radioName(behind.driver) }) : t("live.vUnderAttack"),
              "normal",
              { score: 50 },
            );
            underAttackWarned.current = true;
          } else if (gBehind <= 0 || gBehind > 1.6) {
            underAttackWarned.current = false;
          }
        }
      }

      // ── Trafic multiclasse (distance-tour physique) ──────────────────────
      if (extras.trafficPredict)
        trafficPredictor.current.push(
          sc.session_time,
          sc.track_length,
          data.standings.map((s) => ({
            key: carKey(s),
            cls: s.vehicle_class,
            dist: s.lap_dist,
            inPits: s.in_pits,
          })),
        );
      const myRef = player.best_lap_time > 0 ? player.best_lap_time : player.last_lap_time;
      const cars = playerStanding && !inPits && warmedUp && !ghosts ? onTrack(data, myRef) : [];
      if (cars.length && racing) {
        const pack = slowerPackAhead(cars, myRef, rankGap(playerStanding!.vehicle_class));
        if (pack) {
          say(
            "traffic:pack",
            t("live.vTrafficPack", { n: pack.count, cls: radioClass(pack.cls), when: whenLaps(t, pack.laps) }),
            "normal",
            { score: 40, cooldownLaps: 3, retryS: 10 },
          );
        }
        // Préavis de la classe plus rapide. Prédit (réglage, par défaut) : temps avant le
        // contact simulé sur les profils de vitesse des classes, dit ~15 s avant ; tant que
        // les profils ne sont pas prêts, ou réglage coupé : l'ancien écart de piste (12 s).
        const predicted = extras.trafficPredict
          ? fasterContact(trafficPredictor.current, cars, playerStanding!, myRef, sc.track_length, FASTER_SCAN_S)
          : null;
        if (predicted && predicted.state !== "learning") {
          if (predicted.state === "contact" && predicted.inS <= FASTER_CONTACT_WARN_S) {
            const where = cornerNamer.near(predicted.atDist);
            say(
              `faster:${predicted.car.standing.driver}`,
              t(where ? "live.vFasterContactAt" : "live.vFasterContact", {
                cls: radioClass(predicted.car.standing.vehicle_class),
                s: Math.max(5, Math.round(predicted.inS / 5) * 5),
                corner: where ?? "",
              }),
              "normal",
              { score: 45, cooldownLaps: 10 },
            );
          }
        } else {
          const fb = fasterBehind(cars);
          if (fb) {
            say(
              `faster:${fb.standing.driver}`,
              t("live.vFasterBehind", { cls: radioClass(fb.standing.vehicle_class), s: Math.round(fb.behindS) }),
              "normal",
              { score: 45, cooldownLaps: 10 },
            );
          }
        }
      }

      // ── Drapeau bleu — laisse passer ─────────────────────────────────────
      // Mémoire par voiture (la plus rapide juste derrière) : on ne redit pas le
      // bleu pour une voiture déjà signalée (préavis récent, ou bleu il y a moins
      // de 25 tours — le temps qu'elle te reprenne un tour de plus).
      if (player.flag === BLUE_FLAG && !blueWarned.current) {
        blueWarned.current = true;
        const culprit = cars
          .filter((c) => c.rel === "faster")
          .sort((a, b) => a.behindS - b.behindS)[0];
        const who = culprit?.standing.driver;
        if (full) say("blue", t("live.vBlueFlag"), "normal", { score: 65 });
        else if (!who || !arbiter.current.saidWithin(`faster:${who}`, nowS, BLUE_AFTER_PREVIEW_S)) {
          say(who ? `blue:${who}` : "blue", t("live.vBlueFlag"), "normal", {
            score: 65,
            ...(who ? { cooldownLaps: 25 } : { cooldownS: 60 }),
          });
        }
      } else if (player.flag !== BLUE_FLAG) {
        blueWarned.current = false;
      }

      // ── Pressions : perte de pression (en roulant), fenêtre (au passage) ─
      if (tel && extras.pressure && warmedUp && !inPits) {
        for (const i of engineer.pressures.frame(nowS, tel.wheels, tel.speed_kmh)) {
          say(`pressure:loss:${i}`, t("live.vPressureLoss", { wheel: t(`live.wheelVoice.${WHEEL_KEYS[i]}`) }), "normal", {
            score: 75,
          });
        }
      }
      if (lapDone && extras.pressure) {
        const win = playerStanding ? pressureWindows[playerStanding.vehicle_class] ?? null : null;
        const verdict = engineer.pressures.lap(win);
        if (verdict) {
          if (!verdict.length) say("pressure:window", t("live.vPressureOk"), "chatty", { score: 20 });
          else {
            const list = verdict
              .map((v) => `${t(`live.wheelVoice.${WHEEL_KEYS[v.wheel]}`)} ${v.off > 0 ? "+" : "-"}${formatPressure(Math.abs(v.off), pressureUnit)}`)
              .join(", ");
            say("pressure:window", t("live.vPressureOut", { list }), "normal", { score: 45 });
          }
        }
      }
      if (lapDone && extras.endgame && isRace) {
        for (const ev of endgame.current.update(data.standings, strat?.sessionLapsLeft ?? null, sc.track_length)) {
          const vars = { name: radioName(ev.driver), gap: ev.gap.toFixed(1), d: ev.perLap.toFixed(1) };
          if (ev.kind === "attack") say("push:attack", t("live.vPushAttack", vars), "normal", { score: 55 });
          else say("push:defend", t("live.vPushDefend", vars), "normal", { score: 60 });
        }
      }

      // ── Passage de la ligne : point de tour, secteurs, rapprochement ─────
      // Tour qui vient de se boucler parti des stands (ou 1er tour de la
      // session) : son chrono n'est pas représentatif. Sans meilleur tour connu,
      // il passait pour un record (« Meilleur tour… » au bout de l'out-lap).
      const outLapDone = lapDone && outLap.current && !full;
      // Tour annulé non annoncé qui aurait été le meilleur : on le dit à la ligne.
      if (lapDone && !isRace && lapCancelGate.current.onLapDone(player.total_laps - 1, player.last_lap_time, player.best_lap_time)) {
        say("lap:cancelledBest", t("live.vLapCancelledBest"), "normal", { score: 50, ttlMs: 10000 });
      }
      if (lapDone) {
        lastLapWasOut.current = outLapDone;
        lapsSinceLapCallout.current++;
        outLap.current = false;
        engineer.energy.push(data.extended?.virtual_energy ?? 0, lapNeutralised.current, lapPitted.current || inPits);
        lapNeutralised.current = false;
        lapPitted.current = inPits;
        const pads = brakePads(data.rest);
        engineer.pads.push(pads ? Math.min(...pads) : null);
        const wear = wheelWear(tel?.wheels);
        if (wear) engineer.tyreWear.push(wear);
        if (tel) engineer.fuelPace.push(player.last_lap_time, tel.fuel, !outLapDone && !inPits, wear ? (wear[0] + wear[1] + wear[2] + wear[3]) / 4 : null);
        if (!full) {
          const lim = brakeAvgLimits(playerStanding?.vehicle_class ?? "");
          for (const axle of engineer.brakeAxles.lap(lim, outLapDone || inPits)) {
            say(`mech:brakes:${axle}`, t(axle === "front" ? "live.vBrakeHotFront" : "live.vBrakeHotRear"), "critical");
          }
        }
        engineer.tyreWear.setMultiplier(data.extended?.tire_mult);
        if (tel) {
          const wet = (data.weather?.path_wetness_avg ?? 0) > 0.1;
          const cls = playerStanding?.vehicle_class ?? "";
          engineer.tyreWear.setFallback(defaultWearPrior(cls, tel.front_compound, sc.track, wet));
        }
      }

      // ── Pneus : chauffe mesurée sur tout le plateau, pluie ou slicks ─────
      const green = sc.game_phase === 5;
      for (const m of engineer.warmup.push(data, green)) {
        if (m.cls !== playerStanding?.vehicle_class) continue;
        const median = engineer.warmup.median(m.cls);
        saveWarmup(sc.track, m.cls, median ?? m.seconds);
        // Partagé seulement sur le sec et avec au moins deux mesures dans la classe.
        if (median != null && !data.game_replay && (data.weather?.path_wetness_avg ?? 0) <= 0.1)
          noteMeasure(sc.track, playerStanding.vehicle_name || player.vehicle || "", { warm: median });
      }
      engineer.tyreTemps.push(data);
      if (data.weather) engineer.wetness.push(sc.session_time, data.weather.path_wetness_avg);
      const onWets = isWetCompound(tel?.front_compound) || isWetCompound(tel?.rear_compound);
      const call = tel && warmedUp && !inPits ? engineer.wetness.call(onWets, data.weather?.rain ?? 0) : null;
      const app = useAppStore.getState();
      const pays =
        call != null &&
        crossoverPays(call, {
          stopDue: !!pw?.required,
          lapsLeft: isRace ? (strat?.sessionLapsLeft ?? null) : null,
          lapS: playerStanding?.best_lap_time ?? null,
          pitLossS: effectivePitLoss(data, app.pitLossSeconds, app.pitLaneLoss),
          warmupS: engineer.warmupFor(sc.track, playerStanding?.vehicle_class ?? "")?.s ?? null,
        });
      if (sustainedAlert(crossoverHold.current, call != null && pays, now, 30000, 0) && call && crossoverSaid.current !== call) {
        crossoverSaid.current = call;
        say(`tyres:crossover:${call}`, t(call === "toWets" ? "live.vTyresToWets" : "live.vTyresToSlicks"), "normal", { score: 60, retryS: 30 });
      }
      if (!call) crossoverSaid.current = null;
      // Avant le vert d'une course : pluie ou slicks tant que le pilote peut encore agir, au
      // garage (il change lui-même) ou sur la grille (menu des stands proposé, « dis oui »).
      const wetsOn = wetsFitted(tel);
      const start =
        warmedUp && clockRunning.current && data.weather && wetsOn != null
          ? startTyres.current.update(nowS, {
              place: startPlace(isRace, sc.game_phase, player.total_laps, data.player_in_garage_stall ?? false),
              call: engineer.wetness.call(wetsOn, data.weather.rain),
              rainInS: currentForecast(data)?.rain?.inS ?? null,
              busy: pilotOrdering(),
            })
          : null;
      if (start) {
        const wets = start.call === "toWets";
        trace("info", `pneus du départ (${start.place}) : ${tel?.front_compound} montés, piste ${Math.round((data.weather?.path_wetness_avg ?? 0) * 100)} %, pluie ${Math.round((data.weather?.rain ?? 0) * 100)} %`);
        if (start.place === "garage") say("tyres:start", t(wets ? "live.vStartGarageWets" : "live.vStartGarageSlicks"), "normal", { score: 80, retryS: 30 });
        else {
          // Dit ici : le conseil en roulant ne le répète pas trente secondes plus tard.
          crossoverSaid.current = start.call;
          const plain = () =>
            lateSays.current.push({ key: "tyres:start", text: t(wets ? "live.vStartGridWets" : "live.vStartGridSlicks"), prio: "normal", score: 80, ttlMs: 20000 });
          if (!app.gameWrites) plain();
          else {
            const lap = player.total_laps;
            const compound = tel?.front_compound;
            void liveApi
              .pitMenu()
              .then((menu) => {
                const plan = planPitCommand(wets ? "pitWet" : "pitDry", menu, { compound });
                // Pas de telle gomme au menu (voiture, stock épuisé) : rien à conseiller.
                if ("error" in plan) return trace("info", `pneus du départ : ${plan.error} au menu`);
                const changes = plan.changes.filter((c) => menu.find((m) => m.name === c.name)?.current !== c.index);
                if (!changes.length || pilotOrdering()) return void plain();
                startTyreOffer.current = { changes, lap };
                lateSays.current.push({ key: "tyres:startAsk", text: t(wets ? "live.vStartAskWets" : "live.vStartAskSlicks"), prio: "normal", score: 80, ttlMs: 20000 });
              })
              .catch(plain);
          }
        }
      }
      // Paliers de chrono : chargés au changement de circuit ou de classe (hors course).
      const tierClass = playerStanding?.vehicle_class ?? "";
      const tierCombo = `${sc.track}|${tierClass}`;
      if (extras.paceTiers && !isRace && sc.track && tierClass && tierLoadDue(tierCombo, tierKey.current, tierRetry.current, now)) {
        const k = tierCombo;
        tierKey.current = k;
        paceTiers.current = null;
        tierTargetSaid.current = false;
        void loadPaceTiers(sc.track, tierClass)
          .then((x) => {
            if (tierKey.current !== k) return;
            paceTiers.current = x;
            tierRetry.current = null;
          })
          .catch(() => {
            // Échec réseau (un combo inconnu répond `null`) : ce combo sera retenté, espacé.
            if (tierKey.current !== k) return;
            tierKey.current = "";
            const attempts = (tierRetry.current?.key === k ? tierRetry.current.attempts : 0) + 1;
            tierRetry.current = { key: k, attempts, at: now + tierRetryDelayMs(attempts) };
          });
      }
      if (!inPits && lapDone && player.last_lap_time > 0) {
        const best = player.best_lap_time;
        const isPb = best > 0 && (prevBest.current <= 0 || best < prevBest.current - 0.001);
        const lapVoice = fmtLapVoice(player.last_lap_time, t, tenth);
        const autoDecision = full ? (isPb ? "pb" : "last") : decideLapCallout({
          isRace,
          lapTime: player.last_lap_time,
          prevBest: prevBest.current,
          isPb,
          lastAnnouncedPb: lastAnnouncedPb.current,
          lapsSinceLapCallout: lapsSinceLapCallout.current,
        });
        // Préférence posée à la voix pour ce type de séance (sinon : politique habituelle).
        const flyingLap = isPb || (prevBest.current > 0 && player.last_lap_time <= prevBest.current * FLYING_FACTOR);
        const lapPref = engineer.lapPrefs.prefs[sessionKind(sc.session)];
        const decision = outLapDone ? null : applyLapPref(lapPref, autoDecision, isPb, flyingLap);
        if (decision && lapVoice) {
          // Record ou préférence du pilote : ni le budget ni une radio plus urgente au même
          // instant ne le perdent (retenté quelques secondes).
          const exempt = lapBudgetExempt(lapPref, decision);
          // Écart au meilleur (dernier tour) ou gain sur l'ancien record (record), au dixième.
          const ref = prevBest.current;
          const diff = ref > 0 ? player.last_lap_time - ref : null;
          const deltaTxt =
            // Type « Delta » coupé : le chrono seul, sans l'écart à la fin.
            diff == null || engineer.policy.mutedTopicList(isRace).includes("delta")
              ? ""
              : decision === "pb" && diff < -0.05
                ? t("live.vLapPbGain", { d: (-diff).toFixed(1) })
                : decision !== "pb" && diff >= 0.05 && diff <= 5
                  ? t("live.vLapOffBest", { d: diff.toFixed(1) })
                  : "";
          say(
            "lap:time",
            `${t(decision === "pb" ? "live.vBestLap" : "live.vLastLap")} ${lapVoice}${deltaTxt ? `, ${deltaTxt}` : ""}`,
            "chatty",
            {
              group: "lap",
              order: 0,
              score: decision === "pb" ? 35 : 20,
              moment: decision === "pb" ? "lap:pb" : undefined,
              ...(exempt ? { exempt, retryS: 10 } : {}),
            },
          );
          lapsSinceLapCallout.current = 0;
          if (decision === "pb") lastAnnouncedPb.current = player.last_lap_time;
        }

        // Secteur violet (record de la catégorie) sinon meilleur secteur perso.
        const purple =
          !!playerStanding &&
          (playerStanding.is_class_best_s1 ||
            playerStanding.is_class_best_s2 ||
            playerStanding.is_class_best_s3);
        const newPurple = purple && !prevPurple.current;
        if (newPurple && !outLapDone) {
          say("lap:purple", t("live.vPurpleSector"), "chatty", { group: "lap", order: 1, score: 25 });
        }
        // Mode ingénieur : le meilleur secteur perso est implicite sur un nouveau
        // meilleur tour ou un secteur violet tout juste pris ; sinon il est dit.
        if (full || (!newPurple && !isPb && !outLapDone)) {
          for (let i = 0; i < 3; i++) {
            const s = player.last_sectors[i];
            const prevB = prevBestSectors.current[i];
            if (s > 0 && (prevB <= 0 || s < prevB - 0.001)) {
              say("lap:bestsector", t("live.vBestSector", { sector: `S${i + 1}` }), "chatty", {
                group: "lap",
                order: 1,
                score: 10,
              });
              break; // un seul rappel par tour
            }
          }
        }
        prevPurple.current = purple;

        // Le prochain repère (paliers de la communauté, piste sèche, essais et qualif) : dit
        // quand un nouveau meilleur tour en passe un, sinon une fois par session. Jamais un
        // centile ni un nombre de pilotes : « le prochain repère » et son chrono.
        const tiers = paceTiers.current;
        const seenBest = tierBests.current.get(tierCombo) ?? null;
        if (best > 0 && (seenBest == null || best < seenBest)) tierBests.current.set(tierCombo, best);
        if (extras.paceTiers && tiers && !isRace && isPb && !outLapDone && (data.weather?.rain ?? 0) < 0.1) {
          const { crossed, next } = tierProgress(seenBest, best, tiers);
          const time = next ? fmtLapVoice(next.timeS, t, true) : "";
          if (crossed.length) {
            tierTargetSaid.current = true;
            say("lap:tier", next ? t("live.vTierCrossed", { time }) : t("live.vTierTop"), "chatty", {
              group: "lap",
              order: 2,
              score: 30,
            });
          } else if (next && !tierTargetSaid.current) {
            tierTargetSaid.current = true;
            say("lap:tiertarget", t("live.vTierTarget", { time }), "chatty", { group: "lap", order: 2, score: 15 });
          }
        }

        // Question unique par type de séance : comment le pilote veut ses chronos.
        const kind = sessionKind(sc.session);
        if (askPrefs && !full && warmedUp && player.total_laps >= 2 && questionDue(engineer.lapPrefs, kind)) {
          // Marquée posée seulement une fois entendue (`onHeard` plus bas) : proposée mais
          // tue par la politique ou l'arbitre, ou coupée à la radio, elle sera reposée.
          say("prefs:ask", t("live.vAskLapPref"), "chatty", { score: 15, retryS: 60 });
        }

        // Débrief de secteur : secteur chroniquement faible (moyenne 4 tours
        // propres) de préférence, sinon le pire secteur du tour. Silencieux sur
        // PB et sur l'out-lap.
        const verdict = sectors.current.push(player.last_sectors, prevBestSectors.current);
        // Le coach vient de désigner un secteur (cible de classe) : pas un second.
        const coachSector = otherSectorTipRecent(engineer.sectorTip, "engineer", player.total_laps);
        if (!coachSector && !isPb && !debriefSkip.current && full) {
          // Complet : le pire secteur à chaque tour (comme avant) + le secteur faible.
          if (verdict.worst)
            say(
              `sector:worst:${verdict.worst.s}`,
              t("live.vSectorLost", { s: verdict.worst.s, d: verdict.worst.d.toFixed(1) }),
              "chatty",
              { score: 12 },
            );
          if (verdict.weak)
            say("sector:weak", t("live.vWeakSector", { s: verdict.weak.s, d: verdict.weak.d.toFixed(1) }), "chatty", {
              score: 15,
              cooldownLaps: 8,
            });
        } else if (!coachSector && !isPb && !debriefSkip.current && !outLapDone) {
          if (verdict.weak) {
            say(
              "sector:weak",
              t("live.vWeakSector", { s: verdict.weak.s, d: verdict.weak.d.toFixed(1) }),
              "chatty",
              { group: "lap", order: 2, score: 15, cooldownLaps: 8 },
            );
          } else if (verdict.worst) {
            say(
              `sector:worst:${verdict.worst.s}`,
              t("live.vSectorLost", { s: verdict.worst.s, d: verdict.worst.d.toFixed(1) }),
              "chatty",
              { group: "lap", order: 2, score: 12, cooldownLaps: 3 },
            );
          }
        }
        debriefSkip.current = false;
        prevBestSectors.current = [...player.best_sectors];

        // Écart au leader (de la classe en multiclasse) — en course seulement,
        // un tour sur LEADER_GAP_EVERY.
        const gapLeader = sp?.gapLeader ?? 0;
        if ((full || isRace) && playerStanding && !leader && gapLeader > 0) {
          say(
            "gap:leader",
            t("live.vGapLeader", { time: fmtLapVoice(gapLeader, t, tenth) }),
            "chatty",
            full ? { score: 5 } : { score: 5, cooldownLaps: LEADER_GAP_EVERY },
          );
        }

        // Écarts devant / derrière (dans la classe en multiclasse) — en course,
        // un tour sur CLASS_GAPS_EVERY. Voitures du même tour seulement.
        if (isRace && extras.classGaps && playerStanding && gapsReady) {
          const near = (g: number | null | undefined) => (g != null && g > 0 && g <= CLASS_GAPS_MAX_S ? g : null);
          const ga = near(sp?.gapAhead);
          const gb = near(sp?.gapBehind);
          const ahead = ga != null ? fmtLapVoice(ga, t, true) : "";
          const behind = gb != null ? fmtLapVoice(gb, t, true) : "";
          const text =
            ahead && behind
              ? t("live.vGapsBoth", { ahead, behind })
              : ahead
                ? t("live.vGapsAhead", { ahead })
                : behind
                  ? t("live.vGapsBehind", { behind })
                  : "";
          if (text) say("gap:class", text, "chatty", full ? { score: 6 } : { score: 6, cooldownLaps: CLASS_GAPS_EVERY });
        }

        // Rapprochement chiffré avec les voisins de classe (course, même tour).
        if (isRace && playerStanding) {
          for (const dir of [-1, 1] as const) {
            const side = dir === -1 ? "ahead" : "behind";
            const nb = data.standings.find(
              (s) =>
                s.vehicle_class === playerStanding.vehicle_class &&
                s.class_position === playerStanding.class_position + dir,
            );
            const gap = nb && !nb.in_pits ? gapWith(playerStanding, nb, data.standings, sc.track_length) : null;
            if (!nb || gap == null) {
              engineer.closing.invalidate(side);
              continue;
            }
            const est = engineer.closing.push(side, nb.driver, gap);
            if (!est || (est.trend !== "closing" && est.trend !== "opening")) continue;
            const name = radioName(nb.driver);
            const dd = Math.abs(est.rate).toFixed(1);
            if (side === "ahead" && est.trend === "closing" && est.lapsToCatch != null) {
              say(`closing:ahead:${nb.driver}`, t("live.vClosingAhead", { name, d: dd, n: est.lapsToCatch }), "normal", {
                score: 30,
                cooldownLaps: 5,
              });
            } else if (side === "ahead" && est.trend === "opening" && gap < 10) {
              say(`opening:ahead:${nb.driver}`, t("live.vPullingAway", { name, d: dd }), "chatty", {
                score: 15,
                cooldownLaps: 5,
              });
            } else if (side === "behind" && est.trend === "closing" && est.lapsToCatch != null && est.lapsToCatch <= 10) {
              say(`closing:behind:${nb.driver}`, t("live.vClosingBehind", { name, d: dd, n: est.lapsToCatch }), "normal", {
                score: 35,
                cooldownLaps: 5,
              });
            } else if (side === "behind" && est.trend === "opening" && gap < 5) {
              say(`opening:behind:${nb.driver}`, t("live.vDroppingBehind", { name, d: dd }), "chatty", {
                score: 10,
                cooldownLaps: 5,
              });
            }
          }
        }
      } else if (inPits) {
        engineer.closing.invalidate("ahead");
        engineer.closing.invalidate("behind");
      }
      if (player.best_lap_time > 0) prevBest.current = player.best_lap_time;
      prevLaps.current = player.total_laps;
      engineer.lap = player.total_laps;

      // ── Delta prédictif — au changement de secteur (hors passage de ligne) ─
      // Le passage de ligne est couvert par le point de tour ; en cours de tour,
      // un delta n'est dit que s'il est net (≥ 0,2 s) et pas plus d'une fois par 20 s.
      if (playerStanding && playerStanding.current_sector !== prevSector.current) {
        const atLine = playerStanding.current_sector === 1;
        const minDelta = full ? 0.1 : 0.2;
        // En course, le delta au meilleur tour dépend surtout de l'essence, des
        // pneus et du trafic : bruit à chaque secteur, coupé (sauf mode Complet).
        if (!inPits && (full || (!atLine && !isRace)) && prevSector.current >= 0 && Math.abs(player.lap_delta) >= minDelta) {
          const d = Math.abs(player.lap_delta).toFixed(1);
          say(
            "delta",
            player.lap_delta < 0 ? t("live.vDeltaGain", { d }) : t("live.vDeltaLoss", { d }),
            "chatty",
            full ? { score: 8 } : { score: 8, cooldownS: 20 },
          );
        }
        prevSector.current = playerStanding.current_sector;
      }

      // ── Pénalités : compteur du scoring + centre de messages du jeu ──────
      // Le message du jeu donne le type et la cause ; sans lui (ou réglage
      // coupé), l'annonce générique « pénalité reçue » d'avant.
      const gm: GameMsg | null = gameMsgs.current.push(data.extended?.history_message, data.extended?.history_ticks);
      // Flux « interface » du jeu (réglage) : pénalités en attente du joueur.
      const uiPen =
        playerStanding?.id != null && data.rest?.ui_penalties
          ? (data.rest.ui_penalties.find((p) => p.slot_id === playerStanding.id) ?? {
              slot_id: playerStanding.id,
              drive_through: 0,
              stop_go: 0,
              time: 0,
            })
          : null;
      // ── Flux d'événements du jeu (LMU_Data) : contacts, motif, rivaux ────
      for (const e of parseGameEvents(data.game_events)) {
        if (!playerStanding) break;
        const mine = concerns(e as { id?: number | null; driver?: string }, playerStanding);
        // Gros choc d'une autre voiture : accident possible devant (`HazardWatch`).
        if (e.type === "contact") {
          // Contact voiture contre voiture : compté pour « touche souvent » (séance en cours).
          // (premier tour de course exclu : contacts souvent subis dans le peloton)
          if (e.otherDriver && !raceFirstLap(data)) risky.current.noteContact(e.driver, `${e.et}|${e.driver}|${e.otherDriver}`);
          if (!mine) hazards.current.noteContact(nowS, { id: e.id, driver: e.driver }, e.magnitude);
          if (e.otherId != null && e.otherId !== playerStanding.id) hazards.current.noteContact(nowS, { id: e.otherId, driver: e.otherDriver ?? undefined }, e.magnitude);
        }
        if (e.type === "penalty" && mine) {
          streamPen.current = { type: penaltyType(e.penalty), cause: penaltyCause(e.reason), at: nowS };
        } else if (e.type === "contact" && (mine || (e.otherId != null && e.otherId === playerStanding.id))) {
          if (e.magnitude >= HARD_CONTACT) contactVerdict.current.note(nowS);
          // Contact du joueur avec une autre voiture, s'il est fort.
          const other = mine ? e.otherDriver : e.driver;
          if (other && extras.crashCheck && warmedUp && e.magnitude >= HARD_CONTACT)
            say("contact:car", t("live.vContactWith", { name: radioName(other) }), "normal", { score: 60, cooldownS: 15 });
        } else if ((e.type === "contact" || e.type === "damage" || e.type === "driverChange") && !mine && warmedUp) {
          // Rival direct : gros choc (voiture ou mur, dégâts probables) ou changement de pilote.
          if (e.type === "contact" && e.magnitude < RIVAL_HIT_CONTACT) continue;
          const car = data.standings.find((s) => concerns(e as { id?: number | null; driver?: string }, s));
          const dir = car && car.vehicle_class === playerStanding.vehicle_class ? car.class_position - playerStanding.class_position : 0;
          if (!car || (dir !== 1 && dir !== -1)) continue;
          const name = radioName(e.type === "driverChange" && e.newDriver ? e.newDriver : car.driver);
          if (e.type !== "driverChange" && extras.rivalNames)
            say(`rival:dmg:${car.id}`, t(dir < 0 ? "live.vRivalDamageAhead" : "live.vRivalDamageBehind", { name }), "normal", { score: 45, cooldownS: 60 });
          else if (e.type === "driverChange" && extras.driverSwap)
            say(`rival:swap:${car.id}`, t(dir < 0 ? "live.vRivalSwapAhead" : "live.vRivalSwapBehind", { name }), "chatty", { score: 30 });
        }
      }
      const sPen = streamPen.current && nowS - streamPen.current.at < 20 ? streamPen.current : null;
      for (const ev of engineer.penalties.update(nowS, player.num_penalties, gm, uiPen)) {
        if (ev.kind === "penalty") {
          // Type et cause : le message du jeu d'abord, sinon le flux LMU_Data.
          const type = ev.type ?? sPen?.type ?? null;
          const cause = ev.cause && ev.cause !== "other" ? ev.cause : (sPen?.cause ?? ev.cause);
          if (type && extras.penaltyDetail) {
            // Type et cause seulement : le pilote sait comment purger (D-49).
            say("penalty", t(`live.vPen_${type}`, { cause: t(`live.penCause.${cause ?? "other"}`) }), "critical");
          } else {
            say("penalty", t("live.vPenalty"), "critical");
          }
          // Réglage « pénalité au menu » : le menu des stands passe sur « purger la
          // pénalité » (écritures dans le jeu autorisées, type connu, à purger au stand).
          if (
            extras.penaltyMenu &&
            useAppStore.getState().gameWrites &&
            (ev.type === "stopGo" || ev.type === "driveThrough")
          ) {
            void servePenaltyInMenu(ev.type === "stopGo")
              .then((done) => {
                if (done) lateSays.current.push({ key: "pen:menu", text: t("live.vPenMenuSet"), prio: "normal", score: 60 });
              })
              .catch(() => {});
          }
        } else if (ev.kind === "served") {
          if (extras.penaltyDetail) say("pen:served", t("live.vPenaltyServed"), "normal", { score: 60 });
          // Stop-and-go purgé : l'ordre mis de côté revient au menu pour l'arrêt suivant.
          if (hasDeferredMenu())
            void restoreDeferredMenu()
              .then((res) => {
                if (res === "restored") lateSays.current.push({ key: "pen:restore", text: t("live.vPenMenuRestored"), prio: "normal", score: 55 });
                // Pas remis : le dire, sinon le pilote s'arrête avec un menu vide.
                else if (res === "failed") lateSays.current.push({ key: "pen:restore", text: t("live.vPenMenuNotRestored"), prio: "normal", score: 80 });
              })
              .catch(() => {});
        }
      }
      prevPenalties.current = player.num_penalties;
      // ── Relais pilote : le compte Steam au volant de la voiture a changé ──
      if (extras.driverSwap) {
        const swap = engineer.driverSwap.update(playerStanding?.id, playerStanding?.steam_id, playerStanding?.driver ?? "", playerStanding?.control);
        if (swap) {
          // Le joueur reprend le volant : résumé court (place, autonomie, pneus, dégâts,
          // arrêt prévu, pluie, écarts) au lieu du seul « tu reprends le volant ».
          let selfText = "";
          if (swap.self) {
            const gaps = classNeighbourGaps(data.standings, playerStanding, sc.track_length);
            const planned = engineer.pit.planned;
            selfText = takeoverPhrase(
              takeoverItems({
                pos: sp?.pos ?? player.position,
                inClass: !!sp?.cls,
                rangeLaps: pw?.rangeLaps ?? null,
                limitedBy: pw?.limitedBy ?? "fuel",
                stopInLaps: planned != null && planned > player.total_laps ? planned - player.total_laps : null,
                wear: wheelWear(tel?.wheels),
                damage: tel?.damage_total ?? 0,
                rainInS: currentForecast(data)?.rain?.inS ?? null,
                aheadS: gaps.ahead,
                behindS: gaps.behind,
              }),
              (k, v) => t(k, v as never),
              (k, x) => variants.current.pick(k, x),
            );
          }
          say(
            "driverSwap",
            swap.self ? selfText || t("live.vDriverSwapYou") : swap.driver ? t("live.vDriverSwap", { driver: swap.driver }) : t("live.vDriverSwapAnon"),
            "normal",
            { score: 70 },
          );
        }
      }
      if (gm && extras.gameWarnings) {
        if (gm.kind === "warning") {
          const w = warningCall(gm.warning, t);
          if (gm.warning === "headlights") headlightWatch.current.noteGameWarning(nowS);
          if (w) say(`msg:${gm.warning}`, w[0], w[1], { score: 70, cooldownS: 20 });
        } else if (gm.kind === "dq") {
          say("msg:dq", t("live.vDisqualified", { cause: t(`live.dqCause.${gm.cause}`) }), "critical");
        }
      }
      if (extras.trackLimits && warmedUp) {
        const tl = engineer.penalties.trackLimits(
          data.extended?.track_limits,
          data.extended?.track_limits_per_penalty,
          data.extended?.track_limits_per_point,
        );
        if (tl?.kind === "trackLimits") {
          say(
            `limits:${tl.count}`,
            t(tl.last ? "live.vTrackLimitsLast" : "live.vTrackLimits", { n: fmtLimitPoints(tl.points), max: fmtLimitPoints(tl.maxPoints) }),
            tl.last ? "critical" : "normal",
            { score: 65 },
          );
        }
        // Réglage « rythme des coupures » : à ce rythme, la pénalité tombe avant
        // l'arrivée (une fois par compteur ; il repart de zéro après une pénalité).
        const xl = data.extended;
        if (xl && xl.track_limits === 0) limitsPaceSaid.current = false;
        if (
          extras.limitsPace &&
          isRace &&
          xl &&
          !limitsPaceSaid.current &&
          tl?.kind === "trackLimits" &&
          !tl.last &&
          limitsOnPace(tl.count, tl.max, player.total_laps, strat?.sessionLapsLeft ?? null)
        ) {
          limitsPaceSaid.current = true;
          say("limits:pace", t("live.vTrackLimitsPace"), "normal", { score: 60 });
        }
      }
      // Tour annulé par le jeu (`mLapInvalidated`) : hors course, où l'on chasse
      // un chrono et où les points de limites ne sont en général pas comptés.
      // En course, l'annonce des points de limites suffit (pas de doublon).
      {
        // Bascule tenue 8 s ou 300 m (délai de grâce de `LapCancelWatch`), comme `mCountLapFlag`.
        const inv = data.extended ? !!data.extended.lap_invalidated : undefined;
        const invLap = lapInvalid.current.update(
          player.total_laps,
          inv == null ? undefined : inv ? 0 : 2,
          playerStanding?.in_pits ?? false,
          nowS,
          playerStanding?.lap_dist ?? 0,
        );
        if (
          invLap != null &&
          extras.trackLimits &&
          warmedUp &&
          !isRace &&
          lapCancelGate.current.onCancelled(invLap, outLap.current)
        ) {
          say(`lapinv:${invLap}`, t("live.vLapInvalidated"), "normal", { score: 55 });
        }
      }

      // ── Neutralisations : voiture de sécurité, ordre figé ────────────────
      if (extras.safetyCar) {
        const foName = (tg: FoTarget) => (tg.kind === "sc" ? null : radioName(tg.name));
        const colTxt = (c: Column) => (c ? t(`live.col.${c}`) : "");
        for (const ev of frozen.current.update(nowS, {
          rules: data.rules,
          standings: data.standings,
          trackLength: sc.track_length,
          yellowState: data.flags?.yellow_flag_state ?? 0,
        })) {
          switch (ev.kind) {
            case "scOut":
              say("sc:out", t("live.vScOut"), "critical");
              break;
            case "scIn":
              say("sc:in", t("live.vScIn"), "critical");
              break;
            case "restart":
              say("sc:restart", t("live.vRestart"), "critical");
              break;
            case "pitsClosed":
              say("sc:pits", t("live.vPitsClosed"), "normal", { score: 70, repeatS: NEWS_REPEAT_S });
              break;
            case "pitsOpen":
              say("sc:pits", t("live.vPitsOpen"), "normal", { score: 70, repeatS: NEWS_REPEAT_S });
              break;
            case "slot":
              say(
                "fo:slot",
                ev.column ? t("live.vFoSlotCol", { p: ev.pos, col: colTxt(ev.column) }) : t("live.vFoSlot", { p: ev.pos }),
                "normal",
                { score: 75 },
              );
              break;
            case "follow": {
              const name = foName(ev.target);
              const text = name
                ? ev.column
                  ? t("live.vFoFollowCol", { name, col: colTxt(ev.column) })
                  : t("live.vFoFollow", { name })
                : t("live.vFoFollowSc");
              say("fo:follow", text, "normal", { score: 80 });
              break;
            }
            case "catchUp": {
              const name = foName(ev.target);
              say("fo:catchup", name ? t("live.vFoCatchUp", { name }) : t("live.vFoCatchUpSc"), "normal", { score: 75 });
              break;
            }
            case "allowPass": {
              const name = foName(ev.target);
              say("fo:pass", name ? t("live.vFoAllowPass", { name }) : t("live.vFoNoPassSc"), "critical");
              break;
            }
          }
        }
      }

      // ── Neutralisation : rentrer ou rester dehors (réglage) ──────────────
      const scOn = !!data.rules && data.rules.safety_car_exists && data.rules.safety_car_active;
      const neutralised = flag === "fcy" || scOn;
      if (neutralised) lapNeutralised.current = true;
      if (isRace) {
        const saved = cautionSaving.current.update(neutralised, inPits, player.total_laps + playerLapFraction(data), effRange);
        if (saved != null && extras.cautionPit && warmedUp) say("sc:saved", t("live.vCautionSaved", { n: saved }), "normal", { score: 60 });
      }
      if (extras.cautionPit && isRace && warmedUp) {
        const ys = data.flags?.yellow_flag_state ?? 0;
        const perE = energyPerLap(data);
        const stintFuel = tel && tel.fuel_consumption > 0 && tel.fuel_capacity > 0 ? tel.fuel_capacity / tel.fuel_consumption : null;
        const stintEnergy = perE ? 1 / perE : null;
        const fullStint = stintFuel != null && stintEnergy != null ? Math.min(stintFuel, stintEnergy) : (stintEnergy ?? stintFuel);
        const app = useAppStore.getState();
        // Pneu qui atteindra la falaise le premier ; usure **mesurée** seulement, pas l'estimation.
        const wearNow = wheelWear(tel?.wheels);
        const wearPer = engineer.tyreWear.measuredPerLap();
        const worstTyre = wearNow
          ? wearNow
              .map((wear, k) => ({ wear, perLap: wearPer[k] ?? 0 }))
              .filter((x) => x.perLap > 0 && x.wear > 0)
              .reduce<{ wear: number; perLap: number } | null>((a, b) => (!a || b.wear / b.perLap < a.wear / a.perLap ? b : a), null)
          : null;
        const advice = cautionPit.current.update(neutralised, inPits, {
          pitsClosed: ys === 1 || ys === 2,
          required: !!pw?.required,
          rangeLaps: pw?.rangeLaps ?? 0,
          lapsLeft: stopLapsToCover(strat),
          fullStintLaps: fullStint,
          lapFrac: playerLapFraction(data),
          tyre: worstTyre,
          warmupS: engineer.warmupFor(sc.track, playerStanding?.vehicle_class ?? "")?.s ?? warmupCost(4, (data.weather?.path_wetness_avg ?? 0) > 0.1),
          pitLossS: effectivePitLoss(data, app.pitLossSeconds, app.pitLaneLoss),
        });
        if (advice) say("sc:advice", t(advice === "box" ? "live.vCautionBox" : advice === "tyres" ? "live.vCautionTyres" : "live.vCautionStay"), "normal", { score: 85, repeatS: NEWS_REPEAT_S });
      }

      // ── Stands : box partagé, trafic à la sortie ─────────────────────────
      const pitEvents = engineer.pitTraffic.update(nowS, data.standings, sc.track_length);
      if (extras.pitTraffic && warmedUp) {
        for (const ev of pitEvents) {
          const name = radioName(ev.driver);
          if (ev.kind === "boxOccupied") say(`pitx:box:${ev.driver}`, t("live.vBoxOccupied", { name }), "critical");
          else if (ev.kind === "exitTraffic") say(`pitx:exit:${ev.driver}`, t("live.vExitTraffic"), "critical", { ttlMs: 4000 });
          else say(`pitx:rival:${ev.driver}`, t("live.vRivalExiting", { name }), "normal", { score: 70 });
        }
      }

      // ── Demande d'arrêt aux stands (pit_state 1 = REQUEST) ───────────────
      if (player.pit_state === 1 && prevPitState.current !== 1) {
        say("pit:request", t("live.vPitRequest"), "normal", { score: 50 });
      }
      // ── Entrée dans la voie, vers le box : durée de l'arrêt et travail prévu (jeu) ─
      if (stopBrief.current.update(player.pit_state, inPits)) {
        const brief = stopBriefing(plannedStopSeconds(data.rest), pitScreen(data.rest)?.pit_menu);
        if (brief) {
          stopBrief.current.markDone();
          const work = stopWorkText(brief.tasks, t);
          say(
            "pit:brief",
            work ? t("live.vPitStopBrief", { s: brief.seconds, work }) : t("live.vPitStopBriefShort", { s: brief.seconds }),
            "normal",
            { score: 75, ttlMs: 15000 },
          );
          trace("info", `arrêt annoncé : ${brief.seconds} s (${brief.tasks.join(", ") || "rien au menu"})`);
        }
      }
      // ── Sortie des stands (pit_state 4) : « go » en fin de service, sinon rappel limiteur ─
      const exitCall = pitExitCall(prevPitState.current, player.pit_state);
      if (exitCall === "go") say("pit:go", t("live.vPitGo"), "critical", { ttlMs: 2500 });
      else if (exitCall === "exit") say("pit:exit", t("live.vPitExitLimiter"), "normal", { score: 60 });
      if (exitCall) debriefSkip.current = true; // out-lap : secteurs non représentatifs
      prevPitState.current = player.pit_state;

      // ── Arrêt au stand effectué (nombre d'arrêts en hausse) ──────────────
      if (player.num_pitstops > prevPitstops.current) {
        engineer.pressures.resetStint();
        say("pit:done", t("live.vPitDone"), "normal", { score: 40 });
        refuelWarned.current = false; // réarme l'alerte ravitaillement après l'arrêt
        debriefSkip.current = true; // pas de débrief de secteur sur l'out-lap
      }
      prevPitstops.current = player.num_pitstops;

      // ── Fenêtre d'arrêt (carburant / énergie virtuelle) ──────────────────
      if (warmedUp && isRace) {
        for (const ev of engineer.pit.update(pw, player.total_laps, player.num_pitstops, inPits, pitsClosedNow(data))) {
          // La ressource qui limite est nommée, comme dans la réponse (audit M-3).
          if (ev === "box") say("pit:box", t(pw?.limitedBy === "energy" ? "live.vBoxBoxEnergy" : "live.vBoxBox"), "critical");
          else if (ev === "boxClosed") say("pit:boxclosed", t("live.vPitsClosedBox"), "critical");
          else if (ev === "planned") say("pit:planned", t("live.vBoxPlanned"), "normal", { score: 85, retryS: 20 });
          else if (ev === "closing")
            say("pit:closing", t("live.vPitWindowClosing", { lap: pw!.lastLap }), "normal", {
              score: 70,
              retryS: 20,
            });
          else say("pit:open", t("live.vPitWindowOpen", { lap: pw!.lastLap }), "normal", { score: 50, retryS: 20 });
          engineer.lastPitCallLap = player.total_laps;
        }
      }

      // ── Arrêts des rivaux directs (classe) ───────────────────────────────
      if (warmedUp && isRace) {
        const st = useAppStore.getState();
        const loss = effectivePitLoss(data, st.pitLossSeconds, st.pitLaneLoss);
        for (const ev of rivalPits.current.push(data, loss)) {
          const name = radioName(ev.driver);
          const key =
            ev.side === "behind"
              ? "live.vRivalPitBehind"
              : ev.outcome === "behind"
                ? "live.vRivalPitAheadBehind"
                : ev.outcome === "front"
                  ? "live.vRivalPitAheadFront"
                  : "live.vRivalPitAheadClose";
          const callKey = `rivalpit:${ev.driver}:${ev.stops}`;
          if (ev.outcome === "behind" || ev.outcome === "front") callCheck.current.predict(callKey, ev.driver, ev.outcome, player?.num_pitstops ?? 0);
          say(callKey, t(key, { name }), "normal", { score: 55, retryS: 15 });
        }
        callCheck.current.update(data.standings, nowS);
      } else rivalPits.current.push(data, 0); // garde le suivi à jour

      // ── Pneus pris par un rival direct à son arrêt (strategy/overall) ────
      const teamStops = restFresh(data.rest?.stops);
      if (teamStops) {
        for (const ev of rivalTyres.current.update(teamStops, data.standings, restFresh(data.rest?.rivals))) {
          if (!warmedUp || !isRace) continue;
          const name = radioName(ev.driver);
          const key = ev.changed >= 4 ? "live.vRivalTyres4" : ev.changed === 0 ? "live.vRivalTyresNone" : "live.vRivalTyresSome";
          say(`rivaltyres:${ev.driver}`, t(key, { name, n: ev.changed }), "normal", { score: 50, retryS: 20 });
        }
      }
      // ── Stock de pneus neufs (écran de gestion des pneus) ────────────────
      const stockLeft = tyreStock.current.update(restFresh(data.rest?.tires)?.new_tires);
      if (stockLeft != null && warmedUp) {
        say("tyres:stock", t(stockLeft === 0 ? "live.vTyreStockNone" : stockLeft === 4 ? "live.vTyreStockOneSet" : "live.vTyreStockLow", { n: stockLeft }), "normal", { score: 55 });
      }

      // ── Le leader de la classe rentre (registre des arrêts du plateau) ───
      // Tenu à jour à chaque trame ; annonce en course seulement. Si le leader
      // est la voiture juste devant (je suis P2), l'annonce de rival direct
      // ci-dessus en dit déjà plus : on ne double pas.
      const leaderPit = engineer.stints.push(data);
      if (leaderPit && warmedUp && isRace && playerStanding && playerStanding.class_position > 2) {
        const name = radioName(leaderPit.driver);
        const text =
          leaderPit.stintLaps != null && leaderPit.stintLaps >= 3
            ? t("live.vLeaderPitStint", { name, n: leaderPit.stintLaps })
            : t("live.vLeaderPit", { name });
        say(`leaderpit:${leaderPit.driver}:${leaderPit.stop}`, text, "normal", { score: 45, retryS: 15 });
      }

      // ── Dernier tour / mi-course (courses au nombre de tours) ────────────
      if (isRace && warmedUp && !announcedFinal.current && isFinalTimedLap(sc, data.standings)) {
        say("race:final", t("live.vFinalLap"), "normal", { score: 75, moment: "race:final" });
        announcedFinal.current = true;
      }
      if (sc.max_laps > 0 && sc.max_laps < 1000) {
        // Dernier tour : celui où le leader prend le drapeau (une voiture attardée le
        // reçoit avant d'avoir bouclé `max_laps` tours).
        if (!announcedFinal.current && raceLapsLeft(sc, player.total_laps, lapsBehindLeader(data)) === 1) {
          say("race:final", t("live.vFinalLap"), "normal", { score: 75, moment: "race:final" });
          announcedFinal.current = true;
        }
        const half = Math.floor(sc.max_laps / 2);
        if (!announcedHalf.current && half > 0 && player.total_laps === half) {
          say("race:half", t("live.vHalfway"), "chatty", { score: 10 });
          announcedHalf.current = true;
        }
      }

      // ── Batterie hybride ─────────────────────────────────────────────────
      const x = data.extended;
      if (x && x.boost_state > 0 && warmedUp && !inPits) {
        battery.current.tick(x.state_of_charge);
        if (lapDone) {
          for (const ev of battery.current.lap(x.state_of_charge)) {
            if (ev.kind === "critical")
              say("battery:critical", t("live.vBatteryCritical", { soc: Math.round(ev.soc) }), "normal", {
                score: 60,
                cooldownLaps: 15,
              });
            else if (ev.kind === "deficit")
              say("battery:deficit", t("live.vBatteryDeficit", { d: Math.round(ev.perLap) }), "normal", { score: 45 });
            else say("battery:saturated", t("live.vBatterySaturated"), "chatty", { score: 20 });
          }
        }
      }

      // ── Vigie : limiteur ─────────────────────────────────────────────────
      if (tel && warmedUp) {
        const limit = x && x.pit_speed_limit > 0 ? x.pit_speed_limit * 3.6 : null;
        for (const ev of vigie.current.update(
          {
            inPits,
            pitState: player.pit_state,
            limiter: tel.speed_limiter,
            speedKmh: tel.speed_kmh,
            brake: tel.brake,
            throttle: tel.throttle,
            pitLimitKmh: limit,
            inGarage: data.player_in_garage_stall ?? false,
          },
          nowS,
        )) {
          say(`vigie:${ev}`, t(VIGIE_PHRASE[ev]), "critical");
        }
      }

      // ── Ligne d'entrée des stands apprise + rappel à l'approche (réglage) ─
      if (extras.pitEntry && sc.track) {
        if (entryLines.current == null) {
          entryLines.current = {};
          void config
            .get("pit_entry_lines")
            .then((raw) => {
              entryLines.current = { ...parseEntryLines(raw), ...entryLines.current };
              entryTrack.current = ""; // relit la ligne du circuit courant
            })
            .catch(() => {});
        }
        if (entryTrack.current !== sc.track) {
          entryTrack.current = sc.track;
          entryLearner.current.setTrack(entryLines.current[sc.track] ?? null);
          entryReminder.current.reset();
          limiterCount.current.reset();
        }
        const learned = entryLearner.current.observe(data.standings, sc.track_length);
        if (learned != null) {
          entryLines.current = { ...entryLines.current, [sc.track]: learned };
          void config.set("pit_entry_lines", JSON.stringify(entryLines.current)).catch(() => {});
        }
        if (
          tel &&
          warmedUp &&
          playerStanding &&
          entryReminder.current.update({
            requested: player.pit_state === 1,
            inPits,
            lapDist: playerStanding.lap_dist,
            speedMs: tel.speed_kmh / 3.6,
            line: entryLearner.current.line,
            trackLength: sc.track_length,
          })
        ) {
          say("pit:entrySoon", t("live.vPitEntrySoon"), "critical", { ttlMs: 4000 });
        }
        // Décompte jusqu'à la ligne (freinage compris) : « trois, deux, limiteur ».
        const mark =
          tel && warmedUp && playerStanding
            ? limiterCount.current.update({
                requested: player.pit_state === 1,
                inPits,
                limiter: tel.speed_limiter,
                lapDist: playerStanding.lap_dist,
                speedMs: tel.speed_kmh / 3.6,
                decelMs2: Math.max(0, -tel.g_long * 9.80665),
                line: entryLearner.current.line,
                trackLength: sc.track_length,
              })
            : null;
        if (mark) say(`pit:count${mark}`, t(`live.vPitCount${mark}`), "critical", { ttlMs: 1500 });
      }

      // ── Décompte jusqu'à l'emplacement au stand (avec l'entrée des stands) ─
      if (extras.pitEntry && sc.track && tel && playerStanding) {
        if (boxes.current == null) {
          boxes.current = {};
          void config
            .get("pit_boxes")
            .then((raw) => {
              boxes.current = { ...parseBoxes(raw), ...boxes.current };
              boxTrack.current = ""; // relit l'emplacement du circuit courant
            })
            .catch(() => {});
        }
        if (boxTrack.current !== sc.track) {
          boxTrack.current = sc.track;
          boxCount.current.setBox(boxes.current[sc.track] ?? null);
        }
        const box = boxCount.current.update({
          pitState: player.pit_state,
          lapDist: playerStanding.lap_dist,
          speedMs: tel.speed_kmh / 3.6,
          trackLength: sc.track_length,
          gameBox: player.pit_lap_dist,
        });
        if (box.learned != null) {
          boxes.current = { ...boxes.current, [sc.track]: box.learned };
          void config.set("pit_boxes", JSON.stringify(boxes.current)).catch(() => {});
        }
        if (box.mark != null && warmedUp) {
          const key = box.mark === 0 ? "live.vBoxNow" : box.mark === 1 ? "live.vBoxCount1" : `live.vPitCount${box.mark}`;
          say(`box:count${box.mark}`, t(key), "critical", { ttlMs: 1200 });
        }
      }

      // ── Retour en piste après une sortie : voiture qui arrive (réglage) ──
      if (extras.crashCheck && tel && warmedUp && racing && !ghosts && sc.game_phase === 5) {
        if (rejoin.current.update(nowS, data.standings, tel.speed_kmh / 3.6, sc.track_length)) {
          // Hors piste : « avant de retourner sur la piste » ; sur la piste : « avant de te relancer ».
          say("rejoin:wait", t(wheelsOffTrack(tel.wheels) ? "live.vRejoinWaitOff" : "live.vRejoinWait"), "critical", { ttlMs: 3000 });
          const w = rejoin.current.last;
          if (w)
            trace(
              "info",
              `trafic (retour en piste, séance ${sc.session}) : ${w.driver} à ${Math.round(w.behindM)} m derrière, +${Math.round(w.closingMs * 3.6)} km/h, moi ${Math.round(tel.speed_kmh)} km/h à ${Math.round(playerStanding?.lap_dist ?? 0)} m, lui à ${Math.round(w.lapDist)} m`,
            );
        } else if (rejoin.current.goNow) {
          // Après « attends » seulement : la voiture annoncée est passée, la fenêtre est vide.
          say("rejoin:go", t("live.vRejoinGo"), "critical", { ttlMs: 3000 });
          trace("info", `trafic (retour en piste, séance ${sc.session}) : voie libre, « vas-y »`);
        }
      }

      // ── Voitures plus rapides qui arrivent : la classe seule (multiclasse) ─
      if (extras.trafficPredict && tel && warmedUp && racing && !ghosts && !inPits && playerStanding && data.spotter_calibrated && data.approaching?.length) {
        const byId = new Map(data.standings.map((s) => [s.id, s.vehicle_class]));
        // Distance derrière le joueur sur le tour (classement) : écarte les voitures d'une autre portion du circuit.
        const lapById = new Map(data.standings.map((s) => [s.id, s.lap_dist]));
        const L = sc.track_length;
        const behindOnLap = (id: number) => {
          const d = lapById.get(id);
          if (d == null || !(L > 0)) return null;
          let b = playerStanding.lap_dist - d;
          if (b < 0) b += L;
          return b;
        };
        const call = approach.current.update(nowS, data.approaching, (id) => byId.get(id) ?? null, playerStanding.vehicle_class, behindOnLap);
        if (call) {
          const cls = radioClass(call.cls);
          const key = call.count > 1 ? "live.vGroupBehind" : "live.vPassBehind";
          say(`approach:${call.cls}`, t(key, { cls, n: call.count }), "normal", { score: 70, ttlMs: 2500 });
          const f = call.first;
          const who = f ? data.standings.find((x) => x.id === f.id) : undefined;
          trace(
            "info",
            `trafic (${call.count} ${call.cls}, séance ${sc.session}) : ${who?.driver ?? "?"}${who?.in_pits ? " [stands]" : ""} à ${f ? Math.round(-f.lon) : "?"} m derrière (tour : ${f ? Math.round(behindOnLap(f.id) ?? -1) : "?"} m), lat ${f ? f.lat.toFixed(1) : "?"} m, +${f ? Math.round(f.dv * 3.6) : "?"} km/h, dans ${call.etaS.toFixed(1)} s`,
          );
        }
      }

      /** Phrase d'un danger : classe (sinon « voiture »), côté si le sens est appris, virage. */
      const hazardLine = (hz: HazardEvent, where: string | null | undefined): string => {
        const cls = radioClass(hz.cls ?? "");
        const side = trackSide(lateralSign.current.sign, hz.lateral, hz.edge);
        // « En pleine piste » n'a pas de sens pour une voiture hors piste.
        const sideTxt = side && !(side === "middle" && (hz.kind === "offTrack" || hz.offTrack)) ? t(`live.hzSide${side === "left" ? "Left" : side === "right" ? "Right" : "Middle"}`) : "";
        const atTxt = where ? t("live.hzAt", { corner: where }) : "";
        // Ni classe ni côté : les phrases d'origine (peut-être personnalisées par le pilote).
        if (!cls && !sideTxt) {
          const plain = hz.kind === "crash" ? "live.vCrashAhead" : hz.kind === "offTrack" ? "live.vOffTrackAhead" : hz.offTrack ? "live.vHazardOffAhead" : "live.vHazardAhead";
          return t(where ? `${plain}At` : plain, { corner: where ?? "" });
        }
        if (hz.kind === "crash" && !cls) return `${t(where ? "live.vCrashAheadAt" : "live.vCrashAhead", { corner: where ?? "" })}${sideTxt}`;
        const key = hz.kind === "crash" ? "live.vCrashCls" : hz.kind === "offTrack" ? "live.vOffTrackCls" : hz.offTrack ? "live.vHazardClsOff" : "live.vHazardCls";
        return t(key, { cls: cls || t("live.hzCar"), side: sideTxt, at: atTxt });
      };

      // ── Voiture arrêtée devant, sur la piste (réglage) ───────────────────
      if (extras.hazards && tel && warmedUp && racing && !ghosts && sc.game_phase !== 3) {
        lateralSign.current.observe(nowS, data.nearby, data.spotter_calibrated === true, data.standings);
        for (const hz of hazards.current.update(nowS, data.standings, sc.track_length, tel.speed_kmh / 3.6)) {
          const where = cornerNamer.near(hz.atDist, 250);
          const at = (plain: string) => (where ? `${plain}At` : plain);
          if (hz.kind === "stopped" && hz.count > 1) {
            say("hazard:stopped", t(at("live.vHazardGroup"), { corner: where ?? "", n: hz.count }), "critical", { ttlMs: 4000 });
          } else if (hz.kind === "stopped" || hz.kind === "crash" || hz.kind === "offTrack") {
            say(`hazard:${hz.kind === "stopped" ? "stopped" : hz.kind === "crash" ? "crash" : "off"}`, hazardLine(hz, where), "critical", { ttlMs: hz.kind === "offTrack" ? 3000 : 4000 });
          } else {
            say("hazard:clear", t(at("live.vHazardClear"), { corner: where ?? "" }), "normal", { score: 65, ttlMs: 6000 });
          }
        }
      }

      // ── Contresens et jaune par secteur, déduits des positions ────────────
      // Le jeu ne publie pas de jaune local fiable (`sectorFlags.ts`) et ne dit le
      // contresens qu'au joueur, par un message texte : on les lit sur le classement.
      if (sc.track_length > 0 && (extras.hazards || extras.gameWarnings)) {
        // Horloge de la séance du jeu : figée quand le jeu l'est (sortie vers les menus).
        const inc = incidents.current.update(sc.session_time, data.standings, sc.track_length, data.sector_dists ?? [], sc.game_phase === 5);
        for (const w of inc.wrongWay) {
          if (w.isPlayer) {
            // Même clé que le message « Wrong Way » du jeu : jamais dit deux fois.
            if (extras.gameWarnings) say("msg:wrongWay", t("live.vWrongWay"), "critical", { score: 70, cooldownS: 20 });
          } else if (extras.hazards && racing && !inPits) {
            const where = cornerNamer.near(w.atDist, 250);
            say(
              "hazard:wrongWay",
              where ? t("live.vWrongWayCarAt", { corner: where }) : t("live.vWrongWayCar"),
              "critical",
              { ttlMs: 5000, cooldownS: 15 },
            );
          }
        }
        if (extras.hazards && racing) {
          for (const e of inc.sectors) {
            // Jaune de secteur près d'une épave déjà annoncée (plus précisément) : on se tait.
            if (e.kind === "yellow" && hazards.current.announcedNear(e.atDist, nowS, sc.track_length)) continue;
            if (e.kind === "yellow") {
              const where = cornerNamer.near(e.atDist, 250);
              say(
                `sector:yellow:${e.sector}`,
                where ? t("live.vSectorYellowAt", { n: e.sector, corner: where }) : t("live.vSectorYellow", { n: e.sector }),
                "critical",
                { ttlMs: 6000 },
              );
            } else {
              say(`sector:clear:${e.sector}`, t("live.vSectorClear", { n: e.sector }), "normal", { ttlMs: 8000 });
            }
          }
        }
      }

      // ── Sortie du garage (essais, qualif) : manque net d'essence ou d'énergie ─
      if (tel && garageExit.current.update(nowS, data.player_in_garage_stall ?? false, isRace)) {
        const short = garageFuelShort({
          rangeLaps: pw?.rangeLaps ?? null,
          limitedBy: pw?.limitedBy ?? "fuel",
          sessionLapsLeft: strat?.sessionLapsLeft ?? null,
          consumptionKnown: !!strat,
        });
        if (short) {
          const n = String(short.laps);
          say("pit:garageFuel", t(short.kind === "energy" ? "live.vGarageEnergyShort" : "live.vGarageFuelShort", { n }), "normal", { score: 70 });
          trace("info", `sortie du garage : autonomie ${n} tours (${short.kind}), séance ${sc.session}`);
        }
      }

      // ── Tour de formation : briefing ─────────────────────────────────────
      if (isRace && sc.game_phase === 3 && clockRunning.current && !formationSaid.current && tel && tel.fuel > 0) {
        formationSaid.current = true;
        say("formation", t("live.vFormation", { fuel: Math.round(tel.fuel) }), "normal", { score: 50, moment: "formation" });
        const slot = gridSlot(data.standings);
        if (slot) {
          say("grid:slot", slot.c != null ? t("live.vGridSlotClass", { p: slot.p, c: slot.c }) : t("live.vGridSlot", { p: slot.p }), "normal", {
            score: 55,
            moment: "formation",
          });
        }
        // Brief de grille : carburant juste, setup non enregistré ou de qualif, roue basse.
        const brief = gridBrief({
          strat,
          fuelL: tel.fuel,
          reserveLaps: useAppStore.getState().fuelReserveLaps,
          setup: restFresh(data.rest?.setup),
          wheels: tel.wheels,
        });
        for (const b of brief) {
          const text =
            b.kind === "fuelTight"
              ? t("live.vGridFuelTight")
              : b.kind === "fuelShort"
                ? t("live.vGridFuelShort", { n: b.laps })
                : b.kind === "setupUnsaved"
                  ? t("live.vGridSetupUnsaved")
                  : b.kind === "setupQuali"
                    ? t("live.vGridSetupQuali")
                    : t("live.vGridLowWheel", { wheel: t(`live.wheelVoice.${WHEEL_KEYS[b.wheel]}`), n: b.kpa });
          say(`grid:${b.kind}`, text, "normal", { score: 60, moment: "formation" });
        }
      }

      // ── Ton « pousse / gère » + posture de fin de course ─────────────────
      const raceFraction = !isRace
        ? null
        : sc.end_et > 0
          ? Math.min(1, sc.session_time / sc.end_et)
          : sc.max_laps > 0 && sc.max_laps < 1000
            ? Math.min(1, player.total_laps / sc.max_laps)
            : null;
      const neighborGap = (dir: -1 | 1) => {
        if (!playerStanding) return Infinity;
        const nb = data.standings.find(
          (s) => s.vehicle_class === playerStanding.vehicle_class && s.class_position === playerStanding.class_position + dir,
        );
        return (nb ? gapWith(playerStanding, nb, data.standings, sc.track_length) : null) ?? Infinity;
      };
      nearestGap = Math.min(neighborGap(-1), neighborGap(1));
      const level = tone.current.update(
        {
          mech:
            !!tel &&
            (tel.overheating ||
              tel.wheels.some((w) => w.flat || w.detached) ||
              (lastDamageAt.current > 0 && now - lastDamageAt.current < 60000)),
          fuelCritical: !!pw?.required && pw.rangeLaps <= BOX_CRITICAL_LAPS,
          batteryCritical: !!x && x.boost_state > 0 && x.state_of_charge < CRITICAL_PCT,
          tyreOverheat: tyreHot.current.since > 0 && now - tyreHot.current.since >= 10000,
          pathWetness: weather?.path_wetness_avg ?? 0,
          minWear: minWear > 0 ? minWear : 100,
          battle: racing && !inPits && nearestGap <= BATTLE_GAP_S,
          raceFraction,
          isRace,
        },
        nowS,
      );
      setSharedTone(full ? "normal" : level);
      if (level === "attaque" && raceFraction != null && raceFraction >= 0.8 && !postureSaid.current && !inPits) {
        postureSaid.current = true;
        say("posture:attack", t("live.vPostureAttack"), "chatty", { score: 25 });
      }

      // ── Essence qui lâchera avant l'énergie virtuelle (réglage) ──────────
      if (extras.fuelEnergy && lapDone && isRace && warmedUp && !inPits && tel) {
        const ve = data.extended?.virtual_energy ?? 0;
        const perE = energyPerLap(data);
        const eLaps = ve > 0 && perE ? ve / perE : null;
        if (fuelEnergy.current.lap(tel.fuel_laps_remaining, eLaps, player.num_pitstops)) {
          say("fuel:beforeEnergy", t("live.vFuelBeforeEnergy"), "normal", { score: 75 });
        }
      }

      // ── Secteurs contre le rival direct le plus proche (course) ──────────
      if (extras.rivalNames && isRace && lapDone && warmedUp && playerStanding && !inPits) {
        const duel = sectorDuel.current.lap(player.total_laps, data.standings, playerStanding, sc.track_length);
        if (duel) {
          const v = { name: radioName(duel.rival.driver), sa: duel.gain?.s, a: duel.gain?.tenths, sb: duel.loss?.s, b: duel.loss?.tenths };
          const key = duel.gain && duel.loss ? "live.vSectorDuelBoth" : duel.gain ? "live.vSectorDuelGain" : "live.vSectorDuelLoss";
          say("sector:duel", t(key, v), "chatty", { score: 30 });
        }
      }

      // ── Qualif / essais : tour annulé, pneus prêts pour le tour lancé ────
      if (!isRace && tel && warmedUp && racing) {
        if (inPits) lapCancelGate.current.newStint();
        const cancelledLap = lapCancel.current.update(player.total_laps, player.count_lap_flag, inPits, nowS, playerStanding?.lap_dist ?? 0);
        if (cancelledLap != null && lapCancelGate.current.onCancelled(cancelledLap, outLap.current)) {
          say("lap:cancelled", t("live.vLapCancelled"), "normal", { score: 70, ttlMs: 8000 });
        }
        const onWets = isWetCompound(tel.front_compound) || isWetCompound(tel.rear_compound);
        const carcass = tel.wheels.map((w) => w.temp).filter((x) => x > 0 && x < 250);
        if (!onWets && tyresReady.current.update(carcass, inPits)) {
          say("tyres:ready", t("live.vTyresReady"), "normal", { score: 55, ttlMs: 10000 });
        }
      }

      // ── Ratio d'essence du menu des stands (voitures à énergie virtuelle) ─
      // Mesure essence / énergie tour par tour ; sur la grille (mesure gardée de la
      // séance d'avant) puis à chaque tour, un ratio trop bas est signalé et, si les
      // écritures dans le jeu sont permises, le bon réglage est proposé (« dis oui »).
      if (extras.fuelEnergy && tel && warmedUp && isRace) {
        const rc = ratioCaller.current;
        const ve = data.extended?.virtual_energy ?? 0;
        const combo = `${playerStanding?.vehicle_name ?? ""}|${sc.track}`;
        if (inPits) rc.meter.rebase();
        else if (lapDone && ve > 0) {
          rc.meter.lap(tel.fuel, tel.fuel_capacity, ve);
          const km = rc.meter.k;
          if (km != null) saveRatio(combo, km);
        }
        // Une question à la fois : les pneus du départ passent avant le ratio.
        const grid = (sc.game_phase === 3 || sc.game_phase === 4) && clockRunning.current && !rc.gridDone && !startTyreOffer.current && !start;
        if (ve > 0 && !inPits && (grid || lapDone)) {
          if (grid) rc.gridDone = true;
          const line = findRatioLine(pitScreen(data.rest)?.pit_menu);
          const k = rc.meter.k ?? loadRatio(combo);
          const v = rc.check(line?.ratio ?? null, k);
          if (v && line && k != null) {
            const perE = energyPerLap(data);
            const short = v.kind === "low" && perE ? lapsShort(v.menu, k, 1 / perE) : 0;
            const menuTxt = fmtRatio(v.menu, lang);
            const needTxt = fmtRatio(v.need, lang);
            if (v.kind === "low")
              say("ratio:low", t(short >= 1 ? "live.vRatioLowLaps" : "live.vRatioLow", { menu: menuTxt, need: needTxt, n: short }), "normal", {
                score: 80,
                retryS: 30,
              });
            else say("ratio:high", t("live.vRatioHigh", { menu: menuTxt, need: needTxt }), "chatty", { score: 35 });
            if (useAppStore.getState().gameWrites && (v.kind === "low" || !grid)) {
              const lap = player.total_laps;
              void liveApi
                .pitMenu()
                .then((menu) => {
                  const item = menu.find((m) => m.name === line.name) ?? menu.find((m) => /ratio/i.test(m.name));
                  const idx = item ? pickRatioOption(item.options, v.need) : null;
                  // Un ordre du pilote attend son « oui » : ne pas prendre sa place.
                  if (!item || idx == null || idx === item.current || pilotOrdering()) return;
                  const shown = fmtRatio(Number(item.options[idx].replace(",", ".")) || v.need, lang);
                  // Ouvert seulement quand la question est vraiment dite (`onHeard` plus bas) :
                  // une question retenue par l'arbitre laissait un ordre que le pilote ignorait.
                  ratioOffer.current = { changes: [{ name: item.name, index: idx, label: t("live.ratioLabel", { v: shown }) }], lap };
                  lateSays.current.push({ key: "ratio:ask", text: t("live.vRatioAsk", { v: shown }), prio: "normal", score: 70 });
                })
                .catch(() => {});
            }
          }
        }
      }

      // ── Points réguliers demandés à la voix (« mon écart à chaque tour ») ─
      if (extras.lapReports && lapDone && warmedUp && !inPits && engineer.lapReports.size) {
        const st = useAppStore.getState();
        for (const topic of engineer.lapReports.due(player.total_laps)) {
          const text = answerIntent(topic, data, t, {
            pitLossSec: effectivePitLoss(data, st.pitLossSeconds, st.pitLaneLoss),
            fuelReserveLaps: st.fuelReserveLaps,
            classPositions: st.classPositions,
            pressureUnit: st.pressureUnit,
          });
          if (text) say(`sub:${topic}`, text, "normal", { score: 65, retryS: 15 });
        }
      }

      // ── Essai de réglage : verdict au tour où il tombe, hors course (réglage « setupTrial ») ─
      if (extras.setupTrial && lapDone && warmedUp && !inPits && !isRace) {
        const ch = useChassisStore.getState();
        const text = trialSay.current.next(t, ch.trial, ch.effects);
        if (text) say("setupTrial", text, "normal", { score: 60, retryS: 20 });
      }

      // ── Le coach IA parle de lui-même (réglage) : à la ligne, sur un fait mesuré ─
      if (lapDone) {
        const st = useAppStore.getState();
        if (inPits) remarks.current.pit();
        else if (player.last_lap_time > 0) {
          const sp = scopedPosition(data.standings, st.classPositions, sc.track_length);
          const near = (s: LiveData["standings"][number] | null, gap: number | null) => (s && gap != null ? { id: String(s.id ?? s.driver), gap } : null);
          remarks.current.push({
            lap: player.total_laps,
            time: player.last_lap_time,
            ahead: isRace ? near(sp?.ahead ?? null, sp?.gapAhead ?? null) : null,
            behind: isRace ? near(sp?.behind ?? null, sp?.gapBehind ?? null) : null,
          });
        }
        const target = st.aiRemarks && st.aiCoachEnabled && !safetyOnly ? resolveVoiceTarget(st) : null;
        const { provider, model, apiKey } = target ?? {};
        const quali = sc.session >= 5 && sc.session <= 8;
        const facts =
          provider && model && (!provider.needsKey || apiKey) && warmedUp && !inPits && !quali && !(player.finish_status ?? 0)
            ? remarks.current.due(nowS, player.total_laps, coachRecentDiagnostics(), (d) => diagLine(d, (uid) => cornerNamer.labelForUid(uid)))
            : [];
        if (provider && model && facts.length) {
          remarks.current.called(nowS, player.total_laps, facts);
          const here = `${sc.track}|${sc.session}`;
          const askedAt = performance.now();
          const ctx = remarkContext({
            facts,
            data,
            classScope: st.classPositions,
            notes: notesBlock(coachNotes.here(sc.track, playerStanding?.vehicle_class ?? "")),
            said: spokenHistory.recent(180_000, Date.now()),
          });
          void askCoachRemark({ provider, model, apiKey: apiKey ?? "", lang, contextText: ctx, task: REMARK_TASK })
            .then((answer) => {
              const text = remarkToSay(answer, ctx, data, st.classPositions, lang);
              const late = performance.now() - askedAt > REMARK_MAX_MS || here !== `${lastTrack.current}|${prevSessionKind.current}`;
              trace("info", `remarque IA (${facts.map((f) => f.key).join(", ")}) : ${late ? "trop tardive" : text ? `« ${text} »` : "silence"}`);
              if (text && !late)
                lateSays.current.push({ key: "ai:remark", text, prio: "chatty", score: 20, ttlMs: 8000, fill: (d) => fillSlots(text, slotValues(d, st.classPositions)) });
            })
            .catch((e) => trace("warn", `remarque IA en échec : ${String(e).slice(0, 120)}`));
        }
      }

      // ── Alertes « préviens-moi » posées au push-to-talk ──────────────────
      for (const w of engineer.watches.evaluate(data, effRange, useAppStore.getState().classPositions)) {
        say(`watch:${w.id}`, t("live.vWatchFired", { what: watchText(t, w.cond, "fire") }), "normal", {
          score: 80,
          retryS: 15,
        });
      }
      // ── Consigne « s'il pleut, pneus pluie » : reposée, écrite après le « oui » ──
      const plan = engineer.plans.due(data, nowS, pilotOrdering() || player?.pit_state === 3 || notAtWheel(data));
      if (plan) {
        const st = useAppStore.getState();
        const lap = player?.total_laps ?? 0;
        trace("info", `consigne : condition « ${plan.cond} » arrivée`);
        void preparePlanOffer(plan, data, t as unknown as TFunction, { gameWrites: st.gameWrites, reserveLaps: st.fuelReserveLaps }).then((offer) => {
          // Le pilote vient de donner un ordre : la consigne attend son tour.
          if (pilotOrdering()) return;
          planOffer.current = { ...offer, lap };
          lateSays.current.push({ key: offer.key, text: offer.text, prio: "normal", score: 85, ttlMs: 20000 });
        });
      }
    }

    // ── Surchauffe moteur — front montant ────────────────────────────────────
    if (warmedUp && tel?.overheating && !overheatWarned.current) {
      say("mech:overheat", t("live.vOverheat"), "critical");
      overheatWarned.current = true;
    } else if (tel && !tel.overheating) {
      overheatWarned.current = false;
    }

    // ── Dégâts importants — bond soudain (> 10 points) ───────────────────────
    const dmg = tel?.damage_total ?? 0;
    if (dmgLatch.current.damage.update(dmg - prevDamage.current > 10, now) && warmedUp) {
      say("mech:damage", t("live.vDamage"), "critical");
      contactVerdict.current.noteAlert();
      lastDamageAt.current = now;
      engineer.policy.noteCrash(nowS); // calme de sécurité après le choc
      engineer.cripple.noteCrash(nowS);
      tyreEv.current.noteCrash(nowS);
    }
    prevDamage.current = dmg;

    // ── Voiture hors d'état de se battre : trafic, spotter et écarts se taisent ──
    if (
      tel &&
      warmedUp &&
      engineer.cripple.update({
        nowS,
        damage: dmg,
        wheelOff: tel.wheels.some((w) => w.detached),
        speedKmh: tel.speed_kmh,
        inPits,
      })
    ) {
      trace("info", `hors course (${engineer.cripple.reason}) : dégâts ${Math.round(dmg)}, ${Math.round(tel.speed_kmh)} km/h`);
      say("mech:crippled", t("live.vCrippled"), "normal", { score: 80 });
    }

    // ── Pneus sales, nouvelles du pilote après un choc ───────────────────────
    if (tel && warmedUp) {
      // Au stand au sens large : classement, état de stand du jeu (entrée, arrêt, sortie),
      // garage ou limiteur. Une voiture qui s'arrête au stand n'est pas « arrêtée après un choc ».
      const ps = player?.pit_state ?? playerStanding?.pit_state ?? 0;
      const inPitsNow =
        (playerStanding?.in_pits ?? false) ||
        !!playerStanding?.in_garage ||
        !!data.player_in_garage_stall ||
        (ps >= 2 && ps <= 4) ||
        tel.speed_limiter;
      for (const ev of tyreEv.current.update(nowS, tel.wheels, tel.speed_kmh, inPitsNow, tel.brake)) {
        if (ev.kind === "dirty" && extras.tyreEvents) say("dirt", t("live.vTyresDirty"), "normal", { score: 55, ttlMs: 5000 });
        else if (ev.kind === "crashCheck" && extras.crashCheck) say("crash:check", t("live.vCrashCheck"), "normal", { score: 85 });
        else if (ev.kind === "crashResume" && extras.crashCheck) say("crash:resume", t("live.vCrashResume"), "chatty", { score: 30 });
      }
    }

    // ── Réveil radio (heure du PC) ───────────────────────────────────────────
    for (const a of engineer.alarms.due(Date.now())) {
      say(`alarm:${a.at}`, t("live.vAlarm", { label: a.label }), "normal", { score: 95, retryS: 30 });
    }

    // ── Alertes pneus / freins / moteur (télémétrie) ─────────────────────────
    // Suspendues pendant le warm-up (valeurs non stabilisées au départ).
    if (tel && warmedUp) {
      // Crevaison / roue arrachée : la roue est nommée quand une seule est touchée
      // (le jeu le donne roue par roue), sinon la phrase générale.
      const oneWheel = (hit: boolean[]) => (hit.filter(Boolean).length === 1 ? hit.indexOf(true) : -1);
      const flats = tel.wheels.map((w) => w.flat);
      if (dmgLatch.current.puncture.update(flats.some(Boolean), now)) {
        contactVerdict.current.noteAlert();
        const i = oneWheel(flats);
        say(
          "mech:puncture",
          i >= 0 ? t("live.vPunctureWheel", { wheel: t(`live.wheelVoice.${WHEEL_KEYS[i]}`) }) : t("live.vPuncture"),
          "critical",
        );
      }
      const gone = tel.wheels.map((w) => w.detached);
      if (dmgLatch.current.detached.update(gone.some(Boolean), now)) {
        contactVerdict.current.noteAlert();
        const i = oneWheel(gone);
        say(
          "mech:detached",
          i >= 0 ? t("live.vWheelDetachedWheel", { wheel: t(`live.wheelVoice.${WHEEL_KEYS[i]}`) }) : t("live.vWheelDetached"),
          "critical",
        );
      }
      // ── Verdict après un contact : rien de cassé, dégâts légers ────────────
      const pitField = data.rest?.pit;
      const verdict = contactVerdict.current.update(
        nowS,
        {
          dent: dmg,
          suspension: susp,
          aero,
          wheels: tel.wheels.filter((w) => w.flat || w.detached).length,
          ageS: pitField?.state === "fresh" && pitField.age_ms != null ? pitField.age_ms / 1000 : null,
        },
        inPits,
      );
      if (verdict && extras.crashCheck) {
        const text =
          verdict === "heavy"
            ? damageReport(data, t, false)
            : t(verdict === "light" ? "live.vContactLight" : verdict === "noMore" ? "live.vContactNoMore" : "live.vContactOk");
        say("contact:verdict", text, "normal", { score: verdict === "heavy" ? 70 : 50, ttlMs: 10000 });
      }
      // Pneus en surchauffe : seuil tenu ≥ 10 s, puis silence 2 min (anti-spam).
      const tyreTemps = tel.wheels.map((w) => w.temp).filter((x) => x > 0 && x < 250);
      const maxTyre = tyreTemps.length ? Math.max(...tyreTemps) : 0;
      if (sustainedAlert(tyreHot.current, maxTyre > 115, now, 10000, 120000)) {
        say("tyres:hot", t("live.vTyreOverheat"), "normal", { score: 55 });
      }
      const brakeTemps = tel.wheels.map((w) => w.brake_temp).filter((x) => x > 0);
      const maxBrake = brakeTemps.length ? Math.max(...brakeTemps) : 0;
      if (full) {
        // Débit Complet (historique) : seuil instantané tenu ≥ 6 s, silence 2 min.
        if (sustainedAlert(brakeHot.current, maxBrake > BRAKE_HOT_C, now, 6000, 120000)) {
          say("mech:brakes", t("live.vBrakeOverheat"), "critical");
        }
      } else if (!inPits) {
        // Débit Ingénieur : surchauffe jugée par essieu, sur la médiane de chaque
        // tour, confirmée deux tours de suite (voir `BrakeAxleWatcher`, au passage
        // de la ligne).
        engineer.brakeAxles.frame(tel.wheels.map((w) => w.brake_temp));
      }
      // Température d'eau / d'huile élevée.
      const engineHot = tel.water_temp > 110 || tel.oil_temp > 140;
      if (engineHot && !engineTempWarned.current) {
        say("mech:engine", t("live.vEngineTemp"), "normal", { score: 60 });
        engineTempWarned.current = true;
      } else if (tel.water_temp > 0 && tel.water_temp < 105 && tel.oil_temp < 130) {
        engineTempWarned.current = false;
      }
    }

    // ── Jour / nuit, phares, gomme de la piste (LMU : `mTimeOfDay`, `mTrackGripLevel`) ──
    if (tel && warmedUp) {
      const dl = daylight.current.update(data.extended?.time_of_day, nowS);
      if (dl) say("weather:daylight", t(dl === "nightfall" ? "live.vNightfall" : "live.vDaybreak"), "normal", { score: 45, retryS: 60 });
      const lightsOff = headlightWatch.current.update({
        nowS,
        lap: lapNow,
        night: daylight.current.night,
        headlights: tel.headlights,
        speedKmh: tel.speed_kmh,
        inPits,
      });
      if (lightsOff) say("vigie:headlights", t("live.vHeadlightsNight"), "normal", { score: 75, cooldownS: 30 });
      if (headlightFlash.current.update({ nowS, headlights: tel.headlights, speedKmh: tel.speed_kmh, inPits })) {
        say("vigie:flash", t("live.vHeadlightFlash"), "normal", { score: 70 });
      }
      const rb = rubber.current.update(data.extended?.track_grip_level, nowS);
      if (rb && !inPits) {
        say("track:rubber", t(rb === "up" ? "live.vRubberUp" : rb === "down" ? "live.vRubberDown" : "live.vRubberGreen"), "normal", { score: 35 });
      }
    }

    // ── Météo — début de pluie / piste qui sèche / pluie qui s'intensifie ────
    if (weather) {
      // Piste glissante puis mouillée (humidité de la trajectoire, pas la pluie qui tombe).
      const grip = trackGrip.current.update(weather.path_wetness_avg ?? 0);
      if (grip) say("weather:grip", t(grip === "wet" ? "live.vTrackWet" : "live.vTrackSlippery"), "normal", { score: 65, repeatS: RAIN_REPEAT_S });
      const wet = weather.rain > 0.1;
      if (rainWet.current !== null && wet !== rainWet.current) {
        say("weather:rain", wet ? t("live.vRainStart") : t("live.vRainStop"), "normal", { score: 60, repeatS: RAIN_REPEAT_S });
      }
      rainWet.current = wet;
      if (weather.rain > 0.5 && !rainHeavy.current) {
        say("weather:heavy", t("live.vRainHeavier"), "normal", { score: 55, repeatS: RAIN_REPEAT_S });
        rainHeavy.current = true;
      } else if (weather.rain < 0.3) {
        rainHeavy.current = false;
      }

      // Prévision : celle du jeu (pont REST) si fraîche et cohérente avec l'air
      // mesuré, sinon le `.wet` validé une fois contre la mesure. Annoncée à
      // ≤ 20 min de la pluie probable et rappelée à ≤ 5 min.
      const f = engineer.forecast;
      const key = wetSession(sc.session);
      if (sc.end_et > 0 && warmedUp) {
        if (f && key && f.data[key] && !engineer.forecastValid) {
          const frac = Math.min(1, sc.session_time / sc.end_et);
          // En ligne, le `.wet` local est celui du solo : jamais validé (forecastGuard.ts).
          engineer.forecastValid = !isOnlineSession(data) && consistentWithLive(f.data[key]!, frac, weather.air_temp);
        }
        const fc = currentForecast(data);
        if (fc?.rain) {
          const { inS, chance } = fc.rain;
          const fcKey = data.rest_used?.forecast === "possible" ? "live.vRainForecastPossible" : "live.vRainForecast";
          const txt = t(fcKey, { pct: chance, when: whenMinutes(t, inS) });
          if (inS <= 300 && !forecastSaid.current.soon) {
            forecastSaid.current = { ...forecastSaid.current, first: true, soon: true };
            say("forecast:soon", txt, "normal", { score: 60, retryS: 30 });
          } else if (inS <= 1200 && !forecastSaid.current.first) {
            forecastSaid.current.first = true;
            say("forecast:first", txt, "normal", { score: 50, retryS: 30 });
          }
        }
        // Fin de la pluie prévue : annoncée une fois, à ≤ 20 min.
        if (fc?.end && fc.end.inS <= 1200 && !forecastSaid.current.end) {
          forecastSaid.current.end = true;
          say("forecast:end", t("live.vRainEnd", { when: whenMinutes(t, fc.end.inS) }), "normal", { score: 50, retryS: 30 });
        }
      }
    }

    // ── Analyses de séance (useRaceInsights) : falaise, tête-à-queue, arrêt, duel ──
    if (warmedUp && player) {
      const ins = useInsightsStore.getState();
      const said = insightsSaid.current;
      // Falaise des pneus : une fois par relais.
      if (ins.deg?.cliffLap != null && ins.stint !== said.cliffStint && ins.deg.cliffLossS != null) {
        said.cliffStint = ins.stint;
        say("insights:cliff", t("live.vTyreCliff", { s: ins.deg.cliffLossS.toFixed(1) }), "normal", { score: 60, retryS: 60 });
      }
      // Cause du tête-à-queue : dite une fois, si elle est récente.
      const spin = ins.spins.at(-1);
      if (spin && spin.id > said.spin) {
        said.spin = spin.id;
        if (said.spin > 0 && sc.session_time - spin.t < 20) {
          const where = cornerNamer.near(spin.dist);
          const c = spin.cause;
          const text = where
            ? t(c === "brake" ? "live.vSpinBrakeAt" : c === "lift" ? "live.vSpinLiftAt" : c === "power" ? "live.vSpinPowerAt" : "live.vSpinSpeedAt", { corner: where })
            : t(c === "brake" ? "live.vSpinBrake" : c === "lift" ? "live.vSpinLift" : c === "power" ? "live.vSpinPower" : "live.vSpinSpeed");
          say("insights:spin", text, "normal", { score: 55, retryS: 30 });
        }
      }
      // Arrêt : pneus demandés non changés (ou l'inverse).
      if (ins.stop && ins.stop.id > said.stop) {
        said.stop = ins.stop.id;
        if (ins.stop.missed.length) {
          const wheels = ins.stop.missed.map((i) => t(`live.wheelVoice.${["fl", "fr", "rl", "rr"][i]}`)).join(", ");
          say("insights:stop", t("live.vStopTyreMissed", { wheels }), "normal", { score: 80, retryS: 20 });
        }
      }
      // Duel par zones : un conseil par rival, au plus tous les 5 tours, en course.
      const duel = ins.duel;
      if (isRace && duel?.lose && duel.laps >= 2) {
        const key = String(duel.rivalId);
        if (key !== said.duelKey || lapNow - said.duelLap >= 5) {
          said.duelKey = key;
          said.duelLap = lapNow;
          const where = cornerNamer.near(duel.lose.dist, 250);
          say(
            "insights:duel",
            t(where ? "live.vDuelZoneAt" : "live.vDuelZone", { s: duel.lose.s.toFixed(1), corner: where ?? "", name: duel.rival }),
            "chatty",
            { score: 30, retryS: 60, ttlMs: 30000 },
          );
        }
      }
    }

    // ── Meilleur temps de la session — détenteur annoncé à chaque amélioration ─
    // (un autre pilote : au plus une fois par minute — en essais, le record tombe
    // sans arrêt ; le tien est toujours dit). En multiclasse avec « Positions
    // annoncées dans la classe », le meilleur temps de ta classe : celui du
    // général est presque toujours celui de la classe la plus rapide.
    // Seul de ta classe : celui du général, « meilleur temps de ta classe » serait toujours le tien.
    const fastestCls = scopeClass(data.standings, classPositions);
    if (fastestCls !== prevFastestScope.current) {
      prevFastestScope.current = fastestCls;
      prevFastest.current = 0;
    }
    let fastest = 0;
    let fastestDriver = "";
    for (const s of data.standings) {
      if (fastestCls != null && s.vehicle_class !== fastestCls) continue;
      if (s.best_lap_time > 0 && (fastest === 0 || s.best_lap_time < fastest)) {
        fastest = s.best_lap_time;
        fastestDriver = s.driver;
      }
    }
    if (fastest > 0) {
      const improved =
        prevFastest.current <= 0 || fastest < prevFastest.current - 0.001;
      if (improved) {
        const tv = fmtLapVoice(fastest, t, tenth);
        const isPlayer = !!player && fastestDriver === player.driver;
        // Seul ou premier à signer un temps : le chrono de l'out-lap n'est pas un meilleur temps.
        if (isPlayer) {
          if (!lastLapWasOut.current)
            say("fastest:me", t(fastestCls != null ? "live.vFastestYouClass" : "live.vFastestYou", { time: tv }), "chatty", {
              score: 30,
              exempt: true,
            });
        } else
          say(
            "fastest",
            t(fastestCls != null ? "live.vFastestClass" : "live.vFastest", { driver: radioName(fastestDriver), time: tv }),
            "chatty",
            full ? { score: 12 } : { score: 12, cooldownS: 60 },
          );
      }
      prevFastest.current = fastest;
    }

    // ── Temps restant (courses au temps : mEndET défini) ─────────────────────
    // Annoncé seulement après **1 tour bouclé** (valeurs résiduelles au départ).
    if (
      warmedUp &&
      isRace &&
      player &&
      player.total_laps >= 1 &&
      sc.end_et > 0 &&
      sc.end_et > sc.session_time
    ) {
      const remaining = sc.end_et - sc.session_time;
      // 1re lecture (course rejointe en cours, ou départ) : le palier part du temps
      // courant, sans annonce — pas de « 5 minutes » à 4 minutes de la fin.
      if (timeBucket.current === 99999 && remaining <= 600)
        timeBucket.current = remaining > 300 ? 600 : remaining > 60 ? 300 : 60;
      if (remaining > 0) {
        if (remaining <= 60 && timeBucket.current > 60) {
          say("time:1", t("live.vLastMinute"), "normal", { score: 70 });
          timeBucket.current = 60;
        } else if (remaining <= 300 && timeBucket.current > 300) {
          say("time:5", t("live.vTimeRemaining", { min: 5 }), "normal", { score: 50, retryS: 20 });
          timeBucket.current = 300;
        } else if (remaining <= 600 && timeBucket.current > 600) {
          say("time:10", t("live.vTimeRemaining", { min: 10 }), "normal", { score: 45, retryS: 20 });
          timeBucket.current = 600;
        }
      }
    }

    // ── Ravitaillement nécessaire pour finir ─────────────────────────────────
    if (player && isRace && player.total_laps >= 1) {
      // La marge de fin s'ajoute à ce qu'on remet ; seule, elle ne demande pas d'arrêt (D-103).
      const short = strat?.fuelToAdd != null ? strat.fuelToAdd - (strat.finishMarginLaps ?? 0) * strat.fuelPerLap : 0;
      if (short > 0.5 && !refuelWarned.current) {
        say("fuel:refuel", t("live.vRefuelNeeded"), "normal", { score: 50, retryS: 20 });
        refuelWarned.current = true;
      }
    }

    // ── Grille, tendance de rythme, bilan au damier, mémoire du circuit ─────
    // Temps au millième, comme à l'écran (1:33.922) — demande du pilote, 2026-12-09.
    const lapVoice = (s: number) => fmtLapVoice(s, t);
    const pickPart = (k: string, x: string) => variants.current.pick(k, x);
    const finishStatus = playerStanding?.finish_status ?? player?.finish_status ?? 0;
    // Places de départ (classe et général) : seulement si la grille a été vue (tour 0).
    if (isRace && lapNow === 0 && finishStatus === 0) startGrid.current = gridStart(data.standings) ?? startGrid.current;
    raceSeen.current.frame(now, isRace && lapNow >= 1 && finishStatus === 0);
    if (finishStatus !== 2) saveCheck.current = "none";
    pace.current.push(data.standings);
    if (paceOutlookRadio && isRace && warmedUp && !inPits && lapNow !== paceLap.current) {
      paceLap.current = lapNow;
      const c = pace.current.call(data.standings, lapNow, strat?.sessionLapsLeft ?? null, weather?.rain ?? 0, sc.track_length);
      if (c?.kind === "climbing")
        say("pos:pace", t("live.vPaceClimbing", { d: c.perLap.toFixed(1), name: radioName(c.driver) }), "chatty", { score: 25 });
      else if (c?.kind === "holding") say("pos:pace", t("live.vPaceHolding"), "chatty", { score: 20 });
    }
    // Bilan au damier : une fois, et seulement si la course a été vue rouler (pas en
    // ouvrant l'app sur une course déjà finie).
    // Sauvegarder (ou recharger) une course LMU en plein milieu fait passer le joueur en
    // « abandon » : avant de le dire, on regarde si le jeu vient d'écrire une sauvegarde de
    // cette voiture (`UserData/Saves`). Sauvegarde récente non marquée abandon = on se tait.
    const dnfToCheck =
      debriefRadio && isRace && finishStatus === 2 && raceSeen.current.seen && !debriefSaid.current && player != null;
    // Deux lectures au plus, espacées : le jeu peut écrire le fichier juste après le statut.
    if (dnfToCheck && (saveCheck.current === "none" || (saveCheck.current === "retry" && now >= saveRetryAt.current))) {
      if (!lmuPath) saveCheck.current = "dnf";
      else {
        const attempt = saveCheck.current === "none" ? 0 : 1;
        saveCheck.current = "pending";
        const settle = (sv: { retired?: boolean | null } | null) => {
          if (saveCheck.current !== "pending") return;
          saveRetryAt.current = now + SAVE_RETRY_MS;
          saveCheck.current = saveVerdict(sv, attempt);
        };
        void liveApi
          .recentRaceSave(lmuPath, playerStanding?.vehicle_name ?? "", RACE_SAVE_MAX_AGE_S)
          .then(settle)
          .catch(() => settle(null));
      }
    }
    // Voiture qui roule sous statut « abandon » : course rechargée. Retenu jusqu'à la sortie
    // de ce statut, pour ne pas l'annoncer au prochain arrêt au stand.
    if (finishStatus !== 2) {
      dnfSince.current = 0;
      dnfRolled.current = false;
    } else {
      if (!dnfSince.current) dnfSince.current = now;
      if (dnfStillDriving(dnfSince.current, now, data.telemetry?.speed_kmh ?? 0)) dnfRolled.current = true;
    }
    const dnfHeld = finishStatus === 2 && (saveCheck.current !== "dnf" || dnfRolled.current);
    if (debriefRadio && isRace && finishStatus > 0 && !dnfHeld && raceSeen.current.seen && !debriefSaid.current && player) {
      debriefSaid.current = true;
      const debrief = chequeredPhrase(
        {
          status: finishStatus,
          ...finalPlace(data.standings, startGrid.current),
          bestLap: player.best_lap_time > 0 ? player.best_lap_time : null,
          stops: player.num_pitstops,
          stopReasons: stopLog.current.stops,
        },
        t,
        lapVoice,
        pickPart,
      );
      // Arrivée normale : la consigne du directeur de course (« rentre au stand ») ferme le bilan.
      const home = finishStatus === 1 ? t("live.vChequeredHome") : "";
      if (home) chequeredSaid.current = true;
      const calls = home ? callLine(callCheck.current.summary(), radioName, (key, vars) => pickPart(key, t(key, vars))) : "";
      say("race:debrief", [debrief, calls, home].filter(Boolean).join(" "), "normal", { score: 90, moment: "race:final" });
    }
    // Sans bilan (réglage coupé) : le damier seul.
    if (!debriefRadio && isRace && finishStatus === 1 && raceSeen.current.seen && !chequeredSaid.current) {
      chequeredSaid.current = true;
      say("race:chequered", t("live.vChequered"), "normal", { score: 90, moment: "race:final" });
    }
    // Accueil au circuit (préparé en tête de cet effet) : dit au garage ou au tour 0 ; en course,
    // sur la grille s'il reste le temps, sinon au tour de formation après le briefing (`arrivalWindow`).
    // Même combo, nouvelle épreuve : la clé seule garderait le silence jusqu'au prochain lancement.
    if (sessionReset && arrivalRearms(recallSession.current, sc.session)) {
      recallPrep.current.rearm();
      recallText.current = null;
      recallSentAt.current = null;
    }
    recallSession.current = sc.session;
    const beforeStart = arrivalWindow(isRace, sc.game_phase, lapNow, restFresh(data.rest?.session)?.time_remaining_in_phase);
    if (recallText.current && beforeStart && clockRunning.current && (inPits || lapNow === 0)) {
      // Horloge arrêtée : `say` ignorerait la phrase et elle serait perdue, on attend.
      // Durée de vie longue : au début de séance, d'autres annonces peuvent passer avant.
      say("recall:track", recallText.current, "chatty", { score: 30, retryS: 30, ttlMs: ARRIVAL_TTL_MS });
      if (recallSentAt.current == null) {
        recallSentAt.current = performance.now();
        trace("info", `accueil transmis à la file radio, ${Math.round(performance.now() - recallReadyAt.current)} ms après sa préparation`);
      }
    }

    // Notes du pilote : après l'accueil (dit ou abandonné), aux mêmes moments.
    if (recallNotes.current && !recallText.current && beforeStart && clockRunning.current && (inPits || lapNow === 0))
      say("recall:notes", recallNotes.current, "chatty", { score: 29, retryS: 30, ttlMs: ARRIVAL_TTL_MS });

    // ── Politique de parole : régime choisi à la voix, phases, budgets ───────
    // Le régime (« on se bat », « tais-toi jusqu'au tour 12 »…) vaut dans les deux
    // débits ; phases et budgets seulement en débit Ingénieur (Complet = historique).
    const finished = flag === "over" || (player?.finish_status ?? 0) > 0;
    engineer.pitstops = player?.num_pitstops ?? engineer.pitstops;
    const policyCtx: PolicyCtx = {
      nowS,
      lap: lapNow,
      lapDist: tel ? tel.lap_dist_est || tel.lap_dist : undefined,
      trackLen: sc.track_length,
      isRace,
      racing: flag === "green" || lapNow >= 1,
      inPits,
      finished,
      remainingS: sc.end_et > 0 ? Math.max(0, sc.end_et - sc.session_time) : null,
      durationS: sc.end_et > 0 ? sc.end_et : null,
      denseTraffic:
        isRace && !inPits && playerStanding != null
          ? denseTrafficAhead(onTrack(data, playerStanding.best_lap_time > 0 ? playerStanding.best_lap_time : playerStanding.last_lap_time))
          : false,
      lapsLeft: player ? raceLapsLeft(sc, player.total_laps, lapsBehindLeader(data)) : null,
      pitstops: engineer.pitstops,
      nearestGapS: nearestGap,
      phases: !full && phases,
      budgets: !full && budgets,
      // Qualif : tour lancé (ni stands, ni tour de sortie, la ligne passée de 400 m).
      crippled: engineer.cripple.active,
      sidesOnly: engineer.spotterMode === "sides",
      raceOutLap: isRace && !inPits && outLap.current,
      qualiFlying: qualiFlyingLap({
        session: sc.session,
        inPits,
        outLap: outLap.current,
        lapDist: playerStanding?.lap_dist ?? 0,
        trackLen: sc.track_length,
        elapsedS: player?.current_lap_time ?? 0,
        refLapS: (player?.best_lap_time ?? 0) > 0 ? player!.best_lap_time : (player?.last_lap_time ?? 0),
      }),
    };
    // Notes du pilote : une famille jugée surtout inutile ou fausse se fait plus rare.
    // En mode « Complet », rien n'est retiré pour cohabitation : c'est le comportement
    // historique exact promis par le réglage (décision « Débit des annonces live »).
    const own = full
      ? cands
      : gameVoicesFilter(coexistFilter(cands, coexistMode && engineer.otherEngineer), leaveToDirector, directorFull);
    // « Tais-toi » en voiture : seule l'alerte de retour en piste passe encore.
    const allowed = mutedPass(engineer.policy.filter(adjustRated(own, radioLog.stats), policyCtx), safetyOnly);

    // ── Arbitrage + diffusion ────────────────────────────────────────────────
    arbiter.current.textRepeatLaps = !full && replay ? TEXT_REPEAT_LAPS : 0;
    // Un candidat retenu ne repasse pas par la politique : le plafond d'incident vaut aussi pour lui.
    arbiter.current.dropPending((c) => engineer.policy.incidentCapped(c, policyCtx) || engineer.policy.silenced(c) || mutedPass([c], safetyOnly).length === 0 || ((c.key === "ratio:ask" || c.key === "tyres:startAsk" || isPlanKey(c.key)) && pilotOrdering()));
    const { spoken, rejected } = arbiter.current.decide(allowed, nowS, lapNow, full);
    // Journal des rejets qui portent une annonce critique : « pourquoi ça n'a pas parlé »
    // était indiagnosticable (l'arbitre calculait la cause et personne ne la lisait).
    if (rejected.length) {
      const critical = rejected.filter((r) => /^(flag:|penalty|msg:|blue|mech:|crash:|sc:)/.test(r.c.key));
      if (critical.length && Date.now() - lastRejectLog.current > 10_000) {
        lastRejectLog.current = Date.now();
        trace("warn", `critiques non dites : ${critical.map((r) => `${r.c.key} (${r.reason})`).join(", ")}`);
      }
    }
    // Accueil : suivi jusqu'à la voix (il se perdait sans trace entre la file et le haut-parleur).
    if (recallText.current && recallSentAt.current != null) {
      const has = (list: readonly Candidate[]) => list.some((c) => c.key === "recall:track");
      if (has(spoken)) {
        recallText.current = null;
        trace("info", "accueil retenu par l'arbitre, envoyé à la voix");
      } else if (performance.now() - recallSentAt.current > ARRIVAL_TTL_MS) {
        recallText.current = null;
        trace("warn", "accueil abandonné : jamais laissé passer en 30 s");
      } else if (has(cands)) {
        const why = !has(own)
          ? "voix du jeu / autre ingénieur"
          : !has(engineer.policy.filter(own.filter((c) => c.key === "recall:track"), policyCtx))
            ? `politique radio (régime ${engineer.policy.regime.kind}, stands ${inPits ? "oui" : "non"})`
            : !has(allowed)
              ? "« tais-toi » en voiture"
              : (rejected.find((r) => r.c.key === "recall:track")?.reason ?? "différé par l'arbitre");
        if (why !== recallHeldWhy.current) {
          recallHeldWhy.current = why;
          trace("info", `accueil retenu : ${why}, nouvel essai`);
        }
      }
    }
    if (spoken.some((c) => c.key === "recall:notes")) recallNotes.current = null;
    engineer.policy.commit(spoken, policyCtx);
    radioLog.record(spoken, `${sc.track}|${sc.session}`);
    // Carnet des questions : une question n'est ouverte que si elle part vraiment à la voix.
    for (const c of spoken) {
      if (c.key.startsWith("rivalpit:")) callCheck.current.markSaid(c.key);
      const q = questionOfKey(c.key);
      if (q) engineer.questions.open(q, nowS);
      // Secteur à travailler dit : le coach ne désigne pas un autre secteur juste après.
      if (c.key === "sector:weak" || c.key.startsWith("sector:worst:")) engineer.sectorTip = { lap: engineer.lap, by: "engineer" };
    }
    const repeatPrefix = t("live.vRepeatPrefix");
    const voiceOf = (c: Candidate) => names.current.apply(driverName, c.moment ?? null, c.text, nowS);
    const askKind = sessionKind(sc.session);
    const optsOf = (c: Candidate): SpeakOpts | undefined => {
      const base: SpeakOpts | undefined = replay
        ? { replayPrefix: repeatPrefix, retryIfLost: c.prio === "critical" || classOf(c) === "decision" }
        : undefined;
      if (c.key === "prefs:ask") return { ...base, onHeard: () => engineer.markAsked(askKind) };
      if (c.key === "ratio:ask" || c.key === "tyres:startAsk" || isPlanKey(c.key)) {
        const from: { current: { changes: PitChange[]; lap: number; notes?: string; id?: number } | null } =
          c.key === "ratio:ask" ? ratioOffer : c.key === "tyres:startAsk" ? startTyreOffer : planOffer;
        const offer = from.current;
        from.current = null;
        return {
          ...base,
          onHeard: () => {
            if (!offer || pilotOrdering()) return;
            if (offer.changes.length) openPitOrder(offer.changes, offer.lap, offer.notes);
            // Consigne « s'il pleut… » entendue : elle a servi.
            if (offer.id != null) engineer.plans.done(offer.id);
          },
        };
      }
      // Accueil : recollé des morceaux préparés, pour partir sans attendre le réseau.
      return c.key === "recall:track"
        ? { ...base, preferAssembled: true, onHeard: () => trace("info", "accueil joué à la radio") }
        : base;
    };

    // Prénom ajouté (« Criss, … ») : le paquet de voix ne connaît pas le prénom ; il dira
    // alors la phrase sans lui plutôt que de basculer toute l'annonce sur Piper.
    const namedOpts = (c: Candidate, said: string): SpeakOpts | undefined =>
      said !== c.text ? { ...optsOf(c), plainText: c.text } : optsOf(c);

    if (quietZones) {
      // Silence anticipé : la file vocale retient elle-même les annonces non
      // critiques tant que le pilote est occupé (freinage connu à < 200 m, frein,
      // volant, push-to-talk) et revérifie juste avant de parler.
      for (const c of spoken) {
        const ttl = c.prio === "critical" ? c.ttlMs : Math.max(c.ttlMs ?? 0, QUIET_TTL_MS);
        const text = voiceOf(c);
        rawSpeak(text, lang, c.prio, ttl, namedOpts(c, text));
      }
      deferred.current = [];
      return;
    }
    // Comportement historique (réglage coupé) : silence en zone de freinage/virage
    // (§150, T13) — annonces **non critiques** différées tant que le pilote freine
    // fort ou braque, rejouées à la sortie de zone (péremption 4 s).
    const critical = inCriticalZone(tel?.brake ?? 0, tel?.steering ?? 0);
    const DEFER_MAX_MS = 4000;
    if (!critical && deferred.current.length) {
      for (const d of deferred.current) {
        if (now - d.at < DEFER_MAX_MS) rawSpeak(d.text, lang, d.prio, d.ttl, d.opts);
      }
      deferred.current = [];
    }
    for (const c of spoken) {
      const text = voiceOf(c);
      if (c.prio === "critical" || !critical) rawSpeak(text, lang, c.prio, c.ttlMs, namedOpts(c, text));
      else deferred.current.push({ text, prio: c.prio, ttl: c.ttlMs, at: now, opts: namedOpts(c, text) });
    }
  }, [
    data,
    enabled,
    safetyOnly,
    directorFull,
    lang,
    t,
    full,
    classPositions,
    quietZones,
    phases,
    budgets,
    replay,
    tenth,
    driverName,
    askPrefs,
    coexistMode,
    leaveToDirector,
    extras,
    pressureUnit,
    pressureWindows,
    debriefRadio,
    lmuPath,
    trackRecallRadio,
    paceOutlookRadio,
  ]);
}
