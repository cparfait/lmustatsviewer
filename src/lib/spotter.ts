/**
 * Spotter « à la demande » (Couche 1 — MVP touches).
 *
 * Construit des phrases parlées à partir des données Live, déclenchées par des
 * **raccourcis globaux** (actifs même quand le jeu a le focus). Couche 1 :
 * Statut · Mute · Répète. Le vocabulaire et les réponses sont calqués sur les
 * champs réellement alimentés par le plugin shared-memory (cf. `LiveData`), donc
 * directement extensibles vers la Couche 2 (reconnaissance par commandes).
 *
 * Aucune dépendance React : les phrases sont des fonctions pures ; l'orchestration
 * (raccourcis + store) vit dans `useSpotter` (App).
 */

import type { LiveData } from "@/lib/api";
import type { Tr } from "@/i18n";
import type { Intent } from "@/lib/spotterCommands";
import { buildRivalInfo } from "@/lib/rival";
import { computeStrategy, finishVerdict, fuelRangeLaps, paceLapTime, lapsBehindLeader, raceLapsLeft } from "@/lib/strategy";
import { VariantPicker } from "@/lib/engineer/variants";
import { energyLaps } from "@/lib/engineer/liveRange";

/** Formulations tournantes des réponses à plusieurs variantes. */
const picker = new VariantPicker();
import { gapBetween, scopedPosition, type ScopedPosition } from "@/lib/livePosition";
import { radioClass } from "@/lib/engineer/text";
import { lapVoiceText } from "@/lib/lapVoiceText";
import { rubberLevel } from "@/lib/engineer/daylight";

/** Écart max (s) pour considérer un rival « à portée » (commande Rival). */
const RIVAL_MAX_GAP = 3;

/** Temps au tour en forme parlée : « une minute 23.456 » / « 23.456 secondes »
 *  (millièmes inclus pour une annonce précise). « 1 » est remplacé par sa forme
 *  parlée localisée (`vMinOne`) — en français le TTS disait « un minute ». */
export function lapVoice(s: number, t: Tr): string {
  if (!s || s <= 0 || !isFinite(s)) return "";
  // Millièmes arrondis avant les minutes : 59,9996 s disait « 60.000 secondes » (audit I-6).
  const ms = Math.round(s * 1000);
  const m = Math.floor(ms / 60000);
  const sec = ((ms % 60000) / 1000).toFixed(3);
  return lapVoiceText(m, sec, t as never);
}

/**
 * Position parlée : « En tête » / « Position 3 », suffixée de la classe quand
 * la position est ramenée à la classe (multiclasse, réglage actif).
 */
function positionPhrase(sp: ScopedPosition, t: Tr): string {
  if (sp.cls) {
    const cls = radioClass(sp.cls);
    return sp.pos === 1 ? t("live.spLeaderClass", { cls }) : t("live.spPosClass", { pos: sp.pos, cls });
  }
  return sp.pos === 1 ? t("live.spLeader") : t("live.spPos", { pos: sp.pos });
}

/** Prédiction de position à la sortie des stands (T13 #151). */
export interface PitExitPrediction {
  currentPos: number;
  /** Position estimée après un arrêt immédiat. */
  newPos: number;
  /** Nombre de voitures qui passeraient devant (positions perdues). */
  lost: number;
  /** Voitures d'autres classes autour de toi à la sortie (trafic à doubler) ; null = inconnu. */
  traffic: number | null;
}

/**
 * Estime la position à la **sortie des stands si on rentre maintenant** (T13 #151) :
 * en perdant `pitLossSec` secondes, les voitures **derrière** dont l'écart est
 * inférieur à cette perte passent devant. On ne compte que les voitures **sur le
 * même tour** (celles à un tour d'écart ne se jouent pas en secondes). Position vs
 * la tête via `time_behind_leader`. `null` hors course / perte nulle.
 */
export function predictPitExit(
  data: LiveData,
  pitLossSec: number,
  /** Multiclasse : position et voitures comptées dans la classe du joueur. */
  classScope = true,
): PitExitPrediction | null {
  const me = data.standings.find((s) => s.is_player);
  if (!me || pitLossSec <= 0 || me.position <= 0) return null;
  const len = data.session?.track_length ?? 0;
  const sp = scopedPosition(data.standings, classScope, len);
  const cls = sp?.cls ?? null;
  const basePos = sp?.pos ?? me.position;
  let jumped = 0;
  for (const s of data.standings) {
    if (s.is_player || s.in_pits) continue; // déjà aux stands : ne nous repassera pas devant (cf. overlayPit)
    if (cls && s.vehicle_class !== cls) continue; // autres classes : pas des rivaux
    const gapToMe = gapBetween(me, s, data.standings, len); // derrière moi, même tour seulement
    if (gapToMe != null && gapToMe > 0 && gapToMe < pitLossSec) jumped++;
  }
  return { currentPos: basePos, newPos: basePos + jumped, lost: jumped, traffic: exitTraffic(data, me, pitLossSec) };
}

