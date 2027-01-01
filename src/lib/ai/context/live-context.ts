/**
 * Contexte de données pour le Coach IA en **live** (snapshot shared memory).
 *
 * On s'appuie sur les champs déjà calculés par le backend Rust (notamment
 * `fuel_consumption` et `fuel_laps_remaining`) + le bilan stratégie déterministe
 * partagé (`lib/strategy.ts` — mêmes chiffres que la page Live). Pas
 * d'invention : étiquettes EN compactes, sections omises si données absentes.
 */

import { energyLaps, energyPerLap } from "@/lib/engineer/liveRange";
import { useAppStore } from "@/stores/app";
import { formatTime } from "../../utils";
import { lapsBehindLeader } from "@/lib/strategy";
import { computeStrategy, fuelRangeLaps, strategyToText } from "../../strategy";
import { buildTyreInsights } from "../insights";
import { playerClassPosition, gapBetween } from "../../livePosition";
import type { LiveData, LiveStanding } from "../../api";
import { restContextLines } from "../../lmuRest";
import { engineer } from "../../engineer/state";
import { fmtLimitPoints, trackLimitPoints } from "../../engineer/penalties";
import { coachConditionsNow } from "../../coach/service";
import { cachedStepLabels, stepLabel, type StepId } from "../../stepLabels";
import { pitSpeedView } from "@/lib/overlayExtras";

function sessionTypeLabel(s: number): string {
  if (s === 0) return "Test";
  if (s >= 1 && s <= 4) return "Practice";
  if (s >= 5 && s <= 8) return "Qualifying";
  if (s === 9) return "Warmup";
  if (s >= 10) return "Race";
  return "Session";
}

function n(v: number | null | undefined, digits = 0, unit = ""): string {
  if (v == null || !isFinite(v)) return "N/A";
  return `${v.toFixed(digits)}${unit}`;
}

/**
 * Temps de secteur : le backend écrit 0 quand le jeu ne le fournit pas (tour en
 * cours, tour invalidé, retour au garage…). Un « 0.000 » brut était lu par le
 * modèle comme un vrai chrono (« S3 0.000 → secteur perdu ») : on écrit N/A.
 */
function sec(v: number | null | undefined): string {
  return v != null && isFinite(v) && v > 0 ? v.toFixed(3) : "N/A";
}

/**
 * Température pneu plausible. À l'arrêt au garage, LMU renvoie 0 K, converti en
 * −273 °C côté Rust : ce n'est pas une mesure, on ne la transmet pas.
 */
function tyreTempValid(c: number): boolean {
  return isFinite(c) && c > -50 && c < 250;
}

/**
 * Dernier tour contre le meilleur. `lap_delta` du jeu est l'écart du tour EN COURS : il ne
 * peut pas servir ici (audit du 28/12, A-8).
 */
function lastVsBest(last: number, best: number): string {
  if (!(last > 0) || !(best > 0)) return "";
  const d = last - best;
  return Math.abs(d) < 0.0005 ? " (equal to your best)" : ` (${d > 0 ? "+" : ""}${d.toFixed(3)}s vs best)`;
}

/**
 * Autonomie en énergie et en essence, et la ressource qui limite (A-13) : les consignes
 * supposaient que c'était toujours l'énergie virtuelle.
 */
function stintRangeLine(data: LiveData): string {
  const energy = energyLaps(data);
  const strat = computeStrategy(data.session, data.player, data.telemetry, lapsBehindLeader(data), data.standings);
  const measured = data.telemetry?.fuel_laps_remaining ?? 0;
  const fuel = measured > 0 ? measured : strat ? fuelRangeLaps(strat) : null;
  const laps = (v: number | null, what: string) => (v != null && v > 0 ? `~${v.toFixed(1)} laps on ${what}` : `${what} range not measured yet`);
  const limit =
    energy == null || fuel == null || !(fuel > 0)
      ? "not known yet, do not name one"
      : energy < fuel ? "VIRTUAL ENERGY" : "FUEL";
  return `Stint range: ${laps(energy, "virtual energy")}, ${laps(fuel, "fuel")} — limiting resource: ${limit}`;
}

