/**
 * Suite « setup complet depuis le Coach IA » : repérage de la demande, profil,
 * voiture citée, plan borné et bloc de contexte (statuts sans base / sans voiture).
 */

import { section, eq, ok } from "../assert";
import type { SvmFile } from "@/lib/api";
import {
  coachSetupContext,
  coachSetupPendingNote,
  draftPatches,
  draftPlan,
  isGameNeutralName,
  isSetupBuildRequest,
  carSpec,
  classKey,
  sameCar,
  matchCar,
  neutralCandidates,
  profileFromQuestion,
  type CoachSetupDraft,
} from "@/lib/ai/coachSetup";

const p = (key: string, value: string, comment: string | null = null) => ({ key, value, comment });

const LABELS = {
  profile: (x: string) => x,
  profileDesc: () => "desc",
  lever: (l: string) => l,
  why: (l: string, up: boolean) => `${l} ${up ? "up" : "down"}`,
};

function draftOf(over: Partial<CoachSetupDraft>): CoachSetupDraft {
  return {
    status: "ok",
    question: "",
    car: "BMW M4",
    carClass: "GT3",
    circuit: "Spa",
    profile: "beginner",
    profileAsked: true,
    wet: false,
    base: null,
    baseSvm: null,
    bounds: null,
    table: undefined,
    taken: [],
    ...over,
  };
}

function detection(): void {
  section("coach setup — demande repérée");
  ok(isSetupBuildRequest("fasi moi un setup complet pour spa en bmw gt3 pour débutant avec bcp de stabilité"), "cas déclencheur (faute de frappe comprise)");
  ok(isSetupBuildRequest("Fais-moi un setup pour Monza en Ferrari"), "verbe + setup");
  ok(isSetupBuildRequest("make me a full set up for Le Mans"), "anglais, « set up » en deux mots");
  ok(isSetupBuildRequest("Erstelle mir ein Setup für Spa"), "allemand");
  ok(isSetupBuildRequest("crea un assetto completo per Imola"), "italien");
  ok(!isSetupBuildRequest("donne-moi des conseils de réglage pour le sous-virage"), "conseils de réglage : pas un fichier à fabriquer");
  ok(!isSetupBuildRequest("sur quel circuit je progresse le plus ?"), "question générale");
  ok(!isSetupBuildRequest("fais-moi un bilan complet"), "bilan complet sans setup");
  ok(isSetupBuildRequest("peux tu me fiare un setup pour la bmw gt3 pour spa"), "faute de frappe sur le verbe (« fiare »)");
  ok(isSetupBuildRequest("tu peux me crere un setup pour monza"), "lettre en trop (« crere »)");
  ok(isSetupBuildRequest("fais moi un setup pour débutant car je bloque souvent les fraines en huypercar pour spa en bmw"), "essai réel : setup débutant, fautes de frappe");
  ok(!isSetupBuildRequest("j'aime bien mais le setup tourne mal"), "« mais » n'est pas « fais »");
  ok(!isSetupBuildRequest("quel est le meilleur setup pour spa"), "question sur un setup, pas une fabrication");
}

function profiles(): void {
  section("coach setup — profil demandé");
  eq(profileFromQuestion("setup débutant avec beaucoup de stabilité").profile, "beginner", "débutant l'emporte sur stable");
  eq(profileFromQuestion("un setup stable pour la course").profile, "stable", "stable avant course");
  eq(profileFromQuestion("setup qualif sous la pluie"), { profile: "qualif", wet: true }, "qualif + pluie");
  eq(profileFromQuestion("make me a setup").profile, null, "rien de cité : style du pilote");
  eq(profileFromQuestion("un setup agressif pour la course").profile, "aggressive", "agressif avant course");
}

function cars(): void {
  section("coach setup — voiture citée");
  const list = [
    { car: "BMW M Hybrid", carClass: "Hypercar" },
    { car: "BMW M4", carClass: "GT3" },
    { car: "Ferrari 296", carClass: "LMGT3" },
  ];
  eq(matchCar("setup pour spa en bmw gt3", list)?.car, "BMW M4", "la classe départage deux BMW");
  eq(matchCar("setup en bmw hypercar", list)?.car, "BMW M Hybrid", "hypercar");
  eq(matchCar("setup en bmw", list), null, "deux BMW sans classe : on demande");
  eq(matchCar("fais moi un setup pour debutant en huypercar pour spa en bmw", list)?.car, "BMW M Hybrid", "faute de frappe sur la classe (« huypercar »)");
  eq(matchCar("setup gt3 en bmw", list)?.car, "BMW M4", "gt3 trop court pour une faute : exact seulement");
  eq(matchCar("setup ferrari gt3", list)?.car, "Ferrari 296", "LMGT3 reconnu comme GT3");
  eq(matchCar("setup gt3", list), null, "la classe seule ne désigne pas une voiture");
  const p2 = [
    { car: "Oreca 07", carClass: "LMP2_WEC" },
    { car: "Oreca 07", carClass: "LMP2_ELMS" },
  ];
  eq(matchCar("setup oreca lmp2 elms", p2)?.carClass, "LMP2_ELMS", "LMP2 ELMS citée");
  eq(matchCar("setup oreca lmp2 wec", p2)?.carClass, "LMP2_WEC", "LMP2 WEC citée");
  eq(matchCar("setup oreca lmp2", p2), null, "LMP2 sans version : on demande laquelle");
}

