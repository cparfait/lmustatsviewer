/**
 * Suite « classe Innovative » et « NASCAR » (LMU 1.5).
 *
 * Le jeu range la Chevrolet Camaro ZL1 (NASCAR Garage 56) dans la classe
 * « Innovative » (résultats 1.5 relevés le 2026-12-08) ; l'app garde ce nom.
 * « NASCAR » (« Garage 56 », « G56 ») désigne la Camaro SEULE, jamais la classe
 * entière, qui pourra accueillir d'autres voitures.
 */

import { section, eq, ok } from "../assert";
import {
  CAR_CLASS_COLORS,
  CAR_CLASS_LABELS,
  CAR_CLASS_SOLID_COLORS,
  LMU_CAR_CATEGORY_LABELS,
  classSolidColor,
  isInnovativeClass,
  isNascarCar,
  liveClassKey,
  mentionsNascar,
} from "@/lib/staticData";
import { classOrder } from "@/lib/utils";
import { classRank, radioClass } from "@/lib/engineer/text";
import { extractEntities, normalize } from "@/lib/engineer/router";
import { liveClassToDb } from "@/lib/briefing";
import { COACH_CLASSES, classKey, matchCar, sameCar } from "@/lib/ai/coachSetup";
import { nascarNote, pickBaseSetup, unknownClassNote } from "@/lib/ai/context/general-context";
import type { SetupGroup } from "@/lib/api";

