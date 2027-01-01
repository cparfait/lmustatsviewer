/**
 * Politique de parole de l'ingénieur (module pur, rejouable) : **qui a le droit
 * de parler maintenant**, en amont de l'arbitre.
 *
 * Trois couches, appliquées aux candidats d'une trame :
 *
 *  1. **Régime radio** choisi à la voix par le pilote :
 *     - `battle` (« on se bat ») : sécurité seule ; se lève seul quand les deux
 *       voisins sont à plus de 3 s pendant 8 s, ou au bout de 12 tours ;
 *     - `home` (« on ramène la voiture ») : sécurité + décisions ;
 *     - `essential` (« juste l'essentiel ») : budgets serrés ;
 *     - `quiet` (« tais-toi [jusqu'au tour N] ») : sécurité seule, jusqu'au tour N
 *       ou jusqu'à la fin de la session ; « jusqu'au virage N » : jusqu'à la sortie
 *       du virage, puis retour au régime d'avant ;
 *     `home` et `essential` se lèvent au prochain arrêt aux stands.
 *  2. **Phases de course** (réglage) : départ (jusqu'à 20 s après le tour 1),
 *     voie des stands, gel de la stratégie dans les 20 dernières minutes (ou les
 *     2 derniers tours), drapeau à damier, calme après un gros choc (30 s) et
 *     après un appel au box (20 s).
 *  3. **Budgets par tour** (réglage, course) : la « situation » (positions,
 *     écarts, duels) une fois par tour, le « confort » (chronos, secteurs,
 *     records) une fois tous les 3 tours, et au plus 2 messages par rival et par
 *     tour. Un candidat `exempt` (chrono demandé par le pilote, record) passe ce
 *     budget sans le consommer ; le régime « juste l'essentiel » garde le dernier mot.
 *
 * La **sécurité** (`critical`, drapeaux, mécanique, trafic) passe toujours en course ; hors
 * course, le pilote peut couper voitures arrêtées et drapeaux (`radioMutes.ts`).
 * Horloge et tours = paramètres → déterministe et testable.
 */

import type { Candidate } from "./arbiter";
import { SAFETY_TOPIC_KEYS, isSafetyTopic, type MuteScope, type MuteTopic } from "./radioMutes";
import { TOPIC_KEYS, type RadioTopic } from "./radioTopics";
import { radioSettingsBus } from "./radioSettingsBus";

export type RadioRegime = "normal" | "battle" | "home" | "essential" | "quiet";

/** Famille éditoriale d'un message (pilote les régimes et les budgets). */
export type MsgClass = "safety" | "decision" | "situation" | "comfort";

export interface RegimeState {
  kind: RadioRegime;
  /** Tour du joueur à la pose du régime. */
  sinceLap: number;
  /** `quiet` borné : se lève à ce tour. */
  untilLap?: number;
  /** `quiet` jusqu'à un virage : mètres restants, dernière position vue, régime à reprendre. */
  corner?: { leftM: number; lastDist: number; resume: RegimeState };
  /** Arrêts aux stands à la pose (`home` / `essential` se lèvent au suivant). */
  stopsAtSet: number;
}

/** Contexte de la trame, fourni par la boucle de l'ingénieur. */
export interface PolicyCtx {
  nowS: number;
  lap: number;
  /** Position sur le tour et longueur du tour (m), pour un silence « jusqu'au virage N ». */
  lapDist?: number;
  trackLen?: number;
  isRace: boolean;
  /** Course réellement lancée (vert ou ≥ 1 tour). */
  racing: boolean;
  inPits: boolean;
  /** Drapeau à damier / session terminée pour le joueur. */
  finished: boolean;
  /** Temps restant (s), `null` si course aux tours. */
  remainingS: number | null;
  /** Durée totale de la course chronométrée (s), si connue. */
  durationS?: number | null;
  /** Trafic dense devant (voir `denseTrafficAhead`) : situation, confort et stratégie se taisent. */
  denseTraffic?: boolean;
  /** Tours restants, `null` si inconnu. */
  lapsLeft: number | null;
  pitstops: number;
  /** Écart au plus proche voisin de classe (s), `Infinity` si aucun. */
  nearestGapS: number;
  /** Couche « phases de course » active. */
  phases: boolean;
  /** Couche « budgets par tour » active. */
  budgets: boolean;
  /** Qualif, tour lancé en cours (ni tour de sortie, ni stands) : on se tait. */
  qualiFlying?: boolean;
  /** Course, tour de sortie après mon arrêt : le pilote chauffe et rejoint, le confort attend. */
  raceOutLap?: boolean;
  /** « Annonce seulement les voitures à côté » : les autres annonces de trafic se taisent. */
  sidesOnly?: boolean;
  /** Voiture hors d'état de se battre (gros dégâts, `crippled.ts`) : l'essentiel seul. */
  crippled?: boolean;
}

