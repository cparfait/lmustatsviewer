/**
 * Corrections de prononciation saisies par le joueur (D-58) : « mot écrit » → « mot à dire »,
 * par langue, appliquées par la voix sur le PC (Derek, voix de Windows) juste avant la
 * synthèse (`localPronunciation`). Le texte affiché ne change pas ; seule la voix lit
 * autrement. Enregistrées dans la config (`voice_pronunciations`, JSON par langue).
 *
 * Une phrase corrigée a une autre clé de cache : elle est simplement regénérée, et la phrase
 * préparée du paquet n'est plus utilisée pour elle.
 */
import { config } from "@/lib/api";

export interface PronunciationRule {
  /** Mot ou expression tel qu'écrit dans les annonces. */
  from: string;
  /** Ce que la voix doit dire à la place (écrit comme ça se prononce). */
  to: string;
}

type RuleMap = Record<string, PronunciationRule[]>;

let rules: RuleMap = {};
const listeners = new Set<() => void>();

const langKey = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/** Règles valides seulement (deux côtés remplis, mot différent). */
function clean(list: unknown): PronunciationRule[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((r) => ({ from: String(r?.from ?? "").trim(), to: String(r?.to ?? "").trim() }))
    .filter((r) => r.from && r.to && r.from !== r.to);
}

/** Charge les règles enregistrées (JSON abîmé : aucune règle). */
export function initPronunciations(raw?: string | null): void {
  rules = {};
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [l, list] of Object.entries(parsed)) {
          const c = clean(list);
          if (c.length) rules[langKey(l)] = c;
        }
      }
    } catch {
      /* JSON corrompu : on repart sans correction */
    }
  }
  listeners.forEach((f) => f());
}

/** Règles de la langue, dans l'ordre de saisie. */
export function pronunciationRules(lang: string): PronunciationRule[] {
  return rules[langKey(lang)] ?? [];
}

/** Remplace les règles de la langue et les enregistre. */
export async function setPronunciationRules(lang: string, list: PronunciationRule[]): Promise<void> {
  const c = clean(list);
  if (c.length) rules = { ...rules, [langKey(lang)]: c };
  else {
    const { [langKey(lang)]: _drop, ...rest } = rules;
    rules = rest;
  }
  listeners.forEach((f) => f());
  await config.set("voice_pronunciations", JSON.stringify(rules));
}

export function subscribePronunciations(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Applique `list` à `text` (pur) : mot entier, sans tenir compte des majuscules ; les
 * expressions les plus longues d'abord (« Le Mans » avant « Mans »).
 */
export function applyPronunciationRules(text: string, list: PronunciationRule[]): string {
  let s = text;
  for (const r of [...list].sort((a, b) => b.from.length - a.from.length)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(r.from)}(?![\\p{L}\\p{N}])`, "giu");
    s = s.replace(re, () => r.to);
  }
  return s;
}

/** Corrections du joueur pour la langue. */
export function playerPronunciation(text: string, lang: string): string {
  const list = pronunciationRules(lang);
  return list.length ? applyPronunciationRules(text, list) : text;
}
