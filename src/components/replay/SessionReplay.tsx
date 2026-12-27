/**
 * Replay du jeu d'une séance : bandeau « Replay du jeu disponible » et boutons
 * « Voir dans le replay » posés sur les incidents, contacts, tours et arrêts.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Clapperboard, FolderOpen, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tip } from "@/components/ui/tooltip";
import { isTauri } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatSize, gameReplayApi, useGameReplay, type GameReplay, type PendingMoment } from "@/lib/gameReplay";

const Ctx = createContext<GameReplay | null>(null);

/** Délai avant de redemander au jeu l'identifiant de lecture du replay. */
const GAME_ID_RETRY_MS = 15_000;

/** Cherche le replay du jeu de la séance (fichier écrit au même moment). */
export function SessionReplayProvider({ sessionId, children }: { sessionId: number; children: ReactNode }) {
  const [replay, setReplay] = useState<GameReplay | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setReplay(null);
    const ask = (first: boolean) =>
      gameReplayApi
        .forSession(sessionId)
        .then((r) => {
          if (!alive) return;
          if (first || r?.game_id != null) setReplay(r);
          // Fichier là, mais le jeu est fermé ou vient d'être lancé : son identifiant de
          // lecture est redemandé, sinon « Revoir » restait inutilisable sur cette page.
          if (r && r.game_id == null) timer = setTimeout(() => void ask(false), GAME_ID_RETRY_MS);
        })
        .catch(() => {});
    void ask(true);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [sessionId]);
  return <Ctx.Provider value={replay}>{children}</Ctx.Provider>;
}

export const useSessionReplay = () => useContext(Ctx);

async function revealFile(folder: string | null, file: string) {
  if (!folder) return;
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  const sep = folder.endsWith("\\") || folder.endsWith("/") ? "" : "\\";
  await revealItemInDir(`${folder}${sep}${file}`).catch(() => {});
}

/** Bandeau en tête de séance : le replay existe, on peut le regarder. */
export function SessionReplayBanner() {
  const { t } = useTranslation();
  const replay = useSessionReplay();
  const { phase, loadedName, error, watch, setError } = useGameReplay();
  const [folder, setFolder] = useState<string | null>(null);
  useEffect(() => {
    if (!replay) return;
    gameReplayApi
      .inventory(false)
      .then((i) => setFolder(i.folder))
      .catch(() => {});
  }, [replay]);
  if (!replay) return null;
  const loading = phase === "loading" && loadedName === replay.name;
  const onScreen = phase === "ready" && loadedName === replay.name;
  return (
    <Card className="border-primary/30">
      <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
        <Clapperboard className="h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <span className="font-medium">{t("gameReplay.available")}</span>
          <span className="ml-2 text-muted-foreground">
            {replay.name} · {formatSize(replay.size, t("gameReplay.unitMb"), t("gameReplay.unitGb"))}
          </span>
          <div className="text-mini text-muted-foreground">
            {loading
              ? t("gameReplay.loadingHint")
              : onScreen
                ? t("gameReplay.onScreenHint")
                : replay.game_id == null
                  ? t("gameReplay.gameClosedHint")
                  : !replay.game_playable
                    ? t("gameReplay.errUnplayable")
                  : t("gameReplay.momentsHint")}
          </div>
          {error && (
            <div className="text-mini text-destructive" role="alert">
              {t(error)}{" "}
              <button type="button" className="underline" onClick={() => setError(null)}>
                {t("gameReplay.dismiss")}
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" disabled={replay.game_id == null || !replay.game_playable || loading} onClick={() => void watch(replay)}>
            {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
            {loading ? t("gameReplay.loading") : t("gameReplay.watch")}
          </Button>
          <Button size="sm" variant="outline" disabled={!folder} onClick={() => void revealFile(folder, replay.file)}>
            <FolderOpen className="mr-1.5 h-3.5 w-3.5" />
            {t("gameReplay.showFile")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * « Voir dans le replay » : ouvre le replay de la séance si besoin, saute quelques
 * secondes avant le moment et suit la voiture du pilote. Rien sans replay lisible.
 */
export function WatchMomentButton({ moment, className }: { moment: PendingMoment; className?: string }) {
  const { t } = useTranslation();
  const replay = useSessionReplay();
  const { phase, loadedName, watch } = useGameReplay();
  if (!replay || replay.game_id == null || !replay.game_playable) return null;
  const busy = phase === "loading" && loadedName === replay.name;
  return (
    <Tip content={t("gameReplay.watchMomentTip")}>
      <button
        type="button"
        disabled={busy}
        aria-label={t("gameReplay.watchMoment")}
        onClick={(e) => {
          e.stopPropagation();
          void watch(replay, moment);
        }}
        className={cn(
          "inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-40",
          className,
        )}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clapperboard className="h-3.5 w-3.5" />}
      </button>
    </Tip>
  );
}
