/**
 * Service de coaching IA : appels chat via le proxy Rust + test de connexion.
 *
 * Phase 1 : non-streaming. Le streaming SSE/NDJSON arrivera avec le mode Live.
 */

import { invoke } from "@tauri-apps/api/core";
import { fillPromptVars, type PromptVars } from "./prompts/briefs";
import { listen } from "@tauri-apps/api/event";
import { ai } from "../api";
import type { Tr } from "../../i18n";
import type { AIMessage, AIProvider, ChatOptions, StreamChunk } from "./types";
import { systemPrompt } from "./prompts/system";
import { languageLock, radioSystemPrompt, usesRadioPrompt, voiceUserMessage } from "./prompts/radio";
import { stripThinking, ThinkingStreamFilter } from "./thinking";
import { FIGURES_NOTE, guardWritten, writtenSources, type WrittenFault } from "./writtenGuard";
import { fitInput } from "./context/budget";
import { aiErrorKind, EMPTY, isPromptTooLong, isRefusalReason, isRequestTooLarge, REFUSED, tooLargeKeep } from "./errorKind";
import { withFreeFallback, type AiTarget } from "./freeFallback";
import { ollamaIsLoaded, ollamaLoadBody, ollamaLoadUrl, ollamaLoadedUrl } from "./providers/ollama";
import { freeLimitsText } from "./providers/free";
import { noteAiFailure, noteAiUse, UsageMeter, usageOf } from "./usage";
import { aiUnitMessages, aiUnitText } from "./aiUnits";
import { PIT_ORDER_AI_PROMPT } from "@/lib/engineer/pitRequest";
import { speakerBrief } from "@/lib/speaker";

/**
 * Rend lisible (et traduite) une erreur de proxy (`HTTP 401: …`). `provider`
 * et `model` (facultatifs) : chez un fournisseur entièrement gratuit, un 429/402
 * vient de la limite gratuite → on la rappelle et on oriente vers un autre
 * fournisseur gratuit, au lieu d'un « réessaie » qui échouerait encore. Offre
 * mixte (Z.ai, OpenRouter…) : limite gratuite seulement sur un modèle gratuit ;
 * sur un modèle payant, message habituel (c'est le forfait du pilote) ; modèle
 * inconnu, message qui évoque les deux.
 */
export function friendlyError(e: unknown, t: Tr, provider?: AIProvider, model?: string): string {
  const msg = errorMessage(e);
  const { kind, code } = aiErrorKind(msg);
  const ft = provider?.freeTier;
  if (provider && ft?.dropped && !ft.partial && (kind === "rate" || kind === "quota" || isPromptTooLong(msg))) {
    return t("coach.errFreeDropped", { name: provider.name });
  }
  if ((kind === "rate" || kind === "quota") && provider && ft) {
    const vars = { name: provider.name, limits: freeLimitsText(ft, t) };
    if (!ft.partial) return t("coach.errRateFree", vars);
    const free = model && ft.isFreeModel ? ft.isFreeModel(model) : undefined;
    if (free === true) return t("coach.errRateFree", vars);
    if (free === undefined) return t("coach.errRatePartial", vars);
  }
  switch (kind) {
    case "model":
      return t("coach.errModel");
    case "key":
      return t("coach.errKey");
    case "quota":
      return t("coach.errQuota");
    case "rate":
      return t("coach.errRate");
    case "server":
      return t("coach.errServer", { code });
    case "network":
      return t("coach.errNetwork");
    case "refusal":
      return t("coach.errRefusal");
    case "empty":
      return t("coach.warnEmptyCut");
    case "tooLong":
      return t("coach.errTooLong");
    default:
      return msg;
  }
}

/** Message brut d'une erreur (Error ou valeur rejetée par `invoke`). */
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Appel chat complet (non-streaming) → texte de la réponse. Limite d'une offre
 * gratuite atteinte : rejoué chez un autre fournisseur gratuit configuré
 * (`freeFallback.ts`), sauf `noFallback` (tests de connexion : on teste CE
 * fournisseur).
 */
export async function chat(
  provider: AIProvider,
  model: string,
  apiKey: string,
  source: AIMessage[],
  maxTokens: number,
  noFallback = false,
  opts?: ChatOptions,
): Promise<string> {
  const messages = opts?.units === "off" ? source : aiUnitMessages(source, opts?.units === "keep");
  if (noFallback) return chatOnce(provider, model, apiKey, messages, maxTokens, opts);
  return withFreeFallback({ provider, model, apiKey }, (tg) =>
    withFit(tg.provider, (max) => chatOnce(tg.provider, tg.model, tg.apiKey, fitInput(messages, max), maxTokens, opts)),
  );
}

