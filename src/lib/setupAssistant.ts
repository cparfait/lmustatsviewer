/**
 * Assistant setup guidé (module pur).
 *
 * Le pilote décrit un symptôme (sous-virage, survirage, instabilité au freinage,
 * talonnage, vibreurs, vitesse de pointe, manque d'appui), la phase du virage
 * (entrée / milieu / sortie) et le type de virage (lent = mécanique, rapide =
 * aéro). L'assistant propose une **chaîne ordonnée** de réglages, du plus
 * probable au moins probable — règles générales de dynamique du véhicule —,
 * filtrée sur les réglages présents dans le `.svm`, avec le sens du changement.
 * Un seul réglage à la fois, d'un cran : c'est la seule façon de savoir ce qui
 * a marché.
 *
 * Sens des crans : dans les `.svm` LMU, l'index monte avec la raideur (barres,
 * ressorts), l'incidence (ailes), le blocage (différentiel), la hauteur et le
 * niveau d'aide (TC) ; `RearBrakeSetting` monte vers l'**arrière**. Le texte
 * affiché par le jeu à côté de l'index permet de le vérifier.
 */

import type { RestSettingBound, SvmFile } from "@/lib/api";
import { FIXED } from "@/lib/setupNotches";
import { paramId, topIndex, withResolvedIndices, type NotchTable } from "@/lib/setupNotches";

export type Symptom = "understeer" | "oversteer" | "brakeInstability" | "frontLocking" | "wheelLocking" | "bottoming" | "kerbs" | "topSpeed" | "lowGrip";
export type Phase = "entry" | "mid" | "exit";
/**
 * Type de virage. `medium` (virages moyens) mêle les deux chaînes : levier
 * mécanique des virages lents et levier aéro des rapides, en alternance.
 */
export type Regime = "slow" | "medium" | "fast";
type TableRegime = "slow" | "fast";

/** Gravité ressentie : nombre de crans d'un essai (1 par défaut, comme avant). */
export type Severity = "light" | "strong";
export function stepsFor(severity: Severity): number {
  return severity === "strong" ? 2 : 1;
}

export type LeverId =
  | "frontArb"
  | "rearArb"
  | "frontWing"
  | "rearWing"
  | "rearBrake"
  | "diffPower"
  | "diffCoast"
  | "diffPreload"
  | "tc"
  | "tcCut"
  | "tcSlip"
  | "abs"
  | "brakeMigration"
  | "brakePressure"
  | "regen"
  | "frontCamber"
  | "rearCamber"
  | "frontToe"
  | "rearToe"
  | "slowBump"
  | "slowRebound"
  | "fastBump"
  | "frontSprings"
  | "rearSprings"
  | "frontRide"
  | "rearRide"
  | "packers"
  | "front3rd"
  | "rear3rd"
  | "radiator"
  | "brakeDuct";

interface LeverSpec {
  /** Section du `.svm` (regex) et clé (regex) ; plusieurs = toutes changées (roues). */
  match: { section: RegExp; key: RegExp }[];
  /** Fragments de la clé REST correspondante (`getPlayerGarageData`). */
  rest: string[];
}

const FRONT = /^FRONT(LEFT|RIGHT)$/i;
const REAR = /^REAR(LEFT|RIGHT)$/i;
const ANY = /.*/;

