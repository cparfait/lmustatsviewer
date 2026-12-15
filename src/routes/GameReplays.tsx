/**
 * Replays du jeu (`.Vcr`) : inventaire du dossier, place prise, lien vers la séance,
 * lecture dans le jeu et mise à la Corbeille. Voir D-72.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Clapperboard, ExternalLink, FolderOpen, Loader2, Play, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateTime } from "@/lib/utils";
import { ClassBadge } from "@/components/ClassBadge";
import { CarLogo } from "@/components/CarLogo";
import { CarNumber } from "@/components/CarNumber";
import { finishStatusLabel } from "@/lib/finishStatus";
import {
  formatSize,
  gameReplayApi,
  gameReplayErrorKey,
  useGameReplay,
  type GameReplay,
  type ReplayInventory,
} from "@/lib/gameReplay";

const KIND_KEYS = {
  practice: "gameReplay.kindPractice",
  qualify: "gameReplay.kindQualify",
  warmup: "gameReplay.kindWarmup",
  race: "gameReplay.kindRace",
} as const;

export default function GameReplays() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { phase, loadedName, error: watchError, watch } = useGameReplay();
  const [inv, setInv] = useState<ReplayInventory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<string[] | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    gameReplayApi
      .inventory(true)
      .then((i) => {
        setInv(i);
        setError(null);
        setSelected((s) => new Set([...s].filter((f) => i.replays.some((r) => r.file === f))));
      })
      .catch((e) => setError(gameReplayErrorKey(e)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const linked = useMemo(() => inv?.replays.filter((r) => r.session_id != null).length ?? 0, [inv]);

  const toggle = (f: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(f)) n.delete(f);
      else n.add(f);
      return n;
    });

  const reveal = async (file?: string) => {
    if (!inv?.folder) return;
    const opener = await import("@tauri-apps/plugin-opener");
    const sep = inv.folder.endsWith("\\") || inv.folder.endsWith("/") ? "" : "\\";
    if (file) await opener.revealItemInDir(`${inv.folder}${sep}${file}`).catch(() => {});
    else await opener.openPath(inv.folder).catch(() => {});
  };

  const trash = async (files: string[]) => {
    setConfirm(null);
    try {
      await gameReplayApi.trash(files);
      setSelected(new Set());
    } catch (e) {
      setError(gameReplayErrorKey(e));
    }
    load();
  };

  const confirmSize = useMemo(() => {
    if (!confirm || !inv) return 0;
    const all = [...inv.replays.map((r) => ({ file: r.file, size: r.size })), ...inv.temp_files];
    return all.filter((x) => confirm.includes(x.file)).reduce((a, x) => a + x.size, 0);
  }, [confirm, inv]);

  const settings = inv?.settings;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-garage text-3xl font-semibold uppercase tracking-wide">{t("gameReplay.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("gameReplay.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={load} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> {t("gameReplay.refresh")}
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void reveal()} disabled={!inv?.folder}>
            <FolderOpen className="h-4 w-4" /> {t("gameReplay.openFolder")}
          </Button>
        </div>
      </div>

      {inv && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="p-4">
              <div className="text-mini uppercase text-muted-foreground">{t("gameReplay.statCount")}</div>
              <div className="text-2xl font-semibold tabular-nums">{inv.replays.length}</div>
              <div className="text-mini text-muted-foreground">{t("gameReplay.statLinked", { n: linked })}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-mini uppercase text-muted-foreground">{t("gameReplay.statSize")}</div>
              <div className="text-2xl font-semibold tabular-nums">{formatSize(inv.total_size, t("gameReplay.unitMb"), t("gameReplay.unitGb"))}</div>
              <div className="text-mini text-muted-foreground">
                {settings?.keep_per_track != null ? t("gameReplay.statKeep", { n: settings.keep_per_track }) : " "}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-mini uppercase text-muted-foreground">{t("gameReplay.statGame")}</div>
              <div className={cn("text-sm font-semibold", inv.game_online ? "text-success" : "text-muted-foreground")}>
                {inv.game_online ? t("gameReplay.gameOnline") : t("gameReplay.gameOffline")}
              </div>
              <div className="text-mini text-muted-foreground">
                {settings?.record === false ? t("gameReplay.recordOff") : t("gameReplay.recordOn")}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {settings?.record === false && (
        <Card className="border-amber-500/40">
          <CardContent className="flex items-start gap-3 p-4 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span>{t("gameReplay.recordOffHint")}</span>
          </CardContent>
        </Card>
      )}

      {inv && inv.temp_files.length > 0 && (
        <Card className="border-amber-500/40">
          <CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span className="flex-1">
              {t("gameReplay.tempFiles", {
                n: inv.temp_files.length,
                size: formatSize(inv.temp_files.reduce((a, f) => a + f.size, 0), t("gameReplay.unitMb"), t("gameReplay.unitGb")),
              })}
            </span>
            <Button size="sm" variant="outline" onClick={() => setConfirm(inv.temp_files.map((f) => f.file))}>
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {t("gameReplay.toTrash")}
            </Button>
          </CardContent>
        </Card>
      )}

      {(error || watchError) && (
        <div className="text-sm text-destructive" role="alert">
          {t(error ?? watchError ?? "")}
        </div>
      )}

      {inv && !inv.game_online && inv.replays.length > 0 && (
        <p className="text-sm text-muted-foreground">{t("gameReplay.offlineHint")}</p>
      )}

      {inv && inv.replays.length === 0 && !loading && (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            {inv.folder ? t("gameReplay.empty") : t("gameReplay.errNoFolder")}
          </CardContent>
        </Card>
      )}

      {!inv && loading && <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />}

      {inv && inv.replays.length > 0 && (
        <Card>
          {selected.size > 0 && (
            <div className="flex items-center gap-3 border-b border-border px-4 py-2 text-sm">
              <span>{t("gameReplay.selected", { n: selected.size })}</span>
              <Button size="sm" variant="outline" onClick={() => setConfirm([...selected])}>
                <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {t("gameReplay.toTrash")}
              </Button>
            </div>
          )}
          <CardContent className="overflow-x-auto p-0">
            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>{t("gameReplay.colReplay")}</TableHead>
                  <TableHead>{t("gameReplay.colKind")}</TableHead>
                  <TableHead>{t("gameReplay.colResult")}</TableHead>
                  <TableHead>{t("gameReplay.colCar")}</TableHead>
                  <TableHead>{t("gameReplay.colDate")}</TableHead>
                  <TableHead className="text-right">{t("gameReplay.colSize")}</TableHead>
                  <TableHead>{t("gameReplay.colSession")}</TableHead>
                  <TableHead className="text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {inv.replays.map((r: GameReplay, i) => {
                  const busy = phase === "loading" && loadedName === r.name;
                  const onScreen = phase === "ready" && loadedName === r.name;
                  return (
                    <TableRow key={r.file} className={cn(i % 2 === 1 && "bg-muted/30", onScreen && "bg-primary/10")}>
                      <TableCell>
                        <input
                          type="checkbox"
                          aria-label={r.name}
                          checked={selected.has(r.file)}
                          onChange={() => toggle(r.file)}
                          className="h-3.5 w-3.5 accent-primary"
                        />
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="font-medium">{r.track}</div>
                        <div className="text-mini text-muted-foreground">{r.name}</div>
                      </TableCell>
                      <TableCell>{r.kind ? t(KIND_KEYS[r.kind]) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {r.result && r.result.position > 0 ? (
                          <div className="flex items-center gap-2">
                            <span className="font-semibold tabular-nums">
                              P{r.result.position}
                              <span className="font-normal text-muted-foreground">
                                {r.result.participants > 0 ? ` / ${r.result.participants}` : ""}
                              </span>
                            </span>
                            {r.result.car_class && (
                              <span className="inline-flex items-center gap-1">
                                <ClassBadge carClass={r.result.car_class} />
                                {r.result.class_position > 0 && r.result.class_position !== r.result.position && (
                                  <span className="tabular-nums text-muted-foreground">P{r.result.class_position}</span>
                                )}
                              </span>
                            )}
                            {r.result.finish_status && r.result.finish_status !== "Finished Normally" && (
                              <span className="text-mini text-amber-500">{finishStatusLabel(r.result.finish_status, t)}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {r.result && r.result.car ? (
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            {r.result.car_number > 0 && <CarNumber n={r.result.car_number} />}
                            <CarLogo carName={r.result.car} className="h-5 w-5 shrink-0 object-contain opacity-80" />
                            <span className="font-medium">{r.result.car}</span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(r.ended_at)}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{formatSize(r.size, t("gameReplay.unitMb"), t("gameReplay.unitGb"))}</TableCell>
                      <TableCell>
                        {r.session_id != null ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                            onClick={() => navigate(`/sessions/${r.session_id}?tab=incidents`)}
                          >
                            <ExternalLink className="h-3 w-3" /> {t("gameReplay.openSession")}
                          </button>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant={onScreen ? "secondary" : "ghost"}
                            disabled={r.game_id == null || !r.game_playable || busy}
                            onClick={() => void watch(r)}
                            title={r.game_id == null ? t("gameReplay.gameClosedHint") : !r.game_playable ? t("gameReplay.errUnplayable") : undefined}
                          >
                            {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1 h-3.5 w-3.5" />}
                            {busy ? t("gameReplay.loading") : onScreen ? t("gameReplay.onScreen") : t("gameReplay.watch")}
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t("gameReplay.showFile")} onClick={() => void reveal(r.file)}>
                            <FolderOpen className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t("gameReplay.toTrash")} onClick={() => setConfirm([r.file])}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {confirm && (
        <Modal label={t("gameReplay.trashTitle")} onClose={() => setConfirm(null)} speech={false} className="p-4">
          <ModalCard size="sm">
            <ModalHeader icon={Trash2} title={t("gameReplay.trashTitle")} onClose={() => setConfirm(null)} />
            <ModalBody className="space-y-2 text-sm">
              <p>{t("gameReplay.trashBody", { n: confirm.length, size: formatSize(confirmSize, t("gameReplay.unitMb"), t("gameReplay.unitGb")) })}</p>
              <ul className="max-h-40 overflow-y-auto text-mini text-muted-foreground">
                {confirm.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </ModalBody>
            <ModalFooter>
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                {t("gameReplay.cancel")}
              </Button>
              <Button variant="destructive" onClick={() => void trash(confirm)}>
                <Trash2 className="mr-1.5 h-4 w-4" /> {t("gameReplay.toTrash")}
              </Button>
            </ModalFooter>
          </ModalCard>
        </Modal>
      )}

      <p className="flex items-center gap-2 text-mini text-muted-foreground">
        <Clapperboard className="h-3.5 w-3.5" /> {t("gameReplay.footer")}
      </p>
    </div>
  );
}
