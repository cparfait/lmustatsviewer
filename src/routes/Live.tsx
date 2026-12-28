import { fmtUnit, unitName, unitNum } from "@/lib/units";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Radio as RadioIcon } from "lucide-react";
import { RadioReviewModal } from "@/components/RadioReviewModal";
import { gameForecast, restStatus } from "@/lib/lmuRest";
import { trackPaths, pathOf, pathOfRuns, sectorPolylines, nearestIndex, fitTransform, heatSegments, type Pt } from "@/lib/trackMapGeom";
import { BUCKET_M, LiveHeat, deltaColor, miniDuel, speedColor } from "@/lib/liveHeat";
import { CornerLabels } from "@/components/CornerLabels";
import { isSectorYellow } from "@/lib/sectorFlags";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { usePageState } from "@/lib/usePageState";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import {
  isTauri,
  live as liveApi,
  system as systemApi,
  type LiveData,
  type LiveStanding,
  type LiveWheel,
} from "@/lib/api";
import { invoke } from "@tauri-apps/api/core";
import type { UnlistenFn } from "@tauri-apps/api/event";
import {
  ArrowLeft,
  Moon,
  Sun,
  Flag,
  Fuel,
  Cloud,
  Thermometer,
  Wind,
  Droplets,
  Maximize,
  WifiOff,
  Loader2,
  Gauge as GaugeIcon,
  AlertTriangle,
  Download,
  FolderOpen,
  CheckCircle2,
  Copy,
  Check,
  PauseCircle,
  Settings2,
  Play,
  HelpCircle,
  Volume2,
  VolumeX,
  Tablet,
  X,
} from "lucide-react";
import { useAppStore } from "@/stores/app";
import { useLmuRunning } from "@/stores/lmuRunning";
import { Header } from "@/components/layout/Header";
import { WindowDragStrip } from "@/components/layout/WindowControls";

import { LiveCoachPanel } from "@/components/AICoachPanel";
import { CornerComparePanel } from "@/components/CornerComparePanel";
import { COLOR_SCHEMES, useTheme } from "@/stores/theme";
import { ClassBadge } from "@/components/ClassBadge";
import { TrackFlag } from "@/components/TrackFlag";
import { classLabel, classSolidColor, liveClassColor, liveClassKey } from "@/lib/staticData";
import { toast, toastSuccess, toastError, confirmDialog } from "@/stores/dialogs";
import { computeStrategy, type StrategySnapshot, lapsBehindLeader } from "@/lib/strategy";
import { playerClassPosition } from "@/lib/livePosition";
import { flagFromPhase, type FlagKind } from "@/lib/engineer/useRaceEngineer";
import type { Tr } from "@/i18n";
import { IncidentDots } from "@/components/IncidentDots";
import { BriefingPanel } from "@/components/BriefingPanel";
import { FixedSetupBanner } from "@/components/FixedSetupBanner";
import { LoadedSetupBadge } from "@/components/LoadedSetupBadge";
import { SessionMultipliersBadge } from "@/components/SessionMultipliersBadge";
import { useStepLabelLearning } from "@/lib/useStepLabelLearning";
import { TITLE_PAGE, TITLE_PANEL } from "@/lib/titles";

/**
 * Estimation « carburant pour finir » :
 *  - tours restants : `max_laps - tours du joueur` (course au nombre de tours),
 *    sinon estimés depuis le temps restant (`end_et - session_time`) / temps au tour
 *    pour les courses au temps (endurance), + 1 tour entamé au drapeau.
 *  - carburant nécessaire = tours restants × conso moyenne.
 *  - à ajouter = nécessaire − réservoir actuel (négatif ⇒ surplus).
 * Renvoie `null` si non calculable (pas de conso, ou tours restants inconnus).
 */
