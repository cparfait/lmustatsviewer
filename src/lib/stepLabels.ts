/**
 * Libellés lisibles des crans réglés au volant (carto « 50 kW », migration « 1.5 %F »,
 * barre « P3 ») au lieu de « 3/5 ».
 *
 * La mémoire du jeu donne le cran courant (`LiveExtended.migration`, `front_arb`…) mais
 * pas son libellé. Le garage (`getPlayerGarageData`, déjà lu par l'app, aucune requête
 * en plus) donne pour chaque réglage son index (`value`), ses bornes et le texte du jeu
 * (`stringValue`), figés au chargement de la voiture. On apprend donc, voiture par
 * voiture et réglage par réglage :
 *  - la table index du garage → libellé, complétée à chaque chargement de setup ;
 *  - le décalage entre le cran de la mémoire et l'index du garage, observé quand les deux
 *    sont lus ensemble juste après un chargement (sinon déduit des bornes).
 * Un libellé jamais vu est interpolé quand les libellés connus suivent un pas régulier
 * (« 30 kW », « 50 kW » → « 40 kW » ; « P1 », « P4 » → « P3 »). Rien d'inventé sinon :
 * repli sur « 3/5 ».
 *
 * Table rangée dans `config` (`step_labels`) ; ce module est pur, la persistance est
 * faite par `useStepLabelLearning`.
 */

import type { LiveExtended, RestSettingBound } from "@/lib/api";

export type StepId = "tc" | "tc_cut" | "tc_slip" | "abs" | "motor_map" | "migration" | "front_arb" | "rear_arb";

/** Clés du garage candidates pour chaque cran de la mémoire (la première présente gagne). */
export const STEP_GARAGE_KEYS: Record<StepId, string[]> = {
  tc: ["VM_TRACTIONCONTROLMAP"],
  tc_cut: ["VM_TRACTIONCONTROLPOWERCUTMAP"],
  tc_slip: ["VM_TRACTIONCONTROLSLIPANGLEMAP"],
  abs: ["VM_ANTILOCKBRAKESYSTEMMAP"],
  motor_map: ["VM_ELECTRIC_MOTOR_MAP", "VM_ENGINE_MIXTURE"],
  migration: ["VM_BRAKE_MIGRATION"],
  front_arb: ["VM_FRONT_ANTISWAY"],
  rear_arb: ["VM_REAR_ANTISWAY"],
};

const MAX_FIELD: Record<StepId, keyof LiveExtended> = {
  tc: "tc_max",
  tc_cut: "tc_cut_max",
  tc_slip: "tc_slip_max",
  abs: "abs_max",
  motor_map: "motor_map_max",
  migration: "migration_max",
  front_arb: "front_arb_max",
  rear_arb: "rear_arb_max",
};

export interface StepLabelEntry {
  /** Clé du garage retenue. */
  key: string;
  min: number;
  max: number;
  /** Index du garage → libellé du jeu. */
  labels: Record<string, string>;
  /** Décalage observé (index garage − cran mémoire) → nombre d'observations. */
  offsets: Record<string, number>;
  /** Dernier couple (index, libellé) vu : un nouveau couple = setup rechargé. */
  last?: string;
}

export interface StepLabelTable {
  v: 1;
  /** Voiture (modèle du jeu, minuscules) → cran → entrée. */
  cars: Record<string, Partial<Record<StepId, StepLabelEntry>>>;
}

export const STEP_LABELS_CONFIG_KEY = "step_labels";
export const emptyStepLabels = (): StepLabelTable => ({ v: 1, cars: {} });

export function carKey(model: string | null | undefined): string {
  return (model ?? "").trim().toLowerCase();
}

function usable(text: string | undefined): string | null {
  const s = (text ?? "").trim();
  return s && !/^n\/a$/i.test(s) ? s : null;
}

/** « 50 kW » et « 25 % » : même cran, unité de charge changée dans LMU. Un texte sans nombre (« Off ») va avec les deux. */
function chargeUnitChanged(a: string, b: string): boolean {
  return /\d/.test(a) && /\d/.test(b) && /kw$/i.test(a) !== /kw$/i.test(b);
}

/**
 * Apprend depuis une lecture du garage et l'instantané mémoire du même moment.
 * Renvoie la même table si rien n'a changé (comparaison par référence possible).
 */