/** Toujours dits même si leur sujet est coupé : tour annulé, dernière minute. */
const TOPIC_KEEP = ["lap:cancelled", "lapinv:", "time:", "battery:critical"];

/** Clés de sécurité que le pilote peut couper en essais et en qualif. */
const SAFETY_CUT_OFF_RACE = Object.values(SAFETY_TOPIC_KEYS).flat();

/** Sujets coupés sans fin, retenus d'une course à l'autre. */
const TOPICS_KEY = "lmu.radioMutedTopics";
/** Types décochés dans le menu « Ce que dit ton ingénieur » : « reprends les annonces » ne les rouvre pas. */
const MENU_TOPICS_KEY = "lmu.radioMenuMutedTopics";

/** Préfixes de clé → famille. Toute clé inconnue est une « décision » (jamais bridée). */
const SAFETY = ["flag:", "mech:", "vigie:", "traffic:", "faster:", "blue", "fuel:laps", "pit:box", "penalty", "pressure:loss", "fo:", "sc:"];
const SITUATION = ["pos:", "gap:", "closing:", "opening:", "leaderpit:"];
const COMFORT = ["prefs:", "lap:", "group:lap", "sector:", "fastest", "delta", "race:half", "battery:saturated", "ai:"];
/** Stratégie gelée en fin de course (le box critique, lui, reste). */
const STRATEGY = ["pit:open", "pit:closing", "rivalpit:", "leaderpit:", "posture:", "fuel:refuel"];
/**
 * Voiture hors d'état de se battre : seuls passent les drapeaux, la mécanique, les
 * stands, les pénalités, les messages du jeu, les dangers devant et ce que le pilote
 * a demandé. Le trafic (voitures qui arrivent, bleus, retour en piste), les écarts,
 * les chronos et la stratégie de course se taisent, même critiques.
 */
const CRIPPLED_OK = [
  "flag:", "mech:", "crash:", "pit:", "pitx:", "box:", "penalty", "pen:", "msg:", "sc:", "fo:",
  "race:debrief", "race:chequered", "sub:", "watch:", "alarm:", "recall:", "vigie:", "hazard:", "sector:yellow", "sector:clear",
  "weather:", "answer", "ask:",
];
/**
 * Tour lancé de qualif : liste blanche (sécurité, carburant, chrono, tour annulé, stands,
 * dangers, météo, demandes du pilote). Les « décisions » non classées (conseils de
 * pression, d'usure, de pilotage…) passaient aussi : elles attendent la fin du tour.
 */
const QUALI_OK = [
  "flag:", "mech:", "vigie:", "traffic:", "faster:", "blue", "hazard:", "crash:", "sector:yellow", "sector:clear",
  "fuel:", "battery:", "lap:cancelled", "lapinv:", "penalty", "pen:", "limits", "pit:", "pitx:", "box:",
  "weather:", "forecast:", "time:", "contact:", "sc:", "fo:", "watch:", "alarm:", "answer", "ask:", "tyres:ready", "msg:",
];

/**
 * Tour lancé de qualif encore jouable : en qualif, hors stands et tour de sortie, ligne
 * passée de 400 m, et pas manifestement perdu (temps écoulé ≤ réf × part du tour × 1,05
 * + 2,5 s). Un tour perdu rend la radio normale.
 */
