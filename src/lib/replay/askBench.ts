/**
 * Banc de rejeu, questions du pilote : rejoue **toute** la chaîne de `askEngineer`
 * (commandes, réponses locales, liste des phrases, repli) à l'instant de chaque
 * question enregistrée, sur les données live rejouées à cet instant. Rend la phrase
 * réellement dite et son canal (`via`) : tests de non-régression sur des séances réelles.
 *
 * Entre deux questions, chaque trame passe dans **la vraie boucle d'annonces** de
 * l'ingénieur (`useVoiceCallouts`, la même que `RaceEngineerHost`), rendue par un
 * petit hôte de hook (`hookHost.ts`) : arbitre, politique radio, journal `radioLog`,
 * carnet des questions (« ça va ? », box…), fenêtre d'arrêt, alertes, voiture hors
 * d'état… évoluent comme en séance. Les annonces retenues sont rendues (`announcements`).
 *
 * Hors Tauri, sans IA ni réseau, sans toucher à `ask.ts` :
 *  - faux pont Tauri (`window.__TAURI_INTERNALS__`) : `get_live_data` rend la trame
 *    rejouée, journal et évènements sont avalés, le reste répond « rien » (écritures
 *    dans le jeu comprises, listées dans `ipc`). `isTauri()` reste faux (le `in` est
 *    masqué) : Piper, réglages en config et autres fonctions natives restent coupés ;
 *  - voix muette : une fausse synthèse système (`speechSynthesis`) « lit » chaque
 *    phrase instantanément, sans son, habillage radio coupé. La file vocale tourne donc pour de vrai (ce qui
 *    est « entendu » sert à « répète »), mais rien n'est prononcé ;
 *  - Coach IA coupé dans le store (`aiCoachEnabled: false`) : le chemin local est
 *    forcé. Quand la question arrive au repli « sans IA » (toast `coach.voiceNoAi`),
 *    le banc note `ai: true` : avec un coach IA branché, elle serait partie à l'IA ;
 *  - horloges (`Date.now`, `performance.now`) calées sur l'heure de la trame : les
 *    fenêtres de reprise (« et la 7 ? »), les questions ouvertes et la garde « pilote
 *    occupé » voient le temps de la séance.
 *
 * Tout est restauré en fin de rejeu (pont, horloges, store, journal radio, file vocale).
 */

import i18next, { type TFunction } from "i18next";
import type { LiveData } from "@/lib/api";
import type { RecordedFrame, RecordedQuestion } from "./format";
import { askEngineer, type AskResult } from "@/lib/engineer/ask";
import { route } from "@/lib/engineer/router";
import { useVoiceCallouts } from "@/lib/engineer/useRaceEngineer";
import { radioLog } from "@/lib/engineer/radioFeedback";
import { cancelSpeech, onSpeechEvent } from "@/lib/voice";
import { radioOn, setRadioEnabled } from "@/lib/radioFx";
import { useAppStore } from "@/stores/app";
import { useDialogStore } from "@/stores/dialogs";
import { loadDict } from "@/i18n/dicts";
import { HookHost } from "./hookHost";

/** Réponse rejouée d'une question du pilote. */
export interface AskReplay {
  /** ms depuis le début de l'enregistrement. */
  t: number;
  question: string;
  /** Intention trouvée par le routeur (ou « ambigu (…) », « non reconnue »). */
  intent: string;
  via: AskResult["via"];
  /** Ce que l'ingénieur dit (vide : rien, ou phrase redite par « répète », voir `heard`). */
  text: string;
  /** Phrases passées à la voix pendant la réponse (ex. l'annonce redite par « répète »). */
  heard: string[];
  /** Repli « sans IA » atteint : avec un coach IA branché, la question serait partie à l'IA. */
  ai: boolean;
  /** Route de la réponse au moment de l'enregistrement. */
  recordedVia: string;
  /** Commandes natives demandées pendant la réponse (hors lecture live / journal). */
  ipc: string[];
}

/** Annonce de l'ingénieur retenue par l'arbitre (notée dans `radioLog`). */
export interface AnnounceReplay {
  /** ms depuis le début de l'enregistrement. */
  t: number;
  /** Clé de l'annonce (`crash:check`, `pit:box`…). */
  key: string;
  text: string;
}

export interface SessionReplay {
  asks: AskReplay[];
  announcements: AnnounceReplay[];
}

