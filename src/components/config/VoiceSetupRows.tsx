/**
 * Réglages partagés entre Configuration › Audio / Voix et l'assistant du premier
 * lancement (`Onboarding`) : raccourci clavier, bouton du volant, micro et vumètre,
 * mot déclencheur, prénom dit à la radio, ligne à interrupteur.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useId } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Eraser, Gamepad2, Loader2, Mic, Play, RefreshCw, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { HelpTip, Tip } from "@/components/ui/tooltip";
import { useAppStore } from "@/stores/app";
import type { WheelBinding } from "@/lib/api";
import { announceAnswer, announceExample } from "@/lib/voice";
import { cn } from "@/lib/utils";
import { useVoiceChoice } from "@/lib/useVoiceChoice";
import { VOICE_NAMES } from "@/lib/voiceNames";
import { firstNameFrom, spokenDriverName, writtenDriverName } from "@/lib/driverName";

/** Capture d'un raccourci clavier → chaîne d'accélérateur Tauri (ex. "Alt+S"). */
export function ShortcutCapture({
  label,
  value,
  onChange,
  onClear,
}: {
  label: string;
  value: string;
  onChange: (accel: string) => void;
  onClear?: () => void;
}) {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    const key = e.key;
    if (key === "Escape") {
      setRecording(false);
      return;
    }
    if (["Control", "Alt", "Shift", "Meta"].includes(key)) return;
    const mods: string[] = [];
    if (e.ctrlKey) mods.push("Control");
    if (e.altKey) mods.push("Alt");
    if (e.shiftKey) mods.push("Shift");
    if (e.metaKey) mods.push("Super");
    const main = key.length === 1 ? key.toUpperCase() : key;
    onChange([...mods, main].join("+"));
    setRecording(false);
  };

  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setRecording(true)}
          onBlur={() => setRecording(false)}
          onKeyDown={onKeyDown}
          className={cn(
            "h-8 min-w-[8rem] px-3 rounded-md border text-xs font-medium tabular-nums transition-colors",
            recording
              ? "border-primary text-primary animate-pulse"
              : "border-input hover:bg-muted/50",
          )}
        >
          {recording
            ? t("config.spotterRecording")
            : value || t("config.shortcutNone")}
        </button>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label={t("config.clearShortcut")}
            title={t("config.clearShortcut")}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-input text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Bouton de volant du push-to-talk : « Capter » attend l'appui (10 s) sur
 * n'importe quel volant / boîtier, lu en arrière-plan (le jeu garde le focus).
 */