export function qualiFlyingLap(i: {
  session: number;
  inPits: boolean;
  outLap: boolean;
  lapDist: number;
  trackLen: number;
  elapsedS: number;
  refLapS: number;
}): boolean {
  if (!(i.session >= 5 && i.session <= 8) || i.inPits || i.outLap || i.lapDist <= 400) return false;
  if (i.refLapS > 0 && i.trackLen > 0 && i.elapsedS > 0) {
    const share = Math.min(1, i.lapDist / i.trackLen);
    if (i.elapsedS > i.refLapS * share * 1.05 + 2.5) return false;
  }
  return true;
}

/** Messages tolérés dans la voie des stands (`recall:` : l'accueil au circuit et `tyres:start` : les pneus du départ se disent au garage). */
const PIT_LANE_OK = ["pit:", "vigie:", "watch:", "recall:", "pen:", "driverSwap", "msg:", "sc:", "tyres:stock", "tyres:start"];

const starts = (key: string, list: string[]) => list.some((p) => key.startsWith(p));

export function classOf(c: Candidate): MsgClass {
  if (c.prio === "critical" || starts(c.key, SAFETY)) return "safety";
  if (starts(c.key, SITUATION)) return "situation";
  if (starts(c.key, COMFORT)) return "comfort";
  return "decision";
}

/** Pilote visé par une clé (`closing:ahead:<nom>`, `faster:<nom>`…), ou `null`. */
export function rivalOf(key: string): string | null {
  const m = /^(?:closing:(?:ahead|behind)|opening:(?:ahead|behind)|faster|blue|rivalpit|leaderpit):([^:]+)/.exec(key);
  return m ? m[1] : null;
}

/** Départ : silence (hors sécurité) jusqu'à ce délai après la fin du tour 1 (s). */
export const START_CALM_S = 20;
/**
 * Gel de la stratégie en fin de course chronométrée : le dernier quart de la durée,
 * entre 2 et 20 min. Un gel fixe de 20 min coupait la moitié d'une course de 45 min,
 * arrêt obligatoire compris.
 */
export const END_FREEZE_S = 20 * 60;
export const END_FREEZE_MIN_S = 2 * 60;
export const END_FREEZE_SHARE = 0.25;

/** Durée du gel de fin de course (s) ; 20 min si la durée est inconnue. */
export function endFreezeS(durationS: number | null | undefined): number {
  if (!(durationS != null && durationS > 0)) return END_FREEZE_S;
  return Math.min(END_FREEZE_S, Math.max(END_FREEZE_MIN_S, durationS * END_FREEZE_SHARE));
}
/** … ou dans les N derniers tours (courses aux tours). */
export const END_FREEZE_LAPS = 2;
/** Calme après un gros choc (s) : sécurité seule. */
export const CRASH_CALM_S = 30;
/** Épisode d'incident : fenêtre après un gros choc (s)… */
export const INCIDENT_EPISODE_S = 60;
/** … pendant laquelle les annonces d'incident non critiques sont limitées (constat + bilan). */
export const INCIDENT_MAX = 2;
/** Clés d'annonces liées à un incident (dégâts, retour en piste). */
const INCIDENT_KEYS = ["mech:", "vigie:"];
/** Le constat du choc : critique (il passe toujours), mais il compte dans le plafond. */
const CRASH_KEY = "mech:damage";

/** Calme après un appel au box (s) : décisions et sécurité seules. */
export const BOX_CALM_S = 20;
/** Bagarre : se lève quand les voisins sont à plus de N s… */
export const BATTLE_CLEAR_GAP_S = 3;
/** … pendant au moins ce délai (s). */
export const BATTLE_CLEAR_HOLD_S = 8;
/** Bagarre : durée maximale (tours). */
export const BATTLE_MAX_LAPS = 12;

/** Budgets par famille (en tours entre deux messages) selon le régime. */
const BUDGET_LAPS: Record<"normal" | "essential", Partial<Record<MsgClass, number>>> = {
  normal: { situation: 1, comfort: 3 },
  essential: { situation: 3, comfort: Infinity },
};
/** Messages au plus par rival et par tour. */
export const PER_RIVAL_PER_LAP = 2;