/** Trafic à la sortie : de 10 s devant toi à 2 s derrière, une fois la perte au stand payée. */
export const EXIT_TRAFFIC_AHEAD_S = 10;
export const EXIT_TRAFFIC_BEHIND_S = 2;

/**
 * Voitures d'autres classes que tu retrouveras autour de toi en ressortant : leur
 * retard sur toi en piste (distance convertie en temps à ton rythme) tombe dans
 * [perte − 10 s, perte + 2 s]. null sans longueur de piste ni rythme.
 */
function exitTraffic(data: LiveData, me: LiveData["standings"][number], pitLossSec: number): number | null {
  const len = data.session?.track_length ?? 0;
  const pace = paceLapTime(me.last_lap_time, me.best_lap_time);
  if (!(len > 0) || !(pace > 0)) return null;
  let n = 0;
  for (const s of data.standings) {
    if (s.is_player || s.in_pits || s.vehicle_class === me.vehicle_class) continue;
    const behindM = ((((me.lap_dist - s.lap_dist) % len) + len) % len);
    const behindS = (behindM / len) * pace;
    if (behindS >= pitLossSec - EXIT_TRAFFIC_AHEAD_S && behindS <= pitLossSec + EXIT_TRAFFIC_BEHIND_S) n++;
  }
  return n;
}

/**
 * Construit la phrase « Statut » : résumé de course complet, ordonné du plus
 * important au moins important — position · (aux stands) · dernier tour ·
 * meilleur tour · écart devant · écart au poursuivant · tours/temps restants ·
 * autonomie carburant. N'inclut que les clauses dont la donnée est disponible
 * (pas de bruit). Les écarts sont omis aux stands (valeurs aberrantes). Repli
 * explicite si pas en session.
 */
export function buildStatus(
  data: LiveData | null,
  t: Tr,
  /** Multiclasse : position et écarts dans la classe du joueur (réglage). */
  classScope = true,
): string {
  if (
    !data ||
    !data.connected ||
    data.paused ||
    !data.session ||
    !data.player
  ) {
    return t("live.spNoSession");
  }
  const p = data.player;
  const sc = data.session;
  const me = data.standings.find((s) => s.is_player) ?? null;
  const inPits = me?.in_pits ?? false;
  const parts: string[] = [];

  // Position (classe en multiclasse si réglage actif, sinon générale).
  const sp = scopedPosition(data.standings, classScope, data.session?.track_length);
  if (sp) parts.push(positionPhrase(sp, t));

  // Aux stands : on le signale (et on omet les écarts plus bas).
  if (inPits) parts.push(t("live.spInPits"));

  // Dernier tour bouclé + meilleur tour de la session.
  if (p.last_lap_time > 0) {
    parts.push(t("live.spLap", { lap: lapVoice(p.last_lap_time, t) }));
  }
  if (p.best_lap_time > 0) {
    parts.push(t("live.spBest", { lap: lapVoice(p.best_lap_time, t) }));
  }

  // Écarts devant / derrière — sans objet aux stands.
  if (!inPits && sp) {
    if (sp.gapAhead) parts.push(t("live.spGapNext", { time: sp.gapAhead.toFixed(1) }));
    if (sp.gapBehind) parts.push(t("live.spGapBehind", { time: sp.gapBehind.toFixed(1) }));
  }

  // Restant : tours (course au tour) ou minutes (course au temps).
  if (sc.max_laps > 0 && sc.max_laps < 1000) {
    const lapsLeft = raceLapsLeft(sc, p.total_laps, lapsBehindLeader(data)) ?? 0;
    if (lapsLeft > 0) parts.push(t("live.spLapsLeft", { count: lapsLeft }));
  } else if (sc.end_et > 0 && sc.end_et > sc.session_time) {
    const minLeft = Math.round((sc.end_et - sc.session_time) / 60);
    if (minLeft > 0)
      parts.push(
        t("live.spTimeLeft", { min: minLeft === 1 ? t("live.vMinOne") : minLeft }),
      );
  }

  // Autonomie : la plus courte des deux, essence (estimée par le plugin) ou énergie virtuelle.
  const fuelLaps = data.telemetry?.fuel_laps_remaining ?? 0;
  const eLaps = energyLaps(data);
  if (eLaps != null && (!(fuelLaps > 0) || eLaps < fuelLaps)) {
    parts.push(t("live.spEnergyRange", { n: Math.floor(eLaps) }));
  } else if (fuelLaps > 0) {
    parts.push(t("live.spFuel", { n: Math.floor(fuelLaps) }));
  }

  return parts.length ? parts.join(", ") : t("live.spNoSession");
}