export function learnStepLabels(
  table: StepLabelTable,
  car: string,
  ext: Partial<LiveExtended> | null | undefined,
  bounds: RestSettingBound[] | null | undefined,
): StepLabelTable {
  const ck = carKey(car);
  if (!ck || !bounds?.length) return table;
  const byKey = new Map(bounds.map((b) => [b.key, b]));
  let changed = false;
  const carTable: Partial<Record<StepId, StepLabelEntry>> = { ...(table.cars[ck] ?? {}) };
  for (const step of Object.keys(STEP_GARAGE_KEYS) as StepId[]) {
    const b = STEP_GARAGE_KEYS[step].map((k) => byKey.get(k)).find((x) => x != null);
    const text = usable(b?.text);
    if (!b || !text || !Number.isFinite(b.value)) continue;
    const idx = Math.round(b.value);
    const prev = carTable[step];
    const entry: StepLabelEntry =
      prev && prev.key === b.key
        ? { ...prev, labels: { ...prev.labels }, offsets: { ...prev.offsets } }
        : { key: b.key, min: b.min, max: b.max, labels: {}, offsets: {} };
    entry.min = b.min;
    entry.max = b.max;
    let touched = false;
    // Unité de charge changée : les textes de l'ancienne unité sont oubliés.
    const stale = Object.keys(entry.labels).filter((k) => chargeUnitChanged(entry.labels[k], text));
    for (const k of stale) delete entry.labels[k];
    if (entry.labels[idx] !== text) {
      entry.labels[idx] = text;
      touched = true;
    }
    // Décalage : seulement à la première lecture d'un nouveau setup (le garage est figé
    // au chargement, le cran mémoire bouge ensuite au volant).
    const sig = `${idx}|${text}`;
    const mem = ext?.[step];
    if (entry.last !== sig) {
      entry.last = sig;
      touched = true;
      // Texte changé par l'unité, pas par un setup : le cran mémoire a pu bouger depuis.
      if (!stale.length && typeof mem === "number" && Number.isFinite(mem)) {
        const off = String(idx - mem);
        entry.offsets[off] = (entry.offsets[off] ?? 0) + 1;
      }
    }
    if (touched) {
      carTable[step] = entry;
      changed = true;
    }
  }
  return changed ? { ...table, cars: { ...table.cars, [ck]: carTable } } : table;
}

/** Décalage index garage − cran mémoire : observé (le plus fréquent), sinon déduit des bornes. */
export function stepOffset(entry: StepLabelEntry, memMax?: number | null): number | null {
  let best: [number, number] | null = null;
  for (const [k, n] of Object.entries(entry.offsets)) {
    if (!best || n > best[1]) best = [Number(k), n];
  }
  if (best) return best[0];
  const count = entry.max - entry.min + 1;
  if (memMax != null && memMax > 0) {
    if (count === memMax + 1) return entry.min; // crans 0..max
    if (count === memMax + 2) return entry.min; // idem, maximum du garage un cran trop haut (relevé du 2026-12-19)
    if (count === memMax) return entry.min - 1; // crans 1..max
  }
  return null;
}

const NUM_RE = /^(.*?)(-?\d+(?:\.\d+)?)(.*)$/;

/**
 * Libellé d'un index jamais vu, par interpolation linéaire des libellés connus de même
 * forme (même préfixe et même suffixe, pas constant). `null` si la forme ou le pas varie.
 */
export function interpolateLabel(labels: Record<string, string>, idx: number): string | null {
  const pts = Object.entries(labels)
    .map(([k, txt]) => {
      const m = NUM_RE.exec(txt);
      return m ? { i: Number(k), pre: m[1], num: Number(m[2]), dec: (m[2].split(".")[1] ?? "").length, suf: m[3] } : null;
    })
    .filter((p): p is NonNullable<typeof p> => p != null)
    .sort((a, b) => a.i - b.i);
  if (pts.length < 2) return null;
  const { pre, suf, dec } = pts[0];
  if (pts.some((p) => p.pre !== pre || p.suf !== suf)) return null;
  const slope = (pts[1].num - pts[0].num) / (pts[1].i - pts[0].i);
  if (!Number.isFinite(slope) || slope === 0) return null;
  for (const p of pts) {
    if (Math.abs(pts[0].num + slope * (p.i - pts[0].i) - p.num) > 1e-6 * Math.max(1, Math.abs(p.num))) return null;
  }
  const v = pts[0].num + slope * (idx - pts[0].i);
  const decimals = Math.max(dec, ...pts.map((p) => p.dec));
  return `${pre}${v.toFixed(decimals)}${suf}`;
}

/** Libellé appris d'un cran de la mémoire, `null` s'il est inconnu. */
export function stepLabel(
  table: StepLabelTable | null | undefined,
  car: string,
  step: StepId,
  memValue: number | null | undefined,
  memMax?: number | null,
): string | null {
  const entry = table?.cars[carKey(car)]?.[step];
  if (!entry || memValue == null || !Number.isFinite(memValue)) return null;
  const off = stepOffset(entry, memMax);
  if (off == null) return null;
  const idx = memValue + off;
  if (idx < entry.min || idx > entry.max) return null;
  return entry.labels[idx] ?? interpolateLabel(entry.labels, idx);
}

/** « P3 » si appris, sinon « 3/5 » (ou « 3 » sans maximum). */
export function stepText(
  table: StepLabelTable | null | undefined,
  car: string,
  step: StepId,
  ext: Partial<LiveExtended>,
): string {
  const v = ext[step] as number | undefined;
  const max = ext[MAX_FIELD[step]] as number | undefined;
  const label = stepLabel(table, car, step, v, max);
  if (label) return label;
  return max && max > 0 ? `${v ?? 0}/${max}` : String(v ?? 0);
}

/** Lecture tolérante de la table rangée. */
export function parseStepLabels(raw: string | null | undefined): StepLabelTable {
  if (!raw) return emptyStepLabels();
  try {
    const v = JSON.parse(raw) as StepLabelTable;
    return v?.v === 1 && v.cars && typeof v.cars === "object" ? v : emptyStepLabels();
  } catch {
    return emptyStepLabels();
  }
}

/** Dernière table connue (lue ou apprise), pour le code synchrone (contexte IA). */
let cached: StepLabelTable | null = null;
export function cachedStepLabels(): StepLabelTable | null {
  return cached;
}
export function setCachedStepLabels(t: StepLabelTable | null): void {
  cached = t;
}
