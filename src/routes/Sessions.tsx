import { classLabel } from "@/lib/staticData";
import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  SortHeader as SortHead,
} from "@/components/ui/table";
import { Pagination } from "@/components/ui/pagination";
import { ClassBadge } from "@/components/ClassBadge";
import { SessionBadge } from "@/components/SessionBadge";
import { sessionTypeLabel } from "@/lib/sessionLabels";
import { TrackFlag } from "@/components/TrackFlag";
import { CarLogo } from "@/components/CarLogo";
import { cn, formatTime, formatDateTime } from "@/lib/utils";
import { finishStatusLabel, settingLabel } from "@/lib/finishStatus";
import { usePageState, useChangeEffect, useDropStaleChoice } from "@/lib/usePageState";
import {
  Eye,
  BarChart3,
  X,
  TrendingUp,
  TrendingDown,
  Minus,
  Loader2,
  Trophy,
  Flag,
  Timer,
  Layers,
  Route,
  Tag,
  Car,
  Globe,
  Package,
  WifiOff,
  Clapperboard,
} from "lucide-react";
import { FilterField } from "@/components/FilterField";
import { LapChartModal } from "@/components/LapChartModal";
import { TierBadge } from "@/components/TierBadge";
import { Tip } from "@/components/ui/tooltip";
import { computeTier, fetchBenchmarks, findBenchmark, OHNE_CLASS, type PaceBenchmark } from "@/lib/ohne_speed";
import { useAppStore } from "@/stores/app";
import { queries } from "@/lib/api";
import { logError } from "@/lib/log";
import { LoadError } from "@/components/LoadError";
import type {
  SessionListRow,
  SessionsPage,
  SessionsOverview,
} from "@/lib/api";

const PAGE_SIZE_KEY = "sessions-page-size";

/** Colonnes triables — clés reconnues par le backend (V1 `columnMap`). */
const SORT_KEYS = [
  "Date",
  "Track",
  "TrackCourse",
  "Setting",
  "SessionType",
  "Class",
  "Car",
  "Livery",
  "BestLap",
  "GridPos",
  "Position",
  "Progression",
  "Pitstops",
  "GameVersion",
  // Niveau ohne_speed : calculé dans l'app (pas de colonne en base) → tri côté app.
  "Tier",
] as const;
type SortKey = (typeof SORT_KEYS)[number];

/** Écart au temps « Alien » de la référence (en %), pour trier par niveau ; sans référence → null. */
function tierPercent(r: SessionListRow, benchmarks: PaceBenchmark[] | null): number | null {
  if (!benchmarks?.length || !r.best_lap || r.best_lap <= 0) return null;
  const cls = OHNE_CLASS[r.car_class];
  if (!cls) return null;
  const bm = findBenchmark(benchmarks, r.track, cls, r.track_course);
  return bm ? computeTier(r.best_lap * 1000, bm).percent : null;
}

function ProgCell({ row }: { row: SessionListRow }) {
  if (row.session_type !== "Race" || row.progression == null) {
    return <span className="text-muted-foreground text-xs">—</span>;
  }
  const d = row.progression;
  if (d > 0)
    return (
      <span className="text-success flex items-center gap-0.5 font-mono text-xs font-semibold justify-center">
        <TrendingUp className="h-3 w-3" />+{d}
      </span>
    );
  if (d < 0)
    return (
      <span className="text-destructive flex items-center gap-0.5 font-mono text-xs font-semibold justify-center">
        <TrendingDown className="h-3 w-3" />
        {d}
      </span>
    );
  return (
    <span className="text-muted-foreground flex items-center gap-0.5 font-mono text-xs justify-center">
      <Minus className="h-3 w-3" />0
    </span>
  );
}

/**
 * Arrivée : P{pos} / {voitures de la classe} (Race terminé), ou statut (V1).
 * Rang et dénominateur sont tous deux mesurés dans la classe : en multiclasse,
 * « P1 / 38 » mélangeait le rang de classe et le plateau entier.
 */
