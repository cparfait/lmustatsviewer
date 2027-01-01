/**
 * Réglage fin du prompt du coach vocal, sans dupliquer le prompt par sujet.
 *
 * 1. Variables d'un prompt personnalisé : seulement l'IDENTITÉ (pilote, voiture,
 *    classe, circuit, séance, langue). Jamais de chiffres live : ils seraient figés au
 *    moment de l'appel et doubleraient la section « Live data », seule source des nombres.
 * 2. Type de question : une consigne courte ajoutée au message (stratégie, pilotage,
 *    setup, rivaux, règlement), au lieu d'un prompt complet par type à maintenir en
 *    6 langues. Le prompt de base garde les règles communes (chiffres, ton, langue).
 * 3. Mode détaillé : voiture à l'arrêt (garage, stand, pause) ou détail demandé
 *    (« explique », « en détail ») : réponse plus complète, plus de faits joints.
 */

import type { LiveData } from "@/lib/api";
import { isSetupQuestion } from "@/lib/ai/context/records-context";
import { NL_DETAIL_RX, NL_KIND_RX } from "./briefs.nl";
import { SLAVIC_DETAIL_RX, SLAVIC_KIND_RX } from "./briefs.slavic";

export interface PromptVars {
  pilote?: string;
  voiture?: string;
  classe?: string;
  circuit?: string;
  session?: string;
  langue?: string;
}

/** Synonymes acceptés dans le prompt (fr / en). */
const ALIASES: Record<string, keyof PromptVars> = {
  pilote: "pilote",
  driver: "pilote",
  voiture: "voiture",
  car: "voiture",
  classe: "classe",
  class: "classe",
  circuit: "circuit",
  track: "circuit",
  session: "session",
  seance: "session",
  séance: "session",
  langue: "langue",
  language: "langue",
};

export const PROMPT_VAR_NAMES = ["pilote", "voiture", "classe", "circuit", "session", "langue"] as const;

const SESSION_NAMES = ["Test", "Practice", "Practice", "Practice", "Practice", "Qualifying", "Qualifying", "Qualifying", "Qualifying", "Warmup", "Race", "Race", "Race", "Race"];

/** Variables tirées d'un instantané live (vides si inconnues). */
export function promptVarsFrom(d: LiveData | null | undefined, driverName = "", lang = ""): PromptVars {
  const me = d?.standings.find((s) => s.is_player);
  const sn = d?.session?.session;
  return {
    pilote: driverName || me?.driver || "",
    voiture: me?.vehicle_name ?? "",
    classe: me?.vehicle_class ?? "",
    circuit: d?.session?.track ?? "",
    session: sn != null && sn >= 0 ? (SESSION_NAMES[sn] ?? "") : "",
    langue: lang,
  };
}

/**
 * Remplace `{{nom}}` (espaces tolérés) par sa valeur. Variable connue mais vide :
 * « inconnu(e) » n'aurait pas de sens dans une phrase, on met « ? ». Nom inconnu :
 * laissé tel quel (l'utilisateur voit sa faute dans l'aperçu).
 */
export function fillPromptVars(text: string, vars: PromptVars): string {
  return text.replace(/\{\{\s*([\p{L}_]+)\s*\}\}/gu, (all, name: string) => {
    const key = ALIASES[name.toLowerCase()];
    if (!key) return all;
    const v = (vars[key] ?? "").trim();
    return v || "?";
  });
}

export type QuestionKind = "setup" | "driving" | "strategy" | "rivals" | "rules" | "general";

