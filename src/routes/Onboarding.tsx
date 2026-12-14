import { lazy, Suspense, useEffect, useState } from "react";
import { narrateOnboarding, stopOnboardingNarration, type OnboardingVoiceStep } from "@/lib/onboardingNarration";
import { setTourVoiceEnabled, tourVoiceEnabled } from "@/lib/tourNarration";
import { useTranslation } from "react-i18next";
import { dictLang, langLabel } from "@/i18n/dicts";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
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
import { useTourStore } from "@/stores/tour";
import { config, isTauri } from "@/lib/api";
import type { DetectResult, IndexReport } from "@/lib/api";
import { tools, type KnownTool } from "@/lib/toolLauncher";
import { cn } from "@/lib/utils";
import { TITLE_PAGE } from "@/lib/titles";

// Préférences du premier lancement (voix, sons, micro…) : chargées à la demande.
const SetupPreferences = lazy(() => import("@/components/onboarding/SetupPreferences"));

const LANGUAGES = [
  { code: "fr", flag: "/flags/fr.png" },
  { code: "en", flag: "/flags/gb.png" },
  { code: "es", flag: "/flags/es.png" },
  { code: "de", flag: "/flags/de.png" },
  { code: "it", flag: "/flags/it.png" },
  { code: "pt", flag: "/flags/br.png" },
  { code: "pt-PT", flag: "/flags/pt.png" },
];

