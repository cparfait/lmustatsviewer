/**
 * Circuits non officiels (D-64), catégorie « Le jeu et moi ».
 *
 * Mode officiel ↔ un circuit modé : l'app sauvegarde les deux `.mas` du jeu, copie
 * ceux du mod et son dossier de circuit, puis remet tout en place au retour. Chaque
 * mod du catalogue montre la version du jeu qu'il vise (comparée à celle installée)
 * et un lien vers sa page, seul moyen de suivre ses mises à jour.
 *
 * Écran en trois blocs : l'état (officiel / circuit modé, en couleur), ce qu'il faut
 * faire maintenant (étapes numérotées), puis la liste des circuits connus.
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Globe,
  Trash2,
  Ban,
  FileArchive,
  Play,
  FolderOpen,
  Loader2,
  RotateCcw,
  TriangleAlert,
  CircleCheck,
  ShieldCheck,
  Flag,
  Download,
  ChevronDown,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { GuideCard } from "@/components/ui/guide-card";
import { Button } from "@/components/ui/button";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/api";
import { speak } from "@/lib/voice";
import { useAppStore } from "@/stores/app";
import { cn } from "@/lib/utils";
import { openExternal } from "@/lib/widgetServer";
import { confirmDialog, toastError, toastSuccess, toast } from "@/stores/dialogs";
import {
  errorText,
  trackMods,
  loadTrackModCatalog,
  formatGameVersion,
  sameGameVersion,
  matchCatalog,
  errorKey,
  compareModVersions,
  trackModCatalogCheckedAt,
  trackModsEnabled,
  setTrackModsEnabled,
  trackModsOpen,
  setTrackModsOpen,
  trackModsIntroSeen,
  setTrackModsIntroSeen,
  restoreMessage,
  TRACK_MODS_ENABLED_EVENT,
  type ModCandidate,
  type TrackModInfo,
  type InstalledTrack,
  type LastModInfo,
  type StagingInfo,
  type TrackModsStatus,
} from "@/lib/trackMods";

const OTHER = "__other__";

/** Version du jeu visée par le mod, en clair. */
function VersionNote({ target, game, compact = false }: { target: string; game: string | null; compact?: boolean }) {
  const { t } = useTranslation();
  const same = sameGameVersion(target, game);
  if (same === null) {
    return <p className="text-xs text-muted-foreground">{t("trackMods.versionUnknown")}</p>;
  }
  if (same) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-emerald-500">
        <CircleCheck className="mt-px h-3.5 w-3.5 shrink-0" />
        {t("trackMods.versionOk", { v: formatGameVersion(target) })}
      </p>
    );
  }
  return (
    <p className="flex items-start gap-1.5 text-xs text-amber-500">
      <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
      {t(compact ? "trackMods.versionOldShort" : "trackMods.versionOld", {
        v: formatGameVersion(target),
        game: formatGameVersion(game),
      })}
    </p>
  );
}

