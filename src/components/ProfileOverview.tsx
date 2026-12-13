/**
 * Haut de la page Profil (refonte 2026-12-13, maquette docs/prive/maquette-profil.html) :
 * tuiles à gros chiffres « garage » avec barre de pourcentage, stats par mode
 * (en ligne / hors ligne), temps en piste et dernières courses. Tout ce qui a une
 * destination est cliquable (sessions filtrées, séance, records).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  Clock,
  Flag,
  ListOrdered,
  Medal,
  Minus,
  Repeat,
  Route,
  Star,
  Timer,
  TrendingUp,
  Trophy,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { CarImage } from "@/components/CarImage";
import { TrackFlag } from "@/components/TrackFlag";
import { ClassFrame } from "@/components/CarRow";
import { tracks, isTauri, type CareerRace, type TrackOutline } from "@/lib/api";
import { fitTransform, trackPaths } from "@/lib/trackMapGeom";
import { cn } from "@/lib/utils";

export interface OverviewStats {
  totalSessions: number;
  races: number;
  practices: number;
  qualifs: number;
  totalLaps: number;
  totalLapsValid: number;
  drivingHours: number;
  distanceKm: number;
  distanceTotalKm: number;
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
  bestFinish: number | null;
  tracksVisited: number;
  carsUsed: number;
}

const RACES = "/sessions?session_type=Race";
const ONLINE_RACES = "/sessions?session_type=Race&setting=Multiplayer";

const pctOf = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

/* ───────────────────────── Briques ───────────────────────── */

export function SectionHead({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3 border-b border-border pb-2">
      <h2 className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide text-foreground">{title}</h2>
      {action}
    </div>
  );
}

/** Bouton encadré, comme ceux des écrans du jeu (« Voir les sessions »). */
export function FrameLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="shrink-0 rounded-[3px] border border-foreground/60 px-2.5 py-0.5 font-garage text-sm font-semibold uppercase tracking-wide text-foreground transition-colors hover:bg-foreground hover:text-background"
    >
      {children}
    </Link>
  );
}

function Bar({ pct, tone }: { pct: number; tone?: "danger" | "success" }) {
  return (
    <div className="flex w-full items-center gap-2.5">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full",
            tone === "danger" ? "bg-destructive" : tone === "success" ? "bg-success" : "bg-foreground/85",
          )}
          style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        />
      </div>
      <span className="w-9 text-right text-xs font-semibold tabular-nums">{pct}%</span>
    </div>
  );
}

function Tile({
  to,
  title,
  icon: Icon,
  className,
  children,
}: {
  to?: string;
  title?: string;
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}) {
  const cls = cn(
    "relative rounded-lg border border-border bg-card",
    to && "transition-colors hover:border-foreground/40 hover:bg-accent/40",
    className,
  );
  return to ? (
    <Link to={to} title={title} className={cls}>
      {Icon && <Icon className="absolute right-3 top-3 h-4 w-4 text-muted-foreground/70" aria-hidden="true" />}
      {children}
    </Link>
  ) : (
    <div className={cls} title={title}>
      {Icon && <Icon className="absolute right-3 top-3 h-4 w-4 text-muted-foreground/70" aria-hidden="true" />}
      {children}
    </div>
  );
}

/** Grande tuile : chiffre énorme, libellé dessous, barre de pourcentage. */
function BigTile({
  value,
  label,
  pct,
  sub,
  tone,
  to,
  title,
  top,
  icon,
  className,
}: {
  icon?: LucideIcon;
  value: ReactNode;
  label: string;
  pct?: number;
  sub?: ReactNode;
  tone?: "danger";
  to?: string;
  title?: string;
  top?: ReactNode;
  className?: string;
}) {
  return (
    <Tile to={to} title={title} icon={icon} className={cn("flex min-h-[176px] flex-col items-center justify-end px-4 pb-3 pt-4", className)}>
      {top}
      <span
        className={cn(
          "font-garage text-[76px] font-semibold leading-[0.85] tabular-nums",
          tone === "danger" && "text-destructive",
        )}
      >
        {value}
      </span>
      <span className="mt-2 text-center font-garage text-lg font-semibold uppercase leading-tight tracking-wide">{label}</span>
      {sub && <span className="mt-0.5 text-center text-xs text-muted-foreground">{sub}</span>}
      {pct != null && (
        <div className="mt-3 w-full">
          <Bar pct={pct} tone={tone} />
        </div>
      )}
    </Tile>
  );
}

