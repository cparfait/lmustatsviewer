import { useEffect, useState, useMemo } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  LabelList,
} from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { useAppStore } from "@/stores/app";
import { queries, records } from "@/lib/api";
import { AchievementsSection } from "@/components/AchievementsSection";
import { formatTime, chartTooltipStyle, cn, classOrder } from "@/lib/utils";
import { classChartColor } from "@/lib/staticData";
import { CarLogo } from "@/components/CarLogo";
import { TrackFlag } from "@/components/TrackFlag";
import { ProfileActivity } from "@/components/ProfileActivity";
import { ProfileCareer } from "@/components/ProfileCareer";
import { WeeklyGoalsCard } from "@/components/WeeklyGoalsCard";
import { CareerStats, ModeStats, TrackTime, RecentRaces, SectionHead, FavoriteCarImage, TrackSketch } from "@/components/ProfileOverview";
import { CarRow, ClassFrame } from "@/components/CarRow";
import { logError } from "@/lib/log";
import { LoadError } from "@/components/LoadError";
import type {
  CareerRace,
  RaceActivityRow,
  RecordOverviewRow,
  SessionsOverview,
} from "@/lib/api";

interface ProfileStats {
  totalSessions: number;
  races: number;
  practices: number;
  qualifs: number;
  totalLaps: number;          // tous tours (valides + invalides)
  totalLapsValid: number;     // is_valid = 1
  totalLapsInvalid: number;   // is_valid = 0
  drivingHours: number;
  distanceKm: number;        // distance des tours valides
  distanceTotalKm: number;   // distance de tous les tours (valides + invalides)
  wins: number;
  podiums: number;
  top10: number;
  onlineWins: number;
  onlinePodiums: number;
  onlineTop5: number;
  onlineTop10: number;
  onlineRacesTotal: number;
  onlineRacesFinished: number;
  onlineDnf: number;
  onlineAvgProgression: number | null;
  offlineWins: number;
  offlinePodiums: number;
  offlineTop5: number;
  offlineTop10: number;
  offlineRacesTotal: number;
  offlineRacesFinished: number;
  offlineDnf: number;
  offlineAvgProgression: number | null;
  offlineBestFinish: number | null;
  racesTotal: number;
  racesFinished: number;
  dnf: number;
  fastestLaps: number;
  avgProgression: number | null;
  bestFinish: number | null;
  bestProgression: number | null;
  tracksVisited: number;
  carsUsed: number;
  favoriteTrack: string | null;
  favoriteCar: string | null;
}

const EXPAND_BTN =
  "shrink-0 rounded-[3px] border border-border px-2.5 py-0.5 font-garage text-sm font-semibold uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground";
const MORE_BTN =
  "mt-1 w-full rounded py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground";

