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

import { spokenDriverName, writtenDriverName } from "@/lib/driverName";
import { emit } from "@tauri-apps/api/event";
import type { TFunction } from "i18next";
import { useAppStore } from "@/stores/app";
import { appLog, live, type LiveData } from "@/lib/api";
import { isJunkTranscript } from "@/lib/voicePolicy";
import { effectivePitLoss } from "@/lib/lmuRest";
import { announceAnswer, announceLocal, cancelSpeech, repeatLast } from "@/lib/voice";
import { INSULT_WARN_AT, countInsult, hasRequest, isInsult, resetInsults, withoutInsults } from "@/lib/engineer/insults";
import { getProvider } from "@/lib/ai/providers";
import { askCoachVoice, classifyIntent, errorMessage, extractPitOrder, friendlyError } from "@/lib/ai/coach";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { aiErrorKind, type AiErrorKind } from "@/lib/ai/errorKind";
import { VariantPicker } from "@/lib/engineer/variants";
import { noAnswerKey, radioErrorKey } from "@/lib/engineer/radioErrors";
import { buildStatus } from "@/lib/spotter";
import { route, INTENT_HELP, extractEntities, normalize, type AnswerIntent } from "@/lib/engineer/router";
import { radioLog, type Rating } from "@/lib/engineer/radioFeedback";

const RATING_OF: Record<string, Rating> = {
  rateUseful: "useful",
  rateUseless: "useless",
  rateLate: "late",
  rateWrong: "wrong",
};
import { answerIntent, registerWatch } from "@/lib/engineer/answers";
import { buildLiveCoachContext } from "@/lib/ai/context/records-context";
import { coachRecentDiagnostics } from "@/lib/coach";
import { commandFromPhrases, isAction } from "@/lib/engineer/commandPick";
import { pitOrderAnswer } from "@/lib/engineer/answerPick";
import { toast, toastError, toastSuccess } from "@/stores/dialogs";
import { factsBlock } from "@/lib/ai/facts";
import { radioCard } from "@/lib/ai/knowledge/engineering-cards";
import {
  PIT_CMDS,
  changesLabel,
  preparePitCommand,
  preparePitOrderFrom,
  type PitCmd,
} from "@/lib/engineer/pitVoice";
import { mentionsPit, parsePitOrderJson } from "@/lib/engineer/pitRequest";
import { parseLapReport } from "@/lib/engineer/lapReports";
import { parseAlarm } from "@/lib/engineer/alarm";
import { engineer } from "@/lib/engineer/state";
import { openPitOrder, resolvePitOrder } from "@/lib/engineer/pitOrderFlow";
import { cancelHeldAnswer, holdAnswer, shouldHold } from "@/lib/engineer/answerHold";
import { saveNoteHere } from "@/lib/useVoiceNotes";
import { cornerNamesBlock } from "@/lib/ai/knowledge/corner-names";
import { cornerNamer } from "@/lib/engineer/cornerVoice";
import { formatRecentDiagnostics } from "@/lib/engineer/recentDiag";
import { usesRadioPrompt } from "@/lib/ai/prompts/radio";
import { checkVoiceAnswer, repairVoiceAnswer, type GuardReason } from "@/lib/ai/voiceGuard";
import { lastTrackHistory, trackHistoryBlock } from "@/lib/engineer/trackRecall";
import { CLARIFY_MAX, THREAD_MS, clarifyStreak, isClarification, mayClarify, sttUnsure, type Exchange } from "@/lib/engineer/askRules";
import { deliverRadio } from "@/lib/engineer/radioSplit";
import { FLAG_RADIO_SPLIT, readConfigFlag } from "@/lib/configFlag";
import { firstRunReply, type FirstRunReply } from "@/lib/engineer/firstRunReplies";
import { playOnboardingClip, stopOnboardingNarration } from "@/lib/onboardingNarration";
import { matchIntent } from "@/lib/spotterCommands";

/** Relecture d'un ordre de stand, avec ses conséquences chiffrées s'il y en a. */
function confirmText(t: TFunction, what: string, notes?: string): string {
  return notes ? t("live.spPitOrderConfirmNotes", { what, notes }) : t("live.spPitOrderConfirm", { what });
}

