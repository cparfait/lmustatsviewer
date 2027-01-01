/**
 * Répondre à une question posée à l'ingénieur — logique **unique** partagée par
 * la touche « Parler à l'ingénieur », l'ancienne touche « Parler » du spotter, le
 * mot déclencheur et le bouton « Tester l'ingénieur » de la Config.
 *
 * Ordre de décision (le local d'abord : instantané, gratuit, chiffres exacts) :
 *  1. commandes (alerte « préviens-moi », répète, coupure, accusés, régimes radio) ;
 *  2. intention reconnue par le routeur (tournures naturelles) ;
 *  3. **liste des commandes** (phrases éditables de la Config) : sur la dictée
 *     libre, puis sur la reconnaissance stricte de la même prise de parole ;
 *  4. Coach IA pour une question ouverte, s'il est configuré ;
 *  5. sans IA : meilleure supposition locale, sinon « pas compris » (ou « vérifie
 *     que le coach IA est bien branché » s'il est activé mais incomplet).
 * La reconnaissance « stricte seule » reproduit l'ancienne touche du spotter.
 */

import { lapVoice } from "@/lib/spotter";
import type { AIProvider } from "@/lib/ai/types";
import { spokenDriverName, writtenDriverName } from "@/lib/driverName";
import { emit as emitOut } from "@tauri-apps/api/event";
import type { TFunction } from "i18next";
import { useAppStore } from "@/stores/app";
import { appLog, live, type LiveData } from "@/lib/api";
import { isJunkTranscript } from "@/lib/voicePolicy";
import { effectivePitLoss } from "@/lib/lmuRest";
import { announceAnswer as announceAnswerOut, announceLocal as announceLocalOut, cancelSpeech, dropPendingDecisions, repeatLast } from "@/lib/voice";
import { dictLang } from "@/i18n/dicts";
import { womanSpeaks } from "@/lib/speaker";
import { banterFacts, banterMessages, cleanComeback, echoes, goodComeback, isUncensoredModel, pickLine, pickName, type BanterTurn } from "@/lib/engineer/banter";
import { INSULT_WARN_AT, countInsult, hasRequest, isInsult, resetInsults, wantsSilence, withoutInsults } from "@/lib/engineer/insults";
import { advisedPhase, feelPending, feelPhaseGrammar, parseFeelPhase } from "@/lib/engineer/carFeel";
import { condMet, dropsPlan, parseConditional } from "@/lib/engineer/conditionalOrder";
import { compoundAnswerKey } from "@/lib/engineer/compoundAsk";
import { asksMissingAbs, saysNoAbs } from "@/lib/ai/knowledge/lmu-glossary";
import { amendedAmount, amendedWithRest, type Amended } from "@/lib/engineer/orderAmend";
import { getProvider } from "@/lib/ai/providers";
import { aiUnitText } from "@/lib/ai/aiUnits";
import { askCoachVoice, chat, classifyIntent, errorMessage, extractPitOrder, friendlyError } from "@/lib/ai/coach";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { ANSWER_MAX_S, answerStale, type SessionKey } from "./answerFreshness";

/** Délai maximal d'une étape IA préalable (extraction d'ordre, choix d'intention). */
const AI_STEP_MS = 8000;
/** Délai maximal de la réponse IA : au-delà, elle serait jetée comme tardive. */
const AI_ANSWER_MS = 15000;

/** Promesse rejetée après `ms` (l'appel HTTP continue, sa réponse est ignorée). */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e) => {
        clearTimeout(id);
        reject(e);
      },
    );
  });
}
import { classifyCrashReply, damageReport } from "./crashReply";
import { safetyIntentOf } from "./safetyTopic";
import { aiErrorKind, type AiErrorKind } from "@/lib/ai/errorKind";
import { VariantPicker, splitVariants } from "@/lib/engineer/variants";
import { noAnswerKey, radioErrorKey } from "@/lib/engineer/radioErrors";
import { buildStatus } from "@/lib/spotter";
import { route, asksLess, quietTopics, INTENT_HELP, aiTopicChoices, mayPickTopic, extractEntities, normalize, type AnswerIntent } from "@/lib/engineer/router";
import { radioLog, type Rating } from "@/lib/engineer/radioFeedback";
import { keepWrongExcerpt } from "@/lib/engineer/wrongExcerpt";

const RATING_OF: Record<string, Rating> = {
  rateUseful: "useful",
  rateUseless: "useless",
  rateLate: "late",
  rateWrong: "wrong",
};
import { answerIntent, citedCornerAnswer, feelAdvice, feelToAsk, lossesAt, currentPitWindow, findCited, registerWatch } from "@/lib/engineer/answers";
import { FOLLOW_UP_S, followUp, hasPronoun, splitQuestions, type LastAsk } from "@/lib/engineer/dialogue";
import { buildLiveCoachContext } from "@/lib/ai/context/records-context";
import { coachRecentDiagnostics } from "@/lib/coach";
import { commandFromPhrases, isAction, noOrWrong, repairFromList } from "@/lib/engineer/commandPick";
import { pitOrderAnswer, refusesOrder } from "@/lib/engineer/answerPick";
import { toast as toastOut, toastError as toastErrorOut, toastSuccess as toastSuccessOut } from "@/stores/dialogs";
import { KIND_FACTS, MAX_FACTS, factsBlock } from "@/lib/ai/facts";
import { driverRadio, type DriverUtterance } from "./driverRadio";
import { heardWell, missedPhrases, wasWrong } from "./missedPhrases";
import { knowledgeAsk, takesKnowledge } from "@/lib/engineer/knowledgeAsk";
import { communityAnswer, communityAspect, communityKnows, isCommunityQuestion, loadVoiceCommunity, type VoiceCommunity } from "@/lib/ai/context/community-voice";
import { COMMUNITY_BRIEF, KNOWLEDGE_BRIEF, asksDetail, promptVarsFrom, questionBrief, questionKind, stationary } from "@/lib/ai/prompts/briefs";
import { radioCard } from "@/lib/ai/knowledge/engineering-cards";
import { knowledgeContext } from "@/lib/ai/knowledge/lmu-glossary";
import {
  PIT_CMDS,
  changesLabel,
  preparePitCommand,
  pendingFuel,
  preparePitOrderFrom,
  type PitChange,
  type PitCmd,
} from "@/lib/engineer/pitVoice";
import { mentionsPit, orderSize, parsePitOrder, parsePitOrderJson, type FuelOrder, type PitOrder } from "@/lib/engineer/pitRequest";
import { plannedPitLap } from "@/lib/engineer/pitWindow";
import { MAX_LAP_REPORTS, parseLapReport, stopCandidates } from "@/lib/engineer/lapReports";
import { parseAlarm } from "@/lib/engineer/alarm";
import { engineer } from "@/lib/engineer/state";
import { dropPitOrder, openPitOrder, orderClockS, orderJustWritten, resolvePitOrder, waitingPitOrder } from "@/lib/engineer/pitOrderFlow";
import { cancelHeldAnswer, heldOrder, holdAnswer, shouldHold, type HeldOrder } from "@/lib/engineer/answerHold";
import { saveNoteHere } from "@/lib/useVoiceNotes";
import { citedCorner, cornerHere, findCorner, metresToExit, nextCorner, parseCornerCommand, trackCornerList, type TrackCorner } from "@/lib/engineer/cornerMute";
import { useMutedCorners } from "@/lib/engineer/mutedCornerStore";
import { cornerNamesBlock } from "@/lib/ai/knowledge/corner-names";
import { circuitCorners, cornerNamer } from "@/lib/engineer/cornerVoice";
import { formatRecentDiagnostics } from "@/lib/engineer/recentDiag";
import { usesRadioPrompt } from "@/lib/ai/prompts/radio";
import { listedRanks } from "@/lib/ai/voiceRank";
import { askedCar, checkVoiceAnswer, pastLapAsked, plain, repairVoiceAnswer, trimToWords, type GuardReason } from "@/lib/ai/voiceGuard";
import { lastTrackHistory, trackHistoryBlock } from "@/lib/engineer/trackRecall";
import { CLARIFY_MAX, THREAD_MS, clarifyStreak, heardQuote, isClarification, mayClarify, sttUnsure, type Exchange } from "@/lib/engineer/askRules";
import { deliverRadio } from "@/lib/engineer/radioSplit";
import { FLAG_RADIO_SPLIT, readConfigFlag } from "@/lib/configFlag";
import { firstRunReply, type FirstRunReply } from "@/lib/engineer/firstRunReplies";
import { playFirstRunReply, stopOnboardingNarration } from "@/lib/onboardingNarration";
import { matchIntent } from "@/lib/spotterCommands";
import { SIDE_ANSWER_KEYS, sideAnswer, sideClockS, sideReader } from "@/lib/engineer/sideCheck";
import { parseRecall, spokenHistory } from "@/lib/engineer/recall";
import { parseWhyNotTold } from "@/lib/engineer/whyNotTold";
import { carOnly, carPickGrammar, carPickPending, parseCarPickReply } from "@/lib/engineer/carPick";
import { isOffRole } from "@/lib/engineer/offRole";
import { periodicOnceOnly } from "@/lib/engineer/lapReports";
import { onlyThisSession } from "@/lib/engineer/radioHabits";
import { forgetRadio, kindOf, nextVoiceRate, radioRecap, talkLess, talkMore } from "@/lib/engineer/radioHabitReplies";
import { notAtWheel, notAtWheelText } from "@/lib/engineer/pitVoice";
import { isWetCompound } from "@/lib/engineer/tyres";
import { carPickAnswer, type AnswerOpts } from "@/lib/engineer/answers";
import type { Entities } from "@/lib/engineer/router";
import { parseLapPrefReply } from "@/lib/engineer/lapPrefReply";
import { expectAnswer } from "@/lib/engineer/pitOrderFlow";
import { isAskable, learnedPhrases, pendingGuess } from "@/lib/engineer/didYouMean";
import { coachNotes, notesBlock, parseNoteCommand, spokenNotes, type NoteCommand } from "@/lib/engineer/coachNotes";
import { fillSlots, hasSlots, slotsBlock, slotValues } from "@/lib/ai/voiceSlots";
import { gearboxFixed } from "@/lib/engineer/gearing";
import { carNumber, radioClass } from "@/lib/engineer/text";
import { setups as setupsApi, type SetupEntry, type SvmFile } from "@/lib/api";
import { findLoadedEntry, loadedSetup } from "@/lib/loadedSetup";
import { svmOfEntry } from "@/lib/setupNotches";
import { onSpeechEvent } from "@/lib/voice";

// Historique des phrases réellement dites (début de lecture) : redite ciblée
// (« répète ce que tu as dit sur les pneus », `recall.ts`).
onSpeechEvent((e) => {
  if (e.type === "start") spokenHistory.add(e.text, Date.now());
});

/** Setup chargé (fichier `.svm` relu), sinon null. Jamais d'erreur : hors jeu, rien n'est lu. */
async function loadedSvm(data: LiveData | null): Promise<SvmFile | null> {
  const loaded = loadedSetup(data?.rest)?.setup;
  if (!loaded?.folder) return null;
  const all = await setupsApi.entries().catch(() => [] as SetupEntry[]);
  const entry = Array.isArray(all) ? findLoadedEntry(all, loaded) : null;
  if (!entry) return null;
  return (await setupsApi.getContent(entry.id).catch(() => null)) ?? svmOfEntry(entry);
}

/** Boîte non réglable d'après le setup chargé, sinon `undefined` (la classe décide alors, `gearboxFixed`). */
async function loadedGearFixed(data: LiveData | null): Promise<boolean | undefined> {
  const svm = await loadedSvm(data);
  if (!svm) return undefined;
  const me = data?.standings.find((s) => s.is_player);
  return gearboxFixed(radioClass(me?.vehicle_class ?? ""), svm);
}

/** Relecture d'un ordre de stand, avec ses conséquences chiffrées s'il y en a. */
/**
 * La quantité de l'ordre qui attend est corrigée, seule ou avec autre chose (« garde les pneus
 * et mets-en 25 », D-141). `rest` : l'autre moitié, un ordre qui ne parle pas d'essence.
 */
function orderFix(norm: string, lang: string): { amount: Amended; rest: PitOrder | null } | null {
  const alone = amendedAmount(norm, lang);
  if (alone) return { amount: alone, rest: null };
  for (const x of amendedWithRest(norm, lang)) {
    const rest = parsePitOrder(x.rest, lang);
    if (rest && orderSize(rest) && !rest.fuel) return { amount: x.amount, rest };
  }
  return null;
}

