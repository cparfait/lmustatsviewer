/**
 * Analyses de séance (monté une fois dans l'application) : dégradation du relais, cause
 * des tête-à-queue, contrôle des arrêts, duel par zones, classement par virage face au
 * plateau, lieux de dépassement, et mesures de durée d'arrêt pour la feuille de relais.
 *
 * Tout est calculé ici, hors React (20 trames par seconde), et publié dans un store :
 * l'ingénieur y lit ce qu'il doit dire, le Coach IA et l'assistant setup ce qu'ils
 * affichent. Rien ne repart de zéro sans changement de circuit, de voiture ou de séance.
 */

import { useEffect } from "react";
import { create } from "zustand";
import { isTauri, live, type LiveData } from "@/lib/api";
import { pitScreen } from "@/lib/lmuRest";
import { cornerNamer } from "@/lib/engineer/cornerVoice";
import { wheelWear } from "@/lib/engineer/tyres";
import { analyzeStint, fuelSPerL, type DegLap, type DegResult } from "./degradation";
import { SpinCauseDetector, type SpinEvent } from "./spinCause";
import { StopChecker, expectedChanges } from "./stopCheck";
import { DuelZones, type DuelVerdict } from "./duelZones";
import { FieldRanks, type CornerRank } from "./fieldRanks";
import { OvertakeWatch, emptyOvertakeMap, type OvertakeMap } from "./overtakes";
import { addSample, fitStopModel, litresFromText, rulesModel, type StopModel, type StopSample } from "@/lib/racePlan/stopTime";
import type { RestPitRules } from "@/lib/api";

export interface InsightsState {
  combo: string;
  deg: DegResult | null;
  /** Numéro du relais suivi (pour l'ingénieur : une annonce de falaise par relais). */
  stint: number;
  spins: (SpinEvent & { id: number })[];
  stop: { id: number; missed: number[]; changed: number[] } | null;
  duel: DuelVerdict | null;
  ranks: CornerRank[];
  overtakes: OvertakeMap;
  /** Les adversaires ont-ils des pédales lisibles (sinon : freinages déduits de la vitesse). */
  pedalsSeen: boolean;
}

export const useInsightsStore = create<InsightsState>(() => ({
  combo: "",
  deg: null,
  stint: 1,
  spins: [],
  stop: null,
  duel: null,
  ranks: [],
  overtakes: emptyOvertakeMap(),
  pedalsSeen: false,
}));

// ── Mémoire locale (par circuit / par voiture) ──────────────────────────────

const OVERTAKE_KEY = (track: string) => `insights_overtakes:${track}`;
const STOP_KEY = (car: string) => `insights_stop_samples:${car}`;
const STOP_LAST = "insights_stop_last_car";
const STOP_RULES_KEY = (car: string) => `insights_stop_rules:${car}`;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* stockage plein ou indisponible : on garde en mémoire */
  }
}

/** Modèle de durée d'arrêt de la dernière voiture conduite (feuille de relais). */
export function lastStopModel(): { car: string; model: StopModel } | null {
  const car = load<string>(STOP_LAST, "");
  if (!car) return null;
  // Règles d'arrêt données par le jeu : exactes, prioritaires sur la régression.
  const rules = load<RestPitRules | null>(STOP_RULES_KEY(car), null);
  if (rules && rules.fuel_rate > 0) return { car, model: rulesModel(rules) };
  const model = fitStopModel(load<StopSample[]>(STOP_KEY(car), []));
  return model ? { car, model } : null;
}

const PUBLISH_S = 2;
const RANKS_S = 5;

