/**
 * Suite « contexte post-course » : unités (carburant en % du réservoir, longueur de
 * piste en km, pas de limite de tours), régularité sur les tours propres, limites de
 * piste / contacts, télémétrie retrouvée pour la session, référence communautaire.
 */

import { section, eq, ok } from "../assert";
import { buildPostRaceContext, buildPlayerEventsText } from "@/lib/ai/context/postrace-context";
import { parseTelemetryFilename, pickSessionTelemetry, sessionLetter } from "@/lib/ai/context/session-telemetry";
import { summarizeCommunityReference } from "@/lib/ai/context/community-context";
import { buildCommunityRaceText, ownRaceFigures, summarizeCommunityRace } from "@/lib/ai/context/community-race";
import { systemPrompt } from "@/lib/ai/prompts/system";
import {
  ollamaProvider,
  OLLAMA_NUM_CTX,
  OLLAMA_NUM_CTX_THINK,
  OLLAMA_THINK_HEADROOM,
  setOllamaThink,
} from "@/lib/ai/providers/ollama";
import type { SessionDetail, TelemetryFileInfo } from "@/lib/api";
import { locateInLap, describeLocation, nearestCorner } from "@/lib/trackLimitsLocate";
import { trackLimitLap } from "@/lib/eventLocator";
import { incidentObjectKey, isContactOf, isPenaltyOf, parseIncident, parsePenalty, penaltyReasonKey, penaltyTypeKey } from "@/lib/streamEvents";
import { consistencyPct } from "@/lib/regularity";
import { listenerBag } from "@/lib/listenerBag";
import { driverNamesOf, markDriverNames } from "@/lib/ai/driverNames";

const lap = (n: number, t: number | null, o: { valid?: boolean; used?: number; fuel?: number } = {}) => ({
  driver_name: "Cris Tof",
  lap_num: n,
  position: 1,
  lap_time: t,
  s1: t ? 39.4 : null,
  s2: t ? 66.2 : null,
  s3: t ? t - 105.6 : null,
  top_speed: 257,
  fuel: o.fuel ?? 0.7,
  fuel_used: o.used ?? 0.026,
  twfl: 0.93,
  twfr: 0.93,
  twrl: 0.96,
  twrr: 0.96,
  fcompound: "0,Medium",
  rcompound: "0,Medium",
  is_pit: false,
  is_valid: o.valid ?? true,
});

function detail(laps: ReturnType<typeof lap>[]): SessionDetail {
  return {
    session: {
      id: 1,
      event_id: 1,
      session_type: "Race",
      timestamp: 1784000000,
      track: "Circuit de Spa-Francorchamps",
      track_course: "Circuit de Spa-Francorchamps",
      track_event: "",
      setting: "",
      game_version: "1.42",
      participants: 38,
      session_laps: 2147483647,
      session_minutes: 10,
      track_length: 6981.6,
      race_time: 600,
      mech_fail_rate: 0,
      damage_mult: 100,
      fuel_mult: 1,
      tire_mult: 1,
      vehicles_allowed: "",
      filename: "",
      server_name: "",
    },
    siblings: [],
    results: [
      {
        is_player: true,
        driver_name: "Cris Tof",
        car_class: "GT3",
        unique_car_name: "BMW M4 LMGT3",
        car_type: "BMW M4 LMGT3",
        position: 26,
        class_position: 1,
        grid_pos: 30,
        class_grid_pos: 11,
        laps_count: 5,
        laps_led: 0,
        finish_status: "Finished Normally",
        pitstops: 0,
        best_lap: 146.707,
        best_lap_s1: 39.39,
        best_lap_s2: 66.237,
        best_lap_s3: 41.08,
        abs_best_s1: 39.39,
        abs_best_s2: 66.237,
        abs_best_s3: 41.08,
        optimal_lap: 146.707,
        vmax: 257.6,
        progression: 10,
        total_laps_valid: 2,
        start_fuel: 73.3,
        finish_fuel: 60.4,
        median_lap: 155.239,
        std_dev: 8.532,
        avg_best_5: 155.239,
      },
    ],
    laps,
    stream: [
      { event_type: "TrackLimits", et: 312.4, text: "2|0|1|Cris Tof|Invalid Lap Off Track" },
      { event_type: "TrackLimits", et: 320.1, text: "2|0|1|Someone|Invalid Lap Off Track" },
      { event_type: "Incident", et: 63.6, text: "Cris Tof(0) reported contact (174.97) with Immovable" },
      { event_type: "Incident", et: 70.2, text: "Other Guy(3) reported contact (40.10) with vehicle Cris Tof(0)" },
    ],
  } as unknown as SessionDetail;
}

