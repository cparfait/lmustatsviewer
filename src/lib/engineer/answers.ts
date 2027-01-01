/**
 * Réponses déterministes de l'ingénieur aux questions du pilote.
 *
 * Tous les chiffres sont calculés ici, en code ; aucune phrase n'invente une
 * donnée absente (repli explicite « donnée indisponible »). Les intentions
 * historiques du spotter sont déléguées à `buildAnswer` ; les nouvelles
 * (identité des voitures, fenêtre d'arrêt, trafic, prévision…) vivent ici.
 * Règles de forme : écarts à 1 décimale, autonomie à 1 décimale, classe dite
 * en clair, pseudo nettoyé.
 */

import type { LiveData, LiveStanding, SvmFile } from "@/lib/api";
import type { Tr } from "@/i18n";
import { buildAnswer, lapVoice } from "@/lib/spotter";
import { TOPIC_WORDS, quietUntilLap, untilEnd, untilFurtherNotice } from "./radioTopics";
import { pitsClosedNow } from "./frozenOrder";
import { muteScope, resumedTopics } from "./radioMutes";
import { muteReply, resumeReply } from "./radioMuteReplies";
import { asksEveryTime, clampGap, onlyThisSession } from "./radioHabits";
import { phonetic } from "@/lib/ai/knowledge/corner-names";
import { damageReport } from "./crashReply";
import { computeStrategy, finishVerdict, lapsBehindLeader, paceLapTime, playerLapFraction, raceLapsLeft, stopLapsToCover } from "@/lib/strategy";
import { engineer } from "./state";
import { carNumber, classRank, radioClass, radioName } from "./text";
import { pitWindow, saveAlternative, stopsNeeded } from "./pitWindow";
import { nextSlowerAhead, onTrack, slowerPackAhead } from "./traffic";
import { fromGameNodes, nextRain, pickForecast, rainEnd, rainNow, wetSession, type WetNode } from "./forecast";
import { brakePads, gameForecast, pitScreen, plannedStopSeconds, rivalEnergyLaps, rivalState } from "@/lib/lmuRest";
import { stopBriefing, stopWorkText } from "./stopBriefing";
import { energyLaps, energyPerLap } from "./liveRange";
import { gapWith, sameLap } from "@/lib/livePosition";
import { withExpected, type ExpectedSource } from "./expected";
import { normalize, quietTopics, type AnswerIntent, type Entities, type WatchSpec } from "./router";
import { chargePct, type WatchCond } from "./watches";
import { coachCornerLosses, coachTrafficMutes, type CornerLoss } from "@/lib/coach/service";
import { apexFromUid, cornerNamer } from "@/lib/engineer/cornerVoice";
import { cliffFor, isWetCompound, tyreChangePlan, wheelWear, type WheelId } from "./tyres";
import { sessionKind, type LapPref } from "./prefs";
import { BRAKE_COLD_C, brakeAvgLimits } from "./brakes";
import { splitVariants, VariantPicker } from "./variants";
import { formatPressure, type PressureUnit } from "./pressures";
import { expectedFinish } from "./endgame";
import { resolveShortAnswer } from "./questions";
import {
  absAdvice,
  biasAdvice,
  cutAdvice,
  gearAdvice,
  lockAdvice,
  mapAdvice,
  overtakeAdvice,
  paceAdvice,
  pushAdvice,
  stintAdvice,
  tcAdvice,
  tyreWindow,
  type AidAdvice,
  type BiasAdvice,
  type Electronics,
  type ExtraLap,
  type PushInput,
  type Rival,
  type TyreState,
} from "./advice";
import { useChassisStore } from "@/lib/chassis/useChassisMeasure";
import { trialAnswer } from "./setupTrial";
import { coachRecentDiagnostics } from "@/lib/coach/service";
import { paceOf } from "./endgame";
import { SIDE_ANSWER_KEYS, sideAnswer, sideClockS, sideReader } from "./sideCheck";
import { gearboxFixed } from "./gearing";
import { enoughVerdict, parseEnough } from "./enough";
import { checkFeel, feelTyres, parseFeel, parseFeelPhase, type FeelPhase, type PendingFeel } from "./carFeel";
import { recommend } from "@/lib/setupAssistant";
import { carTyres, type CarPickWhat } from "./carPick";
import { fmtLimitPoints, trackLimitPoints } from "./penalties";
import { compareSectors } from "./sectorDuel";

/** « box », « je rentre » (toutes langues, texte normalisé) : accusé du box sans ambiguïté. */
const EXPLICIT_BOX = / (box|boxing|pitting|rentre|entro|rein|rientro) /;
/** Horloge de la boucle de l'ingénieur (s) : celle où les questions sont ouvertes. */
const clockS = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;

/** Fenêtre de température « de travail » des pneus (°C, générique). */

/** Questions auxquelles on répond avec la conso attendue (essais, communauté) tant que rien n'est mesuré. */
const EXPECTED_INTENTS: ReadonlySet<string> = new Set(["fuel", "pitWindow", "stops", "extendStint", "tyreChange", "fuelEnough"]);

export interface AnswerOpts {
  /** Interne : d'où vient la conso attendue posée sur la trame (`withExpected`). */
  expected?: ExpectedSource;
  /** Interne : réponse déjà signalée « peu de tours mesurés ». */
  fewLaps?: boolean;
  entities?: Entities;
  /** Question normalisée (résolution d'un nom de pilote cité). */
  norm?: string;
  pitLossSec: number;
  fuelReserveLaps: number;
  /** Multiclasse : position/écarts dans la classe (réglage, défaut oui). */
  classPositions?: boolean;
  /** Unité des pressions dites à la radio. */
  pressureUnit?: PressureUnit;
  /** Boîte non réglable d'après le setup chargé (`.svm` lu) ; absent : selon la classe. */
  gearFixed?: boolean;
  /** Setup chargé (`.svm` lu) : réglages possibles sur cette voiture. */
  setup?: SvmFile | null;
  /** Langue de la question (« jusqu'à la fin »). */
  lang?: string;
}

const inSession = (d: LiveData | null): d is LiveData =>
  !!d && d.connected && !d.paused && !!d.session && !!d.player;

/**
 * Pourquoi aucune réponse en direct : jeu non relié, séance en pause, ou dans les menus.
 * Un seul « pas de session » laissait croire à une panne quand on était juste au menu.
 */
export function noSessionKey(d: LiveData | null): string {
  if (!d || !d.connected) return "live.spNoGame";
  if (d.paused) return "live.spPausedSession";
  return "live.spInMenus";
}

const meOf = (d: LiveData) => d.standings.find((s) => s.is_player) ?? null;

/** Plusieurs classes en piste ? */
const multiclass = (d: LiveData) => new Set(d.standings.map((s) => s.vehicle_class)).size > 1;

/** Référence de tour du joueur (meilleur, sinon dernier), en s. */
function myRefLap(d: LiveData): number {
  const p = d.player!;
  return p.best_lap_time > 0 ? p.best_lap_time : p.last_lap_time > 0 ? p.last_lap_time : 0;
}

/** Écart (s) avec une autre voiture du même tour, null sinon (`gapWith`). */
const gapTo = (d: LiveData, me: LiveStanding, s: LiveStanding) => gapWith(me, s, d.standings, d.session?.track_length);

/**
 * Écart entre toi et une voiture : « à X secondes » / « à N tours », avec le
 * sens (« devant toi » / « derrière toi ») si `directional`. Même règle que le classement :
 * moins d'un tour en piste se dit en secondes, quel que soit le compteur (audit I-2, L-11, C-2).
 */
function relGap(t: Tr, d: LiveData, me: LiveStanding, s: LiveStanding, directional = false): string {
  const dl = s.laps_behind_leader - me.laps_behind_leader;
  const dt = s.time_behind_leader - me.time_behind_leader;
  const ahead = dl < 0 || (dl === 0 && dt < 0);
  const side = directional ? (ahead ? "Ahead" : "Behind") : "";
  const g = gapTo(d, me, s);
  if (g == null && dl !== 0) return t(`live.spRelLaps${side}`, { count: Math.abs(dl) });
  return t(`live.spRelSec${side}`, { time: (g ?? Math.abs(dt)).toFixed(1) });
}

/** « en GT3 » / « au général ». */
const classLabel = (t: Tr, cls: string | null) => (cls ? t("live.spInClass", { cls }) : t("live.spOverall"));

/** Voisin de classe (devant = -1, derrière = +1). */
function classNeighbor(d: LiveData, me: LiveStanding, dir: -1 | 1): LiveStanding | null {
  return (
    d.standings.find((s) => s.vehicle_class === me.vehicle_class && s.class_position === me.class_position + dir) ??
    null
  );
}

/**
 * Classe visée par la question (clé radio), ou null = général. Sans classe citée, le
 * réglage « positions dans la classe » décide : coupé, « le 3 » est le 3e au général.
 */
function targetClass(d: LiveData, me: LiveStanding, e: Entities | undefined, classPos = true): string | null {
  if (e?.cls) return e.cls;
  if (e?.overall || !classPos || !multiclass(d)) return null;
  return radioClass(me.vehicle_class);
}

function findAtPosition(d: LiveData, pos: number, cls: string | null): LiveStanding | null {
  if (!cls) return d.standings.find((s) => s.position === pos) ?? null;
  return d.standings.find((s) => radioClass(s.vehicle_class) === cls && s.class_position === pos) ?? null;
}

/**
 * Horizon d'une question d'essence, en tours : « pour 20 tours », « for 45 minutes »
 * (minutes → tours au meilleur tour, sinon au dernier). Null si la phrase n'en dit rien.
 */
export function fuelHorizonLaps(norm: string, d: LiveData): number | null {
  const n = ` ${norm} `;
  const laps = / (?:pour|for|para|fur|per|durante) (\d{1,3}) (?:tours?|laps?|vueltas?|runden?|giri|giro|voltas?) /.exec(n);
  if (laps) {
    const v = Number(laps[1]);
    return v > 0 && v <= 500 ? v : null;
  }
  const mins = / (?:pour|for|para|fur|per|durante) (\d{1,3}) ?(?:minutes?|min|minutos?|minuten?|minuti) /.exec(n);
  const hours = / (?:pour|for|para|fur|per|durante) (\d{1,2}) ?(?:heures?|hours?|h|horas?|stunden?|ore) /.exec(n);
  const sec = mins ? Number(mins[1]) * 60 : hours ? Number(hours[1]) * 3600 : 0;
  if (!sec) return null;
  const me = d.standings.find((s) => s.is_player);
  const lap = me && me.best_lap_time > 0 ? me.best_lap_time : (me?.last_lap_time ?? 0);
  return lap > 0 ? Math.max(1, Math.ceil(sec / lap)) : null;
}

/** « Quel tour ? » (le tour en cours) plutôt que « combien de tours faits ? ». */
export function asksCurrentLap(norm: string): boolean {
  const n = ` ${norm} `;
  if (/ (fait|faits|boucles?|effectues|done|did|completed?|so far|llevo|dado|hecho|completadas|gefahren|habe|hab|fatto|completato|fatti|fiz|dei|feitas) /.test(n)) return false;
  return / (quel|what|which|que|welche[rm]?|che|a che|em que) (tour|lap|vuelta|runde|giro|volta) |(tour|lap) (is it|are we on|am i on)| quel tour /.test(n);
}

