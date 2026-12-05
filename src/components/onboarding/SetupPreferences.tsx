/**
 * Préférences du premier lancement (assistant `Onboarding`), réglées **pendant
 * l'import** des sessions : application, ingénieur vocal (voix Piper à
 * télécharger), sons, micro et commandes vocales. Chaque écran est facultatif
 * (« Suivant » sans rien toucher = réglages par défaut) et tout reste modifiable
 * dans Configuration. Les écrans « Sons » et « Micro » ne sont proposés que si
 * l'ingénieur vocal est activé.
 *
 * Chargé à la demande (`React.lazy`) : téléchargements et réglages audio ne
 * pèsent pas sur le démarrage de l'app.
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import {
  AudioLines,
  CheckCircle,
  Film,
  HelpCircle,
  Loader2,
  Mic,
  Moon,
  Radio,
  RefreshCw,
  Settings2,
  MessageSquare,
  Sparkles,
  Sun,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/stores/theme";
import { isTauri } from "@/lib/api";
import { MAX_VOICE_VOLUME, pttBeep } from "@/lib/radioFx";
import { setTourVoiceEnabled, tourVoiceEnabled } from "@/lib/tourNarration";
import { VoiceDownloads } from "@/components/VoiceDownloads";
import { usePiperPick } from "@/lib/usePiperPick";
import { CloudVoiceGuide } from "@/components/CloudVoiceGuide";
import { VoicePackRow } from "@/components/VoicePackRow";
import { SpeechModels } from "@/components/onboarding/SpeechModels";
import { EngineerRaceTest } from "@/components/EngineerRaceTest";
import { RadioSoundRows } from "@/components/config/RadioExtrasSettings";
import { DriveCueSettings } from "@/components/AnalysisExtrasSettings";
import {
  FirstNameField,
  MicDeviceRow,
  ShortcutCapture,
  ToggleRow,
  WheelButtonRow,
} from "@/components/config/VoiceSetupRows";
import { cn } from "@/lib/utils";

export type Page = "app" | "voice" | "sound" | "mic" | "test";

/** Écrans proposés : sons et micro seulement avec l'ingénieur vocal. */
function prefsPages(voiceOn: boolean): Page[] {
  // Le test de l'ingénieur clôt le parcours, seulement si l'ingénieur vocal est activé.
  return voiceOn ? ["app", "voice", "sound", "mic", "test"] : ["app", "voice"];
}

const PAGE_ICON: Record<Page, typeof Settings2> = {
  app: Settings2,
  voice: Volume2,
  sound: AudioLines,
  mic: Mic,
  test: MessageSquare,
};

export default function SetupPreferences({
  importing,
  sessions,
  onDone,
  onPage,
}: {
  /** Import des sessions encore en cours. */
  importing: boolean;
  /** Sessions créées, une fois l'import terminé. */
  sessions: number | null;
  /** Dernier écran validé : passe au bilan. */
  onDone: () => void;
  /** Écran affiché (voix de l'assistant). */
  onPage?: (page: Page) => void;
}) {
  const { t } = useTranslation();
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const pages = prefsPages(voiceOn);
  const [idx, setIdx] = useState(0);
  const page = pages[Math.min(idx, pages.length - 1)];
  const last = idx >= pages.length - 1;
  const Icon = PAGE_ICON[page];
  useEffect(() => onPage?.(page), [page, onPage]);

  return (
    <div className="space-y-3">
      {/* Où en est l'import (il continue pendant les réglages). */}
      <div
        className={cn(
          "flex items-center gap-2 rounded-md border px-3 py-2 text-xs",
          importing ? "border-primary/30 bg-primary/5" : "border-success/40 bg-success/10",
        )}
        role="status"
      >
        {importing ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        ) : (
          <CheckCircle className="h-3.5 w-3.5 shrink-0 text-success" />
        )}
        <span>
          {importing
            ? t("onboarding.prefsImporting")
            : t("onboarding.prefsImported", { n: sessions ?? 0 })}
        </span>
      </div>

      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </div>
              <h2 className="text-base font-semibold">{t(`onboarding.prefs_${page}`)}</h2>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("onboarding.prefsStepOf", { n: idx + 1, total: pages.length })}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{t(`onboarding.prefs_${page}Desc`)}</p>
          <div className="mt-3 flex gap-1" aria-hidden>
            {pages.map((p, i) => (
              <span
                key={p}
                className={cn("h-1 flex-1 rounded-full", i <= idx ? "bg-primary" : "bg-muted")}
              />
            ))}
          </div>
        </div>

        <div key={page} className="max-h-[55vh] space-y-2 overflow-y-auto px-5 py-4">
          {page === "app" && <AppPage />}
          {page === "voice" && <VoicePage />}
          {page === "sound" && <SoundPage />}
          {page === "mic" && <MicPage />}
          {page === "test" && <TestPage />}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
          <Button variant="outline" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))}>
            {t("onboarding.back")}
          </Button>
          <Button onClick={() => (last ? onDone() : setIdx((i) => i + 1))}>
            {last ? t("onboarding.prefsFinish") : t("onboarding.prefsNext")}
          </Button>
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground">{t("onboarding.prefsLater")}</p>
    </div>
  );
}