// Phrases radio d'échec (« pas compris », coach indisponible) : variantes
// « A | B | C » en rotation ; rappels de cause déjà dits (cf. `radioErrorKey`).
const radioPicker = new VariantPicker();
const hintedErrors = new Set<AiErrorKind>();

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
export function radioLine(t: TFunction, key: string): string {
  return radioPicker.pick(key, t(key));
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

/** Retire un markdown léger pour la lecture vocale. */
function stripMd(s: string): string {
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
  if (reason === "number") return "coach.guardNoData";
  if (reason === "promise" || reason === "done") return "coach.guardNoAction";
  return "coach.guardUnsure";
}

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
 * Mode « stricte seule » (réglage) : seule la reconnaissance stricte compte,
 * comme l'ancienne touche du spotter (non reconnu → le point de course).
 */
export async function askEngineer(question: string, o: AskOptions): Promise<AskResult> {
  const { lang, t } = o;
  const mode = o.mode ?? "auto";
  const st0 = useAppStore.getState();
  const firstRunTest = o.dryRun && st0.onboardingActive;
  const strictOnly = !firstRunTest && st0.pttRecognition === "strict" && mode === "auto" && o.strict !== undefined;
  const free = strictOnly ? "" : question.trim();
  const strict = (o.strict ?? "").trim();
  const heard = free || strict;
  const gone = () => o.disposed?.() ?? false;

  // Test sans rouler : sans session en cours, la course d'exemple prend le relais.
  let sample = false;
  // Réponse longue de l'IA découpée, un morceau par ligne droite (Atelier, opt-in).
  const split = await readConfigFlag(FLAG_RADIO_SPLIT);
  // Easter egg : phrase amusée dite avant la réponse (juron + vraie question).
  let insultPrefix = "";
  /** Juron + demande : nom du pilote, pour que l'IA fasse elle-même la remarque. */
  let insultName = "";
  let spokenReply = (text: string) => text;
  const say = (answer: string, via: AskResult["via"], clip?: FirstRunReply, recompute?: () => Promise<string>): AskResult => {
    // Réponse de l'IA : elle a déjà fait sa remarque (consigne `insultJabBrief`).
    const text = answer && insultPrefix && via !== "ai" ? `${insultPrefix} ${answer}` : answer;
    // Nouvelle réponse : celle qui attendait le freinage n'a plus lieu d'être.
    cancelHeldAnswer();
    // Journal : chaque réponse de l'ingénieur (celles du paquet de voix n'étaient pas
    // tracées : « Répare tout » sans réponse visible en relisant la séance). L'IA a sa ligne.
    if (!o.dryRun && text && via !== "ai")
      void appLog.write("info", "voice", `réponse (${via}${gone() ? ", abandonnée : question suivante" : ""}) : « ${text.slice(0, 200)} »`).catch(() => {});
    if (!gone() && text) {
      const spoken = spokenReply(text);
      if (!clip && !(split && via === "ai") && shouldHold(engineer.driver, spoken, Date.now())) {
        // Ne finirait pas avant le freinage : accusé bref, réponse (recalculée) ensuite.
        announceAnswer(radioLine(t, "live.spAfterBraking"), lang);
        holdAnswer({
          text: spoken,
          snapshot: () => engineer.driver,
          speak: (s) => announceAnswer(s, lang),
          recompute: recompute ? () => recompute().then(spokenReply) : undefined,
          gone,
        });
      } else if (clip) {
        cancelSpeech();
        void playOnboardingClip(clip, lang, text).then((played) => {
          if (!played && !gone()) announceLocal(text, lang);
        });
      } else if (split && via === "ai") deliverRadio(spokenReply(text), lang, gone);
      else announceAnswer(spokenReply(text), lang);
      toastSuccess(text);
      void emit("coach-voice", { question: heard, answer: text });
    }
    return sample ? { text, via, sample } : { text, via };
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
  let r = route(free, lang);
  // Easter egg : un juron → réponse amusée avec le nom du pilote. Juron seul : coach IA
  // en mode « très drôle » s'il est branché, sinon phrase fixe en voix locale (Piper,
  // aucun coût). Juron + vraie question (« putain, combien d'essence ? ») : la phrase
  // fixe, « bon, je te donne quand même l'info », puis la réponse.
  if (isInsult(heard, lang)) {
    const rest = withoutInsults(heard, lang);
    // Le juron peut gêner le routeur (« putain mais donne-moi les pneus ») : on relit
    // la phrase sans lui. Une demande non reconnue suit le chemin normal (IA, supposition).
    if (!r.intent && free && hasRequest(rest)) {
      const r2 = route(rest, lang);
      if (r2.intent) r = r2;
    }
    const request = !!r.intent || hasRequest(rest);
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
    if (request) {
      insultPrefix = `${fixed} ${t("coach.insultButInfo")}`;
      insultName = name;
    } else {
      const target = resolveVoiceTarget(st0);
      const aiOk =
        !firstRunTest && rank !== INSULT_WARN_AT && mode !== "local" && st0.aiCoachEnabled && !!target.provider && !!target.model &&
        (!target.provider.needsKey || !!target.apiKey);
      let text = fixed;
      let viaAi = false;
      if (aiOk && target.provider) {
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
        if (viaAi) announceAnswer(spokenReply(text), lang);
        else announceLocal(spokenReply(text), lang);
        toastSuccess(text);
        void emit("coach-voice", { question: heard, answer: text });
      }
      return { text, via: viaAi ? "ai" : "local" };
    }
  } else {
    resetInsults();
  }
  let data = await live.getData().catch(() => null);
  // Configuration › Tester l'ingénieur : sans session en cours, une course d'exemple
  // (celle des aperçus d'overlays) donne des réponses réalistes au lieu de « pas de session ».
  if (o.dryRun && (!data || !data.connected || !data.session)) {
    data = sampleLiveData(300);
    sample = true;
  }
  if (aboutPads(r)) data = await withGamePads(data);

  const norm = r.norm || normalize(strict, lang);
  const opts = {
    // Perte au stand : temps de voie mesuré + durée de l'arrêt lue dans le jeu (pont REST).
    pitLossSec: effectivePitLoss(data, st0.pitLossSeconds, st0.pitLaneLoss),
    fuelReserveLaps: st0.fuelReserveLaps,
    classPositions: st0.classPositions,
    pressureUnit: st0.pressureUnit,
    entities: r.norm ? r.entities : extractEntities(norm, lang),
    norm,
  };

  // Points réguliers (réglage) : « mon écart à chaque tour », « arrête les rappels ».
  if (st0.radioExtras.lapReports && !o.dryRun) {
    const lr = parseLapReport(norm, lang, r.intent);
    if (lr?.kind === "clear") {
      return say(t(engineer.lapReports.clear() > 0 ? "live.spLapReportsOff" : "live.spLapReportsNone"), "command");
    }
    if (lr?.kind === "add") {
      engineer.lapReports.add(lr.topic, lr.every, data?.player?.total_laps ?? 0);
      return say(lr.every === 1 ? t("live.spLapReportOn") : t("live.spLapReportOnN", { n: lr.every }), "command");
    }
  }

  // Journal : ce que la dictée a entendu et ce que l'ingénieur en a compris (sert à
  // retrouver les tournures mal comprises).
  if (!o.dryRun) {
    const listed = strict && strict !== free ? ` (liste « ${strict} »)` : "";
    void appLog.write("info", "voice", `entendu « ${heard} »${listed} → ${r.intent ?? (r.guess ? `? ${r.guess}` : "rien")}`).catch(() => {});
  }

  // Actions asynchrones : menu des stands (écritures dans le jeu), réveil, note vocale.
  if (r.intent && (PIT_CMDS.has(r.intent) || r.intent === "alarm" || r.intent === "voiceNote")) {
    if (o.dryRun) return say(t("config.engineerTestCommand", { name: commandLabel(t, r.intent) }), "command");
    if (r.intent === "alarm") {
      const a = parseAlarm(norm, Date.now());
      if (!a) return say(t("live.spAlarmUnknown"), "command");
      engineer.alarms.add(a);
      return say(t("live.spAlarmSet", { label: a.label }), "command");
    }
    if (r.intent === "voiceNote") return say(await saveNoteHere(t), "command");
    const pitO = { allowed: st0.gameWrites, reserveLaps: st0.fuelReserveLaps, lang };
    // Arrêt commencé (voiture arrêtée au box) : le menu ne compte plus pour cet arrêt.
    if (r.intent !== "pitPlan" && data?.player?.pit_state === 3) return say(t("live.pitReqTooLate"), "command");
    // Ordre relu, toujours : rien n'est écrit avant le « oui » du pilote.
    if (r.intent !== "pitPlan") {
      const prep = await preparePitCommand(r.intent as PitCmd, data, norm, t, pitO);
      if (!prep.changes) return say(prep.text, "command");
      openPitOrder(prep.changes, data?.player?.total_laps ?? 0, prep.notes);
      return say(confirmText(t, changesLabel(prep.changes, t), prep.notes), "command");
    }
    // « Programme du stand » : lecture seule.
    return say((await preparePitCommand(r.intent as PitCmd, data, norm, t, pitO)).text, "command");
  }

  // Réponse à un ordre du menu des stands relu (« oui » l'écrit, « non » l'abandonne).
  // Dictée courte sortie à côté (« où » pour « oui », « non » sans lecture restreinte) :
  // quand un ordre attend, trois mots au plus suffisent pour valider ou refuser.
  if (engineer.pitOrders.waiting && !o.dryRun && r.intent !== "yes" && r.intent !== "no" && r.intent !== "ackBox") {
    const said = pitOrderAnswer(norm);
    if (said) r = { ...r, intent: said };
  }
  // « OK », « d'accord », « reçu » valent un oui quand un ordre attend.
  if (r.intent === "ackBox" && engineer.pitOrders.waiting && !o.dryRun) r = { ...r, intent: "yes" };
  if ((r.intent === "yes" || r.intent === "no") && engineer.pitOrders.waiting && !o.dryRun) {
    const answer = await resolvePitOrder(r.intent === "yes", data, t);
    if (answer) return say(answer, "command");
  }

  // Exécute (ou, en test, annonce seulement) une intention locale.
  const runIntent = (id: AnswerIntent, via: AskResult["via"]): AskResult => {
    if (o.dryRun && isAction(id)) return say(t("config.engineerTestCommand", { name: commandLabel(t, id) }), "command");
    if (id === "repeat") {
      if (!repeatLast()) return say(buildStatus(data, t, st0.classPositions), via);
      return { text: "", via: "command" };
    }
    if (id === "mute") {
      const next = !useAppStore.getState().voiceAnnouncements;
      void useAppStore.getState().setVoiceAnnouncements(next, true);
      if (next) announceAnswer(t("live.spUnmuted"), lang);
      else cancelSpeech();
      return { text: next ? t("live.spUnmuted") : "", via: "command" };
    }
    if (id === "watch") return say(registerWatch(r.watch, r.entities, r.norm, data, t), "command");
    if (id.startsWith("rate")) {
      // Note la dernière annonce radio (≤ 2 min) ; accusé bref, jamais d'IA.
      const rating = RATING_OF[id];
      const e = rating ? radioLog.rateLast(rating) : null;
      return say(e ? t("live.spRated", { what: t(`live.rate_${rating}`) }) : t("live.spRateNothing"), "command");
    }
    // Recalcul au moment de parler si la réponse a dû attendre le freinage.
    const fresh = () => live.getData().then((d) => (d?.session ? answerIntent(id, d, t, opts) : ""));
    return say(answerIntent(id, data, t, opts), via, undefined, fresh);
  };

  // ── 1. Commandes et réponses locales ────────────────────────────────────────
  if (r.intent === "watch" || r.intent === "repeat" || r.intent === "mute") return runIntent(r.intent, "command");

  const { provider: p, model, apiKey } = resolveVoiceTarget(st0);
  const configured = !!p && !!model && (!p.needsKey || !!apiKey);
  const aiReady = !firstRunTest && mode !== "local" && st0.aiCoachEnabled && configured;
  const control = !!r.intent && isAction(r.intent);

  if (mode === "ai" && !aiReady) {
    return say(t(st0.aiCoachEnabled && !configured ? "coach.voiceNotConfigured" : "coach.voiceNoAi"), "none");
  }
  if (r.intent && (control || (mode !== "ai" && (st0.localAnswers || !aiReady)))) {
    return runIntent(r.intent, control ? "command" : "local");
  }
  // ── 2. Liste des commandes (phrases de la Config), libre puis stricte ──────
  if (mode !== "ai" && !r.ambiguous) {
    const cmd = firstRunTest
      ? matchIntent(heard, lang, true) as AnswerIntent | null
      : commandFromPhrases(strictOnly ? "" : free, strict, lang, aiReady);
    if (cmd) return runIntent(cmd, "phrases");
  }
  if (strictOnly) return say(buildStatus(data, t, st0.classPositions), "fallback");

  // ── 3. Sans IA : toujours une réponse locale ───────────────────────────────
  if (!aiReady || !p) {
    if (!firstRunTest) toast(t(st0.aiCoachEnabled && !configured ? "coach.voiceNotConfigured" : "coach.voiceNoAi"));
    // Ordre du stand pas compris : on le dit, avec un exemple, plutôt qu'un « pas compris » vague.
    if (!firstRunTest && !r.intent && mentionsPit(norm)) return say(t("live.spPitOrderUnclear"), "command");
    // Question de pilotage ouverte : une fiche de savoir sûre (sous-virage, pluie,
    // pneus froids…) ; les fiches incertaines ne sont jamais dites.
    const card = r.intent ? null : radioCard(norm, lang);
    if (card) return say(card, "local");
    const guess = r.ambiguous && r.candidates.length ? r.candidates[0] : r.guess;
    if (!firstRunTest && guess && !isAction(guess)) return runIntent(guess, "local");
    // Rien de local : l'ingénieur dit qu'il ne comprend pas (ou que le coach IA
    // n'est pas branché) ; l'explication reste dans le toast ci-dessus. Le point de
    // course reste à la demande (« le point », touche Statut).
    if (firstRunTest) return say(t("onboardingVoice.testNeedsAi"), "fallback", "testNeedsAi");
    const text = radioLine(t, noAnswerKey(st0.aiCoachEnabled, mode, !!o.dryRun));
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
    const text = radioLine(t, "coach.voiceUnsure");
    rememberExchange(free, text, true);
    if (!gone()) {
      announceAnswer(text, lang);
      toast(t("coach.voiceUnsureToast", { pct: Math.round((o.confidence ?? 0) * 100) }));
    }
    return { text, via: "fallback" };
  }
  // Ordre de stand que les motifs n'ont pas compris : l'IA l'extrait (JSON strict),
  // puis l'ordre est **toujours relu** avant d'être écrit (« dis oui »).
  if (!o.dryRun && !r.intent && mentionsPit(norm)) {
    const raw = await extractPitOrder({ provider: p, model, apiKey, question: free }).catch(() => "");
    const order = parsePitOrderJson(raw);
    if (order) {
      if (data?.player?.pit_state === 3) return say(t("live.pitReqTooLate"), "command");
      const pitO = { allowed: st0.gameWrites, reserveLaps: st0.fuelReserveLaps, lang };
      const prep = await preparePitOrderFrom(order, data, norm, t, pitO);
      if (!prep.changes) return say(prep.text, "command");
      openPitOrder(prep.changes, data?.player?.total_laps ?? 0, prep.notes);
      return say(confirmText(t, changesLabel(prep.changes, t), prep.notes), "command");
    }
  }
  try {
    // Accusé immédiat : l'appel IA prend 1 à 3 s, le pilote sait qu'on a entendu.
    if (!gone()) announceAnswer(t(`coach.voiceAck${1 + Math.floor(Math.random() * 3)}`), lang);
    if (mode !== "ai" && st0.localAnswers && r.ambiguous && r.candidates.length) {
      const help: Record<string, string> = {};
      for (const id of r.candidates) if (INTENT_HELP[id]) help[id] = INTENT_HELP[id]!;
      const picked = await classifyIntent({ provider: p, model, apiKey, question: free, intents: help }).catch(
        () => null,
      );
      if (picked) return runIntent(picked as AnswerIntent, "local");
    }
    // Sans données live, l'appel échoue comme avant (message d'erreur lisible).
    const liveData = data ?? (await live.getData());
    const baseCtx = await buildLiveCoachContext(liveData, free);
    const recent = recentDiagnosticsBlock();
    // Faits calculés par l'app : ils priment sur tout autre chiffre (les fiches de
    // savoir sont déjà jointes par `buildLiveCoachContext`).
    const facts = factsBlock(r.candidates, data, t, opts);
    // Liste fermée des noms de virage du circuit (+ ce que désignent les mots du pilote).
    const track = liveData?.session?.track ?? "";
    const corners = track ? cornerNamesBlock(track, track, free) : "";
    const thread = radioThreadBlock();
    // Ce que l'app sait de ce tracé (record, dernière course, perte au stand mesurée).
    const history = trackHistoryBlock(lastTrackHistory(), track);
    const systemOverride = useAppStore.getState().aiSystemPromptByLang[lang.slice(0, 2).toLowerCase()] ?? "";
    // Prompt radio : les faits calculés en dernier, juste avant la question (ce qu'un
    // petit modèle lit en dernier pèse le plus). Sinon, l'ancien ordre à l'identique.
    const blocks = usesRadioPrompt(systemOverride, st0.aiVoiceRadioPrompt)
      ? [baseCtx, history, recent, corners, thread, facts]
      : [baseCtx, facts, corners, history, recent, thread];
    const ctx = blocks.filter(Boolean).join("\n\n");
    const answer = stripMd(
      await askCoachVoice({
        provider: p,
        model,
        apiKey,
        lang,
        question: insultName ? `${insultJabBrief(insultName)}

What the driver said: "${free}"` : free,
        contextText: ctx,
        systemOverride,
        radioPrompt: st0.aiVoiceRadioPrompt,
      }),
    );
    // Le coach répond de nouveau : un futur échec de modèle / clé sera rappelé.
    hintedErrors.clear();
    // Contrôle avant la radio : on ne dit pas un chiffre que l'IA n'a pas reçu, une
    // promesse qu'elle ne tiendra pas, ni un « Reçu. » à une vraie question.
    let spoken = answer;
    if (st0.aiVoiceGuard && answer) {
      const input = { answer, sources: ctx, question: free, lang };
      const verdict = checkVoiceAnswer(input);
      if (verdict) {
        const repaired = repairVoiceAnswer(input);
        spoken = repaired ?? radioLine(t, guardFallbackKey(verdict.reason, !!verdict.askWhere));
        if (!gone()) toast(t("coach.guardToast", { why: t(`coach.guardWhy_${verdict.reason}`), text: answer }));
      }
    }
    // Plafond dans le code : si le modèle redemande malgré le prompt, on renonce en une phrase.
    if (isClarification(spoken) && !mayClarify(exchanges)) spoken = radioLine(t, "coach.voiceGiveUp");
    rememberExchange(free, spoken);
    // Journal : la réponse de l'IA (sert à relire une séance : « qu'a-t-il répondu ? »).
    if (!o.dryRun) {
      const fixed = spoken !== answer ? " (corrigée par le contrôle)" : "";
      void appLog.write("info", "voice", `IA${fixed} : « ${spoken.slice(0, 300)} »`).catch(() => {});
    }
    return say(spoken, "ai");
  } catch (e) {
    // Écran : le message détaillé (quoi corriger). Radio : une phrase courte,
    // jamais le texte technique.
    const text = friendlyError(e, t, p, model);
    if (!o.dryRun) void appLog.write("warn", "voice", `IA en échec : ${errorMessage(e).slice(0, 200)}`).catch(() => {});
    if (!gone()) {
      toastError(text);
      announceAnswer(radioLine(t, radioErrorKey(aiErrorKind(errorMessage(e)).kind, hintedErrors)), lang);
    }
    return { text, via: "none" };
  }
}
