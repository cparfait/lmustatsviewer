import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { CoachQuestionIdeas, CoachQuestionIdeasToggle, CoachQuestionMenu } from "@/components/CoachQuestionMenu";
import { driverNamesOf } from "@/lib/ai/driverNames";
import { useTranslation } from "react-i18next";
import {
  Brain,
  Loader2,
  Sparkles,
  FileText,
  ChevronRight,
  Volume2,
  Square,
  Copy,
  MessageSquarePlus,
  Check,
  Send,
  X,
  Headphones,
  CircleStop,
  Mic,
  Pin,
  Target,
  Youtube,
  ExternalLink,
  History,
  Trash2,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { Modal, ModalCard, ModalHeader } from "@/components/ui/modal";
import { Card } from "@/components/ui/card";
import { TableTitle } from "@/components/TableTitle";
import { Input } from "@/components/ui/input";
import { startCapture, stopCapture, pcmToBase64 } from "@/lib/mic";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app";
import { setups, live, ai } from "@/lib/api";
import type { SessionDetail, TelemetryMeta, CoachNote } from "@/lib/api";
import { fetchBenchmarks, findBenchmark, computeTier, OHNE_CLASS } from "@/lib/ohne_speed";
import { formatTime } from "@/lib/utils";
import { getProvider } from "@/lib/ai/providers";
import { findOllamaModel, ollamaIsLoaded, ollamaLoadBody, ollamaLoadUrl, ollamaLoadedUrl } from "@/lib/ai/providers/ollama";
import { OLLAMA_READY_EVENT } from "@/lib/ai/ollamaLaunch";
import { OllamaLaunchButton } from "@/components/OllamaLaunchButton";
import { converseStream, friendlyError } from "@/lib/ai/coach";
import { buildPostRaceContext } from "@/lib/ai/context/postrace-context";
import { computeDebrief, debriefContextText } from "@/lib/debrief/compute";
import { loadRecurring } from "@/lib/debrief/load";
import { recurringContextText } from "@/lib/debrief/recurring";
import {
  buildDriverHistoryText,
  buildTrackHistoryText,
} from "@/lib/ai/context/driver-history-context";
import { buildLiveCoachContext } from "@/lib/ai/context/records-context";
import { buildTrackKnowledgeText } from "@/lib/ai/knowledge/track-knowledge";
import { getVideoGuide } from "@/lib/ai/knowledge/video-guides";
import { exportLinks, importLinks, keptLapLinks, type LapLinks } from "@/lib/ai/lapLinks";
import { deleteChat, loadChats, newChatId, purgeChats, saveChat, type SavedChat } from "@/lib/ai/chatHistory";
import { confirmDialog, toastError } from "@/stores/dialogs";
import { registerCoachDictation } from "@/lib/coachDictation";
import { splitCharts, type CoachChart as CoachChartSpec } from "@/lib/ai/coachCharts";
import { toUnit, unitName } from "@/lib/units";
import type { LapTrace } from "@/lib/telemetry/brakeZone";
import { citedCorners, cornerSpeedChart, type ChartCorner } from "@/lib/ai/cornerCharts";
import { CoachChart } from "@/components/CoachChart";
import { CoachSetupCard } from "@/components/CoachSetupCard";
import { coachSetupContext, coachSetupPendingNote, prepareCoachSetup, type CoachSetupDraft } from "@/lib/ai/coachSetup";
import { useChassisStore } from "@/lib/chassis/useChassisMeasure";
import { chassisContext } from "@/lib/chassis/context";
import { insightsContext } from "@/lib/insights/context";
import { useInsightsStore } from "@/lib/insights/useRaceInsights";
import { cornerNamer } from "@/lib/engineer/cornerVoice";
import { AiAnswer } from "@/components/AiAnswer";
import i18nGlobal from "@/i18n";
import { buildSetupSummary } from "@/lib/ai/context/setup-context";
import { driverStyleContext } from "@/lib/ai/context/lab-context";
import { buildTelemetryContext } from "@/lib/ai/context/telemetry-context";
import {
  buildSessionTelemetryText,
  loadElectronicsText,
  loadCornerNamer,
  loadFastestLapTexts,
  loadLinkedSetupText,
  loadTheoreticalBestText,
} from "@/lib/ai/context/session-telemetry";
import type { CornerNamer } from "@/lib/ai/knowledge/corner-numbering";
import { buildCommunityReferenceText } from "@/lib/ai/context/community-context";
import { loadEventLocator, type EventLocator } from "@/lib/eventLocator";
import { summarizeLapAnalysis, type LapAnalysis } from "@/lib/telemetry/analysis";
import { bestCompleteLap, lapSeconds } from "@/lib/telemetry/officialLaps";
import {
  postRacePrompt,
  POST_RACE_MAX_TOKENS,
  type PostRaceMode,
} from "@/lib/ai/prompts/postrace";
import { capContext, contextLimit } from "@/lib/ai/context/budget";
import { LIVE_DATA_HEADER, LIVE_DATA_MISSING, dropOldLiveData } from "@/lib/ai/liveTurns";
import { buildContactDossiersText } from "@/lib/contactDossier";
import { eventsForSession } from "@/lib/liveEvents";
import { loadEvents, useEventsStore } from "@/lib/useLiveEvents";
import { radioLine } from "@/lib/engineer/ask";
import { announceAnswer, cancelSpeech, speak } from "@/lib/voice";
import { stripMarkdown } from "@/lib/ai/stripMarkdown";
import { writtenDriverName } from "@/lib/driverName";
import coachMascot from "@/assets/coach/coach-mascot.png";

/** Nombre de tours d'historique envoyés (en plus du 1er message qui porte le contexte). */
const HISTORY_TAIL = 8;
/** Budget de tokens pour une question libre de suivi. Plafond, pas cible : la consigne
 *  demande une réponse courte, mais « propose-moi un plan » appelle une réponse en
 *  rubriques que 600 jetons coupaient en route (retour du mainteneur, 2026-12-05). */
const ASK_MAX_TOKENS = 1500;

type Turn = {
  role: "user" | "assistant";
  content: string;
  display?: string;
  /** Setup complet préparé par l'app pour cette question (carte sous la réponse). */
  setup?: CoachSetupDraft;
  /** Question posée en course : son contenu porte les données du moment (`liveTurns.ts`). */
  live?: boolean;
  /** Passages retirés par le contrôle des chiffres et des noms (`writtenGuard.ts`). */
  removed?: number;
};

/** Objectif structuré proposé par le coach (bloc JSON de l'analyse complète). */
export interface CoachObjective {
  title: string;
  metric?: string;
  current?: string;
  target?: string;
}

/**
 * Sépare la réponse du coach en corps markdown + objectifs structurés.
 * Le bloc ```json est masqué même incomplet (streaming en cours) ; JSON
 * invalide → simplement ignoré (le texte reste intact).
 */
function splitObjectives(text: string): { body: string; objectives: CoachObjective[] } {
  const m = /```(?:json)?\s*([\s\S]*?)(?:```|$)/.exec(text);
  if (!m || !m[1].trimStart().startsWith("{")) return { body: text, objectives: [] };
  const body = (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim();
  try {
    const parsed = JSON.parse(m[1]) as { objectives?: CoachObjective[] };
    const objectives = Array.isArray(parsed.objectives)
      ? parsed.objectives
          .filter((o): o is CoachObjective => !!o && typeof o.title === "string")
          .slice(0, 5)
      : [];
    return { body, objectives };
  } catch {
    return { body, objectives: [] }; // bloc incomplet (stream) ou JSON invalide
  }
}

/** Tour assistant : corps markdown + cartes d'objectifs mesurables (épinglables). */
function AssistantTurn({
  text,
  canPin,
  onPin,
  pinLabel,
  header,
  links,
  names,
  streaming,
  dataCharts,
}: {
  text: string;
  /** Graphiques que l'app tire elle-même des données, d'après la réponse finie. */
  dataCharts?: (answer: string) => CoachChartSpec[];
  /** Noms de pilotes du contexte, mis en valeur dans la réponse. */
  names?: readonly string[];
  /** Réponse en cours d'écriture (mise en page figée tant qu'elle arrive). */
  streaming?: boolean;
  links?: LapLinks;
  canPin: boolean;
  onPin: (o: CoachObjective) => Promise<void>;
  pinLabel: string;
  header: string;
}) {
  // Graphiques retirés d'abord : sinon leur bloc ``` masquerait celui des objectifs.
  const charted = splitCharts(text);
  const split = splitObjectives(charted.body);
  const objectives = split.objectives;
  // Rien de lisible hors d'un bloc JSON non refermé (réponse coupée, modèle qui
  // ouvre ses objectifs d'emblée) : on montre le texte brut plutôt qu'un vide.
  const body = !streaming && !objectives.length && !split.body.trim() ? charted.body : split.body;
  const drawn = useMemo(() => (streaming || !dataCharts ? [] : dataCharts(body)), [streaming, dataCharts, body]);
  const [done, setDone] = useState<number[]>([]);
  const pin = async (o: CoachObjective, i: number) => {
    await onPin(o);
    setDone((d) => (d.includes(i) ? d : [...d, i]));
  };
  return (
    <div>
      <AiAnswer text={body} links={links} names={names} streaming={streaming} />
      {[...charted.charts, ...drawn].map((c, i) => (
        <CoachChart key={i} chart={c} />
      ))}
      {objectives.length > 0 && (
        <div className="@container mt-4">
          <div className="font-garage text-base font-semibold uppercase tracking-wide text-foreground mb-2 flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5" />
            {header}
          </div>
          <div className="grid gap-2 @md:grid-cols-2 @3xl:grid-cols-3">
          {objectives.map((o, i) => (
            <div
              key={i}
              className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs"
            >
              <div className="flex-1">
                <div className="font-medium">{o.title}</div>
                {(o.metric || o.target) && (
                  <div className="text-muted-foreground">
                    {[o.metric, o.current && o.target ? `${o.current} → ${o.target}` : o.target]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
              </div>
              {canPin && (
                <button
                  type="button"
                  className="shrink-0 text-muted-foreground hover:text-primary disabled:text-emerald-500"
                  disabled={done.includes(i)}
                  onClick={() => void pin(o, i)}
                  aria-label={pinLabel}
                  title={pinLabel}
                >
                  {done.includes(i) ? <Check className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Panneau Coach IA générique : prend un **contexte de données** déjà construit
 * (`contextText`) et tient une **conversation continue** (analyse + questions de
 * suivi) dans une modale, avec lecture audio (TTS) et copie. Le contexte n'est
 * injecté qu'une fois (1er message) pour économiser les tokens.
 */
/** Fil de conversation par cible (`resetKey`), le temps de la session de l'app. */
const threadCache = new Map<string, Turn[]>();
/** Lecture automatique des réponses (choix gardé sur ce PC). */
const AUTO_READ_KEY = "coach.autoRead";
/** Discussion de l'historique à laquelle appartient le fil en cours, par cible. */
const chatIdCache = new Map<string, string>();

/** Analyse préréglée affichée en tuile dans CoachPanel. */
export interface CoachPreset {
  label: string;
  desc: string;
  /** Consigne envoyée au modèle (le fil affiche `label`). */
  prompt: string;
  maxTokens: number;
  /** Données propres à cette analyse, jointes à la consigne. */
  extraContext?: () => Promise<string>;
}

export function CoachPanel({
  getContext,
  resetKey,
  combo,
  showVideoGuide = true,
  lapLinks,
  modes = true,
  title,
  followUpContext,
  freshContext = false,
  inline = false,
  presets,
  questionScope = "session",
  initialAsk,
  history = false,
  onThreadSwitch,
  dataCharts,
}: {
  /** Graphiques tirés des données par l'app, d'après la réponse (télémétrie : virages cités). */
  dataCharts?: (answer: string) => CoachChartSpec[];
  /** Historique des discussions (page Coach) : chaque discussion est gardée sur ce PC. */
  history?: boolean;
  /** Fil remplacé (discussion rouverte depuis l'historique) : la page oublie ce qu'elle a déjà envoyé. */
  onThreadSwitch?: () => void;
  /** Question envoyée d'office à l'ouverture (page Setups : « Créer avec le coach »), voiture imposée si connue. */
  initialAsk?: { question: string; forced?: { car: string; carClass: string; circuit: string | null }; fresh?: boolean };
  /** Liste des « Idées de questions » : « general » hors séance (page Coach). */
  questionScope?: "session" | "general";
  /** Analyses préréglées (page Coach : « Bilan complet ») : une tuile chacune. */
  presets?: CoachPreset[];
  /** Fil affiché dans la carte (page Coach) au lieu d'une fenêtre. */
  inline?: boolean;
  /** Données à joindre à une question de suivi (ex. page Coach : circuits nouvellement cités) ; "" = rien. */
  followUpContext?: (question: string) => Promise<string>;
  /** En course : l'état du moment part avec **chaque** question, celui d'avant est retiré du fil. */
  freshContext?: boolean;
  /** Tuiles « Analyse rapide / complète » (analyse d'une séance) ; faux sur la page Coach. */
  modes?: boolean;
  /** Titre de la carte et de la fenêtre ; par défaut « Coach IA — analyse post-course ». */
  title?: string;
  /** Construit le contexte de données AU MOMENT de l'envoi (live = snapshot frais).
   *  `question` permet d'adapter le contexte (ex. joindre l'historique seulement
   *  si la question vocale/live est historique). Ignoré par le post-course. */
  getContext: (
    question?: string,
    opts?: { skipSetupRequest?: boolean },
  ) => string | Promise<string>;
  /** Identifiant stable de la cible (session/fichier/"live") : son changement réinitialise le fil. */
  resetKey: string;
  /** Combo circuit/voiture — clé des objectifs épinglés ; absent = épinglage désactivé. */
  combo?: { track: string; trackCourse: string; car: string; carClass: string };
  /** Lien vers le guide vidéo du combo. Faux quand la page lui donne son propre onglet. */
  showVideoGuide?: boolean;
  /** Temps au tour du contexte → session d'origine (rendus cliquables). */
  lapLinks?: LapLinks;
}) {
  const { t, i18n } = useTranslation();
  const aiProvider = useAppStore((s) => s.aiProvider);
  const aiModel = useAppStore((s) => s.aiModel);
  const aiProviderKeys = useAppStore((s) => s.aiProviderKeys);
  const aiSystemPromptByLang = useAppStore((s) => s.aiSystemPromptByLang);
  const aiSystemPrompt = aiSystemPromptByLang[i18n.language.slice(0, 2).toLowerCase()] ?? "";
  // Nom écrit par le coach : le prénom saisi, sinon le nom de joueur.
  const driverName = useAppStore((s) => writtenDriverName(s.radioDriverName, s.playerName));

  const provider = getProvider(aiProvider);
  // La clé est propre au fournisseur (intégré comme custom).
  const aiApiKey = aiProviderKeys[aiProvider] ?? "";
  const needsKey = provider?.needsKey ?? true;
  const ready = !!provider && !!aiModel && (!needsKey || !!aiApiKey);

  // Fournisseur local sans clé (Ollama…) : « configuré » ne prouve pas qu'il
  // tourne. On interroge sa liste de modèles pour dire tout de suite s'il est
  // éteint/absent ou si le modèle choisi n'y est pas installé.
  const [reach, setReach] = useState<"ok" | "checking" | "down" | "noModel">("ok");
  const [reachTry, setReachTry] = useState(0);
  const ollamaPort = useAppStore((s) => aiProvider === "ollama" ? s.aiOllamaPort : undefined);
  useEffect(() => {
    const p = getProvider(aiProvider);
    if (!p || p.needsKey || !aiModel) {
      setReach("ok");
      return;
    }
    let alive = true;
    setReach("checking");
    ai.listModels(p.modelsUrl(""), p.buildHeaders(""))
      .then((raw) => {
        if (!alive) return;
        const models = p.parseModels(raw);
        const has = p.id === "ollama"
          ? !!findOllamaModel(models, aiModel)
          : models.length === 0 || models.some(({ id }) => id === aiModel || id === `${aiModel}:latest`);
        setReach(has ? "ok" : "noModel");
      })
      .catch(() => {
        if (alive) setReach("down");
      });
    return () => {
      alive = false;
    };
  }, [aiProvider, aiModel, reachTry, ollamaPort]);
  // Ollama lancé depuis l'app : on revérifie aussitôt.
  useEffect(() => {
    const recheck = () => setReachTry((n) => n + 1);
    window.addEventListener(OLLAMA_READY_EVENT, recheck);
    return () => window.removeEventListener(OLLAMA_READY_EVENT, recheck);
  }, []);

  // Ollama : modèle installé ≠ modèle en mémoire. Pas chargé, la première réponse
  // attend son chargement (plusieurs secondes, parfois plus d'une minute) : on le
  // dit et on propose de le charger tout de suite. Revérifié toutes les 30 s
  // (Ollama décharge un modèle inactif au bout de 5 min).
  const isOllama = aiProvider === "ollama";
  const [loaded, setLoaded] = useState<"yes" | "no" | "loading" | null>(null);
  const checkLoaded = useCallback(() => {
    if (!isOllama || !aiModel) return;
    ai.listModels(ollamaLoadedUrl(), [])
      .then((raw) => setLoaded((s) => (s === "loading" && !ollamaIsLoaded(raw, aiModel) ? s : ollamaIsLoaded(raw, aiModel) ? "yes" : "no")))
      .catch(() => setLoaded(null));
  }, [isOllama, aiModel]);
  useEffect(() => {
    setLoaded(null);
    if (!isOllama || reach !== "ok") return;
    checkLoaded();
    const id = window.setInterval(checkLoaded, 30_000);
    return () => window.clearInterval(id);
  }, [isOllama, reach, checkLoaded]);
  const loadModel = () => {
    setLoaded("loading");
    ai.chat(ollamaLoadUrl(), [["Content-Type", "application/json"]], ollamaLoadBody(aiModel))
      .then(() => setLoaded("yes"))
      .catch(() => setLoaded("no"));
  };

  const [open, setOpen] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [previewText, setPreviewText] = useState("");
  const [busy, setBusy] = useState(false);
  // Fournisseur non configuré, éteint, sans le modèle ou en cours de vérification :
  // rien ne part (sinon la question s'affiche puis échoue en « injoignable »).
  const offline = !ready || reach !== "ok";
  const locked = busy || offline;
  // Réponse terminée : le modèle vient d'être chargé (ou déchargé entre-temps).
  useEffect(() => {
    if (!busy) checkLoaded();
  }, [busy, checkLoaded]);
  const [thread, setThread] = useState<Turn[]>(() => threadCache.get(resetKey) ?? []);
  const threadRef = useRef(thread);
  threadRef.current = thread;
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [question, setQuestion] = useState("");
  // B2 : lecture phrase par phrase pendant la réponse. Active par défaut (demande du
  // 2026-12-13), le choix du bouton casque est gardé d'une fois sur l'autre.
  const [autoRead, setAutoReadState] = useState(() => localStorage.getItem(AUTO_READ_KEY) !== "false");
  const toggleAutoRead = () => {
    const next = !autoRead;
    localStorage.setItem(AUTO_READ_KEY, String(next));
    if (!next) cancelSpeech(); // coupée en pleine lecture : elle se tait tout de suite
    setAutoReadState(next);
  };
  const [sttOk, setSttOk] = useState(false); // B1 : reconnaissance vocale dispo
  const [recording, setRecording] = useState(false);
  const [notes, setNotes] = useState<CoachNote[]>([]); // objectifs épinglés du combo
  const [pinned, setPinned] = useState(false);
  // Dernière question du fil : la fenêtre défile jusqu'à elle à chaque envoi, sinon
  // elle se rouvre en haut (sur l'analyse) et la réponse s'écrit hors de l'écran.
  const lastUserRef = useRef<HTMLDivElement>(null);
  const [scrollTick, setScrollTick] = useState(0);
  /**
   * Numéro du tour en cours. Chaque nouveau tour l'incrémente : les jetons d'un flux
   * abandonné (« Stop », changement de cible, démontage) voient un numéro périmé et
   * ne réécrivent plus le fil ni n'éteignent le voyant du nouveau tour.
   */
  const turnRef = useRef(0);
  // Requête en cours : coupée pour de bon quand son tour est abandonné.
  const abortRef = useRef<AbortController | null>(null);
  const abandonTurn = () => {
    turnRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  };
  // Envoi en préparation (contexte en cours de construction, avant `busy`) : un
  // 2ᵉ envoi pendant cette attente empilait la même question dans le fil.
  const sendingRef = useRef(false);
  // Zones de saisie (carte et fenêtre) : cible des questions toutes prêtes.
  const cardAskRef = useRef<HTMLTextAreaElement>(null);
  const modalAskRef = useRef<HTMLInputElement>(null);
  const spokenRef = useRef(0); // B2 : offset déjà lu à voix haute

  const lastAnswer = [...thread].reverse().find((x) => x.role === "assistant")?.content ?? null;

  // Pilotes nommés dans les données envoyées (1er message du fil) : mis en valeur dans les réponses.
  const firstContent = thread[0]?.content ?? "";
  const driverNames = useMemo(() => driverNamesOf(firstContent), [firstContent]);

  // ── Historique des discussions (page Coach) ──
  const [chats, setChats] = useState<SavedChat<Turn>[]>(() => (history ? loadChats<Turn>(resetKey) : []));
  const [showHistory, setShowHistory] = useState(false);
  const chatIdRef = useRef(chatIdCache.get(resetKey) ?? newChatId());
  chatIdCache.set(resetKey, chatIdRef.current);
  // Longueur du fil déjà enregistrée : une discussion rouverte n'est pas réenregistrée
  // (elle remonterait en tête de liste sans avoir changé).
  const savedLenRef = useRef(thread.length);
  useEffect(() => {
    if (!history || busy) return;
    const done = thread.filter((x) => x.role === "user" || x.content.trim());
    if (done.length === savedLenRef.current || !done.some((x) => x.role === "assistant")) return;
    savedLenRef.current = done.length;
    const first = done[0];
    const title = (first.display ?? first.content).replace(/\s+/g, " ").trim().slice(0, 120);
    setChats(
      saveChat(resetKey, {
        id: chatIdRef.current,
        title,
        updatedAt: Date.now(),
        turns: done,
        links: lapLinks ? exportLinks(lapLinks) : undefined,
      }),
    );
  }, [history, busy, thread, resetKey, lapLinks]);

  /** Contexte effectif : données + objectifs épinglés (le coach vérifie leur progression). */
  const resolveContext = async (question?: string, opts?: { skipSetupRequest?: boolean }) => {
    const base = await Promise.resolve(getContext(question, opts));
    if (notes.length === 0) return base;
    const noteLines = notes.slice(0, 3).map(
      (nt) => `[${new Date(nt.created_at * 1000).toISOString().slice(0, 10)}]\n${nt.note.slice(0, 700)}`,
    );
    return (
      base +
      "\n\n## Pinned coaching objectives (saved by the driver after past sessions)\n" +
      noteLines.join("\n---\n") +
      "\n\nCompare this session's data against these objectives and explicitly call out progress or regression on each."
    );
  };

  // Réinitialise tout au changement de cible (session/fichier).
  useEffect(() => () => cancelSpeech(), []);
  useEffect(() => {
    cancelSpeech();
    setReading(false);
    setBusy(false);
    setThread(threadCache.get(resetKey) ?? []);
    setError(null);
    setOpen(false);
    setShowContext(false);
    // Au départ de la cible : on mémorise son fil (sans réponse en cours vide).
    return () => {
      // Génération en cours : elle ne doit plus toucher au fil de la nouvelle cible.
      abandonTurn();
      const kept = threadRef.current.filter((x) => x.role === "user" || x.content.trim());
      if (kept.length) threadCache.set(resetKey, kept);
      else threadCache.delete(resetKey);
    };
  }, [resetKey]);

  // Objectifs épinglés du combo — rechargés au changement de cible.
  const comboTrack = combo?.track ?? "";
  const comboCar = combo?.car ?? "";
  useEffect(() => {
    if (!comboTrack || !comboCar) {
      setNotes([]);
      return;
    }
    let cancelled = false;
    ai.notesForCombo(comboTrack, comboCar)
      .then((n) => {
        if (!cancelled) setNotes(n);
      })
      .catch(() => {
        if (!cancelled) setNotes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [resetKey, comboTrack, comboCar]);

  /** Épingle la dernière réponse comme objectif (réinjecté à la prochaine session du combo). */
  const pinNote = async () => {
    if (!combo || !lastAnswer) return;
    try {
      await ai.addNote({
        track: combo.track,
        trackCourse: combo.trackCourse,
        car: combo.car,
        carClass: combo.carClass,
        note: lastAnswer.slice(0, 1500),
      });
      setPinned(true);
      setTimeout(() => setPinned(false), 1500);
      setNotes(await ai.notesForCombo(combo.track, combo.car));
    } catch {
      /* persistance indisponible — non bloquant */
    }
  };

  const removeNote = async (id: number) => {
    try {
      await ai.deleteNote(id);
      setNotes((ns) => ns.filter((n) => n.id !== id));
    } catch {
      /* non bloquant */
    }
  };

  /** Épingle un objectif structuré (note compacte, vérifiable à la prochaine session). */
  const pinObjective = async (o: CoachObjective) => {
    if (!combo) return;
    const detail = [o.metric, o.current && o.target ? `${o.current} → ${o.target}` : o.target]
      .filter(Boolean)
      .join(" : ");
    const note = detail ? `${o.title} — ${detail}` : o.title;
    try {
      await ai.addNote({
        track: combo.track,
        trackCourse: combo.trackCourse,
        car: combo.car,
        carClass: combo.carClass,
        note,
      });
      setNotes(await ai.notesForCombo(combo.track, combo.car));
    } catch {
      /* non bloquant */
    }
  };

  /** B2 : lit à voix haute les phrases complètes apparues depuis le dernier appel. */
  const speakNewSentences = (acc: string, final = false) => {
    let ready = acc.slice(spokenRef.current);
    // Bloc ``` encore ouvert (graphique, objectifs en JSON) : on s'arrête devant, il sera
    // retiré entier une fois refermé — jamais lu à voix haute.
    const fences = ready.split("```").length - 1;
    if (fences % 2 === 1 && !final) ready = ready.slice(0, ready.lastIndexOf("```"));
    // Fin de réponse : la dernière phrase part même sans ponctuation finale.
    const m = final ? (ready.trim() ? [ready] : null) : /^[\s\S]*[.!?\n]/.exec(ready); // jusqu'à la dernière ponctuation forte
    if (!m) return;
    const chunk = stripMarkdown(m[0]).trim();
    spokenRef.current += m[0].length;
    // Hors course : la voix choisie (Allan compris, même un serveur local lent) a le temps de
    // parler ; les phrases attendent leur tour au lieu d'expirer.
    if (chunk) speak(chunk, i18n.language, "chatty", 10 * 60_000, { patient: true });
  };

  useEffect(() => {
    if (!open || scrollTick === 0) return;
    // Après le rendu de la fenêtre (elle peut s'ouvrir à l'instant même).
    const id = requestAnimationFrame(() =>
      lastUserRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
    return () => cancelAnimationFrame(id);
  }, [scrollTick, open]);

  const closeModal = () => {
    cancelSpeech();
    setReading(false);
    setOpen(false);
  };

  /** Envoie un fil et ajoute la réponse de l'assistant (en streaming). */
  const runTurn = async (nextThread: Turn[], maxTokens: number) => {
    if (!provider || !ready || busy) return;
    abandonTurn();
    const turn = turnRef.current;
    const abort = new AbortController();
    abortRef.current = abort;
    cancelSpeech();
    setReading(false);
    setOpen(true);
    setBusy(true);
    setError(null);
    spokenRef.current = 0;
    setThread([...nextThread, { role: "assistant", content: "" }]); // user + réponse en cours
    setScrollTick((n) => n + 1);
    try {
      // Cap : on garde toujours le 1er message (qui porte le contexte) + la queue.
      const sent =
        nextThread.length > HISTORY_TAIL + 1
          ? [nextThread[0], ...nextThread.slice(-HISTORY_TAIL)]
          : nextThread;
      let acc = "";
      let cutReason: string | null = null;
      let removed = 0;
      const full = await converseStream({
        provider,
        model: aiModel,
        apiKey: aiApiKey,
        lang: i18n.language,
        history: sent.filter((m) => m.content.trim()).map(({ role, content }) => ({ role, content })),
        maxTokens,
        systemOverride: aiSystemPrompt,
        driverName,
        onToken: (chunk) => {
          if (turn !== turnRef.current) return; // tour abandonné → on ignore la suite
          acc += chunk;
          setThread([...nextThread, { role: "assistant", content: acc }]);
          if (autoRead) speakNewSentences(acc); // B2 : lecture progressive
        },
        // Réponse interrompue (budget de sortie, filtre, coupure réseau) : on
        // garde le texte reçu mais on le dit, au lieu de présenter un texte
        // tronqué comme s'il était complet.
        onTruncated: (reason) => {
          cutReason = reason;
        },
        onRemoved: (faults) => {
          removed = faults.length;
        },
        signal: abort.signal,
      });
      const answer = full || acc;
      if (turn === turnRef.current && autoRead && answer.trim()) speakNewSentences(answer, true);
      if (turn === turnRef.current) {
        // Une réponse VIDE ne doit pas rester dans le fil : côté Anthropic, un
        // tour assistant vide fait échouer en 400 toutes les questions suivantes.
        if (answer.trim()) {
          setThread([...nextThread, { role: "assistant", content: answer, ...(removed ? { removed } : {}) }]);
          if (cutReason) {
            // Le code du fournisseur suit le message (« length » = budget de sortie épuisé).
            setError(`${t("coach.warnTruncated")} (${cutReason})`);
            // Diagnostic : début et fin du texte reçu (boucle, bloc JSON ouvert…).
            console.warn(`[coach] réponse coupée (${cutReason}), ${answer.length} car.`, answer.slice(0, 300), "…", answer.slice(-300));
          }
        } else {
          setThread(nextThread);
          // Coupé sans un mot : budget épuisé avant la réponse (modèle qui « réfléchit »).
          // Tout a été retiré par le contrôle : le modèle a répondu, mais rien de vérifiable.
          setError((prev) => prev ?? (removed ? t("coach.guardAll") : cutReason ? t("coach.warnEmptyCut") : t("coach.errServer", { code: "vide" })));
        }
      }
    } catch (e) {
      if (turn !== turnRef.current) return;
      setError(friendlyError(e, t, provider, aiModel));
      setThread(nextThread); // retire la réponse vide en cas d'échec
    } finally {
      if (turn === turnRef.current) setBusy(false);
    }
  };

  /** Arrête la génération en cours : la requête est coupée chez le fournisseur. */
  const stopGeneration = () => {
    abandonTurn();
    cancelSpeech();
    setBusy(false);
    // Arrêtée avant le premier mot : pas de réponse vide dans le fil.
    setThread((th) => (th.at(-1)?.role === "assistant" && !th.at(-1)?.content.trim() ? th.slice(0, -1) : th));
  };

  /** Démarre une nouvelle analyse (réinitialise le fil). */
  const analyze = async (mode: PostRaceMode) => {
    if (locked || sendingRef.current) return;
    sendingRef.current = true;
    try {
      // Plafond : le contexte post-course peut dépasser la fenêtre d'Ollama, qui
      // couperait alors le DÉBUT (les règles du coach).
      const context = capContext(await resolveContext(), contextLimit(provider));
      const first: Turn = {
        role: "user",
        content: `${postRacePrompt(mode, i18n.language)}\n\n---\n${context}`,
        display: mode === "quick" ? t("coach.quick") : t("coach.full"),
        ...(freshContext ? { live: true } : {}),
      };
      void runTurn([first], POST_RACE_MAX_TOKENS[mode]);
    } finally {
      sendingRef.current = false;
    }
  };

  /** Analyse préréglée : consigne + données propres (`extraContext`), budget dédié. */
  const runPreset = async (preset: CoachPreset) => {
    if (locked || sendingRef.current) return;
    sendingRef.current = true;
    try {
      const isFirst = thread.length === 0;
      const [context, extra] = await Promise.all([
        isFirst ? resolveContext() : Promise.resolve(""),
        preset.extraContext ? preset.extraContext().catch(() => "") : Promise.resolve(""),
      ]);
      const data = capContext([context, extra].filter(Boolean).join("\n\n"), contextLimit(provider));
      const user: Turn = {
        role: "user",
        content: data ? `${preset.prompt}\n\n--- ${isFirst ? "Session data" : "Additional data"} ---\n${data}` : preset.prompt,
        display: preset.label,
      };
      void runTurn([...thread, user], preset.maxTokens);
    } finally {
      sendingRef.current = false;
    }
  };

  /** Question libre (continue le fil ; injecte le contexte si c'est le 1er message). */
  const ask = async (override?: string, forced?: { car: string; carClass: string; circuit: string | null }) => {
    const q = (override ?? question).trim();
    if (!q || locked || sendingRef.current) return;
    sendingRef.current = true;
    setQuestion(""); // vidé tout de suite : la question est partie
    try {
      const isFirst = thread.length === 0;
      /** Cette question emporte toutes les données (première du fil, ou coach en course). */
      const withData = isFirst || freshContext;
      // « Fais-moi un setup complet… » : l'app prépare le fichier, le coach l'explique.
      // Réponse courte à « quelle voiture ? / quel circuit ? » : complète la demande de setup en attente.
      const lastUser = [...thread].reverse().find((x) => x.role === "user");
      const pending = lastUser?.setup && (lastUser.setup.status === "noCar" || lastUser.setup.status === "noTrack") ? lastUser.setup : null;
      const hint = { car: combo?.car, track: combo?.track };
      const setup = await prepareCoachSetup(q, forced ? { ...hint, forced } : hint)
        .then((s) => s ?? (pending && q.split(/\s+/).length <= 8 ? prepareCoachSetup(`${pending.question} ${q}`, hint) : null))
        .catch(() => null);
      const setupText = setup
        ? coachSetupContext(setup, {
            profile: (p) => t(`lab.profiles.p.${p}`),
            profileDesc: (p) => t(`lab.profiles.d.${p}`),
            lever: (l) => t(`setupAssistant.lever.${l}`),
            why: (l, up) => t(`lab.profiles.why.${l}.${up ? "up" : "down"}`),
            note: (n) => t(`lab.profiles.note.${n}`),
          })
        : "";
      // Contexte de données : sans la consigne « base = setup du pilote » quand
      // l'app fabrique elle-même le setup (doctrine unique, décision 2026-12-07).
      const resolved = withData ? resolveContext(q, { skipSetupRequest: !!setupText }) : Promise.resolve("");
      const context = await (freshContext ? resolved.catch(() => LIVE_DATA_MISSING) : resolved);
      const followUp = !isFirst && followUpContext ? await followUpContext(q).catch(() => "") : "";
      // Suite d'une demande de setup en attente (« tu ne peux pas le faire ? ») : rappel de l'état réel.
      const lastSetup = lastUser?.setup;
      const pendingNote = !setup && lastSetup && lastSetup.status !== "ok" ? coachSetupPendingNote(lastSetup) : "";
      // Mesures châssis et analyses de séance : seulement si elles concernent la
      // séance analysée (le store garde la dernière séance roulée, pas celle qu'on
      // ouvre depuis Sessions). Le direct, lui, est par définition la séance courante.
      const ch = useChassisStore.getState();
      const sameSession = resetKey === "live" || (!!combo && ch.car === combo.car && ch.track === combo.track);
      const chassisText =
        withData && sameSession ? chassisContext(ch.report, ch.trial, { car: ch.car, track: ch.track }) : "";
      // Analyses de séance (dégradation, tête-à-queue, duel, virages face au plateau, dépassements).
      const insightsText =
        withData && sameSession ? insightsContext(useInsightsStore.getState(), (d) => cornerNamer.labelAt(d)) : "";
      const extra = [followUp, setupText, pendingNote].filter(Boolean).join("\n\n");
      const user: Turn = {
        role: "user",
        content: withData
          ? `${q}\n\n${freshContext ? LIVE_DATA_HEADER : "--- Session data ---"}\n${capContext([context, chassisText, insightsText, setupText, freshContext ? pendingNote : ""].filter(Boolean).join("\n\n"), contextLimit(provider))}`
          : extra
            ? `${q}\n\n--- Additional data ---\n${extra}`
            : q,
        display: q,
        ...(freshContext ? { live: true } : {}),
        ...(setup ? { setup } : {}),
      };
      const past = freshContext ? dropOldLiveData(thread) : thread;
      // Voiture, circuit ou base manquants : l'app répond elle-même (le modèle inventait
      // voiture, circuit et réglages) ; la carte dessous fait valider le combo.
      if (setup && setup.status !== "ok") {
        setOpen(true);
        setThread([...past, user, { role: "assistant", content: t("lab.coachSetup.reply") }]);
        setScrollTick((n) => n + 1);
        return;
      }
      void runTurn([...past, user], ASK_MAX_TOKENS);
    } finally {
      sendingRef.current = false;
    }
  };

  // Demande venue d'ailleurs (page Setups) : envoyée une seule fois, dès que le coach est prêt.
  const initialSent = useRef(false);
  useEffect(() => {
    if (!initialAsk || initialSent.current || !ready || reach !== "ok") return;
    // Dictée au volant : la question ouvre une nouvelle discussion (l'ancienne reste dans
    // l'historique). Fil vidé d'abord ; la question part au rendu suivant, sur le fil vide.
    if (initialAsk.fresh && thread.length > 0) {
      if (!busy) newChat();
      return;
    }
    initialSent.current = true;
    void ask(initialAsk.question, initialAsk.forced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAsk, ready, reach, thread.length, busy]);

  /**
   * Question toute prête : placée dans la zone de saisie, pas envoyée. Le premier
   * `[…]` (circuit à préciser) est sélectionné : il suffit de taper par-dessus.
   */
  const placeQuestion = (q: string) => {
    setQuestion(q);
    window.setTimeout(() => {
      const el = modalAskRef.current ?? cardAskRef.current;
      if (!el) return;
      el.focus();
      const m = /\[[^\]]+\]/.exec(q);
      if (m) el.setSelectionRange(m.index, m.index + m[0].length);
      else el.setSelectionRange(q.length, q.length);
    }, 0);
  };

  const togglePreview = async () => {
    if (!showContext) setPreviewText(await resolveContext());
    setShowContext((v) => !v);
  };

  // B1 : dispo de la reconnaissance vocale (Vosk) pour la langue — nécessite le
  // modèle téléchargé (Config → Audio / Voix).
  useEffect(() => {
    invoke<boolean>("stt_available", { lang: i18n.language })
      .then(setSttOk)
      .catch(() => setSttOk(false));
  }, [i18n.language]);

  /** B1 : push-to-talk → dictée libre transcrite dans le champ question. */
  // Dictée au volant (push-to-talk) : hors séance, ce fil reçoit la question tant qu'il est affiché.
  const dictateRef = useRef<(q: string) => void>(() => {});
  dictateRef.current = (q) => {
    if (busy || sendingRef.current) setQuestion(q); // réponse en cours : la question attend dans le champ
    else void ask(q);
  };
  useEffect(() => {
    if (!inline && !open) return;
    return registerCoachDictation((q) => dictateRef.current(q));
  }, [inline, open]);

  const toggleMic = async () => {
    if (recording) {
      const pcm = stopCapture();
      setRecording(false);
      try {
        const text = await invoke<string>("stt_recognize_free", {
          pcmBase64: pcmToBase64(pcm),
          lang: i18n.language,
        });
        if (text) setQuestion((q) => (q ? `${q} ${text}` : text));
      } catch {
        /* reco indisponible / échec → on ne remplit rien */
      }
      return;
    }
    try {
      await startCapture();
      setRecording(true);
    } catch {
      setRecording(false);
      toastError(radioLine(t, "coach.voiceMicMuted"));
    }
  };

  const toggleRead = () => {
    if (reading) {
      cancelSpeech();
      setReading(false);
      return;
    }
    if (!lastAnswer) return;
    setReading(true);
    announceAnswer(stripMarkdown(lastAnswer), i18n.language, () => setReading(false), { patient: true });
  };

  const copy = async () => {
    if (!lastAnswer) return;
    try {
      await navigator.clipboard.writeText(lastAnswer);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers indisponible — non bloquant */
    }
  };

  const hasThread = thread.length > 0;
  // Page Coach : idées repliées par défaut (demande du 2026-12-13), ouvertes sur le bouton.
  const [ideasOpen, setIdeasOpen] = useState(false);

  // Guide vidéo (lap guide) correspondant au combo — proposé en lien visible.
  const videoGuide = useMemo(
    () => (combo ? getVideoGuide(combo.track, combo.trackCourse, combo.carClass) : null),
    [combo],
  );

  // Zone de question : plusieurs lignes, micro et envoi dans sa barre du bas.
  // Entrée envoie, Maj+Entrée va à la ligne (une question détaillée tient à l'aise).
  const askBox = (
    <div className="rounded-lg border border-input bg-background focus-within:ring-1 focus-within:ring-ring">
      <textarea
        ref={cardAskRef}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void ask();
          }
        }}
        rows={3}
        placeholder={t("coach.ask")}
        aria-label={t("coach.ask")}
        className="block max-h-60 min-h-[76px] w-full resize-y bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground"
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-2 py-1.5">
        <span className="min-w-0 flex-1 basis-40 pl-1 text-[11px] text-muted-foreground/70">{t("coach.askHint")}</span>
        <div className="ml-auto flex items-center gap-1.5">
          {inline ? (
            <CoachQuestionIdeasToggle open={ideasOpen} onToggle={() => setIdeasOpen((o) => !o)} disabled={locked} />
          ) : (
            <CoachQuestionMenu onPick={placeQuestion} disabled={locked} scope={questionScope} />
          )}
          {sttOk && (
            <Button
              size="icon"
              variant={recording ? "secondary" : "ghost"}
              className="h-8 w-8 shrink-0"
              onClick={() => void toggleMic()}
              aria-label={t("coach.speak")}
              title={t("coach.speak")}
            >
              <Mic className={cn("h-4 w-4", recording && "text-primary animate-pulse")} />
            </Button>
          )}
          <Button
            size="sm"
            className="h-8 gap-1.5"
            disabled={locked || !question.trim()}
            onClick={() => void ask()}
          >
            <Send className="h-3.5 w-3.5" />
            {t("coach.send")}
          </Button>
        </div>
      </div>
      {inline && ideasOpen && (
        <CoachQuestionIdeas
          scope={questionScope}
          disabled={locked}
          onPick={(q) => {
            placeQuestion(q);
            setIdeasOpen(false);
          }}
        />
      )}
    </div>
  );

  /** Tuile d'analyse : libellé + ce qu'elle produit (le choix se fait en connaissance). */
  const modeTile = (mode: PostRaceMode) => {
    const quick = mode === "quick";
    const Icon = quick ? Sparkles : Brain;
    return (
      <button
        type="button"
        disabled={locked}
        onClick={() => void analyze(mode)}
        className={cn(
          "group flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:pointer-events-none disabled:opacity-50",
          quick
            ? "border-primary/40 bg-primary/5 hover:border-primary hover:bg-primary/10"
            : "border-border bg-muted/30 hover:border-primary/40 hover:bg-muted/60",
        )}
      >
        <span
          className={cn(
            "mt-0.5 rounded-md p-1.5",
            quick ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{t(quick ? "coach.quick" : "coach.full")}</span>
          <span className="block text-xs text-muted-foreground">
            {t(quick ? "coach.quickDesc" : "coach.fullDesc")}
          </span>
        </span>
      </button>
    );
  };

  /** Nouvelle discussion : vide le fil (la prochaine question renvoie tout le contexte). */
  const newChat = () => {
    abandonTurn();
    setBusy(false);
    cancelSpeech();
    setReading(false);
    setThread([]);
    threadCache.delete(resetKey);
    setError(null);
    setOpen(false);
    setShowContext(false);
    if (history) {
      chatIdRef.current = newChatId();
      chatIdCache.set(resetKey, chatIdRef.current);
      savedLenRef.current = 0;
      // Liens de la discussion quittée : la suivante reconstruit les siens.
      if (lapLinks) importLinks(lapLinks, undefined);
    }
  };

  /** Rouvre une discussion de l'historique : son fil et ses liens, prête à continuer. */
  const openChat = (chat: SavedChat<Turn>) => {
    if (locked || sendingRef.current) return;
    cancelSpeech();
    setReading(false);
    abandonTurn();
    chatIdRef.current = chat.id;
    chatIdCache.set(resetKey, chat.id);
    savedLenRef.current = chat.turns.length;
    if (lapLinks) importLinks(lapLinks, chat.links);
    onThreadSwitch?.();
    setThread(chat.turns);
    threadCache.set(resetKey, chat.turns);
    setError(null);
    setShowContext(false);
    setShowHistory(false);
  };

  const removeChat = (id: string) => {
    setChats(deleteChat<Turn>(resetKey, id));
    // La discussion affichée reste à l'écran ; si elle continue, elle sera réenregistrée à neuf.
    if (id === chatIdRef.current) savedLenRef.current = 0;
  };

  const purgeHistory = async () => {
    const ok = await confirmDialog({
      title: t("coach.history.purgeTitle"),
      message: t("coach.history.purgeConfirm", { count: chats.length }),
      confirmLabel: t("coach.history.purge"),
      destructive: true,
    });
    if (!ok) return;
    purgeChats(resetKey);
    setChats([]);
    savedLenRef.current = 0;
  };

  /** Boutons du fil (arrêt, lecture auto, écouter, copier, épingler) : fenêtre et page Coach. */
  const toolbar = (
    <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5"
                  disabled={busy || thread.length === 0}
                  onClick={newChat}
                  title={t("coach.newChat")}
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t("coach.newChat")}</span>
                </Button>
                {busy && (
                  <Button variant="secondary" size="sm" className="h-7 gap-1.5" onClick={stopGeneration}>
                    <CircleStop className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">{t("coach.stopGen")}</span>
                  </Button>
                )}
                <Button
                  variant={autoRead ? "secondary" : "ghost"}
                  size="icon"
                  className="h-7 w-7"
                  onClick={toggleAutoRead}
                  aria-label={t("coach.autoRead")}
                  title={t("coach.autoRead")}
                >
                  <Headphones className="h-3.5 w-3.5" />
                </Button>
                <Button variant={reading ? "secondary" : "ghost"} size="sm" className="h-7 gap-1.5" disabled={!lastAnswer} onClick={toggleRead} title={reading ? t("coach.stop") : t("coach.listen")}>
                  {reading ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  <span className="hidden md:inline">{reading ? t("coach.stop") : t("coach.listen")}</span>
                </Button>
                <Button variant="ghost" size="sm" className="h-7 gap-1.5" disabled={!lastAnswer} onClick={() => void copy()} title={t("coach.copy")}>
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span className="hidden md:inline">{t("coach.copy")}</span>
                </Button>
                {combo && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1.5"
                    disabled={!lastAnswer || busy}
                    onClick={() => void pinNote()}
                    title={t("coach.pinTip")}
                  >
                    {pinned ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Pin className="h-3.5 w-3.5" />}
                    <span className="hidden md:inline">{t("coach.pin")}</span>
                  </Button>
                )}
    </>
  );

  /** Fil de la conversation : fenêtre, ou directement la carte en mode `inline`. */
  const threadBody = (
    <>
              {thread.map((turn, i) =>
                turn.role === "user" ? (
                  <div
                    key={i}
                    ref={i === thread.map((x) => x.role).lastIndexOf("user") ? lastUserRef : undefined}
                    className="flex scroll-mt-2 justify-end"
                  >
                    <div className="max-w-[80%] rounded-lg bg-primary/10 px-3 py-1.5 text-sm text-foreground">
                      {turn.display ?? turn.content}
                    </div>
                  </div>
                ) : (
                  <div key={i} className="flex gap-2.5">
                    {/* Tête du coach : c'est lui qui répond (même personnage que l'attente). */}
                    <span
                      className="relative mt-1 h-10 w-10 shrink-0 overflow-hidden rounded-full bg-primary/10 ring-1 ring-primary/40"
                      aria-hidden
                    >
                      <img
                        src={coachMascot}
                        alt=""
                        draggable={false}
                        className="absolute left-[-13px] top-[2px] w-[68px] max-w-none select-none"
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                    <AssistantTurn
                      text={turn.content}
                      links={lapLinks}
                      names={driverNames}
                      canPin={!!combo}
                      onPin={pinObjective}
                      pinLabel={t("coach.pin")}
                      header={t("coach.objectives")}
                      streaming={busy && i === thread.length - 1}
                      dataCharts={dataCharts}
                    />
                    {!!turn.removed && (
                      <p className="mt-2 text-[11px] text-muted-foreground">{t("coach.guardRemoved", { n: turn.removed })}</p>
                    )}
                    {thread[i - 1]?.setup && <CoachSetupCard draft={thread[i - 1].setup!} />}
                    </div>
                  </div>
                ),
              )}
              {/* Rien d'écrit encore : message en grand au centre ; dès que la réponse arrive, discret. */}
              {busy &&
                // Dans la page (inline) : toujours l'indicateur discret, le grand est fait pour la fenêtre.
                (inline || (thread[thread.length - 1]?.role === "assistant" && thread[thread.length - 1].content.trim()) ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("coach.analyzing")}
                  </div>
                ) : (
                  <div
                    className="flex flex-col items-center justify-center gap-4 py-16 text-center sm:py-24"
                    role="status"
                    aria-live="polite"
                  >
                    {/* Mascotte du coach (pose « réfléchit ») à la place de la roue d'attente. */}
                    <img src={coachMascot} alt="" className="h-40 w-40 animate-bounce select-none [animation-duration:2s] sm:h-48 sm:w-48" draggable={false} />
                    <span className="text-2xl font-semibold text-foreground">{t("coach.analyzing")}</span>
                  </div>
                ))}
              {error && <div className="text-sm text-destructive">{error}</div>}
              {lastAnswer && !busy && (
                <p className="text-[11px] text-muted-foreground/70">{t("coach.disclaimer")}</p>
              )}
              {/* Repères de freinage et guides vidéo : sources de l'analyse d'une séance, pas des questions générales. */}
              {!inline && (
                <p className="text-[10px] leading-snug text-muted-foreground/50">
                  {t("coach.sources")}
                </p>
              )}
    </>
  );

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        {/* En-tête orange comme les autres cartes ; modèle utilisé (lien réglages) à droite. */}
        <TableTitle
          title={
            <span className="inline-flex items-center gap-2">
              <Brain className="h-3.5 w-3.5" />
              {title ?? t("coach.title")}
            </span>
          }
        >
          {ready && (
            <Link
              to="/config?cat=ai"
              title={t("coach.settings")}
              className="inline-flex max-w-[50vw] items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
            >
              {!needsKey && (
                <span
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    reach === "ok" ? (loaded === "no" ? "bg-sky-300" : "bg-emerald-300") : reach === "checking" ? "bg-white/50" : "bg-amber-300",
                  )}
                />
              )}
              <span className="truncate">
                {provider?.name} · {aiModel}
              </span>
            </Link>
          )}
        </TableTitle>

        <div className="space-y-3 p-4">
          {!ready ? (
            <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              <p>{t("coach.notConfigured")}</p>
              <Button asChild variant="outline" size="sm" className="mt-2 gap-1.5">
                <Link to="/config?cat=ai">
                  {t("coach.goConfig")}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          ) : (
            <>
              {/* Ollama : modèle installé mais pas encore en mémoire → première réponse lente. */}
              {isOllama && reach === "ok" && (loaded === "no" || loaded === "loading") && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-sky-500/40 bg-sky-500/5 p-3 text-sm text-sky-800 dark:text-sky-300">
                  <span className="min-w-0 flex-1 basis-60">
                    {loaded === "loading" ? t("coach.modelLoading", { model: aiModel }) : t("coach.modelCold", { model: aiModel })}
                  </span>
                  <Button size="sm" variant="outline" disabled={loaded === "loading"} onClick={loadModel} className="gap-1.5">
                    {loaded === "loading" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {t("coach.loadModel")}
                  </Button>
                </div>
              )}
              {(reach === "down" || reach === "noModel") && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-700 dark:text-amber-400">
                  <p>
                    {reach === "down"
                      ? t("coach.providerDown", { name: provider?.name ?? aiProvider })
                      : t("coach.modelMissing", { name: provider?.name ?? aiProvider, model: aiModel })}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {isOllama && reach === "down" && <OllamaLaunchButton />}
                    <Button size="sm" variant="outline" onClick={() => setReachTry((n) => n + 1)}>
                      {t("coach.recheck")}
                    </Button>
                    <Button asChild variant="outline" size="sm" className="gap-1.5">
                      <Link to="/config?cat=ai">
                        {t("coach.goConfig")}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              )}
              {/* Analyse déjà faite (modale fermée) : on la rouvre sans la relancer. */}
              {hasThread && !open && !inline && (
                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  className="flex w-full items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-left text-sm hover:bg-primary/10"
                >
                  <FileText className="h-4 w-4 text-primary" />
                  <span className="font-medium">{t("coach.reopen")}</span>
                  <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                </button>
              )}
              {/* Côte à côte seulement si le panneau est assez large (colonne étroite de la
                  page Télémétrie : tuiles empilées). */}
              <div className="@container">
                <div className="grid gap-2 @md:grid-cols-2">
                  {modes && modeTile("quick")}
                  {modes && modeTile("full")}
                  {presets?.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={locked}
                      onClick={() => void runPreset(preset)}
                      className="group flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-left transition-colors hover:border-primary hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-50"
                    >
                      <span className="mt-0.5 rounded-md bg-primary p-1.5 text-primary-foreground">
                        <Brain className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{preset.label}</span>
                        <span className="block text-xs text-muted-foreground">{preset.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              {inline && (hasThread || busy || error) && (
                <div className="space-y-3 rounded-lg border border-border bg-background/40">
                  <div className="flex flex-wrap items-center justify-end gap-1 border-b border-border px-2 py-1.5 sm:gap-1.5">
                    {toolbar}
                  </div>
                  <div className="space-y-5 px-3 pb-4 sm:px-4">{threadBody}</div>
                </div>
              )}
              {askBox}
            </>
          )}
        </div>

        {/* Pied : guide vidéo (si la page ne lui donne pas d'onglet) et données envoyées. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border px-4 py-2">
          {showVideoGuide && videoGuide && (
            <a
              href={videoGuide.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              title={videoGuide.title}
            >
              <Youtube className="h-3.5 w-3.5 shrink-0 text-red-500" />
              {t("coach.videoGuide")}
              <span className="max-w-[220px] truncate text-muted-foreground/70">· {videoGuide.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
            </a>
          )}
          {history && (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <History className="h-3.5 w-3.5" />
              {t("coach.history.title")} ({chats.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => void togglePreview()}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <FileText className="h-3.5 w-3.5" />
            {showContext ? t("coach.hideContext") : t("coach.showContext")}
          </button>
        </div>
        {history && showHistory && (
          <div className="mx-4 mb-4 rounded-md border bg-muted/20">
            <div className="flex items-center gap-2 border-b px-3 py-1.5">
              <span className="text-xs font-semibold">{t("coach.history.title")}</span>
              <span className="text-[11px] text-muted-foreground">{t("coach.history.local")}</span>
              {chats.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-7 gap-1.5 text-destructive hover:text-destructive"
                  onClick={() => void purgeHistory()}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t("coach.history.purge")}
                </Button>
              )}
            </div>
            {chats.length === 0 ? (
              <p className="px-3 py-3 text-xs text-muted-foreground">{t("coach.history.empty")}</p>
            ) : (
              <ul className="max-h-72 divide-y overflow-auto">
                {chats.map((c) => (
                  <li key={c.id} className="flex items-center gap-2 px-3 py-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openChat(c)}
                      className={cn(
                        "min-w-0 flex-1 text-left text-sm hover:text-primary disabled:opacity-50",
                        c.id === chatIdRef.current && hasThread && "font-semibold text-primary",
                      )}
                      title={t("coach.history.open")}
                    >
                      <span className="block truncate">{c.title}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {new Date(c.updatedAt).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" })}
                        {" · "}
                        {t("coach.history.answers", { count: c.turns.filter((x) => x.role === "assistant").length })}
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={() => removeChat(c.id)}
                      aria-label={t("coach.history.delete")}
                      title={t("coach.history.delete")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {showContext && (
          <pre className="mx-4 mb-4 max-h-72 overflow-auto rounded-md border bg-muted/40 p-3 text-[11px] leading-snug">
            {previewText}
          </pre>
        )}
      </Card>

      {/* ── Objectifs épinglés du combo (mémoire longitudinale) ── */}
      {combo && notes.length > 0 && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Pin className="h-3.5 w-3.5" />
            {t("coach.notes")} ({notes.length})
          </div>
          {notes.map((nt) => (
            <div
              key={nt.id}
              className="flex items-start gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs"
            >
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {new Date(nt.created_at * 1000).toLocaleDateString()}
              </span>
              <span className="flex-1 line-clamp-2 text-foreground/80">{nt.note}</span>
              <button
                type="button"
                className="shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => void removeNote(nt.id)}
                aria-label={t("coach.deleteNote")}
                title={t("coach.deleteNote")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Modale : fil de conversation ── */}
      {open && !inline && (
        // Coquille commune (audit 7.1) : Échap, focus confiné et rendu à la fermeture,
        // clic sur le voile, nom accessible. Muette à l'ouverture (demande de Cris, 2026-12-14) :
        // le coach garde sa propre lecture des réponses (barre d'outils).
        <Modal label={title ?? t("coach.title")} onClose={closeModal} speech={false} className="p-2 sm:p-4">
          <ModalCard size="2xl" className="max-h-[94vh] min-h-[min(60vh,100%)]">
            <ModalHeader
              media={
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 ring-1 ring-primary/40">
                  <img src={coachMascot} alt="" className="h-9 w-9 select-none" draggable={false} />
                </div>
              }
              title={<span className="block truncate">{title ?? t("coach.title")}</span>}
              actions={toolbar}
              onClose={closeModal}
              className="px-3 sm:px-5"
            />

            <div className="flex-1 space-y-5 overflow-auto px-3 py-4 sm:px-6 sm:py-5">
              {threadBody}
            </div>

            <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2.5 sm:px-5 sm:py-3">
              <CoachQuestionMenu onPick={placeQuestion} disabled={locked} iconOnly scope={questionScope} />
              <Input
                ref={modalAskRef}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void ask();
                }}
                placeholder={t("coach.ask")}
                disabled={locked}
                className="h-9 text-sm"
              />
              {sttOk && (
                <Button
                  size="icon"
                  variant={recording ? "secondary" : "outline"}
                  className="h-9 w-9 shrink-0"
                  onClick={() => void toggleMic()}
                  aria-label={t("coach.speak")}
                  title={t("coach.speak")}
                >
                  <Mic className={cn("h-3.5 w-3.5", recording && "text-primary animate-pulse")} />
                </Button>
              )}
              <Button className="h-9 gap-1.5 shrink-0" disabled={locked || !question.trim()} onClick={() => void ask()} title={t("coach.send")}>
                <Send className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t("coach.send")}</span>
              </Button>
            </div>
          </ModalCard>
        </Modal>
      )}
    </div>
  );
}

/** Coach IA pour le détail d'une session (analyse post-course depuis SQLite). */
export function AICoachPanel({
  detail,
  showVideoGuide = true,
}: {
  detail: SessionDetail;
  /** Faux quand la page affiche le guide vidéo dans son propre onglet. */
  showVideoGuide?: boolean;
}) {
  // Style de pilotage déclaré (Atelier, opt-in) → joint à la mémoire du pilote.
  const [styleText, setStyleText] = useState("");
  useEffect(() => {
    let alive = true;
    void driverStyleContext()
      .then((v) => alive && setStyleText(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  // Setup `.svm` lié à la session (Garage) → réglage réel injecté dans le contexte.
  const [setupText, setSetupText] = useState("");
  useEffect(() => {
    let cancelled = false;
    setSetupText("");
    setups
      .getForSession(detail.session.id)
      .then(async (linked) => {
        if (cancelled || linked.length === 0) return;
        const svm = await setups.getContent(linked[0].id);
        if (!cancelled) setSetupText(buildSetupSummary(svm, linked[0].name));
      })
      .catch(() => {
        /* pas de setup lié / erreur → contexte sans setup */
      });
    return () => {
      cancelled = true;
    };
  }, [detail.session.id]);

  // Référence « alien » ohne_speed (temps au tour communautaire) — base macro.
  const showOhneSpeed = useAppStore((s) => s.showOhneSpeed);
  const [alienText, setAlienText] = useState("");
  useEffect(() => {
    const player = detail.results.find((r) => r.is_player);
    if (!showOhneSpeed || !player || !player.best_lap || player.best_lap <= 0) {
      setAlienText("");
      return;
    }
    let cancelled = false;
    fetchBenchmarks()
      .then((benchmarks) => {
        if (cancelled) return;
        // Classe mappée comme partout ailleurs (`OHNE_CLASS`) : la classe brute ne trouvait
        // rien en Hypercar ni en LMP2 (audit 2026-12-19, I-4).
        const ohneClass = OHNE_CLASS[player.car_class];
        const bm = ohneClass
          ? findBenchmark(benchmarks, detail.session.track, ohneClass, detail.session.track_course)
          : null;
        if (!bm) {
          setAlienText("");
          return;
        }
        const bestMs = player.best_lap! * 1000;
        const { tier, percent, deltaMs } = computeTier(bestMs, bm);
        setAlienText(
          [
            "## Alien reference (ohne_speed, community — lap-time level only)",
            // Temps affiché = celui de l'écart (rythme de course alien), plus le hotlap : +0,140 s
            // affiché pour +0,730 s réel (audit I-4).
            `Class ${player.car_class} · alien race pace ${formatTime(bm.racePaceMs.alien / 1000)} (hotlap ${formatTime(bm.hotlapTimeMs / 1000)})`,
            `Your best ${formatTime(player.best_lap!)} → ${deltaMs >= 0 ? "+" : ""}${(deltaMs / 1000).toFixed(3)}s (${percent.toFixed(1)}% of alien, tier: ${tier === "Offline" ? "Offline = slower than the tail-ender band" : tier})`,
          ].join("\n"),
        );
      })
      .catch(() => {
        if (!cancelled) setAlienText("");
      });
    return () => {
      cancelled = true;
    };
  }, [detail, showOhneSpeed]);

  // Mémoire longitudinale : historique du combo (PB, tendance secteurs) depuis SQLite.
  const [historyText, setHistoryText] = useState("");
  // Temps cités dans cet historique → leur session (liens dans les réponses).
  // Gardés par séance le temps de la session de l'app, comme le fil (liens au retour).
  const sessionId = detail.session.id;
  const lapLinks = useMemo<LapLinks>(() => keptLapLinks(`session-${sessionId}`), [sessionId]);
  useEffect(() => {
    let cancelled = false;
    setHistoryText("");
    buildDriverHistoryText(detail, lapLinks)
      .then((txt) => {
        if (!cancelled) setHistoryText(txt);
      })
      .catch(() => {
        if (!cancelled) setHistoryText("");
      });
    return () => {
      cancelled = true;
    };
  }, [detail, lapLinks]);

  // Télémétrie de la session (fichier .duckdb du jeu retrouvé) : virages, entrées,
  // électronique, météo. Absente si la télémétrie du jeu n'était pas activée.
  const [telemetryText, setTelemetryText] = useState("");
  useEffect(() => {
    let cancelled = false;
    setTelemetryText("");
    buildSessionTelemetryText(detail)
      .then((txt) => !cancelled && setTelemetryText(txt))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail]);

  // Situe limites de piste et contacts dans le tour (tracé connu, télémétrie éventuelle).
  const [locate, setLocate] = useState<EventLocator | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setLocate(undefined);
    loadEventLocator(detail)
      .then((fn) => !cancelled && setLocate(() => fn))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail]);

  // Références de la communauté (lecture publique) : rang, palier au-dessus, secteurs.
  const [communityText, setCommunityText] = useState("");
  const communityPending = useRef<Promise<string>>(Promise.resolve(""));
  useEffect(() => {
    let cancelled = false;
    setCommunityText("");
    // Promesse gardée : une analyse lancée avant la réponse l'attend (cf. `getContext`).
    const pending = buildCommunityReferenceText(detail).catch(() => "");
    communityPending.current = pending;
    pending.then((txt) => !cancelled && setCommunityText(txt));
    return () => {
      cancelled = true;
    };
  }, [detail]);

  // Connaissance circuit (référence statique) : freinages ApexPoints + guide
  // vidéo/transcription Unleashed Drivers, couplés en une seule rubrique.
  const lang = i18nGlobal.language;
  const knowledgeText = useMemo(() => {
    const pl = detail.results.find((r) => r.is_player);
    return buildTrackKnowledgeText({
      track: detail.session.track,
      trackCourse: detail.session.track_course,
      carClass: pl?.car_class ?? "",
      lang,
    });
  }, [detail, lang]);

  const ctx = useMemo(
    () =>
      buildPostRaceContext(
        detail,
        setupText,
        alienText,
        [historyText, styleText].filter(Boolean).join("\n\n"),
        knowledgeText,
        telemetryText,
        communityText,
        locate,
      ),
    [detail, setupText, alienText, historyText, styleText, knowledgeText, telemetryText, communityText, locate],
  );
  // Dossiers des contacts enregistrés en direct pendant cette séance (app ouverte).
  const liveEvents = useEventsStore((s) => s.events);
  useEffect(() => {
    void loadEvents();
  }, []);
  const dossiersText = useMemo(() => {
    const s = detail.session;
    const durationS = s.session_minutes > 0 ? s.session_minutes * 60 : 3 * 3600;
    const contacts = eventsForSession(liveEvents, s.track, s.timestamp, durationS, s.session_type === "Race").filter(
      (e) => e.kind === "contact",
    );
    return buildContactDossiersText(contacts);
  }, [detail, liveEvents]);
  // Débrief calculé (sans IA) + défaut qui revient : seule source de ces chiffres pour le coach.
  const debriefText = useMemo(() => {
    const d = computeDebrief(detail);
    return d ? debriefContextText(d) : "";
  }, [detail]);
  const [recurringText, setRecurringText] = useState("");
  useEffect(() => {
    let cancelled = false;
    setRecurringText("");
    loadRecurring()
      .then((r) => !cancelled && setRecurringText(recurringContextText(r.defect)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail]);

  const player = detail.results.find((r) => r.is_player);
  const combo = player
    ? {
        track: detail.session.track,
        trackCourse: detail.session.track_course,
        car: player.unique_car_name || player.car_type,
        carClass: player.car_class,
      }
    : undefined;
  return (
    <CoachPanel
      getContext={async () => {
        // Référence communautaire encore en route : on l'attend (8 s au plus) pour
        // que l'analyse ne parte pas sans elle.
        let text = ctx.text;
        if (!communityText) {
          const late = await Promise.race([
            communityPending.current,
            new Promise<string>((res) => setTimeout(() => res(""), 8000)),
          ]);
          if (late) {
            text = buildPostRaceContext(
              detail,
              setupText,
              alienText,
              [historyText, styleText].filter(Boolean).join("\n\n"),
              knowledgeText,
              telemetryText,
              late,
              locate,
            ).text;
          }
        }
        return [text, dossiersText, debriefText, recurringText].filter(Boolean).join("\n\n");
      }}
      resetKey={`session-${detail.session.id}`}
      combo={combo}
      showVideoGuide={showVideoGuide}
      lapLinks={lapLinks}
    />
  );
}

/** Coach IA pour une session de télémétrie (`.duckdb`). `analysis` = comparaison
 *  par virage vs référence (calculée par la page si un tour de réf. est choisi). */
export function TelemetryCoachPanel({
  meta,
  analysis,
  traces,
}: {
  meta: TelemetryMeta;
  analysis?: LapAnalysis | null;
  /** Tour affiché, référence et virages : courbes dessinées sous une réponse qui cite un virage. */
  traces?: { corners: ChartCorner[]; cur: LapTrace; ref: LapTrace | null } | null;
}) {
  const { t } = useTranslation();
  const dataCharts = useCallback(
    (answer: string): CoachChartSpec[] =>
      traces
        ? citedCorners(answer, traces.corners).flatMap((c) => {
            const chart = cornerSpeedChart(c, traces.cur, traces.ref, {
              title: t("coach.cornerSpeed", { corner: c.title }),
              me: t("telemetry.lapWord"),
              ref: t("telemetry.refCol"),
              unit: unitName("speed"),
              convert: (v) => toUnit("speed", v),
            });
            return chart ? [chart] : [];
          })
        : [],
    [traces, t],
  );
  // Électronique (ABS/TC/map/brake bias), virages + métriques du tour le plus rapide,
  // meilleur théorique « self » : chargeurs partagés avec le post-course
  // (`session-telemetry.ts`).
  const [elecText, setElecText] = useState("");
  const [cornersText, setCornersText] = useState("");
  const [metricsText, setMetricsText] = useState("");
  const [bestApexText, setBestApexText] = useState("");
  // Setup de la session rattachée à l'enregistrement, et repérage officiel des virages.
  const [setupText, setSetupText] = useState("");
  const [namer, setNamer] = useState<CornerNamer | null>(null);
  useEffect(() => {
    let cancelled = false;
    setElecText("");
    setCornersText("");
    setMetricsText("");
    setBestApexText("");
    setSetupText("");
    setNamer(null);
    loadLinkedSetupText(meta)
      .then((txt) => !cancelled && setSetupText(txt))
      .catch(() => {
        /* pas de session rattachée / pas de setup lié → contexte sans setup */
      });
    loadCornerNamer(meta.info.track, meta.info.track_layout)
      .then((n) => !cancelled && setNamer(() => n))
      .catch(() => {});
    loadElectronicsText(meta)
      .then((txt) => !cancelled && setElecText(txt))
      .catch(() => {});
    loadFastestLapTexts(meta)
      .then((r) => {
        if (cancelled) return;
        setCornersText(r.corners);
        setMetricsText(r.metrics);
      })
      .catch(() => {});
    loadTheoreticalBestText(meta)
      .then((txt) => !cancelled && setBestApexText(txt))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [meta]);

  // Mémoire longitudinale : historique du combo et records du circuit, toutes
  // voitures, depuis les résultats indexés (voiture sans correspondance : ces
  // records seuls). Sans filtre layout (nomenclature télémétrie ≠ résultats sur
  // certains circuits).
  const [historyText, setHistoryText] = useState("");
  useEffect(() => {
    setHistoryText("");
    let cancelled = false;
    // Tour entier seulement : un bout de tour de 31 s devenait « ton meilleur tour » (audit 2027-01-01, K-8).
    const best = bestCompleteLap(meta.laps);
    buildTrackHistoryText({
      track: meta.info.track,
      car: meta.info.car_model,
      currentBest: best && lapSeconds(best),
    })
      .then((txt) => {
        if (!cancelled) setHistoryText(txt);
      })
      .catch(() => {
        if (!cancelled) setHistoryText("");
      });
    return () => {
      cancelled = true;
    };
  }, [meta]);

  const comparisonText = analysis ? summarizeLapAnalysis(analysis, namer) : "";
  // Connaissance circuit : freinages ApexPoints + guide vidéo/transcription, couplés.
  const knowledgeText = useMemo(
    () =>
      buildTrackKnowledgeText({
        track: meta.info.track,
        trackCourse: meta.info.track_layout,
        carClass: meta.info.car_class ?? "",
        lang: i18nGlobal.language,
      }),
    [meta],
  );
  const ctx = useMemo(
    () =>
      buildTelemetryContext(
        meta,
        elecText,
        cornersText,
        comparisonText,
        metricsText,
        bestApexText,
        historyText,
        knowledgeText,
        setupText,
      ),
    [meta, elecText, cornersText, comparisonText, metricsText, bestApexText, historyText, knowledgeText, setupText],
  );
  // Objectifs épinglés : même clé de combo que le post-race — `car_model` est déjà
  // résolu par le backend en `unique_car_name` (via veh_name, correspondance exacte)
  // et `TrackName` télémétrie = `sessions.track` (vérifié sur données réelles).
  // Sans correspondance (voiture jamais vue dans les résultats) → épinglage désactivé.
  const combo = meta.info.car_model
    ? {
        track: meta.info.track,
        trackCourse: meta.info.track_layout,
        car: meta.info.car_model,
        carClass: meta.info.car_class,
      }
    : undefined;
  return <CoachPanel getContext={() => ctx.text} resetKey={meta.info.path} combo={combo} dataCharts={dataCharts} />;
}

/**
 * Coach IA en **live** : le contexte est un snapshot frais de la shared memory
 * (`live.getData()`) capturé à l'envoi de **chaque** question — pas réactif (sinon le fil se
 * réinitialiserait à chaque tick). Conversation continue pendant le relais.
 */
export function LiveCoachPanel() {
  return (
    <CoachPanel
      getContext={async (q) => buildLiveCoachContext(await live.getData(), q)}
      freshContext
      resetKey="live"
    />
  );
}