/**
 * Appel avec la taille maximale du service. Le nombre de tokens est estimé d'après les
 * caractères : si le service trouve encore la demande trop grosse, un seul essai plus court.
 */
export async function withFit<T>(provider: AIProvider, run: (max: number | undefined) => Promise<T>): Promise<T> {
  const max = provider.maxInputChars;
  try {
    return await run(max);
  } catch (e) {
    if (!max || !isRequestTooLarge(errorMessage(e))) throw e;
    return run(Math.floor(max * tooLargeKeep(errorMessage(e))));
  }
}

/** Dernière vérification « modèle Ollama en mémoire » réussie, par modèle (ms). */
const ollamaWarm = new Map<string, number>();
/** Chargements en cours (deux appels simultanés n'en lancent qu'un). */
const ollamaLoading = new Map<string, Promise<void>>();

/**
 * Ollama : charge le modèle avant l'appel s'il n'est pas en mémoire (installé ≠
 * chargé ; Ollama le décharge après 5 min d'inactivité). Sans ça, la requête attend
 * le chargement et peut dépasser le délai du proxy → erreur. Vérifié au plus une
 * fois par minute ; tout échec est ignoré (l'appel suit son cours normal).
 */
export async function ensureOllamaModel(provider: AIProvider, model: string): Promise<void> {
  if (provider.id !== "ollama" || !model) return;
  if (Date.now() - (ollamaWarm.get(model) ?? 0) < 60_000) return;
  const pending = ollamaLoading.get(model);
  if (pending) return pending;
  const job = (async () => {
    try {
      const raw = await ai.listModels(ollamaLoadedUrl(), []);
      if (!ollamaIsLoaded(raw, model)) {
        await ai.chat(ollamaLoadUrl(), [["Content-Type", "application/json"]], ollamaLoadBody(model));
      }
      ollamaWarm.set(model, Date.now());
    } catch {
      /* Ollama injoignable : l'appel lui-même renverra l'erreur lisible. */
    } finally {
      ollamaLoading.delete(model);
    }
  })();
  ollamaLoading.set(model, job);
  return job;
}

async function chatOnce(
  provider: AIProvider,
  model: string,
  apiKey: string,
  messages: AIMessage[],
  maxTokens: number,
  opts?: ChatOptions,
): Promise<string> {
  await ensureOllamaModel(provider, model);
  const url = provider.chatUrl(model, apiKey);
  const headers = provider.buildHeaders(apiKey);
  let body = provider.buildBody(messages, model, maxTokens, false, opts);
  let raw: unknown;
  // Option facultative refusée (ex. raisonnement coupé sur un modèle où il est
  // obligatoire) : relance avec la variante suivante du fournisseur (raisonnement
  // court, puis sans l'option), deux fois au plus.
  for (let attempt = 0; ; attempt++) {
    try {
      raw = await ai.chat(url, headers, body);
      break;
    } catch (e) {
      const next = attempt < 2 && /HTTP 400/.test(errorMessage(e)) ? provider.fallbackBody?.(body) : null;
      if (!next) {
        noteAiFailure({ provider, model, use: opts?.use });
        throw e;
      }
      body = next;
    }
  }
  const text = provider.parseResponse(raw);
  const stop = provider.parseStop?.(raw) ?? null;
  // Erreur dans un corps 200 : rien n'a été généré. Un refus ou une réponse vide, si.
  if (stop?.kind === "error") noteAiFailure({ provider, model, use: opts?.use });
  else noteAiUse({ provider, model, use: opts?.use, hasKey: !!apiKey }, usageOf(raw), messages, text);
  return finishAnswer(stripThinking(text).trim(), stop, !!opts?.json);
}

/**
 * Réponse non-streaming terminée anormalement (audit 2026-12-22, C-14) : erreur dans un
 * corps 200, refus ou texte vide → erreur claire ; texte coupé → arrêté à la dernière
 * phrase complète (la radio lisait une moitié de phrase). JSON : rendu tel quel.
 */
