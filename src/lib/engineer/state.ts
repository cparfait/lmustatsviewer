/**
 * État partagé de l'ingénieur de course (singleton de module).
 *
 * Alimenté par la boucle des annonces live (page Live) et lu par le
 * push-to-talk (monté au niveau de l'app) : les deux doivent voir la même
 * fenêtre d'arrêt, les mêmes tendances d'écart, les mêmes alertes posées.
 */

import { TyreTempAverage } from "@/lib/ai/insights";
import type { ExpectedUse } from "./expected";
import { ClosingTracker } from "./closing";
import { EnergyTracker, PitWindowTracker } from "./pitWindow";
import { PlanList } from "./conditionalOrder";
import { WatchList } from "./watches";
import { radioSettingsBus } from "./radioSettingsBus";
import { RadioPolicy } from "./policy";
import { CrippleWatch } from "./crippled";
import { BrakeMap, type DriverSnapshot } from "./focus";
import type { LiveTelemetry } from "@/lib/api";
import type { WetData } from "./forecast";
import { PadWearTracker } from "@/lib/lmuRest";
import type { SectorTip } from "@/lib/coach/risk";
import { StintRegistry } from "./rivalStints";
import { TyreWearTracker, WarmupTracker, WetnessTrend } from "./tyres";
import type { LapPref, LapPrefs, SessionKind } from "./prefs";
import { PenaltyTracker } from "./penalties";
import { DriverSwapTracker } from "./driverSwap";
import { PressureWatcher } from "./pressures";
import { PitTrafficWatcher } from "./pitTraffic";
import { AlarmClock } from "./alarm";
import { QuestionBook } from "./questions";
import { PitOrderBook } from "./pitOrder";
import { LAP_REPORT_TOPICS, LapReports } from "./lapReports";
import { RadioHabits } from "./radioHabits";
import { GearingTracker } from "./gearing";
import { FuelPaceTracker } from "./fuelPace";
import { BrakeAxleWatcher } from "./brakes";
import { TopSpeed } from "./topSpeed";

export interface ForecastState {
  data: WetData;
  file: string;
}

class EngineerState {
  closing = new ClosingTracker();
  energy = new EnergyTracker();
  /** Usure des plaquettes par tour (donnée du jeu via le pont REST). */
  pads = new PadWearTracker();
  pit = new PitWindowTracker();
  /** Questions dites au pilote, en attente d'une réponse courte (« ok », « oui », « non »). */
  questions = new QuestionBook();
  /** Ordre du menu des stands relu, en attente du « oui » du pilote. */
  pitOrders = new PitOrderBook();
  /** Points réguliers demandés à la voix (« mon écart à chaque tour »). */
  lapReports = new LapReports();
  /** Demandes retenues d'une séance à l'autre (points à chaque tour, alerte derrière). */
  habits = new RadioHabits(typeof window !== "undefined" ? window.localStorage : null, LAP_REPORT_TOPICS);
  /** Arrêts et relais de tout le plateau (registre des arrêts adverses). */
  stints = new StintRegistry();
  /** Usure des pneus du joueur par roue et par tour. */
  tyreWear = new TyreWearTracker();
  /** Humidité de la trajectoire (tendance) : pluie ou slicks. */
  wetness = new WetnessTrend();
  /** Températures de pneus moyennées sur ~1 tour (contexte du Coach IA). */
  tyreTemps = new TyreTempAverage();
  /** Coût de chauffe des pneus mesuré sur tout le plateau. */
  warmup = new WarmupTracker();
  /** Coûts de chauffe mémorisés (`circuit::classe` → s), chargés au démarrage. */
  warmupPrior: Record<string, number> = {};
  /** Coût de chauffe de la communauté pour le circuit et la classe en cours (D-93). */
  warmupCommunity: { key: string; s: number } | null = null;
  /** Conso et énergie attendues avant mesure (D-93), pour les réponses seulement. */
  expected: ExpectedUse = { fuel: null, energy: null };

  /** Coût de chauffe : séance, sinon retenu d'avant, sinon communauté. */
  warmupFor(track: string, cls: string): { s: number; community: boolean } | null {
    const key = `${track}::${cls}`;
    const own = this.warmup.median(cls) ?? this.warmupPrior[key];
    if (own != null) return { s: own, community: false };
    return this.warmupCommunity?.key === key ? { s: this.warmupCommunity.s, community: true } : null;
  }

  /** Préférences radio apprises (chronos par type de séance), persistées. */
  lapPrefs: LapPrefs = { prefs: {}, asked: [] };
  /** Branché par la boucle de l'ingénieur : persiste `lapPrefs` après un changement. */
  onPrefsChanged: (() => void) | null = null;

  setLapPref(kind: SessionKind, pref: LapPref): void {
    this.lapPrefs = { ...this.lapPrefs, prefs: { ...this.lapPrefs.prefs, [kind]: pref } };
    this.onPrefsChanged?.();
    radioSettingsBus.bump();
  }

