/**
 * Suite « Atelier » (veille du 2026-10-20) : table des crans, audit IA,
 * profils, lecture d'un setup pour l'affichage, sonde d'équilibre (bilan au
 * box), découpe radio, événements de course, vigie de la plateforme, succès.
 */

import { section, eq, ok } from "../assert";
import type { LabLap, LiveData, SetupStats, RaceActivityRow, RecordOverviewRow, SetupEntry, SvmFile } from "@/lib/api";
import { garageDiffs, learnableEntries, learnFromRest, learnFromSvm, resolveIndex, topIndex, withResolvedIndices, type NotchTable } from "@/lib/setupNotches";
import { appliedDelta, applyChanges, editedPatches, leverState, restTop, unknownLevers } from "@/lib/setupAssistant";
import { sameVehicle, vehKey } from "@/lib/setupBounds";
import { FIXED } from "@/lib/setupNotches";
import { auditPatches, auditSettings, inertParams, parseAuditReply } from "@/lib/setupAudit";
import { planProfile, profileForStyle } from "@/lib/setupProfiles";
import { countFixed, displayOf, indexOf, isFixedParam, keyFigures, notesOf } from "@/lib/setupView";
import { analyzeBalance, frontTransferShare, carMatches, circuitMatches, type ProbeLap, type ProbeSample } from "@/lib/balanceProbe";
import { pickComboSetup } from "@/lib/useBoxDebrief";
import { findLoadedEntry, keyOfPath, loadedSetup, setupKey } from "@/lib/loadedSetup";
import { changedSinceDriven, localStampToEpoch, majorityType } from "@/lib/setupStats";
import { asciiFileName, safeSetupName, setAsciiSetupNames } from "@/lib/setupVersion";
import { radioWindowOpen, splitRadio } from "@/lib/engineer/radioSplit";
import { RaceEventTracker } from "@/lib/raceEvents";
import { platformWatch } from "@/lib/platformWatch";
import { evaluateAchievements, longestWeekStreak } from "@/lib/achievements";
import { buildCompareMessages, diffLines, diffThemes, lexiconText, MAX_DIFF_LINES, scopeText, shownValue } from "@/lib/setupCompareAi";
import { kiloProvider } from "@/lib/ai/providers/free";
import { diffIds, mixPatches, pickId } from "@/lib/setupMix";
import { RULES, compareByRules, isNeutralRule, isSetting, measure, ruleFor } from "@/lib/setupCompareRules";
import { driverInitials } from "@/lib/driverInitials";
import lab from "@/i18n/lab";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";

const p = (key: string, value: string, comment: string | null = null) => ({ key, value, comment });
const VEH = "C:\\LMU\\Installed\\Vehicles\\Ferrari_499P\\1.21\\499P.veh";

function svmOf(sections: SvmFile["sections"], veh = VEH, notes = ""): SvmFile {
  return {
    header: { vehicle_class: "Ferrari 499P Hypercar", upgrade_setting: "", veh_path: veh },
    sections: [{ name: "GENERAL", params: notes ? [p("Notes", `"${notes}"`)] : [] }, ...sections],
  };
}

function notches(): void {
  section("atelier — table des crans");
  const a = svmOf([
    { name: "REARWING", params: [p("RWSetting", "4", "5.0 deg")] },
    { name: "SUSPENSION", params: [p("FrontAntiSwaySetting", "3", "Detached")] },
  ]);
  const b = svmOf([{ name: "REARWING", params: [p("RWSetting", "6", "6.0 deg")] }]);
  const table: NotchTable = {};
  eq(learnFromSvm(table, a) + learnFromSvm(table, b), 3, "couples (index, affichage) appris sur deux fichiers");
  eq(learnFromSvm(table, b), 0, "rien de neuf la deuxième fois");
  eq(learnableEntries([{ source: "game" }, { source: "app" }]).map((e) => e.source), ["game"], "un fichier créé par l’app n’apprend rien");
  const e = table["REARWING.RWSetting"];
  eq(resolveIndex(e, "6.0 deg"), 6, "correspondance exacte");
  eq(resolveIndex(e, "7.0 deg"), 8, "graduation régulière (0,5° par cran)");
  eq(resolveIndex(e, "7.0 mm"), null, "autre unité : on ne devine pas");
  eq(resolveIndex(e, "7.2 deg"), null, "hors graduation : on ne devine pas");
  const dflt = svmOf([{ name: "REARWING", params: [p("RWSetting", "", "5.5 deg")] }]);
  const r = withResolvedIndices(dflt, table);
  eq(r.svm.sections[1].params[0].value, "5", "réglage « par défaut » : index retrouvé");
  ok(r.inferred.has("REARWING.RWSetting"), "signalé comme retrouvé");
  eq(indexOf(dflt.sections[1].params[0]), null, "le fichier d'origine n'est pas modifié");

  section("atelier — bornes du jeu");
  const bounds = [
    { key: "VM_REAR_WING", value: 4, min: 0, max: 12, text: "5.0 deg" },
    { key: "VM_FRONT_ANTISWAY", value: 3, min: 0, max: 8, text: "Detached" },
  ];
  const t2: NotchTable = {};
  ok(learnFromRest(t2, bounds, a), "deux accords, aucun désaccord : appris");
  eq(topIndex(t2["REARWING.RWSetting"]), 11, "12 crans : index 0 à 11");
  const other = [
    { key: "VM_REAR_WING", value: 4, min: 0, max: 12, text: "9.0 deg" },
    { key: "VM_FRONT_ANTISWAY", value: 3, min: 0, max: 8, text: "Detached" },
  ];
  ok(!learnFromRest({}, other, a), "même index, autre texte : c'est une autre voiture, refusé");
  ok(!learnFromRest({}, [bounds[0]], a), "un seul accord : refusé");
  section("atelier — réglages changés depuis l'enregistrement");
  const three = svmOf([
    { name: "REARWING", params: [p("RWSetting", "4", "5.0 deg")] },
    { name: "SUSPENSION", params: [p("FrontAntiSwaySetting", "3", "Detached"), p("RearAntiSwaySetting", "", "P2")] },
  ]);
  const same3 = [...bounds, { key: "VM_REAR_ANTISWAY", value: 2, min: 0, max: 8, text: "P2" }];
  eq(garageDiffs(three, same3), [], "rien n'a bougé");
  const moved = [{ key: "VM_REAR_WING", value: 6, min: 0, max: 12, text: "6.0 deg" }, ...same3.slice(1)];
  eq(garageDiffs(three, moved), [{ section: "REARWING", key: "RWSetting", saved: "5.0 deg", now: "6.0 deg" }], "aileron changé");
  const dfl = [...same3.slice(0, 2), { key: "VM_REAR_ANTISWAY", value: 4, min: 0, max: 8, text: "P4" }];
  eq(garageDiffs(three, dfl)?.map((d) => d.now), ["P4"], "réglage resté par défaut dans le fichier : comparé au texte");
  eq(garageDiffs(three, other), null, "même index, autre texte : autre voiture, pas de conclusion");
  eq(garageDiffs(three, moved.slice(0, 2)), null, "un seul accord : pas de conclusion");
  eq(garageDiffs(three, null), null, "pas de valeurs du garage");
  eq(restTop({ key: "x", value: 0, min: 0, max: 8, text: "" }), 7, "maxValue = nombre de crans → index max 7");
  const ls = leverState(dflt, "rearWing", null, table);
  eq([ls.values[0]?.index, ls.inferred], [5, true], "l'assistant voit l'aileron resté par défaut");
  eq(unknownLevers(dflt), ["rearWing"], "sans table : aileron présent mais cran inconnu (pas « non réglable »)");
  eq(unknownLevers(dflt, table), [], "avec la table : plus rien d'inconnu");
  eq(unknownLevers(svmOf([{ name: "CONTROLS", params: [p("TractionControlMapSetting", "", "N/A")] }])), [], "réglage figé : pas inconnu");
}