export function Profile() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const playerName = useAppStore((s) => s.playerName);
  const dashboardStats = useAppStore((s) => s.dashboardStats);
  const [sessionsOverview, setSessionsOverview] = useState<SessionsOverview | null>(null);
  const [recordOverview, setRecordOverview] = useState<RecordOverviewRow[]>([]);
  const [raceActivity, setRaceActivity] = useState<RaceActivityRow[]>([]);
  const [careerRaces, setCareerRaces] = useState<CareerRace[]>([]);

  // Une lecture en échec laisserait des compteurs à zéro : on le dit, avec « Réessayer ».
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const failed = (scope: string) => (e: unknown) => {
      logError(scope, e);
      if (alive) setLoadError(true);
    };
    queries.getSessionsOverview().then((v) => alive && setSessionsOverview(v)).catch(failed("profile.sessionsOverview"));
    records.getOverview().then((v) => alive && setRecordOverview(v)).catch(failed("profile.recordOverview"));
    queries.getRaceActivity().then((v) => alive && setRaceActivity(v)).catch(failed("profile.raceActivity"));
    queries.getCareerRaces().then((v) => alive && setCareerRaces(v)).catch(failed("profile.careerRaces"));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const stats = useMemo<ProfileStats>(() => {
    const ds = dashboardStats;
    const so = sessionsOverview;
    return {
      totalSessions: ds?.total_sessions ?? 0,
      races: so?.races ?? 0,
      practices: so?.practices ?? 0,
      qualifs: so?.qualifs ?? 0,
      totalLaps: ds?.total_laps ?? 0,
      totalLapsValid: ds?.total_laps_valid ?? 0,
      totalLapsInvalid: ds?.total_laps_invalid ?? 0,
      drivingHours: ds?.total_driving_hours ?? 0,
      distanceKm: ds?.total_distance_km ?? 0,
      distanceTotalKm: ds?.total_distance_all_km ?? 0,
      wins: ds?.wins ?? 0,
      podiums: ds?.podiums ?? 0,
      top10: ds?.top10 ?? 0,
      onlineWins: ds?.online_wins ?? 0,
      onlinePodiums: ds?.online_podiums ?? 0,
      onlineTop5: ds?.online_top5 ?? 0,
      onlineTop10: ds?.online_top10 ?? 0,
      onlineRacesTotal: ds?.online_races_total ?? 0,
      onlineRacesFinished: ds?.online_races_finished ?? 0,
      onlineDnf: ds?.online_dnf ?? 0,
      onlineAvgProgression: ds?.online_avg_progression ?? null,
      offlineWins: ds?.offline_wins ?? 0,
      offlinePodiums: ds?.offline_podiums ?? 0,
      offlineTop5: ds?.offline_top5 ?? 0,
      offlineTop10: ds?.offline_top10 ?? 0,
      offlineRacesTotal: ds?.offline_races_total ?? 0,
      offlineRacesFinished: ds?.offline_races_finished ?? 0,
      offlineDnf: ds?.offline_dnf ?? 0,
      offlineAvgProgression: ds?.offline_avg_progression ?? null,
      offlineBestFinish: ds?.offline_best_finish ?? null,
      racesTotal: ds?.races_total ?? 0,
      racesFinished: ds?.races_finished ?? 0,
      dnf: ds?.dnf ?? 0,
      fastestLaps: ds?.fastest_laps ?? 0,
      avgProgression: ds?.avg_progression ?? null,
      bestFinish: ds?.best_finish ?? null,
      bestProgression: ds?.best_progression ?? null,
      tracksVisited: so?.tracks ?? 0,
      carsUsed: so?.cars ?? 0,
      favoriteTrack: ds?.favorite_track ?? null,
      favoriteCar: ds?.favorite_car ?? null,
    };
  }, [dashboardStats, sessionsOverview]);

  const bestByTrack = useMemo(() => {
    // Meilleur temps par (circuit, CLASSE) : on ne compare pas des classes
    // différentes entre elles (une Hypercar et une GT3 sur le même circuit ne
    // sont pas comparables). Auparavant tout était réduit à une ligne par
    // circuit, ne gardant que la voiture la plus rapide toutes classes
    // confondues — ce qui masquait les records des autres classes.
    const map = new Map<string, RecordOverviewRow>();
    for (const r of recordOverview) {
      const key = `${r.track_course}|${r.car_class}`;
      const existing = map.get(key);
      if (!existing || r.best_lap < existing.best_lap) {
        map.set(key, r);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        a.track_course.localeCompare(b.track_course) ||
        a.car_class.localeCompare(b.car_class)
    );
  }, [recordOverview]);

  const carsStats = useMemo(() => {
    const map = new Map<
      string,
      { car: string; carClass: string; sessions: number; tracks: Set<string> }
    >();
    for (const r of recordOverview) {
      const existing = map.get(r.car);
      if (existing) {
        existing.sessions += r.sessions_count;
        existing.tracks.add(r.track_course);
      } else {
        map.set(r.car, {
          car: r.car,
          carClass: r.car_class,
          sessions: r.sessions_count,
          tracks: new Set([r.track_course]),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.sessions - a.sessions);
  }, [recordOverview]);

  // Catégorie favorite : la classe qui cumule le plus de sessions (voitures confondues).
  const favoriteClass = useMemo(() => {
    const by = new Map<string, { sessions: number; cars: number }>();
    for (const c of carsStats) {
      const e = by.get(c.carClass) ?? { sessions: 0, cars: 0 };
      e.sessions += c.sessions;
      e.cars += 1;
      by.set(c.carClass, e);
    }
    let best: { carClass: string; sessions: number; cars: number } | null = null;
    for (const [carClass, e] of by) if (!best || e.sessions > best.sessions) best = { carClass, ...e };
    const total = carsStats.reduce((n, c) => n + c.sessions, 0);
    return best && total > 0 ? { carClass: best.carClass, share: Math.round((best.sessions / total) * 100) } : null;
  }, [carsStats]);

  // Voiture la plus utilisée pour chaque classe présente (par nombre de sessions).
  // Tri suivant l'ordre des classes V1 (cf. SUIVI §3.6, constante `CLASS_ORDER`).
  // Toutes les voitures groupées par classe, triées sessions desc dans chaque
  // classe. Le rendu affiche par défaut les 3 premières et un toggle dévoile
  // le reste du classement.
  const carsByClass = useMemo(() => {
    const byClass = new Map<
      string,
      { car: string; sessions: number }[]
    >();
    for (const c of carsStats) {
      const list = byClass.get(c.carClass) ?? [];
      list.push({ car: c.car, sessions: c.sessions });
      byClass.set(c.carClass, list);
    }
    return Array.from(byClass.entries())
      .map(([carClass, cars]) => ({
        carClass,
        cars: cars.sort((a, b) => b.sessions - a.sessions),
      }))
      .sort(
        (a, b) => classOrder(a.carClass) - classOrder(b.carClass) || a.carClass.localeCompare(b.carClass),
      );
  }, [carsStats]);

  // Lignes « Mes voitures » : les plus utilisées d'abord (sessions, puis circuits).
  const carRows = useMemo(
    () =>
      carsStats
        .map((c) => ({ car: c.car, carClass: c.carClass, sessions: c.sessions, tracks: c.tracks.size }))
        .sort((a, b) => b.sessions - a.sessions || b.tracks - a.tracks || a.car.localeCompare(b.car)),
    [carsStats],
  );

  // Tous les circuits, cumul des sessions toutes voitures confondues, triés desc.
  const allTracks = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of recordOverview) {
      map.set(
        r.track_course,
        (map.get(r.track_course) ?? 0) + r.sessions_count
      );
    }
    return Array.from(map.entries())
      .map(([track, sessions]) => ({ track, sessions }))
      .sort((a, b) => b.sessions - a.sessions);
  }, [recordOverview]);

  const [expandCars, setExpandCars] = useState(false);
  const [expandTracks, setExpandTracks] = useState(false);
  const [expandBest, setExpandBest] = useState(false);
  const [expandCarChart, setExpandCarChart] = useState(false);

  const carsChartData = useMemo(() => {
    return carsStats.map((c) => ({
      // Étiquette tronquée pour l'axe Y, mais on garde le `car` complet
      // pour la navigation et le tooltip.
      short: c.car.length > 24 ? c.car.slice(0, 23) + "…" : c.car,
      car: c.car,
      carClass: c.carClass,
      sessions: c.sessions,
    }));
  }, [carsStats]);

  const classPieData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const c of carsStats) {
      totals.set(c.carClass, (totals.get(c.carClass) ?? 0) + c.sessions);
    }
    return Array.from(totals.entries())
      .map(([name, value]) => ({
        name,
        value,
        fill: classChartColor(name, "var(--color-chart-1)"),
      }))
      .sort((a, b) => b.value - a.value);
  }, [carsStats]);

  const initial = playerName ? playerName.charAt(0).toUpperCase() : "?";

  const displayName = playerName || t("profile.unknownDriver");

  return (
    <div className="flex flex-col gap-6">
      {loadError && (
        <LoadError
          onRetry={() => {
            setLoadError(false);
            setAttempt((n) => n + 1);
          }}
        />
      )}
      <ProfileHero
        displayName={displayName}
        initial={initial}
        stats={stats}
        favoriteClass={favoriteClass}
      />

      <CareerStats stats={stats} />
      <ModeStats stats={stats} />
      <TrackTime stats={stats} />
      <RecentRaces races={careerRaces} />

      {carsByClass.length > 0 && (
        <section>
          <SectionHead
            title={<>{t("profile.myCars")} <span className="ml-1 text-base text-muted-foreground tabular-nums">{carsStats.length}</span></>}
            action={
              carsStats.length > 8 && (
                <button
                  type="button"
                  onClick={() => setExpandCars((v) => !v)}
                  className={EXPAND_BTN}
                >
                  {expandCars ? t("profile.collapseAll") : t("profile.expandAll")}
                </button>
              )
            }
          />

          <div className="grid grid-cols-1 gap-x-7 xl:grid-cols-2">
            {(expandCars ? carRows : carRows.slice(0, 8)).map((c) => (
              <CarRow
                key={c.car}
                car={c.car}
                carClass={c.carClass}
                to={`/sessions?car=${encodeURIComponent(c.car)}&class=${encodeURIComponent(c.carClass)}`}
                title={t("profile.viewSessionsForCar", { car: c.car })}
                right={
                  <>
                    <span className="text-xs text-muted-foreground">
                      <b className="font-garage text-lg font-semibold text-foreground tabular-nums">{c.sessions}</b> {t("profile.unitSession", { count: c.sessions })}
                    </span>
                    <span className="hidden w-24 text-right text-xs text-muted-foreground sm:inline">
                      <b className="font-garage text-lg font-semibold text-foreground tabular-nums">{c.tracks}</b> {t("profile.unitTrack", { count: c.tracks })}
                    </span>
                  </>
                }
              />
            ))}
          </div>
          {!expandCars && carRows.length > 8 && (
            <button
              type="button"
              onClick={() => setExpandCars(true)}
              className={MORE_BTN}
            >
              +{carRows.length - 8} {t("profile.more")}
            </button>
          )}

          {/* Graphiques résumé sous la grille des classes */}
          {carsStats.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 mt-4">
              {/* Graphique voitures — top 10 par défaut, expandable */}
              {(() => {
                const CHART_LIMIT = 10;
                const displayedData = expandCarChart
                  ? carsChartData
                  : carsChartData.slice(0, CHART_LIMIT);
                const hasMore = carsChartData.length > CHART_LIMIT;
                // 26px par barre, minimum 200px
                const chartH = Math.max(200, displayedData.length * 26);
                return (
                  <Card className="overflow-hidden">
                    <CardContent className="pt-3 px-2 pb-2">
                      <h3 className="mb-2 text-center font-garage text-base font-semibold uppercase tracking-wide text-foreground">
                        {t("profile.sessionsByCar")}
                      </h3>
                      <div style={{ height: chartH }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={displayedData}
                            layout="vertical"
                            margin={{ top: 0, right: 36, bottom: 0, left: 0 }}
                          >
                            <XAxis type="number" hide />
                            <YAxis
                              type="category"
                              dataKey="short"
                              width={155}
                              tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip {...chartTooltipStyle} />
                            <Bar
                              dataKey="sessions"
                              radius={[0, 4, 4, 0]}
                              name={t("profile.sessions")}
                              cursor="pointer"
                              onClick={(d: { car?: string; carClass?: string }) => {
                                if (!d?.car) return;
                                navigate(
                                  `/sessions?car=${encodeURIComponent(d.car)}` +
                                    (d.carClass
                                      ? `&class=${encodeURIComponent(d.carClass)}`
                                      : "")
                                );
                              }}
                            >
                              {displayedData.map((entry, idx) => (
                                <Cell
                                  key={idx}
                                  fill={classChartColor(entry.carClass)}
                                  fillOpacity={0.65}
                                  stroke={classChartColor(entry.carClass)}
                                  strokeOpacity={0.85}
                                  strokeWidth={1}
                                />
                              ))}
                              <LabelList
                                dataKey="sessions"
                                position="right"
                                className="fill-foreground"
                                fontSize={11}
                                fontWeight={600}
                              />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                      {hasMore && (
                        <button
                          type="button"
                          onClick={() => setExpandCarChart((v) => !v)}
                          className="w-full mt-1 py-1 text-micro font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors rounded"
                        >
                          {expandCarChart
                            ? t("profile.collapseAll")
                            : `+${carsChartData.length - CHART_LIMIT} ${t("profile.more")}`}
                        </button>
                      )}
                    </CardContent>
                  </Card>
                );
              })()}

              {classPieData.length > 1 && (
                <Card className="overflow-hidden">
                  <CardContent className="pt-3 pb-2">
                    <h3 className="mb-2 text-center font-garage text-base font-semibold uppercase tracking-wide text-foreground">
                      {t("profile.classDistribution")}
                    </h3>
                    <div className="h-[210px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={classPieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={50}
                            outerRadius={80}
                            paddingAngle={3}
                            dataKey="value"
                            stroke="none"
                            cursor="pointer"
                            onClick={(d: { name?: string }) => {
                              if (!d?.name) return;
                              navigate(
                                `/sessions?class=${encodeURIComponent(d.name)}`
                              );
                            }}
                          >
                            {classPieData.map((d) => (
                              <Cell
                                key={d.name}
                                fill={d.fill}
                                fillOpacity={0.65}
                                stroke={d.fill}
                                strokeOpacity={0.85}
                                strokeWidth={1.5}
                              />
                            ))}
                          </Pie>
                          <Tooltip {...chartTooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-1">
                      {classPieData.map((d) => (
                        <span key={d.name} className="flex items-center gap-1.5 text-micro text-muted-foreground">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: d.fill }} />
                          {d.name}
                        </span>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </section>
      )}

      <ProfileActivity races={raceActivity} />

      <ProfileCareer />

      {allTracks.length > 0 && (
        <section>
          <SectionHead
            title={<>{t("profile.topCircuits")} <span className="ml-1 text-base text-muted-foreground tabular-nums">{allTracks.length}</span></>}
            action={
              allTracks.length > 6 && (
                <button type="button" onClick={() => setExpandTracks((v) => !v)} className={EXPAND_BTN}>
                  {expandTracks ? t("profile.collapseAll") : t("profile.expandAll")}
                </button>
              )
            }
          />
          <div className="grid grid-cols-1 gap-x-7 xl:grid-cols-2">
            {(expandTracks ? allTracks : allTracks.slice(0, 6)).map((t2, i) => (
              <Link
                key={t2.track}
                to={`/sessions?course=${encodeURIComponent(t2.track)}`}
                className="flex items-center gap-3 border-b border-border/60 px-3 py-2 transition-colors hover:bg-accent/50"
                title={t("profile.viewSessionsForTrack", { track: t2.track })}
              >
                <span
                  className={cn(
                    "inline-flex h-6 min-w-8 shrink-0 items-center justify-center rounded-[4px] border-2 px-1 font-garage text-base font-semibold leading-none tabular-nums",
                    i === 0 ? "border-amber-500 text-amber-500" : "border-border text-muted-foreground",
                  )}
                >
                  {i + 1}
                </span>
                <span className="flex h-6 w-9 shrink-0 items-center justify-center overflow-hidden">
                  <TrackFlag track={t2.track} className="h-5 w-auto rounded-[2px]" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={t2.track}>
                  {t2.track}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  <b className="font-garage text-lg font-semibold text-foreground tabular-nums">{t2.sessions}</b>{" "}
                  {t("profile.unitSession", { count: t2.sessions })}
                </span>
              </Link>
            ))}
          </div>
          {!expandTracks && allTracks.length > 6 && (
            <button type="button" onClick={() => setExpandTracks(true)} className={MORE_BTN}>
              +{allTracks.length - 6} {t("profile.more")}
            </button>
          )}
        </section>
      )}

      {bestByTrack.length > 0 && (
        <section>
          <SectionHead
            title={<>{t("profile.bestLapsByTrack")} <span className="ml-1 text-base text-muted-foreground tabular-nums">{bestByTrack.length}</span></>}
            action={
              bestByTrack.length > 10 && (
                <button type="button" onClick={() => setExpandBest((v) => !v)} className={EXPAND_BTN}>
                  {expandBest ? t("profile.collapseAll") : t("profile.expandAll")}
                </button>
              )
            }
          />
          <div className="grid grid-cols-1 gap-x-7 xl:grid-cols-2">
            {(expandBest ? bestByTrack : bestByTrack.slice(0, 10)).map((r) => (
              <Link
                key={`${r.track_course}-${r.car_class}-${r.car}`}
                to={`/records?track=${encodeURIComponent(r.track)}&car=${encodeURIComponent(r.car)}&course=${encodeURIComponent(r.track_course)}&class=${encodeURIComponent(r.car_class)}`}
                className="flex items-center gap-3 border-b border-border/60 px-3 py-2 transition-colors hover:bg-accent/50"
              >
                <span className="flex h-6 w-9 shrink-0 items-center justify-center overflow-hidden">
                  <TrackFlag track={r.track_course} className="h-5 w-auto rounded-[2px]" />
                </span>
                <span className="flex w-[5.5rem] shrink-0">
                  <ClassFrame carClass={r.car_class} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium" title={r.track_course}>{r.track_course}</div>
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <CarLogo carName={r.car} className="h-3.5 w-auto shrink-0 opacity-80" />
                    <span className="truncate">{r.car}</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-garage text-xl font-semibold leading-none tabular-nums">{formatTime(r.best_lap)}</div>
                  {r.optimal_lap != null && r.optimal_lap > 0 && (
                    <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      {t("profile.optimal")} {formatTime(r.optimal_lap)}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
          {!expandBest && bestByTrack.length > 10 && (
            <button type="button" onClick={() => setExpandBest(true)} className={MORE_BTN}>
              +{bestByTrack.length - 10} {t("profile.more")}
            </button>
          )}
        </section>
      )}

      {/* Succès (Atelier, opt-in) : calculés depuis la base locale. */}
      <AchievementsSection
        totalLaps={stats.totalLaps}
        totalLapsValid={stats.totalLapsValid}
        drivingHours={stats.drivingHours}
        distanceKm={stats.distanceKm}
        races={stats.races}
        podiums={stats.podiums}
        wins={stats.wins}
        onlineWins={stats.onlineWins}
        records={recordOverview}
        activity={raceActivity}
      />
    </div>
  );
}

interface HeroProps {
  displayName: string;
  initial: string;
  stats: ProfileStats;
  favoriteClass: { carClass: string; share: number } | null;
}

/**
 * En-tête du Profil : avatar, nom en très grand, puis objectifs de la semaine
 * et favoris (cliquables vers les sessions filtrées).
 */
function ProfileHero({ displayName, initial, stats, favoriteClass }: HeroProps) {
  const { t } = useTranslation();
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 p-5 lg:flex-nowrap">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-2 border-border bg-primary font-garage text-5xl font-semibold text-primary-foreground">
          {initial}
        </div>
        <div className="min-w-0 flex-1 border-l border-border pl-6 lg:flex-none lg:max-w-[34%]">
          <p className="text-xs text-muted-foreground">{t("profile.driverLabel")}</p>
          <h1 className="truncate font-garage text-6xl font-semibold uppercase leading-[0.95] tracking-wide">
            {displayName}
          </h1>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {stats.tracksVisited} {t("profile.tracks")} · {stats.carsUsed} {t("profile.cars")} · {stats.totalSessions} {t("profile.sessions")}
          </p>
        </div>
          {(stats.favoriteCar || stats.favoriteTrack) && (
            <div className="grid w-full shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-[1fr_1fr_9.5rem] lg:w-[680px]">
              {stats.favoriteCar && (
                <Link
                  to={`/sessions?car=${encodeURIComponent(stats.favoriteCar)}`}
                  className="flex min-w-0 flex-col rounded-lg border border-border bg-background/40 px-3 py-2 transition-colors hover:border-foreground/40 hover:bg-accent/40"
                >
                  <span className="text-xs text-muted-foreground">{t("profile.favCar")}</span>
                  <span className="truncate font-garage text-base font-semibold uppercase tracking-wide">{stats.favoriteCar}</span>
                  <span className="mt-1 flex h-24 items-center justify-center">
                    <FavoriteCarImage car={stats.favoriteCar} className="h-[76px] w-auto max-w-full object-contain" />
                  </span>
                </Link>
              )}
              {stats.favoriteTrack && (
                <Link
                  to={`/sessions?track=${encodeURIComponent(stats.favoriteTrack)}`}
                  className="flex min-w-0 flex-col rounded-lg border border-border bg-background/40 px-3 py-2 text-foreground transition-colors hover:border-foreground/40 hover:bg-accent/40"
                >
                  <span className="text-xs text-muted-foreground">{t("profile.favTrack")}</span>
                  <span className="truncate font-garage text-base font-semibold uppercase tracking-wide">{stats.favoriteTrack}</span>
                  <span className="mt-1 flex h-24 items-center justify-center">
                    <TrackSketch course={stats.favoriteTrack} track={stats.favoriteTrack} className="max-h-24 w-40" />
                  </span>
                </Link>
              )}
              {favoriteClass && (
                <Link
                  to={`/sessions?class=${encodeURIComponent(favoriteClass.carClass)}`}
                  className="flex min-w-0 flex-col rounded-lg border border-border bg-background/40 px-3 py-2 transition-colors hover:border-foreground/40 hover:bg-accent/40"
                >
                  <span className="text-xs text-muted-foreground">{t("profile.favClass")}</span>
                  <span className="flex flex-1 flex-col items-center justify-center gap-1.5">
                    <ClassFrame carClass={favoriteClass.carClass} className="h-9 min-w-16 px-2 text-2xl" />
                    <span className="text-center text-xs text-muted-foreground">
                      {t("profile.favClassShare", { pct: favoriteClass.share })}
                    </span>
                  </span>
                </Link>
              )}
            </div>
          )}
        {/* Objectifs de la semaine (cibles dans Config › Préférences ; rien si toutes à 0). */}
        <WeeklyGoalsCard inline className="w-full shrink-0 lg:ml-auto lg:w-[420px] lg:border-l lg:border-border lg:pl-6" />
      </div>
    </Card>
  );
}