/** Petite tuile : chiffre et libellé côte à côte, barre ou note dessous. */
function SmallTile({
  value,
  label,
  pct,
  note,
  tone,
  to,
  icon,
}: {
  icon?: LucideIcon;
  value: ReactNode;
  label: string;
  pct?: number;
  note?: ReactNode;
  tone?: "danger" | "success";
  to?: string;
}) {
  return (
    <Tile to={to} icon={icon} className="flex flex-col justify-center gap-2 px-4 py-3 pr-9">
      <div className="flex items-baseline gap-2.5">
        <span
          className={cn(
            "font-garage text-[42px] font-semibold leading-[0.9] tabular-nums",
            tone === "danger" && "text-destructive",
            tone === "success" && "text-success",
          )}
        >
          {value}
        </span>
        <span className="font-garage text-base font-semibold uppercase leading-tight tracking-wide">{label}</span>
      </div>
      {pct != null ? <Bar pct={pct} tone={tone === "danger" ? "danger" : undefined} /> : note && <span className="text-xs text-muted-foreground">{note}</span>}
    </Tile>
  );
}

function FinishRing({ pct }: { pct: number }) {
  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 36 36" className="mb-2 h-16 w-16" aria-hidden="true">
      <circle cx="18" cy="18" r={R} fill="none" stroke="var(--color-muted)" strokeWidth="4" />
      {pct > 0 && (
        <circle
          cx="18"
          cy="18"
          r={R}
          fill="none"
          stroke="var(--color-foreground)"
          strokeWidth="4"
          strokeDasharray={`${(pct / 100) * C} ${C}`}
          transform="rotate(-90 18 18)"
        />
      )}
      <text x="18" y="21" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="var(--color-foreground)">
        {pct}%
      </text>
    </svg>
  );
}

/* ───────────────────────── Sections ───────────────────────── */

export function CareerStats({ stats }: { stats: OverviewStats }) {
  const { t } = useTranslation();
  const n = stats.racesTotal;
  const top5 = stats.onlineTop5 + stats.offlineTop5;
  return (
    <section>
      <SectionHead title={t("profile.careerStats")} action={<FrameLink to={RACES}>{t("profile.viewRaces")}</FrameLink>} />
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
        <BigTile
          value={n}
          label={t("profile.races")} icon={Flag}
          sub={t("profile.finishedCount", { count: stats.racesFinished })}
          to={RACES}
        />
        <BigTile value={stats.wins} label={t("profile.statWins")} icon={Trophy} pct={pctOf(stats.wins, n)} />
        <BigTile value={stats.podiums} label={t("profile.statPodiums")} icon={Medal} pct={pctOf(stats.podiums, n)} />
        <BigTile value={top5} label={t("profile.statTop5")} icon={Award} pct={pctOf(top5, n)} />
        <BigTile value={stats.top10} label={t("profile.statTop10")} icon={ListOrdered} pct={pctOf(stats.top10, n)} />
        <BigTile value={stats.fastestLaps} label={t("profile.fastestLaps")} icon={Timer} pct={pctOf(stats.fastestLaps, n)} />
        <BigTile value={stats.dnf} label={t("profile.dnfShort")} icon={XCircle} pct={pctOf(stats.dnf, n)} tone="danger" />
      </div>
    </section>
  );
}