/** État de la séance suivie (hors React). */
export class InsightsSession {
  private combo = "";
  private stintNo = 1;
  private pits = -1;
  private lap = -1;
  private wasInPits = false;
  private lapPit = false;
  private fuelAtLapStart: number | null = null;
  private stintLaps: DegLap[] = [];
  private spin = new SpinCauseDetector();
  private spinId = 0;
  private spins: (SpinEvent & { id: number })[] = [];
  private stopCheck = new StopChecker();
  private stopId = 0;
  private stop: InsightsState["stop"] = null;
  private duelZones = new DuelZones();
  private duel: DuelVerdict | null = null;
  private field = new FieldRanks();
  private ranks: CornerRank[] = [];
  private lastRanks = 0;
  private overtakes = new OvertakeWatch();
  private overtakesDirty = false;
  private track = "";
  private car = "";
  private stopSamples: StopSample[] = [];
  private rulesSig = "";
  private menuSig = "";
  private pedalsSeen = false;
  private lastPublish = 0;

  frame(d: LiveData, t: number): InsightsState | null {
    const sc = d.session;
    const p = d.player;
    const me = d.standings.find((s) => s.is_player);
    if (!sc || !p || !me) return null;
    const track = sc.track ?? "";
    const car = me.vehicle_name || p.vehicle || "";
    const combo = `${track}|${car}|${sc.session}`;
    if (track && car && combo !== this.combo) this.restart(combo, track, car, sc.track_length);

    const tel = d.telemetry;
    // ── Relais et dégradation ──
    const newStint = (this.pits >= 0 && p.num_pitstops !== this.pits) || (this.wasInPits && !me.in_pits);
    if (newStint) {
      this.stintNo += 1;
      this.stintLaps = [];
    }
    this.pits = p.num_pitstops;
    if (me.in_pits) this.lapPit = true;
    if (this.lap >= 0 && p.total_laps > this.lap) {
      const w = wheelWear(tel?.wheels);
      this.stintLaps.push({
        lap: p.total_laps,
        time: p.last_lap_time > 0 ? p.last_lap_time : 0,
        fuel: this.fuelAtLapStart,
        pit: this.lapPit,
        wear: w ? w.reduce((a, b) => a + b, 0) / 4 : null,
      });
      if (this.stintLaps.length > 80) this.stintLaps.shift();
      this.lapPit = me.in_pits;
      this.fuelAtLapStart = tel ? tel.fuel : null;
    }
    if (this.lap < 0 && tel) this.fuelAtLapStart = tel.fuel;
    this.lap = p.total_laps;
    this.wasInPits = me.in_pits;

    // ── Tête-à-queue ──
    if (tel && !me.in_pits) {
      const ev = this.spin.feed({
        t: sc.session_time,
        slip: tel.body_slip ?? 0,
        speed: tel.speed_kmh,
        throttle: tel.throttle,
        brake: tel.brake,
        gear: tel.gear,
        lap: p.total_laps,
        dist: tel.lap_dist,
      });
      if (ev) {
        this.spins = [...this.spins, { ...ev, id: ++this.spinId }].slice(-5);
      }
    }

    // ── Contrôle de l'arrêt ──
    const pit = pitScreen(d.rest);
    const verdict = this.stopCheck.frame({ t: sc.session_time, inPits: me.in_pits, wear: wheelWear(tel?.wheels), menu: pit?.pit_menu ?? null });
    if (verdict && (verdict.missed.length || verdict.changed.length)) this.stop = { id: ++this.stopId, ...verdict };

    // ── Durée d'arrêt selon le menu (mesures pour la feuille de relais) ──
    if (pit?.pit_rules && this.car) {
      const sig = JSON.stringify(pit.pit_rules);
      if (sig !== this.rulesSig) {
        this.rulesSig = sig;
        save(STOP_RULES_KEY(this.car), pit.pit_rules);
        save(STOP_LAST, this.car);
      }
    }
    if (pit && pit.pit_stop_length_s != null && pit.pit_menu.length) {
      const sig = pit.pit_menu.map((m) => `${m.name}=${m.text}`).join("|");
      if (sig !== this.menuSig) {
        this.menuSig = sig;
        const fuelItem = pit.pit_menu.find((m) => /FUEL|ENERGY/i.test(m.name));
        const litres = fuelItem ? litresFromText(fuelItem.text) : null;
        const tyres = expectedChanges(pit.pit_menu).filter((x) => x === true).length;
        // Seulement le menu « pur » (sans réparation, qui allonge l'arrêt) et un carburant lisible.
        const repair = pit.pit_menu.some((m) => /DAMAGE|REPAIR/i.test(m.name) && m.text && !/^no|none|aucun/i.test(m.text));
        if (litres != null && !repair) {
          const next = addSample(this.stopSamples, { litres, tyres, seconds: pit.pit_stop_length_s });
          if (next !== this.stopSamples && this.car) {
            this.stopSamples = next;
            save(STOP_KEY(this.car), next);
            save(STOP_LAST, this.car);
          }
        }
      }
    }

    // ── Plateau : duel, classement par virage, dépassements ──
    this.duel = this.duelZones.update(d.standings, d.mini_zone_len ?? 0, d.session?.track_length ?? 0);
    const apexes = cornerNamer.known.map((c) => c.dist);
    this.field.setTrack(apexes, sc.track_length);
    this.field.feed(d.standings, sc.session_time);
    if (!this.pedalsSeen && d.standings.some((s) => !s.is_player && (s.brake ?? 0) > 0.05)) this.pedalsSeen = true;
    if (t - this.lastRanks >= RANKS_S) {
      this.lastRanks = t;
      this.ranks = this.field.ranks(String(me.id ?? me.driver));
    }
    if (this.overtakes.feed(d.standings).length) this.overtakesDirty = true;

    if (t - this.lastPublish < PUBLISH_S) return null;
    this.lastPublish = t;
    if (this.overtakesDirty && this.track) {
      this.overtakesDirty = false;
      save(OVERTAKE_KEY(this.track), this.overtakes.map);
    }
    return {
      combo: this.combo,
      deg: this.stintLaps.length >= 3 ? analyzeStint(this.stintLaps, fuelSPerL(sc.track_length)) : null,
      stint: this.stintNo,
      spins: this.spins,
      stop: this.stop,
      duel: this.duel,
      ranks: this.ranks,
      overtakes: this.overtakes.map,
      pedalsSeen: this.pedalsSeen,
    };
  }

