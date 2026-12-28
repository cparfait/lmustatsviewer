import { lazy, Suspense, useEffect } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { listen } from "@tauri-apps/api/event";
import { Loader2 } from "lucide-react";
import { QuickNav } from "@/components/layout/QuickNav";
import { Header } from "@/components/layout/Header";
import { WindowDragStrip } from "@/components/layout/WindowControls";
import { Footer } from "@/components/layout/Footer";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { UpdateBanner } from "@/components/UpdateBanner";
import { GameProfileBanner } from "@/components/GameProfileBanner";
import { SetupReminderBanner } from "@/components/SetupReminderBanner";
import { Dashboard } from "@/routes/Dashboard";
import { Onboarding } from "@/routes/Onboarding";
import { GuidedTour } from "@/components/GuidedTour";
import { NotFound } from "@/routes/NotFound";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DialogHost } from "@/components/DialogHost";
import { VoiceDownloads } from "@/components/VoiceDownloads";
import { isTauri } from "@/lib/api";
import { LaunchIntro } from "@/components/LaunchIntro";
import { useWhatsNewStore } from "@/stores/whatsNew";
import { useAppStore } from "@/stores/app";
import { useLaunchIntroPlaying } from "@/stores/launchIntro";
import { fetchBenchmarks } from "@/lib/ohne_speed";
import { useSpotter } from "@/lib/useSpotter";
import { usePitLoss } from "@/lib/usePitLoss";
import { useCommunityPriors } from "@/lib/useCommunityPriors";
import { useOllamaPreload } from "@/lib/ai/useOllamaPreload";
import { useRacePrep } from "@/lib/racePlan/useRacePrep";
import { useLiveEvents } from "@/lib/useLiveEvents";
import { useNeutralSetupCapture } from "@/lib/useNeutralSetupCapture";
import { usePitAutoEnergy } from "@/lib/usePitAutoEnergy";
import { useSessionSetupAutoload } from "@/lib/useSessionSetupAutoload";
import { useBoxDebrief } from "@/lib/useBoxDebrief";
import { useStreamEvents } from "@/lib/raceEvents";
import { BoxDebriefCard } from "@/components/BoxDebriefCard";
import { useCoachVoice } from "@/lib/useCoachVoice";
import { useCornerCoach } from "@/lib/useCornerCoach";
import { useBrakeZones } from "@/lib/useBrakeZones";
import { useChassisMeasure } from "@/lib/chassis/useChassisMeasure";
import { useRaceInsights } from "@/lib/insights/useRaceInsights";
import { RaceEngineerHost } from "@/components/RaceEngineerHost";
import { useRegieAutostart, useRegiePit } from "@/lib/regie";
import { useUnitsSync } from "@/lib/useUnitsSync";
import { CostNoticeDialog } from "@/components/CostNoticeDialog";
import { listenerBag } from "@/lib/listenerBag";
import { useToolLauncher } from "@/lib/toolLauncher";
import { useWidgetServerAutostart } from "@/lib/widgetServer";
import { useRecordBeeps } from "@/lib/useRecordBeeps";
import { useDriveCues } from "@/lib/useDriveCues";
import { useReviewMarks } from "@/lib/reviewMarks";
import { useRadioAudio } from "@/lib/useRadioAudio";
import { useRadioFeedback } from "@/lib/engineer/useRadioFeedback";
import { CommunityInvite } from "@/components/CommunitySettings";
import { LiveSuggestCard } from "@/components/LiveSuggestCard";
import { useOverlayAutoOpen, useOverlayShortcut } from "@/lib/useOverlayShortcut";
import { useCommunitySync } from "@/lib/useCommunitySync";
import { useGameVoicesMute } from "@/lib/useGameVoicesMute";
import { useDeepLinks } from "@/lib/useDeepLinks";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TrackModsLaunchWatch } from "@/components/TrackModsSettings";

