/**
 * Config › Setups (ex-« Atelier ») : options de la page Setups et du setup en piste,
 * désactivées par défaut sauf « Noms compatibles » et « Reconnaître le setup chargé ».
 * Les autres options de l'ancien Atelier sont exportées ici et affichées là où elles
 * agissent (réorganisation du 2026-12-02) : Succès → Joueur & dossiers, analyse de la
 * télémétrie → Préférences, réponses radio découpées → Audio / Voix, événements de
 * course → Préférences › Live, overlays et stands.
 */
import { HelpTip } from "@/components/ui/tooltip";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, Award, CaseSensitive, Crosshair, Gauge, Lock, Map as MapIcon, Radio, Scissors, Share2, Sparkles, UserRound, Wand2, Wrench } from "lucide-react";
import { FlagRow } from "@/components/AnalysisExtrasSettings";
import { Switch } from "@/components/ui/switch";
import { config, isTauri, setups as setupsApi } from "@/lib/api";
import { setAsciiSetupNames } from "@/lib/setupVersion";
import {
  FLAG_ACHIEVEMENTS,
  FLAG_AIDS_ZONES,
  FLAG_BOX_DEBRIEF,
  FLAG_DRIVER_STYLE,
  FLAG_FIXED_SETUP,
  FLAG_PLATFORM_WATCH,
  FLAG_RADIO_SPLIT,
  FLAG_SETUP_AUDIT,
  FLAG_SETUP_PLATES,
  FLAG_SETUP_PROFILES,
  FLAG_SETUP_SHARING,
  FLAG_STREAM_EVENTS,
} from "@/lib/configFlag";
import { setDriverStyle, useDriverStyleValue, type DriverStyle } from "@/lib/driverStyle";
import { cn } from "@/lib/utils";

const STYLES: DriverStyle[] = ["stable", "lively", "aggressive", ""];

function StylePicker() {
  const { t } = useTranslation();
  const value = useDriverStyleValue();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-7">
      {STYLES.map((s) => (
        <button
          key={s || "none"}
          type="button"
          onClick={() => void setDriverStyle(s)}
          aria-pressed={value === s}
          className={cn(
            "rounded-md border p-2 text-left text-xs transition-colors",
            value === s ? "border-primary bg-primary/10" : "border-border hover:bg-accent/40",
          )}
        >
          <div className="font-semibold text-sm">{t(`lab.settings.style.${s || "none"}`)}</div>
          {s && <div className="text-muted-foreground">{t(`lab.settings.styleD.${s}`)}</div>}
        </button>
      ))}
    </div>
  );
}

/**
 * Interrupteur **activé par défaut** (contrairement aux autres options de
 * l'Atelier) : actif sauf valeur « 0 ». `apply` écrit et applique le réglage ;
 * désactivé = ancien comportement.
 */
function DefaultOnRow({
  configKey,
  icon,
  title,
  desc,
  apply,
}: {
  configKey: string;
  icon: React.ReactNode;
  title: string;
  desc: string;
  apply: (on: boolean) => Promise<void>;
}) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (!isTauri()) return;
    void config
      .get(configKey)
      .then((v) => setOn(v !== "0"))
      .catch(() => {});
  }, [configKey]);
  const toggle = (v: boolean) => {
    setOn(v);
    void apply(v).catch(() => setOn(!v));
  };
  return (
    <div className="cfg-row space-y-2 rounded-md border border-border p-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 text-primary">{icon}</span>
          <div className="space-y-0.5">
            <p className="text-sm font-medium">
              <HelpTip content={desc}>{title}</HelpTip>
            </p>
            <p className="cfg-desc text-xs text-muted-foreground">{desc}</p>
          </div>
        </div>
        <Switch checked={on} onCheckedChange={toggle} />
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h4 className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">{title}</h4>
      {children}
    </section>
  );
}

