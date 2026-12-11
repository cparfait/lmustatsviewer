/**
 * Suite « Garage » : clés `.svm` → libellés, onglets et rubriques du garage de
 * LMU (`src/lib/setupParams.ts`, textes dans `src/i18n/garage.ts`).
 */

import { section, eq, ok } from "../assert";
import { basicGarage, classifyParam, garageCarOf, garageLines, garageParam, groupByGarage, paramLabel } from "@/lib/setupParams";
import { isFixedParam } from "@/lib/setupView";
import garage from "@/i18n/garage";

const LANGS = ["fr", "en", "es", "de", "it", "pt"] as const;

function layout(): void {
  section("Garage — vue façon jeu (lignes, colonnes, Basique)");
  type P = { key: string; v: string };
  const corner = (name: string, extra: P[] = []) => ({ name, params: [{ key: "SpringSetting", v: "1" }, { key: "CompoundSetting", v: "M" }, { key: "PressureSetting", v: "128" }, ...extra] });
  const svm = [
    { name: "SUSPENSION", params: [{ key: "Front3rdSpringSetting", v: "D" }, { key: "Front3rdSlowBumpSetting", v: "1" }] },
    corner("FRONTLEFT"),
    corner("FRONTRIGHT"),
    corner("REARLEFT"),
    corner("REARRIGHT"),
    { name: "CONTROLS", params: [{ key: "TractionControlMapSetting", v: "7" }, { key: "RearBrakeSetting", v: "52:48" }] },
    { name: "GENERAL", params: [{ key: "FuelCapacitySetting", v: "121" }] },
    { name: "REARWING", params: [{ key: "RWSetting", v: "70" }] },
  ];
  const blocks = groupByGarage(svm, (p) => p.key, "fr");
  const front = blocks.find((b) => b.tab === "suspension")!.groups.find((g) => g.group === "front")!;
  const { cols, lines } = garageLines(front.rows, (r) => r.key === "Front3rdSpringSetting");
  eq(cols, ["left", "third", "right"], "suspension avant : colonnes gauche / 3e ressort / droite");
  eq(lines.map((l) => [l.base, [...l.cells.keys()]]), [["Compression de ressort", ["left", "third", "right"]]], "une seule ligne « Compression de ressort », trois cases");
  const rear = blocks.find((b) => b.tab === "suspension")!.groups.find((g) => g.group === "rear")!;
  eq(garageLines(rear.rows, () => false).cols, ["left", "right"], "pas de 3e ressort à l'arrière : pas de colonne");
  const dampers = blocks.find((b) => b.tab === "dampers")!.groups[0];
  eq(garageLines(dampers.rows, () => true).lines.every((l) => l.inert), true, "ligne dont toutes les cases sont sans effet : grisée");
  const engine = blocks.find((b) => b.tab === "drivetrain")!.groups.find((g) => g.group === "engine")!;
  eq(garageLines(engine.rows, () => false).cols, [], "Moteur : lignes simples, sans colonnes");
  eq(
    basicGarage(blocks).map((b) => [b.id, b.rows.map((r) => r.key)]),
    [
      ["fuel", ["FuelCapacitySetting"]],
      ["tyresFront", ["CompoundSetting", "CompoundSetting", "PressureSetting", "PressureSetting"]],
      ["tyresRear", ["CompoundSetting", "CompoundSetting", "PressureSetting", "PressureSetting"]],
      ["electronics", ["TractionControlMapSetting", "RearBrakeSetting"]],
      ["aero", ["RWSetting"]],
    ],
    "Basique : carburant, gommes et pressions par essieu, électronique, aileron",
  );

  section("Garage — adapté à la classe");
  eq(garageCarOf({ vehicle_class: "NASCAR", veh_path: "Camaro_ZL1_2023" }, "Chevrolet Camaro ZL1"), { nascar: true, hybrid: false }, "Camaro : NASCAR");
  eq(garageCarOf({ vehicle_class: "Hypercar" }, "Ferrari 499P"), { nascar: false, hybrid: true }, "Hypercar : hybride");
  eq(garageCarOf({ vehicle_class: "LMGT3" }, "Porsche 911 GT3 R"), { nascar: false, hybrid: false }, "GT3 : ni l'un ni l'autre");
  eq(garageParam("SUSPENSION", "ChassisAdj00Setting", "fr", { nascar: true }).base, "Ackermann", "NASCAR : ajustement du châssis 0 = Ackermann");
  eq(garageParam("SUSPENSION", "ChassisAdj00Setting", "fr").base, "Ajustement du châssis 0", "autre voiture : nom générique");
  eq(garageParam("SUSPENSION", "ChassisAdj01Setting", "fr", { nascar: true }).base, "Ajustement du châssis 1", "NASCAR : les autres restent numérotés");
  const hy = groupByGarage(
    [
      { name: "ENGINE", params: [{ key: "RegenerationMapSetting" }, { key: "ElectricMotorMapSetting" }] },
      { name: "CONTROLS", params: [{ key: "TractionControlMapSetting" }] },
      { name: "SUSPENSION", params: [{ key: "ChassisAdj00Setting" }] },
    ],
    (p) => p.key,
    "fr",
  );
  eq(basicGarage(hy, { hybrid: true }).find((b) => b.id === "electronics")?.rows.map((r) => r.key), ["TractionControlMapSetting", "RegenerationMapSetting", "ElectricMotorMapSetting"], "Hypercar : recharge et moteur électrique dans Basique");
  eq(basicGarage(hy).find((b) => b.id === "electronics")?.rows.map((r) => r.key), ["TractionControlMapSetting"], "non hybride : pas de recharge dans Basique");
  eq(basicGarage(hy, { nascar: true }).find((b) => b.id === "chassis")?.rows.map((r) => r.key), ["ChassisAdj00Setting"], "NASCAR : Ackermann dans Basique");
  eq(basicGarage(hy).some((b) => b.id === "chassis"), false, "autre voiture : pas de bloc Châssis dans Basique");
}

