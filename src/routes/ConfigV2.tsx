/**
 * Page de configuration — PROPOSITION V2 (aperçu complet).
 *
 * MÊME contenu et MÊMES réglages que `Config.tsx` (route `/config`), mais
 * réorganisés en navigation latérale par catégories au lieu de 7 cartes
 * accordéon empilées. Branchée sur le vrai store — 100 % fonctionnelle.
 *
 * NE remplace PAS `Config.tsx` (route `/config` inchangée). Logique dupliquée
 * volontairement pour ne rien casser avant la publication de la V1.0 ; le jour
 * où la V2 est adoptée, on supprime l'ancienne page et la duplication disparaît.
 */

import { getMessageText } from "@/lib/voiceMessages";
import { PROMPT_VAR_NAMES } from "@/lib/ai/prompts/briefs";
import { spokenDriverName, writtenDriverName } from "@/lib/driverName";
import { AiAnswer } from "@/components/AiAnswer";
import { VOICE_NAMES } from "@/lib/voiceNames";
import { useId, useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore, Fragment, createContext, useContext } from "react";
import { useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { dictLang, langLabel } from "@/i18n/dicts";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { parsePresence, type CoachPresence } from "@/lib/coach/presence";
import { Switch } from "@/components/ui/switch";
/** Entre deux réglages encadrés : un espacement plutôt qu'un trait. */
const Separator = (_: { className?: string }) => <div className="cfg-sep h-2" aria-hidden />;
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MENU_MODULE_KEYS, menuModulesInOrder } from "@/lib/mainMenu";
import { ReplayBenchPanel } from "@/components/ReplayBenchPanel";
import { RegieSettings } from "@/components/RegieSettings";
import { ToolsSettings } from "@/components/ToolsSettings";
import { GuideCard, splitHelp } from "@/components/ui/guide-card";
import { TrackModsSettings } from "@/components/TrackModsSettings";
import { TierSourceSelect } from "@/components/ClassementOptions";
import { LabSettings } from "@/components/LabSettings";
import { FineCornersSetting, WeeklyGoalsSetting, RecordAnnounceSetting, ReviewMarksSetting, SessionDetailSettings } from "@/components/AnalysisExtrasSettings";
import { AchievementsSetting, RadioSplitSetting, StreamEventsSetting, TelemetryAnalysisRows } from "@/components/LabSettings";
import {
  FolderOpen,
  RefreshCw,
  Square,
  Trash2,
  Search,
  Save,
  Sun,
  Loader2,
  Eraser,
  AlertTriangle,
  User,
  HardDrive,
  Settings2,
  Lock,
  Wrench,
  Heart,
  ClipboardList,
  Info,
  FileText,
  Database,
  Zap,
  Sparkles,
  Check,
  ChevronDown,
  ChevronRight,
  BarChart2,
  Volume2,
  Radio,
  Globe,
  Brain,
  Cpu,
  Monitor,
  LayoutGrid,
  ExternalLink,
  HelpCircle,
  Target,
  Fuel,
  ShieldAlert,
  Disc,
  Upload,
  Users,
  Tablet,
  Trophy,
  Ear,
  Flag,
  CloudSun,
  Gauge,
  Repeat,
  Timer,
  ArrowLeftRight,
  Mic,
  AudioLines,
  MessageCircleQuestion,
  MapPin,
  PenLine,
  BatteryCharging,
  Film,
  Pencil,
} from "lucide-react";
import { useAppStore } from "@/stores/app";
import { VoiceDownloads } from "@/components/VoiceDownloads";
import { SpeechModels } from "@/components/onboarding/SpeechModels";
import { usePiperPick } from "@/lib/usePiperPick";
import { RADIO_STYLES, toRadioStyle } from "@/lib/radioFx";
import { ThemePicker } from "@/components/ThemePicker";
import { system, config as configApi, indexer, queries } from "@/lib/api";
import { isTauri } from "@/lib/api";
import { toast, toastSuccess, toastError } from "@/stores/dialogs";
import { importGhost, coachComboInfo } from "@/lib/coach";
import {
  startCorpusRecording,
  stopCorpusRecording,
  recordedFrames,
  isRecording,
} from "@/lib/coach/recorder";
import { invoke } from "@tauri-apps/api/core";
import { cn, formatTime } from "@/lib/utils";
import { checkForUpdate } from "@/lib/updater";
import { cloudVoiceSnapshot, subscribeCloudVoice } from "@/lib/cloudVoice";
import {
  listVoicesForLang,
  isNaturalVoice,
  previewVoice,
  announceAnswer,
  speechSupported,
} from "@/lib/voice";
import { MAX_VOICE_VOLUME, pttBeep } from "@/lib/radioFx";
import { VoiceMessagesModal } from "@/components/VoiceMessagesModal";
import { VoiceIntroModal } from "@/components/VoiceIntroModal";
import { SpotterCommandsModal } from "@/components/SpotterCommandsModal";
import { MutedCornersRow } from "@/components/config/MutedCornersRow";
import { INTENTS } from "@/lib/spotterCommands";
import { HelpTip, Tip, Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import {
  DiagnosticsRows,
  RadioPresetAndExtras,
  RadioSoundRows,
  WheelActionsRows,
} from "@/components/config/RadioExtrasSettings";
import { getProvider, isForeignModel } from "@/lib/ai/providers";
import { useModelList } from "@/lib/ai/useModelList";
import { testConnection, chat, friendlyError } from "@/lib/ai/coach";
import { markProviderTested } from "@/lib/ai/providerTested";
import { systemPrompt } from "@/lib/ai/prompts/system";
import { findOllamaModel } from "@/lib/ai/providers/ollama";
import { AiModelPicker } from "@/components/AiModelPicker";
import { AiProvidersPanel } from "@/components/AiProvidersPanel";
import { ProviderTabs } from "@/components/ProviderIcon";
import { FREE_LIST_URL } from "@/lib/ai/providers/free";
import { CloudVoiceSettings } from "@/components/CloudVoiceSettings";
import { confirmCoachCost } from "@/lib/useCostNotice";
import { CoachGuide, EngineerGuide, showGuideOnEnable } from "@/components/CloudVoiceGuide";
import { EngineerRaceTest } from "@/components/EngineerRaceTest";
import { PronunciationSettings } from "@/components/PronunciationSettings";
import { VoiceTestButton } from "@/components/config/VoiceTestButton";
import { VoiceChooser } from "@/components/VoiceChooser";
import { ConfigHome } from "@/components/config/ConfigHome";
import { ConfigSearch } from "@/components/config/ConfigSearch";
import { CAT_IDS, CATS_WITH_MORE, readMoreOpen, resolveCat, writeMoreOpen, type CatId } from "@/lib/configNav";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { useVoiceChoice } from "@/lib/useVoiceChoice";
import {
  DriverNameRow,
  FirstNameField,
  MicDeviceRow,
  ShortcutCapture,
  ToggleRow,
  WakeWordInput,
  WheelButtonRow,
} from "@/components/config/VoiceSetupRows";
import { VoiceCoachConfig } from "@/components/VoiceCoachConfig";
import { CommunitySettings } from "@/components/CommunitySettings";
import { TITLE_PANEL } from "@/lib/titles";

/** Clé effective d'un fournisseur : propre au custom, sinon créneau global. */
function aiEffectiveKey(id: string): string {
  return useAppStore.getState().aiProviderKeys[id] ?? "";
}

const LANGUAGES = [
  { code: "fr", flag: "/flags/fr.png" },
  { code: "en", flag: "/flags/gb.png" },
  { code: "es", flag: "/flags/es.png" },
  { code: "de", flag: "/flags/de.png" },
  { code: "it", flag: "/flags/it.png" },
  { code: "pt", flag: "/flags/br.png" },
  { code: "pt-PT", flag: "/flags/pt.png" },
];

/** Crédits — sources de données / inspirations utilisées par l'app. */
const CREDIT_SOURCES: { name: string; roleKey: string; url?: string }[] = [
  {
    name: "ApexPoints",
    roleKey: "creditBraking",
    url: "https://apex-brake-flow.base44.app/",
  },
  {
    name: "Unleashed Drivers",
    roleKey: "creditVideos",
    url: "https://www.youtube.com/playlist?list=PLk_3Ekb3fRQgMjnknAxq5ZGiT3sUOyFA7",
  },
  {
    name: "HYMO Academy",
    roleKey: "creditVideos",
    url: "https://www.youtube.com/@HYMOAcademy",
  },
  {
    name: "GO Setups",
    roleKey: "creditVideos",
    url: "https://www.youtube.com/@gosetups",
  },
  {
    name: "OhneSpeed",
    roleKey: "creditPace",
    url: "https://docs.google.com/spreadsheets/d/e/2PACX-1vTN03UvJDm99byA6vQPZHKOCYVvfxLu1zkJAzdaKyROykzEKY2-Xl1rl1q5znZEf36m88dxMKsY2eaO/pubhtml?gid=1766901750&single=true",
  },
  {
    name: "awesome-free-llm-apis (mnfst)",
    roleKey: "creditFreeAi",
    url: FREE_LIST_URL,
  },
  // Voix de départ de l'entraînement de Derek et Nina (D-58 §7) : crédit dû.
  {
    name: "SIWIS French Speech Synthesis Database",
    roleKey: "creditVoiceSiwis",
    url: "https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/siwis",
  },
  {
    name: "Ryan (Piper)",
    roleKey: "creditVoiceRyan",
    url: "https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ryan",
  },
];

const TIMEZONES: string[] = (() => {
  try {
    return Intl.supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
})();

/** Les 9 menus et la vue d'ensemble (refonte du 2026-12-03, `configNav.ts`). */
const SIDEBAR: Record<CatId, { icon: typeof User; labelKey: string; beta?: boolean; dividerBefore?: boolean }> = {
  home: { icon: LayoutGrid, labelKey: "config.navHome" },
  me: { icon: User, labelKey: "config.navMe" },
  display: { icon: Settings2, labelKey: "config.navDisplay" },
  radio: { icon: Volume2, labelKey: "config.navRadio", dividerBefore: true },
  coach: { icon: Brain, labelKey: "config.navCoach", beta: true },
  setups: { icon: ClipboardList, labelKey: "nav.setups" },
  regie: { icon: Tablet, labelKey: "config.regieNav" },
  share: { icon: Users, labelKey: "config.navShare", dividerBefore: true },
  advanced: { icon: Wrench, labelKey: "config.navAdvanced" },
  credits: { icon: Heart, labelKey: "config.navCredits" },
};

/** Étapes de la page Ingénieur radio, dans l'ordre, et la section de chacune. */
type RadioStep = "voice" | "backup" | "sound" | "announces" | "tips" | "talk";
const RADIO_STEPS: RadioStep[] = ["voice", "backup", "sound", "talk", "announces", "tips"];
const STEP_ANCHOR: Record<RadioStep, string> = {
  voice: "cfg-voice",
  backup: "cfg-backup",
  sound: "cfg-sound",
  announces: "cfg-announces",
  tips: "cfg-tips",
  talk: "cfg-talk",
};

/** En-tête d'étape numérotée : un clic l'ouvre, un second la referme (chevron vers le haut). */
function StepHeader({ id, n, title, desc, value, open, onOpen }: {
  id: string;
  n: number;
  title: string;
  desc: string;
  /** Choix actuel, montré quand l'étape est fermée. */
  value?: string;
  open: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      onClick={onOpen}
      aria-expanded={open}
      className={cn(
        "mt-3 flex w-full scroll-mt-20 items-center gap-3 rounded-md border p-3 text-left transition-colors",
        // Étape ouverte : en-tête teinté (fond) pour la repérer dans le pointillé.
        open ? "border-primary/25 bg-primary/10" : "border-border hover:bg-muted/60",
      )}
    >
      <span
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
          open ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        )}
      >
        {n}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{desc}</span>
      </span>
      {!open && value && <span className="shrink-0 text-xs font-medium text-primary">{value}</span>}
      <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
    </button>
  );
}

/** Éléments comparés pour montrer ce que « Plus de réglages » ajoute (les blocs ajoutés
 *  sont montés d'un coup : on garde le plus haut de chaque bloc). */
const MORE_SEL = "#config-content *";

/** Vrai tant que « Plus de réglages » est replié sur la page : les réglages fins
 *  (`ExpertOnly`) sont masqués. */
const SimpleCtx = createContext(false);

/** Réglage fin : visible seulement avec « Plus de réglages » ouvert. */
/** Ligne d'un bloc `TALK_GROUP` : libellé (+ « ? ») à gauche, une ligne d'info facultative
 *  dessous (toujours visible, contrairement à `cfg-desc`), le réglage à droite. */