export function finishAnswer(text: string, stop: StreamChunk | null, json = false): string {
  if (!stop || stop.kind === "text") return text;
  if (stop.kind === "error") throw new Error(stop.message);
  if (isRefusalReason(stop.reason)) throw new Error(`${REFUSED}: ${stop.reason}`);
  if (!text) throw new Error(`${EMPTY}: ${stop.reason}`);
  if (json) return text;
  const whole = /^[\s\S]*[.!?…](?=\s|$)/.exec(text)?.[0];
  return whole?.trim() || text;
}

/**
 * Teste la connexion : un appel chat minimal (8 tokens). Valide à la fois la
 * clé, le modèle et l'accès réseau — plus probant qu'un simple `listModels`.
 */
export async function testConnection(
  provider: AIProvider,
  model: string,
  apiKey: string,
  t: Tr,
): Promise<{ ok: boolean; error?: string }> {
  if (!model) return { ok: false, error: t("coach.errNoModel") };
  if (provider.needsKey && !apiKey) return { ok: false, error: t("coach.errNoKey") };
  try {
    // Un appel qui aboutit (HTTP 2xx, modèle valide, clé acceptée) suffit à
    // valider la connexion — même si la sortie est vide (modèles « thinking »,
    // budget court). On ne juge donc pas le contenu, seulement l'absence d'erreur.
    await chat(
      provider,
      model,
      apiKey,
      [{ role: "user", content: "Reply with the single word: OK" }],
      16,
      true,
      { use: "test" },
    );
    return { ok: true };
  } catch (e) {
    if (aiErrorKind(errorMessage(e)).kind === "empty") return { ok: true };
    return { ok: false, error: friendlyError(e, t, provider, model) };
  }
}

/** Prompt système effectif : l'override utilisateur s'il est non vide, sinon le défaut. */
function resolveSystem(lang: string, override?: string, vars?: PromptVars): string {
  return override && override.trim() ? fillPromptVars(override, vars ?? {}) : systemPrompt(lang);
}

/**
 * Question vocale (push-to-talk en course) : réponse **courte** façon radio
 * (2 phrases max), non-streaming, lue par TTS. Le contexte live est joint.
 *
 * `radioPrompt` (défaut) : prompt système radio dédié (`prompts/radio.ts`) au lieu du
 * prompt d'analyse ; un prompt personnalisé par l'utilisateur garde toujours la main.
 * Message : données d'abord, question ensuite, rappels en toute fin (`voiceUserMessage`) ;
 * sans le prompt radio, l'ancien message (question en tête) est gardé tel quel.
 */
export async function askCoachVoice(args: {
  provider: AIProvider;
  model: string;
  apiKey: string;
  lang: string;
  question: string;
  contextText: string;
  systemOverride?: string;
  radioPrompt?: boolean;
  /** Variables du prompt personnalisé (`{{pilote}}`, `{{voiture}}`…). */
  vars?: PromptVars;
  /** Consigne du sujet de la question (`questionBrief`). */
  brief?: string;
  /** Réponse détaillée : plus longue, plus de jetons. */
  detail?: boolean;
}): Promise<string> {
  const { provider, model, apiKey, lang, question, contextText, systemOverride } = args;
  const radio = usesRadioPrompt(args.radioPrompt);
  const system = radio ? radioSystemPrompt(lang) : resolveSystem(lang, systemOverride, args.vars);
  const messages: AIMessage[] = [
    { role: "system", content: system + speakerBrief(lang) },
    { role: "user", content: voiceUserMessage({ question, contextText, lang, radio, brief: args.brief, detail: args.detail }) },
  ];
  return chat(provider, model, apiKey, messages, args.detail ? 450 : 160, false, { use: "radio" });
}

/** Remarque spontanée (`engineer/aiRemarks.ts`) : une phrase, ou SILENCE. */
export async function askCoachRemark(args: { provider: AIProvider; model: string; apiKey: string; lang: string; contextText: string; task: string }): Promise<string> {
  return chat(
    args.provider,
    args.model,
    args.apiKey,
    [
      { role: "system", content: radioSystemPrompt(args.lang) + speakerBrief(args.lang) },
      { role: "user", content: [args.contextText, args.task, languageLock(args.lang)].join("\n\n") },
    ],
    160,
    false,
    { use: "remark" },
  );
}

/**
 * Aiguillage d'une question ambiguë : le modèle **choisit seulement** une
 * intention dans la liste fermée (identifiant), il ne répond pas. La réponse
 * reste calculée en code → aucun chiffre ne transite par le modèle, sortie de
 * quelques tokens (rapide, quasi gratuit). `null` si le modèle ne tranche pas.
 */