const tFile = (filename: string, o: Partial<TelemetryFileInfo> = {}): TelemetryFileInfo => ({
  path: `C:/T/${filename}`,
  filename,
  track: "Sebring International Raceway",
  track_layout: "",
  car_name: "",
  car_model: "BMW M4 LMGT3",
  car_class: "GT3",
  session_type: "",
  driver: "",
  weather: "",
  recording_time: "",
  size_bytes: 1000,
  mtime: 0,
  best_lap: null,
  duration_s: null,
  lap_times: [],
  best_game_lap: null,
  ...o,
});

export async function run(): Promise<void> {
  section("post-course — unités et régularité");
  const few = buildPostRaceContext(detail([lap(1, 163.771), lap(2, null, { valid: false }), lap(4, 146.707)])).text;
  ok(few.includes("Track length: 6.982 km"), "longueur en km (mètres / 1000)");
  ok(few.includes("10 min (no lap limit)"), "INT_MAX tours = pas de limite");
  ok(few.includes("start 73.3% → finish 60.4%"), "carburant en % du réservoir");
  ok(!/\d\.\dL\b/.test(few), "plus aucun « L » de litres");
  ok(few.includes("fuel 70.0% (used 2.6%)"), "niveau et conso par tour en %");
  ok(few.includes("≈ 38 laps per full tank"), "autonomie estimée");
  ok(few.includes("too few for consistency stats"), "2 tours valides : pas de régularité");
  ok(few.includes("Tyre compound(s) used: Medium"), "gomme lue");
  ok(few.includes("no recording found for this session"), "télémétrie absente signalée");
  const many = buildPostRaceContext(
    detail([lap(1, 163.7), lap(2, 147.1), lap(3, 147.3), lap(4, 146.7), lap(5, 147.0)]),
  ).text;
  ok(many.includes("Clean-lap pace (4 valid laps"), "tour de départ (> 107 %) écarté");

  section("post-course — limites de piste et contacts");
  const ev = buildPlayerEventsText(detail([]).stream, "Cris Tof");
  ok(ev.includes("Track-limit events: 1"), "seules les limites du joueur");
  ok(ev.includes("L3 at 5:12.4: Invalid Lap Off Track · points 1"), "champ Lap = tours bouclés → tour 3");
  ok(ev.includes("Contacts: 2 (1 with walls/barriers, 1 with cars"), "contacts mur / voiture");
  ok(ev.includes("with Other Guy"), "contact subi : l'autre pilote est nommé");
  eq(buildPlayerEventsText([], "Cris Tof"), "", "rien → section absente");

  section("post-course — limite de piste située dans le tour");
  eq(trackLimitLap("0"), 1, "0 tour bouclé → 1er tour");
  eq(trackLimitLap("x"), null, "champ illisible → rien");
  // Course réelle (Spa GT3, 21/07/2026) : débuts de tour lus dans le fichier.
  const spa = [
    { lap_num: 1, et: 70.48, lap_time: 163.771, s1: 52.126, s2: 70.002 },
    { lap_num: 2, et: 234.2532, lap_time: null, s1: 40.3256, s2: null },
    { lap_num: 3, et: 381.2225, lap_time: null, s1: null, s2: null },
    { lap_num: 4, et: 530.3024, lap_time: 146.707, s1: 39.3898, s2: 66.2374 },
    { lap_num: 5, et: 677.0093, lap_time: null, s1: 39.7083, s2: null },
  ];
  const ref = {
    length: 7000,
    s1: 2000,
    s2: 4500,
    corners: [
      { dist: 400, label: "T1 La Source" },
      { dist: 1400, label: "T4 Raidillon" },
      { dist: 3000, label: "T10 Pouhon" },
      { dist: 6800, label: "T19 Bus Stop" },
    ],
    bestSectors: [39.3898, 66.2374, 41.0797] as [number, number, number],
  };
  const l3 = locateInLap(409.4, spa, ref, 754.69, 3);
  eq(l3?.lap, 3, "heure 409,4 s → tour 3 (débuté à 381,2 s)");
  eq(l3?.sector, 1, "28 s dans un tour sans secteurs → S1 (secteurs du meilleur tour à l'échelle)");
  eq(l3?.corner, "T4 Raidillon", "≈ 1,4 km → Raidillon");
  ok(describeLocation(l3).startsWith("near T4 Raidillon (S1"), "texte pour le coach");
  const l4 = locateInLap(530.3 + 39.39 + 30, spa, ref, 754.69, null);
  eq(l4?.sector, 2, "30 s dans S2 du tour 4");
  eq(l4?.method, "sectors", "bornes de secteurs du tracé");
  const prof = {
    time: Array.from({ length: 30 }, (_, i) => (i * 146.7) / 29),
    dist: Array.from({ length: 30 }, (_, i) => (i * 7000) / 29),
  };
  const lp = locateInLap(530.3 + 39.39 + 30, spa, { ...ref, profile: prof }, 754.69, null);
  eq(lp?.method, "telemetry", "profil de télémétrie utilisé");
  eq(locateInLap(10, spa, ref, null, 1)?.lap, 1, "avant le 1er début de tour connu → tour du fichier");
  eq(locateInLap(409.4, spa, { length: 7000 }, 754.69, 3)?.method, "lap", "sans tracé : au prorata du tour");
  eq(locateInLap(409.4, spa, { length: 7000 }, 754.69, 3)?.corner, null, "au prorata : pas de virage nommé");
  eq(nearestCorner(ref.corners, 6990, 7000), "T19 Bus Stop", "tour fermé : la fin rejoint le début");
  const located = buildPlayerEventsText(
    [{ event_type: "TrackLimits", et: 409.4, text: "2|0.5|0.75|Cris Tof|Warning" }],
    "Cris Tof",
    (_d, et, hint) => locateInLap(et, spa, ref, 754.69, hint),
  );
  ok(located.includes("L3 at 6:49.4 — near T4 Raidillon"), "événement situé dans le texte du coach");
  ok(located.includes("ESTIMATED"), "estimation signalée au coach");

  section("flux de résultats — pénalités et contacts attribués au bon pilote");
  const pen = 'Tommy received Drive Thru penalty, 0s, 0laps for "Speeding". Result: penalties=1, 1st=Drive Thru,0s';
  eq(isPenaltyOf(pen, "Tom"), false, "« Tommy » n'est pas « Tom »");
  eq(isPenaltyOf(pen, "Tommy"), true, "pénalité reçue");
  eq(isPenaltyOf("Tom Smith served 1st Stop/Go penalty, result: penalties=0", "Tom"), false, "« Tom Smith » n'est pas « Tom »");
  eq(isPenaltyOf("Tom Smith served 1st Stop/Go penalty, result: penalties=0", "Tom Smith"), true, "pénalité purgée");
  eq(isPenaltyOf("Cris Tof finished before serving penalty, added 25 seconds to totalET", "Cris Tof"), true, "pénalité non purgée à l'arrivée");
  eq(isPenaltyOf("Autre received Drive Thru penalty for hitting Cris Tof", "Cris Tof"), false, "nom cité ailleurs dans la ligne");
  eq(isPenaltyOf(pen, ""), false, "nom vide");

  section("flux de résultats — ligne de pénalité découpée pour l'affichage");
  eq(parsePenalty(pen), { kind: "received", driver: "Tommy", penalty: "Drive Thru", seconds: 0, reason: "Speeding" }, "reçue, motif entre guillemets");
  eq(
    parsePenalty("Cris Tof received Stop/Go penalty, 10s, 0laps for Speeding In Pitlane. Result: penalties=1, 1st=Stop/Go,10s"),
    { kind: "received", driver: "Cris Tof", penalty: "Stop/Go", seconds: 10, reason: "Speeding In Pitlane" },
    "reçue, motif sans guillemets",
  );
  eq(
    parsePenalty("A B received Drive Thru penalty, 0s, 0laps for Exceeded energy allowance limit.. Result: penalties=1, 1st=Drive Thru,0s")?.kind === "received" &&
      (parsePenalty("A B received Drive Thru penalty, 0s, 0laps for Exceeded energy allowance limit.. Result: penalties=1") as { reason: string }).reason,
    "Exceeded energy allowance limit",
    "motif terminé par un point",
  );
  eq(parsePenalty("Tom Smith served 1st Stop/Go penalty, result: penalties=0, 1st=Drive Thru,0s"), { kind: "served", driver: "Tom Smith", penalty: "Stop/Go" }, "purgée");
  eq(parsePenalty("Cris Tof finished before serving penalty, added 25 seconds to totalET"), { kind: "unserved", driver: "Cris Tof", seconds: 25 }, "non purgée à l'arrivée");
  eq(parsePenalty("Disqualify"), { kind: "disqualified" }, "disqualification");
  eq(parsePenalty("Something new from the game"), null, "forme inconnue : texte brut");
  eq(penaltyReasonKey("Speeding In Pitlane"), "speeding", "motif connu");
  eq(penaltyReasonKey("Limite d'énergie autorisée dépassée."), "energy", "motif écrit dans la langue du jeu");
  eq(penaltyReasonKey("Brand new reason"), null, "motif inconnu : affiché tel quel");
  eq(penaltyTypeKey("Drive Thru"), "driveThrough", "type connu");
  eq(penaltyTypeKey("Black flag"), null, "type inconnu");

  section("flux de résultats — ligne d'incident découpée pour l'affichage");
  eq(
    parseIncident("Lucas Mason(7) reported contact (174.21) with another vehicle Jonathan Lourau(10)"),
    { driver: "Lucas Mason", force: 174.21, other: "Jonathan Lourau", object: null },
    "contact entre deux voitures",
  );
  eq(parseIncident("Cris Tof(3) reported contact (23.40) with Immovable"), { driver: "Cris Tof", force: 23.4, other: null, object: "Immovable" }, "contact avec un objet");
  eq(parseIncident("J. (Jr) Doe(12) reported contact (5.00) with Cone")?.driver, "J. (Jr) Doe", "nom contenant des parenthèses");
  eq(parseIncident("Something new from the game"), null, "forme inconnue : texte brut");
  eq(incidentObjectKey("Immovable"), "immovable", "objet connu");
  eq(incidentObjectKey("Spaceship"), null, "objet inconnu : affiché tel quel");
  eq(isContactOf("Cris Tof(0) reported contact (1375.90) with Immovable", "Cris Tof"), true, "contact signalé par le pilote");
  eq(isContactOf("Autre(3) reported contact (812.40) with another vehicle Cris Tof(0)", "Cris Tof"), true, "pilote = l'autre voiture");
  eq(isContactOf("Atom(3) reported contact (812.40) with Immovable", "Tom"), false, "« Atom » n'est pas « Tom »");
  eq(isContactOf("Autre(3) reported contact (812.40) with another vehicle Tommy(0)", "Tom"), false, "« Tommy » n'est pas « Tom »");

  section("séance — constance");
  eq(consistencyPct(null, 95), null, "un seul tour (pas d'écart-type) : pas de 100 %");
  eq(consistencyPct(undefined, 95), null, "écart-type absent");
  eq(consistencyPct(0.95, 95), 99, "100 − CV %");
  eq(consistencyPct(0.5, 0), null, "moyenne nulle");

  section("abonnements — désabonnement même si le composant est déjà démonté");
  {
    let off = 0;
    const bag = listenerBag();
    bag.add(() => off++);
    bag.dispose();
    eq(off, 1, "abonnement arrivé avant le démontage : retiré au démontage");
    bag.add(() => off++);
    eq(off, 2, "abonnement arrivé après le démontage : retiré aussitôt");
    bag.dispose();
    eq(off, 2, "second démontage sans effet");
  }

  section("post-course — télémétrie de la session");
  eq(sessionLetter("Qualify"), "Q", "Qualify → Q");
  eq(parseTelemetryFilename("Sebring International Raceway_R_2026-06-08T19_22_02Z.duckdb")?.start, Date.UTC(2026, 5, 8, 19, 22, 2) / 1000, "début UTC lu");
  const ts = Date.UTC(2026, 5, 8, 19, 1, 25) / 1000;
  const files = [
    tFile("Sebring International Raceway_Q_2026-06-08T19_05_00Z.duckdb"),
    tFile("Sebring International Raceway_R_2026-06-08T19_22_02Z.duckdb", { best_lap: 130.9 }),
    tFile("Sebring International Raceway_R_2026-06-08T19_23_48Z.duckdb", { best_lap: 128.41 }),
    tFile("Sebring International Raceway_R_2026-06-09T19_23_48Z.duckdb", { best_lap: 128.4 }),
  ];
  const pick = (car: string) =>
    pickSessionTelemetry(files, { track: "Sebring International Raceway", session_type: "Race", timestamp: ts, car, best_lap: 128.4 });
  eq(pick("BMW M4 LMGT3")?.filename, "Sebring International Raceway_R_2026-06-08T19_23_48Z.duckdb", "même course, meilleur tour le plus proche");
  eq(pick("Ferrari 296 LMGT3"), null, "autre voiture → rien");

  section("post-course — conso, usure et arrêts face à la communauté (D-93)");
  {
    const lap = (n: number, o: Record<string, unknown> = {}) =>
      ({ driver_name: "Me", lap_num: n, lap_time: 100, is_pit: false, is_valid: true, et: n * 100, fuel_used: 0.06, fuel: 1, fcompound: "0,Medium", rcompound: "0,Medium",
        twfl: 1 - n * 0.012, twfr: 1 - n * 0.01, twrl: 1 - n * 0.01, twrr: 1 - n * 0.01, ...o }) as never;
    const laps = [1, 2, 3, 4, 5, 6, 7].map((n) => lap(n)).concat([lap(8, { is_pit: true, lap_time: 110 }), lap(9, { lap_time: 160 }), lap(10)]);
    const own = ownRaceFigures(laps);
    eq(own.fuelPerLap?.toFixed(6), "0.060000", "conso : moyenne des tours propres");
    const steps = [0.024, 0.024, 0.02, 0.024, 0.02, 0.024, 0.02].map((fuel_used, i) => lap(i + 1, { fuel_used }));
    eq(ownRaceFigures(steps).fuelPerLap?.toFixed(4), "0.0220", "arrondi du jeu (1/255) : la moyenne, pas le palier");
    ok(Math.abs((own.wearPerLap ?? 0) - 1.2) < 1e-9, "usure : pneu le plus sollicité");
    eq(own.stops.map(Math.round).join(), "70", "perte de l'arrêt");
    const f = (value: number) => ({ value, samples: 9, drivers: 4, from: "1.42", to: "1.50" });
    const race = { version: "1.50", pit_loss: f(62), cars: [{ car: "BMW M4 LMGT3", fuel_per_lap: f(0.025), wear: [{ compound: "Medium", ...f(1.18) }] }] };
    const txt = summarizeCommunityRace(own, { fuel_mult: 2, tire_mult: 1 }, race, "BMW M4 LMGT3");
    ok(txt.includes("you 6.00% · community 5.00% (4 drivers, game 1.42–1.50) → 20% MORE"), "conso ramenée au multiplicateur de la séance");
    ok(/Wear.*IN LINE/.test(txt), "usure à 2 % près : comme les autres");
    ok(txt.includes("8s LONGER per stop"), "arrêt plus long");
    const other = summarizeCommunityRace(own, { fuel_mult: 2, tire_mult: 1 }, race, "Ferrari 296 LMGT3");
    ok(!other.includes("Fuel per") && !other.includes("Wear per") && other.includes("pit stop"), "autre voiture : arrêts seulement");
    ok(!summarizeCommunityRace(own, { fuel_mult: 0, tire_mult: 1 }, race, "BMW M4 LMGT3").includes("Fuel per"), "multiplicateur inconnu : conso non comparée");
    eq(summarizeCommunityRace(own, { fuel_mult: 1, tire_mult: 1 }, null, "BMW M4 LMGT3"), "", "pas de données : rien");
    const rain = ownRaceFigures(laps.map((l) => ({ ...(l as object), fcompound: "3,Wet" }) as never));
    ok(rain.fuelPerLap == null && rain.wearPerLap == null && rain.stops.length === 1, "pluie : arrêts seulement");
    ok(ownRaceFigures(laps.slice(0, 4)).fuelPerLap == null, "trop peu de tours : rien");
    // Partage coupé ou statut illisible : aucune comparaison, et rien n'est demandé au serveur.
    const detail = { session: { session_type: "Race", track: "Spa", track_course: "Spa", fuel_mult: 2, tire_mult: 1 }, results: [{ is_player: true, driver_name: "Me", car_class: "GT3", unique_car_name: "BMW M4 LMGT3" }], laps } as never;
    let asked = 0;
    const load = async () => (asked++, race);
    eq(await buildCommunityRaceText(detail, async () => false, load), "", "partage coupé : pas de comparaison");
    eq(await buildCommunityRaceText(detail, () => Promise.reject(new Error("x")), load), "", "statut illisible : pas de comparaison");
    eq(asked, 0, "partage coupé : serveur non interrogé");
    ok((await buildCommunityRaceText(detail, async () => true, load)).includes("20% MORE"), "partage actif : comparaison");
  }

  section("post-course — référence communautaire");
  const row = (rank: number, time: number, tag: string, car = "Porsche 911 GT3 R LMGT3") => ({
    rank,
    driver: { name: null, tag, homonym: false },
    car_model: car,
    time,
    s1: 38 + rank * 0.1,
    s2: 64 + rank * 0.2,
    s3: time - 102 - rank * 0.3,
  });
  const txt = summarizeCommunityReference({
    best: 146.707,
    mine: [39.39, 66.237, 41.08],
    car: "BMW M4 LMGT3",
    pos: { version: "1.42", drivers: 30, rank: 4, top_pct: 14, gap_best: 3.2, gap_median: -1.5 },
    rows: [row(1, 143.5, "#0001", "BMW M4 LMGT3"), row(2, 144.9, "#0002"), row(3, 146.0, "#0003"), row(4, 146.707, "#me00")],
    ownTag: "#me00",
  });
  ok(txt.includes("leaderboard rank 4/30 (top 14%)"), "rang et percentile");
  ok(txt.includes("community best 2:23.507 (gap +3.200s)"), "meilleur temps de la communauté écrit (lien possible)");
  ok(txt.includes("avg of the 3 driver(s) just ahead"), "palier : pilotes devant, sa ligne exclue");
  ok(/biggest: S\d/.test(txt), "secteur où gagner le plus");
  ok(txt.includes("Best with the same car (BMW M4 LMGT3): 2:23.500"), "même voiture");
  // Audit X-8 : meilleurs secteurs de TOUS les pilotes (serveur), le pilote compris.
  {
    const base = {
      best: 146.707,
      mine: [39.39, 66.237, 41.08] as [number, number, number],
      car: "BMW M4 LMGT3",
      pos: { version: "1.42", drivers: 30, rank: 4, top_pct: 14, gap_best: 3.2, gap_median: -1.5 },
      rows: [row(1, 143.5, "#0001", "BMW M4 LMGT3"), row(4, 146.707, "#me00")],
      ownTag: "#me00",
    };
    const far = summarizeCommunityReference({ ...base, bestSectors: { s1: 37.5, s2: 63.9, s3: 41.0 } });
    ok(far.includes("Community best sectors (all drivers") && far.includes("S1 37.500"), "secteurs du serveur, même hors des lignes reçues");
    ok(!far.includes("yours"), "aucun secteur à lui : rien de dit");
    const mineS3 = summarizeCommunityReference({ ...base, bestSectors: { s1: 37.5, s2: 63.9, s3: 41.08 } });
    ok(mineS3.includes("S3 41.080 (yours: you hold this community best)"), "son secteur : dit comme le sien");
    ok(mineS3.includes('"you hold the community best in S3"') && mineS3.includes("never give it to the driver as a target"), "jamais donné comme objectif");
    ok(!summarizeCommunityReference(base).includes("yours"), "serveur ancien : calcul sur les lignes, inchangé");
  }
  ok(txt.includes("- 1. anonymous, BMW M4 LMGT3, 2:23.500 (S1 38.100 / S2 64.200 / S3 41.200), you +3.207s (S1 +1.290s / S2 +2.037s / S3 -0.120s)"), "tête du classement : secteurs et écarts du pilote");
  const named = summarizeCommunityReference({
    best: 146.707,
    mine: [39.39, 66.237, 41.08],
    car: "BMW M4 LMGT3",
    pos: { version: "1.42", drivers: 30, rank: 2, top_pct: 7, gap_best: 3.2, gap_median: -1.5 },
    rows: [{ ...row(1, 143.5, "#0001"), driver: { name: "Ada Lovelace", tag: "#0001", homonym: false } }, row(2, 146.707, "#me00")],
    ownTag: "#me00",
  });
  ok(named.includes("Leaderboard top (this combo only"), "tête du classement présente");
  const far = summarizeCommunityReference({
    best: 151.382,
    mine: [39.39, 66.237, 45.755],
    car: "Mercedes-AMG LMGT3",
    pos: { version: "1.42", drivers: 109, rank: 102, top_pct: 94, gap_best: 7.601, gap_median: 3.1 },
    rows: [row(1, 143.781, "#0001"), row(2, 144.086, "#0002")],
    ownTag: "#me00",
  });
  ok(
    far.includes("- 102. you, Mercedes-AMG LMGT3, 2:31.382 — your place on this leaderboard is 102 of 109"),
    "hors de la tête : sa propre place est écrite, distincte de la position d'arrivée",
  );
  ok(named.includes("- 1. Ada Lovelace, Porsche 911 GT3 R LMGT3, 2:23.500 (S1"), "premier nommé");
  // Noms du contexte → mis en valeur dans la réponse (ni « you » ni « anonymous »).
  const ctxNames = driverNamesOf(named + "\nClass best lap: 2:20.000 by Max O'Neil (Jr.)");
  ok(ctxNames.includes("Ada Lovelace") && ctxNames.includes("Max O'Neil (Jr.)"), "noms relevés : classement et meilleur tour de la classe");
  ok(!ctxNames.some((n) => /^(you|anonymous)$/i.test(n)), "ni « you » ni « anonymous » parmi les noms");
  ok(markDriverNames("Le meilleur est ada lovelace.", ctxNames) === "Le meilleur est ⟦ada lovelace⟧.", "nom marqué, casse ignorée");
  ok(markDriverNames("Vu Max O'Neil (Jr.) devant.", ctxNames).includes("⟦Max O'Neil (Jr.)⟧"), "nom à caractères spéciaux marqué");
  ok(markDriverNames("Adalovelace, Lovelace", ["Lovelace"]) === "Adalovelace, ⟦Lovelace⟧", "mot entier seulement");
  ok(markDriverNames("rien", []) === "rien", "sans nom : texte inchangé");
  const ownLine = named.split("\n").find((l) => l.startsWith("- 2. you, ")) ?? "";
  ok(ownLine !== "" && !ownLine.includes(", you +") && !ownLine.includes(", you -"), "sa propre ligne « you », sans écart à soi-même");
  ok(txt.split("\n").some((l) => l.startsWith("- 4. you, ")), "sa propre ligne marquée « you »");

  section("coach — prompt système");
  for (const lang of ["fr", "en", "es", "de", "it", "pt"]) {
    const p = systemPrompt(lang);
    // Mêmes repères dans chaque langue : sections, noms des réglages, renvoi aux données manquantes.
    ok(p.split("\n# ").length - 1 === 5, `${lang} : 5 sections (règles, méthode, données LMU, formats, vérification)`);
    for (const k of ["TC Cut", "TC Slip", "## Not available", "m:ss.mmm", "S1/S2/S3", "(+0.412 s)"]) ok(p.includes(k), `${lang} : « ${k} »`);
    // Renvois aux sections du contexte ajoutées depuis (noms anglais, identiques dans chaque langue).
    for (const k of ["Facts computed by the app", "Computed tyre/brake insights", "Corners of this track", "Fixed setup", "Ideal braking reference", "estimate", "partial"])
      ok(p.includes(k), `${lang} : renvoie à « ${k} »`);
    // L'exemple d'action ne nomme plus de virage inventé (« virage 1 ») : seuls les noms de la liste sont permis.
    ok(!/(virage|turn|curva|Kurve) 1\b/.test(p), `${lang} : pas de virage inventé dans les exemples`);
    // Petit modèle local : le prompt doit laisser la place aux données. Plafond relevé de
    // 6500 à 6700 (2026-12-05) pour la règle « rubriques dès que la réponse se développe » :
    // ~50 jetons de plus sur une fenêtre de 16 384. Puis 6900 pour la règle « toute position
    // se dit avec son cadre (séance en ligne ou non / classement de la communauté) », puis 7050 pour la liste élargie de rubriques facultatives.
    ok(p.length < 7050, `${lang} : prompt compact (${p.length} caractères)`);
  }
  eq(systemPrompt("sv"), systemPrompt("en"), "langue inconnue → anglais");
  // Ollama : fenêtre de contexte fixée (sinon défaut d'Ollama, prompt système coupé).
  const body = ollamaProvider.buildBody([{ role: "user", content: "x" }], "gemma", 400) as { options: Record<string, number> };
  eq(body.options.num_ctx, OLLAMA_NUM_CTX, "Ollama : num_ctx envoyé");
  // Sans l'option « Laisser réfléchir le modèle » : jamais de réflexion, ni pour une question
  // de conversation ni pour l'analyse complète (sinon elle mange le budget, réponse vide).
  const think = (max: number) =>
    (ollamaProvider.buildBody([{ role: "user", content: "x" }], "gemma", max, true) as { think?: boolean }).think;
  eq(think(1500), false, "Ollama : réflexion coupée pour une question de conversation");
  eq(think(8000), false, "Ollama : réflexion coupée aussi pour l'analyse complète, option éteinte");
  eq(OLLAMA_NUM_CTX, 16384, "Ollama : 16 384 jetons");
  // Par défaut, pas de « réflexion » en local : elle épuisait le budget et la réponse arrivait vide.
  type OBody = { think?: boolean; options: { num_predict: number; num_ctx: number } };
  const ob = (n: number) => ollamaProvider.buildBody([{ role: "user", content: "x" }], "gemma4:12b", n, true) as OBody;
  for (const n of [160, 600, 3000]) eq(ob(n).think, false, `Ollama : think false (budget ${n})`);
  eq(ob(600).options.num_predict, 1624, "Ollama : marge courte sans réflexion");
  // Option « laisser réfléchir » : champ omis, marge et fenêtre agrandies ; radio jamais.
  setOllamaThink(true);
  try {
    ok(!("think" in ob(600)), "option active : champ think omis (le modèle réfléchit s'il sait)");
    eq(ob(600).options.num_predict, 600 + OLLAMA_THINK_HEADROOM, "option active : marge de réflexion");
    eq(ob(600).options.num_ctx, OLLAMA_NUM_CTX_THINK, "option active : fenêtre agrandie");
    eq(ob(160).think, false, "option active : réponse radio courte sans réflexion");
    eq(ob(160).options.num_ctx, OLLAMA_NUM_CTX_THINK, "option active : même fenêtre pour tous les appels");
    ok(ob(3000).options.num_predict < OLLAMA_NUM_CTX_THINK - 8000, "analyse complète : place pour ≥ 8 000 jetons de données");
  } finally {
    setOllamaThink(false);
  }
  eq(ob(600).options.num_ctx, OLLAMA_NUM_CTX, "option retirée : fenêtre d'origine");
}