function GroupRow({ label, tip, sub, children }: { label: string; tip?: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-medium leading-tight">{tip ? <HelpTip content={tip}>{label}</HelpTip> : label}</div>
        {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

/** « Lui parler » : un bloc encadré dont les lignes sont séparées par un trait. */
const TALK_GROUP = "cfg-row divide-y divide-border rounded-md border border-border px-3 [&>*]:py-2.5";

function ExpertOnly({ children }: { children: React.ReactNode }) {
  return useContext(SimpleCtx) ? null : <>{children}</>;
}

/** Titre de section d'une page (une page = une colonne, sans onglets ni dépliants). */
function PageSection({ id, title, desc }: { id?: string; title: string; desc?: string }) {
  return (
    <div id={id} className="scroll-mt-20 pt-4 first:pt-0">
      <h3 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">{title}</h3>
      {desc && <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>}
    </div>
  );
}

export function ConfigV2() {
  const { t, i18n } = useTranslation();

  // Catégorie ouvrable par lien direct (`/config?cat=community`), y compris quand la page
  // est déjà affichée (visite guidée, aide). `location.key` change à chaque navigation, même
  // vers la même adresse ; un clic dans la barre latérale ne navigue pas et reste maître.
  const location = useLocation();
  const [cat, setCat] = useState<CatId>(() => resolveCat(location.search)?.cat ?? "home");
  /** Section où descendre (ancien lien, recherche) ou titre de réglage à montrer. */
  const [target, setTarget] = useState<{ anchor?: string; label?: string } | null>(() => {
    const w = resolveCat(location.search);
    return w?.anchor || w?.label ? { anchor: w.anchor, label: w.label } : null;
  });
  useEffect(() => {
    const wanted = resolveCat(location.search);
    if (wanted) {
      setCat(wanted.cat);
      setTarget(wanted.anchor || wanted.label ? { anchor: wanted.anchor, label: wanted.label } : null);
    }
  }, [location.key, location.search]);

  // « Plus de réglages » par page (remplace l'ancien interrupteur global « Mode expert »).
  const legacyExpert = useAppStore((s) => s.expertMode);
  const [moreOpen, setMoreOpen] = useState(() => readMoreOpen(legacyExpert));
  // Listes repliées par défaut (une ligne de résumé, « Modifier » pour déplier) : `FoldList`.
  const [foldOpen, setFoldOpen] = useState<Record<string, boolean>>({});
  // Aide « Comment ça marche ? » de la page de réglages courante.
  const [helpCat, setHelpCat] = useState<CatId | null>(null);
  const toggleFold = (id: string) => setFoldOpen((o) => ({ ...o, [id]: !o[id] }));
  // Ingénieur radio pas à pas : une étape ouverte à la fois (voix → infos → conseils → lui parler).
  // `null` : toutes les étapes repliées (un clic sur l'étape ouverte la referme).
  const [radioStep, setRadioStep] = useState<RadioStep | null>("voice");
  const goStep = (s: RadioStep) => {
    // Clic du pilote : l'ancien réglage visé (recherche, lien) ne doit plus recentrer la page,
    // le titre de l'étape reste en haut.
    setTarget(null);
    setRadioStep(s);
    const head = () => document.getElementById(STEP_ANCHOR[s]);
    const startTop = () => head()?.getBoundingClientRect().top ?? 0;
    window.setTimeout(() => head()?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    // L'étape refermée au-dessus ou un contenu chargé après coup a pu décaler la page pendant
    // le défilement : on recale le titre en haut, sous l'en-tête collant de l'app (≈ 56 px), s'il a bougé.
    window.setTimeout(() => {
      const top = startTop();
      if (head() && (top < 56 || top > 120)) head()?.scrollIntoView({ behavior: "auto", block: "start" });
    }, 700);
  };
  // Recherche d'un réglage d'Ingénieur radio : étapes déjà ouvertes sans le trouver.
  const stepsTried = useRef<Set<RadioStep>>(new Set());
  // Éléments visibles avant « Plus de réglages » : ceux qui apparaissent ensuite sont
  // surlignés un instant et la page descend au premier (ils sont répartis dans toute la page).
  const beforeMore = useRef<Set<Element> | null>(null);
  const toggleMore = (c: CatId, v: boolean) => {
    beforeMore.current = v ? new Set(document.querySelectorAll(MORE_SEL)) : null;
    const next = { ...moreOpen, [c]: v };
    setMoreOpen(next);
    writeMoreOpen(next);
  };
  const simple = CATS_WITH_MORE.includes(cat) && !moreOpen[cat];
  const openCat = (c: CatId, opts?: { anchor?: string; label?: string; expert?: boolean }) => {
    // Réglage fin trouvé par la recherche : la page l'affiche, sans changer le choix retenu.
    if (opts?.expert && CATS_WITH_MORE.includes(c) && !moreOpen[c]) setMoreOpen({ ...moreOpen, [c]: true });
    setCat(c);
    setTarget(opts?.anchor || opts?.label ? { anchor: opts.anchor, label: opts.label } : null);
  };
  useEffect(() => {
    const before = beforeMore.current;
    if (!before) return;
    beforeMore.current = null;
    const added = Array.from(document.querySelectorAll<HTMLElement>(MORE_SEL)).filter(
      (n) => !before.has(n) && n.offsetParent !== null && n.offsetHeight > 0,
    );
    const addedSet = new Set(added);
    const top = added.filter((n) => !n.parentElement || !addedSet.has(n.parentElement));
    if (!top.length) return;
    top.forEach((n) => n.classList.add("cfg-new"));
    top[0].scrollIntoView({ behavior: "smooth", block: "center" });
    const id = window.setTimeout(() => top.forEach((n) => n.classList.remove("cfg-new")), 4000);
    return () => window.clearTimeout(id);
  }, [moreOpen]);
  // Descend à la section visée, ou au réglage trouvé par la recherche (surligné un instant).
  useEffect(() => {
    stepsTried.current = new Set();
  }, [target]);
  useEffect(() => {
    if (!target) return;
    // Section d'une étape d'Ingénieur radio : l'étape s'ouvre, puis l'effet repasse.
    const stepOfAnchor = RADIO_STEPS.find((s) => STEP_ANCHOR[s] === target.anchor);
    if (cat === "radio" && stepOfAnchor && stepOfAnchor !== radioStep) {
      setRadioStep(stepOfAnchor);
      return;
    }
    const id = window.setTimeout(() => {
      let el: HTMLElement | null = target.anchor ? document.getElementById(target.anchor) : null;
      if (!el && target.label) {
        const wanted = target.label.trim();
        const all = document.querySelectorAll<HTMLElement>("#config-content div, #config-content span, #config-content p, #config-content h3");
        el = Array.from(all).find((n) => n.childElementCount <= 2 && n.textContent?.trim() === wanted) ?? null;
      }
      // Réglage introuvable sur Ingénieur radio : il est dans une autre étape, on les essaie.
      if (!el && target.label && cat === "radio") {
        if (radioStep) stepsTried.current.add(radioStep);
        const next = RADIO_STEPS.find((s) => !stepsTried.current.has(s));
        if (next) setRadioStep(next);
        return;
      }
      if (!el) return;
      // Réglage dans une liste repliée : elle s'ouvre, puis l'effet repasse (dépendance `foldOpen`).
      const fold = el.closest<HTMLElement>("[data-fold]");
      if (fold?.hidden && fold.dataset.fold) {
        setFoldOpen((o) => ({ ...o, [fold.dataset.fold as string]: true }));
        return;
      }
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const box = (el.closest(".rounded-md") as HTMLElement | null) ?? el;
      // Surlignage doux (fond teinté + halo arrondi qui s'efface), voir `.cfg-target` dans index.css.
      box.classList.remove("cfg-target");
      void box.offsetWidth;
      box.classList.add("cfg-target");
      window.setTimeout(() => box.classList.remove("cfg-target"), 2000);
      // Atteint : oublié, pour qu'ouvrir une étape ou une liste ensuite ne ramène pas ici.
      setTarget(null);
    }, 80);
    return () => window.clearTimeout(id);
  }, [target, cat, moreOpen, foldOpen, radioStep]);

  const playerName = useAppStore((s) => s.playerName);
  const lmuPath = useAppStore((s) => s.lmuPath);
  const resultsDir = useAppStore((s) => s.resultsDir);
  const telemetryDir = useAppStore((s) => s.telemetryDir);
  const timezone = useAppStore((s) => s.timezone);
  const autoIndex = useAppStore((s) => s.autoIndex);
  const restPollOffTrack = useAppStore((s) => s.restPollOffTrack);
  const systemTray = useAppStore((s) => s.systemTray);
  const autoUpdate = useAppStore((s) => s.autoUpdate);
  const launchIntro = useAppStore((s) => s.launchIntro);
  const liveSuggest = useAppStore((s) => s.liveSuggest);
  const whatsNew = useAppStore((s) => s.whatsNew);
  const showOhneSpeed = useAppStore((s) => s.showOhneSpeed);
  const mapIncidents = useAppStore((s) => s.mapIncidents);
  const mapNorthUp = useAppStore((s) => s.mapNorthUp);
  const gameWrites = useAppStore((s) => s.gameWrites);
  const pitAutoEnergy = useAppStore((s) => s.pitAutoEnergy);
  const overlayTargetTier = useAppStore((s) => s.overlayTargetTier);
  const menuModules = useAppStore((s) => s.menuModules);
  const overlayToggleKey = useAppStore((s) => s.overlayToggleKey);
  const voiceAnnouncements = useAppStore((s) => s.voiceAnnouncements);
  const coachDrill = useAppStore((s) => s.coachDrill);
  const coachStint = useAppStore((s) => s.coachStint);
  const coachRisk = useAppStore((s) => s.coachRisk);
  const [ghostBusy, setGhostBusy] = useState(false);
  // Enregistrement de corpus (§14.1) : `recBusy` reflète l'état du module,
  // qui survit au démontage de la page — on peut lancer la capture puis aller
  // rouler, l'enregistrement continue.
  const [recBusy, setRecBusy] = useState(isRecording);
  const [recFrames, setRecFrames] = useState(0);
  // Compteur de trames pendant la capture. Le module accumule hors de React ;
  // une sonde à 1 Hz suffit largement pour un retour visuel.
  useEffect(() => {
    if (!recBusy) return;
    const id = setInterval(() => setRecFrames(recordedFrames()), 1000);
    return () => clearInterval(id);
  }, [recBusy]);
  const voiceUriByLang = useAppStore((s) => s.voiceUriByLang);
  const voiceLangCode = (i18n.language || "fr").slice(0, 2).toLowerCase();
  const voiceUri = voiceUriByLang[voiceLangCode] ?? "";
  const voiceRate = useAppStore((s) => s.voiceRate);
  const voiceVolume = useAppStore((s) => s.voiceVolume);
  const voiceRadio = useAppStore((s) => s.voiceRadio);
  const voiceEngine = useAppStore((s) => s.voiceEngine);
  const spotterEnabled = useAppStore((s) => s.spotterEnabled);
  const spotterKeyStatus = useAppStore((s) => s.spotterKeyStatus);
  const spotterKeyMute = useAppStore((s) => s.spotterKeyMute);
  const spotterKeyRepeat = useAppStore((s) => s.spotterKeyRepeat);
  const spotterPttMode = useAppStore((s) => s.spotterPttMode);
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const aiProvider = useAppStore((s) => s.aiProvider);
  const aiProviderList = useAppStore((s) => s.aiProviderList);
  const aiCustomProviders = useAppStore((s) => s.aiCustomProviders);
  // Aucun fournisseur ajouté : on n'affiche ni fournisseur actif ni modèle
  // (l'ancienne valeur par défaut « Google » laissait croire que c'était prêt).
  const noAiProvider = aiProviderList.length === 0 && aiCustomProviders.length === 0;
  const aiActiveKey = useAppStore((s) => s.aiProviderKeys[s.aiProvider] ?? "");
  const aiModel = useAppStore((s) => s.aiModel);
  // IA de course distincte : le bloc principal dit alors qu'il sert à l'analyse.
  const aiVoiceSeparate = useAppStore((s) => s.aiVoiceProvider !== "" || s.aiVoiceModel !== "");
  const aiSystemPromptByLang = useAppStore((s) => s.aiSystemPromptByLang);
  const spotterKeyCoach = useAppStore((s) => s.spotterKeyCoach);
  const radioMode = useAppStore((s) => s.radioMode);
  const localAnswers = useAppStore((s) => s.localAnswers);
  const aiVoiceRadioPrompt = useAppStore((s) => s.aiVoiceRadioPrompt);
  const aiVoiceGuard = useAppStore((s) => s.aiVoiceGuard);
  const sttConfirmUnsure = useAppStore((s) => s.sttConfirmUnsure);
  const debriefRadio = useAppStore((s) => s.debriefRadio);
  const trackRecallRadio = useAppStore((s) => s.trackRecallRadio);
  const paceOutlookRadio = useAppStore((s) => s.paceOutlookRadio);
  const announceEverywhere = useAppStore((s) => s.announceEverywhere);
  const classPositions = useAppStore((s) => s.classPositions);
  const radioQuietZones = useAppStore((s) => s.radioQuietZones);
  const radioPhases = useAppStore((s) => s.radioPhases);
  const radioBudgets = useAppStore((s) => s.radioBudgets);
  const radioAskPrefs = useAppStore((s) => s.radioAskPrefs);
  const radioReplay = useAppStore((s) => s.radioReplay);
  const voiceLapPrecision = useAppStore((s) => s.voiceLapPrecision);
  const proximitySpotter = useAppStore((s) => s.proximitySpotter);
  const coachSilenceNote = useAppStore((s) => s.coachSilenceNote);
  const coachConditionsNote = useAppStore((s) => s.coachConditionsNote);
  const coachStrictLimits = useAppStore((s) => s.coachStrictLimits);
  const coachPresence = useAppStore((s) => s.coachPresence);
  const radioPreset = useAppStore((s) => s.radioPreset);
  // Débit des annonces : « Complet » coupe les trois freins (phases, bavardage, questions),
  // « Ingénieur » les rallume ; rallumer un frein en « Complet » repasse en « Ingénieur ».
  const pickRadioMode = (m: "engineer" | "full") => {
    const st = useAppStore.getState();
    void st.setRadioMode(m);
    const on = m === "engineer";
    void st.setRadioPhases(on);
    void st.setRadioBudgets(on);
    void st.setRadioAskPrefs(on);
  };
  const setEngineerLimit = (setter: "setRadioPhases" | "setRadioBudgets" | "setRadioAskPrefs", v: boolean) => {
    const st = useAppStore.getState();
    void st[setter](v);
    if (v && st.radioMode === "full") void st.setRadioMode("engineer");
  };
  const micReady = useAppStore((s) => s.micReady);
  const wakeWordEnabled = useAppStore((s) => s.wakeWordEnabled);
  const radioStyleSetting = useAppStore((s) => s.radioStyle);
  const pttBeeps = useAppStore((s) => s.pttBeeps);
  const indexing = useAppStore((s) => s.indexing);
  const indexReport = useAppStore((s) => s.indexReport);

  const [draftPlayer, setDraftPlayer] = useState(playerName);
  const [draftLmu, setDraftLmu] = useState(lmuPath);
  const [draftResults, setDraftResults] = useState(resultsDir);
  const [draftTelemetry, setDraftTelemetry] = useState(telemetryDir);
  useEffect(() => setDraftPlayer(playerName), [playerName]);
  useEffect(() => setDraftLmu(lmuPath), [lmuPath]);
  useEffect(() => setDraftResults(resultsDir), [resultsDir]);
  useEffect(() => setDraftTelemetry(telemetryDir), [telemetryDir]);

  const [detected, setDetected] = useState({
    player: playerName,
    lmu: lmuPath,
    results: resultsDir,
    telemetry: telemetryDir,
  });
  useEffect(() => {
    setDetected({
      player: playerName,
      lmu: lmuPath,
      results: resultsDir,
      telemetry: telemetryDir,
    });
  }, [playerName, lmuPath, resultsDir, telemetryDir]);

  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [maintMsg, setMaintMsg] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState("—");
  const [updateStatus, setUpdateStatus] = useState<
    "idle" | "checking" | "uptodate" | "available" | "error"
  >("idle");
  const [emptyGlobal, setEmptyGlobal] = useState<number | null>(null);
  const [emptyPlayer, setEmptyPlayer] = useState<number | null>(null);

  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [engineerGuideOpen, setEngineerGuideOpen] = useState(false);
  // Modale d'intro aux annonces vocales (explication + téléchargement de la
  // voix de la langue) — ouverte à l'activation du toggle si la voix manque.
  const [voiceIntroOpen, setVoiceIntroOpen] = useState(false);
  const [spotterCmdModalOpen, setSpotterCmdModalOpen] = useState(false);
  const [aiHelpOpen, setAiHelpOpen] = useState(false);
  /** Sous-onglet d'« Audio / Voix » (remplace le dépliant « Réglages des annonces »). */
  const { choice: voiceChoice } = useVoiceChoice();
  // Ingénieur radio : la voix, les infos de course, les conseils par virage et lui
  // parler, l'un sous l'autre (la page Coach ne garde que le Coach IA).
  const tabVoice = cat === "radio" && radioStep === "voice";
  const tabAnnounces = cat === "radio" && radioStep === "announces";
  const tabRadio = cat === "radio" && radioStep === "talk";
  const tabCoach = cat === "radio" && radioStep === "tips";
  const tabSound = cat === "radio" && radioStep === "sound";
  // Voix de secours : une étape à elle seule derrière la voix naturelle ou en ligne ;
  // avec la voix de l'ordinateur, c'est la voix choisie (réglée à l'étape 1).
  const hasBackup = voiceChoice !== "pc";
  const tabBackup = cat === "radio" && radioStep === "backup" && hasBackup;
  const visibleSteps = RADIO_STEPS.filter((s) => s !== "backup" || hasBackup);
  // Cadre de l'étape ouverte (de son en-tête à l'en-tête suivant), mesuré après rendu :
  // le contenu d'une étape est fait de blocs voisins, sans conteneur commun.
  const radioBoxRef = useRef<HTMLDivElement>(null);
  const [stepBox, setStepBox] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const box = radioBoxRef.current;
    if (!box) return setStepBox(null);
    const measure = () => {
      const head = radioStep ? document.getElementById(STEP_ANCHOR[radioStep]) : null;
      if (!head) return setStepBox(null);
      const heads = RADIO_STEPS.map((s) => document.getElementById(STEP_ANCHOR[s])).filter(
        (e): e is HTMLElement => !!e,
      );
      const next = heads[heads.indexOf(head) + 1];
      const b = box.getBoundingClientRect();
      // Le trait suit le bord des blocs : du haut de l'en-tête au bas du dernier bloc de
      // l'étape (plus bas élément qui finit avant l'en-tête suivant), sans marge autour.
      const headTop = head.getBoundingClientRect().top;
      const limit = next ? next.getBoundingClientRect().top : Infinity;
      let last = head.getBoundingClientRect().bottom;
      for (const el of Array.from(box.querySelectorAll("*"))) {
        if (el === head || head.contains(el) || el.closest("[aria-hidden]")) continue;
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top >= headTop && r.bottom <= limit && r.bottom > last) last = r.bottom;
      }
      // 6 px d'air entre le pointillé et les blocs (haut, bas et côtés : -inset-x-1.5).
      const top = headTop - b.top - 6;
      const bottom = last - b.top + 6;
      setStepBox((o) => (o && o.top === top && o.height === bottom - top ? o : { top, height: bottom - top }));
    };
    measure();
    // Le cadre suit tout changement de hauteur dans la page (liste dépliée, choix
    // Auto / Personnalisé…) : la boîte et chacun de ses blocs sont observés.
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    for (const c of Array.from(box.children)) ro.observe(c);
    const mo = new MutationObserver(() => requestAnimationFrame(measure));
    mo.observe(box, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [radioStep, cat, voiceAnnouncements, voiceChoice]);
  const stepHead = (s: RadioStep, title: string, desc: string, value?: string) => (
    <StepHeader
      id={STEP_ANCHOR[s]}
      n={visibleSteps.indexOf(s) + 1}
      title={title}
      desc={desc}
      value={value}
      open={radioStep === s}
      onOpen={() => (radioStep === s ? setRadioStep(null) : goStep(s))}
    />
  );

  const { models: aiModels, refresh: refreshAiModels } = useModelList(aiProvider, aiActiveKey);
  const aiProviderDef = getProvider(aiProvider);
  /** Clé exigée pour appeler (grise le bouton Tester si absente). */
  const aiNeedsKey = aiProviderDef?.needsKey ?? true;
  const aiModelReady = aiProvider === "ollama"
    ? !!aiModels && !!findOllamaModel(aiModels, aiModel)
    : !!aiModel;

  useEffect(() => {
    if (!aiModels || !aiProviderDef) return;
    const state = useAppStore.getState();
    if (state.aiProvider !== aiProviderDef.id) return;
    const current = state.aiModel;
    if (aiProviderDef.id === "ollama") {
      // Une liste reçue du serveur permet de retirer un ancien choix invalide.
      // On laisse le pilote choisir : le premier modèle peut servir aux embeddings.
      if (current && !findOllamaModel(aiModels, current)) void state.setAIModel("");
      return;
    }
    // Les catalogues des autres fournisseurs peuvent être incomplets : garder
    // les saisies libres, sauf les identifiants connus d'un autre fournisseur.
    if (current && (aiModels.some((m) => m.id === current) || !isForeignModel(current, aiProviderDef.id))) return;
    const seed = aiModels.find((m) => !aiProviderDef.isRetiredModel?.(m.id)) ?? aiModels[0];
    const next = seed?.id ?? "";
    if (next !== current) void state.setAIModel(next);
  }, [aiModels, aiProviderDef]);

  // Coach vocal héritant du fournisseur d'analyse : reset du modèle vocal
  // périmé au changement de fournisseur (fournisseur vocal distinct = intact).
  const prevProviderRef = useRef(aiProvider);
  useEffect(() => {
    if (prevProviderRef.current !== aiProvider) {
      prevProviderRef.current = aiProvider;
      const st = useAppStore.getState();
      if (st.aiVoiceProvider === "" && st.aiVoiceModel)
        void st.setAIVoiceModel("");
    }
  }, [aiProvider]);

  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{
    ok: boolean;
    error?: string;
  } | null>(null);

  const aiPromptCur = aiSystemPromptByLang[voiceLangCode] ?? "";
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptDraft, setPromptDraft] = useState(aiPromptCur);
  useEffect(() => setPromptDraft(aiPromptCur), [aiPromptCur]);
  useEffect(() => {
    setAiTestResult(null);
  }, [aiProvider, aiModel, aiActiveKey]);

  const handleTestAi = async () => {
    const provider = getProvider(aiProvider);
    if (!provider) return;
    setAiTesting(true);
    setAiTestResult(null);
    try {
      const res = await testConnection(provider, aiModel, aiEffectiveKey(aiProvider), t);
      setAiTestResult(res);
      // Voyant vert de la carte du fournisseur : testé ET disponible.
      markProviderTested(aiProvider, useAppStore.getState().aiProviderKeys[aiProvider] ?? "", res.ok);
    } finally {
      setAiTesting(false);
    }
  };

  // « Tester l'IA » : au-delà du ping de connexion, un vrai tour de chauffe —
  // le modèle reçoit les stats RÉELLES du pilote (dernière course, voiture
  // fétiche, circuit favori) et doit en faire un mot d'ingénieur radio. Prouve
  // toute la chaîne (clé, modèle, contexte, langue) avec un résultat parlant.
  const [aiFunTesting, setAiFunTesting] = useState(false);
  const [aiFunResult, setAiFunResult] = useState<{ text?: string; error?: string } | null>(
    null,
  );
  useEffect(() => {
    setAiFunResult(null);
  }, [aiProvider, aiModel, aiActiveKey]);

  // « Tester l'IA » fait parler la voix IA en ligne : sans elle, le bouton est grisé.
  useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);

  const handleTestAiFun = async () => {
    const provider = getProvider(aiProvider);
    if (!provider) return;
    setAiFunTesting(true);
    setAiFunResult(null);
    try {
      const st = useAppStore.getState();
      const stats =
        st.dashboardStats ?? (await queries.getDashboardStats().catch(() => null));
      const page = await queries
        .getSessionsList({ session_type: "Race" }, "Date", "desc", 1, 1)
        .catch(() => null);
      const last = page?.rows[0];
      const facts: string[] = [];
      // Prénom des réglages radio (sinon nom de joueur) à l'écrit ; la voix dit la
      // prononciation saisie, comme l'ingénieur en course.
      const written = writtenDriverName(st.radioDriverName, st.playerName);
      const spoken = spokenDriverName(st.radioDriverName, st.radioDriverPhonetic, st.playerName);
      if (written) facts.push(`Driver name: ${written}`);
      if (last) {
        facts.push(
          `Last race: ${last.track} (${last.car}, ${last.car_class}) — finished P${last.class_position}` +
            (last.best_lap ? `, best lap ${formatTime(last.best_lap)}` : "") +
            ` — ${new Date(last.timestamp * 1000).toLocaleDateString()}`,
        );
      }
      if (stats?.favorite_car) facts.push(`Most used car: ${stats.favorite_car}`);
      if (stats?.favorite_track) facts.push(`Favourite track: ${stats.favorite_track}`);
      if (stats) {
        facts.push(
          `Career: ${stats.total_sessions} sessions, ${Math.round(stats.total_driving_hours)} h driven, ${stats.wins} wins, ${stats.podiums} podiums`,
        );
      }
      if (facts.length === 0) {
        setAiFunResult({ error: t("config.aiTestFunNoData") });
        return;
      }
      const text = await chat(
        provider,
        aiModel,
        aiEffectiveKey(aiProvider),
        [
          {
            role: "system",
            content:
              "You are the driver's race engineer in the sim-racing app LMU Stats Viewer. Friendly radio tone, no markdown.",
          },
          {
            role: "user",
            content:
              `Driver data:\n${facts.join("\n")}\n\n` +
              `In ${i18n.language.startsWith("fr") ? "French" : i18n.language.startsWith("es") ? "Spanish" : i18n.language.startsWith("de") ? "German" : i18n.language.startsWith("it") ? "Italian" : i18n.language === "pt-PT" ? "European Portuguese (Portugal)" : i18n.language.startsWith("pt") ? "Brazilian Portuguese" : "English"}, greet the driver by name and give a short, warm 2-3 sentence radio message using these facts (last race, favourite car and track). No lists, no headings.`,
          },
        ],
        300,
        true,
      );
      const clean = text.trim().replace(/[*_`#>]/g, "");
      if (clean) {
        setAiFunResult({ text: clean });
        // Lecture par la voix du coach (même chaîne radio que les annonces en
        // course) : le test valide aussi le TTS. Réponse au pilote → voix IA en
        // ligne si elle est activée (Piper en secours), comme en course.
        announceAnswer(written && spoken !== written ? clean.split(written).join(spoken) : clean, i18n.language);
      } else {
        setAiFunResult({ error: t("coach.errNetwork") });
      }
    } catch (e) {
      setAiFunResult({ error: friendlyError(e, t, aiProviderDef, aiModel) });
    } finally {
      setAiFunTesting(false);
    }
  };

  const [voiceList, setVoiceList] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!speechSupported()) return;
    const refresh = () => setVoiceList(listVoicesForLang(i18n.language));
    refresh();
    window.speechSynthesis.addEventListener("voiceschanged", refresh);
    return () =>
      window.speechSynthesis.removeEventListener("voiceschanged", refresh);
  }, [i18n.language]);

  // Incrémenté après chaque téléchargement de modèle vocal (VoiceDownloads)
  // pour re-tester tts/stt_available et recharger la liste des voix.
  const [assetsVersion, setAssetsVersion] = useState(0);

  const [piperOk, setPiperOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isTauri()) {
      setPiperOk(false);
      return;
    }
    invoke<boolean>("tts_available", { lang: i18n.language })
      .then(setPiperOk)
      .catch(() => setPiperOk(false));
  }, [i18n.language, assetsVersion]);

  const [sttOk, setSttOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isTauri()) {
      setSttOk(false);
      return;
    }
    invoke<boolean>("stt_available", { lang: i18n.language })
      .then(setSttOk)
      .catch(() => setSttOk(false));
  }, [i18n.language, assetsVersion]);

  const cap = (str: string) => str.charAt(0).toUpperCase() + str.slice(1);
  const piperPick = usePiperPick(`${piperOk}|${assetsVersion}`);

  const refreshEmptyCounts = () => {
    indexer.countEmptySessions("global").then(setEmptyGlobal).catch(() => {});
    indexer.countEmptySessions("player").then(setEmptyPlayer).catch(() => {});
  };

  useEffect(() => {
    system.getAppVersion().then(setAppVersion).catch(() => {});
    refreshEmptyCounts();
  }, []);

  const dirty =
    draftPlayer.trim() !== playerName ||
    draftLmu.trim() !== lmuPath ||
    draftResults.trim() !== resultsDir ||
    draftTelemetry.trim() !== telemetryDir;
  const canSave = dirty && draftPlayer.trim() !== "" && draftLmu.trim() !== "";

  const normPath = (p: string) =>
    p.trim().replace(/[\\/]+/g, "/").replace(/\/+$/, "").toLowerCase();
  const playerAuto =
    draftPlayer.trim() !== "" && draftPlayer.trim() === detected.player.trim();
  const lmuAuto =
    draftLmu.trim() !== "" && normPath(draftLmu) === normPath(detected.lmu);
  const resultsAuto =
    draftResults.trim() !== "" &&
    normPath(draftResults) === normPath(detected.results);
  const telemetryAuto =
    draftTelemetry.trim() !== "" &&
    normPath(draftTelemetry) === normPath(detected.telemetry);

  const autoBadge = (show: boolean) =>
    show ? (
      <span title={t("config.autoDetected")}>
        <Check className="h-3 w-3 text-success" />
      </span>
    ) : null;

  async function handleDetect() {
    setDetecting(true);
    setDetectError(null);
    try {
      const r = await configApi.detectLmu();
      setDraftLmu(r.lmu_path);
      setDraftResults(r.results_dir);
      setDraftTelemetry(r.telemetry_dir);
      if (r.player_name) setDraftPlayer(r.player_name);
      setDetected({
        player: r.player_name || detected.player,
        lmu: r.lmu_path,
        results: r.results_dir,
        telemetry: r.telemetry_dir,
      });
    } catch (e) {
      setDetectError(String(e));
    } finally {
      setDetecting(false);
    }
  }

  async function handlePickFolder() {
    if (!isTauri()) return;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({
      directory: true,
      multiple: false,
      title: t("config.selectLmuFolder"),
    });
    if (typeof selected !== "string" || !selected) return;
    setDraftLmu(selected);
    setDetectError(null);
    try {
      const r = await configApi.inspectLmu(selected);
      setDraftResults(r.results_dir);
      setDraftTelemetry(r.telemetry_dir);
      const pickedPlayer = r.player_name && !draftPlayer.trim();
      if (pickedPlayer) setDraftPlayer(r.player_name);
      setDetected((prev) => ({
        ...prev,
        results: r.results_dir,
        telemetry: r.telemetry_dir,
        player: pickedPlayer ? r.player_name : prev.player,
      }));
    } catch (e) {
      setDetectError(String(e));
    }
  }

  async function pickDir(setter: (v: string) => void, title: string) {
    if (!isTauri()) return;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({ directory: true, multiple: false, title });
    if (typeof selected === "string" && selected) setter(selected);
  }

  async function confirmSave() {
    setShowConfirm(false);
    setSaveError(null);
    try {
      await useAppStore
        .getState()
        .runSetup(
          draftLmu.trim(),
          draftPlayer.trim(),
          draftResults.trim(),
          draftTelemetry.trim(),
        );
      setMaintMsg(t("config.saveDone"));
    } catch (e) {
      setSaveError(String(e));
    }
  }

  async function handleReindex() {
    setMaintMsg(null);
    try {
      await useAppStore.getState().reindexAll();
      setMaintMsg(t("config.reindexDone"));
    } catch (e) {
      toastError(`${t("config.maintError")} : ${e}`);
    }
  }
  async function handleSync() {
    setMaintMsg(null);
    try {
      await useAppStore.getState().syncIndex();
      setMaintMsg(t("config.syncDone"));
    } catch (e) {
      toastError(`${t("config.maintError")} : ${e}`);
    }
  }
  async function handleClearCache() {
    setMaintMsg(null);
    try {
      await useAppStore.getState().clearCache();
      setMaintMsg(t("config.cacheCleared"));
    } catch (e) {
      toastError(`${t("config.maintError")} : ${e}`);
    }
  }
  async function handlePurge(purgeType: "global" | "player") {
    setMaintMsg(null);
    try {
      const report = await useAppStore
        .getState()
        .purgeEmptySessions(purgeType);
      const parts = [t("config.purgeDone", { count: report.indexRemoved })];
      if (report.filesRemoved > 0) parts.push(t("config.purgeQuarantined"));
      if (report.skippedChanged > 0) {
        parts.push(t("config.purgeSkippedChanged", { count: report.skippedChanged }));
      }
      if (report.filesFailed > 0) {
        parts.push(t("config.purgeFilesFailed", { count: report.filesFailed }));
      }
      setMaintMsg(parts.join(" "));
      refreshEmptyCounts();
    } catch (e) {
      toastError(`${t("config.maintError")} : ${e}`);
    }
  }

  const active = SIDEBAR[cat];

  return (
    <div className="flex flex-col gap-6 w-full max-w-[1112px] mx-auto">
      <div>
        <h1 className="font-garage text-3xl font-semibold uppercase tracking-wide contrast:text-[32px]">{t("config.title")}</h1>
        <p className="mt-0.5 text-xs text-muted-foreground contrast:text-sm">{t("config.subtitle")}</p>
      </div>

      {helpCat &&
        (() => {
          // Aide d'un menu : style des guides, introduction + liste (D-68). Bandeau non lu (D-66).
          const Icon = SIDEBAR[helpCat].icon;
          const help = splitHelp(t(`config.help${helpCat.charAt(0).toUpperCase()}${helpCat.slice(1)}`));
          return (
            <GuideCard
              icon={<Icon />}
              eyebrow={t("config.helpBadge")}
              title={t(SIDEBAR[helpCat].labelKey)}
              intro={help.intro}
              points={help.points}
              onClose={() => setHelpCat(null)}
            />
          );
        })()}

      <Card className="overflow-hidden">
        <div className="flex min-h-[520px] flex-col sm:flex-row">
          {/* Navigation latérale */}
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border/60 bg-primary/5 p-2 contrast:border-border contrast:bg-rail contrast:p-3 sm:w-56 sm:flex-col sm:overflow-visible sm:border-b-0 sm:border-r">
            <ConfigSearch onPick={(r) => openCat(r.cat, { label: r.label, expert: r.expert })} />
            {CAT_IDS.map((id) => {
              const c = SIDEBAR[id];
              const Icon = c.icon;
              const on = id === cat;
              return (
                <Fragment key={id}>
                  {c.dividerBefore && (
                    <span aria-hidden="true" className="mx-1 shrink-0 self-stretch border-l border-border sm:mx-2 sm:my-1 sm:border-l-0 sm:border-t" />
                  )}
                  <button
                    type="button"
                    data-tour={id === "radio" ? "config-radio" : undefined}
                    aria-current={on ? "page" : undefined}
                    onClick={() => openCat(id)}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm font-semibold transition-colors whitespace-nowrap sm:whitespace-normal",
                      on
                        ? "border-primary/30 bg-primary/[0.12] text-primary contrast:border-selection-border contrast:bg-selection contrast:text-foreground"
                        : "border-transparent text-primary/70 hover:bg-primary/10 hover:text-primary contrast:text-muted-foreground contrast:hover:bg-accent contrast:hover:text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
                        on ? "bg-primary/10 text-primary contrast:bg-transparent contrast:text-accent-foreground" : "text-primary/70 contrast:text-current",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span>
                      {t(c.labelKey)}
                      {c.beta && <span className="ml-1 text-[10px] font-normal text-muted-foreground">({t("config.betaTag")})</span>}
                    </span>
                  </button>
                </Fragment>
              );
            })}
          </nav>

          {/* Contenu de la catégorie active */}
          <SimpleCtx.Provider value={simple}>
          <section className="min-w-0 flex-1 p-5 contrast:p-6">
            <div id="config-content" className="w-full">
            <div className="mb-4">
              <div className="flex items-center gap-2">
                <active.icon className="h-5 w-5 text-primary contrast:text-accent-foreground" />
                <h2 className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide contrast:text-[26px]">
                  {t(active.labelKey)}
                  {active.beta && <span className="ml-1 text-[10px] font-normal text-muted-foreground">({t("config.betaTag")})</span>}
                </h2>
                {/* « Comment ça marche ? » sur TOUTES les pages de réglages : guide dédié
                    quand il existe (Coach, Ingénieur), sinon la visite guidée. */}
                <button
                  type="button"
                  onClick={() => {
                    if (cat === "coach") setAiHelpOpen(true);
                    else if (cat === "radio" && voiceAnnouncements) setEngineerGuideOpen(true);
                    else setHelpCat(cat);
                  }}
                  aria-label={t("config.howItWorks")}
                  title={t("config.howItWorks")}
                  className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  {t("config.howItWorks")}
                </button>
                {/* Coach IA : l'interrupteur dans l'en-tête de la page, pas sur une ligne à part. */}
                {cat === "coach" && (
                  <Switch
                    className="ml-3"
                    aria-label={t("config.aiCoachEnable")}
                    title={t("config.aiCoachEnable")}
                    checked={aiCoachEnabled}
                    onCheckedChange={(v) => {
                      void (async () => {
                        // Activation avec un fournisseur payant : prévenir des coûts d'abord.
                        if (v && !(await confirmCoachCost(useAppStore.getState().aiProvider))) return;
                        await useAppStore.getState().setAICoachEnabled(v);
                        // À l'activation, le guide du Coach IA (comme pour l'ingénieur).
                        if (v && showGuideOnEnable("coachGuide")) setAiHelpOpen(true);
                      })();
                    }}
                  />
                )}
                {/* Ingénieur : même chose, l'interrupteur en haut à droite (demande de Cris). */}
                {cat === "radio" && (
                  <Switch
                    className={voiceAnnouncements ? "ml-3" : "ml-auto"}
                    aria-label={t("config.voiceAnnounce")}
                    title={t("config.voiceAnnounce")}
                    checked={voiceAnnouncements}
                    onCheckedChange={(v) => {
                      useAppStore.getState().setVoiceAnnouncements(v);
                      if (!v && spotterEnabled) useAppStore.getState().setSpotterEnabled(false);
                      // À l'activation, si la voix neuronale de la langue manque :
                      // modale d'explication + proposition de téléchargement.
                      if (v && isTauri() && voiceEngine === "piper" && piperOk === false) setVoiceIntroOpen(true);
                      // Sinon, l'aide pas à pas de l'ingénieur (demande de Cris).
                      else if (v && showGuideOnEnable("engineerGuide")) setEngineerGuideOpen(true);
                    }}
                  />
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground contrast:text-sm">{t(`config.pageDesc_${cat}`)}</p>
            </div>

            {/* ── Vue d'ensemble : l'essentiel en cartes, un clic pour changer ── */}
            {cat === "home" && <ConfigHome onOpen={(c, anchor) => openCat(c, { anchor })} />}

            {/* ── Profil & dossiers ── */}
            {cat === "me" && (
              <div className="space-y-3">
                {!(playerAuto && lmuAuto && resultsAuto && telemetryAuto) && (
                <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground/80">
                  <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary" />
                  <p className="leading-snug">
                    {t("config.autoDetectInfo")}{" "}
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Check className="h-3 w-3 text-success" />
                      {t("config.autoDetectLegend")}
                    </span>
                  </p>
                </div>
                )}

                <div className="space-y-1">
                  <label htmlFor="cfg-player-name" className="text-sm font-medium flex items-center gap-1.5">
                    {t("config.playerNameField")}
                    {autoBadge(playerAuto)}
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      id="cfg-player-name" value={draftPlayer}
                      onChange={(e) => setDraftPlayer(e.target.value)}
                      placeholder="Cris Tof"
                      className="pl-9 h-8 text-sm"
                    />
                  </div>
                </div>

                <FirstNameField withPhonetic />

                <div className="space-y-1">
                  <label htmlFor="cfg-lmu-path" className="text-sm font-medium flex items-center gap-1.5">
                    {t("config.lmuPath")}
                    {autoBadge(lmuAuto)}
                  </label>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <HardDrive className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        id="cfg-lmu-path" value={draftLmu}
                        onChange={(e) => setDraftLmu(e.target.value)}
                        className="font-mono text-xs pl-9 h-8"
                        placeholder="D:/SteamLibrary/steamapps/common/Le Mans Ultimate"
                      />
                    </div>
                    <Tip content={t("config.pickFolderTip")} side="top">
                      <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0 h-8 w-8"
                        aria-label={t("config.pickFolderTip")}
                        onClick={handlePickFolder}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </Button>
                    </Tip>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="cfg-results-path" className="text-sm font-medium flex items-center gap-1.5">
                    <HelpTip content={t("config.resultsPathDesc")}>{t("config.resultsPath")}</HelpTip>
                    {autoBadge(resultsAuto)}
                  </label>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Database className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        id="cfg-results-path" value={draftResults}
                        onChange={(e) => setDraftResults(e.target.value)}
                        className="font-mono text-xs pl-9 h-8"
                        placeholder=".../UserData/Log/Results"
                      />
                    </div>
                    <Tip content={t("config.pickFolderTip")} side="top">
                      <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0 h-8 w-8"
                        aria-label={t("config.pickFolderTip")}
                        onClick={() =>
                          pickDir(setDraftResults, t("config.selectResultsFolder"))
                        }
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </Button>
                    </Tip>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="cfg-telemetry-path" className="text-sm font-medium flex items-center gap-1.5">
                    <HelpTip content={t("config.telemetryPathDesc")}>{t("config.telemetryPath")}</HelpTip>
                    {autoBadge(telemetryAuto)}
                  </label>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <BarChart2 className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        id="cfg-telemetry-path" value={draftTelemetry}
                        onChange={(e) => setDraftTelemetry(e.target.value)}
                        className="font-mono text-xs pl-9 h-8"
                        placeholder=".../UserData/Telemetry"
                      />
                    </div>
                    <Tip content={t("config.pickFolderTip")} side="top">
                      <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0 h-8 w-8"
                        aria-label={t("config.pickFolderTip")}
                        onClick={() =>
                          pickDir(setDraftTelemetry, t("config.selectTelemetryFolder"))
                        }
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </Button>
                    </Tip>
                  </div>
                </div>

                {(detectError || saveError) && (
                  <p className="text-xs text-destructive bg-destructive/5 px-2.5 py-1.5 rounded-md">
                    {detectError || saveError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={handleDetect}
                    disabled={detecting || indexing}
                  >
                    {detecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    {t("config.detect")}
                  </Button>
                  <div className="flex items-center gap-2 ml-auto">
                    {dirty && (
                      <span className="text-xs text-yellow-500/80 flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-yellow-500 animate-pulse" />
                        {t("config.unsavedChanges")}
                      </span>
                    )}
                    <Button
                      className="gap-1.5"
                      disabled={!canSave || indexing}
                      onClick={() => {
                        setSaveError(null);
                        setShowConfirm(true);
                      }}
                    >
                      {indexing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      {t("config.saveAndReindex")}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Cibles des objectifs de la semaine (affichés dans le bandeau de la page Profil). */}
            {cat === "me" && (
              <CollapsibleSection id="meSecOptions" title={t("config.meSecOptions")}>
                <div>
                  {/* Lanceur d'outils (était dans Outils & diagnostic), en tête : même bloc que les deux lignes dessous. */}
                  <ToolsSettings part="launcher" highlight={target?.anchor === "cfg-launcher"} />
                  <WeeklyGoalsSetting />
                  <AchievementsSetting />
                </div>
              </CollapsibleSection>
            )}

            {/* Circuits non officiels (D-64) : installer / retirer un circuit modé. */}
            {cat === "me" && (
              // En-tête repliable et interrupteur propres à la section (D-67).
              <TrackModsSettings />
            )}

            {/* ── Affichage & menu (modules + apparence/langue) ── */}
            {cat === "display" && (
              <div className="space-y-4">
                <div>
                  <h3 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground mb-2">
                    {t("config.preferences")}
                  </h3>
                  <SettingRow icon={<Sun className="h-4 w-4" />} label={t("config.theme")} tip={t("config.themeTip")}>
                    <ThemePicker className="w-44 max-w-none" />
                  </SettingRow>
                  <Separator />
                  <SettingRow icon={<Globe className="h-4 w-4" />} label={t("config.language")} tip={t("config.languageTip")}>
                    {(() => {
                      const current =
                        LANGUAGES.find((l) => l.code === dictLang(i18n.language ?? "")) ??
                        LANGUAGES[0];
                      return (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-44 justify-between gap-2 font-normal"
                            >
                              <span className="flex items-center gap-2">
                                <img
                                  src={current.flag}
                                  alt={current.code}
                                  className="h-3.5 w-auto rounded-[2px]"
                                />
                                {langLabel(current.code, i18n.language ?? "")}
                              </span>
                              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-[160px]">
                            {LANGUAGES.map((l) => (
                              <DropdownMenuItem
                                key={l.code}
                                onSelect={() => i18n.changeLanguage(l.code)}
                                className="gap-2 cursor-pointer"
                              >
                                <img
                                  src={l.flag}
                                  alt={l.code}
                                  className="h-3.5 w-auto rounded-[2px]"
                                />
                                {langLabel(l.code, i18n.language ?? "")}
                                {current.code === l.code && (
                                  <Check className="h-3.5 w-3.5 ml-auto text-primary" />
                                )}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      );
                    })()}
                  </SettingRow>
                  <Separator />
                  <SettingRow
                    icon={<span className="text-sm">🕐</span>}
                    label={t("config.timezone")}
                    desc={t("config.timezoneDesc")}
                    tip={t("config.timezoneTip")}
                  >
                    <Select
                      value={timezone}
                      onValueChange={(v) => useAppStore.getState().setTimezone(v)}
                      ariaLabel={t("config.timezone")}
                      className="h-8 w-44 px-2.5"
                      options={[
                        { value: "", label: t("config.timezoneSystem") },
                        ...TIMEZONES.map((tz) => ({ value: tz, label: tz })),
                      ]}
                    />
                  </SettingRow>
                  <Separator />
                  <ToggleRow
                    icon={<Settings2 className="h-4 w-4" />}
                    label={t("config.systemTray")}
                    desc={t("config.systemTrayDesc")}
                    tip={t("config.systemTrayTip")}
                    checked={systemTray}
                    onChange={(v) => useAppStore.getState().setSystemTray(v)}
                  />
                  <Separator />
                  <ToggleRow
                    icon={<Film className="h-4 w-4" />}
                    label={t("config.launchIntro")}
                    desc={t("config.launchIntroDesc")}
                    tip={t("config.launchIntroTip")}
                    checked={launchIntro}
                    onChange={(v) => useAppStore.getState().setLaunchIntro(v)}
                  />
                  <Separator />
                  <ToggleRow
                    icon={<Radio className="h-4 w-4" />}
                    label={t("liveSuggest.setting")}
                    desc={t("liveSuggest.settingDesc")}
                    tip={t("liveSuggest.settingTip")}
                    checked={liveSuggest}
                    onChange={(v) => useAppStore.getState().setLiveSuggest(v)}
                  />
                  <Separator />
                  <ToggleRow
                    icon={<Sparkles className="h-4 w-4" />}
                    label={t("config.whatsNew")}
                    desc={t("config.whatsNewDesc")}
                    tip={t("config.whatsNewTip")}
                    checked={whatsNew}
                    onChange={(v) => useAppStore.getState().setWhatsNew(v)}
                  />
                </div>

                {/* Pages du menu : un interrupteur par page, sans sous-options. */}
                <div>
                  <h3 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground mb-2">
                    <HelpTip content={`${t("config.menuModulesDesc")} ${t("config.menuModulesNote")}`}>{t("config.menuModules")}</HelpTip>
                  </h3>
                  <FoldList
                    id="modules"
                    open={!!foldOpen.modules}
                    onToggle={() => toggleFold("modules")}
                    summary={t("config.menuModulesSummary", {
                      shown:
                        MENU_MODULE_KEYS.filter((k) => menuModules[k] !== false).length +
                        (showOhneSpeed ? 1 : 0) +
                        (aiCoachEnabled && menuModules.coach !== false ? 1 : 0),
                      total: MENU_MODULE_KEYS.length + 1 + (aiCoachEnabled ? 1 : 0),
                    })}
                  >
                  {/* Dans l'ordre du menu ; le Coach n'y est que si le coach IA est activé. */}
                  {menuModulesInOrder(aiCoachEnabled).map((key, i) => (
                    <Fragment key={key}>
                      {i > 0 && <Separator />}
                      <ToggleRow
                        icon={<LayoutGrid className="h-4 w-4" />}
                        label={t(`nav.${key}`)}
                        tip={t(`config.menuModuleTip_${key}`)}
                        checked={menuModules[key] !== false}
                        onChange={(v) =>
                          useAppStore.getState().setMenuModule(key, v)
                        }
                      />
                      {/* Références OhneSpeed : onglet de Classements, qui suit Sessions dans le menu. */}
                      {key === "sessions" && (
                        <>
                          <Separator />
                          <ToggleRow
                            icon={<BarChart2 className="h-4 w-4" />}
                            label={t("nav.references")}
                            tip={t("config.referencesTip")}
                            checked={showOhneSpeed}
                            onChange={(v) =>
                              useAppStore.getState().setShowOhneSpeed(v)
                            }
                          />
                        </>
                      )}
                    </Fragment>
                  ))}
                  </FoldList>
                </div>

                {/* Live, overlays et stands (étaient cachés sous « Options » des pages). */}
                <div className="space-y-2">
                  <h3 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">{t("config.prefLiveTitle")}</h3>
                  <FoldList id="live" open={!!foldOpen.live} onToggle={() => toggleFold("live")} summary={t("config.foldSummary", { count: 6 })}>
                  <SettingRow
                    icon={<Monitor className="h-4 w-4" />}
                    label={t("config.overlayToggleKey")}
                    desc={t("config.overlayToggleKeyDesc")}
                    tip={t("config.overlayToggleKeyTip")}
                  >
                    <ShortcutCapture
                      label=""
                      value={overlayToggleKey || t("config.shortcutNone")}
                      onChange={(a) =>
                        useAppStore.getState().setOverlayToggleKey(a)
                      }
                      onClear={() =>
                        useAppStore.getState().setOverlayToggleKey("")
                      }
                    />
                  </SettingRow>
                  <ToggleRow
                    icon={<MapPin className="h-4 w-4" />}
                    label={t("config.mapIncidents")}
                    tip={t("config.mapIncidentsTip")}
                    checked={mapIncidents}
                    onChange={(v) => void useAppStore.getState().setMapIncidents(v)}
                  />
                  <ToggleRow
                    icon={<MapPin className="h-4 w-4" />}
                    label={t("config.mapNorthUp")}
                    tip={t("config.mapNorthUpTip")}
                    checked={mapNorthUp}
                    onChange={(v) => void useAppStore.getState().setMapNorthUp(v)}
                  />
                  <ToggleRow
                    icon={<PenLine className="h-4 w-4" />}
                    label={t("config.gameWrites")}
                    tip={t("config.gameWritesTip")}
                    checked={gameWrites}
                    onChange={(v) => void useAppStore.getState().setGameWrites(v)}
                  />
                  <ToggleRow
                    icon={<BatteryCharging className="h-4 w-4" />}
                    label={t("config.pitAutoEnergy")}
                    tip={t("config.pitAutoEnergyTip")}
                    checked={pitAutoEnergy}
                    disabled={!gameWrites}
                    onChange={(v) => void useAppStore.getState().setPitAutoEnergy(v)}
                  />
                  <StreamEventsSetting />
                  </FoldList>
                </div>

                {/* Analyse : détail des sessions, télémétrie, rythme ohne_speed. */}
                <div className="space-y-2">
                  <h3 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">{t("config.prefAnalysisTitle")}</h3>
                  <FoldList id="analysis" open={!!foldOpen.analysis} onToggle={() => toggleFold("analysis")} summary={t("config.foldSummary", { count: 7 })}>
                  <SessionDetailSettings />
                  <TelemetryAnalysisRows />
                  <FineCornersSetting />
                  <div>
                    <h4 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground pt-2 pb-1.5">
                      <HelpTip content={t("config.ohneSpeedDesc")}>{t("config.ohneSpeed")}</HelpTip>
                    </h4>
                    <TierSourceSelect />
                    <div className="cfg-row space-y-1 rounded-md border border-border p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-sm font-medium">
                          <HelpTip content={t("config.overlayTargetDesc")}>{t("config.overlayTarget")}</HelpTip>
                        </div>
                        <Select
                          value={overlayTargetTier}
                          onValueChange={(v) =>
                            useAppStore.getState().setOverlayTargetTier(v)
                          }
                          ariaLabel={t("config.overlayTarget")}
                          className="h-8 max-w-[180px]"
                          options={[
                            { value: "alien", label: t("config.targetAlien") },
                            {
                              value: "competitive",
                              label: t("config.targetCompetitive"),
                            },
                            { value: "good", label: t("config.targetGood") },
                            { value: "midpack", label: t("config.targetMidpack") },
                          ]}
                        />
                      </div>
                      <p className="cfg-desc text-[11px] leading-snug text-muted-foreground">
                        {t("config.overlayTargetDesc")}
                      </p>
                    </div>
                  </div>
                  </FoldList>
                </div>
              </div>
            )}

            {/* ── Voix & audio ── */}
            {cat === "radio" && (
              // Intertitres décalés : sans ça, ils touchent le pointillé de l'étape ouverte.
              <div ref={radioBoxRef} className="relative space-y-2 [&_.font-bold.uppercase.tracking-wider.text-primary]:pl-1.5">
                {/* Cadre de l'étape ouverte : entoure son en-tête et son contenu. */}
                {stepBox && voiceAnnouncements && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -inset-x-1.5 z-10 rounded-lg border-2 border-dashed border-primary"
                    style={{ top: stepBox.top, height: stepBox.height }}
                  />
                )}
                {/* Interrupteur de l'ingénieur : dans l'en-tête de la page (plus haut).
                    Ingénieur coupé : la page s'arrête là (demande de Cris). */}
                {/* Onglet « Voix » : moteur, voix IA en ligne, voix, vitesse, volume,
                    effet radio, bips, téléchargements, personnalisation. */}
                {cat === "radio" && voiceAnnouncements && stepHead("voice", t("config.voiceTabVoice"), t("config.voiceTabVoiceDesc"), VOICE_NAMES[voiceChoice])}
                {/* Bandeau bien visible (rien à déplier) tant que la voix
                    neuronale de la langue n'est pas téléchargée. */}
                {tabVoice && voiceAnnouncements && voiceEngine === "piper" && (voiceChoice === "pc" || !simple) && (
                  <VoiceDownloads
                    kind="tts"
                    variant="banner"
                    onInstalled={() => setAssetsVersion((v) => v + 1)}
                  />
                )}
                {(tabVoice || tabBackup || (cat === "radio" && hasBackup)) && voiceAnnouncements && speechSupported() && (
                  <div>
                    {(
                      <div className="space-y-2">
                        {tabVoice && (
                          <VoiceChooser piperPick={piperPick} hideTitle onInstalled={() => setAssetsVersion((v) => v + 1)} />
                        )}
                        {/* Mots mal lus : le joueur écrit comment les dire (D-58). */}
                        {tabVoice && <PronunciationSettings />}
                        {/* Voix en ligne avec la clé de l'utilisateur : seulement si elle est choisie. */}
                        {tabVoice && voiceChoice === "online" && isTauri() && (
                          <CollapsibleSection
                            id="voiceCloud"
                            title={t("config.voiceChoiceOnline")}
                            defaultOpen
                          >
                            <CloudVoiceSettings hideToggle />
                          </CollapsibleSection>
                        )}
                        {hasBackup && stepHead("backup", t("config.voiceBackupTitle"), t("config.voiceBackupSummary"))}
                        {/* Voix de l'ordinateur : choisie, ou en secours (noms, réponses libres)
                            derrière la voix naturelle ou en ligne — alors en mode expert. */}
                        {((voiceChoice === "pc" && tabVoice) || tabBackup) && (
                        <CollapsibleSection
                          id="voiceLocal"
                          title={voiceChoice === "pc" && voiceEngine === "system" ? t("config.voiceChoicePc") : ""}
                          defaultOpen
                        >
                        {/* Voix de secours derrière la voix naturelle ou en ligne : repliée
                            (une ligne de résumé) ; ouverte quand c'est la voix choisie. */}
                        <FoldList
                          id="voiceBackup"
                          open={!!foldOpen.voiceBackup}
                          onToggle={() => toggleFold("voiceBackup")}
                          summary={t("config.voiceBackupSummary")}
                          unfolded
                        >
                        <div className="space-y-3">
                        {voiceEngine === "system" && (
                        <div className="cfg-row flex items-start justify-between gap-3 rounded-md border border-border p-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium leading-tight">
                              <HelpTip content={t("config.voiceEngineTip")}>{t("config.voiceEngine")}</HelpTip>
                            </div>
                            {/* Une ligne par moteur (nom en gras), puis le repli. */}
                            <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                              <p>
                                <strong className="font-semibold text-foreground">Piper</strong> : {t("config.voiceEnginePiperDesc")}
                              </p>
                              <p>
                                <strong className="font-semibold text-foreground">{t("config.voiceEngineSystemShort")}</strong> : {t("config.voiceEngineSystemDesc")}
                              </p>
                              <p className="pt-1 text-muted-foreground/80">{t("config.voiceEngineAutoFallback")}</p>
                            </div>
                          </div>
                          <Select
                            value={voiceEngine}
                            onValueChange={(v) =>
                              useAppStore
                                .getState()
                                .setVoiceEngine(v === "system" ? "system" : "piper")
                            }
                            ariaLabel={t("config.voiceEngine")}
                            className="h-8 shrink-0 px-2.5"
                            options={[
                              { value: "piper", label: t("config.voiceEnginePiper") },
                              { value: "system", label: t("config.voiceEngineSystem") },
                            ]}
                          />
                        </div>
                        )}
                        {voiceEngine === "piper" && (
                          <>
                            {/* Voix choisie : la ligne est sous sa carte (`VoiceChooser`). */}
                            {voiceChoice !== "pc" && (
                            <VoiceDownloads
                              kind="tts"
                              variant="single"
                              onInstalled={() => setAssetsVersion((v) => v + 1)}
                              pick={piperPick}
                            />
                            )}
                            {/* Phrases préparées : téléchargées avec la voix, plus de bouton « Préparer » (D-58). */}
                          </>
                        )}
                        {voiceEngine === "system" && (
                        <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium leading-tight">
                              <HelpTip content={t("config.voiceVoiceTip")}>{t("config.voiceVoice")}</HelpTip>
                            </div>
                            <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
                              {t("config.voiceVoiceDesc")}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                              <Select
                                value={voiceUri}
                                onValueChange={(v) =>
                                  useAppStore.getState().setVoiceUri(i18n.language, v)
                                }
                                ariaLabel={t("config.voiceVoice")}
                                className="h-8 max-w-[220px] px-2.5"
                                options={[
                                  { value: "", label: t("config.voiceAuto") },
                                  ...voiceList.map((v) => ({
                                    value: v.voiceURI,
                                    label:
                                      v.name +
                                      (isNaturalVoice(v)
                                        ? ` — ${t("config.voiceNaturalTag")}`
                                        : ""),
                                  })),
                                ]}
                              />
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8"
                              onClick={() =>
                                previewVoice(
                                  t("config.voiceTestPhrase"),
                                  i18n.language,
                                  { localOnly: true },
                                )
                              }
                            >
                              {t("config.voiceTest")}
                            </Button>
                          </div>
                        </div>
                        )}
                        {voiceEngine === "system" && voiceList.length === 0 && (
                          <div className="text-xs text-muted-foreground/70">
                            {t("config.voiceNoneFound")}
                          </div>
                        )}
                        </div>
                        </FoldList>
                        </CollapsibleSection>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {cat === "radio" && voiceAnnouncements && stepHead("sound", t("config.voiceGroupSound"), t("config.stepSoundDesc"), t(voiceRadio ? "config.stepSoundRadioOn" : "config.stepSoundRadioOff"))}
                {tabSound && voiceAnnouncements && speechSupported() && (
                  <div>
                    {(
                      <div className="space-y-2">
                        <CollapsibleSection id="voiceSound" title="" defaultOpen>
                        <div className="space-y-3">
                        <ExpertOnly>
                        <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                          <div className="text-sm font-medium leading-tight">
                            <HelpTip content={t("config.voiceRateTip")}>{t("config.voiceRate")}</HelpTip>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="range"
                              min={0.6}
                              max={1.6}
                              step={0.05}
                              value={voiceRate}
                              onChange={(e) =>
                                useAppStore
                                  .getState()
                                  .setVoiceRate(Number(e.target.value))
                              }
                              className="w-32 accent-primary cursor-pointer"
                            />
                            <span className="text-xs tabular-nums w-10 text-right text-muted-foreground">
                              {voiceRate.toFixed(2)}×
                            </span>
                            <VoiceTestButton />
                          </div>
                        </div>
                        </ExpertOnly>
                        <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium leading-tight">
                              <HelpTip content={t("config.voiceVolumeTip")}>{t("config.voiceVolume")}</HelpTip>
                            </div>
                            <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
                              {t("config.voiceVolumeDesc")}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="range"
                              min={0}
                              max={MAX_VOICE_VOLUME}
                              step={0.05}
                              value={voiceVolume}
                              onChange={(e) =>
                                useAppStore
                                  .getState()
                                  .setVoiceVolume(Number(e.target.value))
                              }
                              className="w-32 accent-primary cursor-pointer"
                            />
                            <span className="text-xs tabular-nums w-10 text-right text-muted-foreground">
                              {Math.round(voiceVolume * 100)}%
                            </span>
                            <VoiceTestButton />
                          </div>
                        </div>
                        <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium leading-tight">
                              <HelpTip content={t("config.voiceRadioTip")}>{t("config.voiceRadio")}</HelpTip>
                            </div>
                            <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
                              {t("config.voiceRadioDesc")}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Switch
                              checked={voiceRadio}
                              onCheckedChange={(v) =>
                                useAppStore.getState().setVoiceRadio(v)
                              }
                              className="shrink-0"
                            />
                            {/* « Tester » toujours en dernier : même colonne sur toutes les lignes. */}
                            <VoiceTestButton />
                          </div>
                        </div>
                        <ExpertOnly>
                        {/* Profil de l'effet radio + comparaison à l'écoute (A puis B). */}
                        {voiceRadio && (
                          <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                            <div className="min-w-0">
                              <div className="text-sm font-medium leading-tight">
                                <HelpTip content={t("config.radioStyleTip")}>{t("config.radioStyle")}</HelpTip>
                              </div>
                              <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
                                {voiceEngine === "piper"
                                  ? t("config.radioStyleDesc")
                                  : t("config.radioStylePiperOnly")}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Select
                                value={radioStyleSetting}
                                onValueChange={(v) => void useAppStore.getState().setRadioStyleSetting(toRadioStyle(v))}
                                ariaLabel={t("config.radioStyle")}
                                className="h-8 w-48 px-2.5 text-xs"
                                options={RADIO_STYLES.map((rs) => ({ value: rs, label: t(`config.radioStyle_${rs}`) }))}
                              />
                              {/* Joue une phrase avec le profil choisi, dans la voix choisie : une
                                  phrase du paquet (drapeau vert), pour que Derek la dise lui-même
                                  au lieu de Piper ; la voix de l'ordinateur ou en ligne la dit aussi. */}
                              <VoiceTestButton />
                            </div>
                          </div>
                        )}
                        <RadioSoundRows />
                        </ExpertOnly>
                        </div>
                        </CollapsibleSection>
                      </div>
                    )}
                  </div>
                )}
                {/* « Parler à l'ingénieur » : push-to-talk indépendant de l'IA
                    (commandes radio, questions de course, « coach-moi » en local ;
                    l'IA ne reçoit que les questions ouvertes). */}
                {/* Onglet « Parler à l'ingénieur » (fusion ingénieur + spotter) :
                    une seule logique de réponse (`askEngineer`), une liste de
                    commandes commune, des raccourcis directs sans parler. */}
                {cat === "radio" && voiceAnnouncements && stepHead("talk", t("config.voiceTabRadio"), t("config.voiceTabRadioDesc"))}
                {tabRadio && voiceAnnouncements && (
                  <div className="space-y-2 py-2">
                    {/* 0. Reconnaissance vocale : en tête et ouverte (demande du 19/10) —
                        modèle Vosk de la langue + moteur de la dictée libre (Parakeet). */}
                    {/* Vue simple : seulement s'il reste à la télécharger. */}
                    {(!simple || sttOk === false) && (
                    <CollapsibleSection id="radioSecStt" title={t("config.radioSecStt")} defaultOpen>
                      {/* Un seul choix, comme dans l'assistant du premier lancement : Complète / Légère,
                          en cartes comme le choix de la voix (coche verte dans la carte choisie). */}
                      <SpeechModels cards onInstalled={() => setAssetsVersion((v) => v + 1)} />
                    </CollapsibleSection>
                    )}

                    {/* 1. Parler : touche, bouton du volant, mode — un bloc à séparateurs, réglages
                        alignés à droite (cases « touche » de même largeur). */}
                    <CollapsibleSection id="radioSecTalk" title={t("config.radioSecTalk")} defaultOpen>
                      <div className={TALK_GROUP}>
                        <ShortcutCapture
                          label={t("config.engineerKey")}
                          tip={t("config.engineerKeyTip")}
                          value={spotterKeyCoach}
                          onChange={(accel) => void useAppStore.getState().setSpotterKey("coach", accel)}
                          onClear={() => void useAppStore.getState().setSpotterKey("coach", "")}
                        />
                        <WheelButtonRow />
                        <ExpertOnly>
                          <div className="flex items-center justify-between gap-3">
                            <div className="text-sm font-medium leading-tight">
                              <HelpTip
                                content={`${t("config.spotterPttHold")} — ${t("config.spotterPttHoldDesc")}
${t("config.spotterPttToggle")} : ${t("config.spotterPttToggleDesc")}`}
                              >
                                {t("config.spotterPttMode")}
                              </HelpTip>
                            </div>
                            {/* Largeur de la case « touche » + gomme : bord droit commun. */}
                            <div className="grid w-[13.375rem] shrink-0 grid-cols-2 overflow-hidden rounded-md border border-input">
                              {(["hold", "toggle"] as const).map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => useAppStore.getState().setSpotterPttMode(m)}
                                  className={cn(
                                    "h-8 px-2.5 text-xs font-medium transition-colors",
                                    spotterPttMode === m
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
                                  )}
                                >
                                  {t(`config.spotterPtt${m === "hold" ? "Hold" : "Toggle"}`)}
                                </button>
                              ))}
                            </div>
                          </div>
                        </ExpertOnly>
                      </div>
                    </CollapsibleSection>

                    {/* 1 bis. Micro : choix + vumètre, puis ce qui le garde ouvert ou le signale. */}
                    <CollapsibleSection id="radioSecMic" title={t("config.radioSecMic")} defaultOpen>
                      <div className={TALK_GROUP}>
                        {isTauri() && <MicDeviceRow />}
                        <ExpertOnly>
                          <ToggleRow
                            bare
                            icon={<Mic className="h-4 w-4" />}
                            label={t("config.micReady")}
                            desc={t("config.micReadyDesc")}
                            tip={t("config.micReadyTip")}
                            checked={micReady}
                            onChange={(v) => void useAppStore.getState().setMicReady(v)}
                          />
                          <ToggleRow
                            bare
                            icon={<AudioLines className="h-4 w-4" />}
                            label={t("config.wakeWord")}
                            desc={t("config.wakeWordDesc")}
                            tip={t("config.wakeWordTip")}
                            checked={wakeWordEnabled}
                            onChange={(v) => void useAppStore.getState().setWakeWordEnabled(v)}
                            extra={wakeWordEnabled ? <WakeWordInput /> : undefined}
                          />
                          <ToggleRow
                            bare
                            icon={<Radio className="h-4 w-4" />}
                            label={t("config.pttBeeps")}
                            desc={t("config.pttBeepsDesc")}
                            tip={t("config.pttBeepsTip")}
                            checked={pttBeeps}
                            onChange={(v) => {
                              void useAppStore.getState().setPttBeeps(v);
                              if (v) {
                                pttBeep("open");
                                setTimeout(() => pttBeep("send"), 450);
                              }
                            }}
                          />
                        </ExpertOnly>
                      </div>
                    </CollapsibleSection>

                    {/* 2. Tester (avec / sans IA) */}
                    <CollapsibleSection id="radioSecTest" title={t("config.radioSecTest")}>
                      <div className="space-y-2">
                      {/* Un seul banc : « Plus de réglages » ajoute Auto / Sans IA / Avec IA. */}
                      <EngineerRaceTest modes={!simple} />
                      </div>
                    </CollapsibleSection>

                    {/* 3. Raccourcis sans parler (Statut / Mute / Répète) */}
                    <ExpertOnly>
                    <CollapsibleSection id="radioSecDirect" title={t("config.radioSecDirect")}>
                      <div className="space-y-2">
                      <ToggleRow
                        icon={<Radio className="h-4 w-4" />}
                        label={t("config.directKeys")}
                        desc={voiceAnnouncements ? t("config.directKeysDesc") : t("config.spotterNeedsVoice")}
                        tip={t("config.spotterTip")}
                        checked={spotterEnabled}
                        onChange={(v) => useAppStore.getState().setSpotterEnabled(v)}
                        disabled={!voiceAnnouncements}
                      />
                      {spotterEnabled && voiceAnnouncements && (
                        <div className="space-y-2 pl-6">
                          <p className="text-xs text-muted-foreground/80">{t("config.spotterKeyHint")}</p>
                          <ShortcutCapture
                            label={t("config.spotterKeyStatus")}
                            value={spotterKeyStatus}
                            onChange={(a) => useAppStore.getState().setSpotterKey("status", a)}
                            onClear={() => useAppStore.getState().setSpotterKey("status", "")}
                          />
                          <ShortcutCapture
                            label={t("config.spotterKeyMute")}
                            value={spotterKeyMute}
                            onChange={(a) => useAppStore.getState().setSpotterKey("mute", a)}
                            onClear={() => useAppStore.getState().setSpotterKey("mute", "")}
                          />
                          <ShortcutCapture
                            label={t("config.spotterKeyRepeat")}
                            value={spotterKeyRepeat}
                            onChange={(a) => useAppStore.getState().setSpotterKey("repeat", a)}
                            onClear={() => useAppStore.getState().setSpotterKey("repeat", "")}
                          />
                        </div>
                      )}
                      <WheelActionsRows />
                      <ReviewMarksSetting />
                      </div>
                    </CollapsibleSection>
                    </ExpertOnly>


                    <ExpertOnly>
                    {/* 4. Commandes reconnues (liste commune, modifiable) */}
                    <CollapsibleSection id="radioSecCommands" title={t("config.radioSecCommands")}>
                      <div className="space-y-2">
                      <ToggleRow
                        icon={<Zap className="h-4 w-4" />}
                        label={t("config.localAnswers")}
                        desc={t("config.localAnswersDesc")}
                        tip={t("config.localAnswersTip")}
                        checked={localAnswers}
                        onChange={(v) => void useAppStore.getState().setLocalAnswers(v)}
                      />
                      {/* Réglages des réponses du Coach IA : seulement quand il est activé. */}
                      {aiCoachEnabled && (
                      <>
                      <ToggleRow
                        icon={<Radio className="h-4 w-4" />}
                        label={t("config.aiVoiceRadioPrompt")}
                        desc={t("config.aiVoiceRadioPromptDesc")}
                        tip={t("config.aiVoiceRadioPromptTip")}
                        checked={aiVoiceRadioPrompt}
                        onChange={(v) => void useAppStore.getState().setAiVoiceRadioPrompt(v)}
                      />
                      <ToggleRow
                        icon={<ShieldAlert className="h-4 w-4" />}
                        label={t("config.aiVoiceGuard")}
                        desc={t("config.aiVoiceGuardDesc")}
                        tip={t("config.aiVoiceGuardTip")}
                        checked={aiVoiceGuard}
                        onChange={(v) => void useAppStore.getState().setAiVoiceGuard(v)}
                      />
                      </>
                      )}
                      <ToggleRow
                        icon={<Mic className="h-4 w-4" />}
                        label={t("config.sttConfirmUnsure")}
                        desc={t("config.sttConfirmUnsureDesc")}
                        tip={t("config.sttConfirmUnsureTip")}
                        checked={sttConfirmUnsure}
                        onChange={(v) => void useAppStore.getState().setSttConfirmUnsure(v)}
                      />
                      {aiCoachEnabled && <RadioSplitSetting />}
                      <p className="text-xs text-muted-foreground/80">{t("config.radioSecCommandsDesc")}</p>
                      <div className="flex flex-wrap gap-x-1 gap-y-1 cursor-default">
                        {INTENTS.map((intent, idx) => (
                          <span key={intent} className="text-xs text-muted-foreground">
                            {t(`config.spotterCmd${cap(intent)}`).split(" (")[0]}
                            {idx < INTENTS.length - 1 && <span className="text-muted-foreground/40"> · </span>}
                          </span>
                        ))}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1.5"
                        onClick={() => setSpotterCmdModalOpen(true)}
                      >
                        <Radio className="h-3.5 w-3.5" />
                        {t("config.spotterCmdOpen")}
                      </Button>
                      </div>
                    </CollapsibleSection>
                    </ExpertOnly>

                  </div>
                )}
                {cat === "radio" && voiceAnnouncements && stepHead("announces", t("config.voiceTabAnnounces"), t("config.voiceTabAnnouncesDesc"), t(`config.radioPreset_${radioPreset}`))}
                {/* La question principale d'abord ; en « Plus de réglages », la liste détaillée suit en bas. */}
                {tabAnnounces && voiceAnnouncements && simple && <RadioPresetAndExtras presetOnly />}
                {/* Records au volant : marche aussi sans annonces vocales (bips). */}
                {tabAnnounces && voiceAnnouncements && (
                  <div className="py-2">
                    <ExpertOnly><RecordAnnounceSetting /></ExpertOnly>
                  </div>
                )}
                {tabAnnounces && voiceAnnouncements && !simple && (
                  <div className="pb-2">
      <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
        <div className="min-w-0">
          <div className="text-sm font-medium leading-tight">
            <HelpTip content={t("config.vmTitleTip")}>{t("live.vmTitle")}</HelpTip>
          </div>
          <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
            {t("live.vmSubtitle")}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 shrink-0"
          onClick={() => setVoiceModalOpen(true)}
        >
          <Pencil className="h-3.5 w-3.5" />
          {t("live.vmOpen")}
        </Button>
      </div>
                  </div>
                )}
                {/* Réglages des annonces regroupés en sections repliables (chaque réglage
                    garde l'ancien comportement accessible : décoché = comme avant). */}
                {tabAnnounces && voiceAnnouncements && (
                  <ExpertOnly><div className="space-y-2 pt-1">
                    {/* En mode simple, seule la question « Que doit annoncer ton ingénieur ? »,
                        en tête ; en expert, la liste détaillée suit en bas (ci-dessous). */}
                    <CollapsibleSection id="announceGroupWhen" title={t("config.announceGroupWhen")} desc={t("config.announceGroupWhenDesc")}>
                      <div className="space-y-2">
<ExpertOnly>
<div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                    <div className="flex items-start gap-2 min-w-0">
                      <Tip content={t("config.radioModeTip")} side="right">
                        <span className="text-primary cursor-help mt-0.5 shrink-0">
                          <Radio className="h-4 w-4" />
                        </span>
                      </Tip>
                      <div className="min-w-0">
                        <div className="text-sm font-medium leading-tight">
                          <HelpTip content={t("config.radioModeTip")}>{t("config.radioMode")}</HelpTip>
                        </div>
                        <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
                          {radioMode === "engineer"
                            ? t("config.radioModeEngineerDesc")
                            : t("config.radioModeFullDesc")}
                        </div>
                      </div>
                    </div>
                    <div className="flex rounded-md border border-input overflow-hidden shrink-0">
                      {(["engineer", "full"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => pickRadioMode(m)}
                          className={cn(
                            "px-2.5 py-1 text-xs transition-colors",
                            radioMode === m
                              ? "bg-primary text-primary-foreground"
                              : "bg-transparent hover:bg-accent",
                          )}
                        >
                          {t(m === "engineer" ? "config.radioModeEngineer" : "config.radioModeFull")}
                        </button>
                      ))}
                    </div>
                  </div>
</ExpertOnly>
<ToggleRow
                    icon={<Monitor className="h-4 w-4" />}
                    label={t("config.announceEverywhere")}
                    desc={t("config.announceEverywhereDesc")}
                    tip={t("config.announceEverywhereTip")}
                    checked={announceEverywhere}
                    onChange={(v) => void useAppStore.getState().setAnnounceEverywhere(v)}
                  />
<ExpertOnly>
<ToggleRow
                      icon={<Ear className="h-4 w-4" />}
                      label={t("config.radioQuietZones")}
                      desc={t("config.radioQuietZonesDesc")}
                      tip={t("config.radioQuietZonesTip")}
                      checked={radioQuietZones}
                      onChange={(v) => void useAppStore.getState().setRadioQuietZones(v)}
                    />
<MutedCornersRow />
<ToggleRow
                      icon={<Repeat className="h-4 w-4" />}
                      label={t("config.radioReplay")}
                      desc={t("config.radioReplayDesc")}
                      tip={t("config.radioReplayTip")}
                      checked={radioReplay}
                      example={t("config.radioEx_replay")}
                      onChange={(v) => void useAppStore.getState().setRadioReplay(v)}
                    />
<ToggleRow
                      icon={<Flag className="h-4 w-4" />}
                      label={t("config.debriefRadio")}
                      desc={t("config.debriefRadioDesc")}
                      tip={t("config.debriefRadioTip")}
                      checked={debriefRadio}
                      example={t("config.radioEx_debrief")}
                      onChange={(v) => void useAppStore.getState().setDebriefRadio(v)}
                    />
<ToggleRow
                      icon={<MapPin className="h-4 w-4" />}
                      label={t("config.trackRecallRadio")}
                      desc={t("config.trackRecallRadioDesc")}
                      tip={t("config.trackRecallRadioTip")}
                      checked={trackRecallRadio}
                      example={t("config.radioEx_trackRecall")}
                      onChange={(v) => void useAppStore.getState().setTrackRecallRadio(v)}
                    />
<ToggleRow
                      icon={<Gauge className="h-4 w-4" />}
                      label={t("config.paceOutlookRadio")}
                      desc={t("config.paceOutlookRadioDesc")}
                      tip={t("config.paceOutlookRadioTip")}
                      checked={paceOutlookRadio}
                      example={t("config.radioEx_paceOutlook")}
                      onChange={(v) => void useAppStore.getState().setPaceOutlookRadio(v)}
                    />
{/* Réglages du débit « Ingénieur » (sans effet en « Complet ») : en fin de liste ;
    « Complet » les coupe, « Ingénieur » les rallume, en rallumer un repasse en Ingénieur. */}
<ToggleRow
                      icon={<Flag className="h-4 w-4" />}
                      label={t("config.radioPhases")}
                      desc={t("config.radioPhasesDesc")}
                      tip={t("config.radioPhasesTip")}
                      checked={radioPhases}
                      onChange={(v) => setEngineerLimit("setRadioPhases", v)}
                    />
<ToggleRow
                      icon={<Gauge className="h-4 w-4" />}
                      label={t("config.radioBudgets")}
                      desc={t("config.radioBudgetsDesc")}
                      tip={t("config.radioBudgetsTip")}
                      checked={radioBudgets}
                      onChange={(v) => setEngineerLimit("setRadioBudgets", v)}
                    />
<ToggleRow
                      icon={<MessageCircleQuestion className="h-4 w-4" />}
                      label={t("config.radioAskPrefs")}
                      desc={t("config.radioAskPrefsDesc")}
                      tip={t("config.radioAskPrefsTip")}
                      checked={radioAskPrefs}
                      example={t("config.radioEx_askPrefs")}
                      onChange={(v) => setEngineerLimit("setRadioAskPrefs", v)}
                    />
</ExpertOnly>
                      </div>
                    </CollapsibleSection>
                    <CollapsibleSection id="announceGroupWhat" title={t("config.announceGroupWhat")} desc={t("config.announceGroupWhatDesc")}>
                      <div className="space-y-2">
<ToggleRow
                    icon={<Trophy className="h-4 w-4" />}
                    label={t("config.classPositions")}
                    desc={t("config.classPositionsDesc")}
                    tip={t("config.classPositionsTip")}
                    checked={classPositions}
                    example={t("config.radioEx_classPos")}
                    onChange={(v) => void useAppStore.getState().setClassPositions(v)}
                  />
<ExpertOnly>
<div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                      <div className="flex items-start gap-2 min-w-0">
                        <Tip content={t("config.voiceLapPrecisionTip")} side="right">
                          <span className="text-primary cursor-help mt-0.5 shrink-0">
                            <Timer className="h-4 w-4" />
                          </span>
                        </Tip>
                        <div className="min-w-0">
                          <div className="text-sm font-medium leading-tight">
                            <HelpTip content={t("config.voiceLapPrecisionTip")}>{t("config.voiceLapPrecision")}</HelpTip>
                          </div>
                          <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
                            {t("config.voiceLapPrecisionDesc")}
                          </div>
                        </div>
                      </div>
                      <div className="flex rounded-md border border-input overflow-hidden shrink-0">
                        {(["tenth", "ms"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => void useAppStore.getState().setVoiceLapPrecision(m)}
                            className={cn(
                              "px-2.5 py-1 text-xs transition-colors",
                              voiceLapPrecision === m
                                ? "bg-primary text-primary-foreground"
                                : "bg-transparent hover:bg-accent",
                            )}
                          >
                            {t(m === "tenth" ? "config.voiceLapTenth" : "config.voiceLapMs")}
                          </button>
                        ))}
                      </div>
                    </div>
</ExpertOnly>
                    <DriverNameRow />
                      </div>
                    </CollapsibleSection>
                    <ExpertOnly>
                    <CollapsibleSection id="announceGroupSpotter" title={t("config.announceGroupSpotter")} desc={t("config.announceGroupSpotterDesc")}>
                      <div className="space-y-2">
<ToggleRow
                      icon={<ArrowLeftRight className="h-4 w-4" />}
                      label={t("config.proximitySpotter")}
                      desc={t("config.proximitySpotterDesc")}
                      tip={t("config.proximitySpotterTip")}
                      checked={proximitySpotter}
                      onChange={(v) => void useAppStore.getState().setProximitySpotter(v)}
                    />
                      </div>
                    </CollapsibleSection>
                    </ExpertOnly>
                    <RadioPresetAndExtras />
                  </div></ExpertOnly>
                )}
                {/* Coach par virage — modes avancés (mêmes réglages que Config V1,
                    gated sur les annonces vocales). Intertitre pour distinguer ce
                    coach déterministe du Coach IA (onglet dédié, LLM). */}
                {cat === "radio" && voiceAnnouncements && stepHead("tips", t("config.coachTipsTitle"), t("config.voiceTabCoachDesc"), t(`config.coachPresence_${coachPresence}`))}
                {tabCoach && voiceAnnouncements && (
                  <div className="space-y-2">
                    {/* Sans titre de groupe : il répétait celui de l'étape (« Conseils de pilotage »). */}
                    <CollapsibleSection id="coachGroupDrive" title="" defaultOpen>
                      <div className="space-y-2">
                    {/* Présence du coach en cartes (comme le choix de la voix). */}
                    <ChoiceCards<CoachPresence>
                      title={t("config.coachPresenceQuestion")}
                      value={coachPresence}
                      onChange={(v) => void useAppStore.getState().setCoachPresence(parsePresence(v))}
                      columns={4}
                      cards={(["discreet", "normal", "present", "auto"] as const).map((p) => ({
                        value: p,
                        title: t(`config.coachPresence_${p}`),
                        desc: t(`config.coachPresenceCard_${p}`),
                      }))}
                    />
                      </div>
                    </CollapsibleSection>
                    {/* « Ce qu'il te dit » pour tous ; « Comment il juge » reste en mode expert. */}
                    <CollapsibleSection id="coachGroupSays" title={t("config.coachGroupSays")} desc={t("config.coachGroupSaysDesc")} defaultOpen>
                      <div className="space-y-2">
                    <ToggleRow
                      icon={<Target className="h-4 w-4" />}
                      label={t("config.coachDrill")}
                      desc={t("config.coachDrillDesc")}
                      tip={t("config.coachDrillTip")}
                      checked={coachDrill}
                      example={t("config.coachEx_drill")}
                      onChange={(v) => void useAppStore.getState().setCoachDrill(v)}
                    />
                    <ToggleRow
                      icon={<Fuel className="h-4 w-4" />}
                      label={t("config.coachStint")}
                      desc={t("config.coachStintDesc")}
                      tip={t("config.coachStintTip")}
                      checked={coachStint}
                      example={t("config.coachEx_stint")}
                      onChange={(v) => void useAppStore.getState().setCoachStint(v)}
                    />
                    <ToggleRow
                      icon={<ShieldAlert className="h-4 w-4" />}
                      label={t("config.coachRisk")}
                      desc={t("config.coachRiskDesc")}
                      tip={t("config.coachRiskTip")}
                      checked={coachRisk}
                      example={t("config.coachEx_risk")}
                      onChange={(v) => void useAppStore.getState().setCoachRisk(v)}
                    />
                    <ToggleRow
                      icon={<CloudSun className="h-4 w-4" />}
                      label={t("config.coachConditionsNote")}
                      desc={t("config.coachConditionsNoteDesc")}
                      tip={t("config.coachConditionsNoteTip")}
                      checked={coachConditionsNote}
                      example={t("config.coachEx_conditionsNote")}
                      onChange={(v) => void useAppStore.getState().setCoachConditionsNote(v)}
                    />
                    <ToggleRow
                      icon={<MessageCircleQuestion className="h-4 w-4" />}
                      label={t("config.coachSilenceNote")}
                      desc={t("config.coachSilenceNoteDesc")}
                      tip={t("config.coachSilenceNoteTip")}
                      checked={coachSilenceNote}
                      example={t("config.coachEx_silenceNote")}
                      onChange={(v) => void useAppStore.getState().setCoachSilenceNote(v)}
                    />
                      </div>
                    </CollapsibleSection>
                    <ExpertOnly>
                    <CollapsibleSection id="coachGroupJudge" title={t("config.coachGroupJudge")} desc={t("config.coachGroupJudgeDesc")} defaultOpen>
                      <div className="space-y-2">
                    <ToggleRow
                      icon={<Flag className="h-4 w-4" />}
                      label={t("config.coachStrictLimits")}
                      desc={t("config.coachStrictLimitsDesc")}
                      tip={t("config.coachStrictLimitsTip")}
                      checked={coachStrictLimits}
                      example={t("config.coachEx_strictLimits")}
                      onChange={(v) => void useAppStore.getState().setCoachStrictLimits(v)}
                    />
                      </div>
                    </CollapsibleSection>
                    </ExpertOnly>
                    <ExpertOnly>
                    <CollapsibleSection id="coachGroupTools" title={t("config.coachGroupTools")} desc={t("config.coachGroupToolsDesc")}>
                      <div className="space-y-2">
                    <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                      <div className="flex min-w-0 items-start gap-2">
                        <Tip content={t("config.coachGhostTip")} side="right">
                          <span className="mt-0.5 shrink-0 cursor-help text-primary">
                            <Upload className="h-4 w-4" />
                          </span>
                        </Tip>
                        <div className="min-w-0">
                          <div className="text-sm font-medium leading-tight">
                            <HelpTip content={t("config.coachGhostTip")}>{t("config.coachGhost")}</HelpTip>
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground/80">
                            {t("config.coachGhostDesc")}
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={ghostBusy}
                        onClick={async () => {
                          const combo = coachComboInfo();
                          if (!combo.track || !combo.carModel) {
                            toast(t("config.ghostNoCombo"));
                            return;
                          }
                          const { open } = await import(
                            "@tauri-apps/plugin-dialog"
                          );
                          const sel = await open({
                            multiple: false,
                            filters: [
                              { name: "Ghost lap", extensions: ["duckdb", "ld"] },
                            ],
                          });
                          if (!sel || typeof sel !== "string") return;
                          setGhostBusy(true);
                          try {
                            const r = await importGhost(sel, {
                              track: combo.track,
                              carModel: combo.carModel,
                              carClass: combo.carClass,
                            });
                            toastSuccess(
                              t("config.ghostImportOk", {
                                corners: r.corners,
                                time: r.lapTime.toFixed(1),
                              }),
                            );
                          } catch {
                            toastError(t("config.ghostImportErr"));
                          } finally {
                            setGhostBusy(false);
                          }
                        }}
                      >
                        {ghostBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        {t("config.ghostImport")}
                      </Button>
                    </div>
                      </div>
                    </CollapsibleSection>
                    </ExpertOnly>
                  </div>
                )}
              </div>
            )}

            {/* ── Coach IA ── */}
            {cat === "coach" && (
              <div>
                {/* Pas de sous-titre « Coach IA » : il répétait l'en-tête de la page. L'ancre reste. */}
                <div id="cfg-ai" className="scroll-mt-20" />
                {aiCoachEnabled && (
                  <>
                    {/* Cartes des fournisseurs configurés (clé par carte), façon harness. */}
                    <AiProvidersPanel />

                    {/* Modèle et test : fournisseur en service, modèle, puis les deux essais dans le
                        même bloc (résultat juste dessous). */}
                    <CollapsibleSection id="aiSecModel" title={t("config.aiSecModel")} defaultOpen>
                      <div className={TALK_GROUP}>
                        <GroupRow label={t(aiVoiceSeparate ? "config.aiProviderAnalysis" : "config.aiProviderActive")} tip={t("config.aiProviderTip")}>
                          {noAiProvider && !aiProviderList.length && !aiCustomProviders.length ? (
                            <span className="text-xs text-muted-foreground">{t("config.aiNoProvider")}</span>
                          ) : (
                            <ProviderTabs
                              value={noAiProvider ? "" : aiProvider}
                              onChange={(v) => {
                                // Fournisseur payant choisi alors que le coach est actif : prévenir des coûts.
                                const st = useAppStore.getState();
                                void (async () => {
                                  if (st.aiCoachEnabled && v !== st.aiProvider && !(await confirmCoachCost(v))) return;
                                  await useAppStore.getState().setAIProvider(v);
                                })();
                              }}
                              ariaLabel={t("config.aiProviderActive")}
                              className="justify-end"
                              // Seuls les fournisseurs CONFIGURÉS sont sélectionnables. La
                              // valeur active hors liste (état hérité) reste affichée.
                              options={[
                                ...(aiProvider &&
                                !noAiProvider &&
                                !aiProviderList.includes(aiProvider) &&
                                !aiCustomProviders.some((d) => d.id === aiProvider)
                                  ? [{ id: aiProvider, name: getProvider(aiProvider)?.name ?? aiProvider }]
                                  : []),
                                ...aiProviderList.map((id) => ({
                                  id,
                                  name: getProvider(id)?.name ?? id,
                                })),
                                ...aiCustomProviders.map((d) => ({
                                  id: d.id,
                                  name: d.name || d.baseUrl,
                                  baseUrl: d.baseUrl,
                                })),
                              ]}
                            />
                          )}
                        </GroupRow>
                        {noAiProvider ? (
                          <p className="text-xs text-muted-foreground">{t("config.aiNoProviderHint")}</p>
                        ) : (
                          <GroupRow
                            label={t(aiVoiceSeparate ? "config.aiModelAnalysis" : "config.aiModel")}
                            sub={aiVoiceSeparate ? t("config.aiAnalysisUse") : undefined}
                            tip={t("config.aiModelTip")}
                          >
                            <AiModelPicker
                              provider={getProvider(aiProvider)}
                              models={aiModels}
                              value={aiModel}
                              onChange={(v) => void useAppStore.getState().setAIModel(v)}
                              onRefresh={() => void refreshAiModels()}
                            />
                          </GroupRow>
                        )}
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {/* « Connexion OK » à côté du bouton ; une erreur, souvent longue
                                (limite gratuite, clé, modèle), s'affiche en entier dessous. */}
                            {aiTestResult?.ok && (
                              <span className="mr-auto inline-flex items-center gap-1 text-xs font-medium text-success">
                                <Check className="h-3.5 w-3.5" />
                                {t("config.aiTestOk")}
                              </span>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1.5"
                              onClick={() => void handleTestAi()}
                              disabled={aiTesting || !aiModelReady || (aiNeedsKey && !aiActiveKey)}
                            >
                              {aiTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                              {t("config.aiTestConnection")}
                            </Button>
                            {/* Lu par la voix de l'ingénieur. */}
                            <Button
                              size="sm"
                              className="h-8 gap-1.5"
                              onClick={() => void handleTestAiFun()}
                              disabled={aiFunTesting || !aiModelReady || (aiNeedsKey && !aiActiveKey)}
                            >
                              {aiFunTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                              {t("config.aiTestFun")}
                            </Button>
                          </div>
                          {aiTestResult && !aiTestResult.ok && (
                            <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm leading-snug text-destructive">
                              {aiTestResult.error}
                            </div>
                          )}
                          {aiFunResult?.text && <AiAnswer text={aiFunResult.text} />}
                          {aiFunResult && !aiFunResult.text && (
                            <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm leading-snug text-destructive">
                              {aiFunResult.error}
                            </div>
                          )}
                        </div>
                      </div>
                    </CollapsibleSection>

                    {/* IA des questions en course : par défaut la même que l'analyse. */}
                    {!noAiProvider && (
                      <ExpertOnly>
                        <CollapsibleSection id="aiSecRace" title={t("config.aiSecRace")} defaultOpen>
                          <div className={TALK_GROUP}>
                            <VoiceCoachConfig />
                          </div>
                        </CollapsibleSection>
                      </ExpertOnly>
                    )}

                    {/* Avancé : instructions du coach (par langue), puis la note sur la clé. */}
                    <ExpertOnly>
                      <CollapsibleSection id="aiSecAdvanced" title={t("config.aiSecAdvanced")} defaultOpen>
                        <div className={TALK_GROUP}>
                          <div>
                            <button
                              type="button"
                              onClick={() => setPromptOpen((v) => !v)}
                              className="flex w-full items-center gap-2 text-left text-sm font-medium"
                            >
                              {t("config.aiPrompt")}
                              <span className="rounded border border-border px-1 text-[10px] uppercase text-muted-foreground">{voiceLangCode}</span>
                              {aiPromptCur && (
                                <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">{t("config.aiPromptCustom")}</span>
                              )}
                              <ChevronDown className={cn("ml-auto h-4 w-4 text-muted-foreground transition-transform", promptOpen && "rotate-180")} />
                            </button>
                            {promptOpen && (
                              <div className="mt-2 space-y-2">
                                <p className="text-xs text-muted-foreground/70">{t("config.aiPromptNote")}</p>
                                <p className="text-xs text-muted-foreground/70">
                                  {t("config.aiPromptVars")}{" "}
                                  {PROMPT_VAR_NAMES.map((v) => (
                                    <code key={v} className="mr-1 rounded bg-muted px-1">{`{{${v}}}`}</code>
                                  ))}
                                </p>
                                <textarea
                                  value={promptDraft}
                                  onChange={(e) => setPromptDraft(e.target.value)}
                                  placeholder={systemPrompt(i18n.language)}
                                  rows={8}
                                  className="w-full rounded-md border border-input bg-background p-2 text-xs font-mono leading-snug focus:outline-none focus:ring-1 focus:ring-ring"
                                />
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  <Button variant="ghost" size="sm" onClick={() => setPromptDraft(systemPrompt(i18n.language))}>
                                    {t("config.aiPromptDefault")}
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={!aiPromptCur && !promptDraft}
                                    onClick={() => {
                                      setPromptDraft("");
                                      void useAppStore.getState().setAISystemPrompt(i18n.language, "");
                                    }}
                                  >
                                    {t("config.aiPromptReset")}
                                  </Button>
                                  <Button
                                    size="sm"
                                    disabled={promptDraft === aiPromptCur}
                                    onClick={() => void useAppStore.getState().setAISystemPrompt(i18n.language, promptDraft)}
                                  >
                                    {t("config.aiPromptSave")}
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                        <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground/80">
                          <Lock className="h-3 w-3 shrink-0" />
                          {t("config.aiKeyNote")}
                        </p>
                      </CollapsibleSection>
                    </ExpertOnly>
                  </>
                )}
              </div>
            )}

            {/* ── Maintenance (+ version / mises à jour) ── */}
            {cat === "advanced" && (
              <div id="cfg-maintenance" className="space-y-2">
                <CollapsibleSection id="maintSecSessions" title={t("config.maintSecSessions")}>
                <ToggleRow
                  icon={<Zap className="h-4 w-4" />}
                  label={t("config.autoIndex")}
                  desc={t("config.autoIndexDesc")}
                  tip={t("config.autoIndexTip")}
                  checked={autoIndex}
                  onChange={(v) => useAppStore.getState().setAutoIndex(v)}
                />
                <ExpertOnly>
                <ToggleRow
                  icon={<Radio className="h-4 w-4" />}
                  label={t("config.restPollOffTrack")}
                  desc={t("config.restPollOffTrackDesc")}
                  tip={t("config.restPollOffTrackTip")}
                  checked={restPollOffTrack}
                  onChange={(v) => useAppStore.getState().setRestPollOffTrack(v)}
                />
                </ExpertOnly>
                <ActionRow
                  icon={<RefreshCw className={cn("h-4 w-4", indexing && "animate-spin")} />}
                  label={t("config.syncDelta")}
                  tip={t("config.syncDeltaTip")}
                  onClick={handleSync}
                  disabled={indexing}
                />
                <ActionRow
                  icon={<Database className="h-4 w-4" />}
                  label={indexing ? t("config.indexing") : t("config.reindex")}
                  tip={t("config.reindexTip")}
                  onClick={handleReindex}
                  disabled={indexing}
                />
                </CollapsibleSection>
                <ExpertOnly>
                <CollapsibleSection id="maintSecCleanup" title={t("config.maintSecCleanup")}>
                <ActionRow
                  icon={<Eraser className="h-4 w-4" />}
                  label={t("config.purgeEmpty")}
                  tip={t("config.purgeEmptyTip")}
                  badge={
                    emptyGlobal != null && emptyGlobal > 0
                      ? String(emptyGlobal)
                      : undefined
                  }
                  onClick={() => handlePurge("global")}
                  disabled={indexing}
                />
                <ActionRow
                  icon={<Eraser className="h-4 w-4" />}
                  label={t("config.purgeEmptyPlayer")}
                  tip={t("config.purgeEmptyPlayerTip")}
                  badge={
                    emptyPlayer != null && emptyPlayer > 0
                      ? String(emptyPlayer)
                      : undefined
                  }
                  onClick={() => handlePurge("player")}
                  disabled={indexing}
                />
                <ActionRow
                  icon={<Trash2 className="h-4 w-4" />}
                  label={t("config.clearCache")}
                  tip={t("config.clearCacheTip")}
                  onClick={handleClearCache}
                  disabled={indexing}
                />
                {/* Mode dev uniquement : rejouer l'assistant de première configuration. */}
                {import.meta.env.DEV && (
                  <ActionRow
                    icon={<Sparkles className="h-4 w-4" />}
                    label={t("config.replayOnboarding")}
                    tip={t("config.replayOnboardingTip")}
                    onClick={() => useAppStore.getState().replayOnboarding()}
                    disabled={indexing}
                  />
                )}
                </CollapsibleSection>
                </ExpertOnly>

                {maintMsg && (
                  <div className="text-xs text-success bg-success/5 px-2.5 py-1.5 rounded-md mt-0.5">
                    {maintMsg}
                  </div>
                )}

                {indexReport && (
                  <div className="text-xs text-muted-foreground px-2.5 py-2 bg-muted/30 rounded-md space-y-1 mt-0.5">
                    <div className="flex items-center gap-1.5">
                      <Database className="h-3 w-3" />
                      <span>
                        {t("config.filesScanned", {
                          count: indexReport.files_scanned,
                        })}
                      </span>
                    </div>
                    <div className="pl-[22px] space-x-2">
                      <span>{t("config.filesAdded", { count: indexReport.added })}</span>
                      <span>
                        {t("config.filesUpdated", { count: indexReport.updated })}
                      </span>
                      <span>
                        {t("config.filesRemoved", { count: indexReport.removed })}
                      </span>
                    </div>
                    <div className="pl-[22px]">
                      {t("config.sessionsCreated", {
                        count: indexReport.sessions_created,
                      })}
                    </div>
                    {indexReport.errors.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-destructive">
                          {t("config.errors", { count: indexReport.errors.length })}
                        </div>
                        <div className="font-mono text-micro text-destructive/80 max-h-24 overflow-y-auto space-y-0.5 pl-[22px]">
                          {indexReport.errors.slice(0, 5).map((e, i) => (
                            <div key={i} className="truncate">
                              {e}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Diagnostic : PC (lecture seule), rapport de bug, captures et rejeu (ex-menu Outils & diagnostic). */}
                <div id="cfg-tools">
                <CollapsibleSection id="diagTitle" title={t("config.diagTitle")}>
                  <ToolsSettings part="diag" />
                  <DiagnosticsRows basic={simple}>
                  {/* Enregistrement de session pour le coach (était dans Conseils de pilotage › Outils) :
                      dans le bloc des captures, même cadre. */}
                  <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <Tip content={t("config.coachRecordTip")} side="right">
                        <span className="mt-0.5 shrink-0 cursor-help text-primary">
                          <Disc className="h-4 w-4" />
                        </span>
                      </Tip>
                      <div className="min-w-0">
                        <div className="text-sm font-medium leading-tight">
                          <HelpTip content={t("config.coachRecordTip")}>{t("config.coachRecord")}</HelpTip>
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground/80">
                          {recBusy
                            ? t("config.coachRecordRunning", { n: recFrames })
                            : t("config.coachRecordDesc")}
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={recBusy ? "destructive" : "outline"}
                      onClick={async () => {
                        if (recBusy) {
                          const combo = coachComboInfo();
                          const label =
                            `${combo.track || "session"}-${combo.carModel || ""}`.trim();
                          try {
                            const path = await stopCorpusRecording(label);
                            setRecBusy(false);
                            setRecFrames(0);
                            if (path) toastSuccess(t("config.coachRecordSaved", { path }));
                            else toast(t("config.coachRecordEmpty"));
                          } catch (e) {
                            setRecBusy(false);
                            setRecFrames(0);
                            toastError(String(e));
                          }
                          return;
                        }
                        await startCorpusRecording();
                        setRecBusy(true);
                      }}
                    >
                      {recBusy ? (
                        <Square className="h-3.5 w-3.5" />
                      ) : (
                        <Disc className="h-3.5 w-3.5" />
                      )}
                      {recBusy
                        ? t("config.coachRecordStop")
                        : t("config.coachRecordStart")}
                    </Button>
                  </div>
                  </DiagnosticsRows>
                </CollapsibleSection>
                </div>
                {/* Outils réservés au développement (banc de rejeu de l'ingénieur) : version de dev seulement. */}
                {import.meta.env.DEV && (
                  <CollapsibleSection id="devTools" title={t("config.devTools")} desc={t("config.devToolsDesc")}>
                    <ReplayBenchPanel />
                  </CollapsibleSection>
                )}
                <CollapsibleSection id="maintSecUpdates" title={t("config.maintSecUpdates")}>
                <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
                  <span className="text-sm font-medium">{t("config.version")}</span>
                  <span className="font-mono text-sm font-semibold text-primary">
                    v{appVersion}
                  </span>
                </div>
                <ToggleRow
                  icon={<RefreshCw className="h-4 w-4" />}
                  label={t("config.autoUpdate")}
                  desc={t("config.autoUpdateDesc")}
                  tip={t("config.autoUpdateTip")}
                  checked={autoUpdate}
                  onChange={(v) => useAppStore.getState().setAutoUpdate(v)}
                />
                <ActionRow
                  icon={updateStatus === "checking" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  label={t("updater.checkButton")}
                  disabled={updateStatus === "checking"}
                  onClick={async () => {
                    setUpdateStatus("checking");
                    try {
                      const upd = await checkForUpdate();
                      if (upd) {
                        setUpdateStatus("available");
                        import("@tauri-apps/api/event").then(({ emit }) =>
                          emit("tray-check-update"),
                        );
                      } else {
                        setUpdateStatus("uptodate");
                        setTimeout(() => setUpdateStatus("idle"), 5000);
                      }
                    } catch {
                      setUpdateStatus("error");
                      setTimeout(() => setUpdateStatus("idle"), 5000);
                    }
                  }}
                />
                </CollapsibleSection>
                {updateStatus === "uptodate" && (
                  <p className="flex items-center gap-1.5 px-1 text-xs text-success">
                    <Check className="h-3 w-3" />
                    {t("updater.upToDate")}
                  </p>
                )}
                {updateStatus === "error" && (
                  <p className="flex items-center gap-1.5 px-1 text-xs text-destructive">
                    <AlertTriangle className="h-3 w-3" />
                    {t("updater.error")}
                  </p>
                )}
              </div>
            )}

            {/* ── Setups : son propre menu (ex-menu « Atelier », puis section d'Affichage) ── */}
            {cat === "setups" && (
              <div id="cfg-setups">
                <LabSettings />
              </div>
            )}

            {/* ── Partager : communauté ── */}
            {cat === "share" && (
              <div className="space-y-2">
                <PageSection id="cfg-community" title={t("config.community")} />
                <CommunitySettings />
              </div>
            )}

            {/* ── Régie tablette : son propre menu ── */}
            {cat === "regie" && <RegieSettings />}

            {/* ── Crédits : leur propre menu ── */}
            {cat === "credits" && (
              <div id="cfg-credits" className="space-y-2" role="region" aria-label={t("config.credits")}>
                <div className="divide-y divide-border rounded-md border border-border">
                  {CREDIT_SOURCES.map((c) => (
                    <CreditRow
                      key={c.name}
                      name={c.name}
                      role={t(`config.${c.roleKey}`)}
                      url={c.url}
                    />
                  ))}
                </div>
                <p className="px-1 pt-1 text-[11px] leading-snug text-muted-foreground/70">
                  {t("config.creditsNote")}
                </p>
                <section className="rounded-md border border-border bg-muted/30 p-3" aria-labelledby="cfg-community-thanks">
                  <h3 id="cfg-community-thanks" className={TITLE_PANEL}>{t("config.creditsCommunityTitle")}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t("config.creditsCommunityThanks")}</p>
                </section>
              </div>
            )}
            {/* « Plus de réglages » : les réglages fins de la page, repliés par défaut. */}
            {/* Voix coupée : la page Ingénieur radio n'a pas de réglage fin à montrer. */}
            {CATS_WITH_MORE.includes(cat) && !(cat === "radio" && !voiceAnnouncements) && (
              <button
                type="button"
                onClick={() => toggleMore(cat, !moreOpen[cat])}
                aria-expanded={!!moreOpen[cat]}
                className="mt-6 flex w-full items-center justify-between gap-3 rounded-md border border-dashed border-border px-3 py-2.5 text-left hover:bg-accent/40"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {t(moreOpen[cat] ? "config.lessSettings" : "config.moreSettings")}
                  </span>
                  <span className="block text-xs text-muted-foreground">{t(`config.moreSettingsDesc_${cat}`)}</span>
                </span>
                <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", moreOpen[cat] && "rotate-180")} />
              </button>
            )}
            </div>
          </section>
          </SimpleCtx.Provider>
        </div>
      </Card>

      {showConfirm && (
        <Modal label={t("config.reindexConfirmTitle")} onClose={() => setShowConfirm(false)} className="p-4">
          <ModalCard size="sm">
            <ModalHeader icon={AlertTriangle} title={t("config.reindexConfirmTitle")} onClose={() => setShowConfirm(false)} />
            <ModalBody>
              <p className="text-sm text-muted-foreground">
                {t("config.reindexConfirmText")}
              </p>
            </ModalBody>
            <ModalFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowConfirm(false)}
                >
                  {t("config.cancel")}
                </Button>
                <Button size="sm" className="gap-1.5" onClick={confirmSave}>
                  <Save className="h-3.5 w-3.5" />
                  {t("config.confirm")}
                </Button>
            </ModalFooter>
          </ModalCard>
        </Modal>
      )}

      {engineerGuideOpen && <EngineerGuide onClose={() => setEngineerGuideOpen(false)} />}
      {voiceModalOpen && (
        <VoiceMessagesModal onClose={() => setVoiceModalOpen(false)} />
      )}
      {voiceIntroOpen && (
        <VoiceIntroModal
          onClose={() => setVoiceIntroOpen(false)}
          onInstalled={() => setAssetsVersion((v) => v + 1)}
        />
      )}
      {spotterCmdModalOpen && (
        <SpotterCommandsModal onClose={() => setSpotterCmdModalOpen(false)} />
      )}
      {aiHelpOpen && <CoachGuide onClose={() => setAiHelpOpen(false)} />}
    </div>
  );
}

/** Ligne de crédit : nom (lien optionnel) + rôle. */
function CreditRow({
  name,
  role,
  url,
}: {
  name: string;
  role: string;
  url?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:text-primary hover:underline"
        >
          {name}
          <ExternalLink className="h-3 w-3 opacity-60" />
        </a>
      ) : (
        <span className="font-medium">{name}</span>
      )}
      <span className="text-right text-xs text-muted-foreground">{role}</span>
    </div>
  );
}

/** Liste repliée par défaut : une ligne de résumé et « Modifier » ; les lignes restent dans
 *  la page (masquées) pour que la recherche les trouve et ouvre la liste. */
function FoldList({
  id,
  open,
  onToggle,
  summary,
  children,
  unfolded = false,
}: {
  id: string;
  open: boolean;
  onToggle: () => void;
  summary: string;
  children: React.ReactNode;
  /** Vrai : la liste s'affiche telle quelle, sans ligne de résumé. */
  unfolded?: boolean;
}) {
  const { t } = useTranslation();
  if (unfolded) return <>{children}</>;
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="cfg-row cfg-fold-head flex w-full items-center justify-between gap-4 rounded-md border border-border bg-muted/60 p-3 text-left hover:bg-muted"
      >
        <span className="text-sm text-muted-foreground">{summary}</span>
        <span className="flex items-center gap-1 text-xs font-medium text-primary">
          {open ? t("config.listClose") : t("config.listEdit")}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </span>
      </button>
      <div data-fold={id} hidden={!open} className="cfg-fold-body">
        {children}
      </div>
    </>
  );
}

function SettingRow({
  icon,
  label,
  desc,
  tip,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  desc?: string;
  tip?: string;
  children: React.ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="cfg-row flex items-center justify-between gap-4 rounded-md border border-border p-3">
      <div className="flex min-w-0 items-start gap-2.5">
        {tip ? (
          <Tip content={tip} side="right">
            <span className="cfg-icon mt-0.5 shrink-0 cursor-help text-primary">{icon}</span>
          </Tip>
        ) : (
          <span className="cfg-icon mt-0.5 shrink-0 text-primary">{icon}</span>
        )}
        <div className="min-w-0 space-y-0.5">
          <div id={labelId} className="text-sm font-medium">
            <HelpTip content={tip ?? desc}>{label}</HelpTip>
          </div>
          {desc && <div className="cfg-desc text-xs text-muted-foreground">{desc}</div>}
        </div>
      </div>
      {/* Contrôle quelconque (liste, raccourci, bouton…) : le groupe porte le nom de la ligne. */}
      <div role="group" aria-labelledby={labelId} className="contents">
        {children}
      </div>
    </div>
  );
}

/** Sections repliées / ouvertes par l'utilisateur, retenues sur ce PC (clé = `id`). */
const SECTION_OPEN_KEY = "lmu-config-sections";
function readSectionsOpen(): Record<string, boolean> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SECTION_OPEN_KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/** Bloc à titre repliable (ex. « Modules du menu »). Avec un `id`, l'état choisi
 *  (ouvert / replié) est retenu d'une visite à l'autre ; `defaultOpen` sert tant que
 *  l'utilisateur n'a rien choisi. `action` : bouton placé à droite du titre. */
function CollapsibleSection({
  id,
  title,
  desc,
  action,
  defaultOpen = false,
  children,
}: {
  id?: string;
  title: string;
  desc?: string;
  action?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(() => {
    const saved = id ? readSectionsOpen()[id] : undefined;
    return typeof saved === "boolean" ? saved : defaultOpen;
  });
  // Une page = une colonne : plus de dépliants, le contenu suit son intertitre.
  const flat = true;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!id) return;
    try {
      localStorage.setItem(SECTION_OPEN_KEY, JSON.stringify({ ...readSectionsOpen(), [id]: next }));
    } catch {
      /* stockage indisponible : l'état vaut pour cette visite */
    }
  };
  // Menu simplifié : rien à déplier, le contenu est affiché sous un simple intertitre.
  if (flat) {
    return (
      <div className={cn("space-y-2", (title || action) && "pt-3")}>
        {(title || action) && (
        <div className="flex items-center justify-between gap-2">
          <div className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">{title}</div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
        )}
        {children}
      </div>
    );
  }
  return (
    <div className="rounded-md border border-border">
      <div className="flex items-start gap-2 p-3">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
        >
          <ChevronDown className={cn("mt-0.5 h-4 w-4 shrink-0 text-primary transition-transform", !open && "-rotate-90")} />
          <div className="min-w-0">
            <div className="text-sm font-semibold">{title}</div>
            {desc && <div className="text-xs text-muted-foreground">{desc}</div>}
          </div>
        </button>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {open && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

function ActionRow({
  icon,
  label,
  onClick,
  disabled,
  badge,
  destructive,
  tip,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  badge?: string;
  destructive?: boolean;
  tip?: string;
}) {
  const btn = (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "cfg-row flex w-full items-center gap-2.5 rounded-md border p-3 text-left text-sm font-medium transition-colors",
        destructive
          ? "border-destructive/30 text-destructive hover:bg-destructive/10"
          : "border-border text-foreground hover:bg-accent/40",
        disabled && "opacity-50 cursor-not-allowed",
      )}
    >
      <span
        className={cn("shrink-0", destructive ? "text-destructive/70" : "text-primary")}
      >
        {icon}
      </span>
      {label}
      {badge && (
        <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-micro font-mono font-semibold text-muted-foreground">
          {badge}
        </span>
      )}
      {/* L'icône de gauche est masquée en Config : la flèche dit que la ligne est un bouton. */}
      <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground", !badge && "ml-auto")} />
    </button>
  );

  if (!tip) return btn;
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent side="right" className="max-w-xs">
        {tip}
      </TooltipContent>
    </Tooltip>
  );
}