type Step =
  | "idle"
  | "detecting"
  | "detected"
  | "prefs"
  | "done"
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
  const [report, setReport] = useState<IndexReport | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [manualPath, setManualPath] = useState("");
  // L'import tourne pendant les préférences ; le bilan s'affiche quand les deux sont finis.
  const [importing, setImporting] = useState(false);
  const [prefsDone, setPrefsDone] = useState(false);
  useEffect(() => {
    if (step === "prefs" && prefsDone && !importing && report) setStep("done");
  }, [step, prefsDone, importing, report]);

  // Voix de l'assistant : une phrase par écran (fichiers livrés avec l'app).
  const [prefsPage, setPrefsPage] = useState<OnboardingVoiceStep>("app");
  const [voiceOn, setVoiceOn] = useState(tourVoiceEnabled);
  const voiceStep: OnboardingVoiceStep | null =
    step === "idle" ? "welcome" : step === "prefs" && !prefsDone ? prefsPage : step === "detected" || step === "done" ? step : null;
  useEffect(() => {
    if (voiceStep && voiceOn) void narrateOnboarding(voiceStep, i18n.language, t(`onboardingVoice.${voiceStep}`));
    else stopOnboardingNarration();
  }, [voiceStep, voiceOn, i18n.language, t]);
  useEffect(() => stopOnboardingNarration, []);
  // Base locale abîmée, mise de côté à ce démarrage : c'est pour cela qu'on revient ici.
  const [dbKept, setDbKept] = useState<string | null>(null);
  const [identityKept, setIdentityKept] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    void config.dbQuarantineNotice().then(setDbKept).catch(() => {});
    void config.dbQuarantineIdentityKept().then(setIdentityKept).catch(() => {});
  }, []);

  const handleAutoDetect = async () => {
    setStep("detecting");
    try {
      const [result, installedTools] = await Promise.all([
        config.detectLmu(),
        tools.detectKnown().catch(() => []),
      ]);
      setDetectResult(result);
      setDetectedTools(installedTools);
      setPlayerChoice(result.player_name);
      setStep("detected");
    } catch {
      setErrorMsg(t("onboarding.notDetected"));
      setStep("error");
    }
  };

  /**
   * Lance l'import puis enchaîne sur les préférences pendant qu'il tourne.
   * L'assistant reste affiché jusqu'au bilan (sinon l'import terminé le ferme).
   */
  const startImport = async (run: () => Promise<IndexReport>, failMsg?: string) => {
    setOnboardingActive(true);
    setReport(null);
    setPrefsDone(false);
    setImporting(true);
    setStep("prefs");
    try {
      setReport(await run());
    } catch (e) {
      setErrorMsg(failMsg ?? String(e));
      setStep("error");
    } finally {
      setImporting(false);
    }
  };

  const doSetup = (lmuPath: string, playerName: string) =>
    startImport(() => runSetup(lmuPath, playerName));

  const handleConfirmSetup = () => {
    if (!detectResult) return;
    doSetup(detectResult.lmu_path, playerChoice || detectResult.player_name);
  };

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
    if (!manualPath.trim()) return;
    await startImport(async () => {
      const detected = await config.inspectLmu(manualPath.trim());
      return runSetup(detected.lmu_path, detected.player_name);
    }, t("onboarding.resultsNotFound"));
  };

  // L'assistant reste affiché pendant l'import et jusqu'au bilan (`onboardingActive`),
  // puis ce bouton entre dans l'app et ouvre la visite guidée (un passage par menu)
  // — relançable ensuite via l'aide « ? » du header.
  const handleFinish = () => {
    stopOnboardingNarration();
    useAppStore.setState({ isConfigured: true, onboardingActive: false });
    useTourStore.getState().setOpen(true);
  };

  return (
    <div className="flex items-center justify-center min-h-[70vh]">
      <div className={cn("w-full space-y-6", step === "prefs" && !prefsDone ? "max-w-2xl" : "max-w-lg")}>
        <div className="text-center space-y-2">
          <div className="mx-auto mb-4 w-56 max-w-full [&>svg]:h-auto [&>svg]:w-full">
            <LmuWordmark />
          </div>
          <h1 className={TITLE_PAGE}>{t("onboarding.welcome")}</h1>
          {step === "idle" && <p className="text-sm text-muted-foreground">{t("onboarding.autoDetect")}</p>}
          {/* Langue d'abord : tout l'assistant (et la voix à télécharger) en dépend. */}
          {step === "idle" && (
            <div className="flex flex-wrap justify-center gap-1 pt-1" role="radiogroup" aria-label={t("config.language")}>
              {LANGUAGES.map((l) => {
                const on = dictLang(i18n.language ?? "") === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => void i18n.changeLanguage(l.code)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors",
                      on ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground hover:bg-muted/50",
                    )}
                  >
                    <img src={l.flag} alt="" className="h-3 w-auto rounded-[2px]" />
                    {langLabel(l.code, i18n.language ?? "")}
                  </button>
                );
              })}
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
          <Card>
            <CardContent className="p-8 flex flex-col items-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <div className="text-center">
                <p className="font-medium">{t("onboarding.detecting")}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {t("onboarding.detectingDesc")}
                </p>
              </div>
            </CardContent>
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
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t("onboarding.detectedDriver")}
                  </span>
                  {(detectResult.player_candidates?.length ?? 0) > 1 ? (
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
                  onClick={() => setStep("idle")}
                  className="flex-1"
                >
                  {t("onboarding.back")}
                </Button>
                <Button className="flex-1" onClick={handleConfirmSetup}>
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
              onDone={() => setPrefsDone(true)}
              onPage={setPrefsPage}
            />
          </Suspense>
        )}

        {step === "prefs" && prefsDone && (
          <Card>
            <CardContent className="p-8 flex flex-col items-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <div className="text-center">
                <p className="font-medium">{t("onboarding.indexing")}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {t("onboarding.indexingDesc")}
                </p>
                <p className="text-xs text-muted-foreground mt-2">
                  {t("onboarding.indexingTime")}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {step === "done" && report && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-success" />
                {t("onboarding.done")}
              </CardTitle>
              <CardDescription>{t("onboarding.doneDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="bg-muted/40 rounded-md p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t("onboarding.filesScanned")}
                  </span>
                  <span className="font-mono">{report.files_scanned}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t("onboarding.filesIndexed")}
                  </span>
                  <span className="font-mono">{report.added}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t("onboarding.sessionsCreated")}
                  </span>
                  <span className="font-mono font-bold text-primary">
                    {report.sessions_created}
                  </span>
                </div>
                {report.errors.length > 0 && (
                  <div className="pt-2 border-t border-border/60">
                    <span className="text-destructive text-xs">
                      {report.errors.length} {t("onboarding.errorsIgnored")}
                    </span>
                  </div>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t("onboarding.doneNext")}</p>
              <Button className="w-full" size="lg" onClick={handleFinish}>
                {t("onboarding.goToDashboard")}
              </Button>
            </CardContent>
          </Card>
        )}

        {step === "error" && (
          <Card>
            <CardContent className="p-8 flex flex-col items-center gap-4">
              <AlertTriangle className="h-8 w-8 text-destructive" />
              <div className="text-center">
                <p className="font-medium">{t("onboarding.detectFailed")}</p>
                <p className="text-sm text-muted-foreground mt-1">{errorMsg}</p>
              </div>
              <div className="flex gap-2 w-full">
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
                  {t("onboarding.startIndex")}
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