export class RadioPolicy {
  regime: RegimeState = { kind: "normal", sinceLap: 0, stopsAtSet: 0 };
  /**
   * Sujets coupés à la voix (« ne me parle plus de la météo ») : tour de fin ou null (sans
   * fin), et type de séance visé ou null (toutes). Un sujet de sécurité l'est toujours hors course.
   */
  private mutedTopics = new Map<MuteTopic, { until: number | null; scope: MuteScope | null }>();
  /** Types décochés dans la Config (jamais de durée). */
  private menuTopics = new Set<RadioTopic>();

  /**
   * `store` (localStorage) : les sujets coupés SANS fin (« ne me parle plus de la météo »)
   * sont retenus d'une course à l'autre ; « reprends les annonces » les rouvre.
   */
  constructor(private store?: Pick<Storage, "getItem" | "setItem"> | null) {
    this.loadTopics();
  }

  private loadTopics(): void {
    const read = (key: string): string[] => {
      try {
        const list = JSON.parse(this.store?.getItem(key) || "[]") as unknown;
        return Array.isArray(list) ? list.filter((t): t is string => typeof t === "string") : [];
      } catch {
        return []; // valeur illisible : rien de coupé
      }
    };
    const known = (t: string): t is RadioTopic => t in TOPIC_KEYS;
    // « weather » : partout ; « weather@race » : en course seulement.
    for (const entry of read(TOPICS_KEY)) {
      const [t, s] = entry.split("@");
      const scope = s === "race" || s === "offRace" ? s : null;
      if (known(t) || (t in SAFETY_TOPIC_KEYS && scope === "offRace")) this.mutedTopics.set(t as MuteTopic, { until: null, scope });
    }
    this.menuTopics = new Set(read(MENU_TOPICS_KEY).filter(known));
  }

  private saveTopics(): void {
    try {
      const keep = [...this.mutedTopics].filter(([, m]) => m.until == null).map(([t, m]) => (m.scope ? `${t}@${m.scope}` : t));
      this.store?.setItem(TOPICS_KEY, JSON.stringify(keep));
      this.store?.setItem(MENU_TOPICS_KEY, JSON.stringify([...this.menuTopics]));
    } catch {
      /* stockage indisponible */
    }
    radioSettingsBus.bump();
  }
  private lap1DoneAt: number | null = null;
  private crashAt = -Infinity;
  /** Annonces d'incident dites depuis le dernier choc. */
  private incidentSaid = 0;
  private boxAt = -Infinity;
  private battleClearSince: number | null = null;
  /** Dernier tour où une famille a parlé. */
  private lastByClass = new Map<MsgClass, number>();
  /** Messages par rival sur le tour courant. */
  private rivalLap = -1;
  private rivalCount = new Map<string, number>();

  /** Nouvelle session : tout repart de zéro (le régime aussi). */
  reset(): void {
    this.regime = { kind: "normal", sinceLap: 0, stopsAtSet: 0 };
    // Nouvelle séance : les sujets à durée tombent, les sujets coupés sans fin restent.
    this.mutedTopics.clear();
    this.loadTopics();
    this.lap1DoneAt = null;
    this.crashAt = -Infinity;
    this.incidentSaid = 0;
    this.boxAt = -Infinity;
    this.battleClearSince = null;
    this.lastByClass.clear();
    this.rivalLap = -1;
    this.rivalCount.clear();
  }

  /** Pose un régime (commande vocale du pilote). */
  setRegime(kind: RadioRegime, lap: number, stops: number, untilLap?: number): void {
    this.regime = { kind, sinceLap: lap, stopsAtSet: stops, untilLap };
    this.battleClearSince = null;
  }

  /**
   * « Tais-toi jusqu'au virage 3 » : sécurité seule pendant `leftM` mètres, puis retour
   * au régime d'avant (« juste l'essentiel » reste « juste l'essentiel »).
   */
  quietForMetres(leftM: number, lapDist: number, lap: number, stops: number): void {
    const resume = this.regime.corner?.resume ?? this.regime;
    this.setRegime("quiet", lap, stops);
    this.regime.corner = { leftM, lastDist: lapDist, resume };
  }

