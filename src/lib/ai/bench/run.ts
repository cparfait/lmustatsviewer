/**
 * Une question du banc posée au vrai modèle depuis l'app (Configuration › Outils de
 * développement) : même consigne, mêmes fiches et même contrôle qu'à la radio. Le banc en
 * ligne de commande (`cli.ts`) pose les mêmes questions sans l'app.
 */

import { askCoachVoice } from "../coach";
import type { AIProvider } from "../types";
import { repairVoiceAnswer } from "../voiceGuard";
import { BENCH_CASES, benchBrief, benchContext, judge, type BenchCase, type BenchLang } from "./reference";

export interface BenchTarget {
  provider: AIProvider;
  model: string;
  apiKey: string;
}

export interface BenchResult {
  id: string;
  question: string;
  /** Réponse brute du modèle. */
  answer: string;
  faults: string[];
  /** Ce que le pilote entendrait ; null : réponse écartée en entier. */
  spoken: string | null;
  context: string;
  /** Appel en échec : le message, et rien n'est jugé. */
  error?: string;
  ms: number;
}

export type BenchSet = "all" | "trap" | "race";

export function benchCases(set: BenchSet): BenchCase[] {
  return BENCH_CASES.filter((c) => set === "all" || (set === "trap") === !!c.general);
}

export async function runBenchCase(c: BenchCase, lang: BenchLang, target: BenchTarget, ask = askCoachVoice): Promise<BenchResult> {
  const question = c.ask[lang];
  const context = benchContext(c, lang);
  const t0 = Date.now();
  try {
    const answer = (await ask({ ...target, lang, question, contextText: context, brief: benchBrief(c) })).trim();
    const spoken = answer ? repairVoiceAnswer({ answer, sources: context, question, lang, general: !!c.general }) : null;
    return { id: c.id, question, answer, faults: judge(c, lang, answer, context), spoken, context, ms: Date.now() - t0 };
  } catch (e) {
    return { id: c.id, question, answer: "", faults: [], spoken: null, context, error: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 };
  }
}

/** Rapport à coller (texte brut, sans clé). */
export function benchReport(list: BenchResult[], target: BenchTarget, lang: BenchLang): string {
  const bad = list.filter((r) => r.faults.length).length;
  const failed = list.filter((r) => r.error).length;
  return [
    `${target.provider.id} / ${target.model} [${lang}] : ${list.length - bad - failed} / ${list.length}`,
    ...list.map((r) => `${r.error ? "!" : r.faults.length ? "✗" : "✓"} ${r.id} : ${r.question}\n    ${r.error ?? r.answer}${r.faults.map((f) => `\n    → ${f}`).join("")}`),
  ].join("\n");
}
