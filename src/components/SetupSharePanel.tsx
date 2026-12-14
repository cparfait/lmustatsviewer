/**
 * Onglet « Partager » de la fiche setup (Config › Atelier › Partage de setups) :
 * publier ce setup (sur clic seulement : notes choisies ici, chemin local retiré),
 * retirer ses publications, et récupérer les setups publiés pour la même voiture
 * (enregistrés comme NOUVEAU fichier du jeu, jamais d'écrasement).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Download, GitCompareArrows, Loader2, Share2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  community,
  isTauri,
  setups as setupsApi,
  type CommunitySharedSetup,
  type CommunityStatus,
  type MySharedSetup,
  type SetupEntry,
  type SetupSessionMatch,
  type SvmFile,
} from "@/lib/api";
import { carKeyOf } from "@/lib/setupNotches";
import { APP_VERSION } from "@/lib/appVersion";
import { carFolderOf, isShareableCarKey, isTestBuild } from "@/lib/setupSharing";
import { downloadSharedSetup } from "@/lib/sharedSetupImport";
import { baseName, safeSetupName } from "@/lib/setupVersion";
import { liveClassKey } from "@/lib/staticData";
import { cn, formatTime } from "@/lib/utils";
import { changedSinceDriven, majorityType, useSetupStats } from "@/lib/setupStats";
import { toastError, toastSuccess } from "@/stores/dialogs";
import { TITLE_PANEL } from "@/lib/titles";

export function SetupSharePanel({ entry, svm }: { entry: SetupEntry; svm: SvmFile }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const carKey = carKeyOf(svm);
  const shareable = isShareableCarKey(carKey);
  const folder = carFolderOf(carKey);

  const [status, setStatus] = useState<CommunityStatus | null>(null);
  const [linked, setLinked] = useState<SetupSessionMatch | null>(null);
  const [name, setName] = useState(baseName(entry));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<MySharedSetup[]>([]);
  const [allTracks, setAllTracks] = useState(false);
  const [list, setList] = useState<CommunitySharedSetup[] | null>(null);
  const [listError, setListError] = useState(false);
  const [fetching, setFetching] = useState<number | null>(null);
  // Ce que ce setup a roulé (reconnu en piste) : type déduit des tours, meilleur
  // tour fait AVEC ce setup (et non le meilleur de la session liée).
  const stats = useSetupStats(entry.id).get(entry.id) ?? null;
  const [setupType, setSetupType] = useState(entry.setup_type);
  const [typeTouched, setTypeTouched] = useState(false);
  const guessed = entry.setup_type === "Autres" ? majorityType(stats) : null;
  useEffect(() => {
    if (!typeTouched && guessed) setSetupType(guessed);
  }, [guessed, typeTouched]);
  const changed = changedSinceDriven(entry.updated_at, stats);
  const [attachBest, setAttachBest] = useState(true);
  useEffect(() => setAttachBest(!changed), [changed]);
  const [bestSession, setBestSession] = useState<SetupSessionMatch | null>(null);
  useEffect(() => {
    if (!isTauri() || stats?.best_session_id == null) return;
    let alive = true;
    void setupsApi
      .getSessionSummary(stats.best_session_id)
      .then((m) => alive && setBestSession(m))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [stats?.best_session_id]);
  const bestLap = stats?.best_lap ?? linked?.best_lap ?? null;
  const gameVersion = (stats?.best_lap != null ? bestSession?.game_version : linked?.game_version) ?? null;

  const canPublish = !!status?.enabled && !!status?.registered && shareable;

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    void community.status().then((s) => alive && setStatus(s)).catch(() => {});
    if (entry.linked_session_id != null)
      void setupsApi.getSessionSummary(entry.linked_session_id).then((m) => alive && setLinked(m)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [entry.linked_session_id]);

  const loadMine = useCallback(() => {
    if (!canPublish) return;
    void community
      .setupsMine()
      .then((r) => setMine(r.setups.filter((s) => carFolderOf(s.car_key) === folder)))
      .catch(() => {});
  }, [canPublish, folder]);
  useEffect(loadMine, [loadMine]);

  const loadList = useCallback(() => {
    if (!isTauri() || !shareable) return;
    setListError(false);
    void community
      .get<{ setups: CommunitySharedSetup[] }>("setups", {
        car: folder,
        ...(allTracks ? {} : { track: entry.circuit }),
        // App de développement ou bêta : les publications d'essai sont listées aussi.
        ...(isTestBuild(APP_VERSION) ? { tests: 1 } : {}),
      })
      .then((r) => setList(r?.setups ?? []))
      .catch(() => {
        setList([]);
        setListError(true);
      });
  }, [allTracks, folder, entry.circuit, shareable]);
  useEffect(loadList, [loadList]);

  const publish = async () => {
    setBusy(true);
    try {
      const r = await community.setupPublish(entry.id, {
        car_key: carKey,
        car_class: liveClassKey(svm.header.vehicle_class).slice(0, 32),
        car_model: entry.car.slice(0, 120),
        track: entry.circuit,
        name: safeSetupName(name).slice(0, 60),
        setup_type: setupType.slice(0, 20),
        notes: notes.trim().slice(0, 1000),
        best_lap: attachBest ? bestLap : null,
        game_version: gameVersion?.slice(0, 20) || null,
        // Ce que ce setup a roulé chez moi (tours reconnus en piste), si connu.
        ...(stats && stats.laps > 0
          ? { laps: stats.laps, clean_laps: stats.clean_laps, wet_laps: stats.wet_laps }
          : {}),
      });
      toastSuccess(t("lab.share.published", { version: r.version }));
      loadMine();
      loadList();
    } catch (e) {
      toastError(/quota/.test(String(e)) ? t("lab.share.quota") : String(e));
    } finally {
      setBusy(false);
    }
  };

  const unpublish = async (id: number, all: boolean) => {
    try {
      await community.setupDelete(id, all);
      toastSuccess(t("lab.share.removed"));
      loadMine();
      loadList();
    } catch (e) {
      toastError(String(e));
    }
  };

  const download = async (s: CommunitySharedSetup) => {
    setFetching(s.id);
    try {
      // Nom du fichier proposé au joueur avant l'écriture (renommage possible).
      const copy = await downloadSharedSetup(s.id);
      if (copy) navigate(`/setups/${copy.id}`);
    } finally {
      setFetching(null);
    }
  };

  const myTag = status?.tag ?? null;
  const rows = useMemo(() => list ?? [], [list]);

  return (
    <div className="space-y-6 text-sm">
      <p className="text-xs text-muted-foreground">{t("lab.share.intro")}</p>

      {!shareable && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">{t("lab.share.noKey")}</p>}

      {/* Publier */}
      <section className="space-y-3 rounded-lg border p-4">
        <h3 className={`flex items-center gap-2 ${TITLE_PANEL}`}>
          <Upload className="h-4 w-4" />
          {t("lab.share.publishTitle")}
        </h3>
        {!canPublish && shareable ? (
          <p className="text-xs text-muted-foreground">{t("lab.share.needCommunity")}</p>
        ) : (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium">{t("lab.share.name")}</span>
              <input
                className="h-8 w-full rounded-md border bg-background px-2"
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium">{t("lab.share.notes")}</span>
              <textarea
                className="min-h-[64px] w-full rounded-md border bg-background p-2"
                value={notes}
                maxLength={1000}
                onChange={(e) => setNotes(e.target.value)}
              />
              <span className="text-[11px] text-muted-foreground">{t("lab.share.notesHint")}</span>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium">{t("setups.newType")}</span>
              <select
                className="h-8 w-full rounded-md border bg-background px-2 text-sm"
                value={setupType}
                onChange={(e) => {
                  setSetupType(e.target.value);
                  setTypeTouched(true);
                }}
              >
                <option value="Course">{t("setupDetail.typeRace")}</option>
                <option value="Qualif">{t("setupDetail.typeQualif")}</option>
                <option value="Autres">{t("setupDetail.typeOther")}</option>
              </select>
              {guessed && setupType === guessed && !typeTouched && (
                <span className="text-[11px] text-muted-foreground">{t("lab.stats.typeGuessed", { count: stats?.laps ?? 0 })}</span>
              )}
            </label>
            {bestLap != null ? (
              <label className="flex items-start gap-2 text-xs">
                <input type="checkbox" className="mt-0.5" checked={attachBest} onChange={(e) => setAttachBest(e.target.checked)} />
                <span>
                  {stats?.best_lap != null
                    ? t("lab.stats.shareBest", { time: formatTime(bestLap), count: stats.clean_laps })
                    : t("lab.share.bestLap", { time: formatTime(bestLap) })}
                  {stats?.best_lap != null && stats.wet_laps > 0 && ` · ${t("lab.stats.shareWet", { count: stats.wet_laps })}`}
                </span>
              </label>
            ) : (
              <p className="text-xs">{t("lab.share.noBestLap")}</p>
            )}
            {changed && bestLap != null && (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[11px]">{t("lab.stats.changedSince")}</p>
            )}
            <p className="text-[11px] text-muted-foreground">{t("lab.share.sent")}</p>
            <Button size="sm" onClick={publish} disabled={busy || !safeSetupName(name).trim()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
              {t("lab.share.publish")}
            </Button>
          </>
        )}
        {mine.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <h4 className="text-xs font-semibold">{t("lab.share.mineTitle")}</h4>
            {mine.map((m) => (
              <div key={m.id} className="flex items-center gap-2 text-xs">
                <span className="flex-1 truncate">
                  {m.name} · v{m.version} · {m.track}
                  {m.best_lap ? ` · ${formatTime(m.best_lap)}` : ""} · {t("lab.share.downloads", { count: m.downloads })}
                  {m.test && <span className="ml-1 text-amber-600 dark:text-amber-400">· {t("lab.share.testTag")}</span>}
                </span>
                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => void unpublish(m.id, false)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  {t("lab.share.unpublish")}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Setups de la communauté */}
      {shareable && (
        <section className="space-y-3 rounded-lg border p-4">
          <div className="flex items-center gap-2">
            <h3 className={`flex flex-1 items-center gap-2 ${TITLE_PANEL}`}>
              <Download className="h-4 w-4" />
              {t("lab.share.communityTitle")}
            </h3>
            <div className="flex rounded-md border text-xs">
              {[false, true].map((all) => (
                <button
                  key={String(all)}
                  type="button"
                  onClick={() => setAllTracks(all)}
                  className={cn("px-2 py-1", allTracks === all && "bg-primary text-primary-foreground")}
                >
                  {all ? t("lab.share.allTracks") : t("lab.share.thisTrack")}
                </button>
              ))}
            </div>
          </div>
          {list == null ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : listError ? (
            <p className="text-xs text-muted-foreground">{t("lab.share.loadError")}</p>
          ) : rows.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("lab.share.none")}</p>
          ) : (
            <div className="divide-y">
              {rows.map((s) => {
                const own = myTag != null && s.author.tag === myTag;
                return (
                  <div key={s.id} className="flex items-start gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {s.name} <span className="text-xs text-muted-foreground">v{s.version}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {t("lab.share.by", { who: own ? t("lab.share.you") : (s.author.name ?? s.author.tag) })}
                        {allTracks ? ` · ${s.track}` : ""} · {s.setup_type}
                        {s.best_lap ? ` · ${formatTime(s.best_lap)}` : ""}
                        {s.laps ? ` · ${t("lab.stats.laps", { count: s.laps })}` : ""}
                        {s.wet_laps ? ` (${t("lab.stats.wet")} ${s.wet_laps})` : ""}
                        {s.game_version ? ` · ${s.game_version}` : ""} · {t("lab.share.downloads", { count: s.downloads })}
                      </div>
                      {s.notes && <div className="mt-1 line-clamp-2 text-xs">{s.notes}</div>}
                    </div>
                    {/* Mon propre setup : déjà dans mon dossier, rien à télécharger. */}
                    {!own && (
                      <div className="flex shrink-0 gap-1.5">
                        <Button size="sm" variant="ghost" title={t("lab.share.compareMineTip")} onClick={() => navigate(`/setups/compare?shared=${s.id}&a=${entry.id}`)}>
                          <GitCompareArrows className="h-4 w-4" />
                          {t("lab.share.compareMine")}
                        </Button>
                        <Button size="sm" variant="outline" disabled={fetching != null} onClick={() => void download(s)}>
                          {fetching === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                          {t("lab.share.download")}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