/** Voiture citée par son numéro ou par un nom de pilote (token ≥ 3 lettres). */
export function findCited(d: LiveData, e: Entities | undefined, norm: string | undefined): LiveStanding | null {
  if (e?.carNo) {
    const byNo = d.standings.find((s) => carNumber(s.vehicle_name) === e.carNo);
    if (byNo) return byNo;
  }
  return norm ? (citedByName(d, norm) ?? fuzzyCited(d, norm)) : null;
}

/** Voiture dont le pilote est nommé mot pour mot dans la phrase, ou null. */
function citedByName(d: LiveData, norm: string | undefined): LiveStanding | null {
  const toks = new Set((norm ?? "").split(" ").filter((w) => w.length >= 3));
  for (const s of d.standings) {
    const parts = normalize(radioName(s.driver), "en").split(" ").filter((w) => w.length >= 3);
    if (parts.some((p) => toks.has(p))) return s;
  }
  return null;
}

/** Mots trop courants pour être pris pour un nom mal dicté. */
const NAME_STOP = new Set([
  ...Object.values(TOPIC_WORDS).flat(),
  "restants", "restant", "reste", "freins", "freios", "frenos", "bremsen", "freni", "brakes", "temps", "tempo", "tiempo", "times", "sector", "secteur",
  "wetter", "gomme", "gomma", "pneus", "pneumatici", "reifen", "neumaticos", "tyres", "tires", "essence", "benzina", "carburant", "fuel", "pluie",
  "pioggia", "regen", "lluvia", "chuva", "meteo", "tours", "laps", "vueltas", "runden", "giri", "voltas", "perds", "pierdo", "perdo", "verliere",
  "devant", "derriere", "combien", "ecart", "voiture", "position", "behind", "ahead", "where", "about", "which", "delante", "detras", "hinter", "davanti", "dietro", "atras", "frente"]);

/**
 * Nom dicté approché (« Verstapen » pour « Verstappen ») : clé phonétique égale, sinon
 * distance d'édition ≤ 1 (≤ 2 au-delà de 8 lettres) et même première lettre. Mots de
 * 5 lettres au moins ; deux voitures aussi proches → aucune correction.
 */