function confirmText(t: TFunction, what: string, notes?: string): string {
  return notes ? t("live.spPitOrderConfirmNotes", { what, notes }) : t("live.spPitOrderConfirm", { what });
}

// Phrases radio d'échec (« pas compris », coach indisponible) : variantes
// « A | B | C » en rotation ; rappels de cause déjà dits (cf. `radioErrorKey`).
const radioPicker = new VariantPicker();
const hintedErrors = new Set<AiErrorKind>();

const LANG_NAME: Record<string, string> = {
  fr: "French", en: "English", es: "Spanish", de: "German", it: "Italian", pt: "Brazilian Portuguese", "pt-PT": "European Portuguese", ru: "Russian", pl: "Polish", nl: "Dutch",
};

/** Consigne du coach IA pour l'easter egg (le pilote vient de jurer à la radio). */
function insultAiBrief(name: string): string {
  return [
    `EASTER EGG — the driver (${name}) just swore at you on the radio instead of asking a question.`,
    `For this one answer, forget being calm and factual: you are a witty race engineer with great comic timing.`,
    `Reply in one or two short spoken sentences, in the driver's language, with a real joke: a punchline, irony,`,
    `an absurd racing comparison or playful self-mockery. Never just "calm down" or "stay focused".`,
    `Friendly, never vulgar, never insulting back, no emoji; call the driver "${name}". No race data, no advice.`,
  ].join(" ");
}

/** Consigne du coach IA quand le pilote jure en posant une vraie question. */
function insultJabBrief(name: string): string {
  return [
    `The driver (${name}) swore while asking this on the radio.`,
    `Start with ONE short, really funny jab calling the driver "${name}" (friendly, never vulgar, no emoji),`,
    `then a quick "anyway, here's the info" in the driver's language, then answer the question normally with the facts.`,
  ].join(" ");
}

/** Une formulation de la phrase radio `key` (gabarit à variantes). */
export function radioLine(t: TFunction, key: string, vars?: Record<string, string | number>): string {
  return radioPicker.pick(key, vars ? t(key, vars) : t(key));
}

/**
 * Fournisseur / modèle / clé réellement utilisés par le coach **vocal**.
 *
 * Le vocal peut tourner sur un fournisseur DISTINCT de celui de l'analyse
 * (`aiVoiceProvider` non vide) : il faut alors sa propre clé et son propre
 * modèle, sans repli sur ceux de l'analyse. Sinon : même fournisseur, modèle
 * vocal (plus rapide) s'il est défini et le modèle d'analyse à défaut.
 */
export function resolveVoiceTarget(st: {
  aiProvider: string;
  aiModel: string;
  aiVoiceProvider: string;
  aiVoiceModel: string;
  aiProviderKeys: Record<string, string>;
}) {
  const separate = st.aiVoiceProvider !== "";
  const providerId = separate ? st.aiVoiceProvider : st.aiProvider;
  return {
    provider: getProvider(providerId),
    model: separate ? st.aiVoiceModel : st.aiVoiceModel || st.aiModel,
    apiKey: st.aiProviderKeys[providerId] ?? "",
  };
}

/** L'ingénieur rend les insultes : réglage activé ET modèle vocal non censuré (D-133). */
export function insultsBack(st: Parameters<typeof resolveVoiceTarget>[0] & { aiInsultBack: boolean }): boolean {
  return st.aiInsultBack && isUncensoredModel(resolveVoiceTarget(st).model);
}

/** Dispute en cours : reprise dans l'appel suivant, oubliée après trois minutes de calme. */
let quarrel: (BanterTurn & { at: number })[] = [];
/** Essais avant la réplique toute prête, et temps total : on n'attend pas une blague. */
const COMEBACK_TRIES = 3;
const COMEBACK_MS = 6000;
/** Une question suit : sa réponse ne doit pas attendre la réplique. */
const COMEBACK_QUICK_MS = 2500;

/**
 * Réplique à une injure (D-133) : appel à part, sans prompt radio ni données de course à commenter.
 * Jamais de relais vers un autre service : l'injure ne part qu'au modèle choisi par le pilote.
 */
async function askComeback(said: string, name: string, lang: string, t: TFunction, first: number): Promise<{ text: string; viaAi: boolean }> {
  const target = resolveVoiceTarget(useAppStore.getState());
  const ready = t("coach.insultBackReplies", { name });
  const list = (key: string) => splitVariants(t(`coach.${key}`));
  const [idioms, names] = [list("insultBackIdioms"), list("insultBackNames")];
  const cars = (await live.getData().catch(() => null))?.standings ?? [];
  const facts = banterFacts(cars, list("insultBackFacts"));
  const start = Date.now();
  quarrel = quarrel.filter((x) => start - x.at < 3 * 60_000).slice(-6);
  let text = "";
  for (let i = 0; i < COMEBACK_TRIES && !text && target.provider; i++) {
    // Modèle pas encore en mémoire : le premier essai a le délai normal d'une réponse.
    const left = i ? Math.min(first, COMEBACK_MS) - (Date.now() - start) : first;
    if (left <= 0) break;
    const line = pickLine(facts, idioms, quarrel);
    const swear = pickName(names, said, quarrel, lang);
    // Deux échanges suffisent au fil : au-delà, un petit modèle se recopie.
    const ask = banterMessages({ name, woman: womanSpeaks(lang), language: LANG_NAME[dictLang(lang)] ?? "English", said, line, swear, examples: splitVariants(ready), past: quarrel.slice(-2) });
    const raw = await withTimeout(chat(target.provider, target.model, target.apiKey, ask, 90, true, { use: "radio", temperature: 0.7 }), left).catch(() => null);
    if (raw === null) break;
    const reply = cleanComeback(stripMd(raw).trim(), lang);
    if (goodComeback(reply, { said, line, past: quarrel, lang })) text = reply;
  }
  const viaAi = !!text;
  // Toute prête : la suivante si elle renvoie l'injure du pilote.
  for (let i = 0; i < 3 && (!text || (!viaAi && echoes(text, said, lang))); i++) text = radioPicker.pick("coach.insultBackReplies", ready);
  quarrel.push({ said, reply: text, at: Date.now() });
  return { text, viaAi };
}

/** « Retiens que… », « relis mes notes du circuit », « oublie la dernière note » : fait et réponse dite. */
function noteReply(cmd: NoteCommand, d: LiveData | null, t: TFunction): string {
  const track = d?.connected ? (d.session?.track ?? "") : "";
  const cls = d?.standings.find((s) => s.is_player)?.vehicle_class ?? "";
  if (!track || !cls) return radioLine(t, "live.spNoteNoTrack");
  if (cmd.kind === "keep") {
    coachNotes.keep(track, cls, cmd.text, Date.now());
    return radioLine(t, "live.spNoteKept", { note: cmd.text });
  }
  const here = coachNotes.here(track, cls);
  if (!here.length) return radioLine(t, "live.spNotesNone");
  if (cmd.kind === "read") return radioLine(t, "live.spNotesHere", { notes: spokenNotes(here) });
  if (cmd.kind === "forgetAll") {
    coachNotes.forgetHere(track, cls);
    return radioLine(t, "live.spNotesForgotten");
  }
  coachNotes.forget(here[here.length - 1]);
  return radioLine(t, "live.spNoteForgotten");
}