export async function classifyIntent(args: {
  provider: AIProvider;
  model: string;
  apiKey: string;
  question: string;
  /** Identifiant → description courte (anglais). */
  intents: Record<string, string>;
  /**
   * Question que le moteur local n'a pas reconnue : un sujet seulement si la question
   * demande exactement cette donnée ; une question ouverte (pourquoi, comment piloter,
   * un avis) reste à l'IA (« none »).
   */
  strict?: boolean;
}): Promise<string | null> {
  const { provider, model, apiKey, question, intents, strict } = args;
  const ids = Object.keys(intents);
  if (!ids.length) return null;
  const list = ids.map((id) => `- ${id}: ${intents[id]}`).join("\n");
  const messages: AIMessage[] = [
    {
      role: "system",
      content:
        "You route a race driver's radio question to exactly ONE intent id from the list. " +
        "Reply with the id only (no punctuation, no explanation), or the word none if nothing fits." +
        (strict
          ? " Pick an id ONLY if the question plainly asks for the data that id gives. " +
            "Open questions (why, how should I drive, what do you think, explanations, small talk) and orders: reply none."
          : ""),
    },
    { role: "user", content: `Intents:\n${list}\n\nQuestion: ${question.trim()}` },
  ];
  const raw = await chat(provider, model, apiKey, messages, 16, false, { units: "off", use: "routing" });
  const word = raw.trim().split(/\s+/)[0]?.replace(/[^A-Za-z]/g, "").toLowerCase() ?? "";
  return ids.find((id) => id.toLowerCase() === word) ?? null;
}

/**
 * Secours des ordres de stand : extrait d'une phrase radio un ordre structuré (JSON
 * strict, `PIT_ORDER_AI_PROMPT`). Rend le texte brut ; `parsePitOrderJson` le valide.
 */
export async function extractPitOrder(args: { provider: AIProvider; model: string; apiKey: string; question: string }): Promise<string> {
  const messages: AIMessage[] = [
    { role: "system", content: PIT_ORDER_AI_PROMPT },
    { role: "user", content: args.question.trim().slice(0, 400) },
  ];
  return chat(args.provider, args.model, args.apiKey, messages, 200, false, { units: "off", use: "routing" });
}

/**
 * Conversation en **streaming** : relaie les tokens via `onToken` au fur et à
 * mesure (events Tauri émis par `ai_chat_stream`). Renvoie le texte complet.
 */
/**
 * Consigne ajoutée au prompt système quand le pilote a saisi son prénom : le
 * coach l'appelle par ce prénom, sans le répéter à chaque phrase. Le prénom est
 * réduit à une ligne courte (c'est une saisie libre qui part dans le prompt).
 */