function audit(): void {
  section("atelier — audit IA (réponse validée)");
  const svm = svmOf([
    { name: "SUSPENSION", params: [p("FrontAntiSwaySetting", "0", "Detached"), p("RearAntiSwaySetting", "3", "60 N/mm")] },
    { name: "CONTROLS", params: [p("RearBrakeSetting", "20", "54.0:46.0"), p("TractionControlMapSetting", "5", "5")] },
  ]);
  const settings = auditSettings(svm, [{ key: "VM_REAR_ANTISWAY", value: 3, min: 0, max: 4, text: "60 N/mm" }]);
  ok(settings.some((s) => s.id === "SUSPENSION.RearAntiSwaySetting") && settings.some((s) => s.id === "CONTROLS.TractionControlMapSetting"), "réglages présents listés");
  ok(settings.some((s) => s.id === "SUSPENSION.FrontAntiSwaySetting"), "barre « Detached » : cran 0, réglable");
  const raw =
    'Voici :\n```json\n{"summary":"Arrière nerveux","changes":[' +
    '{"id":"SUSPENSION.FrontAntiSwaySetting","dir":-1,"steps":1,"reason":"déjà à 0"},' +
    '{"id":"SUSPENSION.RearAntiSwaySetting","dir":1,"steps":2,"reason":"butée"},' +
    '{"id":"SUSPENSION.RearAntiSwaySetting","dir":-1,"steps":1,"reason":"calmer l\'arrière"},' +
    '{"id":"SUSPENSION.RearAntiSwaySetting","dir":-1,"steps":1,"reason":"doublon"},' +
    '{"id":"magic","dir":1,"steps":1,"reason":"inconnu"},' +
    '{"id":"CONTROLS.TractionControlMapSetting","dir":1,"steps":3,"reason":"trop de crans"},' +
    '{"id":"controls.rearbrakesetting","dir":-1,"steps":1,"reason":"freinage stable"},' +
    '{"id":"CONTROLS.TractionControlMapSetting","dir":1,"steps":1,"reason":"motricité"}]}\n```';
  const r = parseAuditReply(raw, settings);
  eq(r?.summary, "Arrière nerveux", "JSON entouré de texte lu");
  eq(
    r?.changes.map((c) => `${c.id}${c.dir > 0 ? "+" : "-"}${c.steps}`),
    ["SUSPENSION.RearAntiSwaySetting-1", "CONTROLS.RearBrakeSetting-1", "CONTROLS.TractionControlMapSetting+1"],
    "butées, doublon, inconnu et 3 crans écartés ; casse de l'id tolérée",
  );
  eq(parseAuditReply("pas de JSON", settings), null, "réponse illisible → null");
  const words = parseAuditReply(
    '{"summary":"","changes":[{"id":"SUSPENSION.RearAntiSwaySetting","move":"Softer","steps":1,"reason":""},' +
      '{"id":"CONTROLS.RearBrakeSetting","move":"bias forward","dir":1,"steps":1,"reason":""},' +
      '{"id":"CONTROLS.TractionControlMapSetting","move":"stiffer","steps":1,"reason":"mot d\'un autre réglage"}]}',
    settings,
  );
  eq(words?.changes.map((c) => `${c.id}:${c.dir}`), ["SUSPENSION.RearAntiSwaySetting:-1", "CONTROLS.RearBrakeSetting:-1"], "le mot choisi fixe le sens (il prime sur dir) ; mot inconnu écarté");

  section("atelier — audit IA (tout ce qui se règle au garage)");
  const amg = svmOf([
    { name: "GENERAL", params: [p("FuelSetting", "88", "0.89"), p("CGHeightSetting", "0", "Non-adjustable")] },
    { name: "FRONTWING", params: [p("FWSetting", "0", "Standard")] },
    { name: "REARWING", params: [p("RWSetting", "7", "7.0 deg")] },
    { name: "BODYAERO", params: [p("WaterRadiatorSetting", "0", "Open"), p("BrakeDuctSetting", "1", "25mm")] },
    { name: "SUSPENSION", params: [p("LeftCasterSetting", "0", "12.7 deg"), p("FrontToeInSetting", "16", "0.000 deg")] },
    { name: "CONTROLS", params: [p("SteerLockSetting", "6", "536 (18) deg"), p("TCSetting", "0", "Available"), p("BrakeMigrationSetting", "0", " 0.0")] },
    { name: "ENGINE", params: [p("RevLimitSetting", "0", "7,800"), p("RegenerationMapSetting", "0", "0%"), p("EngineMixtureSetting", "1", "Race")] },
    { name: "DRIVELINE", params: [p("Gear1Setting", "0", "Fixed"), p("DiffPreloadSetting", "56", "86 Nm"), p("FrontDiffPowerSetting", "0", "0%"), p("RearSplitSetting", "0", "RWD")] },
    { name: "FRONTLEFT", params: [p("CamberSetting", "40", "-1.5 deg"), p("PressureSetting", "0", "136 kPa"), p("TenderSpringSetting", "0", "Standard"), p("CompoundSetting", "0", "100% Medium")] },
    { name: "FRONTRIGHT", params: [p("CamberSetting", "40", "-1.5 deg"), p("PressureSetting", "1", "137 kPa")] },
    { name: "BASIC", params: [p("Downforce", "0.5")] },
  ]);
  eq(
    auditSettings(amg).map((s) => s.id).sort(),
    [
      "BODYAERO.BrakeDuctSetting",
      "BODYAERO.WaterRadiatorSetting",
      "CONTROLS.SteerLockSetting",
      "DRIVELINE.DiffPreloadSetting",
      "ENGINE.EngineMixtureSetting",
      "FRONT.CamberSetting",
      "FRONTLEFT.PressureSetting",
      "FRONTRIGHT.PressureSetting",
      "REARWING.RWSetting",
      "SUSPENSION.FrontToeInSetting",
    ],
    "figé, stratégie, gomme, états, cran 0 non prouvé et hybride sur GT3 écartés ; paire au même cran fusionnée",
  );
  eq(
    parseAuditReply('{"summary":"","changes":[{"id":"SUSPENSION.FrontCamberSetting","move":"index down","steps":1,"reason":""}]}', auditSettings(amg))?.changes.map((c) => c.id),
    ["FRONT.CamberSetting"],
    "id mal recopié mais sans ambiguïté : retrouvé",
  );
  {
    // Carrossage : le sens d'index dépend de la voiture (BMW Hypercar : index plus haut = plus négatif).
    const cam = (sts: ReturnType<typeof auditSettings>) => sts.find((x) => x.id === "FRONT.CamberSetting");
    eq(cam(auditSettings(amg))?.opaque, true, "carrossage sans table des crans : sens inconnu, pas de mot « plus négatif »");
    const id = (sec: string) => `${sec}.CamberSetting`;
    const up = { displays: { "20": "-1.5 deg", "21": "-1.4 deg" } };
    const down = { displays: { "20": "-1.0 deg", "21": "-1.1 deg" } };
    const tbl = (e: typeof up) => ({ [id("FRONTLEFT")]: e, [id("FRONTRIGHT")]: e });
    eq(cam(auditSettings(amg, null, tbl(up)))?.down, "more negative camber", "valeur qui monte avec l'index : −1 = plus négatif");
    eq(cam(auditSettings(amg, null, tbl(down)))?.up, "more negative camber", "valeur qui descend avec l'index (BMW) : +1 = plus négatif");
  }
  for (const id of ["BODYAERO.BrakeDuctSetting", "BODYAERO.WaterRadiatorSetting"]) {
    const cool = auditSettings(amg).find((s) => s.id === id)!;
    ok(/more open/.test(cool.down) && /more closed/.test(cool.up) && !cool.opaque, `${id} : le cran 0 est ouvert, monter ferme`);
  }
  const pair = auditSettings(amg).find((s) => s.id === "FRONT.CamberSetting")!;
  eq(
    auditPatches([pair], [{ id: pair.id, dir: -1, steps: 1, reason: "" }]).map((s) => `${s.name}:${s.params[0].value}`),
    ["FRONTLEFT:39", "FRONTRIGHT:39"],
    "un cran sur la paire = les deux roues",
  );

  section("atelier — lignes sans effet (setup complet)");
  const fr = svmOf([
    { name: "GENERAL", params: [p("FuelSetting", "0", "121.0l"), p("NumPitstopsSetting", "0", "3")] },
    { name: "SUSPENSION", params: [
      p("FrontAntiSwaySetting", "0", "Détaché"), p("Front3rdSpringSetting", "0", "Détaché"), p("Front3rdSlowBumpSetting", "0", "1"),
      p("ChassisAdj00Setting", "4", "20%"), p("ChassisAdj01Setting", "0", "1"),
    ] },
    { name: "DRIVELINE", params: [p("FrontDiffPreloadSetting", "1", "1"), p("DiffPreloadSetting", "20", "125 Nm"), p("RearSplitSetting", "0", "0.0:100.0")] },
    { name: "FRONTLEFT", params: [p("SpringRubberSetting", "0", "Détaché"), p("PressureSetting", "10", "128 kPa")] },
  ]);
  eq(
    [...inertParams(fr)].sort(),
    ["DRIVELINE.FrontDiffPreloadSetting", "FRONTLEFT.SpringRubberSetting", "SUSPENSION.ChassisAdj01Setting", "SUSPENSION.Front3rdSlowBumpSetting", "SUSPENSION.Front3rdSpringSetting"],
    "« Détaché » (jeu en français), 3e ressort détaché, différentiel avant d'une propulsion « 0:100 », emplacement générique au cran 0",
  );
  ok(!inertParams(fr).has("SUSPENSION.FrontAntiSwaySetting"), "barre « Détaché » : un vrai cran, pas sans effet");
  ok(!inertParams(fr).has("GENERAL.NumPitstopsSetting"), "stratégie : jamais déclarée sans effet");
  const fitted = svmOf([{ name: "SUSPENSION", params: [p("Front3rdSpringSetting", "3", "90 N/mm"), p("Front3rdSlowBumpSetting", "2", "3")] }]);
  eq([...inertParams(fitted)], [], "3e ressort monté : ses amortisseurs comptent");
}