function FinishCell({ row }: { row: SessionListRow }) {
  const { t } = useTranslation();
  if (row.session_type !== "Race") {
    return <span className="text-muted-foreground">—</span>;
  }
  if (row.finish_status === "Finished Normally") {
    return (
      <span className="font-mono text-sm">
        <strong>P{row.class_position}</strong>
        {row.class_participants > 0 && (
          <span className="text-xs text-muted-foreground font-normal">
            {" "}
            / {row.class_participants}
          </span>
        )}
      </span>
    );
  }
  if (row.finish_status === "Driver Swap") {
    return (
      <span className="text-blue-400 text-xs font-medium italic">{t("sessions.statusDriverSwap")}</span>
    );
  }
  return (
    <span className="text-destructive text-xs font-medium italic">
      {row.finish_status ? finishStatusLabel(row.finish_status, t) : t("sessions.statusDnf")}
    </span>
  );
}

export function Sessions() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    filterOptions,
    selectedVersion,
    setSelectedVersion,
    versionExact,
    setVersionExact,
    gameVersions,
    showOhneSpeed,
  } = useAppStore();
  // Recharge la liste ET les compteurs quand l'index bouge : une session couru
  // pendant que l'app tourne etait indexee au retour du focus, mais la page
  // gardait l'affichage precedent jusqu'a un changement de filtre.
  const dataVersion = useAppStore((s) => s.dataVersion);

  // Benchmarks ohne_speed (chargés une fois, best-effort).
  const [benchmarks, setBenchmarks] = useState<PaceBenchmark[] | null>(null);
  const [ohneOffline, setOhneOffline] = useState(false);
  useEffect(() => {
    if (!showOhneSpeed) return;
    fetchBenchmarks()
      .then((bm) => { setBenchmarks(bm); setOhneOffline(false); })
      .catch(() => { setBenchmarks([]); setOhneOffline(true); });
  }, [showOhneSpeed]);

  // Filtres — pré-remplis depuis l'URL (lien profond depuis Profile / Records).
  // Lecture une seule fois au montage ; les changements internes ne sont pas
  // resynchronisés dans l'URL pour éviter une boucle navigate ↔ state.
  // Sans lien profond : on retrouve les filtres de la dernière visite ; avec un
  // lien profond, il impose tous ses filtres (les autres repartent à vide).
  const deepLink = ["track", "course", "class", "car", "session_type", "setting", "sort", "ids"].some(
    (k) => searchParams.has(k)
  );
  const [track, setTrack] = usePageState(
    "sessions.track", () => searchParams.get("track") ?? "", {
    fresh: deepLink,
    persist: true,
  });
  const [trackCourse, setTrackCourse] = usePageState(
    "sessions.trackCourse", () => searchParams.get("course") ?? "", {
    fresh: deepLink,
    persist: true,
  });
  const [carClass, setCarClass] = usePageState(
    "sessions.carClass", () => searchParams.get("class") ?? "", {
    fresh: deepLink,
    persist: true,
  });
  const [car, setCar] = usePageState(
    "sessions.car", () => searchParams.get("car") ?? "", {
    fresh: deepLink,
    persist: true,
  });
  const [sessionType, setSessionType] = usePageState(
    "sessions.sessionType", () => searchParams.get("session_type") ?? "", {
    fresh: deepLink,
    persist: true,
  });
  const [setting, setSetting] = usePageState(
    "sessions.setting", () => searchParams.get("setting") ?? "", {
    fresh: deepLink,
    persist: true,
  });

  // Tri + pagination
  // Lien profond `ids` : séances précises (ex. les courses du meilleur résultat,
  // depuis l'accueil). Jamais mémorisé : « Tout afficher » rend la liste complète.
  const [ids, setIds] = useState<number[]>(() =>
    (searchParams.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0),
  );

  // Lien profond : `sort` (clé de tri) et `dir` (asc/desc) imposent le tri, ex.
  // les résultats de l'accueil ouvrent les courses triées par position.
  const urlSort = searchParams.get("sort") as SortKey | null;
  const urlDir = searchParams.get("dir");
  const [sortBy, setSortBy] = usePageState<SortKey>(
    "sessions.sortBy",
    () => (urlSort && SORT_KEYS.includes(urlSort) ? urlSort : "Date"),
    { fresh: deepLink && !!urlSort, persist: true, allowed: SORT_KEYS },
  );
  const [sortDir, setSortDir] = usePageState<"asc" | "desc">(
    "sessions.sortDir",
    () => (urlDir === "asc" || urlDir === "desc" ? urlDir : "desc"),
    { fresh: deepLink && !!urlSort, persist: true, allowed: ["asc", "desc"] },
  );
  const [page, setPage] = usePageState("sessions.page", 1, { fresh: deepLink, selection: true });
  const [perPage, setPerPage] = useState(() => {
    const s = localStorage.getItem(PAGE_SIZE_KEY);
    return s ? Number(s) : 25;
  });

  const [data, setData] = useState<SessionsPage | null>(null);
  const [overview, setOverview] = useState<SessionsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  /** Dernière lecture de la liste échouée : message et « Réessayer ». */
  const [loadError, setLoadError] = useState(false);

  // Modale graphe de tours
  const [lapChartSessionId, setLapChartSessionId] = useState<number | null>(null);

  // Listes de filtres (cascade circuit→tracé, classe→voiture).
  const tracks = filterOptions?.tracks ?? [];
  const classes = filterOptions?.classes ?? [];
  const settings = filterOptions?.settings ?? [];
  const layouts = useMemo(() => {
    const all = (filterOptions?.layouts ?? [])
      .filter((l) => !track || l.track === track)
      .map((l) => l.layout);
    return Array.from(new Set(all));
  }, [filterOptions, track]);
  const cars = useMemo(
    () =>
      (filterOptions?.cars ?? [])
        .filter((c) => !carClass || c.car_class === carClass)
        .map((c) => c.car),
    [filterOptions, carClass]
  );
  // Filtres relus d'un lancement précédent : valeur disparue des données → « tous ».
  useDropStaleChoice(track, setTrack, filterOptions?.tracks, "");
  useDropStaleChoice(trackCourse, setTrackCourse, filterOptions ? layouts : null, "");
  useDropStaleChoice(carClass, setCarClass, filterOptions?.classes, "");
  useDropStaleChoice(car, setCar, filterOptions ? cars : null, "");
  useDropStaleChoice(sessionType, setSessionType, filterOptions?.session_types, "");
  useDropStaleChoice(setting, setSetting, filterOptions?.settings, "");

  useEffect(() => {
    queries.getSessionsOverview().then(setOverview).catch((e) => logError("sessions.overview", e));
  }, [dataVersion]);

  // Références de niveau, seulement utiles au tri par niveau (sinon pas de rechargement).
  const tierBench = sortBy === "Tier" ? benchmarks : null;
  // Numéro de la dernière demande : une réponse plus ancienne, arrivée après, est ignorée.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const filters = {
          track: track || undefined,
          track_course: trackCourse || undefined,
          car_class: carClass || undefined,
          car: car || undefined,
          session_type: sessionType || undefined,
          setting: setting || undefined,
          // Séances précises : le filtre de version ne doit pas en cacher une partie.
          version: ids.length ? undefined : selectedVersion || undefined,
          version_exact: !ids.length && selectedVersion ? versionExact : undefined,
          ids: ids.length ? ids : undefined,
      };
      let result: SessionsPage;
      if (sortBy === "Tier") {
        // Tri par niveau : toutes les séances filtrées (pages de 200, le maximum du
        // backend), classées ici par écart à la référence, puis découpées en pages.
        const all: SessionListRow[] = [];
        for (let p = 1; ; p++) {
          const chunk = await queries.getSessionsList(filters, "BestLap", "asc", p, 200);
          if (seq !== loadSeq.current) return;
          all.push(...chunk.rows);
          if (p >= chunk.total_pages) break;
        }
        const keyed = all.map((r) => ({ r, k: tierPercent(r, tierBench) }));
        keyed.sort((a, b) => {
          if (a.k == null || b.k == null) return a.k == null ? (b.k == null ? 0 : 1) : -1; // sans niveau : toujours en fin
          return sortDir === "asc" ? a.k - b.k : b.k - a.k;
        });
        const totalPages = Math.max(1, Math.ceil(keyed.length / perPage));
        const pg = Math.min(page, totalPages);
        result = {
          rows: keyed.slice((pg - 1) * perPage, pg * perPage).map((x) => x.r),
          total: keyed.length,
          page: pg,
          per_page: perPage,
          total_pages: totalPages,
        };
      } else {
        result = await queries.getSessionsList(filters, sortBy, sortDir, page, perPage);
      }
      if (seq !== loadSeq.current) return;
      setData(result);
      setLoadError(false);
    } catch (e) {
      // Échec backend (base verrouillée, filtre invalide…) : tracé dans le journal
      // (rapport de bug) et signalé sous la liste, qui garde son état précédent.
      logError("sessions.list", e);
      if (seq === loadSeq.current) setLoadError(true);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [
    track,
    trackCourse,
    carClass,
    car,
    sessionType,
    setting,
    selectedVersion,
    versionExact,
    ids,
    sortBy,
    sortDir,
    page,
    perPage,
    tierBench,
  ]);

  useEffect(() => {
    load();
    // `dataVersion` ne sert pas au corps de `load` : il est là pour relancer le
    // chargement quand l'index bouge, sans changer l'identité de la fonction.
  }, [load, dataVersion]);

  // Cascades sur changement seulement : au montage, elles effaceraient les
  // filtres et la page restaurés.
  useChangeEffect(() => setTrackCourse(""), [track]);
  useChangeEffect(() => setCar(""), [carClass]);
  useChangeEffect(() => {
    setPage(1);
  }, [track, trackCourse, carClass, car, sessionType, setting, selectedVersion, versionExact]);

  const handleSort = (key: SortKey) => {
    if (key === sortBy) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDir(key === "Date" ? "desc" : "asc");
    }
    setPage(1);
  };

  const handlePerPage = (s: number) => {
    localStorage.setItem(PAGE_SIZE_KEY, String(s));
    setPerPage(s);
    setPage(1);
  };

  const hasFilters =
    !!track ||
    !!trackCourse ||
    !!carClass ||
    !!car ||
    !!sessionType ||
    !!setting ||
    ids.length > 0;

  const clearFilters = () => {
    setTrack("");
    setTrackCourse("");
    setCarClass("");
    setCar("");
    setSessionType("");
    setSetting("");
    setIds([]);
  };

  /** Clic sur une cellule = filtre rapide (cellules cliquables V1). */
  const cellFilter =
    (setter: (v: string) => void, value: string) =>
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setter(value);
    };

  // Mémoïsé pour une référence stable (dépendance des useMemo ci-dessous).
  const rows = useMemo(() => data?.rows ?? [], [data]);

  // Striping par événement (event_id) — sessions d'un même événement groupées.
  const groupParity = useMemo(() => {
    const map = new Map<number, number>();
    let prev: number | null = null;
    let parity = 0;
    rows.forEach((r) => {
      if (r.event_id !== prev) {
        parity ^= 1;
        prev = r.event_id;
      }
      map.set(r.session_id, parity);
    });
    return map;
  }, [rows]);

  const sortProps = { sortBy, sortDir, onSort: handleSort };

  // Hero conforme à l'inventaire verrouillé (SUIVI.md §3.8) : compteurs globaux
  // issus de `get_sessions_overview` (toute la base filtrée côté joueur), et NON
  // de la page paginée courante — sinon les chiffres changeraient à chaque
  // changement de page. Les stats de résultats de course (podiums/top/DNF) vivent
  // sur le Dashboard et le Profil, pas ici.
  const heroTiles = overview
    ? [
        { icon: Trophy, value: overview.total, label: t("sessions.heroTotal") },
        { icon: Flag, value: overview.races, label: t("sessions.heroRaces") },
        { icon: Timer, value: overview.qualifs, label: t("sessions.heroQuals") },
        {
          icon: Layers,
          value: overview.practices,
          label: t("sessions.heroPractice"),
        },
        { icon: Car, value: overview.cars, label: t("sessions.heroCars") },
        { icon: Globe, value: overview.tracks, label: t("sessions.heroTracks") },
        { icon: Route, value: overview.layouts, label: t("sessions.heroLayouts") },
      ]
    : [];

  return (
    <div className="flex flex-col gap-6">
      {/* Hero — compteurs (même format que les 7 stats du Dashboard) */}
      {heroTiles.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 rounded-lg border border-border bg-card overflow-hidden">
          {heroTiles.map(({ icon: Icon, value, label }) => (
            <div key={label} className="min-w-0 px-4 py-3 border-border/70 [&:not(:last-child)]:border-r">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground leading-tight">
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
                <span className="truncate">{label}</span>
              </p>
              <p
                className="mt-1 font-garage text-[28px] leading-none font-semibold tabular-nums truncate"
                title={String(value)}
              >
                {value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Filtres (pilote : sans cadre autour, mêmes contrôles) */}
      <div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <FilterField
              icon={Flag}
              label={t("sessions.fCircuit")}
              value={track}
              onChange={setTrack}
              options={[
                { value: "", label: t("sessions.allTracks") },
                ...tracks.map((tr) => ({ value: tr, label: tr })),
              ]}
            />

            {layouts.length > 0 && (
              <FilterField
                icon={Route}
                label={t("sessions.fLayout")}
                value={trackCourse}
                onChange={setTrackCourse}
                options={[
                  { value: "", label: t("sessions.allLayouts") },
                  ...layouts.map((l) => ({ value: l, label: l })),
                ]}
              />
            )}

            <FilterField
              icon={Tag}
              label={t("sessions.fClass")}
              value={carClass}
              onChange={setCarClass}
              options={[
                { value: "", label: t("sessions.allClasses") },
                ...classes.map((c) => ({ value: c, label: classLabel(c) })),
              ]}
            />

            {cars.length > 0 && (
              <FilterField
                icon={Car}
                label={t("sessions.fCar")}
                value={car}
                onChange={setCar}
                className="max-w-[260px]"
                options={[
                  { value: "", label: t("sessions.allCars") },
                  ...cars.map((c) => ({ value: c, label: c })),
                ]}
              />
            )}

            <FilterField
              icon={Timer}
              label={t("sessions.fSession")}
              value={sessionType}
              onChange={setSessionType}
              options={[
                { value: "", label: t("sessions.allTypes") },
                ...(filterOptions?.session_types ?? []).map((st) => ({
                  value: st,
                  label: sessionTypeLabel(st, t),
                })),
              ]}
            />

            {settings.length > 1 && (
              <FilterField
                icon={Globe}
                label={t("sessions.fMode")}
                value={setting}
                onChange={setSetting}
                options={[
                  { value: "", label: t("sessions.allSettings") },
                  ...settings.map((s) => ({ value: s, label: settingLabel(s, t) })),
                ]}
              />
            )}

            {gameVersions.length > 0 && (
              <FilterField
                icon={Package}
                label={t("sessions.fVersion")}
                value={selectedVersion ?? ""}
                onChange={(v) => setSelectedVersion(v || null)}
                options={[
                  { value: "", label: t("header.allVersions") },
                  ...gameVersions.map((v) => ({
                    value: v,
                    label: `${versionExact ? "=" : "≥"} ${v}`,
                  })),
                ]}
              />
            )}

            {gameVersions.length > 0 && selectedVersion && (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  className="accent-primary h-3.5 w-3.5"
                  checked={versionExact}
                  onChange={(e) => setVersionExact(e.target.checked)}
                />
                {t("sessions.versionExact")}
              </label>
            )}

            {ids.length > 0 && (
              <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-primary bg-primary/15 pl-2.5 pr-1 text-xs font-semibold text-primary contrast:border-selection-border contrast:bg-selection contrast:text-foreground">
                {t("sessions.idsSelection", { count: ids.length })}
                <button
                  type="button"
                  onClick={() => setIds([])}
                  className="rounded p-0.5 hover:bg-primary/20"
                  aria-label={t("sessions.idsShowAll")}
                  title={t("sessions.idsShowAll")}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            )}

            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 text-xs text-primary hover:text-primary contrast:text-selection-border"
                onClick={clearFilters}
              >
                <X className="h-3.5 w-3.5" /> {t("sessions.clearFilters")}
              </Button>
            )}

            {loading && (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground ml-auto" />
            )}
          </div>
        </div>
      </div>

      {/* Table (pilote : titre en police « garage » au-dessus, au lieu du bandeau plein) */}
      <div className="-mb-3 flex items-baseline justify-between gap-4 flex-wrap">
        <h2 className="font-garage text-2xl font-semibold uppercase tracking-wide text-foreground">
          {t("sessions.title")}
        </h2>
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          {t("sessions.filteredCount", { count: data?.total ?? 0 })}
          <Button variant="ghost" size="sm" className="h-7 gap-1.5" onClick={() => navigate("/replays")}>
            <Clapperboard className="h-3.5 w-3.5" /> {t("gameReplay.title")}
          </Button>
        </span>
      </div>
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            {/* Tableau très dense (~16 colonnes) : on resserre le padding
                horizontal de toutes ses cellules pour éviter le scroll latéral.
                Le sélecteur `[&_th]/[&_td]` l'emporte (spécificité classe+élément)
                sur les `px-2` posés sur chaque cellule. */}
            <Table className="[&_th]:px-1 [&_td]:px-1">
              <TableHeader>
                <TableRow>
                  <TableHead className="h-auto py-1 text-micro w-20 text-center px-2">
                    {t("sessions.colDetails")}
                  </TableHead>
                  <SortHead
                    col="Track"
                    label={t("sessions.circuit")}
                    {...sortProps}
                    className="px-2 border-l border-border/55"
                  />
                  <SortHead
                    col="TrackCourse"
                    label={t("records.colLayout")}
                    {...sortProps}
                    className="px-2"
                  />
                  <SortHead
                    col="Setting"
                    label={t("sessions.type")}
                    {...sortProps}
                    className="px-2"
                  />
                  <SortHead
                    col="SessionType"
                    label={t("sessions.details")}
                    {...sortProps}
                    className="px-2"
                  />
                  <SortHead
                    col="Class"
                    label={t("sessions.class")}
                    {...sortProps}
                    className="px-2"
                  />
                  <SortHead
                    col="Car"
                    label={t("sessions.colCar")}
                    {...sortProps}
                    className="px-2"
                  />
                  <SortHead
                    col="Livery"
                    label={t("sessions.colLivery")}
                    {...sortProps}
                    className="px-2"
                  />
                  <SortHead
                    col="BestLap"
                    label={t("sessions.colBestLap")}
                    {...sortProps}
                    className="px-2 border-l border-border/55 bg-sky-500/10"
                  />
                  {showOhneSpeed && (
                    <SortHead
                      col="Tier"
                      label={
                        <span className="inline-flex items-center gap-1">
                          {t("sessions.colTier")}
                          {ohneOffline && (
                            <span title={t("config.ohneSpeedOffline")}>
                              <WifiOff className="h-3 w-3 text-amber-400" />
                            </span>
                          )}
                        </span>
                      }
                      {...sortProps}
                      className="px-2 bg-sky-500/10"
                    />
                  )}
                  <SortHead
                    col="GridPos"
                    label={t("sessions.colStart")}
                    {...sortProps}
                    className="text-center px-2 bg-sky-500/10"
                  />
                  <SortHead
                    col="Position"
                    label={t("sessions.colFinish")}
                    {...sortProps}
                    className="text-center px-2 bg-sky-500/10"
                  />
                  <SortHead
                    col="Progression"
                    label={t("sessions.colProg")}
                    {...sortProps}
                    className="text-center px-2 bg-sky-500/10"
                  />
                  <SortHead
                    col="Pitstops"
                    label={t("sessions.colPits")}
                    {...sortProps}
                    className="text-center px-2 border-l border-border/55"
                  />
                  <SortHead
                    col="Date"
                    label={t("sessions.date")}
                    {...sortProps}
                    className="px-2"
                  />
                  <SortHead
                    col="GameVersion"
                    label={t("sessions.colVersion")}
                    {...sortProps}
                    className="px-2"
                  />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => {
                  const online = s.setting === "Multiplayer";
                  const stripe = groupParity.get(s.session_id) === 1;
                  return (
                    <TableRow
                      key={s.session_id}
                      onClick={() => navigate(`/sessions/${s.session_id}`)}
                      className={cn(
                        "cursor-pointer group text-xs",
                        stripe && "bg-muted/30"
                      )}
                    >
                      {/* Détails + Records */}
                      <TableCell className="px-2 py-1.5">
                        <div className="flex items-center gap-1 justify-center">
                          <div className="flex h-5 w-5 items-center justify-center rounded-md bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                            <Eye className="h-3 w-3" />
                          </div>
                          <Tip content={t("sessions.colRecords")}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                const qs = new URLSearchParams({
                                  track: s.track,
                                  course: s.track_course,
                                  class: s.car_class,
                                  car: s.car,
                                });
                                navigate(`/records?${qs}`);
                              }}
                              className="flex h-5 w-5 items-center justify-center rounded-md bg-success/10 text-success hover:bg-success hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label={t("sessions.colRecords")}
                            >
                              <BarChart3 className="h-3 w-3" />
                            </button>
                          </Tip>
                        </div>
                      </TableCell>

                      {/* Circuit (cliquable-filtre) */}
                      <TableCell
                        className="font-medium px-2 py-1.5 hover:text-primary border-l border-border/55"
                        onClick={cellFilter(setTrack, s.track)}
                      >
                        <div className="flex items-center gap-1.5">
                          <TrackFlag
                            track={s.track}
                            className="h-3 w-auto rounded-[2px] shrink-0"
                          />
                          <span className="whitespace-nowrap">{s.track}</span>
                        </div>
                      </TableCell>

                      {/* Tracé (cliquable-filtre) */}
                      <TableCell
                        className="px-2 py-1.5 text-muted-foreground whitespace-nowrap hover:text-primary"
                        onClick={
                          s.track_course
                            ? cellFilter(setTrackCourse, s.track_course)
                            : undefined
                        }
                      >
                        {s.track_course && s.track_course !== s.track ? (
                          s.track_course
                        ) : (
                          <span className="text-muted-foreground/40">—</span>
                        )}
                      </TableCell>

                      {/* Type online/offline (cliquable-filtre) */}
                      <TableCell
                        className="px-2 py-1.5 whitespace-nowrap"
                        onClick={cellFilter(setSetting, s.setting)}
                      >
                        <span className="text-xs">
                          {online
                            ? t("sessions.online")
                            : t("sessions.offline")}
                        </span>
                      </TableCell>

                      {/* Session (cliquable-filtre) */}
                      <TableCell
                        className="px-2 py-1.5"
                        onClick={cellFilter(setSessionType, s.session_type)}
                      >
                        <SessionBadge type={s.session_type} />
                      </TableCell>

                      {/* Classe (cliquable-filtre) */}
                      <TableCell
                        className="px-2 py-1.5"
                        onClick={cellFilter(setCarClass, s.car_class)}
                      >
                        <ClassBadge carClass={s.car_class} size="sm" />
                      </TableCell>

                      {/* Voiture (cliquable-filtre) */}
                      <TableCell
                        className="px-2 py-1.5 hover:text-primary"
                        onClick={cellFilter(setCar, s.car)}
                      >
                        <div className="flex items-center gap-1.5">
                          <CarLogo
                            carName={s.car}
                            className="h-5 w-5 object-contain opacity-80 shrink-0"
                          />
                          <span className="font-medium whitespace-nowrap">
                            {s.car}
                          </span>
                        </div>
                      </TableCell>

                      {/* Livrée */}
                      <TableCell className="px-2 py-1.5 text-muted-foreground whitespace-nowrap max-w-[160px]">
                        <span className="truncate block">
                          {s.livery && s.livery !== s.car ? (
                            s.livery
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </span>
                      </TableCell>

                      {/* Meilleur tour — clic → graphe de tours */}
                      <TableCell className="text-right font-mono px-2 py-1.5 whitespace-nowrap border-l border-border/55 bg-sky-500/[0.06]">
                        {s.best_lap ? (
                          <Tip content="Voir le graphe de tours">
                            <button
                              className="text-success font-semibold underline decoration-dotted underline-offset-2 cursor-pointer rounded-sm hover:text-success/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLapChartSessionId(s.session_id);
                              }}
                            >
                              {formatTime(s.best_lap)}
                            </button>
                          </Tip>
                        ) : (
                          <span className="text-muted-foreground">N/A</span>
                        )}
                      </TableCell>

                      {/* Tier ohne_speed */}
                      {showOhneSpeed && (
                        <TableCell className="px-2 py-1.5 bg-sky-500/[0.06]">
                          <TierBadge
                            benchmarks={benchmarks}
                            track={s.track}
                            layout={s.track_course}
                            carClass={s.car_class}
                            lapSeconds={s.best_lap}
                          />
                        </TableCell>
                      )}

                      {/* Départ (dans la classe, comme l'arrivée et la progression) */}
                      <TableCell className="text-center font-mono px-2 py-1.5 bg-sky-500/[0.06]">
                        {s.session_type === "Race" && s.class_grid_pos > 0 ? (
                          `P${s.class_grid_pos}`
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>

                      {/* Arrivée */}
                      <TableCell className="text-center px-2 py-1.5 bg-sky-500/[0.06]">
                        <FinishCell row={s} />
                      </TableCell>

                      {/* Progression */}
                      <TableCell className="text-center px-2 py-1.5 bg-sky-500/[0.06]">
                        <ProgCell row={s} />
                      </TableCell>

                      {/* Arrêts */}
                      <TableCell className="text-center font-mono px-2 py-1.5 border-l border-border/55">
                        {s.pitstops > 0 ? (
                          s.pitstops
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>

                      {/* Date */}
                      <TableCell className="font-mono px-2 py-1.5 whitespace-nowrap text-muted-foreground">
                        {formatDateTime(s.timestamp)}
                      </TableCell>

                      {/* Version */}
                      <TableCell className="px-2 py-1.5 text-center">
                        <span className="font-mono text-nano text-muted-foreground">
                          {s.game_version}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}

                {loadError && !loading && (
                  <TableRow>
                    <TableCell colSpan={showOhneSpeed ? 16 : 15} className="py-6 text-center">
                      <LoadError onRetry={() => void load()} />
                    </TableCell>
                  </TableRow>
                )}
                {rows.length === 0 && !loading && !loadError && (
                  <TableRow>
                    <TableCell
                      colSpan={showOhneSpeed ? 16 : 15}
                      className="py-12 text-center text-sm text-muted-foreground"
                    >
                      {t("sessions.noResults")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="border-t border-border px-4 py-3">
            <Pagination
              page={data?.page ?? 1}
              pageCount={data?.total_pages ?? 1}
              onPageChange={setPage}
              pageSize={perPage}
              onPageSizeChange={handlePerPage}
              total={data?.total ?? 0}
              pageSizeOptions={[15, 25, 50, 100, 200]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Modale graphe de tours */}
      {lapChartSessionId != null && (
        <LapChartModal
          sessionId={lapChartSessionId}
          onClose={() => setLapChartSessionId(null)}
        />
      )}
    </div>
  );
}
