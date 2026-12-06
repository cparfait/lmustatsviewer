/**
 * Config › Vue d'ensemble : ce qui est réglé, en cartes, avec un bouton pour changer
 * (refonte du 2026-12-03). Les fonctions principales (ingénieur radio, Coach IA, régie
 * tablette, lanceur d'outils) s'allument ou se coupent directement sur leur carte. La plupart des joueurs n'ont pas besoin
 * d'aller plus loin.
 */
import { VOICE_NAMES } from "@/lib/voiceNames";
import { useTranslation } from "react-i18next";
import { Brain, Check, Rocket, Sparkles, Tablet, Volume2 } from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { useAppStore } from "@/stores/app";
import { useVoiceChoice } from "@/lib/useVoiceChoice";
import { voicePackActive } from "@/lib/voicePack";
import { emitRegieStatus, regie, regiePort } from "@/lib/regie";
import { config, isTauri } from "@/lib/api";
import { Switch } from "@/components/ui/switch";
import { EMPTY_LAUNCHER, loadLauncherConfig, saveLauncherConfig, tools, type KnownTool, type LauncherConfig } from "@/lib/toolLauncher";
import { getProvider } from "@/lib/ai/providers";
import type { CatId } from "@/lib/configNav";
import { cn } from "@/lib/utils";

type Tone = "ok" | "todo" | "neutral";

const REGIE_SEEN_KEY = "lmu-regie-seen";

interface HomeCard {
  icon: ComponentType<{ className?: string }>;
  title: string;
  value: string;
  tone: Tone;
  /** « Configurer » sous la valeur quand la fonction est allumée mais pas réglée ; sinon rien. */
  action?: string;
  cat: CatId;
  anchor?: string;
  /** Interrupteur on/off affiché sur la carte. */
  /** Valeur en vert quand la fonction est allumée et réglée (voix, fournisseur, outils, appareils, « Activée »). */
  accent?: "primary" | "on";
  on?: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean };
}

