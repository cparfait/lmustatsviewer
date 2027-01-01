/**
 * Cycle d'un ordre du menu des stands relu : ouverture, réponse (« oui » / « non »,
 * à la voix ou depuis la tablette), et publication de l'état pour la régie tablette.
 *
 * La régie affiche ce qui va être fait (ordre relu, en attente du « oui ») et, quelques
 * secondes, ce qui vient d'être fait. Ici, on ne fait que publier : la tablette lit
 * l'état dans sa trame (`ui_pit`, `regie.rs`).
 */

import i18next, { type TFunction } from "i18next";
import { invoke } from "@tauri-apps/api/core";
import { appLog, isTauri, live, type LiveData } from "@/lib/api";
import { engineer } from "@/lib/engineer/state";
import { PIT_ORDER_TTL_S } from "./pitOrder";
import { applyPitChangesResult, spokenPitChange, type PitChange } from "./pitVoice";

/** Horloge des ordres relus (s) : la même base que les questions de l'ingénieur. */
export const orderClockS = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;

/** Fenêtre de la réponse sans mot déclencheur (relecture comprise, freinage éventuel). */
const ANSWER_WINDOW_S = 25;

/** État publié pour la tablette. */
export type PitOrderState = "pending" | "done" | "failed" | "cancelled" | "stale";
export interface PitOrderFeed {
  state: PitOrderState;
  /** Réglages, lisibles (« 42 litres », « FL TIRE: Neuf Medium »). */
  items: string[];
  notes?: string;
  /** D'où vient l'ordre : la voix du pilote ou la tablette. */
  source: "voice" | "tablet";
  /** Validité d'un ordre en attente (s). */
  ttl_s: number;
}

/** Publie l'état de l'ordre pour la régie tablette (sans effet hors de l'app). */
export function publishPitOrder(state: PitOrderState, changes: PitChange[], source: PitOrderFeed["source"] = "voice", notes?: string): void {
  if (!isTauri()) return;
  const order: PitOrderFeed = { state, items: changes.map((c) => spokenPitChange(c, i18next.t)), source, ttl_s: PIT_ORDER_TTL_S, ...(notes ? { notes } : {}) };
  invoke("regie_set_pit_order", { order }).catch(() => {});
}

/**
 * Ordre relu : le micro écoutera la réponse sans mot déclencheur, juste après la
 * voix de l'ingénieur (mot déclencheur actif seulement ; sinon, la touche radio).
 */
export function expectAnswer(seconds = ANSWER_WINDOW_S, grammar = answerGrammar(i18next.language)): void {
  if (!isTauri()) return;
  invoke("voice_input_expect_answer", { seconds, grammar }).catch(() => {});
}

/**
 * Réponses attendues après une relecture, écrites comme le modèle de dictée les
 * connaît (accents, apostrophes). Relues à part, en liste fermée : un « oui » court,
 * souvent mal transcrit par la dictée libre, est alors bien reconnu.
 */
const ANSWERS: Record<string, string[]> = {
  fr: ["oui", "ouais", "oui oui", "non", "non non", "ok", "d'accord", "je confirme", "confirme", "c'est bon", "vas-y", "valide", "affirmatif", "négatif", "annule", "laisse tomber", "reçu"],
  en: ["yes", "yeah", "yep", "no", "nope", "ok", "okay", "confirm", "go ahead", "do it", "affirmative", "negative", "cancel", "copy", "roger"],
  es: ["sí", "no", "vale", "de acuerdo", "confirmo", "adelante", "hazlo", "afirmativo", "negativo", "cancela"],
  de: ["ja", "nein", "okay", "genau", "bestätige", "mach das", "passt", "abbrechen", "negativ"],
  it: ["sì", "no", "ok", "va bene", "d'accordo", "confermo", "vai", "fallo", "affermativo", "negativo", "annulla"],
  pt: ["sim", "não", "ok", "beleza", "pode ser", "confirmo", "confirmado", "pode ir", "manda", "faz isso", "afirmativo", "negativo", "positivo", "cancela"],
  ru: ["да", "ага", "да да", "нет", "не надо", "нет нет", "окей", "хорошо", "ладно", "давай", "подтверждаю", "верно", "всё верно", "правильно", "делай", "конечно", "так точно", "понял", "принято", "отрицательно", "отмена", "отмени", "отставить", "забудь"],
  pl: ["tak", "no", "no tak", "nie", "nie nie", "okej", "dobra", "dobrze", "zgoda", "jasne", "potwierdzam", "zgadza się", "pewnie", "dawaj", "rób", "zrób to", "przyjąłem", "negatywnie", "anuluj", "odwołaj", "zostaw"],
  nl: ["ja", "ja ja", "jawel", "jep", "nee", "nee nee", "neen", "oké", "is goed", "prima", "akkoord", "klopt", "zeker", "bevestigd", "ik bevestig", "doe maar", "doe het", "begrepen", "ontvangen", "negatief", "annuleer", "laat maar", "toch niet"],
};
export const answerGrammar = (lang: string): string[] => ANSWERS[lang.slice(0, 2)] ?? ANSWERS.en;

