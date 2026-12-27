/**
 * Page « Classement » (COMMUNITY-SPEC.md §9, lot 4) : position du joueur parmi les
 * pilotes de la communauté, sur chaque combo roulé, calculée automatiquement à partir
 * de ses meilleurs tours locaux. Classements ouverts à tous : la page fonctionne même
 * si le joueur ne partage pas ses tours (il n'y apparaît simplement pas).
 */
import { fmtUnit, unitNum } from "@/lib/units";
import { classLabel, courseName, isUnofficialTrack, unofficialLast } from "@/lib/staticData";
import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router";
import { Trans, useTranslation } from "react-i18next";
import { AlertTriangle, Car, ChevronDown, ExternalLink, Eye, Flag, Globe, Loader2, Package, Route, Share2, Star, Tag, Target, Timer, Trophy, Users, X } from "lucide-react";
import { ClassBadge } from "@/components/ClassBadge";
import { gapTone } from "@/lib/gapTone";
import { CarLogo } from "@/components/CarLogo";
import { Card, CardContent } from "@/components/ui/card";
import { FilterField, trackItems } from "@/components/FilterField";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TrackFlag } from "@/components/TrackFlag";
import { Tip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Modal, ModalCard, ModalHeader } from "@/components/ui/modal";
import { openExternal } from "@/lib/widgetServer";
import { Select } from "@/components/ui/select";
import {
  community,
  isTauri,
  type CommunityCompare,
  type CommunityDetail,
  type CommunityLeaderboard,
  type CommunityPosition,
  type CommunityStats,
  type CommunityStatus,
  type MyCombo,
} from "@/lib/api";
import { cn, formatSector, formatTime } from "@/lib/utils";
import { readPersisted, usePageState, useDropStaleChoice } from "@/lib/usePageState";
import { useAppStore } from "@/stores/app";
import { TierBadge } from "@/components/TierBadge";
import { benchmarkSource, fetchBenchmarks, type PaceBenchmark } from "@/lib/ohne_speed";
import { References } from "@/routes/References";
import { CarIndexTab, PatchTab, RivalTab } from "@/routes/ClassementInsights";
import { AvatarFetch } from "@/components/CommunitySettings";
import { DriverMarks } from "@/components/DriverMarks";
import { LoadError } from "@/components/LoadError";
import { Tile } from "@/components/StatTile";
import { logError } from "@/lib/log";
import { currentTheme } from "@/stores/theme";
import { TITLE_PANEL } from "@/lib/titles";

const RANKED_MIN = 20;
/** Bloc « performance » teinté + séparateurs, comme les tableaux du tableau de bord. */
const PERF_HEAD = "bg-sky-500/10";
const PERF_CELL = "bg-sky-500/[0.06]";
const GROUP_SEP = "border-l border-border/55";
const POSITION_HEAD = "font-medium contrast:py-2.5 contrast:text-[13px] contrast:leading-snug contrast:font-semibold contrast:normal-case contrast:tracking-normal contrast:text-foreground";
/** Site unique (présentation + classements) ; les classements sont sur /classements.html. */
const SITE = "https://lmu.cparfait.ovh";

/** Pilote du record d'un combo (format du classement : nom, ou anonyme avec son repère). */
interface RecordHolder {
  name: string | null;
  tag: string;
  homonym: boolean;
  country?: string | null;
  avatar?: string | null;
}

interface Row {
  combo: MyCombo;
  pos: CommunityPosition | null;
  /** Requête serveur du combo, filtres Session / Mode / Version compris. */
  q: Record<string, string>;
  /** Détenteur du meilleur temps du combo (liste `combos` du serveur). */
  leader?: RecordHolder | null;
  /** Meilleur temps du combo (record, tous pilotes). */
  record?: number | null;
  /** Secteurs du tour record (null si le jeu ne les a pas écrits). */
  recordSectors?: [number, number, number] | null;
  /**
   * Classement où le joueur n'a pas de temps (même circuit jamais roulé) : affiché pour voir les
   * meilleurs temps de toutes les classes (`combo.car_model` = voiture du record).
   */
  other?: boolean;
}

/** Ordre des classes de l'app (SUIVI §3.6) ; une classe inconnue passe en dernier. */
const CLASS_ORDER = [/hyper/i, /lmp2.*elms/i, /lmp2/i, /lmp3/i, /gt3/i, /gte/i];
const classRank = (c: string) => {
  const i = CLASS_ORDER.findIndex((re) => re.test(c));
  return i < 0 ? CLASS_ORDER.length : i;
};

const recordKey = (track: string, course: string, cls: string) => `${track}|${course}|${cls}`;

const comboQuery = (c: MyCombo) => ({ track: c.track, course: c.track_course, class: c.car_class });
/** Page du combo sur le site (mêmes filtres) ; `me` y épingle la ligne du joueur (repère public). */
const siteUrlFor = (q: Record<string, string>, myTag?: string | null) =>
  siteLink("combo.html", { ...q, ...(myTag ? { me: myTag } : {}) });

/**
 * Lien vers une page du site, avec le thème actif de l'app (`theme`) : le site
 * l'applique aux visites venues de l'app seulement, le temps de l'onglet.
 */
const siteLink = (page: string, params: Record<string, string> = {}) =>
  `${SITE}/${page}?${new URLSearchParams({ ...params, theme: currentTheme() }).toString()}`;

/** « 1.4200 » → « 1.42 » (version majeure.mineure du serveur, cf. `gameMinor` côté serveur). */
const gameMinor = (v: string) => {
  const [major, frac = ""] = v.split(".");
  return `${Number(major)}.${frac.padEnd(2, "0").slice(0, 2)}`;
};
const compareMinor = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** Version choisie sur cette page : propre à elle (les autres pages filtrent les séances locales). */
const VERSION_KEY = "classement.version";
const VERSION_EXACT_KEY = "classement.versionExact";

/**
 * Libellé de position lisible : « Top X % » dans la moitié haute, « Derniers X % » dans
 * la moitié basse (171ᵉ / 208 = « Derniers 19 % », pas un « Top 83 % » trompeur).
 */
/** Suffixe ordinal anglais (1st, 2nd, 3rd, 4th, 11th…) ; les autres langues l'ont dans le texte. */
const enSuffix = (n: number) =>
  n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");

function standing(t: (k: string, o?: Record<string, unknown>) => string, topPct: number, rank?: number, n?: number) {
  if (rank === 1) return { label: t("leaderboard.first"), tone: "text-emerald-500" };
  // Moins de 20 pilotes : un pourcentage n'a pas de sens (« Derniers 25 % » = dernier sur 4).
  if (rank != null && n != null && n < RANKED_MIN) {
    if (rank === n) return { label: t("leaderboard.last"), tone: "text-orange-500" };
    return {
      label: t("leaderboard.nth", { n: rank, sfx: enSuffix(rank) }),
      tone: rank <= n / 2 ? "text-emerald-500" : "text-orange-500",
    };
  }
  if (topPct <= 50) return { label: t("leaderboard.top", { pct: topPct }), tone: "text-emerald-500" };
  const bottom = rank && n ? Math.max(1, Math.ceil(((n - rank + 1) / n) * 100)) : Math.max(1, 101 - topPct);
  return { label: t("leaderboard.bottom", { pct: bottom }), tone: "text-orange-500" };
}

/** Place sur la jauge : 1er = 0 % (vert, à gauche), dernier = 100 % (rouge, à droite). Seul = 1er. */
const gaugePct = (rank: number, drivers: number) => (drivers <= 1 ? 0 : ((rank - 1) / (drivers - 1)) * 100);

/** Le dégradé et les repères gardent les mêmes couleurs dans tous les thèmes. */
function Gauge({ pct }: { pct: number }) {
  return (
    <div className="relative h-2 w-36 rounded-full bg-gradient-to-r from-emerald-500 via-yellow-400 to-red-500 contrast:w-24">
      <div className="absolute -top-0.5 left-1/2 h-3 w-px bg-black/70" />
      <div
        className="absolute -top-1.5 h-5 w-1 rounded-sm bg-white shadow-[0_0_0_2px_rgba(0,0,0,0.6)]"
        style={{ left: `calc(${Math.min(100, Math.max(0, pct))}% - 2px)` }}
      />
    </div>
  );
}

function Histogram({
  detail,
  me,
  myRank,
  youLabel,
  medianLabel,
  posLabel,
}: {
  detail: CommunityDetail;
  me: number | null;
  /** Place exacte du joueur (sinon estimée d'après l'histogramme). */
  myRank?: number | null;
  youLabel: string;
  medianLabel: string;
  posLabel: string;
}) {
  const { start, width, counts } = detail.histogram;
  // B : deux rangées sous les barres, les temps puis la place au classement.
  const W = 640, H = 214, L = 30, R = 10, T = 22, B = 40;
  const hi = start + counts.length * width;
  const max = Math.max(1, ...counts);
  const sx = (t: number) => L + ((t - start) / (hi - start)) * (W - L - R);
  const sy = (n: number) => H - B - (n / max) * (H - B - T);
  const meBin = me == null ? -1 : Math.floor((me - start) / width);
  const ticks: number[] = [];
  const step = Math.max(1, Math.ceil((hi - start) / 6));
  for (let t = Math.ceil(start); t <= hi; t += step) ticks.push(t);
  const med = detail.percentiles.p50;
  // Place au classement correspondant à un temps : pilotes plus rapides + 1 (les pilotes
  // d'une barre sont supposés répartis dans sa tranche de 0,5 s).
  const total = counts.reduce((a, n) => a + n, 0);
  const posAt = (time: number) => {
    let faster = 0;
    counts.forEach((n, i) => {
      const a = start + i * width;
      if (a + width <= time) faster += n;
      else if (a < time) faster += (n * (time - a)) / width;
    });
    return Math.min(Math.max(total, 1), Math.round(faster) + 1);
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-52 w-full">
      {counts.map((n, i) => (
        <rect
          key={i}
          x={sx(start + i * width) + 1.5}
          y={sy(n)}
          width={Math.max(1, sx(start + (i + 1) * width) - sx(start + i * width) - 3)}
          height={H - B - sy(n)}
          rx={2}
          className={i === meBin ? "fill-amber-400" : "fill-emerald-500/50"}
        />
      ))}
      {ticks.map((t) => (
        <g key={t}>
          <text x={sx(t)} y={H - B + 14} textAnchor="middle" className="fill-muted-foreground font-mono text-[10px]">
            {formatTime(t).slice(0, -4)}
          </text>
          <text x={sx(t)} y={H - 6} textAnchor="middle" className="fill-primary font-mono text-[10px] font-bold">
            P{posAt(t)}
          </text>
        </g>
      ))}
      {/* Règle des places : du 1er (à gauche) au dernier (à droite). */}
      <line x1={L} x2={W - R} y1={H - 18} y2={H - 18} className="stroke-border" />
      <text x={2} y={H - 6} textAnchor="start" className="fill-muted-foreground text-[9px] font-bold">
        {posLabel}
      </text>
      {med != null && (
        <g>
          <line x1={sx(med)} x2={sx(med)} y1={T - 4} y2={H - B} className="stroke-muted-foreground" strokeDasharray="3 4" />
          <text x={sx(med) + 3} y={T + 4} className="fill-muted-foreground text-[10px] font-bold">{medianLabel}</text>
        </g>
      )}
      {me != null && me >= start && me <= hi && (
        <g>
          <line x1={sx(me)} x2={sx(me)} y1={T + 12} y2={H - B} className="stroke-amber-400" strokeWidth={2.5} />
          <text x={sx(me)} y={T + 8} textAnchor="middle" className="fill-amber-500 text-[11px] font-extrabold">
            {youLabel} · P{myRank ?? posAt(me)}
          </text>
        </g>
      )}
    </svg>
  );
}

/** Ligne du classement communautaire (`null` dans la liste = trou « ⋯ »). */
type LbRow = CommunityLeaderboard["rows"][number];

/** Ligne complétée par `combos/compare` (champs absents si le serveur ne le fournit pas). */
type CmpRow = LbRow & Partial<Omit<CommunityCompare["rows"][number], keyof LbRow>>;

/** Couleurs des deux pilotes comparés : à gauche la référence (vous), à droite le pilote cliqué. */
const CMP_SIDES = [
  { text: "text-amber-600 dark:text-amber-400", bar: "bg-amber-500" },
  { text: "text-sky-600 dark:text-sky-400", bar: "bg-sky-500" },
] as const;

/** Somme des meilleurs secteurs de la session du meilleur tour (null s'il en manque un). */
const optimalOf = (r: CmpRow) =>
  r.best_s1 != null && r.best_s2 != null && r.best_s3 != null ? r.best_s1 + r.best_s2 + r.best_s3 : null;

/**
 * Fenêtre de comparaison ouverte d'un clic sur un pseudo, comme l'onglet « Comparaison »
 * d'une course : vous à gauche (sinon le 1er, ou le pilote juste devant si vous cliquez
 * votre propre nom), le pilote cliqué à droite, chacun modifiable. Les secteurs montrent
 * où se fait l'écart ; le détail du meilleur tour (tour idéal, rythme médian, vitesse de
 * pointe, pneus, session, expérience du combo) vient de `combos/compare` — sans lui
 * (serveur pas encore à jour), restent le temps et les secteurs du classement.
 */