export function LabSettings() {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      {/* La phrase d'explication est celle du menu Setups (`config.pageDesc_setups`). */}
      <Group title={t("lab.settings.groupSetup")}>
        <DefaultOnRow
          configKey="setup_ascii_names"
          icon={<CaseSensitive className="h-4 w-4" />}
          title={t("lab.settings.asciiTitle")}
          desc={t("lab.settings.asciiDesc")}
          apply={async (v) => {
            setAsciiSetupNames(v);
            await config.set("setup_ascii_names", v ? "1" : "0");
          }}
        />
        <FlagRow flag={FLAG_SETUP_AUDIT} icon={<Sparkles className="h-4 w-4" />} title={t("lab.settings.auditTitle")} desc={t("lab.settings.auditDesc")} />
        <FlagRow flag={FLAG_SETUP_PROFILES} icon={<Wand2 className="h-4 w-4" />} title={t("lab.settings.profilesTitle")} desc={t("lab.settings.profilesDesc")} />
        <FlagRow flag={FLAG_SETUP_PLATES} icon={<MapIcon className="h-4 w-4" />} title={t("lab.settings.platesTitle")} desc={t("lab.settings.platesDesc")} />
        <FlagRow flag={FLAG_SETUP_SHARING} icon={<Share2 className="h-4 w-4" />} title={t("lab.settings.shareTitle")} desc={t("lab.settings.shareDesc")} />
      </Group>

      <Group title={t("lab.settings.groupDriver")}>
        <FlagRow flag={FLAG_DRIVER_STYLE} icon={<UserRound className="h-4 w-4" />} title={t("lab.settings.styleTitle")} desc={t("lab.settings.styleDesc")}>
          <StylePicker />
        </FlagRow>
      </Group>

      <Group title={t("lab.settings.groupTrack")}>
        <DefaultOnRow
          configKey="loaded_setup_tracking"
          icon={<Crosshair className="h-4 w-4" />}
          title={t("lab.settings.loadedTitle")}
          desc={t("lab.settings.loadedDesc")}
          apply={(v) => setupsApi.setTracking(v)}
        />
        <FlagRow flag={FLAG_BOX_DEBRIEF} icon={<Wrench className="h-4 w-4" />} title={t("lab.settings.boxTitle")} desc={t("lab.settings.boxDesc")} />
        <FlagRow flag={FLAG_FIXED_SETUP} icon={<Lock className="h-4 w-4" />} title={t("lab.settings.fixedTitle")} desc={t("lab.settings.fixedDesc")} />
      </Group>

    </div>
  );
}

/** Joueur & dossiers : section « Succès » du Profil. */
export function AchievementsSetting() {
  const { t } = useTranslation();
  return <FlagRow flag={FLAG_ACHIEVEMENTS} icon={<Award className="h-4 w-4" />} title={t("lab.settings.achTitle")} desc={t("lab.settings.achDesc")} />;
}

/** Préférences › Analyse : zones ABS / TC et vigie de la plateforme (vue télémétrie). */
export function TelemetryAnalysisRows() {
  const { t } = useTranslation();
  return (
    <>
      <FlagRow flag={FLAG_AIDS_ZONES} icon={<Activity className="h-4 w-4" />} title={t("lab.settings.aidsTitle")} desc={t("lab.settings.aidsDesc")} />
      <FlagRow flag={FLAG_PLATFORM_WATCH} icon={<Gauge className="h-4 w-4" />} title={t("lab.settings.platformTitle")} desc={t("lab.settings.platformDesc")} />
    </>
  );
}

/** Audio / Voix › Parler : longues réponses du Coach IA découpées à la radio. */
export function RadioSplitSetting() {
  const { t } = useTranslation();
  return <FlagRow flag={FLAG_RADIO_SPLIT} icon={<Scissors className="h-4 w-4" />} title={t("lab.settings.radioSplitTitle")} desc={t("lab.settings.radioSplitDesc")} />;
}

/** Préférences › Live, overlays et stands : événements de course pour les widgets. */
export function StreamEventsSetting() {
  const { t } = useTranslation();
  return <FlagRow flag={FLAG_STREAM_EVENTS} icon={<Radio className="h-4 w-4" />} title={t("lab.settings.streamTitle")} desc={t("lab.settings.streamDesc")} />;
}
