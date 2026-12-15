import { lazy, Suspense, useEffect, useMemo, useState, useCallback } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { ClassBadge } from "@/components/ClassBadge";
import { CarLogo } from "@/components/CarLogo";
import { SessionBadge } from "@/components/SessionBadge";
import { sessionTypeLabel as sharedSessionTypeLabel } from "@/lib/sessionLabels";
import { classLabel, getCircuitFlagUrlSync, classChartColor } from "@/lib/staticData";
import { usePageState, useDropStaleChoice } from "@/lib/usePageState";
import {
  cn,
  classOrder,
  formatTime,
  formatSectorSeconds,
  formatDateTime,
  compareVersions,
  formatSigned,
} from "@/lib/utils";
import {
  Route,
  TrendingUp,
  TrendingDown,
  Minus,
  Trophy,
  Car,
  Award,
  Loader2,
  Eye,
  BarChart3,
  ChevronDown,
  X,
  Flag,
  Tag,
  Timer,
  Globe,
  Package,
} from "lucide-react";
import { FilterField } from "@/components/FilterField";

// Recharts (~400 Ko) hors du démarrage (audit 5.2) : le Dashboard est la première page
// affichée et fait partie du chunk initial. Le graphe et la fenêtre des tours arrivent
// dans leur propre morceau, après le premier rendu.
const RecordsByClassChart = lazy(() => import("@/components/RecordsByClassChart"));
const LapChartModal = lazy(() =>
  import("@/components/LapChartModal").then((m) => ({ default: m.LapChartModal })),
);
import { Tip } from "@/components/ui/tooltip";
import { useAppStore } from "@/stores/app";
import { isTauri, queries, type BestLapRow, type CareerRace } from "@/lib/api";
import { finishStatusLabel, settingLabel } from "@/lib/finishStatus";

/** Étiquette du type de session — délègue au composant partagé. */
const sessionTypeLabel = sharedSessionTypeLabel;


/** Tuile du bandeau : une valeur, ou deux (en ligne, puis week-end). */
/** `to` : page ouverte au clic (course concernée ou liste des courses). */
type StatValue = { value: string; tone?: string; to?: string; tip?: string };
type StatCell = {
  label: string;
  icon: typeof Trophy;
  value?: string;
  tone?: string;
  split?: [StatValue, StatValue];
};