export function WheelButtonRow() {
  const { t } = useTranslation();
  const binding = useAppStore((s) => s.pttWheel);
  const [capturing, setCapturing] = useState(false);
  const [failed, setFailed] = useState(false);
  const capture = async () => {
    setCapturing(true);
    setFailed(false);
    try {
      const b = await invoke<WheelBinding | null>("wheel_capture", { timeoutMs: 10000 });
      if (b) await useAppStore.getState().setPttWheel(b);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setCapturing(false);
    }
  };
  return (
    <div className="flex items-center justify-between py-2 gap-3">
      <div className="flex items-start gap-2 min-w-0">
        <Tip content={t("config.wheelButtonTip")} side="right">
          <span className="text-muted-foreground cursor-help mt-0.5 shrink-0">
            <Gamepad2 className="h-4 w-4" />
          </span>
        </Tip>
        <div className="min-w-0">
          <div className="text-sm font-medium leading-tight"><HelpTip content={t("config.wheelButtonTip")}>{t("config.wheelButton")}</HelpTip></div>
          <div className="text-xs text-muted-foreground/80 mt-0.5 truncate">
            {capturing
              ? t("config.wheelButtonWaiting")
              : failed
                ? t("config.wheelButtonNone")
                : binding?.label || t("config.wheelButtonUnset")}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <Button size="sm" variant="outline" disabled={capturing} onClick={() => void capture()}>
          {capturing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("config.wheelButtonCapture")}
        </Button>
        {binding && !capturing && (
          <Button
            size="sm"
            variant="ghost"
            title={t("config.wheelButtonClear")}
            onClick={() => void useAppStore.getState().setPttWheel(null)}
          >
            <Eraser className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

/** Micro proposé par le moteur d'écoute (nom Windows). */
interface MicDeviceInfo {
  name: string;
  is_default: boolean;
}

/**
 * Micro de l'ingénieur (écoute continue, push-to-talk, dictée) : « Micro par
 * défaut de Windows » en premier (= comportement historique), puis les entrées
 * vues par Windows. Un micro choisi mais débranché reste affiché (repli sur le
 * défaut tant qu'il manque). Vumètre en dessous.
 */
export function MicDeviceRow() {
  const { t } = useTranslation();
  const saved = useAppStore((s) => s.micDevice);
  const [devices, setDevices] = useState<MicDeviceInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setDevices(await invoke<MicDeviceInfo[]>("voice_input_devices"));
    } catch {
      setDevices([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const list = devices ?? [];
  const options = [
    { value: "", label: t("config.micDeviceDefault") },
    ...list.map((d) => ({
      value: d.name,
      label: d.is_default ? `${d.name} · ${t("config.micDeviceIsDefault")}` : d.name,
    })),
    ...(saved && devices && !list.some((d) => d.name === saved)
      ? [{ value: saved, label: t("config.micDeviceAbsent", { name: saved }) }]
      : []),
  ];
  return (
    <div className="py-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Tip content={t("config.micDeviceTip")} side="right">
            <span className="text-muted-foreground cursor-help mt-0.5 shrink-0">
              <Mic className="h-4 w-4" />
            </span>
          </Tip>
          <div className="min-w-0">
            <div className="text-sm font-medium leading-tight"><HelpTip content={t("config.micDeviceTip")}>{t("config.micDevice")}</HelpTip></div>
            <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">{t("config.micDeviceDesc")}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Select
            value={saved}
            onValueChange={(v) => void useAppStore.getState().setMicDevice(v)}
            ariaLabel={t("config.micDevice")}
            className="h-8 w-56 px-2.5"
            options={options}
          />
          <Tip content={t("config.micDeviceRefresh")}>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label={t("config.micDeviceRefresh")}
              onClick={() => void refresh()}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            </Button>
          </Tip>
        </div>
      </div>
      <MicLevelMeter />
    </div>
  );
}

/**
 * Vumètre du micro qui écoute (moteur natif) et son nom. Le moteur ne tourne
 * qu'avec « Micro prêt » ou le mot déclencheur : sinon, une ligne d'aide.
 */
function MicLevelMeter() {
  const { t } = useTranslation();
  const [st, setSt] = useState<{ device: string; fallback: boolean; level: number } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const tick = () => {
      invoke<{ device: string; fallback: boolean; level: number } | null>("voice_input_status")
        .then((s) => alive && setSt(s))
        .catch(() => alive && setSt(null));
    };
    tick();
    const id = window.setInterval(tick, 120);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  if (st === undefined) return null;
  if (st === null) {
    return <p className="text-mini text-muted-foreground/60 pl-6 mt-1">{t("config.micLevelOff")}</p>;
  }
  // Racine carrée : la voix normale remplit la moitié de la barre, pas un dixième.
  const pct = Math.min(100, Math.round(Math.sqrt(st.level) * 100));
  const label = !st.device
    ? t("config.micDeviceNone")
    : st.fallback
      ? t("config.micInUseFallback", { name: st.device })
      : t("config.micInUse", { name: st.device });
  return (
    <div className="flex items-center gap-2 pl-6 mt-1.5">
      <div
        className="h-1.5 w-40 shrink-0 rounded-full bg-muted overflow-hidden"
        role="meter"
        aria-label={t("config.micLevel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-100", pct >= 95 ? "bg-destructive" : "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={cn("text-mini truncate", st.fallback || !st.device ? "text-amber-500" : "text-muted-foreground/70")}>
        {label}
      </span>
    </div>
  );
}

/** Mot déclencheur (bêta) : vide = mot par défaut de la langue. */
export function WakeWordRow() {
  const { t } = useTranslation();
  const saved = useAppStore((s) => s.wakeWord);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const commit = () => {
    if (draft.trim() !== saved) void useAppStore.getState().setWakeWord(draft);
  };
  return (
    <div className="flex items-center justify-between py-1 pl-6 gap-3">
      <div className="text-xs text-muted-foreground/80">{t("config.wakeWordPhrase")}</div>
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
        placeholder={t("live.wakeWordDefault")}
        maxLength={30}
        className="h-8 w-36 text-sm shrink-0"
      />
    </div>
  );
}

/**
 * Prénom du pilote (écrit) : l'ingénieur radio le dit avec parcimonie, le Coach IA
 * l'emploie dans ses analyses. Vide = le nom de joueur. Enregistré à la sortie du champ.
 * - `prefill` (accueil) : propose une fois le premier mot du nom de joueur.
 * - `withPhonetic` (Config › Le jeu et moi) : voix activée → le champ est coupé en
 *   deux, prénom + prononciation (facultative, pour une voix qui l'écorche).
 * Voix activée : bouton d'écoute du prénom tel que l'ingénieur le dit.
 */
export function FirstNameField({
  prefill = false,
  withPhonetic = false,
}: {
  prefill?: boolean;
  withPhonetic?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const saved = useAppStore((s) => s.radioDriverName);
  const savedPhonetic = useAppStore((s) => s.radioDriverPhonetic);
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const playerName = useAppStore((s) => s.playerName);
  const suggestion = firstNameFrom(playerName);
  const { choice: voiceChoice } = useVoiceChoice();
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const [phonetic, setPhonetic] = useState(savedPhonetic);
  useEffect(() => setPhonetic(savedPhonetic), [savedPhonetic]);
  const prefilled = useRef(false);
  useEffect(() => {
    if (!prefill || prefilled.current || !suggestion) return;
    prefilled.current = true;
    if (!useAppStore.getState().radioDriverName) void useAppStore.getState().setRadioDriverName(suggestion);
  }, [prefill, suggestion]);
  const commit = () => {
    if (draft.trim() !== saved) void useAppStore.getState().setRadioDriverName(draft);
  };
  const commitPhonetic = () => {
    if (phonetic.trim() !== savedPhonetic) void useAppStore.getState().setRadioDriverPhonetic(phonetic);
  };
  const onEnter = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") fn();
  };
  const split = withPhonetic && voiceOn;
  // Écoute : le prénom tel que l'ingénieur le dit (prononciation saisie, sinon le prénom).
  const listen = voiceOn && (
    <Button
      variant="outline"
      size="sm"
      className="h-8 shrink-0 gap-1.5"
      disabled={!spokenDriverName(draft, phonetic, playerName)}
      onClick={() => {
        commit();
        commitPhonetic();
        announceAnswer(
          t("config.radioDriverNameTestPhrase", { name: spokenDriverName(draft, phonetic, playerName) }),
          i18n.language,
        );
      }}
    >
      <Play className="h-3.5 w-3.5" />
      {t("config.voiceTest")}
    </Button>
  );
  return (
    <div className="space-y-1.5">
      <div className={cn("grid gap-x-3 gap-y-2", split && "sm:grid-cols-2")}>
        <div className="space-y-1">
          <label className="text-sm font-medium flex flex-wrap items-center gap-x-1.5" htmlFor="cfg-first-name">
            {t("config.firstName")}
            <span className="text-xs font-normal text-muted-foreground">{t("config.firstNameFor")}</span>
          </label>
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                id="cfg-first-name"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={onEnter(commit)}
                placeholder={suggestion || t("config.radioDriverNamePlaceholder")}
                maxLength={40}
                className="pl-9 h-8 text-sm"
              />
            </div>
            {!split && listen}
          </div>
        </div>
        {split && (
          <div className="space-y-1">
            <label className="text-sm font-medium flex flex-wrap items-center gap-x-1.5" htmlFor="cfg-first-name-phonetic">
              <HelpTip content={t("config.radioDriverPhoneticDesc", { name: writtenDriverName(draft, playerName) || "…" })}>
                {t("config.firstNamePhonetic")}
              </HelpTip>
              {/* La voix naturelle (phrases enregistrées) ne sait pas dire un prénom : c'est
                  Henri (voix de l'ordinateur) ou Allan (voix en ligne) qui le dit. */}
              <span className="text-xs font-normal text-muted-foreground">
                {t("config.radioDriverNameVoice", { name: voiceChoice === "online" ? VOICE_NAMES.online : VOICE_NAMES.pc })}
              </span>
            </label>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Mic className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  id="cfg-first-name-phonetic"
                  value={phonetic}
                  onChange={(e) => setPhonetic(e.target.value)}
                  onBlur={commitPhonetic}
                  onKeyDown={onEnter(commitPhonetic)}
                  placeholder={writtenDriverName(draft, playerName) || t("config.radioDriverNamePlaceholder")}
                  maxLength={40}
                  className="pl-9 h-8 text-sm"
                />
              </div>
              {listen}
            </div>
          </div>
        )}
      </div>
      <p className="cfg-desc text-xs text-muted-foreground/80">{t("config.firstNameDesc")}</p>
      {/* Champ vide : le premier mot du nom de joueur, proposé en un clic (jamais imposé). */}
      {!saved && !draft.trim() && suggestion && (
        <Button
          variant="outline"
          size="sm"
          className="h-7"
          onClick={() => void useAppStore.getState().setRadioDriverName(suggestion)}
        >
          {t("config.firstNameUse", { name: suggestion })}
        </Button>
      )}
    </div>
  );
}

/**
 * Prononciation du prénom pour la voix : à remplir seulement si elle l'écorche
 * (vide = le prénom, ou à défaut le nom de joueur, est lu tel quel). Le prénom se saisit dans
 * « Le jeu et moi » (`FirstNameField`). Enregistré à la sortie du champ.
 */
export function DriverNameRow() {
  const { t, i18n } = useTranslation();
  const firstName = useAppStore((s) => s.radioDriverName);
  const playerName = useAppStore((s) => s.playerName);
  const name = writtenDriverName(firstName, playerName);
  const saved = useAppStore((s) => s.radioDriverPhonetic);
  const { choice: voiceChoice } = useVoiceChoice();
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const commit = () => {
    if (draft.trim() !== saved) void useAppStore.getState().setRadioDriverPhonetic(draft);
  };
  return (
    <div className="cfg-row flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
      <div className="flex items-start gap-2 min-w-0 flex-1 basis-56">
        <Tip content={t("config.radioDriverNameTip")} side="right">
          <span className="text-primary cursor-help mt-0.5 shrink-0">
            <User className="h-4 w-4" />
          </span>
        </Tip>
        <div className="min-w-0">
          <div className="text-sm font-medium leading-tight"><HelpTip content={t("config.radioDriverNameTip")}>{t("config.radioDriverPhonetic")}</HelpTip>
            {/* La voix naturelle (phrases enregistrées) ne sait pas dire un prénom : c'est
                Henri (voix de l'ordinateur) ou Allan (voix en ligne) qui le dit. */}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {t("config.radioDriverNameVoice", { name: voiceChoice === "online" ? VOICE_NAMES.online : VOICE_NAMES.pc })}
            </span>
          </div>
          <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">
            {t("config.radioDriverPhoneticDesc", { name: name || "…" })}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
          placeholder={name || t("config.radioDriverNamePlaceholder")}
          aria-label={t("config.radioDriverPhonetic")}
          maxLength={40}
          className="h-8 w-36 text-sm"
        />
        {/* Écoute : le prénom tel que l'ingénieur le dit (« Cris, … »), avec la voix
            des annonces d'information (voix IA en ligne si elle est active). */}
        <Button
          variant="outline"
          size="sm"
          className="h-8"
          disabled={!spokenDriverName(firstName, draft, playerName)}
          onClick={() => {
            commit();
            announceAnswer(
              t("config.radioDriverNameTestPhrase", { name: spokenDriverName(firstName, draft, playerName) }),
              i18n.language,
            );
          }}
        >
          {t("config.voiceTest")}
        </Button>
      </div>
    </div>
  );
}

export function ToggleRow({
  icon,
  label,
  desc,
  tip,
  checked,
  onChange,
  disabled,
  example,
}: {
  icon: React.ReactNode;
  label: string;
  desc?: string;
  tip?: string;
  checked: boolean;
  onChange: (b: boolean) => void;
  disabled?: boolean;
  /** Phrase d'exemple : bouton ▶ « Écouter un exemple » à côté de l'interrupteur, quand il est allumé. */
  example?: string;
}) {
  const { t: tr, i18n: i18nRow } = useTranslation();
  const labelId = useId();
  return (
    <div
      data-disabled={disabled || undefined}
      className={cn(
        "cfg-row flex items-center justify-between gap-4 rounded-md border border-border p-3",
        disabled && "opacity-50",
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Tip content={tip ?? ""} side="right">
          <span className="mt-0.5 shrink-0 cursor-help text-primary">
            {icon}
          </span>
        </Tip>
        <div className="min-w-0 space-y-0.5">
          <div id={labelId} className="text-sm font-medium leading-tight">
            <HelpTip content={tip ?? desc}>{label}</HelpTip>
          </div>
          {desc && (
            <div className="cfg-desc text-xs text-muted-foreground">{desc}</div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {checked && example && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-primary"
            title={tr("config.extraListen")}
            aria-label={tr("config.extraListen")}
            onClick={() => announceExample(example, i18nRow.language)}
          >
            <Play className="h-3.5 w-3.5" />
          </Button>
        )}
        <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-labelledby={labelId} className="shrink-0" />
      </div>
    </div>
  );
}