function plan(): void {
  section("coach setup — plan borné et contexte");
  const svm: SvmFile = {
    header: { vehicle_class: "BMW M4 GT3", upgrade_setting: "", veh_path: "C:\\LMU\\Installed\\Vehicles\\BMW_M4\\1.0\\m4.veh" },
    sections: [
      { name: "GENERAL", params: [p("Notes", '""')] },
      { name: "REARWING", params: [p("RWSetting", "5", "5.0 deg")] },
      { name: "SUSPENSION", params: [p("RearAntiSwaySetting", "1", "P2"), p("FrontAntiSwaySetting", "3", "P4")] },
      { name: "CONTROLS", params: [p("TractionControlMapSetting", "8", "8"), p("TCPowerCutMapSetting", "7", "7"), p("TCSlipAngleMapSetting", "6", "Linked"), p("RearBrakeSetting", "0", "56:44")] },
    ],
  };
  const base = { kind: "captured" as const, name: "GT3_M4_Balanced_Spa", circuit: "Spa" };
  const bounds = [
    { key: "VM_REAR_WING", value: 5, min: 0, max: 7, text: "5.0 deg" },
    { key: "TRACTION_CONTROL", value: 8, min: 0, max: 10, text: "8" },
  ];
  const d = draftOf({ base, baseSvm: svm, bounds });
  const pl = draftPlan(d);
  const by = (l: string) => pl.find((c) => c.lever === l);
  eq(by("rearWing")?.applied, 1, "aileron 5 sur 0..6 : +1 au lieu de +2");
  eq(by("tc")?.applied, 1, "TC 8 sur 0..9 : +1 au lieu de +3");
  eq(by("rearArb")?.applied, -1, "barre AR à 1 : un seul cran vers 0");
  eq(by("rearBrake")?.applied, 0, "répartition déjà à 0 : rien");
  ok((by("tcCut")?.applied ?? 0) > 0, "TC Power cut monté avec le TC");
  ok(!by("tcSlip"), "TC Slip Angle « Linked » : pas touché");
  const patches = draftPatches(pl);
  const rw = patches.find((s) => s.name === "REARWING")?.params[0];
  eq(rw, { key: "RWSetting", value: "6", comment: null }, "valeur écrite = index borné, texte du jeu retiré");
  const ctx = coachSetupContext(d, LABELS);
  ok(ctx.includes("rearWing: index 5 → 6 (+1)") && ctx.includes("limited by the car's range"), "changements chiffrés et butée signalée");
  ok(ctx.includes(`the game's "GT3_M4_Balanced_Spa" setup (made by the game for this track)`) && ctx.includes("never invent"), "base neutre nommée, consigne de ne rien inventer");
  ok(ctx.includes("Already at the end of their range, unchanged: rearBrake"), "réglage en butée cité");

  const other = coachSetupContext(draftOf({ base: { ...base, circuit: "Monza" }, baseSvm: svm }), LABELS);
  ok(
    other.includes("made by the game for this track") && !other.includes("Monza"),
    "base décrite pour le circuit demandé, jamais celle d'un autre circuit (décision 2026-12-07)",
  );
  const noBase = coachSetupContext(draftOf({ status: "noBase" }), LABELS);
  ok(noBase.includes("NO neutral base") && noBase.includes("Do NOT give any setting") && noBase.includes("any other track"), "sans base neutre : seulement comment l'obtenir, ni réglage ni autre circuit");
  ok(coachSetupContext(draftOf({ status: "noCar", car: null }), LABELS).includes("ask which car") && coachSetupContext(draftOf({ status: "noCar", car: null }), LABELS).includes("Do NOT give any setting"), "sans voiture : on la demande, rien d'autre");
  eq(draftPlan(draftOf({ status: "noBase" })), [], "sans fichier : aucun plan");
  const note = coachSetupPendingNote(draftOf({ status: "noBase", car: "BMW M Hybrid", circuit: "Spa" }));
  ok(note.includes("The app CAN create") && note.includes("BMW M Hybrid on Spa") && note.includes("Do NOT say you cannot"), "suite d'une demande en attente : l'app sait faire, il manque la base");

  const fixedWing: SvmFile = { ...svm, sections: svm.sections.map((s) => (s.name === "REARWING" ? { ...s, params: [p("RWSetting", "0", "Standard")] } : s)) };
  ok(!draftPlan(draftOf({ base, baseSvm: fixedWing })).some((c) => c.lever === "rearWing"), "aileron « Standard » figé (Hypercar) : pas touché");
}

