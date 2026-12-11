/**
 * Lecture d'un `.svm` pour l'affichage : la VALEUR que montre le garage (le
 * texte après `//` : « 52.5:47.5 », « 131 kPa ») passe avant l'index brut, et
 * les réglages figés sur la voiture (« N/A », « Fixed », « Non-adjustable »)
 * se reconnaissent pour être repliés. Module pur.
 */

import type { SvmFile, SvmParam } from "@/lib/api";

const FIXED_RX = /^(n\/a|non-adjustable|fixed|nicht einstellbar|non r[ée]glable)$/i;
const INT_RX = /^-?\d+$/;

/** Réglage que la voiture n'expose pas (rien à régler). */
export function isFixedParam(p: Pick<SvmParam, "value" | "comment">): boolean {
  return FIXED_RX.test((p.comment ?? "").trim());
}

/** Index écrit dans le fichier (`null` si le réglage est resté « par défaut »). */
export function indexOf(p: Pick<SvmParam, "value">): number | null {
  const v = p.value.trim();
  return INT_RX.test(v) ? Number(v) : null;
}

/** Valeur lisible : le texte du garage, sinon la valeur brute. */
export function displayOf(p: Pick<SvmParam, "value" | "comment">): string {
  const c = (p.comment ?? "").trim();
  return c || p.value.trim();
}

function find(svm: SvmFile, section: RegExp, key: RegExp): SvmParam | null {
  for (const s of svm.sections) {
    if (!section.test(s.name)) continue;
    const p = s.params.find((x) => key.test(x.key));
    if (p) return p;
  }
  return null;
}

/** Valeur lisible d'un réglage s'il est réglable sur cette voiture, sinon `null`. */
function val(svm: SvmFile, section: RegExp, key: RegExp): string | null {
  const p = fig(svm, section, key);
  return p ? displayOf(p) : null;
}

const ANY = /.*/;

/** Comme `val`, mais rend le réglage lui-même (pour savoir s'il a un libellé). */
function fig(svm: SvmFile, section: RegExp, key: RegExp): SvmParam | null {
  const p = find(svm, section, key);
  if (!p || isFixedParam(p)) return null;
  const d = displayOf(p);
  return d && !/^detached$/i.test(d) ? p : null;
}

export interface KeyFigure {
  /** Clé i18n du libellé (`setups.key.*`). */
  id: string;
  value: string;
  /** Vrai quand le fichier n'a que le cran (pas le libellé du garage) : `value` est alors ce cran. */
  notch?: boolean;
}

/**
 * Les chiffres qui résument un setup (électronique, freins, aéro, énergie),
 * dans un ordre fixe ; seuls ceux que la voiture règle sont rendus.
 */
export function keyFigures(svm: SvmFile): KeyFigure[] {
  const rows: [string, SvmParam | null][] = [
    ["brakeBias", fig(svm, ANY, /^RearBrakeSetting$/)],
    ["brakePressure", fig(svm, ANY, /^BrakePressureSetting$/)],
    ["brakeMigration", fig(svm, ANY, /^BrakeMigrationSetting$/)],
    ["tc", fig(svm, ANY, /^TractionControlMapSetting$/)],
    ["tcCut", fig(svm, ANY, /^TCPowerCutMapSetting$/)],
    ["tcSlip", fig(svm, ANY, /^TCSlipAngleMapSetting$/)],
    ["abs", fig(svm, ANY, /^AntilockBrakeSystemMapSetting$/)],
    ["engineMap", fig(svm, ANY, /^EngineMixtureSetting$/)],
    ["regen", fig(svm, ANY, /^RegenerationMapSetting$/)],
    ["motorMap", fig(svm, ANY, /^ElectricMotorMapSetting$/)],
    ["frontWing", fig(svm, ANY, /^(FW|FrontWing)Setting$/)],
    ["rearWing", fig(svm, ANY, /^(RW|RearWing)Setting$/)],
    ["frontArb", fig(svm, ANY, /^FrontAntiSwaySetting$/)],
    ["rearArb", fig(svm, ANY, /^RearAntiSwaySetting$/)],
    ["diffPreload", fig(svm, ANY, /^DiffPreloadSetting$/)],
    ["energy", fig(svm, ANY, /^VirtualEnergySetting$/) ?? fig(svm, ANY, /^FuelSetting$/)],
  ];
  return rows.flatMap(([id, p]) => {
    if (!p) return [];
    const value = displayOf(p);
    return [{ id, value, ...(p.comment?.trim() ? {} : { notch: true }) }];
  });
}

export type Corner = "FL" | "FR" | "RL" | "RR";
const CORNER_SECTION: Record<Corner, RegExp> = {
  FL: /^FRONTLEFT$/i,
  FR: /^FRONTRIGHT$/i,
  RL: /^REARLEFT$/i,
  RR: /^REARRIGHT$/i,
};

/** Une valeur par roue (pression, carrossage, hauteur…), `null` si absente. */
export function perCorner(svm: SvmFile, key: RegExp): Record<Corner, string | null> {
  return {
    FL: val(svm, CORNER_SECTION.FL, key),
    FR: val(svm, CORNER_SECTION.FR, key),
    RL: val(svm, CORNER_SECTION.RL, key),
    RR: val(svm, CORNER_SECTION.RR, key),
  };
}

/** Notes du pilote (sans guillemets), ou `null`. */
export function notesOf(svm: SvmFile): string | null {
  const p = find(svm, /^GENERAL$/i, /^Notes$/i);
  const v = p?.value.replace(/^"(.*)"$/s, "$1").trim();
  return v || null;
}

/**
 * Identité d'un groupe de setups : voiture **et** classe. Les deux LMP2 (WEC et
 * ELMS) partagent le même nom de voiture (« Oreca 07 ») sans être la même voiture :
 * les fusionner par nom seul affichait la classe du premier fichier scanné.
 */
export function groupKey(g: { car: string; car_class: string }): string {
  return `${g.car}|${g.car_class}`;
}

/** Nombre de réglages figés (repliés par défaut). */
export function countFixed(svm: SvmFile): number {
  return svm.sections.reduce((n, s) => n + s.params.filter((p) => isFixedParam(p)).length, 0);
}
