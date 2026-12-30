/**
 * Exploitation du pont REST du jeu (module pur, `lmu_rest.rs` côté Rust).
 *
 * Règle d'or : une donnée REST ne sert que si elle est **fraîche** (≤ 8 s) et
 * cohérente avec le live ; sinon chaque fonction rend `null` et l'appelant garde
 * son comportement d'avant (mémoire partagée, mesure, `.wet`, réglage manuel).
 *
 * `enrichLive` est appliqué à chaque trame `live-data` (`api.ts`) : il corrige
 * en un seul point la durée de séance (connue dès la formation) et la conso de
 * carburant (garde-fou officiel), pour que tous les consommateurs en profitent.
 */

import type {
  LiveData,
  LmuRestLive,
  RestField,
  RestForecastNode,
  RestPitScreen,
  RestRival,
  RestSettingBound,
  RestUsed,
  RaceStops,
} from "@/lib/api";
import { NO_CHANGE, NOT_AVAILABLE } from "@/lib/pitMenuText";
import { fromGameNodes } from "@/lib/engineer/forecast";
import { checkForecast, forecastContext, forecastLogLine, ForecastWatch } from "@/lib/engineer/forecastGuard";

/** État d'une voiture selon le jeu (par numéro de voiture, sinon par nom), ou null. */
export function rivalState(
  rest: LmuRestLive | null | undefined,
  car: { id?: number; driver: string },
): RestRival | null {
  const list = fresh(rest?.rivals);
  if (!list) return null;
  const byName = list.filter((r) => r.driver === car.driver);
  if (byName.length === 1) return byName[0];
  return car.id != null ? (list.find((r) => r.slot_id === car.id && byName.includes(r)) ?? null) : null;
}

/** Réserve d'une voiture : énergie virtuelle, ou carburant pour une classe qui n'en a pas (LMP2). */
export interface CarReserve {
  pct: number;
  fuel: boolean;
}

/** Réserve restante (%) : mémoire du jeu pour le joueur, pont REST pour les autres ; null si inconnue. */
export function carReserve(
  data: Pick<LiveData, "rest" | "extended" | "telemetry">,
  car: { id?: number; driver: string; is_player: boolean },
): CarReserve | null {
  const clean = (pct: number, fuel: boolean): CarReserve | null =>
    Number.isFinite(pct) && pct > 0 ? { pct: Math.min(100, Math.round(pct)), fuel } : null;
  if (car.is_player) {
    const ve = clean((data.extended?.virtual_energy ?? 0) * 100, false);
    if (ve) return ve;
    const tel = data.telemetry;
    return tel && tel.fuel_capacity > 0 ? clean((tel.fuel / tel.fuel_capacity) * 100, true) : null;
  }
  const r = rivalState(data.rest, car);
  if (!r) return null;
  return r.energy_pct != null ? clean(r.energy_pct, false) : clean(r.fuel_pct ?? 0, true);
}

/** Tours que l'énergie restante permet encore, d'après le jeu, ou null si inconnu. */
export function rivalEnergyLaps(r: RestRival | null): number | null {
  if (r?.energy_pct == null || !(r.energy_per_lap_pct != null && r.energy_per_lap_pct > 0)) return null;
  return Math.floor(r.energy_pct / r.energy_per_lap_pct);
}

/** Écart relatif toléré entre conso mesurée et conso officielle du jeu. */
export const CONSUMPTION_TOLERANCE = 0.4;
/** Écart max (s) entre l'horloge de séance REST et celle de la mémoire partagée. */
const CLOCK_TOLERANCE_S = 30;

/** Codes d'erreur du menu des stands (`lmu_rest_write.rs`) → clé de traduction. */
const PIT_MENU_ERROR_KEYS: Record<string, string> = {
  no_session: "strategy.pitErrNoSession",
  off_track: "strategy.pitNone",
  no_response: "strategy.pitErrNoResponse",
  bad_response: "strategy.pitErrBadResponse",
  no_item: "strategy.pitErrNoItem",
  refused: "strategy.pitErrRefused",
  bad_name: "setupDetail.loadInGameFailed",
  on_track: "setupDetail.loadInGameOnTrack",
};

/** Clé de traduction d'une erreur de lecture ou d'écriture du menu des stands. */
export function pitMenuErrorKey(e: unknown): string {
  const code = /pit_menu:(\w+)/.exec(String(e))?.[1];
  return (code && PIT_MENU_ERROR_KEYS[code]) || "strategy.pitErrOther";
}

