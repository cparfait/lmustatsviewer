/**
 * Setup d'un enregistrement de télémétrie (clé `CarSetup` du `.duckdb`, ramenée
 * à un `.svm` côté Rust) : écarts lisibles entre deux enregistrements comparés.
 * Module pur.
 */

import type { SetupDiffSection } from "@/lib/api";
import { garageParam, type GarageCar } from "@/lib/setupParams";
import { displayOf, isFixedParam } from "@/lib/setupView";

export interface RecordingSetupDiff {
  section: string;
  key: string;
  /** Libellé du garage (« Aileron arrière », « Pression (avant gauche) »). */
  label: string;
  /** Valeur lisible dans l'enregistrement principal (A) ; `null` si le réglage n'y est pas. */
  a: string | null;
  /** Valeur lisible dans la référence (B) ; `null` si le réglage n'y est pas. */
  b: string | null;
}

/**
 * Réglages qui diffèrent vraiment entre deux enregistrements, rangés comme au
 * garage. Un même cran des deux côtés n'est pas un écart (seul le texte change,
 * langue du jeu) ; les notes et les réglages figés des deux côtés sont ignorés.
 */
export function recordingSetupDiffs(diffs: readonly SetupDiffSection[], lang?: string, car?: GarageCar): RecordingSetupDiff[] {
  const out: (RecordingSetupDiff & { order: number })[] = [];
  for (const s of diffs) {
    for (const p of s.params) {
      if (!p.is_diff || /^notes$/i.test(p.key)) continue;
      const va = p.value_a.trim();
      if (va !== "" && va === p.value_b.trim()) continue;
      const pa = { value: p.value_a, comment: p.comment_a };
      const pb = { value: p.value_b, comment: p.comment_b };
      if (isFixedParam(pa) && isFixedParam(pb)) continue;
      const a = displayOf(pa) || null;
      const b = displayOf(pb) || null;
      if (a === b) continue;
      const info = garageParam(s.name, p.key, lang, car);
      out.push({ section: s.name, key: p.key, label: info.fullLabel, a, b, order: info.order });
    }
  }
  out.sort((x, y) => x.order - y.order || x.label.localeCompare(y.label));
  return out.map(({ order: _o, ...r }) => r);
}