/** Traduction réelle (dictionnaire de la langue, repli anglais), chargée une fois. */
export async function benchT(lang: string): Promise<TFunction> {
  const code = lang.slice(0, 2).toLowerCase();
  const [dict, en] = await Promise.all([loadDict(code as never), loadDict("en")]);
  const inst = i18next.createInstance();
  await inst.init({
    lng: code,
    fallbackLng: "en",
    resources: { [code]: { translation: dict ?? {} }, en: { translation: en ?? {} } },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return inst.t.bind(inst) as TFunction;
}

/** Heure fictive du début de l'enregistrement (`Date.now`) ; `performance.now` part de 1e6 ms. */
const DATE_BASE = Date.UTC(2026, 0, 1);
const PERF_BASE = 1_000_000;

interface Env {
  restore(): void;
  setNow(t: number): void;
  setFrame(d: LiveData | null): void;
  takeIpc(): string[];
}

/** Commandes natives sans intérêt pour la lecture du banc. */
const QUIET_IPC = new Set(["get_live_data", "log_write", "plugin:event|emit"]);

/** Fausse synthèse système : chaque phrase est « lue » aussitôt, sans son. */
function silentSpeech() {
  return {
    speak(u: { onend?: (() => void) | null }) {
      u.onend?.();
    },
    cancel() {},
    pause() {},
    resume() {},
    getVoices: () => [],
    addEventListener() {},
    removeEventListener() {},
    speaking: false,
    pending: false,
  };
}

class SilentUtterance {
  lang = "";
  voice: unknown = null;
  rate = 1;
  pitch = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

/** Faux pont Tauri, voix muette + horloges calées sur la séance (restaurés par `restore`). */
function installEnv(): Env {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevWindow = g.window;
  const hadWindow = "window" in g;
  const hadUtterance = "SpeechSynthesisUtterance" in g;
  const prevUtterance = g.SpeechSynthesisUtterance;
  const realDate = Date.now;
  const realPerf = performance.now.bind(performance);
  let now = 0;
  let frame: LiveData | null = null;
  let ipc: string[] = [];
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
  // Node ≥ 22 expose un `localStorage` global (avertissement à la lecture) : masqué le temps du rejeu.
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", { value: localStorage, configurable: true, writable: true });
  } catch {
    /* non redéfinissable : on garde celui de Node */
  }
  const base: Record<string, unknown> = {
    localStorage,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    speechSynthesis: silentSpeech(),
  };
  const internals = {
    invoke: (cmd: string): Promise<unknown> => {
      if (!QUIET_IPC.has(cmd)) ipc.push(cmd);
      if (cmd === "get_live_data") return frame ? Promise.resolve(structuredClone(frame)) : Promise.reject(new Error("pas de trame"));
      // Lecture ponctuelle au garage : pas de jeu au banc.
      if (cmd === "get_lmu_vehicle_condition") return Promise.reject(new Error("pas de jeu"));
      return Promise.resolve(null);
    },
    transformCallback: () => 0,
  };
  // `"__TAURI_INTERNALS__" in window` reste faux (Piper, config… coupés) ; `invoke` le lit quand même.
  g.window = new Proxy(base, {
    has: (o, k) => k in o,
    get: (o, k) => (k === "__TAURI_INTERNALS__" ? internals : o[k as string]),
  });
  g.SpeechSynthesisUtterance = SilentUtterance;
  Date.now = () => DATE_BASE + now;
  performance.now = () => PERF_BASE + now;
  return {
    restore() {
      Date.now = realDate;
      performance.now = realPerf;
      if (hadWindow) g.window = prevWindow;
      else delete g.window;
      if (hadUtterance) g.SpeechSynthesisUtterance = prevUtterance;
      else delete g.SpeechSynthesisUtterance;
      try {
        if (prevStorage) Object.defineProperty(globalThis, "localStorage", prevStorage);
        else delete g.localStorage;
      } catch {
        /* rien à rendre */
      }
    },
    setNow(t) {
      now = t;
    },
    setFrame(d) {
      frame = d;
    },
    takeIpc() {
      const out = ipc;
      ipc = [];
      return out;
    },
  };
}

function intentLabel(text: string, lang: string): string {
  const r = route(text, lang);
  return r.intent ?? (r.ambiguous ? `ambigu (${r.candidates.join(", ")})` : r.guess ? `non reconnue (? ${r.guess})` : "non reconnue");
}

/** Laisse filer les micro-tâches (file vocale asynchrone, promesses en vol). */
async function settle(n = 6): Promise<void> {
  for (let k = 0; k < n; k++) await Promise.resolve();
}

/**
 * Rejoue la séance : chaque trame dans la boucle d'annonces de l'ingénieur, chaque
 * question à son heure dans la chaîne complète de `askEngineer` (sans IA).
 * `t` : traduction (par défaut le dictionnaire de `lang`).
 */
export async function replaySession(
  frames: RecordedFrame[],
  questions: RecordedQuestion[],
  lang: string,
  t?: TFunction,
): Promise<SessionReplay> {
  const tr = t ?? (await benchT(lang));
  const app = useAppStore.getState();
  const saved = { aiCoachEnabled: app.aiCoachEnabled, localAnswers: app.localAnswers };
  useAppStore.setState({ aiCoachEnabled: false, localAnswers: true });
  const savedLog = { entries: radioLog.entries, stats: radioLog.stats, lastSessionKey: radioLog.lastSessionKey };
  radioLog.entries = [];
  // Habillage radio (bips, souffle) coupé : rien ne doit toucher un contexte audio.
  const radioFx = radioOn();
  setRadioEnabled(false);
  const env = installEnv();
  const host = new HookHost();
  const asks: AskReplay[] = [];
  const announcements: AnnounceReplay[] = [];
  const noAi = new Set([tr("coach.voiceNoAi"), tr("coach.voiceNotConfigured")]);
  let aiToast = false;
  const offToast = useDialogStore.subscribe((s, prev) => {
    for (const x of s.toasts.slice(prev.toasts.length)) if (noAi.has(x.message)) aiToast = true;
  });
  let heard: string[] = [];
  const offSpeech = onSpeechEvent((e) => {
    if (e.type === "start") heard.push(e.text);
  });
  let lastId = 0;
  const takeAnnouncements = (at: number) => {
    for (const e of radioLog.entries) {
      if (e.id <= lastId) continue;
      lastId = e.id;
      announcements.push({ t: at, key: e.key, text: e.text });
    }
  };
  try {
    const qs = [...questions].sort((a, b) => a.t - b.t);
    let i = 0;
    let last: LiveData | null = null;
    const flushTo = async (until: number) => {
      while (i < frames.length && frames[i].t <= until) {
        const f = frames[i];
        env.setNow(f.t);
        env.setFrame(f.d);
        // La boucle réelle, comme `RaceEngineerHost` (annonces actives, pas « tais-toi »).
        host.render(() => useVoiceCallouts(f.d, true, lang, tr as never, false));
        await settle();
        takeAnnouncements(f.t);
        last = f.d;
        i++;
      }
    };
    for (const q of qs) {
      await flushTo(q.t);
      env.setNow(q.t);
      env.setFrame(last);
      env.takeIpc();
      aiToast = false;
      heard = [];
      const res = await askEngineer(q.q.text, { lang, t: tr, confidence: q.q.confidence });
      // Réponses différées (garde du freinage, promesses en vol) : on laisse filer.
      for (let k = 0; k < 4; k++) await new Promise((r) => setTimeout(r, 0));
      takeAnnouncements(q.t);
      asks.push({
        t: q.t,
        question: q.q.text,
        intent: intentLabel(q.q.text, lang),
        via: res.via,
        text: res.text,
        heard,
        ai: aiToast,
        recordedVia: q.q.via,
        ipc: env.takeIpc(),
      });
    }
    await flushTo(Infinity);
  } finally {
    host.dispose();
    cancelSpeech();
    offSpeech();
    offToast();
    env.restore();
    setRadioEnabled(radioFx);
    useAppStore.setState(saved);
    radioLog.entries = savedLog.entries;
    radioLog.stats = savedLog.stats;
    radioLog.lastSessionKey = savedLog.lastSessionKey;
  }
  return { asks, announcements };
}

/** Questions seules (voir `replaySession`). */
export async function replayAsks(
  frames: RecordedFrame[],
  questions: RecordedQuestion[],
  lang: string,
  t?: TFunction,
): Promise<AskReplay[]> {
  return (await replaySession(frames, questions, lang, t)).asks;
}

/** Une ligne lisible : `« question » → intention · canal : réponse`. */
export function askLine(a: AskReplay): string {
  const said = a.text ? `« ${a.text} »` : a.heard.length ? `« ${a.heard[0]} » (redit)` : "(rien)";
  const ai = a.ai ? " → IA si branchée" : "";
  const was = a.recordedVia && a.recordedVia !== a.via ? ` (alors : ${a.recordedVia})` : "";
  const ipc = a.ipc.length ? ` [natif : ${a.ipc.join(", ")}]` : "";
  return `« ${a.question} » → ${a.intent} · ${a.via}${ai} : ${said}${was}${ipc}`;
}

/** Une annonce : `« texte » (clé)`. */
export function announceLine(a: AnnounceReplay): string {
  return `« ${a.text} » (${a.key})`;
}