export function ConfigHome({ onOpen }: { onOpen: (cat: CatId, anchor?: string) => void }) {
  const { t, i18n } = useTranslation();
  const voiceOn = useAppStore((s) => s.voiceAnnouncements);
  const aiOn = useAppStore((s) => s.aiCoachEnabled);
  const aiProviderId = useAppStore((s) => s.aiProvider);
  const aiModel = useAppStore((s) => s.aiModel);
  const aiProviders = useAppStore((s) => s.aiProviderList.length + s.aiCustomProviders.length);
  const { choice } = useVoiceChoice();
  // Voix pas encore choisie / prête : la voix naturelle (Derek, choix par défaut) sans son
  // paquet installé. Henri (voix de l'ordinateur) et Allan (choisi exprès) parlent déjà.
  const voiceReady = choice !== "natural" || voicePackActive((i18n.language || "fr").slice(0, 2));
  // Régie tablette : lancée par défaut au démarrage (`useRegieAutostart`).
  const [regieOn, setRegieOn] = useState(false);
  const [regieBusy, setRegieBusy] = useState(false);
  // Régie « configurée » : une tablette s'est déjà connectée (retenu sur ce PC, la liste
  // des tablettes repart de zéro à chaque lancement).
  const [regieSeen, setRegieSeen] = useState(() => localStorage.getItem(REGIE_SEEN_KEY) === "1");
  /** Noms des tablettes / mobiles vus depuis le lancement. */
  const [regieDevices, setRegieDevices] = useState<string[]>([]);
  useEffect(() => {
    if (!isTauri()) return;
    void regie
      .status()
      .then((st) => {
        setRegieOn(st.running);
        setRegieDevices(st.devices.map((d) => d.name || d.ip));
        if (st.devices.length > 0) {
          setRegieSeen(true);
          localStorage.setItem(REGIE_SEEN_KEY, "1");
        }
      })
      .catch(() => {});
  }, []);
  // Même chemin que l'interrupteur de la page Régie tablette (`RegieSettings`).
  // L'interrupteur bascule tout de suite (le démarrage du serveur prend un moment) ;
  // il revient en arrière si le démarrage échoue.
  const toggleRegie = async (on: boolean) => {
    setRegieOn(on);
    setRegieBusy(true);
    emitRegieStatus({ pending: true, on });
    try {
      const [portRaw] = await Promise.all([config.get("regie_port"), config.set("regie_enabled", on ? "1" : "0")]);
      const st = on ? await regie.start(regiePort(portRaw)) : await regie.stop();
      setRegieOn(st.running);
      emitRegieStatus({ pending: false, on: st.running, status: st });
    } catch {
      setRegieOn(false);
      emitRegieStatus({ pending: false, on: false });
    } finally {
      setRegieBusy(false);
    }
  };
  const spotterOn = useAppStore((s) => s.spotterEnabled);
  // Lanceur d'outils : même config que « Lancer mes outils avec LMU » (Le jeu et moi).
  const [launcher, setLauncher] = useState<LauncherConfig>(EMPTY_LAUNCHER);
  const [known, setKnown] = useState<KnownTool[]>([]);
  useEffect(() => {
    if (!isTauri()) return;
    void loadLauncherConfig().then(setLauncher).catch(() => {});
    void tools.detectKnown().then(setKnown).catch(() => {});
  }, []);
  // Noms des outils : celui de l'outil connu (« Crew Chief »), sinon le nom du fichier sans « .exe ».
  const toolNames = launcher.tools.map((x) => {
    const k = known.find((n) => n.path.trim().toLowerCase() === x.path.trim().toLowerCase());
    return k?.name ?? (x.path.split(/[\\/]/).pop() ?? x.path).replace(/\.exe$/i, "");
  });
  const toggleLauncher = (on: boolean) => {
    const next = { ...launcher, enabled: on };
    setLauncher(next);
    void saveLauncherConfig(next).catch(() => {});
  };

  const voiceValue = !voiceOn
    ? t("config.homeOff")
    : VOICE_NAMES[choice];
  const aiReady = aiOn && aiProviders > 0;

  const st = useAppStore.getState;
  const toolsSet = launcher.tools.length > 0;
  const cards: HomeCard[] = [
    {
      icon: Volume2,
      title: t("config.navRadio"),
      value: voiceValue,
      // L'interrupteur de la carte allume l'ingénieur : pas de « Activer » en double.
      tone: voiceOn && !voiceReady ? "todo" : "neutral",
      action: voiceOn && !voiceReady ? t("config.homeSetup") : undefined,
      cat: "radio",
      accent: voiceOn && voiceReady ? "primary" : undefined,
      anchor: voiceOn ? "cfg-voice" : undefined,
      on: {
        checked: voiceOn,
        onChange: (v) => {
          void st().setVoiceAnnouncements(v);
          // Comme sur la page Ingénieur radio : sans voix, pas de raccourcis directs.
          if (!v && spotterOn) void st().setSpotterEnabled(false);
          // Allumé sans voix prête : on ouvre le choix de la voix.
          if (v && !voiceReady) onOpen("radio", "cfg-voice");
        },
      },
    },
    {
      icon: aiReady ? Brain : Sparkles,
      title: t("config.aiCoach"),
      // Allumé et réglé : le fournisseur utilisé (« Google Gemini »…).
      value: !aiOn ? t("config.homeOff") : aiReady ? ([getProvider(aiProviderId)?.name ?? t("config.homeActive"), aiModel].filter(Boolean).join(" · ")) : t("config.homeNotSet"),
      // Seul lien affiché : « Configurer », allumé sans fournisseur.
      tone: aiReady ? "ok" : aiOn ? "todo" : "neutral",
      action: aiOn && !aiReady ? t("config.homeSetup") : undefined,
      cat: "coach",
      accent: aiOn && aiReady ? "primary" : undefined,
      anchor: "cfg-ai",
      on: { checked: aiOn, onChange: (v) => void st().setAICoachEnabled(v) },
    },
    {
      icon: Tablet,
      title: t("config.regieNav"),
      // Allumée : les appareils connectés, sinon « Activée ». Jamais encore de tablette :
      // l'activation ouvre la page pour en connecter une.
      value: !regieOn ? t("config.homeRegieOff") : regieDevices.length > 0 ? regieDevices.join(", ") : t("config.homeOn"),
      tone: "neutral",
      cat: "regie",
      accent: !regieOn ? undefined : regieDevices.length > 0 ? "primary" : "on",
      on: {
        checked: regieOn,
        onChange: (v) => {
          void toggleRegie(v);
          if (v && !regieSeen) onOpen("regie");
        },
        disabled: regieBusy || !isTauri(),
      },
    },
    {
      icon: Rocket,
      title: t("config.homeTools"),
      // Allumé : la liste des outils (« Crew Chief, SimHub »), « 0 outil » sinon.
      value: !launcher.enabled ? t("config.homeOff") : toolNames.length > 0 ? toolNames.join(", ") : t("config.homeToolsCount", { count: 0 }),
      // Allumé sans outil : « Configurer », et l'activation ouvre la liste.
      tone: launcher.enabled && !toolsSet ? "todo" : "neutral",
      action: launcher.enabled && !toolsSet ? t("config.homeSetup") : undefined,
      cat: "me",
      anchor: "cfg-launcher",
      accent: launcher.enabled && toolNames.length > 0 ? "primary" : undefined,
      on: {
        checked: launcher.enabled,
        onChange: (v) => {
          toggleLauncher(v);
          if (v && !toolsSet) onOpen("me", "cfg-launcher");
        },
        disabled: !isTauri(),
      },
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map((c) => {
        const checked = c.on?.checked ?? false;
        const valueIsState = !checked || (c.cat === "regie" && regieDevices.length === 0);

        return (
          <div
            key={c.title}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(c.cat, c.anchor)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
              e.preventDefault();
              onOpen(c.cat, c.anchor);
            }}
            className="flex cursor-pointer flex-col items-start gap-1 rounded-md border border-border p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 contrast:min-h-[88px] contrast:justify-center contrast:rounded-lg contrast:bg-secondary contrast:hover:border-selection-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="flex w-full items-center gap-1.5 text-xs text-muted-foreground contrast:text-sm contrast:font-semibold contrast:text-foreground">
              <c.icon className="h-3.5 w-3.5 shrink-0 contrast:h-4 contrast:w-4 contrast:text-muted-foreground" />
              {c.title}
              {c.on && (
                <span className="ml-auto inline-flex shrink-0 items-center gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  <span aria-hidden="true" className={cn("hidden text-xs contrast:inline", checked ? "text-on-state" : "text-muted-foreground")}>
                    {valueIsState ? c.value : t("config.homeActive")}
                  </span>
                  <Switch
                    checked={checked}
                    onCheckedChange={c.on.onChange}
                    disabled={c.on.disabled}
                    aria-label={c.title}
                    className="contrast:data-[state=checked]:bg-on-state contrast:data-[state=unchecked]:border-input contrast:data-[state=unchecked]:bg-rail contrast:data-[state=unchecked]:[&>span]:bg-muted-foreground"
                  />
                </span>
              )}
            </span>
            <span className={cn("w-full truncate text-sm font-semibold contrast:pl-[22px] contrast:text-xs contrast:font-normal contrast:text-muted-foreground", c.accent && "text-success", valueIsState && "contrast:hidden")}>
              {c.value}
            </span>
            {c.action && (
              <span
                className={cn(
                  "flex items-center gap-1 text-xs",
                  c.tone === "ok" ? "text-success" : c.tone === "todo" ? "text-amber-500 contrast:text-accent-foreground" : "text-primary",
                )}
              >
                {c.tone === "ok" && <Check className="h-3 w-3" />}
                {c.action}
                </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
