/**
 * Clés brutes `.svm` (rF2 / LMU) → libellés et rubriques du garage du jeu.
 *
 * Chaque réglage est rangé comme au garage : un onglet (Groupe motopropulseur,
 * Roues et freins, Suspension, Amortisseurs, Châssis et aérodynamisme), une
 * rubrique (Moteur, Électronique, Différentiel, Roues avant, Suspension arrière,
 * Freins, Châssis avant, Poids…)
 * et, pour les réglages par roue ou par essieu, une position (gauche, droite,
 * 3e ressort, avant, arrière). Les textes, dans les cinq langues, sont dans
 * `src/i18n/garage.ts` (français = mot pour mot le jeu).
 *
 * Deux libellés par réglage :
 *  - `label`, lu sous sa rubrique : « Compression de ressort (gauche) » sous
 *    « Suspension avant », « Pincement » sous « Châssis avant » ;
 *  - `fullLabel`, lu seul : « Compression de ressort (avant gauche) »,
 *    « Amortissement rapide (3e ressort avant) », « Puissance (différentiel) ».
 *
 * Clé inconnue : onglet deviné d'après la section, rubrique « Autres », et la
 * clé rendue lisible (`humanize`). Module pur.
 */

import i18next from "i18next";
import garage, { type GarageDict } from "@/i18n/garage";

export type GarageTab = "drivetrain" | "wheels" | "suspension" | "dampers" | "chassis" | "meta";
export type GarageGroup = keyof GarageDict["groups"];
type ParamId = keyof GarageDict["params"];
type Pos = keyof GarageDict["pos"];
type FullPos = keyof GarageDict["fullPos"];
type Qualifier = keyof GarageDict["qualifiers"];
type Template = keyof GarageDict["templates"];
type Lang = keyof typeof garage;

/** Onglets du garage, dans l'ordre du jeu. */
export const GARAGE_TABS: GarageTab[] = ["drivetrain", "wheels", "suspension", "dampers", "chassis"];

/** Ordre des rubriques à l'intérieur d'un onglet. */
const GROUP_ORDER: GarageGroup[] = [
  "engine",
  "electronics",
  "differential",
  "gearing",
  "front",
  "rear",
  "brakes",
  "aero",
  "weight",
  "advanced",
  "basic",
  "other",
];

const POS_ORDER: Record<Pos, number> = { front: 0, left: 1, third: 2, right: 3, rear: 4 };

/** « axle » : rubrique Avant / Arrière selon la roue (section) ou l'essieu (préfixe). */
interface Spec {
  tab: GarageTab;
  group: GarageGroup | "axle";
  q?: Qualifier;
}

const D = (group: GarageGroup | "axle", q?: Qualifier): Spec => ({ tab: "drivetrain", group, q });
const W = (group: GarageGroup | "axle"): Spec => ({ tab: "wheels", group });
const S: Spec = { tab: "suspension", group: "axle" };
const A: Spec = { tab: "dampers", group: "axle" };
const C = (group: GarageGroup | "axle", q?: Qualifier): Spec => ({ tab: "chassis", group, q });

