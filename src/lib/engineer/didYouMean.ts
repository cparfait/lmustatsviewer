/**
 * « Tu veux dire : les pneus ? » — question mal comprise sans coach IA (module pur).
 *
 * Avant, une phrase sous le seuil du routeur recevait tout de suite la réponse de la
 * meilleure supposition, juste ou non. Maintenant l'ingénieur demande ; un « oui » donne la
 * réponse **et** retient la tournure sur ce PC : la fois d'après, elle est comprise d'emblée.
 *
 * Garde-fous : seules les questions (jamais un ordre de stand ni une commande) sont
 * proposées et retenues ; la sécurité (dégâts, crevaison, pénalité) répond avant ; une
 * phrase que le routeur comprend garde toujours son sens à lui.
 */
import { isAction } from "./commandPick";
import type { AnswerIntent } from "./router";

/** Tournures retenues au plus (toutes langues) : les plus anciennes partent d'abord. */
export const LEARNED_MAX = 100;

export interface LearnedPhrase {
  lang: string;
  /** Phrase normalisée, telle que le routeur la lit. */
  norm: string;
  intent: AnswerIntent;
}

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/** Intention qu'on peut proposer et retenir : une question, jamais une action. */
export function isAskable(id: string): boolean {
  return !!id && !isAction(id) && !/^(lapPref|rate)|^(yes|no)$/.test(id);
}

/** Tournures du pilote confirmées par un « oui ». */
export class LearnedPhrases {
  items: LearnedPhrase[] = [];
  onChanged: ((items: LearnedPhrase[]) => void) | null = null;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(items: LearnedPhrase[]): void {
    this.items = items;
    this.onChanged?.(items);
    for (const fn of this.listeners) fn();
  }

  /** Relit la liste enregistrée ; une entrée abîmée ou devenue une action est écartée. */
  load(raw: string | null | undefined): void {
    let list: unknown = [];
    try {
      list = JSON.parse(raw || "[]");
    } catch {
      /* réglage illisible : liste vide */
    }
    this.items = (Array.isArray(list) ? list : [])
      .filter((x): x is LearnedPhrase => typeof x?.lang === "string" && typeof x?.norm === "string" && !!x.norm && typeof x?.intent === "string" && isAskable(x.intent))
      .slice(-LEARNED_MAX);
    for (const fn of this.listeners) fn();
  }

  find(norm: string, lang: string): AnswerIntent | null {
    const l = lng(lang);
    return this.items.find((x) => x.lang === l && x.norm === norm)?.intent ?? null;
  }

  learn(norm: string, lang: string, intent: AnswerIntent): void {
    const l = lng(lang);
    if (!norm || !isAskable(intent)) return;
    this.changed([...this.items.filter((x) => x.lang !== l || x.norm !== norm), { lang: l, norm, intent }].slice(-LEARNED_MAX));
  }

  /** Oublie une tournure ; renvoie vrai si elle était retenue. */
  forget(norm: string, lang: string): boolean {
    const l = lng(lang);
    const kept = this.items.filter((x) => x.lang !== l || x.norm !== norm);
    if (kept.length === this.items.length) return false;
    this.changed(kept);
    return true;
  }
}

export const learnedPhrases = new LearnedPhrases();

/** Phrase en attente du « oui », posée avec la question `didYouMean` (`questions.ts`). */
export interface PendingGuess {
  text: string;
  norm: string;
  lang: string;
  intent: AnswerIntent;
}

let pending: PendingGuess | null = null;
export const pendingGuess = {
  get: () => pending,
  set: (p: PendingGuess | null) => {
    pending = p;
  },
};