const KIND_RX: [QuestionKind, RegExp][] = [
  ["rules", / (penalit|penalt|drive through|stop and go|stop go|limites? de piste|track limits?|reglement|rule|regl|strafe|penalizz|penaliza|drapeau|flag|bandera|flagge|bandiera|bandeira|safety car|fcy|full course) /],
  ["rivals", / (la \d{1,3}|le \d{1,3}|the \d{1,3}|car \d{1,3}|rival|adversaire|concurrent|devant moi|derriere moi|ahead of me|behind me|delante|detras|vor mir|hinter mir|davanti|dietro|na frente|atras|leader|premier|lider) /],
  ["strategy", / (strateg|stand|pit|box|arret|stop|relais|stint|essence|carburant|fuel|energie|energy|pneus?|tyres?|tires?|gomme|reifen|neumatic|undercut|overcut|tenir|finir|finish|combustible|benzina|combustivel|sprit|tanque) /],
  ["driving", / (freina|frein|brak|trajectoire|line|corde|apex|virage|corner|vitesse|speed|sous vire|survire|understeer|oversteer|patine|wheelspin|bloqu|lock|pilot|conduite|drive|driving|frena|curva|bremse|kurve|frenata|travag|trava|perds|lose|losing|perdo|pierdo|verliere) /],
];

/** Sujet d'une question ouverte (mots-clés, 9 langues, phrase normalisée). */
export function questionKind(norm: string): QuestionKind {
  const n = ` ${norm} `;
  if (isSetupQuestion(norm) || SLAVIC_KIND_RX.setup.test(n) || NL_KIND_RX.setup.test(n)) return "setup";
  for (const [kind, rx] of KIND_RX) {
    const k = kind as keyof typeof SLAVIC_KIND_RX;
    if (rx.test(n) || SLAVIC_KIND_RX[k].test(n) || NL_KIND_RX[k].test(n)) return kind;
  }
  return "general";
}

/** Consigne courte par sujet (anglais : comme le contexte ; la langue est verrouillée ensuite). */
const BRIEF: Record<QuestionKind, string> = {
  setup:
    "Topic: setup. Use only the setup values and garage ranges given. One change at a time, from the current value, with its expected effect on the car; under a fixed setup, only in-car settings.",
  driving:
    "Topic: driving. Base any technique on the measured coaching data (corners, braking, speeds). Without such a measure, say you will watch the next clean laps.",
  strategy:
    "Topic: strategy. Use the fuel or virtual energy, tyre, laps or time remaining and pit facts. Give the decision first, then the one number that drives it.",
  rivals: "Topic: rivals. Name cars by number first. Gaps and positions only from the standings and facts, in the same class unless asked otherwise.",
  rules: "Topic: rules. Penalties, flags and track limits only as shown in the data; say how many points or what remains to serve if given.",
  general: "",
};

export function questionBrief(kind: QuestionKind): string {
  return BRIEF[kind];
}

/**
 * Question générale (`knowledgeAsk.ts`) : les connaissances du modèle, sans chiffre, et pour
 * LMU seulement : ni Formule 1, ni autre jeu (D-138).
 */
export const KNOWLEDGE_BRIEF =
  "Topic: general question, about Le Mans Ultimate (LMU) only: its endurance cars, tyres, race rules, pit stops, garage and steering wheel settings. " +
  "In plain spoken words: what it is, or how it is done. Never open with yes or no. " +
  "A basic racing question (what understeer is, how to brake, what a stint is): answer it directly from common racing knowledge. " +
  "Anything more specific (rules, what a category has or not, settings): rely on the attached notes, which are checked: glossary, categories (Hypercar, LMP2, LMP3, LMGT3, GTE, the NASCAR Camaro), setting effects, engineering notes. Never contradict them. " +
  "Not in the notes and not certain: say in a few words that you are not sure for LMU, never guess. " +
  "Scope: LMU and the endurance racing it simulates (WEC, ELMS, IMSA, the 24 Hours of Le Mans), nothing else. Any other championship (Formula 1, IndyCar, MotoGP, rally, NASCAR Cup or any other), sport or game is out, even as a comparison: if the question is about one, say in one sentence that you only deal with LMU. " +
  "Equipment or rules known only from elsewhere (DRS, push-to-pass, intermediate tyres) do not exist here. " +
  "State it as general advice, never as something you measured or saw on this car. Do not say you lack the data. " +
  "No figure at all unless it is in the attached data.";

