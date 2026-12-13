/**
 * Garde de la prévision météo du jeu (pont REST) en ligne et après le vert.
 *
 * Rien ne garantit que `sessions/weather` / l'écran des stands reflètent la
 * météo du **serveur** en ligne (ils pourraient refléter les réglages du solo),
 * ni qu'ils restent justes une fois la séance lancée. Le seul contrôle d'avant
 * (température d'air à ± 2,5 °C, `forecast.ts`) laisse passer une prévision solo
 * de même température.
 *
 * Règle (prudente) :
 *  - hors ligne, avant le vert : inchangé (contrôle de température seul) ;
 *  - hors ligne, après le vert : écartée si l'observation la **contredit**
 *    (air, pluie mesurée, piste mouillée) ;
 *  - en ligne : écartée si contredite ; sinon gardée mais dite « possible »,
 *    sauf si l'observation la **corrobore** (il pleut et elle le dit, ou la
 *    piste s'humidifie alors qu'elle annonce la pluie sous peu).
 *
 * Les nuages (`mDarkCloud`) ne sont pas exposés par le live : non comparés.
 * Un relevé « prévision / observation » est écrit au journal, une ligne par
 * séance au plus, pour juger la prévision sur un serveur en ligne.
 */

import type { LiveData } from "@/lib/api";
import { interp, nextRain, RAIN_THRESHOLD, TEMP_TOLERANCE_C, type WetNode } from "./forecast";

export type ForecastContext = "offline-pre" | "offline-green" | "online";
/**
 * - `trusted` : comportement d'avant ;
 * - `confirmed` : en ligne, corroborée par l'observation ;
 * - `possible` : en ligne, cohérente mais non corroborée (à dire au conditionnel) ;
 * - `rejected` : contredite par l'observation (silence).
 */
export type ForecastVerdict = "trusted" | "confirmed" | "possible" | "rejected";

export interface ForecastObs {
  airTempC: number;
  /** Pluie mesurée (`mRaining`, 0-1). */
  rain: number;
  /** Humidité moyenne de la trajectoire (0-1). */
  wetness: number;
  /** Variation de l'humidité de piste sur ~1 min (null : pas encore connue). */
  wetTrend: number | null;
}

/** Pluie mesurée à partir de laquelle « il pleut ». */
export const OBS_RAIN_MIN = 0.05;
/** Humidité de trajectoire à partir de laquelle la piste est mouillée. */
export const OBS_WET_MIN = 0.1;
/** Chance de pluie sous laquelle la prévision dit « sec maintenant ». */
export const FC_DRY_MAX = 15;
/** Chance de pluie au-dessus de laquelle la prévision dit « il pleut maintenant ». */
export const FC_WET_MIN = 80;
/** Hausse d'humidité de piste (sur ~1 min) qui annonce la pluie. */
export const WET_TREND_MIN = 0.03;
/** Horizon (s) dans lequel une piste qui s'humidifie corrobore une pluie annoncée. */
export const TREND_HORIZON_S = 900;

/** En ligne (client, ou serveur et client), ou un pilote distant présent. */
export function isOnlineSession(d: Pick<LiveData, "session" | "standings">): boolean {
  const gm = d.session?.game_mode;
  if (gm === 2 || gm === 3) return true;
  return (d.standings ?? []).some((s) => s.control === 2);
}

export function forecastContext(d: Pick<LiveData, "session" | "standings">): ForecastContext {
  if (isOnlineSession(d)) return "online";
  return (d.session?.game_phase ?? 0) >= 5 ? "offline-green" : "offline-pre";
}

/** Motif de contradiction prévision / observation, ou null. */
export function contradiction(now: WetNode, obs: ForecastObs): "temp" | "rain-unforecast" | "rain-missing" | null {
  if (!isFinite(obs.airTempC) || Math.abs(now.Temperature - obs.airTempC) > TEMP_TOLERANCE_C) return "temp";
  const raining = obs.rain >= OBS_RAIN_MIN;
  if (raining && now.RainChance < FC_DRY_MAX) return "rain-unforecast";
  if (!raining && obs.wetness < OBS_WET_MIN && now.RainChance >= FC_WET_MIN) return "rain-missing";
  return null;
}