// Pages chargées à la demande : seul l'accueil (Dashboard), l'onboarding et
// la page 404 font partie du premier chargement. Le reste arrive au premier
// passage sur la page (audit 2026-11-23 : 5 Mo de JS au démarrage).
// Fenêtre « Mise à jour installée » : elle lit le journal des versions (~500 Ko), qui
// ne fait donc plus partie du chargement initial (audit 5.1).
const WhatsNewHost = lazy(() => import("@/components/WhatsNewModal").then((m) => ({ default: m.WhatsNewHost })));
const Sessions = lazy(() => import("@/routes/Sessions").then((m) => ({ default: m.Sessions })));
const GameReplays = lazy(() => import("@/routes/GameReplays"));
const ReplayDock = lazy(() => import("@/components/replay/ReplayDock").then((m) => ({ default: m.ReplayDock })));
const SessionDetail = lazy(() => import("@/routes/SessionDetail").then((m) => ({ default: m.SessionDetail })));
const Records = lazy(() => import("@/routes/Records").then((m) => ({ default: m.Records })));
const Classement = lazy(() => import("@/routes/Classement").then((m) => ({ default: m.Classement })));
const Setups = lazy(() => import("@/routes/Setups").then((m) => ({ default: m.Setups })));
const SetupDetail = lazy(() => import("@/routes/SetupDetail").then((m) => ({ default: m.SetupDetail })));
const SetupCompare = lazy(() => import("@/routes/SetupCompare").then((m) => ({ default: m.SetupCompare })));
const Strategy = lazy(() => import("@/routes/Strategy").then((m) => ({ default: m.Strategy })));
const Coach = lazy(() => import("@/routes/Coach").then((m) => ({ default: m.Coach })));
const Live = lazy(() => import("@/routes/Live").then((m) => ({ default: m.Live })));
const Telemetry = lazy(() => import("@/routes/Telemetry").then((m) => ({ default: m.Telemetry })));
const TelemetryView = lazy(() => import("@/routes/TelemetryView").then((m) => ({ default: m.TelemetryView })));
const ConfigV2 = lazy(() => import("@/routes/ConfigV2").then((m) => ({ default: m.ConfigV2 })));
const Overlays = lazy(() => import("@/routes/Overlays").then((m) => ({ default: m.Overlays })));
const Changelog = lazy(() => import("@/routes/Changelog").then((m) => ({ default: m.Changelog })));
const Profile = lazy(() => import("@/routes/Profile").then((m) => ({ default: m.Profile })));

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const isLive = location.pathname.startsWith("/live");
  const { configLoaded, isConfigured, onboardingSkipped, onboardingActive, init } = useAppStore();
  const whatsNewOpen = useWhatsNewStore((s) => s.open);
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const engineerPicked = useAppStore((s) => s.engineerPicked);
  // Fenêtres et voix du démarrage : après l'animation de lancement.
  const introPlaying = useLaunchIntroPlaying();

  useEffect(() => {
    init();
  }, [init]); // `init` est une action de store stable → effet exécuté une seule fois

  // Préchargement en tâche de fond des références OhneSpeed (cache module, 1×/
  // lancement) → page Références + badges de tier instantanés ensuite. Best-effort.
  useEffect(() => {
    fetchBenchmarks().catch(() => {});
  }, []);

  // Préchargement de la page Classements (onglet « Ma position ») : au lancement, puis
  // après chaque nouvelle donnée indexée (attente de 3 s pour regrouper les rafales),
  // jamais pendant le Live : ce qui a été indexé pendant le Live est préchargé en le
  // quittant (`isLive` ne change qu'en entrant ou en sortant, jamais à chaque trame).
  // La page s'affiche ensuite sans attente.
  const dataVersion = useAppStore((s) => s.dataVersion);
  useEffect(() => {
    if (!configLoaded || !isConfigured || isLive) return;
    const id = setTimeout(
      () => void import("@/routes/Classement").then((m) => m.preloadMyPositions()),
      3000,
    );
    return () => clearTimeout(id);
  }, [configLoaded, isConfigured, dataVersion, isLive]);

  // Spotter « à la demande » : raccourcis globaux Statut / Mute / Répète.
  useSpotter();
  // Benchmark automatique du temps perdu au stand (T13 #152) → alimente #151.
  usePitLoss();
  useCommunityPriors();
  // Coach IA sur Ollama : modèle mis en mémoire au lancement.
  useOllamaPreload();
  useUnitsSync();
  useRegieAutostart();
  useRegiePit();
  useToolLauncher();
  useWidgetServerAutostart();
  useRecordBeeps();
  useDriveCues();
  useReviewMarks();
  useRadioAudio();
  useRadioFeedback();
  // Programme d'essais : préparation de course cochée toute seule (circuit × voiture).
  useRacePrep();
  // Zones de freinage des tours propres (carte de la communauté).
  useBrakeZones();
  // Événements de piste (incidents sur la carte, temps forts des sessions).
  useLiveEvents();
  // Setup « Balanced » du jeu chargé : gardé comme base neutre (setup complet du Coach IA).
  useNeutralSetupCapture();
  // Énergie au menu des stands réglée toute seule (opt-in, écritures dans le jeu).
  usePitAutoEnergy();
  // Setup prévu pour la séance (essais, qualif, warm-up, course, pluie) chargé au garage.
  useSessionSetupAutoload();
  // Bilan au box (Atelier, opt-in) : équilibre du relais + une correction proposée.
  useBoxDebrief();
  // Événements de course pour les widgets de stream (Atelier, opt-in).
  useStreamEvents();
  // Coach IA vocal : raccourci global push-to-talk → question libre → réponse parlée.
  useCoachVoice();
  // Coach par virage : conseils vocaux automatiques en roulage (fenêtre de délivrance).
  useCornerCoach();
  // Mesures châssis de la séance (équilibre, TC/ABS, talonnage, essai de réglage).
  useChassisMeasure();
  useRaceInsights();
  // Raccourci global Afficher/Masquer les overlays.
  useOverlayShortcut();
  // Fenêtre des widgets ouverte au démarrage (sinon seulement via la page Overlays).
  useOverlayAutoOpen();
  // Partage communautaire (opt-in) : envoi des sessions + reprise après coupure.
  useCommunitySync();
  // Voix du jeu coupées en séance (opt-in), remises à la fermeture ou en décochant.
  useGameVoicesMute();

  // Resynchronisation auto quand l'utilisateur revient sur l'app après avoir
  // couru dans LMU (sync delta silencieuse — seuls les nouveaux XML sont relus).
  useEffect(() => {
    const trySync = () => {
      // Inutile de synchroniser pendant qu'on regarde le Live.
      if (window.location.pathname.startsWith("/live")) return;
      useAppStore.getState().syncQuiet();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") trySync();
    };
    window.addEventListener("focus", trySync);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", trySync);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Liens `lmustats://setup/<id>` du site : téléchargement proposé (nom modifiable),
  // une fois l'app configurée (dossier du jeu connu).
  useDeepLinks(configLoaded && isConfigured && !onboardingActive);

  // Navigation déclenchée depuis le menu du system tray.
  useEffect(() => {
    const bag = listenerBag();
    listen<string>("tray-nav", (e) => navigate(e.payload)).then(bag.add);
    return () => {
      bag.dispose();
    };
  }, [navigate]);

  // Tant que la configuration n'est pas chargée, on n'affiche rien.
  if (!configLoaded) {
    return (
      <div className="min-h-screen flex flex-col">
        <WindowDragStrip />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  // L'onboarding peut être passé (`onboardingSkipped`) pour entrer dans l'app
  // sans le jeu. Le choix n'est **pas** persisté : au prochain lancement,
  // l'assistant revient tant que rien n'est renseigné.
  // `onboardingActive` : l'assistant reste affiché jusqu'à son bilan, même si
  // l'import vient de rendre l'app « configurée ».
  const needsOnboarding = (!isConfigured || onboardingActive) && !onboardingSkipped && !isLive;
  // Choix Derek / Nina dû après la mise à jour : pas de voix téléchargée avant lui. En Live, la
  // page attend mais la voix part, sinon l'ingénieur se tairait en course.
  const pickDue = configLoaded && isConfigured && !engineerPicked;
  const showSetupReminder = !isConfigured && onboardingSkipped && !isLive;

  return (
    <TooltipProvider>
    <div className="min-h-screen flex flex-col">
      {/* Ingénieur de course : annonces live actives sur toutes les pages. */}
      <RaceEngineerHost />
      <DialogHost />
      {/* Circuit modé actif et jeu lancé hors de l'app (Steam) : alerte (D-64 §14). */}
      {!isLive && <TrackModsLaunchWatch />}
      {/* Voix Derek de la langue (D-81), ingénieur vocal allumé seulement : téléchargée sans
          question à l'activation, au lancement et à chaque changement de langue (D-83), après les
          nouveautés de la mise à jour. Ses phrases préparées suivent seules. */}
      {voiceOn && !needsOnboarding && !whatsNewOpen && !(pickDue && !isLive) && !introPlaying && <PiperAutoDownload />}
      <CostNoticeDialog />
      <BoxDebriefCard />
      {/* Animation de lancement (désactivable dans Configuration → Préférences). */}
      {!isLive && <LaunchIntro />}
      {!isLive && !needsOnboarding && <Header />}
      {needsOnboarding && <WindowDragStrip />}
      {!isLive && !needsOnboarding && <UpdateBanner />}
      {!isLive && !needsOnboarding && <GameProfileBanner />}
      {showSetupReminder && <SetupReminderBanner />}
      <main
        className={
          isLive
            ? "flex-1"
            : "mx-auto w-full max-w-[1800px] flex-1 px-4 py-6"
        }
      >
        {needsOnboarding ? (
          <Onboarding />
        ) : (
          <ErrorBoundary>
          <Suspense
            fallback={
              <PageSkeleton />
            }
          >
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/sessions" element={<Sessions />} />
            <Route path="/sessions/:id" element={<SessionDetail />} />
            <Route path="/replays" element={<GameReplays />} />
            <Route path="/records" element={<Records />} />
            <Route path="/references" element={<Navigate to="/classement?tab=references" replace />} />
            <Route path="/classement" element={<Classement />} />
            <Route path="/setups" element={<Setups />} />
            <Route path="/setups/:id" element={<SetupDetail />} />
            <Route path="/setups/compare" element={<SetupCompare />} />
            <Route path="/live" element={<Live />} />
            <Route path="/strategy" element={<Strategy />} />
            <Route path="/coach" element={<Coach />} />
            <Route path="/telemetry" element={<Telemetry />} />
            <Route path="/telemetry/view" element={<TelemetryView />} />
            <Route path="/overlays" element={<Overlays />} />
            {/* Config V2 = seule page de configuration. */}
            <Route path="/config" element={<ConfigV2 />} />
            <Route path="/changelog" element={<Changelog />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </ErrorBoundary>
        )}
      </main>
      {!isLive && !needsOnboarding && <Footer />}
      {!isLive && !needsOnboarding && <ScrollToTop />}
      {/* Navigation rapide : Ctrl+K, Alt+1…9, défilement retenu au retour (Live compris). */}
      {!needsOnboarding && <QuickNav />}
      {/* Régie du replay du jeu : visible seulement pendant la lecture d'un replay. */}
      {!needsOnboarding && (
        <Suspense fallback={null}>
          <ReplayDock />
        </Suspense>
      )}
      {/* Visite guidée — ouverte à la fin de l'onboarding ou depuis l'aide « ? ». */}
      {!isLive && <GuidedTour />}
      {/* Nouveautés : au premier lancement qui suit une mise à jour (ou depuis le journal). */}
      <Suspense fallback={null}>
        <WhatsNewHost blocked={isLive || needsOnboarding || introPlaying} pickDue={pickDue} />
      </Suspense>
      {/* Invitation au partage communautaire : avant la visite guidée (D-88), puis une fois après un record. */}
      <CommunityInvite blocked={isLive || needsOnboarding || whatsNewOpen || pickDue || introPlaying} />
      {/* Séance qui démarre dans le jeu : proposer la page Live. */}
      <LiveSuggestCard blocked={isLive || needsOnboarding} />
    </div>
    </TooltipProvider>
  );
}

/**
 * Voix de l'ingénieur dans la langue de l'app (D-81), monté seulement ingénieur allumé : les
 * joueurs qui ne s'en servent pas ne téléchargent rien. La voix manquante part sans question,
 * avec une fenêtre de progression (D-83).
 */
function PiperAutoDownload() {
  if (!isTauri()) return null;
  return <VoiceDownloads kind="tts" variant="automatic" />;
}
