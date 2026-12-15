/**
 * Config › Vue d'ensemble : ce qui est réglé, en cartes, avec un bouton pour changer
 * (refonte du 2026-12-03). Les fonctions principales (ingénieur radio, Coach IA, régie
 * tablette, lanceur d'outils, scènes OBS quand elles sont activées) s'allument ou se coupent directement sur leur carte. La plupart des joueurs n'ont pas besoin
 * d'aller plus loin.
 */
import { VOICE_NAMES } from "@/lib/voiceNames";
import { useTranslation } from "react-i18next";
import { Brain, Clapperboard, Flag, GripVertical, Loader2, Play, Plus, Rocket, ShieldCheck, Sparkles, Tablet, Volume2, X } from "lucide-react";
import { trackMods, foreignTracks, errorText, restoreMessage, sameGameVersion, formatGameVersion, trackModsEnabled, type TrackModsStatus } from "@/lib/trackMods";
import derekAvatar from "@/assets/voices/derek.webp";
import allanAvatar from "@/assets/voices/allan.webp";
import ninaAvatar from "@/assets/voices/nina.webp";
import coachAvatar from "@/assets/voices/coach.webp";
import { CoachModelStatus } from "@/components/config/CoachModelStatus";
import { CoachGuide, showGuideOnEnable } from "@/components/CloudVoiceGuide";
import { RegiePairDialog } from "@/components/RegiePairDialog";
import { moveItem, useDragReorder } from "@/lib/useDragReorder";
import { useEffect, useState, type ComponentProps, type ComponentType } from "react";
import { useAppStore } from "@/stores/app";
import { useNavigate } from "react-router";
import { obsScenes, type ObsConfig, type ObsStatus } from "@/lib/obsScenes";
import { useGameVoicesWatch } from "@/stores/gameVoices";
import { useVoiceChoice, type VoiceChoice } from "@/lib/useVoiceChoice";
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
import { Select } from "@/components/ui/select";
import { EMPTY_LAUNCHER, loadLauncherConfig, saveLauncherConfig, tools, type KnownTool, type LauncherConfig } from "@/lib/toolLauncher";
import { getProvider } from "@/lib/ai/providers";
import type { CatId } from "@/lib/configNav";
import { cn } from "@/lib/utils";
import { confirmDialog, toast, toastError, toastSuccess } from "@/stores/dialogs";
import { confirmCoachCost } from "@/lib/useCostNotice";

type Tone = "ok" | "todo" | "neutral";