function neutral(): void {
  section("coach setup — base neutre du jeu");
  ok(isGameNeutralName("GT3_M4_Balanced_Spa") && isGameNeutralName("HY_BMW_LDF_Balanced_Monza.svm"), "noms des setups « Balanced » du jeu");
  ok(!isGameNeutralName("HY_BMW_LDF_Balanced_Monza_v2") && !isGameNeutralName("genesis spa tricky"), "config du pilote écartée (suffixe, autre nom)");
  ok(
    ["GT3_Vantage_Balanced_LongBeach", "GTE_Vantage_HDF_Balanced_LongBeach", "HY_A424_HDF_Balanced_LongBeach", "LMP2_Oreca07WEC_HDF_LongBeach", "LMP2_Oreca07ELMS_HDF_LongBeach", "LMP3_Adess_HDF_LongBeach"].every(isGameNeutralName),
    "noms relevés dans le jeu : LMP2 sans « Balanced », le kit aéro seul",
  );
  ok(!isGameNeutralName("LMP2_Oreca07ELMS_HDF_LongBeach_v2") && !isGameNeutralName("BMW M4 Coach Course"), "copie du pilote ou setup du Coach : pas une base");
  const entries = [
    { car: "BMW M4", circuit: "Spa", name: "GT3_M4_Balanced_Spa.svm", updated_at: "2026-09-01 10:00:00" },
    { car: "BMW M4", circuit: "Spa", name: "Mon setup qualif.svm", updated_at: "2026-12-01 10:00:00" },
    { car: "BMW M4", circuit: "Monza", name: "GT3_M4_Balanced_Monza.svm", updated_at: "2026-12-05 10:00:00" },
    { car: "Ferrari 296", circuit: "Spa", name: "GT3_296_Balanced_Spa.svm", updated_at: "2026-12-06 10:00:00" },
  ];
  const captured = [{ car: "BMW M4", car_class: "GT3", circuit: "Imola", name: "GT3_M4_Balanced_Imola", captured_at: "2026-12-07 09:00:00" }];
  eq(neutralCandidates("BMW M4", "Spa", entries, captured).map((x) => x.name), ["GT3_M4_Balanced_Spa", "GT3_M4_Balanced_Imola", "GT3_M4_Balanced_Monza"], "circuit demandé d'abord, puis la plus récente ; jamais la config du pilote ni une autre voiture");
  eq(neutralCandidates("BMW M4", "Sebring", entries, captured)[0]?.kind, "captured", "autre circuit : base gardée par l'app la plus récente");
  eq(neutralCandidates("Porsche 911", "Spa", entries, captured), [], "voiture sans base");

  // Les deux LMP2 portent le même nom de voiture : la classe départage, jamais la base de l'autre version.
  const lmp2 = [
    { car: "Oreca 07", circuit: "Spa", name: "LMP2_Oreca07_Balanced_Spa.svm", updated_at: "2026-12-06 10:00:00", content_json: JSON.stringify({ header: { vehicle_class: "Oreca_07 LMP2 WEC2025" }, sections: [] }) },
  ];
  const lmp2Cap = [{ car: "Oreca 07", car_class: "LMP2_ELMS", circuit: "Spa", name: "LMP2ELMS_Oreca07_Balanced_Spa", captured_at: "2026-12-05 10:00:00" }];
  eq(neutralCandidates("Oreca 07", "Spa", lmp2, lmp2Cap, "LMP2_ELMS").map((x) => x.name), ["LMP2ELMS_Oreca07_Balanced_Spa"], "LMP2 ELMS : seulement la base ELMS");
  eq(neutralCandidates("Oreca 07", "Spa", lmp2, lmp2Cap, "LMP2_WEC").map((x) => x.name), ["LMP2_Oreca07_Balanced_Spa"], "LMP2 WEC : seulement la base WEC");
  eq(carSpec("GT3"), null, "pas de version pour les autres classes");
  ok(sameCar("BMW M Hybrid V8", "BMW M Hybrid") && sameCar("Oreca 07 Gibson", "Oreca 07") && sameCar("BMW M4 LMGT3", "BMW M4"), "nom du catalogue = nom tiré des fichiers");
  ok(!sameCar("BMW M4", "BMW M Hybrid") && !sameCar("Porsche 963", "Porsche 911 GT3 R LMGT3"), "deux voitures différentes de la même marque");
  eq([classKey("LMGT3"), classKey("hyper"), classKey("LMP2 ELMS"), classKey("LMP2"), classKey("GTE")], ["GT3", "Hypercar", "LMP2_ELMS", "LMP2_WEC", "GTE"], "catégories normalisées");
  eq(neutralCandidates("BMW M Hybrid V8", "Spa", [], [{ car: "BMW M Hybrid", car_class: "Hypercar", circuit: "Spa", name: "HY_BMW_LDF_Balanced_Spa", captured_at: "2026-12-07 10:00:00" }], "Hypercar").length, 1, "base gardée retrouvée depuis le nom du catalogue");
}

export function run(): void {
  neutral();
  detection();
  profiles();
  cars();
  plan();
}
