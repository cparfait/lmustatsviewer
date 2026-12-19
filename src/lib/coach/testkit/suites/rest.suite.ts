/**
 * Suite « pont REST du jeu » : garde-fous (conso, durée de séance), prévision
 * du jeu prioritaire, usure des plaquettes, perte au stand, géométrie des cartes.
 * Les formes de données reprennent les relevés réels du 15/10/2026 (Hypercar,
 * Road Atlanta, essais de 6 h).
 */

import { readFileSync } from "node:fs";
import { section, ok, eq, approx } from "../assert";
import {
  aeroDamage, aeroPhrase,
  brakePads,
  effectivePitLoss,
  enrichLive,
  gameForecast,
  garageBoundsText,
  guardPerLap,
  keepPlannedStop,
  laneLossFrom,
  PadWearTracker,
  pitMenuErrorKey,
  restSessionEnd,
  restStatus,
  restContextLines,
  sessionMultipliers,
  privateSession,
} from "@/lib/lmuRest";
import { fromGameNodes, pickForecast } from "@/lib/engineer/forecast";
import { checkForecast, forecastContext, forecastLogLine, ForecastWatch, type ForecastObs } from "@/lib/engineer/forecastGuard";
import { AlertLatch } from "@/lib/engineer/alertLatch";
import { route } from "@/lib/engineer/router";
import { defaultPhrases, matchIntent } from "@/lib/spotterCommands";
import { coverage, mapComplete, nearestIndex, pathOfRuns, sectorOf, sectorPolylines, splitRuns } from "@/lib/trackMapGeom";
import { isSetupQuestion } from "@/lib/ai/context/records-context";
import type { LiveData, LmuRestLive, RestField, RestPitScreen, RestSessionInfo, RestVehicle, RestWeekendWeather } from "@/lib/api";

const field = <T,>(data: T | null, state: RestField<T>["state"] = "fresh"): RestField<T> => ({
  state,
  age_ms: data ? 500 : null,
  data,
});

const vehicle: RestVehicle = {
  fuel: 91,
  fuel_capacity: 115,
  brake_condition: [0.9999, 0.9999, 0.9999, 0.9999],
  tire_condition: [1, 1, 1, 1],
  suspension_damage: [0, 0, 0, 0],
  vehicle_damage: 0,
};

const pit = (o: Partial<RestPitScreen> = {}): RestPitScreen => ({
  energy_table: [],
  fuel_table: [],
  energy_per_lap: 0.0253,
  fuel_per_lap: null,
  pit_stop_length_s: 0,
  current_fuel: 91,
  max_fuel: 115,
  energy_fraction: 1,
  forecast: [18, 18, 18, 19, 20].map((t, i) => ({ rain_chance: [0, 0, 60, 80, 10][i], temperature: t, sky: 1, humidity: 55 })),
  place_in_class: 1,
  place_overall: 1,
  gap_to_class_leader_s: 0,
  gap_to_class_leader_laps: 0,
  aero_damage: 0,
  brake_wear: [0.038, 0.038, 0.032, 0.032],
  suspension_wear: [0, 0, 0, 0],
  tire_wear: [1, 1, 1, 1],
  pit_menu: [],
  pit_rules: null,
  ...o,
});

// Relevé réel : séance de 6 h, startEventTime 5, endEventTime 600 (piège).
const sessionInfo: RestSessionInfo = {
  session: "PRACTICE1",
  game_phase: 5,
  current_event_time: 11.4,
  start_event_time: 5,
  end_event_time: 600,
  max_time: 21600,
  maximum_laps: 4294967295,
  time_remaining_in_phase: 21594.5,
  race_completion: 0.0003,
  track_name: "Michelin Raceway Road Atlanta",
};

const rest = (o: Partial<LmuRestLive> = {}): LmuRestLive => ({
  reachable: true,
  backoff_s: 0,
  vehicle: field(vehicle),
  pit: field(pit()),
  session: field(sessionInfo),
  weather: field<RestWeekendWeather>(null, "absent"),
  garage_state: "fresh",
  ...o,
});