export const LEVERS: Record<LeverId, LeverSpec> = {
  frontArb: { match: [{ section: ANY, key: /^FrontAntiSwaySetting$/ }], rest: ["FRONT_ANTISWAY", "FRONT_ANTI_SWAY", "FRONT_ARB"] },
  rearArb: { match: [{ section: ANY, key: /^RearAntiSwaySetting$/ }], rest: ["REAR_ANTISWAY", "REAR_ANTI_SWAY", "REAR_ARB"] },
  // Les fichiers du jeu écrivent `FWSetting` / `RWSetting` (sections [FRONTWING] / [REARWING]).
  frontWing: { match: [{ section: ANY, key: /^(FW|FrontWing)Setting$/ }], rest: ["FRONT_WING"] },
  rearWing: { match: [{ section: ANY, key: /^(RW|RearWing)Setting$/ }], rest: ["REAR_WING"] },
  rearBrake: { match: [{ section: ANY, key: /^RearBrakeSetting$/ }], rest: ["BRAKE_BALANCE", "BRAKE_BIAS"] },
  diffPower: { match: [{ section: ANY, key: /^Diff(erential)?PowerSetting$/ }], rest: ["DIFF_POWER"] },
  diffCoast: { match: [{ section: ANY, key: /^Diff(erential)?CoastSetting$/ }], rest: ["DIFF_COAST"] },
  diffPreload: { match: [{ section: ANY, key: /^Diff(erential)?PreloadSetting$/ }], rest: ["DIFF_PRELOAD"] },
  tc: { match: [{ section: ANY, key: /^TractionControl(Map)?Setting$/ }], rest: ["TRACTION", "TC_"] },
  tcCut: { match: [{ section: ANY, key: /^TCPowerCutMapSetting$/ }], rest: ["POWER_CUT", "TC_CUT"] },
  tcSlip: { match: [{ section: ANY, key: /^TCSlipAngleMapSetting$/ }], rest: ["SLIP_ANGLE", "TC_SLIP"] },
  // Carte ABS (GT3) : le jeu la nomme, l'index monte vers « Understeer » (6 = Balanced, 9 = Understeer).
  abs: { match: [{ section: ANY, key: /^AntilockBrakeSystemMapSetting$/ }], rest: ["ABS_MAP", "ANTILOCK"] },
  // Migration (Hypercar) : l'index monte quand la migration BAISSE (0 = 2.5% F, 1 = 2.0% F).
  brakeMigration: { match: [{ section: ANY, key: /^BrakeMigrationSetting$/ }], rest: ["MIGRATION"] },
  // Pression de freinage : l'index monte avec la pression (68 = 108 kgf, 80 = 120 kgf).
  brakePressure: { match: [{ section: ANY, key: /^BrakePressureSetting$/ }], rest: ["BRAKE_PRESSURE"] },
  regen: { match: [{ section: ANY, key: /^RegenerationMapSetting$/ }], rest: ["REGEN"] },
  // Réglages pilotés par une règle exprimée en VALEUR (le sens de l'index varie selon la
  // voiture : lu dans la table des crans, cf. `valueSlope`) ; pas de bornes REST associées.
  frontCamber: { match: [{ section: FRONT, key: /^CamberSetting$/ }], rest: [] },
  rearCamber: { match: [{ section: REAR, key: /^CamberSetting$/ }], rest: [] },
  frontToe: { match: [{ section: ANY, key: /^FrontToeInSetting$/ }], rest: [] },
  rearToe: { match: [{ section: ANY, key: /^RearToeInSetting$/ }], rest: [] },
  slowBump: { match: [{ section: FRONT, key: /^SlowBumpSetting$/ }, { section: REAR, key: /^SlowBumpSetting$/ }], rest: [] },
  slowRebound: { match: [{ section: FRONT, key: /^SlowReboundSetting$/ }, { section: REAR, key: /^SlowReboundSetting$/ }], rest: [] },
  fastBump: { match: [{ section: FRONT, key: /^FastBumpSetting$/ }, { section: REAR, key: /^FastBumpSetting$/ }], rest: [] },
  frontSprings: { match: [{ section: FRONT, key: /^SpringSetting$/ }], rest: ["FRONT_SPRING"] },
  rearSprings: { match: [{ section: REAR, key: /^SpringSetting$/ }], rest: ["REAR_SPRING"] },
  frontRide: { match: [{ section: FRONT, key: /^RideHeightSetting$/ }], rest: ["FRONT_RIDE", "FRONT_HEIGHT"] },
  rearRide: { match: [{ section: REAR, key: /^RideHeightSetting$/ }], rest: ["REAR_RIDE", "REAR_HEIGHT"] },
  // Butées et 3ᵉ éléments (voitures qui en ont) : tiennent la caisse à haute vitesse (A-04).
  packers: { match: [{ section: ANY, key: /^(Front3rd|Rear3rd)?PackerSetting$/ }], rest: [] },
  front3rd: { match: [{ section: ANY, key: /^Front3rdSpringSetting$/ }], rest: [] },
  rear3rd: { match: [{ section: ANY, key: /^Rear3rdSpringSetting$/ }], rest: [] },
  // Refroidissement : cran 0 = ouvert, monter ferme (`setupAudit.ts`) → moins de traînée (A-05).
  radiator: { match: [{ section: ANY, key: /^(Water|Oil)RadiatorSetting$/ }], rest: [] },
  brakeDuct: { match: [{ section: ANY, key: /^BrakeDuct(Rear)?Setting$/ }], rest: [] },
};

/** Chaîne ordonnée : [réglage, sens (+1 = monter l'index)]. */
type Chain = [LeverId, 1 | -1][];