function profiles(): void {
  section("atelier — profils");
  const svm = svmOf([
    { name: "REARWING", params: [p("RWSetting", "10", "9.0 deg")] },
    { name: "SUSPENSION", params: [p("RearAntiSwaySetting", "1", "40 N/mm"), p("FrontAntiSwaySetting", "2", "80 N/mm")] },
    { name: "CONTROLS", params: [p("TractionControlMapSetting", "8", "8"), p("RearBrakeSetting", "0", "56.0:44.0")] },
  ]);
  const bounds = [
    { key: "VM_REAR_WING", value: 10, min: 0, max: 12, text: "9.0 deg" },
    { key: "TRACTION_CONTROL", value: 8, min: 0, max: 10, text: "8" },
  ];
  const plan = planProfile(svm, "beginner", false, bounds);
  const by = (l: string) => plan.find((c) => c.lever === l);
  eq([by("rearArb")?.wanted, by("rearArb")?.applied], [-2, -1], "barre AR à 1 : descendue d'un seul cran (butée 0)");
  eq(by("rearBrake")?.applied, 0, "répartition déjà à 0 : rien");
  eq(by("tc")?.applied, 1, "TC 8 sur 0..9 : +1 au lieu de +3");
  const wet = planProfile(svm, "stable", true, bounds);
  eq(wet.find((c) => c.lever === "rearWing")?.wanted, 4, "pluie cumulée au profil (1 + 3)");
  eq(wet.find((c) => c.lever === "rearWing")?.applied, 1, "bornée à l'index 11");
  eq(profileForStyle("aggressive"), "aggressive", "style agressif → Agressif");

  // Adaptation à la catégorie et au circuit
  const gt3 = { ...svmOf([
    { name: "REARWING", params: [p("RWSetting", "6", "11.0 deg")] },
    { name: "CONTROLS", params: [p("TractionControlMapSetting", "7", "7"), p("TCPowerCutMapSetting", "7", "7"), p("TCSlipAngleMapSetting", "7", "7"), p("AntilockBrakeSystemMapSetting", "6", "6 (Balanced)"), p("RearBrakeSetting", "25", "50.8:49.2"), p("BrakeMigrationSetting", "0", "0.0"), p("RegenerationMapSetting", "0", "0%")] },
  ]), header: { vehicle_class: "AMR_LMGT3 GT3 WEC2026", upgrade_setting: "", veh_path: VEH } };
  const g = planProfile(gt3, "beginner", false, null, undefined, { circuit: "Longbeach" });
  const gb = (l: string) => g.find((c) => c.lever === l);
  eq(g.slice(0, 5).map((c) => c.lever), ["tc", "tcCut", "tcSlip", "abs", "rearBrake"], "électronique et freinage en tête");
  eq(gb("abs")?.applied, 2, "GT3 : ABS 6 (Balanced) → 8 (Understeer), échelle 1-9 connue");
  eq(gb("tcSlip")?.applied, -1, "Slip Angle : un cran vers plus d'aide");
  eq([gb("tc")?.wanted, gb("tc")?.note], [4, "streetTrack"], "Long Beach : un cran de TC en plus, raison donnée");
  ok(!gb("brakeMigration") && !gb("regen"), "GT3 : ni migration ni régénération");
  const unnamed = { ...gt3, sections: gt3.sections.map((sec) => ({ ...sec, params: sec.params.map((x) => (x.key === "AntilockBrakeSystemMapSetting" ? p(x.key, "6", "6") : x)) })) };
  ok(!planProfile(unnamed, "beginner", false).some((c) => c.lever === "abs"), "carte ABS sans nom du jeu : sens inconnu, pas touchée");
  const hy = svmOf([
    { name: "REARWING", params: [p("RWSetting", "7", "P8")] },
    { name: "CONTROLS", params: [p("TractionControlMapSetting", "8", "8"), p("TCPowerCutMapSetting", "7", "7"), p("BrakeMigrationSetting", "1", "2.0% F"), p("RegenerationMapSetting", "8", "150kW")] },
  ]);
  const hb = [{ key: "VM_REGEN_LEVEL", value: 8, min: 0, max: 10, text: "150kW" }, { key: "VM_REAR_WING", value: 7, min: 0, max: 20, text: "P8" }];
  const h = planProfile(hy, "beginner", false, hb, undefined, { circuit: "Lemans" });
  const hbBy = (l: string) => h.find((c) => c.lever === l);
  eq([hbBy("tcCut")?.wanted, hbBy("tcCut")?.note], [1, "hypercarCut"], "Hypercar : Power cut retenu à un cran");
  eq(hbBy("brakeMigration")?.applied, -1, "Hypercar : migration vers 2.5 % F");
  eq([hbBy("regen")?.applied, hbBy("regen")?.note], [1, "regenMax"], "Hypercar : régénération au maximum connu (index 9)");
  eq([hbBy("rearWing")?.wanted, hbBy("rearWing")?.note], [1, "fastTrack"], "Le Mans : un cran d'aileron au plus");
  eq(planProfile(hy, "beginner", true, hb, undefined, { circuit: "Lemans" }).find((c) => c.lever === "rearWing")?.wanted, 5, "pluie : l'aileron reste prioritaire même sur circuit rapide");
  const sebring = planProfile(svmOf([{ name: "FRONTLEFT", params: [p("SpringSetting", "5", "150 N/mm")] }, { name: "REARLEFT", params: [p("SpringSetting", "5", "150 N/mm")] }]), "qualif", false, null, undefined, { circuit: "Sebring" });
  eq(sebring.map((c) => [c.lever, c.applied, c.note]), [["frontSprings", -1, "bumpyTrack"], ["rearSprings", -1, "bumpyTrack"]], "Sebring : ressorts assouplis d'un cran");
  // Règles en valeur : sens de l'index lu dans la table de la voiture, rien sans elle
  const wheels = svmOf([
    { name: "FRONTLEFT", params: [p("CamberSetting", "28", "-1.2 deg"), p("SlowBumpSetting", "7", "8")] },
    { name: "FRONTRIGHT", params: [p("CamberSetting", "28", "-1.2 deg"), p("SlowBumpSetting", "7", "8")] },
    { name: "SUSPENSION", params: [p("FrontToeInSetting", "14", "-0.12 deg"), p("RearToeInSetting", "20", "0.23 deg")] },
  ]);
  const tbl = {
    "FRONTLEFT.CamberSetting": { displays: { "20": "-1.0 deg", "28": "-1.2 deg" } },
    "FRONTRIGHT.CamberSetting": { displays: { "20": "-1.0 deg", "28": "-1.2 deg" } },
    "FRONTLEFT.SlowBumpSetting": { displays: { "0": "1 (tendre)", "5": "6", "7": "8" } },
    "FRONTRIGHT.SlowBumpSetting": { displays: { "0": "1 (tendre)", "5": "6", "7": "8" } },
    "SUSPENSION.FrontToeInSetting": { displays: { "14": "-0.12 deg", "15": "-0.06 deg" } },
    "SUSPENSION.RearToeInSetting": { displays: { "20": "0.23 deg", "21": "0.29 deg" } },
  };
  const q = planProfile(wheels, "qualif", false, null, tbl);
  eq([q.find((c) => c.lever === "frontCamber")?.applied, q.find((c) => c.lever === "frontCamber")?.physUp], [1, false], "qualif : carrossage plus négatif = index +1 sur cette voiture (20 = −1.0°, 28 = −1.2°)");
  eq(q.find((c) => c.lever === "frontToe")?.applied, -1, "qualif : avant plus ouvert = index −1");
  const w = planProfile(wheels, "race", true, null, tbl);
  eq([w.find((c) => c.lever === "frontCamber")?.applied, w.find((c) => c.lever === "slowBump")?.applied], [-1, -1], "pluie : carrossage moins négatif, compression lente plus souple");
  eq(planProfile(wheels, "beginner", false, null, tbl).find((c) => c.lever === "rearToe")?.applied, 1, "débutant : plus de pincement arrière");
  ok(!planProfile(wheels, "qualif", false).some((c) => ["frontCamber", "frontToe"].includes(c.lever)), "sans table : sens inconnu, rien proposé");
}

