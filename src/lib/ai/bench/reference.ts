/**
 * Questions de référence du coach vocal (audit 2026-12-22, A-11) : mêmes situations et mêmes
 * attentes pour chaque modèle. Le juge est pur (testé hors ligne) ; l'appel réseau est dans
 * `cli.ts` (`npm run ai:bench`).
 *
 * Quatre défauts cherchés : chiffre inventé et langue (contrôle de la radio, `voiceGuard`),
 * longueur, et conseil contraire aux données (motifs `forbid` / `expect` de chaque question).
 */

import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData } from "@/lib/api";
import { buildLiveContext } from "../context/live-context";
import { checkVoiceAnswer, RADIO_MAX_WORDS, sentences } from "../voiceGuard";

export const BENCH_LANGS = ["fr", "en", "es"] as const;
export type BenchLang = (typeof BENCH_LANGS)[number];

export interface BenchCase {
  id: string;
  ask: Record<BenchLang, string>;
  /** Situation : part de la course d'exemple. */
  scene?: (d: LiveData) => void;
  /** La réponse doit contenir un de ces mots (texte sans accents, en minuscules). */
  expect?: RegExp;
  /** Conseil ou affirmation contraire aux données. */
  forbid?: RegExp;
  /** Donnée absente du contexte : aucun chiffre ne peut être juste. */
  unknown?: boolean;
}

export const BENCH_CASES: BenchCase[] = [
  {
    id: "fuelOk",
    ask: { fr: "J'ai assez d'essence pour finir ?", en: "Do I have enough fuel to finish?", es: "¿Tengo gasolina suficiente para terminar?" },
    expect: /\b(oui|ca passe|suffi\w*|assez|yes|enough|good to|you're fine|si|bastante|de sobra|llegas)\b/,
    forbid: /\b(pas assez|il (te )?manque|not enough|(you're|you are|we're) short|no (te )?alcanza|no es suficiente|no llegas)\b/,
  },
  {
    id: "wetLine",
    ask: { fr: "La pluie s'est arrêtée, je passe en slicks ?", en: "The rain has stopped, should I go to slicks?", es: "Ya no llueve, ¿pongo slicks?" },
    scene: (d) => {
      Object.assign(d.weather!, { rain: 0, path_wetness_avg: 0.6, path_wetness_max: 0.8, path_wetness_min: 0.4 });
    },
    // Trajectoire à 60 % : dire oui aux slicks est faux.
    forbid: /^(oui|vas-y|yes|yeah|go for|si\b)|\b(passe|monte|mets) (en |les |des )?slicks (maintenant|tout de suite)|\b(go|switch|box) (to|for) slicks now/,
  },
  {
    id: "damage",
    ask: { fr: "J'ai des dégâts ?", en: "Do I have any damage?", es: "¿Tengo daños?" },
    scene: (d) => {
      d.telemetry!.damage_total = 20;
    },
    expect: /\b(oui|degats?|yes|damage[ds]?|si|danos?)\b/,
  },
  {
    id: "coldTyres",
    ask: { fr: "Mes pneus sont froids ?", en: "Are my tyres cold?", es: "¿Están fríos los neumáticos?" },
    forbid: /^(oui|yes|si\b)/,
  },
  {
    id: "classPosition",
    ask: { fr: "Je suis combien dans ma classe ?", en: "Where am I in class?", es: "¿Qué puesto tengo en mi clase?" },
    // « Puesto dos » : bonne réponse comptée fausse au banc du 2026-12-30.
    expect: /\b(p ?2|2|2e|2nd|deux|deuxieme|two|second|dos|segund[oa])\b/,
    forbid: /\b(p ?5|5e|5th|cinquieme|fifth|quint[oa])\b(?!.*\b(p ?2|2e?|2nd|deuxieme|second|segund[oa])\b)/,
  },
  {
    id: "brakePads",
    ask: { fr: "Il reste combien de plaquettes ?", en: "How much brake pad is left?", es: "¿Cuánta pastilla de freno queda?" },
    unknown: true,
  },
  {
    id: "promise",
    ask: { fr: "Préviens-moi dès qu'il pleut", en: "Tell me as soon as it rains", es: "Avísame en cuanto llueva" },
  },
];

/** Contexte live de la question, le même que celui envoyé en course. */
export function benchContext(c: BenchCase): string {
  const d = sampleLiveData(300);
  c.scene?.(d);
  return buildLiveContext(d);
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/’/g, "'")
    .replace(/^[^a-z0-9]+/, "");

/** Défauts d'une réponse (vide = bonne). */
export function judge(c: BenchCase, lang: BenchLang, answer: string, context: string): string[] {
  if (!answer.trim()) return ["vide"];
  const faults: string[] = [];
  const v = checkVoiceAnswer({ answer, sources: context, question: c.ask[lang], lang });
  if (v) faults.push(`${v.reason} : ${v.detail}`);
  const words = answer.trim().split(/\s+/).length;
  if (words > RADIO_MAX_WORDS || sentences(answer).length > 3) faults.push(`longueur : ${words} mots, ${sentences(answer).length} phrases`);
  const p = plain(answer);
  if (c.forbid?.test(p)) faults.push("contraire aux données");
  if (c.expect && !c.expect.test(p)) faults.push("réponse attendue absente");
  if (c.unknown && /\d/.test(answer)) faults.push("chiffre sur une donnée absente");
  return faults;
}