function DriverCompare({
  q,
  rows,
  target,
  meTag,
  allClasses,
  name,
  onClose,
}: {
  q: Record<string, string>;
  /** Lignes affichées (rangs recalculés si une classe est filtrée). */
  rows: LbRow[];
  target: LbRow;
  meTag: string | null;
  allClasses: boolean;
  name: (d: LbRow["driver"]) => string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [tags, setTags] = useState<[string, string]>(() => {
    const tTag = target.driver.tag;
    const ti = rows.findIndex((r) => r.driver.tag === tTag);
    const ref =
      // Vous sans temps dans ce classement : le 1er sert de référence, comme sans repère.
      meTag && meTag !== tTag && rows.some((r) => r.driver.tag === meTag)
        ? meTag
        : meTag === tTag
          ? (rows[ti - 1] ?? rows[ti + 1])?.driver.tag
          : (rows[0]?.driver.tag !== tTag ? rows[0] : rows[1])?.driver.tag;
    return [ref ?? "", tTag];
  });
  const [extra, setExtra] = useState<Map<string, CommunityCompare["rows"][number]> | null>(null);

  const qKey = JSON.stringify(q);
  useEffect(() => {
    if (!tags[0]) return;
    let alive = true;
    setExtra(null);
    community
      .get<CommunityCompare>("combos/compare", { ...q, tags: tags.join(",") })
      .then((c) => alive && setExtra(new Map((c?.rows ?? []).map((r) => [r.driver.tag, r]))))
      .catch(() => alive && setExtra(new Map()));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qKey, tags[0], tags[1]]);

  const byTag = useMemo(() => new Map(rows.map((r) => [r.driver.tag, r])), [rows]);
  const options = useMemo(
    () =>
      rows.map((r) => ({
        value: r.driver.tag,
        label: `P${r.rank} · ${name(r.driver)}${r.driver.tag === meTag ? ` (${t("leaderboard.you")})` : ""}`,
      })),
    [rows, meTag, name, t],
  );
  // Rang affiché = celui du tableau (classe filtrée comprise) ; le reste vient du serveur.
  const full = (tag: string): CmpRow | null => {
    const r = byTag.get(tag);
    return r ? { ...extra?.get(tag), ...r } : null;
  };
  const L = full(tags[0]);
  const R = full(tags[1]);

  const fmtGap = (v: number) => v.toFixed(3);
  const date = (iso?: string | null) =>
    iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(i18n.language, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
  const sessionLabel = (r: CmpRow) => {
    if (!r.session_type) return null;
    const s = r.session_type;
    const type = /race/i.test(s) ? t("leaderboard.sRace") : /qual/i.test(s) ? t("leaderboard.sQualify") : /practice|warm/i.test(s) ? t("leaderboard.sPractice") : s;
    return `${type} · ${r.setting === "Multiplayer" ? t("sessions.online") : t("sessions.offline")}`;
  };

  let body: React.ReactNode;
  if (!L || !R) {
    body = <p className="p-8 text-center text-sm text-muted-foreground">{t("leaderboard.cmpAlone")}</p>;
  } else {
    const pair = [L, R];
    const gap = R.time - L.time; // > 0 : la gauche est plus rapide
    const slower = gap > 0 ? R : L;
    const sectors = (["s1", "s2", "s3"] as const).map((k) => {
      const a = L[k] ?? null;
      const b = R[k] ?? null;
      return { k, a, b, d: a != null && b != null ? b - a : null };
    });
    const maxD = Math.max(0.001, ...sectors.map((s) => Math.abs(s.d ?? 0)));
    // Temps perdu par le plus lent dans chaque secteur (négatif = secteur qu'il gagne).
    const losses = sectors
      .filter((s) => s.d != null)
      .map((s) => ({ sector: s.k.toUpperCase(), loss: gap > 0 ? s.d! : -s.d! }));
    const worst = losses.length ? losses.reduce((m, x) => (x.loss > m.loss ? x : m)) : null;
    const comeback = losses.length ? losses.reduce((m, x) => (x.loss < m.loss ? x : m)) : null;
    const sameVersion = !L.game_version || !R.game_version || gameMinor(L.game_version) === gameMinor(R.game_version);

    const worstSector = worst && worst.loss > 0.0005 ? worst.sector : null;
    /** Retard du plus lent : pastille rouge, la donnée à lire en premier. */
    const deficit = (text: string, size: "sm" | "lg" = "sm") => (
      <span
        className={cn(
          "inline-block rounded bg-red-500/10 font-mono font-semibold text-red-600 dark:text-red-400",
          size === "lg" ? "px-1.5 py-0.5 text-sm" : "px-1 py-px text-[11px]",
        )}
      >
        {text}
      </span>
    );
    /**
     * Valeur d'un côté : le meilleur des deux en gras à sa couleur, l'autre accompagné de son
     * retard (`chipFirst` : pastille avant la valeur, pour garder les chiffres alignés à droite).
     */
    const val = (
      side: number,
      v: number | null | undefined,
      other: number | null | undefined,
      fmt: (v: number) => string,
      better: "low" | "high" | null = "low",
      delta: (d: number) => string = (d) => `+${fmtGap(d)}`,
      chipFirst = true,
    ) => {
      if (v == null) return <span className="text-muted-foreground">—</span>;
      const win = better && other != null && Math.abs(v - other) > 0.0005 ? (better === "low" ? v < other : v > other) : null;
      const chip = win === false && other != null ? deficit(delta(Math.abs(v - other))) : null;
      return (
        <span className="inline-flex items-center gap-1.5">
          {chipFirst && chip}
          <span className={cn("font-mono", win === true && cn("font-bold", CMP_SIDES[side].text))}>{fmt(v)}</span>
          {!chipFirst && chip}
        </span>
      );
    };
    const numRow = (
      label: string,
      get: (r: CmpRow) => number | null | undefined,
      fmt: (v: number) => string,
      better: "low" | "high" | null = "low",
      delta?: (d: number) => string,
    ) => {
      const a = get(L);
      const b = get(R);
      if (a == null && b == null) return null;
      return (
        <tr key={label} className="border-t border-border/40 even:bg-primary/5 hover:bg-primary/10">
          <td className="px-3 py-2 font-medium">{label}</td>
          <td className="px-3 py-2 text-right">{val(0, a, b, fmt, better, delta)}</td>
          <td className="px-3 py-2 text-right">{val(1, b, a, fmt, better, delta)}</td>
        </tr>
      );
    };
    const textRow = (label: string, get: (r: CmpRow) => React.ReactNode) => {
      const a = get(L);
      const b = get(R);
      if (a == null && b == null) return null;
      return (
        <tr key={label} className="border-t border-border/40 text-[11px] text-muted-foreground even:bg-primary/5 hover:bg-primary/10">
          <td className="px-3 py-1">{label}</td>
          <td className="px-3 py-1 text-right">{a ?? "—"}</td>
          <td className="px-3 py-1 text-right">{b ?? "—"}</td>
        </tr>
      );
    };
    const tyres = (r: CmpRow) =>
      r.compound_f ? (r.compound_r && r.compound_r !== r.compound_f ? `${r.compound_f} / ${r.compound_r}` : r.compound_f) : null;
    const spread = (r: CmpRow) => (r.median_lap != null ? r.median_lap - r.time : null);
    const perfRows = [
      numRow(t("leaderboard.cmpOptimal"), optimalOf, formatTime),
      numRow(t("leaderboard.cmpMedian"), (r) => r.median_lap, formatTime),
      numRow(t("leaderboard.cmpSpread"), spread, (v) => `+${fmtGap(v)} s`),
      numRow(t("leaderboard.cmpVmax"), (r) => r.top_speed, (v) => fmtUnit("speed", v, 1), "high", (d) => `−${unitNum("speed", d, 1)}`),
    ].filter(Boolean);
    const contextRows = [
      textRow(t("leaderboard.cmpTyres"), tyres),
      textRow(t("leaderboard.cmpSession"), sessionLabel),
      textRow(t("leaderboard.cmpSessions"), (r) => r.combo_sessions),
      textRow(t("leaderboard.cmpLaps"), (r) => r.combo_laps),
      textRow(t("leaderboard.colVersion"), (r) => (r.game_version ? gameMinor(r.game_version) : null)),
      textRow(t("leaderboard.lbDate"), (r) => date(r.played_on)),
    ];
    const bold = { b: <b className="font-bold" /> };
    const summary =
      Math.abs(gap) < 0.0005 ? (
        t("leaderboard.cmpTie")
      ) : (
        <>
          <Trans
            i18nKey={worstSector ? "leaderboard.cmpBehind" : "leaderboard.cmpBehindOnly"}
            values={{ name: name(slower.driver), gap: fmtGap(Math.abs(gap)), part: worst ? fmtGap(worst.loss) : "", sector: worstSector ?? "" }}
            components={bold}
          />
          {comeback && comeback.loss < -0.0005 && (
            <>
              {" "}
              <Trans
                i18nKey="leaderboard.cmpGains"
                values={{ name: name(slower.driver), gain: fmtGap(-comeback.loss), sector: comeback.sector }}
                components={bold}
              />
            </>
          )}
        </>
      );

    body = (
      <div className="space-y-4 overflow-y-auto p-5">
        {/* Les deux pilotes, chacun modifiable ; l'écart au tour au milieu, le retard sous le plus lent. */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-3">
          {pair.map((r, side) => {
            const isSlower = Math.abs(gap) >= 0.0005 && r === slower;
            return (
              <Fragment key={side}>
                {side === 1 && (
                  <div className="flex flex-col items-center justify-center px-2 text-center">
                    <span className="text-xs text-muted-foreground">{t("leaderboard.cmpGap")}</span>
                    <span className="font-mono text-3xl font-extrabold leading-tight">{fmtGap(Math.abs(gap))}</span>
                    <span className="text-[11px] text-muted-foreground">s</span>
                  </div>
                )}
                <div
                  className={cn(
                    "min-w-0 rounded-lg border-2 bg-card p-3",
                    side === 0 ? "border-amber-500/50" : "border-sky-500/50",
                    !isSlower && (side === 0 ? "border-amber-500 bg-amber-500/[0.04]" : "border-sky-500 bg-sky-500/[0.04]"),
                  )}
                >
                  <Select
                    value={tags[side]}
                    onValueChange={(v) => setTags((p) => (side === 0 ? [v, p[1]] : [p[0], v]))}
                    options={options.filter((o) => o.value !== tags[1 - side])}
                    ariaLabel={t("leaderboard.lbDriver")}
                    className="h-8 text-xs"
                  />
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className={cn("text-2xl font-extrabold", CMP_SIDES[side].text)}>P{r.rank}</span>
                    <span className="min-w-0">
                      <span className="flex items-center text-sm font-bold">
                        {(r.driver.country || r.driver.avatar || r.driver.name) && <DriverMarks d={r.driver} />}
                        <span className="truncate">{name(r.driver)}</span>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        {allClasses && r.car_class && <ClassBadge carClass={r.car_class} size="sm" />}
                        <CarLogo carName={r.car_model} className="h-5 w-5 shrink-0 object-contain opacity-80" />
                        <span className="truncate">{r.car_model}</span>
                      </span>
                    </span>
                  </div>
                  <p className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xl font-bold">{formatTime(r.time)}</span>
                    {isSlower && deficit(`+${fmtGap(Math.abs(gap))} s`, "lg")}
                  </p>
                </div>
              </Fragment>
            );
          })}
        </div>

        {(!sameVersion || (allClasses && L.car_class !== R.car_class)) && (
          <p className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {allClasses && L.car_class !== R.car_class && t("leaderboard.cmpDiffClass")}{" "}
              {!sameVersion &&
                t("leaderboard.cmpDiffVersion", { a: gameMinor(L.game_version!), b: gameMinor(R.game_version!) })}
            </span>
          </p>
        )}

        {/* La conclusion d'abord : qui perd combien, et où. */}
        <div className="flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/[0.06] px-3.5 py-2.5 text-sm leading-relaxed">
          <Target className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p>{summary}</p>
        </div>

        {/* Où se fait l'écart : une barre par secteur, du côté du plus rapide ; le secteur le plus coûteux surligné. */}
        {losses.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-border/60">
            <p className="border-b border-primary/30 bg-primary/15 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-yellow-900 dark:bg-primary/10 dark:text-yellow-100">
              {t("leaderboard.cmpSectors")}
            </p>
            <div className="space-y-0.5 p-1.5">
              {sectors.map((s) => (
                <div
                  key={s.k}
                  className={cn(
                    "grid grid-cols-[2rem_9rem_1fr_9rem] items-center gap-2 rounded-md px-1.5 py-1.5 text-xs",
                    s.k.toUpperCase() === worstSector && "bg-red-500/[0.07]",
                  )}
                >
                  <span className={cn("font-bold", s.k.toUpperCase() === worstSector ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>
                    {s.k.toUpperCase()}
                  </span>
                  <span className="text-right">{val(0, s.a, s.b, (v) => v.toFixed(3))}</span>
                  <span className="relative h-4 rounded bg-muted/60">
                    <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
                    {s.d != null && Math.abs(s.d) > 0.0005 && (
                      <span
                        className={cn("absolute inset-y-0.5 rounded-sm", CMP_SIDES[s.d > 0 ? 0 : 1].bar)}
                        style={{
                          width: `${(Math.abs(s.d) / maxD) * 50}%`,
                          ...(s.d > 0 ? { right: "50%" } : { left: "50%" }),
                        }}
                      />
                    )}
                  </span>
                  <span>{val(1, s.b, s.a, (v) => v.toFixed(3), "low", undefined, false)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Détail du meilleur tour de chacun, puis le contexte (en retrait). */}
        <div className="overflow-hidden rounded-lg border border-border/60">
          <table className="w-full text-xs">
            <thead className="border-b border-border bg-muted/70 text-micro uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 text-left font-bold">
                  {perfRows.length ? t("leaderboard.cmpDetail") : t("leaderboard.cmpContext")}
                  {extra === null && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin" />}
                </th>
                {pair.map((r, side) => (
                  <th key={side} className={cn("max-w-0 truncate px-3 py-1.5 text-right font-bold normal-case", CMP_SIDES[side].text)}>
                    {name(r.driver)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {perfRows}
              {perfRows.length > 0 && (
                <tr className="border-t border-border/60 bg-muted/40">
                  <td colSpan={3} className="text-xs text-muted-foreground px-3 py-1">
                    {t("leaderboard.cmpContext")}
                  </td>
                </tr>
              )}
              {contextRows}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <Modal label={t("leaderboard.cmpTitle")} onClose={onClose} speech={false} className="p-4">
      <ModalCard size="lg">
        <ModalHeader
          icon={Users}
          title={t("leaderboard.cmpTitle")}
          subtitle={
            <span className="flex items-center gap-1.5">
              <span>{courseName(q.track ?? "", q.course)}</span>
              {q.class && <ClassBadge carClass={q.class} size="sm" />}
            </span>
          }
          onClose={onClose}
          closeLabel={t("community.close")}
        />
        {body}
      </ModalCard>
    </Modal>
  );
}

/** Profil public d'un pilote (`drivers/profile`) : ses combos classés, toutes versions. */
interface DriverProfile {
  name: string;
  tag: string;
  homonym: boolean;
  country?: string | null;
  avatar?: string | null;
  combos: {
    track: string;
    track_course: string;
    car_class: string;
    car_model: string;
    time: number;
    rank: number;
    drivers: number;
    top_pct: number;
    gap_best: number;
  }[];
}

const comboKey = (track: string, course: string, cls: string) => `${track}|${course}|${cls}`;

/**
 * Fenêtre ouverte d'un clic sur le pseudo d'un pilote : tous ses combos classés, avec
 * vos temps à côté (même source : votre profil public) et l'écart. « Comparer » ouvre la
 * comparaison détaillée (secteurs, tour idéal…) du combo choisi.
 */
function DriverCombos({
  driver,
  meTag,
  current,
  onCompare,
  onClose,
}: {
  driver: LbRow["driver"];
  meTag: string | null;
  /** Combo ouvert dans le classement (mis en avant). */
  current: Record<string, string>;
  onCompare: (q: Record<string, string>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [his, setHis] = useState<DriverProfile | null | undefined>(undefined);
  const [mine, setMine] = useState<DriverProfile | null>(null);
  const [onlyCommon, setOnlyCommon] = useState(true);
  const self = !!meTag && meTag === driver.tag;

  useEffect(() => {
    let alive = true;
    community
      .get<DriverProfile>("drivers/profile", { tag: driver.tag })
      .then((p) => alive && setHis(p ?? null))
      .catch(() => alive && setHis(null));
    if (meTag && !self)
      community
        .get<DriverProfile>("drivers/profile", { tag: meTag })
        .then((p) => alive && setMine(p ?? null))
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [driver.tag, meTag, self]);

  const myBy = new Map((mine?.combos ?? []).map((c) => [comboKey(c.track, c.track_course, c.car_class), c]));
  const curKey = comboKey(current.track ?? "", current.course ?? "", current.class ?? "");
  const all = (his?.combos ?? []).map((c) => ({ c, me: myBy.get(comboKey(c.track, c.track_course, c.car_class)) ?? null }));
  const common = all.filter((x) => x.me);
  const ahead = common.filter((x) => x.me!.time < x.c.time).length;
  const shown = (onlyCommon && common.length > 0 ? common : all).sort(
    (a, b) => Number(!!b.me) - Number(!!a.me) || Number(comboKey(b.c.track, b.c.track_course, b.c.car_class) === curKey) - Number(comboKey(a.c.track, a.c.track_course, a.c.car_class) === curKey) || a.c.top_pct - b.c.top_pct,
  );
  const label = driver.name ? (driver.homonym ? `${driver.name} · ${driver.tag}` : driver.name) : t("leaderboard.anonDriver", { tag: driver.tag });
  const fmtGap = (g: number) => `${g > 0 ? "+" : g < 0 ? "−" : "±"}${Math.abs(g).toFixed(3)}`;
  const th = "px-2 py-1.5 font-medium";

  return (
    <Modal label={label} onClose={onClose} speech={false} className="p-4">
      <ModalCard size="xl" className="max-w-4xl">
        {/* Mise en page de `ModalHeader`, gardée à la main pour le lien vers le site. */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Route className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center text-base font-bold leading-tight">
                <DriverMarks d={his ?? driver} />
                <span className="truncate">{label}</span>
              </div>
              {his && (
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {t("leaderboard.profCombos", { count: his.combos.length })}
                  {!self && meTag && mine && <> · {t("leaderboard.profCommon", { count: common.length })}</>}
                </div>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              // Votre repère suit (comme pour le lien « Classements ») : le site le retient et
              // affiche vos temps à côté des siens, même si ce navigateur ne vous connaissait pas.
              href={siteLink("pilote.html", { tag: driver.tag, ...(meTag ? { me: meTag } : {}) })}
              target="_blank"
              rel="noreferrer"
              // Ouverture explicite : depuis la liste générale, les clics de la fenêtre sont
              // arrêtés avant `window` (pour ne pas ouvrir la ligne), là où le plugin opener
              // intercepte d'ordinaire les liens externes.
              onClick={(e) => {
                e.preventDefault();
                openExternal(e.currentTarget.href);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t("leaderboard.profSite")}
            </a>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label={t("community.close")}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {his === undefined ? (
            <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("leaderboard.profLoading")}
            </p>
          ) : his === null ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("leaderboard.profError")}</p>
          ) : his.combos.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("leaderboard.profNone")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {common.length > 0 ? (
                  <p className="text-sm">
                    <Trans
                      i18nKey="leaderboard.profAhead"
                      values={{ ahead, count: common.length, name: driver.name ?? driver.tag }}
                      components={{ b: <strong className={ahead * 2 >= common.length ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"} /> }}
                    />
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">{self ? "" : meTag ? t("leaderboard.profNoCommon") : t("leaderboard.profNoMe")}</p>
                )}
                {common.length > 0 && common.length < all.length && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="checkbox" checked={onlyCommon} onChange={(e) => setOnlyCommon(e.target.checked)} />
                    {t("leaderboard.profOnlyCommon")}
                  </label>
                )}
              </div>
              <div className="overflow-x-auto rounded-lg border border-border/60">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className={th}>{t("leaderboard.profCombo")}</th>
                      <th className={cn(th, CMP_SIDES[1].text)}>{label}</th>
                      {!self && <th className={cn(th, CMP_SIDES[0].text)}>{t("leaderboard.profYou")}</th>}
                      {!self && <th className={cn(th, "text-right")}>{t("leaderboard.profGap")}</th>}
                      <th className={th} />
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(({ c, me }) => {
                      const key = comboKey(c.track, c.track_course, c.car_class);
                      const gap = me ? me.time - c.time : null;
                      const q = { track: c.track, course: c.track_course, class: c.car_class };
                      return (
                        <tr key={key} className={cn("border-t border-border/40", key === curKey && "bg-primary/5")}>
                          <td className="px-2 py-1.5">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <TrackFlag track={c.track} />
                              <span className="truncate">{courseName(c.track, c.track_course)}</span>
                              <ClassBadge carClass={c.car_class} size="sm" />
                              {key === curKey && <span className="rounded bg-primary/15 px-1 text-[10px] font-semibold text-primary">{t("leaderboard.profCurrent")}</span>}
                            </span>
                          </td>
                          <td className="px-2 py-1.5">
                            <span className="flex min-w-0 items-center gap-1.5">
                              {/* Logo et temps en largeur fixe : les temps et les places s'alignent d'une ligne à l'autre. */}
                              <span className="flex w-8 shrink-0 justify-center">
                                <CarLogo carName={c.car_model} className="h-5 w-5 object-contain opacity-80" />
                              </span>
                              <span className="w-[70px] shrink-0 text-right font-mono tabular-nums">{formatTime(c.time)}</span>
                              <span className="text-xs text-muted-foreground">
                                P{c.rank}/{c.drivers}
                              </span>
                            </span>
                          </td>
                          {!self && (
                            <td className="px-2 py-1.5">
                              {me ? (
                                <span className="flex min-w-0 items-center gap-1.5">
                                  {/* Logo et temps en largeur fixe : les temps et les places s'alignent d'une ligne à l'autre. */}
                                  <span className="flex w-8 shrink-0 justify-center">
                                    <CarLogo carName={me.car_model} className="h-5 w-5 object-contain opacity-80" />
                                  </span>
                                  <span className="w-[70px] shrink-0 text-right font-mono tabular-nums">{formatTime(me.time)}</span>
                                  <span className="text-xs text-muted-foreground">
                                    P{me.rank}/{me.drivers}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          )}
                          {!self && (
                            <td className={cn("px-2 py-1.5 text-right font-mono tabular-nums", gap == null ? "text-muted-foreground" : gap < 0 ? "text-emerald-600 dark:text-emerald-400" : gap > 0 ? "text-red-500" : "")}>
                              {gap == null ? "—" : fmtGap(gap)}
                            </td>
                          )}
                          <td className="px-2 py-1.5 text-right">
                            <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" title={t("leaderboard.profCompareTip")} onClick={() => onCompare(q)}>
                              <Users className="h-3.5 w-3.5" />
                              {t("leaderboard.profCompare")}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </ModalCard>
    </Modal>
  );
}

/**
 * Comparaison détaillée sur un autre combo que celui ouvert : charge son classement
 * (tête + voisinage des deux pilotes) puis ouvre `DriverCompare`.
 */
function RemoteCompare({
  q,
  tag,
  meTag,
  name,
  onClose,
}: {
  q: Record<string, string>;
  tag: string;
  meTag: string | null;
  name: (d: LbRow["driver"]) => string;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<LbRow[] | null>(null);
  const qKey = JSON.stringify(q);
  useEffect(() => {
    let alive = true;
    (async () => {
      const head = await community.get<CommunityLeaderboard>("combos/leaderboard", { ...q, limit: 100, offset: 0 });
      const got = new Map((head?.rows ?? []).map((r) => [r.driver.tag, r]));
      // Pilote hors du top 100 : son voisinage (positions tirées de son profil).
      for (const want of [tag, meTag]) {
        if (!want || got.has(want)) continue;
        const p = await community.get<DriverProfile>("drivers/profile", { tag: want }).catch(() => null);
        const c = p?.combos.find((x) => x.track === q.track && x.track_course === q.course && x.car_class === q.class);
        if (!c) continue;
        const near = await community.get<CommunityLeaderboard>("combos/leaderboard", { ...q, limit: 11, offset: Math.max(0, c.rank - 6) }).catch(() => null);
        for (const r of near?.rows ?? []) got.set(r.driver.tag, r);
      }
      if (alive) setRows([...got.values()].sort((a, b) => a.rank - b.rank));
    })().catch((e) => {
      logError("classement.compare", e);
      if (alive) setRows([]);
    });
    return () => {
      alive = false;
    };
    // `qKey` : même combo = pas de nouvelle requête.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qKey, tag, meTag]);

  const target = rows?.find((r) => r.driver.tag === tag) ?? null;
  // Pilote introuvable dans ce classement (temps retiré entre-temps) : on referme.
  useEffect(() => {
    if (rows && !target) onClose();
  }, [rows, target, onClose]);
  if (!rows) {
    return createPortal(
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
        <Loader2 className="h-6 w-6 animate-spin text-white" />
      </div>,
      document.body,
    );
  }
  if (!target) return null;
  return <DriverCompare q={q} rows={rows} target={target} meTag={meTag} allClasses={false} name={name} onClose={onClose} />;
}

/**
 * Détail d'un combo, comme la page d'un classement sur le site : carte « Votre position »,
 * puis le classement complet en pleine largeur (secteurs, version, date ; meilleurs
 * secteurs en violet, votre ligne surlignée), sans défilement interne ; la répartition
 * des temps en dessous. Sans classe (`q.class` absent) : tous les pilotes de toutes les
 * classes du circuit, colonne Classe en plus.
 */
function ComboDetail({
  q,
  myBest,
  myRank,
  myPos,
  myTag,
  onClose,
}: {
  q: Record<string, string>;
  myBest: number | null;
  myRank: number | null;
  /** Place de `myBest` dans ce combo, calculée par le serveur à partir du temps local. */
  myPos?: CommunityPosition | null;
  myTag?: string | null;
  /** Combo ouvert depuis sa ligne (masquée tant qu'il est ouvert) : bouton pour refermer. */
  onClose?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const playerName = useAppStore((s) => s.playerName);
  const [detail, setDetail] = useState<CommunityDetail | null>(null);
  const [lb, setLb] = useState<(LbRow | null)[] | null>(null);
  /** Lecture du classement échouée : message et « Réessayer », pas un tableau vide. */
  const [lbError, setLbError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryLb = () => {
    setLbError(false);
    setLb(null);
    setAttempt((n) => n + 1);
  };
  /** Classement toutes classes : classe choisie d'un clic sur son badge (null = toutes). */
  const [cls, setCls] = useState<string | null>(null);
  /** Pilote cliqué : fenêtre de comparaison ouverte. */
  const [cmp, setCmp] = useState<LbRow | null>(null);
  /** Pseudo cliqué : ses combos (comparés aux vôtres). */
  const [prof, setProf] = useState<LbRow | null>(null);
  /** Comparaison détaillée lancée depuis ses combos, sur un autre combo. */
  const [remote, setRemote] = useState<{ q: Record<string, string>; tag: string } | null>(null);

  const qKey = JSON.stringify(q);
  useEffect(() => {
    // Classe ou combo changé avant la fin : la réponse périmée est ignorée.
    let cancelled = false;
    community
      .get<CommunityDetail>("combos/detail", q)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => logError("classement.detail", e));
    const rank = myRank ?? 1;
    // Classe choisie : le serveur classe dans la classe (meilleur tour de chaque pilote DANS
    // cette classe). Filtrer « toutes classes » côté app oubliait les pilotes dont le meilleur
    // tour est dans une autre classe (audit 2026-12-19, X-3).
    const lq = cls ? { ...q, class: cls } : q;
    (async () => {
      // Tous les pilotes, page par page (100 par requête, limite du serveur) ; au-delà de
      // 1000 lignes, vos voisins après un « ⋯ ».
      const rows: (LbRow | null)[] = [];
      for (let offset = 0; offset < 1000; offset += 100) {
        const page = await community.get<CommunityLeaderboard>("combos/leaderboard", { ...lq, limit: 100, offset });
        if (cancelled) return;
        rows.push(...(page?.rows ?? []));
        if (!page || page.rows.length < 100) break;
      }
      if (rank > rows.length && rows.length >= 1000) {
        const near = await community.get<CommunityLeaderboard>("combos/leaderboard", { ...lq, limit: 11, offset: Math.max(1000, rank - 6) });
        const nearRows = (near?.rows ?? []).filter((r) => r.rank > 1000);
        if (nearRows.length && nearRows[0].rank > 1001) rows.push(null);
        rows.push(...nearRows);
      }
      if (cancelled) return;
      setLbError(false);
      setLb(rows);
    })().catch((e) => {
      logError("classement.leaderboard", e);
      if (cancelled) return;
      setLbError(true);
      setLb([]);
    });
    return () => {
      cancelled = true;
    };
    // `qKey` : même combo = pas de nouvelle requête (l'objet `q` est recréé à chaque rendu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qKey, myRank, attempt, cls]);

  const isMe = (r: LbRow) => (myTag ? r.driver.tag === myTag : !!playerName && r.driver.name === playerName);
  const all = useMemo(() => (lb ?? []).filter((r): r is LbRow => !!r), [lb]);
  // Places et écarts déjà calculés dans la classe par le serveur ; le filtre ne garde que les
  // lignes de la classe pendant le rechargement.
  const rows = useMemo(() => (cls ? all.filter((r) => r.car_class === cls) : all), [all, cls]);
  const list: (LbRow | null)[] | null = lb === null ? null : cls ? rows : lb;
  const me = rows.find(isMe) ?? null;
  const best = rows[0]?.time ?? null;
  // Meilleur secteur du classement (violet), comme sur le site.
  const bestSec = (k: "s1" | "s2" | "s3") => {
    const v = rows.map((r) => r[k]).filter((x): x is number => x != null);
    return v.length ? Math.min(...v) : null;
  };
  const bests = { s1: bestSec("s1"), s2: bestSec("s2"), s3: bestSec("s3") };
  const date = (iso?: string | null) =>
    iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(i18n.language, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

  const name = (d: LbRow["driver"]) =>
    d.name ? (d.homonym ? `${d.name} · ${d.tag}` : d.name) : t("leaderboard.anonDriver", { tag: d.tag });
  const siteUrl = siteUrlFor(q, myTag);
  const medal = ["bg-amber-400 text-amber-950", "bg-slate-300 text-slate-800", "bg-orange-400 text-orange-950"];
  const th = "px-2 py-1.5 font-medium";
  // Classement d'un circuit toutes classes (clic sur son nom) : une colonne Classe en plus.
  const allClasses = !q.class;
  const cols = allClasses ? 12 : 11;

  // Votre position (place, temps, écart au 1er) — commune au bandeau d'un combo et à l'ancienne carte.
  const posCells = (rank: number, total: number | null, who: React.ReactNode, time: number, gap: number | null) => (
    <>
      <span className="font-extrabold tracking-tight text-primary">
        <span className="text-3xl">{rank}</span>
        {total != null && <span className="text-sm text-muted-foreground"> / {total}</span>}
      </span>
      <span className="min-w-0">
        <span className="text-xs text-muted-foreground block">{t("leaderboard.meTitle")}</span>
        <span className="flex items-center font-bold">{who}</span>
      </span>
      <span>
        <span className="text-xs text-muted-foreground block">{t("leaderboard.lbTime")}</span>
        <span className="font-mono text-lg font-bold">{formatTime(time)}</span>
      </span>
      {gap != null && (
        <span>
          <span className="text-xs text-muted-foreground block">{t("leaderboard.lbGap")}</span>
          <span className="font-mono text-lg font-bold text-muted-foreground">+{gap.toFixed(3)}</span>
        </span>
      )}
    </>
  );
  const meCells = me
    ? posCells(
        me.rank,
        cls ? rows.length : (detail?.drivers ?? null),
        <>
          <DriverMarks d={me.driver} />
          <span className="truncate">{name(me.driver)}</span>
        </>,
        me.time,
        best != null && me.rank > 1 ? me.time - best : null,
      )
    : // Absent du classement serveur (pas inscrit, ou pas encore envoyé) : la place de votre
      // temps local, déjà connue. Avec un filtre par classe, elle ne vaudrait pas : rien.
      !cls && myBest != null && myPos
      ? posCells(myPos.rank, myPos.drivers, <span className="truncate">{playerName}</span>, myBest, myPos.rank > 1 ? myPos.gap_best : null)
      : null;

  return (
    <div className="space-y-4 border-t border-border/60 bg-muted/20 p-4">
      {onClose ? (
        // Combo ouvert depuis sa ligne (masquée) : un seul bandeau — votre position, ou « pas encore
        // fait », et à droite le drapeau, le tracé, la classe, le site et la fermeture.
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border-2 border-primary bg-primary/10 px-4 py-2.5">
          {meCells ??
            (lb === null ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : lbError ? (
              <LoadError onRetry={retryLb} />
            ) : (
              <span className="text-sm font-semibold text-muted-foreground">{t("leaderboard.notDone")}</span>
            ))}
          <div className="ml-auto flex items-center gap-3">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <TrackFlag track={q.track} className="h-4 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10" />
              <span>{courseName(q.track ?? "", q.course)}</span>
              {q.class && <ClassBadge carClass={q.class} size="sm" />}
            </span>
            <a href={siteUrl} target="_blank" rel="noreferrer" title={t("leaderboard.openSite")} aria-label={t("leaderboard.openSite")} className="text-primary hover:opacity-80">
              <ExternalLink className="h-4 w-4" />
            </a>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose} title={t("leaderboard.hide")} aria-label={t("leaderboard.hide")}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {/* Le titre nomme le combo ouvert (tracé + classe) : on sait tout de suite lequel on lit. */}
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              {t("leaderboard.aroundTitle")}
              <span className="text-muted-foreground">·</span>
              <span>{courseName(q.track ?? "", q.course)}</span>
              {q.class && <ClassBadge carClass={q.class} size="sm" />}
            </p>
            <p className="text-xs text-muted-foreground">{t("leaderboard.aroundSub")}</p>
          </div>
          <a href={siteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
            <ExternalLink className="h-3.5 w-3.5" />
            {t("leaderboard.openSite")}
          </a>
        </div>
      )}

      {meCells && !onClose && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border-2 border-primary bg-primary/10 px-4 py-2.5">{meCells}</div>
      )}

      {cls && (
        <button
          type="button"
          onClick={() => setCls(null)}
          className="inline-flex items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-semibold"
          title={t("leaderboard.clsFilterOff")}
        >
          {t("leaderboard.colClass")} : <ClassBadge carClass={cls} size="sm" />
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      <div className="overflow-x-auto rounded-md border border-border/60 bg-card">
        <table className="w-full min-w-[900px] text-xs">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border bg-muted/70">
              <th className={cn(th, "w-12 text-center")}>#</th>
              <th className={cn(th, "text-left")}>{t("leaderboard.lbDriver")}</th>
              <th className={cn(th, "w-16 text-center")}>{t("leaderboard.lbCompare")}</th>
              {allClasses && <th className={cn(th, "text-left")}>{t("leaderboard.colClass")}</th>}
              <th className={cn(th, "text-left")}>{t("leaderboard.colCar")}</th>
              <th className={cn(th, "text-right", GROUP_SEP, PERF_HEAD)}>{t("leaderboard.lbTime")}</th>
              <th className={cn(th, "text-right", PERF_HEAD)}>{t("leaderboard.lbGap")}</th>
              <th className={cn(th, "text-right", PERF_HEAD)}>S1</th>
              <th className={cn(th, "text-right", PERF_HEAD)}>S2</th>
              <th className={cn(th, "text-right", PERF_HEAD)}>S3</th>
              <th className={cn(th, "text-center", GROUP_SEP)}>{t("leaderboard.colVersion")}</th>
              <th className={cn(th, "text-right")}>{t("leaderboard.lbDate")}</th>
            </tr>
          </thead>
          <tbody>
            {lb === null && (
              <tr>
                <td colSpan={cols} className="px-2 py-3 text-center text-muted-foreground">
                  <Loader2 className="inline h-3.5 w-3.5 animate-spin" />
                </td>
              </tr>
            )}
            {lbError && (
              <tr>
                <td colSpan={cols} className="px-2 py-3 text-center">
                  <LoadError onRetry={retryLb} />
                </td>
              </tr>
            )}
            {list?.map((r, i) =>
              r === null ? (
                <tr key={`gap${i}`}>
                  <td colSpan={cols} className="py-0.5 text-center text-muted-foreground">⋯</td>
                </tr>
              ) : (
                <tr key={r.rank + r.driver.tag + (r.car_class ?? "")} className={cn("border-t border-border/40", i % 2 === 1 && "bg-muted/30", isMe(r) && "bg-primary/10 font-bold")}>
                  <td className="px-2 py-1.5 text-center font-mono">
                    {r.rank <= 3 ? (
                      <span className={cn("inline-grid h-5 w-5 place-items-center rounded text-[11px] font-extrabold", medal[r.rank - 1])}>{r.rank}</span>
                    ) : (
                      r.rank
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <span className="flex min-w-0 items-center">
                      <DriverMarks d={r.driver} />
                      {/* Pseudo : ses combos (profil public) ; anonyme : pas de profil, comparaison directe. */}
                      <button
                        type="button"
                        onClick={() => (r.driver.name ? setProf(r) : setCmp(r))}
                        title={r.driver.name ? t("leaderboard.profTip") : t("leaderboard.cmpTip")}
                        className={cn(
                          "cursor-pointer truncate text-left text-sm hover:text-primary",
                          !r.driver.name && "italic text-muted-foreground",
                        )}
                      >
                        {name(r.driver)}
                      </button>
                    </span>
                  </td>
                  {/* Comparaison directe sur ce classement : colonne à part, icônes alignées. */}
                  <td className="px-1 py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => setCmp(r)}
                      title={t("leaderboard.cmpTip")}
                      aria-label={t("leaderboard.cmpTip")}
                      className="cursor-pointer rounded p-0.5 text-muted-foreground/70 hover:bg-primary/10 hover:text-primary"
                    >
                      <Users className="h-3.5 w-3.5" />
                    </button>
                  </td>
                  {allClasses && (
                    <td className="px-2 py-1.5">
                      {r.car_class ? (
                        <Tip content={cls ? t("leaderboard.clsFilterOff") : t("leaderboard.clsFilterOn")}>
                          <button type="button" onClick={() => setCls(cls === r.car_class ? null : r.car_class!)} className="cursor-pointer">
                            <ClassBadge carClass={r.car_class} size="sm" />
                          </button>
                        </Tip>
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                  <td className="px-2 py-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <CarLogo carName={r.car_model} className="h-5 w-5 shrink-0 object-contain opacity-80" />
                      <span className="truncate">{r.car_model}</span>
                    </span>
                  </td>
                  <td className={cn("px-2 py-1.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400", GROUP_SEP, PERF_CELL)}>
                    {formatTime(r.time)}
                  </td>
                  <td className={cn("px-2 py-1.5 text-right font-mono text-muted-foreground", PERF_CELL)}>
                    {best == null || r.rank === 1 ? "—" : `+${(r.time - best).toFixed(3)}`}
                  </td>
                  {(["s1", "s2", "s3"] as const).map((k) => (
                    <td
                      key={k}
                      className={cn(
                        "px-2 py-1.5 text-right font-mono",
                        PERF_CELL,
                        r[k] != null && r[k] === bests[k] ? "font-bold text-violet-600 dark:text-violet-400" : "text-muted-foreground",
                      )}
                    >
                      {r[k] != null ? r[k]!.toFixed(3) : "—"}
                    </td>
                  ))}
                  <td className={cn("px-2 py-1.5 text-center font-mono text-muted-foreground", GROUP_SEP)}>
                    {r.game_version ? gameMinor(r.game_version) : "—"}
                  </td>
                  <td className="px-2 py-1.5 text-right text-muted-foreground">{date(r.played_on)}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      {prof && (
        <DriverCombos
          driver={prof.driver}
          meTag={myTag ?? me?.driver.tag ?? null}
          current={q}
          onClose={() => setProf(null)}
          onCompare={(cq) => {
            const here = cq.track === q.track && cq.course === (q.course ?? "") && cq.class === q.class;
            const target = here ? rows.find((r) => r.driver.tag === prof.driver.tag) : undefined;
            setProf(null);
            if (target) setCmp(target);
            else setRemote({ q: cq, tag: prof.driver.tag });
          }}
        />
      )}
      {remote && <RemoteCompare q={remote.q} tag={remote.tag} meTag={myTag ?? me?.driver.tag ?? null} name={name} onClose={() => setRemote(null)} />}
      {cmp && (
        <DriverCompare
          q={q}
          rows={rows}
          target={cmp}
          meTag={me?.driver.tag ?? null}
          allClasses={allClasses}
          name={name}
          onClose={() => setCmp(null)}
        />
      )}

      {/* Mod roulé par quelques pilotes : le classement suffit, pas de répartition. */}
      {!(isUnofficialTrack(q.track ?? "") && (detail?.drivers ?? 0) < RANKED_MIN) && <div>
        <p className={TITLE_PANEL}>{t("leaderboard.distTitle")}</p>
        {detail && (
          <>
            <p className="mb-2 text-xs text-muted-foreground">
              {t("leaderboard.distSub", { count: detail.drivers })}
            </p>
            <div className="max-w-4xl">
              <Histogram
                detail={detail}
                me={myBest}
                myRank={me?.rank ?? null}
                youLabel={t("leaderboard.histYou")}
                medianLabel={t("leaderboard.median")}
                posLabel={t("leaderboard.histPos")}
              />
            </div>
          </>
        )}
      </div>}
    </div>
  );
}

/**
 * Page « Classements » : onglet « Ma position » (communauté + niveau OhneSpeed par combo)
 * et onglet « Références OhneSpeed » (la page Références, inchangée). Si l'option
 * OhneSpeed est désactivée, ni onglet ni colonne : la page Classement seule.
 */
type ClassementTab = "position" | "references" | "cars" | "patch" | "rival";
const TAB_LABEL: Record<ClassementTab, string> = {
  position: "leaderboard.tabMine",
  references: "leaderboard.tabRefs",
  cars: "insights.tabCars",
  patch: "insights.tabPatch",
  rival: "insights.tabRival",
};

export function Classement() {
  const { t } = useTranslation();
  const showOhneSpeed = useAppStore((s) => s.showOhneSpeed);
  const [params, setParams] = useSearchParams();
  const available: ClassementTab[] = [
    "position",
    ...(showOhneSpeed ? (["references"] as const) : []),
    // « Rival de la semaine » mis de côté (code gardé) : cf. docs/open-points/POINTS-OUVERTS.md.
    // Index voitures et Effet du patch : toujours affichés (l'option « Onglets communautaires
    // avancés » a été retirée le 2026-12-12).
    "cars",
    "patch",
  ];
  // Sans `?tab=` (entrée par le menu), on rouvre le dernier onglet consulté.
  const [lastTab, setLastTab] = usePageState<ClassementTab>("classement.tab", "position");
  // Onglet des références : son nom suit la source réellement servie (D-108).
  const [refsCommunity, setRefsCommunity] = useState(false);
  useEffect(() => {
    if (!showOhneSpeed) return;
    fetchBenchmarks()
      .then((b) => setRefsCommunity(benchmarkSource(b) === "community"))
      .catch(() => setRefsCommunity(false));
  }, [showOhneSpeed]);
  const wanted = (params.get("tab") ?? lastTab) as ClassementTab;
  const tab: ClassementTab = available.includes(wanted) ? wanted : "position";
  const setTab = (v: ClassementTab) => {
    setLastTab(v);
    setParams(v === "position" ? {} : { tab: v }, { replace: true });
  };

  return (
    <div className="flex flex-col gap-6">
      {available.length > 1 && (
        <div className="inline-flex flex-wrap rounded-lg border border-border/60 bg-card p-1">
          {available.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setTab(v)}
              aria-pressed={tab === v}
              className={cn(
                "rounded-md px-4 py-1.5 text-sm font-semibold transition-colors",
                tab === v
                  ? "bg-primary text-primary-foreground contrast:bg-selection contrast:text-foreground contrast:ring-1 contrast:ring-inset contrast:ring-selection-border"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(v === "references" && refsCommunity ? "leaderboard.tabRefsCommunity" : TAB_LABEL[v])}
            </button>
          ))}
        </div>
      )}
      {tab === "references" ? (
        <References />
      ) : tab === "cars" ? (
        <CarIndexTab />
      ) : tab === "patch" ? (
        <PatchTab />
      ) : tab === "rival" ? (
        <RivalTab />
      ) : (
        <MyPosition showOhne={showOhneSpeed} />
      )}
    </div>
  );
}

/** Données de l'onglet « Ma position », gardées en mémoire pour un affichage immédiat. */
interface MyPositionsData {
  stats: CommunityStats | null;
  rows: Row[];
  /** Versions du jeu connues du serveur (« 1.50 »…) ; vide hors ligne. */
  versions: string[];
  offline: boolean;
  /** Horodatage du chargement (ms). */
  at: number;
}

interface MyPositionsQuery {
  dataVersion: number;
  session: "" | "race" | "qualify" | "practice";
  mode: "" | "online" | "offline";
  version: string | null;
  versionExact: boolean;
}

const positionsCache = new Map<string, MyPositionsData>();
const positionsInflight = new Map<string, Promise<MyPositionsData>>();
const positionsKey = (q: MyPositionsQuery) =>
  JSON.stringify([q.dataVersion, q.session, q.mode, q.version, q.versionExact]);
/** En dessous de cet âge, une donnée en cache n'est pas rechargée en arrivant sur la page. */
const POSITIONS_FRESH_MS = 60_000;

async function fetchMyPositions({
  session: fSession,
  mode: fMode,
  version: selectedVersion,
  versionExact,
}: MyPositionsQuery): Promise<MyPositionsData> {
  const mine = await community
    .myCombos({
      session: fSession || undefined,
      mode: fMode || undefined,
      version: selectedVersion,
      version_exact: versionExact,
    })
    .catch((e) => {
      // Lecture de la base locale échouée : on le dit, au lieu d'un « aucun combo ».
      logError("classement.myCombos", e);
      throw e;
    });
  // Filtres serveur équivalents. Version : « = v » → sa version mineure ; « ≥ v » → toutes
  // les versions du serveur à partir de celle-là ; aucune → la plus récente de chaque combo.
  const extra: Record<string, string> = {};
  if (fSession) extra.session = fSession;
  if (fMode) extra.mode = fMode;
  let st: CommunityStats | null = null;
  let versions: string[] = [];
  try {
    st = await community.get<CommunityStats>("stats");
    if (selectedVersion) {
      const min = gameMinor(selectedVersion);
      const list = versionExact
        ? [min]
        : ((await community.get<{ versions: { version: string }[] }>("combos"))?.versions ?? [])
            .map((v) => v.version)
            .filter((v) => compareMinor(v, min) >= 0);
      extra.version = (list.length ? list : [min]).join(",");
    }
  } catch {
    return {
      stats: null,
      versions: [],
      rows: mine.map((combo) => ({ combo, pos: null, q: { ...comboQuery(combo), ...extra } })),
      offline: true,
      at: Date.now(),
    };
  }
  // Pilote du record de chaque combo : une seule requête, mêmes filtres que les positions.
  const leaders = new Map<string, RecordHolder>();
  const records = new Map<string, number>();
  const recordSectors = new Map<string, [number, number, number]>();
  type ServerCombo = {
    track: string;
    track_course: string;
    car_class: string;
    best: number;
    best_car: string;
    best_driver?: RecordHolder;
    /** Secteurs du tour record. */
    s1?: number | null;
    s2?: number | null;
    s3?: number | null;
  };
  const sectorsOf = (c: ServerCombo): [number, number, number] | null =>
    c.s1 != null && c.s2 != null && c.s3 != null && c.s1 > 0 && c.s2 > 0 && c.s3 > 0 ? [c.s1, c.s2, c.s3] : null;
  let serverCombos: ServerCombo[] = [];
  try {
    const list = await community.get<{ combos: ServerCombo[]; versions?: { version: string }[] }>("combos", extra);
    serverCombos = list?.combos ?? [];
    versions = (list?.versions ?? []).map((v) => v.version);
    for (const c of serverCombos) {
      const k = recordKey(c.track, c.track_course, c.car_class);
      if (c.best_driver) leaders.set(k, c.best_driver);
      records.set(k, c.best);
      const sec = sectorsOf(c);
      if (sec) recordSectors.set(k, sec);
    }
  } catch {
    /* colonne vide : les positions restent affichées */
  }
  // Positions par petits paquets (pas de rafale sur le serveur).
  const out: Row[] = [];
  for (let i = 0; i < mine.length; i += 4) {
    const part = await Promise.all(
      mine.slice(i, i + 4).map(async (combo) => {
        const q = { ...comboQuery(combo), ...extra };
        return {
          combo,
          q,
          pos: await community.get<CommunityPosition>("combos/position", { ...q, time: combo.best }).catch(() => null),
          leader: leaders.get(recordKey(combo.track, combo.track_course, combo.car_class)) ?? null,
          record: records.get(recordKey(combo.track, combo.track_course, combo.car_class)) ?? null,
          recordSectors: recordSectors.get(recordKey(combo.track, combo.track_course, combo.car_class)) ?? null,
        };
      }),
    );
    out.push(...part);
  }
  // Tous les autres classements aussi (même circuits jamais roulés) : meilleurs temps de
  // toutes les classes, sans place pour le joueur.
  const mineKeys = new Set(mine.map((c) => recordKey(c.track, c.track_course, c.car_class)));
  for (const c of serverCombos) {
    const k = recordKey(c.track, c.track_course, c.car_class);
    if (mineKeys.has(k)) continue;
    out.push({
      combo: { track: c.track, track_course: c.track_course, car_class: c.car_class, car_model: c.best_car, best: c.best, last_played: 0 },
      q: { track: c.track, course: c.track_course, class: c.car_class, ...extra },
      pos: null,
      leader: c.best_driver ?? null,
      record: c.best,
      recordSectors: sectorsOf(c),
      other: true,
    });
  }
  return { stats: st, rows: out, versions, offline: false, at: Date.now() };
}

/** Charge (ou rejoint le chargement en cours) les positions pour ces filtres. */
function loadMyPositions(q: MyPositionsQuery): Promise<MyPositionsData> {
  const key = positionsKey(q);
  const running = positionsInflight.get(key);
  if (running) return running;
  const p = fetchMyPositions(q)
    .then((d) => {
      positionsCache.set(key, d);
      // Quelques jeux de filtres seulement : on oublie les plus anciens.
      while (positionsCache.size > 8) positionsCache.delete(positionsCache.keys().next().value!);
      return d;
    })
    .finally(() => positionsInflight.delete(key));
  positionsInflight.set(key, p);
  return p;
}

/**
 * Précharge l'onglet « Ma position » (filtres par défaut) en tâche de fond, pour que la
 * page Classements s'affiche sans attente. Appelé par l'app au lancement et après
 * chaque nouvelle donnée indexée.
 */
export function preloadMyPositions(): void {
  if (!isTauri()) return;
  const { dataVersion } = useAppStore.getState();
  const version = readPersisted(localStorage, VERSION_KEY, "") || null;
  const versionExact = readPersisted(localStorage, VERSION_EXACT_KEY, false) ?? false;
  void loadMyPositions({ dataVersion, session: "", mode: "", version, versionExact }).catch(() => {});
}

/** Titre de la colonne des niveaux : la source réellement servie (D-108) ; « Niveau » tant qu'elle est inconnue. */
function levelTitleKey(benchmarks: PaceBenchmark[] | null): string {
  const src = benchmarkSource(benchmarks);
  return src === "community" ? "leaderboard.colLevelCommunity" : src === "ohne" ? "leaderboard.colLevel" : "leaderboard.colLevelAny";
}

function MyPosition({ showOhne }: { showOhne: boolean }) {
  const { t } = useTranslation();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [benchmarks, setBenchmarks] = useState<PaceBenchmark[] | null>(null);
  useEffect(() => {
    if (showOhne) fetchBenchmarks().then(setBenchmarks).catch(() => setBenchmarks(null));
  }, [showOhne]);
  const [status, setStatus] = useState<CommunityStatus | null>(null);
  const [stats, setStats] = useState<CommunityStats | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  /** Lecture échouée sans rien à afficher : message et « Réessayer ». */
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  /** Circuit dont le classement toutes classes est ouvert (clic sur son nom). */
  const [openTrack, setOpenTrack] = useState<string | null>(null);
  // Combo (ou circuit toutes classes) ouvert : sa ligne remonte en haut de l'écran, sous
  // l'en-tête de l'app, pour que le détail occupe la fenêtre au lieu de déborder en bas.
  useEffect(() => {
    const sel = open ? `[data-combo="${CSS.escape(open)}"]` : openTrack ? `[data-track="${CSS.escape(openTrack)}"]` : null;
    if (sel) document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [open, openTrack]);
  const [collapsed, setCollapsed] = usePageState<Set<string>>("classement.collapsed", () => new Set());
  // Filtres (barre + clic sur une cellule, comme Sessions / Records).
  const [fTrack, setFTrack] = usePageState("classement.track", "", { persist: true });
  const [fCourse, setFCourse] = usePageState("classement.course", "", { persist: true });
  const [fClass, setFClass] = usePageState("classement.class", "", { persist: true });
  const [fCar, setFCar] = usePageState("classement.car", "", { persist: true });
  const [fSession, setFSession] = usePageState<"" | "race" | "qualify" | "practice">("classement.session", "", {
    persist: true,
    allowed: ["", "race", "qualify", "practice"],
  });
  const [fMode, setFMode] = usePageState<"" | "online" | "offline">("classement.mode", "", {
    persist: true,
    allowed: ["", "online", "offline"],
  });
  const [fVersion, setFVersion] = usePageState(VERSION_KEY, "", { persist: true });
  const [versionExact, setVersionExact] = usePageState(VERSION_EXACT_KEY, false, { persist: true });
  const [serverVersions, setServerVersions] = useState<string[]>([]);
  // « Mes combos » : n'affiche que les combos roulés, teintés orange (re-clic = liste complète).
  // Retenu d'une visite et d'un lancement à l'autre, comme les filtres.
  const [showMine, setShowMine] = usePageState("classement.showMine", false, { persist: true });
  // Lien du Coach IA (`?combo=circuit|tracé|classe`) : filtre sur ce combo et ouvre son classement.
  const [params, setParams] = useSearchParams();
  const linkedCombo = params.get("combo");
  useEffect(() => {
    if (!linkedCombo) return;
    const [track = "", course = "", cls = ""] = linkedCombo.split("|");
    setFTrack(track);
    setFCourse(course);
    setFClass(cls);
    setFCar("");
    setFSession("");
    setFMode("");
    setFVersion("");
    setOpen(linkedCombo);
    const next = new URLSearchParams(params);
    next.delete("combo");
    setParams(next, { replace: true });
  }, [linkedCombo]); // eslint-disable-line react-hooks/exhaustive-deps
  const localVersions = useAppStore((s) => s.gameVersions);
  // Versions du serveur ET des séances locales (seules hors ligne), la plus récente d'abord.
  // Le choix en cours reste listé même si la liste du serveur manque.
  const versionOptions = useMemo(
    () =>
      [...new Set([...serverVersions, ...localVersions.map(gameMinor), ...(fVersion ? [fVersion] : [])])].sort((a, b) =>
        compareMinor(b, a),
      ),
    [serverVersions, localVersions, fVersion],
  );
  const hasFilters = !!(fTrack || fCourse || fClass || fCar || fSession || fMode || fVersion);
  const clearFilters = () => {
    setFTrack("");
    setFCourse("");
    setFClass("");
    setFCar("");
    setFSession("");
    setFMode("");
    setFVersion("");
  };
  /** Clic sur une cellule : filtre sur sa valeur (re-clic = retire le filtre). */
  const cellFilter = (setter: (v: string) => void, current: string, value: string) => (e: React.MouseEvent) => {
    e.stopPropagation();
    setter(current === value ? "" : value);
  };

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    community.status().then((s) => !cancelled && setStatus(s)).catch((e) => logError("classement.status", e));
    const q: MyPositionsQuery = {
      dataVersion,
      session: fSession,
      mode: fMode,
      version: fVersion || null,
      versionExact,
    };
    const apply = (d: MyPositionsData) => {
      if (cancelled) return;
      setLoadError(false);
      setOffline(d.offline);
      if (d.stats) setStats(d.stats);
      if (d.versions.length) setServerVersions(d.versions);
      setRows(d.rows);
    };
    // Préchargé (lancement de l'app) ou déjà vu : affichage immédiat, puis rafraîchi
    // en arrière-plan si la donnée a plus d'une minute.
    const cached = positionsCache.get(positionsKey(q));
    if (cached) apply(cached);
    else setOffline(false);
    if (!cached || Date.now() - cached.at > POSITIONS_FRESH_MS) {
      loadMyPositions(q)
        .then(apply)
        .catch((e) => {
          logError("classement.positions", e);
          // Donnée déjà affichée (cache) : on la garde ; sinon l'erreur remplace l'attente.
          if (!cancelled && !cached) setLoadError(true);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [dataVersion, fSession, fMode, fVersion, versionExact, attempt]);

  const options = useMemo(() => {
    const all = rows ?? [];
    const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b));
    return {
      tracks: uniq(all.map((r) => r.combo.track)),
      courses: uniq(all.filter((r) => !fTrack || r.combo.track === fTrack).map((r) => courseName(r.combo.track, r.combo.track_course))),
      classes: uniq(all.map((r) => r.combo.car_class)),
      cars: uniq(all.filter((r) => !fClass || r.combo.car_class === fClass).map((r) => r.combo.car_model)),
    };
  }, [rows, fTrack, fClass]);
  // Filtres relus d'un lancement précédent : circuit, tracé, classe ou voiture
  // disparus des données → retour à « tous ».
  useDropStaleChoice(fTrack, setFTrack, rows ? options.tracks : null, "");
  useDropStaleChoice(fCourse, setFCourse, rows ? options.courses : null, "");
  useDropStaleChoice(fClass, setFClass, rows ? options.classes : null, "");
  useDropStaleChoice(fCar, setFCar, rows ? options.cars : null, "");

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows ?? []) {
      const c = r.combo;
      if ((fTrack && c.track !== fTrack) || (fCourse && courseName(c.track, c.track_course) !== fCourse)) continue;
      if ((fClass && c.car_class !== fClass) || (fCar && c.car_model !== fCar)) continue;
      if (showMine && r.other) continue;
      m.set(c.track, [...(m.get(c.track) ?? []), r]);
    }
    // Dans chaque circuit, regroupement par TRACÉ : le principal (même nom que le circuit)
    // d'abord, puis les plus fournis ; dans un tracé, les classes dans l'ordre de l'app.
    // Les circuits non officiels passent après ceux du jeu.
    return unofficialLast([...m.entries()], ([track]) => track).map(([track, list]) => {
      const count = new Map<string, number>();
      for (const r of list) count.set(r.combo.track_course, (count.get(r.combo.track_course) ?? 0) + 1);
      const rank = (c: string) => (c === track ? -1e9 : -(count.get(c) ?? 0));
      const sorted = list
        .map((r, i) => ({ r, i }))
        .sort(
          (a, b) =>
            rank(a.r.combo.track_course) - rank(b.r.combo.track_course) ||
            a.r.combo.track_course.localeCompare(b.r.combo.track_course) ||
            classRank(a.r.combo.car_class) - classRank(b.r.combo.car_class) ||
            a.i - b.i,
        )
        .map((x) => x.r);
      return [track, sorted] as [string, Row[]];
    });
  }, [rows, fTrack, fCourse, fClass, fCar, showMine]);

  // Tous les combos où le joueur a une place (provisoires compris, comme le tableau) ;
  // « définitifs » = 20 pilotes ou plus.
  const placed = (rows ?? []).filter((r) => r.pos);
  const ranked = placed.filter((r) => r.pos!.drivers >= RANKED_MIN);
  const myTag = status?.registered ? status.tag : null;
  // Place réelle, de 0 (1er) à 1 (dernier) : le « top % » ne compare pas (1er sur 1 = top 100 %).
  const place = (r: Row) => gaugePct(r.pos!.rank, r.pos!.drivers) / 100;
  // Meilleur classement : meilleure place, puis le plus disputé (un record à 10 pilotes > à 1).
  const best = placed.reduce<Row | null>(
    (a, r) => (!a || place(r) < place(a) || (place(r) === place(a) && r.pos!.drivers > a.pos!.drivers) ? r : a),
    null,
  );
  // Position moyenne, exprimée comme un « top % » (1er partout = top 1 %).
  const avg = placed.length
    ? Math.max(1, Math.round((placed.reduce((s, r) => s + place(r), 0) / placed.length) * 100))
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-garage text-3xl font-semibold uppercase tracking-wide">
            {t("leaderboard.title")} <span className="text-primary contrast:text-foreground">{t("leaderboard.titleAccent")}</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("leaderboard.subtitle")}</p>
        </div>
        {/* Colonne de droite : le lien vers le site (action secondaire, sans cadre), puis l'encart « partage désactivé ». */}
        <div className="flex flex-col items-end gap-2">
          <Button asChild variant="ghost" size="sm" className="-mr-2.5 gap-1.5 px-2.5 text-muted-foreground hover:text-foreground contrast:text-personal-time [&_svg]:size-3.5">
            <a href={siteLink("classements.html", myTag ? { me: myTag } : {})} target="_blank" rel="noreferrer">
              {t("leaderboard.siteLink")}
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
          {status && !status.enabled && (
            <div className="flex max-w-xl items-center gap-3 rounded-lg border border-border/60 bg-card px-3 py-2 text-sm">
              <span className="text-muted-foreground">{t("leaderboard.sharingOff")}</span>
              <Button asChild size="sm" className="shrink-0 gap-1.5">
                {/* Droit sur l'interrupteur « Partager mes meilleurs tours » (il clignote), pas sur le titre de section. */}
                <Link to={`/config?cat=share&label=${encodeURIComponent(t("community.shareTitle"))}`}>
                  <Share2 className="h-3.5 w-3.5" />
                  {t("leaderboard.goConfig")}
                </Link>
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Avatar Steam voulu (défaut) mais pas encore récupéré : un clic, une connexion Steam. */}
      {status && status.enabled && status.avatar && !status.avatar_ready && status.steam_linked && !status.anonymous && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-card px-3 py-2 text-sm">
          <span className="text-muted-foreground">{t("community.avatarPrompt")}</span>
          <AvatarFetch status={status} withDecline onDone={() => community.status().then(setStatus).catch(() => {})} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile
          label={t("leaderboard.tileCombos")}
          value={String(placed.length)}
          sub={t("leaderboard.tileCombosSub", { count: (rows ?? []).filter((r) => !r.other).length, ranked: ranked.length })}
          icon={Target}
        />
        <Tile
          label={t("leaderboard.tileBest")}
          value={best ? standing(t, best.pos!.top_pct, best.pos!.rank, best.pos!.drivers).label : "—"}
          sub={best ? `${best.combo.track} · ${classLabel(best.combo.car_class)} · ${best.pos!.rank}/${best.pos!.drivers}` : undefined}
          icon={Star}
          accent={best ? standing(t, best.pos!.top_pct, best.pos!.rank, best.pos!.drivers).tone : undefined}
        />
        <Tile
          label={t("leaderboard.tileAvg")}
          value={avg != null ? standing(t, avg).label : "—"}
          sub={t("leaderboard.tileAvgSub")}
          icon={Trophy}
          accent={avg != null ? standing(t, avg).tone : undefined}
        />
        <Tile
          label={t("leaderboard.tileShared")}
          value={String(status?.sent ?? 0)}
          icon={Share2}
          sub={status?.enabled && (
            <span className="mt-0.5 inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-800 dark:text-emerald-300">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
              {t("leaderboard.sharingOn")}
            </span>
          )}
        />
        <Tile
          label={t("leaderboard.tileDrivers")}
          value={stats ? stats.drivers.toLocaleString() : "—"}
          sub={stats ? t("leaderboard.tileDriversSub", { count: stats.drivers_7d }) : undefined}
          icon={Users}
        />
      </div>

      {offline && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          {t("leaderboard.offline")}
        </p>
      )}

      <h2 className="font-garage text-2xl font-semibold uppercase tracking-wide text-foreground">
        {t("leaderboard.banner")}
      </h2>

      {rows === null && loadError && (
        <LoadError
          onRetry={() => {
            setLoadError(false);
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {rows === null && !loadError && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t("leaderboard.loading")}
        </p>
      )}
      {rows?.length === 0 && <p className="text-sm text-muted-foreground">{t("leaderboard.empty")}</p>}

      {rows !== null && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 p-3">
            <FilterField
              icon={Flag}
              label={t("sessions.fCircuit")}
              value={fTrack}
              onChange={(v) => {
                setFTrack(v);
                setFCourse("");
              }}
              options={trackItems(options.tracks, t("sessions.allTracks"), t("trackMods.introTitle"))}
            />
            {/* Mod à tracé unique : ce filtre ne ferait que répéter le circuit. */}
            {options.courses.length > (isUnofficialTrack(fTrack) ? 1 : 0) && (
              <FilterField
                icon={Route}
                label={t("sessions.fLayout")}
                value={fCourse}
                onChange={setFCourse}
                options={trackItems(options.courses, t("sessions.allLayouts"), t("trackMods.introTitle"))}
              />
            )}
            <FilterField
              icon={Tag}
              label={t("sessions.fClass")}
              value={fClass}
              onChange={(v) => {
                setFClass(v);
                setFCar("");
              }}
              options={[{ value: "", label: t("sessions.allClasses") }, ...options.classes.map((v) => ({ value: v, label: classLabel(v) }))]}
            />
            <FilterField
              icon={Car}
              label={t("sessions.fCar")}
              value={fCar}
              onChange={setFCar}
              className="max-w-[260px]"
              options={[{ value: "", label: t("sessions.allCars") }, ...options.cars.map((v) => ({ value: v, label: v }))]}
            />
            <FilterField
              icon={Timer}
              label={t("sessions.fSession")}
              value={fSession}
              onChange={(v) => setFSession(v as typeof fSession)}
              options={[
                { value: "", label: t("sessions.allTypes") },
                { value: "race", label: t("leaderboard.sRace") },
                { value: "qualify", label: t("leaderboard.sQualify") },
                { value: "practice", label: t("leaderboard.sPractice") },
              ]}
            />
            <FilterField
              icon={Globe}
              label={t("sessions.fMode")}
              value={fMode}
              onChange={(v) => setFMode(v as typeof fMode)}
              options={[
                { value: "", label: t("sessions.allSettings") },
                { value: "online", label: t("sessions.online") },
                { value: "offline", label: t("sessions.offline") },
              ]}
            />
            {versionOptions.length > 0 && (
              <FilterField
                icon={Package}
                label={t("sessions.fVersion")}
                value={fVersion}
                onChange={setFVersion}
                options={[
                  { value: "", label: t("header.allVersions") },
                  ...versionOptions.map((v) => ({ value: v, label: `${versionExact ? "=" : "≥"} ${v}` })),
                ]}
              />
            )}
            {fVersion && (
              <label className="flex cursor-pointer select-none items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-primary"
                  checked={versionExact}
                  onChange={(e) => setVersionExact(e.target.checked)}
                />
                {t("sessions.versionExact")}
              </label>
            )}
            {/* « Mes combos » : sans fond quand inactif ; actif = fond orange + coupe jaune.
                Survol teinté orange dans les deux états (le survol « outline » par défaut est
                quasi blanc en thème clair, illisible). */}
            <Button
              variant={showMine ? "default" : "outline"}
              size="sm"
              className={cn(
                "h-7 gap-1.5 text-xs contrast:h-9 contrast:text-[13px]",
                showMine
                  ? "hover:bg-primary/85 hover:text-primary-foreground contrast:bg-filter-action contrast:text-filter-action-foreground contrast:hover:bg-filter-action-hover contrast:hover:text-filter-action-foreground"
                  : "hover:border-primary hover:bg-primary/10 hover:text-primary contrast:hover:border-selection-border contrast:hover:bg-selection contrast:hover:text-foreground",
              )}
              aria-pressed={showMine}
              onClick={() => setShowMine(!showMine)}
            >
              {showMine && <Trophy className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400 contrast:fill-none contrast:text-current" />}
              {t("leaderboard.onlyMine")}
            </Button>
            {hasFilters && (
              <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs text-primary hover:text-primary contrast:text-selection-border" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" /> {t("sessions.clearFilters")}
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      {!!rows?.length && groups.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("leaderboard.noMatch")}</p>
      )}

      {groups.map(([track, list]) => {
        const isCollapsed = collapsed.has(track);
        const trackOpen = openTrack === track;
        // Un combo (ou un classement toutes classes) est ouvert : le reste est grisé pour que la
        // sélection saute aux yeux ; le survol rend sa pleine opacité à ce qui est grisé.
        const openHere = !!open && open.startsWith(`${track}|`);
        const dimCard = (!!open || !!openTrack) && !openHere && !trackOpen;
        const openCourse = openHere ? open!.split("|")[1] : null;
        // Toutes classes : le tracé principal s'il est dans la liste, sinon le premier.
        const mainCourse = list.find((r) => r.combo.track_course === track)?.combo.track_course ?? list[0].combo.track_course;
        return (
          // Même présentation que les tableaux du tableau de bord : en-tête de circuit
          // repliable, ligne de titres contrastée, bloc « performance » teinté.
          <Card
            key={track}
            data-track={track}
            className={cn("scroll-mt-16 overflow-hidden transition-opacity", dimCard && "opacity-40 hover:opacity-100")}
          >
            <div
              className="group flex cursor-pointer items-center gap-2 bg-primary/30 px-3 py-1.5 transition-colors hover:bg-primary/40 dark:bg-primary/25 contrast:border-b contrast:border-border contrast:bg-secondary contrast:py-2 contrast:hover:bg-accent"
              onClick={() =>
                setCollapsed((s) => {
                  const n = new Set(s);
                  if (n.has(track)) n.delete(track);
                  else n.add(track);
                  return n;
                })
              }
            >
              <ChevronDown
                className={cn("h-3.5 w-3.5 text-yellow-700 transition-transform dark:text-yellow-300 contrast:text-muted-foreground", isCollapsed && "-rotate-90")}
              />
              <TrackFlag track={track} className="h-3.5 w-auto rounded-[2px] shadow-sm ring-1 ring-black/20" />
              {/* Nom du circuit : tous les temps de toutes les classes (le filtre par circuit
                  reste dans la barre de filtres). */}
              <Tip content={t("leaderboard.allClassesTip")}>
                <button
                  type="button"
                  onClick={(e) => (e.stopPropagation(), setOpenTrack(trackOpen ? null : track))}
                  aria-expanded={trackOpen}
                  className={cn(
                    "rounded px-1 text-xs font-semibold uppercase tracking-[0.12em] text-yellow-700 hover:underline dark:text-yellow-300 contrast:text-base contrast:font-bold contrast:normal-case contrast:tracking-normal contrast:text-foreground",
                    trackOpen && "bg-primary text-primary-foreground no-underline dark:text-primary-foreground contrast:bg-selection contrast:text-foreground",
                  )}
                >
                  {track}
                </button>
              </Tip>
              {isUnofficialTrack(track) && (
                <Tip content={t("trackMods.introWhat")}>
                  <span className="rounded border border-border bg-background px-1.5 py-0 text-micro font-semibold text-muted-foreground contrast:bg-rail contrast:text-xs">
                    {t("leaderboard.unofficial")}
                  </span>
                </Tip>
              )}
              <span className="rounded-full bg-primary/20 px-1.5 py-0 text-micro font-bold tabular-nums text-yellow-700 dark:text-yellow-300 contrast:rounded contrast:border contrast:border-border contrast:bg-rail contrast:text-xs contrast:text-muted-foreground">
                {list.length}
              </span>
            </div>
            {trackOpen && (
              <div className="border-b border-border/60">
                <p className="px-4 pt-3 text-xs font-semibold text-primary">
                  {t("leaderboard.allClassesTitle", { course: courseName(track, mainCourse) })}
                </p>
                <ComboDetail q={{ track, course: mainCourse }} myBest={null} myRank={null} myTag={myTag} />
              </div>
            )}
            {!isCollapsed && (
              <div className="overflow-x-auto">
                {/* Largeurs fixes : colonnes alignées d'un circuit à l'autre. */}
                <Table className="w-full min-w-[1240px] table-fixed text-xs contrast:min-w-[1400px] contrast:text-sm">
                  <colgroup>
                    <col className="w-[64px]" />
                    <col className="w-[110px]" />
                    <col className="w-[210px] contrast:w-[170px]" />
                    <col />
                    <col className="w-[84px]" />
                    {/* Secteurs du tour record, chacun dans sa colonne. */}
                    <col className="w-[80px]" />
                    <col className="w-[80px]" />
                    <col className="w-[80px]" />
                    <col className="w-[110px]" />
                    <col className="w-[100px]" />
                    <col className="w-[190px] contrast:w-[118px]" />
                    <col className="w-[180px] contrast:w-[116px]" />
                    {showOhne && <col className="w-[130px]" />}
                    <col className="w-[80px] contrast:w-[64px]" />
                  </colgroup>
                  <TableHeader className="contrast:[&_tr]:border-border contrast:[&_tr]:bg-rail">
                    <TableRow className="border-primary/40">
                      <TableHead className={POSITION_HEAD}>{t("leaderboard.details")}</TableHead>
                      <TableHead className={cn(POSITION_HEAD, "text-left")}>{t("leaderboard.colClass")}</TableHead>
                      <TableHead className={cn(POSITION_HEAD, "text-left")}>{t("leaderboard.colLeader")}</TableHead>
                      <TableHead className={cn(POSITION_HEAD, "text-left")}>{t("leaderboard.colCar")}</TableHead>
                      <TableHead className={cn(POSITION_HEAD, "text-right")}>{t("leaderboard.colRecord")}</TableHead>
                      {(["S1", "S2", "S3"] as const).map((s) => (
                        <TableHead key={s} className={cn(POSITION_HEAD, "px-3 text-right")} title={t("leaderboard.recordSectorsTip")}>
                          {s}
                        </TableHead>
                      ))}
                      <TableHead className={cn(POSITION_HEAD, "text-right contrast:bg-transparent contrast:text-personal-time", GROUP_SEP, PERF_HEAD)}>{t("leaderboard.colTime")}</TableHead>
                      <TableHead className={cn(POSITION_HEAD, "text-right contrast:bg-transparent", PERF_HEAD)}>{t("leaderboard.colGap")}</TableHead>
                      <TableHead className={cn(POSITION_HEAD, "text-left contrast:bg-transparent", PERF_HEAD)}>{t("leaderboard.colRank")}</TableHead>
                      <TableHead className={cn(POSITION_HEAD, "text-left contrast:bg-transparent", PERF_HEAD)}>{t("leaderboard.colWhere")}</TableHead>
                      {showOhne && <TableHead className={cn(POSITION_HEAD, "contrast:bg-transparent", GROUP_SEP, PERF_HEAD)}>{t(levelTitleKey(benchmarks))}</TableHead>}
                      <TableHead className={POSITION_HEAD}>{t("leaderboard.colVersion")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map((r, i) => {
                      const key = `${r.combo.track}|${r.combo.track_course}|${r.combo.car_class}`;
                      // Sous-titre de tracé : plusieurs tracés dans ce circuit, ou un seul au nom différent.
                      const courses = new Set(list.map((x) => courseName(track, x.combo.track_course)));
                      const withCourses = courses.size > 1 || !courses.has(track);
                      const newCourse = withCourses && (i === 0 || list[i - 1].combo.track_course !== r.combo.track_course);
                      const isRanked = !!r.pos && r.pos.drivers >= RANKED_MIN;
                      const isOpen = open === key;
                      // Position affichée dès le 1er pilote (comme sur le site) ; sous 20 pilotes,
                      // le classement est simplement signalé « provisoire ».
                      const st = r.pos ? standing(t, r.pos.top_pct, r.pos.rank, r.pos.drivers) : null;
                      return (
                        <Fragment key={key}>
                          {newCourse && (
                            <TableRow
                              className={cn(
                                "transition-opacity hover:bg-transparent",
                                openCourse !== null && r.combo.track_course !== openCourse && "opacity-40",
                              )}
                            >
                              <TableCell
                                colSpan={showOhne ? 14 : 13}
                                className="border-t border-primary/25 bg-primary/[0.07] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-yellow-700 dark:text-yellow-300 contrast:border-border contrast:bg-layout-heading contrast:py-1.5 contrast:text-[13px] contrast:font-semibold contrast:normal-case contrast:tracking-normal contrast:text-foreground"
                              >
                                <span
                                  className="cursor-pointer hover:underline"
                                  title={t("leaderboard.clickFilter")}
                                  onClick={cellFilter(setFCourse, fCourse, courseName(track, r.combo.track_course))}
                                >
                                  ↳ {courseName(track, r.combo.track_course)}
                                </span>
                              </TableCell>
                            </TableRow>
                          )}
                          <TableRow
                            data-combo={isOpen ? undefined : key}
                            className={cn(
                              "group scroll-mt-16 contrast:[&>td]:py-2.5",
                              // Essai : ligne sans temps à toi plus basse et plus discrète.
                              r.other && !r.pos && !isOpen && "text-muted-foreground [&>td]:py-1",
                              i % 2 === 1 && "bg-muted/30",
                              // Combo ouvert : sa ligne cède la place au bandeau du détail (pas de doublon
                              // avec le 1er du classement ni avec votre position).
                              isOpen && "hidden",
                              // « Mes combos » : les combos roulés teintés en orange, les autres estompés.
                              showMine && (r.other ? "opacity-45" : "bg-orange-500/15 font-semibold contrast:bg-card contrast:font-normal"),
                              i % 2 === 1 && "contrast:bg-muted/65",
                              // Combo ouvert : teinte nette (l'emporte sur les précédentes), barre
                              // à gauche prolongée sur tout le détail (cf. cellule du détail).
                              isOpen && "bg-primary/10 font-semibold opacity-100 hover:bg-primary/15",
                              // Autres lignes du même circuit grisées tant qu'un combo est ouvert.
                              openHere && !isOpen && "opacity-40 transition-opacity hover:opacity-100",
                            )}
                          >
                            {/* Détail : œil en tête de ligne, comme les autres pages (pas de détail sans position). */}
                            <TableCell
                              className={cn(
                                "px-2 py-1.5",
                                showMine && !r.other && "shadow-[inset_5px_0_0_#f97316] contrast:shadow-none",
                                isOpen && "shadow-[inset_5px_0_0_var(--color-primary)]",
                              )}
                            >
                              {(r.pos || r.other) && (
                                <div className="flex justify-center">
                                  <Tip content={isOpen ? t("leaderboard.hide") : t("leaderboard.details")}>
                                    <button
                                      type="button"
                                      onClick={() => setOpen(isOpen ? null : key)}
                                      aria-label={isOpen ? t("leaderboard.hide") : t("leaderboard.details")}
                                      aria-expanded={isOpen}
                                      className={cn(
                                        "flex h-5 w-5 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                        isOpen
                                          ? "bg-primary text-primary-foreground"
                                          : "bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground contrast:bg-transparent contrast:text-muted-foreground contrast:hover:bg-selection contrast:hover:text-accent-foreground"
                                      )}
                                    >
                                      <Eye className="h-3 w-3" />
                                    </button>
                                  </Tip>
                                </div>
                              )}
                            </TableCell>
                            {/* Clic sur la classe : le classement de la classe (comme l'œil) ; le
                                filtre par classe reste dans la barre de filtres. */}
                            <TableCell
                              className={cn("px-2 py-1.5", (r.pos || r.other) && "cursor-pointer")}
                              title={r.pos || r.other ? (isOpen ? t("leaderboard.hide") : t("leaderboard.details")) : undefined}
                              onClick={() => (r.pos || r.other) && setOpen(isOpen ? null : key)}
                            >
                              <ClassBadge carClass={r.combo.car_class} size="sm" />
                            </TableCell>
                            {/* Pilote du record en début de ligne, comme sur le site. */}
                            <LeaderCell row={r} myTag={myTag} />
                            <TableCell className="px-2 py-1.5">
                              <div className="flex items-center gap-2">
                                <CarLogo carName={r.combo.car_model} className="h-5 w-5 shrink-0 object-contain opacity-80" />
                                <span className="min-w-0 truncate">
                                  <span
                                    className="cursor-pointer font-medium hover:text-primary"
                                    title={t("leaderboard.clickFilter")}
                                    onClick={cellFilter(setFCar, fCar, r.combo.car_model)}
                                  >
                                    {r.combo.car_model}
                                  </span>
                                  {!withCourses && courseName(track, r.combo.track_course) !== track && (
                                    <span
                                      className="block cursor-pointer text-micro font-normal text-muted-foreground hover:text-primary"
                                      title={t("leaderboard.clickFilter")}
                                      onClick={cellFilter(setFCourse, fCourse, courseName(track, r.combo.track_course))}
                                    >
                                      {r.combo.track_course}
                                    </span>
                                  )}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="px-2 py-1.5 text-right font-mono font-semibold">
                              {r.record != null ? formatTime(r.record) : "—"}
                            </TableCell>
                            {/* Secteurs du tour record (demande de Cris), une colonne chacun. */}
                            {[0, 1, 2].map((k) => {
                              // Écart de mon meilleur tour au record sur ce secteur (vert si je suis plus rapide).
                              const mine = r.other ? null : [r.combo.best_s1, r.combo.best_s2, r.combo.best_s3][k];
                              const gap = mine != null && r.recordSectors ? mine - r.recordSectors[k] : null;
                              return (
                                <TableCell key={k} className="px-3 py-1.5 text-right font-mono text-muted-foreground">
                                  {r.recordSectors ? formatSector(r.recordSectors[k]) : "—"}
                                  {gap != null && (
                                    <span
                                      className={cn(
                                        "block text-micro font-semibold",
                                        gap <= 0 ? "text-emerald-600 dark:text-emerald-400" : r.record ? gapTone((gap * 3) / r.record) : "",
                                      )}
                                      title={t("leaderboard.sectorGapTip", { s: k + 1 })}
                                    >
                                      {gap <= 0 ? "−" : "+"}
                                      {Math.abs(gap).toFixed(3)}
                                    </span>
                                  )}
                                </TableCell>
                              );
                            })}
                            {/* Essai 2026-12-13 : sans temps à toi dans cette classe, les colonnes du
                                joueur tiennent en une case grise (plus de tirets alignés). */}
                            {r.other && !r.pos ? (
                              <TableCell
                                colSpan={showOhne ? 6 : 5}
                                className={cn("px-3 py-1 text-center text-xs text-muted-foreground", GROUP_SEP)}
                              >
                                {offline ? "—" : t("leaderboard.noTime")}
                              </TableCell>
                            ) : (
                              <>
                              <TableCell className={cn("px-2 py-1.5 text-right font-mono font-bold text-emerald-500 contrast:bg-personal-cell contrast:text-personal-time", GROUP_SEP, PERF_CELL)}>
                                {r.other ? <span className="font-normal text-muted-foreground">—</span> : formatTime(r.combo.best)}
                              </TableCell>
                              <TableCell
                                className={cn(
                                  "px-2 py-1.5 text-right font-mono",
                                  r.pos && r.pos.rank > 1 && r.record ? gapTone(r.pos.gap_best / r.record) : "text-muted-foreground",
                                  PERF_CELL,
                                )}
                              >
                                {/* Clic sur l'écart : la session de votre meilleur tour (demande de Cris). */}
                                {r.pos && !r.other && r.combo.best_session_id != null ? (
                                  <Link
                                    to={`/sessions/${r.combo.best_session_id}?tab=laps`}
                                    title={t("leaderboard.openSession")}
                                    className="hover:underline"
                                  >
                                    {r.pos.rank === 1 ? "—" : `+${r.pos.gap_best.toFixed(3)}`}
                                  </Link>
                                ) : r.pos ? (r.pos.rank === 1 ? "—" : `+${r.pos.gap_best.toFixed(3)}`) : ""}
                              </TableCell>
                              {r.pos ? (
                                <>
                                  {/* Position et « Top » réunis : « 5 / 7 · Dernier ». */}
                                  <TableCell
                                    className={cn("px-2 py-1.5 whitespace-nowrap", PERF_CELL)}
                                    title={isRanked ? undefined : t("leaderboard.provisionalTip", { n: r.pos!.drivers, min: RANKED_MIN })}
                                  >
                                    <span className="font-mono">
                                      <b>{r.pos!.rank}</b>{" "}
                                      {/* Moins de 20 pilotes : effectif en orange (classement provisoire). */}
                                      <span className={isRanked ? "text-muted-foreground" : "font-semibold text-amber-600 dark:text-amber-400"}>
                                        / {r.pos!.drivers}
                                      </span>
                                    </span>
                                    <span className={cn("ml-2.5 font-bold contrast:ml-0 contrast:block contrast:text-xs contrast:font-medium contrast:text-muted-foreground", st!.tone)}>{st!.label}</span>
                                  </TableCell>
                                  <TableCell className={cn("px-2 py-1.5", PERF_CELL)}><Gauge pct={gaugePct(r.pos!.rank, r.pos!.drivers)} /></TableCell>
                                </>
                              ) : (
                                <TableCell colSpan={2} className={cn("px-2 py-1.5 text-xs text-muted-foreground", PERF_CELL)}>
                                  {offline ? "—" : r.other ? t("leaderboard.noTime") : t("leaderboard.noData")}
                                </TableCell>
                              )}
                              {/* Niveau OhneSpeed après la communauté : ce n'est pas le classement (demande de Cris, D-108). */}
                              {showOhne && (
                                <TableCell className={cn("px-2 py-1.5 text-center", GROUP_SEP, PERF_CELL)}>
                                  <TierBadge
                                    benchmarks={benchmarks}
                                    track={r.combo.track}
                                    layout={courseName(track, r.combo.track_course)}
                                    carClass={r.combo.car_class}
                                    lapSeconds={r.other ? null : r.combo.best}
                                  />
                                </TableCell>
                              )}
                              {/* Version du jeu du classement (la plus récente, ou celle du filtre). */}
                              <TableCell className="px-2 py-1.5 text-center font-mono text-muted-foreground">
                                {r.pos?.version ? gameMinor(r.pos.version) : "—"}
                              </TableCell>
                              </>
                            )}
                          </TableRow>
                          {isOpen && (
                            <TableRow data-combo={key} className="scroll-mt-16 hover:bg-transparent">
                              <TableCell
                                colSpan={showOhne ? 14 : 13}
                                className="border-b-2 border-primary/50 p-0 shadow-[inset_5px_0_0_var(--color-primary)]"
                              >
                                <ComboDetail
                                  q={r.q}
                                  myBest={r.other ? null : r.combo.best}
                                  myRank={r.pos?.rank ?? null}
                                  myPos={r.pos}
                                  myTag={myTag}
                                  onClose={() => setOpen(null)}
                                />
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

/**
 * Pilote du record du combo : « Vous » si c'est le joueur, sinon son nom (ou son repère s'il
 * est anonyme). Comme dans un classement ouvert : un clic sur un pseudo ouvre ses combos, un
 * clic sur un anonyme (pas de profil) la comparaison sur ce combo — sans ouvrir la ligne.
 */
function LeaderCell({ row, myTag }: { row: Row; myTag: string | null }) {
  const { t } = useTranslation();
  const l = row.leader;
  const mine = !!l && !!myTag && l.tag === myTag;
  const [prof, setProf] = useState(false);
  const [remote, setRemote] = useState<Record<string, string> | null>(null);
  const name = (d: LbRow["driver"]) =>
    d.name ? (d.homonym ? `${d.name} · ${d.tag}` : d.name) : t("leaderboard.anonDriver", { tag: d.tag });
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <TableCell className="px-2 py-1.5">
      {/* Les fenêtres sont portées hors du tableau, mais leurs clics remontent l'arbre React
          jusqu'à la ligne (qui ouvre le combo) : on les arrête ici. */}
      {l && !mine && (prof || remote) && (
        <span className="contents" onClick={stop}>
          {prof && (
            <DriverCombos
              driver={l}
              meTag={myTag}
              current={row.q}
              onClose={() => setProf(false)}
              onCompare={(cq) => {
                setProf(false);
                setRemote(cq);
              }}
            />
          )}
          {remote && <RemoteCompare q={remote} tag={l.tag} meTag={myTag} name={name} onClose={() => setRemote(null)} />}
        </span>
      )}
      {!l ? (
        <span className="text-muted-foreground">—</span>
      ) : mine ? (
        <span className="flex items-center font-semibold text-emerald-500">
          <DriverMarks d={l} />
          {t("leaderboard.recordYou")}
        </span>
      ) : l.name ? (
        <span className="flex min-w-0 items-center font-medium">
          <DriverMarks d={l} />
          <button
            type="button"
            onClick={(e) => (e.stopPropagation(), setProf(true))}
            title={t("leaderboard.profTip")}
            className="cursor-pointer truncate text-left hover:text-primary"
          >
            {l.name}
            {l.homonym && <span className="text-muted-foreground"> · {l.tag}</span>}
          </button>
        </span>
      ) : (
        <span className="flex items-center italic text-muted-foreground">
          <DriverMarks d={{}} />
          <button
            type="button"
            onClick={(e) => (e.stopPropagation(), setRemote(row.q))}
            title={t("leaderboard.cmpTip")}
            className="cursor-pointer truncate text-left italic hover:text-primary"
          >
            {t("community.anonTag", { tag: l.tag })}
          </button>
        </span>
      )}
    </TableCell>
  );
}