/** Choix à deux ou trois boutons (thème, débit des annonces, mode du « Parler »). */
function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex shrink-0 overflow-hidden rounded-md border border-input">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors",
            value === o.value ? "bg-primary text-primary-foreground" : "bg-transparent hover:bg-accent",
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Line({
  icon,
  label,
  desc,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 shrink-0 text-primary">{icon}</span>
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-medium leading-tight">{label}</div>
          {desc && <div className="text-xs text-muted-foreground">{desc}</div>}
        </div>
      </div>
      {children}
    </div>
  );
}

// ── 1. Application ─────────────────────────────────────────────────────────

function AppPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const systemTray = useAppStore((s) => s.systemTray);
  const autoUpdate = useAppStore((s) => s.autoUpdate);
  const launchIntro = useAppStore((s) => s.launchIntro);
  const [tourVoice, setTourVoice] = useState(tourVoiceEnabled);
  return (
    <>
      <Line icon={<Sun className="h-4 w-4" />} label={t("config.theme")}>
        <Segmented
          value={theme}
          onChange={setTheme}
          options={[
            { value: "light", label: t("config.themeLight"), icon: <Sun className="h-3.5 w-3.5" /> },
            { value: "dark", label: t("config.themeDark"), icon: <Moon className="h-3.5 w-3.5" /> },
          ]}
        />
      </Line>
      <ToggleRow
        icon={<Settings2 className="h-4 w-4" />}
        label={t("config.systemTray")}
        desc={t("config.systemTrayDesc")}
        checked={systemTray}
        onChange={(v) => void useAppStore.getState().setSystemTray(v)}
      />
      <ToggleRow
        icon={<RefreshCw className="h-4 w-4" />}
        label={t("config.autoUpdate")}
        desc={t("config.autoUpdateDesc")}
        checked={autoUpdate}
        onChange={(v) => void useAppStore.getState().setAutoUpdate(v)}
      />
      <ToggleRow
        icon={<Film className="h-4 w-4" />}
        label={t("config.launchIntro")}
        desc={t("config.launchIntroDesc")}
        checked={launchIntro}
        onChange={(v) => void useAppStore.getState().setLaunchIntro(v)}
      />
      <ToggleRow
        icon={<Sparkles className="h-4 w-4" />}
        label={t("onboarding.prefsTourVoice")}
        desc={t("onboarding.prefsTourVoiceDesc")}
        checked={tourVoice}
        onChange={(v) => {
          setTourVoiceEnabled(v);
          setTourVoice(v);
        }}
      />
    </>
  );
}

// ── 2. Ingénieur vocal ─────────────────────────────────────────────────────