/** La donnée si elle est fraîche, sinon null. */
export function fresh<T>(f: RestField<T> | null | undefined): T | null {
  return f && f.state === "fresh" ? f.data : null;
}

/**
 * Garde-fou de consommation : la mesure prime, la valeur du jeu la remplace
 * avant toute mesure ou quand la mesure s'en écarte de plus de 40 % (tour avec
 * ravitaillement, sortie des stands, tour sous FCY…).
 */
export function guardPerLap(
  measured: number | null | undefined,
  official: number | null | undefined,
  tolerance = CONSUMPTION_TOLERANCE,
): { perLap: number; source: "measured" | "game" } | null {
  const m = measured != null && measured > 0 && isFinite(measured) ? measured : null;
  const o = official != null && official > 0 && isFinite(official) ? official : null;
  if (m != null && o != null) {
    const r = m / o;
    return r < 1 - tolerance || r > 1 + tolerance ? { perLap: o, source: "game" } : { perLap: m, source: "measured" };
  }
  if (m != null) return { perLap: m, source: "measured" };
  if (o != null) return { perLap: o, source: "game" };
  return null;
}

/** Écran stands frais, sinon null. */
export function pitScreen(rest: LmuRestLive | null | undefined): RestPitScreen | null {
  return fresh(rest?.pit);
}

/** Conso officielle de carburant (L/tour) d'après la table du jeu. */
export function officialFuelPerLap(rest: LmuRestLive | null | undefined): number | null {
  return pitScreen(rest)?.fuel_per_lap ?? null;
}

/** Conso officielle d'énergie virtuelle (fraction/tour) d'après la table du jeu. */
export function officialEnergyPerLap(rest: LmuRestLive | null | undefined): number | null {
  return pitScreen(rest)?.energy_per_lap ?? null;
}

/**
 * Fin de séance (même horloge que `session_time`) d'après le jeu, connue dès la
 * formation, pour les séances **au temps**. Relevé sur le jeu (oct. 2026) :
 * `endEventTime` n'est PAS la fin de séance (600 s dans une séance de 6 h) ;
 * la fin est `startEventTime + maxTime` (recoupé par `currentEventTime +
 * timeRemainingInGamePhase` en vert). Null si l'info est périmée, si la séance
 * est au tour, ou si l'horloge REST ne colle pas à celle de la mémoire partagée.
 *
 * Avant le départ (phase < 5 : grille, formation, compte à rebours), relevé en
 * course le 2026-10-16 : `startEventTime` = 0 et `timeRemainingInGamePhase` = -1,
 * puis `startEventTime` passe à l'heure du vert (105 s après 1 min 45 de
 * formation). Le chrono de course ne tourne pas encore : il reste toute la
 * durée, donc fin = maintenant + `maxTime`.
 */
export function restSessionEnd(rest: LmuRestLive | null | undefined, sessionTime: number): number | null {
  const s = fresh(rest?.session);
  if (!s || s.max_time == null || !(s.max_time > 0 && s.max_time < 200_000)) return null;
  if (s.maximum_laps != null && s.maximum_laps > 0 && s.maximum_laps < 100_000) return null;
  if (s.current_event_time != null && Math.abs(s.current_event_time - sessionTime) > CLOCK_TOLERANCE_S) return null;
  const beforeGreen = s.game_phase != null && s.game_phase >= 0 && s.game_phase < 5;
  const end = beforeGreen ? (s.current_event_time ?? sessionTime) + s.max_time : (s.start_event_time ?? 0) + s.max_time;
  return end > (s.current_event_time ?? sessionTime) + 1 ? end : null;
}

/**
 * Applique les garde-fous REST à une trame live (idempotent, ne touche à rien
 * quand le pont est muet). Renseigne `rest_used` pour l'indicateur de la page Live.
 */
export function enrichLive(d: LiveData): LiveData {
  if (!d || d.rest_used) return d;
  const used: RestUsed = { fuel: null, sessionEnd: null };
  const rest = d.rest ?? null;

  const sc = d.session;
  if (sc) {
    if (sc.end_et > 0) {
      used.sessionEnd = "live";
    } else {
      const end = restSessionEnd(rest, sc.session_time);
      if (end != null) {
        d.session = { ...sc, end_et: end };
        used.sessionEnd = "game";
      }
    }
  }

  const tel = d.telemetry;
  if (tel) {
    const g = guardPerLap(tel.fuel_consumption, officialFuelPerLap(rest));
    if (g) {
      used.fuel = g.source;
      if (g.source === "game") {
        d.telemetry = { ...tel, fuel_consumption: g.perLap, fuel_laps_remaining: tel.fuel / g.perLap };
      }
    }
  }

  guardGameForecast(d, used);

  // Une seule source pour tous ceux qui comptent les tours d'une course au temps (D-109).
  if (d.session) d.session = { ...d.session, race_stops: raceStops(d) };

  d.rest_used = used;
  return d;
}