const TABLE: Record<Symptom, Partial<Record<Phase, Record<TableRegime, Chain>>> & { any?: Record<TableRegime, Chain> }> = {
  understeer: {
    entry: {
      slow: [["frontArb", -1], ["diffCoast", -1], ["rearBrake", 1], ["frontSprings", -1]],
      fast: [["frontWing", 1], ["rearWing", -1], ["frontArb", -1], ["frontRide", -1]],
    },
    mid: {
      slow: [["frontArb", -1], ["rearArb", 1], ["frontSprings", -1], ["diffPreload", -1]],
      fast: [["frontWing", 1], ["rearWing", -1], ["frontArb", -1], ["rearArb", 1]],
    },
    exit: {
      slow: [["diffPower", -1], ["frontArb", -1], ["rearArb", 1], ["diffPreload", -1]],
      fast: [["frontWing", 1], ["diffPower", -1], ["frontArb", -1]],
    },
  },
  oversteer: {
    entry: {
      slow: [["rearBrake", -1], ["diffCoast", 1], ["rearArb", -1], ["diffPreload", 1]],
      fast: [["rearWing", 1], ["frontWing", -1], ["rearArb", -1], ["rearRide", -1]],
    },
    mid: {
      slow: [["rearArb", -1], ["frontArb", 1], ["rearSprings", -1]],
      fast: [["rearWing", 1], ["frontWing", -1], ["rearArb", -1]],
    },
    exit: {
      slow: [["tc", 1], ["rearArb", -1], ["rearSprings", -1], ["diffPreload", 1]],
      fast: [["rearWing", 1], ["tc", 1], ["rearArb", -1]],
    },
  },
  brakeInstability: { any: { slow: [["rearBrake", -1], ["diffCoast", 1], ["rearArb", -1]], fast: [["rearBrake", -1], ["rearWing", 1], ["diffCoast", 1]] } },
  // L'avant bloque : répartition vers l'arrière (l'inverse de l'arrière instable), puis moins de pression.
  frontLocking: { any: { slow: [["rearBrake", 1], ["brakePressure", -1]], fast: [["rearBrake", 1], ["brakePressure", -1]] } },
  // Les deux essieux bloquent : la répartition ne ferait que déplacer le problème.
  wheelLocking: { any: { slow: [["brakePressure", -1]], fast: [["brakePressure", -1]] } },
  bottoming: { any: { slow: [["frontRide", 1], ["rearRide", 1], ["frontSprings", 1], ["rearSprings", 1], ["packers", 1]], fast: [["frontRide", 1], ["rearRide", 1], ["packers", 1], ["front3rd", 1], ["rear3rd", 1], ["frontSprings", 1], ["rearSprings", 1]] } },
  kerbs: { any: { slow: [["frontArb", -1], ["rearArb", -1], ["frontSprings", -1], ["frontRide", 1]], fast: [["frontArb", -1], ["rearArb", -1], ["rearSprings", -1]] } },
  topSpeed: { any: { slow: [["rearWing", -1], ["frontWing", -1], ["radiator", 1], ["brakeDuct", 1]], fast: [["rearWing", -1], ["frontWing", -1], ["radiator", 1], ["brakeDuct", 1]] } },
  lowGrip: { any: { slow: [["frontArb", -1], ["rearArb", -1], ["diffPreload", -1]], fast: [["rearWing", 1], ["frontWing", 1]] } },
};

/** Réglages qui ferment le refroidissement : gain à ne garder que si les températures tiennent. */
export const COOLING_LEVERS: ReadonlySet<LeverId> = new Set(["radiator", "brakeDuct"]);

/** Les symptômes qui dépendent de la phase du virage. */
export const PHASED: Symptom[] = ["understeer", "oversteer"];

export interface LeverValue {
  section: string;
  key: string;
  index: number;
  /** Texte affiché par le jeu (après `//`), peut être vide. */
  display: string;
}

export interface Recommendation {
  lever: LeverId;
  dir: 1 | -1;
  values: LeverValue[];
  /** Déjà en butée dans ce sens : proposé quand même mais signalé. */
  atLimit: boolean;
  /** Index le plus haut connu (jeu ou table des crans), sinon null. */
  max: number | null;
  /** Au moins une valeur venait d'un réglage « par défaut », index retrouvé par la table des crans. */
  inferred: boolean;
  /** Déjà essayé dans ce sens ici et plus lent : perte mesurée (s), sinon null. */
  lostS: number | null;
}

/** Réglages perdants : `moveKey` → perte mesurée (s). */
export type LosingMoves = ReadonlyMap<string, number>;

/** Clé d'un réglage bougé dans un sens, roues gauche et droite d'un essieu confondues. */
export function moveKey(section: string, key: string, dir: number): string {
  return `${section.trim().replace(/(LEFT|RIGHT)$/i, "").toUpperCase()}|${key.trim()}|${Math.sign(dir)}`;
}