export function driverNameNote(name: string | undefined): string {
  const clean = (name ?? "").replace(/[\r\n"`]+/g, " ").trim().slice(0, 40);
  if (!clean) return "";
  return `\n\n# Driver\nThe driver's name is "${clean}". Address them by this name: once in your first sentence or first point, then at most once more. Never use another name.`;
}

export async function converseStream(args: {
  provider: AIProvider;
  model: string;
  apiKey: string;
  lang: string;
  history: AIMessage[];
  maxTokens: number;
  systemOverride?: string;
  /** Variables du prompt personnalisé (`{{pilote}}`, `{{voiture}}`…). */
  vars?: PromptVars;
  /** Nom du pilote à l'écrit (`writtenDriverName` : prénom, sinon nom de joueur) ; vide = non précisé. */
  driverName?: string;
  onToken: (chunk: string) => void;
  /**
   * Appelé en fin de flux avec la raison d'une réponse **incomplète**
   * (`max_tokens`, filtre du fournisseur, coupure réseau), ou `null` si la
   * réponse est complète. Permet de le signaler à l'utilisateur au lieu de lui
   * présenter un texte tronqué comme s'il était fini.
   */
  onTruncated?: (reason: string | null) => void;
  /**
   * Passages retirés par le contrôle (`writtenGuard.ts`) : chiffre, virage, nom ou cause absent
   * des données. Appelé en fin de réponse, seulement s'il y en a.
   */
  onRemoved?: (faults: WrittenFault[]) => void;
  /** « Stop » : la requête est coupée chez le fournisseur, pas seulement ignorée (A-15). */
  signal?: AbortSignal;
}): Promise<string> {
  const { provider, model, apiKey, lang, history, maxTokens, systemOverride, onToken, onTruncated } =
    args;
  // Rappel de langue en toute fin du dernier message du pilote (copie : l'historique
  // affiché et sauvegardé n'est pas touché). Le contexte joint est en anglais : sans ce
  // rappel lu en dernier, un petit modèle glisse vers l'anglais.
  const reminder = `\n\n${FIGURES_NOTE}\n\n${languageLock(lang)}`;
  const system = resolveSystem(lang, systemOverride, args.vars ?? { pilote: args.driverName ?? "" }) + driverNameNote(args.driverName);
  const whole = aiUnitMessages([{ role: "system", content: system }, ...history]);
  // Réduite à la limite du service visé AVANT les rappels : la réduction peut retirer la
  // dernière rubrique, jamais eux.
  const messagesFor = (max: number | undefined): AIMessage[] => {
    const fit = [...fitInput(whole, max && max - reminder.length)];
    const last = fit.length - 1;
    if (last > 0 && fit[last].role === "user") fit[last] = { ...fit[last], content: fit[last].content + reminder };
    return fit;
  };
  const messages = messagesFor(undefined);
  // Limite gratuite atteinte avant le moindre texte : rejoué chez un autre
  // fournisseur gratuit configuré. Une coupure en cours de flux garde le texte reçu.
  // Chaque phrase est vérifiée contre ce que l'IA a reçu (dans les unités envoyées) avant
  // d'être montrée ou lue : seul le texte vérifié sort d'ici.
  const src = writtenSources(messages, lang);
  let raw = "";
  let shown = "";
  const emit = (text: string) => {
    if (text.length <= shown.length || !text.startsWith(shown)) return;
    onToken(text.slice(shown.length));
    shown = text;
  };
  let cut: string | null = null;
  const send = (tg: AiTarget, sent: AIMessage[]) =>
    streamOnce(
      tg,
      sent,
      maxTokens,
      (chunk) => {
        raw += chunk;
        // Une phrase ou une ligne vient peut-être de finir : inutile de relire à chaque mot.
        if (/[.!?…\n]/.test(chunk) || /[.!?…]\s*$/.test(raw.slice(0, -chunk.length))) emit(guardWritten(raw, src, true).text);
      },
      (reason) => {
        cut = reason;
        onTruncated?.(reason);
      },
      args.signal,
    );
  const full = await withFreeFallback({ provider, model, apiKey }, (tg) => withFit(tg.provider, (max) => send(tg, messagesFor(max))));
  // Réponse coupée : la phrase inachevée n'est pas vérifiable, elle n'est pas montrée.
  const checked = guardWritten(full, src, cut != null);
  if (checked.faults.length) {
    console.warn(`[coach] ${checked.faults.length} passage(s) retiré(s) :`, checked.faults.map((f) => `${f.reason} ${f.detail}`).join(" ; "));
    args.onRemoved?.(checked.faults);
  }
  if (!args.signal?.aborted) emit(checked.text);
  return checked.text;
}

/**
 * Réponse non-streaming destinée à être **lue** (comparaison, audit de réglages) : même
 * contrôle que les analyses. `messages` : ceux qui ont été envoyés. En impérial, les réglages
 * partent tels quels et le modèle répond en °F ou en mph : les mêmes valeurs converties par
 * l'app font foi aussi (A-4), sinon toute sa réponse serait retirée.
 */
export function checkWritten(text: string, messages: readonly AIMessage[], lang: string): { text: string; faults: WrittenFault[] } {
  const said = messages.filter((m) => m.role === "user").map((m) => m.content).join("\n\n");
  const converted = aiUnitText(said);
  const all = converted === said ? messages : [...messages, { role: "user" as const, content: converted }];
  return guardWritten(text, writtenSources(all, lang));
}

async function streamOnce(
  { provider, model, apiKey }: AiTarget,
  messages: AIMessage[],
  maxTokens: number,
  onToken: (chunk: string) => void,
  onTruncated?: (reason: string | null) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (!signal?.aborted) await ensureOllamaModel(provider, model);
  if (signal?.aborted) return "";
  const url = provider.streamChatUrl(model, apiKey);
  const headers = provider.buildHeaders(apiKey);
  const send = async (body: unknown): Promise<StreamResult> => {
    const meter = new UsageMeter();
    const r = await streamBody(provider, url, headers, body, onToken, signal, meter);
    // Arrêté par le pilote : ce qui a déjà été envoyé et écrit est compté (estimé).
    if (r.sent) noteAiUse({ provider, model, use: "analysis", hasKey: !!apiKey }, meter.usage, messages, r.text);
    return r;
  };
  let body = provider.buildBody(messages, model, maxTokens, true);
  let r: StreamResult;
  // Option de raisonnement refusée (400) : variante suivante, comme `chatOnce`.
  for (let attempt = 0; ; attempt++) {
    try {
      r = await send(body);
      break;
    } catch (e) {
      const next = !signal?.aborted && attempt < 2 && /HTTP 400/.test(errorMessage(e)) ? provider.fallbackBody?.(body) : null;
      if (!next) {
        noteAiFailure({ provider, model, use: "analysis" });
        throw e;
      }
      body = next;
    }
  }
  // Rien d'écrit : le modèle a passé tout son budget à réfléchir. Une seule relance, sans
  // réflexion ; si elle échoue, le premier résultat (vide) est rendu et le pilote prévenu.
  if (!r.text.trim() && !signal?.aborted && !(r.truncated && isRefusalReason(r.truncated))) {
    const plainBody = provider.noReasoningBody?.(body);
    if (plainBody) r = await send(plainBody).catch(() => r);
  }
  if (signal?.aborted) return r.text;
  // Refus sans un mot : message clair, au lieu d'une réponse vide.
  if (r.truncated && isRefusalReason(r.truncated) && !r.text) throw new Error(`${REFUSED}: ${r.truncated}`);
  onTruncated?.(r.truncated);
  return r.text;
}

/** Texte reçu d'un flux, et la raison s'il est incomplet. */
interface StreamResult {
  text: string;
  truncated: string | null;
  /** La demande est partie (faux : arrêtée avant l'envoi). */
  sent: boolean;
}

/** Un envoi en streaming : relaie le texte visible, rend le texte complet. */
async function streamBody(
  provider: AIProvider,
  url: string,
  headers: [string, string][],
  body: unknown,
  onToken: (chunk: string) => void,
  signal?: AbortSignal,
  meter?: UsageMeter,
): Promise<StreamResult> {
  const streamId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : String(Date.now() + Math.random());

  let full = "";
  let streamError: string | null = null;
  let truncated: string | null = null;
  // Raisonnement écrit dans le texte (`<think>…</think>`) : jamais montré.
  const thinking = new ThinkingStreamFilter();
  const unlisten = await listen<string>(`ai-stream-${streamId}`, (e) => {
    meter?.feed(e.payload);
    const chunk = provider.parseStreamChunk(e.payload);
    if (!chunk) return;
    if (chunk.kind === "text") {
      full += chunk.text;
      if (chunk.stop) truncated = chunk.stop;
      const visible = thinking.push(chunk.text);
      if (visible) onToken(visible);
    } else if (chunk.kind === "error") {
      streamError = chunk.message;
    } else {
      truncated = chunk.reason;
    }
  });
  // La commande Rust coupe la connexion : le fournisseur cesse de générer (et de facturer).
  const cancel = () => void invoke("ai_chat_stream_cancel", { streamId }).catch(() => {});
  try {
    if (signal?.aborted) return { text: "", truncated: null, sent: false };
    signal?.addEventListener("abort", cancel, { once: true });
    await invoke("ai_chat_stream", { streamId, url, headers, body });
  } catch (e) {
    // Arrêté par le pilote : ni erreur, ni nouvel essai chez un autre fournisseur.
    if (signal?.aborted) return { text: stripThinking(full), truncated: null, sent: true };
    // Coupure réseau ou délai d'inactivité en cours de flux. Si du texte est
    // déjà arrivé, on le CONSERVE : le jeter effaçait sous les yeux de
    // l'utilisateur une analyse lue à 80 %, et déjà facturée.
    if (!full) throw e;
    truncated = truncated ?? "network";
  } finally {
    signal?.removeEventListener("abort", cancel);
    unlisten();
  }
  if (signal?.aborted) return { text: stripThinking(full), truncated: null, sent: true };
  // Erreur annoncée dans le flux (surcharge, quota) : sans texte, c'est un échec
  // franc ; avec du texte, la réponse est simplement incomplète.
  if (streamError && !stripThinking(full)) throw new Error(streamError);
  if (streamError) truncated = truncated ?? streamError;
  return { text: stripThinking(full), truncated, sent: true };
}