/** Couleur de la position au général : or / argent / bronze sur le podium. */
function podiumColor(position: number): string {
  if (position === 1) return "text-yellow-400";
  if (position === 2) return "text-slate-300";
  if (position === 3) return "text-amber-600";
  return "text-foreground";
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtLap(s: number): string {
  if (!s || s <= 0 || !isFinite(s)) return "—:——.———";
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(3).padStart(6, "0")}`;
}
function fmtSec(s: number): string {
  if (!s || s <= 0 || !isFinite(s)) return "——.———";
  return s.toFixed(3);
}
function fmtGap(behind: number, lapsBehind: number, t: Tr): string {
  if (lapsBehind > 0) return t("live.gapLaps", { count: lapsBehind });
  if (behind > 0) return `+${behind.toFixed(3)}`;
  return "—";
}

/** Libellé localisé du type de session rF2 (0 test, 1-4 essais, …). */
function sessionLabel(s: number, t: Tr): string {
  if (s === 0) return t("live.sessTest");
  if (s >= 1 && s <= 4) return t("live.sessPractice");
  if (s >= 5 && s <= 8) return t("live.sessQualifying");
  if (s === 9) return t("live.sessWarmup");
  if (s >= 10) return t("live.sessRace");
  return t("live.sessSession");
}

function fmtClock(sec: number): string {
  if (sec <= 0) return "0:00";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const p = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}

function pct(v: number, signed = false): string {
  return signed
    ? `${v >= 0 ? "+" : ""}${Math.round(v * 100)}%`
    : `${Math.round(v * 100)}%`;
}

// ── Composant racine ─────────────────────────────────────────────────────────

// Invite « voix manquante » affichée au plus une fois par session d'app.
let voiceDlHintShown = false;

export function Live() {
  const [data, setData] = useState<LiveData | null>(null);
  const lastGood = useRef<LiveData | null>(null);
  const [starting, setStarting] = useState(true);
  // null = vérification en cours, true/false = résultat
  const [pluginInstalled, setPluginInstalled] = useState<boolean | null>(null);
  // Activation dans CustomPluginVariables.JSON : false = DLL là mais désactivée.
  const [pluginEnabled, setPluginEnabled] = useState<boolean | null>(null);
  const lmuPath = useAppStore((s) => s.lmuPath);
  const voiceAnnouncements = useAppStore((s) => s.voiceAnnouncements);
  const { t, i18n } = useTranslation();

  // Les annonces vocales live sont portées par `RaceEngineerHost` (App.tsx) :
  // actives sur toutes les pages, pas seulement ici.

  // Les voix neuronales ne sont plus bundlées : si celle de la langue active
  // manque (premier lancement, ou après mise à jour), oriente une fois vers
  // Config → Audio / Voix. En attendant, rien n'est dit (plus de voix Windows, D-81).
  useEffect(() => {
    if (voiceDlHintShown || !voiceAnnouncements || !isTauri()) return;
    invoke<boolean>("tts_available", { lang: i18n.language })
      .then((ok) => {
        if (!ok && !voiceDlHintShown) {
          voiceDlHintShown = true;
          toast(t("live.voiceDlHint"));
        }
      })
      .catch(() => {});
  }, [voiceAnnouncements, i18n.language, t]);

  // Présence + activation du plugin. Relu au montage et après chaque action du
  // guide (installation, activation), sinon l'écran ne montre jamais le résultat.
  const refreshPluginState = useCallback(() => {
    systemApi
      .checkPluginInstalled(lmuPath)
      .then(setPluginInstalled)
      .catch(() => setPluginInstalled(null));
    systemApi
      .checkPluginEnabled(lmuPath)
      .then(setPluginEnabled)
      .catch(() => setPluginEnabled(null));
  }, [lmuPath]);

  useEffect(() => {
    refreshPluginState();
  }, [refreshPluginState]);

  useEffect(() => {
    let unlisten: UnlistenFn | null = null;
    let cancelled = false;
    // `polling` : le compteur de consommateurs côté Rust n'est relâché que si on
    // l'a réellement incrémenté. Sans ce garde, un démontage pendant l'attente
    // de `startPolling` faisait partir le `stopPolling` AVANT l'enregistrement
    // → consommateur fantôme et thread de polling qui ne s'arrête plus jamais.
    let polling = false;
    (async () => {
      try {
        const fn = await liveApi.onData((d) => {
          if (!cancelled) setData(d);
        });
        // Démonté pendant l'abonnement → on se désabonne immédiatement, sinon le
        // listener `live-data` fuite à chaque aller-retour sur la page.
        if (cancelled) fn();
        else unlisten = fn;

        await liveApi.startPolling();
        polling = true;
        if (cancelled) {
          polling = false;
          liveApi.stopPolling().catch(() => {});
        }
      } catch {
        /* hors Tauri */
      } finally {
        if (!cancelled) setStarting(false);
      }
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
      if (polling) liveApi.stopPolling().catch(() => {});
    };
  }, []);

  // Horloge figée alors que le jeu n'est plus lancé : c'est un jeu fermé, pas une pause
  // (la mémoire partagée garde sa dernière image). « Pas lancé » et « en pause » ont
  // chacun leur écran et leur texte (demande de Cris, 2026-12-13).
  const lmuRunning = useLmuRunning();
  const gameClosed = isTauri() && !lmuRunning && (data?.paused ?? false) && !data?.game_replay;
  const connected = (data?.connected ?? false) && !gameClosed;
  const paused = (data?.paused ?? false) && !gameClosed;
  const session = data?.session ?? null;
  // session != null ⟺ begin != 0 (session active) ET n_vehicles > 0 (garanti par le Rust).
  // On n'exige plus session_time > 0 : m_current_et peut être 0 en phase de grille/formation.
  const inSession = connected && !!session;
  // Libellés des crans (« P3 », « 50 kW ») appris depuis le garage déjà lu par l'app.
  useStepLabelLearning(inSession ? data : null);

  // Dernier instantané « en session » : on le garde pour continuer d'afficher le
  // tableau de bord (figé, sous un filigrane d'état) pendant les pauses / fins de
  // course — sinon un écran d'info masquerait toutes les infos.
  if (inSession && data) lastGood.current = data;
  const frozen = lastGood.current;

  if (!data && starting)
    return <InfoScreen kind="connecting" pluginInstalled={pluginInstalled} lmuPath={lmuPath} />;

  if (inSession) return <Dashboard data={data!} />;

  // Hors session mais on a déjà eu des données → dashboard figé + filigrane.
  if (frozen) {
    const overlay: OverlayKind = !connected ? "no-game" : paused ? "paused" : "no-session";
    return <Dashboard data={frozen} overlay={overlay} />;
  }

  // Jamais eu de session dans cette visite → écrans d'information classiques.
  if (!connected)
    return (
      <InfoScreen
        kind="no-game"
        pluginInstalled={pluginInstalled}
        pluginEnabled={pluginEnabled}
        lmuPath={lmuPath}
        onPluginChanged={refreshPluginState}
      />
    );
  if (paused)
    return (
      <InfoScreen
        kind="paused"
        pluginInstalled={pluginInstalled}
        lmuPath={lmuPath}
        onPluginChanged={refreshPluginState}
      />
    );
  return (
    <InfoScreen
      kind="no-session"
      pluginInstalled={pluginInstalled}
      lmuPath={lmuPath}
      source={data?.diag?.source ?? ""}
      onPluginChanged={refreshPluginState}
    />
  );
}

type OverlayKind = "paused" | "no-session" | "no-game";

// ── Écran d'information (jeu non lancé / pas de session) ─────────────────────

/**
 * Données à zéro pour l'aperçu : le vrai `Dashboard` est rendu derrière la
 * modale, avec les mêmes composants et les mêmes jetons de thème que le direct.
 * Seuls des exemplaires anonymes remplissent le classement, pour ne pas montrer
 * la page vide.
 */
const PREVIEW_WHEEL: LiveWheel = {
  temp: 0,
  temp3: [0, 0, 0],
  inner_temp: 0,
  wear: 1,
  brake_temp: 0,
  pressure: 0,
  camber: 0,
  grip_fract: 1,
  surface: 0,
  flat: false,
  detached: false,
  rotation: 0,
  lat_patch_vel: 0,
  long_patch_vel: 0,
  slip_ratio: 0,
};

function previewStanding(position: number): LiveStanding {
  return {
    position,
    class_position: position,
    driver: "",
    vehicle_name: "",
    vehicle_class: "GT3",
    last_lap_time: 0,
    best_lap_time: 0,
    time_behind_leader: 0,
    laps_behind_leader: 0,
    time_behind_next: 0,
    is_player: false,
    in_pits: false,
    current_sector: 0,
    last_s1: 0,
    last_s2: 0,
    last_s3: 0,
    is_class_best_lap: false,
    is_class_best_s1: false,
    is_class_best_s2: false,
    is_class_best_s3: false,
    total_laps: 0,
    num_pitstops: 0,
    num_penalties: 0,
    pos_x: 0,
    pos_z: 0,
    finish_status: 0,
    lap_dist: 0,
  };
}

const PREVIEW_LIVE: LiveData = {
  connected: true,
  paused: false,
  telemetry: {
    gear: 0,
    max_gears: 6,
    rpm: 0,
    max_rpm: 8000,
    speed_kmh: 0,
    lap_dist: 0,
    lap_dist_est: 0,
    throttle: 0,
    brake: 0,
    steering: 0,
    clutch: 0,
    fuel: 0,
    fuel_capacity: 100,
    fuel_consumption: 0,
    fuel_laps_remaining: 0,
    water_temp: 0,
    oil_temp: 0,
    engine_torque: 0,
    turbo_boost: 0,
    rear_brake_bias: 0,
    speed_limiter: false,
    headlights: false,
    overheating: false,
    anti_stall: false,
    front_flap: false,
    rear_flap: false,
    front_compound: "",
    rear_compound: "",
    g_long: 0,
    g_lat: 0,
    g_vert: 0,
    last_impact_magnitude: 0,
    damage_total: 0,
    damage_zones: [],
    wheels: [PREVIEW_WHEEL, PREVIEW_WHEEL, PREVIEW_WHEEL, PREVIEW_WHEEL],
  },
  player: {
    driver: "—",
    vehicle: "—",
    position: 14,
    last_lap_time: 0,
    best_lap_time: 0,
    current_lap_time: 0,
    last_sectors: [0, 0, 0],
    best_sectors: [0, 0, 0],
    lap_delta: 0,
    total_laps: 0,
    num_pitstops: 0,
    num_penalties: 0,
    pit_state: 0,
    flag: 0,
    finish_status: 0,
  },
  session: {
    track: "Circuit of the Americas",
    session: 1,
    session_time: 0,
    end_et: 0,
    max_laps: 0,
    num_vehicles: 17,
    track_length: 0,
    game_phase: 5,
  },
  standings: Array.from({ length: 8 }, (_, i) => previewStanding(i + 1)),
  weather: {
    air_temp: 22,
    track_temp: 25,
    wind_speed: 0,
    wind_dir_deg: 0,
    rain: 0,
    path_wetness_avg: 0,
    path_wetness_max: 0,
  },
  flags: { game_phase: 5, yellow_flag_state: 0, sector_flags: [0, 0, 0] },
  extended: {
    tc: 0,
    abs: 0,
    tc_max: 0,
    abs_max: 0,
    tc_slip: 0,
    tc_slip_max: 0,
    tc_cut: 0,
    tc_cut_max: 0,
    motor_map: 0,
    virtual_energy: 0,
    state_of_charge: 0,
    regen: 0,
    battery_charge: 0,
    boost_state: 0,
    lift_coast: 0,
    track_limits: 0,
    track_limits_per_penalty: 0,
    gap_ahead: 0,
    gap_behind: 0,
    stability_control: 0,
    auto_shift: 0,
    auto_clutch: 0,
    fuel_mult: 1,
    tire_mult: 1,
    pit_speed_limit: 60,
    status_message: "",
    damage_max_impact: 0,
    damage_accum_impact: 0,
    game_version: "",
  },
  track_layout: null,
  track_points: [],
  track_dists: [],
};

function InfoScreen({
  kind,
  pluginInstalled,
  pluginEnabled = null,
  lmuPath,
  source = "",
  onPluginChanged,
}: {
  kind: "connecting" | "no-game" | "no-session" | "paused";
  pluginInstalled: boolean | null;
  /** false = DLL présente mais désactivée dans le jeu ; null = inconnu. */
  pluginEnabled?: boolean | null;
  lmuPath: string;
  /** Source du direct : « native » = le plugin n'a pas été chargé par ce lancement. */
  source?: "plugin" | "native" | "";
  /** Relit l'état du plugin après une installation ou une activation. */
  onPluginChanged?: () => void;
}) {
  // DLL là mais désactivée : même traitement qu'absente (guide ouvert d'office).
  const pluginDisabled = pluginInstalled === true && pluginEnabled === false;
  const pluginProblem = pluginInstalled === false || pluginDisabled;
  const { t } = useTranslation();
  // Tutoriel d'installation : auto-déployé si plugin absent, sinon accessible
  // à la demande (lien) sur tous les écrans d'information.
  const [showTuto, setShowTuto] = useState(false);
  // Tuto ouvert d'office (plugin absent) puis fermé : ne pas le rouvrir tout seul.
  const [tutoClosed, setTutoClosed] = useState(false);
  const [launching, setLaunching] = useState(false);
  // Partagé avec l'en-tête : passé au vert dès que le jeu tourne, même si le
  // direct n'a pas encore reçu de données.
  const lmuRunning = useLmuRunning();
  const cfg = {
    connecting: {
      icon: <Loader2 className="h-12 w-12 animate-spin text-primary" />,
      title: t("live.connecting"),
      text: t("live.infoConnectingText"),
    },
    "no-game": {
      // Icône compacte du bandeau ; l'illustration est dans le corps de la modale.
      icon: pluginProblem ? (
        <AlertTriangle className="h-12 w-12 text-amber-400" />
      ) : (
        <WifiOff className="h-12 w-12" />
      ),
      // Jeu lancé mais aucune donnée : le titre ne peut plus dire « pas lancé ».
      title: lmuRunning
        ? t("live.infoGameStartingTitle")
        : pluginInstalled === false
          ? t("live.pluginMissingTitle")
          : pluginDisabled
            ? t("live.pluginDisabledTitle")
            : t("live.infoNoGameTitle"),
      text: lmuRunning
        ? t("live.infoGameStartingText")
        : pluginInstalled === false
          ? t("live.pluginMissingText")
          : pluginDisabled
            ? t("live.pluginDisabledText")
            : // Plugin installé et activé : ne plus laisser croire qu'il manque.
              t("live.noSimHintReady"),
    },
    "no-session": {
      icon: <Flag className="h-12 w-12 text-yellow-500" />,
      title: t("live.infoNoSessionTitle"),
      // Phrase d'accroche courte ; les étapes et l'avertissement plugin suivent
      // dans le corps, pour être explicites.
      text: t("live.infoNoSessionLead"),
    },
    paused: {
      icon: <PauseCircle className="h-12 w-12 text-primary" />,
      title: t("live.infoPausedTitle"),
      text: t("live.infoPausedText"),
    },
  }[kind];

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground">
      {/* Menu de navigation : hors session active, on garde l'accès à l'app
          (sinon l'écran d'info plein écran bloquait toute navigation). */}
      <Header />
      <div className="relative flex-1 overflow-hidden">
      {/* Aperçu du direct en fond (jeu fermé ou sans séance) : on montre la page
          avant d'y être, et l'aperçu suit le thème actif. */}
      {(kind === "no-game" || kind === "no-session") && (
        <>
          <div className="pointer-events-none absolute inset-0 select-none overflow-hidden opacity-70 blur-[1px]">
            <Dashboard data={PREVIEW_LIVE} hideFlagHalo />
          </div>
          <div className="pointer-events-none absolute inset-0 bg-background/40" />
        </>
      )}
      {/* `absolute inset-0` : garantit le centrage vertical même si le parent
          n'a pas de hauteur explicite (sinon la carte restait collée en haut). */}
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 overflow-y-auto select-none px-4 py-8">
      {/* Explication ouverte à la demande : elle prend toute la place, sans l'en-tête. */}
      {!showTuto && (
        // Carte « modale » posée au centre : l'écran vide devient un bloc lisible
        // au lieu d'un texte flottant sur le fond.
        <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-card shadow-[0_30px_70px_-10px_rgba(0,0,0,0.6)] ring-2 ring-primary">
          {/* En-tête sobre (comme les titres de section) : petite icône, titre en police « garage ». */}
          <div className="flex items-center gap-2.5 border-b border-border bg-muted px-5 py-3.5 [&_svg]:h-5 [&_svg]:w-5">
            {cfg.icon}
            <h2 className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide">{cfg.title}</h2>
          </div>

          <div className="space-y-3 px-5 py-5 sm:px-6">
            <p className="text-center text-base leading-relaxed text-muted-foreground">
              {cfg.text}
            </p>
            {kind === "no-session" && (
              <div className="space-y-2 text-left">
                {[t("live.infoNoSessionStep1"), t("live.infoNoSessionStep2")].map(
                  (step, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2.5 rounded-lg border border-border/50 bg-muted/40 px-3 py-2.5 text-sm leading-relaxed"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ),
                )}
              </div>
            )}
            {kind === "no-session" && source === "native" && (
              <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
                {t("live.infoNoSessionNoPluginText")}
              </p>
            )}
            {kind === "no-session" && (
              <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t("live.infoNoSessionWaiting")}
              </p>
            )}
            {kind === "no-game" && pluginInstalled === true && pluginEnabled === true && (
              <p className="flex items-center justify-center gap-1.5 text-xs text-success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t("live.pluginReadyShort")}
              </p>
            )}
            {(kind === "no-game" || kind === "no-session") && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowTuto(true)}
                  className={cn(
                    "inline-flex items-center gap-1",
                    kind === "no-session" || (pluginInstalled === true && !pluginDisabled)
                      ? "text-xs text-muted-foreground hover:text-foreground hover:underline"
                      : "text-xs text-primary hover:underline",
                  )}
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  {kind === "no-session" || (pluginInstalled === true && !pluginDisabled)
                    ? t("live.pluginTutoShowReady")
                    : t("live.pluginTutoShow")}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-muted/40 px-5 py-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {t("live.quit")}
            </Link>
            {kind === "no-game" && lmuRunning && (
              <span className="inline-flex items-center gap-2 rounded-lg border border-emerald-800 bg-emerald-700 px-4 py-2 text-sm font-medium text-white dark:border-emerald-300 dark:bg-emerald-400 dark:text-emerald-950">
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {t("header.lmuRunning")}
              </span>
            )}
            {/* Lancement en cours : Steam démarre le jeu, le processus n'est pas
                encore là — on le dit, au lieu de laisser « Lancer ». */}
            {kind === "no-game" && !lmuRunning && launching && (
              <span className="inline-flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-sm font-medium text-amber-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("live.launchingGame")}
              </span>
            )}
            {kind === "no-game" && !lmuRunning && !launching && (
              <button
                type="button"
                disabled={!lmuPath || launching}
                onClick={async () => {
                  if (!lmuPath) return;
                  setLaunching(true);
                  try {
                    const how = await invoke<string>("launch_lmu", { lmuPath });
                    toast(
                      how === "running"
                        ? t("header.lmuAlreadyRunning")
                        : t("header.lmuLaunching"),
                    );
                  } catch (e) {
                    setLaunching(false);
                    toastError(t("header.lmuLaunchError", { error: String(e) }));
                  } finally {
                    // Steam peut mettre du temps : on garde « se lance… » tant
                    // que le processus n'est pas détecté (l'état vert prend le
                    // relais dès qu'il apparaît).
                    setTimeout(() => setLaunching(false), 60000);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
              >
                {launching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
                {t("header.playLmu")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Guide d'installation — seulement quand le jeu n'est pas détecté : en pause ou
          sans séance, le jeu parle déjà à l'app, donc le plugin marche. Auto-déployé si la
          DLL est absente ou désactivée ; sinon sur demande (activation inconnue). */}
      {(kind === "no-game" || kind === "no-session") &&
        (showTuto || (kind === "no-game" && pluginProblem && !tutoClosed)) && (
        <PluginInstallGuide
          lmuPath={lmuPath}
          t={t}
          onClose={() => {
            setShowTuto(false);
            setTutoClosed(true);
          }}
          installed={pluginInstalled}
          enabled={pluginEnabled}
          onChanged={onPluginChanged}
        />
      )}
      </div>
      </div>
    </div>
  );
}

// ── Guide d'installation du plugin ───────────────────────────────────────────

const PLUGIN_DLL = "rFactor2SharedMemoryMapPlugin64.dll";
// Téléchargement DIRECT de la DLL : elle est versionnée dans le dépôt
// (src-tauri/nsis/, également bundlée dans l'installeur NSIS) — les releases
// GitHub ne l'exposent pas en asset isolé, donc on ne pointe pas dessus.
const PLUGIN_URL =
  "https://raw.githubusercontent.com/cparfait/lmustatsviewer/main/src-tauri/nsis/rFactor2SharedMemoryMapPlugin64.dll";

function PluginInstallGuide({
  lmuPath,
  t,
  installed = null,
  enabled = null,
  onChanged,
  onClose,
}: {
  lmuPath: string;
  t: Tr;
  /** Ferme le tuto (croix de l'en-tête, Échap). */
  onClose: () => void;
  /** DLL présente dans `Plugins\` (null = vérification en cours). */
  installed?: boolean | null;
  /** `" Enabled": 1` dans le fichier du jeu. */
  enabled?: boolean | null;
  /** Relit l'état après une action (installation, activation). */
  onChanged?: () => void;
}) {
  const [copiedPath, setCopiedPath] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const [copiedVars, setCopiedVars] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [enabling, setEnabling] = useState(false);
  // Tout est prêt : l'écran passe au vert et ne propose plus l'installation.
  const ready = installed === true && enabled === true;

  const pluginsDir = lmuPath
    ? `${lmuPath.replace(/\\/g, "\\")}\\Plugins`
    : t("live.pluginInstallDefaultDir");
  // Fichier d'activation des plugins (créé/complété par le jeu au lancement).
  const pluginVarsFile = lmuPath
    ? `${lmuPath.replace(/\\/g, "\\")}\\UserData\\player\\CustomPluginVariables.JSON`
    : "...\\UserData\\player\\CustomPluginVariables.JSON";

  function copyToClipboard(text: string, setter: (v: boolean) => void) {
    navigator.clipboard.writeText(text).then(() => {
      setter(true);
      setTimeout(() => setter(false), 2000);
    });
  }

  const steps: { icon: React.ReactNode; label: string; desc?: React.ReactNode }[] = [
    {
      icon: <Download className="h-5 w-5 text-primary" />,
      label: t("live.pluginInstallStep1"),
      desc: (
        <a
          href={PLUGIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline font-mono text-xs mt-0.5"
        >
          {PLUGIN_DLL}
        </a>
      ),
    },
    {
      icon: <FolderOpen className="h-5 w-5 text-amber-400" />,
      label: t("live.pluginInstallStep2"),
      desc: (
        <div className="flex items-center gap-1.5 mt-1">
          <code className="font-mono text-xs bg-muted/60 px-1.5 py-0.5 rounded text-foreground/80 break-all">
            {pluginsDir}
          </code>
          <button
            onClick={() => copyToClipboard(pluginsDir, setCopiedPath)}
            className="shrink-0 p-0.5 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors"
            title={t("live.pluginInstallCopyPath")}
          >
            {copiedPath ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>
      ),
    },
    {
      icon: <Settings2 className="h-5 w-5 text-sky-400" />,
      label: t("live.pluginInstallStep3"),
      desc: (
        <div className="mt-0.5 space-y-1">
          <p className="text-sm text-muted-foreground leading-relaxed">
            {t("live.pluginInstallStep3Desc")}
          </p>
          <div className="flex items-center gap-1.5">
            <code className="font-mono text-xs bg-muted/60 px-1.5 py-0.5 rounded text-foreground/80 break-all">
              {pluginVarsFile}
            </code>
            <button
              onClick={() => copyToClipboard(pluginVarsFile, setCopiedVars)}
              className="shrink-0 p-0.5 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors"
              title={t("live.pluginInstallCopyPath")}
            >
              {copiedVars ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>
          <code className="block font-mono text-xs bg-muted/60 px-1.5 py-0.5 rounded text-foreground/80">
            {'"rFactor2SharedMemoryMapPlugin64.dll": { " Enabled": 1 }'}
          </code>
        </div>
      ),
    },
    {
      icon: <CheckCircle2 className="h-5 w-5 text-success" />,
      label: t("live.pluginInstallStep4"),
    },
  ];

  return (
    // Même carte que l'écran d'info du Live : en-tête gris, titre « garage », liseré primaire.
    <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-card shadow-[0_30px_70px_-10px_rgba(0,0,0,0.6)] ring-2 ring-primary">
      <div className="flex items-center gap-2.5 border-b border-border bg-muted px-5 py-3.5">
        <Download className="h-5 w-5" />
        <h2 className={`flex-1 ${TITLE_PAGE}`}>{t("live.pluginInstallGuideTitle")}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("coach.close")}
          title={t("coach.close")}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="space-y-4 px-5 py-5 sm:px-6">

      {/* Où en est l'installation : sans ça, le tuto ne dit jamais si l'action a
          marché et on ne comprend pas pourquoi le direct reste incomplet. */}
      <div
        className={
          ready
            ? "rounded-lg border border-success/30 bg-success/10 px-3 py-2 space-y-1 text-sm"
            : "rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 space-y-1 text-sm"
        }
      >
        <p className="flex items-center gap-2">
          {installed ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <span className={installed ? "text-foreground/90" : "text-amber-700 dark:text-amber-200"}>
            {installed ? t("live.pluginStatusDllOk") : t("live.pluginStatusDllMissing")}
          </span>
        </p>
        <p className="flex items-center gap-2">
          {enabled ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <span className={enabled ? "text-foreground/90" : "text-amber-700 dark:text-amber-200"}>
            {enabled === null
              ? t("live.pluginStatusUnknown")
              : enabled
                ? t("live.pluginStatusEnabled")
                : t("live.pluginStatusDisabled")}
          </span>
        </p>
        {installed === true && (
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t("live.pluginStatusRestart")}
          </p>
        )}
      </div>

      {/* Installation automatique (recommandé) — copie le DLL bundlé APRÈS
          confirmation (T13 #161). Nécessite le dossier LMU connu ; sinon on
          retombe sur le guide manuel ci-dessous. */}
      {lmuPath && (
        <button
          type="button"
          disabled={installing}
          onClick={async () => {
            const ok = await confirmDialog({
              title: t("live.pluginInstallAuto"),
              message: t("live.pluginInstallAutoConfirm", { dir: pluginsDir }),
              confirmLabel: t("live.pluginInstallAuto"),
            });
            if (!ok) return;
            setInstalling(true);
            try {
              await systemApi.installPlugin(lmuPath);
              toastSuccess(t("live.pluginInstallOk"));
              onChanged?.();
            } catch {
              toastError(t("live.pluginInstallErr"));
            } finally {
              setInstalling(false);
            }
          }}
          className={
            installed
              ? "flex w-full items-center justify-center gap-2 rounded-lg border border-border py-2.5 text-sm font-medium transition-colors hover:bg-accent/60 disabled:opacity-60"
              : "flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
          }
        >
          {installing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          {installed ? t("live.pluginReinstall") : t("live.pluginInstallAuto")}
        </button>
      )}

      {/* Activation et dossier : le DLL seul ne suffit pas, et l'édition manuelle
          du JSON est une source d'erreurs (virgule finale, BOM, jeu ouvert). */}
      {lmuPath && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={enabling}
            onClick={async () => {
              const ok = await confirmDialog({
                title: t("live.pluginEnable"),
                message: t("live.pluginEnableConfirm"),
                confirmLabel: t("live.pluginEnable"),
              });
              if (!ok) return;
              setEnabling(true);
              try {
                await systemApi.enablePlugin();
                toastSuccess(t("live.pluginEnableOk"));
                onChanged?.();
              } catch {
                toastError(t("live.pluginEnableErr"));
              } finally {
                setEnabling(false);
              }
            }}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-border py-2 text-sm font-medium transition-colors hover:bg-accent/60 disabled:opacity-60"
          >
            {enabling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Settings2 className="h-3.5 w-3.5" />
            )}
            {t("live.pluginEnable")}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await systemApi.openPluginFolder();
              } catch {
                toastError(t("live.pluginOpenFolderErr"));
              }
            }}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-border py-2 text-sm font-medium transition-colors hover:bg-accent/60"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {t("live.pluginOpenFolder")}
          </button>
        </div>
      )}

      {/* Explication : pourquoi le plugin est nécessaire */}
      <div className="rounded-lg bg-muted/40 border border-border/60 px-3 py-2.5 space-y-1">
        <p className={TITLE_PANEL}>
          {t("live.pluginInstallWhyTitle")}
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {t("live.pluginInstallWhyDesc")}
        </p>
      </div>

      <ol className="space-y-4">
        {(ready ? steps.slice(3) : installed ? steps.slice(2) : steps).map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted/60 text-sm font-bold text-muted-foreground">
              {i + 1}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 text-base font-medium">
                {step.icon}
                {step.label}
              </div>
              {step.desc && (
                <div className="text-muted-foreground text-sm">{step.desc}</div>
              )}
            </div>
          </li>
        ))}
      </ol>

      {!installed && (
        <a
          href={PLUGIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 w-full rounded-lg bg-primary/90 hover:bg-primary text-primary-foreground text-sm font-medium py-2.5 transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          {t("live.pluginInstallDownload")}
        </a>
      )}
      </div>
    </div>
  );
}

// ── Tableau de bord ──────────────────────────────────────────────────────────

function Dashboard({
  data,
  overlay,
  hideFlagHalo = false,
}: {
  data: LiveData;
  overlay?: OverlayKind;
  /** Aperçu « jeu fermé » : pas de halo de drapeau qui clignote. */
  hideFlagHalo?: boolean;
}) {
  const { t } = useTranslation();
  const { nextTheme, toggle } = useTheme();
  const voiceAnnouncements = useAppStore((s) => s.voiceAnnouncements);
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const [tab, setTab] = useState<
    "overview" | "telemetry" | "standings" | "map" | "coach"
  >("overview");
  // Bandeau « plugin non chargé » : masquable, réapparaît au prochain montage.
  const [pluginHintClosed, setPluginHintClosed] = useState(false);
  const tel = data.telemetry;
  const player = data.player;
  const sc = data.session;
  const flags = data.flags;
  const ext = data.extended;
  const weather = data.weather;

  const flag = flags
    ? flagFromPhase(flags.game_phase, flags.yellow_flag_state)
    : "none";
  const delta = player ? player.lap_delta : 0;
  const fuelToFinish = computeStrategy(sc, player, tel, lapsBehindLeader(data), data.standings);
  const classPos = playerClassPosition(data.standings);
  const playerClass = data.standings.find((s) => s.is_player)?.vehicle_class ?? "";

  const overlayLabel =
    overlay === "paused"
      ? t("live.infoPausedTitle")
      : overlay === "no-game"
        ? t("live.infoNoGameTitle")
        : overlay === "no-session"
          ? t("live.infoNoSessionTitle")
          : "";

  return (
    <div className="relative h-screen overflow-hidden bg-background flex flex-col text-foreground select-none">
      {/* Halo « drapeau » clignotant sur les bords (tous onglets) */}
      {!hideFlagHalo && <FlagOverlay flag={flag} />}

      {/* Hors session active (figé / pause / fin de course) : on remet le menu de
          navigation AU-DESSUS du voile (z-50 > z-40) pour pouvoir quitter la page
          Live sans être bloqué. Masqué pendant une session (mode immersif). */}
      {overlay ? (
        <div className="relative z-50">
          <Header />
        </div>
      ) : (
        // Pas dans l'aperçu (`hideFlagHalo`), affiché sous l'en-tête.
        !hideFlagHalo && <WindowDragStrip />
      )}

      {/* Bandeau d'état (pause / fin de course) — bien visible : on assombrit le
          dashboard figé dessous et on met en avant une carte avec icône + message. */}
      {overlay && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-background/60 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-4 rounded-2xl border-2 border-primary bg-card px-14 py-10 shadow-2xl">
            {overlay === "paused" && (
              <PauseCircle className="h-16 w-16 text-primary animate-pulse" />
            )}
            <div className="text-center text-5xl font-bold uppercase tracking-widest text-foreground">
              {overlayLabel}
            </div>
            {overlay === "paused" && (
              <div className="max-w-md text-center text-base text-muted-foreground">
                {t("live.infoPausedText")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Source native : le direct fonctionne, mais les messages du jeu et la
          vitesse des stands ne sont pas publiés. Discret, masquable. */}
      {data.diag?.source === "native" && !pluginHintClosed && (
        <div className="flex items-start gap-3 border-b border-amber-400/30 bg-amber-400/10 px-6 py-2 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span className="flex-1 leading-relaxed">{t("live.pluginHintNative")}</span>
          <button
            type="button"
            onClick={() => setPluginHintClosed(true)}
            className="shrink-0 rounded px-2 py-0.5 text-amber-200/80 hover:bg-amber-400/20 hover:text-amber-100"
            title={t("live.pluginHintDismiss")}
          >
            ✕
          </button>
        </div>
      )}

      {/* Setup imposé par le serveur (Atelier, opt-in) */}
      <FixedSetupBanner fixed={ext?.fixed_setup} />

      {/* Setup chargé dans la voiture (lu dans le jeu en piste) */}
      <LoadedSetupBadge rest={data.rest} />

      {/* Multiplicateurs de conso / usure de la séance (si différents de x1) */}
      <SessionMultipliersBadge rest={data.rest} />

      {/* Bandeau supérieur */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-border gap-4 flex-wrap">
        <div className="flex items-center gap-8">
          <Stat label={t("live.statPosition")}>
            {classPos?.multiclass ? (
              // Multiclasse : position dans la classe en premier, générale à côté.
              <>
                <span
                  className="text-primary"
                  style={{ color: liveClassColor(playerClass) ?? undefined }}
                >
                  P{classPos.classPos}
                </span>
                <span className="text-muted-foreground text-xl">/{classPos.classCount}</span>
                <span className="ml-2 text-muted-foreground text-base font-medium">
                  P{classPos.overall} {t("live.overall")}
                </span>
              </>
            ) : (
              <>
                <span className="text-primary">P{player?.position ?? "–"}</span>
                <span className="text-muted-foreground text-xl">
                  /{sc?.num_vehicles ?? "–"}
                </span>
              </>
            )}
          </Stat>
          <Stat label={t("live.statLap")}>
            {player?.total_laps ?? "–"}
            {sc && sc.max_laps > 0 && sc.max_laps < 1000 && (
              <span className="text-muted-foreground text-xl">
                /{sc.max_laps}
              </span>
            )}
            <PitIndicator
              pitState={player?.pit_state ?? 0}
              numPitstops={player?.num_pitstops ?? 0}
            />
          </Stat>
          <Stat label={sessionLabel(sc?.session ?? -1, t)}>
            <span className="text-2xl">
              {sc ? fmtClock(sc.session_time) : "—"}
            </span>
          </Stat>
        </div>

        {sc?.track && (
          <div className="flex flex-col items-center text-center">
            <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
              {t("live.statTrack")}
            </span>
            <span className="flex items-center gap-2 font-bold text-2xl leading-none">
              <TrackFlag track={sc.track} className="h-5 w-auto rounded-[2px]" />
              {sc.track}
            </span>
          </div>
        )}

        <div className="flex items-center gap-5 flex-wrap">
          <FlagPill flag={flag} />
          <RestBadge data={data} />
          <SourceDiagBadge data={data} />
          <RadioReviewButton />
          {weather && (
            <div className="flex items-center gap-4 text-sm">
              <span className="flex items-center gap-1.5" title={t("live.wAir")}>
                <Cloud className="h-4 w-4 text-muted-foreground" />
                {unitNum("temp", weather.air_temp)}°
              </span>
              <span
                className="flex items-center gap-1.5"
                title={t("live.wTrack")}
              >
                <Thermometer className="h-4 w-4 text-primary" />
                {unitNum("temp", weather.track_temp)}°
              </span>
              <span
                className="flex items-center gap-1.5"
                title={t("live.wWind")}
              >
                <Wind className="h-4 w-4 text-muted-foreground" />
                {fmtUnit("speed", weather.wind_speed)}
              </span>
              <span
                className="flex items-center gap-1.5"
                title={t("live.wRain")}
              >
                <Droplets
                  className={cn(
                    "h-4 w-4",
                    weather.rain > 0.05
                      ? "text-sky-400"
                      : "text-muted-foreground"
                  )}
                />
                {(weather.rain * 100).toFixed(0)}%
              </span>
            </div>
          )}
          <button
            onClick={() =>
              useAppStore
                .getState()
                .setVoiceAnnouncements(!voiceAnnouncements)
            }
            aria-label={t("config.voiceAnnounce")}
            title={
              voiceAnnouncements ? t("live.voiceOn") : t("live.voiceOff")
            }
            className={cn(
              "flex items-center justify-center p-1.5 rounded-md border border-border hover:bg-accent/60",
              voiceAnnouncements
                ? "text-primary border-primary/40"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {voiceAnnouncements ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            onClick={toggle}
            aria-label={t("header.toggleTheme")}
            className="flex items-center justify-center p-1.5 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-accent/60"
          >
            {COLOR_SCHEMES[nextTheme] === "light" ? <Sun className="h-3.5 w-3.5" aria-hidden="true" /> : <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
          {/* Régie tablette : le même live sur une tablette ou un 2ᵉ écran du réseau local. */}
          <Link
            to="/config?cat=regie"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:bg-accent/60"
          >
            <Tablet className="h-3.5 w-3.5" /> {t("config.regieNav")}
          </Link>
          <button
            onClick={() => document.documentElement.requestFullscreen?.()}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:bg-accent/60"
          >
            <Maximize className="h-3 w-3" /> {t("live.fullscreen")}
          </button>
          <Link
            to="/"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:bg-accent/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {t("live.quit")}
          </Link>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 px-4 pt-3 border-b border-border">
        {(
          [
            ["overview", t("live.tabOverview")],
            ["telemetry", t("live.tabTelemetry")],
            ["standings", t("live.tabStandings")],
            ["map", t("live.tabMap")],
            ...(aiCoachEnabled ? [["coach", t("live.tabCoach")] as const] : []),
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() =>
              setTab(id as "overview" | "telemetry" | "standings" | "map" | "coach")
            }
            className={cn(
              "px-4 py-2 text-sm font-medium rounded-t-md transition-colors",
              tab === id
                ? "bg-card text-foreground border-b-2 border-primary"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/40"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Onglet Vue d'ensemble — version V2 du tableau de bord */}
      {tab === "overview" && <OverviewView data={data} />}

      {/* Onglet Télémétrie */}
      {tab === "telemetry" && (
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 xl:grid-cols-2 gap-4 p-4">
          {/* Colonne gauche — pilotage */}
          <div className="flex flex-col gap-4">
            <Panel title={t("live.pPiloting")}>
              <div className="flex items-center justify-around">
                <div className="text-center">
                  <div className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
                    {t("live.lSpeed")}
                  </div>
                  <div className="font-mono text-6xl font-bold tabular-nums">
                    {tel ? unitNum("speed", tel.speed_kmh) : "—"}
                  </div>
                  <div className="text-xs text-muted-foreground">{unitName("speed")}</div>
                </div>
                <div className="text-center">
                  <div className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
                    {t("live.lGear")}
                  </div>
                  <div
                    className={cn(
                      "font-mono text-7xl font-bold leading-none",
                      tel && tel.rpm / Math.max(tel.max_rpm, 1) > 0.95
                        ? "text-destructive"
                        : tel && tel.rpm / Math.max(tel.max_rpm, 1) > 0.8
                          ? "text-yellow-500"
                          : "text-primary"
                    )}
                  >
                    {tel
                      ? tel.gear === 0
                        ? "N"
                        : tel.gear === -1
                          ? "R"
                          : tel.gear
                      : "—"}
                  </div>
                </div>
              </div>
              <RpmBar rpm={tel?.rpm ?? 0} maxRpm={tel?.max_rpm ?? 0} />
              <div className="flex gap-3 mt-1">
                <PedalBar
                  label={t("live.lBrake")}
                  value={tel?.brake ?? 0}
                  color="bg-destructive"
                />
                <PedalBar
                  label={t("live.lThrottle")}
                  value={tel?.throttle ?? 0}
                  color="bg-success"
                />
                <div className="flex-1 flex flex-col justify-end gap-1">
                  <Mini
                    label={t("live.lSteering")}
                    value={pct(tel?.steering ?? 0, true)}
                  />
                  <Mini
                    label={t("live.lClutch")}
                    value={pct(tel?.clutch ?? 0)}
                  />
                </div>
              </div>
            </Panel>

            <Panel title={t("live.pFuel")}>
              {tel && (
                <div className="flex items-center gap-5">
                  <Fuel className="h-9 w-9 text-primary shrink-0" />
                  <div className="grid grid-cols-4 gap-4 flex-1">
                    <KV
                      label={t("live.lTank")}
                      v={fmtUnit("vol", tel.fuel, 1)}
                      big
                    />
                    <KV
                      label={t("live.lConsumption")}
                      v={
                        tel.fuel_consumption > 0
                          ? fmtUnit("perLap", tel.fuel_consumption, 2)
                          : "—"
                      }
                    />
                    <KV
                      label={t("live.lLapsRemaining")}
                      v={
                        tel.fuel_laps_remaining > 0
                          ? `~${Math.floor(tel.fuel_laps_remaining)}`
                          : "—"
                      }
                    />
                    <FuelToFinishKV info={fuelToFinish} />
                  </div>
                </div>
              )}
            </Panel>

            <Panel title={t("live.pEngine")}>
              {tel && (
                <div className="grid grid-cols-3 gap-3">
                  <KV
                    label={t("live.lWater")}
                    v={fmtUnit("temp", tel.water_temp)}
                  />
                  <KV
                    label={t("live.lOil")}
                    v={fmtUnit("temp", tel.oil_temp)}
                  />
                  <KV
                    label={t("live.lTorque")}
                    v={`${Math.round(tel.engine_torque)} Nm`}
                  />
                  <KV
                    label={t("live.lBrakeBias")}
                    v={`${(100 - tel.rear_brake_bias * 100).toFixed(1)} : ${(tel.rear_brake_bias * 100).toFixed(1)}`}
                  />
                  <KV
                    label={t("live.lTcAbs")}
                    v={ext ? `${ext.tc} / ${ext.abs}` : "—"}
                  />
                  <KV
                    label={t("live.lFrontTyres")}
                    v={tel.front_compound || "—"}
                  />
                  <KV
                    label={t("live.lRearTyres")}
                    v={tel.rear_compound || "—"}
                  />
                  <KV
                    label={t("live.lPitLimit")}
                    v={
                      ext && ext.pit_speed_limit > 0
                        ? fmtUnit("speed", ext.pit_speed_limit * 3.6)
                        : "—"
                    }
                  />
                </div>
              )}
              {tel && (
                <div className="flex flex-wrap gap-1.5 mt-1">
                  <Tag on={tel.speed_limiter} label={t("live.tagLimiter")} />
                  <Tag on={tel.headlights} label={t("live.tagLights")} />
                  <Tag
                    on={tel.overheating}
                    label={t("live.tagOverheat")}
                    warn
                  />
                  <Tag on={tel.anti_stall} label={t("live.tagAntiStall")} />
                </div>
              )}
            </Panel>
          </div>

          {/* Colonne centrale — chrono + pneus */}
          <div className="flex flex-col gap-4">
            <Panel title={t("live.pTiming")}>
              <div className="grid grid-cols-2 gap-4">
                <div className="text-center">
                  <div className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
                    {t("live.lLastLap")}
                  </div>
                  <div className="font-mono text-3xl font-bold tabular-nums">
                    {fmtLap(player?.last_lap_time ?? 0)}
                  </div>
                </div>
                <div className="text-center">
                  <div className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
                    {t("live.lBestLap")}
                  </div>
                  <div className="font-mono text-3xl font-bold tabular-nums text-primary">
                    {fmtLap(player?.best_lap_time ?? 0)}
                  </div>
                </div>
              </div>
              {delta !== 0 && (
                <div
                  className={cn(
                    "text-center font-mono text-2xl font-bold mt-1",
                    delta < 0 ? "text-success" : "text-destructive"
                  )}
                >
                  {delta < 0 ? "▼" : "▲"} {Math.abs(delta).toFixed(3)} s
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 mt-2">
                {[0, 1, 2].map((i) => {
                  const last = player?.last_sectors[i] ?? 0;
                  const best = player?.best_sectors[i] ?? 0;
                  const isBest = last > 0 && best > 0 && last <= best + 0.001;
                  return (
                    <div
                      key={i}
                      className="rounded-md bg-card border border-border px-2 py-1.5 text-center"
                    >
                      <div className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
                        S{i + 1}
                      </div>
                      <div
                        className={cn(
                          "font-mono text-lg font-bold tabular-nums",
                          isBest && "text-purple"
                        )}
                      >
                        {fmtSec(last)}
                      </div>
                      <div className="font-mono text-micro text-muted-foreground">
                        {t("live.best")} {fmtSec(best)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel title={t("live.pTyres")}>
              {tel && (
                <div className="grid grid-cols-2 gap-3">
                  <TireBox label={t("live.tireFL")} w={tel.wheels[0]} />
                  <TireBox label={t("live.tireFR")} w={tel.wheels[1]} />
                  <TireBox label={t("live.tireRL")} w={tel.wheels[2]} />
                  <TireBox label={t("live.tireRR")} w={tel.wheels[3]} />
                </div>
              )}
            </Panel>

            <Panel title={t("live.pDamage")}>
              {tel && (
                <div className="grid grid-cols-3 gap-3">
                  <KV
                    label={t("live.lDamage")}
                    v={`${tel.damage_total.toFixed(0)}%`}
                    danger={tel.damage_total > 20}
                  />
                  <KV
                    label={t("live.lMaxImpact")}
                    v={
                      ext && ext.damage_max_impact > 0
                        ? ext.damage_max_impact.toFixed(0)
                        : "—"
                    }
                  />
                  <KV
                    label={t("live.lAccumImpact")}
                    v={
                      ext && ext.damage_accum_impact > 0
                        ? ext.damage_accum_impact.toFixed(0)
                        : "—"
                    }
                  />
                  <KV
                    label={t("live.lStops")}
                    v={String(player?.num_pitstops ?? 0)}
                  />
                  <KV
                    label={t("live.lPenalties")}
                    v={String(player?.num_penalties ?? 0)}
                    danger={(player?.num_penalties ?? 0) > 0}
                  />
                  <KV
                    label={t("live.lGForces")}
                    v={`${tel.g_long.toFixed(1)} / ${tel.g_lat.toFixed(1)}`}
                  />
                </div>
              )}
              {ext?.status_message && (
                <p className="text-xs text-muted-foreground mt-2 truncate">
                  {ext.status_message}
                </p>
              )}
            </Panel>
          </div>
          <CornerComparePanel className="xl:col-span-2" />
        </div>
      )}

      {/* Onglet Carte 2D — plein écran */}
      {tab === "map" && (
        <div className="flex-1 min-h-0 p-4">
          <div className="h-full rounded-lg border border-border bg-card/40 p-3">
            <TrackMap data={data} />
          </div>
        </div>
      )}

      {/* Onglet Classement */}
      {tab === "standings" && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <Panel
            title={`${t("live.tabStandings")} (${data.standings.length})`}
          >
            <StandingsTable standings={data.standings} />
          </Panel>
          <div className="mt-4">
            <BriefingPanel data={data} />
          </div>
        </div>
      )}

      {/* Onglet Coach IA — question/analyse sur un snapshot live */}
      {tab === "coach" && aiCoachEnabled && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <Panel title={t("live.tabCoach")}>
            <LiveCoachPanel />
          </Panel>
        </div>
      )}
    </div>
  );
}

// ── Onglet Vue d'ensemble (style V2) ─────────────────────────────────────────

/**
 * Tableau de bord « plein-écran » repris de la V2 : grand chrono central
 * (dernier tour + delta + meilleur tour), tuiles SPD / GEA / RPM, et bandeau
 * inférieur Carburant + Écarts + 4 pneus. Pensé pour être lisible à distance.
 */
function OverviewView({ data }: { data: LiveData }) {
  const { t } = useTranslation();
  const tel = data.telemetry;
  const player = data.player;
  const standings = data.standings;

  const last = player?.last_lap_time ?? 0;
  const best = player?.best_lap_time ?? 0;
  const delta = player?.lap_delta ?? 0;

  // Écarts à la place devant / derrière AU CLASSEMENT. Ordre : valeur native LMU
  // de place (`mTimeGapPlaceAhead/Behind`, fréquence télémétrie) ; sinon voiture
  // en piste (`mTimeGapCarAhead/Behind`, ancienne source : peut être un attardé
  // ou une autre classe) ; sinon classement rF2 (~5 Hz).
  const playerStanding = standings.find((s) => s.is_player);
  const ext = data.extended;
  const gapAhead =
    ext && (ext.gap_place_ahead ?? 0) > 0
      ? (ext.gap_place_ahead ?? 0)
      : ext && ext.gap_ahead > 0
        ? ext.gap_ahead
        : (playerStanding?.time_behind_next ?? 0);
  const gapBehind =
    ext && (ext.gap_place_behind ?? 0) > 0
      ? (ext.gap_place_behind ?? 0)
      : ext && ext.gap_behind > 0
        ? ext.gap_behind
        : playerStanding != null
        ? (standings.find((s) => s.position === playerStanding.position + 1)
            ?.time_behind_next ?? 0)
        : 0;

  // Tours restants estimés (carburant restant / conso au tour).
  const fuelLaps =
    tel && tel.fuel_laps_remaining > 0 ? Math.floor(tel.fuel_laps_remaining) : 0;
  const fuelToFinish = computeStrategy(data.session, player, tel, lapsBehindLeader(data), data.standings);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
      {/* Centre — grand chrono */}
      <div className="flex-1 flex items-center justify-center px-10 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 w-full max-w-6xl">
          {/* Tour en cours + dernier tour + delta + meilleur tour */}
          <div className="flex flex-col items-center justify-center text-center">
            {/* Position : classe (mise en avant) + général */}
            {playerStanding && (
              <div className="mb-10 flex flex-col items-center">
                <span className="font-garage text-base uppercase tracking-wide text-muted-foreground mb-2">
                  {t("live.position")}
                </span>
                <div className="flex items-center gap-4">
                  <span
                    className="font-mono text-7xl font-bold tabular-nums leading-none"
                    style={{
                      color:
                        liveClassColor(playerStanding.vehicle_class) ?? undefined,
                    }}
                  >
                    P{playerStanding.class_position}
                  </span>
                  <div className="flex flex-col items-start gap-1">
                    <ClassBadge
                      carClass={liveClassKey(playerStanding.vehicle_class)}
                      solid
                    />
                    <span className="font-mono text-base text-muted-foreground">
                      P{playerStanding.position} {t("live.overall")}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <span className="font-garage text-base uppercase tracking-wide text-muted-foreground mb-2">
              {t("live.lCurrentLap")}
            </span>
            <span
              className={cn(
                "font-mono text-6xl font-bold tracking-tighter tabular-nums",
                (player?.current_lap_time ?? 0) > 0
                  ? "text-primary"
                  : "text-muted-foreground/40"
              )}
            >
              {fmtLap(player?.current_lap_time ?? 0)}
            </span>

            <span className="font-garage text-base uppercase tracking-wide text-muted-foreground mt-8 mb-2">
              {t("live.lLastLap")}
            </span>
            <span className="font-mono text-8xl font-bold tracking-tighter tabular-nums">
              {fmtLap(last)}
            </span>
            <span
              className={cn(
                "mt-2 font-mono text-3xl font-bold",
                delta < 0 ? "text-success" : "text-destructive"
              )}
            >
              {delta !== 0 && last > 0 ? (
                <>
                  {delta < 0 ? "▼" : "▲"} {Math.abs(delta).toFixed(3)}
                </>
              ) : null}
            </span>

            <div className="mt-12 flex flex-col items-center">
              <span className="font-garage text-base uppercase tracking-wide text-muted-foreground mb-2">
                {t("live.lBestLap")}
              </span>
              <span className="font-mono text-5xl font-bold tracking-tight tabular-nums text-primary">
                {fmtLap(best)}
              </span>
            </div>
          </div>

          {/* SPD / GEA / RPM */}
          <div className="flex flex-col justify-center gap-5">
            <div className="flex items-center justify-between gap-6 px-5 py-3 rounded-lg bg-card border border-border">
              <div className="flex items-center gap-4">
                <span className="font-mono text-3xl font-bold text-muted-foreground w-12">
                  SPD
                </span>
                <span className="h-3 w-3 rounded-full bg-success" />
              </div>
              <span className="font-mono text-4xl font-bold tabular-nums">
                {tel ? unitNum("speed", tel.speed_kmh) : "———"}{" "}
                <span className="text-lg text-muted-foreground">{unitName("speed")}</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-6 px-5 py-3 rounded-lg bg-card border border-border">
              <div className="flex items-center gap-4">
                <span className="font-mono text-3xl font-bold text-muted-foreground w-12">
                  GEA
                </span>
                <span className="h-3 w-3 rounded-full bg-primary" />
              </div>
              <span className="font-mono text-4xl font-bold tabular-nums">
                {tel
                  ? tel.gear === 0
                    ? "N"
                    : tel.gear === -1
                      ? "R"
                      : `${tel.gear}`
                  : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-6 px-5 py-3 rounded-lg bg-card border border-border">
              <div className="flex items-center gap-4">
                <span className="font-mono text-3xl font-bold text-muted-foreground w-12">
                  RPM
                </span>
                <span
                  className={cn(
                    "h-3 w-3 rounded-full",
                    tel && tel.max_rpm > 0 && tel.rpm / tel.max_rpm > 0.95
                      ? "bg-destructive"
                      : tel && tel.max_rpm > 0 && tel.rpm / tel.max_rpm > 0.8
                        ? "bg-yellow-500"
                        : "bg-success"
                  )}
                />
              </div>
              <span className="font-mono text-4xl font-bold tabular-nums">
                {tel ? tel.rpm.toFixed(0) : "————"}{" "}
                <span className="text-lg text-muted-foreground">
                  / {tel ? tel.max_rpm.toFixed(0) : "———"}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bandeau inférieur — carburant + écarts + pneus */}
      <div className="border-t border-border px-10 py-6 grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Carburant */}
        <div className="flex items-center gap-5">
          <Fuel className="h-9 w-9 text-primary" />
          <div className="flex flex-col">
            <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
              {t("live.fuel")}
            </span>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-4xl font-bold tabular-nums">
                {tel ? unitNum("vol", tel.fuel, 1) : "——.—"}
              </span>
              <span className="font-mono text-lg text-muted-foreground">{unitName("vol")}</span>
              {fuelLaps > 0 && (
                <span className="ml-3 font-mono text-base text-muted-foreground">
                  → ~{fuelLaps} {t("live.laps")}
                </span>
              )}
            </div>
            {fuelToFinish && fuelToFinish.fuelToAdd != null && (
              <span
                className={cn(
                  "mt-1 font-mono text-sm font-bold tabular-nums",
                  fuelToFinish.fuelToAdd > 0.05
                    ? "text-destructive"
                    : "text-success"
                )}
                title={t("live.fuelNeededFor", {
                  laps: fuelToFinish.sessionLapsLeft,
                  total: fuelToFinish.fuelNeeded!.toFixed(1),
                })}
              >
                {t("live.lFuelToFinish")} :{" "}
                {fuelToFinish.fuelToAdd > 0.05
                  ? `+${fmtUnit("vol", fuelToFinish.fuelToAdd, 1)}`
                  : `✓ ${fmtUnit("vol", Math.abs(fuelToFinish.fuelToAdd), 1)}`}
              </span>
            )}
          </div>
        </div>

        {/* Écarts devant / derrière */}
        <div className="flex items-center justify-center gap-8">
          <div className="flex flex-col items-end">
            <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
              {t("live.ahead")}
            </span>
            <span
              className={cn(
                "font-mono text-3xl font-bold tabular-nums",
                gapAhead > 0 ? "text-success" : "text-muted-foreground"
              )}
            >
              {gapAhead > 0 ? `-${gapAhead.toFixed(3)}` : "—.———"}
            </span>
          </div>
          <div className="h-12 w-px bg-border" />
          <div className="flex flex-col items-start">
            <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
              {t("live.behind")}
            </span>
            <span className="font-mono text-3xl font-bold tabular-nums text-muted-foreground">
              {gapBehind > 0 ? `+${gapBehind.toFixed(3)}` : "—.———"}
            </span>
          </div>
        </div>

        {/* 4 pneus */}
        <div className="grid grid-cols-2 gap-3">
          <TireMini pos="FL" w={tel?.wheels[0]} />
          <TireMini pos="FR" w={tel?.wheels[1]} />
          <TireMini pos="RL" w={tel?.wheels[2]} />
          <TireMini pos="RR" w={tel?.wheels[3]} />
        </div>
      </div>
    </div>
  );
}

/** Pneu compact pour la vue d'ensemble : température + usure. */
function TireMini({ pos, w }: { pos: string; w?: LiveWheel }) {
  const temp = w?.temp ?? 0;
  const wear = w?.wear ?? 0;
  return (
    <div className="flex flex-col gap-0.5 px-3 py-1.5 rounded-md bg-card border border-border">
      <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
        {pos}
      </span>
      <div className="flex items-baseline gap-2">
        <span
          className={cn(
            "font-mono text-xl font-bold tabular-nums",
            temp > 0 ? tempColor(temp) : ""
          )}
        >
          {temp > 0 ? `${unitNum("temp", temp)}°` : "——°"}
        </span>
        <span
          className={cn(
            "font-mono text-sm tabular-nums",
            wear > 0 ? wearColor(wear) : ""
          )}
        >
          {wear > 0 ? `${Math.round(wear)}%` : "——%"}
        </span>
      </div>
    </div>
  );
}

// ── Sous-composants ──────────────────────────────────────────────────────────

/**
 * Indicateur discret du pont REST du jeu : point vert (données du jeu lues) ou
 * gris (API muette). L'infobulle dit d'où viennent les chiffres corrigés.
 */
/** Ouvre la radio de la séance (annonces à noter). */
function RadioReviewButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="font-garage text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-1.5 hover:text-foreground"
        title={t("live.rrSubtitle")}
      >
        <RadioIcon className="h-3.5 w-3.5" />
        {t("live.rrOpen")}
      </button>
      {open && <RadioReviewModal onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * État des sources live : capture rejouée ou en enregistrement, mémoire native
 * LMU non reconnue (mise à jour du jeu : TC/ABS, énergie, limites de piste
 * masqués plutôt que faux). Rien quand tout va bien.
 */
function SourceDiagBadge({ data }: { data: LiveData }) {
  const { t } = useTranslation();
  const d = data.diag;
  if (!d) return null;
  const items: { label: string; tone: string; tip: string }[] = [];
  if (d.replay) items.push({ label: t("live.diagReplay"), tone: "bg-sky-400", tip: t("live.diagReplayTip") });
  if (d.recording) items.push({ label: t("live.diagRecording"), tone: "bg-red-500 animate-pulse", tip: t("live.diagRecordingTip") });
  if (d.lmu_data === "size" || d.lmu_data === "implausible")
    items.push({ label: t("live.diagLmuData"), tone: "bg-amber-400", tip: t(d.lmu_data === "size" ? "live.diagLmuSize" : "live.diagLmuImplausible") });
  if (!items.length) return null;
  return (
    <>
      {items.map((it) => (
        <span
          key={it.label}
          className="font-garage text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-1.5"
          title={it.tip}
        >
          <span className={cn("h-2 w-2 rounded-full", it.tone)} />
          {it.label}
        </span>
      ))}
    </>
  );
}

function RestBadge({ data }: { data: LiveData }) {
  const { t } = useTranslation();
  const status = restStatus(data);
  if (status === "off") return null;
  const used = data.rest_used;
  const lines = [t(status === "ok" ? "live.restOk" : "live.restSilent")];
  if (status === "ok") {
    if (used?.fuel) lines.push(t(used.fuel === "game" ? "live.restFuelGame" : "live.restFuelMeasured"));
    if (used?.sessionEnd === "game") lines.push(t("live.restEndGame"));
    if (data.track_from_game) lines.push(t("live.restTrackGame"));
    if (data.session && gameForecast(data.rest, data.session.session)) lines.push(t("live.restForecastGame"));
  }
  return (
    <span
      className="font-garage text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-1.5"
      title={lines.join("\n")}
    >
      <span className={cn("h-2 w-2 rounded-full", status === "ok" ? "bg-emerald-400" : "bg-muted-foreground/50")} />
      {t("live.restLabel")}
    </span>
  );
}

function Stat({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <span className="font-mono text-4xl font-bold leading-none tabular-nums">
        {children}
      </span>
    </div>
  );
}

/**
 * Indicateur d'arrêt au stand affiché à côté du compteur de tours :
 *  - Badge animé quand le pilote est dans la voie des stands (entrée/stand/sortie).
 *  - Compteur d'arrêts effectués (×N) toujours visible si > 0.
 *
 * Valeurs `pit_state` (rF2) :
 *  0 = aucun · 1 = demandé · 2 = entrée pit lane · 3 = à l'arrêt
 *  4 = sortie pit lane.
 */
function PitIndicator({
  pitState,
  numPitstops,
}: {
  pitState: number;
  numPitstops: number;
}) {
  const { t } = useTranslation();

  // Configuration visuelle par état (libellé + couleur + pulsation).
  const live = (() => {
    switch (pitState) {
      case 1:
        return {
          label: t("live.pitRequest"),
          cls: "bg-yellow-500/15 text-yellow-500",
          pulse: false,
        };
      case 2:
        return {
          label: t("live.pitIn"),
          cls: "bg-primary/25 text-yellow-300",
          pulse: true,
        };
      case 3:
        return {
          label: t("live.pitStop"),
          cls: "bg-destructive/25 text-destructive",
          pulse: true,
        };
      case 4:
        return {
          label: t("live.pitOut"),
          cls: "bg-success/20 text-success",
          pulse: true,
        };
      default:
        return null;
    }
  })();

  if (!live && numPitstops <= 0) return null;

  return (
    <span className="inline-flex items-center gap-1.5 ml-2 align-middle">
      {live && (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold tracking-widest text-micro",
            live.cls,
            live.pulse && "animate-pulse"
          )}
          title={live.label}
        >
          {live.label}
        </span>
      )}
      {numPitstops > 0 && (
        <span
          className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-micro font-bold tabular-nums"
          title={t("live.pitstopsTotal", { count: numPitstops })}
        >
          ×{numPitstops}
        </span>
      )}
    </span>
  );
}

function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-card/40">
      <div className="font-garage text-sm uppercase tracking-wide text-muted-foreground px-3 py-1.5 border-b border-border/60 flex items-center gap-1.5">
        <GaugeIcon className="h-3 w-3" />
        {title}
      </div>
      <div className="p-3 flex flex-col gap-2">{children}</div>
    </div>
  );
}

function RpmBar({ rpm, maxRpm }: { rpm: number; maxRpm: number }) {
  const r = maxRpm > 0 ? Math.min(rpm / maxRpm, 1) : 0;
  return (
    <div className="h-2.5 rounded-full bg-muted overflow-hidden">
      <div
        className={cn(
          "h-full transition-all",
          r > 0.95 ? "bg-destructive" : r > 0.8 ? "bg-yellow-500" : "bg-success"
        )}
        style={{ width: `${r * 100}%` }}
      />
    </div>
  );
}

function PedalBar({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 w-14">
      <div className="h-20 w-7 rounded bg-muted overflow-hidden flex flex-col-reverse">
        <div
          className={cn("w-full transition-all", color)}
          style={{ height: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        />
      </div>
      <span className="text-micro text-muted-foreground">{label}</span>
      <span className="font-mono text-xs font-bold">
        {Math.round(Math.max(0, Math.min(1, value)) * 100)}%
      </span>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded bg-card border border-border px-2 py-1">
      <span className="text-micro text-muted-foreground">{label}</span>
      <span className="font-mono text-xs font-bold">{value}</span>
    </div>
  );
}

function KV({
  label,
  v,
  big,
  danger,
}: {
  label: string;
  v: string;
  big?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <span
        className={cn(
          "font-mono font-bold tabular-nums",
          big ? "text-xl" : "text-sm",
          danger && "text-destructive"
        )}
      >
        {v}
      </span>
    </div>
  );
}

/**
 * Métrique « carburant pour finir » : carburant à ajouter pour terminer.
 *  - manque → `+X.X L` en rouge (il faut ravitailler).
 *  - suffisant → `✓ X.X L` en vert (surplus restant).
 */
function FuelToFinishKV({ info }: { info: StrategySnapshot | null }) {
  const { t } = useTranslation();
  if (!info || info.fuelToAdd == null || info.fuelNeeded == null) {
    return <KV label={t("live.lFuelToFinish")} v="—" />;
  }
  const need = info.fuelToAdd > 0.05;
  return (
    <div className="flex flex-col" title={t("live.fuelNeededFor", { laps: info.sessionLapsLeft, total: info.fuelNeeded.toFixed(1) })}>
      <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
        {t("live.lFuelToFinish")}
      </span>
      <span
        className={cn(
          "font-mono font-bold tabular-nums text-sm",
          need ? "text-destructive" : "text-success"
        )}
      >
        {need
          ? `+${fmtUnit("vol", info.fuelToAdd, 1)}`
          : `✓ ${fmtUnit("vol", Math.abs(info.fuelToAdd), 1)}`}
      </span>
    </div>
  );
}

function Tag({
  on,
  label,
  warn,
}: {
  on: boolean;
  label: string;
  warn?: boolean;
}) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-micro font-medium border",
        on
          ? warn
            ? "bg-destructive/20 text-destructive border-destructive/40"
            : "bg-success/15 text-success border-success/30"
          : "bg-muted text-muted-foreground border-border"
      )}
    >
      {label}
    </span>
  );
}

function FlagPill({ flag }: { flag: FlagKind }) {
  const { t } = useTranslation();
  const cfg: Record<FlagKind, { label: string; cls: string }> = {
    green: { label: t("live.flagGreen"), cls: "bg-success/20 text-success" },
    yellow: {
      label: t("live.flagYellow"),
      cls: "bg-yellow-500/20 text-yellow-500 animate-pulse",
    },
    fcy: {
      label: t("live.flagFcy"),
      cls: "bg-yellow-500/30 text-yellow-500 animate-pulse",
    },
    stopped: {
      label: t("live.flagStopped"),
      cls: "bg-destructive/20 text-destructive",
    },
    over: { label: t("live.flagOver"), cls: "bg-muted text-muted-foreground" },
    none: { label: "—", cls: "bg-muted text-muted-foreground" },
  };
  const c = cfg[flag];
  // Format harmonisé sur ClassBadge/SessionBadge (rounded-full, text-micro).
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-0 text-micro font-semibold uppercase tracking-wide whitespace-nowrap",
        c.cls
      )}
    >
      <Flag className="h-3 w-3" />
      <span>
        {c.label}
      </span>
    </div>
  );
}

/** Durée d'affichage du halo vert après le passage au drapeau vert (ms). */
const GREEN_HALO_MS = 5000;

/**
 * Halo coloré sur les bords de l'écran, selon le drapeau en cours. Couvre toute
 * la page Live (tous les onglets). `pointer-events-none` → n'interfère pas avec
 * les clics. Drapeaux de prudence (jaune / FCY / rouge) → halo clignotant tant
 * qu'ils sont actifs ; vert → halo bref (apparaît au passage au vert puis
 * s'estompe après quelques secondes, c'est un simple « top départ ») ; aucun /
 * damier → rien.
 */
function FlagOverlay({ flag }: { flag: FlagKind }) {
  const [greenVisible, setGreenVisible] = useState(false);

  // Le halo vert n'est qu'un signal de (re)départ : on le montre au passage au
  // vert puis on le masque après GREEN_HALO_MS (le drapeau, lui, reste « green »
  // toute la phase verte). Tout autre drapeau le réinitialise.
  useEffect(() => {
    if (flag !== "green") {
      setGreenVisible(false);
      return;
    }
    setGreenVisible(true);
    const id = setTimeout(() => setGreenVisible(false), GREEN_HALO_MS);
    return () => clearTimeout(id);
  }, [flag]);

  if (flag === "none" || flag === "over") return null;

  if (flag === "green") {
    // Fondu sortant (1 s) une fois le délai écoulé.
    return (
      <div
        className="pointer-events-none fixed inset-0 z-50 transition-opacity duration-1000"
        style={{
          boxShadow: "inset 0 0 70px 10px #22c55e",
          opacity: greenVisible ? 0.4 : 0,
        }}
      />
    );
  }

  const color: Record<"yellow" | "fcy" | "stopped", string> = {
    yellow: "#eab308",
    fcy: "#eab308",
    stopped: "#ef4444",
  };
  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 animate-flag-blink"
      style={{ boxShadow: `inset 0 0 70px 10px ${color[flag]}` }}
    />
  );
}

function tempColor(t: number): string {
  if (t <= 0) return "text-muted-foreground";
  if (t > 110) return "text-destructive";
  if (t > 95) return "text-yellow-500";
  if (t < 70) return "text-sky-400";
  return "text-success";
}
function wearColor(w: number): string {
  if (w < 30) return "text-destructive";
  if (w < 60) return "text-yellow-500";
  return "text-foreground";
}

function TireBox({ label, w }: { label: string; w: LiveWheel }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-md bg-card border border-border p-2 flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="font-garage text-sm uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        {(w.flat || w.detached) && (
          <AlertTriangle className="h-3 w-3 text-destructive" />
        )}
      </div>
      <div className="flex items-baseline justify-between">
        <span className={cn("font-mono text-xl font-bold", tempColor(w.temp))}>
          {w.temp > 0 ? `${unitNum("temp", w.temp)}°` : "—"}
        </span>
        <span className={cn("font-mono text-sm font-bold", wearColor(w.wear))}>
          {w.wear.toFixed(0)}%
        </span>
      </div>
      <div className="flex gap-0.5">
        {w.temp3.map((temp, i) => (
          <div
            key={i}
            className={cn(
              "flex-1 h-1.5 rounded-sm",
              temp > 110
                ? "bg-destructive"
                : temp > 95
                  ? "bg-yellow-500"
                  : temp < 70
                    ? "bg-sky-400"
                    : "bg-success"
            )}
            title={fmtUnit("temp", temp)}
          />
        ))}
      </div>
      <div className="flex justify-between text-micro text-muted-foreground font-mono">
        <span>{fmtUnit("pressure", w.pressure)}</span>
        <span>
          {t("live.tireBrake")}{" "}
          {w.brake_temp >= 0 ? `${unitNum("temp", w.brake_temp)}°` : "—"}
        </span>
      </div>
    </div>
  );
}

// ── Carte 2D du circuit ──────────────────────────────────────────────────────

/**
 * Secteur surligné en jaune sur la carte : jaune local (`isSectorYellow`) et
 * séance en piste (phase 5 = vert, 6 = FCY). En fin de séance le jeu laisse des
 * 1 dans `sector_flags` (relevé réel `[1, 11, 3]`, phase 8, aucun jaune).
 */
const showSectorYellow = (v: number, phase: number) =>
  isSectorYellow(v) && (phase === 5 || phase === 6);

/** Couleurs de la carte (asphalte), suivant le thème via la classe `.dark`. */
const MAP_ROAD_EDGE = "stroke-[#374151] dark:stroke-[#4b5565]";
const MAP_ROAD = "stroke-[#6b7280] dark:stroke-[#2b3240]";
const MAP_PIT = "stroke-[#9ca3af] dark:stroke-[#3a4250]";
const MAP_CENTER = "stroke-white/50 dark:stroke-white/25";

function TrackMap({ data }: { data: LiveData }) {
  const { t } = useTranslation();
  const northUp = useAppStore((s) => s.mapNorthUp);
  // Surcouche : rien, vitesse, écart au meilleur tour, duel par mini-secteurs.
  const [heatMode, setHeatMode] = usePageState<"off" | "speed" | "delta" | "duel">("live.mapHeat", () => "off");
  const [duelId, setDuelId] = useState<number | null>(null);
  const heat = useRef(new LiveHeat());
  const pts = data.track_points;
  const player = data.player;
  const me = data.standings.find((s) => s.is_player);
  heat.current.reset(`${data.session?.track ?? ""}|${data.session?.session ?? -1}`);
  if (player && data.telemetry && me) {
    heat.current.push(
      data.telemetry.lap_dist_est ?? data.telemetry.lap_dist,
      data.telemetry.speed_kmh,
      player.current_lap_time,
      player.total_laps,
      player.last_lap_time,
      me.in_pits,
    );
  }
  if (pts.length < 8) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-1 text-muted-foreground">
        <p className="text-sm">{t("live.mapAcquiring")}</p>
        <p className="text-xs">{t("live.mapPersist")}</p>
      </div>
    );
  }

  const pitLane = data.pit_lane_points ?? [];
  const spots = data.pit_spots ?? [];
  const cars: Pt[] = data.standings.filter((s) => s.pos_x !== 0 || s.pos_z !== 0).map((s) => [s.pos_x, s.pos_z]);
  // Projection commune (rotation auto, échelle identique sur les deux axes).
  const view = fitTransform(pts, [...pts, ...pitLane, ...cars], {
    mode: northUp ? "north" : "auto",
    width: 1000,
    pad: 0.07,
  });
  const project = view.project;
  const W = view.width;
  const H = view.height;

  // Tronçons (un tracé incomplet n'est plus refermé par des cordes).
  const lapLen = data.session?.track_length ?? 0;
  const dists = data.track_dists;
  const paths = trackPaths(pts, dists, lapLen, project);
  const pitPath = pitLane.length >= 2 ? pathOfRuns(pitLane, project) : null;
  // Secteurs : bornes mesurées, secteurs sous jaune colorés
  // (`sector_flags[i]` = S(i+1), même convention que le widget Drapeaux).
  const bounds = data.sector_dists ?? [];
  const sectors = sectorPolylines(pts, dists, bounds);
  const flags = data.flags?.sector_flags ?? [0, 0, 0];
  const phase = data.flags?.game_phase ?? 0;
  // Ligne de départ = début de S1 (damier), puis bornes S2/S3 mesurées.
  const startIdx = dists.length && dists[0] <= 30 ? 0 : -1;
  const ticks = [
    ...(startIdx >= 0 ? [{ idx: startIdx, label: "S1", start: true }] : []),
    ...bounds
      .map((b, i) => ({ idx: nearestIndex(dists, b), label: `S${i + 2}`, start: false }))
      .filter((tk) => tk.idx >= 0),
  ];

  // ── Surcouche colorée par segment de 20 m ──────────────────────────────────
  const rival = duelId != null ? data.standings.find((s) => s.id === duelId && !s.is_player) : undefined;
  const segColor: ((i: number) => { color: string; opacity: number } | null) | null = (() => {
    if (heatMode === "speed") {
      const sp = heat.current.speedMap();
      if (!sp) return null;
      const vals = sp.filter((v) => v > 0);
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      return (i: number) => {
        const v = sp[Math.floor(dists[i] / BUCKET_M)];
        return v > 0 ? { color: speedColor(v, lo, hi), opacity: 0.95 } : null;
      };
    }
    if (heatMode === "delta") {
      const dm = heat.current.deltaMap();
      if (!dm) return null;
      return (i: number) => {
        const v = dm[Math.floor(dists[i] / BUCKET_M)];
        return Number.isFinite(v) ? deltaColor(v, 0.05) : null;
      };
    }
    if (heatMode === "duel" && rival && me && data.mini_zone_len) {
      const diff = miniDuel(me.mini, rival.mini);
      const zl = data.mini_zone_len;
      return (i: number) => {
        const v = diff[Math.floor(dists[i] / zl)];
        return Number.isFinite(v) ? deltaColor(v, 0.3) : null;
      };
    }
    return null;
  })();
  const segs = segColor ? heatSegments(dists, lapLen) : [];
  const heatHint =
    heatMode === "duel" && !rival
      ? t("live.mapDuelPick")
      : heatMode !== "off" && !segColor
        ? t("live.mapHeatWaiting")
        : null;

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      <div className="absolute top-1 right-1 z-10 flex gap-1">
        {(["off", "speed", "delta", "duel"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setHeatMode(m)}
            className={cn(
              "rounded border px-2 py-0.5 text-micro uppercase tracking-wider",
              heatMode === m ? "border-primary text-primary bg-primary/10" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`live.mapHeat_${m}`)}
          </button>
        ))}
      </div>
      {heatHint && <p className="absolute bottom-1 left-2 z-10 text-micro text-muted-foreground">{heatHint}</p>}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="w-full h-full">
        {pitPath && (
          <path d={pitPath} fill="none" className={MAP_PIT} strokeWidth={12} strokeLinejoin="round" strokeLinecap="round">
            <title>{t("live.mapPitLane")}</title>
          </path>
        )}
        {spots.map((sp) => {
          const [x, y] = project([sp.x, sp.z]);
          return <circle key={`spot${sp.kind}`} cx={x} cy={y} r={3} className="fill-[#9ca3af] dark:fill-[#4b5565]" />;
        })}
        {paths.map((d, i) => (
          <path key={`edge${i}`} d={d} fill="none" className={MAP_ROAD_EDGE} strokeWidth={34} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {paths.map((d, i) => (
          <path key={`base${i}`} d={d} fill="none" className={MAP_ROAD} strokeWidth={28} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {segColor &&
          segs.map(([i, j]) => {
            const c = segColor(i);
            if (!c) return null;
            const [x1, y1] = project(pts[i]);
            const [x2, y2] = project(pts[j]);
            return (
              <line key={`h${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={c.color} strokeOpacity={c.opacity} strokeWidth={16} strokeLinecap="round" />
            );
          })}
        {sectors &&
          sectors.map((sp, i) =>
            showSectorYellow(flags[i], phase) && sp.length >= 2 ? (
              <path
                key={`y${i}`}
                d={pathOf(sp.map(project), false)}
                fill="none"
                stroke="#facc15"
                strokeOpacity={0.9}
                strokeWidth={14}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null,
          )}
        {!segColor &&
          paths.map((d, i) => (
            <path key={`dash${i}`} d={d} fill="none" className={MAP_CENTER} strokeWidth={3} strokeDasharray="3 14" strokeLinejoin="round" />
          ))}
        {ticks.map((tk) => {
          // Borne de secteur : barre en travers de la route + étiquette
          // en pastille, posée côté extérieur du circuit.
          const [cx, cy] = project(pts[tk.idx]);
          const [ax, ay] = project(pts[Math.max(tk.idx - 2, 0)]);
          const [bx, by] = project(pts[Math.min(tk.idx + 2, pts.length - 1)]);
          const len = Math.hypot(bx - ax, by - ay) || 1;
          let nx = -(by - ay) / len;
          let ny = (bx - ax) / len;
          if ((cx - W / 2) * nx + (cy - H / 2) * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
          const lx = cx + nx * 54;
          const ly = cy + ny * 54;
          return (
            <g key={tk.label}>
              <title>{tk.start ? `${tk.label} — ${t("live.mapStartLine")}` : tk.label}</title>
              <line x1={cx - nx * 20} y1={cy - ny * 20} x2={cx + nx * 20} y2={cy + ny * 20} stroke="#0A0E1A" strokeWidth={10} strokeLinecap="round" />
              <line
                x1={cx - nx * 18}
                y1={cy - ny * 18}
                x2={cx + nx * 18}
                y2={cy + ny * 18}
                stroke="#ffffff"
                strokeWidth={5}
                strokeLinecap={tk.start ? "butt" : "round"}
                strokeDasharray={tk.start ? "6 6" : undefined}
              />
              <rect x={lx - 29} y={ly - 18} width={58} height={36} rx={9} fill="#0A0E1A" stroke="#ffffff" strokeWidth={2} />
              <text x={lx} y={ly + 8} textAnchor="middle" fontSize={24} fontWeight="bold" fill="#ffffff">
                {tk.label}
              </text>
            </g>
          );
        })}
        <CornerLabels track={data.session?.track ?? ""} pts={pts} dists={dists} lapLen={lapLen} project={project} />
        <IncidentDots track={data.session?.track ?? ""} pts={pts} dists={dists} project={project} />
        {data.standings
          .slice()
          .sort((a, b) => Number(a.is_player) - Number(b.is_player))
          .map((s) => {
            if (s.pos_x === 0 && s.pos_z === 0) return null;
            const [x, y] = project([s.pos_x, s.pos_z]);
            const picked = rival != null && s.id === rival.id;
            return (
              <g
                key={s.id || s.position}
                onClick={() => !s.is_player && setDuelId(picked ? null : (s.id ?? null))}
                className={s.is_player ? undefined : "cursor-pointer"}
                opacity={s.in_pits ? 0.55 : 1}
              >
                <circle
                  cx={x}
                  cy={y}
                  r={s.is_player ? 20 : 13}
                  fill={s.is_player ? "#FFB400" : classSolidColor(s.vehicle_class)}
                  stroke={picked ? "#ffffff" : "#0A0E1A"}
                  strokeWidth={picked ? 5 : 3}
                >
                  <title>
                    P{s.position} {s.driver} — {classLabel(s.vehicle_class)}
                  </title>
                </circle>
                <text x={x} y={y + (s.is_player ? 7 : 5)} textAnchor="middle" fontSize={s.is_player ? 22 : 15} fontWeight="bold" fill="#0A0E1A" pointerEvents="none">
                  {s.position}
                </text>
              </g>
            );
          })}
      </svg>
    </div>
  );
}

