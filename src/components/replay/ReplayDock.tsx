/**
 * Régie du replay du jeu : barre flottante affichée tant qu'un replay est à l'écran
 * du jeu (`SETTING_REPLAY_PLAYBACK`). Lecture, vitesse, voiture suivie, caméras,
 * contacts relevés par le jeu. Rien n'est demandé au jeu hors replay.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  FastForward,
  Pause,
  Play,
  Rewind,
  Snail,
  TriangleAlert,
  Video,
  X,
} from "lucide-react";
import { Select } from "@/components/ui/select";
import { Tip } from "@/components/ui/tooltip";
import { isTauri, live } from "@/lib/api";
import { cn } from "@/lib/utils";
import { listenerBag } from "@/lib/listenerBag";
import { classLabel } from "@/lib/staticData";
import { toast, toastError } from "@/stores/dialogs";
import {
  formatReplayTime,
  gameReplayApi,
  gameReplayErrorKey,
  seekTarget,
  slotForDriver,
  useGameReplay,
  type CameraGroup,
  type ReplayCar,
  type ReplayCommand,
  type ReplayIncident,
  type ReplayStatus,
} from "@/lib/gameReplay";

const STATUS_MS = 3000;

function DockButton({
  tip,
  onClick,
  active,
  children,
}: {
  tip: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tip content={tip}>
      <button
        type="button"
        aria-label={tip}
        onClick={onClick}
        className={cn(
          "inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-sm transition-colors hover:bg-accent",
          active && "bg-primary/15 text-primary",
        )}
      >
        {children}
      </button>
    </Tip>
  );
}

export function ReplayDock() {
  const { t } = useTranslation();
  const reset = useGameReplay((s) => s.reset);
  const loadedName = useGameReplay((s) => s.loadedName);
  const [status, setStatus] = useState<ReplayStatus | null>(null);
  const [cars, setCars] = useState<ReplayCar[]>([]);
  const [incidents, setIncidents] = useState<ReplayIncident[]>([]);
  const [mode, setMode] = useState<ReplayCommand>("VCRCOMMAND_PLAY");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState<number | null>(null);
  // Régie fermée par le joueur : réduite à un bouton jusqu'au prochain replay.
  const [closed, setClosed] = useState(false);
  const wasPlaying = useRef(false);

  // État de la régie : léger (aucune requête au jeu hors replay).
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const tick = () =>
      gameReplayApi
        .status()
        .then((s) => {
          if (!alive) return;
          setStatus(s);
          if (!s.playing && wasPlaying.current) {
            reset();
            setClosed(false);
          }
          wasPlaying.current = s.playing;
        })
        .catch(() => {});
    void tick();
    const id = window.setInterval(tick, STATUS_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [reset]);

  // Un clic sur un incident se fait souvent loin du bandeau : l'avis s'affiche partout.
  const switching = useGameReplay((s) => s.switching);
  const watchError = useGameReplay((s) => s.error);
  useEffect(() => {
    if (switching) toast(t("gameReplay.switching"));
  }, [switching, t]);
  useEffect(() => {
    if (watchError) toastError(t(watchError));
  }, [watchError, t]);

  const ready = !!status?.playing && status.active;

  // Voitures et contacts du replay, relus à chaque nouveau replay.
  useEffect(() => {
    if (!ready) {
      setCars([]);
      setIncidents([]);
      return;
    }
    gameReplayApi.cars().then(setCars).catch(() => {});
    gameReplayApi.incidents().then(setIncidents).catch(() => {});
    setMode("VCRCOMMAND_PLAY");
    setClosed(false);
  }, [ready, loadedName]);

  // Heure de la séance rejouée, si la mémoire partagée la suit.
  useEffect(() => {
    if (!ready) {
      setClock(null);
      return;
    }
    const bag = listenerBag();
    void live
      .onData((d) => {
        if (d.game_replay && d.session) setClock(d.session.session_time);
      })
      .then(bag.add);
    return bag.dispose;
  }, [ready]);

  const run = useCallback(async (p: Promise<unknown>) => {
    try {
      await p;
      setError(null);
    } catch (e) {
      setError(gameReplayErrorKey(e));
    }
  }, []);

  const cmd = (c: ReplayCommand) => {
    setMode(c);
    void run(gameReplayApi.command(c));
  };
  const cam = (g: CameraGroup) => void run(gameReplayApi.camera(g, 1));
  const jump = (i: ReplayIncident) => {
    setMode("VCRCOMMAND_PLAY");
    void run(gameReplayApi.show(seekTarget(i.et), slotForDriver(cars, i.driver)));
  };

  if (!status?.playing) return null;

  if (closed) {
    return (
      <Tip content={t("gameReplay.dockOpen")}>
        <button
          type="button"
          aria-label={t("gameReplay.dockOpen")}
          onClick={() => setClosed(false)}
          className="fixed bottom-4 left-4 z-50 inline-flex h-10 items-center gap-2 rounded-full border-2 border-primary bg-card px-3 text-xs font-semibold shadow-lg transition-colors hover:bg-accent"
        >
          <Clapperboard className="h-4 w-4 text-primary" />
          {t("gameReplay.dockTitle")}
        </button>
      </Tip>
    );
  }

  const focused = cars.find((c) => c.slot === status.focus_slot);
  const carOptions = cars.map((c) => ({
    value: String(c.slot),
    label: `${c.number ? `#${c.number} ` : ""}${c.driver}`,
    hint: classLabel(c.class) || undefined,
  }));
  const contacts = incidents.filter((i) => i.with && i.with !== "Immovable");
  const shown = (contacts.length > 0 ? contacts : incidents).slice(0, 60);

  return (
    <div className="fixed bottom-4 left-1/2 z-50 w-[min(1120px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border-2 border-primary bg-card shadow-[0_0_28px_-2px_color-mix(in_srgb,var(--color-primary)_60%,transparent)]">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <Clapperboard className="h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 max-w-[14rem]">
          <div className="truncate text-xs font-semibold">{loadedName ?? t("gameReplay.dockTitle")}</div>
          <div className="text-micro text-muted-foreground">
            {!status.active
              ? t("gameReplay.loading")
              : clock != null
                ? formatReplayTime(clock)
                : t("gameReplay.dockReady")}
          </div>
        </div>

        <div className="mx-1 h-6 w-px bg-border" />

        <DockButton tip={t("gameReplay.cmdRewindFast")} onClick={() => cmd("VCRCOMMAND_REVERSESCANFAST")} active={mode === "VCRCOMMAND_REVERSESCANFAST"}>
          <Rewind className="h-4 w-4" />
          <Rewind className="-ml-2 h-4 w-4" />
        </DockButton>
        <DockButton tip={t("gameReplay.cmdRewind")} onClick={() => cmd("VCRCOMMAND_REVERSESCAN")} active={mode === "VCRCOMMAND_REVERSESCAN"}>
          <Rewind className="h-4 w-4" />
        </DockButton>
        <DockButton tip={t("gameReplay.cmdSlow")} onClick={() => cmd("VCRCOMMAND_SLOW")} active={mode === "VCRCOMMAND_SLOW"}>
          <Snail className="h-4 w-4" />
        </DockButton>
        {mode === "VCRCOMMAND_STOP" ? (
          <DockButton tip={t("gameReplay.cmdPlay")} onClick={() => cmd("VCRCOMMAND_PLAY")}>
            <Play className="h-5 w-5" />
          </DockButton>
        ) : (
          <DockButton tip={t("gameReplay.cmdPause")} onClick={() => cmd("VCRCOMMAND_STOP")}>
            <Pause className="h-5 w-5" />
          </DockButton>
        )}
        <DockButton tip={t("gameReplay.cmdForward")} onClick={() => cmd("VCRCOMMAND_FORWARDSCAN")} active={mode === "VCRCOMMAND_FORWARDSCAN"}>
          <FastForward className="h-4 w-4" />
        </DockButton>
        <DockButton tip={t("gameReplay.cmdForwardFast")} onClick={() => cmd("VCRCOMMAND_FORWARDSCANFAST")} active={mode === "VCRCOMMAND_FORWARDSCANFAST"}>
          <FastForward className="h-4 w-4" />
          <FastForward className="-ml-2 h-4 w-4" />
        </DockButton>

        <div className="mx-1 h-6 w-px bg-border" />

        <DockButton tip={t("gameReplay.camTv")} onClick={() => cam("Trackside")} active={status.camera_group?.startsWith("Trackside")}>
          <Video className="h-4 w-4" />
        </DockButton>
        <DockButton tip={t("gameReplay.camOnboard")} onClick={() => cam("Onboard")} active={status.camera_group?.startsWith("Onboard")}>
          <Camera className="h-4 w-4" />
        </DockButton>
        <DockButton tip={t("gameReplay.camDriver")} onClick={() => cam("Driving")} active={status.camera_group?.startsWith("Driving")}>
          <span className="text-micro font-bold">{t("gameReplay.camDriverShort")}</span>
        </DockButton>

        <div className="ml-auto flex min-w-[12rem] items-center gap-2">
          {cars.length > 0 && (
            <Select
              value={focused ? String(focused.slot) : ""}
              onValueChange={(v) => v !== "" && void run(gameReplayApi.focus(Number(v)))}
              options={carOptions}
              placeholder={t("gameReplay.followCar")}
              className="h-8 w-56 text-xs"
            />
          )}
          {incidents.length > 0 && (
            <DockButton tip={t("gameReplay.contactsTip")} onClick={() => setOpen((o) => !o)} active={open}>
              <TriangleAlert className="h-4 w-4" />
              <span className="ml-1 text-xs tabular-nums">{shown.length}</span>
              {open ? <ChevronDown className="ml-0.5 h-3 w-3" /> : <ChevronUp className="ml-0.5 h-3 w-3" />}
            </DockButton>
          )}
          <div className="mx-0.5 h-6 w-px bg-border" />
          <DockButton tip={t("gameReplay.dockClose")} onClick={() => setClosed(true)}>
            <X className="h-4 w-4" />
          </DockButton>
        </div>
      </div>

      {error && <div className="border-t border-border px-3 py-1 text-mini text-destructive">{t(error)}</div>}

      {open && shown.length > 0 && (
        <div className="max-h-56 overflow-y-auto border-t border-border px-2 py-1">
          {shown.map((i, k) => (
            <button
              key={k}
              type="button"
              onClick={() => jump(i)}
              className="flex w-full items-center gap-3 rounded-md px-2 py-1 text-left text-xs hover:bg-accent"
            >
              <span className="w-14 font-mono tabular-nums text-muted-foreground">{formatReplayTime(i.et)}</span>
              <span className="font-medium">{i.driver}</span>
              <span className="text-muted-foreground">
                {i.with === "Immovable" ? t("gameReplay.withWall") : `↔ ${i.with}`}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