/** Trace d'un ordre du stand dans `app.log` (relu, validé, refusé, périmé…). */
function logOrder(what: string, changes: PitChange[]): void {
  const items = changes.map((c) => `${c.name.trim()} → ${c.label.trim()}`).join(" ; ");
  void appLog.write("info", "radio", `stand : ${what}${items ? ` — ${items}` : ""}`).catch(() => {});
}

/** Ouvre un ordre relu (attend le « oui ») et le montre sur la tablette. */
export function openPitOrder(changes: PitChange[], lap: number, notes?: string): void {
  logOrder(`ordre relu, attend le oui (tour ${lap})`, changes);
  engineer.pitOrders.open({ changes, lap, at: orderClockS() });
  pending = changes;
  pendingNotes = notes;
  publishPitOrder("pending", changes, "voice", notes);
  expectAnswer();
}

/** L'ordre relu qui attend encore son « oui » (délai non dépassé), ou `null`. */
export function waitingPitOrder(): { changes: PitChange[]; notes?: string } | null {
  const changes = engineer.pitOrders.peek(orderClockS());
  return changes.length ? { changes, notes: pendingNotes } : null;
}

/** L'ordre en attente est abandonné sans réponse du pilote (un ordre plus récent le remplace). */
export function dropPitOrder(why: string): void {
  if (!engineer.pitOrders.cancel()) return;
  logOrder(why, pending);
  publishPitOrder("cancelled", pending);
}

/** Réglages de l'ordre en attente (pour les publier s'il est refusé ou périmé). */
let pending: PitChange[] = [];
/** Remarques dites avec lui (autonomie, arrêt de plus), pour la tablette. */
let pendingNotes: string | undefined;

/** Fin du dernier ordre écrit dans le menu du jeu (s, `orderClockS`). */
let writtenAt = -Infinity;
/** Délai pendant lequel un refus seul vise l'ordre qui vient d'être écrit (s). */
const TAKE_BACK_S = 30;

/**
 * Un ordre vient d'être écrit : « annule », « laisse tomber » le reprennent (le retour arrière
 * est relu, D-42) au lieu d'un « reçu » qui laissait croire qu'il était retiré.
 */
export function orderJustWritten(): boolean {
  return orderClockS() - writtenAt <= TAKE_BACK_S;
}

/**
 * Réponse à l'ordre relu. `null` : aucun ordre n'attendait. Sinon, la phrase de
 * l'ingénieur (fait, refusé, trop tard…).
 */
export async function resolvePitOrder(yes: boolean, data: LiveData | null, t: TFunction): Promise<string | null> {
  if (!engineer.pitOrders.waiting) return null;
  const changes = pending;
  if (!yes) {
    engineer.pitOrders.cancel();
    logOrder("ordre annulé par le pilote", changes);
    publishPitOrder("cancelled", changes);
    return t("live.spPitOrderCancelled");
  }
  // Voie des stands et tour bouclé n'y font rien : seul l'arrêt au box (`pit_state` 3) est trop tard.
  const take = engineer.pitOrders.take(orderClockS());
  if (take.kind === "go" && data?.player?.pit_state === 3) {
    logOrder("oui trop tard : voiture arrêtée au box, rien écrit", take.changes);
    publishPitOrder("stale", take.changes);
    return t("live.pitReqTooLate");
  }
  if (take.kind === "go") {
    const r = await applyPitChangesResult(take.changes, t);
    writtenAt = orderClockS();
    publishPitOrder(r.ok ? "done" : "failed", take.changes);
    return r.text;
  }
  if (take.kind === "stale") {
    logOrder(`oui après le délai de ${PIT_ORDER_TTL_S} s, rien écrit`, changes);
    publishPitOrder("stale", changes);
    return t("live.spPitOrderStale");
  }
  return null;
}

/**
 * Réglage demandé à la main depuis la tablette (écran Stand) : écrit tout de suite,
 * relu par le jeu, comme un ordre validé. Libellé « élément : option ».
 */
export async function applyRegiePitSet(name: string, index: number, t: TFunction): Promise<boolean> {
  const menu = await live.pitMenu().catch(() => []);
  const item = menu.find((m) => m.name === name);
  const option = item?.options[index];
  if (!item || option == null) {
    logOrder(`tablette : élément « ${name} » ou option ${index} absent du menu`, []);
    publishPitOrder("failed", [{ name, index, label: name }], "tablet");
    return false;
  }
  const change: PitChange = { name, index, label: `${name.replace(/:\s*$/, "")} ${option}` };
  if (item.current === index) {
    publishPitOrder("done", [change], "tablet");
    return true;
  }
  const r = await applyPitChangesResult([change], t);
  writtenAt = orderClockS();
  publishPitOrder(r.ok ? "done" : "failed", [change], "tablet");
  return r.ok;
}