/** Perte mesurée si tous les paramètres du réglage ont déjà perdu dans ce sens, sinon null. */
function lossOf(values: LeverValue[], dir: number, losing: LosingMoves | undefined): number | null {
  if (!losing?.size) return null;
  const lost = values.map((v) => losing.get(moveKey(v.section, v.key, dir)));
  return lost.every((x): x is number => x != null) ? Math.max(...lost) : null;
}

function leverValues(svm: SvmFile, spec: LeverSpec): LeverValue[] {
  const out: LeverValue[] = [];
  for (const sec of svm.sections) {
    for (const p of sec.params) {
      if (!spec.match.some((m) => m.section.test(sec.name) && m.key.test(p.key))) continue;
      const index = Number.parseInt(p.value.trim(), 10);
      if (!Number.isFinite(index)) continue;
      out.push({ section: sec.name, key: p.key, index, display: (p.comment ?? "").trim() });
    }
  }
  return out;
}

/** Réglage figé sur cette voiture (« Detached » = barre déconnectée : réglable, c'est le cran 0). */
const N_A = FIXED;

/**
 * Index le plus haut d'un réglage d'après le jeu. `maxValue` est un NOMBRE de
 * crans quand l'index part de 0 (aileron à 7 crans : index 0 à 6).
 */
export function restTop(b: RestSettingBound | undefined): number | null {
  if (!b || !(b.max > b.min)) return null;
  return b.min === 0 ? b.max - 1 : b.max;
}

function restMax(bounds: RestSettingBound[] | null | undefined, spec: LeverSpec): number | null {
  if (!bounds) return null;
  return restTop(bounds.find((x) => spec.rest.some((r) => x.key.toUpperCase().includes(r))));
}

function tableMax(table: NotchTable | undefined, values: LeverValue[]): number | null {
  if (!table) return null;
  const tops = values.map((v) => topIndex(table[paramId(v.section, v.key)])).filter((x): x is number => x != null);
  return tops.length ? Math.min(...tops) : null;
}

/**
 * Valeurs d'un réglage sur ce fichier, réglages « par défaut » compris quand la
 * table des crans retrouve leur index.
 */
export function leverState(svm: SvmFile, lever: LeverId, bounds?: RestSettingBound[] | null, table?: NotchTable) {
  const resolved = withResolvedIndices(svm, table);
  const values = leverValues(resolved.svm, LEVERS[lever]);
  const inferred = values.some((v) => resolved.inferred.has(paramId(v.section, v.key)));
  const top = restMax(bounds, LEVERS[lever]) ?? tableMax(table, values);
  return { values, inferred, top };
}

/**
 * Réglages présents et réglables mais restés « par défaut » dans le fichier
 * sans que la table des crans retrouve leur index : le fichier ne garde que le
 * texte affiché, l'app ne sait pas quel cran écrire. Sert à dire pourquoi un
 * réglage n'est pas proposé (au lieu de « non réglable »).
 */
export function unknownLevers(svm: SvmFile, table?: NotchTable): LeverId[] {
  const resolved = withResolvedIndices(svm, table).svm;
  return (Object.keys(LEVERS) as LeverId[]).filter((lever) =>
    resolved.sections.some((sec) =>
      sec.params.some((p) => {
        if (!LEVERS[lever].match.some((m) => m.section.test(sec.name) && m.key.test(p.key))) return false;
        const shown = (p.comment ?? "").trim();
        return !!shown && !N_A.test(shown) && !Number.isFinite(Number.parseInt(p.value.trim(), 10));
      }),
    ),
  );
}

/** Alterne deux chaînes (a0, b0, a1, b1…) sans répéter un même réglage. */
function interleave(a: Chain, b: Chain): Chain {
  const out: Chain = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    for (const item of [a[i], b[i]]) {
      if (item && !out.some(([l]) => l === item[0])) out.push(item);
    }
  }
  return out;
}

/**
 * Recommandations pour un symptôme, sur un `.svm` donné (3 au plus). Un réglage déjà
 * essayé et perdant (`losing`) laisse sa place aux autres et passe après eux.
 */
