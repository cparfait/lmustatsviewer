/**
 * Suite « classe NASCAR » (LMU 1.5 : Chevrolet Camaro ZL1 Garage 56).
 *
 * Le nom exact de la classe dans les fichiers du jeu n'était pas connu à
 * l'ajout (1.5 non installée) : on vérifie que les formes plausibles
 * (« NASCAR », « Garage 56 », « Garage_56 », « G56 ») mènent toutes à la même
 * classe, sans toucher aux classes existantes.
 */

import { section, eq, ok } from "../assert";
import {
  CAR_CLASS_COLORS,
  CAR_CLASS_LABELS,
  CAR_CLASS_SOLID_COLORS,
  LMU_CAR_CATEGORY_LABELS,
  classSolidColor,
  isNascarClass,
  liveClassKey,
} from "@/lib/staticData";
import { classOrder } from "@/lib/utils";
import { classRank, radioClass } from "@/lib/engineer/text";
import { extractEntities, normalize } from "@/lib/engineer/router";
import { liveClassToDb } from "@/lib/briefing";
import { COACH_CLASSES, classKey, sameCar } from "@/lib/ai/coachSetup";
import { normalizeForTts } from "@/lib/voice";

const VARIANTS = ["NASCAR", "nascar", "Garage 56", "Garage_56", "Garage56", "G56", "NASCAR Garage 56"];

export function run(): void {
  section("nascar — reconnaissance de la classe");
  for (const raw of VARIANTS) ok(isNascarClass(raw), `« ${raw} » reconnu`);
  for (const raw of ["Hypercar", "LMGT3", "GT3", "GTE", "LMP2_ELMS", "LMP3", "ABG567", "", "Garage 5"]) {
    ok(!isNascarClass(raw), `« ${raw} » n'est pas NASCAR`);
  }
  for (const raw of VARIANTS) eq(liveClassKey(raw), "NASCAR", `liveClassKey(${raw})`);
  // Classes existantes inchangées.
  eq(liveClassKey("LMGT3"), "GT3", "LMGT3 → GT3");
  eq(liveClassKey("Hypercar"), "Hypercar", "Hypercar inchangée");
  eq(liveClassKey("LMP2_ELMS"), "LMP2_WEC", "LMP2 du live inchangée");

  section("nascar — libellé, couleurs et ordre");
  eq(CAR_CLASS_LABELS.NASCAR, "NASCAR", "libellé");
  ok(!!CAR_CLASS_COLORS.NASCAR?.color && !!CAR_CLASS_COLORS.NASCAR?.light, "couleur de texte (sombre + clair)");
  eq(classSolidColor("Garage56"), CAR_CLASS_SOLID_COLORS.NASCAR.background, "couleur pleine fixe, pas une teinte dérivée du nom");
  eq(LMU_CAR_CATEGORY_LABELS.nascar, "NASCAR", "catégorie du catalogue");
  eq(classOrder("NASCAR"), 7, "rang d'affichage");
  ok(classOrder("GTE") < classOrder("NASCAR"), "après GTE (voiture à part)");
  ok(classOrder("NASCAR") < 99, "jamais rejetée en « inconnue »");

  section("nascar — radio et spotter");
  eq(radioClass("Garage_56"), "NASCAR", "dite « NASCAR » à la radio");
  eq(radioClass("LMGT3"), "GT3", "GT3 inchangée");
  ok(classRank("NASCAR") > classRank("LMP3") && classRank("NASCAR") < classRank("GT3"), "rang de vitesse entre LMP3 et GT3");
  for (const [lang, q] of [
    ["fr", "combien de nascar devant moi"],
    ["en", "where is the nascar"],
    ["de", "wo ist der nascar"],
  ] as const) {
    eq(extractEntities(normalize(q, lang), lang).cls, "NASCAR", `question vocale ${lang}`);
  }
  eq(extractEntities(normalize("where is the gt3", "en"), "en").cls, "GT3", "GT3 toujours reconnue");
  const spoken = normalizeForTts("NASCAR derrière", "fr");
  ok(spoken.includes("Nascar") && !spoken.includes("N A S"), "« NASCAR » lu comme un mot, pas épelé");

  section("nascar — briefing, coach setup");
  eq(liveClassToDb("NASCAR Garage 56"), ["NASCAR"], "classe de la base pour le briefing");
  ok((COACH_CLASSES as readonly string[]).includes("NASCAR"), "proposée à la validation du setup");
  eq(classKey("nascar"), "NASCAR", "catégorie du catalogue → NASCAR (plus de repli GT3)");
  eq(classKey("Garage 56"), "NASCAR", "classe du jeu → NASCAR");
  eq(classKey("LMGT3"), "GT3", "GT3 inchangée");
  ok(sameCar("Chevrolet Camaro ZL1 Garage 56", "NASCAR Chevrolet Camaro ZL1"), "nom du catalogue ≈ nom des fichiers");
}