/** Perte au stand réglée ou mesurée, et conso d'énergie mesurée (fraction/tour). */
export interface RaceStopSource {
  lossS: number;
  laneLossS: number | null;
}
let raceStopSource: (d: LiveData) => RaceStopSource | null = () => null;
let energySource: (d: LiveData) => number | null = (d) => officialEnergyPerLap(d.rest);

/**
 * Branché par le store (il ne peut pas être importé ici : cycle d'imports), et par les
 * overlays, où le store n'est pas chargé (`usePitLossSetting.ts`).
 */
export function setRaceStopSource(f: (d: LiveData) => RaceStopSource | null): void {
  raceStopSource = f;
}
/** Branché par l'ingénieur : conso d'énergie mesurée à la ligne. */
export function setEnergySource(f: (d: LiveData) => number | null): void {
  energySource = f;
}

/** Arrêts à venir du joueur : perte, autonomie et relais à plein (essence et énergie). */
export function raceStops(d: LiveData): RaceStops | null {
  const src = raceStopSource(d);
  const tel = d.telemetry;
  if (!src || !tel || !(tel.fuel_consumption > 0)) return null;
  const perE = energySource(d);
  const ve = d.extended?.virtual_energy ?? 0;
  const min = (a: number, b: number) => (a > 0 && b > 0 ? Math.min(a, b) : Math.max(a, b));
  const hasEnergy = !!perE && perE > 0 && ve > 0;
  const range = min(tel.fuel_laps_remaining, hasEnergy ? ve / perE : 0);
  const stint = min(tel.fuel_capacity > 0 ? tel.fuel_capacity / tel.fuel_consumption : 0, hasEnergy ? 1 / perE : 0);
  // Le menu ne vaut que pour le prochain arrêt : « tout réparer » ne se refait pas à chaque
  // arrêt (audit du 28/12, C-4). Un arrêt type coûte au moins le temps de voie.
  const loss = Math.max(src.lossS, src.laneLossS ?? 0);
  const next = effectivePitLoss(d, loss, src.laneLossS);
  return range > 0 && stint >= 1 && loss > 0 ? { loss_s: loss, next_loss_s: next, range_laps: range, stint_laps: stint } : null;
}

const forecastWatch = new ForecastWatch();

/**
 * Prévision du jeu en ligne / après le vert (`forecastGuard.ts`) : écartée de la
 * trame si l'observation la contredit, marquée « possible » en ligne si rien ne
 * la corrobore. Un relevé par séance part au journal.
 */
function guardGameForecast(d: LiveData, used: RestUsed): void {
  used.forecast = null;
  const sc = d.session;
  const rest = d.rest;
  if (!sc || !rest || !d.weather) return;
  const nodes = gameForecast(rest, sc.session);
  if (!nodes) return;
  const frac = sc.end_et > 0 ? Math.min(1, Math.max(0, sc.session_time / sc.end_et)) : 0;
  const wetTrend = forecastWatch.sample(`${sc.track}|${sc.session}`, sc.session_time, d.weather.path_wetness_avg);
  const obs = { airTempC: d.weather.air_temp, rain: d.weather.rain, wetness: d.weather.path_wetness_avg, wetTrend };
  const ctx = forecastContext(d);
  const check = checkForecast(fromGameNodes(nodes), frac, sc.end_et, obs, ctx);
  used.forecast = check.verdict;
  if (ctx !== "offline-pre" && forecastWatch.shouldLog(sc.session_time, check.verdict)) {
    const line = forecastLogLine(ctx, check, obs, { track: sc.track, session: sc.session, frac, gameMode: sc.game_mode, phase: sc.game_phase });
    writeForecastLog(line);
  }
  if (check.verdict === "rejected") d.rest = withoutGameForecast(rest);
}