export function ModeStats({ stats }: { stats: OverviewStats }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"online" | "offline">(stats.onlineRacesTotal > 0 || stats.offlineRacesTotal === 0 ? "online" : "offline");
  const on = mode === "online";
  const d = on
    ? {
        total: stats.onlineRacesTotal,
        finished: stats.onlineRacesFinished,
        wins: stats.onlineWins,
        podiums: stats.onlinePodiums,
        top5: stats.onlineTop5,
        top10: stats.onlineTop10,
        dnf: stats.onlineDnf,
        prog: stats.onlineAvgProgression,
        best: stats.bestFinish,
      }
    : {
        total: stats.offlineRacesTotal,
        finished: stats.offlineRacesFinished,
        wins: stats.offlineWins,
        podiums: stats.offlinePodiums,
        top5: stats.offlineTop5,
        top10: stats.offlineTop10,
        dnf: stats.offlineDnf,
        prog: stats.offlineAvgProgression,
        best: stats.offlineBestFinish,
      };
  const to = on ? ONLINE_RACES : RACES;
  const best = d.best != null && d.best >= 1 ? `P${d.best}` : "—";
  const prog = d.prog != null ? `${d.prog > 0 ? "+" : ""}${d.prog.toFixed(1)}` : "—";
  return (
    <section>
      <SectionHead
        title={t("profile.modeStats")}
        action={
          <Segmented
            value={mode}
            onChange={setMode}
            ariaLabel={t("profile.modeStats")}
            options={[
              { value: "online", label: t("profile.online") },
              { value: "offline", label: t("profile.offline") },
            ]}
          />
        }
      />
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <BigTile
          className="xl:row-span-2"
          top={<FinishRing pct={pctOf(d.finished, d.total)} />}
          value={d.total}
          label={t("profile.races")} icon={Flag}
          sub={t("profile.finishedCount", { count: d.finished })}
          to={to}
        />
        <BigTile className="xl:row-span-2" value={d.wins} label={t("profile.statWins")} icon={Trophy} pct={pctOf(d.wins, d.total)} />
        <BigTile className="xl:row-span-2" value={d.podiums} label={t("profile.statPodiums")} icon={Medal} pct={pctOf(d.podiums, d.total)} />
        <SmallTile value={d.top5} label={t("profile.statTop5")} icon={Award} pct={pctOf(d.top5, d.total)} />
        <SmallTile value={d.top10} label={t("profile.statTop10")} icon={ListOrdered} pct={pctOf(d.top10, d.total)} />
        <SmallTile
          value={prog}
          label={t("profile.statAvgProgression")} icon={TrendingUp}
          note={t("profile.placesPerRace")}
          tone={d.prog != null && d.prog > 0 ? "success" : d.prog != null && d.prog < 0 ? "danger" : undefined}
        />
        <SmallTile value={d.dnf} label={t("profile.dnfShort")} icon={XCircle} pct={pctOf(d.dnf, d.total)} tone="danger" />
        <SmallTile value={best} label={t("profile.bestResult")} icon={Star} note={t("profile.bestResultHint")} />
        <SmallTile value={d.finished} label={t("profile.finishedLabel")} icon={CheckCircle2} pct={pctOf(d.finished, d.total)} />
      </div>
    </section>
  );
}

export function TrackTime({ stats }: { stats: OverviewStats }) {
  const { t } = useTranslation();
  const km = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 0 });
  const left = "items-start text-left [&>span]:text-left";
  return (
    <section>
      <SectionHead title={t("profile.trackTime")} />
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <BigTile
          className={cn(left, "min-h-[140px]")}
          value={stats.totalSessions}
          label={t("profile.statSessions")} icon={Activity}
          sub={t("profile.statSessionsBreakdown", { races: stats.races, qualifs: stats.qualifs, practices: stats.practices })}
          to="/sessions"
        />
        <BigTile
          className={cn(left, "min-h-[140px]")}
          value={<>{stats.drivingHours.toFixed(1)}<span className="ml-1 text-4xl text-muted-foreground">h</span></>}
          label={t("profile.statTrackTime")} icon={Clock}
          sub={t("profile.statTimedLaps", { count: stats.totalLapsValid.toLocaleString() })}
        />
        <BigTile
          className={cn(left, "min-h-[140px]")}
          value={stats.totalLaps.toLocaleString()}
          label={t("profile.statLapsLabel")} icon={Repeat}
          sub={t("profile.statValid", { count: stats.totalLapsValid.toLocaleString() })}
          pct={pctOf(stats.totalLapsValid, stats.totalLaps)}
        />
        <BigTile
          className={cn(left, "min-h-[140px]")}
          value={<>{km(stats.distanceTotalKm)}<span className="ml-1 text-4xl text-muted-foreground">km</span></>}
          label={t("profile.statDistance")} icon={Route}
          sub={`${t("profile.statDistanceValid", { count: km(stats.distanceKm) })} · ${stats.tracksVisited} ${t("profile.tracks")} · ${stats.carsUsed} ${t("profile.cars")}`}
        />
      </div>
    </section>
  );
}

/* ───────────────────────── Dernières courses ───────────────────────── */