export function fuzzyCited(d: LiveData, norm: string): LiveStanding | null {
  const words = norm.split(" ").filter((w) => w.length >= 5 && !NAME_STOP.has(w));
  if (!words.length) return null;
  let best: { s: LiveStanding; score: number } | null = null;
  let tie = false;
  for (const s of d.standings) {
    if (s.is_player) continue;
    const parts = normalize(radioName(s.driver), "en").split(" ").filter((w) => w.length >= 4);
    let score = 0;
    parts.forEach((part, idx) => {
      const last = idx === parts.length - 1;
      for (const w of words) {
        const pk = phonetic(part);
        const wk = phonetic(w);
        if (pk.length < 5 || wk.length < 5 || Math.abs(pk.length - wk.length) > 2) continue;
        const dist = editDistance(pk, wk);
        const max = Math.max(pk.length, wk.length) >= 8 ? 2 : 1;
        const near = pk === wk || (dist <= max && pk.slice(0, 2) === wk.slice(0, 2));
        if (near) score = Math.max(score, (w === part ? 3 : 2) * (last ? 1 : 0.5));
      }
    });
    if (score < 1.5) continue;
    if (!best || score > best.score + 0.99) {
      best = { s, score };
      tie = false;
    } else if (Math.abs(score - best.score) < 1) tie = true;
  }
  return best && !tie ? best.s : null;
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

// Autonomie en énergie virtuelle : `liveRange.ts` (partagé avec le coach).
export { energyPerLap } from "./liveRange";

/**
 * Longueur d'un relais à plein (tours) : la plus courte entre le réservoir plein et 100 %
 * d'énergie, quelle que soit la ressource qui limite maintenant (audit 2026-12-19, C-4).
 */
function nextStintLaps(d: LiveData, _energy?: boolean): number | null {
  const tel = d.telemetry;
  const per = energyPerLap(d);
  const byEnergy = per ? 1 / per : null;
  const byFuel = tel && tel.fuel_consumption > 0 && tel.fuel_capacity > 0 ? tel.fuel_capacity / tel.fuel_consumption : null;
  return byEnergy != null && byFuel != null ? Math.min(byEnergy, byFuel) : (byEnergy ?? byFuel);
}

/** Fenêtre d'arrêt courante (carburant + énergie virtuelle). */
export function currentPitWindow(d: LiveData) {
  const p = d.player!;
  const tel = d.telemetry;
  const strat = computeStrategy(d.session, p, tel, lapsBehindLeader(d), d.standings);
  return {
    strat,
    // Arrêt décidé sur la vraie distance, sans la marge de sécurité (D-103).
    info: pitWindow(p.total_laps, tel?.fuel_laps_remaining ?? 0, energyLaps(d), stopLapsToCover(strat), playerLapFraction(d)),
    lapFrac: playerLapFraction(d),
  };
}

/**
 * Prévision validée pour la séance en cours : prochaine pluie, ou « sec », ou null. `now` :
 * pluie déjà annoncée maintenant ; avec `end` à null, elle dure jusqu'à la fin de la séance.
 */
export function currentForecast(
  d: LiveData,
): { now: boolean; rain: { inS: number; chance: number } | null; end: { inS: number } | null } | null {
  const sc = d.session!;
  if (sc.end_et <= 0) return null;
  const frac = Math.min(1, Math.max(0, sc.session_time / sc.end_et));
  const nodes = activeForecast(d, frac)?.nodes;
  if (!nodes) return null;
  return { now: rainNow(nodes, frac), rain: nextRain(nodes, frac, sc.end_et), end: rainEnd(nodes, frac, sc.end_et) };
}

/** Prévision retenue : celle du jeu si cohérente, sinon le `.wet` validé. */
export function activeForecast(d: LiveData, frac: number): { nodes: WetNode[]; source: "game" | "wet" } | null {
  const sc = d.session;
  if (!sc) return null;
  const game = gameForecast(d.rest, sc.session);
  const key = wetSession(sc.session);
  const wet = key ? (engineer.forecast?.data[key] ?? null) : null;
  return pickForecast(game ? fromGameNodes(game) : null, wet, engineer.forecastValid, frac, d.weather?.air_temp ?? NaN);
}

/** « dans environ N minutes » / « dans moins d'une minute ». */
export function whenMinutes(t: Tr, seconds: number): string {
  const min = Math.round(seconds / 60);
  return min < 1 ? t("live.inLessMinute") : t("live.inMinutes", { n: min });
}

/** « dans moins d'un tour » / « dans un tour » / « dans N tours ». */
export function whenLaps(t: Tr, laps: number): string {
  if (laps < 1) return t("live.inLessLap");
  const n = Math.round(laps);
  return n === 1 ? t("live.inOneLap") : t("live.inLaps", { n });
}

export function rankGap(myCls: string) {
  return (cls: string) => Math.max(1, classRank(cls) - classRank(myCls));
}

/** Cible « voiture devant / derrière » dans une question (texte normalisé). */
const LEADER_RX = / (leader|en tete|premier|first|lider|primero|fuhrende[rnm]?|erster|primo|in testa|primeiro) /;
const AHEAD_RX = / (devant|ahead|in front|delante|vordermann|vorne|davanti) /;
const BEHIND_RX = / (derriere|behind|detras|hintermann|hinten|dietro) /;

/** Ce qui suit la préposition dans « écart avec Martin », « gap to Martin ». */
const GAP_WITH_RX = / (?:avec|sur|to|with|con|zu|auf|da|para|com) (.+) $/;
/** Au-delà (s) sur un secteur, l'un des deux tours n'est pas représentatif (stand, sortie de piste). */
const SECTOR_OFF_S = 8;

/** Perte moyenne en deçà de laquelle un virage n'est pas cité (s). */
const LOSS_MIN_S = 0.05;

const tenths = (s: number) => Math.max(1, Math.round(s * 10));

/** Virage d'une perte mesurée : le nom ou le numéro que dit la radio, pas celui du coach. */
const lossCorner = (l: CornerLoss) => cornerNamer.forUid(l.uid) ?? l.n;

/** Une perte en une phrase : le conseil chiffré s'il y en a un, sinon le virage seul. */
function lossLine(t: Tr, l: CornerLoss): string {
  const tip = tipText(t, l);
  return tip ? t("live.aCoachMeTip", { tip, d: tenths(l.meanDt) }) : t("live.aCoachMeItem", { n: lossCorner(l), d: tenths(l.meanDt) });
}

/** Conseil chiffré du virage, en une formulation (gabarit « A | B » : la 1re suffit), ou "". */
function tipText(t: Tr, l: CornerLoss): string {
  if (!l.tip) return "";
  const n = lossCorner(l);
  return splitVariants(t(`live.${l.tip.suffix}`, "n" in l.tip.vars ? { ...l.tip.vars, n } : l.tip.vars))[0] ?? "";
}

/** Distance maximale entre un virage cité et le passage mesuré par le coach (m). */
const CITED_M = 150;

/** Pertes mesurées aux virages cités (nom ou numéro), la plus coûteuse d'abord. */
export function lossesAt(corners: readonly { dist: number }[], lapLen: number): CornerLoss[] {
  return coachCornerLosses().filter((l) => {
    const d = apexFromUid(l.uid);
    return d != null && corners.some((c) => {
      const gap = Math.abs(c.dist - d);
      return Math.min(gap, lapLen > 0 ? Math.abs(lapLen - gap) : gap) <= CITED_M;
    });
  });
}

/** « Et à Tosa ? », « je perds quoi au virage 7 ? » : ce que le coach y a mesuré. */
export function citedCornerAnswer(cited: { said: string; corners: readonly { dist: number }[] }, lapLen: number, t: Tr): string {
  if (!cited.corners.length) return t("live.spCornerUnknown", { n: cited.said });
  return citedLossLine(t, cited.said, lossesAt(cited.corners, lapLen), coachCornerLosses(), coachTrafficMutes());
}

/**
 * Réponse sur un virage cité (pure) : sa perte, ou s'il est bon, la perte principale
 * ailleurs. `found` = pertes mesurées à ce virage, `all` = toutes, `traffic` = passages
 * écartés par le trafic.
 */
export function citedLossLine(t: Tr, said: string, found: readonly CornerLoss[], all: readonly CornerLoss[], traffic: number): string {
  if (!found.length) return all.length ? t("live.aCoachNone") : noLossLine(t, [], traffic);
  if (found[0].meanDt >= LOSS_MIN_S) return lossLine(t, found[0]);
  // Virage cité bon : dire où part le temps, plutôt que « rien à signaler » seul.
  const elsewhere = all.find((l) => l.meanDt >= LOSS_MIN_S && !found.some((f) => f.uid === l.uid));
  return elsewhere
    ? tv(t, "live.aCoachCornerOkElse", { n: said, m: lossCorner(elsewhere), d: tenths(elsewhere.meanDt) })
    : tv(t, "live.aCoachCornerOk", { n: said });
}

/**
 * « Où je perds ? » (pure) : la perte principale, avec sa cause mesurée (freinage,
 * vitesse mini, gaz…) quand le coach en a une. `all` est trié du plus coûteux au moins.
 */
export function whereLoseLine(t: Tr, all: readonly CornerLoss[], traffic: number): string {
  const top = all.find((l) => l.meanDt >= LOSS_MIN_S);
  if (!top) return noLossLine(t, all, traffic);
  const tip = tipText(t, top);
  return tip
    ? tv(t, "live.aWhereLoseTip", { tip, d: tenths(top.meanDt) })
    : tv(t, "live.aWhereLose", { n: lossCorner(top), d: tenths(top.meanDt) });
}

/** Passages mis en silence par le trafic au-delà desquels « pas assez de mesures » serait faux. */
const TRAFFIC_MUTES_MIN = 3;

/**
 * Aucune perte à citer. Trois cas distincts : des passages mesurés mais aucun virage ne
 * coûte un demi-dixième (`all` non vide), des passages écartés par le trafic, ou pas
 * encore assez de passages.
 */
function noLossLine(t: Tr, all: readonly CornerLoss[], traffic: number): string {
  if (all.length) return tv(t, "live.aCoachNothingCosts");
  if (traffic >= TRAFFIC_MUTES_MIN) return tv(t, "live.aCoachTraffic");
  return t("live.aCoachNone");
}

/** Formulations des conseils : une tournure différente à chaque réponse (gabarits « a | b | c »). */
const advicePicker = new VariantPicker();
const tv = (t: Tr, key: string, vars?: Record<string, unknown>) => advicePicker.pick(key, t(key, vars as never));

/** Conso à viser, arrondie vers le bas : la tenir suffit toujours. */
const floorTo = (v: number, digits: number) => {
  const k = 10 ** digits;
  return String(Math.floor(v * k + 1e-9) / k);
};

/** « Un tour de plus : 2,91 litres au tour, 3 % de moins » (D-136), ou null s'il n'y a rien à dire. */
function extraLapsText(t: Tr, extra: ExtraLap[], tooMuchPct: number | null, energy: boolean, perLap: number): string | null {
  if (tooMuchPct != null) return tv(t, "live.spStintMoreTooMuch", { pct: tooMuchPct });
  const [one, two] = extra;
  if (!one) return null;
  if (energy) {
    // Une décimale, sauf si la cible et la conso actuelle se diraient pareil.
    const digits = Number(floorTo(one.target, 1)) < Number(perLap.toFixed(1)) ? 1 : 2;
    const vars = { a: floorTo(one.target, digits), now: String(Number(perLap.toFixed(digits))) };
    const first = tv(t, "live.spStintMoreEnergy1", vars);
    return two ? `${first}. ${tv(t, "live.spStintMoreEnergy2", { b: floorTo(two.target, digits) })}` : first;
  }
  const first = tv(t, "live.spStintMoreFuel1", { a: floorTo(one.target, 2), pa: one.pct });
  return two ? `${first}. ${tv(t, "live.spStintMoreFuel2", { b: floorTo(two.target, 2), pb: two.pct })}` : first;
}

/** Pneus du joueur pour les conseils : gomme restante et usure par tour. */
function tyreState(d: LiveData): TyreState | null {
  const wear = wheelWear(d.telemetry?.wheels);
  return wear ? { wear, perLap: engineer.tyreWear.perLap(), cliff: cliffFor(d.telemetry?.front_compound) } : null;
}

/** Voisin suivi par l'estimateur d'écart (null si tendance inconnue). */
function rivalOf(side: "ahead" | "behind"): Rival | null {
  const c = engineer.closing.current(side);
  return c ? { driver: c.driver, gap: c.gap, rate: c.rate, trend: c.trend } : null;
}

/** Patinages et blocages par tour mesurés en piste (null avant les premiers tours). */
function electronics(): Electronics | null {
  return useChassisStore.getState().report?.electronics ?? null;
}

/** Piste mouillée (pluie ou trajectoire humide). */
const wetTrack = (d: LiveData) => (d.weather?.rain ?? 0) > 0.1 || (d.weather?.path_wetness_avg ?? 0) > 0.1;

/** Entrées communes « essence / pneus / rivaux » des conseils. */
function pushInput(d: LiveData, o: AnswerOpts): PushInput {
  const { strat, info } = currentPitWindow(d);
  // Vraie distance : la marge de fin ne fait pas dire « économise » à elle seule (D-103).
  const lapsLeft = stopLapsToCover(strat);
  const perStint = info ? nextStintLaps(d, info.limitedBy === "energy") : null;
  // Fraction du tour comprise, comme « combien d'arrêts ? » : même effort annoncé (audit M-8).
  const alt = info ? saveAlternative(lapsLeft, info.rangeLaps, perStint, o.pitLossSec, playerLapFraction(d)) : null;
  return {
    lapsLeft,
    rangeLaps: info?.rangeLaps ?? null,
    limitedBy: info?.limitedBy ?? "fuel",
    savePct: alt?.pct ?? null,
    tyres: tyreState(d),
    temps: (d.telemetry?.wheels ?? []).map((w) => w.temp),
    window: tyreWindow(meOf(d)?.vehicle_class, wetTrack(d)),
    ahead: rivalOf("ahead"),
    behind: rivalOf("behind"),
  };
}

/** Phrase d'un conseil TC / ABS (préfixe de clé `live.spTc` ou `live.spAbs`). */
function aidLine(t: Tr, k: "Tc" | "Abs", a: AidAdvice): string | null {
  switch (a.verdict) {
    case "up":
      return tv(t, `live.sp${k}Up`, { from: a.from, to: a.to, n: a.perLap });
    case "max":
      return tv(t, `live.sp${k}Max`, { from: a.from, n: a.perLap });
    case "down":
      return tv(t, `live.sp${k}Down`, { from: a.from, to: a.to });
    case "keep":
      return tv(t, `live.sp${k}Keep`, { from: a.from });
    case "none":
      return tv(t, `live.sp${k}None`);
    default:
      return null;
  }
}

function biasLine(t: Tr, b: BiasAdvice): string | null {
  if (b.verdict === "rearward") return tv(t, "live.spBiasRearward", { front: b.front.toFixed(1), to: b.to.toFixed(1), n: b.perLap });
  if (b.verdict === "forward") return tv(t, "live.spBiasForward", { front: b.front.toFixed(1), to: b.to.toFixed(1), n: b.perLap });
  if (b.verdict === "keep") return tv(t, "live.spBiasKeep", { front: b.front.toFixed(1) });
  return null;
}

/**
 * Réponse à « la 7 : l'écart, son chrono ou ses pneus ? » (`carPick.ts`) pour la voiture
 * `no` : l'écart est la fiche de la voiture ; le chrono, ses derniers / meilleurs tours ;
 * les pneus, d'après son dernier arrêt lu dans le jeu.
 */
export function carPickAnswer(what: CarPickWhat, data: LiveData | null, no: string, t: Tr, o: AnswerOpts): string {
  const e: Entities = { carNo: no };
  if (what === "gap") return answerIntent("carInfo", data, t, { ...o, entities: e, norm: no });
  if (!inSession(data)) return t(noSessionKey(data));
  const car = findCited(data, e, no);
  if (!car) return t("live.spCarUnknown", { no });
  if (car.is_player) return t("live.spCarIsYou");
  const name = t("live.spCarNo", { no });
  if (what === "lap") {
    const last = lapVoice(car.last_lap_time, t);
    const best = lapVoice(car.best_lap_time, t);
    if (!last && !best) return tv(t, "live.spCarLapNone", { car: name });
    return tv(t, "live.spCarLap", { car: name, last: last || best, best: best || last });
  }
  const ty = carTyres(data, car);
  if (!ty) return tv(t, "live.spCarTyresUnknown", { car: name, stops: car.num_pitstops });
  if (ty.laps == null) return tv(t, "live.spCarTyresChanged", { car: name, changed: ty.changed });
  return tv(t, "live.spCarTyres", { car: name, laps: ty.laps, changed: ty.changed });
}

/** « 47 %, ça suffit pour 20 minutes ? » : les tours que couvre la quantité, face au besoin. */
function enoughText(d: LiveData, t: Tr, o: AnswerOpts): string {
  const ask = parseEnough(o.norm ?? "");
  if (!ask) return t("live.spNoData");
  const me = meOf(d);
  const strat = computeStrategy(d.session!, d.player!, d.telemetry, lapsBehindLeader(d), d.standings);
  const hasEnergy = (d.extended?.virtual_energy ?? 0) > 0;
  const v = enoughVerdict(ask, {
    hasEnergy,
    energyPerLap: energyPerLap(d),
    fuelPerLap: d.telemetry?.fuel_consumption ?? 0,
    capacityL: d.telemetry?.fuel_capacity ?? 0,
    lapS: paceLapTime(me?.last_lap_time ?? 0, me?.best_lap_time ?? 0),
    lapsToCover: strat?.lapsToCover ?? null,
    reserveLaps: o.fuelReserveLaps,
    finishMarginLaps: strat?.finishMarginLaps ?? 0,
  });
  if (v.verdict === "unknown") return o.expected || o.fewLaps ? t("live.spNoData") : tv(t, "live.spStintUnknown");
  const litres = ask.unit === "litres";
  const n = String(ask.value);
  const q = t(litres ? "live.spEnoughL" : hasEnergy ? "live.spEnoughE" : "live.spEnoughT", { n });
  const key = { yes: "live.spEnoughYes", no: "live.spEnoughNo", tight: "live.spEnoughTight", range: "live.spEnoughRange" }[v.verdict];
  const parts = [tv(t, key, { what: q, laps: v.laps, need: "need" in v ? v.need : 0 })];
  if (litres && hasEnergy) parts.push(t("live.pitReqEnergyPct"));
  // « 40 litres, ça suffit », sans dire pour quoi : si c'était un ordre, la phrase à dire.
  else if (ask.bare) parts.push(t(litres ? "live.spEnoughSayL" : "live.spEnoughSayPct", { n }));
  return parts.join(". ");
}

/** « Le train avant flotte » : ce que les mesures en disent, les pneus de l'essieu, le réglage à essayer. */
function feelText(d: LiveData, t: Tr, o: AnswerOpts): string {
  const feel = parseFeel(o.norm ?? "");
  if (!feel || feel === "lock") return t("live.spNoData");
  const parts: string[] = [];
  const c = checkFeel(feel, useChassisStore.getState().report);
  const label = (s: string) => t(`setupAssistant.symptom.${s}`).split(" (")[0];
  if (c.verdict === "seen") {
    const s = c.symptom;
    const phase = s.symptom === "understeer" || s.symptom === "oversteer" ? `, ${t(`setupAssistant.phase.${s.phase}`)}, ${t(`setupAssistant.regime.${s.regime}`)}` : "";
    parts.push(tv(t, "live.spFeelSeen", { what: `${label(s.symptom)}${phase}` }));
    if (s.driver) parts.push(t(`chassis.driver.${s.driver}`));
  } else if (c.verdict === "clean") parts.push(tv(t, "live.spFeelClean", { laps: c.laps }));
  const wet = wetTrack(d);
  const tyres = feelTyres(feel, (d.telemetry?.wheels ?? []).map((w) => w.temp), tyreWindow(meOf(d)?.vehicle_class, wet));
  if (tyres) parts.push(t(`live.spFeel${tyres.cold ? "Cold" : "Hot"}${tyres.front ? "Front" : "Rear"}`, { temp: tyres.temp }));
  // Un réglage seulement si le défaut est mesuré, que le pilotage n'en est pas la cause et que les pneus sont bons.
  if (c.verdict === "seen" && !c.symptom.driver && !tyres && o.setup) {
    const r = recommend(o.setup, c.symptom.symptom, c.symptom.phase, c.symptom.regime).find((x) => !x.atLimit);
    if (r) parts.push(t("live.spFeelTry", { what: `${t(`setupAssistant.lever.${r.lever}`)}, ${t(r.dir > 0 ? "setupAssistant.up" : "setupAssistant.down")}` }));
  }
  return parts.length ? parts.join(". ") : tv(t, "live.spFeelUnknown");
}

/**
 * Ressenti que ni les mesures ni les pneus n'expliquent : l'ingénieur demande où dans le virage
 * (D-143). `said` : le moment déjà dit (« en sortie »), donc rien à demander. Null : réponse habituelle.
 */
export function feelToAsk(d: LiveData | null, o: Pick<AnswerOpts, "norm">): { pending: PendingFeel; said: FeelPhase | null; laps: number } | null {
  const feel = parseFeel(o.norm ?? "");
  if (!d || (feel !== "understeer" && feel !== "oversteer")) return null;
  const c = checkFeel(feel, useChassisStore.getState().report);
  if (c.verdict === "seen") return null;
  if (feelTyres(feel, (d.telemetry?.wheels ?? []).map((w) => w.temp), tyreWindow(meOf(d)?.vehicle_class, wetTrack(d)))) return null;
  const said = parseFeelPhase(o.norm ?? "");
  return { pending: { feel, braking: said === "brake" }, said: said === "brake" ? null : said, laps: c.verdict === "clean" ? c.laps : 0 };
}

/** Conseil de pilotage pour ce moment du virage, puis un réglage si le défaut continue. */
export function feelAdvice(feel: PendingFeel["feel"], phase: FeelPhase, t: Tr, setup: AnswerOpts["setup"]): string {
  const parts = [tv(t, `live.spFeelTip_${feel}_${phase}`)];
  if (setup) {
    const r =
      phase === "brake" ? recommend(setup, "brakeInstability", "entry", "medium") : recommend(setup, feel, phase, "medium");
    const free = r.find((x) => !x.atLimit);
    if (free) parts.push(t("live.spFeelStays", { what: `${t(`setupAssistant.lever.${free.lever}`)}, ${t(free.dir > 0 ? "setupAssistant.up" : "setupAssistant.down")}` }));
  }
  return parts.join(". ");
}

/** Sous ce nombre de tours mesurés, une réponse de conso ou d'arrêt dit qu'elle peut bouger. */
const FEW_LAPS = 3;

/** Réponse suivie de l'origine du chiffre, quand il ne vient pas d'une mesure de la séance. */
const withSource = (t: Tr, text: string, src: ExpectedSource) =>
  `${text.replace(/[.\s]+$/, "")}. ${tv(t, src === "practice" ? "live.spFromPractice" : "live.spFromCommunity")}`;

export function answerIntent(intent: AnswerIntent, data: LiveData | null, t: Tr, o: AnswerOpts): string {
  if (!inSession(data)) return t(noSessionKey(data));
  if (!o.expected && EXPECTED_INTENTS.has(intent)) {
    const x = withExpected(data, engineer.expected);
    if (x) {
      const text = answerIntent(intent, x.data, t, { ...o, expected: x.source });
      // Pneus : la réponse ajoute elle-même l'origine (elle peut ne parler que de la pluie).
      return intent === "tyreChange" || text === t("live.spNoData") ? text : withSource(t, text, x.source);
    }
    // Mesuré, mais sur un ou deux tours : le dire (audit 2026-12-22, A-09).
    const n = engineer.fuelPace.count();
    if (!o.fewLaps && intent !== "tyreChange" && n > 0 && n < FEW_LAPS && (data.telemetry?.fuel_consumption ?? 0) > 0) {
      const text = answerIntent(intent, data, t, { ...o, fewLaps: true });
      return text === t("live.spNoData") ? text : `${text.replace(/[.\s]+$/, "")}. ${tv(t, "live.spFewLaps")}`;
    }
  }
  const d = data;
  const p = d.player!;
  const me = meOf(d);
  const e = o.entities;
  const noData = t("live.spNoData");

  // « Écart avec Martin » : la voiture nommée, pas celles de devant et de derrière.
  if (intent === "gap" && me && o.norm) {
    const named = GAP_WITH_RX.exec(` ${o.norm} `)?.[1];
    const car = named ? findCited(d, undefined, named) : null;
    if (car && !car.is_player) return answerIntent("carInfo", data, t, { ...o, norm: named });
  }

  // « Combien d'essence pour 20 tours / 45 minutes ? » : l'horizon demandé, pas la fin.
  if (intent === "fuel" && o.norm) {
    const h = fuelHorizonLaps(o.norm, d);
    const tel = d.telemetry;
    const fuelLaps = tel && tel.fuel_consumption > 0 ? tel.fuel / tel.fuel_consumption : null;
    // Énergie virtuelle plus courte que l'essence : c'est elle qui décide, comme plus bas.
    const per = energyPerLap(d);
    const eLaps = energyLaps(d);
    if (h != null && per && eLaps != null && (fuelLaps == null || eLaps < fuelLaps)) {
      const short = h - eLaps;
      return short * per > 0.001
        ? tv(t, "live.spEnergyHorizonShort", { laps: h, need: Math.ceil(h * per * 100 - 1e-9), short: Math.ceil(short * per * 100 - 1e-9) })
        : tv(t, "live.spEnergyHorizonOk", { laps: h, count: Math.max(0, Math.floor(-short)) });
    }
    if (h != null && tel && fuelLaps != null) {
      const need = h * tel.fuel_consumption;
      const short = need - tel.fuel;
      return short > 0.1
        ? t("live.spFuelHorizonShort", { laps: h, need: need.toFixed(1), short: short.toFixed(1) })
        : t("live.spFuelHorizonOk", { laps: h, count: Math.max(0, Math.floor(fuelLaps - h)) });
    }
  }

  // Hypercar (énergie virtuelle) : c'est l'énergie, pas les litres, qui fixe la fin du
  // relais. Quand elle limite, la réponse « essence » parle d'énergie.
  if (intent === "fuel") {
    const eLaps = energyLaps(d);
    const per = energyPerLap(d);
    const fuelLaps = d.telemetry?.fuel_laps_remaining ?? 0;
    if (eLaps != null && per && (!(fuelLaps > 0) || eLaps < fuelLaps)) {
      const es = computeStrategy(d.session, p, d.telemetry, lapsBehindLeader(d), d.standings);
      const left = es?.lapsToCover ?? null;
      // Même verdict que l'essence et la fenêtre d'arrêt (D-99) : il manque (énergie à
      // remettre, réserve comprise), ça passe sous la réserve, ou la marge.
      const v = finishVerdict(eLaps, left, o.fuelReserveLaps, es?.finishMarginLaps);
      if (v) {
        if (v.kind === "short") return t("live.spEnergyShort", { pct: Math.ceil(v.toReserveLaps * per * 100 - 1e-9) });
        if (v.kind === "tight") return tv(t, "live.spEnergyTight");
        return t("live.spEnergyToEnd", { count: Math.floor(v.marginLaps) });
      }
      return t("live.spEnergyLaps", { n: Math.floor(eLaps), pct: Math.round((d.extended?.virtual_energy ?? 0) * 100) });
    }
  }

  switch (intent) {
    case "ahead":
    case "behind": {
      if (!me) return noData;
      const cls = radioClass(me.vehicle_class);
      const car = classNeighbor(d, me, intent === "ahead" ? -1 : 1);
      if (!car) return t(intent === "ahead" ? "live.spNobodyAhead" : "live.spNobodyBehind", { cls });
      return t(intent === "ahead" ? "live.spWhoAhead" : "live.spWhoBehind", {
        name: radioName(car.driver),
        pos: car.class_position,
        cls,
        gap: relGap(t, d, me, car),
      });
    }

    case "classLeader": {
      if (!me) return noData;
      const cls = targetClass(d, me, e, o.classPositions ?? true);
      const lead = findAtPosition(d, 1, cls);
      const label = classLabel(t, cls);
      if (!lead) return noData;
      if (lead.is_player) return t("live.spClassLeaderMe", { cls: label });
      return t("live.spClassLeader", { cls: label, name: radioName(lead.driver), gap: relGap(t, d, me, lead, true) });
    }

    case "positionOf": {
      if (!me || !e?.pos) return noData;
      const cls = targetClass(d, me, e, o.classPositions ?? true);
      const label = classLabel(t, cls);
      const car = findAtPosition(d, e.pos, cls);
      if (!car) return t("live.spPositionNone", { pos: e.pos, cls: label });
      if (car.is_player) return t("live.spPositionMe", { pos: e.pos, cls: label });
      return t("live.spPositionOf", { pos: e.pos, cls: label, name: radioName(car.driver), gap: relGap(t, d, me, car, true) });
    }

    case "carInfo": {
      if (!me) return noData;
      const car = findCited(d, e, o.norm);
      if (!car) return e?.carNo ? t("live.spCarUnknown", { no: e.carNo }) : noData;
      if (car.is_player) return t("live.spCarIsYou");
      const no = carNumber(car.vehicle_name);
      const vars = {
        name: radioName(car.driver),
        pos: car.class_position,
        cls: radioClass(car.vehicle_class),
        gap: relGap(t, d, me, car, true),
      };
      return no ? t("live.spCarInfo", { ...vars, car: t("live.spCarNo", { no }) }) : t("live.spCarInfoNoNum", vars);
    }

    case "closing": {
      const c = engineer.closing.current("ahead");
      if (!c) return t("live.spClosingUnknown");
      const name = radioName(c.driver);
      const dd = Math.abs(c.rate).toFixed(1);
      if (c.trend === "closing")
        return c.lapsToCatch != null
          ? t("live.spClosingYes", { name, d: dd, n: c.lapsToCatch })
          : t("live.spClosingSlow", { name, d: dd });
      if (c.trend === "opening") return t("live.spClosingNo", { name, d: dd });
      if (c.trend === "stable") return t("live.spClosingStable", { name });
      return t("live.spClosingUnknown");
    }

    case "traffic": {
      if (!me) return noData;
      const ref = myRefLap(d);
      const cars = onTrack(d, ref);
      if (!cars.length) return noData;
      const pack = slowerPackAhead(cars, ref, rankGap(me.vehicle_class));
      if (pack)
        return t("live.spTrafficPack", { n: pack.count, cls: radioClass(pack.cls), when: whenLaps(t, pack.laps) });
      const next = nextSlowerAhead(cars);
      if (next && next.aheadS <= 60)
        return t("live.spTrafficNext", { cls: radioClass(next.standing.vehicle_class), s: Math.round(next.aheadS) });
      return t("live.spTrafficNone");
    }

    case "forecast": {
      const f = currentForecast(d);
      if (!f) return t("live.spForecastNone");
      if (f.end) return t("live.spForecastRainEnd", { when: whenMinutes(t, f.end.inS) });
      // Annoncée dès maintenant et sans fin connue : ce n'est pas « rien d'annoncé ».
      if (f.now) return tv(t, "live.spForecastRainToEnd");
      return f.rain
        ? t("live.spForecastRain", { pct: f.rain.chance, when: whenMinutes(t, f.rain.inS) })
        : t("live.spForecastDry");
    }

    case "tyreTemp": {
      const temps = (d.telemetry?.wheels ?? []).map((w) => w.temp).filter((x) => x > 0 && x < 250);
      if (!temps.length) return noData;
      const [lo, hi] = tyreWindow(me?.vehicle_class, wetTrack(d));
      const min = Math.round(Math.min(...temps));
      const max = Math.round(Math.max(...temps));
      if (min < lo) return t("live.spTyreCold", { temp: min, lo, hi });
      if (max > hi) return t("live.spTyreHot", { temp: max, lo, hi });
      return t("live.spTyreOk", { temp: Math.round(temps.reduce((a, b) => a + b, 0) / temps.length) });
    }

    case "brakeBias": {
      const rear = d.telemetry?.rear_brake_bias ?? 0;
      if (!(rear > 0 && rear < 1)) return noData;
      return t("live.spBrakeBias", { f: ((1 - rear) * 100).toFixed(1) });
    }

    case "brakeTemp": {
      const w = d.telemetry?.wheels;
      const ok = (x: number) => x > 0 && x < 2000; // -1 = donnée non significative
      const front = (w ?? []).slice(0, 2).map((x) => x.brake_temp).filter(ok);
      const rear = (w ?? []).slice(2, 4).map((x) => x.brake_temp).filter(ok);
      if (!front.length && !rear.length) return t("live.spBrakeTempNone");
      const f = front.length ? Math.round(Math.max(...front)) : 0;
      const r = rear.length ? Math.round(Math.max(...rear)) : 0;
      const hi = brakeAvgLimits(me?.vehicle_class ?? "").hot;
      const max = Math.max(f, r);
      const verdict =
        max < BRAKE_COLD_C
          ? t("live.spBrakeTempCold", { lo: BRAKE_COLD_C })
          : max > hi
            ? t("live.spBrakeTempHot", { hi })
            : t("live.spBrakeTempOk");
      // Un essieu sans mesure n'est pas dit « 0 degré » (audit 2026-12-19, I-12).
      const head = !front.length
        ? t("live.spBrakeTempRear", { r })
        : !rear.length
          ? t("live.spBrakeTempFront", { f })
          : t("live.spBrakeTemp", { f, r });
      return `${head}, ${verdict}`;
    }

    case "brakeWear": {
      const pads = brakePads(d.rest);
      if (!pads) return t("live.spBrakePadsNone");
      const pct = (a: number, b: number) => Math.round(Math.min(a, b) * 100);
      let txt = t("live.spBrakePads", { f: pct(pads[0], pads[1]), r: pct(pads[2], pads[3]) });
      // Verdict : tiendront-elles jusqu'au bout (seuil 10 %) ?
      const left = computeStrategy(d.session, p, d.telemetry, lapsBehindLeader(d), d.standings)?.sessionLapsLeft ?? null;
      const lapsTo = engineer.pads.lapsTo(Math.min(...pads));
      if (left != null && lapsTo != null) txt += ". " + t(lapsTo >= left ? "live.spBrakePadsOk" : "live.spBrakePadsChange");
      return txt;
    }

    case "battery": {
      // L'énergie d'un autre (« celui devant », « la 7 », « Verstappen ») : donnée du jeu.
      const n = ` ${o.norm ?? ""} `;
      if (me) {
        const rival = e?.carNo
          ? d.standings.find((s) => carNumber(s.vehicle_name) === e.carNo)
          : e?.pos
            ? findAtPosition(d, e.pos, targetClass(d, me, e, o.classPositions ?? true))
            : AHEAD_RX.test(n)
              ? classNeighbor(d, me, -1)
              : BEHIND_RX.test(n)
                ? classNeighbor(d, me, 1)
                : LEADER_RX.test(n)
                  ? findAtPosition(d, 1, targetClass(d, me, e, o.classPositions ?? true))
                  : citedByName(d, o.norm);
        if (!rival && e?.carNo) return t("live.spCarUnknown", { no: e.carNo });
        if (rival && !rival.is_player) {
          const game = rivalState(d.rest, rival);
          const name = radioName(rival.driver);
          if (game?.energy_pct == null) return tv(t, "live.spRivalEnergyNone", { name });
          const pct = Math.round(game.energy_pct);
          const laps = rivalEnergyLaps(game);
          return laps != null ? tv(t, "live.spRivalEnergyLaps", { name, pct, count: laps }) : tv(t, "live.spRivalEnergy", { name, pct });
        }
      }
      const x = d.extended;
      if (!x || !(x.boost_state > 0)) return t("live.spNoHybrid");
      const soc = Math.round(x.state_of_charge);
      return x.virtual_energy > 0
        ? t("live.spBatteryVe", { soc, ve: Math.round(x.virtual_energy * 100) })
        : t("live.spBattery", { soc });
    }

    case "sessionBest": {
      // Même périmètre que l'annonce du meilleur temps : la classe citée, sinon celle du
      // pilote en multiclasse (réglage « positions dans la classe »), sauf « au général ».
      const inMyClass = !!me && !e?.cls && !e?.overall && (o.classPositions ?? true) && multiclass(d);
      const scoped = (s: LiveStanding) =>
        e?.cls ? radioClass(s.vehicle_class) === e.cls : !inMyClass || s.vehicle_class === me?.vehicle_class;
      let best: LiveStanding | null = null;
      for (const s of d.standings)
        if (scoped(s) && s.best_lap_time > 0 && (!best || s.best_lap_time < best.best_lap_time)) best = s;
      if (!best) return noData;
      const time = lapVoice(best.best_lap_time, t);
      return best.is_player
        ? t(inMyClass ? "live.spSessionBestMeClass" : "live.spSessionBestMe", { time })
        : t("live.spSessionBest", { time, name: radioName(best.driver), cls: radioClass(best.vehicle_class) });
    }

    case "pitWindow": {
      const { strat, info } = currentPitWindow(d);
      if (!info) return noData;
      if (info.required)
        return t(info.limitedBy === "energy" ? "live.spPitWindowEnergy" : "live.spPitWindow", { lap: info.lastLap });
      if (strat?.lapsToCover != null) return t("live.spNoStopNeeded");
      return t("live.spPitRange", { lap: info.lastLap });
    }

    case "stops": {
      const { strat, info, lapFrac } = currentPitWindow(d);
      // Même distance que la fenêtre d'arrêt : sans la marge de fin (D-103).
      const toCover = stopLapsToCover(strat);
      if (!info || toCover == null) return noData;
      const perStint = nextStintLaps(d, info.limitedBy === "energy");
      const n = stopsNeeded(toCover, info.rangeLaps, perStint, lapFrac);
      if (n == null) return noData;
      if (n === 0) return t("live.spNoStopNeeded");
      // Alternative « économie » : un arrêt de moins en levant le pied.
      const alt = saveAlternative(toCover, info.rangeLaps, perStint, o.pitLossSec, lapFrac);
      const base = t("live.spStops", { count: n });
      return alt && alt.maxCostS >= 0.1
        ? `${base} ${t(alt.stops === 0 ? "live.spStopsSaveNone" : "live.spStopsSave", { pct: alt.pct, count: alt.stops, s: alt.maxCostS.toFixed(1) })}`
        : base;
    }

    case "stopsDone": {
      if (!me) return noData;
      return me.num_pitstops > 0 ? tv(t, "live.spStopsDone", { count: me.num_pitstops }) : tv(t, "live.spStopsDoneNone");
    }

    case "rivalStops": {
      if (!me) return noData;
      const n = ` ${o.norm ?? ""} `;
      // Nom radio : `findAtPosition` compare `radioClass(...)` ; la classe brute (« Hyper »)
      // ne trouvait pas le leader (« Hypercar ») (audit 2026-12-19, I-3).
      const cls = radioClass(me.vehicle_class);
      const car =
        e?.carNo || e?.pos
          ? (findCited(d, e, o.norm) ?? (e.pos ? findAtPosition(d, e.pos, targetClass(d, me, e, o.classPositions ?? true)) : null))
          : AHEAD_RX.test(n)
            ? classNeighbor(d, me, -1)
            : BEHIND_RX.test(n)
              ? classNeighbor(d, me, 1)
              : me.class_position === 1
                ? classNeighbor(d, me, 1)
                : findAtPosition(d, 1, cls);
      if (!car || car.is_player) return noData;
      const name = radioName(car.driver);
      const est = engineer.stints.estimate(d, car);
      const parts = [car.num_pitstops > 0 ? t("live.spRStops", { name, count: car.num_pitstops }) : t("live.spRStopsNone", { name })];
      const energy = est.energyPct != null ? t("live.spREnergy", { pct: Math.round(est.energyPct) }) : null;
      if (est.stintLaps == null) return `${parts[0]}, ${energy ?? t("live.spRUnknown")}`;
      if (energy) parts.push(energy);
      const stint = Math.round(est.stintLaps);
      parts.push(t(est.fromClass ? "live.spRStintClass" : "live.spRStint", { n: stint }));
      if (est.lapsToNext != null) parts.push(est.lapsToNext <= 0 ? t("live.spRDue") : t("live.spRNext", { when: whenLaps(t, est.lapsToNext) }));
      if (est.stopsLeft != null) parts.push(est.stopsLeft === 0 ? t("live.spRLeftNone") : t("live.spRLeft", { count: est.stopsLeft }));
      return parts.join(", ");
    }

    case "lapPrefEvery":
    case "lapPrefBest":
    case "lapPrefNone":
    case "lapPrefAuto": {
      const pref = intent.slice("lapPref".length).toLowerCase() as LapPref;
      const kind = sessionKind(d.session!.session);
      engineer.setLapPref(kind, pref);
      engineer.questions.close("lapPref");
      const what = t(`live.lapPref${intent.slice("lapPref".length)}`);
      const k = t(`live.spKind${kind[0].toUpperCase()}${kind.slice(1)}`);
      return t("live.spLapPrefSet", { what, kind: k });
    }

    case "tyreChange": {
      const tel = d.telemetry;
      const wear = wheelWear(tel?.wheels);
      if (!tel || !wear) return noData;
      const parts: string[] = [];
      let src: ExpectedSource | null = null;
      const done = (text: string) => (src ? withSource(t, text, src) : text);
      const onWets = isWetCompound(tel.front_compound) || isWetCompound(tel.rear_compound);
      const call = engineer.wetness.call(onWets, d.weather?.rain ?? 0);
      if (call) parts.push(t(call === "toWets" ? "live.spTyresToWets" : "live.spTyresToSlicks"));
      else {
        const per = engineer.tyreWear.perLap();
        if (per.every((x) => x == null)) parts.push(t("live.spTyreChangeUnknown"));
        else {
          const { strat, info, lapFrac } = currentPitWindow(d);
          const stint = nextStintLaps(d, info?.limitedBy === "energy") ?? info?.rangeLaps ?? null;
          if (stint == null) return noData;
          const wearSrc = engineer.tyreWear.expectedSource();
          src = wearSrc === "community" || o.expected === "community" ? "community" : (wearSrc ?? o.expected ?? null);
          // Tours d'ici l'arrêt : jusqu'au dernier tour que permet l'autonomie.
          const toStop = info ? Math.max(0, info.lastLap - p.total_laps - lapFrac) : 0;
          const plan = tyreChangePlan(wear, per, stint, strat?.lapsToCover ?? null, cliffFor(d.telemetry?.front_compound), toStop);
          const wheel = (id: WheelId) => t(`live.spWheel${id[0].toUpperCase()}${id[1]}`);
          if (!plan.change.length) parts.push(t(plan.toFinish ? "live.spTyreChangeFinish" : "live.spTyreChangeNone"));
          else if (plan.change.length === 4) parts.push(t("live.spTyreChangeAll"));
          else parts.push(t("live.spTyreChangeSome", { list: plan.change.map(wheel).join(t("live.spAnd")) }));
          if (!plan.change.length) return done(parts.join(". "));
        }
      }
      const me2 = meOf(d);
      const cls = me2?.vehicle_class ?? "";
      const warm = engineer.warmupFor(d.session!.track, cls);
      if (warm && warm.s >= 1) {
        parts.push(t("live.spTyreWarmup", { s: Math.round(warm.s) }));
        if (warm.community) src = "community";
      }
      return done(parts.join(", "));
    }

    case "pressures": {
      const tel = d.telemetry;
      if (!tel) return noData;
      const unit = o.pressureUnit ?? "kPa";
      const n = ` ${o.norm ?? ""} `;
      const front = /( avant | front | delanter| vorne | anterior)/.test(n);
      const rear = /( arriere | rear | traser| hinten | posterior)/.test(n);
      const idx = front && !rear ? [0, 1] : rear && !front ? [2, 3] : [0, 1, 2, 3];
      const wheels = ["fl", "fr", "rl", "rr"];
      const now = idx
        .filter((i) => tel.wheels[i].pressure > 0)
        .map((i) => t("live.spPressureWheel", { wheel: t(`live.wheelVoice.${wheels[i]}`), v: formatPressure(tel.wheels[i].pressure, unit) }));
      if (!now.length) return noData;
      const avg = engineer.pressures.average();
      const avgTxt = avg
        ? t("live.spPressureAvg", {
            list: idx.map((i) => formatPressure(avg[i], unit)).join(", "),
          })
        : "";
      return [t("live.spPressures", { unit: t(`live.pressureUnit.${unit}`), list: now.join(", ") }), avgTxt]
        .filter(Boolean)
        .join(". ");
    }

    case "penaltyStatus": {
      const n = engineer.penalties.outstanding || p.num_penalties;
      if (n <= 0) return t("live.spPenaltyNone");
      const last = engineer.penalties.lastTyped;
      const what = last ? `${t(`live.penType.${last.type}`)}, ${t(`live.penCause.${last.cause}`)}` : "";
      return what ? t("live.spPenaltyTyped", { count: n, what }) : t("live.spPenaltyCount", { count: n });
    }

    case "lapValid": {
      if (me?.in_pits) return t("live.spInPits");
      const flag = p.count_lap_flag;
      if (d.extended?.lap_invalidated) return tv(t, "live.spLapInvalid");
      if (flag == null) return d.extended?.lap_invalidated === false ? tv(t, "live.spLapValid") : noData;
      // 2 = tour et chrono comptés ; en dessous, le chrono ne compte pas (tour de sortie, tour annulé).
      return tv(t, flag >= 2 ? "live.spLapValid" : "live.spLapNotTimed");
    }

    case "trackLimits": {
      const x = d.extended;
      if (!x || !(x.track_limits_per_penalty > 0)) return noData;
      if (!(x.track_limits > 0)) return tv(t, "live.spLimitsNone");
      const pts = (v: number) => fmtLimitPoints(trackLimitPoints(v, x.track_limits_per_point));
      return tv(t, "live.spLimits", {
        n: pts(x.track_limits),
        max: pts(x.track_limits_per_penalty),
        left: pts(Math.max(0, x.track_limits_per_penalty - x.track_limits)),
      });
    }

    case "topSpeed": {
      const best = Math.round(engineer.topSpeed.best);
      const last = Math.round(engineer.topSpeed.last);
      if (best <= 0) return noData;
      return last > 0 && last < best ? tv(t, "live.spTopSpeedLast", { last, best }) : tv(t, "live.spTopSpeed", { best });
    }

    case "trackRecord": {
      const rec = engineer.record;
      if (!me || !rec.loaded || rec.key !== `${d.session!.track}|${me.vehicle_class}`) return noData;
      const cls = radioClass(me.vehicle_class);
      const today = p.best_lap_time;
      if (today > 0 && (rec.best == null || today < rec.best - 0.0005)) return tv(t, "live.spRecordToday", { time: lapVoice(today, t), cls });
      if (rec.best == null) return tv(t, "live.spRecordNone", { cls });
      const time = lapVoice(rec.best, t);
      const diff = today - rec.best;
      return today > 0 && diff >= 0.05
        ? tv(t, "live.spRecordDiff", { time, cls, d: diff.toFixed(1) })
        : tv(t, "live.spRecord", { time, cls });
    }

    case "sectorsVs": {
      if (!me) return noData;
      const n = ` ${o.norm ?? ""} `;
      const car =
        (e?.pos ? findAtPosition(d, e.pos, targetClass(d, me, e, o.classPositions ?? true)) : null) ??
        (/ (leader|lider|fuhrenden?|premier) /.test(n) ? findAtPosition(d, 1, radioClass(me.vehicle_class)) : null) ??
        (AHEAD_RX.test(n) ? classNeighbor(d, me, -1) : BEHIND_RX.test(n) ? classNeighbor(d, me, 1) : null) ??
        findCited(d, e, o.norm) ??
        classNeighbor(d, me, -1) ??
        classNeighbor(d, me, 1);
      if (!car || car.is_player) return noData;
      const mine = [me.last_s1, me.last_s2, me.last_s3];
      const his = [car.last_s1, car.last_s2, car.last_s3];
      if (![...mine, ...his].every((x) => x > 0) || mine.some((x, i) => Math.abs(x - his[i]) > SECTOR_OFF_S)) return tv(t, "live.spSectorsNone");
      const name = radioName(car.driver);
      const c = compareSectors(me, car);
      if (!c) return tv(t, "live.spSectorsEven", { name });
      // Mêmes phrases que l'annonce automatique « secteurs contre le rival direct ».
      if (c.gain && c.loss) return tv(t, "live.vSectorDuelBoth", { name, a: c.gain.tenths, sa: c.gain.s, b: c.loss.tenths, sb: c.loss.s });
      return c.gain
        ? tv(t, "live.vSectorDuelGain", { name, a: c.gain.tenths, sa: c.gain.s })
        : tv(t, "live.vSectorDuelLoss", { name, b: c.loss!.tenths, sb: c.loss!.s });
    }

    case "finishPosition": {
      const sc = d.session!;
      const remainingS = sc.end_et > 0 ? Math.max(0, sc.end_et - sc.session_time) : null;
      const lapsLeft = raceLapsLeft(sc, p.total_laps, lapsBehindLeader(d));
      // Arrêts à venir : les nôtres sont mesurés, ceux des autres lus dans leurs relais.
      const { strat, info, lapFrac } = currentPitWindow(d);
      const toCover = stopLapsToCover(strat);
      const mine = info && toCover != null ? stopsNeeded(toCover, info.rangeLaps, nextStintLaps(d, info.limitedBy === "energy"), lapFrac) : null;
      const f = expectedFinish(
        d.standings,
        sc.track_length,
        { remainingS, lapsLeft },
        { stopsLeft: (s) => (s.is_player ? mine : engineer.stints.estimate(d, s).stopsLeft), lossS: o.pitLossSec },
      );
      if (!f) return t("live.spFinishUnknown");
      const key = f.stops === "counted" ? "live.spFinishStops" : f.stops === "unknown" ? "live.spFinishNoStops" : "live.spFinish";
      return tv(t, f.overall ? `${key}All` : key, { p: f.pos, of: f.of });
    }

    case "adviseTc":
    case "adviseAbs": {
      const x = d.extended;
      const input = { el: electronics(), level: intent === "adviseTc" ? (x?.tc ?? 0) : (x?.abs ?? 0), max: intent === "adviseTc" ? (x?.tc_max ?? 0) : (x?.abs_max ?? 0), wet: wetTrack(d) };
      const a = intent === "adviseTc" ? tcAdvice(input) : absAdvice(input);
      return aidLine(t, intent === "adviseTc" ? "Tc" : "Abs", a) ?? tv(t, "live.spAidUnknown");
    }

    case "fuelEnough":
      return enoughText(d, t, o);
    case "carFeel":
      return feelText(d, t, o);

    case "adviseBias": {
      const rear = d.telemetry?.rear_brake_bias ?? null;
      return biasLine(t, biasAdvice(electronics(), rear)) ?? tv(t, "live.spAidUnknown");
    }

    case "adviseMap": {
      const a = mapAdvice(pushInput(d, o));
      if (a.verdict === "save") return tv(t, "live.spMapSave", { laps: a.marginLaps });
      if (a.verdict === "saveStop") return tv(t, "live.spMapSaveStop", { pct: a.pct });
      if (a.verdict === "power") return tv(t, "live.spMapPower");
      return tv(t, "live.spMapUnknown");
    }

    case "adviseWheel": {
      // Ce qui est à changer d'abord (monter un cran, corriger la répartition), puis ce qui peut descendre.
      const el = electronics();
      const x = d.extended;
      const wet = wetTrack(d);
      const tc = tcAdvice({ el, level: x?.tc ?? 0, max: x?.tc_max ?? 0, wet });
      const abs = absAdvice({ el, level: x?.abs ?? 0, max: x?.abs_max ?? 0, wet });
      const bias = biasAdvice(el, d.telemetry?.rear_brake_bias ?? null);
      if (!el || el.laps < 2) return tv(t, "live.spAidUnknown");
      const urgent: string[] = [];
      const optional: string[] = [];
      if (tc.verdict === "up" || tc.verdict === "max") urgent.push(aidLine(t, "Tc", tc)!);
      if (abs.verdict === "up" || abs.verdict === "max") urgent.push(aidLine(t, "Abs", abs)!);
      if (bias.verdict === "rearward" || bias.verdict === "forward") urgent.push(biasLine(t, bias)!);
      if (tc.verdict === "down") optional.push(aidLine(t, "Tc", tc)!);
      if (abs.verdict === "down") optional.push(aidLine(t, "Abs", abs)!);
      const list = [...urgent, ...optional].slice(0, 2);
      return list.length ? list.join(". ") : tv(t, "live.spAidAllGood");
    }

    case "whyLock": {
      const w = d.telemetry?.wheels ?? [];
      const temps = w.map((x) => x.temp).filter((x) => x > 0 && x < 250);
      const brakes = w.map((x) => x.brake_temp).filter((x) => x > 0 && x < 2000);
      const counts = new Map<number, number>();
      for (const r of coachRecentDiagnostics()) if (r.code === "lockup") counts.set(r.n, (counts.get(r.n) ?? 0) + 1);
      const corners = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
      const a = lockAdvice({
        el: electronics(),
        absLevel: d.extended?.abs ?? 0,
        absMax: d.extended?.abs_max ?? 0,
        rearBias: d.telemetry?.rear_brake_bias ?? null,
        wet: wetTrack(d),
        tyresCold: temps.length > 0 && Math.min(...temps) < tyreWindow(me?.vehicle_class, wetTrack(d))[0],
        brakesCold: brakes.length > 0 && Math.max(...brakes) < BRAKE_COLD_C,
        corners,
      });
      if (a.verdict === "unknown") return tv(t, "live.spAidUnknown");
      if (a.verdict === "none") return tv(t, "live.spLockNone");
      const head = tv(t, a.axle === "front" ? "live.spLockFront" : "live.spLockRear", { n: a.perLap });
      const where = a.corner != null ? `, ${t("live.spLockCorner", { c: a.corner })}` : "";
      const causeKey = { wet: "spLockWet", coldTyres: "spLockColdTyres", coldBrakes: "spLockColdBrakes", pedal: "spLockPedal", release: "spLockRelease", absLow: "spLockAbs", biasFront: "spLockBiasFront", biasRear: "spLockBiasRear", driving: "spLockDriving" }[a.cause];
      return `${head}${where}. ${tv(t, `live.${causeKey}`, { to: a.absTo ?? (a.biasTo != null ? a.biasTo.toFixed(1) : "") })}`;
    }

    case "canOvertake": {
      const c = engineer.closing.current("ahead");
      const ahead = me ? classNeighbor(d, me, -1) : null;
      // Voiture devant au classement mais avec un tour d'avance : la doubler en piste ne
      // reprend pas la place (avant : « prépare l'attaque », sans le dire).
      const lapsUp = ahead && me && !sameLap(ahead, me) ? me.laps_behind_leader - ahead.laps_behind_leader : 0;
      if (ahead && lapsUp >= 1) return tv(t, "live.spPassLapAhead", { name: radioName(ahead.driver), count: lapsUp });
      const { strat } = currentPitWindow(d);
      const a = overtakeAdvice({
        ahead: ahead
          ? {
              driver: ahead.driver,
              gap: c && c.driver === ahead.driver ? c.gap : ((me && gapTo(d, me, ahead)) ?? Math.abs(ahead.time_behind_leader - (me?.time_behind_leader ?? 0))),
              rate: c && c.driver === ahead.driver ? c.rate : 0,
              trend: c && c.driver === ahead.driver ? c.trend : "unknown",
              lapsToCatch: c && c.driver === ahead.driver ? c.lapsToCatch : null,
            }
          : null,
        myPace: me ? (paceOf(me) ?? 0) : 0,
        rivalPace: ahead ? (paceOf(ahead) ?? 0) : 0,
        lapsLeft: strat?.sessionLapsLeft ?? null,
      });
      const name = "driver" in a ? radioName(a.driver) : "";
      switch (a.verdict) {
        case "attack":
          return tv(t, "live.spPassAttack", { name, d: a.edge.toFixed(1) });
        case "even":
          return tv(t, "live.spPassEven", { name });
        case "slower":
          return tv(t, "live.spPassSlower", { name, d: a.edge.toFixed(1) });
        case "catching":
          return tv(t, "live.spPassCatching", { name, n: a.laps, gap: a.gap.toFixed(1) });
        case "notInTime":
          return tv(t, "live.spPassNotInTime", { name, n: a.laps, left: a.lapsLeft });
        case "noGain":
          return tv(t, "live.spPassNoGain", { name, gap: a.gap.toFixed(1) });
        default:
          return tv(t, "live.spPassNoCar");
      }
    }

    case "undercut": {
      const { info } = currentPitWindow(d);
      const ahead = me ? classNeighbor(d, me, -1) : null;
      const behind = me ? classNeighbor(d, me, 1) : null;
      // Une voiture à un tour ne se joue pas à l'arrêt : elle ne compte pas.
      const near = (s: LiveStanding | null) => {
        const gap = s && !s.in_pits && me ? gapTo(d, me, s) : null;
        return s && gap != null ? { driver: s.driver, gap } : null;
      };
      const cls = me?.vehicle_class ?? "";
      const warm = engineer.warmupFor(d.session!.track, cls)?.s ?? null;
      const a = cutAdvice({
        stopAhead: !!info?.required,
        ahead: near(ahead),
        behind: near(behind),
        last: p.last_lap_time,
        best: p.best_lap_time,
        warmupS: warm,
        massPenalty: engineer.fuelPace.massPenalty(d.session?.track_length),
        wearPct: (() => {
          const w = wheelWear(d.telemetry?.wheels);
          return w ? w.reduce((x, y) => x + y, 0) / 4 : null;
        })(),
        wet: wetTrack(d),
      });
      switch (a.verdict) {
        case "noStop":
          return tv(t, "live.spCutNoStop");
        case "undercut":
          return tv(t, "live.spCutUndercut", { name: radioName(a.driver), gain: a.gain.toFixed(1), gap: a.gap.toFixed(1) });
        case "overcut":
          return tv(t, "live.spCutOvercut", { warm: a.warmup.toFixed(1), loss: a.loss.toFixed(1) });
        case "neither":
          return a.gap != null
            ? tv(t, "live.spCutNeitherGap", { gain: a.gain.toFixed(1), gap: a.gap.toFixed(1) })
            : tv(t, "live.spCutNeither");
        default:
          return tv(t, "live.spCutUnknown");
      }
    }

    case "gearing": {
      const a = gearAdvice(engineer.gearing.history(), d.telemetry?.max_gears ?? 0);
      // Rapports fixes (GT3, LMP3, ou setup lu « Fixed ») : constat seulement, aucun
      // réglage de boîte à proposer. Sinon, conseil d'étagement à faire au garage.
      const fixed = o.gearFixed ?? gearboxFixed(radioClass(me?.vehicle_class ?? ""));
      switch (a.verdict) {
        case "short":
          return tv(t, fixed ? "live.spGearShortFixed" : "live.spGearShort", { s: a.limiterS.toFixed(1) });
        case "topUnused":
          return tv(t, fixed ? "live.spGearTopUnusedFixed" : "live.spGearTopUnused");
        case "long":
          return tv(t, fixed ? "live.spGearLongFixed" : "live.spGearLong", { pct: a.pct });
        case "ok":
          return tv(t, "live.spGearOk");
        default:
          return tv(t, "live.spGearUnknown");
      }
    }

    case "canPush": {
      const a = pushAdvice(pushInput(d, o));
      const wheel = (id: string) => t(`live.spWheel${id[0].toUpperCase()}${id[1]}`);
      switch (a.verdict) {
        case "fuelShort":
          return tv(t, a.energy ? "live.spPushEnergy" : "live.spPushFuel", { laps: a.marginLaps });
        case "saveStop":
          return tv(t, "live.spPushSaveStop", { pct: a.pct });
        case "tyresLimit":
          return tv(t, a.toFinish ? "live.spPushTyresFinish" : "live.spPushTyresStop", { wheel: wheel(a.wheel), n: a.laps });
        case "tyresHot":
          return tv(t, "live.spPushHot", { wheel: wheel(a.wheel), temp: a.temp });
        case "push":
          if (a.reason === "defend" && a.rival)
            return tv(t, "live.spPushDefend", { name: radioName(a.rival.driver), d: Math.abs(a.rival.rate).toFixed(1), gap: a.rival.gap.toFixed(1) });
          if (a.reason === "attack" && a.rival)
            return tv(t, "live.spPushAttack", { name: radioName(a.rival.driver), d: Math.abs(a.rival.rate).toFixed(1) });
          return tv(t, a.toFinish ? "live.spPushFinish" : "live.spPushStop");
        default:
          return tv(t, "live.spPushUnknown");
      }
    }

    case "paceVerdict": {
      const classPaces = me
        ? d.standings
            .filter((s) => !s.is_player && s.vehicle_class === me.vehicle_class && !s.in_pits)
            .map(paceOf)
            .filter((x): x is number => x != null)
        : [];
      const a = paceAdvice({ last: p.last_lap_time, best: p.best_lap_time, classPaces, massPenalty: engineer.fuelPace.massPenalty(d.session?.track_length) });
      const off = "offBest" in a && a.offBest != null && a.verdict !== "slowLap" && a.verdict !== "ownOnly"
        ? `, ${t("live.spPaceOffBest", { d: a.offBest.toFixed(1) })}`
        : "";
      switch (a.verdict) {
        case "fastest":
          return tv(t, "live.spPaceFastest", { d: a.delta.toFixed(1) }) + off;
        case "faster":
          return tv(t, "live.spPaceFaster", { d: a.delta.toFixed(1) }) + off;
        case "even":
          return tv(t, "live.spPaceEven") + off;
        case "slower":
          return tv(t, "live.spPaceSlower", { d: a.delta.toFixed(1) }) + off;
        case "slowLap":
          return tv(t, "live.spPaceSlowLap", { d: a.offBest.toFixed(1) });
        case "ownOnly":
          return a.offBest > 0 ? tv(t, "live.spPaceOwn", { d: a.offBest.toFixed(1) }) : tv(t, "live.spPaceOwnBest");
        default:
          return tv(t, "live.spPaceUnknown");
      }
    }

    case "extendStint": {
      const { strat, info, lapFrac } = currentPitWindow(d);
      const perLap = info?.limitedBy === "energy" ? (energyPerLap(d) ?? 0) * 100 : (d.telemetry?.fuel_consumption ?? 0);
      const a = stintAdvice({
        perLap,
        lapFrac,
        lap: p.total_laps,
        lapsLeft: stopLapsToCover(strat),
        rangeLaps: info?.rangeLaps ?? null,
        limitedBy: info?.limitedBy ?? "fuel",
        tyres: tyreState(d),
      });
      switch (a.verdict) {
        case "noStop":
          return tv(t, "live.spStintNoStop", { laps: a.marginLaps });
        case "fuel": {
          const base = tv(t, a.energy ? "live.spStintEnergy" : "live.spStintFuel", { lap: a.lastLap });
          const more = extraLapsText(t, a.extra, a.tooMuchPct, a.energy, perLap);
          return more ? `${base}. ${more}` : base;
        }
        case "tyres":
          return tv(t, "live.spStintTyres", { wheel: t(`live.spWheel${a.wheel[0].toUpperCase()}${a.wheel[1]}`), lap: a.lastLap, fuel: a.fuelLap });
        default:
          return tv(t, "live.spStintUnknown");
      }
    }

    case "ackBox":
    case "yes":
    case "no": {
      // « box », « je rentre » : toujours la fenêtre d'arrêt. Une réponse courte, elle,
      // va à la dernière question dite (`questions.ts`).
      if (intent === "ackBox" && EXPLICIT_BOX.test(` ${o.norm ?? ""} `)) {
        engineer.pit.ack(p.total_laps);
        engineer.questions.close("pitCall");
        return t("live.spAck");
      }
      const latest = engineer.questions.latest(clockS())?.kind ?? null;
      const word = intent === "ackBox" ? "ack" : intent;
      switch (resolveShortAnswer(word, latest, engineer.pit.announced)) {
        case "ackPit":
          engineer.pit.ack(p.total_laps);
          engineer.questions.close("pitCall");
          return t("live.spAck");
        case "stayOut":
          engineer.pit.stayOut(p.total_laps);
          engineer.questions.close("pitCall");
          return t("live.spStayOut");
        case "askAgain":
          // La réponse ne choisit pas : on nomme la question et on la repose, une fois.
          engineer.questions.close("lapPref");
          return t("live.spAskLapPrefAgain");
        default:
          return t("live.spAck");
      }
    }

    case "stayOut":
      engineer.pit.stayOut(p.total_laps);
      return t("live.spStayOut");

    case "watchCancel": {
      const n = engineer.watches.clear() + engineer.plans.clear();
      engineer.habits.keepGapBehind(null);
      return n > 0 ? t("live.spWatchCancel", { count: n }) : t("live.spWatchNone");
    }

    case "watch":
      return t("live.spWatchUnknown");

    // ── Régimes radio (« on se bat », « juste l'essentiel »…) ────────────────
    case "radioBattle":
      engineer.policy.setRegime("battle", p.total_laps, p.num_pitstops);
      return t("live.aRadioBattle");
    case "coachLess":
      return t("live.aCoachLess");
    case "coachMore":
      return t("live.aCoachMore");
    case "spotterOff":
      engineer.spotterMode = "off";
      return t("live.aSpotterOff");
    case "spotterOn":
      engineer.spotterMode = "on";
      return t("live.aSpotterOn");
    case "spotterStart":
      engineer.spotterMode = "start";
      return t("live.aSpotterStart");
    case "spotterSides":
      engineer.spotterMode = "sides";
      return t("live.aSpotterSides");
    case "thanks":
      return tv(t, "live.spThanks");
    case "radioCheck":
      return tv(t, "live.spRadioCheck");
    case "sideCheck":
      // Normalement répondue tout de suite par `ask.ts` ; ici pour deux questions à la fois.
      return tv(t, SIDE_ANSWER_KEYS[sideAnswer(sideReader.read(), sideClockS())]);
    case "damage":
      // À la demande : le point des dégâts, sans le conseil « si ça tire, rentre »
      // (réservé à un symptôme décrit après un choc).
      return damageReport(d, t, false);
    case "pitLoss": {
      const s = Math.round(o.pitLossSec);
      return s > 0 ? tv(t, "live.spPitLoss", { s }) : noData;
    }
    case "pitsOpen": {
      // Fermés seulement pendant une neutralisation (`yellow_flag_state` 1 et 2, comme le conseil d'arrêt).
      if (!d.flags) return noData;
      return tv(t, pitsClosedNow(d) ? "live.vPitsClosed" : "live.vPitsOpen");
    }
    case "stopTime": {
      // Durée que le jeu prévoit pour le prochain arrêt, menu des stands tel qu'il est
      // réglé (réparations comprises si elles y sont). Réparations demandées mais absentes
      // du menu : on le dit, la durée ne les compte pas.
      const menu = pitScreen(d.rest)?.pit_menu;
      const brief = stopBriefing(plannedStopSeconds(d.rest), menu);
      if (!brief) return tv(t, "live.spStopTimeUnknown");
      const work = stopWorkText(brief.tasks, t);
      const base = work ? tv(t, "live.vPitStopBrief", { s: brief.seconds, work }) : tv(t, "live.vPitStopBriefShort", { s: brief.seconds });
      const asksRepair = /\b(repar|ripar|fix)/.test(o.norm ?? "");
      return asksRepair && !brief.tasks.includes("repair") ? `${base}. ${tv(t, "live.spStopNoRepair")}` : base;
    }
    case "lapsDone": {
      const done = Math.max(0, p.total_laps);
      // « On est à quel tour ? » : le tour en cours (sur le total s'il est fixé), pas
      // les tours bouclés.
      if (asksCurrentLap(o.norm ?? "")) {
        const max = d.session?.max_laps ?? 0;
        return max > 0 && max < 1000
          ? t("live.spCurrentLapOf", { lap: done + 1, total: max })
          : t("live.spCurrentLap", { lap: done + 1 });
      }
      return t("live.spLapsDone", { count: done });
    }
    case "radioHome":
      engineer.policy.setRegime("home", p.total_laps, p.num_pitstops);
      return t("live.aRadioHome");
    case "radioEssential":
    case "radioQuiet": {
      // Un sujet nommé (« ne me parle plus de la météo ») ne coupe que ce sujet ; la
      // sécurité passe toujours. Durée lue : « pendant 3 tours », « jusqu'au 10e tour ».
      const norm = o.norm ?? "";
      const lap = quietUntilLap(norm, p.total_laps);
      // « Jusqu'à la fin » : `Infinity`, levé au damier (régime) ou à la séance suivante (sujet).
      const end = lap == null && untilEnd(norm, o.lang ?? "fr");
      const until = end ? Infinity : (lap ?? undefined);
      const topics = quietTopics(norm, o.lang ?? "fr");
      if (topics.length) return muteReply(t, (k, v) => tv(t, k, v), engineer.policy, { topics, scope: muteScope(norm, o.lang ?? "fr"), isRace: (d.session?.session ?? 0) >= 10, until: until ?? null });
      if (intent === "radioEssential") {
        engineer.policy.setRegime("essential", p.total_laps, p.num_pitstops);
        return t("live.aRadioEssential");
      }
      engineer.policy.setRegime("quiet", p.total_laps, p.num_pitstops, until);
      if (end) return tv(t, "live.aRadioQuietEnd");
      // « Jusqu'à nouvel ordre » : le silence sans fin, dit comme tel (levé par « reprends »).
      if (!until && untilFurtherNotice(norm, o.lang ?? "fr")) return tv(t, "live.aRadioQuietFurther");
      return until ? t("live.aRadioQuietUntil", { n: until }) : t("live.aRadioQuiet");
    }
    case "radioNormal": {
      const back = resumedTopics(o.norm ?? "", o.lang ?? "fr");
      if (back.length) return resumeReply(t, (k, v) => tv(t, k, v), engineer.policy, back);
      engineer.policy.setRegime("normal", p.total_laps, p.num_pitstops);
      engineer.policy.clearTopics();
      return t("live.aRadioNormal");
    }

    // ── Coaching de pilotage (mesures du coach par virage) ───────────────────
    case "coachMe":
    case "whereLose": {
      const all = coachCornerLosses();
      if (intent === "whereLose") return whereLoseLine(t, all, coachTrafficMutes());
      const losses = all.filter((l) => l.meanDt >= LOSS_MIN_S);
      if (!losses.length) return noLossLine(t, all, coachTrafficMutes());
      const items = losses.slice(0, 2).map((l) => lossLine(t, l));
      return t("live.aCoachMe", { list: items.join(". ") });
    }

    // « Le nouveau réglage marche ? » : verdict de l'essai, ou ce qu'il manque.
    case "setupTrial": {
      const ch = useChassisStore.getState();
      return advicePicker.pick("live.setupTrial", trialAnswer(t, ch.trial, ch.progress, ch.effects));
    }

    // Notes radio : traitées dans `ask.ts` (elles n'ont pas besoin des données live).
    case "rateUseful":
    case "rateUseless":
    case "rateLate":
    case "rateWrong":
      return "";

    // Actions (menu des stands, réveil, note vocale) : exécutées dans `ask.ts`, comme les
    // habitudes radio (`radioHabitReplies.ts`).
    case "radioMore":
    case "radioRecap":
    case "radioForget":
    case "voiceSlower":
    case "voiceFaster":
    case "alarm":
    case "voiceNote":
    case "cornerMute":
    case "cornerUnmute":
    case "pitFuelEnd":
    case "pitFuelAdd":
    case "pitEnergy":
    case "pitTyresAll":
    case "pitTyresNone":
    case "pitTyresFront":
    case "pitTyresRear":
    case "pitTyresLeft":
    case "pitTyresRight":
    case "pitWet":
    case "pitDry":
    case "pitRepairAll":
    case "pitRepairBody":
    case "pitRepairNone":
    case "pitServePenalty":
    case "pitUndo":
    case "pitOrder":
    case "pitNextStop":
    case "pitPlan":
      return "";

    default:
      return buildAnswer(intent, d, t, o.pitLossSec, o.fuelReserveLaps, o.classPositions ?? true);
  }
}

// ── Alertes « préviens-moi » : résolution de cible + textes ─────────────────

/** Résout la cible d'une alerte de rival (nom du pilote) ; null si introuvable. */
function resolveWatchTarget(
  d: LiveData,
  spec: Extract<WatchSpec, { kind: "rivalPit" }>,
  e: Entities,
  norm: string,
  classPos: boolean,
): string | null {
  const me = meOf(d);
  if (!me) return null;
  if (spec.target === "entity") {
    const cited = findCited(d, e, norm);
    if (cited) return cited.driver;
    if (e.pos) return findAtPosition(d, e.pos, targetClass(d, me, e, classPos))?.driver ?? null;
    return null;
  }
  if (spec.target === "leader") return findAtPosition(d, 1, targetClass(d, me, e, classPos))?.driver ?? null;
  return classNeighbor(d, me, spec.target === "ahead" ? -1 : 1)?.driver ?? null;
}

/** Libellé d'une condition, forme « pose » (après « quand ») ou « déclenchement ». */
export function watchText(t: Tr, c: WatchCond, form: "set" | "fire"): string {
  const k = `live.w${form === "set" ? "Set" : "Fire"}`;
  switch (c.kind) {
    case "timeLeft":
      return t(`${k}TimeLeft`, { count: c.minutes });
    case "lapsLeft":
      return t(`${k}LapsLeft`, { count: c.laps });
    case "fuelLaps":
      return t(`${k}FuelLaps`, { count: c.laps });
    case "rivalPit":
      return t(`${k}RivalPit`, { name: radioName(c.driver) });
    case "gapAhead":
      return t(`${k}GapAhead`, { count: c.seconds });
    case "gapBehind":
      return t(`${k}GapBehind`, { count: c.seconds });
    case "charge":
      return t(`${k}${c.of === "battery" ? "Battery" : "Energy"}${c.side === "below" ? "Below" : "Above"}`, { n: c.pct });
    case "rain":
      return t(`${k}Rain`);
  }
}

/** Pose une alerte lue par le routeur ; renvoie la confirmation à dire. */
export function registerWatch(
  spec: WatchSpec | null,
  entities: Entities,
  norm: string,
  data: LiveData | null,
  t: Tr,
  /** Réglage « positions dans la classe » (défaut oui). */
  classPositions = true,
  lang = "fr",
): string {
  if (!spec) return t("live.spWatchUnknown");
  if (spec.kind === "charge") {
    if (!inSession(data)) return t(noSessionKey(data));
    const of = spec.of ?? (chargePct(data, "battery") != null ? "battery" : "energy");
    if (chargePct(data, of) == null) return t(of === "battery" ? "live.spNoHybrid" : "live.spNoEnergy");
    // « Sous 30 ou au-dessus de 95 » : deux alertes, chacune dite une fois.
    const conds: WatchCond[] = [];
    if (spec.below != null) conds.push({ kind: "charge", of, side: "below", pct: spec.below });
    if (spec.above != null) conds.push({ kind: "charge", of, side: "above", pct: spec.above });
    for (const c of conds) engineer.watches.add(c);
    return t("live.spWatchSet", { what: conds.map((c) => watchText(t, c, "set")).join(t("live.wOr")) });
  }
  let cond: WatchCond;
  if (spec.kind === "rivalPit") {
    if (!inSession(data)) return t(noSessionKey(data));
    const driver = resolveWatchTarget(data, spec, entities, norm, classPositions);
    if (!driver) return t("live.spWatchNoCar");
    cond = { kind: "rivalPit", driver };
  } else cond = spec;
  // « À chaque fois », « à chaque course » : alerte derrière répétée, et retenue sauf
  // « juste pour cette course ».
  if (cond.kind === "gapBehind" && asksEveryTime(norm, lang)) {
    cond = { kind: "gapBehind", seconds: clampGap(cond.seconds), repeat: true };
    engineer.watches.add(cond);
    const once = onlyThisSession(norm, lang);
    if (!once) engineer.habits.keepGapBehind(cond.seconds);
    const set = tv(t, "live.spWatchRepeat", { what: watchText(t, cond, "set") });
    return once ? set : `${set}. ${tv(t, "live.spKept")}`;
  }
  engineer.watches.add(cond);
  return t("live.spWatchSet", { what: watchText(t, cond, "set") });
}