/** Retire un markdown léger pour la lecture vocale. */
export function stripMd(s: string): string {
  return s
    .replace(/[*_`#>]/g, "")
    .replace(/\n{2,}/g, ". ")
    .trim();
}

/** Bloc « coaching récent par virage » joint au contexte de l'IA (« pourquoi ? »). */
function recentDiagnosticsBlock(): string {
  return formatRecentDiagnostics(coachRecentDiagnostics(), (uid) => cornerNamer.labelForUid(uid));
}

export { isAction };

// ── Fil radio joint au coach vocal ──────────────────────────────────────────

const exchanges: Exchange[] = [];

/** Fenêtre où un « oui / non » répond encore à la question posée par l'IA. */
const AI_QUESTION_S = 60;

/** Dernière réponse de l'IA si c'était une question (≤ 60 s), sinon null. */
export function pendingAiQuestion(now: number, list: readonly Exchange[] = exchanges): string | null {
  const last = list.at(-1);
  if (!last || now - last.at > AI_QUESTION_S * 1000) return null;
  return /\?\s*$/.test(last.a.trim()) ? last.a.trim() : null;
}

function rememberExchange(q: string, a: string, clarify = isClarification(a)): void {
  exchanges.push({ q, a, at: Date.now(), clarify });
  if (exchanges.length > 6) exchanges.splice(0, exchanges.length - 6);
}

/**
 * Ce que l'ingénieur a déjà dit (annonces retenues par l'arbitre) et les derniers
 * échanges avec le pilote : l'IA ne contredit pas une annonce qu'elle ignorait, et
 * comprend « et derrière ? » ou une réponse d'un mot à sa propre question.
 */
function radioThreadBlock(now = Date.now()): string {
  const said = radioLog.entries.filter((e) => now - e.at <= THREAD_MS).slice(-6);
  const ex = exchanges.filter((e) => now - e.at <= THREAD_MS).slice(-3);
  if (!said.length && !ex.length) return "";
  const ago = (at: number) => `${Math.max(1, Math.round((now - at) / 1000))} s ago`;
  const lines = ["## Radio thread (what you already said; stay consistent with it, most recent last)"];
  for (const e of said) lines.push(`- ${ago(e.at)}, announcement: ${e.text}`);
  for (const e of ex) lines.push(`- ${ago(e.at)}, driver asked: "${e.q}" → you answered: "${e.a}"`);
  const streak = clarifyStreak(exchanges, now);
  if (streak >= CLARIFY_MAX)
    lines.push(
      "You have already asked the driver to repeat or clarify twice in a row: do NOT ask again. Give your best reading of what they want, say which reading you took, and answer it; if nothing is plausible, say in one sentence that you leave it for now.",
    );
  else if (streak === 1)
    lines.push(
      "You have just asked the driver to repeat. Do not simply ask again: offer the two most likely readings in the simplest words and let them pick with one word.",
    );
  return lines.join("\n");
}

/** Repli honnête quand la réponse de l'IA est écartée (clé i18n à variantes). */
function guardFallbackKey(reason: GuardReason, askWhere: boolean): string {
  if (reason === "emptyAck") return askWhere ? "coach.guardAckWhere" : "coach.guardAckEmpty";
  if (reason === "number" || reason === "target" || reason === "meta") return "coach.guardNoData";
  if (reason === "unit") return "coach.guardUnit";
  if (reason === "premise") return "coach.guardPremise";
  if (reason === "contradiction" || reason === "myth") return "coach.guardContradiction";
  if (reason === "promise" || reason === "done") return "coach.guardNoAction";
  return "coach.guardUnsure";
}

/** Dernière question de données répondue en local (reprise « et la 7 ? », pronoms). */
let lastAsk: LastAsk | null = null;
/** Heure (ms) de la dernière réponse à une question du pilote. */
let lastAnswerAt = 0;
/** Son texte : joint à l'extrait gardé quand le pilote dit « c'est faux ». */
let lastAnswerText = "";
/** Tournure retenue qui a donné cette réponse (vide : compris par le routeur). */
let lastLearned = "";
/** Questions qui portent sur une voiture : on peut les reprendre pour une autre. */
const FOLLOW_INTENTS = new Set<string>(["gap", "carInfo", "positionOf", "rival", "rivalStops", "canOvertake", "ahead", "behind"]);
/** Celles qui lisent la voiture citée (numéro, place ou nom) dans la phrase. */
const CAR_AWARE = new Set<string>(["carInfo", "positionOf", "rivalStops"]);

export interface AskOptions {
  lang: string;
  t: TFunction;
  /** `auto` = comportement réel ; `local` = comme sans IA ; `ai` = force le Coach IA. */
  mode?: "auto" | "local" | "ai";
  /** Reconnaissance stricte de la même prise de parole (liste des commandes). */
  strict?: string;
  /** Test depuis la Config : les commandes sont reconnues mais **pas exécutées**. */
  dryRun?: boolean;
  /** Arrêt demandé (démontage) : rien n'est dit après coup. */
  disposed?: () => boolean;
  /** Confiance moyenne de la dictée libre (0..1, Vosk), si connue. */
  confidence?: number | null;
  /** Banc de test du Coach IA (dev) : rien n'est prononcé ni affiché. Avec `dryRun`. */
  silent?: boolean;
  /** Banc de test : modèle essayé à la place de celui réglé, Coach IA activé ou non. */
  target?: { provider: AIProvider; model: string; apiKey: string };
  /** Banc de test : ce qui s'est passé avant la phrase finale. */
  debug?: (d: AskDebug) => void;
}

/** Étapes d'une question, pour le banc de test du Coach IA (dev). */
export interface AskDebug {
  intent?: string | null;
  knowledge?: boolean;
  /** Données envoyées à l'IA. */
  context?: string;
  /** Réponse de l'IA avant le contrôle. */
  raw?: string;
  /** Défaut trouvé par le contrôle. */
  fault?: string;
}

export interface AskResult {
  /** Ce que l'ingénieur a dit (ou aurait dit). */
  text: string;
  /** Qui a répondu. */
  via: "command" | "local" | "phrases" | "ai" | "fallback" | "none";
  /** Test sans session en cours : la réponse repose sur la course d'exemple. */
  sample?: boolean;
}

/** Libellé d'une commande pour le test (« Commande reconnue : … »). */
function commandLabel(t: TFunction, id: string): string {
  const key = `config.spotterCmd${id[0].toUpperCase()}${id.slice(1)}`;
  const label = t(key);
  return label === key ? id : label.split(" (")[0];
}

/** Virage cité par le pilote, pour l'IA : lequel, ce que le coach y a mesuré, comment le nommer. */
function citedCornerBlock(spot: { said: string; corners: { n: string; name: string | null; dist: number }[] }, lapLen: number): string {
  const which = [...new Set(spot.corners.map((c) => c.name ?? `number ${c.n}`))].join(", ");
  const loss = lossesAt(spot.corners, lapLen)[0];
  return [
    `The driver asks about this corner: ${which}.`,
    loss ? `Measured there: ${loss.meanDt.toFixed(2)} s per lap against the reference (+ = slower).` : "No measured passes there yet: do not invent any.",
    "Say the corner's name, or its number if it has no name, never both.",
  ].join(" ");
}

/** Silence passager jusqu'à la sortie du premier virage de `goals` devant la voiture. */
function quietUntilCorner(goals: TrackCorner[], label: (c: TrackCorner) => string, data: LiveData | null, t: TFunction): string {
  const tel = data?.telemetry;
  const lapLen = data?.session?.track_length ?? 0;
  const pos = tel ? tel.lap_dist_est || tel.lap_dist : 0;
  const goal = tel ? nextCorner(goals, pos, lapLen) : null;
  if (!goal) return t("live.spCornerNoSession");
  engineer.policy.quietForMetres(metresToExit(goal, pos, lapLen), pos, data?.player?.total_laps ?? 0, data?.player?.num_pitstops ?? 0);
  return t("live.spCornerQuietUntil", { n: label(goal) });
}

/**
 * Virage muet à la voix : « silence au virage 3 », « ne me parle pas dans ce virage »,
 * « tu peux reparler au virage 3 ». Mémorisé par circuit (`mutedCornerStore.ts`).
 */
function cornerMuteReply(norm: string, lang: string, data: LiveData | null, t: TFunction): string {
  const cmd = parseCornerCommand(norm, lang);
  const track = data?.session?.track ?? "";
  if (!cmd || !track) return t("live.spCornerNoSession");
  const store = useMutedCorners.getState();
  // Virage cité par son nom : fiche officielle du circuit (un nom peut couvrir deux virages).
  if (cmd.name) {
    const all = circuitCorners([track], data?.track_points ?? [], data?.track_dists ?? [], data?.session?.track_length ?? 0).filter((c) => c.name === cmd.name);
    if (!all.length) return t("live.spCornerUnknown", { n: cmd.name });
    const n = cmd.name;
    if (cmd.until) return quietUntilCorner(all, () => n, data, t);
    if (!cmd.mute) return t(all.map((c) => store.unmute(track, c.n)).some(Boolean) ? "live.spCornerUnmuted" : "live.spCornerNotMuted", { n });
    for (const c of all) store.mute(track, c);
    return t("live.spCornerMuted", { n });
  }
  // Levée par numéro : pas besoin du tracé.
  if (!cmd.mute && cmd.n) return t(store.unmute(track, cmd.n) ? "live.spCornerUnmuted" : "live.spCornerNotMuted", { n: cmd.n });
  const list = trackCornerList(track, data?.track_points ?? [], data?.track_dists ?? []);
  if (!list.length) return t("live.spCornerNoMap");
  const tel = data?.telemetry;
  // « Jusqu'au virage 3 » : silence passager, rien n'est retenu pour le circuit.
  if (cmd.until) {
    const goal = cmd.n ? findCorner(list, cmd.n) : null;
    if (cmd.n && !goal) return t("live.spCornerUnknown", { n: cmd.n });
    return quietUntilCorner(goal ? [goal] : list, (c) => c.n, data, t);
  }
  const c = cmd.n
    ? findCorner(list, cmd.n)
    : tel
      ? cornerHere(list, tel.lap_dist_est || tel.lap_dist, data?.session?.track_length ?? 0)
      : null;
  if (!c) return cmd.n ? t("live.spCornerUnknown", { n: cmd.n }) : t("live.spCornerNotHere");
  if (!cmd.mute) return t(store.unmute(track, c.n) ? "live.spCornerUnmuted" : "live.spCornerNotMuted", { n: c.n });
  store.mute(track, c);
  return t("live.spCornerMuted", { n: c.n });
}

/** La question peut porter sur les plaquettes (intention, supposition ou candidate). */
function aboutPads(r: ReturnType<typeof route>): boolean {
  return r.intent === "brakeWear" || r.guess === "brakeWear" || r.candidates.includes("brakeWear");
}

/**
 * Au garage, le pont REST ne lit plus l'état de la voiture en continu (LMU peut
 * planter sur ses écrans) : pour « plaquettes ? », lecture ponctuelle (côté Rust :
 * joueur dans son box, au plus une toutes les 30 s). Sinon, `data` inchangé.
 */
async function withGamePads(data: LiveData | null): Promise<LiveData | null> {
  if (!data?.rest || data.rest.vehicle.state === "fresh") return data;
  const vehicle = await live.vehicleCondition().catch(() => null);
  return vehicle ? { ...data, rest: { ...data.rest, vehicle } } : data;
}

/**
 * Répond à `question` (dictée libre) : parle, affiche, et renvoie la réponse.
 * La reconnaissance stricte (`o.strict`) prend le relais quand la dictée est mal comprise.
 */
export async function askEngineer(question: string, o: AskOptions): Promise<AskResult> {
  const at = Date.now();
  const res = await askEngineerInner(question, o);
  // Revue d'après séance : ce que le pilote a dit, et si ça a accroché.
  if (!o.dryRun) {
    const prev = driverRadio.entries.at(-1);
    const said: DriverUtterance = {
      at,
      text: (question.trim() || (o.strict ?? "").trim()),
      confidence: o.confidence ?? null,
      via: res.via ?? "",
      answered: !!res.text && res.via !== "fallback",
      cancelled: o.disposed?.() ?? false,
    };
    driverRadio.record(said);
    void noteMissed(prev, said, o.lang).catch(() => {});
  }
  return res;
}

/** Question restée sans réponse, ou réponse à côté aussitôt corrigée : gardée à relire (D-132). */
async function noteMissed(prev: DriverUtterance | undefined, said: DriverUtterance, lang: string): Promise<void> {
  // Dictée douteuse : écartée dans les deux cas, quelle que soit la longueur de la phrase.
  const wrong = wasWrong(prev, said) && !!prev && heardWell(prev);
  const none = said.via === "fallback" && !said.cancelled && heardWell(said);
  if (!wrong && !none) return;
  const st = useAppStore.getState();
  const cars = (await live.getData().catch(() => null))?.standings ?? [];
  const names = [st.playerName, st.radioDriverName, st.radioDriverPhonetic, ...cars.map((c) => c.driver)].filter(Boolean);
  if (wrong && prev) missedPhrases.add(prev.text, route(prev.text, lang).norm, lang, "wrong", names, prev.at);
  if (none) missedPhrases.add(said.text, route(said.text, lang).norm, lang, "none", names, said.at);
}

async function askEngineerInner(question: string, o: AskOptions): Promise<AskResult> {
  // Banc de test (dev) : ni voix, ni notification, ni fil de discussion.
  const off = () => {};
  const announceAnswer: typeof announceAnswerOut = o.silent ? off : announceAnswerOut;
  const announceLocal: typeof announceLocalOut = o.silent ? off : announceLocalOut;
  const toast: typeof toastOut = o.silent ? off : toastOut;
  const toastSuccess: typeof toastSuccessOut = o.silent ? off : toastSuccessOut;
  const toastError: typeof toastErrorOut = o.silent ? off : toastErrorOut;
  const emit: typeof emitOut = o.silent ? async () => {} : emitOut;
  const { lang, t } = o;
  const mode = o.mode ?? "auto";
  const st0 = useAppStore.getState();
  const firstRunTest = o.dryRun && st0.onboardingActive;
  const free = question.trim();
  /** Question de l'IA à laquelle ce « oui / non » répond, s'il y en a une. */
  let aiFollow: string | null = null;
  const strict = (o.strict ?? "").trim();
  const heard = free || strict;
  const gone = () => o.disposed?.() ?? false;

  /** Trame du jeu : lue plus bas, déjà consultée par `say` (arrêté au box : plus d'ordre à relire). */
  let data: LiveData | null = null;
  // Test sans rouler : sans session en cours, la course d'exemple prend le relais.
  let sample = false;
  // Réponse longue de l'IA découpée, un morceau par ligne droite (Atelier, opt-in).
  const split = await readConfigFlag(FLAG_RADIO_SPLIT);
  // Easter egg : phrase amusée dite avant la réponse (juron + vraie question).
  let insultPrefix = "";
  /** Juron + demande : nom du pilote, pour que l'IA fasse elle-même la remarque. */
  let insultName = "";
  let spokenReply = (text: string) => text;
  /** « Non, … » dit devant un ordre en attente : l'annulation est dite avant la réponse. */
  let orderDropped = "";
  /**
   * Autre chose est répondu alors qu'un ordre relu attend : c'était peut-être une correction
   * (« mets-en 30 »), prise pour une question ou pas comprise, et le « oui » suivant écrivait
   * l'ancienne quantité. L'ordre est donc relu avec la réponse, quelle qu'elle soit, et le
   * « oui » porte toujours sur ce qui vient d'être dit (D-140, étendu par D-141).
   */
  const recalled = (): HeldOrder | null => {
    const w = !o.dryRun && !gone() && data?.player?.pit_state !== 3 ? waitingPitOrder() : null;
    if (!w) return null;
    const text = radioLine(t, "live.spPitOrderStill", { what: changesLabel(w.changes, t) });
    return { text, changes: w.changes, open: () => openPitOrder(w.changes, data?.player?.total_laps ?? 0, w.notes) };
  };
  const say = (answer: string, via: AskResult["via"], clip?: FirstRunReply, recompute?: () => Promise<string>, order?: HeldOrder): AskResult => {
    // Relecture d'ordre encore retenue par le freinage : elle part avec cette réponse,
    // sinon l'ordre disparaîtrait sans un mot. Un nouvel ordre la remplace.
    const kept = order || gone() || o.dryRun || !answer ? null : (heldOrder() ?? recalled());
    const readBack = order ?? kept;
    const whole = (a: string) =>
      [orderDropped, a, kept?.text ?? ""].filter(Boolean).reduce((x, p) => `${x.replace(/[.\s]+$/, "")}${/[?!…]$/.test(x.trimEnd()) ? "" : "."} ${p}`);
    // Réponse de l'IA : elle a déjà fait sa remarque (consigne `insultJabBrief`), sauf injure déjà rendue.
    const text = answer ? `${insultPrefix && (via !== "ai" || !insultName) ? `${insultPrefix} ` : ""}${whole(answer)}` : answer;
    // Nouvelle réponse : celle qui attendait le freinage n'a plus lieu d'être.
    if (!gone()) cancelHeldAnswer();
    // Journal : chaque réponse de l'ingénieur (celles du paquet de voix n'étaient pas
    // tracées : « Répare tout » sans réponse visible en relisant la séance). L'IA a sa ligne.
    if (!o.dryRun && text && via !== "ai")
      void appLog.write("info", "voice", `réponse (${via}${gone() ? ", abandonnée : question suivante" : ""}) : « ${text.slice(0, 200)} »`).catch(() => {});
    if (!gone() && !o.silent && text && via !== "command") {
      lastAnswerAt = Date.now();
      lastAnswerText = text;
      lastLearned = fromLearned;
    }
    if (!gone() && !o.silent && text) {
      const spoken = spokenReply(text);
      if (!clip && !(split && via === "ai") && shouldHold(engineer.driver, spoken, Date.now())) {
        // Ne finirait pas avant le freinage : accusé bref, réponse (recalculée) ensuite.
        // Ordre du stand : il ne s'ouvre qu'à la relecture (« reçu » d'ici là n'écrit rien),
        // et l'ordre d'avant, que le pilote vient de remplacer, ne vaut plus.
        // Ordre rappelé : même règle, il ne vaut de nouveau qu'une fois relu.
        if (order) dropPitOrder("ordre remplacé par un plus récent");
        else if (kept && engineer.pitOrders.waiting) dropPitOrder("ordre suspendu jusqu'à sa nouvelle relecture");
        announceAnswer(radioLine(t, "live.spAfterBraking"), lang);
        holdAnswer({
          text: spoken,
          snapshot: () => engineer.driver,
          speak: (s) => announceAnswer(s, lang),
          recompute: recompute ? () => recompute().then((a) => (a ? spokenReply(whole(a)) : "")) : undefined,
          // Une relecture d'ordre survit à la question suivante (« ok », « reçu »).
          gone: readBack ? undefined : gone,
          order: readBack ?? undefined,
        });
      } else if (clip) {
        cancelSpeech();
        void playFirstRunReply(clip, lang, text).then((played) => {
          if (!played && !gone()) announceLocal(text, lang);
        });
      } else {
        readBack?.open();
        if (split && via === "ai") deliverRadio(spoken, lang, gone);
        else announceAnswer(spoken, lang);
      }
      toastSuccess(text);
      void emit("coach-voice", { question: heard, answer: text });
    }
    return sample ? { text, via, sample } : { text, via };
  };

  /** Relit un ordre du stand : il attend le « oui » à partir de l'instant où il est relu. */
  const sayOrder = (changes: PitChange[], lap: number, notes?: string): AskResult => {
    const text = confirmText(t, changesLabel(changes, t), notes);
    return say(text, "command", undefined, undefined, { text, changes, open: () => openPitOrder(changes, lap, notes) });
  };

  // Dictée parasite (« euh » seul, « merci d'avoir regardé » inventé sur un bruit) :
  // jetée sans réponse, comme un appui sans parole utile. La lecture stricte, elle, compte.
  if (!strict && free && isJunkTranscript(free)) {
    if (!o.dryRun) void appLog.write("info", "voice", `dictée jetée (parasite) : « ${free.slice(0, 80)} »`).catch(() => {});
    return { text: "", via: "none" };
  }

  if (!heard) {
    const text = radioLine(t, "coach.voiceUnclear");
    if (!gone()) announceAnswer(text, lang);
    return { text, via: "none" };
  }
  // La question reconnue s'affiche (l'utilisateur voit si la dictée a mal compris).
  toast(`🎤 ${heard}`);
  void emit("coach-voice", { question: heard, answer: null });
  if (firstRunTest) {
    stopOnboardingNarration();
    const reply = firstRunReply(heard, lang);
    if (reply) {
      resetInsults();
      return say(t(`onboardingVoice.${reply}`), "local", reply);
    }
  }
  // Mémoire du circuit. Une demande que l'app sait déjà tenir (« retiens que je veux mon
  // écart à chaque tour », « … que tu me préviens quand… ») garde son chemin habituel.
  {
    const cmd = free ? parseNoteCommand(free, lang) : null;
    const inner = cmd?.kind === "keep" ? route(cmd.text, lang) : null;
    if (cmd && !(inner && (inner.intent === "watch" || parseLapReport(inner.norm, lang, inner.intent)))) {
      resetInsults();
      if (o.dryRun) return say(t("config.engineerTestCommand", { name: t("config.coachNotesTitle") }), "command");
      return say(noteReply(cmd, await live.getData().catch(() => null), t), "command");
    }
  }
  let r = route(free, lang);
  // Réponse à « tu veux dire : les pneus ? » : « oui » → la question d'origine reprend avec
  // ce sujet, et la tournure est retenue ; « non » → on redemande. Autre chose : chemin habituel.
  let fromLearned = "";
  {
    const guess = pendingGuess.get();
    const nowS = performance.now() / 1000;
    if (guess && !o.dryRun && !engineer.pitOrders.waiting && engineer.questions.latest(nowS)?.kind === "didYouMean") {
      const said = r.intent === "yes" || r.intent === "no" ? r.intent : pitOrderAnswer(r.norm || normalize(strict, lang), lang);
      // Toute autre phrase ferme la question : un « oui » dit plus tard ne vaut plus.
      engineer.questions.close("didYouMean");
      pendingGuess.set(null);
      if (said === "no") return say(radioLine(t, "live.spDidYouMeanNo"), "local");
      if (said === "yes") {
        learnedPhrases.learn(guess.norm, guess.lang, guess.intent);
        fromLearned = guess.norm;
        r = { ...route(guess.text, guess.lang), intent: guess.intent, ambiguous: false, candidates: [guess.intent], guess: guess.intent };
      }
    }
    // Tournure déjà confirmée par le pilote : comprise d'emblée, sans question ni IA.
    const known = r.intent || r.ambiguous || !r.norm ? null : learnedPhrases.find(r.norm, lang);
    if (known) {
      fromLearned = r.norm;
      r = { ...r, intent: known, candidates: [known], guess: known };
    }
  }
  // « J'ai quelqu'un à gauche ? » : sécurité. Réponse locale immédiate (jamais l'IA, jamais
  // retenue jusqu'après le freinage), dite même après « tais-toi » (réponse au pilote).
  if (r.intent === "sideCheck") {
    resetInsults();
    const text = radioLine(t, SIDE_ANSWER_KEYS[sideAnswer(sideReader.read(), sideClockS())]);
    cancelHeldAnswer();
    if (!o.dryRun) void appLog.write("info", "voice", `réponse (côtés) : « ${text} »`).catch(() => {});
    if (!gone()) {
      announceAnswer(text, lang);
      toastSuccess(text);
      void emit("coach-voice", { question: heard, answer: text });
    }
    return { text, via: "local" };
  }
  // Easter egg : un juron → réponse amusée avec le nom du pilote. Juron seul : coach IA
  // en mode « très drôle » s'il est branché, sinon phrase fixe en voix locale (Piper,
  // aucun coût). Juron + vraie question (« putain, combien d'essence ? ») : la phrase
  // fixe, « bon, je te donne quand même l'info », puis la réponse.
  const swears = isInsult(heard, lang);
  const calm = swears ? withoutInsults(heard, lang) : "";
  const calmAsk = calm ? route(calm, lang) : null;
  // Le juron ne passe jamais avant la conduite : une réponse à l'ordre qui attend (« non,
  // putain » le laissait ouvert, et le « ok » suivant l'écrivait), des dégâts, une pénalité.
  const orderOpen = !o.dryRun && (engineer.pitOrders.waiting || !!heldOrder());
  const answersOrder =
    !!calmAsk && orderOpen &&
    (["yes", "no", "ackBox", "pitUndo"].includes(calmAsk.intent ?? "") || !!pitOrderAnswer(calmAsk.norm, lang) || refusesOrder(calmAsk.norm, lang) || !!orderFix(calmAsk.norm, lang));
  const silence = swears && !r.intent && !calmAsk?.intent && !hasRequest(calm) && wantsSilence(heard, lang);
  if (calmAsk && !firstRunTest && (answersOrder || (!r.intent && !calmAsk.intent && safetyIntentOf(calmAsk.norm)))) r = calmAsk;
  else if (swears) {
    const rest = calm;
    // Le juron peut gêner le routeur (« putain mais donne-moi les pneus ») : on relit
    // la phrase sans lui. Une demande non reconnue suit le chemin normal (IA, supposition).
    if (!r.intent && free && hasRequest(rest) && calmAsk?.intent) r = calmAsk;
    const target = resolveVoiceTarget(st0);
    const aiOk =
      !firstRunTest && mode !== "local" && st0.aiCoachEnabled && !!target.provider && !!target.model &&
      (!target.provider.needsKey || !!target.apiKey);
    // Il rend les injures : seule une demande reconnue (« putain, combien d'essence ? ») reste une question.
    const back = aiOk && insultsBack(st0);
    const request = !!r.intent || (!back && hasRequest(rest));
    const rank = countInsult();
    const pronunciation = spokenDriverName(st0.radioDriverName, st0.radioDriverPhonetic, st0.playerName);
    const name = writtenDriverName(st0.radioDriverName, st0.playerName) || pronunciation || t("coach.insultNoName");
    // La graphie reste dans le fil. Seule la synthèse reçoit la prononciation.
    if (pronunciation && pronunciation !== name) {
      const literal = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const namePattern = new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])${literal}(?![\p{L}\p{M}\p{N}])`, "gu");
      spokenReply = (text) => text.replace(namePattern, () => pronunciation);
    }
    const fixed =
      rank === INSULT_WARN_AT ? t("coach.insultWarn", { name }) : radioPicker.pick("coach.insultReplies", t("coach.insultReplies", { name }));
    if (silence && !o.dryRun) {
      // Même commande que « tais-toi », dite autrement.
      if (useAppStore.getState().voiceAnnouncements) void useAppStore.getState().setVoiceAnnouncements(false, true);
      cancelSpeech();
      if (!back) return { text: "", via: "command" };
    }
    // Une vraie question attend derrière, ou la voiture roule : la réplique n'a que quelques secondes.
    const rolling = (engineer.driver?.speedMs ?? 0) > 5;
    const reply = back ? await askComeback(heard, name, lang, t, request ? COMEBACK_QUICK_MS : rolling ? COMEBACK_MS : AI_ANSWER_MS) : null;
    if (request) {
      insultPrefix = `${reply?.text ?? fixed} ${t("coach.insultButInfo")}`;
      // Déjà rendue : l'IA qui répondrait à la question n'a plus de remarque à faire.
      if (!reply) insultName = name;
    } else {
      let text = reply?.text ?? fixed;
      let viaAi = reply?.viaAi ?? false;
      if (!reply && aiOk && rank !== INSULT_WARN_AT && target.provider) {
        const funny = await askCoachVoice({
          provider: target.provider,
          model: target.model,
          apiKey: target.apiKey,
          lang,
          // Consigne dans la question elle-même : le prompt radio (sobre, factuel) l'emportait
          // sur un simple bloc de contexte et donnait des réponses sages (« Calme-toi »).
          question: `${insultAiBrief(name)}

What the driver said: "${free}"`,
          contextText: "",
          radioPrompt: st0.aiVoiceRadioPrompt,
        }).catch(() => "");
        const clean = stripMd(funny).trim();
        if (clean) {
          text = clean;
          viaAi = true;
        }
      }
      if (!gone()) {
        const spoken = spokenReply(text);
        const speak = (s: string) => (viaAi ? announceAnswer(s, lang) : announceLocal(s, lang));
        // Jamais au freinage. La relecture d'un ordre qui attend sa place passe avant.
        if (!shouldHold(engineer.driver, spoken, Date.now())) speak(spoken);
        else if (!heldOrder()) holdAnswer({ text: spoken, snapshot: () => engineer.driver, speak, gone });
        toastSuccess(text);
        void emit("coach-voice", { question: heard, answer: text });
      }
      return { text, via: viaAi ? "ai" : "local" };
    }
  } else {
    resetInsults();
  }
  data = await live.getData().catch(() => null);
  // Configuration › Tester l'ingénieur : sans session en cours, une course d'exemple
  // (celle des aperçus d'overlays) donne des réponses réalistes au lieu de « pas de session ».
  if (o.dryRun && (!data || !data.connected || !data.session)) {
    data = sampleLiveData(300);
    sample = true;
  }
  if (aboutPads(r)) data = await withGamePads(data);

  const norm = r.norm || normalize(strict, lang);
  const opts: AnswerOpts & { entities: Entities; norm: string } = {
    // Perte au stand : temps de voie mesuré + durée de l'arrêt lue dans le jeu (pont REST).
    pitLossSec: effectivePitLoss(data, st0.pitLossSeconds, st0.pitLaneLoss),
    fuelReserveLaps: st0.fuelReserveLaps,
    classPositions: st0.classPositions,
    pressureUnit: st0.pressureUnit,
    lang,
    entities: r.norm ? r.entities : extractEntities(norm, lang),
    norm,
  };

  const { provider: p, model, apiKey } = o.target ?? resolveVoiceTarget(st0);
  const configured = !!p && !!model && (!p.needsKey || !!apiKey);
  const aiReady = !firstRunTest && mode !== "local" && (st0.aiCoachEnabled || !!o.target) && configured;
  // « Comment chauffer mes pneus ? », « c'est quoi un undercut ? » : à l'IA, pas l'état des pneus.
  // Sans IA, seul l'ordre de stand lu à tort est écarté (D-138).
  let knowledge = false;
  {
    const isOrder = !!r.intent && PIT_CMDS.has(r.intent);
    const general = takesKnowledge(knowledgeAsk(norm, lang), r.intent, isOrder, !!r.intent && isAction(r.intent));
    knowledge = general && aiReady;
    if (knowledge || (general && isOrder)) r = { ...r, intent: null, ambiguous: false, candidates: [], guess: null };
  }
  // « Je suis combien dans la communauté ? » : le classement public, pas la place en course (D-139).
  // Une commande (« tais-toi sur la communauté ») reste une commande.
  const aboutCommunity = isCommunityQuestion(norm) && !(r.intent && isAction(r.intent));
  if (aboutCommunity) r = { ...r, intent: null, ambiguous: false, candidates: [], guess: null };
  /** Question qui saute les réponses de course : ni sujet local, ni phrase, ni ordre de stand. */
  const direct = knowledge || aboutCommunity;
  o.debug?.({ intent: r.intent, knowledge });

  let communityRef: VoiceCommunity | null = null;
  const aspect = aboutCommunity ? communityAspect(norm) : null;
  const communityLine = () => communityAnswer(communityRef, (k, v) => radioLine(t, k, v), (s) => lapVoice(s, t), aspect);
  if (aboutCommunity) {
    communityRef = await withTimeout(loadVoiceCommunity(free || heard, data), AI_STEP_MS).catch(() => null);
    if (gone()) return { text: "", via: "local" };
    // Sans classement, sans IA, ou question simple (rang, premier, voiture…) : les chiffres
    // exacts de l'app. À l'IA les questions ouvertes.
    if (!communityRef || !aiReady || (mode !== "ai" && communityKnows(communityRef, aspect))) return say(communityLine(), "local");
  }

  // « Je passe en slicks ? » : un conseil d'après la piste mesurée, ni un ordre, ni à l'IA (D-142).
  {
    const key = compoundAnswerKey(norm, heard, data, engineer.wetness);
    if (key) return say(radioLine(t, key), "local");
  }

  // Boîte de vitesses : le setup lu dit si les rapports sont réglables.
  if ((r.intent === "gearing" || r.guess === "gearing") && data) opts.gearFixed = await loadedGearFixed(data);
  // Ressenti : le réglage à essayer dépend de ce que le setup chargé permet.
  if (r.intent === "carFeel" && data) opts.setup = await loadedSvm(data);

  // « Répète ce que tu as dit sur les pneus » : la phrase dite la plus récente sur ce
  // sujet (10 min), jamais inventée. « Répète » seul garde son chemin (dernière phrase).
  {
    const topics = r.intent === "repeat" ? null : parseRecall(norm, lang);
    if (topics) {
      const hit = spokenHistory.find(topics, lang, Date.now());
      return say(hit ? hit.text : radioLine(t, "live.spRecallNone"), "local");
    }
  }
  // « Tu aurais dû me prévenir » : l'ingénieur ne sait pas pourquoi une annonce n'est
  // pas venue ; il le dit et propose l'alerte « préviens-moi », tournure exacte citée.
  {
    const why = parseWhyNotTold(norm, lang);
    if (why !== undefined) {
      const text = why
        ? radioLine(t, "live.spWhyNotToldEx", { ex: t(`live.whyEx_${why}`) })
        : radioLine(t, "live.spWhyNotTold");
      return say(text, "local");
    }
  }
  // Réponse à « la 7 : l'écart, son chrono ou ses pneus ? » (45 s).
  {
    const nowS = performance.now() / 1000;
    const no = carPickPending.get();
    const what = no && engineer.questions.isOpen("carPick", nowS) ? parseCarPickReply(norm, lang) : null;
    if (no && what) {
      engineer.questions.close("carPick");
      carPickPending.set(null);
      return say(carPickAnswer(what, data, no, t, opts), "local");
    }
  }

  // Réponse à « entrée, milieu ou sortie de virage ? » (45 s) : le conseil de ce moment-là (D-143).
  {
    const p = feelPending.get();
    const nowS = performance.now() / 1000;
    const short = norm.split(" ").length <= (r.intent ? 3 : 8);
    const said = p && !o.dryRun && short && engineer.questions.isOpen("feelPhase", nowS) ? parseFeelPhase(norm) : null;
    if (p && !o.dryRun) {
      // Toute autre phrase ferme la question : un « en entrée » dit plus tard ne vaut plus.
      engineer.questions.close("feelPhase");
      feelPending.set(null);
    }
    if (p && said) return say(feelAdvice(p.feel, advisedPhase(p, said), t, await loadedSvm(data)), "local");
  }

  // Réponse à « tes chronos : à chaque tour, seulement les meilleurs, ou aucun ? » (45 s) :
  // « all lap times », « only my personal best ». Avant, « best lap » lisait le meilleur temps.
  if (!o.dryRun && !engineer.pitOrders.waiting && engineer.questions.isOpen("lapPref", performance.now() / 1000)) {
    const pref = parseLapPrefReply(norm, lang);
    if (pref) {
      const id = `lapPref${pref[0].toUpperCase()}${pref.slice(1)}` as AnswerIntent;
      r = { ...r, intent: id, ambiguous: false, candidates: [id], guess: id };
    }
  }

  // Demande hors du rôle (blague, poème, politique, autre sport, météo d'une ville) :
  // refus local, sans appel IA. Détection prudente (`offRole.ts`) : au doute, on passe.
  if (free && isOffRole(norm, lang, r.intent)) return say(radioLine(t, "live.spOffRole"), "local");

  // Points réguliers (réglage) : « mon écart à chaque tour », « arrête les rappels ».
  if (st0.radioExtras.lapReports && !o.dryRun) {
    const lr = parseLapReport(norm, lang, r.intent, (tp) => engineer.lapReports.has(tp));
    if (lr?.kind === "clear") {
      engineer.habits.clearReports(kindOf(data));
      return say(t(engineer.lapReports.clear() > 0 ? "live.spLapReportsOff" : "live.spLapReportsNone"), "command");
    }
    if (lr?.kind === "remove") {
      // « Arrête l'écart derrière » quand le point porte sur les deux écarts (ou l'inverse) :
      // le sujet voisin est retiré à sa place.
      const gone = stopCandidates(lr.topic).filter((tp) => engineer.lapReports.has(tp)).slice(0, 1);
      for (const tp of gone.length ? gone : [lr.topic]) engineer.habits.dropReport(kindOf(data), tp);
      return say(t(gone.some((tp) => engineer.lapReports.remove(tp)) ? "live.spLapReportsOff" : "live.spLapReportsNone"), "command");
    }
    if (lr?.kind === "add") {
      engineer.lapReports.add(lr.topic, lr.every, data?.player?.total_laps ?? 0);
      const set = lr.every === 1 ? t("live.spLapReportOn") : t("live.spLapReportOnN", { n: lr.every });
      // Retenu pour les prochaines séances du même type, sauf « juste pour cette course ».
      if (onlyThisSession(norm, lang)) return say(set, "command");
      engineer.habits.keepReport(kindOf(data), lr.topic, lr.every, MAX_LAP_REPORTS);
      return say(`${set}. ${radioLine(t, "live.spKept")}`, "command");
    }
  }

  // Journal : ce que la dictée a entendu et ce que l'ingénieur en a compris (sert à
  // retrouver les tournures mal comprises).
  if (!o.dryRun) {
    const listed = strict && strict !== free ? ` (liste « ${strict} »)` : "";
    void appLog.write("info", "voice", `entendu « ${heard} »${listed} → ${r.intent ?? (knowledge ? "question générale" : aboutCommunity ? "communauté" : r.guess ? `? ${r.guess}` : "rien")}`).catch(() => {});
  }

  if (!o.dryRun && (r.intent === "ackBox" || r.intent === "stayOut" || r.intent === "pitOrder")) dropPendingDecisions();

  // « S'il commence à pleuvoir, on passe en pneus pluie » : une consigne pour plus tard, pas un
  // ordre. Retenue, et reposée quand la condition arrive ; déjà vraie, l'ordre est relu (D-144).
  {
    const plan = direct || /\?\s*$/.test(free) ? null : parseConditional(norm, lang);
    if (plan) {
      const sized = orderSize(plan.order) > 0;
      const met = !!data && condMet(plan.cond, data);
      // « Si la piste sèche, slicks », dit au sec en slicks : pour plus tard, quand elle aura été mouillée.
      const onWets = isWetCompound(data?.telemetry?.front_compound) || isWetCompound(data?.telemetry?.rear_compound);
      const now = met && (plan.cond !== "dry" || onWets);
      // Lecture du menu seulement : rien n'est écrit ici, même écritures coupées.
      const prep = sized ? await preparePitOrderFrom(plan.order, data, plan.norm, t, { allowed: now ? st0.gameWrites : true, reserveLaps: st0.fuelReserveLaps, lang }) : null;
      if (now && sized && !o.dryRun) {
        const already = t(`live.planNow_${plan.cond}`);
        return prep?.changes ? sayOrder(prep.changes, data?.player?.total_laps ?? 0, prep.notes) : say(`${already}. ${prep?.text ?? ""}`, "command");
      }
      // Menu lisible mais rien qui corresponde (pas de pneus pluie sur cette voiture) : dit tout de suite.
      const unreadable = notAtWheel(data) || prep?.text === t("live.pitCmdNoGame");
      if (prep && !prep.changes && !unreadable) return say(prep.text, "command");
      const what = prep?.changes ? changesLabel(prep.changes, t) : t(sized ? "live.planAsSaid" : "live.planBox");
      if (!o.dryRun) engineer.plans.add(plan, lang, free.replace(/[\s.!]+$/, ""), !met || now);
      return say(radioLine(t, "live.spPlanSet", { when: t(`live.planWhen_${plan.cond}`), what }), "command");
    }
    if (!o.dryRun && engineer.plans.size && dropsPlan(norm, lang)) {
      engineer.plans.clear();
      return say(radioLine(t, "live.spPlanOff"), "command");
    }
  }

  // « 35 en fait », « non, 35 », « mets-en 30 », « la moitié suffit » : la quantité de l'ordre qui attend est corrigée, le reste
  // gardé, et le tout relu. Avant le refus : « non, 35 » n'annule pas, il corrige.
  {
    const pending = o.dryRun ? [] : (heldOrder()?.changes ?? engineer.pitOrders.peek(orderClockS()));
    const planned = pendingFuel(pending);
    const found = pending.length ? orderFix(norm, lang) : null;
    // Pas d'essence dans l'ordre : « mets-en 30 » seul ne dit pas de quoi, « garde les pneus et mets-en 25 » si.
    const fix = planned || found?.rest ? found : null;
    if (fix) {
      const { amount, rest } = fix;
      if (data?.player?.pit_state === 3) return say(t("live.pitReqTooLate"), "command");
      const fuel: FuelOrder =
        "half" in amount ? { kind: "half" } : (amount.unit ?? planned?.unit ?? "l") === "l" ? { kind: "litres", value: amount.value } : { kind: "pct", value: amount.value };
      const prep = await preparePitOrderFrom({ ...rest, fuel }, data, norm, t, { allowed: st0.gameWrites, reserveLaps: st0.fuelReserveLaps, lang, pending, amend: true });
      if (!prep.changes) return say(prep.text, "command");
      return sayOrder(prep.changes, data?.player?.total_laps ?? 0, prep.notes);
    }
  }

  // Un ordre relu (ou dont la relecture attend la fin du freinage) et une phrase qui
  // commence par un refus : l'ordre est abandonné tout de suite.
  {
    const held = !o.dryRun ? heldOrder() : null;
    const waiting = !o.dryRun && engineer.pitOrders.waiting;
    // « Annule le dernier ordre » vise d'abord celui qui attend encore.
    if (waiting && r.intent === "pitUndo") r = { ...r, intent: "no" };
    if (held && (r.intent === "yes" || r.intent === "ackBox" || r.intent === "thanks" || pitOrderAnswer(norm, lang) === "yes")) {
      // « Reçu » répond à « je te réponds après le freinage » : rien n'est encore relu.
      return { text: "", via: "command" };
    }
    const dropHeld = () => {
      cancelHeldAnswer();
      void appLog.write("info", "radio", "stand : ordre annulé par le pilote avant la relecture").catch(() => {});
    };
    const saysNo = r.intent === "no" || pitOrderAnswer(norm, lang) === "no" || refusesOrder(norm, lang);
    if (held && (r.intent === "no" || r.intent === "pitUndo" || (!r.intent && saysNo))) {
      dropHeld();
      return say(t("live.spPitOrderCancelled"), "command");
    }
    // « Annule tout », « non mets 30 » (rien de clair derrière), « non c'est bon » : annulé, et dit.
    if (waiting && saysNo && (!r.intent || r.intent === "yes" || r.intent === "ackBox")) r = { ...r, intent: "no", ambiguous: false, candidates: ["no"], guess: "no" };
    // « Non, j'ai combien d'essence ? » : annulé, et la question a sa réponse. Une autre
    // commande (« annule les alertes ») ou un nouvel ordre ne passent pas par ici.
    else if ((held || waiting) && r.intent && r.intent !== "no" && r.intent !== "watch" && !isAction(r.intent) && refusesOrder(norm, lang)) {
      if (held) dropHeld();
      orderDropped = waiting ? ((await resolvePitOrder(false, data, t)) ?? "") : t("live.spPitOrderCancelled");
    }
  }

  // « Annule », « laisse tomber », « annule tout » juste après « c'est noté au stand » : c'est
  // l'ordre écrit qui est visé. Retour arrière relu, puis « oui » (D-42), et pas un « reçu » qui
  // laisse tout en place. Une question ouverte garde sa réponse.
  if (
    !o.dryRun &&
    !heldOrder() &&
    !engineer.pitOrders.waiting &&
    orderJustWritten() &&
    !engineer.questions.latest(performance.now() / 1000) &&
    !r.candidates.includes("rateWrong") &&
    (r.intent === "no" || (!r.intent && (pitOrderAnswer(norm, lang) === "no" || refusesOrder(norm, lang))))
  )
    r = { ...r, intent: "pitUndo", ambiguous: false, candidates: ["pitUndo"], guess: "pitUndo" };

  // « Répare tout » que la dictée libre a mal entendu (« elle est partout ») : lu par la liste.
  // Jamais à la place d'une réponse à l'ordre qui attend.
  const listRepair =
    !r.intent && !r.ambiguous && !direct && mode !== "ai" && !firstRunTest && !(engineer.pitOrders.waiting && pitOrderAnswer(norm, lang))
      ? repairFromList(free, strict, lang)
      : null;
  if (listRepair) r = { ...r, intent: listRepair, candidates: [listRepair], guess: listRepair };

  // Actions asynchrones : menu des stands (écritures dans le jeu), réveil, note vocale.
  if (r.intent && (PIT_CMDS.has(r.intent) || r.intent === "alarm" || r.intent === "voiceNote" || r.intent === "cornerMute" || r.intent === "cornerUnmute")) {
    if (o.dryRun) return say(t("config.engineerTestCommand", { name: commandLabel(t, r.intent) }), "command");
    if (r.intent === "alarm") {
      const a = parseAlarm(norm, Date.now());
      if (!a) return say(t("live.spAlarmUnknown"), "command");
      engineer.alarms.add(a);
      return say(t("live.spAlarmSet", { label: a.label }), "command");
    }
    if (r.intent === "voiceNote") return say(await saveNoteHere(t), "command");
    if (r.intent === "cornerMute" || r.intent === "cornerUnmute") return say(cornerMuteReply(norm, lang, data, t), "command");
    const pitO = { allowed: st0.gameWrites, reserveLaps: st0.fuelReserveLaps, lang, pending: heldOrder()?.changes ?? engineer.pitOrders.peek(orderClockS()) };
    // Arrêt commencé (voiture arrêtée au box) : le menu ne compte plus pour cet arrêt.
    if (r.intent !== "pitPlan" && data?.player?.pit_state === 3) return say(t("live.pitReqTooLate"), "command");
    // « Je rentre » (seul ou avec un tour) : la fenêtre d'arrêt est acquittée, la question
    // du box fermée. « Je rentre au tour 17 » / « dans 3 tours » : arrêt prévu, retenu.
    if (r.intent === "pitOrder") {
      const order = parsePitOrder(norm, lang);
      if (order?.box && !orderSize(order)) {
        const done = data?.player?.total_laps ?? 0;
        engineer.pit.ack(done);
        engineer.questions.close("pitCall");
        const at = plannedPitLap(norm, done);
        if (at != null) {
          const pw = data?.player ? currentPitWindow(data).info : null;
          if (pw && at > pw.lastLap) return say(t("live.spPitPlanTooLate", { lap: pw.lastLap }), "command");
          engineer.pit.plan(at);
          return say(t("live.spPitPlanned", { lap: at }), "command");
        }
      }
    }
    // Ordre relu, toujours : rien n'est écrit avant le « oui » du pilote.
    if (r.intent !== "pitPlan") {
      const prep = await preparePitCommand(r.intent as PitCmd, data, listRepair ? normalize(strict, lang) : norm, t, pitO);
      if (!prep.changes) return say(prep.text, "command");
      return sayOrder(prep.changes, data?.player?.total_laps ?? 0, prep.notes);
    }
    // « Programme du stand » : lecture seule.
    return say((await preparePitCommand(r.intent as PitCmd, data, norm, t, pitO)).text, "command");
  }

  // Réponse à un ordre du menu des stands relu (« oui » l'écrit, « non » l'abandonne).
  // Dictée courte sortie à côté (« où » pour « oui », « non » sans lecture restreinte) :
  // quand un ordre attend, trois mots au plus suffisent pour valider ou refuser.
  if (engineer.pitOrders.waiting && !o.dryRun && r.intent !== "yes" && r.intent !== "no" && r.intent !== "ackBox") {
    const said = pitOrderAnswer(norm, lang);
    if (said) r = { ...r, intent: said };
  }
  // Réponse à « Ça va ? La voiture repart ? » : « ça va » → reçu ; « non », « ça tire »
  // → point des dégâts connus du jeu. Autre chose : chemin habituel.
  if (!o.dryRun && !engineer.pitOrders.waiting && engineer.questions.isOpen("crashCheck", performance.now() / 1000)) {
    // Seulement une vraie réponse : sans intention (phrase assez courte) ou intention de
    // réponse. « Et mes pneus ? » ou « ok combien de tours » restent des questions.
    const replyLike = r.intent
      ? ["yes", "no", "ackBox", "thanks", "damage"].includes(r.intent)
      : r.norm.split(" ").length <= 8;
    const reply = replyLike ? classifyCrashReply(r.norm, lang) : null;
    if (reply) {
      engineer.questions.close("crashCheck");
      return say(reply === "ok" ? radioLine(t, "live.spCrashOk") : damageReport(data, t), "command");
    }
  }
  // Réponse à l'ordre relu, d'où qu'elle soit comprise (motifs, liste des phrases) : « oui, ok »
  // lu par la liste répondait « reçu » sans rien écrire. `null` : aucun ordre n'attendait.
  const orderReply = async (id: AnswerIntent | null): Promise<AskResult | null> => {
    // « OK », « d'accord », « reçu » valent un oui quand un ordre attend.
    const yes = id === "yes" || id === "ackBox";
    if (o.dryRun || !engineer.pitOrders.waiting || !(yes || id === "no")) return null;
    // Relais pris entre la relecture et le « oui » : l'ordre est abandonné, rien n'est écrit.
    if (yes && notAtWheel(data)) {
      await resolvePitOrder(false, data, t);
      return say(notAtWheelText(t), "command");
    }
    const answer = await resolvePitOrder(yes, data, t);
    return answer ? say(answer, "command") : null;
  };
  {
    const replied = await orderReply(r.intent);
    if (replied) return replied;
  }
  // « C'est faux » sans question ni ordre en attente : note la dernière annonce.
  {
    const pending = engineer.pitOrders.waiting || !!engineer.questions.latest(performance.now() / 1000);
    const id = noOrWrong(r.intent, r.candidates, pending);
    if (id !== r.intent) r = { ...r, intent: id };
  }

  // Exécute (ou, en test, annonce seulement) une intention locale.
  const runIntent = (id: AnswerIntent, via: AskResult["via"]): AskResult => {
    if (o.dryRun && isAction(id)) return say(t("config.engineerTestCommand", { name: commandLabel(t, id) }), "command");
    if (id === "repeat") {
      if (!repeatLast()) return say(buildStatus(data, t, st0.classPositions), via);
      return { text: "", via: "command" };
    }
    if (id === "mute") {
      // « Tais-toi » coupe toujours, même redit ; « tu peux reparler » rallume (audit R-15).
      if (useAppStore.getState().voiceAnnouncements) void useAppStore.getState().setVoiceAnnouncements(false, true);
      cancelSpeech();
      return { text: "", via: "command" };
    }
    if (id === "radioNormal" && !useAppStore.getState().voiceAnnouncements) void useAppStore.getState().setVoiceAnnouncements(true, true);
    if (id === "coachLess" || id === "coachMore") {
      // Présence du coach réglée à la voix (même réglage que la Config, retenu).
      void useAppStore.getState().setCoachPresence(id === "coachLess" ? "discreet" : "present");
      if (id === "coachMore") void useAppStore.getState().setCoachTipsOff(false);
      return say(t(id === "coachLess" ? "live.aCoachLess" : "live.aCoachMore"), "command");
    }
    if (id === "watch") return say(registerWatch(r.watch, r.entities, r.norm, data, t, st0.classPositions, lang), "command");
    {
      const line = (key: string, vars?: Record<string, string | number>) => radioLine(t, key, vars);
      if (id === "voiceSlower" || id === "voiceFaster") {
        // Vitesse seule : le nombre d'annonces ne change pas (« parle moins » le fait).
        const app = useAppStore.getState();
        const rate = nextVoiceRate(app.voiceRate, id === "voiceSlower" ? -1 : 1);
        if (rate == null) return say(line(id === "voiceSlower" ? "live.spVoiceSlowest" : "live.spVoiceFastest"), "command");
        void app.setVoiceRate(rate).catch(() => {});
        return say(line(id === "voiceSlower" ? "live.spVoiceSlower" : "live.spVoiceFaster"), "command");
      }
      if (id === "radioMore") return say(talkMore(data, line, st0.radioExtras.lapReports), "command");
      if (id === "radioForget") return say(forgetRadio(data, line), "command");
      if (id === "radioRecap") return say(radioRecap(data, t, line, (x) => commandLabel(t, x), st0.coachPresence), "command");
      // « Parle moins » retire d'abord ce que « parle plus » a ajouté ; redit, l'essentiel seul.
      const less = id === "radioEssential" && !quietTopics(norm, lang).length && asksLess(norm, lang) ? talkLess(data, line) : null;
      if (less) return say(less, "command");
    }
    if (id.startsWith("rate")) {
      // Note la dernière annonce radio (≤ 2 min) ; accusé bref, jamais d'IA.
      const rating = RATING_OF[id];
      const now = Date.now();
      const onAnswer = !!rating && now - lastAnswerAt <= 120_000;
      const e = rating ? radioLog.rateLast(rating, now, lastAnswerAt) : null;
      // « C'est faux » sur la réponse d'une tournure retenue : elle est oubliée.
      if (rating === "wrong" && !e && onAnswer && lastLearned) learnedPhrases.forget(lastLearned, lang);
      if (!e && onAnswer) {
        void appLog.write("info", "voice", `réponse jugée « ${rating} » par le pilote`).catch(() => {});
        if (rating === "wrong" && !o.dryRun) void keepWrongExcerpt({ at: lastAnswerAt, key: "answer", text: lastAnswerText });
        return say(radioLine(t, "live.spRateAnswer"), "command");
      }
      return say(e ? t("live.spRated", { what: t(`live.rate_${rating}`) }) : t("live.spRateNothing"), "command");
    }
    // Recalcul au moment de parler si la réponse a dû attendre le freinage.
    if (FOLLOW_INTENTS.has(id)) lastAsk = { intent: id, norm, at: performance.now() / 1000 };
    // « La météo à chaque tour » : sujet non suivi (ou option coupée) → réponse unique, dite comme telle.
    const once = periodicOnceOnly(norm, lang, id, st0.radioExtras.lapReports) ? `${radioLine(t, "live.spLapReportOnceOnly")} ` : "";
    const fresh = () => live.getData().then((d) => (d?.session ? once + answerIntent(id, d, t, opts) : ""));
    return say(once + answerIntent(id, data, t, opts), via, undefined, fresh);
  };

  // « Tu veux dire : les pneus ? » : question posée, ou null si elle n'a pas lieu d'être
  // (réglage coupé, essai, action, sujet sans libellé à dire).
  const askTopic = (id: AnswerIntent): AskResult | null => {
    if (firstRunTest || o.dryRun || !st0.didYouMean || !free || !r.norm || !isAskable(id)) return null;
    // Un ordre attend déjà son « oui » : une seconde question rendrait ce « oui » ambigu.
    if (engineer.pitOrders.waiting || heldOrder()) return null;
    const topic = commandLabel(t, id);
    if (topic === id) return null;
    pendingGuess.set({ text: free, norm: r.norm, lang, intent: id });
    engineer.questions.open("didYouMean", performance.now() / 1000);
    expectAnswer(30);
    return say(radioLine(t, "live.spDidYouMean", { topic: topic.toLowerCase() }), "local");
  };

  // « J'ai entendu « était là ». Tu me le redis ? » Jamais un juron redit au pilote.
  const withHeard = (text: string): string => {
    const quote = swears ? "" : heardQuote(free || heard, text);
    return quote ? `${radioLine(t, "coach.voiceHeard", { heard: quote })} ${text}` : text;
  };

  // ── 1. Commandes et réponses locales ────────────────────────────────────────
  if (r.intent === "watch" || r.intent === "repeat" || r.intent === "mute") return runIntent(r.intent, "command");

  const control = !!r.intent && isAction(r.intent);

  if (mode === "ai" && !aiReady) {
    return say(t(st0.aiCoachEnabled && !configured ? "coach.voiceNotConfigured" : "coach.voiceNoAi"), "none");
  }
  const localPath = mode !== "ai" && (st0.localAnswers || !aiReady);
  // Reprise courte (« et la 7 ? ») ou pronom (« et lui, il est où ? ») : la question ou
  // la voiture d'avant, dans la minute.
  {
    const nowS = performance.now() / 1000;
    const last = lastAsk && nowS - lastAsk.at <= FOLLOW_UP_S ? lastAsk : null;
    if (last && !r.intent && !direct) {
      const rest = followUp(norm, lang);
      if (rest != null && !route(rest, lang).intent) {
        // Les questions « mon écart », « devant », « derrière » ne lisent pas la voiture
        // citée : la reprise qui en cite une passe en fiche de cette voiture.
        const cited = !!data && !!findCited(data, opts.entities, norm);
        const intent = CAR_AWARE.has(last.intent) ? last.intent : cited ? "carInfo" : null;
        if (intent) r = { ...r, intent: intent as AnswerIntent, ambiguous: false };
      }
    }
    if (last && data && r.intent && CAR_AWARE.has(r.intent) && hasPronoun(norm, lang) && !findCited(data, opts.entities, norm)) {
      opts.norm = `${norm} ${last.norm}`;
      opts.entities = extractEntities(opts.norm, lang);
    }
  }
  // Virage cité par son nom ou son numéro (« je perds quoi à Tosa ? », « et au virage 7 ? ») :
  // réponse du coach pour CE virage. Les autres questions le passent à l'IA (plus bas).
  const lapLen = data?.session?.track_length ?? 0;
  const spot = data?.session?.track
    ? citedCorner(norm, lang, circuitCorners([data.session.track], data.track_points ?? [], data.track_dists ?? [], lapLen))
    : null;
  if (spot && localPath && (r.intent === "whereLose" || r.intent === "coachMe" || (!r.intent && !r.ambiguous && !aiReady)))
    return say(citedCornerAnswer(spot, lapLen, t), "local");
  // Numéro seul (« la 7 ? ») sans question à reprendre : l'ingénieur demande quoi.
  {
    const no = r.intent ? null : carOnly(norm, lang);
    if (no) {
      if (data?.standings?.length && !data.standings.some((s) => carNumber(s.vehicle_name) === no))
        return say(t("live.spCarUnknown", { no }), "local");
      carPickPending.set(no);
      engineer.questions.open("carPick", performance.now() / 1000);
      if (!o.dryRun) expectAnswer(45, carPickGrammar(lang));
      return say(radioLine(t, "live.spCarPick", { car: t("live.spCarNo", { no }) }), "local");
    }
  }
  // « J'ai l'arrière qui décroche au freinage » : rien de mesuré, pneus bons. L'ingénieur demande
  // où dans le virage, ou conseille tout de suite si le pilote l'a dit. Pas de seconde question
  // pendant qu'un ordre de stand attend.
  if (r.intent === "carFeel" && localPath && !o.dryRun) {
    const f = feelToAsk(data, { norm });
    const known = f ? radioLine(t, "live.spFeelClean", { laps: f.laps }) : "";
    if (f?.said) return say([f.laps ? known : "", feelAdvice(f.pending.feel, advisedPhase(f.pending, f.said), t, opts.setup)].filter(Boolean).join(". "), "local");
    if (f && !engineer.pitOrders.waiting && !heldOrder()) {
      feelPending.set(f.pending);
      engineer.questions.open("feelPhase", performance.now() / 1000);
      expectAnswer(45, feelPhaseGrammar(lang));
      return say(f.laps ? `${known}. ${t("live.spFeelWhere")}` : radioLine(t, "live.spFeelAsk"), "local");
    }
  }
  // Deux questions dans une phrase, sans IA : réponse aux deux (ou à celle comprise, et
  // on demande de redire l'autre) plutôt qu'à une seule en silence.
  if (localPath && data && !direct && (!r.intent || r.ambiguous)) {
    const parts = splitQuestions(norm, lang);
    if (parts) {
      const rs = parts.map((x) => route(x, lang));
      const ok = rs.map((x) => !!x.intent && !x.ambiguous && !isAction(x.intent));
      const answer = (x: (typeof rs)[number]) =>
        answerIntent(x.intent as AnswerIntent, data, t, { ...opts, entities: x.entities, norm: x.norm });
      if (ok[0] && ok[1] && rs[0].intent !== rs[1].intent) return say(`${answer(rs[0])}. ${answer(rs[1])}`, "local");
      const one = ok[0] ? rs[0] : ok[1] ? rs[1] : null;
      // it/pt : « e » est aussi « è / é » (est) une fois les accents ôtés — ne pas réclamer
      // une « autre question » qui n'existe peut-être pas.
      if (one && !["it", "pt"].includes(lang.slice(0, 2))) return say(`${answer(one)}. ${radioLine(t, "live.spAskOtherAgain")}`, "local");
    }
  }
  // « Oui » / « non » à une question que l'IA vient de poser (aucune question locale
  // ouverte) : la réponse va à l'IA avec sa question, au lieu d'un « reçu » local.
  const aiQ = aiReady && (r.intent === "yes" || r.intent === "no") ? pendingAiQuestion(Date.now()) : null;
  if (aiQ && !engineer.questions.latest(performance.now() / 1000)) {
    r = { ...r, intent: null, ambiguous: false, candidates: [] };
    aiFollow = aiQ;
  } else if (r.intent && (control || localPath)) {
    return runIntent(r.intent, control ? "command" : "local");
  }
  // ── 2. Liste des commandes (phrases de la Config), libre puis stricte ──────
  if (mode !== "ai" && !r.ambiguous && !direct) {
    const cmd = firstRunTest
      ? matchIntent(heard, lang, true) as AnswerIntent | null
      : commandFromPhrases(free, strict, lang, aiReady);
    // Sans IA, un mot-clé noyé dans une phrase (« on tient combien avec ce qu'il reste »)
    // n'est qu'un indice : on ne répond d'emblée que si le routeur suppose le même sujet.
    const weak = !!cmd && !aiReady && !!free && matchIntent(free, lang) === cmd && matchIntent(free, lang, true) !== cmd && r.guess !== cmd;
    const asked = weak ? askTopic(r.guess && isAskable(r.guess) ? r.guess : cmd) : null;
    if (asked) return asked;
    if (cmd) return (await orderReply(cmd)) ?? runIntent(cmd, "phrases");
  }
  /** Aveu d'incompréhension : avec l'ordre relu s'il y en a un, sinon `null` (chemin habituel). */
  const withRecall = (text: string): AskResult | null => (recalled() ? say(text, "command") : null);

  // ── 3. Sans IA : toujours une réponse locale ───────────────────────────────
  if (!aiReady || !p) {
    if (!firstRunTest) toast(t(st0.aiCoachEnabled && !configured ? "coach.voiceNotConfigured" : "coach.voiceNoAi"));
    // Ordre du stand pas compris : on le dit, avec un exemple, plutôt qu'un « pas compris » vague.
    if (!firstRunTest && !r.intent && mentionsPit(norm, lang))
      return withRecall(withHeard(radioLine(t, "coach.voiceNotUnderstood"))) ?? say(t("live.spPitOrderUnclear"), "command");
    // Question de pilotage ouverte : une fiche de savoir sûre (sous-virage, pluie,
    // pneus froids…) ; les fiches incertaines ne sont jamais dites.
    // Dégâts, crevaison, pénalité : jamais « pas compris », le moteur dit ce qu'il sait.
    const safe = !firstRunTest && !r.intent && data ? safetyIntentOf(norm) : null;
    if (safe) return runIntent(safe, "local");
    const card = r.intent ? null : radioCard(norm, lang);
    if (card) return say(card, "local");
    const guess = r.ambiguous && r.candidates.length ? r.candidates[0] : r.guess;
    // Simple supposition (sous le seuil) : on demande plutôt que de répondre à côté. Une
    // phrase seulement ambiguë garde sa réponse directe.
    const asked = guess && !r.ambiguous ? askTopic(guess) : null;
    if (asked) return asked;
    if (!firstRunTest && guess && !isAction(guess)) return runIntent(guess, "local");
    // Rien de local : l'ingénieur dit qu'il ne comprend pas (ou que le coach IA
    // n'est pas branché) ; l'explication reste dans le toast ci-dessus. Le point de
    // course reste à la demande (« le point », touche Statut).
    if (firstRunTest) return say(t("onboardingVoice.testNeedsAi"), "fallback", "testNeedsAi");
    const why = noAnswerKey(st0.aiCoachEnabled, mode, !!o.dryRun);
    const text = why === "coach.voiceNotUnderstood" ? withHeard(radioLine(t, why)) : radioLine(t, why);
    const withOrder = withRecall(text);
    if (withOrder) return withOrder;
    if (!gone()) {
      announceAnswer(text, lang);
      // La réponse s'affiche aussi (banc « Tester l'ingénieur » : sinon « … » sans fin).
      void emit("coach-voice", { question: heard, answer: text });
    }
    return { text, via: "fallback" };
  }

  // ── 4. Coach IA ─────────────────────────────────────────────────────────────
  // Dictée incertaine : on fait répéter plutôt que d'envoyer à l'IA une phrase
  // peut-être fausse (elle répondrait à côté avec aplomb). Réglage désactivable.
  // Relance bornée : passé le plafond, l'IA répond sur sa meilleure lecture.
  if (mode !== "ai" && st0.sttConfirmUnsure && sttUnsure(free, o.confidence) && mayClarify(exchanges)) {
    const text = withHeard(radioLine(t, "coach.voiceUnsure"));
    rememberExchange(free, text, true);
    const withOrder = withRecall(text);
    if (withOrder) return withOrder;
    if (!gone()) {
      announceAnswer(text, lang);
      toast(t("coach.voiceUnsureToast", { pct: Math.round((o.confidence ?? 0) * 100) }));
    }
    return { text, via: "fallback" };
  }
  // Ordre de stand que les motifs n'ont pas compris : l'IA l'extrait (JSON strict),
  // puis l'ordre est **toujours relu** avant d'être écrit (« dis oui »).
  // Heure de la question pour la limite de fraîcheur : AVANT les appels préalables
  // (extraction d'ordre, choix d'intention), sinon une réponse à 19 s passait pour 7 s.
  const aiAskedAt = Date.now();
  // Accusé immédiat : l'appel IA prend 1 à 3 s, le pilote sait qu'on a entendu.
  if (!gone()) announceAnswer(t(`coach.voiceAck${1 + Math.floor(Math.random() * 3)}`), lang);
  if (!o.dryRun && !r.intent && !direct && mentionsPit(norm, lang)) {
    const raw = await withTimeout(extractPitOrder({ provider: p, model, apiKey, question: free }), AI_STEP_MS).catch(() => "");
    const order = parsePitOrderJson(raw, norm);
    if (order) {
      // Nouvelle question entre-temps, ou réponse trop tardive : pas d'ordre ouvert en silence.
      if (gone()) return { text: "", via: "command" };
      if (Date.now() - aiAskedAt > ANSWER_MAX_S * 1000) return say(radioLine(t, "coach.voiceTooLate"), "ai");
      const nowData = (await live.getData().catch(() => null)) ?? data;
      if (nowData?.player?.pit_state === 3) return say(t("live.pitReqTooLate"), "command");
      const pitO = { allowed: st0.gameWrites, reserveLaps: st0.fuelReserveLaps, lang, pending: heldOrder()?.changes ?? engineer.pitOrders.peek(orderClockS()) };
      const prep = await preparePitOrderFrom(order, nowData, norm, t, pitO);
      if (!prep.changes) return say(prep.text, "command");
      return sayOrder(prep.changes, data?.player?.total_laps ?? 0, prep.notes);
    }
  }
  try {
    if (mode !== "ai" && st0.localAnswers && r.ambiguous && r.candidates.length) {
      const help: Record<string, string> = {};
      for (const id of r.candidates) if (INTENT_HELP[id]) help[id] = INTENT_HELP[id]!;
      const picked = await withTimeout(classifyIntent({ provider: p, model, apiKey, question: free, intents: help }), AI_STEP_MS).catch(
        () => null,
      );
      if (picked) return runIntent(picked as AnswerIntent, "local");
    }
    // Question que le moteur n'a pas reconnue (« on est à quel tour ? », « j'ai combien
    // d'avance ? ») : l'IA choisit le sujet, le moteur donne les chiffres (jamais inventés).
    // Rien qui colle (question ouverte) : réponse libre de l'IA, comme avant.
    if (mode !== "ai" && st0.localAnswers && !r.intent && !r.ambiguous && !direct && !mentionsPit(norm, lang) && mayPickTopic(norm)) {
      const picked = await withTimeout(
        classifyIntent({ provider: p, model, apiKey, question: free, intents: aiTopicChoices(), strict: true }),
        AI_STEP_MS,
      ).catch(() => null);
      if (gone()) return { text: "", via: "local" };
      if (picked) {
        if (!o.dryRun) void appLog.write("info", "voice", `sujet choisi par l'IA : ${picked}`).catch(() => {});
        return runIntent(picked as AnswerIntent, "local");
      }
    }
    // Sans données live, l'appel échoue comme avant (message d'erreur lisible).
    const liveData = data ?? (await live.getData());
    // « Pourquoi j'ai perdu au tour 5 ? » : l'IA ne reçoit que le dernier tour. Pour un
    // tour plus ancien, on le dit au lieu de la laisser inventer une cause.
    const pastLap = pastLapAsked(free);
    const lastDone = liveData?.player?.total_laps ?? 0;
    if (pastLap != null && lastDone > 0 && pastLap < lastDone) {
      return say(radioLine(t, "coach.guardPastLap", { lap: pastLap, last: lastDone }), "local");
    }
    // Sujet de sécurité : si la réponse de l'IA doit être écartée en entier, la réponse
    // locale (bilan des dégâts, pénalité en cours) remplace le repli vague.
    const safeLocal = (): string | null => {
      const s = safetyIntentOf(norm);
      return s && liveData?.session ? answerIntent(s, liveData, t, opts) || null : null;
    };
    const baseCtx = communityRef ? "" : await buildLiveCoachContext(liveData, free);
    const recent = recentDiagnosticsBlock();
    // Faits calculés par l'app : ils priment sur tout autre chiffre (les fiches de
    // savoir sont déjà jointes par `buildLiveCoachContext`).
    // Sujet de la question (stratégie, pilotage, setup, rivaux, règlement) : consigne
    // courte et faits du sujet calculés par le moteur. Voiture à l'arrêt ou détail
    // demandé : réponse complète, plus de faits.
    const kind = questionKind(norm);
    const detail = stationary(liveData) || asksDetail(norm);
    const facts = factsBlock(r.candidates, data, t, opts, KIND_FACTS[kind] ?? [], detail ? 6 : MAX_FACTS);
    // Liste fermée des noms de virage du circuit (+ ce que désignent les mots du pilote).
    const track = liveData?.session?.track ?? "";
    const corners = [track ? cornerNamesBlock(track, track, free) : "", spot?.corners.length ? citedCornerBlock(spot, lapLen) : ""].filter(Boolean).join("\n");
    const thread = radioThreadBlock();
    // Ce que l'app sait de ce tracé (record, dernière course, perte au stand mesurée).
    const history = trackHistoryBlock(lastTrackHistory(), track);
    // Ce que le pilote a demandé de retenir ici (`coachNotes.ts`).
    const notes = notesBlock(coachNotes.here(track, liveData?.standings.find((s) => s.is_player)?.vehicle_class ?? ""));
    // Repères de chiffres : remplis au moment de parler (`voiceSlots.ts`).
    const slots = slotsBlock(slotValues(liveData, st0.classPositions));
    const systemOverride = useAppStore.getState().aiSystemPromptByLang[lang.slice(0, 2).toLowerCase()] ?? "";
    // Prompt radio : les faits calculés en dernier, juste avant la question (ce qu'un
    // petit modèle lit en dernier pèse le plus). Sinon, l'ancien ordre à l'identique.
    const blocks = communityRef
      ? [] // le classement seul : avec la course jointe, un petit modèle mélange les deux
      : usesRadioPrompt(st0.aiVoiceRadioPrompt)
      ? [baseCtx, history, notes, recent, corners, thread, slots, facts]
      : [baseCtx, facts, corners, history, notes, recent, thread];
    // Question générale : ce que l'app sait de sûr sur LMU, lu en dernier (`lmu-glossary.ts`).
    if (knowledge) blocks.push(knowledgeContext(norm, liveData?.standings.find((s) => s.is_player)?.vehicle_class ?? ""));
    if (communityRef) blocks.push(communityRef.text);
    const ctx = blocks.filter(Boolean).join("\n\n");
    const askedAt = aiAskedAt;
    const sessionOf = (d: LiveData | null | undefined): SessionKey | null =>
      d?.session ? { track: d.session.track, session: d.session.session, servicing: d.player?.pit_state === 3 } : null;
    const written = stripMd(
      await withTimeout(askCoachVoice({
        provider: p,
        model,
        apiKey,
        lang,
        question: aiFollow
          ? `(Short reply to your own question "${aiFollow}") ${free}`
          : insultName ? `${insultJabBrief(insultName)}

What the driver said: "${free}"` : free,
        contextText: ctx,
        systemOverride,
        radioPrompt: st0.aiVoiceRadioPrompt,
        vars: promptVarsFrom(liveData, writtenDriverName(st0.radioDriverName, st0.playerName), lang),
        brief: knowledge ? KNOWLEDGE_BRIEF : communityRef ? COMMUNITY_BRIEF : questionBrief(kind),
        detail,
      }), AI_ANSWER_MS),
    );
    // Le coach répond de nouveau : un futur échec de modèle / clé sera rappelé.
    hintedErrors.clear();
    const now = o.dryRun ? null : await live.getData().catch(() => null);
    // Repères remplis avec les données de maintenant, pas celles de la question. Une réponse
    // faite seulement de repères sans valeur laisse le texte vide : traitée plus bas.
    const values = slotValues(now ?? liveData, st0.classPositions);
    const answer = fillSlots(written, values);
    o.debug?.({ context: ctx, raw: answer });
    // Réponse trop tardive ou séance changée : la situation n'est plus celle de la
    // question, on ne la dit pas (le test de la Config, lui, la montre toujours).
    if (!o.dryRun) {
      const stale = answerStale(Date.now() - askedAt, sessionOf(liveData), sessionOf(now));
      if (stale) {
        void appLog.write("info", "voice", `IA ignorée (${{ late: "trop tardive", session: "séance changée", pitStop: "arrêt au stand" }[stale]}) : « ${answer.slice(0, 200)} »`).catch(() => {});
        // Sécurité : la réponse locale se relit sur les données du moment.
        const s = safetyIntentOf(norm);
        const local = s && now?.session ? answerIntent(s, now, t, opts) : "";
        return local ? say(local, "local") : say(radioLine(t, "coach.voiceTooLate"), "ai");
      }
    }
    // Contrôle avant la radio : on ne dit pas un chiffre que l'IA n'a pas reçu, une
    // promesse qu'elle ne tiendra pas, ni un « Reçu. » à une vraie question.
    let spoken = answer || (written ? (safeLocal() ?? radioLine(t, guardFallbackKey("number", false))) : "");
    // Encore les mots de l'IA, sans correction : ses repères pourront être relus plus tard.
    let asWritten = !!answer && hasSlots(written);
    if (st0.aiVoiceGuard && answer) {
      const input = { answer, sources: `${ctx}\n${aiUnitText(ctx)}\n${Object.values(values).join("\n")}`, question: free, lang, general: knowledge,
        community: communityRef ? { rank: communityRef.rank, drivers: communityRef.drivers, listed: listedRanks(communityRef.text) } : undefined };
      const verdict = checkVoiceAnswer(input);
      if (verdict) {
        asWritten = false;
        o.debug?.({ fault: `${verdict.reason} : ${verdict.detail}` });
        const repaired = repairVoiceAnswer(input);
        const car = verdict.reason === "target" ? askedCar(free) : null;
        spoken =
          repaired ??
          safeLocal() ??
          // Contraire à une mesure (« oui, ils sont froids » à 87 degrés) : la mesure (D-142).
          (verdict.reason === "contradiction" && r.intent && isAskable(r.intent) && liveData?.session ? answerIntent(r.intent, liveData, t, opts) || null : null) ??
          (communityRef ? communityLine() : null) ??
          // Tout écarté : la phrase de notre fiche sûre, s'il y en a une.
          (knowledge ? radioCard(normalize(free, "en"), lang) : null) ??
          (car ? radioLine(t, "coach.guardTarget", { car }) : radioLine(t, guardFallbackKey(verdict.reason, !!verdict.askWhere)));
        // Formule « d'après mes données » retirée proprement : simple retouche, pas de toast.
        if (!gone() && (verdict.reason !== "meta" || !repaired)) toast(t("coach.guardToast", { why: t(`coach.guardWhy_${verdict.reason}`), text: answer }));
      }
      // ABS demandé dans une voiture qui n'en a pas : l'app le dit si l'IA l'oublie (D-142).
      if (knowledge && asksMissingAbs(norm, liveData?.standings.find((s) => s.is_player)?.vehicle_class ?? "") && !saysNoAbs(plain(spoken)))
        spoken = `${radioLine(t, "live.spNoAbs")} ${spoken}`;
      // En roulant, une réponse radio reste courte : coupée à la dernière phrase
      // complète sous la limite (à l'arrêt ou détail demandé, la réponse est complète).
      if (!detail) spoken = trimToWords(spoken);
    }
    // Plafond dans le code : si le modèle redemande malgré le prompt, on renonce en une phrase.
    if (isClarification(spoken) && !mayClarify(exchanges)) {
      spoken = radioLine(t, "coach.voiceGiveUp");
      asWritten = false;
    }
    // Réponse retenue jusqu'après un freinage : les chiffres sont relus à ce moment-là.
    const short = st0.aiVoiceGuard && !detail;
    const refill = asWritten
      ? () =>
          live.getData().then((d) => {
            const s = fillSlots(written, slotValues(d, st0.classPositions));
            return short ? trimToWords(s) : s;
          })
      : undefined;
    // Mémoire de l'échange sans la citation : « oui » répond à la question de l'IA.
    rememberExchange(free, spoken);
    const edited = spoken !== answer;
    if (isClarification(spoken) && !aiFollow) spoken = withHeard(spoken);
    // Journal : la réponse de l'IA (sert à relire une séance : « qu'a-t-il répondu ? »).
    if (!o.dryRun) {
      const fixed = edited ? " (corrigée par le contrôle)" : "";
      void appLog.write("info", "voice", `IA${fixed} : « ${spoken.slice(0, 300)} »`).catch(() => {});
    }
    return say(spoken, "ai", undefined, refill);
  } catch (e) {
    // Écran : le message détaillé (quoi corriger). Radio : une phrase courte,
    // jamais le texte technique.
    const text = friendlyError(e, t, p, model);
    if (!o.dryRun) void appLog.write("warn", "voice", `IA en échec : ${errorMessage(e).slice(0, 200)}`).catch(() => {});
    // Sécurité : l'IA en panne ne laisse pas le pilote sans bilan des dégâts / pénalité.
    const s = safetyIntentOf(norm);
    const local = s && !o.dryRun && !gone() ? await live.getData().then((d) => (d?.session ? answerIntent(s, d, t, opts) : "")).catch(() => "") : "";
    if (local) {
      toastError(text);
      return say(local, "local");
    }
    if (!gone()) {
      toastError(text);
      const line = radioLine(t, radioErrorKey(aiErrorKind(errorMessage(e)).kind, hintedErrors));
      if (!withRecall(line)) announceAnswer(line, lang);
    }
    return { text, via: "none" };
  }
}