const outlines = new Map<string, Promise<TrackOutline | null>>();
function loadOutline(course: string, track: string): Promise<TrackOutline | null> {
  const key = `${course}|${track}`;
  let p = outlines.get(key);
  if (!p) {
    p = tracks
      .outline(course)
      .then((o) => o ?? (track && track !== course ? tracks.outline(track) : null))
      .catch(() => null);
    outlines.set(key, p);
  }
  return p;
}

/** Tracé du circuit en trait blanc ; drapeau du pays s'il est inconnu. */
function TrackSketch({ course, track }: { course: string; track: string }) {
  const [outline, setOutline] = useState<TrackOutline | null | undefined>(undefined);
  useEffect(() => {
    if (!isTauri()) {
      setOutline(null);
      return;
    }
    let alive = true;
    void loadOutline(course, track).then((o) => alive && setOutline(o));
    return () => {
      alive = false;
    };
  }, [course, track]);
  const view = useMemo(() => {
    if (!outline || outline.points.length < 8) return null;
    const v = fitTransform(outline.points, outline.points, { mode: "auto", width: 200, pad: 0.08 });
    return { w: v.width, h: v.height, paths: trackPaths(outline.points, outline.dists, 0, v.project) };
  }, [outline]);
  if (outline === undefined) return <span className="h-full w-32" />;
  if (!view) return <TrackFlag track={course} className="h-8 w-auto rounded-[2px] opacity-90" />;
  return (
    <svg viewBox={`0 0 ${view.w} ${view.h}`} className="h-full max-h-24 w-32 shrink-0" aria-hidden="true">
      {view.paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth={view.w / 55} strokeLinejoin="round" strokeLinecap="round" />
      ))}
    </svg>
  );
}

export function RecentRaces({ races }: { races: CareerRace[] }) {
  const { t, i18n } = useTranslation();
  const last = useMemo(() => [...races].sort((a, b) => b.timestamp - a.timestamp).slice(0, 3), [races]);
  if (last.length === 0) return null;
  return (
    <section>
      <SectionHead title={t("profile.recentRaces")} action={<FrameLink to={RACES}>{t("profile.allRaces")}</FrameLink>} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {last.map((r) => {
          const to = `/sessions/${r.session_id}`;
          const dnf = /dnf|retir|abandon/i.test(r.finish_status);
          const pos = r.class_position > 0 ? r.class_position : r.position;
          const grid = r.class_grid_pos > 0 ? r.class_grid_pos : 0;
          const gain = !dnf && grid > 0 && pos > 0 ? grid - pos : null;
          return (
            <div key={r.session_id} className="flex min-w-0 flex-col gap-2">
              <Link to={to} className="min-w-0 hover:underline">
                <h3 className="truncate font-garage text-2xl font-medium uppercase leading-none tracking-wide">{r.track_course}</h3>
              </Link>
              <p className="text-xs text-muted-foreground">
                {new Date(r.timestamp * 1000).toLocaleDateString(i18n.language)} · {r.online ? t("profile.online") : t("profile.offline")} · {r.car}
              </p>
              <Link
                to={to}
                title={t("profile.viewSession")}
                className="flex h-32 items-center gap-3 rounded-lg border border-border bg-card px-3 text-foreground transition-colors hover:border-foreground/40 hover:bg-accent/40"
              >
                <span className="flex h-full min-w-0 flex-1 items-center justify-center">
                  <CarImage carName={r.car} className="max-h-24 w-auto max-w-full object-contain" />
                </span>
                <span className="flex h-full w-32 shrink-0 items-center justify-center py-3">
                  <TrackSketch course={r.track_course} track={r.track} />
                </span>
              </Link>
              <div className="flex flex-wrap items-center gap-3">
                <FrameLink to={to}>{t("profile.viewSession")}</FrameLink>
                <span className={cn("font-garage text-3xl font-semibold leading-none", dnf && "text-destructive")}>
                  {dnf ? t("profile.dnfTag") : pos > 0 ? `P${pos}` : "—"}
                </span>
                <ClassFrame carClass={r.car_class} />
                {gain != null && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums",
                      gain > 0 ? "text-success" : gain < 0 ? "text-destructive" : "text-muted-foreground",
                    )}
                    title={t("profile.gridToFinish", { grid, pos })}
                  >
                    {gain > 0 ? <ArrowUp className="h-3.5 w-3.5" /> : gain < 0 ? <ArrowDown className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                    {Math.abs(gain)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
