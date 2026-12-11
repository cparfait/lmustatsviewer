/**
 * Config › Vue d'ensemble : ce qui est réglé, en cartes, avec un bouton pour changer
 * (refonte du 2026-12-03). Les fonctions principales (ingénieur radio, Coach IA, régie
 * tablette, lanceur d'outils) s'allument ou se coupent directement sur leur carte. La plupart des joueurs n'ont pas besoin
 * d'aller plus loin.
 */
import { VOICE_NAMES } from "@/lib/voiceNames";
import { useTranslation } from "react-i18next";
import { Brain, Check, GripVertical, Loader2, Rocket, Sparkles, Tablet, Volume2, X } from "lucide-react";
import { moveItem, useDragReorder } from "@/lib/useDragReorder";
import { useEffect, useState, type ComponentProps, type ComponentType } from "react";
import { useAppStore } from "@/stores/app";
import { useGameVoicesWatch } from "@/stores/gameVoices";
import { useVoiceChoice } from "@/lib/useVoiceChoice";
import { voicePackActive } from "@/lib/voicePack";
import {
  emitRegieStatus,
  forgetRegieDevice,
  mergeKnownRegieDevices,
  regie,
  reorderRegieDevices,
  regiePort,
  REGIE_OFFLINE_S,
  REGIE_SCREENS,
  setRegieDevicePaused,
  type RegieDevice,
  type RegieScreen,
} from "@/lib/regie";
import { config, isTauri } from "@/lib/api";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { EMPTY_LAUNCHER, loadLauncherConfig, saveLauncherConfig, tools, type KnownTool, type LauncherConfig } from "@/lib/toolLauncher";
import { getProvider } from "@/lib/ai/providers";
import type { CatId } from "@/lib/configNav";
import { cn } from "@/lib/utils";
import { toastError, toastSuccess } from "@/stores/dialogs";
import { confirmCoachCost } from "@/lib/useCostNotice";

type Tone = "ok" | "todo" | "neutral";

const REGIE_SEEN_KEY = "lmu-regie-seen";

