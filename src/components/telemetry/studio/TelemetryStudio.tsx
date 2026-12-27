/**
 * Vue « Studio » de la télémétrie : la carte occupe tout le cadre et suit la
 * voiture, les deux tours (le mien et la référence) se lisent dans des cartes
 * pilote en haut, les courbes, les pneus et l'analyse sont dans un panneau à
 * onglets à droite, la lecture en bas du panneau. À gauche, un navigateur passe
 * de virage en virage (ou de secteur en secteur) et un encart explique la perte
 * du virage choisi à partir des mesures (freinage, vitesse mini, sortie).
 *
 * Tout l'état de données (fichier, tour, référence, réalignement, analyse,
 * lecture) vient de `TelemetryView` : cette vue n'est qu'une autre mise en page.
 */

import { useAppStore } from "@/stores/app";
import { converts, fmtUnit, toUnit, unitName, unitNum } from "@/lib/units";
import { wrapNav } from "@/lib/uiLogic";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ChevronLeft, Repeat, ChevronRight, Ghost, LayoutGrid, Map as MapIcon, Navigation, PanelRightClose, PanelRightOpen, Pause, Play, Loader2 } from "lucide-react";
import { TelemetryChart, type TelemetrySeries } from "@/components/telemetry/TelemetryChart";
import { TrackMap } from "@/components/telemetry/TrackMap";
import { TyreCard } from "@/components/telemetry/TyreCard";
import { StudioMap } from "./StudioMap";
import { StudioRadar } from "./StudioRadar";

// Three.js n'est chargé qu'à l'ouverture de la vue 3D.
const StudioMap3D = lazy(() => import("./StudioMap3D").then((m) => ({ default: m.StudioMap3D })));
import type { BrakeMark, CamMode } from "./StudioMap3D";
import { distanceGapAt, indexAtOrAfter, makeProjection, projectPoints, resampleByDist } from "@/lib/telemetry/studioGeom";
import { carModel, EXTRA_COLORS, LAP_COLORS, LINE_MODES, type LineMode } from "@/lib/telemetry/studio3d";
import { drivingRadar, focusGroups } from "@/lib/telemetry/drivingRadar";
import { brakeZoneEvidence, cornerMarkers, markerGaps, MARKERS, type BrakeZoneEvidence, type LapTrace } from "@/lib/telemetry/brakeZone";
import type { CornerAnalysis, LapAnalysis } from "@/lib/telemetry/analysis";
import type { TrackSurface } from "@/lib/telemetry/trackSurface";
import type { TelemetryChannelData, TelemetryMeta } from "@/lib/api";
import { gearLabel } from "@/lib/telemetry/format";
import { formatTime } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { usePageState } from "@/lib/usePageState";

type Phase = "braking" | "mid" | "exit";

/** Tour ajouté à la comparaison (même fichier que mon tour ou que la référence). */
export interface StudioExtraLap {
  key: string;
  /** Rang dans la liste des tours ajoutés : fixe la couleur, même quand un autre tour est masqué. */
  slot: number;
  lap: number;
  driver: string;
  lapTime: number | null;
  carName: string;
  carClass: string;
  data: TelemetryChannelData;
}

export interface StudioProps {
  /** Étiquette d'un virage détecté : numéro du circuit (« T8-9 »), le même que dit l'ingénieur. */
  cornerName: (n: number) => string;
  /** Même virage avec son nom devant : « Tosa (T7) ». */
  cornerTitle: (n: number) => string;
  meta: TelemetryMeta;
  refMeta: TelemetryMeta | null;
  data: TelemetryChannelData;
  refData: TelemetryChannelData | null;
  /** Tours en plus de la référence (deux au plus) ; affichés seulement avec une référence. */
  extras: StudioExtraLap[];
  lap: number | null;
  refLap: number | null;
  lapTime: number | null;
  refLapTime: number | null;
  /** Canaux de la référence réalignés par distance + delta cumulé (s). */
  compare: { map: Record<string, number[]>; delta: number[] } | null;
  analysis: LapAnalysis | null;
  trackSurface: TrackSurface | null;
  /** Altitude reconstruite (m) de chaque échantillon de `data` (vue 3D). */
  elevation: number[];
  /** Position affichée (survol compris quand la lecture est arrêtée). */
  idx: number;
  /** Tête de lecture seule : centre de la fenêtre des courbes (jamais la souris). */
  playIdx: number;
  setIdx: (i: number) => void;
  playing: boolean;
  togglePlay: () => void;
  setPlaying: (p: boolean) => void;
  speed: number;
  setSpeed: (s: number) => void;
  setHoverIdx: (i: number | null) => void;
  theme: "dark" | "light";
  /** Sélecteurs de tour et de référence (ceux de la vue classique). */
  controls: ReactNode;
  onExit: () => void;
  /** Retour à la liste des enregistrements. */
  onList: () => void;
  dominantPhase: (pl: CornerAnalysis["phaseLoss"]) => Phase | null;
}

const SPEEDS = [0.5, 1, 2, 4];
const WHEELS = ["FL", "FR", "RL", "RR"];

/** Fenêtre de zoom d'un virage (même cadrage que la vue classique). */
function cornerWindow(dist: number[], c: CornerAnalysis): [number, number] | null {
  const s = Math.max(dist[0] ?? 0, (dist[c.brakeIdx] ?? 0) - 40);
  const e = Math.min(dist[dist.length - 1] ?? 0, (dist[c.apexIdx] ?? 0) + 150);
  return e > s ? [s, e] : null;
}

/** Secteurs du tour : ruptures du canal « Current Sector ». */
function sectorWindows(sector: number[]): { n: number; from: number; to: number }[] {
  if (sector.length < 2) return [];
  const out: { n: number; from: number; to: number }[] = [];
  let from = 0;
  for (let k = 1; k < sector.length; k++) {
    if (sector[k] !== sector[k - 1]) {
      out.push({ n: out.length + 1, from, to: k - 1 });
      from = k;
    }
  }
  out.push({ n: out.length + 1, from, to: sector.length - 1 });
  return out.filter((s) => s.to - s.from > 10).map((s, k) => ({ ...s, n: k + 1 }));
}