  private restart(combo: string, track: string, car: string, lapLen: number): void {
    this.combo = combo;
    this.track = track;
    this.car = car;
    this.stintNo = 1;
    this.pits = -1;
    this.lap = -1;
    this.wasInPits = false;
    this.lapPit = false;
    this.fuelAtLapStart = null;
    this.stintLaps = [];
    this.spin.reset();
    this.spins = [];
    this.stopCheck.reset();
    this.stop = null;
    this.duelZones.reset();
    this.duel = null;
    this.field.reset();
    this.ranks = [];
    this.overtakes.reset(lapLen, load<OvertakeMap>(OVERTAKE_KEY(track), emptyOvertakeMap()));
    this.stopSamples = load<StopSample[]>(STOP_KEY(car), []);
    this.menuSig = "";
    this.rulesSig = "";
    this.pedalsSeen = false;
  }
}

export function useRaceInsights(): void {
  useEffect(() => {
    if (!isTauri()) return;
    const session = new InsightsSession();
    let off: (() => void) | null = null;
    let disposed = false;
    let polling = false;
    live
      .startPolling()
      .then(() => {
        polling = true;
        if (disposed) void live.stopPolling().catch(() => {});
      })
      .catch(() => {});
    void live
      .onData((d: LiveData) => {
        const r = session.frame(d, performance.now() / 1000);
        if (r) useInsightsStore.setState(r);
      })
      .then((fn) => {
        if (disposed) fn();
        else off = fn;
      });
    return () => {
      disposed = true;
      if (off) off();
      if (polling) void live.stopPolling().catch(() => {});
    };
  }, []);
}