/** Réglages connus, dans l'ordre des lignes du garage (sert au tri). */
const SPECS: Record<ParamId, Spec> = {
  // Groupe motopropulseur
  VirtualEnergy: D("engine"),
  Fuel: D("engine"),
  FuelCapacity: D("engine"),
  FuelLoad: D("engine"),
  RevLimit: D("engine"),
  EngineMixture: D("engine"),
  EngineBoost: D("engine"),
  EngineBrakingMap: D("engine"),
  WaterRadiator: D("engine"),
  OilRadiator: D("engine"),
  Radiator: D("engine"),
  StartingMap: D("engine"),
  NumPitstops: D("engine"),
  TractionControlMap: D("electronics"),
  TCPowerCutMap: D("electronics"),
  TCSlipAngleMap: D("electronics"),
  TractionControl: D("electronics"),
  TC: D("electronics"),
  RegenerationMap: D("electronics"),
  ElectricMotorMap: D("electronics"),
  DiffPower: D("differential", "differential"),
  DiffCoast: D("differential", "differential"),
  DiffPreload: D("differential", "differential"),
  FrontDiffPower: D("differential", "differential"),
  FrontDiffCoast: D("differential", "differential"),
  FrontDiffPreload: D("differential", "differential"),
  CenterDiffPower: D("differential", "differential"),
  CenterDiffCoast: D("differential", "differential"),
  CenterDiffPreload: D("differential", "differential"),
  DiffPump: D("differential"),
  FrontDiffPump: D("differential"),
  TorqueSplit: D("differential"),
  RearSplit: D("differential"),
  RatioSet: D("gearing"),
  FinalDrive: D("gearing"),
  Reverse: D("gearing"),
  GearAutoUpShift: D("gearing"),
  GearAutoDownShift: D("gearing"),
  // Roues et freins
  Compound: W("axle"),
  Pressure: W("axle"),
  Camber: W("axle"),
  BrakeDisc: W("axle"),
  BrakePad: W("axle"),
  RearBrake: W("brakes"),
  BrakeMigration: W("brakes"),
  BrakePressure: W("brakes"),
  BrakeDuct: W("brakes"),
  BrakeDuctRear: W("brakes"),
  AntilockBrakeSystemMap: W("brakes"),
  ABS: W("brakes"),
  HandbrakePress: W("brakes"),
  HandfrontbrakePress: W("brakes"),
  // Suspension
  Spring: S,
  TenderSpring: S,
  Packer: S,
  RideHeight: S,
  TenderTravel: S,
  SpringRubber: S,
  BumpRubber: S,
  // Amortisseurs
  SlowBump: A,
  SlowRebound: A,
  FastBump: A,
  FastRebound: A,
  // Châssis et aérodynamisme : Châssis avant / Châssis arrière comme au jeu
  // (« axle » : essieu donné par le préfixe de la clé, « FrontToeIn »).
  Caster: C("front"),
  ToeIn: C("axle"),
  ToeOffset: C("axle"),
  AntiSway: C("axle"),
  FrontWheelTrack: C("front"),
  RearWheelTrack: C("rear"),
  SteerLock: C("front"),
  SteerRatio: C("front"),
  TrackBar: C("rear"),
  FrontWing: C("front"),
  Splitter: C("front"),
  Diveplane: C("front"),
  RearWing: C("rear"),
  FenderFlare: C("aero"),
  Symmetric: C("other"),
  CGHeight: C("weight", "weight"),
  CGRight: C("weight", "weight"),
  CGRear: C("weight"),
  Wedge: C("weight"),
  CrossWeight: C("weight"),
  Downforce: C("basic"),
  Balance: C("basic"),
  Ride: C("basic"),
  Gearing: C("basic"),
  Custom: C("basic"),
  Notes: { tab: "meta", group: "other" },
};

const SPEC_INDEX = new Map(Object.keys(SPECS).map((k, i) => [k, i] as const));

/** Autres noms d'un même réglage (voitures / versions de rF2). */
const ALIASES: Record<string, ParamId> = {
  DifferentialPower: "DiffPower",
  DifferentialCoast: "DiffCoast",
  DifferentialPreload: "DiffPreload",
  SpringRate: "Spring",
  PackerRate: "Packer",
  FW: "FrontWing",
  RW: "RearWing",
  RWMain: "RearWing",
  BrakeBias: "RearBrake",
  AntiLockBrakes: "ABS",
  TyreCompound: "Compound",
  TireCompound: "Compound",
  AntiSwayBar: "AntiSway",
  ARB: "AntiSway",
  WeightDistribFront: "CGRear",
  GrilleOpening: "Radiator",
  BrakeDuctOpen: "BrakeDuct",
};

/** Réglages par essieu / par côté dont la position est dans la clé (« FrontToeIn », « LeftCaster »). */
const POSITIONED_BY_KEY = new Set<ParamId>(["ToeIn", "ToeOffset", "AntiSway", "Caster", "TrackBar"]);

const TEMPLATES: { rx: RegExp; tpl: Template; tab: GarageTab; group: GarageGroup }[] = [
  { rx: /^Gear(\d+)$/, tpl: "gear", tab: "drivetrain", group: "gearing" },
  { rx: /^Pitstop(\d+)$/, tpl: "pitstop", tab: "drivetrain", group: "engine" },
  { rx: /^ChassisAdj(\d+)$/, tpl: "chassisAdj", tab: "chassis", group: "advanced" },
];

const CORNER_RX = /^(FRONT|REAR)(LEFT|RIGHT)$/i;

/** Réglage résolu, indépendant de la langue. */
interface Resolved {
  tab: GarageTab;
  group: GarageGroup;
  text: { id: ParamId } | { tpl: Template; n: number } | { raw: string };
  /** Position sous la rubrique (colonne du garage). */
  pos: Pos | null;
  /** Position lue hors de la rubrique. */
  full: FullPos | Pos | null;
  q: Qualifier | null;
  /** Rang du réglage dans son onglet (rubrique, ligne, colonne). */
  order: number;
}

function lookup(name: string): ParamId | null {
  if (name in SPECS) return name as ParamId;
  return ALIASES[name] ?? null;
}

