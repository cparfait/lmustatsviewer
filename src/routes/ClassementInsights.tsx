/**
 * Vues communautaires de la page Classement (toujours affichées) :
 * - « Index voitures » : chaque voiture d'une classe, tracé par tracé, en % de la plus
 *   rapide (moyenne des 3 meilleurs pilotes de chaque voiture) ;
 * - « Effet du patch » : écart médian entre deux versions du jeu, mesuré sur les pilotes
 *   qui ont roulé le même combo avant et après ;
 * - « Rival de la semaine » : duel hebdomadaire avec un pilote de rythme proche (inscription
 *   volontaire, partage communautaire requis).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Car, ChevronDown, ChevronRight, Flag, Info, Loader2, Package, Route, Swords, Tag, Target, Trophy, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FilterField } from "@/components/FilterField";
import { Tile } from "@/components/StatTile";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClassBadge } from "@/components/ClassBadge";
import { CarLogo } from "@/components/CarLogo";
import { TrackFlag } from "@/components/TrackFlag";
import {
  community,
  type CommunityCarIndex,
  type CommunityPatchEffect,
  type CommunityPublicDriver,
  type CommunityRival,
  type CommunityStatus,
} from "@/lib/api";
import { classOrder, cn, formatTime } from "@/lib/utils";
import { communityComboHref } from "@/lib/ai/lapLinks";


/** Combo public (`/combos`) : meilleur temps de la communauté par circuit, tracé et classe. */
interface PublicCombo {
  track: string;
  track_course: string;
  car_class: string;
  version: string;
  drivers: number;
  best: number;
  best_car: string;
  best_driver: CommunityPublicDriver | null;
}

/** Combos publics, chargés une fois par onglet. */
function useCommunityCombos(): PublicCombo[] {
  const [combos, setCombos] = useState<PublicCombo[]>([]);
  useEffect(() => {
    void community
      .get<{ combos: PublicCombo[] }>("combos")
      .then((r) => setCombos(r?.combos ?? []))
      .catch(() => setCombos([]));
  }, []);
  return combos;
}

/** Classes présentes dans la base (liste des combos), dans un ordre stable. */
function classesOf(combos: PublicCombo[]): string[] {
  return [...new Set(combos.map((c) => c.car_class))].sort((a, b) => classOrder(a) - classOrder(b) || a.localeCompare(b));
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{text}</p>;
}

function Busy() {
  return (
    <div className="flex justify-center py-8">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  );
}

const layoutName = (l: { track: string; track_course: string }) =>
  l.track_course && l.track_course !== l.track ? l.track_course : l.track;

// Même présentation que le tableau « Ma position » (Classement.tsx) : lignes compactes,
// zébrées, en-têtes contrastés, bloc « performance » teinté. Constantes recopiées ici
// (Classement.tsx importe ce module : pas d'import en retour).
const HEAD = "font-medium contrast:py-2.5 contrast:text-[13px] contrast:leading-snug contrast:font-semibold contrast:normal-case contrast:tracking-normal contrast:text-foreground";
const HEADER = "contrast:[&_tr]:border-border contrast:[&_tr]:bg-rail";
const PERF_HEAD = "bg-sky-500/10";
const PERF_CELL = "bg-sky-500/[0.06]";
const GROUP_SEP = "border-l border-border/55";
const CELL = "px-2 py-1.5";
const zebra = (i: number) => cn("contrast:[&>td]:py-2.5", i % 2 === 1 && "bg-muted/30 contrast:bg-muted/65");

/** En-tête de page, comme le bandeau de « Ma position ». */
function Banner({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="space-y-1.5">
      <h2 className="rounded-lg bg-gradient-to-r from-primary to-primary/80 px-4 py-2.5 text-sm font-bold text-primary-foreground contrast:from-banner-start contrast:to-banner-end contrast:text-base contrast:text-banner-foreground">
        {title}
      </h2>
      <p className="px-1 text-xs text-muted-foreground">{desc}</p>
    </div>
  );
}

/** Circuits et tracés proposés par les filtres (le tracé dépend du circuit choisi). */
function trackOptions(rows: { track: string; track_course: string }[], fTrack: string) {
  const uniq = (v: string[]) => [...new Set(v)].sort((a, b) => a.localeCompare(b));
  return {
    tracks: uniq(rows.map((r) => r.track)),
    courses: uniq(rows.filter((r) => !fTrack || r.track === fTrack).map((r) => r.track_course)),
  };
}

const matches = (r: { track: string; track_course: string }, fTrack: string, fCourse: string) =>
  (!fTrack || r.track === fTrack) && (!fCourse || r.track_course === fCourse);

/** Filtres Circuit + Tracé, partagés par les deux onglets. */
function TrackFilters({
  opts,
  fTrack,
  fCourse,
  setFTrack,
  setFCourse,
}: {
  opts: { tracks: string[]; courses: string[] };
  fTrack: string;
  fCourse: string;
  setFTrack: (v: string) => void;
  setFCourse: (v: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <FilterField
        icon={Flag}
        label={t("sessions.fCircuit")}
        value={fTrack}
        onChange={(v) => {
          setFTrack(v);
          setFCourse("");
        }}
        options={[{ value: "", label: t("sessions.allTracks") }, ...opts.tracks.map((v) => ({ value: v, label: v }))]}
      />
      {opts.courses.length > 0 && (
        <FilterField
          icon={Route}
          label={t("sessions.fLayout")}
          value={fCourse}
          onChange={setFCourse}
          options={[{ value: "", label: t("sessions.allLayouts") }, ...opts.courses.map((v) => ({ value: v, label: v }))]}
        />
      )}
    </>
  );
}

/** Écart à la plus rapide, lisible : « Réf. » pour la plus rapide, sinon « +1.30 % ». */
const fmtGapPct = (pct: number, ref: string) => (pct <= 100.005 ? ref : `+${(pct - 100).toFixed(2)} %`);

/** Couleur d'un écart en % (100 = plus rapide). */
function pctTone(pct: number): string {
  if (pct <= 100.05) return "text-emerald-500 font-semibold";
  if (pct <= 100.5) return "text-lime-600 dark:text-lime-300";
  if (pct <= 101) return "text-amber-600 dark:text-amber-300";
  return "text-orange-500 dark:text-orange-400";
}

type IndexCar = CommunityCarIndex["cars"][number];
type IndexCell = IndexCar["cells"][number];

/** Voiture la plus rapide sur la colonne `i` (sa case à 100 %). */
function leaderOf(cars: IndexCar[], i: number): string | null {
  let best: IndexCar | null = null;
  for (const c of cars) if (c.cells[i] && (!best || c.cells[i]!.pct < best.cells[i]!.pct)) best = c;
  return best?.car_model ?? null;
}

/** Nombre de tracés où la voiture est la plus rapide. */
const winsOf = (c: IndexCar) => c.cells.filter((x) => x && x.pct <= 100.005).length;

/** Meilleur tour d'une voiture sur un tracé ; un clic ouvre le classement communautaire du combo. */
function BestLink({ best, track, course, carClass }: { best?: number; track: string; course: string; carClass: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (!best) return <span className="text-right font-mono text-muted-foreground/50">—</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigate(communityComboHref(track, course, carClass));
      }}
      title={t("insights.hBestTip")}
      className="justify-self-end rounded px-1 font-mono font-semibold text-primary underline-offset-2 hover:bg-primary/10 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {formatTime(best)}
    </button>
  );
}