export interface ForecastCheck {
  verdict: ForecastVerdict;
  reason: string;
  now: WetNode;
}

/** Verdict sur les nœuds de prévision du jeu à la fraction `frac` de la séance. */
export function checkForecast(
  nodes: WetNode[],
  frac: number,
  durationS: number,
  obs: ForecastObs,
  ctx: ForecastContext,
): ForecastCheck {
  const now = interp(nodes, frac);
  if (ctx === "offline-pre") return { verdict: "trusted", reason: "pre-green", now };
  const bad = contradiction(now, obs);
  if (bad) return { verdict: "rejected", reason: bad, now };
  if (ctx === "offline-green") return { verdict: "trusted", reason: "coherent", now };
  // En ligne : corroboration positive, sinon « possible ».
  if (obs.rain >= OBS_RAIN_MIN && now.RainChance >= RAIN_THRESHOLD) return { verdict: "confirmed", reason: "rain-matches", now };
  const next = nextRain(nodes, frac, durationS);
  if (next && next.inS <= TREND_HORIZON_S && obs.wetTrend != null && obs.wetTrend >= WET_TREND_MIN)
    return { verdict: "confirmed", reason: "wet-trend", now };
  return { verdict: "possible", reason: "uncorroborated", now };
}

/**
 * Mémoire par séance : tendance d'humidité de piste et relevé unique au journal.
 * Une ligne au plus par séance : à la première contradiction, sinon après
 * `LOG_AFTER_S` d'observation.
 */
export class ForecastWatch {
  static readonly LOG_AFTER_S = 120;
  private key = "";
  private samples: { t: number; w: number }[] = [];
  private firstT: number | null = null;
  private logged = false;

  /** Nouvelle trame : met à jour la tendance et rend la variation sur ~60 s. */
  sample(key: string, sessionTime: number, wetness: number): number | null {
    if (key !== this.key || (this.samples.length && sessionTime < this.samples[this.samples.length - 1].t - 1)) {
      this.key = key;
      this.samples = [];
      this.firstT = null;
      this.logged = false;
    }
    const last = this.samples[this.samples.length - 1];
    if (!last || sessionTime - last.t >= 5) this.samples.push({ t: sessionTime, w: wetness });
    while (this.samples.length > 1 && sessionTime - this.samples[1].t >= 60) this.samples.shift();
    const old = this.samples[0];
    return old && sessionTime - old.t >= 55 ? wetness - old.w : null;
  }

  /** Vrai si la ligne de journal de la séance doit partir maintenant (une fois). */
  shouldLog(sessionTime: number, verdict: ForecastVerdict): boolean {
    if (this.logged) return false;
    if (this.firstT == null) this.firstT = sessionTime;
    if (verdict === "rejected" || sessionTime - this.firstT >= ForecastWatch.LOG_AFTER_S) {
      this.logged = true;
      return true;
    }
    return false;
  }
}

/** Ligne de journal (anglais, lisible et filtrable : `forecast-check`). */
export function forecastLogLine(
  ctx: ForecastContext,
  check: ForecastCheck,
  obs: ForecastObs,
  info: { track: string; session: number; frac: number; gameMode?: number; phase?: number },
): string {
  const f = (x: number, n = 1) => (isFinite(x) ? x.toFixed(n) : "?");
  return (
    `forecast-check ctx=${ctx} verdict=${check.verdict} reason=${check.reason} ` +
    `track="${info.track}" session=${info.session} mode=${info.gameMode ?? "?"} phase=${info.phase ?? "?"} at=${f(info.frac * 100, 0)}% | ` +
    `forecast air=${f(check.now.Temperature)}C rain=${f(check.now.RainChance, 0)}% sky=${f(check.now.Sky, 0)} | ` +
    `observed air=${f(obs.airTempC)}C rain=${f(obs.rain, 2)} wet=${f(obs.wetness, 2)} trend=${obs.wetTrend == null ? "?" : f(obs.wetTrend, 2)}`
  );
}
