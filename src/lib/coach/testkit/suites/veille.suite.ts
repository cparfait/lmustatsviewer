/**
 * Suite « veille 2026-10-17 » : régularité d'une séance, aides du XML, correspondance
 * live → combos de la base communautaire, bips de record, paliers communautaires.
 */

import { section, eq, approx, ok } from "../assert";
import { computeRegularity, parseAids } from "@/lib/regularity";
import { liveClassToDb, matchCombo, tierOfPct } from "@/lib/briefing";
import { beepsFor } from "@/lib/useRecordBeeps";
import { computeTier, findBenchmark, type PaceBenchmark } from "@/lib/ohne_speed";
import { marksForSession, type ReviewMark } from "@/lib/reviewMarks";
import { buildVideoGuideText, getVideoGuide } from "@/lib/ai/knowledge/video-guides";

const lap = (t: number | null, s1 = 30, s2 = 30, opts: { pit?: boolean; valid?: boolean } = {}) => ({
  lap_time: t,
  s1,
  s2,
  s3: t != null ? t - s1 - s2 : null,
  is_pit: opts.pit ?? false,
  is_valid: opts.valid ?? true,
});

export function run(): void {
  section("veille — régularité");
  eq(computeRegularity([lap(90), lap(90.2)]), null, "moins de 3 tours → rien");
  const r = computeRegularity([lap(90), lap(90.2), lap(90.4), lap(91.2), lap(120), lap(89, 30, 30, { pit: true }), lap(85, 30, 30, { valid: false })]);
  ok(r != null, "régularité calculée");
  if (r) {
    eq(r.best, 90, "meilleur = 90 (tour aux stands et tour invalide exclus)");
    eq(r.laps, 4, "120 s (> 107 %) écarté");
    approx(r.within["0.3"], 0.5, 1e-9, "2 tours sur 4 à moins de 0,3 s");
    approx(r.within["1.0"], 0.75, 1e-9, "3 tours sur 4 à moins de 1 s");
    approx(r.median, 90.3, 1e-9, "médiane");
  }
  const s = computeRegularity([lap(90, 30, 30), lap(90.5, 30, 30.5), lap(91, 30, 31), lap(90.2, 30, 30.2)]);
  eq(s?.unstableSector, 2, "S2 varie le plus");
  eq(s?.stableSector, 1, "S1 ne varie pas");

  section("veille — aides du XML");
  eq(parseAids("PlayerControl,TC=2,Clutch,AutoBlip").tc, 2, "TC lu");
  eq(parseAids("PlayerControl,BrakingHelp=1").brakeHelp, true, "aide au freinage");
  eq(parseAids("").steerHelp, false, "vide → aucune aide");

  section("veille — correspondance live → base");
  eq(liveClassToDb("LMGT3")[0], "GT3", "LMGT3 → GT3");
  eq(liveClassToDb("Hypercar")[0], "Hyper", "Hypercar → Hyper");
  eq(liveClassToDb("LMP2_ELMS")[0], "LMP2 ELMS", "LMP2 ELMS");
  const combos = [
    { track: "Circuit de la Sarthe", track_course: "Circuit de la Sarthe", car_class: "GT3" },
    { track: "Circuit de la Sarthe", track_course: "Circuit de la Sarthe Mulsanne", car_class: "GT3" },
    { track: "Sebring International Raceway", track_course: "Sebring International Raceway", car_class: "LMP2 WEC" },
  ];
  eq(matchCombo(combos, "Circuit de la Sarthe Mulsanne", "LMGT3")?.track_course, "Circuit de la Sarthe Mulsanne", "tracé exact préféré");
  eq(matchCombo(combos, "Sebring International Raceway", "LMP2")?.car_class, "LMP2 WEC", "LMP2 → WEC si présent");
  eq(matchCombo(combos, "Fuji Speedway", "GT3"), null, "circuit absent → null");
  eq(tierOfPct(100.4), "Competitive", "100,4 % → Compétitif");
  eq(tierOfPct(103), "Midpack", "103 % → Peloton");

  section("veille — bips de record");
  eq(beepsFor(90, 91, false, 89), 1, "record perso seul → 1");
  eq(beepsFor(90, 91, true, 89), 2, "meilleur de la classe en séance → 2");
  eq(beepsFor(88.9, 91, true, 89), 3, "record communautaire battu → 3");
  eq(beepsFor(92, 91, false, null), 0, "rien battu → 0");
  eq(beepsFor(90, null, false, null), 0, "aucune référence → 0");

  section("veille — paliers communautaires");
  const base: PaceBenchmark = {
    track: "Sebring",
    carClass: "GT3",
    patch: "1.42",
    hotlapTimeMs: 120000,
    racePaceMs: { alien: 120000, competitive: 121200, good: 122400, pct103: 123600, midpack: 124800, pct105: 126000, tailEnder: 127200, offline: 128400 },
    fastestCar: "",
    fastestLapTimeMs: 0,
    weightedAvgMs: 120000,
    source: "community",
    gameTrack: "Sebring International Raceway",
    gameCourse: "Sebring School Circuit",
  };
  eq(findBenchmark([base], "Sebring International Raceway", "GT3", "Sebring School Circuit"), base, "appariement exact par noms du jeu");
  eq(findBenchmark([base], "Sebring International Raceway", "Hypercar", "Sebring School Circuit"), null, "autre classe → rien");
  eq(computeTier(121000, base).tier, "Competitive", "palier calculé sur la référence communautaire");

  section("veille — repères de revue");
  const m: ReviewMark = { t: 0, track: "Sebring International Raceway", sessionStart: 1_000_000, session: 10, sessionTime: 600, lap: 5, lapDist: 1200 };
  eq(marksForSession([m], "Sebring International Raceway", 1_000_500, 3600, true).length, 1, "même séance → rattaché");
  eq(marksForSession([m], "Sebring International Raceway", 1_000_500, 3600, false).length, 0, "pas une course → écarté");
  eq(marksForSession([m], "Fuji Speedway", 1_000_500, 3600, true).length, 0, "autre circuit → écarté");

  section("veille — guides vidéo par tracé");
  const vid = (track: string, course: string | undefined, cls: string) => getVideoGuide(track, course, cls)?.url.split("/").pop() ?? null;
  eq(vid("Paul Ricard", "Paul Ricard - 1A-V2", "GT3"), "gax_HhaE7DU", "Paul Ricard 1A-V2");
  eq(vid("Paul Ricard", "Paul Ricard - 1A-V2-Short", "GT3"), "UJVNZj9P0vc", "Paul Ricard 1A-V2 Short (le plus long gagne)");
  eq(vid("Paul Ricard", "Paul Ricard - ELMS", "GT3"), null, "Paul Ricard ELMS : aucun guide, jamais un autre tracé");
  eq(vid("Silverstone Circuit", "Silverstone Grand Prix Circuit - WEC", "Hypercar"), "q3AxJcvLHWw", "Silverstone WEC");
  eq(vid("Silverstone Circuit", "Silverstone Grand Prix Circuit - ELMS", "Hypercar"), "UXM_8y8cayU", "Silverstone ELMS");
  eq(vid("Circuit de Barcelona-Catalunya", undefined, "Hyper"), "TumxvOGUAcI", "Barcelone (pas confondu avec Spa)");
  eq(vid("Fuji Speedway", "Fuji Speedway Classic", "LMP3"), "iYj-EqaRiuA", "classe LMP3 + variante Classic");
  eq(vid("Sebring International Raceway", "Sebring School Circuit", "GT3"), "TjU9MLRbVU0", "Sebring School → guide du tracé court");
  eq(vid("Road Atlanta", undefined, "GT3"), "hi78biewbH4", "guide commenté prioritaire");
  // Variante sans vidéo : rien, jamais la vidéo du tracé principal (« Références circuit »).
  eq(vid("Sebring International Raceway", "Sebring School Circuit", "Hypercar"), null, "Sebring School sans guide Hypercar → rien");
  eq(vid("Autodromo Nazionale Monza", "Monza Curva Grande Circuit", "Hypercar"), null, "Monza Curva Grande sans guide Hypercar → rien");
  eq(vid("Circuit de la Sarthe", "Circuit de la Sarthe Mulsanne", "GT3"), null, "Le Mans Mulsanne → rien");
  eq(vid("Circuit de Spa-Francorchamps", "Circuit de Spa-Francorchamps Endurance", "GT3"), null, "Spa Endurance → rien");
  eq(vid("Bahrain International Circuit", "Bahrain Endurance Circuit", "GT3"), null, "Bahrain Endurance → rien");
  eq(vid("Fuji Speedway", "Fuji Speedway Classic", "GT3"), null, "Fuji Classic sans guide GT3 → rien");
  eq(vid("Fuji Speedway", "Tracé inconnu", "GT3"), null, "tracé inconnu → rien");
  eq(buildVideoGuideText({ track: "Circuit de la Sarthe", trackCourse: "Circuit de la Sarthe Mulsanne", carClass: "GT3" }), "", "pas de transcription d'un autre tracé non plus");
  // Variantes qui ont leur vidéo, autrefois inatteignables.
  eq(vid("Bahrain International Circuit", "Bahrain Outer Circuit", "GT3"), "FkDWxFSmj3I", "Bahrain Outer → son guide");
  eq(vid("Circuit of the Americas", "COTA National Circuit", "GT3"), "h42kcWkM3dM", "COTA National → son guide");
  eq(vid("Autodromo Nazionale Monza", "Monza Curva Grande Circuit", "GT3"), "sJqvo9wppdQ", "Monza Curva Grande GT3 → son guide");
  // Tracé principal (nom du jeu, absent ou alias) : la vidéo principale, inchangée.
  eq(vid("Circuit of the Americas", "Circuit of the Americas", "GT3"), "WY0RYBKw5PM", "COTA principal → guide principal");
  eq(vid("Bahrain International Circuit", "Bahrain International Circuit", "GT3"), "OeMKUsb54zM", "Bahrain principal → guide principal");
  eq(vid("Bahrain International Circuit", undefined, "GT3"), "OeMKUsb54zM", "tracé inconnu de l'appelant → guide principal");
  eq(vid("Circuit de la Sarthe", "Circuit de la Sarthe", "GT3"), "UMQXf24G33I", "Le Mans principal → guide principal (version mise à jour)");
  eq(vid("Le Mans", "Circuit de la Sarthe", "GT3"), "UMQXf24G33I", "alias du circuit, tracé principal → guide principal");
  ok(/Auto-caption transcript/.test(buildVideoGuideText({ track: "Circuit de la Sarthe", trackCourse: "Circuit de la Sarthe", carClass: "GT3" })), "transcription du guide Le Mans GT3 mis à jour injectée");
  eq(vid("Fuji Speedway", "Fuji Speedway", "Hypercar"), "a76E4Klf-f0", "Fuji Hypercar → guide HYMO");
  eq(vid("Bahrain International Circuit", "Bahrain Paddock Circuit", "LMP3"), "C3jJKyT0KGU", "Bahrain Paddock LMP3 → son guide");
  eq(vid("Bahrain International Circuit", "Bahrain International Circuit", "LMP3"), "EmaBhGdnccw", "Bahrain principal LMP3 inchangé");
  ok(vid("Sebring International Raceway", "Sebring International Raceway", "Hypercar") !== null, "Sebring principal → guide");
  ok(vid("Daytona International Speedway", "Daytona International Speedway Road Course", "LMP2 WEC") !== null, "Daytona Road Course = tracé principal");
  ok(/Auto-caption transcript/.test(buildVideoGuideText({ track: "Michelin Raceway Road Atlanta", carClass: "GT3" })), "transcription du guide Road Atlanta GT3 injectée");
}