export function run(): void {
  layout();
  section("Garage — libellés du jeu (FR)");
  eq(paramLabel("ChassisAdj00Setting", "SUSPENSION", "fr"), "Ajustement du châssis 0", "ChassisAdj00 → Ajustement du châssis 0");
  eq(paramLabel("ChassisAdj03Setting", "SUSPENSION", "fr"), "Ajustement du châssis 3", "ChassisAdj03 → Ajustement du châssis 3");
  eq(paramLabel("SpringSetting", "", "fr"), "Compression de ressort", "SpringSetting seul → Compression de ressort");
  eq(paramLabel("SlowBumpSetting", "", "fr"), "Amortissement lent", "SlowBump → Amortissement lent");
  eq(paramLabel("Front3rdFastBumpSetting", "SUSPENSION", "fr"), "Amortissement rapide (3e ressort avant)", "Front3rdFastBump → 3e ressort avant");
  eq(paramLabel("Rear3rdSpringSetting", "SUSPENSION", "fr"), "Compression de ressort (3e ressort arrière)", "Rear3rdSpring → 3e ressort arrière");
  eq(paramLabel("SpringSetting", "FRONTLEFT", "fr"), "Compression de ressort (avant gauche)", "roue précisée par la section");
  eq(paramLabel("PressureSetting", "REARRIGHT", "fr"), "Pression des pneus (arrière droite)", "pression par roue");
  eq(paramLabel("TractionControlMapSetting", "CONTROLS", "fr"), "TC à bord", "TC à bord");
  eq(paramLabel("TCPowerCutMapSetting", "CONTROLS", "fr"), "TC Power cut", "terme du jeu gardé en anglais");
  eq(paramLabel("RegenerationMapSetting", "ENGINE", "fr"), "Niveau de recharge", "Niveau de recharge");
  eq(paramLabel("RearBrakeSetting", "CONTROLS", "fr"), "Répartition des freins", "Répartition des freins");
  eq(paramLabel("BrakePressureSetting", "CONTROLS", "fr"), "Max Pedal Force", "Max Pedal Force");
  eq(paramLabel("BrakeDuctRearSetting", "BODYAERO", "fr"), "Refroidissement des freins arrière", "refroidissement arrière");
  eq(paramLabel("WaterRadiatorSetting", "BODYAERO", "fr"), "Fermeture du radiateur d'eau", "radiateur d'eau");
  eq(paramLabel("DiffPreloadSetting", "DRIVELINE", "fr"), "Précharge (différentiel)", "précharge précisée hors rubrique");
  eq(paramLabel("FrontDiffCoastSetting", "DRIVELINE", "fr"), "Coast avant (différentiel)", "coast avant");
  eq(paramLabel("FWSetting", "FRONTWING", "fr"), "Diffuseur avant", "FW → Diffuseur avant");
  eq(paramLabel("RWSetting", "REARWING", "fr"), "Aileron arrière", "RW → Aileron arrière");
  eq(paramLabel("FrontAntiSwaySetting", "SUSPENSION", "fr"), "Barre antiroulis (avant)", "barre antiroulis avant");
  eq(paramLabel("LeftCasterSetting", "SUSPENSION", "fr"), "Angle de chasse (gauche)", "chasse gauche");
  eq(paramLabel("RearToeInSetting", "SUSPENSION", "fr"), "Pincement (arrière)", "pincement arrière");
  eq(paramLabel("FrontWheelTrackSetting", "SUSPENSION", "fr"), "Roulement avant", "roulement avant");
  eq(paramLabel("SteerLockSetting", "CONTROLS", "fr"), "Limite du volant (blocage)", "limite du volant");
  eq(paramLabel("CGHeightSetting", "GENERAL", "fr"), "Verticale (poids)", "poids vertical");
  eq(paramLabel("RatioSetSetting", "DRIVELINE", "fr"), "Plage de rapports", "plage de rapports");
  eq(paramLabel("Gear3Setting", "DRIVELINE", "fr"), "Rapport 3", "rapport numéroté");
  eq(paramLabel("FenderFlareSetting", "LEFTFENDER", "fr"), "Élargisseur d'aile (gauche)", "aile gauche");
  eq(paramLabel("MysteryWidgetSetting", "SUSPENSION", "fr"), "Mystery Widget", "clé inconnue rendue lisible");

  section("Garage — rubrique et libellé sous la rubrique");
  const sp = garageParam("FRONTLEFT", "SpringSetting", "fr");
  eq([sp.tab, sp.group, sp.label], ["suspension", "front", "Compression de ressort (gauche)"], "ressort AVG : Suspension › Avant › gauche");
  const tb = garageParam("SUSPENSION", "Front3rdFastBumpSetting", "fr");
  eq([tb.tab, tb.group, tb.label], ["dampers", "front", "Amortissement rapide (3e ressort)"], "3e ressort avant : Amortisseurs › Avant");
  const dp = garageParam("DRIVELINE", "DiffPowerSetting", "fr");
  eq([dp.tab, dp.group, dp.label], ["drivetrain", "differential", "Puissance"], "Puissance sous Différentiel");
  const ca = garageParam("SUSPENSION", "ChassisAdj11Setting", "fr");
  eq([ca.tab, ca.group], ["chassis", "advanced"], "Ajustement du châssis : Châssis avancé");
  eq(classifyParam("BODYAERO", "OilRadiatorSetting"), "drivetrain", "radiateur d'huile : onglet moteur (comme au jeu)");
  eq(classifyParam("CONTROLS", "AntilockBrakeSystemMapSetting"), "wheels", "Abs : Roues et freins");
  eq(classifyParam("CONTROLS", "SteerLockSetting"), "chassis", "Limite du volant : Châssis");
  eq(classifyParam("SUSPENSION", "FrontAntiSwaySetting"), "chassis", "barre antiroulis : Châssis");
  eq(classifyParam("GENERAL", "Notes"), "meta", "Notes : onglet Temps & Notes");
  const toe = garageParam("SUSPENSION", "RearToeInSetting", "fr");
  eq([toe.tab, toe.group, toe.label], ["chassis", "rear", "Pincement"], "pincement arrière : Châssis arrière, sans redire l'essieu");
  const cas = garageParam("SUSPENSION", "LeftCasterSetting", "fr");
  eq([cas.group, cas.label], ["front", "Angle de chasse (gauche)"], "angle de chasse : Châssis avant, colonne gauche");
  eq(garageParam("FRONTWING", "FWSetting", "fr").group, "front", "aileron avant : Châssis avant");
  eq(garageParam("REARWING", "RWSetting", "fr").group, "rear", "aileron arrière : Châssis arrière");
  eq(garageParam("CONTROLS", "SteerLockSetting", "fr").group, "front", "limite du volant : Châssis avant");
  eq(paramLabel("FuelSetting", "GENERAL", "fr"), "Capacité en carburant", "FuelSetting (0.89) → Capacité en carburant");
  eq(paramLabel("FuelCapacitySetting", "GENERAL", "fr"), "Carburant au départ", "FuelCapacitySetting (31.2L) → Carburant au départ");
  eq(classifyParam("GENERAL", "VirtualEnergySetting"), "drivetrain", "énergie virtuelle : Moteur");

  section("Garage — cinq langues");
  for (const l of LANGS) {
    const d = garage[l];
    ok(Object.values(d.params).every((v) => v.trim().length > 0), `${l} : aucun libellé vide`);
    ok(Object.values(d.groups).every((v) => v.trim().length > 0), `${l} : aucune rubrique vide`);
    ok(paramLabel("ChassisAdj02Setting", "", l).includes("2"), `${l} : numéro de l'ajustement du châssis`);
  }
  eq(paramLabel("SlowBumpSetting", "", "en"), "Slow Bump", "EN : Slow Bump");
  eq(paramLabel("SpringSetting", "FRONTLEFT", "de"), "Federrate (vorne links)", "DE : roue précisée");
  eq(paramLabel("RideHeightSetting", "REARLEFT", "es"), "Altura de la carrocería (trasera izquierda)", "ES : hauteur de caisse");
  eq(paramLabel("Front3rdSlowReboundSetting", "SUSPENSION", "it"), "Estensione lenta (terzo elemento anteriore)", "IT : 3e ressort");
  eq(paramLabel("SpringSetting", "", "xx"), "Spring Rate", "langue inconnue → anglais");

  section("Garage — rangement et réglages figés");
  const sections = [
    {
      name: "SUSPENSION",
      params: [
        { key: "ChassisAdj00Setting", value: "", comment: "N/A" },
        { key: "Front3rdSpringSetting", value: "3", comment: "120 N/mm" },
        { key: "FrontAntiSwaySetting", value: "2", comment: "D1-D2" },
      ],
    },
    {
      name: "FRONTRIGHT",
      params: [
        { key: "SpringSetting", value: "4", comment: "4" },
        { key: "SlowBumpSetting", value: "6", comment: "6" },
      ],
    },
    {
      name: "FRONTLEFT",
      params: [
        { key: "SpringSetting", value: "4", comment: "4" },
        { key: "RideHeightSetting", value: "5", comment: "5.0 cm" },
      ],
    },
  ];
  const visible = sections.map((s) => ({ ...s, params: s.params.filter((p) => !isFixedParam(p)) }));
  const blocks = groupByGarage(visible, (p) => p.key, "fr");
  eq(blocks.map((b) => b.tab), ["suspension", "dampers", "chassis"], "onglets dans l'ordre du garage, « N/A » replié");
  const susp = blocks[0].groups[0];
  eq(susp.label, "Suspension avant", "rubrique Suspension avant (nom selon l'onglet)");
  eq(blocks[1].groups[0].label, "Avant", "rubrique Avant sous Amortisseurs");
  eq(blocks[2].groups[0].label, "Châssis avant", "rubrique Châssis avant");
  eq(
    susp.rows.map((r) => r.info.label),
    ["Compression de ressort (gauche)", "Compression de ressort (3e ressort)", "Compression de ressort (droite)", "Hauteur de caisse (gauche)"],
    "lignes comme au garage : gauche, 3e ressort, droite",
  );
  eq(susp.rows[2].section, "FRONTRIGHT", "chaque ligne garde sa section (édition, setup mixte)");
  ok(!blocks.some((b) => b.groups.some((g) => g.rows.some((r) => r.item.key === "ChassisAdj00Setting"))), "réglage N/A absent");
}