/** Portrait de la voix de l'ingénieur sur sa carte (mêmes images que le choix de la voix). */
const VOICE_AVATARS: Record<VoiceChoice, string> = { pc: derekAvatar, nina: ninaAvatar, online: allanAvatar };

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
  /** Page hors Configuration ouverte au clic (scènes OBS : page Overlays). */
  go?: () => void;
  /** Interrupteur on/off affiché sur la carte. */
  /** Valeur en vert quand la fonction est allumée et réglée (voix, fournisseur, outils, appareils, « Activée »). */
  accent?: "primary" | "on";
  on?: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean };
  /** Bouton « + » à côté de l'interrupteur, quand la fonction est allumée (ajouter une tablette). */
  add?: { label: string; onClick: () => void };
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
  const navigate = useNavigate();
  // Scènes OBS (page Overlays) : carte affichée seulement quand elles sont activées.
  const [obsCfg, setObsCfg] = useState<ObsConfig | null>(null);
  const [obsStatus, setObsStatus] = useState<ObsStatus | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    const read = () => {
      void obsScenes
        .get()
        .then((s) => setObsCfg({ enabled: s.enabled, port: s.port, scenes: s.scenes ?? {} }))
        .catch(() => {});
      void obsScenes.status().then(setObsStatus).catch(() => {});
    };
    read();
    const id = setInterval(read, 5000);
    return () => clearInterval(id);
  }, []);
  const toggleObs = (on: boolean) => {
    if (!obsCfg) return;
    const next = { ...obsCfg, enabled: on };
    setObsCfg(next);
    void obsScenes
      .save(next)
      .then(setObsStatus)
      .catch((e) => {
        setObsCfg(obsCfg);
        toastError(String(e));
      });
  };
  const openObs = () => navigate("/overlays", { state: { obs: true } });
  // Derek se télécharge tout seul (D-58) et Allan est choisi exprès : la voix est prête.
  const voiceReady = true;
  // Régie tablette : lancée au démarrage si elle est activée (`useRegieAutostart`).
  const [coachGuideOpen, setCoachGuideOpen] = useState(false);
  const [regieOn, setRegieOn] = useState(false);
  const [regieBusy, setRegieBusy] = useState(false);
  /** Fenêtre « Ajouter une tablette » (QR code), ouverte à l'activation sans tablette connue. */
  const [regiePairOpen, setRegiePairOpen] = useState(false);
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
        })
        .catch(() => {});
    read();
    const id = setInterval(read, 5000);
    return () => clearInterval(id);
  }, []);
  // Circuits non officiels (D-64) : mode en cours, lu à l'ouverture et après chaque bascule.
  const [modStatus, setModStatus] = useState<TrackModsStatus | null>(null);
  const [modBusy, setModBusy] = useState(false);
  const readMods = () => void trackMods.status().then(setModStatus).catch(() => {});
  useEffect(() => {
    if (isTauri()) readMods();
  }, []);
  const modName = modStatus?.active?.name ?? null;
  // Circuit modé posé hors de l'app : l'app ne peut ni le retirer ni en installer un autre.
  const foreignMod = modName ? null : (foreignTracks(modStatus)[0]?.name ?? null);
  // Coupé : retour au mode officiel. Rallumé : le dernier mod, depuis son dossier ;
  // sans dossier (supprimé, ou jamais installé), la section pour en choisir un.
  const toggleMods = async (on: boolean) => {
    const last = modStatus?.last;
    // Section des circuits coupée (D-67) : on l'ouvre pour l'allumer là (fenêtre d'explication).
    // Plusieurs circuits installés : la section, pour choisir lequel.
    const several = (modStatus?.library.filter((l) => l.available).length ?? 0) > 1;
    if (on && (foreignMod || !last?.available || several || !trackModsEnabled(modStatus))) {
      onOpen("me", "cfg-track-mods");
      return;
    }
    if (on && last && sameGameVersion(last.targetGameVersion, modStatus?.gameVersion ?? null) === false) {
      const ok = await confirmDialog({
        speakTitle: true,
        title: t("trackMods.installTitle", { name: last.name }),
        message: t("trackMods.versionOld", {
          v: formatGameVersion(last.targetGameVersion),
          game: formatGameVersion(modStatus?.gameVersion),
        }),
        confirmLabel: t("trackMods.install"),
      });
      if (!ok) return;
    }
    setModBusy(true);
    try {
      if (on) {
        const a = await trackMods.reinstall();
        toastSuccess(t("trackMods.installed", { name: a.name, button: t("header.playLmuShort") }));
      } else {
        const m = restoreMessage(t, await trackMods.restore());
        if (m) (m.ok ? toastSuccess : toast)(m.text);
      }
    } catch (e) {
      toastError(errorText(t, e));
    } finally {
      setModBusy(false);
      readMods();
    }
  };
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
      // Allumé : le nom de l'ingénieur (Derek ou Allan) sur la première ligne (demande de Cris).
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
      // Le modèle et son état sont sur la ligne dessous (CoachModelStatus).
      value: !aiOn ? t("config.homeOff") : aiReady ? (getProvider(aiProviderId)?.name ?? t("config.homeActive")) : t("config.homeNotSet"),
      // Seul lien affiché : « Configurer », allumé sans fournisseur.
      tone: aiReady ? "ok" : aiOn ? "todo" : "neutral",
      action: aiOn && !aiReady ? t("config.homeSetup") : undefined,
      cat: "coach",
      accent: aiOn && aiReady ? "primary" : undefined,
      anchor: "cfg-ai",
      on: {
        checked: aiOn,
        // Activation avec un fournisseur payant : prévenir des coûts d'abord.
        onChange: (v) =>
          void (async () => {
            if (v && !(await confirmCoachCost(st().aiProvider))) return;
            await st().setAICoachEnabled(v);
            // À l'activation, le guide du Coach IA, comme sur sa page (sauf « Ne plus afficher »).
            if (v && showGuideOnEnable("coachGuide")) setCoachGuideOpen(true);
          })(),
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
      // Allumée : les appareils connectés, sinon « Activée ». Aucune tablette connue :
      // l'activation propose d'en ajouter une par QR code.
      value: !regieOn ? t("config.homeRegieOff") : regieDevices.length > 0 ? regieDevices.join(", ") : t("config.homeOn"),
      tone: "neutral",
      cat: "regie",
      accent: !regieOn ? undefined : regieDevices.length > 0 ? "primary" : "on",
      on: {
        checked: regieOn,
        onChange: (v) => {
          void toggleRegie(v);
          if (v && regieScreens.length === 0) setRegiePairOpen(true);
        },
        disabled: regieBusy || !isTauri(),
      },
      // Régie allumée : rouvre le QR code, pour une première tablette ou une de plus.
      add: regieOn && isTauri() ? { label: t("config.regiePairTitle"), onClick: () => setRegiePairOpen(true) } : undefined,
    },
    {
      // Interrupteur : coupé = mode officiel ; rallumé = le dernier mod installé.
      icon: modName ? Flag : ShieldCheck,
      title: t("trackMods.title"),
      value: modName
        ? t("trackMods.homeModded", { name: modName })
        : foreignMod
          ? t("trackMods.homeForeign", { name: foreignMod })
          : t("trackMods.homeOfficial"),
      tone: modName || foreignMod ? "todo" : "neutral",
      cat: "me",
      anchor: "cfg-track-mods",
      on: {
        checked: !!modName,
        onChange: (v) => void toggleMods(v),
        // Jeu 1.5+ : on peut encore couper (retour au mode officiel), plus allumer (D-64 §15).
        disabled: modBusy || !modStatus?.lmuPathOk || !isTauri() || (!!modStatus?.blocked && !modName),
      },
    },
  ];
  if (obsCfg?.enabled) {
    const obsState = obsStatus?.state ?? "connecting";
    const obsOk = obsState === "connected";
    const obsTrouble = obsState !== "connected" && obsState !== "connecting" && obsState !== "off";
    cards.push({
      icon: Clapperboard,
      title: t("overlays.obs.title"),
      // Connecté : la scène en cours ; sinon l'état (OBS introuvable, mot de passe refusé…).
      value:
        obsOk && obsStatus?.currentScene
          ? `${t("overlays.obs.state.connected")} · ${obsStatus.currentScene}`
          : t(`overlays.obs.state.${obsState}`),
      tone: obsTrouble ? "todo" : "neutral",
      cat: "home",
      go: openObs,
      accent: obsOk ? "primary" : undefined,
      on: { checked: true, onChange: toggleObs },
    });
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map((c) => {
        // Carte sans interrupteur (circuits non officiels) : toujours affichée pleine.
        const checked = c.on?.checked ?? true;
        // Par l'ancre : la carte « Circuits non officiels » est aussi dans la catégorie « me ».
        const showToolButtons = c.anchor === "cfg-launcher" && toolsSet && checked;
        // Tablettes listées même éteintes ou régie arrêtée : la liste ne saute pas.
        const showScreens = c.cat === "regie" && regieScreens.length > 0;
        const showSpotter = c.cat === "radio" && checked && isTauri();
        // Coach IA allumé et réglé : le modèle et s'il peut répondre (téléchargé, en mémoire…).
        const showCoachModel = c.cat === "coach" && aiReady;
        const hasBody = showToolButtons || showScreens || showSpotter || showCoachModel;
        // Ingénieur allumé : le portrait de sa voix (Derek / Allan) à la place de l'icône.
        // Coach IA allumé : le petit drone d'IA (tiré du portrait du coach) à la place du logo.
        const avatar =
          c.cat === "radio" && checked ? VOICE_AVATARS[choice] : c.cat === "coach" && checked ? coachAvatar : undefined;

        return (
          <div
            key={c.title}
            className={cn(
              "relative flex min-w-0 flex-col rounded-lg border bg-card text-left shadow-sm transition-colors hover:border-primary/40 contrast:bg-secondary contrast:hover:border-selection-border",
              checked ? "border-border" : "border-dashed border-border bg-transparent shadow-none",
            )}
          >
            {/* En-tête : toute la carte ouvre la page (pseudo-élément du bouton), sauf les réglages posés dessus. */}
            <div className="flex items-center gap-3 p-3">
              <button
                type="button"
                onClick={() => (c.go ? c.go() : onOpen(c.cat, c.anchor))}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
              >
                {avatar ? (
                  <img
                    src={avatar}
                    alt=""
                    // Personnage en pied (pas de rond : à cette taille, un buste recadré ne se lit pas).
                    className="-my-1 h-16 w-11 shrink-0 select-none object-contain object-bottom drop-shadow-sm"
                  />
                ) : (
                  <span
                    className={cn(
                      "grid h-10 w-10 shrink-0 place-items-center rounded-full",
                      checked ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    <c.icon className="h-[18px] w-[18px]" />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold leading-tight">{c.title}</span>
                  <span
                    className={cn(
                      "mt-0.5 block truncate text-xs",
                      c.tone === "todo" ? "text-amber-600 dark:text-amber-400" : !checked ? "text-muted-foreground" : c.accent ? "font-medium text-success" : "text-muted-foreground",
                    )}
                  >
                    {c.name ?? c.value}
                  </span>
                </span>
              </button>
              {c.add && (
                <button
                  type="button"
                  onClick={c.add.onClick}
                  aria-label={c.add.label}
                  title={c.add.label}
                  className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:border-primary/60 hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
              {c.on && (
                <Switch
                  checked={checked}
                  onCheckedChange={c.on.onChange}
                  disabled={c.on.disabled}
                  aria-label={c.title}
                  className={cn("relative z-10 shrink-0", STATE_SWITCH)}
                />
              )}
            </div>
            {hasBody && (
              <div className="relative z-10 border-t border-border/70 px-3 py-2">
                {showCoachModel && <CoachModelStatus onOpenConfig={() => onOpen("coach", "cfg-ai")} />}
                {showSpotter && (
                  // Voix du jeu : un interrupteur « laisser parler » par voix, état lu dans le profil LMU.
                  <ul className="flex flex-col gap-1">
                    {gameRows.map((r) => (
                      <li key={r.id} title={r.tip} className="flex items-center justify-between gap-3 py-0.5 text-sm">
                        {/* Libellé entier sur deux lignes au besoin (pas de « … »), état en dessous. */}
                        <span className={cn("min-w-0 flex-1 leading-snug", (!r.on || r.paused) && "text-muted-foreground")}>
                          <span className="block break-words">{r.label}</span>
                          {r.note && <span className={cn("block text-xs", r.warn ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{r.note}</span>}
                        </span>
                        {/* En pause : affiché coupé et non modifiable ; le choix est gardé et revient
                            dès que le jeu ne s'en charge plus. */}
                        <Switch checked={r.on && !r.paused} disabled={r.paused} onCheckedChange={r.set} aria-label={r.label} className={ROW_SWITCH} />
                      </li>
                    ))}
                  </ul>
                )}
                {showToolButtons && (
                  <>
                    {/* Intitulé de la colonne des interrupteurs : ce qu'ils règlent. */}
                    <div className="mb-1 flex justify-end text-mini text-muted-foreground">{t("config.homeToolsWithLmu")}</div>
                    {/* Un outil par ligne : nom (clic = lancer maintenant) puis « ouvrir avec LMU ». */}
                    <ul className="flex flex-col">
                      {configuredTools.map(({ path, name, auto }, i) => (
                        <li
                          key={path}
                          ref={toolsDrag.rowRef(i)}
                          className={cn(
                            "group/row flex items-center gap-2 rounded-md",
                            toolsDrag.drag === i && "opacity-50",
                            toolsDrag.drag !== null && toolsDrag.over === i && toolsDrag.drag !== i && "ring-1 ring-primary",
                          )}
                        >
                          {configuredTools.length > 1 && <DragHandle label={t("config.homeReorder", { name })} {...toolsDrag.handleProps(i)} />}
                          <button
                            type="button"
                            disabled={launching[path]}
                            aria-label={t("tools.launchTool", { name })}
                            title={t("tools.launchTool", { name })}
                            className={cn(
                              "flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded px-1 text-left text-sm hover:bg-accent/60",
                              !auto && "text-muted-foreground",
                            )}
                            onClick={() => void launchTool(path, name)}
                          >
                            <span className="truncate">{name}</span>
                            {launching[path] ? (
                              <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                            ) : (
                              <Play className="h-3 w-3 shrink-0 text-primary opacity-0 transition-opacity group-hover/row:opacity-100" />
                            )}
                          </button>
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
                  </>
                )}
                {showScreens && (
                  // Une tablette par ligne : état + nom, écran affiché (modifiable), écran allumé ou coupé.
                  <ul className="flex flex-col gap-1.5">
                    {regieScreens.map((d, i) => {
                      const name = d.name || d.ip || t("config.regieDeviceUnnamed");
                      const offline = !checked || d.seen_s > REGIE_OFFLINE_S;
                      const forgettable = offline && d.seen_s === Number.POSITIVE_INFINITY;
                      return (
                        <li
                          key={d.id}
                          ref={screensDrag.rowRef(i)}
                          className={cn(
                            "flex items-center gap-2 rounded-md",
                            screensDrag.drag === i && "opacity-50",
                            screensDrag.drag !== null && screensDrag.over === i && screensDrag.drag !== i && "ring-1 ring-primary",
                          )}
                        >
                          {regieScreens.length > 1 && <DragHandle label={t("config.homeReorder", { name })} {...screensDrag.handleProps(i)} />}
                          <span
                            aria-hidden="true"
                            className={cn("h-2 w-2 shrink-0 rounded-full", offline || d.paused ? "bg-muted-foreground/40" : "bg-success")}
                          />
                          {/* Nom, et l'état dessous : la ligne garde de la place pour l'écran. */}
                          <span className="min-w-0 flex-1 leading-tight">
                            <span className={cn("block truncate text-sm font-medium", (d.paused || offline) && "text-muted-foreground")}>{name}</span>
                            {offline && <span className="block text-mini text-muted-foreground">{t("config.homeRegieScreenOff")}</span>}
                          </span>
                          {/* Emplacement fixe : les listes d'écrans restent alignées, avec ou sans ×. */}
                          <span className="grid w-5 shrink-0 place-items-center">
                            {forgettable && (
                              <button
                                type="button"
                                className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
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
                          </span>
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
              </div>
            )}
            {c.action && (
              // Vrai bouton : posé au-dessus de la zone cliquable de la carte (z-10), un simple
              // texte avalait le clic sans rien ouvrir.
              <button
                type="button"
                onClick={() => onOpen(c.cat, c.anchor)}
                className="relative z-10 -mt-1 mb-3 ml-16 flex w-fit items-center gap-1 rounded text-xs font-medium text-amber-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-400 contrast:text-accent-foreground"
              >
                {c.action} →
              </button>
            )}
          </div>
        );
      })}
      {coachGuideOpen && <CoachGuide onClose={() => setCoachGuideOpen(false)} />}
      {regiePairOpen && (
        <RegiePairDialog
          connected={regieScreens.filter((d) => regieOn && d.seen_s <= REGIE_OFFLINE_S).map((d) => d.id)}
          onClose={() => setRegiePairOpen(false)}
          onSettings={() => {
            setRegiePairOpen(false);
            onOpen("regie");
          }}
        />
      )}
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