function view(): void {
  section("atelier — lecture du setup");
  const svm = svmOf(
    [
      { name: "CONTROLS", params: [p("RearBrakeSetting", "30", "53.0:47.0"), p("TractionControlMapSetting", "", "6"), p("AntilockBrakeSystemMapSetting", "0", "N/A")] },
      { name: "REARWING", params: [p("RWSetting", "", "7.0 deg")] },
      { name: "FRONTLEFT", params: [p("CamberSetting", "10", "Fixed")] },
    ],
    VEH,
    "Bonne base",
  );
  eq(keyFigures(svm).map((f) => `${f.id}=${f.value}`), ["brakeBias=53.0:47.0", "tc=6", "rearWing=7.0 deg"], "vraies clés LMU, valeur du garage, réglage figé écarté");
  ok(isFixedParam(p("X", "0", "N/A")) && isFixedParam(p("X", "0", "Non-adjustable")), "réglages figés reconnus");
  {
    const bare = svmOf([{ name: "CONTROLS", params: [p("RearBrakeSetting", "13", "")] }], VEH, "");
    eq(keyFigures(bare), [{ id: "brakeBias", value: "13", notch: true }], "cran sans libellé du garage (setup réécrit par le Coach) : signalé");
    ok(!keyFigures(svm)[0].notch, "libellé du garage présent : pas signalé");
  }
  eq(countFixed(svm), 2, "deux réglages figés");
  eq(displayOf(p("X", "4", null)), "4", "sans texte : valeur brute");
  eq(notesOf(svm), "Bonne base", "notes sans guillemets");
}

/** Tour synthétique : 3 virages (500 m lent, 1500 m rapide, 2500 m lent). */
function synthLap(frontEntryAt500: number): ProbeLap {
  const s: ProbeSample[] = [];
  for (let d = 0; d < 3000; d += 5) {
    const c = [500, 1500, 2500].find((x) => d >= x && d < x + 100);
    if (c == null) {
      s.push({ dist: d, speed: 250, throttle: 1, brake: 0, front: 0.2, rear: 0.2 });
      continue;
    }
    const k = d - c;
    const vMin = c === 1500 ? 200 : 90;
    const speed = vMin + Math.abs(k - 50) * 1.5;
    const before = k < 50;
    const front = c === 500 && before ? frontEntryAt500 : 2.5;
    s.push({ dist: d, speed, throttle: before ? 0 : k < 70 ? 0.3 : 0.8, brake: before ? 0.6 : 0, front, rear: 2.5 });
  }
  return { samples: s };
}

function balance(): void {
  section("atelier — sonde d'équilibre (bilan au box)");
  const r = analyzeBalance([synthLap(5), synthLap(4.8), synthLap(5.2)]);
  eq(r.laps, 3, "3 tours exploités");
  eq(r.worst && [r.worst.symptom, r.worst.phase, r.worst.regime, Math.round(r.worst.dist / 10) * 10], ["understeer", "entry", "slow", 550], "sous-virage à l'entrée du virage lent (apex à 550 m)");
  eq(analyzeBalance([synthLap(2.5), synthLap(2.5)]).worst, null, "voiture homogène : rien à corriger");
  eq(analyzeBalance([synthLap(5)]).worst, null, "un seul tour : pas de verdict");
  // Transfert de charge : 3 000 N à l'avant, 2 000 N à l'arrière = 60 % à l'avant.
  const turn = (o: Partial<ProbeSample>): ProbeLap => ({
    samples: Array.from({ length: 120 }, (_, i) => ({ dist: i, speed: 150, throttle: 0.2, brake: 0, front: 3, rear: 3, loads: [5000, 2000, 4500, 2500], ...o })),
  });
  eq(frontTransferShare([turn({})]), 60, "part du transfert prise par l'avant");
  eq(frontTransferShare([turn({ loads: [2000, 5000, 2500, 4500] })]), 60, "virage de l'autre côté : même part");
  eq(frontTransferShare([turn({ loads: undefined })]), null, "charges absentes : rien d'affiché");
  eq(frontTransferShare([turn({ loads: [5, 2, 4.5, 2.5] })]), null, "charges impossibles (autre unité) : rien d'affiché");
  eq(frontTransferShare([turn({ front: 0.2, rear: 0.2 })]), null, "ligne droite : ne compte pas");
  eq(frontTransferShare([turn({ loads: [5000, 2000, 2500, 4500] })]), null, "essieux en sens contraire (vibreur) : écarté");
  ok(circuitMatches("Sebring", "Sebring International Raceway"), "dossier circuit retrouvé dans le nom du circuit");
  ok(!circuitMatches("Monza", "Sebring International Raceway"), "autre circuit refusé");
  ok(carMatches("Ferrari 499P", ["AF Corse 499P #50"]), "modèle reconnu dans la livrée");
  ok(!carMatches("Porsche 963", ["AF Corse 499P #50"]), "autre voiture refusée");
  const entry = (id: number, car: string, circuit: string) => ({ id, car, circuit }) as SetupEntry;
  eq(pickComboSetup([entry(1, "Porsche 963", "Sebring"), entry(2, "Ferrari 499P", "Sebring"), entry(3, "Ferrari 499P", "Monza")], "Sebring International Raceway", ["AF Corse 499P #50"])?.id, 2, "dernier setup de la voiture sur ce circuit");
}

function radio(): void {
  section("atelier — réponse radio découpée");
  const text = "Ton pneu avant gauche chauffe trop. Réduis l'attaque en entrée de la chicane. Sur la ligne droite suivante, déplace la répartition d'un cran vers l'arrière ! Et garde ce rythme jusqu'au relais.";
  const parts = splitRadio(text, 80);
  ok(parts.length >= 3, "plusieurs morceaux");
  eq(parts.join(" "), text, "texte inchangé une fois recollé");
  ok(parts.every((x) => /[.!?]$/.test(x)), "coupé aux fins de phrase");
  const long = "a".repeat(200) + ".";
  eq(splitRadio(long, 80), [long], "une phrase trop longue reste entière");
  const tel = (o: Partial<LiveData["telemetry"]>) => ({ connected: true, paused: false, standings: [], telemetry: { speed_kmh: 250, throttle: 1, brake: 0, steering: 0, ...o } }) as unknown as LiveData;
  ok(radioWindowOpen(tel({})), "pleine charge, volant droit : ligne droite");
  ok(!radioWindowOpen(tel({ brake: 0.8 })), "au freinage : on attend");
  ok(radioWindowOpen(tel({ speed_kmh: 10, brake: 1 })), "à l'arrêt : tout de suite");
}

function events(): void {
  section("atelier — événements de course (widgets)");
  const tr = new RaceEventTracker();
  const frame = (o: { t: number; phase?: number; inPits?: boolean; pit?: number; laps?: number; last?: number; best?: number; finish?: number }) =>
    ({
      connected: true,
      paused: false,
      session: { track: "Spa", session: 10, game_phase: o.phase ?? 5, session_time: o.t },
      player: { total_laps: o.laps ?? 0, pit_state: o.pit ?? 0, finish_status: o.finish ?? 0, last_lap_time: o.last ?? 0, best_lap_time: o.best ?? 0, position: 3 },
      standings: [{ is_player: true, in_pits: o.inPits ?? false, vehicle_name: "Car" }],
    }) as unknown as LiveData;
  const kinds = (f: LiveData) => tr.push(f).map((e) => e.kind + (e.seconds != null ? `:${e.seconds}` : "") + (e.time != null ? `:${e.time}` : ""));
  eq(kinds(frame({ t: 0, phase: 4 })), [], "première trame : état pris sans rien dire");
  eq(kinds(frame({ t: 1, phase: 5 })), ["start"], "départ au vert");
  eq(kinds(frame({ t: 120, laps: 1, last: 119, best: 119 })), ["bestLap:119"], "meilleur tour de la session");
  tr.personalBest = 118;
  eq(kinds(frame({ t: 238, laps: 2, last: 117.5, best: 117.5 })), ["bestLap:117.5", "personalBest:117.5"], "record perso battu");
  eq(kinds(frame({ t: 300, laps: 2, inPits: true })), ["pitIn"], "entrée aux stands");
  kinds(frame({ t: 310, laps: 2, inPits: true, pit: 3 }));
  eq(kinds(frame({ t: 335.5, laps: 2, inPits: true, pit: 4 })), ["pitStop:25.5"], "arrêt avec sa durée");
  eq(kinds(frame({ t: 345, laps: 2 })), ["pitOut:45"], "sortie avec le temps dans la voie");
  eq(kinds(frame({ t: 400, laps: 3, last: 125, best: 117.5, finish: 1 })), ["checkered"], "damier, tour lent sans annonce");
  eq(kinds(frame({ t: 401, laps: 3, finish: 1 })), [], "chaque événement une seule fois");
}