export function recommend(
  svm: SvmFile,
  symptom: Symptom,
  phase: Phase,
  regime: Regime,
  bounds?: RestSettingBound[] | null,
  max = 3,
  table?: NotchTable,
  losing?: LosingMoves,
): Recommendation[] {
  const t = TABLE[symptom];
  const byRegime = PHASED.includes(symptom) ? t[phase] : t.any;
  const chain = regime === "medium" ? interleave(byRegime?.slow ?? [], byRegime?.fast ?? []) : (byRegime?.[regime] ?? []);
  const out: Recommendation[] = [];
  const lost: Recommendation[] = [];
  for (const [lever, dir] of chain) {
    const { values, inferred, top } = leverState(svm, lever, bounds, table);
    // Réglage absent ou figé (« N/A ») sur cette voiture : on passe au suivant.
    if (!values.length || values.every((v) => N_A.test(v.display))) continue;
    const atLimit = dir < 0 ? values.every((v) => v.index <= 0) : top != null && values.every((v) => v.index >= top);
    const lostS = lossOf(values, dir, losing);
    (lostS != null ? lost : out).push({ lever, dir, values, atLimit, max: top, inferred, lostS });
    if (out.length >= max) break;
  }
  // Les réglages encore libres d'abord, puis les perdants ; une butée reste visible mais en dernier.
  return [...out, ...lost].slice(0, max).sort((a, b) => Number(a.atLimit) - Number(b.atLimit));
}

export type SectionPatch = { name: string; params: { key: string; value: string; comment: string | null }[] };

/**
 * Sections à écrire après une édition manuelle : seuls les réglages dont la valeur a
 * changé, sans texte du jeu (il ne vaut plus pour le nouvel index). Un réglage non
 * touché n'est pas renvoyé : le fichier a pu bouger en jeu depuis le dernier scan, et
 * l'écriture repart du fichier réel.
 */
export function editedPatches(before: SvmFile["sections"], draft: SvmFile["sections"]): SectionPatch[] {
  const out: SectionPatch[] = [];
  for (const s of draft) {
    const orig = before.find((x) => x.name === s.name);
    const params = s.params
      .filter((p) => orig?.params.find((x) => x.key === p.key)?.value !== p.value)
      .map((p) => ({ key: p.key, value: p.value, comment: null }));
    if (params.length) out.push({ name: s.name, params });
  }
  return out;
}

/** Sections modifiées pour appliquer un cran (`setups.update`). */
export function applyStep(svm: SvmFile, rec: Recommendation, steps = 1): SectionPatch[] {
  return applyChanges([{ values: rec.values, delta: rec.dir * Math.max(1, Math.round(steps)), max: rec.max }]);
}

/**
 * Sections modifiées pour plusieurs réglages, chacun de `delta` crans (borné
 * à 0 et à l'index le plus haut connu). Un même paramètre visé deux fois
 * cumule ses crans.
 */
export function applyChanges(changes: { values: LeverValue[]; delta: number; max: number | null }[]): SectionPatch[] {
  const next = new Map<string, { section: string; key: string; index: number; orig: number; max: number | null }>();
  for (const c of changes) {
    for (const v of c.values) {
      const id = `${v.section}|${v.key}`;
      const cur = next.get(id) ?? { section: v.section, key: v.key, index: v.index, orig: v.index, max: c.max };
      cur.index += c.delta;
      next.set(id, cur);
    }
  }
  const bySection = new Map<string, { key: string; value: string; comment: string | null }[]>();
  // Le texte du jeu n'est plus juste pour le nouvel index : on le retire, le jeu
  // le recalcule au chargement.
  for (const v of next.values()) {
    // Butée commune (la plus basse des roues) : une roue déjà au-delà (amortisseur AR à
    // 21 crans quand l'AV en a 11) n'y est pas ramenée ; elle bouge de ses crans, sans
    // dépasser son index de départ vers le haut (sa propre butée est inconnue).
    const capped = v.max == null || v.index <= v.max ? v.index : Math.max(v.max, Math.min(v.index, v.orig));
    const idx = Math.max(0, capped);
    const list = bySection.get(v.section) ?? [];
    list.push({ key: v.key, value: String(idx), comment: null });
    bySection.set(v.section, list);
  }
  return [...bySection.entries()].map(([name, params]) => ({ name, params }));
}

/** Crans réellement écrits pour la 1ʳᵉ valeur d'un réglage (après butées), 0 si rien. */
export function appliedDelta(patches: SectionPatch[], values: LeverValue[]): number {
  const v = values[0];
  if (!v) return 0;
  const p = patches.find((s) => s.name === v.section)?.params.find((x) => x.key === v.key);
  return p ? Number(p.value) - v.index : 0;
}

/** « Mon setup V3 » → « Mon setup V4 » ; sans numéro → « … V2 ». */
export function nextVersionName(name: string): string {
  const m = /^(.*?)[ _-]?V(\d+)$/i.exec(name.trim());
  return m ? `${m[1]} V${Number(m[2]) + 1}` : `${name.trim()} V2`;
}