const live = (o: Partial<LiveData> = {}): LiveData =>
  ({
    connected: true,
    paused: false,
    telemetry: { fuel: 50, fuel_consumption: 0, fuel_laps_remaining: 0, fuel_capacity: 115 },
    player: null,
    session: { track: "Michelin Raceway Road Atlanta", session: 1, session_time: 12, end_et: 0, max_laps: 2147483647, num_vehicles: 54, track_length: 4083, game_phase: 5 },
    standings: [],
    weather: { air_temp: 18, track_temp: 25, wind_speed: 0, wind_dir_deg: 0, rain: 0, path_wetness_avg: 0, path_wetness_max: 0 },
    flags: null,
    extended: null,
    track_layout: null,
    track_points: [],
    track_dists: [],
    rest: rest(),
    ...o,
  }) as unknown as LiveData;

export function run(): void {
  section("lmuRest.guardPerLap");
  eq(guardPerLap(3.1, 3.0), { perLap: 3.1, source: "measured" }, "mesure cohérente : elle prime");
  eq(guardPerLap(6.5, 3.0), { perLap: 3.0, source: "game" }, "mesure aberrante (+117 %) : valeur du jeu");
  eq(guardPerLap(0, 3.0), { perLap: 3.0, source: "game" }, "avant toute mesure : valeur du jeu");
  eq(guardPerLap(2.9, null), { perLap: 2.9, source: "measured" }, "jeu muet : mesure seule");
  eq(guardPerLap(0, null), null, "rien : null");

  section("lmuRest.sessionMultipliers");
  {
    const withSettings = (data: { fuel_mult: number | null; tire_mult: number | null } | null, state: RestField<unknown>["state"] = "fresh") =>
      ({ ...rest(), settings: field(data, state as never) }) as LmuRestLive;
    eq(sessionMultipliers(withSettings({ fuel_mult: 2, tire_mult: 3 })), { fuel: 2, tire: 3 }, "lus frais");
    eq(sessionMultipliers(withSettings({ fuel_mult: 2, tire_mult: null }, "stale")), { fuel: 2, tire: null }, "vieillis : comptent encore (lus toutes les 60 s)");
    eq(sessionMultipliers(withSettings({ fuel_mult: 2, tire_mult: 3 }, "invalid")), null, "réponse illisible : inconnus");
    eq(sessionMultipliers(withSettings({ fuel_mult: null, tire_mult: null })), null, "rien de lisible : null");
    eq(sessionMultipliers(rest()), null, "route absente (ancienne version du pont) : null");
    const lines = restContextLines(live({ rest: withSettings({ fuel_mult: 2, tire_mult: 1 }) }));
    ok(lines.some((l) => l.includes("fuel use x2") && l.includes("tyre wear x1")), "contexte IA : multiplicateurs donnés");
  }

  section("lmuRest.privateSession");
  {
    const priv = (q: boolean | null, p: boolean | null, state: RestField<unknown>["state"] = "fresh") =>
      ({ ...rest(), settings: field({ fuel_mult: 1, tire_mult: 1, private_qual: q, private_prac: p }, state as never) }) as LmuRestLive;
    ok(privateSession(priv(true, false), 5), "qualif privée (relevé du 13/12) : voitures fantômes");
    ok(!privateSession(priv(true, false), 1), "essais publics dans le même week-end : trafic réel");
    ok(privateSession(priv(false, true), 2), "essais privés");
    ok(!privateSession(priv(true, true), 10), "course : jamais privée");
    ok(!privateSession(priv(true, false, "invalid"), 5), "réponse illisible : trafic gardé");
    ok(!privateSession(rest(), 5), "réglage inconnu : trafic gardé");
  }

  section("lmuRest.restSessionEnd (relevé réel)");
  eq(restSessionEnd(rest(), 12), 21605, "fin = startEventTime + maxTime (pas endEventTime)");
  eq(restSessionEnd(rest(), 500), null, "horloges divergentes (autre séance) : ignoré");
  eq(restSessionEnd(rest({ session: field(sessionInfo, "stale") }), 12), null, "périmé : ignoré");
  eq(restSessionEnd(rest({ session: field({ ...sessionInfo, maximum_laps: 20 }) }), 12), null, "course au tour : ignoré");
  {
    // Relevé réel 2026-10-16, course de 10 min : formation puis vert à 105 s.
    const race = { ...sessionInfo, session: "RACE1", max_time: 600, start_event_time: 0, time_remaining_in_phase: -1 };
    eq(restSessionEnd(rest({ session: field({ ...race, game_phase: 3, current_event_time: 78 }) }), 78), 678, "formation : toute la durée reste (pas 0 + maxTime)");
    eq(
      restSessionEnd(rest({ session: field({ ...race, game_phase: 5, current_event_time: 164, start_event_time: 104.9 }) }), 164),
      704.9,
      "après le vert : départ + maxTime",
    );
  }

  section("lmuRest.enrichLive");
  {
    const d = enrichLive(live({ rest: rest({ pit: field(pit({ fuel_per_lap: 3.2 })) }) }));
    eq(d.session!.end_et, 21605, "durée de séance connue sans mEndET");
    eq(d.rest_used, { fuel: "game", sessionEnd: "game", forecast: "trusted" }, "sources signalées");
    approx(d.telemetry!.fuel_consumption, 3.2, 1e-9, "conso du jeu avant mesure");
    approx(d.telemetry!.fuel_laps_remaining, 50 / 3.2, 1e-9, "autonomie recalculée");
    const again = enrichLive(d);
    ok(again === d && again.telemetry!.fuel_consumption === 3.2, "idempotent");
    const quiet = enrichLive(live({ rest: null }));
    eq(quiet.rest_used, { fuel: null, sessionEnd: null, forecast: null }, "pont absent : rien ne change");
    eq(quiet.session!.end_et, 0, "pont absent : end_et intact");
    const shm = enrichLive(live({ session: { ...live().session!, end_et: 3600 } }));
    eq(shm.session!.end_et, 3600, "mémoire partagée prioritaire quand elle sait");
  }

  section("forecast : jeu prioritaire si cohérent");
  {
    const game = gameForecast(rest(), 1);
    ok(!!game && game.length === 5, "5 nœuds de l'écran des stands");
    const wet = [{ Humidity: 50, RainChance: 0, Sky: 0, Temperature: 18 }, { Humidity: 50, RainChance: 0, Sky: 0, Temperature: 18 }];
    eq(pickForecast(fromGameNodes(game!), wet, true, 0, 18)?.source, "game", "jeu cohérent : retenu");
    eq(pickForecast(fromGameNodes(game!), wet, true, 0, 30)?.source, "wet", "jeu incohérent (air 30 °C) : .wet validé");
    eq(pickForecast(fromGameNodes(game!), wet, false, 0, 30), null, "rien de cohérent : silence");
    eq(gameForecast(rest({ pit: field(pit(), "stale") }), 1), null, "prévision périmée : ignorée");
  }

  section("forecastGuard : prévision du jeu en ligne / après le vert");
  {
    const node = (rain: number, temp = 18, sky = 8) => ({ Humidity: 60, RainChance: rain, Sky: sky, Temperature: temp });
    const dryThenRain = [node(0), node(0), node(60), node(80), node(10)];
    const obs = (o: Partial<ForecastObs> = {}): ForecastObs => ({ airTempC: 18, rain: 0, wetness: 0, wetTrend: null, ...o });
    const sess = live().session!;
    eq(forecastContext({ session: { ...sess, game_phase: 3 }, standings: [] }), "offline-pre", "solo avant le vert");
    eq(forecastContext({ session: { ...sess, game_phase: 5 }, standings: [] }), "offline-green", "solo après le vert");
    eq(forecastContext({ session: { ...sess, game_mode: 2 }, standings: [] }), "online", "client en ligne");
    eq(forecastContext({ session: { ...sess, game_mode: 0 }, standings: [{ control: 2 }] as LiveData["standings"] }), "online", "pilote distant : en ligne");
    // Avant le vert hors ligne : rien ne change (le contrôle de température reste dans pickForecast).
    eq(checkForecast(dryThenRain, 0, 3600, obs({ rain: 0.5 }), "offline-pre").verdict, "trusted", "avant le vert : inchangé");
    eq(checkForecast(dryThenRain, 0, 3600, obs(), "offline-green").verdict, "trusted", "solo en vert, cohérente : gardée");
    eq(checkForecast(dryThenRain, 0, 3600, obs({ rain: 0.4 }), "offline-green").reason, "rain-unforecast", "il pleut, elle dit sec : écartée");
    eq(checkForecast([node(90), node(90)], 0, 3600, obs(), "offline-green").reason, "rain-missing", "elle dit pluie forte, piste sèche : écartée");
    eq(checkForecast([node(90), node(90)], 0, 3600, obs({ wetness: 0.3 }), "offline-green").verdict, "trusted", "piste mouillée : pas de contradiction");
    eq(checkForecast(dryThenRain, 0, 3600, obs({ airTempC: 24 }), "online").reason, "temp", "en ligne, air incohérent : écartée");
    eq(checkForecast(dryThenRain, 0, 3600, obs({ airTempC: NaN }), "online").verdict, "rejected", "en ligne, pas de mesure : écartée");
    eq(checkForecast(dryThenRain, 0, 3600, obs(), "online").verdict, "possible", "en ligne, sec et pluie annoncée plus tard : possible");
    eq(checkForecast(dryThenRain, 0.35, 3600, obs({ wetTrend: 0.05 }), "online").verdict, "confirmed", "piste qui s'humidifie avant la pluie annoncée : confirmée");
    eq(checkForecast(dryThenRain, 0, 3600, obs({ wetTrend: 0.05 }), "online").verdict, "possible", "pluie annoncée trop loin : la tendance ne suffit pas");
    eq(checkForecast([node(70), node(70)], 0, 3600, obs({ rain: 0.3, wetness: 0.4 }), "online").verdict, "confirmed", "il pleut et elle le dit : confirmée");

    // Bout en bout : enrichLive écarte la prévision contredite en ligne et la marque « possible » sinon.
    const onlineRest = rest({ pit: field(pit({ forecast: [0, 0, 60, 80, 10].map((r) => ({ rain_chance: r, temperature: 18, sky: 8, humidity: 55 })) })) });
    const base = { ...live().session!, end_et: 3600, game_mode: 2 };
    const ok1 = enrichLive(live({ session: base, rest: onlineRest }));
    eq(ok1.rest_used?.forecast, "possible", "en ligne, cohérente : possible");
    ok(!!gameForecast(ok1.rest, 1), "possible : prévision gardée");
    ok(restContextLines(ok1).some((l) => l.includes("only possible")), "contexte IA : dit « possible »");
    const wetLive = live({ session: { ...base, track: "Other" }, rest: onlineRest });
    wetLive.weather = { ...wetLive.weather!, rain: 0.4, path_wetness_avg: 0.3 };
    const bad = enrichLive(wetLive);
    eq(bad.rest_used?.forecast, "rejected", "il pleut, elle dit sec : écartée");
    eq(gameForecast(bad.rest, 1), null, "écartée : plus de prévision du jeu dans la trame");
    ok((bad.rest?.pit.data?.energy_per_lap ?? 0) > 0, "le reste de l'écran des stands est intact");

    // Journal : une ligne par séance au plus.
    const w = new ForecastWatch();
    w.sample("A|10", 10, 0);
    eq(w.shouldLog(10, "possible"), false, "pas tout de suite");
    eq(w.shouldLog(200, "possible"), true, "après 2 min d'observation");
    eq(w.shouldLog(300, "rejected"), false, "une seule ligne par séance");
    w.sample("A|11", 5, 0);
    eq(w.shouldLog(5, "rejected"), true, "nouvelle séance, contradiction : tout de suite");
    const t = new ForecastWatch();
    [0, 10, 20, 30, 40, 50].forEach((x) => t.sample("B|10", x, 0));
    approx(t.sample("B|10", 60, 0.06)!, 0.06, 1e-9, "tendance d'humidité sur 1 min");
    const line = forecastLogLine("online", checkForecast(dryThenRain, 0, 3600, obs(), "online"), obs(), { track: "Spa", session: 10, frac: 0, gameMode: 2, phase: 5 });
    ok(line.startsWith("forecast-check ctx=online verdict=possible") && line.includes("observed air=18.0C"), "ligne de journal lisible");
  }

  section("lmuRest.brakePads / PadWearTracker");
  {
    eq(brakePads(rest())?.length, 4, "brakeCondition ≈ 1 accepté (plaquettes neuves)");
    eq(brakePads(rest({ vehicle: field<RestVehicle>(null, "absent") })), null, "sans getVehicleCondition : null (wearables.brakes n'est pas une fraction)");
    const tr = new PadWearTracker();
    [1, 0.98, 0.96, 0.94].forEach((x) => tr.push(x));
    approx(tr.perLap()!, 0.02, 1e-9, "usure par tour");
    approx(tr.lapsTo(0.94)!, 42, 1e-6, "tours avant 10 %");
    tr.push(1);
    eq(tr.perLap(), null, "plaquettes changées : repart de zéro");
    // Relevé réel 2026-10-16 : 1,89 après un gros choc.
    eq(aeroDamage(rest({ pit: field(pit({ aero_damage: 1.888 })) })), 1.888, "dégâts aéro : échelle du jeu, pas un pourcentage");
    eq([aeroPhrase(0.2), aeroPhrase(1.68)], ["live.vAeroLight", "live.vAeroHeavy"], "aéro dite sans chiffre");
    eq(aeroDamage(rest({ pit: field(pit({ aero_damage: 0.25 })) })), 0.25, "dégâts aéro normaux");
  }

  section("AlertLatch (dégâts : pas de rafale sur le bas-côté)");
  {
    const l = new AlertLatch(5_000, 60_000);
    eq(l.update(true, 0), true, "1re annonce");
    eq(l.update(true, 1_000), false, "toujours actif : silence");
    eq(l.update(false, 2_000), false, "trame saine isolée");
    eq(l.update(true, 2_100), false, "clignotement : pas de réannonce");
    eq(l.update(null, 3_000), false, "donnée inconnue : rien");
    eq(l.update(true, 3_100), false, "inconnu ne réarme pas");
    l.update(false, 10_000);
    l.update(false, 16_000);
    eq(l.update(true, 30_000), false, "réarmé mais < 60 s depuis la dernière annonce");
    l.update(false, 61_000);
    l.update(false, 67_000);
    eq(l.update(true, 70_000), true, "vrai retour à la normale puis nouveau dégât");
    l.rearm();
    eq(l.update(true, 71_000), false, "réarmement de séance : l'écart minimal tient");
  }

  section("trackMapGeom.pathOfRuns (voie des stands en deux tronçons)");
  {
    const id = (p: [number, number]): [number, number] => p;
    const d = pathOfRuns([[0, 0], [20, 0], [40, 0], [580, 0], [600, 0]], id);
    eq((d.match(/M/g) ?? []).length, 2, "saut de 540 m : deux tronçons, pas de corde");
    eq(pathOfRuns([[0, 0], [20, 0]], id), "M0.0,0.0 L20.0,0.0", "tronçon continu");
  }

  section("router : question « plaquettes ? » (5 langues)");
  for (const [q, lang] of [
    ["plaquettes ?", "fr"],
    ["usure des plaquettes", "fr"],
    ["brake pads?", "en"],
    ["pastillas", "es"],
    ["Bremsbeläge", "de"],
    ["pastiglie", "it"],
    ["pastilhas", "pt"],
  ] as const) {
    eq(route(q, lang).intent, "brakeWear", `« ${q} » (${lang})`);
  }
  ok(route("température des freins", "fr").intent !== "brakeWear", "température des freins ≠ usure");
  // Push-to-talk (grammaire fermée) : chaque phrase « plaquettes » doit aussi
  // être comprise par le routeur, et ne pas capter la température des freins.
  for (const lang of ["fr", "en", "es", "de", "it", "pt"]) {
    for (const ph of defaultPhrases(lang, "brakeWear")) {
      eq(route(ph, lang).intent, "brakeWear", `grammaire « ${ph} » (${lang}) → routeur`);
      eq(matchIntent(ph, lang), "brakeWear", `grammaire « ${ph} » (${lang}) → commande`);
    }
  }
  ok(matchIntent("température des freins", "fr") !== "brakeWear", "push-to-talk : température des freins ≠ usure");

  section("lmuRest.perte au stand");
  {
    eq(laneLossFrom(55, 30), 25, "temps de voie = perte − arrêt");
    eq(laneLossFrom(55, null), null, "durée d'arrêt inconnue");
    let st: number | null = null;
    for (const v of [null, 31.5, 31.5, 20, 8, 0, null]) st = keepPlannedStop(st, v);
    eq(st, 31.5, "décompte pendant le service : on garde la durée prévue en entrant");
    const d = live({ rest: rest({ pit: field(pit({ pit_stop_length_s: 41 })) }) });
    eq(effectivePitLoss(d, 50, 25), 66, "voie mesurée + arrêt prévu par le menu");
    eq(effectivePitLoss(d, 50, null), 50, "voie inconnue : perte enregistrée");
    eq(effectivePitLoss(live({ rest: null }), 50, 25), 50, "jeu muet : perte enregistrée");
  }

  section("lmuRest.pitMenuErrorKey");
  eq(pitMenuErrorKey("Unsupported: pit_menu:off_track"), "strategy.pitNone", "hors piste : message existant");
  eq(pitMenuErrorKey("Unsupported: pit_menu:refused"), "strategy.pitErrRefused", "code reconnu");
  eq(pitMenuErrorKey("Internal error: pit menu: join"), "strategy.pitErrOther", "erreur sans code");
  eq(pitMenuErrorKey("Unsupported: pit_menu:inconnu"), "strategy.pitErrOther", "code inconnu");
  {
    // Chaque code du Rust a son texte, dans les 5 langues : un code oublié
    // réafficherait un message générique sans que rien ne le signale.
    const rust = readFileSync("src-tauri/src/commands/lmu_rest_write.rs", "utf8");
    const codes = [...rust.matchAll(/code\("(\w+)"\)/g)].map((m) => m[1]);
    ok(codes.length >= 6, "codes du Rust trouvés");
    for (const c of codes) {
      const key = pitMenuErrorKey(`Unsupported: pit_menu:${c}`);
      ok(key !== "strategy.pitErrOther", `code ${c} traduit`);
      for (const lang of ["fr", "en", "es", "de", "it", "pt"]) {
        const src = readFileSync(`src/i18n/${lang}.ts`, "utf8");
        ok(src.includes(`${key.split(".")[1]}: "`), `${key} en ${lang}`);
      }
    }
  }

  section("lmuRest.restStatus / garageBoundsText");
  eq(restStatus(live()), "ok", "pont frais");
  eq(restStatus(live({ rest: rest({ reachable: false }) })), "silent", "jeu muet");
  eq(restStatus(live({ rest: null })), "off", "pas de flux");
  {
    const txt = garageBoundsText([
      { key: "VM_BRAKE_BALANCE", value: 14, min: 0, max: 45, text: "53.7:46.3" },
      { key: "VM_ANTILOCK_BRAKES", value: 0, min: 0, max: 1, text: "N/A" },
    ]);
    // Audit 2026-12-19 (I-1) : 46 crans de 0 à 45 → dernier cran 44 (`restTop`), plus 45.
    ok(!!txt && txt.includes("BRAKE_BALANCE: step 14 in 0–44 (53.7:46.3)"), "plage lisible, dernier cran atteignable");
    ok(!!txt && !txt.includes("ANTILOCK"), "réglage non ajustable omis");
  }
  ok(isSetupQuestion("je règle quoi sur l'aileron ?"), "question de réglage (FR)");
  ok(isSetupQuestion("more TC?"), "TC seul");
  ok(!isSetupQuestion("c'est absolument génial"), "« absolument » n'est pas ABS");

  section("trackMapGeom");
  {
    const full = Array.from({ length: 200 }, (_, i) => i * 20 + 10);
    eq(splitRuns(full, 4000).closed, true, "tour complet : fermé");
    const holed = full.filter((d) => d < 1000 || d > 1600);
    const r = splitRuns(holed, 4000);
    eq(r.closed, false, "trou : pas de corde");
    eq(r.runs.length, 1, "le tronçon qui passe la ligne est d'un seul tenant");
    ok(r.runs[0][1] > holed.length, "indices au-delà de n = retour au début");
    approx(coverage(holed, 4000), 0.85, 0.01, "couverture");
    eq(mapComplete(full, 4000), true, "complet");
    eq(mapComplete(holed, 4000), false, "incomplet : on ne fige pas");
    eq(sectorOf(500, [1300, 2700]), 0, "S1");
    eq(sectorOf(2000, [1300, 2700]), 1, "S2");
    eq(sectorOf(3000, [1300, 2700]), 2, "S3");
    eq(nearestIndex(full, 1305), 65, "point le plus proche d'une borne");
    const pts = full.map((d) => [d, 0] as [number, number]);
    const sp = sectorPolylines(pts, full, [1300, 2700]);
    ok(!!sp && sp[0].length > 60 && sp[2].length > 60, "trois secteurs");
    eq(sectorPolylines(pts, full, [1300]), null, "une seule borne : pas de coloration");
  }
}