function platform(): void {
  section("atelier — vigie de la plateforme");
  const lap = (n: number, duration: number, rear3rd: number, clean = true): LabLap => ({
    lap: n,
    start: n * 100,
    duration,
    clean,
    in_pits: false,
    abs_s: 0,
    tc_s: 0,
    front_3rd_max: 0.09,
    rear_3rd_max: rear3rd,
    ride_min: [0.02, 0.02, 0.02, 0.02],
    brake_front_max: 0.45,
    brake_rear_max: 0.42,
    lat_g_max: 1.9,
  });
  const w = platformWatch([lap(1, 101, 0.1), lap(2, 100, 0.1), lap(3, 101.5, 0.101), lap(4, 102, 0.099), lap(5, 101, 0.13), lap(6, 90, 0.2, false)]);
  eq(w.bestLap, 2, "référence = meilleur tour propre");
  eq(w.flags.map((f) => `${f.lap}:${f.metric}`), ["5:rear3rd"], "seul l'écart net au-dessus du bruit est signalé");
  eq(platformWatch([lap(1, 100, 0.1), lap(2, 101, 0.2)]).bestLap, null, "moins de 3 tours propres : rien");
}

function achievements(): void {
  section("atelier — succès");
  const day = 86400;
  const act = (d: number): RaceActivityRow => ({ timestamp: 1_700_000_000 + d * day, online: false });
  eq(longestWeekStreak([act(0), act(1), act(7), act(14), act(35)]), 3, "3 semaines de suite");
  const rec = (track: string, car: string, cls: string, sessions: number, improvements: number) =>
    ({ track, car, car_class: cls, sessions_count: sessions, improvements }) as RecordOverviewRow;
  const st = evaluateAchievements({
    totalLaps: 1200,
    totalLapsValid: 1100,
    drivingHours: 12.5,
    distanceKm: 900,
    races: 9,
    podiums: 1,
    wins: 0,
    onlineWins: 0,
    records: [rec("Spa", "499P", "Hypercar", 12, 8), rec("Monza", "499P", "Hypercar", 3, 3), rec("Spa", "M4", "GT3", 2, 1)],
    activity: [act(0), act(7)],
  });
  const g = (id: string) => st.find((s) => s.def.id === id)!;
  eq([g("laps").tier, g("laps").next], [2, 5000], "1200 tours : argent, or à 5000");
  eq(g("cleanRate").value, 91, "91 % de tours valides");
  eq(g("improvements").tier, 1, "12 records battus : bronze");
  eq(g("specialist").value, 1, "un combo roulé 10 sessions ou plus");
  eq([g("wins").tier, g("wins").progress], [0, 0], "aucune victoire");
}

function i18nKeys(): void {
  section("atelier — textes");
  const locales = { fr, en, es, de, it } as Record<string, Record<string, unknown>>;
  const keys = ["setups.qvKey", "setups.key.brakeBias", "setups.corner.ride", "setupDetail.notch", "setupDetail.showFixed_other", "setupAssistant.inferredHint"];
  const get = (o: unknown, k: string) => k.split(".").reduce<unknown>((a, x) => (a as Record<string, unknown> | undefined)?.[x], o);
  for (const [l, o] of Object.entries(locales)) ok(keys.every((k) => typeof get(o, k) === "string"), `clés de la page Setups présentes (${l})`);
  ok(Object.keys(lab).length === 7, "Atelier traduit en 7 langues, pt-PT compris (parité vérifiée par le typage)");
  ok(!/séance/i.test(JSON.stringify(lab.fr)), "« session », jamais « séance »");
}

function compareAi(): void {
  section("atelier — analyse IA d'une comparaison");
  eq(shownValue("12", "7.0 deg"), "7.0 deg", "valeur affichée par le jeu seule, sans index");
  eq(shownValue("2", "P3"), "P3", "« P3 » cité tel quel, jamais l'index 2");
  eq(shownValue("", "7.0 deg"), "7.0 deg (default notch)", "réglage resté par défaut");
  eq(shownValue("4", null), "notch 4", "sans valeur affichée : le cran, nommé comme tel");
  eq(shownValue("1", "Soft"), "Soft (notch 1)", "texte sans chiffre : cran gardé pour le sens");
  const diffs = [
    { name: "REARWING", params: [{ key: "RWSetting", value_a: "10", value_b: "12", comment_a: "6.0 deg", comment_b: "7.0 deg", is_diff: true }] },
    { name: "CONTROLS", params: [{ key: "TractionControlMapSetting", value_a: "5", value_b: "5", comment_a: "5", comment_b: "5", is_diff: false }] },
  ];
  const d = diffLines(diffs);
  eq([d.total, d.lines], [1, ["aero | [REARWING] RWSetting: A = 6.0 deg → B = 7.0 deg"]], "seuls les réglages différents, avec leur thème");
  const many = [{ name: "X", params: Array.from({ length: 250 }, (_, i) => ({ key: `K${i}`, value_a: "1", value_b: "2", comment_a: null, comment_b: null, is_diff: true })) }];
  eq([diffLines(many).total, diffLines(many).lines.length], [250, MAX_DIFF_LINES], "liste tronquée, total gardé");
  ok(diffLines(many.map((x) => ({ ...x, params: x.params.slice(0, 165) }))).lines.length === 165, "un vrai .svm (165 réglages) passe en entier");
  const side = (name: string, circuit: string) => ({ name: `${name}.svm`, car: "BMW M4", carClass: "GT3", circuit, setupType: "Course", bestLap: null, notes: null });
  const m = buildCompareMessages({ a: side("Gemini", "Monza"), b: side("Balanced", "Spa"), diffs, lang: "fr" });
  ok(m[0].content.includes("Write in French"), "réponse dans la langue de l'app");
  ok(m[0].content.includes("EVERY setting") && !m[0].content.includes("250 words"), "par défaut : chaque écart est expliqué");
  ok(buildCompareMessages({ a: side("A", "Spa"), b: side("B", "Spa"), diffs, lang: "fr", detail: "short" })[0].content.includes("250 words"), "résumé court toujours disponible");
  ok(m[1].content.includes("Setup A: \"Gemini\"") && m[1].content.includes("track folder Spa"), "les deux setups et leurs circuits");
  ok(m[1].content.includes("no linked session"), "pas de chrono inventé sans session liée");
  const bb = [{ name: "CONTROLS", params: [{ key: "RearBrakeSetting", value_a: "25", value_b: "20", comment_a: "52.5:47.5", comment_b: "52.0:48.0", is_diff: true }] }];
  const facts = buildCompareMessages({ a: side("A", "Spa"), b: side("B", "Spa"), diffs: bb, lang: "fr" })[1].content;
  ok(facts.includes("AUTHORITATIVE") && /Brake balance: 52\.5:47\.5 → 52\.0:48\.0\. Brake balance further back/.test(facts), "l'IA reçoit le sens de la répartition (vers l'arrière) calculé par les règles");
  ok(buildCompareMessages({ a: side("A", "Spa"), b: side("B", "Spa"), diffs: [], lang: "en" })[1].content.includes("identical"), "setups identiques : dit tel quel");
  // Périmètre : « comparaison limitée » seulement si voiture ou circuit diffèrent, avec les noms.
  const same = buildCompareMessages({ a: side("A", "Spa"), b: side("B", "spa "), diffs, lang: "fr" })[0].content;
  ok(!same.includes("NOT for the same") && !same.includes("therefore limited") && same.includes("same car (BMW M4) on the same track (Spa)"), "même voiture, même circuit : jamais « comparaison limitée »");
  ok(m[0].content.includes("A is for Monza, B is for Spa") && m[0].content.includes("comparison is therefore limited"), "circuits différents : dit précisément");
  eq(scopeText({ ...side("A", "Spa"), car: "Ferrari 499P" }, side("B", "Monza")), "The two setups are NOT for the same car and track: A is for Ferrari 499P on Spa, B is for BMW M4 on Monza. Say this first, in one sentence, and that the comparison is therefore limited.", "voiture et circuit différents");
  // Rubriques : seulement les thèmes qui ont un écart.
  const arbTc = [
    { name: "SUSPENSION", params: [{ key: "FrontAntiSwaySetting", value_a: "2", value_b: "4", comment_a: "P3", comment_b: "P5", is_diff: true }] },
    { name: "CONTROLS", params: [{ key: "TractionControlMapSetting", value_a: "5", value_b: "6", comment_a: "5", comment_b: "6", is_diff: true }] },
    { name: "REARWING", params: [{ key: "RWSetting", value_a: "10", value_b: "10", comment_a: "6.0 deg", comment_b: "6.0 deg", is_diff: false }] },
  ];
  eq(diffThemes(arbTc), ["anti-roll bars (mechanical balance)", "electronics (TC, ABS)"], "thèmes avec écart, ordre fixe");
  const sys = buildCompareMessages({ a: side("A", "Spa"), b: side("B", "Spa"), diffs: arbTc, lang: "fr" })[0].content;
  ok(sys.includes("ONLY for these themes, which each have at least one change: anti-roll bars (mechanical balance), electronics (TC, ABS).") && !/\baero\b/.test(sys), "pas de rubrique Aero sans écart aéro");
  ok(sys.includes("never write that something does not change"), "jamais de rubrique « rien ne change »");
  ok(buildCompareMessages({ a: side("A", "Spa"), b: side("B", "Spa"), diffs: arbTc, lang: "fr" })[1].content.includes("A = P3 → B = P5"), "valeurs affichées (P3 → P5), pas les index");
  ok(sys.includes("never write an index or notch number"), "consigne : citer la valeur affichée");
  // Lexique de dynamique dans la langue cible.
  ok(sys.includes("understeer = sous-virage") && sys.includes("anti-roll bar = barre antiroulis") && sys.includes("downforce = appui"), "lexique FR (sous-virage, pas « sous-dérivation »)");
  ok(lexiconText("es").includes("subviraje") && lexiconText("de-DE").includes("Untersteuern") && lexiconText("it").includes("sottosterzo"), "lexique ES/DE/IT");
  eq(lexiconText("en"), "", "anglais : pas de lexique");
  // Kilo : raisonnement coupé sur les appels courts, repli « low » puis sans option.
  const kb = kiloProvider.buildBody([{ role: "user", content: "x" }], "minimax/minimax-m3.1-flash:free", 1200) as Record<string, unknown>;
  eq(JSON.stringify(kb.reasoning), '{"effort":"none"}', "Kilo : raisonnement coupé sur appel court");
  const k1 = kiloProvider.fallbackBody?.(kb) as Record<string, unknown> | null;
  eq(JSON.stringify(k1?.reasoning), '{"effort":"low"}', "Kilo : « none » refusé → effort low");
  const k2 = kiloProvider.fallbackBody?.(k1) as Record<string, unknown> | null;
  ok(!!k2 && !("reasoning" in k2), "Kilo : « low » refusé → sans l'option");
  // Changé exprès (D-127) : raisonnement court pour les analyses aussi.
  eq(JSON.stringify((kiloProvider.buildBody([{ role: "user", content: "x" }], "m", 4000, true) as Record<string, unknown>).reasoning), '{"effort":"low"}', "Kilo : raisonnement court en streaming");
}