function VoicePage() {
  const { t, i18n } = useTranslation();
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const voiceEngine = useAppStore((s) => s.voiceEngine);
  const radioMode = useAppStore((s) => s.radioMode);
  const voiceVolume = useAppStore((s) => s.voiceVolume);
  const voiceRadio = useAppStore((s) => s.voiceRadio);
  // Voix neuronale de la langue présente ? (sinon : voix système en attendant)
  const [rev, setRev] = useState(0);
  const [piperOk, setPiperOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isTauri()) return setPiperOk(false);
    invoke<boolean>("tts_available", { lang: i18n.language })
      .then(setPiperOk)
      .catch(() => setPiperOk(false));
  }, [i18n.language, rev]);
  // Une ligne par voix installée (Jessica, Pierre…) : écouter et choisir.
  const [guideOpen, setGuideOpen] = useState(false);
  const piperPick = usePiperPick(`${piperOk}|${rev}`);

  return (
    <>
      <ToggleRow
        icon={<Volume2 className="h-4 w-4" />}
        label={t("onboarding.prefsVoiceOn")}
        desc={t("onboarding.prefsVoiceOnDesc")}
        checked={voiceOn}
        onChange={(v) => void useAppStore.getState().setVoiceAnnouncements(v)}
      />
      {/* Voix préparée (Cartesia) d'abord ; Piper reste la voix de secours. */}
      <VoicePackRow />
      {voiceEngine === "piper" && (
        <div className="space-y-1.5 rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">
            {t(piperOk ? "onboarding.prefsVoiceChoose" : "onboarding.prefsVoiceDl")}
          </p>
          <VoiceDownloads kind="tts" onInstalled={() => setRev((r) => r + 1)} pick={piperPick} />
        </div>
      )}
      {voiceOn && (
        <>
          <Line
            icon={<Radio className="h-4 w-4" />}
            label={t("config.radioMode")}
            desc={t(radioMode === "engineer" ? "config.radioModeEngineerDesc" : "config.radioModeFullDesc")}
          >
            <Segmented
              value={radioMode}
              onChange={(m) => void useAppStore.getState().setRadioMode(m)}
              options={[
                { value: "engineer", label: t("config.radioModeEngineer") },
                { value: "full", label: t("config.radioModeFull") },
              ]}
            />
          </Line>
          <Line icon={<Volume2 className="h-4 w-4" />} label={t("config.voiceVolume")} desc={t("config.voiceVolumeDesc")}>
            <div className="flex shrink-0 items-center gap-2">
              <input
                type="range"
                min={0}
                max={MAX_VOICE_VOLUME}
                step={0.05}
                value={voiceVolume}
                onChange={(e) => void useAppStore.getState().setVoiceVolume(Number(e.target.value))}
                className="w-28 cursor-pointer accent-primary"
                aria-label={t("config.voiceVolume")}
              />
              <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
                {Math.round(voiceVolume * 100)}%
              </span>
            </div>
          </Line>
          <ToggleRow
            icon={<Radio className="h-4 w-4" />}
            label={t("config.voiceRadio")}
            desc={t("config.voiceRadioDesc")}
            checked={voiceRadio}
            onChange={(v) => void useAppStore.getState().setVoiceRadio(v)}
          />
          <div className="rounded-md border border-border p-3">
            <FirstNameField prefill />
          </div>
          {/* Voix IA en ligne : facultative, réglée plus tard ; l'aide explique qui parle quand. */}
          {isTauri() && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-dashed border-border p-3">
              <p className="text-xs text-muted-foreground">{t("onboarding.prefsCloudVoice")}</p>
              <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={() => setGuideOpen(true)}>
                <HelpCircle className="h-3.5 w-3.5" />
                {t("cloudGuide.button")}
              </Button>
            </div>
          )}
          {guideOpen && <CloudVoiceGuide onClose={() => setGuideOpen(false)} />}
        </>
      )}
      {!voiceOn && <p className="px-1 text-xs text-muted-foreground">{t("onboarding.prefsVoiceOffHint")}</p>}
    </>
  );
}

// ── 3. Sons ────────────────────────────────────────────────────────────────

function SoundPage() {
  const { t } = useTranslation();
  const pttBeeps = useAppStore((s) => s.pttBeeps);
  return (
    <>
      <RadioSoundRows />
      <ToggleRow
        icon={<AudioLines className="h-4 w-4" />}
        label={t("config.pttBeeps")}
        desc={t("config.pttBeepsDesc")}
        checked={pttBeeps}
        onChange={(v) => {
          void useAppStore.getState().setPttBeeps(v);
          if (v) {
            pttBeep("open");
            setTimeout(() => pttBeep("send"), 450);
          }
        }}
      />
      <DriveCueSettings />
    </>
  );
}

// ── 4. Micro et commandes vocales ──────────────────────────────────────────

function MicPage() {
  const { t } = useTranslation();
  const keyCoach = useAppStore((s) => s.spotterKeyCoach);
  const pttMode = useAppStore((s) => s.spotterPttMode);
  return (
    <>
      {/* `empty:hidden` : hors catalogue (aucun modèle pour la langue), pas de cadre vide. */}
      <div className="space-y-3 rounded-md border border-border p-3 empty:hidden">
        <SpeechModels />
      </div>
      {isTauri() && (
        <div className="rounded-md border border-border px-3 py-1">
          <MicDeviceRow />
        </div>
      )}
      <div className="space-y-2 rounded-md border border-border p-3">
        <p className="text-xs text-muted-foreground">{t("config.engineerKeyDesc")}</p>
        <ShortcutCapture
          label={t("config.engineerKey")}
          value={keyCoach}
          onChange={(accel) => void useAppStore.getState().setSpotterKey("coach", accel)}
          onClear={() => void useAppStore.getState().setSpotterKey("coach", "")}
        />
        <WheelButtonRow />
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-muted-foreground/80">{t("config.spotterPttMode")}</div>
          <Segmented
            value={pttMode}
            onChange={(m) => void useAppStore.getState().setSpotterPttMode(m)}
            options={[
              { value: "hold", label: t("config.spotterPttHold") },
              { value: "toggle", label: t("config.spotterPttToggle") },
            ]}
          />
        </div>
      </div>
    </>
  );
}

// ── 5. Tester l'ingénieur comme en course (ingénieur vocal activé) ──────────

function TestPage() {
  return <EngineerRaceTest />;
}