/** Ligne d'intitulés d'une liste en grille (même look que les en-têtes de tableau). */
function ListHead({ grid, labels }: { grid: string; labels: { text: string; align?: "left" | "right" | "center"; tip?: string }[] }) {
  return (
    <div
      className={cn(
        "grid items-end gap-3 rounded-md border-b border-primary/30 bg-primary/15 px-1.5 py-1 text-micro font-semibold uppercase tracking-wide text-yellow-900 dark:bg-primary/10 dark:text-yellow-100 contrast:bg-rail contrast:text-xs contrast:normal-case contrast:tracking-normal contrast:text-foreground",
        grid,
      )}
    >
      {labels.map((l, i) => (
        <span key={i} title={l.tip} className={cn(l.align === "right" ? "text-right" : l.align === "center" ? "text-center" : "text-left")}>
          {l.text}
        </span>
      ))}
    </div>
  );
}

const RANK_GRID = "grid-cols-[1.5rem_minmax(0,14rem)_minmax(0,1fr)_4.5rem]";
const LAYOUT_GRID = "grid-cols-[1.5rem_minmax(0,13rem)_minmax(0,1fr)_5.5rem_5rem_5.5rem]";
const DETAIL_GRID = "grid-cols-[minmax(0,16rem)_3.5rem_minmax(0,1fr)_5.5rem_5rem_5.5rem]";

/** Barre horizontale d'un écart (0 = la plus rapide, à gauche). Une seule teinte : la longueur porte l'écart. */
function GapBar({ gap, max }: { gap: number; max: number }) {
  const w = max > 0 ? Math.max(gap > 0.005 ? 2 : 0, (gap / max) * 100) : 0;
  return (
    <div className="relative h-2.5 w-full rounded-full bg-muted/60">
      <div className="absolute inset-y-0 left-0 rounded-full bg-sky-500/70 dark:bg-sky-400/60" style={{ width: `${w}%` }} />
    </div>
  );
}

/** Chiffres clés de la classe : la plus rapide, la plus souvent devant, l'étendue. */
function OverviewTiles({ cars, layouts }: { cars: IndexCar[]; layouts: number }) {
  const { t } = useTranslation();
  const first = cars[0];
  const second = cars[1];
  const winner = [...cars].sort((a, b) => winsOf(b) - winsOf(a) || a.avg_pct - b.avg_pct)[0];
  const allRound = [...cars].filter((c) => c.tracks >= Math.max(2, layouts / 2)).sort((a, b) => a.worst_pct - b.worst_pct)[0];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Tile
        label={t("insights.tileFastest")}
        value={first.car_model}
        sub={second ? t("insights.tileFastestSub", { gap: (second.avg_pct - first.avg_pct).toFixed(2), car: second.car_model }) : undefined}
        icon={Trophy}
      />
      <Tile
        label={t("insights.tileWins")}
        value={winner.car_model}
        sub={t("insights.tileWinsSub", { count: winsOf(winner), total: layouts })}
        icon={Flag}
      />
      {allRound && (
        <Tile
          label={t("insights.tileAllRound")}
          value={allRound.car_model}
          sub={t("insights.tileAllRoundSub", { gap: (allRound.worst_pct - 100).toFixed(2) })}
          icon={Target}
        />
      )}
      <Tile
        label={t("insights.tileCompared")}
        value={String(layouts)}
        sub={t("insights.tileComparedSub", { count: cars.length })}
        icon={Route}
      />
    </div>
  );
}