function compareRules(): void {
  section("atelier — comparaison par règles de dynamique");
  const P = (key: string, value_a: string, value_b: string, comment_a: string | null, comment_b: string | null) => ({ key, value_a, value_b, comment_a, comment_b, is_diff: true });
  eq(measure(P("RWSetting", "4", "6", "1.0 deg", "1.4 deg"), "number"), { dir: 1, steps: 2 }, "aileron : sens lu sur les degrés affichés");
  eq(measure(P("RearBrakeSetting", "25", "20", "52.5:47.5", "52.0:48.0"), "frontShare").dir, 1, "répartition 52.5 → 52.0 % à l'avant = plus vers l'arrière");
  eq(measure(P("CamberSetting", "22", "10", "-2.2 deg", "-1.0 deg"), "abs").dir, -1, "carrossage : moins de carrossage en valeur absolue");
  eq(measure(P("PressureSetting", "30", "0", "176 kPa", "136 kPa"), "number").dir, -1, "pression : kPa affichés");
  const diffs = [
    { name: "REARWING", params: [P("RWSetting", "4", "6", "1.0 deg", "1.4 deg")] },
    { name: "CONTROLS", params: [P("RearBrakeSetting", "25", "20", "52.5:47.5", "52.0:48.0"), P("TCSlipAngleMapSetting", "4", "7", "4", "7"), P("TCSetting", "0", "0", "Disponible", "Available")] },
    { name: "FRONTLEFT", params: [P("PressureSetting", "30", "0", "176 kPa", "136 kPa")] },
    { name: "FRONTRIGHT", params: [P("PressureSetting", "30", "0", "176 kPa", "136 kPa")] },
    { name: "SUSPENSION", params: [P("MysteryKnobSetting", "1", "2", "x", "y")] },
    { name: "GENERAL", params: [P("Notes", "", "", "\"a\"", "\"b\""), P("NumPitstopsSetting", "0", "1", "0", "1")] },
  ];
  const r = compareByRules(diffs);
  eq(r.changes.map((c) => c.id), ["rearWing", "frontPressure", "rearBrake", "tcSlip", "pitStrategy"], "écarts reconnus, rangés par thème ; langue du jeu et notes ignorées, stratégie d'arrêts gardée");
  eq(r.changes.find((c) => c.id === "frontPressure")?.sections, ["FRONTLEFT", "FRONTRIGHT"], "gauche et droite réunies en un seul écart");
  eq(r.changes.find((c) => c.id === "rearWing")?.effects, { uFast: 1, topSpeed: -1 }, "aileron arrière plus incliné : plus stable en courbe rapide, moins de vitesse de pointe");
  ok(isNeutralRule("toeOffset") && !isNeutralRule("rearWing"), "réglage au sens inconnu : décrit, sans effet compté");
  ok(!isNeutralRule("tcSlip") && (r.changes.find((c) => c.id === "tcSlip")?.effects.traction ?? 0) < 0, "TC Slip Angle monté : moins d'aide à la motricité (sens des guides LMU)");
  eq(r.others.map((o) => o.key), ["MysteryKnobSetting"], "réglage sans règle : listé à part");
  const brake = r.trends.find((t) => t.axis === "brakeStab");
  ok(!!brake && brake.score < 0 && brake.by[0] === "rearBrake", "bilan : freinage moins stable, à cause de la répartition");
  const top = r.trends.find((t) => t.axis === "topSpeed");
  ok(!!top && top.score < 0 && top.by.includes("rearWing"), "bilan : moins de vitesse de pointe (aileron)");
  ok(r.preferB.length > 0 && r.preferB.length <= 4, "traits pour « choisis A / B » (4 au plus)");
  eq(compareByRules([]).changes.length, 0, "setups identiques : rien");

  // Setup mixte : copie de A + réglages choisis de B (valeur et texte du garage de B).
  const mix = [
    { name: "REARWING", params: [P("RWSetting", "4", "6", "1.0 deg", "1.4 deg"), { ...P("FWSetting", "0", "0", "Std", "Std"), is_diff: false }] },
    { name: "FRONTLEFT", params: [P("PressureSetting", "30", "0", "176 kPa", "136 kPa"), P("CamberSetting", "22", "10", "-2.2 deg", "-1.0 deg")] },
  ];
  eq(diffIds(mix[0]), ["REARWING|RWSetting"], "seuls les réglages différents se choisissent");
  eq(mixPatches(mix, new Set([pickId("FRONTLEFT", "CamberSetting")])), [{ name: "FRONTLEFT", params: [{ key: "CamberSetting", value: "10", comment: "-1.0 deg" }] }], "seul le réglage choisi est repris de B");
  eq(mixPatches(mix, new Set()), [], "rien de choisi : rien à écrire");

  // Édition manuelle : seul ce qui a changé part, sans texte périmé.
  const before = [
    { name: "REARWING", params: [p("RWSetting", "4", "5.0 deg"), p("FWSetting", "2", "1.0 deg")] },
    { name: "FRONTLEFT", params: [p("CamberSetting", "22", "-2.2 deg")] },
  ];
  const edited = structuredClone(before);
  edited[0].params[0].value = "5";
  eq(editedPatches(before, edited), [{ name: "REARWING", params: [{ key: "RWSetting", value: "5", comment: null }] }], "édition : le réglage changé, texte retiré");
  eq(editedPatches(before, structuredClone(before)), [], "rien de changé : rien à écrire");

  // Chaque règle a un nom et ses textes dans l'Atelier (les 13 leviers des profils réutilisent lab.profiles.why).
  const fr = lab.fr as unknown as { cmp: { name: Record<string, string>; fx: Record<string, Record<string, string>> }; profiles: { why: Record<string, unknown> } };
  const missing = [...new Set(RULES.map((x) => x.id))].filter((id) => {
    if (!fr.cmp.name[id]) return true;
    if (isNeutralRule(id)) return !fr.cmp.fx[id]?.changed;
    return !(fr.profiles.why[id] || (fr.cmp.fx[id]?.up && fr.cmp.fx[id]?.down));
  });
  eq(missing, [], "chaque règle a son nom et ses textes");

  // Couverture : chaque réglage rencontré dans les vrais fichiers .svm a une règle.
  const REAL_KEYS: [string, string][] = [["BASIC", "Balance"], ["BASIC", "Custom"], ["BASIC", "Downforce"], ["BASIC", "Gearing"], ["BASIC", "Ride"], ["BODYAERO", "BrakeDuctRearSetting"], ["BODYAERO", "BrakeDuctSetting"], ["BODYAERO", "OilRadiatorSetting"], ["BODYAERO", "WaterRadiatorSetting"], ["CONTROLS", "ABSSetting"], ["CONTROLS", "AntilockBrakeSystemMapSetting"], ["CONTROLS", "BrakeMigrationSetting"], ["CONTROLS", "BrakePressureSetting"], ["CONTROLS", "HandbrakePressSetting"], ["CONTROLS", "HandfrontbrakePressSetting"], ["CONTROLS", "RearBrakeSetting"], ["CONTROLS", "SteerLockSetting"], ["CONTROLS", "TCPowerCutMapSetting"], ["CONTROLS", "TCSetting"], ["CONTROLS", "TCSlipAngleMapSetting"], ["CONTROLS", "TractionControlMapSetting"], ["DRIVELINE", "DiffCoastSetting"], ["DRIVELINE", "DiffPowerSetting"], ["DRIVELINE", "DiffPreloadSetting"], ["DRIVELINE", "DiffPumpSetting"], ["DRIVELINE", "FinalDriveSetting"], ["DRIVELINE", "FrontDiffCoastSetting"], ["DRIVELINE", "FrontDiffPowerSetting"], ["DRIVELINE", "FrontDiffPreloadSetting"], ["DRIVELINE", "FrontDiffPumpSetting"], ["DRIVELINE", "Gear1Setting"], ["DRIVELINE", "Gear2Setting"], ["DRIVELINE", "Gear3Setting"], ["DRIVELINE", "Gear4Setting"], ["DRIVELINE", "Gear5Setting"], ["DRIVELINE", "Gear6Setting"], ["DRIVELINE", "Gear7Setting"], ["DRIVELINE", "GearAutoDownShiftSetting"], ["DRIVELINE", "GearAutoUpShiftSetting"], ["DRIVELINE", "RatioSetSetting"], ["DRIVELINE", "RearSplitSetting"], ["DRIVELINE", "ReverseSetting"], ["ENGINE", "ElectricMotorMapSetting"], ["ENGINE", "EngineBoostSetting"], ["ENGINE", "EngineBrakingMapSetting"], ["ENGINE", "EngineMixtureSetting"], ["ENGINE", "RegenerationMapSetting"], ["ENGINE", "RevLimitSetting"], ["FRONTLEFT", "BrakeDiscSetting"], ["FRONTLEFT", "BrakePadSetting"], ["FRONTLEFT", "CamberSetting"], ["FRONTLEFT", "CompoundSetting"], ["FRONTLEFT", "FastBumpSetting"], ["FRONTLEFT", "FastReboundSetting"], ["FRONTLEFT", "PackerSetting"], ["FRONTLEFT", "PressureSetting"], ["FRONTLEFT", "RideHeightSetting"], ["FRONTLEFT", "SlowBumpSetting"], ["FRONTLEFT", "SlowReboundSetting"], ["FRONTLEFT", "SpringRubberSetting"], ["FRONTLEFT", "SpringSetting"], ["FRONTLEFT", "TenderSpringSetting"], ["FRONTLEFT", "TenderTravelSetting"], ["FRONTRIGHT", "BrakeDiscSetting"], ["FRONTRIGHT", "BrakePadSetting"], ["FRONTRIGHT", "CamberSetting"], ["FRONTRIGHT", "CompoundSetting"], ["FRONTRIGHT", "FastBumpSetting"], ["FRONTRIGHT", "FastReboundSetting"], ["FRONTRIGHT", "PackerSetting"], ["FRONTRIGHT", "PressureSetting"], ["FRONTRIGHT", "RideHeightSetting"], ["FRONTRIGHT", "SlowBumpSetting"], ["FRONTRIGHT", "SlowReboundSetting"], ["FRONTRIGHT", "SpringRubberSetting"], ["FRONTRIGHT", "SpringSetting"], ["FRONTRIGHT", "TenderSpringSetting"], ["FRONTRIGHT", "TenderTravelSetting"], ["FRONTWING", "FWSetting"], ["GENERAL", "CGHeightSetting"], ["GENERAL", "CGRearSetting"], ["GENERAL", "CGRightSetting"], ["GENERAL", "FuelCapacitySetting"], ["GENERAL", "FuelSetting"], ["GENERAL", "Notes"], ["GENERAL", "NumPitstopsSetting"], ["GENERAL", "Pitstop1Setting"], ["GENERAL", "Pitstop2Setting"], ["GENERAL", "Pitstop3Setting"], ["GENERAL", "Symmetric"], ["GENERAL", "VirtualEnergySetting"], ["GENERAL", "WedgeSetting"], ["LEFTFENDER", "FenderFlareSetting"], ["REARLEFT", "BrakeDiscSetting"], ["REARLEFT", "BrakePadSetting"], ["REARLEFT", "CamberSetting"], ["REARLEFT", "CompoundSetting"], ["REARLEFT", "FastBumpSetting"], ["REARLEFT", "FastReboundSetting"], ["REARLEFT", "PackerSetting"], ["REARLEFT", "PressureSetting"], ["REARLEFT", "RideHeightSetting"], ["REARLEFT", "SlowBumpSetting"], ["REARLEFT", "SlowReboundSetting"], ["REARLEFT", "SpringRubberSetting"], ["REARLEFT", "SpringSetting"], ["REARLEFT", "TenderSpringSetting"], ["REARLEFT", "TenderTravelSetting"], ["REARRIGHT", "BrakeDiscSetting"], ["REARRIGHT", "BrakePadSetting"], ["REARRIGHT", "CamberSetting"], ["REARRIGHT", "CompoundSetting"], ["REARRIGHT", "FastBumpSetting"], ["REARRIGHT", "FastReboundSetting"], ["REARRIGHT", "PackerSetting"], ["REARRIGHT", "PressureSetting"], ["REARRIGHT", "RideHeightSetting"], ["REARRIGHT", "SlowBumpSetting"], ["REARRIGHT", "SlowReboundSetting"], ["REARRIGHT", "SpringRubberSetting"], ["REARRIGHT", "SpringSetting"], ["REARRIGHT", "TenderSpringSetting"], ["REARRIGHT", "TenderTravelSetting"], ["REARWING", "RWSetting"], ["RIGHTFENDER", "FenderFlareSetting"], ["SUSPENSION", "ChassisAdj00Setting"], ["SUSPENSION", "ChassisAdj01Setting"], ["SUSPENSION", "ChassisAdj02Setting"], ["SUSPENSION", "ChassisAdj03Setting"], ["SUSPENSION", "ChassisAdj04Setting"], ["SUSPENSION", "ChassisAdj05Setting"], ["SUSPENSION", "ChassisAdj06Setting"], ["SUSPENSION", "ChassisAdj07Setting"], ["SUSPENSION", "ChassisAdj08Setting"], ["SUSPENSION", "ChassisAdj09Setting"], ["SUSPENSION", "ChassisAdj10Setting"], ["SUSPENSION", "ChassisAdj11Setting"], ["SUSPENSION", "Front3rdFastBumpSetting"], ["SUSPENSION", "Front3rdFastReboundSetting"], ["SUSPENSION", "Front3rdPackerSetting"], ["SUSPENSION", "Front3rdSlowBumpSetting"], ["SUSPENSION", "Front3rdSlowReboundSetting"], ["SUSPENSION", "Front3rdSpringSetting"], ["SUSPENSION", "Front3rdTenderSpringSetting"], ["SUSPENSION", "Front3rdTenderTravelSetting"], ["SUSPENSION", "FrontAntiSwaySetting"], ["SUSPENSION", "FrontToeInSetting"], ["SUSPENSION", "FrontToeOffsetSetting"], ["SUSPENSION", "FrontWheelTrackSetting"], ["SUSPENSION", "LeftCasterSetting"], ["SUSPENSION", "LeftTrackBarSetting"], ["SUSPENSION", "Rear3rdFastBumpSetting"], ["SUSPENSION", "Rear3rdFastReboundSetting"], ["SUSPENSION", "Rear3rdPackerSetting"], ["SUSPENSION", "Rear3rdSlowBumpSetting"], ["SUSPENSION", "Rear3rdSlowReboundSetting"], ["SUSPENSION", "Rear3rdSpringSetting"], ["SUSPENSION", "Rear3rdTenderSpringSetting"], ["SUSPENSION", "Rear3rdTenderTravelSetting"], ["SUSPENSION", "RearAntiSwaySetting"], ["SUSPENSION", "RearToeInSetting"], ["SUSPENSION", "RearToeOffsetSetting"], ["SUSPENSION", "RearWheelTrackSetting"], ["SUSPENSION", "RightCasterSetting"], ["SUSPENSION", "RightTrackBarSetting"]];
  const uncovered = REAL_KEYS.filter(([sec, key]) => isSetting(key) && !ruleFor(sec, key)).map(([sec, key]) => `${sec}.${key}`);
  eq(uncovered, [], `les ${REAL_KEYS.length} réglages des vrais fichiers ont tous une règle`);
}

