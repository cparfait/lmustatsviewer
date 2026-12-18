/**
 * Le coach IA parle de lui-même (réglage, coupé par défaut).
 *
 * À la ligne, l'app cherche des **faits mesurés** qu'aucune annonce par règle ne dit :
 * rythme qui monte ou baisse, tours réguliers, écart lointain qui fond, même erreur qui
 * revient. Sans fait, aucun appel. Avec un fait, l'IA écrit une phrase ou répond SILENCE.
 * La phrase passe le contrôle des réponses, puis l'arbitre comme une annonce de confort :
 * sécurité, régimes et budgets d'abord (D-33).
 */
import type { LiveData } from "@/lib/api";
import type { RecentDiag } from "@/lib/coach/service";
import { aiUnitText } from "@/lib/ai/aiUnits";
import { checkVoiceAnswer, repairVoiceAnswer, trimToWords } from "@/lib/ai/voiceGuard";
import { fillSlots, slotsBlock, slotValues } from "@/lib/ai/voiceSlots";
import { isClarification } from "./askRules";

/** Au plus un appel par période : tours et secondes écoulés. */
export const REMARK_LAPS = 3;
export const REMARK_GAP_S = 180;
/** Un même fait ne revient pas avant ce nombre de tours. */
export const FACT_REPEAT_LAPS = 8;
/** Au-delà, la remarque ne colle plus à la situation (ms). */
export const REMARK_MAX_MS = 10_000;
/** Sous cet écart (s), les annonces de bagarre de l'ingénieur s'en chargent déjà. */
const FAR_GAP_S = 4;

export interface LapSample {
  lap: number;
  time: number;
  ahead: { id: string; gap: number } | null;
  behind: { id: string; gap: number } | null;
}

export interface RemarkFact {
  key: string;
  text: string;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Écart avec la même voiture, qui baisse à chaque tour sur les 4 derniers passages. */
function shrinking(samples: LapSample[], side: "ahead" | "behind"): { from: number; to: number } | null {
  const s = samples.slice(-4).map((x) => x[side]);
  if (s.length < 4 || s.some((x) => !x || x.id !== s[0]!.id)) return null;
  const g = s.map((x) => x!.gap);
  if (g[3] < FAR_GAP_S || g[0] - g[3] < 0.9 || g.some((x, i) => i > 0 && x >= g[i - 1])) return null;
  return { from: g[0], to: g[3] };
}

export class RemarkWatch {
  private samples: LapSample[] = [];
  private lastCall: { lap: number; at: number } | null = null;
  private used = new Map<string, number>();

  reset(): void {
    this.samples = [];
    this.lastCall = null;
    this.used.clear();
  }

  /** Arrêt au stand : le relais d'avant ne se compare plus. */
  pit(): void {
    this.samples = [];
  }

  push(s: LapSample): void {
    this.samples = [...this.samples, s].slice(-12);
  }

  /** Faits du moment, les plus utiles d'abord ; vide s'il est trop tôt ou s'il n'y a rien. */
  due(nowS: number, lap: number, diags: readonly RecentDiag[], diagText: (d: RecentDiag) => string): RemarkFact[] {
    if (this.lastCall && (lap - this.lastCall.lap < REMARK_LAPS || nowS - this.lastCall.at < REMARK_GAP_S)) return [];
    const out: RemarkFact[] = [];
    // Même erreur, même virage, trois fois dans les derniers conseils.
    const last = diags[diags.length - 1];
    const same = last ? diags.filter((d) => d.uid === last.uid && d.code === last.code) : [];
    if (same.length >= 3) out.push({ key: `corner:${last!.uid}:${last!.code}`, text: `Same mistake ${same.length} times recently: ${diagText(last!)}` });

    const times = this.samples.map((x) => x.time).filter((x) => x > 0);
    const ref = times.length ? median(times) : 0;
    // Tours de trafic, de sortie ou coupés : trop lents pour parler du rythme.
    const clean = times.filter((x) => x <= ref * 1.03);
    if (clean.length >= 6) {
      const now = median(clean.slice(-3));
      const before = median(clean.slice(-6, -3));
      const d = now - before;
      if (Math.abs(d) >= ref * 0.003)
        out.push({
          key: d < 0 ? "paceUp" : "paceDown",
          text: `Pace over the last 3 clean laps is ${Math.abs(d).toFixed(1)} s per lap ${d < 0 ? "faster" : "slower"} than the 3 before`,
        });
    }
    if (clean.length >= 5) {
      const five = clean.slice(-5);
      const spread = Math.max(...five) - Math.min(...five);
      if (spread <= ref * 0.003) out.push({ key: "steady", text: `Last 5 clean laps all within ${spread.toFixed(1)} s: very consistent` });
    }
    for (const side of ["ahead", "behind"] as const) {
      const g = shrinking(this.samples, side);
      if (g) out.push({ key: `gap:${side}`, text: `Gap to the car ${side} went from ${g.from.toFixed(1)} s to ${g.to.toFixed(1)} s in 3 laps` });
    }
    return out.filter((f) => lap - (this.used.get(f.key) ?? -99) >= FACT_REPEAT_LAPS).slice(0, 3);
  }

  /** Appel parti : il compte même si l'IA se tait (c'est l'appel qui coûte). */
  called(nowS: number, lap: number, facts: readonly RemarkFact[]): void {
    this.lastCall = { lap, at: nowS };
    for (const f of facts) this.used.set(f.key, lap);
  }
}

/** Ce que l'IA reçoit : les faits, le strict nécessaire autour, et le droit de se taire. */
export function remarkContext(i: { facts: readonly RemarkFact[]; data: LiveData; classScope: boolean; notes: string; said: readonly string[] }): string {
  const me = i.data.standings.find((s) => s.is_player);
  const session = (i.data.session?.session ?? 0) >= 10 ? "race" : "practice";
  return [
    `## Situation\n${session}, ${i.data.session?.track ?? ""}, ${me?.vehicle_class ?? ""}, ${i.data.player?.total_laps ?? 0} laps done`,
    `## Measured facts\n${i.facts.map((f) => `- ${f.text}`).join("\n")}`,
    slotsBlock(slotValues(i.data, i.classScope)),
    i.notes,
    i.said.length ? `## Already said on the radio in the last minutes\n${i.said.map((s) => `- ${s}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const REMARK_TASK = [
  "# Your task",
  "The driver asked nothing: you may speak first. If one measured fact is worth a word right now, say one short sentence (18 words at most): what you see, and what it means for them.",
  "Reply with the single word SILENCE if the fact is minor, obvious to the driver, or already said on the radio. Silence is a good answer. No question, no greeting, no driving advice beyond the facts.",
].join("\n");

/**
 * Phrase à dire (repères encore en place), ou null : silence voulu, question, ou texte
 * que le contrôle écarte. Le contrôle est toujours fait ici, réglage ou non.
 */
export function remarkToSay(answer: string, context: string, data: LiveData, classScope: boolean, lang: string): string | null {
  const a = answer.replace(/[*`#>"«»“”]/g, "").trim();
  if (!a || /^\W*silence\b/i.test(a) || a.includes("?") || isClarification(a)) return null;
  const values = slotValues(data, classScope);
  const filled = fillSlots(a, values);
  if (!filled) return null;
  const input = { answer: filled, sources: `${context}\n${aiUnitText(context)}\n${Object.values(values).join("\n")}`, question: "", lang };
  if (!checkVoiceAnswer(input)) return trimToWords(a) || null;
  const repaired = repairVoiceAnswer(input);
  return repaired ? trimToWords(repaired) || null : null;
}