  /** Silence demandé par le pilote : un message retenu avant la demande ne sort pas non plus. */
  silenced(c: Candidate): boolean {
    return this.regime.kind === "quiet" && classOf(c) !== "safety";
  }

  /** Avance du silence « jusqu'au virage » ; le lève à la sortie (ou deux tours plus tard au pire). */
  private advanceCorner(ctx: PolicyCtx): void {
    const r = this.regime;
    const q = r.corner;
    if (!q) return;
    const len = ctx.trackLen ?? 0;
    if (ctx.lapDist != null && len > 0) {
      let d = ctx.lapDist - q.lastDist;
      if (d > len / 2) d -= len;
      if (d < -len / 2) d += len;
      q.leftM -= d;
      q.lastDist = ctx.lapDist;
    }
    if (q.leftM <= 0 || ctx.lap >= r.sinceLap + 2) this.regime = q.resume;
  }

  /**
   * « Reprends les annonces » : rouvre aussi les sujets coupés. Seule la commande du
   * pilote les rouvre (la fin automatique d'un régime — bataille finie, tour atteint —
   * passe par `setRegime("normal")` et ne doit pas les effacer). Les types décochés dans
   * le menu de la Config restent coupés : ils se recochent dans le menu.
   */
  clearTopics(): void {
    if (!this.mutedTopics.size) return;
    this.mutedTopics.clear();
    this.saveTopics();
  }

  /**
   * Coupe un sujet, jusqu'au tour `untilLap` ou jusqu'à « reprends les annonces », partout ou
   * dans un seul type de séance. Sujet de sécurité : hors course, quoi qu'on demande.
   */
  muteTopic(topic: MuteTopic, untilLap: number | null = null, scope: MuteScope | null = null): void {
    const before = this.mutedTopics.get(topic);
    // Coupé en essais, puis en course : coupé partout.
    const both = scope != null && before != null && before.until == null && before.scope !== scope;
    this.mutedTopics.set(topic, { until: untilLap, scope: isSafetyTopic(topic) ? "offRace" : both ? null : scope });
    this.saveTopics();
  }

  /** « Remets les drapeaux » : rouvre ce sujet, coupé à la voix ou dans le menu. */
  unmuteTopic(topic: MuteTopic): void {
    this.mutedTopics.delete(topic);
    if (!isSafetyTopic(topic)) this.menuTopics.delete(topic);
    this.saveTopics();
  }

  /** Interrupteur du menu : coche rouvre aussi un sujet coupé à la voix. */
  setTopicEnabled(topic: RadioTopic, on: boolean): void {
    if (on) {
      this.menuTopics.delete(topic);
      this.mutedTopics.delete(topic);
    } else this.menuTopics.add(topic);
    this.saveTopics();
  }

  /**
   * Sujets du menu coupés (voix et menu) : partout, ou, avec `isRace`, dans cette séance.
   * Ceux qui ne le sont que dans un type de séance : `scopedMutes`.
   */
  mutedTopicList(isRace?: boolean): RadioTopic[] {
    const voice = [...this.mutedTopics]
      .filter(([, m]) => m.scope == null || (isRace != null && (m.scope === "race") === isRace))
      .map(([t]) => t)
      .filter((t): t is RadioTopic => !isSafetyTopic(t));
    return [...new Set([...voice, ...this.menuTopics])];
  }

  /** Sujets coupés dans un seul type de séance. */
  scopedMutes(): { topic: MuteTopic; scope: MuteScope }[] {
    return [...this.mutedTopics].flatMap(([topic, m]) => (m.scope ? [{ topic, scope: m.scope }] : []));
  }

  private topicMuted(key: string, lap: number, isRace: boolean): boolean {
    for (const [topic, { until, scope }] of this.mutedTopics) {
      if (until != null && lap >= until) {
        this.mutedTopics.delete(topic);
        radioSettingsBus.bump();
        continue;
      }
      if (scope != null && (scope === "race") !== isRace) continue;
      if (starts(key, isSafetyTopic(topic) ? SAFETY_TOPIC_KEYS[topic] : TOPIC_KEYS[topic]) && !starts(key, TOPIC_KEEP)) return true;
    }
    for (const topic of this.menuTopics) if (starts(key, TOPIC_KEYS[topic]) && !starts(key, TOPIC_KEEP)) return true;
    return false;
  }