export function run(): void {
  section("innovative — reconnaissance de la classe");
  for (const raw of ["Innovative", "innovative", "WEC 2023, Innovative, Chevrolet Camaro ZL1"]) {
    ok(isInnovativeClass(raw), `« ${raw} » reconnu`);
    eq(liveClassKey(raw), "Innovative", `liveClassKey(${raw})`);
  }
  // « NASCAR » est une voiture, pas une classe : une future voiture Innovative ne serait pas « NASCAR ».
  for (const raw of ["NASCAR", "Garage 56", "G56", "Hypercar", "LMGT3", "GT3", "GTE", "LMP2_ELMS", "LMP3", ""]) {
    ok(!isInnovativeClass(raw), `« ${raw} » n'est pas la classe Innovative`);
  }
  eq(liveClassKey("LMGT3"), "GT3", "LMGT3 → GT3");
  eq(liveClassKey("Hypercar"), "Hypercar", "Hypercar inchangée");
  eq(liveClassKey("LMP2_ELMS"), "LMP2_WEC", "LMP2 du live inchangée");

  section("innovative — libellé, couleurs et ordre");
  eq(CAR_CLASS_LABELS.Innovative, "Innovative", "libellé = nom du jeu");
  ok(!!CAR_CLASS_COLORS.Innovative?.color && !!CAR_CLASS_COLORS.Innovative?.light, "couleur de texte (sombre + clair)");
  eq(classSolidColor("Innovative"), CAR_CLASS_SOLID_COLORS.Innovative.background, "couleur pleine fixe");
  eq(LMU_CAR_CATEGORY_LABELS.innovative, "Innovative", "catégorie du catalogue");
  eq(classOrder("Innovative"), 7, "rang d'affichage");
  ok(classOrder("GTE") < classOrder("Innovative"), "après GTE (voiture à part)");

  section("innovative — « NASCAR » = la Camaro");
  for (const q of ["un setup pour la NASCAR", "ma nascar à Spa", "la Garage 56", "G56 au Mans"]) ok(mentionsNascar(q), `« ${q} » cite la NASCAR`);
  for (const q of ["la classe innovative", "garage 5", "ABG567", "nascarade"]) ok(!mentionsNascar(q), `« ${q} » ne cite pas la NASCAR`);
  ok(isNascarCar("Chevrolet Camaro ZL1"), "Camaro = NASCAR");
  ok(!isNascarCar("Chevrolet Corvette Z06 LMGT3.R"), "Corvette ≠ NASCAR");

  section("innovative — radio et spotter");
  eq(radioClass("Innovative"), "Innovative", "dite « Innovative » à la radio, comme dans le jeu");
  eq(radioClass("LMGT3"), "GT3", "GT3 inchangée");
  ok(classRank("Innovative") > classRank("LMP3") && classRank("Innovative") < classRank("GT3"), "rang de vitesse entre LMP3 et GT3");
  // Le live ne donne pas le modèle : « nascar » vise la classe où la Camaro est seule.
  for (const [lang, q] of [
    ["fr", "combien de nascar devant moi"],
    ["en", "where is the innovative"],
    ["de", "wo ist der nascar"],
    ["it", "dove è la camaro"],
  ] as const) {
    eq(extractEntities(normalize(q, lang), lang).cls, "Innovative", `question vocale ${lang}`);
  }
  eq(extractEntities(normalize("where is the gt3", "en"), "en").cls, "GT3", "GT3 toujours reconnue");

  section("innovative — Coach IA");
  const note = nascarNote("fais moi un setup pour la NASCAR à Indianapolis");
  ok(note.includes("Chevrolet Camaro ZL1") && note.includes('"Innovative"'), "« NASCAR » expliqué : Camaro, classe Innovative");
  ok(note.includes("not for other cars of the Innovative class"), "la Camaro seule, pas toute la classe");
  eq(nascarNote("un setup pour la bmw"), "", "pas de note sans NASCAR");
  eq(unknownClassNote("mon meilleur temps en nascar", ["GT3", "Innovative"]), "", "« NASCAR » jamais traitée en classe inconnue");
  eq(unknownClassNote("mon meilleur temps en innovative", ["GT3", "Innovative"]), "", "classe Innovative connue");
  ok(unknownClassNote("mon meilleur temps en innovative", ["GT3"]).includes("INNOVATIVE"), "Innovative sans record → signalée");

  const garage: SetupGroup[] = [
    { car: "BMW M4 LMGT3", car_class: "GT3", tracks: [] },
    { car: "Chevrolet Camaro ZL1", car_class: "Innovative", tracks: [] },
  ];
  eq(pickBaseSetup(garage, "un setup pour la nascar", [])?.car, "Chevrolet Camaro ZL1", "setup : « nascar » → Camaro");
  eq(pickBaseSetup(garage, "un setup pour l'innovative", [])?.car, "Chevrolet Camaro ZL1", "setup : classe à une voiture → elle");
  // Une future voiture Innovative : « nascar » reste la Camaro, « innovative » devient ambigu.
  const later: SetupGroup[] = [...garage, { car: "Future Proto X", car_class: "Innovative", tracks: [] }];
  eq(pickBaseSetup(later, "un setup pour la nascar", [])?.car, "Chevrolet Camaro ZL1", "avec une autre Innovative : « nascar » → Camaro");
  eq(pickBaseSetup(later, "un setup pour l'innovative", []), null, "avec une autre Innovative : la classe seule ne choisit pas");

  section("innovative — coach setup, briefing");
  eq(liveClassToDb("Innovative"), ["Innovative"], "classe de la base pour le briefing");
  ok((COACH_CLASSES as readonly string[]).includes("Innovative"), "proposée à la validation du setup");
  eq(classKey("innovative"), "Innovative", "catégorie du catalogue → Innovative (plus de repli GT3)");
  eq(classKey("LMGT3"), "GT3", "GT3 inchangée");
  ok(sameCar("Chevrolet Camaro ZL1", "Innovative Chevrolet Camaro ZL1 WEC2023"), "nom du catalogue ≈ nom des fichiers");
  const cars = [
    { car: "Chevrolet Camaro ZL1", carClass: "Innovative" },
    { car: "Future Proto X", carClass: "Innovative" },
    { car: "Chevrolet Corvette Z06 LMGT3.R", carClass: "GT3" },
  ];
  eq(matchCar("fais moi un setup pour la NASCAR", cars)?.car, "Chevrolet Camaro ZL1", "coach setup : « NASCAR » → Camaro");
}
