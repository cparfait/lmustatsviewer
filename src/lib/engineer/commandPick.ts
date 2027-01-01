/**
 * Choix d'une commande dans la **liste des commandes** (phrases éditables de la
 * Config) pour une prise de parole — module pur (testable sans Tauri), utilisé
 * par `ask.ts`.
 */

import { matchIntent, repairIntent, type RepairIntent } from "@/lib/spotterCommands";
import { RADIO_COMMANDS, type AnswerIntent } from "@/lib/engineer/router";
import { PIT_CMDS } from "@/lib/engineer/pitVoice";

/** Intentions qui **agissent** (et ne se contentent pas de répondre). */
const ACTIONS = new Set<string>([
  "ackBox",
  "stayOut",
  "watchCancel",
  "watch",
  "mute",
  "repeat",
  "alarm",
  "voiceNote",
  "cornerMute",
  "cornerUnmute",
  ...PIT_CMDS,
]);

/** Commandes de la liste qui changent quelque chose ou répondent à une question en attente. */
const LISTED_COMMANDS = new Set<string>(["yes", "no", "ackBox", "stayOut", "watchCancel", "repeat", "mute"]);

/** La lecture stricte couvre-t-elle toute la prise de parole (et pas un mot au milieu) ? */
const covers = (strict: string, free: string) => free.trim().length <= strict.trim().length * 1.3;

export function isAction(id: string): boolean {
  return ACTIONS.has(id) || RADIO_COMMANDS.has(id as AnswerIntent);
}

/**
 * Intention prise dans la liste des commandes : d'abord sur la dictée libre,
 * puis sur la reconnaissance stricte de la même prise de parole. Une question
 * longue (> 4 mots) n'y passe qu'en l'absence d'IA : sinon un mot-clé comme
 * « devant » détournerait une vraie question ouverte destinée au Coach IA.
 */
export function commandFromPhrases(free: string, strict: string, lang: string, aiReady: boolean): AnswerIntent | null {
  const words = free.trim().split(/\s+/).filter(Boolean).length;
  const short = words <= 4;
  if (free.trim() && (short || !aiReady)) {
    const m = matchIntent(free, lang);
    if (m) return m as AnswerIntent;
  }
  if (strict.trim() && (short || !aiReady)) {
    const m = matchIntent(strict, lang);
    // La grammaire fermée colle un mot à n'importe quel son : un « non » strict ne vaut
    // que seul, pas à la place d'une dictée libre qui a entendu autre chose.
    // Même règle pour toute commande : « coupe » lu dans « le moteur coupe » n'en est pas une.
    const listed = !!m && LISTED_COMMANDS.has(m) && !!free.trim();
    if (m && !(listed && (m === "yes" || m === "no" || !covers(strict, free)))) return m as AnswerIntent;
  }
  return null;
}

/**
 * « Répare tout » entendu « elle est partout » par la dictée libre : la liste, elle, l'a
 * bien lu. Prise de parole courte seulement (4 mots), avec ou sans IA : la liste fermée colle
 * ses mots sur n'importe quelle phrase (« elle est partout cette poussière »). Dictée libre
 * d'abord. À part, car un ordre du stand se relit avant d'être écrit.
 */
export function repairFromList(free: string, strict: string, lang: string): RepairIntent | null {
  const words = free.trim().split(/\s+/).filter(Boolean).length;
  if (words > 4) return null;
  if (free.trim() && matchIntent(free, lang)) return null;
  return repairIntent(strict, lang);
}

/**
 * « C'est faux », « wrong », « falsch »… sont à la fois un « non » et la note
 * « fausse » de la dernière annonce (même phrase exacte, même score). Un non
 * quand une question ou un ordre de stand attend une réponse, la note sinon.
 */
export function noOrWrong(intent: AnswerIntent | null, candidates: AnswerIntent[], answerPending: boolean): AnswerIntent | null {
  if (intent === "no" && !answerPending && candidates.includes("rateWrong")) return "rateWrong";
  return intent;
}