  /** Signale un gros choc (dégâts soudains) : calme de sécurité. */
  noteCrash(nowS: number): void {
    // Un nouveau choc pendant l'épisode le prolonge sans rouvrir le budget.
    if (nowS - this.crashAt >= INCIDENT_EPISODE_S) this.incidentSaid = 0;
    this.crashAt = nowS;
  }

  private inIncident(c: Candidate, nowS: number): boolean {
    return nowS - this.crashAt < INCIDENT_EPISODE_S && c.prio !== "critical" && starts(c.key, INCIDENT_KEYS);
  }

  /**
   * Plafond d'incident atteint pour ce candidat ? Vaut aussi pour un candidat retenu par
   * l'arbitre (`retryS`) : il ne repasse pas par `filter`, l'appelant le purge.
   */
  incidentCapped(c: Candidate, ctx: PolicyCtx): boolean {
    return ctx.phases && this.inIncident(c, ctx.nowS) && this.incidentSaid >= INCIDENT_MAX;
  }

  /** Lève les régimes arrivés à échéance. Renvoie le régime courant. */
  private expire(ctx: PolicyCtx): RadioRegime {
    this.advanceCorner(ctx);
    const r = this.regime;
    const back = () => this.setRegime("normal", ctx.lap, ctx.pitstops);
    if (r.kind === "quiet" && r.untilLap != null && ctx.lap >= r.untilLap) back();
    // « Jusqu'à la fin » (`Infinity`) : le damier lève le silence, le bilan se dit.
    else if (r.kind === "quiet" && r.untilLap === Infinity && ctx.finished) back();
    else if ((r.kind === "home" || r.kind === "essential") && ctx.pitstops > r.stopsAtSet) back();
    else if (r.kind === "battle") {
      if (ctx.lap - r.sinceLap >= BATTLE_MAX_LAPS) back();
      else if (ctx.nearestGapS > BATTLE_CLEAR_GAP_S) {
        if (this.battleClearSince == null) this.battleClearSince = ctx.nowS;
        else if (ctx.nowS - this.battleClearSince >= BATTLE_CLEAR_HOLD_S) back();
      } else this.battleClearSince = null;
    }
    return this.regime.kind;
  }

  /**
   * Le coach de pilotage peut-il parler ? Non pendant un régime choisi par le pilote
   * (« tais-toi pour 3 tours », « on se bat », « juste l'essentiel », « rentre »).
   * Le régime est tenu à jour par `filter` à chaque trame de l'ingénieur.
   */
  coachAllowed(): boolean {
    return this.regime.kind === "normal";
  }

  /** Filtre les candidats de la trame. Rien n'est consommé ici (voir `commit`). */
  filter(cands: Candidate[], ctx: PolicyCtx): Candidate[] {
    const regime = this.expire(ctx);
    // Fin du 1er tour vue en direct → calme de départ ; ingénieur lancé en
    // cours de course (déjà plus loin que le tour 1) → pas de calme de départ.
    if (ctx.isRace && ctx.lap >= 1 && this.lap1DoneAt == null) {
      this.lap1DoneAt = ctx.lap === 1 ? ctx.nowS : -Infinity;
    }
    return cands.filter((c) => this.allowed(c, ctx, regime));
  }