function makeOrder(group: GarageGroup, line: number, pos: Pos | null): number {
  return GROUP_ORDER.indexOf(group) * 100_000 + line * 10 + (pos ? POS_ORDER[pos] : 0);
}

/** Onglet d'une clé inconnue, d'après sa section (ancien classement). */
function guessTab(section: string, key: string): GarageTab {
  const s = section.toUpperCase();
  const k = key.toLowerCase();
  if (s === "ENGINE" || s === "DRIVELINE" || s === "CONTROLS") return "drivetrain";
  if (/bump|rebound/.test(k)) return "dampers";
  if (s === "SUSPENSION") return /antisway/.test(k) ? "chassis" : "suspension";
  if (CORNER_RX.test(s)) return /spring|rideheight|packer|tender/.test(k) ? "suspension" : "wheels";
  return "chassis";
}

function resolve(section: string, key: string): Resolved {
  const sec = section.toUpperCase();
  const k = key.replace(/Setting$/i, "");

  // Réglage numéroté (rapport, arrêt, ajustement du châssis).
  for (const t of TEMPLATES) {
    const m = t.rx.exec(k);
    if (m) {
      const n = Number(m[1]);
      return { tab: t.tab, group: t.group, text: { tpl: t.tpl, n }, pos: null, full: null, q: null, order: makeOrder(t.group, 1_000 + n, null) };
    }
  }

  // 3e ressort : « Front3rdFastBump », « Rear3rdSpring », « ThirdPacker ».
  const third = /^(Front|Rear)?(?:3rd|Third)(.+)$/.exec(k);
  const thirdId = third ? lookup(third[2]) : null;
  if (third && thirdId && SPECS[thirdId].group === "axle") {
    const axle = third[1]?.toLowerCase() as "front" | "rear" | undefined;
    const group: GarageGroup = axle ?? "other";
    const full: FullPos = axle === "front" ? "F3" : axle === "rear" ? "R3" : "T3";
    return { tab: SPECS[thirdId].tab, group, text: { id: thirdId }, pos: "third", full, q: null, order: makeOrder(group, SPEC_INDEX.get(thirdId)!, "third") };
  }

  // Position dans la clé : « FrontToeIn », « RearAntiSway », « LeftCaster ».
  const positioned = /^(Front|Rear|Left|Right)(.+)$/.exec(k);
  const posId = positioned ? lookup(positioned[2]) : null;
  if (positioned && posId && POSITIONED_BY_KEY.has(posId)) {
    const pos = positioned[1].toLowerCase() as Pos;
    const spec = SPECS[posId];
    // Essieu dans la clé → rubrique Châssis avant / arrière (la position n'est plus à redire) ;
    // côté dans la clé → colonne gauche / droite de la rubrique.
    const byAxle = spec.group === "axle" && (pos === "front" || pos === "rear");
    const group: GarageGroup = byAxle ? (pos as "front" | "rear") : spec.group === "axle" ? "other" : spec.group;
    const inGroup = byAxle ? null : pos;
    return { tab: spec.tab, group, text: { id: posId }, pos: inGroup, full: pos, q: null, order: makeOrder(group, SPEC_INDEX.get(posId)!, inGroup) };
  }

  const id = lookup(k);
  if (!id) {
    const tab = guessTab(sec, k);
    return { tab, group: "other", text: { raw: humanize(key) }, pos: null, full: null, q: null, order: makeOrder("other", 0, null) };
  }
  const spec = SPECS[id];
  const line = SPEC_INDEX.get(id)!;

  // Réglage par roue : rubrique Avant / Arrière, colonne gauche / droite.
  const corner = CORNER_RX.exec(sec);
  if (spec.group === "axle") {
    if (!corner) return { tab: spec.tab, group: "other", text: { id }, pos: null, full: null, q: null, order: makeOrder("other", line, null) };
    const group = corner[1].toLowerCase() as "front" | "rear";
    const pos = corner[2].toLowerCase() as "left" | "right";
    const full = `${corner[1][0]}${corner[2][0]}`.toUpperCase() as FullPos;
    return { tab: spec.tab, group, text: { id }, pos, full, q: null, order: makeOrder(group, line, pos) };
  }

  // Ailes gauche / droite ([LEFTFENDER] / [RIGHTFENDER]).
  const fender = /^(LEFT|RIGHT)FENDER$/.exec(sec);
  const pos = fender ? (fender[1].toLowerCase() as Pos) : null;
  return { tab: spec.tab, group: spec.group, text: { id }, pos, full: pos, q: spec.q ?? null, order: makeOrder(spec.group, line, pos) };
}

