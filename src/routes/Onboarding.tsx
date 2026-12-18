import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { narrateOnboarding, stopOnboardingNarration, type OnboardingVoiceStep } from "@/lib/onboardingNarration";
import { setTourVoiceEnabled, tourVoiceEnabled } from "@/lib/tourNarration";
import { useTranslation } from "react-i18next";
import { LanguageSelect } from "@/components/LanguageSelect";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { VoiceDownloads } from "@/components/VoiceDownloads";
import { LmuWordmark } from "@/components/layout/LmuWordmark";
import {
  FolderOpen,
  Loader2,
  CheckCircle,
  AlertTriangle,
  FolderSearch,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAppStore } from "@/stores/app";
import { useLaunchIntroPlaying } from "@/stores/launchIntro";
import { useWhatsNewStore } from "@/stores/whatsNew";
import { toast } from "@/stores/dialogs";
import { config, isTauri } from "@/lib/api";
import type { DetectResult, IndexReport } from "@/lib/api";
import { tools, type KnownTool } from "@/lib/toolLauncher";
import { cn } from "@/lib/utils";
import { TITLE_PAGE } from "@/lib/titles";

// Réglages du premier lancement (voix, nom du pilote) : chargés à la demande.
const SetupPreferences = lazy(() => import("@/components/onboarding/SetupPreferences"));

type Step =
  | "idle"
  | "detecting"
  | "detected"
  | "prefs"
  | "error"
  | "manual";

