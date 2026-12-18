/**
 * Extrait d'une annonce fausse (module pur) : les 90 dernières secondes de données, avec ce
 * que l'ingénieur a dit, gardées quand le pilote juge une annonce « fausse ».
 *
 * Même format que l'enregistreur de séance (`recorder.ts`) : l'extrait se rejoue avec
 * `npm run replay -- <fichier>`. Rien n'est écrit tant qu'aucune annonce n'est jugée fausse ;
 * les noms des pilotes sont gardés (D-86) ; identifiants Steam et messages du chat, jamais.
 */
import type { LiveData } from "@/lib/api";
import { FORMAT_VERSION, slimFrame, stripPrivate, type RecordedFrame } from "./format";

/** Durée gardée avant la note (ms). */
export const EXCERPT_MS = 90_000;
/** Une trame par … ms au plus. */
export const EXCERPT_EVERY_MS = 500;
/** Instantané REST gardé au plus toutes les … ms (lourd, il change peu). */
const REST_EVERY_MS = 10_000;

/** Phrase dite pendant l'extrait ; `wrong` = celle que le pilote a jugée fausse. */
export interface SaidLine {
  /** Horodatage (ms epoch). */
  at: number;
  key: string;
  text: string;
  wrong?: boolean;
}

interface Kept {
  at: number;
  d: LiveData;
}

/** Les dernières secondes de roulage, en mémoire. */
export class ExcerptBuffer {
  private frames: Kept[] = [];
  private lastRestAt = -Infinity;

  push(d: LiveData, now: number): void {
    if (!d.connected) return;
    const last = this.frames.at(-1);
    if (last && now - last.at < EXCERPT_EVERY_MS && now >= last.at) return;
    // Horloge revenue en arrière (mise à l'heure de Windows) : on repart de zéro.
    if (last && now < last.at) this.reset();
    const keepRest = !!d.rest && now - this.lastRestAt >= REST_EVERY_MS;
    if (keepRest) this.lastRestAt = now;
    this.frames.push({ at: now, d: slimFrame(d, keepRest) });
    let rest: LiveData["rest"] = null;
    while (this.frames.length && now - this.frames[0].at > EXCERPT_MS) {
      rest = this.frames.shift()!.d.rest ?? rest;
    }
    // La première trame gardée porte toujours le dernier instantané connu.
    const first = this.frames[0];
    if (rest && first && !first.d.rest) first.d = { ...first.d, rest };
  }

  reset(): void {
    this.frames = [];
    this.lastRestAt = -Infinity;
  }

  /** Vrai si l'instant `at` est encore couvert par les trames gardées. */
  covers(at: number): boolean {
    return this.frames.length > 0 && at >= this.frames[0].at && at <= this.frames[this.frames.length - 1].at + 5_000;
  }

  /** Extrait au format du banc de rejeu, ou null si l'annonce n'est plus couverte. */
  export(said: SaidLine[], wrongAt: number): string | null {
    if (!this.covers(wrongAt)) return null;
    const t0 = this.frames[0].at;
    const end = this.frames[this.frames.length - 1].at + 5_000;
    const frames: RecordedFrame[] = this.frames.map((f) => ({ t: f.at - t0, d: stripPrivate(f.d) }));
    const lines = [
      ...frames,
      ...said
        .filter((s) => s.at >= t0 && s.at <= end)
        .map((s) => ({ t: s.at - t0, s: { key: s.key, text: s.text, ...(s.wrong ? { wrong: true } : {}) } })),
    ].sort((a, b) => a.t - b.t);
    const meta = { version: FORMAT_VERSION, dropped: 0, longestGapMs: 0, anonymized: false };
    return [...lines, { meta }].map((x) => JSON.stringify(x)).join("\n");
  }
}

/** Tampon de la séance en cours (alimenté par l'ingénieur à chaque trame). */
export const excerptBuffer = new ExcerptBuffer();