/** Question sur la communauté (`community-voice.ts`) : classement public, jamais la place en course. */
export const COMMUNITY_BRIEF =
  "Topic: the LMU Stats Viewer community leaderboard. Use only the \"Community\" section: rank, drivers, best laps, sectors, cars. " +
  "The rank there compares best laps of all drivers; the position in the race is another thing: never give one for the other. " +
  "Answer exactly what is asked: a car when a car is asked, a driver when a driver is asked. Then at most one useful gap. Write ranks and numbers in digits, never in words. A driver listed as anonymous: say the name is not shared. Not in that section: say you don't have it.";

/** Le pilote demande une réponse détaillée (« explique », « en détail », « pourquoi »). */
export function asksDetail(norm: string): boolean {
  return / (explique|expliquer|en detail|detaille|pourquoi|explain|in detail|detailed|why|explica|en detalle|por que|erklar|im detail|warum|spiega|nel dettaglio|perche|explique|em detalhe|por que) /.test(` ${norm} `) || SLAVIC_DETAIL_RX.test(` ${norm} `) || NL_DETAIL_RX.test(` ${norm} `);
}

/** Voiture à l'arrêt : garage, stand, pause, menus (on peut écouter une réponse longue). */
export function stationary(d: LiveData | null | undefined): boolean {
  if (!d) return false;
  if (d.paused) return true;
  const me = d.standings.find((s) => s.is_player);
  if (d.player_in_garage_stall || me?.in_garage) return true;
  return !!me?.in_pits && (d.telemetry?.speed_kmh ?? 0) < 5;
}

const DETAIL_REMINDER: Record<string, string> = {
  fr: "(Le pilote est à l'arrêt ou demande le détail : réponds complètement, en 3 à 6 phrases parlées, sans liste ; d'abord le verdict, puis les chiffres qui le fondent et l'action. Chiffres seulement issus des données.)",
  en: "(The driver is stationary or asked for detail: answer fully, in 3 to 6 spoken sentences, no list; the verdict first, then the figures behind it and the action. Numbers only from the data.)",
  es: "(El piloto está parado o pide detalle: responde completo, en 3 a 6 frases habladas, sin lista; primero el veredicto, luego las cifras que lo sustentan y la acción. Cifras solo de los datos.)",
  de: "(Der Fahrer steht oder will Details: antworte vollständig, in 3 bis 6 gesprochenen Sätzen, ohne Liste; zuerst das Urteil, dann die Zahlen dahinter und die Maßnahme. Zahlen nur aus den Daten.)",
  it: "(Il pilota è fermo o chiede il dettaglio: rispondi in modo completo, in 3-6 frasi parlate, senza elenco; prima il verdetto, poi i numeri che lo sostengono e l'azione. Numeri solo dai dati.)",
  pt: "(O piloto está parado ou pediu detalhe: responda por completo, em 3 a 6 frases faladas, sem lista; primeiro o veredito, depois os números que o sustentam e a ação. Números só dos dados.)",
  ru: "(Пилот стоит или просит подробностей: ответь полностью, 3–6 разговорными предложениями, без списка; сначала вердикт, затем цифры, на которых он основан, и действие. Цифры только из данных.)",
  pl: "(Kierowca stoi albo prosi o szczegóły: odpowiedz w pełni, w 3–6 mówionych zdaniach, bez listy; najpierw werdykt, potem liczby, które za nim stoją, i działanie. Liczby tylko z danych.)",
  nl: "(De rijder staat stil of vraagt om details: antwoord volledig, in 3 tot 6 gesproken zinnen, zonder lijst; eerst het oordeel, dan de getallen erachter en de actie. Getallen alleen uit de data.)",
};

export function detailReminder(lang: string): string {
  return DETAIL_REMINDER[lang.slice(0, 2).toLowerCase()] ?? DETAIL_REMINDER.en;
}