export function Onboarding() {
  const { t, i18n } = useTranslation();
  const runSetup = useAppStore((s) => s.runSetup);
  const skipOnboarding = useAppStore((s) => s.skipOnboarding);
  const setOnboardingActive = useAppStore((s) => s.setOnboardingActive);
  const [step, setStep] = useState<Step>("idle");
  const [detectResult, setDetectResult] = useState<DetectResult | null>(null);
  const [detectedTools, setDetectedTools] = useState<KnownTool[]>([]);
  // Nom retenu : le plus probable par défaut, modifiable dans la liste.
  const [playerChoice, setPlayerChoice] = useState("");
  // « Ce n'est pas moi » : nom tapé à la main.
  const [typingName, setTypingName] = useState(false);
  // Dossier choisi à la main : « Retour » y ramène.
  const [fromManual, setFromManual] = useState(false);
  const engineerOn = useAppStore((s) => s.voiceAnnouncements);
  const [report, setReport] = useState<IndexReport | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [manualPath, setManualPath] = useState("");
  // L'import tourne pendant les préférences ; on entre dans l'app quand les deux sont finis.
  const [importing, setImporting] = useState(false);
  // Avancement de l'import (`index-progress`, émis après chaque lot de fichiers).
  const [importPct, setImportPct] = useState(0);
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen<{ done: number; total: number }>("index-progress", ({ payload: { done, total } }) =>
      setImportPct(total > 0 ? Math.min(100, Math.round((100 * done) / total)) : 0),
    );
    return () => void off.then((f) => f()).catch(() => {});
  }, []);
  const [prefsDone, setPrefsDone] = useState(false);
  // Voix en cours de téléchargement : sa fenêtre d'abord, la visite ensuite (D-83).
  const [voiceSettled, setVoiceSettled] = useState(false);
  const onVoiceSettled = useCallback(() => setVoiceSettled(true), []);
  // Plus de page de bilan (D-83) : le nombre de sessions est déjà sur l'écran des réglages.
  // L'app s'ouvre avec la visite guidée, relançable par le « ? » de l'en-tête.
  useEffect(() => {
    if (step !== "prefs" || !prefsDone || importing || !report) return;
    if (engineerOn && !voiceSettled) return;
    stopOnboardingNarration();
    if (report.errors.length > 0) toast(`${report.errors.length} ${t("onboarding.errorsIgnored")}`);
    useAppStore.setState({ isConfigured: true, onboardingActive: false });
    // Invitation au partage, puis visite (`WhatsNewHost`, D-88).
    useWhatsNewStore.getState().setTourPending(true);
  }, [step, prefsDone, importing, report, engineerOn, voiceSettled, t]);

  // Voix de l'assistant : une phrase par écran (fichiers livrés avec l'app).
  const [voiceOn, setVoiceOn] = useState(tourVoiceEnabled);
  const voiceStep: OnboardingVoiceStep | null =
    step === "idle" ? "welcome" : step === "prefs" && !prefsDone ? "voice" : step === "detected" ? step : null;
  const introPlaying = useLaunchIntroPlaying();
  useEffect(() => {
    if (voiceStep && voiceOn && !introPlaying) void narrateOnboarding(voiceStep, i18n.language, t(`onboardingVoice.${voiceStep}`));
    else stopOnboardingNarration();
  }, [voiceStep, voiceOn, introPlaying, i18n.language, t]);
  useEffect(() => stopOnboardingNarration, []);
  // Base locale abîmée, mise de côté à ce démarrage : c'est pour cela qu'on revient ici.
  const [dbKept, setDbKept] = useState<string | null>(null);
  const [identityKept, setIdentityKept] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    void config.dbQuarantineNotice().then(setDbKept).catch(() => {});
    void config.dbQuarantineIdentityKept().then(setIdentityKept).catch(() => {});
  }, []);

  /** Cherche le jeu et les pilotes, puis montre ce qui est trouvé : rien n'est importé avant l'accord. */
  const detect = async (find: () => Promise<DetectResult>, manual: boolean, failMsg: string) => {
    setStep("detecting");
    try {
      const [result, installedTools] = await Promise.all([
        find(),
        tools.detectKnown().catch(() => []),
      ]);
      setDetectResult(result);
      setDetectedTools(installedTools);
      setPlayerChoice(result.player_name);
      // Aucun nom trouvé (pas encore de résultats) : le champ est ouvert d'office.
      setTypingName(!result.player_name);
      setFromManual(manual);
      setErrorMsg("");
      setStep("detected");
    } catch {
      setErrorMsg(failMsg);
      setStep("error");
    }
  };

  const handleAutoDetect = () => detect(config.detectLmu, false, t("onboarding.notDetected"));

  /**
   * Lance l'import puis enchaîne sur les préférences pendant qu'il tourne.
   * L'assistant reste affiché jusqu'à « Terminer » (sinon l'import terminé le ferme).
   */
  const startImport = async (run: () => Promise<IndexReport>) => {
    setOnboardingActive(true);
    setReport(null);
    setPrefsDone(false);
    setVoiceSettled(false);
    setImportPct(0);
    setImporting(true);
    setStep("prefs");
    try {
      setReport(await run());
    } catch (e) {
      setErrorMsg(String(e));
      setStep("error");
    } finally {
      setImporting(false);
    }
  };

  const doSetup = (lmuPath: string, playerName: string) =>
    startImport(() => runSetup(lmuPath, playerName));

  const handleConfirmSetup = () => {
    if (!detectResult) return;
    const name = playerChoice.trim() || detectResult.player_name;
    setPlayerChoice(name);
    doSetup(detectResult.lmu_path, name);
  };

  /** Nom vide : accepté seulement si aucun nom n'a été trouvé (pas encore de résultats). */
  const nameReady = !typingName || !!playerChoice.trim() || !detectResult?.player_name;

  const handleBrowse = async () => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: t("onboarding.selectLmuFolder"),
    });
    if (selected && typeof selected === "string") {
      setManualPath(selected);
    }
  };

  const handleManualSetup = async () => {
    const path = manualPath.trim();
    if (!path) return;
    // Même écran que la détection automatique : le pilote y est choisi avant l'import.
    await detect(() => config.inspectLmu(path), true, t("onboarding.resultsNotFound"));
  };

  return (
    <div className={cn("flex items-center justify-center min-h-[70vh]", step === "prefs" && !prefsDone && "short:-my-3")}>
      {/* Voix choisie, ingénieur allumé : elle part maintenant, avec sa fenêtre de progression (D-83). */}
      {engineerOn && prefsDone && step === "prefs" && (
        <VoiceDownloads kind="tts" variant="automatic" onSettled={onVoiceSettled} />
      )}
      <div className={cn("w-full space-y-6", step === "prefs" && !prefsDone ? "max-w-2xl" : "max-w-lg")}>
        {/* Réglages : le logo, déjà vu à l'écran d'avant, s'efface si la fenêtre est trop basse. */}
        <div className={cn("text-center space-y-2", step === "prefs" && !prefsDone && "fit:hidden")}>
          <div className="mx-auto mb-4 w-56 max-w-full [&>svg]:h-auto [&>svg]:w-full">
            <LmuWordmark />
          </div>
          <h1 className={TITLE_PAGE}>{t("onboarding.welcome")}</h1>
          {step === "idle" && <p className="text-sm text-muted-foreground">{t("onboarding.autoDetect")}</p>}
          {/* Langue d'abord : tout l'assistant (et la voix à télécharger) en dépend. */}
          {step === "idle" && (
            <div className="flex justify-center pt-1">
              <LanguageSelect align="center" className="h-9 w-60" />
            </div>
          )}
        </div>

        {dbKept && (
          <div role="alert" className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              {t("onboarding.dbQuarantined", { file: dbKept })}{" "}
              {t(identityKept ? "onboarding.dbIdentityKept" : "onboarding.dbIdentityLost")}
            </p>
          </div>
        )}

        {/* Bloc de l'étape courante. La voix de l'assistant (même préférence que la
            voix de la visite guidée) est posée dedans, en haut à droite. */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setTourVoiceEnabled(!voiceOn);
              setVoiceOn(!voiceOn);
            }}
            aria-label={t(voiceOn ? "tour.voiceOn" : "tour.voiceOff")}
            title={t(voiceOn ? "tour.voiceOn" : "tour.voiceOff")}
            className={cn(
              "absolute z-10 grid place-items-center rounded-md text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              // Préférences : le premier bloc est le bandeau d'import, plus bas qu'une carte.
              step === "prefs" && !prefsDone ? "right-1 top-[3px] h-7 w-7" : "right-3 top-3 h-8 w-8",
            )}
          >
            {voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

        {step === "idle" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-primary" />
                {t("onboarding.autoConfig")}
              </CardTitle>
              <CardDescription>
                {t("onboarding.autoConfigDesc")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-muted/40 rounded-md p-4 space-y-2 text-sm">
                {[
                  "detectSteam",
                  "scanXml",
                  "detectDriver",
                  "detectTools",
                  "indexAll",
                ].map((k) => (
                  <div key={k} className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-success shrink-0" />
                    <span>{t(`onboarding.${k}`)}</span>
                  </div>
                ))}
              </div>
              <Button className="w-full" size="lg" onClick={handleAutoDetect}>
                <FolderOpen className="h-4 w-4 mr-2" />
                {t("onboarding.startDetect")}
              </Button>
              <Button
                variant="ghost"
                className="w-full text-muted-foreground"
                onClick={() => setStep("manual")}
              >
                <FolderSearch className="h-4 w-4 mr-2" />
                {t("onboarding.orChooseFolder")}
              </Button>
            </CardContent>
          </Card>
        )}

        {step === "detecting" && (
          <Card role="status">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                {t("onboarding.detecting")}
              </CardTitle>
              <CardDescription>{t("onboarding.detectingDesc")}</CardDescription>
            </CardHeader>
          </Card>
        )}

        {step === "detected" && detectResult && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-success" />
                {t("onboarding.detected")}
              </CardTitle>
              <CardDescription>{t("onboarding.detectedDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="bg-muted/40 rounded-md p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t("onboarding.lmuPath")}
                  </span>
                  <span className="font-mono text-xs break-all text-right max-w-[60%]">
                    {detectResult.lmu_path}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("onboarding.detectedDriver")}
                  </span>
                  {typingName ? (
                    <Input
                      autoFocus
                      value={playerChoice}
                      onChange={(e) => setPlayerChoice(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && nameReady && handleConfirmSetup()}
                      aria-label={t("onboarding.detectedDriver")}
                      placeholder={t("onboarding.typeName")}
                      className="h-8 max-w-[60%]"
                    />
                  ) : (detectResult.player_candidates?.length ?? 0) > 1 ? (
                    <Select
                      value={playerChoice}
                      onValueChange={setPlayerChoice}
                      ariaLabel={t("onboarding.detectedDriver")}
                      className="h-8 max-w-[60%]"
                      options={detectResult.player_candidates.map((n) => ({ value: n, label: n }))}
                    />
                  ) : (
                    <span className="font-medium">
                      {detectResult.player_name || "—"}
                    </span>
                  )}
                </div>
                {typingName && <p className="text-right text-xs text-muted-foreground">{t("onboarding.typeNameHint")}</p>}
                {detectResult.player_name && (
                  <div className="text-right">
                    <button
                      type="button"
                      className="text-xs font-medium text-primary underline-offset-2 hover:underline"
                      onClick={() => {
                        setPlayerChoice(typingName ? detectResult.player_name : "");
                        setTypingName(!typingName);
                      }}
                    >
                      {t(typingName ? "onboarding.useDetected" : "onboarding.notMe")}
                    </button>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t("onboarding.xmlFilesFound")}
                  </span>
                  <span className="font-mono">{detectResult.xml_count}</span>
                </div>
                {detectedTools.length > 0 && (
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{t("onboarding.detectedTools")}</span>
                    <span className="max-w-[60%] text-right font-medium">{detectedTools.map(({ name }) => name).join(", ")}</span>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => setStep(fromManual ? "manual" : "idle")}
                  className="flex-1"
                >
                  {t("onboarding.back")}
                </Button>
                <Button className="flex-1" onClick={handleConfirmSetup} disabled={!nameReady}>
                  <FolderOpen className="h-4 w-4 mr-2" />
                  {t("onboarding.confirmAndIndex")}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "prefs" && !prefsDone && (
          <Suspense
            fallback={
              <div className="flex justify-center p-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            }
          >
            <SetupPreferences
              importing={importing}
              sessions={report?.sessions_created ?? null}
              onDone={() => {
                setPrefsDone(true);
                // Derek ou Nina choisi ici : pas de page de choix ensuite.
                void useAppStore.getState().setEngineerPicked().catch(() => {});
              }}
              driverName={playerChoice}
            />
          </Suspense>
        )}

        {step === "prefs" && prefsDone && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                {importing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <CheckCircle className="h-4 w-4 text-success" />
                )}
                {importing ? t("onboarding.indexing") : t("onboarding.prefsImported", { n: report?.sessions_created ?? 0 })}
              </CardTitle>
              {importing && <CardDescription>{t("onboarding.indexingDesc")}</CardDescription>}
            </CardHeader>
            {importing && (
              <CardContent>
                <div className="space-y-2 rounded-md bg-muted/40 p-4">
                  <div className="flex items-center gap-3">
                    <div
                      role="progressbar"
                      aria-label={t("onboarding.indexing")}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={importPct}
                      className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
                    >
                      <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${importPct}%` }} />
                    </div>
                    <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{importPct}%</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{t("onboarding.indexingTime")}</p>
                </div>
              </CardContent>
            )}
          </Card>
        )}

        {step === "error" && (
          <Card role="alert">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                {t("onboarding.detectFailed")}
              </CardTitle>
              <CardDescription className="break-words">{errorMsg}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setStep("idle");
                    setErrorMsg("");
                  }}
                  className="flex-1"
                >
                  {t("onboarding.retry")}
                </Button>
                <Button
                  className="flex-1"
                  onClick={() => {
                    setStep("manual");
                    setErrorMsg("");
                  }}
                >
                  <FolderSearch className="h-4 w-4 mr-2" />
                  {t("onboarding.chooseFolder")}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "manual" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <FolderSearch className="h-4 w-4 text-primary" />
                {t("onboarding.selectFolder")}
              </CardTitle>
              <CardDescription>
                {t("onboarding.selectFolderDesc")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                variant="outline"
                className="w-full h-auto py-4 justify-start gap-3"
                onClick={handleBrowse}
              >
                <FolderSearch className="h-5 w-5 text-primary shrink-0" />
                {/* `min-w-0` + `whitespace-normal` : sans ça le chemin choisi
                    déborde de la carte (le bouton impose `whitespace-nowrap`
                    et un enfant flex refuse de rétrécir sous son contenu). */}
                <div className="text-left min-w-0 flex-1 whitespace-normal">
                  <div className="text-sm font-medium">
                    {t("onboarding.browse")}
                  </div>
                  {manualPath ? (
                    <div className="font-mono text-xs text-muted-foreground mt-0.5 break-all">
                      {manualPath}
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {t("onboarding.selectLmuFolder")}
                    </div>
                  )}
                </div>
              </Button>
              <p className="text-xs text-muted-foreground">
                {t("onboarding.mustContain")}{" "}
                <code className="bg-muted px-1 rounded">
                  UserData\Log\Results
                </code>
              </p>
              {errorMsg && (
                <p className="text-xs text-destructive">{errorMsg}</p>
              )}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setStep("idle");
                    setErrorMsg("");
                  }}
                  className="flex-1"
                >
                  {t("onboarding.back")}
                </Button>
                <Button
                  className="flex-1"
                  onClick={handleManualSetup}
                  disabled={!manualPath.trim()}
                >
                  {t("onboarding.checkFolder")}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
        </div>

        {/* Échappatoire : entrer dans l'app sans le jeu (découverte, PC sans LMU).
            Non persisté → l'assistant est reproposé au prochain lancement tant
            que rien n'est renseigné. */}
        {(step === "idle" || step === "error" || step === "manual") && (
          <div className="text-center space-y-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={skipOnboarding}
            >
              <SkipForward className="h-3.5 w-3.5 mr-2" />
              {t("onboarding.skip")}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t("onboarding.skipHint")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