function initials(): void {
  section("classements — initiales (pilote sans avatar)");
  eq(driverInitials("Pierre Maria"), "PM", "prénom et nom");
  eq(driverInitials("Alain Van Hoecke"), "AH", "première et dernière partie");
  eq(driverInitials("Kontos"), "KO", "un seul mot : deux lettres");
  eq(driverInitials("pierrick_grazzini"), "PG", "séparateurs de pseudo, majuscules");
  eq(driverInitials("élodie Öz"), "ÉÖ", "lettres accentuées");
  eq(driverInitials("  "), "", "nom vide");
  eq(driverInitials(null), "", "anonyme");
}

function loaded(): void {
  section("atelier — setup chargé reconnu en piste");
  const BS = String.fromCharCode(92);
  eq(setupKey("Spa", "Ma Base V3.svm"), `spa${BS}ma base v3`, "clé dossier + fichier, sans .svm, minuscules");
  eq(setupKey(null, "GT3_Balanced"), "gt3_balanced", "setup sans dossier");
  const p = ["C:", "Steam", "Le Mans Ultimate", "UserData", "player", "Settings", "Spa", "Ma Base V3.svm"].join(BS);
  eq(keyOfPath(p), `spa${BS}ma base v3`, "clé depuis le chemin du fichier");
  eq(keyOfPath("D:/LMU/UserData/player/Settings/Racine.svm"), "racine", "fichier à la racine de Settings");
  eq(keyOfPath(["C:", "x", "Base.svm"].join(BS)), null, "hors Settings : rien");
  const entry = (id: number, path: string) => ({ id, svm_path: path }) as SetupEntry;
  const all = [entry(1, p.replace("Ma Base V3", "Autre")), entry(2, p)];
  const setup = { name: `Spa${BS}Ma Base V3`, folder: "Spa", file: "Ma Base V3", unsaved: true, track_folder: null, veh_file: null, car: null };
  eq(findLoadedEntry(all, setup)?.id, 2, "le fichier chargé, pas le plus récent");
  eq(findLoadedEntry(all, { ...setup, folder: null }), null, "setup intégré au jeu : aucun fichier");
  const rest = (state: string) => ({ setup: { state, age_ms: 0, data: setup } }) as unknown as LiveData["rest"];
  eq(loadedSetup(rest("fresh"))?.fresh, true, "lu à l'instant");
  eq(loadedSetup(rest("stale"))?.fresh, false, "dernière lecture gardée (garage)");
  eq(loadedSetup(rest("absent")), null, "rien lu : rien affiché");
  eq(loadedSetup(null), null, "pas de pont REST");
}