/** Copie du pont sans prévision (écran des stands et météo du week-end). */
export function withoutGameForecast(rest: LmuRestLive): LmuRestLive {
  const pit = rest.pit?.data ? { ...rest.pit, data: { ...rest.pit.data, forecast: [] } } : rest.pit;
  const weather = rest.weather?.data ? { ...rest.weather, data: { practice: [], qualify: [], race: [] } } : rest.weather;
  return { ...rest, pit, weather };
}

/** Journal local (fichier `applog.rs` dans l'app, console ailleurs) ; ne lève jamais. */
function writeForecastLog(line: string): void {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  console.info(`[forecast] ${line}`);
  void import("@/lib/api").then((m) => m.appLog.write("info", "forecast", line)).catch(() => {});
}

/** Nœuds de prévision du jeu pour la séance en cours (≥ 2), sinon null. */
export function gameForecast(rest: LmuRestLive | null | undefined, rf2Session: number): RestForecastNode[] | null {
  const pit = pitScreen(rest);
  if (pit && pit.forecast.length >= 2) return pit.forecast;
  const w = fresh(rest?.weather);
  if (!w) return null;
  const nodes =
    rf2Session >= 10 ? w.race : rf2Session >= 5 && rf2Session <= 8 ? w.qualify : rf2Session >= 1 ? w.practice : [];
  return nodes.length >= 2 ? nodes : null;
}

/**
 * État des plaquettes (fraction restante 0-1, FL FR RL RR) d'après
 * `getVehicleCondition` (≈ 1 neuves, relevé réel). Null si inconnu ou
 * incohérent. (`wearables.brakes` de l'écran des stands est une autre grandeur.)
 */
export function brakePads(rest: LmuRestLive | null | undefined): number[] | null {
  const pads = fresh(rest?.vehicle)?.brake_condition;
  if (!pads || pads.length !== 4 || !pads.every((x) => isFinite(x) && x >= 0 && x <= 1.0001)) return null;
  return pads.map((x) => Math.min(1, x));
}

export const WHEELS = ["FL", "FR", "RL", "RR"] as const;

/**
 * Roues dont la suspension est touchée (dégât > seuil), d'après le jeu ; null
 * si le jeu ne dit rien en ce moment (à ne pas confondre avec « rien de touché »).
 */
export function damagedSuspensionsOrNull(rest: LmuRestLive | null | undefined, threshold = 0.05): number[] | null {
  const v = fresh(rest?.vehicle)?.suspension_damage;
  const s = v && v.length === 4 ? v : (pitScreen(rest)?.suspension_wear ?? []);
  if (s.length !== 4) return null;
  return s.map((x, i) => (x > threshold ? i : -1)).filter((i) => i >= 0);
}

/** Roues dont la suspension est touchée (dégât > seuil), d'après le jeu. */
export function damagedSuspensions(rest: LmuRestLive | null | undefined, threshold = 0.05): number[] {
  return damagedSuspensionsOrNull(rest, threshold) ?? [];
}

/**
 * Dégâts aéro d'après l'écran des stands, ou null. Échelle propre au jeu, **pas un
 * pourcentage** : 0 = intact, 1,68 après un petit choc avec un élément arraché (2026-12-19,
 * Bahreïn), 1,89 après un gros choc (2026-10-16, Road Atlanta). Ne jamais dire « x % ».
 */
export function aeroDamage(rest: LmuRestLive | null | undefined): number | null {
  const a = pitScreen(rest)?.aero_damage;
  return a != null && isFinite(a) && a >= 0 ? a : null;
}

/** Au-delà, l'aéro est « nettement » touchée (estimation : le jeu ne donne pas son échelle). */
export const AERO_CLEAR = 0.5;

/** Phrase radio des dégâts aéro. */
export const aeroPhrase = (aero: number) => (aero >= AERO_CLEAR ? "live.vAeroHeavy" : "live.vAeroLight");

/** Durée prévue du prochain arrêt avec le menu actuel (s), ou null. */
export function plannedStopSeconds(rest: LmuRestLive | null | undefined): number | null {
  const s = pitScreen(rest)?.pit_stop_length_s;
  return s != null && s >= 0 && s < 600 ? s : null;
}

/**
 * Perte au stand à utiliser : temps de voie mesuré (perte − durée de l'arrêt
 * mesuré) + durée prévue du prochain arrêt. Sans ces deux chiffres : la perte
 * enregistrée (mesurée ou réglée à la main), comme avant.
 */
export function effectivePitLoss(
  d: LiveData | null | undefined,
  storedLoss: number,
  laneLoss: number | null | undefined,
): number {
  const stop = plannedStopSeconds(d?.rest);
  if (laneLoss != null && laneLoss > 0 && stop != null) return laneLoss + stop;
  return storedLoss;
}

