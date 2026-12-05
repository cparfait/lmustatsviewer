/**
 * Réglages partagés entre Configuration › Audio / Voix et l'assistant du premier
 * lancement (`Onboarding`) : raccourci clavier, bouton du volant, micro et vumètre,
 * mot déclencheur, prénom dit à la radio, ligne à interrupteur.
 */

import { useCallback, useEffect, useState } from "react";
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
 * Prénom dit à la radio (avec parcimonie : départ, dernier tour, prise de tête,
 * record). Vide = jamais. Enregistré à la sortie du champ.
 */
export function DriverNameRow() {
  const { t, i18n } = useTranslation();
  const saved = useAppStore((s) => s.radioDriverName);
  const { choice: voiceChoice } = useVoiceChoice();
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const commit = () => {
    if (draft.trim() !== saved) void useAppStore.getState().setRadioDriverName(draft);
  };
  return (
    <div className="cfg-row flex items-center justify-between gap-3 rounded-md border border-border p-3">
      <div className="flex items-start gap-2 min-w-0">
        <Tip content={t("config.radioDriverNameTip")} side="right">
          <span className="text-primary cursor-help mt-0.5 shrink-0">
            <User className="h-4 w-4" />
          </span>
        </Tip>
        <div className="min-w-0">
          <div className="text-sm font-medium leading-tight"><HelpTip content={t("config.radioDriverNameTip")}>{t("config.radioDriverName")}</HelpTip>
            {/* La voix naturelle (phrases enregistrées) ne sait pas dire un prénom : c'est
                Henri (voix de l'ordinateur) ou Allan (voix en ligne) qui le dit. */}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {t("config.radioDriverNameVoice", { name: voiceChoice === "online" ? VOICE_NAMES.online : VOICE_NAMES.pc })}
            </span>
          </div>
          <div className="cfg-desc text-xs text-muted-foreground/80 mt-0.5">{t("config.radioDriverNameDesc")}</div>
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
          placeholder={t("config.radioDriverNamePlaceholder")}
          maxLength={40}
          className="h-8 w-36 text-sm"
        />
        {/* Écoute : le prénom tel que l'ingénieur le dit (« Cris, … »), avec la voix
            des annonces d'information (voix IA en ligne si elle est active). */}
        <Button
          variant="outline"
          size="sm"
          className="h-8"
          disabled={!draft.trim()}
          onClick={() => {
            commit();
            announceAnswer(t("config.radioDriverNameTestPhrase", { name: draft.trim() }), i18n.language);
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