interface HomeCard {
  icon: ComponentType<{ className?: string }>;
  title: string;
  /** Nom affiché sur la ligne du titre (voix de l'ingénieur) : la valeur n'est alors pas répétée dessous. */
  name?: string;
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

/** Interrupteurs de la vue d'ensemble (cartes et lignes) : vert allumé (comme partout), rouge coupé,
 *  vert d'état allumé, rouge coupé, dans tous les thèmes. */
const STATE_SWITCH = "data-[state=unchecked]:bg-destructive";
/** Petit interrupteur d'une ligne (outil, tablette) : vert allumé, rouge coupé, dans tous les thèmes. */
const ROW_SWITCH =
  `h-4 w-7 shrink-0 ${STATE_SWITCH} [&>span]:h-3 [&>span]:w-3 [&>span]:data-[state=checked]:translate-x-3`;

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
  /** Tablettes connues (connectées puis éteintes), avec l'écran qu'elles affichent. */
  const [regieScreens, setRegieScreens] = useState<RegieDevice[]>(() => (isTauri() ? mergeKnownRegieDevices([]) : []));
  const regieDevices = regieScreens.filter((d) => d.seen_s <= REGIE_OFFLINE_S).map((d) => d.name || d.ip);
  // Relevé toutes les 5 s : une tablette qui se connecte ou change d'écran apparaît
  // sans quitter la vue d'ensemble.
  useEffect(() => {
    if (!isTauri()) return;
    const read = () =>
      void regie
        .status()
        .then((st) => {
          setRegieOn(st.running);
          setRegieScreens(mergeKnownRegieDevices(st.running ? st.devices : []));
          if (st.devices.length > 0) {
            setRegieSeen(true);
            localStorage.setItem(REGIE_SEEN_KEY, "1");
          }
        })
        .catch(() => {});
    read();
    const id = setInterval(read, 5000);
    return () => clearInterval(id);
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
  // Tablette par tablette : écran coupé / rallumé, écran affiché (appliqué au relevé suivant,
  // affiché tout de suite ici).
  const patchScreen = (id: string, patch: Partial<RegieDevice>) =>
    setRegieScreens((list) => list.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  const toggleScreen = (id: string, on: boolean) => {
    patchScreen(id, { paused: !on });
    void setRegieDevicePaused(id, !on).catch((e) => {
      patchScreen(id, { paused: on });
      toastError(String(e));
    });
  };
  const changeScreen = (id: string, screen: RegieScreen) => {
    patchScreen(id, { screen });
    void regie.pushScreen(screen, id).catch((e) => toastError(String(e)));
  };
  const screenOptions = REGIE_SCREENS.map((k) => ({ value: k, label: t(`config.regieScreens.${k}`) }));
  const spotterOn = useAppStore((s) => s.spotterEnabled);
  // Deux lignes : le spotter de l'app (voitures à côté), puis le directeur de course de
  // LMU (voix du jeu, avec son propre spotter) qu'on peut laisser parler. État lu dans le profil.
  const appSpotter = useAppStore((s) => s.proximitySpotter);
  const lmuPath = useAppStore((s) => s.lmuPath);
  const gameVoices = useGameVoicesWatch(isTauri() && voiceOn, lmuPath);
  const gameRows = [
    {
      id: "spotter",
      // Nommé par la voix que le joueur connaît (« Derek annonce… »), pas « l'app ».
      label: t("config.homeAppSpotter", { voice: VOICE_NAMES[choice] }),
      // Même description que le réglage « Spotter de proximité » de la Configuration.
      tip: `${t("config.proximitySpotterDesc")}
${t("config.proximitySpotterTip")}`,
      on: appSpotter,
      // Spotter de LMU actif dans le jeu : celui de l'app lui laisse la place (automatique).
      paused: !!gameVoices?.spotter,
      warn: false,
      note: gameVoices?.spotter ? t("config.homeAppSpotterLeft") : null,
      set: (v: boolean) => void st().setProximitySpotter(v),
    },
  ];
  // Lanceur d'outils : même config que « Lancer mes outils avec LMU » (Le jeu et moi).
  const [launcher, setLauncher] = useState<LauncherConfig>(EMPTY_LAUNCHER);
  const [known, setKnown] = useState<KnownTool[]>([]);
  const [launching, setLaunching] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!isTauri()) return;
    void loadLauncherConfig().then(setLauncher).catch(() => {});
    void tools.detectKnown().then(setKnown).catch(() => {});
  }, []);
  // Noms des outils : celui de l'outil connu (« Crew Chief »), sinon le nom du fichier sans « .exe ».
  const configuredTools = launcher.tools.map((x) => {
    const k = known.find((n) => n.path.trim().toLowerCase() === x.path.trim().toLowerCase());
    const name = k?.name ?? (x.path.split(/[\\/]/).pop() || x.path).replace(/\.exe$/i, "");
    return { path: x.path, name, auto: x.auto_launch };
  });
  // Ordre des outils et des tablettes : glisser la poignée (ou flèches ↑ ↓), enregistré tout de suite.
  const toolsDrag = useDragReorder(configuredTools.length, (from, to) => {
    const next = { ...launcher, tools: moveItem(launcher.tools, from, to) };
    setLauncher(next);
    void saveLauncherConfig(next).catch(() => {});
  });
  const screensDrag = useDragReorder(regieScreens.length, (from, to) => {
    const next = moveItem(regieScreens, from, to);
    setRegieScreens(next);
    reorderRegieDevices(next.map((d) => d.id));
  });
  const launchTool = async (path: string, name: string) => {
    if (launching[path]) return;
    setLaunching((state) => ({ ...state, [path]: true }));
    try {
      const started = await tools.launchNow(path);
      toastSuccess(`${name} · ${t(started ? "tools.testLaunched" : "tools.testAlreadyRunning")}`);
    } catch (error) {
      toastError(`${t("tools.launchFailed", { name })} ${String(error)}`);
    } finally {
      setLaunching((state) => ({ ...state, [path]: false }));
    }
  };
  // Outil ouvert ou non avec LMU ; coupé, il reste lançable à la main (▷).
  const toggleTool = (path: string, on: boolean) => {
    const next = { ...launcher, tools: launcher.tools.map((x) => (x.path === path ? { ...x, auto_launch: on } : x)) };
    setLauncher(next);
    void saveLauncherConfig(next).catch(() => {});
  };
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
  const toolsSet = configuredTools.length > 0;
  const cards: HomeCard[] = [
    {
      icon: Volume2,
      title: t("config.navRadio"),
      // Allumé : le nom de l'ingénieur (Derek, Henri, Allan) sur la première ligne (demande de Cris).
      name: voiceOn ? VOICE_NAMES[choice] : undefined,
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
      on: {
        checked: aiOn,
        // Activation avec un fournisseur payant : prévenir des coûts d'abord.
        onChange: (v) => void (async () => (!v || (await confirmCoachCost(st().aiProvider))) && st().setAICoachEnabled(v))(),
      },
    },
    {
      icon: Rocket,
      title: t("config.homeTools"),
      value: !launcher.enabled ? t("config.homeOff") : t("config.homeToolsCount", { count: configuredTools.length }),
      tone: launcher.enabled && !toolsSet ? "todo" : "neutral",
      action: launcher.enabled && !toolsSet ? t("config.homeSetup") : undefined,
      cat: "me",
      anchor: "cfg-launcher",
      on: {
        checked: launcher.enabled,
        onChange: (v) => {
          toggleLauncher(v);
          if (v && !toolsSet) onOpen("me", "cfg-launcher");
        },
        disabled: !isTauri(),
      },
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
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map((c) => {
        const checked = c.on?.checked ?? false;
        const valueIsState = !checked || (c.cat === "regie" && regieDevices.length === 0);
        const showToolButtons = c.cat === "me" && toolsSet;
        // Tablettes listées même éteintes ou régie arrêtée : la liste ne saute pas.
        const showScreens = c.cat === "regie" && regieScreens.length > 0;

        return (
          <div
            key={c.title}
            className="relative flex min-w-0 flex-col items-start gap-1 rounded-md border border-border p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 contrast:min-h-[88px] contrast:rounded-lg contrast:bg-secondary contrast:hover:border-selection-border"
          >
            <span className="flex w-full items-center gap-1.5 text-xs text-muted-foreground contrast:text-sm contrast:font-semibold contrast:text-foreground">
              <button
                type="button"
                onClick={() => onOpen(c.cat, c.anchor)}
                className="flex cursor-pointer items-center gap-1.5 text-left after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
              >
                <c.icon className="h-3.5 w-3.5 shrink-0 contrast:h-4 contrast:w-4 contrast:text-muted-foreground" />
                {c.title}
                {c.name && <span className="font-semibold text-foreground">· {c.name}</span>}
              </button>
              {c.on && (
                <span className="relative z-10 ml-auto inline-flex shrink-0 items-center gap-2">
                  <span aria-hidden="true" className={cn("hidden text-xs contrast:inline", checked ? "text-on-state" : "text-muted-foreground")}>
                    {valueIsState ? c.value : t("config.homeActive")}
                  </span>
                  <Switch
                    checked={checked}
                    onCheckedChange={c.on.onChange}
                    disabled={c.on.disabled}
                    aria-label={c.title}
                    className={STATE_SWITCH}
                  />
                </span>
              )}
            </span>
            {(!showToolButtons || !checked) && !showScreens && !c.name && (
              <span className={cn("w-full truncate text-sm font-semibold contrast:text-xs contrast:font-normal contrast:text-muted-foreground", c.accent && "text-success", valueIsState && "contrast:hidden")}>
                {c.value}
              </span>
            )}
            {c.cat === "radio" && checked && isTauri() && (
              // Voix du jeu : un interrupteur « laisser parler » par voix, état lu dans le profil LMU.
              <ul className="mt-1 flex w-full flex-col gap-1">
                {gameRows.map((r) => (
                  <li
                    key={r.id}
                    title={r.tip}
                    className="relative z-10 flex w-full items-center justify-between gap-2 py-0.5 text-sm"
                  >
                    {/* Libellé entier sur deux lignes au besoin (pas de « … »), état en dessous. */}
                    <span className={cn("min-w-0 flex-1 font-medium leading-snug", (!r.on || r.paused) && "text-muted-foreground")}>
                      <span className="block break-words">{r.label}</span>
                      {r.note && <span className={cn("block text-xs font-normal", r.warn ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{r.note}</span>}
                    </span>
                    {/* En pause : affiché coupé et non modifiable ; le choix est gardé et revient
                        dès que le jeu ne s'en charge plus. */}
                    <Switch checked={r.on && !r.paused} disabled={r.paused} onCheckedChange={r.set} aria-label={r.label} className={ROW_SWITCH} />
                  </li>
                ))}
              </ul>
            )}
            {showToolButtons && (
              // Un outil par ligne : nom (clic = lancer maintenant) puis « ouvrir avec LMU ».
              <ul className="mt-1 flex w-full flex-col gap-1">
                {configuredTools.map(({ path, name, auto }, i) => (
                  <li
                    key={path}
                    ref={toolsDrag.rowRef(i)}
                    className={cn(
                      "relative z-10 flex w-full items-center justify-between gap-2 rounded",
                      toolsDrag.drag === i && "opacity-50",
                      toolsDrag.drag !== null && toolsDrag.over === i && toolsDrag.drag !== i && "ring-1 ring-primary",
                    )}
                  >
                    {configuredTools.length > 1 && <DragHandle label={t("config.homeReorder", { name })} {...toolsDrag.handleProps(i)} />}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={launching[path]}
                      aria-label={t("tools.launchTool", { name })}
                      title={t("tools.launchTool", { name })}
                      className={cn("h-7 min-w-0 justify-start gap-1.5 px-0 hover:bg-transparent hover:underline", !auto && "text-muted-foreground")}
                      onClick={() => void launchTool(path, name)}
                    >
                      {launching[path] && <Loader2 className="animate-spin" />}
                      <span className="truncate">{name}</span>
                    </Button>
                    <Switch
                      checked={auto}
                      onCheckedChange={(v) => toggleTool(path, v)}
                      aria-label={t("tools.autoLaunchTool", { name })}
                      title={t(auto ? "tools.autoLaunchOn" : "tools.autoLaunchOff", { name })}
                      className={ROW_SWITCH}
                    />
                  </li>
                ))}
              </ul>
            )}
            {showScreens && (
              // Une tablette par ligne : nom, écran affiché (modifiable), écran allumé ou coupé.
              <ul className="mt-1 flex w-full flex-col gap-1">
                {regieScreens.map((d, i) => {
                  const name = d.name || d.ip || t("config.regieDeviceUnnamed");
                  const offline = !checked || d.seen_s > REGIE_OFFLINE_S;
                  return (
                    <li
                      key={d.id}
                      ref={screensDrag.rowRef(i)}
                      className={cn(
                        "relative z-10 flex w-full items-center justify-between gap-2 rounded py-0.5 text-sm",
                        screensDrag.drag === i && "opacity-50",
                        screensDrag.drag !== null && screensDrag.over === i && screensDrag.drag !== i && "ring-1 ring-primary",
                      )}
                    >
                      {regieScreens.length > 1 && <DragHandle label={t("config.homeReorder", { name })} {...screensDrag.handleProps(i)} />}
                      <span
                        aria-hidden="true"
                        className={cn("h-2 w-2 shrink-0 rounded-full", offline || d.paused ? "bg-destructive" : "bg-success")}
                      />
                      <span className={cn("min-w-0 flex-1 truncate font-medium", (d.paused || offline) && "text-muted-foreground")}>
                        {name}
                        {offline && <span className="ml-1.5 text-xs font-normal">· {t("config.homeRegieScreenOff")}</span>}
                      </span>
                      {offline && d.seen_s === Number.POSITIVE_INFINITY && (
                        <button
                          type="button"
                          className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                          aria-label={t("config.homeRegieForget", { name })}
                          title={t("config.homeRegieForget", { name })}
                          onClick={() => {
                            forgetRegieDevice(d.id);
                            setRegieScreens((list) => list.filter((x) => x.id !== d.id));
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <Select
                        value={(REGIE_SCREENS as readonly string[]).includes(d.screen) ? d.screen : undefined}
                        placeholder={t("config.homeRegieScreenUnknown")}
                        onValueChange={(v) => changeScreen(d.id, v as RegieScreen)}
                        options={screenOptions}
                        disabled={d.paused || offline}
                        ariaLabel={t("config.homeRegieScreenFor", { name })}
                        className="h-7 w-32 shrink-0 px-2 text-xs"
                      />
                      <Switch
                        checked={!d.paused}
                        onCheckedChange={(v) => toggleScreen(d.id, v)}
                        aria-label={t("config.homeRegieScreenOn", { name })}
                        title={t("config.homeRegieScreenOn", { name })}
                        className={ROW_SWITCH}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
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

/** Poignée pour réordonner une ligne : saisir et glisser, ou flèches ↑ ↓ une fois sélectionnée. */
function DragHandle({ label, ...props }: { label: string } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="-ml-1 shrink-0 cursor-grab touch-none rounded p-0.5 text-muted-foreground/60 hover:bg-accent hover:text-foreground active:cursor-grabbing"
      {...props}
    >
      <GripVertical className="h-3.5 w-3.5" />
    </button>
  );
}