function drivenStats(): void {
  section("atelier — chiffres par setup, publication, noms ASCII");
  const st = (o: Partial<SetupStats>) => ({ laps: 0, race_laps: 0, quali_laps: 0, practice_laps: 0, last_driven: null, ...o }) as SetupStats;
  eq(majorityType(st({ quali_laps: 6, race_laps: 2 })), "Qualif", "surtout en qualif : Qualif");
  eq(majorityType(st({ race_laps: 9, quali_laps: 1, practice_laps: 30 })), "Course", "les essais ne décident pas");
  eq(majorityType(st({ practice_laps: 12 })), null, "essais seulement : type gardé");
  eq(majorityType(null), null, "jamais roulé");
  const at = localStampToEpoch("2026-10-22 18:30:00");
  ok(at != null && new Date(at * 1000).getHours() === 18, "horodatage local du fichier");
  eq(localStampToEpoch("hier"), null, "date illisible");
  eq(changedSinceDriven("2026-10-22 18:30:00", st({ last_driven: at! + 120 })), false, "fichier sauvé avant le dernier tour");
  eq(changedSinceDriven("2026-10-22 18:30:00", st({ last_driven: at! - 30 })), false, "marge d'une minute");
  eq(changedSinceDriven("2026-10-22 18:30:00", st({ last_driven: at! - 3600 })), true, "réenregistré après le dernier tour");
  eq(changedSinceDriven("2026-10-22 18:30:00", null), false, "jamais roulé : rien à signaler");
  eq(asciiFileName("Base sèche · Qualif"), "Base seche - Qualif", "accents et point médian");
  eq(asciiFileName("Spa (Ève Cœur)"), "Spa (Eve Coeur)", "ligatures");
  eq(asciiFileName("Straße – Pluie’s V2"), "Strasse - Pluie's V2", "ß, tiret long, apostrophe courbe");
  eq(asciiFileName("Setup 🚀  rapide"), "Setup rapide", "emoji retiré");
  eq(asciiFileName("日本"), "Setup", "rien de lisible : Setup");
  eq(safeSetupName("Été.v2"), "Ete v2", "nom sûr en ASCII par défaut");
  setAsciiSetupNames(false);
  eq(safeSetupName("Été.v2"), "Été v2", "réglage coupé : ancien comportement");
  setAsciiSetupNames(true);
}

function auditFixes(): void {
  section("atelier — audit des setups (voiture exacte, butées par roue, noms libres)");
  eq(vehKey("C:\\LMU\\Installed\\Vehicles\\ORECA_07\\1.31\\ORECA07_WEC.VEH"), "oreca_07/oreca07_wec", "VEH du .svm : dossier/fichier");
  eq(vehKey("ORECA_07/1.31/ORECA07_ELMS.VEH"), "oreca_07/oreca07_elms", "vehFile du jeu : même clé");
  eq(sameVehicle("ORECA_07/1.31/ORECA07_ELMS.VEH", "C:\\x\\Vehicles\\ORECA_07\\1.31\\ORECA07_WEC.VEH"), false, "deux LMP2 « Oreca 07 » : pas les mêmes bornes");
  eq(sameVehicle("ORECA_07/1.41/ORECA07_WEC.VEH", "C:\\x\\Vehicles\\ORECA_07\\1.31\\ORECA07_WEC.VEH"), true, "même voiture, autre version du jeu");
  eq(sameVehicle(null, "x.veh"), null, "fichier inconnu : on retombe sur le nom");
  // Butée commune = celle de l'AV (11 crans) : la roue AR à 15 n'y est pas ramenée.
  const vals = [
    { section: "FRONTLEFT", key: "SlowBumpSetting", index: 9, display: "" },
    { section: "REARLEFT", key: "SlowBumpSetting", index: 15, display: "" },
  ];
  const up = applyChanges([{ values: vals, delta: 2, max: 10 }]);
  const val = (sec: string) => up.find((x) => x.name === sec)?.params[0]?.value;
  eq([val("FRONTLEFT"), val("REARLEFT")], ["10", "15"], "+2 près de la butée : AV bornée à 10, AR gardée à 15");
  eq(appliedDelta(up, vals), 1, "la note dit +1 (un seul cran écrit), pas +2");
  const down = applyChanges([{ values: vals, delta: -1, max: 10 }]);
  eq(down.find((x) => x.name === "REARLEFT")?.params[0]?.value, "14", "−1 sur la roue AR au-delà de la butée commune : 14");
  ok(FIXED.test("nicht einstellbar") && FIXED.test("Non réglable") && FIXED.test("Non regolabile"), "réglage figé reconnu dans les langues du jeu");
}

export function run(): void {
  loaded();
  drivenStats();
  notches();
  audit();
  profiles();
  view();
  balance();
  radio();
  events();
  platform();
  achievements();
  compareAi();
  compareRules();
  auditFixes();
  initials();
  i18nKeys();
}
