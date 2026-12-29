/**
 * Réglages de la passe « annonces de course » (Configuration › Voix et
 * Maintenance) : préréglages de radio, familles d'annonces, pressions,
 * cohabitation, spotter fin, son (sortie audio, son du jeu baissé), boutons du
 * volant par action, captures brutes et rapport de bug.
 *
 * Mêmes briques visuelles que `ConfigV2.tsx` (lignes encadrées, sections
 * repliables) pour rester homogène avec le reste de la page.
 */

import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  ArrowLeftRight,
  Disc3,
  Eraser,
  FileArchive,
  Gamepad2,
  Gauge,
  Headphones,
  Loader2,
  Lock,
  Play,
  Radio,
  Square,
  Users,
  Volume2,
  VolumeX,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { HelpTip, Tip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app";
import { appLog, config, gameAudio, isTauri, live, type DuckStatus, type ShmStatus, type WheelBinding } from "@/lib/api";
import { listOutputDevices } from "@/lib/useRadioAudio";
import { VoiceTestButton } from "@/components/config/VoiceTestButton";
import { WHEEL_ACTIONS, type RadioExtra, type RadioPreset, type WheelAction } from "@/lib/radioSettings";
import { convertPressure, type PressureUnitChoice } from "@/lib/engineer/pressures";
import { toast, toastError, toastSuccess } from "@/stores/dialogs";
import { announce, announceExample, speak } from "@/lib/voice";
import { spotPan } from "@/lib/engineer/spotPan";
import { VOICE_MESSAGE_GROUPS, fillVars, getMessageText } from "@/lib/voiceMessages";
import { engineer } from "@/lib/engineer/state";
import { parseLapPrefs, type LapPref } from "@/lib/engineer/prefs";
import { radioSettingsBus } from "@/lib/engineer/radioSettingsBus";
import { CALL_TYPES, CALL_TYPE_EXTRAS, CALL_TYPE_SAMPLE, isTopicType, lapChoice, type CallType } from "@/lib/engineer/callTypes";
import { isSafetyTopic } from "@/lib/engineer/radioMutes";
import { COACH_TIP_FAMILIES } from "@/lib/coach/tipFamilies";

/**
 * Vraie phrase de l'ingénieur (sans chiffre ni nom) pour l'exemple ▶ ; les annonces sans
 * phrase fixe gardent leur exemple écrit.
 */
const EXTRA_FIXED_KEY: Partial<Record<RadioExtra, string>> = {
  safetyCar: "vScOut",
  gameWarnings: "vHeadlights",
  pitTraffic: "vExitTraffic",
  tyreEvents: "vTyresDirty",
  crashCheck: "vCrashCheck",
  driverSwap: "vDriverSwapAnon",
  penaltyMenu: "vPenMenuSet",
  cautionPit: "vCautionBox",
  fuelEnergy: "vFuelBeforeEnergy",
  pitEntry: "vPitEntrySoon",
  hazards: "vHazardAhead",
  limitsPace: "vTrackLimitsPace",
};

/** Joue l'exemple : une vraie phrase fixe de l'annonce si elle en a une, sinon le texte d'exemple. */
function playExample(example: string, lang: string, fixedKey?: string) {
  const fixed = fixedKey
    ? getMessageText(lang.slice(0, 2), fixedKey)
        .split("|")
        .map((v) => v.trim())
        .find((v) => v && !v.includes("{{"))
    : undefined;
  if (fixed) announce(fixed, lang);
  else announceExample(example, lang);
}

// ── Briques visuelles (identiques à ConfigV2) ────────────────────────────────

function Row({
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
  children?: React.ReactNode;
}) {
  return (
    <div className="cfg-row flex items-center justify-between gap-4 rounded-md border border-border p-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <Tip content={tip ?? ""} side="right">
          <span className="mt-0.5 shrink-0 cursor-help text-primary">{icon}</span>
        </Tip>
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-medium leading-tight">
            <HelpTip content={tip ?? desc}>{label}</HelpTip>
          </div>
          {desc && <div className="cfg-desc text-xs text-muted-foreground">{desc}</div>}
        </div>
      </div>
      {children}
    </div>
  );
}

function Toggle(props: {
  icon: React.ReactNode;
  label: string;
  desc?: string;
  tip?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  /** Phrase d'exemple : bouton ▶ à côté de l'interrupteur quand l'annonce est activée. */
  example?: string;
  /** Clé d'une vraie phrase fixe (jouée avec la voix de Derek si elle y est). */
  fixedKey?: string;
  /** Après l'interrupteur, tout à droite (ex. « Tester » du son, aligné sur les autres lignes). */
  extra?: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <Row icon={props.icon} label={props.label} desc={props.desc} tip={props.tip}>
      <div className="flex shrink-0 items-center gap-2">
        {props.checked && props.example && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-primary"
            title={t("config.extraListen")}
            aria-label={t("config.extraListen")}
            onClick={() => void playExample(props.example!, i18n.language, props.fixedKey)}
          >
            <Play className="h-3.5 w-3.5" />
          </Button>
        )}
        <Switch checked={props.checked} onCheckedChange={props.onChange} className="shrink-0" />
        {props.extra}
      </div>
    </Row>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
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
            "px-2.5 py-1 text-xs transition-colors",
            value === o.value ? "bg-primary text-primary-foreground" : "bg-transparent hover:bg-accent",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── Voix › Annonces : un type d'annonce par ligne ───────────────────────────

/** Une annonce au choix (profil « Personnalisé »), dans le détail de son type. */
function ExtraToggle({ k }: { k: RadioExtra }) {
  const { t } = useTranslation();
  const on = useAppStore((s) => s.radioExtras[k]);
  const uiPenaltyFeed = useAppStore((s) => s.uiPenaltyFeed);
  const st = useAppStore.getState;
  return (
    <>
      <Toggle
        icon={<Radio className="h-4 w-4" />}
        label={t(`config.extra_${k}`)}
        desc={t(`config.extra_${k}Desc`)}
        tip={t(`config.extra_${k}Tip`)}
        checked={on}
        onChange={(v) => void st().setRadioExtra(k, v)}
        example={t(`config.extraEx_${k}`)}
        fixedKey={EXTRA_FIXED_KEY[k]}
      />
      {k === "penaltyDetail" && on && (
        <Toggle
          icon={<AlertTriangle className="h-4 w-4" />}
          label={t("config.uiPenaltyFeed")}
          desc={t("config.uiPenaltyFeedDesc")}
          tip={t("config.uiPenaltyFeedTip")}
          checked={uiPenaltyFeed}
          onChange={(v) => void st().setUiPenaltyFeed(v)}
          example={t("config.extraEx_uiPenaltyFeed")}
        />
      )}
    </>
  );
}

/** Phrase d'exemple d'un type : la vraie annonce, remplie avec ses valeurs d'exemple. */
function callTypeExample(lang: string, type: CallType): string {
  const key = CALL_TYPE_SAMPLE[type];
  if (!key) return "";
  const def = VOICE_MESSAGE_GROUPS.flatMap((g) => g.items).find((i) => i.key === key);
  return fillVars(getMessageText(lang.slice(0, 2), key), def?.sample).split("|")[0].trim();
}

const LAP_CHOICES = ["auto", "every", "best", "none"] as const;

/**
 * « Ce que dit ton ingénieur » : chaque type se coupe d'un interrupteur, en Auto comme en
 * Personnalisé. Les sujets coupés à la voix s'y voient décochés (`radioSettingsBus`).
 */
function CallTypesMenu() {
  const { t, i18n } = useTranslation();
  useSyncExternalStore(radioSettingsBus.subscribe, radioSettingsBus.rev);
  const custom = useAppStore((s) => s.radioPreset) === "custom";
  const tipsOff = useAppStore((s) => s.coachTipsOff);
  const mutedTips = useAppStore((s) => s.coachMutedTips);
  const spotter = useAppStore((s) => s.proximitySpotter);
  const [open, setOpen] = useState<CallType | null>(null);
  const st = useAppStore.getState;

  // Préférences de chrono relues ici : la boucle de l'ingénieur, qui les charge, peut être
  // arrêtée pendant qu'on est dans la Config (annonces réservées à la page Live).
  useEffect(() => {
    if (!isTauri()) return;
    void config
      .get("radio_lap_prefs")
      .then((raw) => {
        engineer.lapPrefs = parseLapPrefs(raw);
        radioSettingsBus.bump();
      })
      .catch(() => {});
  }, []);

  const muted = engineer.policy.mutedTopicList();
  // Coupés à la voix dans un seul type de séance : l'interrupteur reste allumé, la ligne le dit.
  const scoped = engineer.policy.scopedMutes();
  const mutedIn = (type: CallType) => {
    const list = scoped.filter((m) => (type === "safety" ? isSafetyTopic(m.topic) : m.topic === type));
    if (!list.length) return null;
    return t("config.callTypeMutedIn", { what: list.map((m) => t(`live.radioTopic_${m.topic}`)).join(", "), when: t(`live.radioWhen_${list[0].scope}`) });
  };
  const lap = lapChoice(engineer.lapPrefs.prefs, muted.includes("laptimes"));
  const pickLap = (p: LapPref) => {
    for (const k of ["practice", "quali", "race"] as const) engineer.setLapPref(k, p);
    engineer.policy.setTopicEnabled("laptimes", p !== "none");
    void config.set("radio_lap_prefs", JSON.stringify(engineer.lapPrefs)).catch(() => {});
  };

  return (
    <div className="space-y-1 pt-1">
      <div className="text-sm font-medium"><HelpTip content={t("config.callTypesDesc")}>{t("config.callTypesTitle")}</HelpTip></div>
      <div className="text-xs text-muted-foreground">{t("config.callTypesDesc")}</div>
      {CALL_TYPES.map((type) => {
        const on = isTopicType(type) ? !muted.includes(type) : type === "coach" ? !tipsOff : true;
        const extras = custom ? CALL_TYPE_EXTRAS[type] : [];
        const hasDetails = extras.length > 0 || type === "coach" || type === "traffic";
        if (type === "style" && !hasDetails) return null;
        const isOpen = open === type;
        const example = on ? callTypeExample(i18n.language, type) : "";
        return (
          <Fragment key={type}>
            <Row
              icon={type === "safety" ? <Lock className="h-4 w-4" /> : <Radio className="h-4 w-4" />}
              label={t(`config.callType_${type}`)}
              desc={mutedIn(type) ?? (type === "laptimes" && lap === null ? t("config.callTypeLapMixed") : t(`config.callType_${type}Desc`))}
            >
              <div className="flex shrink-0 items-center gap-2">
                {example && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-primary"
                    title={t("config.extraListen")}
                    aria-label={t("config.extraListen")}
                    onClick={() => announceExample(example, i18n.language)}
                  >
                    <Play className="h-3.5 w-3.5" />
                  </Button>
                )}
                {hasDetails && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : type)}
                  >
                    {t("config.callTypeDetails")}
                    <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isOpen && "rotate-180")} />
                  </Button>
                )}
                {type === "laptimes" ? (
                  <Segmented<LapPref | "mixed">
                    value={lap ?? "mixed"}
                    onChange={(p) => p !== "mixed" && pickLap(p)}
                    options={LAP_CHOICES.map((p) => ({ value: p, label: t(`config.callTypeLap_${p}`) }))}
                  />
                ) : type === "safety" ? (
                  <span className="text-xs text-muted-foreground">{t("config.callTypeAlways")}</span>
                ) : type === "style" ? null : (
                  <Switch
                    checked={on}
                    aria-label={t(`config.callType_${type}`)}
                    onCheckedChange={(v) =>
                      isTopicType(type) ? engineer.policy.setTopicEnabled(type, v) : void st().setCoachTipsOff(!v)
                    }
                  />
                )}
              </div>
            </Row>
            {isOpen && hasDetails && (
              <div className={cn("ml-4 space-y-1 border-l border-border pl-3", !on && "pointer-events-none opacity-50")} inert={!on}>
                {type === "traffic" && (
                  <Toggle
                    icon={<ArrowLeftRight className="h-4 w-4" />}
                    label={t("config.proximitySpotter")}
                    desc={t("config.proximitySpotterDesc")}
                    tip={t("config.proximitySpotterTip")}
                    checked={spotter}
                    onChange={(v) => void st().setProximitySpotter(v)}
                  />
                )}
                {type === "coach" &&
                  COACH_TIP_FAMILIES.map((f) => (
                    <Toggle
                      key={f}
                      icon={<Radio className="h-4 w-4" />}
                      label={t(`config.coachTip_${f}`)}
                      checked={!mutedTips.includes(f)}
                      onChange={(v) => void st().setCoachTip(f, v)}
                    />
                  ))}
                {extras.map((k) => (
                  <ExtraToggle key={k} k={k} />
                ))}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

// ── Voix › Annonces : préréglages, familles, pressions, cohabitation ────────

export function RadioPresetAndExtras() {
  const { t } = useTranslation();
  const preset = useAppStore((s) => s.radioPreset);
  const coexist = useAppStore((s) => s.coexistMode);
  const muteGame = useAppStore((s) => s.muteGameVoices);
  const unit = useAppStore((s) => s.pressureUnit);
  const unitChoice = useAppStore((s) => s.pressureUnitChoice);
  const st = useAppStore.getState;
  return (
    <>
      {/* Un seul bloc : la question Auto / Personnalisé et, juste dessous, un type d'annonce
          par ligne (demande de Cris : « bloc commun », sans ligne de résumé). */}
      <div className="space-y-2 rounded-lg border border-border p-3">
      {/* Auto (profil choisi à chaque séance, `radioAuto.ts`) ou Personnalisé (réglages du joueur). */}
      <ChoiceCards<RadioPreset>
        title={t("config.radioPresetQuestion")}
        value={preset}
        onChange={(p) => void st().applyRadioPreset(p)}
        columns={2}
        cards={[
          { value: "auto", title: t("config.radioPreset_auto"), desc: t("config.radioPresetCard_auto"), tag: t("voicePack.recommended") },
          { value: "custom", title: t("config.radioPreset_custom"), desc: t("config.radioPresetCard_custom") },
        ]}
      />
      <CallTypesMenu />
      </div>
      {/* Réglages valables en Auto comme en Personnalisé. */}
      <div>
        <Row icon={<Gauge className="h-4 w-4" />} tip={t("config.pressureUnitTip")}
          label={t("config.pressureUnit")} desc={t("config.pressureUnitDesc")}>
          <Segmented<PressureUnitChoice>
            value={unitChoice}
            onChange={(u) => void st().setPressureUnit(u)}
            options={(["game", "kPa", "bar", "psi"] as const).map((u) => ({
              value: u,
              // Unité du jeu entre parenthèses seulement quand « Jeu » est choisi : sinon
              // `unit` est l'unité choisie, et « Jeu (psi) » doublait « psi ».
              label: u !== "game" ? u : unitChoice === "game" ? t("config.pressureUnitGame", { unit }) : t("config.pressureUnitGameShort"),
            }))}
          />
        </Row>
        <PressureWindowsEditor />
        <Toggle
          icon={<Users className="h-4 w-4" />}
          label={t("config.coexistMode")}
          desc={t("config.coexistModeDesc")}
          tip={t("config.coexistModeTip")}
          checked={coexist}
          onChange={(v) => void st().setCoexistMode(v)}
        />
        <Toggle
          icon={<VolumeX className="h-4 w-4" />}
          label={t("config.muteGameVoices")}
          desc={t("config.muteGameVoicesDesc")}
          tip={t("config.muteGameVoicesTip")}
          checked={muteGame}
          onChange={(v) => void st().setMuteGameVoices(v)}
        />
      </div>
    </>
  );
}

/** Fenêtres de pression à chaud par classe (saisie dans l'unité choisie). */
function PressureWindowsEditor() {
  const { t } = useTranslation();
  const windows = useAppStore((s) => s.pressureWindows);
  const unit = useAppStore((s) => s.pressureUnit);
  const [cls, setCls] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const toKpa = (v: number) => (unit === "bar" ? v * 100 : unit === "psi" ? v / 0.145038 : v);
  const fmt = (kpa: number) => {
    const v = convertPressure(kpa, unit);
    return unit === "kPa" ? String(Math.round(v)) : v.toFixed(unit === "bar" ? 2 : 1);
  };
  const add = () => {
    const a = Number(min.replace(",", "."));
    const b = Number(max.replace(",", "."));
    if (!cls.trim() || !(a > 0) || !(b > a)) {
      toastError(t("config.pressureWindowInvalid"));
      return;
    }
    void useAppStore.getState().setPressureWindows({ ...windows, [cls.trim()]: { min: toKpa(a), max: toKpa(b) } });
    setCls("");
    setMin("");
    setMax("");
  };
  const remove = (k: string) => {
    const next = { ...windows };
    delete next[k];
    void useAppStore.getState().setPressureWindows(next);
  };
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="text-sm font-medium"><HelpTip content={t("config.pressureWindowsTip")}>{t("config.pressureWindows")}</HelpTip></div>
      <div className="text-xs text-muted-foreground">{t("config.pressureWindowsDesc")}</div>
      {Object.entries(windows).map(([k, w]) => (
        <div key={k} className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium">{k}</span>
          <span className="tabular-nums text-muted-foreground">
            {fmt(w.min)} – {fmt(w.max)} {unit}
          </span>
          <Button size="sm" variant="ghost" onClick={() => remove(k)} title={t("config.pressureWindowRemove")}>
            <Eraser className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-1.5">
        <Input className="h-8 w-28 text-xs" placeholder={t("config.pressureWindowClass")} value={cls} onChange={(e) => setCls(e.target.value)} />
        <Input className="h-8 w-20 text-xs" placeholder={t("config.pressureWindowMin")} value={min} onChange={(e) => setMin(e.target.value)} />
        <Input className="h-8 w-20 text-xs" placeholder={t("config.pressureWindowMax")} value={max} onChange={(e) => setMax(e.target.value)} />
        <Button size="sm" variant="outline" onClick={add}>
          {t("config.pressureWindowAdd")}
        </Button>
      </div>
    </div>
  );
}

// ── Voix › Son : sortie audio, son du jeu baissé ─────────────────────────────

/** Essai de la stéréo : « voiture à gauche » à gauche, puis « voiture à droite » à droite. */
function previewSpotterStereo(language: string) {
  const line = (key: string) => getMessageText(language.slice(0, 2), key).split("|")[0].trim();
  speak(line("vSpotLeft"), language, "normal", 10_000, { pan: spotPan("left", true) });
  speak(line("vSpotRight"), language, "normal", 15_000, { pan: spotPan("right", true) });
}

export function RadioSoundRows() {
  const { t, i18n } = useTranslation();
  const device = useAppStore((s) => s.radioOutputDevice);
  const ducking = useAppStore((s) => s.gameDucking);
  const level = useAppStore((s) => s.gameDuckLevel);
  const waitVoiceChat = useAppStore((s) => s.waitForVoiceChat);
  const spotterStereo = useAppStore((s) => s.spotterStereo);
  const [devices, setDevices] = useState<{ id: string; label: string }[]>([]);
  const [status, setStatus] = useState<DuckStatus | null>(null);
  useEffect(() => {
    void listOutputDevices().then(setDevices).catch(() => setDevices([]));
  }, []);
  useEffect(() => {
    if (!ducking || !isTauri()) return;
    void gameAudio.status().then(setStatus).catch(() => setStatus(null));
  }, [ducking]);
  const options = [
    { value: "", label: t("config.radioOutputDefault") },
    ...devices.map((d) => ({ value: d.label, label: d.label })),
    ...(device && !devices.some((d) => d.label === device) ? [{ value: device, label: `${device} (${t("config.radioOutputAbsent")})` }] : []),
  ];
  return (
    <div className="space-y-2">
      <Row icon={<Headphones className="h-4 w-4" />} tip={t("config.radioOutputTip")}
          label={t("config.radioOutput")} desc={t("config.radioOutputDesc")}>
        <Select
          value={device}
          onValueChange={(v) => void useAppStore.getState().setRadioOutputDevice(v)}
          options={options}
          className="h-8 w-56 text-xs"
        />
        <VoiceTestButton />
      </Row>
      <Toggle
        icon={<Volume2 className="h-4 w-4" />}
        label={t("config.gameDucking")}
        desc={t("config.gameDuckingDesc")}
        tip={t("config.gameDuckingTip")}
        checked={ducking}
        onChange={(v) => void useAppStore.getState().setGameDucking(v)}
        extra={ducking ? <VoiceTestButton /> : undefined}
      />
      {ducking && (
        <Row
          icon={<Volume2 className="h-4 w-4" />}
          tip={t("config.gameDuckLevelTip")}
          label={t("config.gameDuckLevel", { pct: Math.round(level * 100) })}
          desc={
            status
              ? status.game_sessions > 0
                ? t("config.gameDuckFound")
                : t("config.gameDuckNotFound")
              : undefined
          }
        >
          <input
            type="range"
            min={20}
            max={95}
            step={5}
            value={Math.round(level * 100)}
            onChange={(e) => void useAppStore.getState().setGameDuckLevel(Number(e.target.value) / 100)}
            className="w-40 accent-primary"
          />
          <VoiceTestButton />
        </Row>
      )}
      <Toggle
        icon={<Users className="h-4 w-4" />}
        label={t("config.waitVoiceChat")}
        desc={t("config.waitVoiceChatDesc")}
        tip={t("config.waitVoiceChatTip")}
        checked={waitVoiceChat}
        onChange={(v) => void useAppStore.getState().setWaitForVoiceChat(v)}
      />
      <Toggle
        icon={<Headphones className="h-4 w-4" />}
        label={t("config.spotterStereo")}
        desc={t("config.spotterStereoDesc")}
        tip={t("config.spotterStereoTip")}
        checked={spotterStereo}
        onChange={(v) => {
          void useAppStore.getState().setSpotterStereo(v);
          if (v) previewSpotterStereo(i18n.language);
        }}
      />
    </div>
  );
}

// ── Voix › Parler : boutons du volant par action ─────────────────────────────

/** Actions sans équivalent complet à la voix : toujours affichées. Les autres (« répète »,
 *  « fais le point », « coupe le spotter », « compris », « note pour ce virage… ») se disent
 *  à l'ingénieur : repliées, sauf celles qui ont déjà un bouton (aucun réglage perdu de vue). */
const WHEEL_MAIN: readonly WheelAction[] = ["mute", "volumeUp", "volumeDown"];

export function WheelActionsRows() {
  const { t } = useTranslation();
  const actions = useAppStore((s) => s.wheelActions);
  const [capturing, setCapturing] = useState<WheelAction | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const shown = WHEEL_ACTIONS.filter((a) => WHEEL_MAIN.includes(a) || actions[a] || moreOpen);
  const folded = WHEEL_ACTIONS.filter((a) => !WHEEL_MAIN.includes(a) && !actions[a]);
  const capture = async (a: WheelAction) => {
    setCapturing(a);
    try {
      const b = await invoke<WheelBinding | null>("wheel_capture", { timeoutMs: 10000 });
      if (b) await useAppStore.getState().setWheelAction(a, b);
      else toast(t("config.wheelButtonNone"));
    } catch {
      toast(t("config.wheelButtonNone"));
    } finally {
      setCapturing(null);
    }
  };
  return (
    <div className="space-y-1 rounded-md border border-border p-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Gamepad2 className="h-4 w-4 text-primary" />
        {t("config.wheelActionsTitle")}
      </div>
      <p className="text-xs text-muted-foreground/70">{t("config.wheelActionsDesc")}</p>
      {shown.map((a) => (
        <div key={a} className="flex items-center justify-between gap-3 py-1.5">
          <div className="flex min-w-0 items-start gap-2">
            <Gamepad2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <div className="text-sm font-medium leading-tight">{t(`config.wheelAction_${a}`)}</div>
              <div className="mt-0.5 truncate text-xs text-muted-foreground/80">
                {capturing === a ? t("config.wheelButtonWaiting") : actions[a]?.label || t("config.wheelButtonUnset")}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button size="sm" variant="outline" disabled={capturing != null} onClick={() => void capture(a)}>
              {capturing === a ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("config.wheelButtonCapture")}
            </Button>
            {actions[a] && capturing == null && (
              <Button
                size="sm"
                variant="ghost"
                title={t("config.wheelButtonClear")}
                onClick={() => void useAppStore.getState().setWheelAction(a, null)}
              >
                <Eraser className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      ))}
      {folded.length > 0 && (
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className="flex w-full items-center gap-2 pt-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          {t(moreOpen ? "config.wheelActionsLess" : "config.wheelActionsMore", { count: folded.length })}
          <ChevronDown className={cn("ml-auto h-3.5 w-3.5 transition-transform", moreOpen && "rotate-180")} />
        </button>
      )}
    </div>
  );
}

// ── Maintenance : captures brutes et rapport de bug ──────────────────────────

/** `children` : lignes ajoutées au même bloc (Config › Maintenance › Diagnostic). */
export function DiagnosticsRows({ children }: { children?: ReactNode } = {}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ShmStatus | null>(null);
  const [replayPath, setReplayPath] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => void live.captureStatus().then(setStatus).catch(() => {});
  useEffect(() => {
    if (!isTauri()) return;
    refresh();
    const id = setInterval(refresh, 1000);
    return () => clearInterval(id);
  }, []);
  const report = async (withReplay: boolean) => {
    setBusy(true);
    try {
      const path = await appLog.exportReport(withReplay);
      toastSuccess(t("config.reportDone", { path }));
      const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
      await revealItemInDir(path).catch(() => {});
    } catch (e) {
      toastError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <Row
        icon={<FileArchive className="h-4 w-4" />}
        label={t("config.reportExport")}
        desc={t("config.reportExportDesc")}
        tip={t("config.reportExportTip")}
      >
        <div className="flex shrink-0 gap-1.5">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void report(false)}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("config.reportExportButton")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void report(true)}>
            {t("config.reportExportWithCapture")}
          </Button>
        </div>
      </Row>
      <Row icon={<Disc3 className="h-4 w-4" />} tip={t("config.captureTitleTip")}
          label={t("config.captureTitle")} desc={t("config.captureDesc")}>
        {status?.recording ? (
          <Button size="sm" variant="outline" onClick={() => void live.recordStop().then(refresh)}>
            <Square className="mr-1 h-3.5 w-3.5" />
            {t("config.captureStop", { s: Math.round(status.recording_s) })}
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => void live.recordStart().then(refresh).catch((e) => toastError(String(e)))}>
            <Disc3 className="mr-1 h-3.5 w-3.5" />
            {t("config.captureStart")}
          </Button>
        )}
      </Row>
      {status?.last_capture && <p className="px-1 text-xs text-muted-foreground">{t("config.captureLast", { path: status.last_capture })}</p>}
      <Row icon={<Play className="h-4 w-4" />} tip={t("config.replayTitleTip")}
          label={t("config.replayTitle")} desc={t("config.replayDesc")}>
        {status?.replaying ? (
          <Button size="sm" variant="outline" onClick={() => void live.replayStop().then(refresh)}>
            <Square className="mr-1 h-3.5 w-3.5" />
            {t("config.replayStop")}
          </Button>
        ) : (
          <div className="flex shrink-0 gap-1.5">
            <Input
              className="h-8 w-56 text-xs"
              placeholder={status?.last_capture ?? t("config.replayPath")}
              value={replayPath}
              onChange={(e) => setReplayPath(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void live
                  .replayStart(replayPath || status?.last_capture || "")
                  .then(refresh)
                  .catch((e) => toastError(String(e)))
              }
            >
              {t("config.replayStart")}
            </Button>
          </div>
        )}
      </Row>
      {children}
      {status?.error && (
        <p className="flex items-center gap-1.5 px-1 text-xs text-destructive">
          <AlertTriangle className="h-3 w-3" />
          {status.error}
        </p>
      )}
    </div>
  );
}