export function buildLiveContext(data: LiveData): string {
  if (!data.connected) return "Live: not connected to the game (no session running).";

  const lines: string[] = [];
  const s = data.session;
  const p = data.player;
  const tel = data.telemetry;
  const w = data.weather;
  const me = data.standings.find((x) => x.is_player) ?? null;

  lines.push("## Live session" + (data.paused ? " (PAUSED)" : ""));
  if (s) {
    lines.push(`Track: ${s.track} — ${sessionTypeLabel(s.session)}`);
    // ≥ 1000 : sentinelle du jeu « pas de limite de tours » (audit 2026-12-22, C-10).
    if (s.max_laps > 0 && s.max_laps < 1000) lines.push(`Laps: ${s.max_laps} planned`);
    if (s.end_et > 0) lines.push(`Timed ${s.session >= 10 ? "race" : "session"}, ends at ${formatTime(s.end_et)} (elapsed ${formatTime(s.session_time)})`);
    lines.push(`Cars on track: ${s.num_vehicles}`);
  }

  if (p) {
    lines.push("");
    lines.push("## You");
    if (me?.vehicle_name || me?.vehicle_class) lines.push(`Car: ${me.vehicle_name || "?"}${me.vehicle_class ? ` (${me.vehicle_class})` : ""}`);
    // Multiclasse : la position qui compte est celle de la classe (la générale
    // mélange des voitures qui ne se battent pas entre elles).
    const cp = playerClassPosition(data.standings);
    const pos = cp?.multiclass
      ? `Class position: P${cp.classPos}/${cp.classCount} in ${me?.vehicle_class || "your class"} (overall P${cp.overall}/${cp.total} — multi-class session, other classes are not direct rivals)`
      : `Position: P${p.position}${s ? `/${s.num_vehicles}` : ""}`;
    lines.push(`${pos} · ${p.total_laps} laps completed${me?.in_pits ? "" : ` (now on lap ${p.total_laps + 1})`} · Pit stops: ${p.num_pitstops} · Penalties: ${p.num_penalties}`);
    lines.push(`Last lap: ${formatTime(p.last_lap_time)}${lastVsBest(p.last_lap_time, p.best_lap_time)} · Best: ${formatTime(p.best_lap_time)}`);
    if (p.last_sectors) {
      const ls = p.last_sectors;
      lines.push(
        `Last lap sectors: S1 ${sec(ls[0])} · S2 ${sec(ls[1])} · S3 ${sec(ls[2])}` +
          (ls.some((x) => !(x > 0))
            ? " (N/A = not reported by the game for that lap — lap incomplete/invalid or car returned to the garage; this is NOT a time loss)"
            : ""),
      );
    }
    if (p.best_sectors && p.best_sectors.some((x) => x > 0)) {
      const bs = p.best_sectors;
      lines.push(`Best individual sectors seen live this session: S1 ${sec(bs[0])} · S2 ${sec(bs[1])} · S3 ${sec(bs[2])}`);
    }
    if (me?.in_pits) {
      lines.push(
        "Status: IN THE PITS / GARAGE — the car is not on a flying lap; live fuel and tyre readings describe the stationary car, not a running stint.",
      );
    }
    // Voie des stands : vitesse face à la limite et distance au stand (même calcul que
    // l'overlay « Direction de course » et le décompte de l'ingénieur ; emplacement du jeu seul).
    const lane = pitSpeedView(data);
    if (lane) {
      lines.push(
        `Pit lane: speed ${lane.speedKmh} km/h, limit ${lane.limitKmh} km/h${lane.over ? " (SPEEDING)" : ""}` +
          (lane.boxM != null ? ` · own pit box ${lane.boxM} m ahead` : ""),
      );
    } else if ((data.extended?.pit_speed_limit ?? 0) > 0) {
      // En piste aussi : « c'est quoi la limite dans les stands ? » restait sans réponse (D-138).
      lines.push(`Pit lane speed limit at this track: ${Math.round((data.extended?.pit_speed_limit ?? 0) * 3.6)} km/h`);
    }
    if (me && cp?.multiclass) {
      const gap = (other: LiveStanding | null, label: string): string => {
        if (!other) return `${label}: — (you lead the class)`;
        const g = gapBetween(other, me, data.standings, data.session?.track_length ?? 0);
        if (g != null) return `${label}: ${n(g, 3, "s")}`;
        const laps = me.laps_behind_leader - other.laps_behind_leader;
        return `${label}: ${laps > 0 ? `+${laps} lap(s)` : "N/A"}`;
      };
      lines.push(`${gap(cp.classLeader, "Gap to class leader")} · ${gap(cp.classAhead, "Gap to class car ahead")}`);
      lines.push(`Overall: gap to overall leader ${n(me.time_behind_leader, 3, "s")} · gap to car ahead on road (any class) ${n(me.time_behind_next, 3, "s")}`);
    } else if (me) {
      lines.push(`Gap to leader: ${n(me.time_behind_leader, 3, "s")} · Gap to car ahead: ${n(me.time_behind_next, 3, "s")}`);
    }
  }

  if (tel) {
    lines.push("");
    lines.push("## Car");
    lines.push(`Speed ${n(tel.speed_kmh)} km/h · gear ${tel.gear} · ${n(tel.rpm)} rpm · water ${n(tel.water_temp)}°C · oil ${n(tel.oil_temp)}°C`);
    if (tel.front_compound || tel.rear_compound) {
      lines.push(`Tyre compound: front ${tel.front_compound || "?"} / rear ${tel.rear_compound || "?"}`);
    }
    if (tel.wheels) {
      const labels = ["FL", "FR", "RL", "RR"];
      // `wear` est déjà en % de gomme restante (conversion faite côté Rust).
      const wear = tel.wheels.map((wh, i) => `${labels[i]} ${n(wh.wear)}%`).join(" ");
      const temp = tel.wheels.every((wh) => tyreTempValid(wh.temp))
        ? tel.wheels.map((wh, i) => `${labels[i]} ${n(wh.temp)}°C`).join(" ")
        : "N/A (not reported — car stationary / in the garage)";
      const pres = tel.wheels.map((wh, i) => `${labels[i]} ${n(wh.pressure / 100, 2)}bar`).join(" ");
      lines.push(`Tyre rubber remaining: ${wear}`);
      lines.push(`Tyre temp (carcass): ${temp}`);
      lines.push(`Tyre pressure: ${pres}`);
    }
    if (tel.damage_total > 0) lines.push(`Damage: ${n(tel.damage_total)}%`);

    // ── Carburant + bilan stratégie (déterministe, calculé en code) ──
    lines.push("");
    lines.push("## Fuel & strategy");
    // Litres écrits avec une espace : « 45.2L » serait pris pour un écart en tours et laissé en litres (U-4).
    lines.push(`Fuel: ${n(tel.fuel, 1, " L")} / ${n(tel.fuel_capacity, 1, " L")}`);
    const strat = computeStrategy(s, p, tel, lapsBehindLeader(data), data.standings);
    if (strat) {
      lines.push("--- STRATEGY COMPUTER (trust these numbers, do not re-derive them) ---");
      // Même verdict que la radio : réserve du pilote et énergie virtuelle (D-99).
      lines.push(
        strategyToText(strat, {
          reserveLaps: useAppStore.getState().fuelReserveLaps,
          energyLaps: energyLaps(data),
          energyPerLap: energyPerLap(data),
        }),
      );
    } else {
      lines.push("Consumption not measured yet (needs 2 flying lap crossings).");
    }

    // Verdicts pneus/freins déterministes (déséquilibres calculés en code).
    const tyreInsights = buildTyreInsights(data, engineer.tyreTemps.value());
    if (tyreInsights) {
      lines.push("");
      lines.push(tyreInsights);
    }
  }

  // Maps électroniques embarquées (ABS/TC/map moteur) — désormais issues de la
  // mémoire native LMU (`LMU_Data`), donc les **vraies** valeurs réglées au volant
  // (et non plus les aides de difficulté rF2 qui sortaient toujours à 0). Affiché
  // seulement si renseigné (>0), pour ne rien affirmer si la source est absente.
  if (data.extended && (data.extended.abs > 0 || data.extended.tc > 0)) {
    const e = data.extended;
    lines.push("");
    lines.push("## In-car electronics maps");
    lines.push(
      `ABS ${e.abs}/${e.abs_max} · Traction Control (TC) ${e.tc}/${e.tc_max}` +
        ` · TC power cut ${e.tc_cut}/${e.tc_cut_max}` +
        ` · TC slip angle ${e.tc_slip}/${e.tc_slip_max}` +
        (e.motor_map > 0 ? ` · Engine map ${e.motor_map}${(e.motor_map_max ?? 0) > 0 ? `/${e.motor_map_max}` : ""}` : ""),
    );
  }
  // Crans réglés au volant (mémoire du jeu) : seulement si la voiture les règle.
  if (data.extended) {
    const e = data.extended;
    const steps: string[] = [];
    // Libellé du jeu appris au garage (« P3 », « 1.5 %F ») à côté du cran, s'il est connu.
    const car = e.vehicle_model || data.standings.find((s) => s.is_player)?.vehicle_name || "";
    const lbl = (step: StepId, v?: number, max?: number) => {
      const l = stepLabel(cachedStepLabels(), car, step, v, max);
      return `${v}/${max}${l ? ` (${l})` : ""}`;
    };
    if ((e.migration_max ?? 0) > 0) steps.push(`Brake migration ${lbl("migration", e.migration, e.migration_max)}`);
    if ((e.front_arb_max ?? 0) > 0) steps.push(`Front anti-roll bar ${lbl("front_arb", e.front_arb, e.front_arb_max)}`);
    if ((e.rear_arb_max ?? 0) > 0) steps.push(`Rear anti-roll bar ${lbl("rear_arb", e.rear_arb, e.rear_arb_max)}`);
    if (steps.length) {
      lines.push("");
      lines.push("## In-car adjustments (set from the wheel)");
      lines.push(steps.join(" · "));
    }
    if (e.vehicle_model || e.vehicle_class) {
      lines.push("");
      lines.push("## Car (from the game)");
      lines.push([e.vehicle_model, e.vehicle_class ? `class ${e.vehicle_class}` : ""].filter(Boolean).join(" · "));
    }
  }

  // Énergie virtuelle & hybride (voitures WEC) — la métrique de relais qui compte
  // vraiment (carburant + hybride combinés). Section omise si non-hybride (=0).
  if (data.extended && data.extended.virtual_energy > 0) {
    const e = data.extended;
    const BOOST = ["unavailable", "inactive", "deploying", "regenerating"];
    lines.push("");
    lines.push("## Hybrid / virtual energy");
    lines.push(
      `Virtual energy: ${(e.virtual_energy * 100).toFixed(1)}% remaining` +
        ` · Battery SoC: ${n(e.state_of_charge, 0, "%")}` +
        ` · Regen: ${n(e.regen, 0, " kW")}` +
        ` · Hybrid: ${BOOST[e.boost_state] ?? "?"}`,
    );
    lines.push(stintRangeLine(data));
  }

  // Limites de piste (si la session les sanctionne) — le coach peut alerter.
  if (data.extended && data.extended.track_limits_per_penalty > 0) {
    const e = data.extended;
    const pts = (v: number) => fmtLimitPoints(trackLimitPoints(v, e.track_limits_per_point));
    lines.push("");
    lines.push("## Track limits");
    lines.push(
      `${pts(e.track_limits)}/${pts(e.track_limits_per_penalty)} points before a penalty` +
        (e.track_limits / e.track_limits_per_penalty >= 0.6
          ? " — WARNING, close to a penalty, advise caution"
          : ""),
    );
  }

  // Pénalités en attente lues sur le flux « interface » du jeu (réglage).
  const meId = data.standings.find((s) => s.is_player)?.id;
  const pend = meId != null ? data.rest?.ui_penalties?.find((p) => p.slot_id === meId) : undefined;
  if (pend && (pend.drive_through > 0 || pend.stop_go > 0 || pend.time > 0)) {
    lines.push("");
    lines.push("## Pending penalties");
    const parts: string[] = [];
    if (pend.drive_through > 0) parts.push(`drive-through ×${pend.drive_through}`);
    if (pend.stop_go > 0) parts.push(`stop and go ×${pend.stop_go}`);
    if (pend.time > 0) parts.push(`time penalty (${pend.time})`);
    lines.push(parts.join(" · "));
  }

  // Conditions de la référence du coach vs maintenant (palier ≥ 2 seulement).
  const cond = coachConditionsNow();
  if (cond && cond.maxTier >= 2) {
    lines.push("");
    lines.push("## Conditions vs coach reference");
    lines.push(
      `Verdict: ${cond.verdict} (now vs reference) · ` +
        cond.rows
          .map((r) => `${r.field}${r.sign ? (r.sign > 0 ? " +" : " -") + Math.round(r.amount) : ""} (${r.effect}, tier ${r.tier})`)
          .join(" · "),
    );
  }

  if (w) {
    lines.push("");
    lines.push("## Weather");
    lines.push(`Air ${n(w.air_temp)}°C · track ${n(w.track_temp)}°C · rain ${n(w.rain * 100)}% · wind ${n(w.wind_speed, 0, " km/h")}`);
    // Piste : la pluie qui tombe ne dit pas si la trajectoire est mouillée (C-11).
    const trend = engineer.wetness.slopePerMin();
    const wet = w.path_wetness_avg;
    lines.push(
      `Racing line wetness ${n(wet * 100)}% (wettest point ${n(w.path_wetness_max * 100)}%)` +
        (trend == null || (wet < 0.01 && Math.abs(trend) < 0.005)
          ? ""
          : Math.abs(trend) < 0.005
            ? ", steady"
            : trend > 0
              ? `, getting wetter (+${(trend * 100).toFixed(1)} points per minute)`
              : `, drying (${(trend * 100).toFixed(1)} points per minute)`) +
        ".",
    );
  }

  // Données lues dans le jeu (pont REST) : seulement si fraîches.
  const rest = restContextLines(data);
  if (rest.length) {
    lines.push("");
    lines.push("## Game data (official, from the game itself)");
    lines.push(...rest);
  }

  // Arrêts observés des voitures de la classe (registre de l'ingénieur).
  const stints = engineer.stints.contextLines(data);
  if (stints.length) {
    lines.push("");
    lines.push("## Rival pit stops in my class (observed live, estimates)");
    lines.push(...stints);
  }

  // Pneus mesurés : usure par roue et par tour, chauffe après un arrêt.
  const per = engineer.tyreWear.perLap();
  const myCls = data.standings.find((s) => s.is_player)?.vehicle_class;
  const warm = myCls ? engineer.warmupFor(data.session?.track ?? "", myCls) : null;
  const ORIGIN = {
    practice: "driver's own practice, not measured in this session",
    community: "estimate from other drivers of the app, NOT measured by this driver",
  };
  if (per.some((x) => x != null) || warm != null) {
    lines.push("");
    const src = engineer.tyreWear.expectedSource();
    const known = engineer.tyreWear.measuredPerLap().some((x) => x != null);
    lines.push(`## Tyre strategy (${known ? "measured" : src ? ORIGIN[src] : "default estimate, not measured"})`);
    if (per.some((x) => x != null))
      lines.push(`Wear per lap (% of rubber, FL/FR/RL/RR): ${per.map((x) => (x == null ? "?" : x.toFixed(2))).join(" / ")}`);
    if (warm != null) lines.push(`Cold-tyre warm-up cost after a stop (this class, ${warm.community ? ORIGIN.community : "measured"}): ~${warm.s.toFixed(1)} s`);
  }
  // Conso pas encore mesurée : valeur attendue, avec son origine.
  const x = engineer.expected;
  if (x.fuel && !((data.telemetry?.fuel_consumption ?? 0) > 0))
    lines.push(`Expected fuel use: ~${x.fuel.perLap.toFixed(2)} L/lap (${ORIGIN[x.fuel.source]})`);
  if (x.energy && (data.extended?.virtual_energy ?? 0) > 0 && energyPerLap(data) == null)
    lines.push(`Expected virtual energy use: ~${(x.energy.perLap * 100).toFixed(1)} %/lap (${ORIGIN[x.energy.source]})`);

  return lines.join("\n");
}