/**
 * Construit la réponse parlée à une **commande** du spotter (Couche 2). Chaque
 * intention puise dans `LiveData` ; `status` réutilise `buildStatus`. Les commandes
 * de contrôle (`repeat`/`mute`) ne produisent pas de phrase (gérées par le hook) →
 * repli sur le statut si jamais elles arrivent ici. Repli `spNoSession` hors session.
 */
export function buildAnswer(
  intent: Intent,
  data: LiveData | null,
  t: Tr,
  pitLossSec = 25,
  fuelReserveLaps = 1,
  /** Multiclasse : position et écarts dans la classe du joueur (réglage). */
  classScope = true,
): string {
  if (!data || !data.connected || data.paused || !data.session || !data.player) {
    return t("live.spNoSession");
  }
  const p = data.player;
  const sc = data.session;
  const me = data.standings.find((s) => s.is_player) ?? null;
  const inPits = me?.in_pits ?? false;

  switch (intent) {
    case "gap": {
      if (inPits) return t("live.spInPits");
      const parts: string[] = [];
      const sp = scopedPosition(data.standings, classScope, data.session?.track_length);
      if (sp?.gapAhead) parts.push(t("live.spGapNext", { time: sp.gapAhead.toFixed(1) }));
      if (sp?.gapBehind) parts.push(t("live.spGapBehind", { time: sp.gapBehind.toFixed(1) }));
      return parts.length ? parts.join(", ") : t("live.spNoData");
    }

    case "fuel": {
      // « Carburant pour finir » (D-99) : même verdict que la fenêtre d'arrêt. Il manque
      // → litres à remettre, réserve comprise ; sous la réserve → ça passe sans arrêt,
      // lever le pied ; sinon la marge. Repli sur l'autonomie brute (tours d'essence).
      const strat = computeStrategy(sc, p, data.telemetry, lapsBehindLeader(data), data.standings);
      const v = strat ? finishVerdict(fuelRangeLaps(strat), strat.lapsToCover, fuelReserveLaps, strat.finishMarginLaps) : null;
      if (strat && v) {
        if (v.kind === "short") return t("live.spFuelShort", { n: (v.toReserveLaps * strat.fuelPerLap).toFixed(1) });
        if (v.kind === "tight") return picker.pick("live.spFuelTight", t("live.spFuelTight"));
        return t("live.spFuelToEnd", { count: Math.max(0, Math.floor(v.marginLaps)) });
      }
      const fuelLaps = data.telemetry?.fuel_laps_remaining ?? 0;
      return fuelLaps > 0
        ? t("live.spFuel", { n: Math.floor(fuelLaps) })
        : t("live.spNoData");
    }

    case "tyres": {
      const wheels = data.telemetry?.wheels;
      if (!wheels) return t("live.spNoData");
      // wear = % de gomme restante → min = pneu le plus usé ; temp = carcasse °C.
      const wears = wheels.map((w) => w.wear).filter((x) => x >= 0 && x <= 100);
      const temps = wheels.map((w) => w.temp).filter((x) => x > 0 && x < 250);
      if (!wears.length && !temps.length) return t("live.spNoData");
      const minWear = wears.length ? Math.round(Math.min(...wears)) : null;
      const maxTemp = temps.length ? Math.round(Math.max(...temps)) : null;
      if (minWear !== null && maxTemp !== null) {
        return picker.pick("live.spTyres", t("live.spTyres", { wear: minWear, temp: maxTemp }));
      }
      if (minWear !== null) return picker.pick("live.spTyresWear", t("live.spTyresWear", { wear: minWear }));
      return t("live.spTyresTemp", { temp: maxTemp });
    }

    case "position": {
      const parts: string[] = [];
      const sp = scopedPosition(data.standings, classScope, data.session?.track_length);
      if (sp) parts.push(positionPhrase(sp, t));
      if (!inPits && sp?.gapLeader) {
        parts.push(t("live.spGapLeader", { time: sp.gapLeader.toFixed(1) }));
      }
      return parts.length ? parts.join(", ") : t("live.spNoData");
    }

    case "pace": {
      const parts: string[] = [];
      if (p.last_lap_time > 0) {
        parts.push(t("live.spLap", { lap: lapVoice(p.last_lap_time, t) }));
      }
      if (p.best_lap_time > 0) {
        parts.push(t("live.spBest", { lap: lapVoice(p.best_lap_time, t) }));
      }
      if (Math.abs(p.lap_delta) > 0.05) {
        const sign = p.lap_delta > 0 ? "+" : "";
        parts.push(t("live.spDelta", { time: `${sign}${p.lap_delta.toFixed(1)}` }));
      }
      return parts.length ? parts.join(", ") : t("live.spNoData");
    }

    case "remaining": {
      if (sc.max_laps > 0 && sc.max_laps < 1000) {
        const lapsLeft = raceLapsLeft(sc, p.total_laps, lapsBehindLeader(data)) ?? 0;
        if (lapsLeft > 0) return t("live.spLapsLeft", { count: lapsLeft });
      } else if (sc.end_et > 0 && sc.end_et > sc.session_time) {
        const minLeft = Math.round((sc.end_et - sc.session_time) / 60);
        if (minLeft > 0)
          return t("live.spTimeLeft", {
            min: minLeft === 1 ? t("live.vMinOne") : minLeft,
          });
      }
      return t("live.spNoData");
    }

    case "weather": {
      const w = data.weather;
      if (!w) return t("live.spNoData");
      const rainPct = Math.round((w.rain ?? 0) * 100);
      if (rainPct >= 5) {
        return t("live.spWeatherRain", {
          pct: rainPct,
          track: Math.round(w.track_temp),
        });
      }
      const dry = t("live.spWeatherDry", {
        air: Math.round(w.air_temp),
        track: Math.round(w.track_temp),
      });
      // Gomme de la piste (`mTrackGripLevel`, 0 verte … 4 saturée), dite sur piste sèche.
      const rubber = rubberLevel(data.extended?.track_grip_level);
      return rubber == null ? dry : `${dry}, ${t(`live.spRubber${rubber}`)}`;
    }

    case "pit": {
      // Prédiction de position à la sortie des stands (T13 #151).
      const pred = predictPitExit(data, pitLossSec, classScope);
      if (!pred) return t("live.spNoData");
      const pos = pred.lost > 0 ? t("live.spPitExit", { pos: pred.newPos }) : t("live.spPitKeep", { pos: pred.newPos });
      return pred.traffic != null && pred.traffic >= 2 ? `${pos}, ${t("live.spPitExitTraffic", { count: pred.traffic })}` : pos;
    }

    case "rival": {
      // Rival le plus proche : classe (#149) + où tu es fort/faible par secteur (#148).
      const info = buildRivalInfo(data, RIVAL_MAX_GAP);
      if (!info) return t("live.spNoData");
      const parts: string[] = [];
      parts.push(
        t(info.side === "ahead" ? "live.spRivalAhead" : "live.spRivalBehind", {
          time: info.gap.toFixed(1),
        }),
      );
      const classKey =
        info.classRel === "same"
          ? "live.spRivalSameClass"
          : info.classRel === "faster"
            ? "live.spRivalFasterClass"
            : info.classRel === "slower"
              ? "live.spRivalSlowerClass"
              : "live.spRivalOtherClass";
      parts.push(t(classKey));
      if (info.strongSector) parts.push(t("live.spRivalStrong", { s: info.strongSector }));
      if (info.weakSector) parts.push(t("live.spRivalWeak", { s: info.weakSector }));
      return parts.join(", ");
    }

    case "status":
    case "repeat":
    case "mute":
    default:
      return buildStatus(data, t, classScope);
  }
}

/**
 * Course pas encore lancée (phases rF2 0-4 : avant séance, reconnaissance, grille,
 * tour de formation, décompte) : le spotter « gauche / droite » se tait, les voitures
 * roulent en file côte à côte. Il reprend au drapeau vert (phase 5).
 */
export function spotterBeforeGreen(session: { session: number; game_phase: number } | null | undefined): boolean {
  if (!session || session.session < 10) return false;
  return session.game_phase >= 0 && session.game_phase <= 4;
}