export function Dashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    bestLaps,
    dashboardStats,
    filterOptions,
    loading,
    selectedVersion,
    setSelectedVersion,
    versionExact,
    setVersionExact,
    gameVersions,
    showOutdated,
    setShowOutdated,
  } = useAppStore();

  // Courses du joueur : retrouver la course du meilleur résultat et de la meilleure
  // progression, pour que ces chiffres ouvrent la course concernée.
  const [careerRaces, setCareerRaces] = useState<CareerRace[]>([]);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    queries.getCareerRaces().then((r) => alive && setCareerRaces(r)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [dashboardStats]);

  // Filtres (barre de recherche `index.php` V1) — appliqués côté client.
  const [track, setTrack] = usePageState("dashboard.track", "", { persist: true });
  const [trackCourse, setTrackCourse] = usePageState("dashboard.trackCourse", "", { persist: true });
  const [carClass, setCarClass] = usePageState("dashboard.carClass", "", { persist: true });
  const [car, setCar] = usePageState("dashboard.car", "", { persist: true });
  const [sessionType, setSessionType] = usePageState("dashboard.sessionType", "", { persist: true });
  const [setting, setSetting] = usePageState("dashboard.setting", "", { persist: true });
  const [collapsed, setCollapsed] = usePageState<Set<string>>("dashboard.collapsed", () => new Set());

  // Modale graphe de tours
  const [lapChartSessionId, setLapChartSessionId] = useState<number | null>(null);
  const openLapChart = useCallback((id: number) => setLapChartSessionId(id), []);
  const closeLapChart = useCallback(() => setLapChartSessionId(null), []);

  // Cellules cliquables-filtres (comportement V1, aligné sur la page Sessions) :
  // cliquer une cellule Type/Session/Classe/Voiture applique ce filtre au tableau.
  const onCellFilter = useCallback(
    (field: "class" | "car" | "session" | "setting", value: string) => {
      if (!value) return;
      if (field === "class") {
        setCarClass(value);
        setCar("");
      } else if (field === "car") setCar(value);
      else if (field === "session") setSessionType(value);
      else if (field === "setting") setSetting(value);
    },
    [setCarClass, setCar, setSessionType, setSetting]
  );

  const tracks = filterOptions?.tracks ?? [];
  const settings = filterOptions?.settings ?? [];
  const layouts = useMemo(() => {
    const all = (filterOptions?.layouts ?? [])
      .filter((l) => !track || l.track === track)
      .map((l) => l.layout);
    // Dédup quand aucune piste n'est choisie (un même nom de tracé peut
    // exister sur plusieurs circuits).
    return Array.from(new Set(all));
  }, [filterOptions, track]);

  // Sur le Dashboard les listes Voiture/Classe sont dérivées des records eux-mêmes :
  // on n'affiche que les voitures/classes pour lesquelles le joueur a effectivement
  // un meilleur tour enregistré (Sessions reste plus large via `is_player = 1`).
  const classes = useMemo(() => {
    const set = new Set<string>();
    for (const l of bestLaps) if (l.car_class) set.add(l.car_class);
    return Array.from(set).sort((a, b) => classOrder(a) - classOrder(b));
  }, [bestLaps]);
  const cars = useMemo(() => {
    const set = new Set<string>();
    for (const l of bestLaps) {
      if (!l.car) continue;
      if (carClass && l.car_class !== carClass) continue;
      set.add(l.car);
    }
    return Array.from(set).sort();
  }, [bestLaps, carClass]);
  // Filtres relus d'un lancement précédent : valeur disparue des données → « tous ».
  useDropStaleChoice(track, setTrack, filterOptions?.tracks, "");
  useDropStaleChoice(trackCourse, setTrackCourse, filterOptions ? layouts : null, "");
  useDropStaleChoice(carClass, setCarClass, classes, "");
  useDropStaleChoice(car, setCar, cars, "");
  useDropStaleChoice(sessionType, setSessionType, filterOptions?.session_types, "");
  useDropStaleChoice(setting, setSetting, filterOptions?.settings, "");

  // Filtrage des meilleurs tours (règle `index.php` array_filter).
  // Records filtrés ; `byClass` : tous les filtres sauf la classe (le graphique par
  // classe garde toutes ses lignes quand on y choisit une classe).
  const [visibleBestLaps, lapsAnyClass] = useMemo(() => {
    const anyClass = bestLaps.filter((l) => {
      if (track && l.track !== track) return false;
      if (trackCourse && l.track_course !== trackCourse) return false;
      if (car && l.car !== car) return false;
      if (sessionType && l.session_type !== sessionType) return false;
      if (setting && l.setting !== setting) return false;
      if (selectedVersion) {
        if (versionExact) {
          // « Cette version uniquement » : égalité stricte (ignore le toggle obsolètes).
          if (compareVersions(l.game_version, selectedVersion) !== 0) return false;
        } else if (!showOutdated) {
          if (compareVersions(l.game_version, selectedVersion) < 0) return false;
        }
      }
      return true;
    });
    return [carClass ? anyClass.filter((l) => l.car_class === carClass) : anyClass, anyClass] as const;
  }, [
    bestLaps,
    track,
    trackCourse,
    carClass,
    car,
    sessionType,
    setting,
    selectedVersion,
    versionExact,
    showOutdated,
  ]);

  const outdatedCount = useMemo(() => {
    if (!selectedVersion) return 0;
    return bestLaps.filter(
      (l) => compareVersions(l.game_version, selectedVersion) < 0
    ).length;
  }, [bestLaps, selectedVersion]);

  // Groupage par circuit + tracé (en-têtes de groupe pliables).
  const groups = useMemo(() => {
    const map = new Map<string, BestLapRow[]>();
    for (const l of visibleBestLaps) {
      const key = `${l.track}|||${l.track_course}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(l);
    }
    return [...map.entries()].map(([key, rows]) => {
      const [trk, course] = key.split("|||");
      return { key, track: trk, course, rows };
    });
  }, [visibleBestLaps]);

  const allCollapsed =
    groups.length > 0 && groups.every((g) => collapsed.has(g.key));

  const toggleAll = () => {
    setCollapsed(
      allCollapsed ? new Set() : new Set(groups.map((g) => g.key))
    );
  };
  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Stats performance (7 cards) — valeurs et formats EXACTEMENT comme la V1 (`index.php` hero).
  const stats = useMemo(() => {
    const ds = dashboardStats;
    if (!ds) return [];

    const laps = visibleBestLaps;
    const combos = new Set(laps.map((l) => `${l.track}|${l.car}`)).size;

    // Résultats de course : en ligne et week-end (hors ligne) côte à côte, jamais additionnés.
    // Course (la plus récente à égalité) qui porte une valeur : même règle que le
    // calcul des stats (course terminée normalement, position de classe connue).
    const finished = careerRaces.filter((r) => r.finish_status === "Finished Normally" && r.class_position >= 1);
    // Une seule course : sa séance ; plusieurs : la liste des Sessions réduite à elles.
    const raceOf = (online: boolean, pick: (r: CareerRace) => number | null, v: number | null) => {
      if (v == null) return undefined;
      const hits = finished.filter((r) => r.online === online && pick(r) === v);
      if (hits.length === 0) return undefined;
      if (hits.length === 1) return `/sessions/${hits[0].session_id}`;
      return `/sessions?ids=${hits.map((r) => r.session_id).join(",")}`;
    };
    const prog = (r: CareerRace) => (r.class_grid_pos > 0 ? r.class_grid_pos - r.class_position : null);
    // Liste des courses du mode, meilleures positions d'abord.
    const racesOf = (online: boolean) =>
      `/sessions?session_type=Race&setting=${online ? "Multiplayer" : encodeURIComponent("Race Weekend")}&sort=Position&dir=asc`;
    const listTip = t("dashboard.openRaces");
    const progression = (v: number | null, online: boolean) => ({
      value: v != null ? formatSigned(v) : "N/A",
      tone: v != null && v > 0 ? "text-success" : undefined,
      to: raceOf(online, prog, v),
      tip: t("dashboard.openRaceOrList"),
    });
    const finish = (v: number | null, online: boolean) => ({
      value: v != null ? `P${v}` : "N/A",
      to: raceOf(online, (r) => r.class_position, v),
      tip: t("dashboard.openRaceOrList"),
    });
    const count = (v: number, online: boolean, tone?: string) => ({
      value: String(v),
      tone,
      to: v > 0 ? racesOf(online) : undefined,
      tip: listTip,
    });
    const wins = (v: number, online: boolean) =>
      count(v, online, v > 0 ? "text-yellow-600 dark:text-yellow-400" : undefined);

    const stats: StatCell[] = [
      {
        label: t("dashboard.totalRecords"),
        value: String(laps.length),
        icon: Trophy,
      },
      {
        label: t("dashboard.combosExplored"),
        value: String(combos),
        icon: Route,
      },
      {
        label: t("dashboard.bestImprovement"),
        icon: TrendingUp,
        split: [progression(ds.online_best_progression, true), progression(ds.offline_best_progression, false)],
      },
      {
        label: t("dashboard.bestResult"),
        icon: Flag,
        split: [finish(ds.best_finish, true), finish(ds.offline_best_finish, false)],
      },
      {
        label: t("dashboard.podiums"),
        icon: Award,
        split: [count(ds.online_podiums, true), count(ds.offline_podiums, false)],
      },
      {
        label: t("dashboard.wins"),
        icon: Trophy,
        split: [wins(ds.online_wins, true), wins(ds.offline_wins, false)],
      },
      {
        label: t("dashboard.top10"),
        icon: Flag,
        split: [count(ds.online_top10, true), count(ds.offline_top10, false)],
      },
    ];
    return stats;
  }, [dashboardStats, visibleBestLaps, careerRaces, t]);

  const lapsByClass = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const bl of lapsAnyClass) {
      counts[bl.car_class] = (counts[bl.car_class] ?? 0) + 1;
    }
    return Object.entries(counts)
      .map(([cls, count]) => ({
        class: cls,
        records: count,
        fill: classChartColor(cls),
      }))
      .sort((a, b) => b.records - a.records);
  }, [lapsAnyClass]);

  const hasFilters =
    !!track || !!trackCourse || !!carClass || !!car || !!sessionType || !!setting;
  const clearFilters = () => {
    setTrack("");
    setTrackCourse("");
    setCarClass("");
    setCar("");
    setSessionType("");
    setSetting("");
  };

  if (loading && !dashboardStats) {
    return (
      <PageSkeleton stats={7} rows={10} />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {outdatedCount > 0 && (
        <div className="flex justify-end">
          <Button
            variant={showOutdated ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowOutdated(!showOutdated)}
          >
            {t("config.includeOutdated")}
          </Button>
        </div>
      )}

      {/* Hero — 7 stats. Records et combos : une valeur ; résultats de course :
          en ligne (ambre) et week-end (bleu, hors ligne) séparés, comme au Profil. */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 rounded-lg border border-border bg-card overflow-hidden">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className="min-w-0 px-4 py-3 border-border/70 [&:not(:last-child)]:border-r"
            >
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground leading-tight">
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
                <span className="truncate">{s.label}</span>
              </p>
              {s.split ? (
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {s.split.map((v, i) => {
                    const tag = i === 0 ? t("dashboard.splitOnline") : t("dashboard.splitWeekend");
                    const body = (
                      <>
                        <p
                          className={cn(
                            "text-[10px] leading-tight truncate",
                            i === 0
                              ? "text-amber-600 dark:text-amber-500"
                              : "text-sky-600 dark:text-sky-400",
                          )}
                        >
                          {tag}
                        </p>
                        <p
                          className={cn(
                            "mt-0.5 font-garage text-[22px] leading-none font-semibold tabular-nums truncate",
                            v.tone,
                          )}
                        >
                          {v.value}
                        </p>
                      </>
                    );
                    return v.to ? (
                      <Link
                        key={i}
                        to={v.to}
                        className="-mx-1 min-w-0 rounded-md px-1 transition-colors hover:bg-accent/60"
                        title={`${tag} : ${v.value}${v.tip ? ` · ${v.tip}` : ""}`}
                      >
                        {body}
                      </Link>
                    ) : (
                      <div key={i} className="min-w-0" title={`${tag} : ${v.value}`}>
                        {body}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p
                  className={cn(
                    "mt-1 font-garage text-[28px] leading-none font-semibold tabular-nums truncate",
                    s.tone,
                  )}
                  title={s.value}
                >
                  {s.value}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Barre de filtres (pilote : sans cadre autour, mêmes contrôles) */}
      <div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <FilterField
              icon={Flag}
              label={t("sessions.fCircuit")}
              value={track}
              onChange={(v) => {
                setTrack(v);
                setTrackCourse("");
              }}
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
              onChange={(v) => {
                setCarClass(v);
                setCar("");
              }}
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
          </div>
        </div>
      </div>

      {/* Tableau des meilleurs temps — groupé par circuit (index.php V1).
          Pilote : titre en police « garage » au lieu du bandeau plein. */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h2 className="font-garage text-2xl font-semibold uppercase tracking-wide text-foreground">
          {t("dashboard.bestTimesByTrack")}
        </h2>
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {t("dashboard.legendRecord")}
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-yellow-600" />
              {t("dashboard.legendBestSector")}
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-purple-600" />
              {t("dashboard.optimal")}
            </span>
          </div>
          {groups.length > 0 && (
            <button
              onClick={toggleAll}
              className="inline-flex items-center gap-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent/60 px-2.5 py-1 text-xs font-medium transition-colors"
            >
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  allCollapsed && "-rotate-90"
                )}
              />
              {allCollapsed
                ? t("dashboard.expandAll")
                : t("dashboard.collapseAll")}
            </button>
          )}
        </div>
      </div>

      {groups.length === 0 && (
        <p className="text-center text-muted-foreground py-10 text-sm">
          {t("dashboard.noData")}
        </p>
      )}

      <div className="flex flex-col gap-3 -mt-1">
        {groups.map((g) => {
          const isCollapsed = collapsed.has(g.key);
          const flag = getCircuitFlagUrlSync(g.track);
          const title =
            g.course && g.course !== g.track
              ? `${g.track} — ${g.course}`
              : g.track;
          return (
            <DashboardGroup
              key={g.key}
              title={title}
              flag={flag}
              collapsed={isCollapsed}
              onToggle={() => toggleGroup(g.key)}
              rows={g.rows}
              navigate={navigate}
              t={t}
              openLapChart={openLapChart}
              onCellFilter={onCellFilter}
            />
          );
        })}
      </div>

      {/* Graphique « Records par classe » (V2, conservé sur accord utilisateur) */}
      {lapsByClass.length > 0 && (
        <Card className="overflow-hidden">
          <h2 className="px-4 pt-3 font-garage text-xl font-semibold uppercase tracking-wide text-foreground">
            {t("dashboard.recordsByClass")}
          </h2>
          <CardContent className="pt-3">
            <Suspense fallback={null}>
              <RecordsByClassChart data={lapsByClass} selected={carClass} onSelect={setCarClass} />
            </Suspense>
          </CardContent>
        </Card>
      )}

      {/* Modale graphe de tours */}
      {lapChartSessionId != null && (
        <Suspense fallback={null}>
          <LapChartModal sessionId={lapChartSessionId} onClose={closeLapChart} />
        </Suspense>
      )}
    </div>
  );
}

// ── Groupe circuit + ses lignes ──────────────────────────────────────────────

function DashboardGroup({
  title,
  flag,
  collapsed,
  onToggle,
  rows,
  navigate,
  t,
  openLapChart,
  onCellFilter,
}: {
  title: string;
  flag: string | null;
  collapsed: boolean;
  onToggle: () => void;
  rows: BestLapRow[];
  navigate: (to: string) => void;
  t: (k: string) => string;
  openLapChart: (id: number) => void;
  onCellFilter: (
    field: "class" | "car" | "session" | "setting",
    value: string
  ) => void;
}) {
  // Meilleur tour du circuit, toutes lignes du groupe confondues (affiché dans l'en-tête).
  const circuitBest = rows.reduce<number | null>(
    (best, r) => (r.best_lap != null && r.best_lap > 0 && (best == null || r.best_lap < best) ? r.best_lap : best),
    null,
  );
  return (
    <Card className="overflow-hidden">
      {/* Pilote design : en-tête de circuit sobre, police « garage », record du circuit à droite. */}
      <div
        className={cn("cursor-pointer group bg-muted/70 hover:bg-muted px-3 py-2 transition-colors flex items-center gap-2.5", !collapsed && "border-b border-border")}
        onClick={onToggle}
      >
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform",
            collapsed && "-rotate-90"
          )}
        />
        {flag && (
          <img
            src={flag}
            alt=""
            className="h-[18px] w-auto rounded-[2px] shadow-sm ring-1 ring-black/20"
          />
        )}
        <span className="font-garage text-lg leading-none font-semibold uppercase tracking-wide text-foreground">
          {title}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {rows.length}
        </span>
        {circuitBest != null && (
          <span className="ml-auto inline-flex items-baseline gap-2 rounded-md border border-success/40 bg-success/10 px-2.5 py-1 text-xs text-muted-foreground">
            {t("dashboard.legendRecord")}
            <span className="font-mono text-sm font-semibold text-success">{formatTime(circuitBest)}</span>
          </span>
        )}
      </div>
      {!collapsed && (
        <Table className="w-full text-xs table-fixed min-w-[1100px]">
          <colgroup>
              <col className="w-[3.5%]" />
              <col className="w-[3.5%]" />
              <col className="w-[6%]" />
              <col className="w-[5%]" />
              <col className="w-[4.5%]" />
              <col className="w-[2.5%]" />
              <col className="w-[13%]" />
              <col className="w-[10%]" />
              <col className="w-[7%]" />
              <col className="w-[4.5%]" />
              <col className="w-[4.5%]" />
              <col className="w-[4.5%]" />
              <col className="w-[7%]" />
              <col className="w-[5%]" />
              <col className="w-[4%]" />
              <col className="w-[5%]" />
              <col className="w-[6.5%]" />
              <col className="w-[9%]" />
          </colgroup>
          <TableHeader>
              <TableRow className="border-primary/40">
                <TableHead className="font-medium text-center">
                  {t("dashboard.details")}
                </TableHead>
                <TableHead className="font-medium text-center">
                  {t("sessions.colRecords")}
                </TableHead>
                <TableHead className="font-medium border-l border-border/55">
                  {t("sessions.type")}
                </TableHead>
                <TableHead className="font-medium">
                  {t("dashboard.session")}
                </TableHead>
                <TableHead className="font-medium">
                  {t("dashboard.class")}
                </TableHead>
                <TableHead className="font-medium" colSpan={2}>
                  {t("dashboard.car")}
                </TableHead>
                <TableHead className="font-medium">
                  {t("sessions.colLivery")}
                </TableHead>
                <TableHead className="font-medium text-right border-l border-border/55 bg-sky-500/10">
                  {t("dashboard.bestLap")}
                </TableHead>
                <TableHead className="font-medium text-right bg-sky-500/10">S1</TableHead>
                <TableHead className="font-medium text-right bg-sky-500/10">S2</TableHead>
                <TableHead className="font-medium text-right bg-sky-500/10">S3</TableHead>
                <TableHead className="font-medium text-right bg-sky-500/10">
                  {t("dashboard.optimal")}
                </TableHead>
                <TableHead className="font-medium text-right">
                  {t("dashboard.maxSpeed")} (km/h)
                </TableHead>
                <TableHead className="font-medium text-center border-l border-border/55">
                  {t("sessions.colFinish")}
                </TableHead>
                <TableHead className="font-medium text-center">
                  {t("sessions.colProg")}
                </TableHead>
                <TableHead className="font-medium border-l border-border/55">
                  {t("sessions.date")}
                </TableHead>
                <TableHead className="font-medium">
                  {t("dashboard.ver")}
                </TableHead>
              </TableRow>
          </TableHeader>
          <TableBody>
              {rows.map((l, i) => (
                <DashboardRow key={i} l={l} idx={i} navigate={navigate} t={t} openLapChart={openLapChart} onCellFilter={onCellFilter} />
              ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

/**
 * Bouton d'action en icône (colonnes Détails / Records) : zone cliquable
 * confortable (24 px) + état focus clavier visible. Couleur posée à part.
 */
const ACTION_BTN =
  "inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Fond teinté discret du bloc « Performance ». */
const PERF_CELL = "bg-sky-500/[0.06]";
/** Séparateur vertical entre blocs de colonnes. */
const GROUP_SEP = "border-l border-border/55";

function sectorCell(value: number | null, abs: number | null) {
  const isBest =
    value != null && abs != null && Math.abs(value - abs) < 0.001;
  return (
    <TableCell
      className={cn(
        "px-2 py-1 text-right font-mono",
        PERF_CELL,
        isBest && "text-yellow-500 font-semibold"
      )}
    >
      {value != null ? formatSectorSeconds(value) : "—"}
    </TableCell>
  );
}

function DashboardRow({
  l,
  idx,
  navigate,
  t,
  openLapChart,
  onCellFilter,
}: {
  l: BestLapRow;
  idx: number;
  navigate: (to: string) => void;
  t: (k: string) => string;
  openLapChart: (id: number) => void;
  onCellFilter: (
    field: "class" | "car" | "session" | "setting",
    value: string
  ) => void;
}) {
  const isRace = l.session_type === "Race";
  return (
    <TableRow
      className={cn(
        "border-b border-border/50 hover:bg-muted/40",
        idx % 2 === 1 && "bg-muted/25"
      )}
    >
      {/* Détails */}
      <TableCell className="px-2 py-1 text-center">
        <Tip content={t("dashboard.details")}>
          <button
            onClick={() => navigate(`/sessions/${l.session_id}`)}
            className={cn(ACTION_BTN, "text-primary hover:bg-primary/10")}
            aria-label={t("dashboard.details")}
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
        </Tip>
      </TableCell>
      {/* Records */}
      <TableCell className="px-2 py-1 text-center">
        <Tip content={t("sessions.colRecords")}>
          <button
            onClick={() => {
              const qs = new URLSearchParams({
                track: l.track,
                course: l.track_course,
                class: l.car_class,
                car: l.car,
              });
              navigate(`/records?${qs}`);
            }}
            className={cn(ACTION_BTN, "text-success hover:bg-success/10")}
            aria-label={t("sessions.colRecords")}
          >
            <BarChart3 className="h-3.5 w-3.5" />
          </button>
        </Tip>
      </TableCell>
      {/* Type (cliquable-filtre) */}
      <TableCell
        className={cn("px-2 py-1 whitespace-nowrap cursor-pointer hover:text-primary", GROUP_SEP)}
        onClick={() => onCellFilter("setting", l.setting)}
      >
        {settingLabel(l.setting, t)}
      </TableCell>
      {/* Session (cliquable-filtre) */}
      <TableCell
        className="px-2 py-1 cursor-pointer"
        onClick={() => onCellFilter("session", l.session_type)}
      >
        <SessionBadge type={l.session_type} />
      </TableCell>
      {/* Classe (cliquable-filtre) */}
      <TableCell
        className="px-2 py-1 cursor-pointer"
        onClick={() => onCellFilter("class", l.car_class)}
      >
        <ClassBadge carClass={l.car_class} size="sm" />
      </TableCell>
      {/* Logo + voiture (cliquable-filtre) */}
      <TableCell
        className="px-1 py-1 w-7 cursor-pointer"
        onClick={() => onCellFilter("car", l.car)}
      >
        <CarLogo
          carName={l.car}
          className="h-5 w-5 object-contain opacity-80"
        />
      </TableCell>
      <TableCell
        className="px-2 py-1 font-medium whitespace-nowrap cursor-pointer hover:text-primary"
        onClick={() => onCellFilter("car", l.car)}
      >
        {l.car}
      </TableCell>
      {/* Livrée (masquée si identique au nom de voiture, comme Sessions) */}
      <TableCell className="px-2 py-1 text-muted-foreground whitespace-nowrap max-w-[150px] truncate">
        {l.livery && l.livery !== l.car ? l.livery : "—"}
      </TableCell>
      {/* Best lap — clic → graphe de tours */}
      <TableCell
        className={cn(
          "px-2 py-1 text-right font-mono font-semibold text-success",
          GROUP_SEP,
          PERF_CELL
        )}
      >
        <Tip content="Voir le graphe de tours">
          <button
            className="underline decoration-dotted underline-offset-2 cursor-pointer rounded-sm hover:text-success/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => openLapChart(l.session_id)}
          >
            {formatTime(l.best_lap)}
          </button>
        </Tip>
      </TableCell>
      {/* S1 / S2 / S3 */}
      {sectorCell(l.best_lap_s1, l.abs_best_s1)}
      {sectorCell(l.best_lap_s2, l.abs_best_s2)}
      {sectorCell(l.best_lap_s3, l.abs_best_s3)}
      {/* Optimal */}
      <TableCell className={cn("px-2 py-1 text-right font-mono text-purple", PERF_CELL)}>
        {formatTime(l.optimal_lap)}
        {l.best_lap != null && l.optimal_lap != null && l.best_lap - l.optimal_lap > 0.001 && (
          <div className="text-micro text-emerald-500 font-semibold">(-{(l.best_lap - l.optimal_lap).toFixed(3)}s)</div>
        )}
      </TableCell>
      {/* Vmax */}
      <TableCell className="px-2 py-1 text-right font-mono text-muted-foreground whitespace-nowrap">
        {l.vmax != null ? `${l.vmax.toFixed(2)}` : "—"}
      </TableCell>
      {/* Position arrivée */}
      <TableCell className={cn("px-2 py-1 text-center font-mono", GROUP_SEP)}>
        {!isRace ? (
          <span className="text-muted-foreground">—</span>
        ) : l.finish_status === "Driver Swap" ? (
          <span className="text-blue-400 italic text-mini">{t("sessions.statusDriverSwap")}</span>
        ) : l.finish_status && l.finish_status !== "Finished Normally" ? (
          <span className="text-destructive italic text-mini">
            {finishStatusLabel(l.finish_status, t)}
          </span>
        ) : (
          <span className="font-garage text-sm font-semibold">{`P${l.class_position}`}</span>
        )}
      </TableCell>
      {/* Progression */}
      <TableCell className="px-2 py-1 text-center font-mono">
        {!isRace || l.progression == null ? (
          <span className="text-muted-foreground">—</span>
        ) : l.progression > 0 ? (
          <span className="text-success inline-flex items-center gap-0.5">
            <TrendingUp className="h-3 w-3" />+{l.progression}
          </span>
        ) : l.progression < 0 ? (
          <span className="text-destructive inline-flex items-center gap-0.5">
            <TrendingDown className="h-3 w-3" />
            {l.progression}
          </span>
        ) : (
          <span className="text-muted-foreground inline-flex items-center gap-0.5">
            <Minus className="h-3 w-3" />0
          </span>
        )}
      </TableCell>
      {/* Date */}
      <TableCell className={cn("px-2 py-1 text-muted-foreground whitespace-nowrap", GROUP_SEP)}>
        {formatDateTime(l.timestamp)}
      </TableCell>
      {/* Version */}
      <TableCell className="px-2 py-1 text-center text-muted-foreground whitespace-nowrap font-mono text-micro">
        {l.game_version || "\u2014"}
      </TableCell>
    </TableRow>
  );
}
