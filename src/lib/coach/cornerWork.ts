/**
 * Verdict parlé sur le virage travaillé (module pur).
 *
 * Le rappel du début (« la dernière fois, ton chantier était le virage 9 ») n'avait pas de
 * suite. Après trois passages propres, le coach dit si le virage tient, va mieux ou a
 * reculé. L'écart est corrigé de l'allure du jour : si **tous** les virages vont plus vite
 * (pneus neufs, piste plus rapide), ce n'est pas le virage travaillé qui a progressé.
 */
import { median, type CornerProgress, type CornerSessionStat } from "./history";

/** Écart à partir duquel on parle de mieux ou de moins bien (s). */
export const WORK_STEP_S = 0.1;
/** Autres virages mesurés nécessaires pour estimer l'allure du jour. */
export const WORK_MIN_OTHERS = 3;

export interface WorkVerdict {
  kind: "better" | "same" | "worse";
  n: number;
  /** Dixièmes gagnés ou perdus (0 pour « same »). */
  d: number;
}

/** null tant que le virage n'a pas assez de passages, ou faute d'autres virages à comparer. */
export function workVerdict(stats: CornerSessionStat[], progress: CornerProgress[], uid: string): WorkVerdict | null {
  const before = new Map(progress.map((p) => [p.corner_uid, p.latestMedianDt] as const));
  const me = stats.find((s) => s.corner_uid === uid);
  const was = before.get(uid);
  if (!me || was == null) return null;
  const others = stats.flatMap((s) => {
    const b = before.get(s.corner_uid);
    return s.corner_uid === uid || b == null ? [] : [s.medianDt - b];
  });
  if (others.length < WORK_MIN_OTHERS) return null;
  const change = me.medianDt - was - median(others);
  // Marge d'arrondi : 0,1 s calculé en virgule flottante vaut parfois 0,0999…
  const kind = change <= -WORK_STEP_S + 1e-9 ? "better" : change >= WORK_STEP_S - 1e-9 ? "worse" : "same";
  return { kind, n: me.n, d: kind === "same" ? 0 : Math.round(Math.abs(change) * 10) };
}