/**
 * Clé inconnue rendue lisible : sans le suffixe « Setting », camelCase et
 * acronymes séparés (« TCPowerCutMap » → « TC Power Cut Map »), chiffres
 * détachés (« Gear2 » → « Gear 2 »), underscores en espaces.
 */
function humanize(key: string): string {
  return key
    .replace(/Setting$/i, "")
    .replace(/_+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function dictOf(lang?: string): GarageDict {
  const l = (lang ?? i18next.language ?? "en").slice(0, 2).toLowerCase();
  return l in garage ? garage[l as Lang] : garage.en;
}

export interface GarageParam {
  tab: GarageTab;
  group: GarageGroup;
  /** Libellé sous sa rubrique (« Compression de ressort (gauche) »). */
  label: string;
  /** Libellé lu seul (« Compression de ressort (avant gauche) »). */
  fullLabel: string;
  /** Rang dans l'onglet (rubrique, ligne, colonne) pour trier comme au garage. */
  order: number;
}

/** Onglet, rubrique et libellés du garage d'un réglage `.svm`. `lang` : langue de l'interface par défaut. */
export function garageParam(section: string, key: string, lang?: string): GarageParam {
  const r = resolve(section, key);
  const d = dictOf(lang);
  const base =
    "id" in r.text
      ? d.params[r.text.id]
      : "tpl" in r.text
        ? d.templates[r.text.tpl].replace("{{n}}", String(r.text.n))
        : r.text.raw;
  const label = r.pos ? `${base} (${d.pos[r.pos]})` : base;
  const fullLabel = r.full
    ? `${base} (${r.full in d.fullPos ? d.fullPos[r.full as FullPos] : d.pos[r.full as Pos]})`
    : r.q
      ? `${base} (${d.qualifiers[r.q]})`
      : base;
  return { tab: r.tab, group: r.group, label, fullLabel, order: r.order };
}

/**
 * Libellé autonome d'un réglage, tel que le garage le nomme. Avec la section
 * (`FRONTLEFT`…), la roue est précisée ; sans elle, le nom seul.
 */
export function paramLabel(key: string, section = "", lang?: string): string {
  return garageParam(section, key, lang).fullLabel;
}

/**
 * Nom d'une rubrique du garage. Avant / Arrière dépendent de l'onglet, comme
 * au jeu : « Roues avant », « Suspension avant », « Avant », « Châssis avant ».
 */
export function garageGroupLabel(group: GarageGroup, lang?: string, tab?: GarageTab): string {
  const d = dictOf(lang);
  if ((group === "front" || group === "rear") && tab && tab !== "meta" && tab !== "drivetrain") return d.axleGroups[tab][group];
  return d.groups[group];
}

/** Onglet du garage d'un réglage (les `Notes` de [GENERAL] vont dans « Temps & Notes »). */
export function classifyParam(section: string, key: string): GarageTab {
  return resolve(section, key).tab;
}

export interface GarageRow<T> {
  section: string;
  item: T;
  info: GarageParam;
}

export interface GarageGroupBlock<T> {
  group: GarageGroup;
  label: string;
  rows: GarageRow<T>[];
}

export interface GarageTabBlock<T> {
  tab: GarageTab;
  groups: GarageGroupBlock<T>[];
}

/**
 * Range les réglages de sections `.svm` comme au garage : par onglet (ordre du
 * jeu, « meta » en dernier), puis par rubrique, lignes triées comme dans le jeu.
 * Les onglets et rubriques vides sont omis.
 */
export function groupByGarage<T>(
  sections: readonly { name: string; params: readonly T[] }[],
  keyOf: (p: T) => string,
  lang?: string,
): GarageTabBlock<T>[] {
  const rows: (GarageRow<T> & { seq: number })[] = [];
  for (const s of sections)
    for (const p of s.params) rows.push({ section: s.name, item: p, info: garageParam(s.name, keyOf(p), lang), seq: rows.length });
  rows.sort((a, b) => a.info.order - b.info.order || a.seq - b.seq);
  const out: GarageTabBlock<T>[] = [];
  for (const tab of [...GARAGE_TABS, "meta" as const]) {
    const groups: GarageGroupBlock<T>[] = [];
    for (const r of rows) {
      if (r.info.tab !== tab) continue;
      let g = groups.find((x) => x.group === r.info.group);
      if (!g) groups.push((g = { group: r.info.group, label: garageGroupLabel(r.info.group, lang, tab), rows: [] }));
      g.rows.push({ section: r.section, item: r.item, info: r.info });
    }
    if (groups.length) out.push({ tab, groups });
  }
  return out;
}