function PageLink({ url, label }: { url: string; label: string }) {
  return (
    <button
      type="button"
      className="inline-flex shrink-0 items-center gap-1 text-xs text-primary hover:underline"
      onClick={() => openExternal(url)}
    >
      <Globe className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

/** Étapes numérotées. */
function Steps({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <ol className="space-y-1.5">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2 text-sm">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
              {i + 1}
            </span>
            <span className="pt-px">{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Circuit installé : compare d'office, à l'ouverture de la page, la version installée à la dernière
 * publiée connue du catalogue (relevée à la main : overtake.gg ne se laisse pas lire par un
 * programme), puis renvoie à la page du mod pour télécharger (D-67).
 */
function UpdateCheck({ mod, installed, circuit }: { mod: TrackModInfo; installed?: string; circuit?: string }) {
  const { t, i18n } = useTranslation();
  const checkedAt = trackModCatalogCheckedAt();
  const date = checkedAt ? new Date(checkedAt).toLocaleDateString(i18n.language) : "?";
  // Version publiée installée (fiche de la bibliothèque), sinon déduite de la fiche du circuit.
  const state: "latest" | "newer" | "unknown" = installed
    ? compareModVersions(installed, mod.version) < 0
      ? "newer"
      : "latest"
    : circuit && mod.circuitVersion
      ? circuit === mod.circuitVersion
        ? "latest"
        : "newer"
      : "unknown";
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" role="status">
      {state === "latest" && (
        <span className="inline-flex items-center gap-1 text-emerald-500" title={t("trackMods.updCheckedAt", { date })}>
          <CircleCheck className="h-3.5 w-3.5" />
          {t("trackMods.updLatest", { v: mod.version })}
        </span>
      )}
      {state === "newer" && (
        <span className="inline-flex items-center gap-1 text-amber-500">
          <TriangleAlert className="h-3.5 w-3.5" />
          {t("trackMods.updNewer", { v: mod.version })}
        </span>
      )}
      {state === "unknown" && <span className="text-muted-foreground">{t("trackMods.updUnknown")}</span>}
      <button
        type="button"
        className="inline-flex items-center gap-1 text-primary hover:underline"
        onClick={() => openExternal(mod.url)}
        title={t("trackMods.updOpenPage")}
        aria-label={t("trackMods.updOpenPage")}
      >
        {state === "newer" ? <Download className="h-3.5 w-3.5" /> : <Globe className="h-4 w-4" />}
        {/* Page du mod : la planète seule (demande de Cris), son nom en infobulle. */}
        {state === "newer" && t("trackMods.downloadPage")}
      </button>
    </span>
  );
}

/**
 * Tous les circuits, installés ou non : ceux du catalogue, puis ceux trouvés dans le jeu
 * qu'il ne connaît pas. Un seul installé à la fois (chaque mod remplace les mêmes `.mas`).
 */
function TrackList({
  status,
  catalog,
  game,
  locked,
  switching,
  onLaunch,
  onDelete,
}: {
  /** Poubelle : supprime le circuit rangé (retiré du jeu d'abord s'il est actif). */
  onDelete: (id: string, name: string) => void;
  status: TrackModsStatus;
  catalog: TrackModInfo[];
  game: string | null;
  locked: boolean;
  /** Id du mod en cours d'activation. */
  switching: string;
  /** Active le circuit (si besoin) puis lance le jeu. */
  onLaunch: (entry: LastModInfo | null) => void;
}) {
  const { t } = useTranslation();
  const found = (m: TrackModInfo) => status.unofficial.find((u) => matchCatalog([u.folder], [m]));
  const unknown = status.unofficial.filter((u) => !matchCatalog([u.folder], catalog));
  // Trois états : pas installé ; installé (rangé dans le dossier des circuits modés) ; actif
  // (déplacé dans le jeu). « Lancer » active le circuit au besoin puis lance le jeu ; masqué si un
  // circuit a été posé hors de l'app (D-64 §9).
  const noForeign = !status.unofficial.some((u) => !u.byApp);
  const libFor = (id: string) => status.library.find((l) => l.id === id && l.available);
  const others = status.library.filter((l) => !catalog.some((m) => m.id === l.id));
  const launchButton = (entry: LastModInfo | undefined, active: boolean) =>
    noForeign && (active || entry) ? (
      <Button
        size="sm"
        className="h-7 gap-1"
        // Jeu 1.5+ : il refuse les fichiers modifiés ; le circuit déjà actif peut encore être lancé
        // pour voir l'erreur, pas un autre activé (D-64 §15).
        disabled={locked || (status.blocked && !active)}
        title={status.blocked && !active ? t("trackMods.err.game_checks_files") : undefined}
        onClick={() => onLaunch(active ? null : entry!)}
      >
        {entry && switching === entry.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
        {t("trackMods.launch")}
      </Button>
    ) : null;

  const trashButton = (id: string, name: string) => (
    <button
      type="button"
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
      disabled={locked}
      onClick={() => onDelete(id, name)}
      title={t("trackMods.deleteLabel", { name })}
      aria-label={t("trackMods.deleteLabel", { name })}
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );

  const badge = (u: InstalledTrack | undefined, inLibrary: boolean) =>
    u ? (
      <span className={cn("text-xs font-medium", u.byApp ? "text-emerald-500" : "text-amber-500")}>
        {u.byApp ? t("trackMods.stateActive") : t("trackMods.foundForeign")}
      </span>
    ) : inLibrary ? // Installé : pas d'étiquette, « Vérifier les mises à jour » / « À jour » le disent déjà.
    null : (
      <span className="text-xs text-muted-foreground">{t("trackMods.notInstalled")}</span>
    );
  const circuitLine = (u: InstalledTrack, latest?: string) => (
    <p className="text-xs text-muted-foreground">
      {t("trackMods.foundMeta", { v: u.version, author: u.author || "?", folder: u.folder })}
      {latest && latest === u.version && <> · {t("trackMods.foundLatest")}</>}
      {latest && latest !== u.version && <span className="text-amber-500"> · {t("trackMods.foundOtherVersion", { v: latest })}</span>}
    </p>
  );

  const foreign = status.unofficial.some((u) => !u.byApp);
  return (
    <div>
      <div className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("trackMods.knownTitle")}</div>
      <p className="mb-1.5 text-xs text-muted-foreground">{t("trackMods.oneAtATime")}</p>
      <ul className="divide-y divide-border rounded-md border border-border">
        {catalog.map((m) => {
          const u = found(m);
          const entry = libFor(m.id);
          return (
            <li key={m.id} className={cn("space-y-0.5 px-3 py-2", u?.byApp && "bg-emerald-500/5")}>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="text-sm">
                  {m.name}{" "}
                  <span className="text-xs text-muted-foreground">{t("trackMods.byAuthor", { v: m.version, author: m.author })}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  {badge(u, !!entry)}
                  {launchButton(entry, !!u?.byApp)}
                  {/* Déjà installé : plus de « Télécharger », une vérification de version à la place. */}
                  {u || entry ? (
                    <UpdateCheck
                      mod={m}
                      installed={entry?.version || status.library.find((l) => l.id === m.id)?.version || undefined}
                      circuit={u?.version}
                    />
                  ) : (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      onClick={() => openExternal(m.url)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t("trackMods.downloadPage")}
                    </button>
                  )}
                  {status.library.some((l) => l.id === m.id) && trashButton(m.id, m.name)}
                </span>
              </div>
              {u ? circuitLine(u, m.circuitVersion) : <VersionNote target={m.targetGameVersion} game={game} compact />}
            </li>
          );
        })}
        {others.map((l) => {
          const installed = status.active?.id === l.id;
          return (
            <li key={`lib-${l.id}`} className={cn("space-y-0.5 px-3 py-2", installed && "bg-emerald-500/5")}>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="text-sm">{l.name}</span>
                <span className="flex shrink-0 items-center gap-3">
                  {installed ? (
                    <span className="text-xs font-medium text-emerald-500">{t("trackMods.stateActive")}</span>
                  ) : l.available ? null : (
                    <span className="text-xs text-muted-foreground">{t("trackMods.notInstalled")}</span>
                  )}
                  {launchButton(l.available ? l : undefined, installed)}
                  {trashButton(l.id, l.name)}
                </span>
              </div>
            </li>
          );
        })}
        {unknown
          .filter((u) => !(u.byApp && others.some((l) => l.id === status.active?.id)))
          .map((u) => (
          <li key={u.folder} className="space-y-0.5 px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span className="text-sm">{u.name}</span>
              {badge(u, false)}
            </div>
            {circuitLine(u)}
          </li>
        ))}
      </ul>
      {foreign && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-500">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          {t("trackMods.foundForeignHint")}
        </p>
      )}
      {status.modBackups.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("trackMods.foundBackups", { list: status.modBackups.map((b) => `LMU_Mod_Backup\\${b}`).join(", ") })}
        </p>
      )}
    </div>
  );
}

/**
 * Alerte globale (D-64 §14) : le jeu démarre alors qu'un circuit modé est actif et que l'app
 * ne l'a pas lancé (Steam, raccourci). Steam va alors voir des fichiers modifiés et les réparer.
 * Monté une fois dans `App`, fenêtre principale seulement.
 */
export function TrackModsLaunchWatch() {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    if (!isTauri()) return;
    let wasRunning: boolean | null = null;
    let stopped = false;
    const tick = async () => {
      try {
        const w = await trackMods.watch();
        // Premier relevé : un jeu déjà ouvert au démarrage de l'app compte aussi.
        if (w.running && wasRunning !== true && w.active && !w.byApp && !stopped) {
          // Annonce vocale aussi : le pilote est peut-être déjà dans le jeu, l'écran de l'app caché.
          speak(t("trackMods.outsideLaunchSpoken", { name: w.active }), i18n.language, "critical");
          void confirmDialog({
            title: t("trackMods.outsideLaunchTitle"),
            message: t("trackMods.outsideLaunchMsg", { name: w.active, button: t("trackMods.launch") }),
            confirmLabel: t("trackMods.understood"),
            cancelLabel: t("trackMods.close"),
          });
        }
        wasRunning = w.running;
      } catch {
        /* commande absente (ancienne version) : rien */
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 4000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [t, i18n]);
  return null;
}

/** Dossier d'attente des circuits (D-64 §13) : proposé tant qu'il n'a pas servi, puis mémorisé. */
function TrackModsStagingField() {
  const { t } = useTranslation();
  const [info, setInfo] = useState<StagingInfo | null>(null);
  useEffect(() => {
    if (isTauri()) void trackMods.staging().then(setInfo).catch(() => setInfo(null));
  }, []);
  if (!info) return null;
  const change = async () => {
    try {
      const r = await trackMods.pickStaging();
      if (r) {
        setInfo(r);
        toastSuccess(t("trackMods.stagingSaved"));
      }
    } catch (e) {
      toastError(errorText(t, e));
    }
  };
  return (
    <div className="space-y-1">
      <div className="text-sm font-medium">{t("trackMods.stagingLabel")}</div>
      <div className="flex gap-1.5">
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-input px-3">
          <Flag className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate font-mono text-xs" title={info.path}>{info.path}</span>
        </div>
        <Button variant="outline" size="sm" className="h-8 shrink-0 gap-1.5" onClick={change}>
          <FolderOpen className="h-3.5 w-3.5" />
          {t("trackMods.stagingChange")}
        </Button>
      </div>
      <p className={cn("text-xs", info.sameDrive ? "text-muted-foreground" : "text-amber-500")}>
        {!info.sameDrive
          ? t("trackMods.stagingOtherDrive")
          : info.saved
            ? t("trackMods.stagingHint")
            : t("trackMods.stagingProposed")}
      </p>
    </div>
  );
}

export function TrackModsSettings() {
  const { t } = useTranslation();
  const lmuPath = useAppStore((s) => s.lmuPath);
  const [status, setStatus] = useState<TrackModsStatus | null>(null);
  const [switching, setSwitching] = useState("");
  const [catalog, setCatalog] = useState<TrackModInfo[]>([]);
  const [cand, setCand] = useState<ModCandidate | null>(null);
  const [choice, setChoice] = useState<string>(OTHER);
  const [busy, setBusy] = useState<"" | "pick" | "zip" | "install" | "restore">("");

  const refresh = useCallback(async () => {
    try {
      setStatus(await trackMods.status());
    } catch (e) {
      toastError(String(e));
    }
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    void refresh();
    void loadTrackModCatalog().then(setCatalog).catch(() => {});
  }, [refresh]);

  const fail = (e: unknown) => {
    const { key, arg } = errorKey(e);
    toastError(t(key, { name: arg }));
  };

  // ── Section repliable + interrupteur (D-67) ──
  const [open, setOpenState] = useState(trackModsOpen);
  const [introOpen, setIntroOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  // Relu quand la Vue d'ensemble change l'interrupteur.
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => {
      bump((n) => n + 1);
      void refresh();
    };
    window.addEventListener(TRACK_MODS_ENABLED_EVENT, on);
    return () => window.removeEventListener(TRACK_MODS_ENABLED_EVENT, on);
  }, [refresh]);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    setTrackModsOpen(v);
  };

  if (!isTauri()) return null;

  const enabled = trackModsEnabled(status);
  /** Coupé : le jeu doit rester officiel. Un circuit actif est d'abord retiré (même chemin que « Revenir au mode officiel »). */
  const toggleEnabled = async (on: boolean) => {
    if (on) {
      setTrackModsEnabled(true);
      setOpen(true);
      if (!trackModsIntroSeen()) setIntroOpen(true);
      return;
    }
    const act = status?.active;
    if (act) {
      const ok = await confirmDialog({
        title: t("trackMods.offTitle"),
        message: t("trackMods.offConfirm", { name: act.name }),
        confirmLabel: t("trackMods.offConfirmBtn"),
      });
      if (!ok) return;
      setToggling(true);
      try {
        const m = restoreMessage(t, await trackMods.restore());
        if (m) (m.ok ? toastSuccess : toast)(m.text);
      } catch (e) {
        // Retour refusé (jeu lancé…) : la section reste allumée, rien n'est caché.
        fail(e);
        setToggling(false);
        return;
      }
      setToggling(false);
    }
    setTrackModsEnabled(false);
    await refresh();
  };
  const closeIntro = () => {
    setTrackModsIntroSeen();
    setIntroOpen(false);
  };

  const header = (
    <div className="flex items-center gap-3 rounded-md border border-border bg-card/40 px-3 py-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="cfg-track-mods-body"
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-primary transition-transform", !open && "-rotate-90")} />
        <span className="text-xs font-bold uppercase tracking-wider text-primary">{t("trackMods.title")}</span>
        {status && (
          <span
            className={cn(
              "ml-1 truncate rounded-full px-2 py-0.5 text-[11px] font-medium",
              status.active
                ? "bg-amber-500/15 text-amber-500"
                : enabled
                  ? "bg-emerald-500/15 text-emerald-500"
                  : "bg-muted text-muted-foreground",
            )}
          >
            {status.active
              ? t("trackMods.homeModded", { name: status.active.name })
              : enabled
                ? t("trackMods.homeOfficial")
                : t("trackMods.sectionOff")}
          </span>
        )}
      </button>
      {toggling && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {enabled ? t("trackMods.switchOn") : t("trackMods.switchOff")}
        <Switch
          checked={enabled}
          disabled={!status || toggling || busy !== ""}
          onCheckedChange={(v) => void toggleEnabled(v)}
          aria-label={t("trackMods.switchLabel")}
        />
      </label>
    </div>
  );

  // Explication du premier allumage : style des guides (D-68), bandeau non lu (D-66).
  const intro = introOpen && (
    <GuideCard
      icon={<Flag />}
      eyebrow={t("config.helpBadge")}
      title={t("trackMods.introTitle")}
      intro={t("trackMods.introWhat")}
      points={[t("trackMods.introOnline"), t("trackMods.introBackup")]}
      onClose={closeIntro}
      doneLabel={t("trackMods.introOk")}
    >
      {(() => {
        // Version du jeu ↔ versions visées par les circuits connus (D-64 §6).
        const game = status?.gameVersion ?? null;
        const targets = [...new Set(catalog.map((m) => m.targetGameVersion).filter(Boolean))];
        const old = targets.filter((v) => sameGameVersion(v, game) === false);
        if (!game || !targets.length) return null;
        return old.length ? (
          <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-amber-500">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            {t("trackMods.introVersionOld", {
              game: formatGameVersion(game),
              v: old.map((v) => formatGameVersion(v)).join(", "),
            })}
          </p>
        ) : (
          <p className="flex items-start gap-2 text-emerald-500">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
            {t("trackMods.introVersionOk", { game: formatGameVersion(game) })}
          </p>
        );
      })()}
      <Steps title={t("trackMods.installStepsTitle")} items={[t("trackMods.step1"), t("trackMods.step2"), t("trackMods.step3")]} />
    </GuideCard>
  );

  if (!status || !enabled || !open) {
    return (
      <div
        // Encadré rouge : début et fin du bloc visibles (Cris : « on ne sait pas où s'arrête et commence ce bloc »).
        className={cn("mt-3 space-y-2 rounded-lg border-2 border-primary/60 p-3", !open && "border-primary/30")}
        id="cfg-track-mods"
      >
        {header}
        {open && status && !enabled && (
          <p className="px-1 text-xs text-muted-foreground">{t("trackMods.sectionOffHint")}</p>
        )}
        {intro}
      </div>
    );
  }

  const game = status.gameVersion;
  const active = status.active;
  const activeInfo = active ? catalog.find((m) => m.id === active.id) : undefined;
  const chosen = catalog.find((m) => m.id === choice);
  const locked = status.gameRunning || !status.lmuPathOk || busy !== "";

  const pick = async (from: "zip" | "folder") => {
    setBusy(from === "zip" ? "zip" : "pick");
    try {
      const c = await (from === "zip" ? trackMods.importZip() : trackMods.pick());
      setCand(c);
      if (c) setChoice(matchCatalog(c.locations, catalog)?.id ?? OTHER);
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  };

  const install = async () => {
    if (!cand) return;
    const name = chosen?.name ?? cand.locations.join(", ");
    const versionWarn = chosen && sameGameVersion(chosen.targetGameVersion, game) === false;
    const ok = await confirmDialog({
      speakTitle: true,
        title: t("trackMods.installTitle", { name }),
      message: [
        t("trackMods.installConfirm"),
        versionWarn
          ? t("trackMods.versionOld", { v: formatGameVersion(chosen!.targetGameVersion), game: formatGameVersion(game) })
          : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      confirmLabel: t("trackMods.install"),
    });
    if (!ok) return;
    setBusy("install");
    try {
      await trackMods.install({
        id: chosen?.id ?? "other",
        name,
        version: chosen?.version ?? "",
        targetGameVersion: chosen?.targetGameVersion ?? "",
      });
      setCand(null);
      toastSuccess(t("trackMods.installed", { name, button: t("header.playLmuShort") }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
      void refresh();
    }
  };

  /** Un mod de la bibliothèque, à la place de celui en place s'il y en a un. */
  const switchTo = async (entry: LastModInfo): Promise<boolean> => {
    if (sameGameVersion(entry.targetGameVersion, game) === false) {
      const ok = await confirmDialog({
        speakTitle: true,
        title: t("trackMods.installTitle", { name: entry.name }),
        message: t("trackMods.versionOld", { v: formatGameVersion(entry.targetGameVersion), game: formatGameVersion(game) }),
        confirmLabel: t("trackMods.launch"),
      });
      if (!ok) return false;
    }
    setBusy("install");
    setSwitching(entry.id);
    try {
      const a = await trackMods.switchTo(entry.id);
      toastSuccess(t("trackMods.activated", { name: a.name }));
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy("");
      setSwitching("");
      void refresh();
    }
  };

  /** « Lancer » : active le circuit s'il ne l'est pas, puis lance le jeu (exe direct, D-64). */
  const launchTrack = async (entry: LastModInfo | null) => {
    if (entry && !(await switchTo(entry))) return;
    try {
      const how = await invoke<string>("launch_lmu", { lmuPath });
      toast(how === "running" ? t("header.lmuAlreadyRunning") : t("header.lmuLaunching"));
    } catch (e) {
      toastError(t("header.lmuLaunchError", { error: String(e) }));
    }
  };

  /** Poubelle : confirmation, retour au mode officiel si le circuit est actif, puis suppression. */
  const deleteTrack = async (id: string, name: string) => {
    const isActive = status.active?.id === id;
    const ok = await confirmDialog({
      title: t("trackMods.deleteTitle", { name }),
      message: [isActive ? t("trackMods.deleteActive") : "", t("trackMods.deleteConfirm")].filter(Boolean).join("\n\n"),
      confirmLabel: t("trackMods.deleteBtn"),
      destructive: true,
    });
    if (!ok) return;
    setBusy("restore");
    try {
      if (isActive) {
        const r = await trackMods.restore();
        const m = restoreMessage(t, r);
        if (m && !m.ok) toast(m.text);
      }
      const r = await trackMods.remove(id);
      toastSuccess(t(r === "deleted" ? "trackMods.deleted" : "trackMods.forgotten", { name }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
      void refresh();
    }
  };

  const restore = async () => {
    setBusy("restore");
    try {
      const r = await trackMods.restore();
      if (r === "restored") toastSuccess(t("trackMods.restored"));
      else if (r === "replaced") toast(t("trackMods.restoredReplaced"));
      else if (r === "verify_steam") toast(t("trackMods.restoredVerify"));
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
      void refresh();
    }
  };

  return (
    <div
        // Encadré rouge : début et fin du bloc visibles (Cris : « on ne sait pas où s'arrête et commence ce bloc »).
        className={cn("mt-3 space-y-2 rounded-lg border-2 border-primary/60 p-3", !open && "border-primary/30")}
        id="cfg-track-mods"
      >
      {header}
      {intro}
    <div className="space-y-4 px-1 pt-1" id="cfg-track-mods-body">
      {/* ── 1. État actuel ── */}
      <div
        className={cn(
          "flex items-start gap-3 rounded-md border p-3",
          active ? "border-amber-500/40 bg-amber-500/10" : "border-emerald-500/40 bg-emerald-500/10",
        )}
      >
        {active ? (
          <Flag className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
        ) : (
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <div className="text-sm font-semibold">
              {active ? t("trackMods.stateModded", { name: active.name }) : t("trackMods.stateOfficial")}
            </div>
            <span className="text-xs text-muted-foreground">{t("trackMods.gameVersion", { v: formatGameVersion(game) })}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {active ? t("trackMods.stateModdedHint") : t("trackMods.stateOfficialHint")}
          </p>
          {active && <VersionNote target={active.targetGameVersion} game={game} />}
          {active && status.files === "replaced" && (
            <p className="flex items-start gap-1.5 text-xs text-amber-500">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
              {t("trackMods.warnReplaced")}
            </p>
          )}
          {active && status.files === "mod" && status.gameUpdated && (
            <p className="flex items-start gap-1.5 text-xs text-amber-500">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
              {t("trackMods.warnUpdated")}
            </p>
          )}
        </div>
      </div>

      {status.blocked && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="space-y-0.5">
            <div className="font-semibold">{t("trackMods.blockedTitle", { game: formatGameVersion(status.gameVersion) })}</div>
            <p className="text-xs text-muted-foreground">
              {active ? t("trackMods.blockedActive") : t("trackMods.blockedHint")}
            </p>
          </div>
        </div>
      )}

      {(!status.lmuPathOk || status.gameRunning) && (
        <p className="flex items-start gap-1.5 text-sm text-amber-500">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          {!status.lmuPathOk ? t("trackMods.err.no_game_path") : t("trackMods.closeGame")}
        </p>
      )}

      {active ? (
        <>
          {/* ── 2. Mod installé : comment rouler, comment revenir ── */}
          {status.files === "mod" && (
            <Steps title={t("trackMods.driveTitle")} items={[t("trackMods.drive1", { button: t("header.playLmuShort") }), t("trackMods.drive2"), t("trackMods.drive3")]} />
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button className="gap-1.5" disabled={locked} onClick={restore}>
              {busy === "restore" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              {t("trackMods.restore")}
            </Button>
            <span className="text-xs text-muted-foreground">{t("trackMods.restoreHint")}</span>
          </div>
          {activeInfo && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
              <span>{t("trackMods.installedVersion", { v: active.version || "?" })}</span>
              <PageLink url={activeInfo.url} label={t("trackMods.updOpenPage")} />
            </div>
          )}
        </>
      ) : (
        <>
          {/* ── 2. Mode officiel : comment installer ── */}
          {!cand ? (
            <>
              <Steps title={t("trackMods.installStepsTitle")} items={[t("trackMods.step1"), t("trackMods.step2"), t("trackMods.step3")]} />
              <TrackModsStagingField />
              <div className="flex flex-wrap items-center gap-2">
                <Button className="gap-1.5" disabled={locked} onClick={() => pick("zip")}>
                  {busy === "zip" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileArchive className="h-4 w-4" />}
                  {busy === "zip" ? t("trackMods.importingZip") : t("trackMods.importZip")}
                </Button>
                {/* Plus de « Choisir le dossier du mod… » : confondu avec le dossier des circuits modés
                    juste au-dessus (Cris). Le .zip suffit ; `track_mods_pick` reste côté Rust. */}
              </div>
            </>
          ) : (
            <div className="space-y-3 rounded-md border border-border p-3">
              <div className="text-sm font-semibold">{t("trackMods.previewTitle")}</div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{t("trackMods.previewFolder")}</dt>
                <dd className="truncate">{cand.folder}</dd>
                <dt className="text-muted-foreground">{t("trackMods.previewTrack")}</dt>
                <dd className="truncate">{cand.locations.join(", ")}</dd>
                <dt className="text-muted-foreground">{t("trackMods.previewSize")}</dt>
                <dd>{t("trackMods.previewSizeValue", { size: cand.sizeMb })}</dd>
              </dl>
              {cand.ignoredCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t("trackMods.ignored", { count: cand.ignoredCount, list: cand.ignored.join(", ") })}
                </p>
              )}
              <label className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">{t("trackMods.whichMod")}</span>
                <select
                  className="rounded border border-border bg-background px-2 py-1"
                  value={choice}
                  onChange={(e) => setChoice(e.target.value)}
                >
                  {catalog.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (v{m.version})
                    </option>
                  ))}
                  <option value={OTHER}>{t("trackMods.otherMod")}</option>
                </select>
              </label>
              {chosen ? (
                <VersionNote target={chosen.targetGameVersion} game={game} />
              ) : (
                <p className="text-xs text-muted-foreground">{t("trackMods.versionUnknown")}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button className="gap-1.5" disabled={locked || status.blocked} onClick={install}>
                  {busy === "install" && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busy === "install" ? t("trackMods.installing") : t("trackMods.install")}
                </Button>
                <Button variant="ghost" disabled={busy !== ""} onClick={() => setCand(null)}>
                  {t("trackMods.cancel")}
                </Button>
              </div>
            </div>
          )}

        </>
      )}

      {/* ── 3. Tous les circuits, installés ou non ── */}
      <TrackList
        status={status}
        catalog={catalog}
        game={game}
        locked={locked}
        switching={switching}
        onLaunch={launchTrack}
        onDelete={deleteTrack}
      />
    </div>
    </div>
  );
}