/**
 * Durée d'arrêt retenue pendant un passage aux stands : la plus haute vue. Le
 * jeu recalcule `pitStopLength` en direct (relevé 2026-10-16 : ~2 s menu vide,
 * 186,6 s avec « Tout réparer ») ; s'il la décompte pendant le service, garder
 * la dernière valeur sous-estimerait l'arrêt et gonflerait le temps de voie.
 */
export function keepPlannedStop(prev: number | null, planned: number | null): number | null {
  if (planned == null || !(planned > 0)) return prev;
  return prev == null ? planned : Math.max(prev, planned);
}

/** Temps de voie d'un arrêt mesuré, si sa durée à l'arrêt est connue. */
export function laneLossFrom(totalLoss: number, stopSeconds: number | null): number | null {
  if (stopSeconds == null) return null;
  const lane = totalLoss - stopSeconds;
  return lane >= 5 && lane <= 120 ? lane : null;
}

/** État du pont pour l'indicateur discret : off (pas de flux), ok, muet. */
export function restStatus(d: LiveData | null | undefined): "off" | "ok" | "silent" {
  const r = d?.rest;
  if (!r || !d?.connected) return "off";
  const anyFresh = [r.vehicle, r.pit, r.session, r.weather].some((f) => f.state === "fresh");
  return r.reachable && anyFresh ? "ok" : "silent";
}

/**
 * Lignes (anglais) pour le contexte du Coach IA : seulement ce que la mémoire
 * partagée n'a pas, et seulement si frais.
 */
export function restContextLines(d: LiveData): string[] {
  const rest = d.rest;
  if (!rest) return [];
  const out: string[] = [];
  const pads = brakePads(rest);
  if (pads) out.push(`Brake pads remaining (game): ${pads.map((x, i) => `${WHEELS[i]} ${Math.round(x * 100)}%`).join(" ")}`);
  const susp = damagedSuspensions(rest);
  const aero = aeroDamage(rest);
  if (susp.length || (aero != null && aero > 0.02)) {
    const parts: string[] = [];
    if (susp.length) parts.push(`suspension damaged ${susp.map((i) => WHEELS[i]).join("/")}`);
    if (aero != null && aero > 0.02) parts.push(`aero damage ${aero >= AERO_CLEAR ? "significant" : "light"}`);
    out.push(`Damage detail (game): ${parts.join(", ")}`);
  }
  const pit = pitScreen(rest);
  if (pit) {
    if (pit.fuel_per_lap != null) out.push(`Game fuel estimate: ${pit.fuel_per_lap.toFixed(2)} L/lap`);
    if (pit.energy_per_lap != null) {
      const ve = d.extended?.virtual_energy ?? pit.energy_fraction ?? 0;
      const range = ve > 0 ? ` · range ~${(ve / pit.energy_per_lap).toFixed(1)} laps` : "";
      out.push(`Game virtual energy estimate: ${(pit.energy_per_lap * 100).toFixed(1)} %/lap${range}`);
    }
    if (pit.pit_stop_length_s != null) out.push(`Planned pit stop (current pit menu): ${pit.pit_stop_length_s.toFixed(0)} s stationary`);
    if (pit.place_in_class != null) {
      const gap = pit.gap_to_class_leader_s != null && pit.place_in_class > 1 ? ` (+${pit.gap_to_class_leader_s.toFixed(1)} s to class leader)` : "";
      out.push(`Class position (game): P${pit.place_in_class}${gap}`);
    }
    const menu = pit.pit_menu.filter((m) => m.text && !NO_CHANGE.test(m.text) && !NOT_AVAILABLE.test(m.text)).slice(0, 8);
    if (menu.length) out.push(`Pit menu: ${menu.map((m) => `${m.name.replace(/:$/, "")} ${m.text}`).join(" · ")}`);
  }
  const sc = d.session;
  const fc = sc ? gameForecast(rest, sc.session) : null;
  if (fc) {
    const pct = ["start", "25%", "50%", "75%", "finish"];
    out.push(
      `Game weather forecast (session ${fc.length === 5 ? "start→finish" : "nodes"}): ` +
        fc.map((n, i) => `${pct[i] ?? i} ${Math.round(n.temperature)}°C rain ${Math.round(n.rain_chance)}%`).join(" · ") +
        (d.rest_used?.forecast === "possible" ? " — online, not confirmed by the observed weather: say it is only possible" : ""),
    );
  }
  const mult = sessionMultipliers(rest);
  if (mult) {
    const parts: string[] = [];
    if (mult.fuel != null) parts.push(`fuel use x${mult.fuel}`);
    if (mult.tire != null) parts.push(`tyre wear x${mult.tire}`);
    out.push(`Session multipliers (game settings): ${parts.join(", ")} — live measurements already include them`);
  }
  return out;
}