export function TelemetryStudio(p: StudioProps) {
  const { t } = useTranslation();
  const { data, refData, compare, analysis } = p;
  const n = data.time.length;
  const i = Math.min(Math.max(0, Math.round(p.idx)), Math.max(0, n - 1));

  const ch = (d: TelemetryChannelData | null, name: string): number[] =>
    d?.channels.find((c) => c.name === name)?.values[0] ?? [];
  const wheel = (name: string): number[][] => data.channels.find((c) => c.name === name)?.values ?? [];
  // Tableaux stables d'un rendu à l'autre (calculs de la vue 3D mémorisés dessus).
  const wheelSpeed = useMemo(() => data.channels.find((c) => c.name === "Wheel Speed")?.values, [data]);
  const suspPos = useMemo(() => data.channels.find((c) => c.name === "Susp Pos")?.values, [data]);
  const refWheelSpeed = useMemo(() => refData?.channels.find((c) => c.name === "Wheel Speed")?.values ?? null, [refData]);
  const refSusp = useMemo(() => refData?.channels.find((c) => c.name === "Susp Pos")?.values ?? null, [refData]);
  const refSpeed = useMemo(() => refData?.channels.find((c) => c.name === "Ground Speed")?.values[0] ?? null, [refData]);

  const refThrottle = useMemo(() => refData?.channels.find((c) => c.name === "Throttle Pos")?.values[0] ?? null, [refData]);
  const refBrake = useMemo(() => refData?.channels.find((c) => c.name === "Brake Pos")?.values[0] ?? null, [refData]);

  const [tab, setTab] = useState<"telemetry" | "tyres" | "analysis">("telemetry");
  // Panneau des courbes : étroit par défaut (la carte garde la place, circuit entier visible), élargi à la demande.
  const [panelOpen, setPanelOpen] = usePageState<boolean>("telemetry.studioPanel", false);
  const [axis, setAxis] = useState<"dist" | "time">("dist");
  // Carte 3D (relief, caméra derrière la voiture) ou 2D vue du dessus ; choix mémorisé.
  const [view3d, setView3d] = usePageState<boolean>("telemetry.studio3d", true, { persist: true });
  // 2D : vue d'ensemble par défaut (circuit entier) ; 3D : poursuite, derrière la voiture.
  const [chase, setChase] = useState(view3d);
  const [ghost, setGhost] = useState(true);
  // Vue 3D : caméra suivie, couleur de la trajectoire, synchro du fantôme ; choix mémorisés.
  const [camMode, setCamMode] = usePageState<CamMode>("telemetry.studioCam", "chase", { persist: true, allowed: ["chase", "heli", "tv", "onboard"] });
  const [lineMode, setLineMode] = usePageState<LineMode>("telemetry.studioLineColor", "lap", { persist: true, allowed: LINE_MODES });
  const [ghostSync, setGhostSync] = usePageState<"time" | "dist">("telemetry.studioGhostSync", "time", { persist: true, allowed: ["time", "dist"] });
  const [loop, setLoop] = useState(false);
  const [viewMeters, setViewMeters] = useState(420);
  const [navMode, setNavMode] = useState<"corners" | "sectors">("corners");
  /** Élément choisi dans le navigateur (-1 = tout le tour). */
  const [navPos, setNavPos] = useState(-1);
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  // Mesures de mise en page : largeur des panneaux (la caméra centre la voiture
  // dans la zone libre) et hauteur de la zone des courbes (courbes pleine hauteur).
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const chartsRef = useRef<HTMLDivElement>(null);
  const [lay, setLay] = useState({ left: 330, right: 650, charts: 560 });
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      setLay({
        left: (leftRef.current?.offsetWidth ?? 300) + 24,
        right: (rightRef.current?.offsetWidth ?? 620) + 24,
        charts: chartsRef.current?.clientHeight ?? 560,
      });
    });
    for (const r of [leftRef, rightRef, chartsRef]) if (r.current) ro.observe(r.current);
    return () => ro.disconnect();
  }, [tab, panelOpen]);

  // ── Géométrie (projection commune aux deux tours) ─────────────────────────
  const lat = ch(data, "GPS Latitude");
  const lon = ch(data, "GPS Longitude");
  const geo = useMemo(() => {
    const proj = makeProjection(lat, lon);
    if (!proj) return null;
    const pts = projectPoints(proj, lat, lon);
    const rLat = refData?.channels.find((c) => c.name === "GPS Latitude")?.values[0];
    const rLon = refData?.channels.find((c) => c.name === "GPS Longitude")?.values[0];
    const refPts = rLat && rLon && rLat.length > 1 ? projectPoints(proj, rLat, rLon) : null;
    const surface = p.trackSurface
      ? {
          left: projectPoints(proj, p.trackSurface.leftLat, p.trackSurface.leftLon),
          right: projectPoints(proj, p.trackSurface.rightLat, p.trackSurface.rightLon),
        }
      : null;
    // Altitude de la référence : celle de mon tour à la même distance parcourue.
    let refElevation: number[] | null = null;
    if (refPts && refData && p.elevation.length) {
      const r0 = refData.dist[0] ?? 0;
      const m0 = data.dist[0] ?? 0;
      refElevation = new Array(refPts.length);
      let j = 0;
      for (let k = 0; k < refPts.length; k++) {
        const d = (refData.dist[k] ?? r0) - r0 + m0;
        while (j < data.dist.length - 1 && data.dist[j] < d) j++;
        refElevation[k] = p.elevation[j] ?? 0;
      }
    }
    return { pts, refPts, surface, refElevation };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, refData, p.trackSurface, p.elevation]);

  // Bords de piste de la vue 3D : objet stable (sinon le ruban, les vibreurs et
  // les lignes seraient recalculés à chaque image de la lecture → saccades).
  const surface3d = useMemo(
    () => (geo?.surface && p.trackSurface ? { ...geo.surface, progress: p.trackSurface.progress } : null),
    [geo, p.trackSurface],
  );

  const throttle = ch(data, "Throttle Pos");
  const brake = ch(data, "Brake Pos");

  // ── Instant courant : mon tour et la référence au même instant ────────────
  const t0 = data.time[0] ?? 0;
  const d0 = data.dist[0] ?? 0;
  const curTime = (data.time[i] ?? t0) - t0;
  const curDist = (data.dist[i] ?? d0) - d0;
  const gapM =
    refData && compare
      ? distanceGapAt(data.time[i] ?? 0, data.dist[i] ?? 0, t0, d0, refData.time, refData.dist)
      : null;
  // Fantôme au même instant (l'écart se voit en mètres) ou au même endroit (il se lit en secondes).
  const ghostIdx =
    refData && compare
      ? ghostSync === "dist"
        ? indexAtOrAfter(refData.dist, (refData.dist[0] ?? 0) + curDist)
        : indexAtOrAfter(refData.time, (refData.time[0] ?? 0) + curTime)
      : null;
  // Tours ajoutés : géométrie dans la même projection, canaux relus aux distances de mon tour.
  const extraLaps = useMemo(() => {
    if (!compare || !compare.delta.length) return [];
    const proj = makeProjection(lat, lon);
    if (!proj) return [];
    const refTime = data.time.map((v, k) => v - compare.delta[k]);
    return p.extras.flatMap((x) => {
      const la = ch(x.data, "GPS Latitude");
      const lo = ch(x.data, "GPS Longitude");
      if (la.length < 2 || lo.length < 2 || x.data.dist.length < 2) return [];
      const time = resampleByDist(data.dist, x.data.dist, x.data.time);
      const raw = time.map((v, q) => v - refTime[q]);
      return [
        {
          ...x,
          color: EXTRA_COLORS[p.theme][x.slot] ?? EXTRA_COLORS[p.theme][0],
          pts: projectPoints(proj, la, lo),
          elevation: p.elevation.length ? resampleByDist(x.data.dist, data.dist, p.elevation) : [],
          model: carModel(x.carName, x.carClass),
          /** Écart cumulé de ce tour face à la référence (s), sur l'axe de mon tour. */
          delta: raw.map((v) => v - raw[0]),
          map: Object.fromEntries(x.data.channels.map((c) => [c.name, resampleByDist(data.dist, x.data.dist, c.values[0])])) as Record<string, number[]>,
          trace: { dist: x.data.dist, speed: ch(x.data, "Ground Speed"), brake: ch(x.data, "Brake Pos"), throttle: ch(x.data, "Throttle Pos") } as LapTrace,
        },
      ];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.extras, data, compare, p.elevation, p.theme]);

  // Écart cumulé rapporté au début du tour (les horloges du fichier sont absolues).
  const deltaRel = useMemo(() => {
    if (!compare || !compare.delta.length) return null;
    const d0 = compare.delta[0];
    return compare.delta.map((v) => v - d0);
  }, [compare]);
  const delta = deltaRel?.[i] ?? null;
  const refAt = (name: string): number | null => compare?.map[name]?.[i] ?? null;

  // ── Navigateur : virages (pertes) ou secteurs ─────────────────────────────
  const corners = analysis?.corners ?? [];
  const sectors = useMemo(
    () => sectorWindows(data.channels.find((c) => c.name === "Current Sector")?.values[0] ?? []),
    [data],
  );
  const totalGap = compare && compare.delta.length > 1 ? compare.delta[compare.delta.length - 1] - compare.delta[0] : null;
  const cornerItems = corners.map((c) => ({
    key: p.cornerName(c.n),
    loss: c.timeLost,
    win: cornerWindow(data.dist, c),
    start: c.brakeIdx,
    corner: c as CornerAnalysis | null,
  }));
  const navItems =
    navMode === "corners"
      ? cornerItems
      : sectors.map((s) => ({
          key: `S${s.n}`,
          loss: compare ? (compare.delta[s.to] ?? 0) - (compare.delta[s.from] ?? 0) : null,
          win: [data.dist[s.from] ?? 0, data.dist[s.to] ?? 0] as [number, number],
          start: s.from,
          corner: null as CornerAnalysis | null,
        }));
  const cur = navPos >= 0 ? navItems[navPos] : null;
  /** Va à l'élément `target` (-1 = tout le tour) de `items`, en bouclant aux deux bouts. */
  const goNav = (target: number, items = navItems) => {
    const k = wrapNav(target, items.length);
    setNavPos(k);
    p.setPlaying(false);
    const it = k >= 0 ? items[k] : null;
    if (it) {
      p.setIdx(it.start);
      setZoom(axis === "dist" ? it.win : null);
    } else {
      setZoom(null);
    }
  };

  // Boucle : en lecture, arrivé au bout du virage (ou secteur) choisi, on repart à son début.
  useEffect(() => {
    if (!loop || !p.playing || !cur?.win) return;
    const d = data.dist[Math.round(p.idx)] ?? 0;
    if (d > cur.win[1]) p.setIdx(cur.start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loop, p.playing, p.idx, cur?.start, cur?.win?.[1]]);

  // Raccourcis de la vue 3D : 1 à 4 = caméras suivies, 0 = vue d'ensemble.
  useEffect(() => {
    if (!view3d) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.altKey || e.metaKey || el?.closest("input, textarea, select, [contenteditable=true]")) return;
      const k = ["1", "2", "3", "4"].indexOf(e.key);
      if (k >= 0) {
        setCamMode((["chase", "heli", "tv", "onboard"] as const)[k]);
        setChase(true);
      } else if (e.key === "0") setChase(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view3d]);

  // Encart du virage choisi : mesures face à la référence.
  const curTrace: LapTrace = { dist: data.dist, speed: ch(data, "Ground Speed"), brake, throttle };
  const refTrace: LapTrace | null = refData
    ? { dist: refData.dist, speed: ch(refData, "Ground Speed"), brake: ch(refData, "Brake Pos"), throttle: ch(refData, "Throttle Pos") }
    : null;
  // Quatre repères du virage choisi (freinage, frein lâché, point lent, à fond), tour par tour.
  const markers = useMemo(() => {
    const c = cur?.corner;
    if (!c || !refTrace) return null;
    const next = corners.find((x) => x.brakeDist > c.apexDist);
    const end = next?.brakeDist ?? data.dist[n - 1] ?? 0;
    const ref = cornerMarkers(c, refTrace, end);
    const laps = [
      { key: "me", color: LAP_COLORS[p.theme].me, title: p.lap != null ? t("telemetry.lapN", { n: p.lap }) : "", at: cornerMarkers(c, curTrace, end, true) },
      ...extraLaps.map((x) => ({ key: x.key, color: x.color as string, title: t("telemetry.lapN", { n: x.lap }), at: cornerMarkers(c, x.trace, end) })),
    ].map((l) => ({ ...l, gaps: markerGaps(l.at, ref) }));
    const rows = MARKERS.filter((k) => laps.some((l) => l.gaps[k] != null));
    return { ref, laps, rows };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.corner, data, refData, extraLaps, analysis, p.theme, p.lap, t]);
  const evidence: BrakeZoneEvidence | null =
    cur?.corner && refTrace ? brakeZoneEvidence(cur.corner, curTrace, refTrace) : null;

  // ── Courbes du panneau ────────────────────────────────────────────────────
  const x = axis === "dist" ? data.dist : data.time;
  const units = useAppStore((s) => s.units);
  const CH = [
    { key: "throttle", ch: "Throttle Pos", color: "#22c55e", unit: "%", range: { min: 0, max: 100 } },
    { key: "brake", ch: "Brake Pos", color: "#ef4444", unit: "%", range: { min: 0, max: 100 } },
    { key: "speed", ch: "Ground Speed", color: "#38bdf8", unit: unitName("speed", units) },
    { key: "steering", ch: "Steering Pos", color: "#f59e0b", unit: "%", range: { min: -100, max: 100 } },
    { key: "gear", ch: "Gear", color: "#e2e8f0", unit: "" },
  ];
  const charts = useMemo(() => {
    const out: { key: string; ch: string; unit: string; series: TelemetrySeries[]; range?: { min: number; max: number } }[] = [];
    if (compare) {
      out.push({
        key: "delta",
        ch: "",
        unit: "s",
        series: [
          { label: "delta", values: deltaRel ?? compare.delta, color: "#c084fc", scale: "delta", unit: "s", width: 2, fill: "rgba(192,132,252,0.18)" },
          ...extraLaps.map((x) => ({ label: `delta ${x.lap}`, values: x.delta, color: x.color, scale: "delta", unit: "s", width: 1.3 })),
        ],
      });
    }
    for (const c of CH) {
      const shown = (vals: number[]) => (c.key === "speed" && converts("speed", units) ? vals.map((v) => toUnit("speed", v, units)) : vals);
      const main = shown(ch(data, c.ch));
      if (!main.length) continue;
      const series: TelemetrySeries[] = [
        { label: c.key, values: main, color: c.color, scale: c.key, unit: c.unit, width: 1.6, fill: c.key === "gear" || c.key === "steering" ? undefined : `${c.color}2e` },
      ];
      const r = compare?.map[c.ch];
      if (r) series.push({ label: `${c.key} ref`, values: shown(r), color: p.theme === "dark" ? "#e2e8f0" : "#334155", scale: c.key, unit: c.unit, dash: [2, 3], width: 1.2 });
      for (const e of extraLaps) if (e.map[c.ch]) series.push({ label: `${c.key} ${e.lap}`, values: shown(e.map[c.ch]), color: e.color, scale: c.key, unit: c.unit, width: 1.2 });
      out.push({ key: c.key, ch: c.ch, unit: c.unit, series, range: c.range });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, compare, deltaRel, p.theme, units, extraLaps]);

  // ── Synthèse (onglet Analyse) ─────────────────────────────────────────────
  const radar = useMemo(
    () =>
      drivingRadar({
        throttle,
        brake,
        steering: ch(data, "Steering Pos"),
        refThrottle: compare?.map["Throttle Pos"],
        refBrake: compare?.map["Brake Pos"],
        refSteering: compare?.map["Steering Pos"],
        corners,
        lapTimes: p.meta.laps.slice(0, -1).map((l) => l.duration),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, compare, analysis, p.meta],
  );
  const zones = corners
    .filter((c) => c.focusRank != null)
    .sort((a, b) => (a.focusRank ?? 0) - (b.focusRank ?? 0));
  const groups = focusGroups(zones.map((z) => ({ n: z.n, timeLost: z.timeLost, phase: p.dominantPhase(z.phaseLoss) })));

  /** `speeds` : vitesses seulement (l'encart montre déjà le freinage dans le tableau des repères). */
  const evidenceLines = (c: CornerAnalysis, speeds = false): string[] => {
    if (!refTrace) return [];
    const e = brakeZoneEvidence(c, curTrace, refTrace);
    const out: string[] = [];
    if (!speeds && e.refBrakeDist != null) {
      const d = Math.round(e.brakeDist - e.refBrakeDist);
      if (d <= -5) out.push(t("studio.evBrakeEarly", { m: -d }));
      else if (d >= 5) out.push(t("studio.evBrakeLate", { m: d }));
    }
    if (e.refMinSpeed != null) {
      const v = Math.round(e.minSpeed - e.refMinSpeed);
      if (Math.abs(v) >= 2) out.push(t(v < 0 ? "studio.evVminLow" : "studio.evVminHigh", { v: Math.abs(v) }));
    }
    if (e.exitSpeed != null && e.refExitSpeed != null) {
      const v = Math.round(e.exitSpeed - e.refExitSpeed);
      if (Math.abs(v) >= 2) out.push(t(v < 0 ? "studio.evExitLow" : "studio.evExitHigh", { v: Math.abs(v) }));
    }
    return out;
  };

  const sign = (v: number | null, dec = 3) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(dec)}`);
  /** Écart signé en mètres (ou pieds) : « −12 m ». */
  const meters = (v: number) => (v === 0 ? fmtUnit("dist", 0) : `${v > 0 ? "+" : "−"}${fmtUnit("dist", Math.abs(v))}`);
  const lossColor = (v: number | null) => (v == null ? "text-muted-foreground" : v > 0.0005 ? "text-red-500" : "text-emerald-500");
  // Panneaux « verre » opaques (la carte ne transparaît pas dessous), selon le thème de l'app.
  const dark = p.theme === "dark";
  const glass = dark
    ? "rounded-2xl border border-white/10 bg-[#0b0f18]/95 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
    : "rounded-2xl border border-slate-200/80 bg-white/95 backdrop-blur-xl shadow-[0_8px_30px_rgba(15,23,42,0.12)]";
  const chartCard = dark ? "border-white/5 bg-white/[0.02]" : "border-slate-200 bg-slate-50/70";
  const pill = dark ? "bg-white/10 text-white/80" : "bg-slate-200/80 text-slate-700";
  // Courbes en fenêtre glissante autour du curseur quand la caméra suit la voiture
  // (traces lisibles) ; zoom choisi (virage, glisser) prioritaire ; plein tour sinon.
  const span = axis === "dist" ? 300 : 9;
  // Centre = tête de lecture : centrer sur la souris ferait fuir le graphe sous elle.
  const xc = x[Math.min(Math.max(0, Math.round(p.playIdx)), Math.max(0, n - 1))] ?? 0;
  const effZoom: [number, number] | null =
    zoom ?? (chase && x.length > 1 ? [Math.max(x[0], xc - span), Math.min(x[x.length - 1], xc + span)] : null);
  /** Zoom au glisser : retenu seulement s'il diffère vraiment de ce qui est affiché. */
  const onChartZoom = (z: [number, number] | null) => {
    const cur = effZoom;
    const tol = ((x[x.length - 1] ?? 0) - (x[0] ?? 0) || 1) * 1e-3;
    if (z && cur && Math.abs(z[0] - cur[0]) <= tol && Math.abs(z[1] - cur[1]) <= tol) return;
    if (!z && !cur) return;
    setZoom(z);
  };
  const chartH = Math.max(72, Math.floor((lay.charts - 16 - charts.length * 8) / Math.max(1, charts.length)));

  const driverCard = (who: "me" | "ref") => {
    const me = who === "me";
    const thr = me ? throttle[i] : refAt("Throttle Pos");
    const brk = me ? brake[i] : refAt("Brake Pos");
    const spd = me ? ch(data, "Ground Speed")[i] : refAt("Ground Speed");
    const gear = me ? ch(data, "Gear")[i] : refAt("Gear");
    const rpm = me ? ch(data, "Engine RPM")[i] : refAt("Engine RPM");
    const name = me ? p.meta.info.driver : (p.refMeta?.info.driver ?? "—");
    const lapN = me ? p.lap : p.refLap;
    const time = me ? p.lapTime : p.refLapTime;
    const bar = (v: number | null | undefined, color: string) => (
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, v ?? 0))}%`, background: color }} />
      </div>
    );
    return (
      <div className={cn(glass, "min-w-0 flex-1 px-3 py-2")}>
        <div className="flex items-center gap-2 text-xs">
          <span className="truncate font-semibold" style={{ color: LAP_COLORS[p.theme][who] }}>{name}</span>
          <span className="text-muted-foreground">{lapN != null ? t("telemetry.lapN", { n: lapN }) : ""}</span>
          <span className="ml-auto font-mono font-semibold tabular-nums">{formatTime(time)}</span>
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-micro tabular-nums">
          <span className="w-7 text-right">{Math.round(thr ?? 0)}%</span>
          {bar(thr, "#22c55e")}
          <span className="w-7 text-right">{Math.round(brk ?? 0)}%</span>
          {bar(brk, "#ef4444")}
          <span className="ml-auto font-semibold">{spd != null ? unitNum("speed", spd) : "—"}</span>
          <span className="text-muted-foreground">{unitName("speed")}</span>
          <span className="font-semibold">{gearLabel(gear ?? undefined)}</span>
          <span className="text-muted-foreground">{rpm != null ? t("studio.rpm", { v: Math.round(rpm) }) : ""}</span>
        </div>
      </div>
    );
  };

  const cornerMarks = corners.map((c) => ({
    idx: c.apexIdx,
    label: p.cornerName(c.n),
    focus: c.focusRank != null,
    active: cur?.corner?.n === c.n,
  }));

  // ── Vue 3D : repères de freinage, secteurs, écart du fantôme ──────────────
  // Étiquette sur le virage choisi, ou sinon sur le prochain virage devant la voiture.
  const nextCorner = corners.find((c) => c.brakeIdx >= i && (data.dist[c.brakeIdx] ?? 0) - (data.dist[i] ?? 0) < 600);
  const labelled = cur?.corner ?? nextCorner ?? null;
  const brakeMarks: BrakeMark[] = useMemo(
    () =>
      corners.map((c) => {
        const e = refTrace ? brakeZoneEvidence(c, curTrace, refTrace) : null;
        const refIdx = e?.refBrakeDist != null && refData ? indexAtOrAfter(refData.dist, e.refBrakeDist) : null;
        return { idx: c.brakeIdx, refIdx, n: c.n, gap: e?.refBrakeDist != null ? Math.round(e.brakeDist - e.refBrakeDist) : null };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analysis, data, refData],
  ).map((b) => ({
    idx: b.idx,
    refIdx: b.refIdx,
    label:
      labelled?.n !== b.n
        ? null
        : b.gap == null
          ? t("studio.brakeMine", { n: p.cornerName(b.n) })
          : b.gap <= -3
            ? t("studio.brakeEarly", { n: p.cornerName(b.n), m: -b.gap })
            : b.gap >= 3
              ? t("studio.brakeLate", { n: p.cornerName(b.n), m: b.gap })
              : t("studio.brakeSame", { n: p.cornerName(b.n) }),
  }));
  // Virage choisi : ses trois autres repères, peints plus court, avec l'écart en clair.
  const minorMarks: BrakeMark[] = (["release", "slow", "full"] as const).flatMap((k) => {
    const at = markers?.laps[0].at[k];
    if (!markers || at == null) return [];
    const ref = markers.ref[k];
    const gap = markers.laps[0].gaps[k];
    return [
      {
        idx: indexAtOrAfter(data.dist, at),
        refIdx: ref != null && refData ? indexAtOrAfter(refData.dist, ref) : null,
        label: `${t(`studio.mk_${k}`)}${gap ? ` ${meters(gap)}` : ""}`,
        minor: true,
      },
    ];
  });
  const extraIdx = (x: (typeof extraLaps)[number]) =>
    ghostSync === "dist"
      ? indexAtOrAfter(x.data.dist, (x.data.dist[0] ?? 0) + curDist)
      : indexAtOrAfter(x.data.time, (x.data.time[0] ?? 0) + curTime);
  const extraViews = extraLaps.map((x, rank) => {
    const gap = distanceGapAt(data.time[i] ?? 0, data.dist[i] ?? 0, t0, d0, x.data.time, x.data.dist);
    const lead = delta != null ? delta - (x.delta[i] ?? 0) : null;
    const text = ghostSync === "dist" ? (lead != null ? `${sign(lead)} s` : "") : gap != null ? `${gap > 0 ? "+" : ""}${fmtUnit("dist", gap)}` : "";
    return { ...x, rank, idx: ghost ? extraIdx(x) : null, label: `${t("telemetry.lapN", { n: x.lap })} ${text}`.trim() };
  });
  const sectorStarts = useMemo(() => sectors.slice(1).map((s) => s.from), [sectors]);
  const ghostLabel =
    ghostSync === "dist"
      ? delta != null
        ? `${sign(delta)} s`
        : null
      : gapM != null
        ? `${gapM > 0 ? "+" : ""}${fmtUnit("dist", gapM)}`
        : null;

  return (
    <div
      className={cn(
        "relative h-[calc(100vh-8.5rem)] min-h-[640px] overflow-hidden rounded-2xl border text-foreground",
        dark ? "border-white/10 bg-[#05070c]" : "border-slate-200 bg-[#eef1f6]",
      )}
    >
      {geo && view3d ? (
        // Premier affichage : le moteur 3D se charge (quelques secondes la première fois).
        <Suspense
          fallback={
            <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                {t("studio.loading3d")}
              </span>
            </div>
          }
        >
          <StudioMap3D
            pts={geo.pts}
            elevation={p.elevation}
            refPts={geo.refPts}
            refElevation={geo.refElevation}
            surface={surface3d}
            throttle={throttle}
            brake={brake}
            speed={ch(data, "Ground Speed")}
            gear={ch(data, "Gear")}
            steering={ch(data, "Steering Pos")}
            time={data.time}
            wheelSpeed={wheelSpeed}
            susp={suspPos}
            refTime={refData?.time ?? null}
            refWheelSpeed={refWheelSpeed}
            refSusp={refSusp}
            refSpeed={refSpeed}
            refThrottle={refThrottle}
            refBrake={refBrake}
            dist={data.dist}
            delta={deltaRel}
            lineMode={lineMode === "delta" && !deltaRel ? "lap" : lineMode}
            idx={Math.min(Math.max(0, p.idx), Math.max(0, n - 1))}
            ghostIdx={ghost ? ghostIdx : null}
            ghostLabel={ghostLabel}
            corners={cornerMarks}
            brakeMarks={[...brakeMarks, ...minorMarks]}
            extras={extraViews}
            sectorStarts={sectorStarts}
            viewMeters={viewMeters}
            chase={chase}
            camMode={camMode}
            onZoomWheel={(f) => setViewMeters((m) => Math.max(80, Math.min(2500, m * f)))}
            onSeek={(k) => p.setIdx(k)}
            carName={p.meta.info.car_model || p.meta.info.car_name}
            carClass={p.meta.info.car_class}
            refCarName={p.refMeta ? p.refMeta.info.car_model || p.refMeta.info.car_name : null}
            refCarClass={p.refMeta?.info.car_class ?? null}
            insetLeft={lay.left}
            insetRight={lay.right}
            theme={p.theme}
          />
        </Suspense>
      ) : geo ? (
        <StudioMap
          pts={geo.pts}
          refPts={geo.refPts}
          surface={geo.surface}
          throttle={throttle}
          brake={brake}
          idx={Math.min(Math.max(0, p.idx), Math.max(0, n - 1))}
          ghostIdx={ghost ? ghostIdx : null}
          extras={extraViews}
          corners={cornerMarks}
          viewMeters={viewMeters}
          chase={chase}
          onZoomWheel={(f) => setViewMeters((m) => Math.max(80, Math.min(2500, m * f)))}
          insetLeft={lay.left}
          insetRight={lay.right}
          theme={p.theme}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">GPS —</div>
      )}

      {/* ── En-tête gauche : retour, tour, circuit ── */}
      <div ref={leftRef} className="absolute left-3 top-3 flex w-[300px] flex-col gap-2">
        <div className={cn(glass, "flex flex-col gap-2 p-3")}>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={p.onList}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent/60"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("studio.list")}
            </button>
            <button
              type="button"
              onClick={p.onExit}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent/60"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {t("studio.classic")}
            </button>
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold">{p.meta.info.car_model || p.meta.info.car_name}</div>
            <div className="truncate text-xs text-muted-foreground">
              {p.meta.info.track}
              {p.meta.info.track_layout ? ` · ${p.meta.info.track_layout}` : ""}
            </div>
          </div>
          {p.controls}
        </div>
        {/* Navigateur virages / secteurs */}
        <div className={cn(glass, "flex flex-col gap-2 p-2")}>
          <div className="flex overflow-hidden rounded-md border border-border text-xs">
            {(["corners", "sectors"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setNavMode(m);
                  setNavPos(-1);
                  setZoom(null);
                }}
                className={cn("flex-1 px-2 py-1", navMode === m ? "bg-primary text-primary-foreground" : "hover:bg-accent/60")}
              >
                {t(`studio.nav_${m}`)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className="rounded p-1 hover:bg-accent/60" onClick={() => goNav(navPos - 1)} aria-label={t("studio.prev")}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex flex-1 items-baseline justify-center gap-2 text-sm">
              <span className="font-semibold">{cur ? cur.key : t("studio.all")}</span>
              <span className={cn("font-mono tabular-nums", lossColor(cur ? cur.loss : totalGap))}>
                {cur ? (cur.loss != null ? `${sign(cur.loss)} s` : "") : totalGap != null ? `${sign(totalGap)} s` : ""}
              </span>
            </div>
            <button type="button" className="rounded p-1 hover:bg-accent/60" onClick={() => goNav(navPos + 1)} aria-label={t("studio.next")}>
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!cur}
              onClick={() => {
                setLoop((l) => !l);
                if (!loop && cur && !p.playing) {
                  p.setIdx(cur.start);
                  p.setPlaying(true);
                }
              }}
              className={cn("rounded p-1 disabled:opacity-30", loop && cur ? "bg-primary/15 text-primary" : "hover:bg-accent/60")}
              title={t("studio.loopHint")}
              aria-label={t("studio.loop")}
            >
              <Repeat className="h-4 w-4" />
            </button>
          </div>
          {!compare && <p className="px-1 text-micro text-muted-foreground">{t("studio.noRef")}</p>}
        </div>
        {/* Encart du virage choisi */}
        {cur?.corner && (
          <div className={cn(glass, "p-3 text-xs")}>
            <div className="flex items-center gap-2">
              <span className="rounded bg-primary/15 px-1.5 py-0.5 font-bold text-primary">{p.cornerTitle(cur.corner.n)}</span>
              {p.dominantPhase(cur.corner.phaseLoss) && (
                <span className="font-semibold">{t(`telemetry.phase_${p.dominantPhase(cur.corner.phaseLoss)}`)}</span>
              )}
              {cur.loss != null && <span className={cn("ml-auto font-mono font-semibold", lossColor(cur.loss))}>{sign(cur.loss)} s</span>}
            </div>
            {evidence ? (
              <>
                {markers && markers.rows.length > 0 && (
                  <table className="mt-2 w-full tabular-nums" title={t("studio.mkHint")}>
                    {markers.laps.length > 1 && (
                      <thead>
                        <tr className="text-micro">
                          <th />
                          {markers.laps.map((l) => (
                            <th key={l.key} className="pl-2 text-right font-semibold" style={{ color: l.color }}>
                              {l.title}
                            </th>
                          ))}
                        </tr>
                      </thead>
                    )}
                    <tbody>
                      {markers.rows.map((k) => (
                        <tr key={k}>
                          <td className="py-px text-muted-foreground">{t(`studio.mk_${k}`)}</td>
                          {markers.laps.map((l) => (
                            <td key={l.key} className="whitespace-nowrap py-px pl-2 text-right font-mono font-semibold">
                              {l.gaps[k] == null ? "—" : meters(l.gaps[k]!)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {markers && markers.rows.length > 0 && <p className="mt-1 text-micro text-muted-foreground">{t("studio.mkHint")}</p>}
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-muted-foreground">
                  {evidenceLines(cur.corner, !!markers?.rows.length).map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                  {!markers?.rows.length && evidenceLines(cur.corner).length === 0 && <li>{t("studio.evNone")}</li>}
                </ul>
              </>
            ) : (
              <p className="mt-2 text-muted-foreground">{t("studio.noRef")}</p>
            )}
          </div>
        )}
      </div>

      {/* ── Mini-carte + zoom de la caméra ── */}
      {geo && (
        <div className={cn(glass, "absolute bottom-3 left-3 w-[300px] p-2")}>
          <TrackMap lat={lat} lon={lon} throttle={throttle} brake={brake} markerIndex={i} plain height={120} theme={p.theme} />
          <div className="mt-1 flex items-center gap-2 text-micro text-muted-foreground">
            <button
              type="button"
              onClick={() => setChase((c) => !c)}
              className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5", chase ? "border-primary text-foreground" : "border-border")}
              title={t("studio.chaseHint")}
            >
              {chase ? <Navigation className="h-3 w-3" /> : <MapIcon className="h-3 w-3" />}
              {t(chase ? "studio.chase" : "studio.overview")}
            </button>
            <button
              type="button"
              onClick={() => setView3d((v) => !v)}
              className={cn("rounded border px-1.5 py-0.5 font-semibold", view3d ? "border-primary text-foreground" : "border-border")}
              title={t("studio.view3dHint")}
            >
              {view3d ? "3D" : "2D"}
            </button>
            <input
              type="range"
              min={80}
              max={2500}
              step={10}
              value={viewMeters}
              disabled={!chase}
              onChange={(e) => setViewMeters(Number(e.target.value))}
              className="flex-1 accent-primary"
              aria-label={t("studio.zoom")}
            />
            <span className="w-12 text-right tabular-nums">{fmtUnit("dist", viewMeters)}</span>
          </div>
          {view3d && (
            <div className="mt-1.5 flex flex-col gap-1 text-micro text-muted-foreground">
              <div className="flex items-center gap-1" title={t("studio.camHint")}>
                {(["chase", "heli", "tv", "onboard"] as const).map((m, k) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setCamMode(m);
                      setChase(true);
                    }}
                    className={cn(
                      "flex-1 rounded border px-1 py-0.5",
                      chase && camMode === m ? "border-primary bg-primary/15 text-foreground" : "border-border hover:text-foreground",
                    )}
                  >
                    <span className="mr-0.5 opacity-50">{k + 1}</span>
                    {t(`studio.cam_${m}`)}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1" title={t("studio.lineHint")}>
                {LINE_MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={m === "delta" && !deltaRel}
                    onClick={() => setLineMode(m)}
                    className={cn(
                      "flex-1 basis-[30%] whitespace-nowrap rounded border px-1 py-0.5 disabled:opacity-40",
                      lineMode === m ? "border-primary bg-primary/15 text-foreground" : "border-border hover:text-foreground",
                    )}
                  >
                    {t(`studio.line_${m}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Côté droit : cartes pilote + panneau ── */}
      <div
        ref={rightRef}
        className={cn("absolute bottom-3 right-3 top-3 flex flex-col gap-2", panelOpen ? "w-[min(640px,46%)]" : "w-[340px]")}
      >
        <div className={cn("flex gap-2", !panelOpen && "flex-col")}>
          {driverCard("me")}
          {compare && driverCard("ref")}
        </div>
        {extraLaps.length > 0 && (
          <div className={cn(glass, "flex flex-col gap-1 px-3 py-2 text-xs")}>
            {extraLaps.map((x) => (
              <div key={x.key} className="flex items-center gap-2">
                <span className="truncate font-semibold" style={{ color: x.color }}>
                  {t("telemetry.lapN", { n: x.lap })}
                </span>
                <span className="min-w-0 truncate text-muted-foreground">{x.driver}</span>
                <span className="ml-auto font-mono font-semibold tabular-nums">{x.lapTime != null ? formatTime(x.lapTime) : "—"}</span>
                <span className={cn("w-16 text-right font-mono tabular-nums", lossColor(x.delta[i] ?? null))}>{sign(x.delta[i] ?? null)}</span>
              </div>
            ))}
          </div>
        )}
        <div className={cn(glass, "flex min-h-0 flex-1 flex-col")}>
          <div className="flex border-b border-border/60 text-sm">
            {(["telemetry", "tyres", "analysis"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={cn(
                  "flex-1 px-3 py-2 focus-visible:outline-none",
                  tab === k ? "border-b-2 border-primary font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(`studio.tab_${k}`)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              className="px-2.5 text-muted-foreground hover:text-foreground"
              title={t(panelOpen ? "studio.panelHide" : "studio.panelShow")}
              aria-label={t(panelOpen ? "studio.panelHide" : "studio.panelShow")}
            >
              {panelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>
          </div>

          <div ref={chartsRef} className={cn("min-h-0 flex-1 p-2", tab === "telemetry" ? "overflow-hidden" : "overflow-y-auto")}>
            {tab === "telemetry" &&
              charts.map((c) => {
                const mine = c.key === "delta" ? delta : (ch(data, c.ch)[i] ?? null);
                const ref = c.key === "delta" ? null : refAt(c.ch);
                const fmt = (v: number | null) =>
                  v == null ? "—" : c.key === "delta" ? sign(v) : c.key === "gear" ? gearLabel(v) : c.key === "speed" ? unitNum("speed", v) : Math.round(v).toString();
                return (
                  <div key={c.key} className={cn("relative mb-1.5 overflow-hidden rounded-xl border", chartCard)}>
                    <div className="pointer-events-none absolute left-10 top-1 z-10 flex items-center gap-2 text-micro">
                      <span className={cn("rounded-md px-1.5 py-0.5 font-semibold uppercase tracking-wider", pill)}>{t(`studio.ch_${c.key}`)}</span>
                      <span className="font-mono font-semibold tabular-nums" style={{ color: c.series[0].color }}>
                        {fmt(mine)}
                      </span>
                      {ref != null && <span className="font-mono tabular-nums text-muted-foreground">{fmt(ref)}</span>}
                    </div>
                    <TelemetryChart
                      x={x}
                      series={c.series}
                      height={chartH}
                      compact
                      syncKey="studio"
                      yRange={c.range ? { scale: c.key, ...c.range } : undefined}
                      cursorIdx={i}
                      zoom={effZoom}
                      onZoom={onChartZoom}
                      onHoverIdx={(h) => (p.playing ? undefined : p.setHoverIdx(h))}
                      theme={p.theme}
                    />
                  </div>
                );
              })}

            {tab === "tyres" && (
              <div className={cn("grid gap-2", panelOpen ? "grid-cols-4" : "grid-cols-2")}>
                {WHEELS.map((w, wi) => (
                  <TyreCard
                    key={w}
                    label={w}
                    pressure={wheel("TyresPressure")[wi]?.[i]}
                    tempL={wheel("TyresTempLeft")[wi]?.[i]}
                    tempC={wheel("TyresTempCentre")[wi]?.[i]}
                    tempR={wheel("TyresTempRight")[wi]?.[i]}
                    wear={wheel("Tyres Wear")[wi]?.[i]}
                    compoundIdx={wheel("TyresCompound")[wi]?.[i]}
                    carClass={p.meta.info.car_class}
                    brakeTemp={wheel("Brakes Temp")[wi]?.[i]}
                  />
                ))}
              </div>
            )}

            {tab === "analysis" && (
              <div className="flex flex-col gap-3 p-1 text-sm">
                {!compare ? (
                  <p className="text-muted-foreground">{t("studio.noRef")}</p>
                ) : (
                  <>
                    <div>
                      <h4 className="mb-1 font-semibold">{t("studio.topLosses")}</h4>
                      {zones.length === 0 && <p className="text-xs text-muted-foreground">{t("studio.noLoss")}</p>}
                      <div className={cn("grid grid-cols-1 gap-2", panelOpen && "sm:grid-cols-3")}>
                        {zones.slice(0, 3).map((z) => (
                          <button
                            key={z.n}
                            type="button"
                            onClick={() => {
                              setNavMode("corners");
                              const k = corners.findIndex((c) => c.n === z.n);
                              // Liste des virages, pas celle affichée jusqu'ici (secteurs).
                              goNav(k, cornerItems);
                            }}
                            className="rounded-lg border border-border/60 p-2 text-left text-xs hover:bg-accent/40"
                          >
                            <div className="flex items-center">
                              <span className="font-bold text-primary">{p.cornerTitle(z.n)}</span>
                              <span className="ml-auto font-mono font-semibold text-red-500">{sign(z.timeLost)} s</span>
                            </div>
                            <ul className="mt-1 space-y-0.5 text-muted-foreground">
                              {(evidenceLines(z).length ? evidenceLines(z) : [t("studio.evNone")]).map((l) => (
                                <li key={l}>{l}</li>
                              ))}
                            </ul>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className={cn("grid grid-cols-1 gap-3", panelOpen && "sm:grid-cols-2")}>
                      <div>
                        <h4 className="mb-1 font-semibold">{t("studio.radar")}</h4>
                        <StudioRadar scores={radar} />
                      </div>
                      <div>
                        <h4 className="mb-1 font-semibold">{t("studio.focus")}</h4>
                        {groups.length === 0 && <p className="text-xs text-muted-foreground">{t("studio.noLoss")}</p>}
                        <ol className="space-y-2">
                          {groups.map((g, k) => (
                            <li key={g.phase} className="flex gap-2 text-xs">
                              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-border font-semibold">{k + 1}</span>
                              <div>
                                <div className="font-semibold">{t(`studio.focus_${g.phase}`)}</div>
                                <div className="text-muted-foreground">
                                  {t("studio.where")} <span className="text-primary">{g.corners.map((c) => p.cornerName(c)).join(", ")}</span>
                                  {" · "}
                                  {t("studio.lossPerLap")} <span className="font-mono text-red-500">{g.loss.toFixed(3)} s</span>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ── Barre de lecture ── */}
          <div className="border-t border-border/60 p-2">
            <input
              type="range"
              min={0}
              max={Math.max(0, n - 1)}
              value={i}
              onChange={(e) => {
                p.setPlaying(false);
                p.setIdx(Number(e.target.value));
              }}
              className="w-full accent-primary"
              aria-label={t("telemetry.timeline")}
            />
            <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
              <button
                type="button"
                onClick={p.togglePlay}
                className="grid h-8 w-8 place-items-center rounded-full border border-border hover:bg-accent/60"
                aria-label={p.playing ? t("telemetry.pause") : t("telemetry.play")}
              >
                {p.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <span className="font-mono text-2xl font-semibold tabular-nums tracking-tight">{curTime > 0 ? formatTime(curTime) : "0:00.000"}</span>
              <button
                type="button"
                onClick={() => p.setSpeed(SPEEDS[(SPEEDS.indexOf(p.speed) + 1) % SPEEDS.length])}
                className="rounded border border-border px-1.5 py-0.5 text-xs tabular-nums hover:bg-accent/60"
                title={t("studio.speedHint")}
              >
                ×{p.speed}
              </button>
              {compare && (
                <>
                  <span className="text-xs text-muted-foreground">
                    {t("studio.delta")} <span className={cn("font-mono font-semibold", lossColor(delta))}>{sign(delta)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground" title={t("studio.gapHint")}>
                    ↔ <span className={cn("font-mono font-semibold", lossColor(gapM))}>{gapM != null ? `${gapM > 0 ? "+" : ""}${fmtUnit("dist", gapM)}` : "—"}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setGhost((g) => !g)}
                    className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs", ghost ? "border-primary" : "border-border text-muted-foreground")}
                    title={t("studio.ghostHint")}
                  >
                    <Ghost className="h-3 w-3" />
                    {t("studio.ghost")}
                  </button>
                  {ghost && (
                    <button
                      type="button"
                      onClick={() => setGhostSync((g) => (g === "time" ? "dist" : "time"))}
                      className="rounded border border-border px-1.5 py-0.5 text-xs hover:bg-accent/60"
                      title={t("studio.syncHint")}
                    >
                      {t(ghostSync === "time" ? "studio.syncTime" : "studio.syncDist")}
                    </button>
                  )}
                </>
              )}
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{fmtUnit("km", curDist / 1000, 2)}</span>
              <div className="flex overflow-hidden rounded-md border border-border text-xs">
                {(["time", "dist"] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      setAxis(a);
                      setZoom(null);
                    }}
                    className={cn("px-2 py-0.5", axis === a ? "bg-primary text-primary-foreground" : "hover:bg-accent/60")}
                  >
                    {t(`studio.axis_${a}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