// ── Classement ───────────────────────────────────────────────────────────────

/** Ordre canonique des classes pour la barre de filtres du classement. */
const STANDINGS_CLASS_ORDER = [
  "Hypercar",
  "LMP2_ELMS",
  "LMP2_WEC",
  "LMP3",
  "GT3",
  "GTE",
  "Innovative",
];

function StandingsTable({ standings }: { standings: LiveStanding[] }) {
  const { t } = useTranslation();
  // Filtre par classe : ensemble vide = toutes affichées (comportement par défaut).
  // Retenu d'une visite à l'autre ; seules les classes présentes dans la session
  // comptent (`selected`), sinon un filtre GT3 laissé d'une course précédente
  // viderait le tableau d'une course sans GT3.
  const [activeClasses, setActiveClasses] = usePageState<Set<string>>(
    "live.classes",
    () => new Set(),
  );

  // Classes réellement présentes dans la session, dans l'ordre canonique.
  const presentClasses = useMemo(() => {
    const set = new Set(standings.map((s) => liveClassKey(s.vehicle_class)));
    const ordered = STANDINGS_CLASS_ORDER.filter((k) => set.has(k));
    const extras = [...set].filter((k) => !STANDINGS_CLASS_ORDER.includes(k));
    return [...ordered, ...extras];
  }, [standings]);

  const selected = useMemo(
    () => new Set(presentClasses.filter((k) => activeClasses.has(k))),
    [presentClasses, activeClasses],
  );

  const shown =
    selected.size === 0
      ? standings
      : standings.filter((s) => selected.has(liveClassKey(s.vehicle_class)));

  const toggleClass = (k: string) =>
    setActiveClasses((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const sectorOf = (s: LiveStanding, i: number) =>
    i === 0 ? s.last_s1 : i === 1 ? s.last_s2 : s.last_s3;
  const sectorBest = (s: LiveStanding, i: number) =>
    i === 0
      ? s.is_class_best_s1
      : i === 1
        ? s.is_class_best_s2
        : s.is_class_best_s3;
  return (
    <div className="flex flex-col gap-2">
      {presentClasses.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {presentClasses.map((k) => {
            const on = selected.size === 0 || selected.has(k);
            return (
              <button
                key={k}
                onClick={() => toggleClass(k)}
                className={cn(
                  "rounded transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  on ? "opacity-100" : "opacity-35 hover:opacity-60",
                )}
                aria-pressed={on}
                title={k}
              >
                <ClassBadge carClass={k} solid />
              </button>
            );
          })}
          {selected.size > 0 && (
            <button
              onClick={() => setActiveClasses(new Set())}
              className="ml-1 text-micro text-muted-foreground underline hover:text-foreground"
            >
              {t("live.filterAllClasses")}
            </button>
          )}
        </div>
      )}
      <Table className="w-full text-xs">
        {/* En-tête ambre propre au Live : on neutralise les défauts dorés des
            primitives (tint primary, texte jaune) via des overrides `[&_tr]`/`[&_th]`. */}
        <TableHeader className="[&_tr]:bg-amber-500/15 dark:[&_tr]:bg-amber-500/15 [&_tr]:border-y [&_tr]:border-amber-500/40 [&_tr]:hover:bg-amber-500/15 [&_th]:text-amber-700 dark:[&_th]:text-amber-200 [&_th]:font-medium">
          <TableRow>
            <TableHead className="text-center px-2 py-1">{t("live.stPos")}</TableHead>
            <TableHead className="text-center px-1 py-1">{t("live.stCls")}</TableHead>
            <TableHead className="text-left px-2 py-1">{t("live.stDriver")}</TableHead>
            <TableHead className="text-left px-2 py-1">{t("live.stCar")}</TableHead>
            <TableHead className="text-left px-2 py-1">{t("live.stClass")}</TableHead>
            <TableHead className="text-right px-2 py-1">{t("live.stLast")}</TableHead>
            <TableHead className="text-right px-2 py-1">{t("live.stBest")}</TableHead>
            <TableHead className="text-right px-1.5 py-1">S1</TableHead>
            <TableHead className="text-right px-1.5 py-1">S2</TableHead>
            <TableHead className="text-right px-1.5 py-1">S3</TableHead>
            <TableHead className="text-right px-2 py-1">{t("live.stGap")}</TableHead>
            <TableHead className="text-center px-1.5 py-1">{t("live.stStops")}</TableHead>
            <TableHead className="text-center px-1.5 py-1">{t("live.stPen")}</TableHead>
            <TableHead className="text-left px-2 py-1">{t("live.stState")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((s) => {
            const classColor = liveClassColor(s.vehicle_class);
            return (
            <TableRow
              key={s.position}
              className={cn(
                "border-b border-border/40",
                s.is_player && "bg-primary/10",
                s.in_pits && "opacity-60"
              )}
              style={
                classColor
                  ? { boxShadow: `inset 3px 0 0 ${classColor}` }
                  : undefined
              }
            >
              <TableCell className={cn("text-center px-2 py-1 font-bold", podiumColor(s.position))}>
                {s.position}
              </TableCell>
              <TableCell className="text-center px-1 py-1 text-muted-foreground">
                {s.class_position}
              </TableCell>
              <TableCell
                className={cn(
                  "px-2 py-1 font-medium whitespace-nowrap",
                  s.is_player && "text-primary"
                )}
              >
                {s.driver}
              </TableCell>
              <TableCell className="px-2 py-1 whitespace-nowrap text-muted-foreground">
                {s.vehicle_name}
              </TableCell>
              <TableCell className="px-2 py-1 whitespace-nowrap">
                <ClassBadge carClass={liveClassKey(s.vehicle_class)} />
              </TableCell>
              <TableCell className="text-right px-2 py-1 font-mono">
                {fmtLap(s.last_lap_time)}
              </TableCell>
              <TableCell
                className={cn(
                  "text-right px-2 py-1 font-mono",
                  s.is_class_best_lap && "text-purple font-semibold"
                )}
              >
                {fmtLap(s.best_lap_time)}
              </TableCell>
              {[0, 1, 2].map((i) => (
                <TableCell
                  key={i}
                  className={cn(
                    "text-right px-1.5 py-1 font-mono",
                    sectorBest(s, i) && "text-purple font-semibold"
                  )}
                >
                  {fmtSec(sectorOf(s, i))}
                </TableCell>
              ))}
              <TableCell className="text-right px-2 py-1 font-mono">
                {s.position === 1
                  ? "—"
                  : fmtGap(s.time_behind_leader, s.laps_behind_leader, t)}
              </TableCell>
              <TableCell className="text-center px-1.5 py-1">{s.num_pitstops}</TableCell>
              <TableCell
                className={cn(
                  "text-center px-1.5 py-1",
                  s.num_penalties > 0 && "text-destructive font-bold"
                )}
              >
                {s.num_penalties}
              </TableCell>
              <TableCell className="px-2 py-1 whitespace-nowrap text-muted-foreground">
                {s.in_pits
                  ? t("live.statePit")
                  : s.finish_status === 2
                    ? "DNF"
                    : s.finish_status === 3
                      ? "DQ"
                      : s.finish_status === 1
                        ? t("live.stateFinished")
                        : t("live.stateRunning")}
              </TableCell>
            </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