/** Classement de la classe : écart moyen de chaque voiture à la plus rapide, en barres. */
function CarRanking({
  cars,
  layouts,
  onCar,
  header,
}: {
  cars: IndexCar[];
  layouts: number;
  /** Clic sur une voiture : la page se filtre dessus. */
  onCar: (car: string) => void;
  /** En-tête à la place du titre par défaut (vue toutes classes). */
  header?: ReactNode;
}) {
  const { t } = useTranslation();
  const max = Math.max(...cars.map((c) => c.avg_pct - 100), 0.01);
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        {header ?? (
          <div>
            <h3 className="text-sm font-semibold">{t("insights.rankingTitle")}</h3>
            <p className="text-xs text-muted-foreground">{t("insights.rankingDesc")}</p>
          </div>
        )}
        <ListHead
          grid={RANK_GRID}
          labels={[
            { text: "#", align: "right" },
            { text: t("insights.car") },
            { text: t("insights.hBar") },
            { text: t("insights.avg"), align: "right", tip: t("insights.avgTip") },
          ]}
        />
        <ol className="space-y-1">
          {cars.map((c, i) => (
            <li
              key={c.car_model}
              role="button"
              tabIndex={0}
              onClick={() => onCar(c.car_model)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onCar(c.car_model))}
              className={cn(RANK_GRID, "grid cursor-pointer items-center gap-3 rounded-md px-1.5 py-1.5 text-xs hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
              title={`${t("insights.carClick")} · ${t("insights.coverage", { count: c.tracks, total: layouts })} · ${t("insights.worst")} ${fmtGapPct(c.worst_pct, t("insights.fastest"))}`}
            >
              <span className={cn("text-right font-mono font-bold", i === 0 ? "text-primary" : "text-muted-foreground")}>{i + 1}</span>
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium">
                  <CarLogo carName={c.car_model} className="h-3.5 w-5 shrink-0 object-contain" />
                  <span className="truncate">{c.car_model}</span>
                </span>
                <span className="block pl-7 text-[11px] text-muted-foreground">
                  {winsOf(c) > 0 ? t("insights.winsCount", { count: winsOf(c) }) + " · " : ""}
                  {t("insights.coverage", { count: c.tracks, total: layouts })}
                </span>
              </span>
              <GapBar gap={c.avg_pct - 100} max={max} />
              <span className={cn("text-right font-mono font-semibold", i === 0 && "text-emerald-600 dark:text-emerald-400")}>
                {fmtGapPct(c.avg_pct, t("insights.fastest"))}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** Proposition de combos : chaque tracé comparé, avec sa voiture la plus rapide ; un clic l'ouvre. */
function ComboPicker({
  layouts,
  current,
  onPick,
}: {
  layouts: { track: string; track_course: string; cars: number; leader: string | null }[];
  /** Tracé affiché (surligné dans la liste). */
  current?: { track: string; track_course: string };
  onPick: (l: { track: string; track_course: string }) => void;
}) {
  const { t } = useTranslation();
  const list = [...layouts].sort((a, b) => b.cars - a.cars || a.track.localeCompare(b.track));
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div>
          <h3 className="text-sm font-semibold">{t("insights.pickTitle")}</h3>
          <p className="text-xs text-muted-foreground">{t("insights.pickDesc")}</p>
        </div>
        <ul className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
          {list.map((l) => (
            <li key={`${l.track}|${l.track_course}`}>
              <button
                type="button"
                onClick={() => onPick(l)}
                aria-current={current && matches(l, current.track, current.track_course) ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-primary/5",
                  current && matches(l, current.track, current.track_course) && "border-primary/50 bg-primary/10 font-semibold",
                )}
              >
                <TrackFlag track={l.track} className="h-3 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{layoutName(l)}</span>
                  {l.track_course !== l.track && <span className="block truncate text-[11px] text-muted-foreground">{l.track}</span>}
                </span>
                {l.leader && (
                  <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground" title={t("insights.pickLeader")}>
                    <Trophy className="h-3 w-3 text-primary" />
                    <CarLogo carName={l.leader} className="h-3 w-4 object-contain" />
                    <span className="max-w-[120px] truncate">{l.leader}</span>
                  </span>
                )}
                <span className="w-14 shrink-0 text-right text-[11px] text-muted-foreground">{t("insights.carsCount", { count: l.cars })}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Un tracé : les voitures de la plus rapide à la plus lente, temps (médiane de tous leurs pilotes) et écart. */
function LayoutRanking({
  layout,
  cars,
  onCar,
  highlight,
  carClass,
  linkClass,
}: {
  layout: { track: string; track_course: string };
  cars: { car: string; cell: IndexCell }[];
  onCar: (car: string) => void;
  /** Classe du tracé (lien du meilleur temps vers le classement du combo). */
  linkClass: string;
  /** Voiture filtrée : sa ligne ressort. */
  highlight?: string;
  /** Vue toutes classes : la classe du tableau, en tête. */
  carClass?: string;
}) {
  const { t } = useTranslation();
  const rows = cars.filter((c): c is { car: string; cell: NonNullable<IndexCell> } => !!c.cell).sort((a, b) => a.cell.time - b.cell.time);
  if (!rows.length) return null;
  const best = rows[0].cell.time;
  const max = Math.max(...rows.map((r) => r.cell.time - best), 0.001);
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 bg-primary/30 px-3 py-1.5 dark:bg-primary/25 contrast:border-b contrast:border-border contrast:bg-secondary">
        {carClass && <ClassBadge carClass={carClass} size="sm" />}
        <TrackFlag track={layout.track} className="h-3.5 w-auto rounded-[2px] shadow-sm ring-1 ring-black/20" />
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-yellow-700 dark:text-yellow-300 contrast:normal-case contrast:tracking-normal contrast:text-foreground">
          {layoutName(layout)}
        </span>
        {layout.track_course !== layout.track && <span className="truncate text-[11px] text-muted-foreground">{layout.track}</span>}
      </div>
      <div className="p-3 pb-0">
        <ListHead
          grid={LAYOUT_GRID}
          labels={[
            { text: "#", align: "right" },
            { text: t("insights.car") },
            { text: t("insights.hBar") },
            { text: t("insights.hBest"), align: "right", tip: t("insights.hBestTip") },
            { text: t("insights.hTime"), align: "right", tip: t("insights.hTimeTip") },
            { text: t("insights.hGap"), align: "right" },
          ]}
        />
      </div>
      <ol className="space-y-0.5 p-3 pt-1">
        {rows.map((r, i) => {
          const gap = r.cell.time - best;
          return (
            <li
              key={r.car}
              role="button"
              tabIndex={0}
              onClick={() => onCar(r.car)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onCar(r.car))}
              className={cn(
                LAYOUT_GRID,
                "grid cursor-pointer items-center gap-3 rounded-md px-1.5 py-1.5 text-xs hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                highlight === r.car && "bg-primary/10 font-semibold ring-1 ring-inset ring-primary/40",
              )}
              title={t("insights.carClick")}
            >
              <span className={cn("text-right font-mono font-bold", i === 0 ? "text-primary" : "text-muted-foreground")}>{i + 1}</span>
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium">
                  <CarLogo carName={r.car} className="h-3.5 w-5 shrink-0 object-contain" />
                  <span className="truncate">{r.car}</span>
                </span>
                <span className={cn("block pl-7 text-[11px]", r.cell.drivers < 3 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                  {t("insights.drivers", { count: r.cell.drivers })}
                  {r.cell.drivers < 3 && ` · ${t("insights.fragile")}`}
                </span>
              </span>
              <GapBar gap={gap} max={max} />
              <BestLink best={r.cell.best} track={layout.track} course={layout.track_course} carClass={linkClass} />
              <span className="text-right font-mono">{formatTime(r.cell.time)}</span>
              <span className={cn("text-right font-mono font-semibold", i === 0 && "text-emerald-600 dark:text-emerald-400")}>
                {i === 0 ? t("insights.fastest") : `+${gap.toFixed(3)} s`}
                {i > 0 && <span className="block text-[10px] font-normal text-muted-foreground">+{(r.cell.pct - 100).toFixed(2)} %</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/** Classe monotype : un message, puis le meilleur temps de la communauté par tracé. */
function SingleCarTable({ rows }: { rows: PublicCombo[] }) {
  const { t } = useTranslation();
  const cars = [...new Set(rows.map((r) => r.best_car).filter(Boolean))];
  return (
    <>
      <p className="flex items-start gap-2 border-b border-border/60 bg-sky-500/[0.06] px-3 py-2.5 text-xs">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
        <span>{t("insights.carsSingle", { car: cars.join(", ") || "—" })}</span>
      </p>
      {rows.length === 0 ? (
        <Empty text={t("insights.carsEmpty")} />
      ) : (
        <div className="overflow-x-auto">
          <Table className="w-full table-fixed text-xs contrast:text-sm">
            <colgroup>
              <col />
              <col className="w-[200px]" />
              <col className="w-[220px]" />
              <col className="w-[110px]" />
              <col className="w-[170px]" />
              <col className="w-[80px]" />
              <col className="w-[70px]" />
            </colgroup>
            <TableHeader className={HEADER}>
              <TableRow className="border-primary/40">
                <TableHead className={cn(HEAD, "text-left")}>{t("sessions.fCircuit")}</TableHead>
                <TableHead className={cn(HEAD, "text-left")}>{t("insights.layout")}</TableHead>
                <TableHead className={cn(HEAD, "text-left")}>{t("insights.car")}</TableHead>
                <TableHead className={cn(HEAD, "text-right contrast:bg-transparent", PERF_HEAD, GROUP_SEP)}>{t("leaderboard.colRecord")}</TableHead>
                <TableHead className={cn(HEAD, "text-left contrast:bg-transparent", PERF_HEAD)}>{t("leaderboard.colLeader")}</TableHead>
                <TableHead className={cn(HEAD, "text-right")}>{t("insights.measured")}</TableHead>
                <TableHead className={cn(HEAD, "text-right")}>{t("leaderboard.colVersion")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={`${r.track}|${r.track_course}`} className={zebra(i)}>
                  <TableCell className={cn(CELL, "truncate")}>
                    <span className="inline-flex items-center gap-2 font-medium">
                      <TrackFlag track={r.track} className="h-3 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />
                      {r.track}
                    </span>
                  </TableCell>
                  <TableCell className={cn(CELL, "truncate text-muted-foreground")} title={r.track_course}>
                    {r.track_course}
                  </TableCell>
                  <TableCell className={cn(CELL, "truncate")} title={r.best_car}>
                    <span className="inline-flex items-center gap-2">
                      <CarLogo carName={r.best_car} className="h-3.5 w-5 shrink-0 object-contain" />
                      {r.best_car}
                    </span>
                  </TableCell>
                  <TableCell className={cn(CELL, "text-right font-mono font-bold text-emerald-500", PERF_CELL, GROUP_SEP)}>{formatTime(r.best)}</TableCell>
                  <TableCell className={cn(CELL, "truncate", PERF_CELL)}>{driverLabel(r.best_driver, t)}</TableCell>
                  <TableCell className={cn(CELL, "text-right font-mono", r.drivers < 3 && "text-muted-foreground")}>{r.drivers}</TableCell>
                  <TableCell className={cn(CELL, "text-right font-mono text-muted-foreground")}>{r.version}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

/** Vue filtrée d'un index : colonnes (tracés) retenues, moyenne et pire recalculés dessus. */
function filterIndex(data: CommunityCarIndex, fTrack: string, fCourse: string) {
  const cols = data.layouts.map((_, i) => i).filter((i) => matches(data.layouts[i], fTrack, fCourse));
  const cars = data.cars
    .map((c) => {
      const cells = cols.map((i) => c.cells[i] ?? null);
      const pcts = cells.filter((x): x is NonNullable<typeof x> => x != null).map((x) => x.pct);
      if (!pcts.length) return null;
      return { ...c, cells, avg_pct: pcts.reduce((a, b) => a + b, 0) / pcts.length, worst_pct: Math.max(...pcts), tracks: pcts.length };
    })
    .filter((c): c is NonNullable<typeof c> => c != null)
    .sort((a, b) => a.avg_pct - b.avg_pct || b.tracks - a.tracks);
  return { layouts: cols.map((i) => data.layouts[i]), cars };
}

type IndexView = ReturnType<typeof filterIndex>;

/** Tableau complet (toutes les voitures × tous les tracés), replié par défaut. */
function CarMatrix({ view }: { view: IndexView }) {
  const { t } = useTranslation();
  return (
      <div className="overflow-x-auto">
        <Table className="w-full text-xs contrast:text-sm">
          <TableHeader className={HEADER}>
            <TableRow className="border-primary/40">
              <TableHead className={cn(HEAD, "sticky left-0 z-10 bg-card text-left")}>{t("insights.car")}</TableHead>
              <TableHead className={cn(HEAD, "text-right contrast:bg-transparent", PERF_HEAD, GROUP_SEP)} title={t("insights.avgTip")}>
                {t("insights.avg")}
              </TableHead>
              <TableHead className={cn(HEAD, "text-right contrast:bg-transparent", PERF_HEAD)} title={t("insights.worstTip")}>
                {t("insights.worst")}
              </TableHead>
              {view.layouts.map((l, i) => (
                <TableHead
                  key={`${l.track}|${l.track_course}`}
                  className={cn(HEAD, "text-right", i === 0 && GROUP_SEP)}
                  title={l.track_course !== l.track ? `${l.track} — ${l.track_course}` : l.track}
                >
                  {/* Nom complet sur deux lignes au plus (plus de « Autodromo E… »). */}
                  <span className="ml-auto flex min-w-[96px] max-w-[130px] items-start justify-end gap-1 whitespace-normal text-right leading-tight">
                    <TrackFlag track={l.track} className="mt-px h-2.5 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />
                    <span className="line-clamp-2">{layoutName(l)}</span>
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.cars.map((c, r) => (
              <TableRow key={c.car_model} className={zebra(r)}>
                <TableCell className={cn(CELL, "sticky left-0 z-10 whitespace-nowrap bg-card")}>
                  <span className="inline-flex items-center gap-2 font-medium">
                    <CarLogo carName={c.car_model} className="h-3.5 w-5 shrink-0 object-contain" />
                    {c.car_model}
                  </span>
                </TableCell>
                <TableCell className={cn(CELL, "whitespace-nowrap text-right font-mono font-bold", pctTone(c.avg_pct), PERF_CELL, GROUP_SEP)}>
                  {fmtGapPct(c.avg_pct, t("insights.fastest"))}
                </TableCell>
                <TableCell className={cn(CELL, "whitespace-nowrap text-right font-mono text-muted-foreground", PERF_CELL)}>
                  {fmtGapPct(c.worst_pct, t("insights.fastest"))}
                </TableCell>
                {c.cells.map((cell, i) => (
                  <TableCell
                    key={i}
                    className={cn(CELL, "whitespace-nowrap text-right font-mono", cell ? pctTone(cell.pct) : "text-muted-foreground/40", i === 0 && GROUP_SEP)}
                    title={cell ? `${formatTime(cell.time)} · ${t("insights.drivers", { count: cell.drivers })}` : ""}
                  >
                    {cell ? fmtGapPct(cell.pct, t("insights.fastest")) : "—"}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
  );
}

/** Fiche d'une voiture : sa place dans la classe et son écart sur chaque tracé ; un tracé se clique. */
function CarDetail({
  car,
  carClass,
  view,
  onLayout,
}: {
  car: string;
  carClass: string;
  view: IndexView;
  onLayout: (l: { track: string; track_course: string }) => void;
}) {
  const { t } = useTranslation();
  const rank = view.cars.findIndex((c) => c.car_model === car);
  const me = view.cars[rank];
  if (!me)
    return (
      <Card>
        <Empty text={t("insights.carsEmpty")} />
      </Card>
    );
  // Chaque tracé où la voiture a un temps : sa place parmi les voitures du tracé et son écart.
  const rows = view.layouts
    .map((l, i) => {
      const cell = me.cells[i];
      if (!cell) return null;
      const field = view.cars.filter((c) => c.cells[i]).map((c) => c.cells[i]!.pct).sort((a, b) => a - b);
      return { l, cell, pos: field.indexOf(cell.pct) + 1, of: field.length };
    })
    .filter((r): r is NonNullable<typeof r> => r != null)
    .sort((a, b) => a.cell.pct - b.cell.pct);
  const max = Math.max(...rows.map((r) => r.cell.pct - 100), 0.01);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label={t("insights.tileRank")} value={`${rank + 1} / ${view.cars.length}`} sub={carClass} icon={Trophy} />
        <Tile label={t("insights.avg")} value={fmtGapPct(me.avg_pct, t("insights.fastest"))} sub={t("insights.avgTip")} icon={Target} />
        <Tile
          label={t("insights.tileCarWins")}
          value={String(winsOf(me))}
          sub={t("insights.coverage", { count: me.tracks, total: view.layouts.length })}
          icon={Flag}
        />
        <Tile
          label={t("insights.worst")}
          value={fmtGapPct(me.worst_pct, t("insights.fastest"))}
          sub={rows.length ? layoutName(rows[rows.length - 1].l) : undefined}
          icon={Route}
        />
      </div>
      <Card>
        <CardContent className="space-y-3 p-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <CarLogo carName={car} className="h-4 w-6 object-contain" />
              {t("insights.carLayoutsTitle", { car })}
            </h3>
            <p className="text-xs text-muted-foreground">{t("insights.carLayoutsDesc")}</p>
          </div>
          <ListHead
            grid={DETAIL_GRID}
            labels={[
              { text: t("insights.layout") },
              { text: t("insights.hPlace"), align: "center", tip: t("insights.hPlaceTip") },
              { text: t("insights.hBar") },
              { text: t("insights.hBest"), align: "right", tip: t("insights.hBestTip") },
              { text: t("insights.hTime"), align: "right", tip: t("insights.hTimeTip") },
              { text: t("insights.hGap"), align: "right" },
            ]}
          />
          <ol className="space-y-0.5">
            {rows.map((r) => (
              <li
                key={`${r.l.track}|${r.l.track_course}`}
                role="button"
                tabIndex={0}
                onClick={() => onLayout(r.l)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onLayout(r.l))}
                className={cn(DETAIL_GRID, "grid cursor-pointer items-center gap-3 rounded-md px-1.5 py-1.5 text-xs hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
                title={`${t("insights.layoutClick")} · ${t("insights.drivers", { count: r.cell.drivers })}`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <TrackFlag track={r.l.track} className="h-3 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{layoutName(r.l)}</span>
                    {r.l.track_course !== r.l.track && <span className="block truncate text-[11px] text-muted-foreground">{r.l.track}</span>}
                  </span>
                </span>
                <span className={cn("text-center font-mono font-bold", r.pos === 1 ? "text-primary" : "text-muted-foreground")}>
                  {r.pos}/{r.of}
                </span>
                <GapBar gap={r.cell.pct - 100} max={max} />
                <BestLink best={r.cell.best} track={r.l.track} course={r.l.track_course} carClass={carClass} />
                <span className="text-right font-mono">{formatTime(r.cell.time)}</span>
                <span className={cn("text-right font-mono font-semibold", r.pos === 1 && "text-emerald-600 dark:text-emerald-400")}>
                  {fmtGapPct(r.cell.pct, t("insights.fastest"))}
                </span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </>
  );
}

export function CarIndexTab() {
  const { t } = useTranslation();
  const allCombos = useCommunityCombos();
  const classes = useMemo(() => classesOf(allCombos), [allCombos]);
  // Par défaut : toutes les classes (« »).
  const [cls, setCls] = useState("");
  const [fTrack, setFTrack] = useState("");
  const [fCourse, setFCourse] = useState("");
  const [fCar, setFCar] = useState("");
  const [index, setIndex] = useState<Record<string, CommunityCarIndex>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showTable, setShowTable] = useState(false);

  // L'index de chaque classe, chargé une fois (la vue toutes classes les montre côte à côte).
  useEffect(() => {
    if (!classes.length) return;
    let live = true;
    setBusy(true);
    setError("");
    Promise.all(classes.map((c) => community.get<CommunityCarIndex>("cars", { class: c }).then((d) => [c, d] as const)))
      .then((rows) => live && setIndex(Object.fromEntries(rows.filter((r): r is readonly [string, CommunityCarIndex] => r[1] != null))))
      .catch((e) => live && setError(String(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [classes]);

  const views = useMemo(() => {
    const out: Record<string, IndexView> = {};
    for (const [c, d] of Object.entries(index)) out[c] = filterIndex(d, fTrack, fCourse);
    return out;
  }, [index, fTrack, fCourse]);

  // Classe d'une voiture (filtre Voiture choisi en vue toutes classes).
  const carClass = fCar ? cls || (Object.values(index).find((d) => d.cars.some((c) => c.car_model === fCar))?.car_class ?? "") : "";
  const shownClasses = cls ? [cls] : classes.filter((c) => index[c]);

  // Classe monotype (LMP2…) : l'API ne garde que les tracés à deux modèles ou plus.
  const singleOf = (c: string) => {
    const rows = allCombos.filter((x) => x.car_class === c);
    return index[c] && index[c].cars.length === 0 && rows.length ? rows : null;
  };
  const single = cls ? singleOf(cls) : null;
  const singleRows = (single ?? [])
    .filter((c) => matches(c, fTrack, fCourse))
    .sort((a, b) => a.track.localeCompare(b.track) || a.track_course.localeCompare(b.track_course));

  // Listes des filtres : circuits et voitures de la classe choisie (ou de toutes).
  const opts = trackOptions(cls ? (single ?? index[cls]?.layouts ?? []) : Object.values(index).flatMap((d) => d.layouts), fTrack);
  const carOptions = useMemo(() => {
    const group = (c: string) => ({
      label: c,
      options: (index[c]?.cars ?? [])
        .map((x) => x.car_model)
        .sort((a, b) => a.localeCompare(b))
        .map((v) => ({ value: v, label: v })),
    });
    const groups = (cls ? [cls] : classes).map(group).filter((g) => g.options.length);
    return [{ value: "", label: t("sessions.allCars") }, ...(cls ? groups.flatMap((g) => g.options) : groups)];
  }, [index, cls, classes, t]);

  // Liste « Choisir un tracé » d'une classe : tous ses tracés, quel que soit le filtre.
  const pickListOf = (c: string) =>
    (index[c]?.layouts ?? []).map((l, i) => ({
      ...l,
      cars: (index[c]?.cars ?? []).filter((x) => x.cells[i]).length,
      leader: leaderOf(index[c]?.cars ?? [], i),
    }));
  // Clic sur un tracé (fiche voiture, liste) : filtre circuit + tracé ; la voiture reste
  // filtrée et ressort dans le classement du tracé.
  const pickLayout = (l: { track: string; track_course: string }) => {
    setFTrack(l.track);
    setFCourse(l.track_course);
  };
  // Clic sur une voiture : sa fiche (la classe suit, en vue toutes classes) ; le filtre
  // circuit est levé pour montrer tous ses tracés.
  const pickCar = (car: string, c?: string) => {
    if (c && !cls) setCls(c);
    setFTrack("");
    setFCourse("");
    setFCar(car);
  };
  const hasFilters = !!(cls || fTrack || fCourse || fCar);
  const clearAll = () => {
    setCls("");
    setFTrack("");
    setFCourse("");
    setFCar("");
  };

  const body = () => {
    if (busy || (!Object.keys(index).length && !error))
      return (
        <Card>
          <Busy />
        </Card>
      );
    const empty = (
      <Card>
        <Empty text={t("insights.carsEmpty")} />
      </Card>
    );
    if (single) {
      return (
        <Card className="overflow-hidden">
          <SingleCarTable rows={singleRows} />
        </Card>
      );
    }
    // Circuit choisi : le classement de chaque tracé, classe par classe (la voiture filtrée ressort).
    if (fTrack) {
      const blocks = (carClass ? [carClass] : shownClasses).flatMap((c) =>
        (views[c]?.layouts ?? []).map((l, i) => ({ c, l, cars: views[c].cars.map((x) => ({ car: x.car_model, cell: x.cells[i] })) })),
      );
      if (!blocks.length) return empty;
      if (cls && blocks.length === 1) {
        // Un seul tracé : son classement, et la liste pour passer à un autre combo.
        return (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <LayoutRanking layout={blocks[0].l} cars={blocks[0].cars} linkClass={blocks[0].c} highlight={fCar} onCar={(car) => pickCar(car)} />
            <ComboPicker layouts={pickListOf(cls)} current={blocks[0].l} onPick={pickLayout} />
          </div>
        );
      }
      return (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {blocks.map((b) => (
            <LayoutRanking
              key={`${b.c}|${b.l.track}|${b.l.track_course}`}
              layout={b.l}
              cars={b.cars}
              highlight={fCar}
              carClass={cls ? undefined : b.c}
              linkClass={b.c}
              onCar={(car) => pickCar(car, b.c)}
            />
          ))}
        </div>
      );
    }
    // Voiture choisie : sa fiche, tous ses tracés.
    if (fCar) return carClass && views[carClass] ? <CarDetail car={fCar} carClass={carClass} view={views[carClass]} onLayout={pickLayout} /> : empty;
    // Une classe : chiffres clés, classement, choix d'un tracé, tableau complet replié.
    if (cls) {
      const view = views[cls];
      if (!view || !view.cars.length) return empty;
      return (
        <>
          <OverviewTiles cars={view.cars} layouts={view.layouts.length} />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <CarRanking cars={view.cars} layouts={view.layouts.length} onCar={(car) => pickCar(car)} />
            <ComboPicker layouts={pickListOf(cls)} onPick={pickLayout} />
          </div>
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTable(!showTable)}
              aria-expanded={showTable}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            >
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !showTable && "-rotate-90")} />
              {t(showTable ? "insights.hideTable" : "insights.showTable")}
            </button>
            {showTable && (
              <>
                <p className="border-t border-border/60 px-3 py-2 text-[11px] text-muted-foreground">{t("insights.carsNote")}</p>
                <CarMatrix view={view} />
              </>
            )}
          </Card>
        </>
      );
    }
    // Toutes les classes : le classement de chacune, l'une sous l'autre (ordre des classes) ;
    // une classe ou une voiture se clique.
    return (
      <div className="flex flex-col gap-4">
        {shownClasses.map((c) => {
          const view = views[c];
          const mono = singleOf(c);
          const head = (
            <div className="flex items-center gap-2">
              <ClassBadge carClass={c} size="sm" />
              <span className="text-xs text-muted-foreground">
                {mono || !view?.cars.length
                  ? t("insights.classSingle")
                  : `${t("insights.coverageLayouts", { count: view.layouts.length })} · ${t("insights.carsCount", { count: view.cars.length })}`}
              </span>
              <Button variant="ghost" size="sm" className="ml-auto h-6 gap-1 px-2 text-[11px]" onClick={() => setCls(c)}>
                {t("insights.openClass")} <ChevronRight className="h-3 w-3" />
              </Button>
            </div>
          );
          if (mono || !view?.cars.length)
            return (
              <Card key={c}>
                <CardContent className="p-4">{head}</CardContent>
              </Card>
            );
          return <CarRanking key={c} cars={view.cars} layouts={view.layouts.length} onCar={(car) => pickCar(car, c)} header={head} />;
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Banner title={t("insights.carsTitle")} desc={t("insights.carsDesc")} />
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-3">
          <FilterField
            icon={Tag}
            label={t("sessions.fClass")}
            value={cls}
            onChange={(v) => {
              setCls(v);
              setFTrack("");
              setFCourse("");
              setFCar("");
            }}
            options={[{ value: "", label: t("sessions.allClasses") }, ...classes.map((c) => ({ value: c, label: c }))]}
          />
          <TrackFilters opts={opts} fTrack={fTrack} fCourse={fCourse} setFTrack={setFTrack} setFCourse={setFCourse} />
          {!single && <FilterField icon={Car} label={t("sessions.fCar")} value={fCar} onChange={setFCar} className="max-w-[280px]" options={carOptions} />}
          {hasFilters && (
            <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs text-muted-foreground" onClick={clearAll}>
              <X className="h-3.5 w-3.5" /> {t("sessions.clearFilters")}
            </Button>
          )}
        </CardContent>
      </Card>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {body()}
    </div>
  );
}

/** Médiane d'une liste pondérée (valeur, poids). */
function weightedMedian(items: { v: number; w: number }[]): number | null {
  const s = items.filter((x) => x.w > 0).sort((a, b) => a.v - b.v);
  const total = s.reduce((a, x) => a + x.w, 0);
  if (!total) return null;
  let acc = 0;
  for (const x of s) {
    acc += x.w;
    if (acc >= total / 2) return x.v;
  }
  return s[s.length - 1].v;
}

export function PatchTab() {
  const { t } = useTranslation();
  const allCombos = useCommunityCombos();
  const classes = useMemo(() => classesOf(allCombos), [allCombos]);
  const [cls, setCls] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [fTrack, setFTrack] = useState("");
  const [fCourse, setFCourse] = useState("");
  const [data, setData] = useState<CommunityPatchEffect | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setBusy(true);
    setError("");
    const q: Record<string, string> = {};
    if (cls) q.class = cls;
    if (from) q.from = from;
    if (to) q.to = to;
    community
      .get<CommunityPatchEffect>("patch", q)
      .then(setData)
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  }, [cls, from, to]);

  const versions = data?.versions ?? [];
  const fmtDelta = (d: number | null) => (d == null ? "—" : `${d > 0 ? "+" : ""}${d.toFixed(3)} s`);
  const fmtPct = (p: number | null) => (p == null ? "—" : `${p > 0 ? "+" : ""}${p.toFixed(2)} %`);
  const opts = useMemo(() => trackOptions(data?.combos ?? [], fTrack), [data, fTrack]);
  const combos = useMemo(() => (data?.combos ?? []).filter((c) => matches(c, fTrack, fCourse)), [data, fTrack, fCourse]);
  // Circuit / tracé choisi : l'API ne donne que les médianes par combo ; la synthèse devient
  // la médiane de ces médianes pondérée par le nombre de pilotes (approchée).
  const filtered = !!fTrack || !!fCourse;
  const summary = filtered
    ? {
        delta: weightedMedian(combos.map((c) => ({ v: c.median_delta, w: c.drivers }))),
        pct: weightedMedian(combos.map((c) => ({ v: c.median_pct, w: c.drivers }))),
        pairs: combos.reduce((a, c) => a + c.drivers, 0),
      }
    : { delta: data?.median_delta ?? null, pct: data?.median_pct ?? null, pairs: data?.pairs ?? 0 };

  return (
    <div className="flex flex-col gap-4">
      <Banner title={t("insights.patchTitle")} desc={t("insights.patchDesc")} />
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-3">
          <FilterField
            icon={Package}
            label={t("insights.from")}
            value={from || data?.from || ""}
            onChange={setFrom}
            options={versions.map((v) => ({ value: v, label: v }))}
          />
          <FilterField
            icon={Package}
            label={t("insights.to")}
            value={to || data?.to || ""}
            onChange={setTo}
            options={versions.map((v) => ({ value: v, label: v }))}
          />
          <FilterField
            icon={Tag}
            label={t("sessions.fClass")}
            value={cls}
            onChange={setCls}
            options={[{ value: "", label: t("sessions.allClasses") }, ...classes.map((c) => ({ value: c, label: c }))]}
          />
          <TrackFilters opts={opts} fTrack={fTrack} fCourse={fCourse} setFTrack={setFTrack} setFCourse={setFCourse} />
          {(cls || filtered) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs text-muted-foreground"
              onClick={() => {
                setCls("");
                setFTrack("");
                setFCourse("");
              }}
            >
              <X className="h-3.5 w-3.5" /> {t("sessions.clearFilters")}
            </Button>
          )}
        </CardContent>
      </Card>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {busy ? (
        <Busy />
      ) : !data || data.pairs === 0 || combos.length === 0 ? (
        <Card>
          <Empty text={t("insights.patchEmpty")} />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap gap-6 rounded-lg border border-border bg-card p-3 text-sm">
            <div>
              <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("insights.median")}</p>
              <p className={cn("text-2xl font-bold tabular-nums", (summary.delta ?? 0) <= 0 ? "text-emerald-500" : "text-orange-500")}>
                {fmtDelta(summary.delta)}
              </p>
              <p className="text-xs text-muted-foreground">{fmtPct(summary.pct)}</p>
            </div>
            <div>
              <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("insights.measured")}</p>
              <p className="text-2xl font-bold tabular-nums">{filtered ? "—" : data.drivers}</p>
              <p className="text-xs text-muted-foreground">{t("insights.pairs", { count: summary.pairs })}</p>
            </div>
          </div>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="w-full table-fixed text-xs contrast:text-sm">
                <colgroup>
                  <col />
                  <col className="w-[200px]" />
                  <col className="w-[90px]" />
                  <col className="w-[120px]" />
                  <col className="w-[100px]" />
                  <col className="w-[120px]" />
                </colgroup>
                <TableHeader className={HEADER}>
                  <TableRow className="border-primary/40">
                    <TableHead className={cn(HEAD, "text-left")}>{t("sessions.fCircuit")}</TableHead>
                    <TableHead className={cn(HEAD, "text-left")}>{t("insights.layout")}</TableHead>
                    <TableHead className={cn(HEAD, "text-left")}>{t("leaderboard.colClass")}</TableHead>
                    <TableHead className={cn(HEAD, "text-right contrast:bg-transparent", PERF_HEAD, GROUP_SEP)}>{t("insights.median")}</TableHead>
                    <TableHead className={cn(HEAD, "text-right contrast:bg-transparent", PERF_HEAD)}>%</TableHead>
                    <TableHead className={cn(HEAD, "text-right")}>{t("insights.measured")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {combos.map((c, i) => (
                    <TableRow key={`${c.track}|${c.track_course}|${c.car_class}`} className={zebra(i)}>
                      <TableCell className={cn(CELL, "truncate")}>
                        <span className="inline-flex items-center gap-2 font-medium">
                          <TrackFlag track={c.track} className="h-3 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />
                          {c.track}
                        </span>
                      </TableCell>
                      <TableCell className={cn(CELL, "truncate text-muted-foreground")} title={c.track_course}>
                        {c.track_course}
                      </TableCell>
                      <TableCell className={CELL}>
                        <ClassBadge carClass={c.car_class} size="sm" />
                      </TableCell>
                      <TableCell
                        className={cn(CELL, "text-right font-mono font-bold", c.median_delta <= 0 ? "text-emerald-500" : "text-orange-500", PERF_CELL, GROUP_SEP)}
                      >
                        {fmtDelta(c.median_delta)}
                      </TableCell>
                      <TableCell className={cn(CELL, "text-right font-mono text-muted-foreground", PERF_CELL)}>{fmtPct(c.median_pct)}</TableCell>
                      <TableCell className={cn(CELL, "text-right font-mono", c.drivers < 3 && "text-muted-foreground")}>{c.drivers}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        </>
      )}
      <p className="px-1 text-[11px] text-muted-foreground">{t("insights.patchNote")}</p>
    </div>
  );
}

function driverLabel(d: CommunityPublicDriver | null, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (!d) return "—";
  return d.name ?? t("leaderboard.anonDriver", { tag: d.tag });
}

export function RivalTab() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<CommunityStatus | null>(null);
  const [data, setData] = useState<CommunityRival | null>(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = () => {
    setBusy(true);
    setError("");
    community
      .rival()
      .then(setData)
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    void community.status().then(setStatus).catch(() => setStatus(null));
    load();
  }, []);

  const toggle = async (on: boolean) => {
    setSaving(true);
    setError("");
    try {
      await community.setRival(on);
      load();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const sharing = !!status?.enabled && !!status?.registered;
  const cur = data?.current ?? null;
  const verdict = useMemo(() => {
    if (!cur || cur.points == null) return t("insights.rivalNoCommon");
    return cur.points === 3 ? t("insights.rivalWinning") : cur.points === 1 ? t("insights.rivalDraw") : t("insights.rivalLosing");
  }, [cur, t]);

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Swords className="mt-0.5 h-5 w-5 text-primary" />
            <div>
              <h3 className="font-semibold">{t("insights.rivalTitle")}</h3>
              <p className="text-xs text-muted-foreground">{t("insights.rivalDesc")}</p>
            </div>
          </div>
          {sharing && (
            <label className="flex items-center gap-2 text-sm">
              {saving && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              {t("insights.rivalJoin")}
              <Switch checked={!!data?.opted_in} disabled={saving} onCheckedChange={(v: boolean) => void toggle(v)} />
            </label>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!sharing ? (
          <Empty text={t("insights.rivalNeedsSharing")} />
        ) : busy ? (
          <Busy />
        ) : !data?.opted_in ? (
          <Empty text={t("insights.rivalOff")} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-6 rounded-md border border-border p-3">
              <div>
                <p className="text-micro uppercase tracking-widest text-muted-foreground">
                  {t("insights.rivalWeek", { from: data.week, to: data.week_end })}
                </p>
                <p className="text-lg font-semibold">{data.rival ? driverLabel(data.rival, t) : t("insights.rivalWaiting")}</p>
              </div>
              {cur && (
                <div>
                  <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("insights.rivalScore")}</p>
                  <p className="text-2xl font-bold tabular-nums">
                    {cur.wins} – {cur.losses}
                    {cur.ties > 0 && <span className="text-base text-muted-foreground"> ({t("insights.ties", { count: cur.ties })})</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">{verdict}</p>
                </div>
              )}
              <div>
                <p className="text-micro uppercase tracking-widest text-muted-foreground">{t("insights.rivalPoints")}</p>
                <p className="text-2xl font-bold tabular-nums">{data.points}</p>
              </div>
            </div>
            {cur && cur.combos.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("insights.layout")}</TableHead>
                    <TableHead>{t("leaderboard.colClass")}</TableHead>
                    <TableHead className="text-right">{t("insights.mine")}</TableHead>
                    <TableHead className="text-right">{t("insights.theirs")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cur.combos.map((c) => (
                    <TableRow key={`${c.track}|${c.track_course}|${c.car_class}`}>
                      <TableCell className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <TrackFlag track={c.track} />
                          {layoutName(c)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <ClassBadge carClass={c.car_class} />
                      </TableCell>
                      <TableCell className={cn("text-right tabular-nums", c.mine < c.theirs && "font-semibold text-emerald-400")}>{formatTime(c.mine)}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", c.theirs < c.mine && "font-semibold text-orange-400")}>{formatTime(c.theirs)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {data.history.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold">{t("insights.rivalHistory")}</p>
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  {data.history.map((h) => (
                    <li key={h.week} className="flex gap-3">
                      <span className="tabular-nums">{h.week}</span>
                      <span className="flex-1 truncate">{driverLabel(h.rival, t)}</span>
                      <span className="tabular-nums">
                        {h.wins} – {h.losses}
                      </span>
                      <span className="w-10 text-right tabular-nums">{h.points == null ? "—" : `+${h.points}`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        <p className="text-[11px] text-muted-foreground">{t("insights.rivalNote")}</p>
      </CardContent>
    </Card>
  );
}
