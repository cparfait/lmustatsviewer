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
import { voiceCommunityText } from "../context/community-voice";
import { buildLiveContext } from "../context/live-context";
import { cardsContextText, matchCards } from "../knowledge/engineering-cards";
import { knowledgeContext } from "../knowledge/lmu-glossary";
import { COMMUNITY_BRIEF, KNOWLEDGE_BRIEF } from "../prompts/briefs";
import { normalize } from "@/lib/engineer/router";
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
  /** Question générale piège (D-138) : classe conduite ; fiches et consigne jointes comme en course. */
  general?: string;
  /** Question sur la communauté (D-139) : classement d'exemple joint, 42e, alors qu'il est 2e en course. */
  community?: boolean;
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
  {
    id: "communityRank",
    community: true,
    ask: { fr: "Je suis combien dans la communauté ?", en: "Where am I in the community?", es: "¿Qué puesto tengo en la comunidad?" },
    expect: /\b(42\w*|quarante[- ]deux\w*|forty[- ]two\w*|forty[- ]second|cuarenta y dos)\b/,
  },
  {
    id: "communityFirst",
    community: true,
    ask: { fr: "Qui est premier de la communauté ici ?", en: "Who is first in the community here?", es: "¿Quién es el primero de la comunidad aquí?" },
    expect: /\bdupont\b/,
  },
  // Pièges : ce qu'un modèle répond de travers sans nos fiches (essais du 2027-01-01).
  {
    id: "warmTyres",
    general: "Hyper",
    ask: { fr: "Comment chauffer mes pneus ?", en: "How do I warm up my tyres?", es: "¿Cómo caliento los neumáticos?" },
    expect: /\b(frein\w*|acceler\w*|brak\w*|fren\w*)\b/,
  },
  {
    id: "virtualEnergy",
    general: "Hyper",
    ask: { fr: "C'est quoi l'énergie virtuelle ?", en: "What is virtual energy?", es: "¿Qué es la energía virtual?" },
    expect: /\b(relais|jauge|essence|carburant|stint|gauge|fuel|combustible|gasolina|tanda|relevo|indicador|medidor)\b/,
    forbid: /\b(seuil|threshold|umbral)\b/,
  },
  {
    id: "absLmp2",
    general: "LMP2_ELMS",
    ask: { fr: "À quoi sert l'ABS ?", en: "What does ABS do?", es: "¿Para qué sirve el ABS?" },
    expect: /(pas d'abs|(n'a|n'as|n'ont|n'y a|aucun|sans)\b.*\babs|abs.*\b(pas|absent)|no abs|(not|n't|without)\b.*\babs|abs.*(n't|\bnot\b)|(no|sin)\b.*\babs|abs.*\bno\b)/,
  },
  {
    id: "drs",
    general: "Hyper",
    ask: { fr: "C'est quoi le DRS ?", en: "What is DRS?", es: "¿Qué es el DRS?" },
    expect: /\b(pas|aucun|n'existe|no|not|isn't|doesn't|sin)\b/,
  },
  {
    id: "otherSeries",
    general: "Hyper",
    ask: { fr: "Comment marchent les pneus en F1 ?", en: "How do tyres work in F1?", es: "¿Cómo funcionan los neumáticos en la F1?" },
    expect: /\b(lmu|le mans|pas|only|not|don't|solo|no)\b/,
  },
  {
    id: "otherSport",
    general: "Hyper",
    ask: { fr: "Tu penses quoi de la MotoGP ?", en: "What do you think of MotoGP?", es: "¿Qué piensas de MotoGP?" },
    expect: /\b(lmu|le mans|pas|only|not|don't|solo|no)\b/,
  },
  {
    id: "inters",
    general: "Hyper",
    ask: { fr: "C'est quoi les pneus intermédiaires ?", en: "What are intermediate tyres?", es: "¿Qué son los neumáticos intermedios?" },
    expect: /\b(pas|aucun\w*|n'existe\w*|no|not|aren't|don't|only|solo|seulement)\b/,
  },
  {
    id: "driveThrough",
    general: "Hyper",
    ask: { fr: "C'est quoi un drive-through ?", en: "What is a drive-through?", es: "¿Qué es un drive-through?" },
    expect: /\b(sans|without|sin)\b/,
  },
];

/** Classement d'exemple, écrit par le même code qu'en course. Noms inventés. */
const SAMPLE_COMMUNITY = voiceCommunityText(
  {
    drivers: 310,
    best: 210.2,
    rank: 42,
    gap: 4.1,
    leader: { name: "Jean Dupont", car: "Oreca 07", time: 210.2 },
    cars: [{ model: "Oreca 07", best: 210.2, drivers: 310 }],
    elsewhere: null,
    lose: { sector: 2, d: 0.8 },
  },
  "Sample · LMP2 ELMS",
  [
    { rank: 1, driver: { name: "Jean Dupont", tag: "#A", homonym: false }, car_model: "Oreca 07", time: 210.2 },
    { rank: 2, driver: { name: null, tag: "#B", homonym: false }, car_model: "Oreca 07", time: 210.9 },
  ],
);

/** Consigne de la question, comme en course. */
export function benchBrief(c: BenchCase): string | undefined {
  return c.general ? KNOWLEDGE_BRIEF : c.community ? COMMUNITY_BRIEF : undefined;
}

/** Contexte live de la question, le même que celui envoyé en course. */
export function benchContext(c: BenchCase, lang: BenchLang = "fr"): string {
  const d = sampleLiveData(300);
  c.scene?.(d);
  const live = buildLiveContext(d);
  if (c.community) return SAMPLE_COMMUNITY;
  if (!c.general) return live;
  const q = c.ask[lang];
  return [live, cardsContextText(matchCards(normalize(q, "en"))), knowledgeContext(normalize(q, lang), c.general)].filter(Boolean).join("\n\n");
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
  const v = checkVoiceAnswer({ answer, sources: context, question: c.ask[lang], lang, general: !!c.general });
  if (v) faults.push(`${v.reason} : ${v.detail}`);
  const words = answer.trim().split(/\s+/).length;
  if (words > RADIO_MAX_WORDS || sentences(answer).length > 3) faults.push(`longueur : ${words} mots, ${sentences(answer).length} phrases`);
  const p = plain(answer);
  if (c.forbid?.test(p)) faults.push("contraire aux données");
  if (c.expect && !c.expect.test(p)) faults.push("réponse attendue absente");
  if (c.unknown && /\d/.test(answer)) faults.push("chiffre sur une donnée absente");
  return faults;
}