  markAsked(kind: SessionKind): void {
    if (this.lapPrefs.asked.includes(kind)) return;
    this.lapPrefs = { ...this.lapPrefs, asked: [...this.lapPrefs.asked, kind] };
    this.onPrefsChanged?.();
  }
  watches = new WatchList();
  /** Consignes « s'il pleut, on passe en pneus pluie » (`conditionalOrder.ts`). */
  plans = new PlanList();
  /** Fichier `.wet` retenu pour le circuit courant (non validé). */
  forecast: ForecastState | null = null;
  /** La prévision a été confrontée à la mesure live de cette session et colle. */
  forecastValid = false;
  /** Dernier tour où un message de fenêtre d'arrêt / box a été dit. */
  lastPitCallLap = -99;
  /** Dernier « secteur à travailler » dit (ingénieur ou coach) : un seul à la fois. */
  sectorTip: SectorTip | null = null;
  /** Tours bouclés du joueur (dernière valeur vue). */
  lap = 0;
  /** Arrêts aux stands du joueur (dernière valeur vue). */
  pitstops = 0;
  /** Régimes radio posés à la voix, phases de course, budgets. */
  /** Spotter de proximité réglé à la voix : actif, coupé, ou seulement au départ (1er tour). */
  spotterMode: "on" | "off" | "start" | "sides" = "on";
  policy = new RadioPolicy(typeof window !== "undefined" ? window.localStorage : null);
  /** Voiture hors d'état de se battre après de gros dégâts (trafic et spotter se taisent). */
  cripple = new CrippleWatch();
  /** Freinages appris (silence anticipé avant les zones de freinage). */
  brakes = new BrakeMap();
  /** Étagement de la boîte mesuré en piste (rupteur, dernier rapport). */
  gearing = new GearingTracker();
  /** Vitesse de pointe du joueur (dernier tour, séance). */
  topSpeed = new TopSpeed();
  /** Record personnel sur ce circuit et cette classe (tours secs de la base locale). */
  record: { key: string; best: number | null; loaded: boolean } = { key: "", best: null, loaded: false };
  /** Chrono et essence de chaque tour : rythme à masse égale. */
  fuelPace = new FuelPaceTracker();
  /** Surchauffe des freins par essieu, confirmée sur deux tours. */
  brakeAxles = new BrakeAxleWatcher();
  /** Dernier état de pilotage vu (garde « pilote occupé » de la file vocale). */
  driver: DriverSnapshot | null = null;
  /** Pénalités (compteur + centre de messages du jeu) — réponses « ai-je une pénalité ? ». */
  penalties = new PenaltyTracker();
  /** Relais pilote (SteamID de la voiture du joueur). */
  driverSwap = new DriverSwapTracker();
  /** Pressions des pneus (perte de pression, fenêtre). */
  pressures = new PressureWatcher();
  /** Box partagé et trafic à la sortie des stands. */
  pitTraffic = new PitTrafficWatcher();
  /** Réveil radio (heure du PC) : survit aux changements de session. */
  alarms = new AlarmClock();
  /** Un autre ingénieur radio tourne (mode cohabitation actif). */
  otherEngineer = false;

  /**
   * Une trame de pilotage : freinages appris et état du pilote pour la garde « occupé ».
   * Appelé par l'ingénieur et par le coach par virage, qui tourne aussi hors page Live :
   * deux appels sur une même trame sont sans effet (front montant, tour déjà compté).
   */
  noteDriving(tel: LiveTelemetry, track: string, trackLength: number, lap: number, nowMs: number): void {
    this.brakes.setTrack(track);
    const dist = tel.lap_dist_est > 0 ? tel.lap_dist_est : tel.lap_dist;
    this.brakes.push(dist, tel.brake, lap, tel.speed_kmh, trackLength);
    this.gearing.push(tel, lap, nowMs);
    this.topSpeed.push(lap, tel.speed_kmh);
    this.driver = {
      brake: tel.brake,
      steer: tel.steering,
      speedMs: tel.speed_kmh / 3.6,
      distToBrake: this.brakes.distToNext(dist, trackLength),
      at: nowMs,
    };
  }

  /** Repose les demandes retenues pour ce type de séance (après `resetSession`). */
  restoreHabits(kind: SessionKind, lap: number): void {
    for (const r of this.habits.reports(kind)) this.lapReports.add(r.topic, r.every, lap);
    const gap = this.habits.gapBehind;
    if (gap != null && kind === "race") this.watches.add({ kind: "gapBehind", seconds: gap, repeat: true });
  }

  /** Nouvelle session : repart de zéro (les alertes posées sont effacées). */
  resetSession(): void {
    this.spotterMode = "on";
    this.cripple.reset();
    this.closing.reset();
    this.energy.reset();
    this.pads.reset();
    this.pit.reset();
    this.questions.reset();
    this.pitOrders.reset();
    this.lapReports.clear();
    this.stints.reset();
    this.tyreWear.reset();
    this.wetness.reset();
    this.tyreTemps.reset();
    this.warmup.reset();
    this.watches.clear();
    this.plans.clear();
    this.forecastValid = false;
    this.lastPitCallLap = -99;
    this.sectorTip = null;
    this.lap = 0;
    this.pitstops = 0;
    this.policy.reset();
    this.penalties.reset();
    this.driverSwap.reset();
    this.pressures.reset();
    this.pitTraffic.reset();
    this.gearing.reset();
    this.topSpeed.reset();
    this.fuelPace.reset();
    this.brakeAxles.reset();
    // Les freinages appris restent : ils appartiennent au circuit, pas à la
    // session (essais → qualif → course). `brakes.setTrack` repart de zéro au
    // changement de circuit.
    this.driver = null;
  }
}

export const engineer = new EngineerState();