/**
 * Multiplicateurs de la séance selon le jeu (`sessions`, x1 = normal). Réglages
 * stables, lus toutes les 60 s : une lecture vieillie compte encore. Null si
 * inconnus.
 */
export function sessionMultipliers(
  rest: LmuRestLive | null | undefined,
): { fuel: number | null; tire: number | null } | null {
  const f = rest?.settings;
  if (!f?.data || (f.state !== "fresh" && f.state !== "stale")) return null;
  const fuel = f.data.fuel_mult ?? null;
  const tire = f.data.tire_mult ?? null;
  return fuel == null && tire == null ? null : { fuel, tire };
}

/**
 * Séance privée (essais ou qualif « privés » du jeu) : le joueur roule seul, les autres
 * voitures du classement roulent chacune dans leur propre séance. Leurs positions restent
 * publiées mais elles ne sont pas sur sa piste : aucune alerte de trafic ne doit en venir.
 * `session` : numéro rF2 (1–4 essais, 5–8 qualif). Faux si le réglage est inconnu.
 */
export function privateSession(rest: LmuRestLive | null | undefined, session: number): boolean {
  const f = rest?.settings;
  if (!f?.data || (f.state !== "fresh" && f.state !== "stale")) return false;
  if (session >= 1 && session <= 4) return f.data.private_prac === true;
  if (session >= 5 && session <= 8) return f.data.private_qual === true;
  return false;
}

/**
 * Usure des plaquettes par tour (fraction/tour, la plus usée des quatre),
 * mesurée aux passages de ligne. Un bond vers le haut (plaquettes changées)
 * repart de zéro. Null tant que moins de 2 tours mesurés.
 */
export class PadWearTracker {
  private samples: number[] = [];

  reset(): void {
    this.samples = [];
  }

  /** Tour bouclé : plaquette la plus usée (0-1). */
  push(minPad: number | null): void {
    if (minPad == null || !(minPad >= 0)) return;
    const last = this.samples[this.samples.length - 1];
    if (last != null && minPad > last + 0.05) this.samples = [];
    this.samples.push(minPad);
    if (this.samples.length > 6) this.samples.shift();
  }

  perLap(): number | null {
    if (this.samples.length < 3) return null;
    const per = (this.samples[0] - this.samples[this.samples.length - 1]) / (this.samples.length - 1);
    return per > 0.0005 ? per : null;
  }

  /** Tours avant d'atteindre `floor` (fraction restante), ou null. */
  lapsTo(minPad: number, floor = 0.1): number | null {
    const per = this.perLap();
    return per ? Math.max(0, (minPad - floor) / per) : null;
  }
}

const NOT_ADJUSTABLE = /^(n\/a|non-adjustable|fixed|detached|)$/i;

/**
 * Plages de réglage de la voiture chargée dans le jeu (`getPlayerGarageData`),
 * pour que l'IA ne propose jamais un cran hors limites. Valeurs figées au
 * chargement de la voiture (pas live). Réglages non ajustables omis.
 */
export function garageBoundsText(bounds: RestSettingBound[] | null, max = 60): string | null {
  if (!bounds) return null;
  const rows = bounds
    .filter((b) => b.max > b.min && !NOT_ADJUSTABLE.test(b.text.trim()))
    .slice(0, max)
    .map((b) => {
      const name = b.key.replace(/^(VM|WM)_/, "");
      // Dernier cran atteignable : `max` du jeu est un cran de trop quand la plage part de 0
      // (même règle que `restTop` de l'assistant de setup, audit 2026-12-19 I-1).
      const top = b.min === 0 ? b.max - 1 : b.max;
      return `${name}: step ${Math.round(b.value)} in ${Math.round(b.min)}–${Math.round(top)}${b.text ? ` (${b.text})` : ""}`;
    });
  if (!rows.length) return null;
  return [
    "## Setup adjustment ranges (game, car currently loaded — never suggest a step outside these)",
    ...rows,
  ].join("\n");
}