  private allowed(c: Candidate, ctx: PolicyCtx, regime: RadioRegime): boolean {
    const cls = classOf(c);
    // Gros dégâts : l'essentiel seul, avant toute autre règle (même la sécurité du trafic).
    if (ctx.crippled && !starts(c.key, CRIPPLED_OK)) return false;
    // Un incident = un constat + un bilan : au-delà, ses annonces non critiques se taisent.
    if (this.incidentCapped(c, ctx)) return false;
    // Voitures arrêtées et drapeaux : coupables hors course seulement, même critiques (D-119).
    if (!ctx.isRace && starts(c.key, SAFETY_CUT_OFF_RACE) && this.topicMuted(c.key, ctx.lap, false)) return false;
    // En course, le préavis de trafic est la seule famille « sécurité » que le pilote peut couper.
    if (c.prio !== "critical" && starts(c.key, TOPIC_KEYS.traffic) && (ctx.sidesOnly || this.topicMuted(c.key, ctx.lap, ctx.isRace))) return false;
    if (cls === "safety") return true;

    // 1. Régime choisi par le pilote, puis sujets coupés à la voix.
    if (this.topicMuted(c.key, ctx.lap, ctx.isRace)) return false;
    if (regime === "quiet" || regime === "battle") return false;
    if (regime === "home" && cls !== "decision") return false;

    // 2. Phases de course.
    if (ctx.phases) {
      // Après le damier : le bilan seul.
      if (ctx.finished) return c.key === "race:debrief" || c.key === "race:chequered";
      // Le calme après un choc ne tait pas ses propres suites (« ça va ? », « on reprend ») :
      // la question posée par le choc doit pouvoir partir pendant ce calme.
      if (ctx.nowS - this.crashAt < CRASH_CALM_S && !c.key.startsWith("crash:")) return false;
      if (ctx.nowS - this.boxAt < BOX_CALM_S && cls !== "decision") return false;
      if (ctx.inPits && !starts(c.key, PIT_LANE_OK)) return false;
      // Tour lancé de qualif : ni point de situation ni confort, le pilote est concentré.
      if (ctx.qualiFlying && !starts(c.key, QUALI_OK)) return false;
      if (ctx.raceOutLap && ctx.isRace && cls === "comfort") return false;
      if (ctx.isRace && ctx.racing) {
        const startCalm = this.lap1DoneAt == null || ctx.nowS - this.lap1DoneAt < START_CALM_S;
        // L'accueil au circuit n'est proposé qu'avant le départ (cf. useRaceEngineer).
        if (startCalm && !c.key.startsWith("formation") && !c.key.startsWith("recall:")) return false;
        const endFreeze =
          (ctx.remainingS != null && ctx.remainingS <= endFreezeS(ctx.durationS)) ||
          (ctx.lapsLeft != null && ctx.lapsLeft <= END_FREEZE_LAPS);
        if (endFreeze && starts(c.key, STRATEGY)) return false;
        // Retardataires en file devant : le pilote double, seul l'utile passe.
        if (ctx.denseTraffic && (cls === "situation" || cls === "comfort" || starts(c.key, STRATEGY))) return false;
      }
    }

    // 3. Budgets (course).
    if (ctx.budgets && ctx.isRace) {
      const table = regime === "essential" ? BUDGET_LAPS.essential : BUDGET_LAPS.normal;
      const every = table[cls];
      if (every != null) {
        if (!isFinite(every)) return false;
        const last = this.lastByClass.get(cls);
        if (!c.exempt && last != null && ctx.lap - last < every) return false;
      }
      const rival = rivalOf(c.key);
      if (rival && this.rivalLap === ctx.lap && (this.rivalCount.get(rival) ?? 0) >= PER_RIVAL_PER_LAP) return false;
    } else if (regime === "essential" && cls === "comfort") {
      return false;
    }
    return true;
  }

  /** Enregistre ce qui a réellement été dit (budgets, calme après box). */
  commit(spoken: Candidate[], ctx: PolicyCtx): void {
    if (this.rivalLap !== ctx.lap) {
      this.rivalLap = ctx.lap;
      this.rivalCount.clear();
    }
    for (const c of spoken) {
      if (c.key === "pit:box") this.boxAt = ctx.nowS;
      if (this.inIncident(c, ctx.nowS) || (c.key === CRASH_KEY && ctx.nowS - this.crashAt < INCIDENT_EPISODE_S)) {
        this.incidentSaid++;
      }
      const cls = classOf(c);
      if (!c.exempt && (cls === "situation" || cls === "comfort")) this.lastByClass.set(cls, ctx.lap);
      const rival = rivalOf(c.key);
      if (rival) this.rivalCount.set(rival, (this.rivalCount.get(rival) ?? 0) + 1);
    }
  }
}
