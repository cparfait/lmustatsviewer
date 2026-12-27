import { converts, fmtUnit, toUnit, unitDigits, unitName, unitNum, type UnitKind } from "@/lib/units";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { TelemetryLabPanel } from "@/components/TelemetryLabPanel";
import { TelemetryLoading } from "@/components/telemetry/TelemetryLoading";
import { TelemetrySetupCard } from "@/components/telemetry/TelemetrySetupCard";
import { Loader2, ArrowLeft, Play, Pause, ChevronDown, ChevronUp, LocateFixed, AlertTriangle, Link2, Clapperboard, X } from "lucide-react";
import { cornerLabels, cornersFromLap, gpsOutline } from "@/lib/telemetry/cornerNumbers";
import { TelemetryStudio } from "@/components/telemetry/studio/TelemetryStudio";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { TrackFlag } from "@/components/TrackFlag";
import { CarLogo } from "@/components/CarLogo";
import { CarImage } from "@/components/CarImage";
import { ClassBadge } from "@/components/ClassBadge";
import { SessionBadge } from "@/components/SessionBadge";
import { TelemetryCoachPanel } from "@/components/AICoachPanel";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { detectCorners } from "@/lib/telemetry/corners";
import { applyCornerReference, buildCornerReference, referenceRefusal } from "@/lib/telemetry/cornerReference";
import { useCornerReference } from "@/lib/telemetry/useCornerReference";
import {
  analyzeLap,
  clampFocusCount,
  lapLossHeatColors,
  FOCUS_COUNT,
  FOCUS_COUNT_MAX,
  FOCUS_COUNT_MIN,
  FOCUS_MIN_LOSS,
} from "@/lib/telemetry/analysis";
import { useAppStore } from "@/stores/app";
import { usePageState } from "@/lib/usePageState";
import { TrackMap } from "@/components/telemetry/TrackMap";
import { SteeringWheel } from "@/components/telemetry/SteeringWheel";
import { TyreCard } from "@/components/telemetry/TyreCard";
import { Gauge } from "@/components/telemetry/Gauge";
import { computeElevation, elevationFromOutline } from "@/lib/elevation";
import { reconstructTrackSurface, type TrackSurface } from "@/lib/telemetry/trackSurface";

import {
  TelemetryChart,
  type TelemetrySeries,
} from "@/components/telemetry/TelemetryChart";
import {
  LapRow,
  DashCard,
  Stat,
  InfoRow,
  Elec,
  SECTION_TITLE,
} from "@/components/telemetry/viewParts";
import { gearLabel, fmtLap, fmtNum, divK } from "@/lib/telemetry/format";
import { isTauri, queries, telemetry, tracks, type TrackOutline } from "@/lib/api";
import { toastError, toastSuccess } from "@/stores/dialogs";
import type {
  TelemetrySessionLink,
  TelemetryMeta,
  TelemetryChannelData,
  TelemetryFileInfo,
  TelemetryLapInfo,
} from "@/lib/api";
import { useTheme } from "@/stores/theme";
import { formatGap, formatDateTime, formatTime } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { sessionTypeLabel } from "@/lib/sessionLabels";
import { FLAG_CHASSIS_LANES, FLAG_CORNER_BUBBLE, FLAG_EVIDENCE_CARDS, FLAG_FINE_CORNERS, FLAG_OFFICIAL_LAPS, FLAG_PEAK_PEDALS, FLAG_TELEM_LINK, useConfigFlag } from "@/lib/configFlag";
import { completeLaps, fastestOfficialLap, lapStatuses } from "@/lib/telemetry/officialLaps";
import { brakeZoneEvidence } from "@/lib/telemetry/brakeZone";
import { resampleByDist } from "@/lib/telemetry/studioGeom";
import { EXTRA_COLORS, MAX_EXTRAS } from "@/lib/telemetry/studio3d";
import { axleLane, RIDE_TO_MM } from "@/lib/telemetry/chassisLanes";
import { cornerAdvice } from "@/lib/telemetry/cornerAdvice";

// Tous les canaux nécessaires à la page (carte + graphes + dashboard live).
const VIEW_CHANNELS = [
  "GPS Latitude",
  "GPS Longitude",
  "Ground Speed",
  "Throttle Pos",
  "Brake Pos",
  "Clutch Pos",
  "Steering Pos",
  "Steering Shaft Torque",
  // Studio 3D : roues (blocage, patinage, glisse estimée) et caisse sur ses suspensions.
  "Wheel Speed",
  "Susp Pos",
  "Gear",
  "Engine RPM",
  "Engine Max RPM",
  "Fuel Level",
  "Virtual Energy",
  "SoC",
  "Regen Rate",
  "Track Temperature",
  "Ambient Temperature",
  "Wind Speed",
  "Engine Water Temp",
  "Engine Oil Temp",
  "Turbo Boost Pressure",
  "G Force Lat",
  "G Force Long",
  "G Force Vert",
  "TyresPressure",
  "TyresTempCentre",
  "TyresTempLeft",
  "TyresTempRight",
  "Tyres Wear",
  "TyresCompound",
  "Brakes Temp",
  // Temps au tour / secteurs (événementiels).
  "Current LapTime",
  "Lap Time",
  "Best LapTime",
  "Current Sector",
  "Current Sector1",
  "Current Sector2",
  "Last Sector1",
  "Last Sector2",
  "In Pits",
  // Électronique (événementiel → suit les changements faits en jeu).
  "ABSLevel",
  "TCLevel",
  "TCCut",
  "TCSlipAngle",
  "FuelMixtureMap",
  "Brake Bias Rear",
];

/** Canaux d'électronique présents dans VIEW_CHANNELS (pour l'encart). */
const ELECTRONICS_CHANNELS = [
  "ABSLevel",
  "TCLevel",
  "TCCut",
  "TCSlipAngle",
  "FuelMixtureMap",
  "Brake Bias Rear",
];

// Graphes du centre (axe distance), réutilisant TelemetryChart.
const CHART_DEFS: {
  key: string;
  ch: string;
  color: string;
  /** Couleur de la série de référence (comparaison) — contrastée dans chaque graphe. */
  refColor: string;
  scale: string;
  unit: string;
  /** Grandeur à montrer dans les unités du pilote (D-97). */
  kind?: Exclude<UnitKind, "perVol">;
  yRange?: { min: number; max: number };
}[] = [
  { key: "speed", ch: "Ground Speed", color: "#38bdf8", refColor: "#fb7185", scale: "speed", unit: "km/h", kind: "speed" },
  { key: "throttle", ch: "Throttle Pos", color: "#22c55e", refColor: "#f472b6", scale: "thr", unit: "%", yRange: { min: 0, max: 100 } },
  { key: "brake", ch: "Brake Pos", color: "#ef4444", refColor: "#60a5fa", scale: "brk", unit: "%", yRange: { min: 0, max: 100 } },
  { key: "steering", ch: "Steering Pos", color: "#f59e0b", refColor: "#818cf8", scale: "steer", unit: "%", yRange: { min: -100, max: 100 } },
  { key: "rpm", ch: "Engine RPM", color: "#a78bfa", refColor: "#34d399", scale: "rpm", unit: "" },
  { key: "gear", ch: "Gear", color: "#e2e8f0", refColor: "#f59e0b", scale: "gear", unit: "" },
  { key: "gforce", ch: "G Force Long", color: "#ec4899", refColor: "#38bdf8", scale: "g", unit: "G" },
];

const WHEELS = ["FL", "FR", "RL", "RR"];
/** Canal lu en plus quand les voies châssis / pneus sont activées. */
const LANE_CHANNELS = [...VIEW_CHANNELS, "RideHeights"];
const SPEEDS = [0.5, 1, 2, 4];

/** Phase où l'on perd le plus de temps dans un virage (pour le libellé UI). */
function dominantPhaseKey(
  pl: { braking: number; mid: number; exit: number } | null,
): "braking" | "mid" | "exit" | null {
  if (!pl) return null;
  const total = pl.braking + pl.mid + pl.exit;
  if (total <= 0.02) return null; // perte négligeable
  const arr: ["braking" | "mid" | "exit", number][] = [
    ["braking", pl.braking],
    ["mid", pl.mid],
    ["exit", pl.exit],
  ];
  arr.sort((a, b) => b[1] - a[1]);
  return arr[0][1] > 0 ? arr[0][0] : null;
}

/** Choix du nombre de « points faibles du tour » (1 → 5). */
const WEAK_COUNTS = Array.from(
  { length: FOCUS_COUNT_MAX - FOCUS_COUNT_MIN + 1 },
  (_, k) => FOCUS_COUNT_MIN + k,
);

/** Tour entier le plus rapide d'un fichier (`completeLaps`, audit T-1), ou `null`. */
function fastestLap(laps: TelemetryLapInfo[]): TelemetryLapInfo | null {
  let best: TelemetryLapInfo | null = null;
  for (const l of completeLaps(laps)) if (!best || l.duration < best.duration) best = l;
  return best;
}

/**
 * Fenêtre de zoom (unités de `dist`, m) centrée sur un virage : de 40 m avant le
 * point de freinage à 150 m après l'apex (entrée → apex → début de sortie).
 * `null` si les indices sortent des données (P5.2 « inputs par virage »).
 */
function cornerZoomWindow(
  dist: number[],
  brakeIdx: number,
  apexIdx: number
): [number, number] | null {
  if (dist.length === 0) return null;
  const start = Math.max(dist[0] ?? 0, (dist[brakeIdx] ?? 0) - 40);
  const end = Math.min(dist[dist.length - 1] ?? 0, (dist[apexIdx] ?? 0) + 150);
  return end > start ? [start, end] : null;
}

/** Clé d'un tour ajouté à la comparaison. */
const extraKeyOf = (e: { path: string; lap: number }) => `${e.path}|${e.lap}`;

export function TelemetryView() {
  const { t } = useTranslation();
  const { colorScheme: theme } = useTheme();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const path = params.get("path");
  const aiCoachEnabled = useAppStore((s) => s.aiCoachEnabled);

  const [meta, setMeta] = useState<TelemetryMeta | null>(null);
  const [data, setData] = useState<TelemetryChannelData | null>(null);
  const [lap, setLap] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Nouveautés d'analyse (désactivées par défaut, Configuration › Préférences).
  const officialOn = useConfigFlag(FLAG_OFFICIAL_LAPS);
  const linkOn = useConfigFlag(FLAG_TELEM_LINK);
  const cardsOn = useConfigFlag(FLAG_EVIDENCE_CARDS);
  const peakOn = useConfigFlag(FLAG_PEAK_PEDALS);
  const bubbleOn = useConfigFlag(FLAG_CORNER_BUBBLE);
  const lanesOn = useConfigFlag(FLAG_CHASSIS_LANES);
  const viewChannels = lanesOn ? LANE_CHANNELS : VIEW_CHANNELS;
  const fineCorners = useConfigFlag(FLAG_FINE_CORNERS);
  // Découpage des virages figé pour ce circuit (même numérotation à chaque tour et séance).
  const cornerRef = useCornerReference(meta?.info.track, meta?.info.track_layout);
  const [cornerRefMsg, setCornerRefMsg] = useState<string | null>(null);
  const [ldBusy, setLdBusy] = useState(false);
  // Export MoTeC : boîte « Enregistrer sous » de l'app, puis écriture côté Rust.
  const exportLd = async () => {
    if (!path || ldBusy) return;
    const base = (path.split(/[\\/]/).pop() ?? "telemetry").replace(/\.duckdb$/i, "");
    const dest = await queries
      .pickSavePath(`${base}${lap !== null ? `_lap${lap}` : ""}.ld`, "MoTeC i2", ["ld"])
      .catch(() => null);
    if (!dest) return;
    setLdBusy(true);
    try {
      const n = await telemetry.exportLd(path, lap, dest);
      toastSuccess(t("telemetry.exportLdDone", { n }));
    } catch (e) {
      toastError(t("telemetry.exportLdFailed", { error: String(e) }));
    } finally {
      setLdBusy(false);
    }
  };
  /** Tour le plus rapide : au chrono officiel (tours valides hors pause) si l'option est active. */
  const pickFastest = (laps: TelemetryLapInfo[]) =>
    (officialOn ? fastestOfficialLap(laps) : null) ?? fastestLap(laps);
  const lapStatus = useMemo(() => (meta && officialOn ? lapStatuses(meta.laps) : null), [meta, officialOn]);
  /** Meilleur tour affiché pour un fichier : chrono officiel (3 secteurs) s'il en a, sinon segment. */
  const fileBest = (f: TelemetryFileInfo) => (officialOn && f.lap_times.length > 0 ? f.best_game_lap : f.best_lap);
  // Session de résultats de cet enregistrement (empreinte des chronos), si une seule correspond.
  const [sessionLink, setSessionLink] = useState<TelemetrySessionLink | null>(null);
  useEffect(() => {
    setSessionLink(null);
    if (!path || !linkOn || !isTauri()) return;
    let alive = true;
    telemetry
      .linkForFile(path)
      .then((l) => alive && setSessionLink(l))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [path, linkOn]);

  // Comparaison (même fichier OU autre session du même circuit).
  const [files, setFiles] = useState<TelemetryFileInfo[]>([]);
  const [refPath, setRefPath] = useState<string | null>(null); // null = pas de réf.
  const [refMeta, setRefMeta] = useState<TelemetryMeta | null>(null);
  const refStatus = useMemo(() => (refMeta && officialOn ? lapStatuses(refMeta.laps) : null), [refMeta, officialOn]);
  const [refLap, setRefLap] = useState<number | null>(null);
  const [refData, setRefData] = useState<TelemetryChannelData | null>(null);
  // Tour de référence imposé au prochain chargement de `refPath` (bouton
  // « Comparer à mon meilleur tour ») ; sinon défaut = 1er tour ≠ tour principal.
  const pendingRefLap = useRef<number | null>(null);
  // « Points faibles du tour » : nombre de zones à mettre en avant (1–5, défaut 3).
  // Pilote aussi les 🔥 de la carte Analyse / carte / sélecteur de virage.
  const [weakCountRaw, setWeakCount] = usePageState<number>("telemetry.weakCount", FOCUS_COUNT);
  // Vue « Studio » (carte plein cadre, caméra de poursuite) ou vue classique.
  // On arrive toujours sur la vue classique (`fresh`) ; le Studio s'ouvre à la demande.
  const [studio, setStudio] = usePageState<boolean>("telemetry.studio", false, true);
  const [classicTab, setClassicTab] = usePageState<"lap" | "loss" | "car">("telemetry.classicTab", "lap", { persist: true, allowed: ["lap", "loss", "car"] });
  // Sortie de Studio : un double-clic sur « Vue classique » tombait sur « Retour »
  // (même place à l'écran) et renvoyait à la liste. Clics ignorés juste après.
  const leftStudioAt = useRef(0);
  // Même garde à l'entrée : un double-clic sur « Vue Studio » ne doit pas ressortir aussitôt.
  const enteredStudioAt = useRef(0);
  const weakCount = clampFocusCount(weakCountRaw);

  // Tête de lecture.
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // Plage de zoom X partagée entre tous les graphes (null = plein tour).
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  // Virage actuellement zoomé (P5.2) ; `null` = vue plein tour ou zoom libre.
  const [focusCorner, setFocusCorner] = useState<number | null>(null);
  // Caméra de suivi sur la carte (zoom + recentrage sur la voiture).
  const [follow, setFollow] = useState(false);
  // Superposition de la trajectoire de référence sur la carte (comparaison).
  const [showRefLine, setShowRefLine] = useState(true);
  // Heatmap des pertes (P5.1) : colore le tracé par temps perdu/virage (au lieu d'accél./frein).
  const [mapLoss, setMapLoss] = useState(false);
  // Surface de piste reconstruite (vraie largeur, via Path Lateral/Track Edge).
  const [showRoad, setShowRoad] = useState(true);
  const [trackSurface, setTrackSurface] = useState<TrackSurface | null>(null);
  // Survol lié carte↔graphes : index pointé (prioritaire sur la lecture).
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  // Graphes repliés (clé de graphe) ; la valeur en direct reste visible.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggleCollapse = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Import d'un fichier de référence partagé (.duckdb hors dossier Telemetry).
  // Le pipeline de comparaison (getMeta/getChannels) accepte un chemin arbitraire.
  const importRef = async () => {
    try {
      const sel = await openFileDialog({
        multiple: false,
        filters: [{ name: "Telemetry", extensions: ["duckdb"] }],
      });
      if (typeof sel === "string") setRefPath(sel);
    } catch {
      /* annulé / hors Tauri */
    }
  };

  // ── Chargements ────────────────────────────────────────────────────────────
  // Liste des enregistrements (pour la comparaison inter-sessions, même circuit).
  useEffect(() => {
    telemetry.listFiles().then(setFiles).catch(() => setFiles([]));
  }, []);

  useEffect(() => {
    if (!path) return;
    // Garde de course : si `path` change avant la réponse, on ignore le résultat
    // tardif (sinon meta/lap du fichier A écrasent l'état alors que path = B →
    // données désynchronisées, index de tour potentiellement hors borne).
    let cancelled = false;
    // Erreur du fichier précédent : ne doit pas masquer le nouveau.
    setError(null);
    setMeta(null);
    setData(null);
    setRefPath(null);
    setRefMeta(null);
    setRefLap(null);
    setRefData(null);
    pendingRefLap.current = null;
    telemetry
      .getMeta(path)
      .then((m) => {
        if (cancelled) return;
        setMeta(m);
        // `?lap=N` (lien depuis une session) : ce tour s'il existe ; sinon 1er tour
        // « roulé » si présent, sinon session entière.
        const wanted = Number(params.get("lap"));
        const asked = params.get("lap") != null && m.laps.some((l) => l.lap === wanted) ? wanted : null;
        setLap(asked ?? (m.laps.length > 1 ? m.laps[0].lap : null));
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
    // `?lap=` n'est lu qu'à l'ouverture du fichier : changer de tour ensuite ne recharge rien.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  useEffect(() => {
    if (!path || !meta) return;
    let cancelled = false;
    // Tour précédent illisible : le nouveau choix repart sans son erreur.
    setError(null);
    telemetry
      .getChannels(path, viewChannels, lap, 4000, peakOn && lap === null)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setIdx(0);
          setHoverIdx(null);
          setPlaying(false);
          setZoom(null);
        }
      })
      .catch((e) => !cancelled && setError(String(e)));
    return () => {
      cancelled = true;
    };
  }, [path, meta, lap, peakOn, viewChannels]);

  // Surface de piste reconstruite (vraie largeur) à partir du **tour le plus
  // rapide** — bords = trajectoire ± largeur via
  // les canaux `Path Lateral` / `Track Edge`. Tour découpé proprement par la
  // table `Lap` du jeu (`getChannels(lap=N)`), statique pour la session.
  useEffect(() => {
    if (!path || !meta) {
      setTrackSurface(null);
      return;
    }
    // Tour le plus rapide (hors dernier segment, toujours partiel) ; au chrono
    // officiel si l'option est active.
    const best = (officialOn ? fastestOfficialLap(meta.laps) : null) ?? fastestLap(meta.laps);
    if (!best) {
      setTrackSurface(null);
      return;
    }
    let cancelled = false;
    telemetry
      .getChannels(
        path,
        ["GPS Latitude", "GPS Longitude", "Path Lateral", "Track Edge", "In Pits"],
        best.lap,
        4000,
      )
      .then((d) => {
        if (cancelled) return;
        const ch = (name: string) =>
          d.channels.find((c) => c.name === name)?.values[0];
        const la = ch("GPS Latitude");
        const lo = ch("GPS Longitude");
        const pl = ch("Path Lateral");
        const te = ch("Track Edge");
        setTrackSurface(
          la && lo && pl && te
            ? reconstructTrackSurface(la, lo, pl, te, ch("In Pits"))
            : null,
        );
      })
      .catch(() => !cancelled && setTrackSurface(null));
    return () => {
      cancelled = true;
    };
  }, [path, meta, officialOn]);

  // Métadonnées du fichier de référence (peut être un autre fichier).
  useEffect(() => {
    if (!refPath) {
      setRefMeta(null);
      setRefLap(null);
      return;
    }
    let cancelled = false;
    // Tour de l’ancien fichier : ne pas le demander au nouveau.
    setRefLap(null);
    telemetry
      .getMeta(refPath)
      .then((m) => {
        if (cancelled) return;
        setRefMeta(m);
        // Tour imposé (meilleur tour) s'il existe dans ce fichier…
        const wanted = pendingRefLap.current;
        pendingRefLap.current = null;
        if (wanted != null && m.laps.some((l) => l.lap === wanted)) {
          setRefLap(wanted);
          return;
        }
        // … sinon défaut : 1er tour de la référence (≠ tour principal si même fichier) ;
        // option « chronos officiels » : son meilleur tour officiel.
        const others = m.laps.filter((l) => !(refPath === path && l.lap === lap));
        const best = officialOn ? fastestOfficialLap(others) : null;
        const first = best ?? others[0] ?? m.laps[0];
        setRefLap(first ? first.lap : null);
      })
      .catch((e) => {
        if (cancelled) return;
        // Fichier illisible : on le dit et on revient à « aucune comparaison ».
        pendingRefLap.current = null;
        setRefPath(null);
        toastError(t("telemetry.refLoadError", { error: String(e) }));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refPath]);

  // Données du tour de référence (depuis le fichier de référence).
  useEffect(() => {
    if (!refPath || refLap === null) {
      setRefData(null);
      return;
    }
    let cancelled = false;
    telemetry
      .getChannels(refPath, viewChannels, refLap, 4000)
      .then((d) => !cancelled && setRefData(d))
      .catch((e) => {
        if (cancelled) return;
        setRefData(null);
        toastError(t("telemetry.refLoadError", { error: String(e) }));
      });
    return () => {
      cancelled = true;
    };
  }, [refPath, refLap, viewChannels, t]);

  // Tours ajoutés à la comparaison (vue Studio) : pris dans l'enregistrement ou dans celui de la référence.
  const [extraLaps, setExtraLaps] = useState<{ path: string; lap: number }[]>([]);
  const [extraData, setExtraData] = useState<Record<string, TelemetryChannelData>>({});
  useEffect(() => {
    setExtraLaps([]);
    setExtraData({});
  }, [path, refPath]);
  useEffect(() => {
    let cancelled = false;
    for (const e of extraLaps) {
      const key = extraKeyOf(e);
      telemetry
        .getChannels(e.path, viewChannels, e.lap, 4000)
        .then((d) => !cancelled && setExtraData((prev) => ({ ...prev, [key]: d })))
        .catch(() => !cancelled && setExtraLaps((prev) => prev.filter((x) => extraKeyOf(x) !== key)));
    }
    return () => {
      cancelled = true;
    };
  }, [extraLaps, viewChannels]);
  const studioExtras = useMemo(
    () =>
      extraLaps.flatMap((e, slot) => {
        const m = e.path === path ? meta : refMeta;
        const d = extraData[extraKeyOf(e)];
        // Devenu mon tour ou la référence : déjà affiché.
        const shown = (e.path === path && e.lap === lap) || (e.path === refPath && e.lap === refLap);
        if (!m || !d || shown) return [];
        const info = m.laps.find((l) => l.lap === e.lap);
        return [
          {
            key: extraKeyOf(e),
            slot,
            lap: e.lap,
            driver: m.info.driver,
            lapTime: (officialOn ? info?.game_time : null) ?? info?.duration ?? null,
            carName: m.info.car_model || m.info.car_name,
            carClass: m.info.car_class,
            data: d,
          },
        ];
      }),
    [extraLaps, extraData, meta, refMeta, path, refPath, lap, refLap, officialOn],
  );

  // ── Comparaison (réalignement par distance) ──────────────────────────────────
  const compare = useMemo(() => {
    if (lap === null || !data || !refData) return null;
    const target = data.dist;
    if (target.length < 2 || refData.dist.length < 2) return null;
    const resample = (rd: number[], rv: number[]): number[] => resampleByDist(target, rd, rv);
    const map: Record<string, number[]> = {};
    refData.channels.forEach((c) => {
      map[c.name] = resample(refData.dist, c.values[0]);
    });
    // Canaux par roue de la référence, réalignés roue par roue (voies châssis / pneus).
    const wheels: Record<string, number[][]> = {};
    refData.channels.forEach((c) => {
      if (c.values.length === 4) wheels[c.name] = c.values.map((v) => resample(refData.dist, v));
    });
    const refTime = resample(refData.dist, refData.time);
    const delta = data.time.map((tm, k) => tm - refTime[k]);
    return { map, delta, wheels };
  }, [lap, data, refData]);

  const comparing = compare !== null;

  // Avertissement : référence d'un circuit ou d'une voiture différents → le
  // réalignement par distance n'a alors aucun sens.
  const refMismatch = useMemo<string[] | null>(() => {
    if (!meta || !refMeta) return null;
    const a = meta.info;
    const b = refMeta.info;
    const issues: string[] = [];
    if (a.track !== b.track) issues.push(t("telemetry.refDiffTrack"));
    if (a.car_class && b.car_class && a.car_class !== b.car_class) {
      issues.push(t("telemetry.refDiffClass"));
    } else {
      const carA = a.car_model || a.car_name;
      const carB = b.car_model || b.car_name;
      if (carA && carB && carA !== carB) issues.push(t("telemetry.refDiffCar"));
    }
    return issues.length ? issues : null;
  }, [meta, refMeta, t]);

  // ── Axe X (distance) + lecture ───────────────────────────────────────────────
  const chartX = useMemo(() => {
    if (!data) return [];
    return data.dist.length > 0 ? data.dist : data.time;
  }, [data]);
  // Axe affiché dans l'unité du pilote (pieds en impérial) ; le zoom reste en mètres (U-5).
  const axisK = data && data.dist.length > 0 && converts("dist") ? toUnit("dist", 1) : 1;
  const shownX = useMemo(() => (axisK === 1 ? chartX : chartX.map((v) => v * axisK)), [chartX, axisK]);
  const shownZoom = useMemo<[number, number] | null>(() => (zoom && axisK !== 1 ? [zoom[0] * axisK, zoom[1] * axisK] : zoom), [zoom, axisK]);
  const n = data?.time.length ?? 0;
  const i = Math.min(Math.max(0, Math.round(idx)), Math.max(0, n - 1));
  // Index effectif des overlays : le survol (graphe ou carte) prime sur la lecture.
  const dispIdx = hoverIdx != null && hoverIdx >= 0 && hoverIdx < n ? hoverIdx : i;

  // Boucle de lecture (rAF, temps réel × vitesse). N'affecte que `idx`.
  useEffect(() => {
    if (!playing || !data || n < 2) return;
    const dtData = data.time[1] - data.time[0] || 0.01;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dtReal = (now - last) / 1000;
      last = now;
      setIdx((prev) => {
        const next = prev + (dtReal * speed) / dtData;
        if (next >= n - 1) {
          setPlaying(false);
          return n - 1;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, n, data]);

  // ── Helpers de lecture des canaux ────────────────────────────────────────────
  const scal = (name: string): number[] =>
    data?.channels.find((c) => c.name === name)?.values[0] ?? [];
  const wheel = (name: string): number[][] =>
    data?.channels.find((c) => c.name === name)?.values ?? [];
  // Lectures de valeurs indexées sur `dispIdx` (survol prioritaire) → bouger le
  // point jaune (carte) ou survoler un graphe scrubbe TOUT le dashboard ensemble.
  const at = (arr: number[]): number | undefined => arr[dispIdx];
  const hasChan = (name: string): boolean =>
    !!data?.channels.find((c) => c.name === name);
  const elecInt = (name: string): string => {
    const v = at(scal(name));
    return v != null && isFinite(v) ? String(Math.round(v)) : "—";
  };
  const elecBB = (): string => {
    const v = at(scal("Brake Bias Rear"));
    // Fraction arrière → affichage avant : arrière, comme dans le jeu.
    if (v == null || !isFinite(v)) return "—";
    const rear = v > 1.5 ? v : v * 100;
    return `${(100 - rear).toFixed(1)} : ${rear.toFixed(1)}`;
  };

  const units = useAppStore((s) => s.units);
  const stat = (kind: Exclude<UnitKind, "perVol">, v: number | undefined, digits = 0) =>
    v != null && isFinite(v) ? fmtUnit(kind, v, digits, units) : "—";
  const mul36 = (v: number | undefined) => (v == null ? undefined : v * 3.6);
  // ── Séries des graphes (mémoïsées → stables pendant la lecture) ───────────────
  const charts = useMemo(() => {
    if (!data) return [];
    const get = (d: TelemetryChannelData, name: string) =>
      d.channels.find((c) => c.name === name)?.values[0];
    return CHART_DEFS.map((d) => {
      const kind = d.kind;
      const def = kind ? { ...d, unit: unitName(kind, units) } : d;
      const shown = (vals: number[]) => (kind && converts(kind, units) ? vals.map((v) => toUnit(kind, v, units)) : vals);
      const raw = get(data, def.ch);
      if (!raw) return null;
      const main = shown(raw);
      const series: TelemetrySeries[] = [
        { label: def.key, values: main, color: def.color, scale: def.scale, unit: def.unit, width: 1.5 },
      ];
      if (comparing && compare && compare.map[def.ch]) {
        series.push({
          label: `${def.key} ${t("telemetry.refTag")}`,
          values: shown(compare.map[def.ch]),
          color: def.refColor,
          scale: def.scale,
          unit: def.unit,
          dash: [4, 4],
        });
      }
      return {
        key: def.key,
        ch: def.ch,
        unit: def.unit,
        title: t(`telemetry.group.${def.key}`, def.key),
        series,
        yRange: def.yRange ? { scale: def.scale, ...def.yRange } : undefined,
      };
    }).filter(Boolean) as {
      key: string;
      ch: string;
      unit: string;
      title: string;
      series: TelemetrySeries[];
      yRange?: { scale: string; min: number; max: number };
    }[];
  }, [data, comparing, compare, t, units]);

  // Voies châssis / pneus (opt-in) : une courbe par essieu, référence en pointillés.
  const lanes = useMemo(() => {
    if (!lanesOn || !data) return [];
    const defs = [
      { key: "laneRide", ch: "RideHeights", factor: RIDE_TO_MM, scale: "ride", kind: "mm" as const },
      { key: "laneTyre", ch: "TyresTempCentre", factor: 1, scale: "tyreT", kind: "temp" as const },
    ].map((d) => ({ ...d, unit: unitName(d.kind, units) }));
    const shown = (vals: number[], kind: "mm" | "temp") => (converts(kind, units) ? vals.map((v) => toUnit(kind, v, units)) : vals);
    const axles = [
      { axle: "front" as const, label: t("telemetry.laneFront"), color: "#38bdf8", refColor: "#fb7185" },
      { axle: "rear" as const, label: t("telemetry.laneRear"), color: "#f59e0b", refColor: "#818cf8" },
    ];
    return defs.flatMap((def) => {
      const cur = data.channels.find((c) => c.name === def.ch)?.values;
      const ref = comparing && compare ? compare.wheels[def.ch] : null;
      const series: TelemetrySeries[] = [];
      const pair: number[][] = [];
      for (const a of axles) {
        const lane = axleLane(cur, a.axle, def.factor);
        if (!lane) return [];
        const main = shown(lane, def.kind);
        pair.push(main);
        series.push({ label: a.label, values: main, color: a.color, scale: def.scale, unit: def.unit, width: 1.5 });
        const r = axleLane(ref, a.axle, def.factor);
        if (r) {
          series.push({ label: `${a.label} ${t("telemetry.refTag")}`, values: shown(r, def.kind), color: a.refColor, scale: def.scale, unit: def.unit, dash: [4, 4] });
        }
      }
      return [{ key: def.key, unit: def.unit, digits: unitDigits(def.kind, 1, units), title: t(`telemetry.${def.key}`), series, pair }];
    });
  }, [lanesOn, data, comparing, compare, t, units]);

  // Série du graphe de delta — mémoïsée (sinon recréée à chaque frame → uPlot
  // reconstruit le graphe en boucle pendant la lecture = scintillement).
  const deltaSeries = useMemo<TelemetrySeries[]>(
    () =>
      compare
        ? [
            {
              label: t("telemetry.delta"),
              values: compare.delta,
              color: "#f59e0b",
              scale: "delta",
              unit: "s",
              width: 2,
            },
          ]
        : [],
    [compare, t],
  );

  // ── Segmentation virages auto + points de freinage (#6) ──────────────────────
  // Détection propre à ce tour (sert aussi à figer le découpage du circuit).
  const detectedCorners = useMemo(() => {
    if (!data || lap === null) return [];
    const get = (name: string) =>
      data.channels.find((c) => c.name === name)?.values[0] ?? [];
    return detectCorners(get("Ground Speed"), get("Brake Pos"), data.dist, { fine: fineCorners });
  }, [data, lap, fineCorners]);
  // Découpage figé du circuit s'il existe, sinon détection du tour.
  const corners = useMemo(() => {
    if (!data || lap === null || !cornerRef.ref) return detectedCorners;
    const get = (name: string) =>
      data.channels.find((c) => c.name === name)?.values[0] ?? [];
    const fixed = applyCornerReference(cornerRef.ref, get("Ground Speed"), get("Brake Pos"), data.dist);
    return fixed.length > 0 ? fixed : detectedCorners;
  }, [data, lap, cornerRef.ref, detectedCorners]);
  // Numéros du circuit (les mêmes que l'ingénieur et la carte Live), lus sur le GPS du tour.
  const cornerNames = useMemo(() => {
    if (!data) return { short: new Map<number, string>(), full: new Map<number, string>() };
    const ch = (n: string) => data.channels.find((c) => c.name === n)?.values[0] ?? [];
    const outline = gpsOutline(ch("GPS Latitude"), ch("GPS Longitude"), data.dist);
    const lapLen = data.dist[data.dist.length - 1] ?? 0;
    const circuit = cornersFromLap([meta?.info.track_layout, meta?.info.track], outline, lapLen);
    return { short: cornerLabels(corners, circuit, lapLen), full: cornerLabels(corners, circuit, lapLen, true) };
  }, [data, corners, meta]);
  const cornerName = (n: number) => cornerNames.short.get(n) ?? `T${n}`;
  /** Nom devant quand il existe : « Tosa (T7) », pour retrouver ce que dit l'ingénieur. */
  const cornerTitle = (n: number) => cornerNames.full.get(n) ?? `T${n}`;
  const freezeCorners = () => {
    if (!data || lap === null || !meta) return;
    const why = referenceRefusal(detectedCorners, data.dist, { valid: meta.laps.find((l) => l.lap === lap)?.valid });
    if (why) {
      setCornerRefMsg(t(`telemetry.cornerRefRefused_${why}`));
      return;
    }
    const next = buildCornerReference(detectedCorners, data.dist, { lap, source: path?.split(/[\\/]/).pop() });
    if (next)
      void cornerRef
        .save(next)
        .then(() => setCornerRefMsg(t("telemetry.cornerRefSaved", { n: next.corners.length })))
        .catch(() => setCornerRefMsg(t("telemetry.cornerRefSaveFailed")));
  };

  // ── Analyse assistée (#90/#92) : temps perdu/virage, point lent, focus zones ──
  const analysis = useMemo(() => {
    if (!data || corners.length === 0) return null;
    const speed = data.channels.find((c) => c.name === "Ground Speed")?.values[0] ?? [];
    if (speed.length === 0) return null;
    const delta = comparing && compare ? compare.delta : null;
    const refSpeed = comparing && compare ? (compare.map["Ground Speed"] ?? null) : null;
    const brake = data.channels.find((c) => c.name === "Brake Pos")?.values[0] ?? null;
    const throttle = data.channels.find((c) => c.name === "Throttle Pos")?.values[0] ?? null;
    return analyzeLap(corners, speed, data.dist, delta, refSpeed, brake, throttle, {
      focusCount: weakCount,
    });
  }, [data, corners, comparing, compare, weakCount]);

  // Traces vitesse / frein du tour et de la référence (preuves de zone de freinage).
  const curTrace = useMemo(() => {
    if (!data) return null;
    const ch = (n: string) => data.channels.find((c) => c.name === n)?.values[0] ?? [];
    return { dist: data.dist, speed: ch("Ground Speed"), brake: ch("Brake Pos") };
  }, [data]);
  const refTrace = useMemo(() => {
    if (!refData || !comparing) return null;
    const ch = (n: string) => refData.channels.find((c) => c.name === n)?.values[0] ?? [];
    return { dist: refData.dist, speed: ch("Ground Speed"), brake: ch("Brake Pos") };
  }, [refData, comparing]);

  // Traces remises au coach IA : il parle d'un virage, l'app en dessine la vitesse.
  const coachTraces = useMemo(
    () =>
      curTrace && corners.length
        ? {
            cur: curTrace,
            ref: refTrace,
            corners: corners.map((c) => ({
              n: c.n,
              short: cornerNames.short.get(c.n) ?? `T${c.n}`,
              title: cornerNames.full.get(c.n) ?? `T${c.n}`,
              brakeDist: c.brakeDist,
              apexDist: c.apexDist ?? curTrace.dist[c.apexIdx] ?? c.brakeDist,
            })),
          }
        : null,
    [curTrace, refTrace, corners, cornerNames],
  );

  // ── « Ton ingénieur » sur le virage choisi (réglage) : faits mesurés + piste à essayer ──
  const cornerBubble = useMemo(() => {
    if (!bubbleOn || focusCorner == null || !analysis?.hasRef) return null;
    const c = analysis.corners.find((x) => x.n === focusCorner);
    if (!c) return null;
    const advice = cornerAdvice(c, curTrace && refTrace ? brakeZoneEvidence(c, curTrace, refTrace) : null);
    return advice ? { n: c.n, advice } : null;
  }, [bubbleOn, focusCorner, analysis, curTrace, refTrace]);

  // ── Points faibles du tour : focus zones classées + part de l'écart total ──
  const weak = useMemo(() => {
    if (!analysis || !analysis.hasRef || !compare) return null;
    const zones = analysis.corners
      .filter((c) => c.focusRank != null)
      .sort((a, b) => (a.focusRank ?? 0) - (b.focusRank ?? 0));
    const total = zones.reduce((s, c) => s + Math.max(0, c.timeLost ?? 0), 0);
    // Écart total au tour de référence = variation du delta cumulé sur le tour
    // (même base que `timeLost`, qui est une différence de delta).
    const d = compare.delta;
    const gap = d.length > 1 ? (d[d.length - 1] ?? 0) - (d[0] ?? 0) : null;
    const share = gap != null && gap > 0.0005 ? (total / gap) * 100 : null;
    return { zones, total, gap, share };
  }, [analysis, compare]);

  // ── Heatmap des pertes (P5.1) : couleur par index de trace selon le temps perdu ──
  const lossHeat = useMemo(
    () => (analysis && data ? lapLossHeatColors(analysis, data.dist.length) : null),
    [analysis, data]
  );

  // ── Deep-link « ?corner=N » (P5.2) : zoome les graphes sur ce virage à l'ouverture ──
  const deepLinkedCorner = useRef(false);
  useEffect(() => {
    if (deepLinkedCorner.current) return;
    const raw = params.get("corner");
    if (!raw || !data || corners.length === 0) return;
    const want = Number(raw);
    const c = (analysis?.corners ?? corners).find((x) => x.n === want) ?? corners.find((x) => x.n === want);
    if (!c) return;
    const win = cornerZoomWindow(data.dist, c.brakeIdx, c.apexIdx);
    if (win) {
      setZoom(win);
      setFocusCorner(c.n);
    }
    deepLinkedCorner.current = true;
  }, [params, data, corners, analysis]);

  // ── LAP DETAILS : temps + secteurs S1/S2/S3 (tour sélectionné + référence) ────
  const lapDetail = useMemo(() => {
    if (!data || lap === null) return null;
    type Sec = { lap: number | null; s1: number | null; s2: number | null; s3: number | null };
    const sectorsOf = (d: TelemetryChannelData, durFallback?: number): Sec => {
      const li = d.time.length - 1;
      const g = (name: string): number | null => {
        const v = d.channels.find((c) => c.name === name)?.values[0]?.[li];
        return v != null && isFinite(v) && v > 0 ? v : null;
      };
      const s1 = g("Current Sector1") ?? g("Last Sector1");
      // Le jeu donne le secteur 2 CUMULÉ (S1 + S2), comme `mCurSector2` en live.
      const cum2 = g("Current Sector2") ?? g("Last Sector2");
      const s2 = s1 != null && cum2 != null && cum2 > s1 ? cum2 - s1 : null;
      const lt = g("Lap Time") ?? (durFallback && durFallback > 0 ? durFallback : null);
      const s3 = lt != null && s2 != null && cum2 != null && lt > cum2 ? lt - cum2 : null;
      return { lap: lt, s1, s2, s3 };
    };
    // Option « chronos officiels » : ceux que le jeu a posés pour CE tour (identiques
    // au fichier de résultats), jamais une valeur restée du tour précédent.
    const official = (m: TelemetryMeta | null, n: number | null): Sec | null => {
      if (!officialOn || !m || n === null) return null;
      const l = m.laps.find((x) => x.lap === n);
      return l && l.valid != null ? { lap: l.game_time, s1: l.s1, s2: l.s2, s3: l.s3 } : null;
    };
    const cur = official(meta, lap) ?? sectorsOf(data, meta?.laps.find((l) => l.lap === lap)?.duration);
    const ref =
      refData && refLap !== null
        ? (official(refMeta, refLap) ?? sectorsOf(refData, refMeta?.laps.find((l) => l.lap === refLap)?.duration))
        : null;
    return { cur, ref };
  }, [data, lap, refData, refLap, meta, refMeta, officialOn]);

  // Tracé appris en roulant pour ce circuit : porte l'altitude réelle du jeu
  // quand la V3 a déjà tourné dessus (essai par tracé, puis par circuit).
  const [outline, setOutline] = useState<TrackOutline | null>(null);
  const outlineTrack = meta?.info.track ?? "";
  const outlineLayout = meta?.info.track_layout ?? "";
  useEffect(() => {
    setOutline(null);
    if (!isTauri() || !outlineTrack) return;
    let alive = true;
    const byLayout = outlineLayout && outlineLayout !== outlineTrack ? tracks.outline(outlineLayout) : Promise.resolve(null);
    byLayout
      .then((o) => o ?? tracks.outline(outlineTrack))
      .then((o) => alive && setOutline(o))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [outlineTrack, outlineLayout]);

  // Altitude (m) pour la vue 3D (mémoïsée → pas à chaque frame) : relief réel
  // appris en roulant si disponible, sinon profil de référence reconstruit.
  const elevation = useMemo(
    () =>
      data && meta
        ? elevationFromOutline(data.dist, outline) ??
          computeElevation(data.dist, meta.info.track, meta.info.track_layout)
        : [],
    [data, meta, outline]
  );

  // ── Rendu ────────────────────────────────────────────────────────────────────
  if (!path) {
    return (
      <div className="py-16 text-center text-sm text-muted-foreground">
        {t("telemetry.noFile")}
      </div>
    );
  }
  const lapOptions = [
    { value: "", label: t("telemetry.wholeSession") },
    ...(meta?.laps ?? []).map((l) => {
      const st = lapStatus?.get(l.lap);
      const time = st && l.game_time != null ? formatGap(l.game_time) : formatGap(l.duration);
      const tag = st && st !== "valid" ? ` (${t(`news.lap_${st}`)})` : "";
      return { value: String(l.lap), label: `${t("telemetry.lapN", { n: l.lap })} — ${time}${tag}` };
    }),
  ];
  const pickLap = (raw: string) => {
    const v = raw === "" ? null : Number(raw);
    setLap(v);
    // Comparaison seulement avec un tour principal précis.
    if (v === null) setRefPath(null);
  };
  if (error) {
    // Un tour illisible ne bloque pas la page : retour à la liste ou choix d'un autre tour.
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 py-16 text-center">
        <p role="alert" className="break-all text-sm text-destructive">{error}</p>
        {meta && (
          <Select
            value={lap === null ? "" : String(lap)}
            onValueChange={pickLap}
            ariaLabel={t("telemetry.selectLap")}
            className="h-8 border-border"
            options={lapOptions}
          />
        )}
        <button
          type="button"
          onClick={() => navigate("/telemetry")}
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-sm text-muted-foreground hover:bg-accent/60"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("telemetry.back")}
        </button>
      </div>
    );
  }
  if (!meta || !data) {
    return (
      <TelemetryLoading what="view" />
    );
  }

  const curTime = data.time[dispIdx] ?? 0;
  const totTime = data.time[n - 1] ?? 0;
  const curDist = chartX[dispIdx] ?? 0;
  const trackTemp = at(scal("Track Temperature"));
  const lat = scal("GPS Latitude");
  const lon = scal("GPS Longitude");
  const throttle = scal("Throttle Pos");
  const brake = scal("Brake Pos");
  const hasGps = lat.length >= 2;
  // GPS du tour de référence (même circuit) → superposition des trajectoires.
  const refScal = (name: string): number[] =>
    refData?.channels.find((c) => c.name === name)?.values[0] ?? [];
  const refLat = refScal("GPS Latitude");
  const refLon = refScal("GPS Longitude");
  const hasRefGps = comparing && showRefLine && refLat.length >= 2;
  const hasHybrid = data.channels.some(
    (c) => (c.name === "SoC" || c.name === "Virtual Energy") && (c.values[0]?.some((v) => v > 0) ?? false)
  );

  const togglePlay = () => {
    if (!playing && i >= n - 1) setIdx(0);
    setPlaying((p) => !p);
  };

  // Zoom sur un virage (P5.2) : cadre les graphes sur sa fenêtre entrée→sortie.
  const zoomToCorner = (c: { n: number; brakeIdx: number; apexIdx: number }) => {
    const win = cornerZoomWindow(data.dist, c.brakeIdx, c.apexIdx);
    if (win) {
      setZoom(win);
      setFocusCorner(c.n);
    }
  };
  // « Comparer à mon meilleur tour » : prend le tour le plus rapide du MÊME
  // fichier comme référence (action explicite ; la référence reste `null` sinon).
  const bestLap = pickFastest(meta.laps);
  const bestIsRef = !!bestLap && refPath === path && refLap === bestLap.lap;
  const compareToBest = () => {
    if (!bestLap || lap === null || bestLap.lap === lap) return;
    if (refPath === path) {
      setRefLap(bestLap.lap);
    } else {
      pendingRefLap.current = bestLap.lap;
      setRefPath(path);
    }
  };
  // Zoom déclenché par glisser sur un graphe → efface la sélection de virage.
  const onAxisZoom = (z: [number, number] | null) => onChartZoom(z && axisK !== 1 ? [z[0] / axisK, z[1] / axisK] : z);
  const onChartZoom = (z: [number, number] | null) => {
    setZoom(z);
    setFocusCorner(null);
  };
  // Virages disponibles pour la barre de sélection (analyse enrichie si dispo).
  const cornerChips = data.dist.length > 0 ? analysis?.corners ?? corners : [];

  // Sélecteurs de tour et de référence (vue classique et vue Studio).
  const lapSelectors = (
    <>
            <div className={SECTION_TITLE}>
              {t("telemetry.selectLap")}
            </div>
            <Select
              value={lap === null ? "" : String(lap)}
              onValueChange={pickLap}
              ariaLabel={t("telemetry.selectLap")}
              className="h-8 border-border"
              options={lapOptions}
            />
            {lap !== null && (
              <>
                <div className={SECTION_TITLE}>
                  {t("telemetry.compareWith")}
                </div>
                <p className="text-xs text-muted-foreground/70 -mt-1">
                  {t("telemetry.compareHelp")}
                </p>
                {/* Session de référence (même circuit — éventuellement la même) */}
                <Select
                  value={refPath ?? ""}
                  onValueChange={(v) => setRefPath(v || null)}
                  ariaLabel={t("telemetry.compareWith")}
                  className="h-8 border-border"
                  options={[
                    { value: "", label: t("telemetry.compareNone") },
                    // Référence importée (hors dossier Telemetry) → option dédiée.
                    ...(refPath && !files.some((f) => f.path === refPath)
                      ? [
                          {
                            value: refPath,
                            label: `📄 ${refPath.split(/[\\/]/).pop()}`,
                          },
                        ]
                      : []),
                    ...files
                      .filter((f) => f.track === meta.info.track)
                      .map((f) => ({
                        value: f.path,
                        label:
                          (f.path === path ? `★ ${t("telemetry.sameSession")} · ` : "") +
                          `${sessionTypeLabel(f.session_type, t)} · ` +
                          `${f.car_model || f.car_name}` +
                          (fileBest(f) != null ? ` · ${formatTime(fileBest(f)!)}` : "") +
                          ` · ${formatDateTime(f.mtime)}`,
                      })),
                  ]}
                />
                {/* Import d'un fichier de référence partagé (.duckdb, n'importe où) */}
                <button
                  type="button"
                  onClick={() => void importRef()}
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  title={t("telemetry.importRefHint")}
                >
                  {t("telemetry.importRef")}
                </button>
                {/* Tour de référence dans le fichier choisi */}
                {refPath && refMeta && (
                  <Select
                    value={refLap === null ? "" : String(refLap)}
                    onValueChange={(v) => setRefLap(v === "" ? null : Number(v))}
                    ariaLabel={t("telemetry.compareWith")}
                    className="h-8 border-border"
                    options={refMeta.laps
                      .filter((l) => !(refPath === path && l.lap === lap))
                      .map((l) => {
                        const st = refStatus?.get(l.lap);
                        const time = st && l.game_time != null ? formatGap(l.game_time) : formatGap(l.duration);
                        const tag = st && st !== "valid" ? ` (${t(`news.lap_${st}`)})` : "";
                        return { value: String(l.lap), label: `${t("telemetry.lapN", { n: l.lap })} — ${time}${tag}` };
                      })}
                  />
                )}
                {/* Troisième et quatrième tours, dans le Studio seulement. */}
                {studio && refPath && refMeta && refLap !== null && (
                  <>
                    {extraLaps.map((e, k) => (
                      <div key={extraKeyOf(e)} className="flex items-center gap-2 rounded-md border border-border px-2 py-1 text-xs">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: EXTRA_COLORS[theme][k] }} />
                        <span className="truncate">{t("telemetry.lapN", { n: e.lap })}</span>
                        <button
                          type="button"
                          onClick={() => setExtraLaps((prev) => prev.filter((x) => x !== e))}
                          className="ml-auto text-muted-foreground hover:text-foreground"
                          aria-label={t("studio.removeLap")}
                          title={t("studio.removeLap")}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {extraLaps.length < MAX_EXTRAS && (
                      <Select
                        value=""
                        onValueChange={(v) => {
                          const cut = v.indexOf("|");
                          if (cut < 0) return;
                          const from = v.slice(0, cut) === "ref" ? refPath : path;
                          if (from) setExtraLaps((prev) => [...prev, { path: from, lap: Number(v.slice(cut + 1)) }]);
                        }}
                        ariaLabel={t("studio.addLap")}
                        className="h-8 border-border"
                        options={[
                          { value: "", label: t("studio.addLap") },
                          ...[
                            { src: "ref", file: refPath, m: refMeta },
                            ...(refPath !== path ? [{ src: "cur", file: path, m: meta }] : []),
                          ].flatMap(({ src, file, m }) =>
                            m.laps
                              .filter((l) => !(file === path && l.lap === lap) && !(file === refPath && l.lap === refLap) && !extraLaps.some((e) => e.path === file && e.lap === l.lap))
                              .map((l) => ({
                                value: `${src}|${l.lap}`,
                                label:
                                  `${t("telemetry.lapN", { n: l.lap })} — ${formatGap((officialOn ? l.game_time : null) ?? l.duration)}` +
                                  (refPath !== path ? ` · ${src === "ref" ? t("telemetry.refCol") : t("telemetry.sameSession")}` : ""),
                              })),
                          ),
                        ]}
                      />
                    )}
                  </>
                )}
                {refMismatch && (
                  <div className="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {t("telemetry.refMismatch")} {refMismatch.join(" · ")}
                    </span>
                  </div>
                )}
              </>
            )}
    </>
  );

  if (studio) {
    return (
      <TelemetryStudio
        cornerName={cornerName}
        cornerTitle={cornerTitle}
        meta={meta}
        refMeta={refMeta}
        data={data}
        refData={comparing ? refData : null}
        extras={studioExtras}
        lap={lap}
        refLap={refLap}
        lapTime={lapDetail?.cur.lap ?? null}
        refLapTime={lapDetail?.ref?.lap ?? null}
        compare={compare}
        analysis={analysis}
        trackSurface={trackSurface}
        elevation={elevation}
        idx={
          // Pendant la lecture, la tête de lecture prime : le survol ne déplace rien.
          !playing && hoverIdx != null && hoverIdx >= 0 && hoverIdx < n
            ? hoverIdx
            : Math.min(Math.max(0, idx), Math.max(0, n - 1))
        }
        playIdx={Math.min(Math.max(0, idx), Math.max(0, n - 1))}
        setIdx={setIdx}
        playing={playing}
        togglePlay={togglePlay}
        setPlaying={setPlaying}
        speed={speed}
        setSpeed={setSpeed}
        setHoverIdx={setHoverIdx}
        theme={theme}
        controls={<div className="flex flex-col gap-2">{lapSelectors}</div>}
        onExit={() => {
          if (Date.now() - enteredStudioAt.current < 600) return;
          leftStudioAt.current = Date.now();
          setStudio(false);
        }}
        onList={() => navigate("/telemetry")}
        dominantPhase={dominantPhaseKey}
      />
    );
  }

  return (
    <div className="grid grid-cols-[260px_1fr_300px] gap-3 max-[1400px]:grid-cols-[220px_1fr] max-[1100px]:grid-cols-1">
      {/* ─── Colonne gauche : infos session ─── */}
      <div className="flex flex-col gap-3">
        <button
          onClick={() => {
            if (Date.now() - leftStudioAt.current < 600) return;
            navigate("/telemetry");
          }}
          className="inline-flex items-center gap-1.5 self-start rounded-md border border-border px-2.5 py-1 text-sm text-muted-foreground hover:bg-accent/60"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("telemetry.back")}
        </button>

        <Card>
          <CardContent className="flex flex-col gap-3 p-3">
            <SessionBadge type={meta.info.session_type} className="self-start" />
            <div className="flex items-center gap-2">
              <TrackFlag track={meta.info.track} className="h-4 w-auto" />
              <div className="min-w-0">
                <div className="truncate font-bold">{meta.info.track}</div>
                <div className="truncate text-micro text-muted-foreground">
                  {meta.info.track_layout}
                </div>
              </div>
            </div>
            <CarImage
              carName={meta.info.car_model || meta.info.car_name}
              className="mx-auto max-h-24 w-full object-contain"
            />
            <div className="flex items-center gap-2">
              <CarLogo carName={meta.info.car_model || meta.info.car_name} className="h-5 w-auto" />
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {meta.info.car_model || meta.info.car_name}
                </div>
                <div className="truncate text-micro text-muted-foreground">
                  {meta.info.car_name}
                </div>
              </div>
              <ClassBadge carClass={meta.info.car_class} />
            </div>
            <div className="text-sm">
              <span className="text-muted-foreground">{meta.info.driver}</span>
            </div>
            {sessionLink && (
              <button
                type="button"
                onClick={() => navigate(`/sessions/${sessionLink.session_id}`)}
                className="inline-flex items-center gap-1.5 self-start rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/20"
                title={t("news.sessionLinkTip", { n: sessionLink.matched })}
              >
                <Link2 className="h-3.5 w-3.5" />
                {t("news.openSession")}
              </button>
            )}
            <InfoRow label={t("telemetry.weather")} value={meta.info.weather} />
            <InfoRow
              label={t("telemetry.trackTemp")}
              value={trackTemp != null ? fmtUnit("temp", trackTemp) : "—"}
            />
            <InfoRow
              label={t("telemetry.sessionTime")}
              value={meta.metadata["SessionTime"] ?? "—"}
            />
          </CardContent>
        </Card>

        {/* Sélecteurs de tour */}
        <Card>
          <CardContent className="flex flex-col gap-2 p-3">
            {lapSelectors}
          </CardContent>
        </Card>

        {/* Coach IA — juste sous l'électronique */}
        {aiCoachEnabled && meta && (
          <Card>
            <CardContent className="p-3">
              <TelemetryCoachPanel meta={meta} analysis={analysis} traces={coachTraces} />
            </CardContent>
          </Card>
        )}
      </div>

      {/* ─── Colonne centre : carte + lecture + graphes ─── */}
      <div className="flex min-w-0 flex-col gap-3">
        <Card>
          <CardContent className="p-2">
            <div className="mb-1 flex items-center gap-2 px-1 text-micro text-muted-foreground">
              <span className={SECTION_TITLE}>{t("telemetry.group.map")}</span>
              {/* 3D : ouvre le Studio (une seule vue 3D dans l'app). */}
              <button
                onClick={() => {
                  enteredStudioAt.current = Date.now();
                  setStudio(true);
                }}
                title={t("studio.openHint")}
                className="ml-auto rounded border border-border px-1.5 py-0.5 text-micro hover:bg-accent/60"
              >
                3D
              </button>
              <button
                onClick={() => {
                  setHoverIdx(null); // évite une caméra figée sur un survol périmé
                  setFollow((f) => !f);
                }}
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-micro transition-colors",
                  follow
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground hover:bg-accent/60"
                )}
              >
                <LocateFixed className="h-3 w-3" /> {t("telemetry.follow")}
              </button>
              {/* Surface de piste (vraie largeur) */}
              {trackSurface && (
                <button
                  onClick={() => setShowRoad((s) => !s)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-micro transition-colors",
                    showRoad
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border text-muted-foreground hover:bg-accent/60"
                  )}
                  title={t("telemetry.trackSurfaceHint")}
                >
                  <span className="h-2 w-3 rounded-sm bg-slate-500/70" aria-hidden />
                  {t("telemetry.trackSurface")}
                </button>
              )}
              {/* Superposition de la trajectoire de référence (visible en comparaison) */}
              {comparing && (
                <button
                  onClick={() => setShowRefLine((s) => !s)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-micro transition-colors",
                    showRefLine
                      ? "border-[#a855f7] bg-[#a855f7]/10 text-foreground"
                      : "border-border text-muted-foreground hover:bg-accent/60"
                  )}
                  title={t("telemetry.refLineHint")}
                >
                  <span className="h-0.5 w-3 rounded-full bg-[#a855f7]" aria-hidden />
                  {t("telemetry.refLine")}
                </button>
              )}
              {/* Heatmap des pertes (P5.1) : colore le tracé par temps perdu/virage */}
              {analysis?.hasRef && (
                <button
                  onClick={() => setMapLoss((s) => !s)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-micro transition-colors",
                    mapLoss
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border text-muted-foreground hover:bg-accent/60"
                  )}
                  title={t("telemetry.lossHeatHint")}
                >
                  <span
                    className="h-2 w-3 rounded-sm"
                    style={{ background: "linear-gradient(90deg,#22c55e,#eab308,#ef4444)" }}
                    aria-hidden
                  />
                  {t("telemetry.lossHeat")}
                </button>
              )}
              {/* Légende de la heatmap des pertes */}
              {mapLoss && analysis?.hasRef && (
                <span className="inline-flex items-center gap-1 text-micro text-muted-foreground">
                  <span className="h-0.5 w-3 rounded-full bg-[#22c55e]" aria-hidden />
                  {t("telemetry.lossLegendOk")}
                  <span className="ml-1 h-0.5 w-3 rounded-full bg-[#ef4444]" aria-hidden />
                  {t("telemetry.lossLegendBad")}
                </span>
              )}
              <span className="tabular-nums">
                {t("studio.axis_dist")}: {fmtUnit("km", curDist / 1000, 2)}
              </span>
            </div>
            {!hasGps ? (
              <div className="py-12 text-center text-sm text-muted-foreground">GPS —</div>
            ) : (
              <div className="relative">
                <TrackMap
                  lat={lat}
                  lon={lon}
                  throttle={throttle}
                  brake={brake}
                  heatColors={mapLoss ? lossHeat : undefined}
                  refLat={hasRefGps ? refLat : undefined}
                  refLon={hasRefGps ? refLon : undefined}
                  trackSurface={showRoad ? trackSurface ?? undefined : undefined}
                  markerIndex={dispIdx}
                  markers={follow ? undefined : corners.map((c) => c.brakeIdx)}
                  corners={
                    follow
                      ? undefined
                      : (analysis?.corners ?? corners).map((c) => ({
                          index: c.apexIdx,
                          label: cornerName(c.n),
                          focus: "focusRank" in c && c.focusRank != null,
                        }))
                  }
                  follow={follow}
                  onHoverPoint={setHoverIdx}
                  height={300}
                  theme={theme}
                />
                {/* Mini-carte d'aperçu (visible en mode suivi) */}
                {follow && (
                  <div className="absolute right-2 top-2 w-28 rounded-md border border-border bg-background/80 p-0.5 shadow backdrop-blur">
                    <TrackMap
                      lat={lat}
                      lon={lon}
                      throttle={throttle}
                      brake={brake}
                      markerIndex={dispIdx}
                      plain
                      height={70}
                      theme={theme}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Contrôles de lecture */}
            <div className="mt-2 flex items-center gap-2">
              <button
                onClick={togglePlay}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground hover:opacity-90"
                aria-label={playing ? t("telemetry.pause") : t("telemetry.play")}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <span className="w-24 shrink-0 text-micro tabular-nums text-muted-foreground">
                {curTime.toFixed(1)} / {totTime.toFixed(1)} s
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0, n - 1)}
                value={dispIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setHoverIdx(null);
                  setIdx(Number(e.target.value));
                }}
                className="h-1.5 flex-1 cursor-pointer accent-primary"
                aria-label={t("telemetry.timeline")}
              />
              <div className="flex overflow-hidden rounded-md border border-border">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSpeed(s)}
                    className={cn(
                      "px-2 py-0.5 text-micro tabular-nums",
                      speed === s ? "bg-primary text-primary-foreground" : "hover:bg-accent/60"
                    )}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Ouverture de la vue Studio, sous la carte (loin des boutons de Studio en haut à gauche). */}
        <button
          type="button"
          onClick={() => {
            enteredStudioAt.current = Date.now();
            setStudio(true);
          }}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-primary/50 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/20"
          title={t("studio.openHint")}
        >
          <Clapperboard className="h-4 w-4" />
          {t("studio.open")}
          <span className="font-normal text-muted-foreground">— {t("studio.openHint")}</span>
        </button>

        {/* Export MoTeC .ld (tour affiché, ou séance entière) vers un fichier choisi. */}
        {isTauri() && path && (
          <button
            type="button"
            disabled={ldBusy}
            onClick={() => void exportLd()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent/60 disabled:opacity-50"
            title={t("telemetry.exportLdHint")}
          >
            {ldBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {lap === null ? t("telemetry.exportLdSession") : t("telemetry.exportLdLap", { n: lap })}
          </button>
        )}

        {/* Sélecteur de virage (P5.2) : zoome tous les graphes sur T1..Tn */}
        {cornerChips.length > 0 && (
          <Card>
            <CardContent className="flex flex-wrap items-center gap-1 p-2">
              <span className={cn("mr-1", SECTION_TITLE)}>
                {t("telemetry.cornerZoom")}
              </span>
              <button
                onClick={() => {
                  setZoom(null);
                  setFocusCorner(null);
                }}
                className={cn(
                  "rounded border px-1.5 py-0.5 text-micro transition-colors",
                  focusCorner === null
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground hover:bg-accent/60"
                )}
              >
                {t("telemetry.cornerZoomAll")}
              </button>
              {cornerChips.map((c) => {
                const active = focusCorner === c.n;
                const focus = "focusRank" in c && c.focusRank != null;
                return (
                  <button
                    key={c.n}
                    onClick={() => zoomToCorner(c)}
                    className={cn(
                      "rounded border px-1.5 py-0.5 text-micro tabular-nums transition-colors",
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : focus
                          ? "border-[#ef4444]/50 text-[#ef4444] hover:bg-accent/60"
                          : "border-border text-muted-foreground hover:bg-accent/60"
                    )}
                    title={focus ? `${cornerTitle(c.n)} · ${t("telemetry.cornerZoomFocus")}` : cornerTitle(c.n)}
                  >
                    {cornerName(c.n)}
                  </button>
                );
              })}
            </CardContent>
          </Card>
        )}

        {/* Trois onglets (refonte 2026-12-14) : regarder le tour, trouver où je perds,
            vérifier la voiture. Le choix du virage, au-dessus, vaut pour tous. */}
        <div className="flex border-b border-border" role="tablist">
          {(["lap", "loss", "car"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={classicTab === k}
              onClick={() => setClassicTab(k)}
              className={cn(
                "-mb-px border-b-2 px-4 py-2 font-garage text-base font-semibold uppercase tracking-wide focus-visible:outline-none",
                classicTab === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`telemetry.classicTab_${k}`)}
            </button>
          ))}
        </div>
        {classicTab === "lap" && (
          <>
        {/* Graphes principaux (repliables, valeur live conservée) */}
        {charts.map((c) => {
          const isCollapsed = collapsed.has(c.key);
          const raw = at(scal(c.ch));
          const cur = raw != null && c.key === "speed" ? toUnit("speed", raw, units) : raw;
          return (
            <Card key={c.key}>
              <CardContent className="p-2">
                <div className="flex items-center gap-2 px-1">
                  <span className={SECTION_TITLE}>
                    {c.title}
                  </span>
                  <span className="ml-auto text-sm font-semibold tabular-nums">
                    {cur != null && isFinite(cur) ? cur.toFixed(c.key === "rpm" ? 0 : 1) : "—"}
                    {c.unit && <span className="ml-0.5 text-micro text-muted-foreground">{c.unit}</span>}
                  </span>
                  <button
                    onClick={() => toggleCollapse(c.key)}
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-accent/60"
                    aria-label={c.title}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {!isCollapsed && (
                  <div className="mt-1">
                    <TelemetryChart
                      x={shownX}
                      series={c.series}
                      xLabel={t("telemetry.axisDistanceShort")}
                      height={160}
                      syncKey="tlmview"
                      yRange={c.yRange}
                      cursorIdx={dispIdx}
                      zoom={shownZoom}
                      onZoom={onAxisZoom}
                      onHoverIdx={setHoverIdx}
                      theme={theme}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}

        {/* Voies châssis / pneus (opt-in) : avant / arrière */}
        {lanes.map((c) => {
          const isCollapsed = collapsed.has(c.key);
          const val = (arr: number[]) => {
            const v = at(arr);
            return v != null && isFinite(v) ? v.toFixed(c.digits) : "—";
          };
          return (
            <Card key={c.key}>
              <CardContent className="p-2">
                <div className="flex items-center gap-2 px-1">
                  <span className={SECTION_TITLE}>{c.title}</span>
                  <span className="ml-auto text-sm font-semibold tabular-nums">
                    {val(c.pair[0])} / {val(c.pair[1])}
                    <span className="ml-0.5 text-micro text-muted-foreground">{c.unit}</span>
                  </span>
                  <button
                    onClick={() => toggleCollapse(c.key)}
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-accent/60"
                    aria-label={c.title}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {!isCollapsed && (
                  <div className="mt-1">
                    <TelemetryChart
                      x={shownX}
                      series={c.series}
                      xLabel={t("telemetry.axisDistanceShort")}
                      height={160}
                      syncKey="tlmview"
                      cursorIdx={dispIdx}
                      zoom={shownZoom}
                      onZoom={onAxisZoom}
                      onHoverIdx={setHoverIdx}
                      theme={theme}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
          </>
        )}
        {classicTab === "loss" && (
          <>
            {!comparing && (
              <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">{t("telemetry.lossNoRef")}</p>
            )}
        {/* « Ton ingénieur » sur le virage choisi : mesures face à la référence + piste à essayer. */}
        {bubbleOn && cornerBubble && (
          <Card>
            <CardContent className="space-y-1 p-2 px-3">
              <div className={SECTION_TITLE}>{t("telemetry.bubbleTitle", { n: cornerTitle(cornerBubble.n) })}</div>
              <p className="text-sm">
                {t(`telemetry.bubble_${cornerBubble.advice.verdict}`, { s: Math.abs(cornerBubble.advice.deltaS).toFixed(2) })}
                {cornerBubble.advice.facts.map((f) => (
                  <span key={f.key}> {t(`telemetry.bubbleFact_${f.key}`, "m" in f ? { m: f.m } : { kmh: f.kmh })}</span>
                ))}
              </p>
              {cornerBubble.advice.tip && (
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{t("telemetry.bubbleTry")}</span>{" "}
                  {t(`telemetry.bubbleTip_${cornerBubble.advice.tip}`)}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Graphe de delta (comparaison) */}
        {comparing && compare && (
          <Card>
            <CardContent className="p-2">
              <div className={cn("mb-1 px-1", SECTION_TITLE)}>
                {t("telemetry.deltaTitle")}
              </div>
              <TelemetryChart
                x={shownX}
                series={deltaSeries}
                xLabel={t("telemetry.axisDistanceShort")}
                height={130}
                syncKey="tlmview"
                cursorIdx={dispIdx}
                zoom={shownZoom}
                onZoom={onAxisZoom}
                onHoverIdx={setHoverIdx}
                theme={theme}
              />
            </CardContent>
          </Card>
        )}

        {/* Points faibles du tour : les 1–5 virages où l'on perd le plus vs la réf. */}
        {lap !== null && analysis && analysis.corners.length > 0 && (
          <Card>
            <CardContent className="p-2">
              <div className="mb-1 flex flex-wrap items-center gap-2 px-1">
                <span
                  className={SECTION_TITLE}
                  title={t("telemetry.weakHint")}
                >
                  {t("telemetry.weakTitle")}
                </span>
                {weak && (
                  <div className="ml-auto flex items-center gap-1.5">
                    <span className="text-micro text-muted-foreground">{t("telemetry.weakZones")}</span>
                    <div
                      className="flex overflow-hidden rounded-md border border-border"
                      role="group"
                      aria-label={t("telemetry.weakZones")}
                    >
                      {WEAK_COUNTS.map((k) => (
                        <button
                          key={k}
                          onClick={() => setWeakCount(k)}
                          aria-pressed={weakCount === k}
                          className={cn(
                            "px-2 py-0.5 text-micro tabular-nums",
                            weakCount === k ? "bg-primary text-primary-foreground" : "hover:bg-accent/60",
                          )}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {weak ? (
                <>
                  {weak.zones.length === 0 ? (
                    <p className="px-1 text-micro text-muted-foreground">
                      {t("telemetry.weakNone", { s: FOCUS_MIN_LOSS.toFixed(2) })}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      {weak.zones.map((c) => {
                        const phaseKey = dominantPhaseKey(c.phaseLoss);
                        // Option « cartes et preuves » : point de freinage, vitesse mini et de
                        // sortie face au tour de référence.
                        const bz = cardsOn && refTrace && curTrace ? brakeZoneEvidence(c, curTrace, refTrace) : null;
                        return (
                          <div key={c.n} className="flex flex-col">
                          <button
                            onClick={() => {
                              setPlaying(false);
                              setIdx(c.brakeIdx);
                              zoomToCorner(c);
                            }}
                            className={cn(
                              "flex items-center gap-2 rounded bg-red-500/10 px-1.5 py-1 text-sm ring-1 ring-inset ring-red-500/30 hover:bg-red-500/20",
                              focusCorner === c.n && "ring-primary/60",
                            )}
                            title={t("telemetry.cornerZoomSeek")}
                          >
                            <span className="w-6 shrink-0 text-micro font-semibold tabular-nums text-red-500">
                              #{c.focusRank}
                            </span>
                            <span className="min-w-9 max-w-40 truncate font-semibold" title={cornerTitle(c.n)}>{cornerTitle(c.n)}</span>
                            {phaseKey && (
                              <span className="shrink-0 rounded bg-red-500/15 px-1 text-nano uppercase tracking-wide text-red-400">
                                {t(`telemetry.phase_${phaseKey}`)}
                              </span>
                            )}
                            {c.speedDelta != null && (
                              <span
                                className={cn(
                                  "shrink-0 text-micro tabular-nums",
                                  c.speedDelta >= 0.5
                                    ? "text-emerald-500"
                                    : c.speedDelta <= -0.5
                                      ? "text-red-500"
                                      : "text-muted-foreground",
                                )}
                                title={t("telemetry.weakSpeedHint")}
                              >
                                {c.speedDelta > 0 ? "+" : ""}
                                {fmtUnit("speed", c.speedDelta)}
                              </span>
                            )}
                            <span className="ml-auto shrink-0 font-mono text-micro font-semibold tabular-nums text-red-500">
                              +{(c.timeLost ?? 0).toFixed(3)} s
                            </span>
                          </button>
                          {bz && (
                            <p className="px-1.5 pb-0.5 pt-0.5 text-micro tabular-nums text-muted-foreground">
                              {t("news.brakeEv", {
                                at: Math.round(bz.brakeDist),
                                ref: bz.refBrakeDist != null ? Math.round(bz.refBrakeDist) : "—",
                                vmin: Math.round(bz.minSpeed),
                                rvmin: bz.refMinSpeed != null ? Math.round(bz.refMinSpeed) : "—",
                                vout: bz.exitSpeed != null ? Math.round(bz.exitSpeed) : "—",
                                rvout: bz.refExitSpeed != null ? Math.round(bz.refExitSpeed) : "—",
                              })}
                            </p>
                          )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {weak.zones.length > 0 && weak.zones.length < weakCount && (
                    <p className="mt-1 px-1 text-micro text-muted-foreground">
                      {t("telemetry.weakFewer", {
                        count: weak.zones.length,
                        s: FOCUS_MIN_LOSS.toFixed(2),
                      })}
                    </p>
                  )}
                  {weak.zones.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-1 text-micro text-muted-foreground">
                      <span>
                        {t("telemetry.weakTotal")} :{" "}
                        <span className="font-semibold tabular-nums text-red-500">
                          +{weak.total.toFixed(3)} s
                        </span>
                      </span>
                      {weak.share != null && weak.gap != null ? (
                        <span title={t("telemetry.weakShareHint")}>
                          {t("telemetry.weakShare", {
                            pct: weak.share.toFixed(0),
                            gap: `+${weak.gap.toFixed(3)}`,
                          })}
                        </span>
                      ) : (
                        weak.gap != null && (
                          <span>{t("telemetry.weakAhead", { gap: weak.gap.toFixed(3) })}</span>
                        )
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2 px-1 pb-0.5">
                  <p className="text-micro text-muted-foreground">{t("telemetry.weakNoRef")}</p>
                  {bestLap && bestLap.lap !== lap ? (
                    <button
                      type="button"
                      onClick={compareToBest}
                      disabled={bestIsRef}
                      className="inline-flex items-center gap-1.5 rounded-md border border-primary/50 bg-primary/10 px-2 py-0.5 text-micro text-foreground hover:bg-primary/20 disabled:opacity-60"
                    >
                      {bestIsRef && <Loader2 className="h-3 w-3 animate-spin" />}
                      {t("telemetry.weakUseBest")}
                      <span className="tabular-nums text-muted-foreground">
                        ({t("telemetry.lapN", { n: bestLap.lap })} — {formatGap(bestLap.duration)})
                      </span>
                    </button>
                  ) : (
                    bestLap && (
                      <p className="text-micro text-muted-foreground">{t("telemetry.weakIsBest")}</p>
                    )
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Analyse assistée : focus zones + temps perdu/virage + point lent (#90/#92) */}
        {analysis && analysis.corners.length > 0 && (
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <span className={SECTION_TITLE}>
                  {t("telemetry.analysisTitle")} ({analysis.corners.length})
                </span>
                <span className="flex items-center gap-1.5 text-micro">
                  {cornerRef.ref ? (
                    <>
                      <span className="text-muted-foreground" title={t("telemetry.cornerRefFixedHint")}>
                        {t("telemetry.cornerRefFixed", { lap: cornerRef.ref.lap ?? "?" })}
                      </span>
                      <button
                        type="button"
                        className="rounded px-1 underline-offset-2 hover:underline"
                        onClick={() => {
                          void cornerRef.reset().catch(() => {});
                          setCornerRefMsg(null);
                        }}
                      >
                        {t("telemetry.cornerRefReset")}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      title={t("telemetry.cornerRefFreezeHint")}
                      className="rounded px-1 underline-offset-2 hover:underline"
                      onClick={freezeCorners}
                    >
                      {t("telemetry.cornerRefFreeze")}
                    </button>
                  )}
                </span>
                {analysis.totalCornerLoss != null && analysis.totalCornerLoss > 0 && (
                  <span className="text-micro tabular-nums text-muted-foreground">
                    {t("telemetry.totalLoss")} :{" "}
                    <span className="font-semibold text-red-500">
                      +{analysis.totalCornerLoss.toFixed(3)}s
                    </span>
                  </span>
                )}
              </div>

              {cornerRefMsg && <p className="mt-1 text-micro text-muted-foreground">{cornerRefMsg}</p>}

              {/* Point le plus lent */}
              {analysis.slowest && (
                <button
                  onClick={() => {
                    setPlaying(false);
                    setIdx(analysis.slowest!.idx);
                  }}
                  className="mt-1.5 flex w-full items-center justify-between rounded bg-accent/30 px-1.5 py-1 text-sm hover:bg-accent/60"
                >
                  <span className="text-xs text-muted-foreground">
                    {t("telemetry.slowestPoint")}
                  </span>
                  <span className="tabular-nums">
                    {fmtUnit("speed", analysis.slowest.speed)}
                    <span className="ml-1.5 text-micro text-muted-foreground">
                      @ {fmtUnit("km", analysis.slowest.dist / 1000, 2)}
                    </span>
                  </span>
                </button>
              )}

              {/* Astuce si pas de référence */}
              {!analysis.hasRef && (
                <p className="mt-1.5 text-micro text-muted-foreground">
                  {t("telemetry.analysisNoRef")}
                </p>
              )}

              {/* Liste des virages (focus zones surlignées) */}
              <div className="mt-1.5 flex max-h-56 flex-col gap-0.5 overflow-y-auto">
                {analysis.corners.map((c) => {
                  const phaseKey =
                    c.focusRank != null ? dominantPhaseKey(c.phaseLoss) : null;
                  return (
                  <button
                    key={c.n}
                    onClick={() => {
                      setPlaying(false);
                      setIdx(c.brakeIdx);
                      zoomToCorner(c);
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-accent/50",
                      focusCorner === c.n && "bg-primary/10 ring-1 ring-inset ring-primary/40",
                      c.focusRank != null &&
                        "bg-red-500/10 ring-1 ring-inset ring-red-500/30",
                    )}
                    title={t("telemetry.cornerZoomSeek")}
                  >
                    <span className="flex min-w-9 items-center gap-1 font-semibold">
                      <span className="max-w-40 truncate" title={cornerTitle(c.n)}>{cornerTitle(c.n)}</span>
                      {c.focusRank != null && (
                        <span className="text-red-500" aria-hidden>
                          🔥
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-micro text-muted-foreground tabular-nums">
                      {fmtUnit("km", c.brakeDist / 1000, 2)}
                    </span>
                    {phaseKey && (
                      <span className="shrink-0 rounded bg-red-500/15 px-1 text-nano uppercase tracking-wide text-red-400">
                        {t(`telemetry.phase_${phaseKey}`)}
                      </span>
                    )}
                    <span className="ml-auto tabular-nums">
                      {unitNum("speed", c.minSpeed)}
                      <span className="text-micro text-muted-foreground"> {unitName("speed")}</span>
                      {c.speedDelta != null && Math.abs(c.speedDelta) >= 0.5 && (
                        <span
                          className={cn(
                            "ml-1 text-micro",
                            c.speedDelta >= 0 ? "text-emerald-500" : "text-red-500",
                          )}
                        >
                          {c.speedDelta > 0 ? "+" : ""}
                          {unitNum("speed", c.speedDelta)}
                        </span>
                      )}
                    </span>
                    {c.timeLost != null && (
                      <span
                        className={cn(
                          "w-14 shrink-0 text-right font-mono text-micro tabular-nums",
                          c.timeLost > 0.005
                            ? "text-red-500"
                            : c.timeLost < -0.005
                              ? "text-emerald-500"
                              : "text-muted-foreground",
                        )}
                      >
                        {c.timeLost > 0 ? "+" : ""}
                        {c.timeLost.toFixed(3)}
                      </span>
                    )}
                  </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

          </>
        )}
        {classicTab === "car" && (
          <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {/* Pneus : 3 points (G/C/D), usure, pression, frein */}
        <Card>
          <CardContent className="p-3">
            <span className={SECTION_TITLE}>
              {t("telemetry.tyres")}
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {WHEELS.map((w, wi) => (
                <TyreCard
                  key={w}
                  label={w}
                  pressure={wheel("TyresPressure")[wi]?.[dispIdx]}
                  tempL={wheel("TyresTempLeft")[wi]?.[dispIdx]}
                  tempC={wheel("TyresTempCentre")[wi]?.[dispIdx]}
                  tempR={wheel("TyresTempRight")[wi]?.[dispIdx]}
                  wear={wheel("Tyres Wear")[wi]?.[dispIdx]}
                  compoundIdx={wheel("TyresCompound")[wi]?.[dispIdx]}
                  carClass={meta.info.car_class}
                  brakeTemp={wheel("Brakes Temp")[wi]?.[dispIdx]}
                />
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Moteur */}
        <DashCard title={t("telemetry.engine")}>
          <Stat label={t("telemetry.water")} value={stat("temp", at(scal("Engine Water Temp")))} />
          <Stat label={t("telemetry.oil")} value={stat("temp", at(scal("Engine Oil Temp")))} />
          <Stat label={t("telemetry.turbo")} value={stat("pressure", divK(at(scal("Turbo Boost Pressure"))))} />
        </DashCard>

        {/* Hybride (si présent) */}
        {hasHybrid && (
          <DashCard title={t("telemetry.hybrid")}>
            <Stat label={t("telemetry.soc")} value={fmtNum(at(scal("SoC")), 0, "%")} />
            <Stat label={t("telemetry.energy")} value={fmtNum(at(scal("Virtual Energy")), 0, "%")} />
            <Stat label={t("telemetry.regen")} value={fmtNum(at(scal("Regen Rate")), 0, "kW")} />
          </DashCard>
        )}

        {/* Forces & conditions */}
        <DashCard title={t("telemetry.forces")}>
          <Stat label="G Long" value={fmtNum(at(scal("G Force Long")), 2, "G")} />
          <Stat label="G Lat" value={fmtNum(at(scal("G Force Lat")), 2, "G")} />
          <Stat label="FFB" value={fmtNum(at(scal("Steering Shaft Torque")), 0, "Nm")} />
          <Stat label={t("telemetry.ambient")} value={stat("temp", at(scal("Ambient Temperature")))} />
          <Stat label={t("telemetry.wind")} value={units.mph ? stat("speed", mul36(at(scal("Wind Speed")))) : fmtNum(at(scal("Wind Speed")), 1, "m/s")} />
        </DashCard>

        {/* Carburant */}
        <DashCard title={t("telemetry.fuel")}>
          <Stat label={t("telemetry.fuel")} value={stat("vol", at(scal("Fuel Level")), 1)} />
        </DashCard>

        {/* Électronique — valeurs LIVE (suivent les changements faits en jeu) */}
        {data.channels.some((c) => ELECTRONICS_CHANNELS.includes(c.name)) && (
          <Card>
            <CardContent className="flex flex-wrap gap-1.5 p-3">
              <span className={cn("w-full", SECTION_TITLE)}>
                {t("telemetry.electronics")}
              </span>
              {hasChan("ABSLevel") && <Elec l="ABS" v={elecInt("ABSLevel")} />}
              {hasChan("TCLevel") && <Elec l="TC" v={elecInt("TCLevel")} />}
              {hasChan("TCCut") && <Elec l="TC Cut" v={elecInt("TCCut")} />}
              {hasChan("TCSlipAngle") && <Elec l="TC Slip" v={elecInt("TCSlipAngle")} />}
              {hasChan("FuelMixtureMap") && <Elec l="Mix" v={elecInt("FuelMixtureMap")} />}
              {hasChan("Brake Bias Rear") && <Elec l="BB" v={elecBB()} />}
            </CardContent>
          </Card>
        )}

        {/* Setup de l'enregistrement (clé CarSetup) et écarts avec la référence */}
        <TelemetrySetupCard path={path} refPath={refPath} carName={meta.info.car_model || meta.info.car_name} />

        {/* Atelier (opt-in) : zones ABS/TC et vigie de la plateforme. */}
        {path && <TelemetryLabPanel path={path} />}
          </div>
        )}
      </div>

      {/* ─── Colonne droite : dashboard live ─── */}
      <div className="flex flex-col gap-3 max-[1400px]:col-span-2 max-[1400px]:grid max-[1400px]:grid-cols-2 max-[1100px]:col-span-1 max-[1100px]:grid-cols-1">
        {/* Vitesse / régime / rapport — jauge en arc */}
        <Card>
          <CardContent className="flex flex-col items-center gap-1 p-3">
            <Gauge
              speed={at(scal("Ground Speed")) ?? 0}
              rpm={at(scal("Engine RPM")) ?? 0}
              gear={gearLabel(at(scal("Gear")))}
              throttle={at(scal("Throttle Pos")) ?? 0}
              brake={at(scal("Brake Pos")) ?? 0}
              theme={theme}
            />
            {/* Volant qui tourne (style V1) */}
            <div className="mt-2 flex flex-col items-center gap-0.5">
              <SteeringWheel
                steeringPct={at(scal("Steering Pos")) ?? 0}
                car={meta.info.car_model || meta.info.car_name}
                theme={theme}
              />
              <span className="text-micro text-muted-foreground tabular-nums">
                {t("telemetry.steering")}{" "}
                {Math.round(((at(scal("Steering Pos")) ?? 0) / 100) * 180)}°
              </span>
            </div>
          </CardContent>
        </Card>

        {/* LAP DETAILS — temps + secteurs (tour vs référence) */}
        {lapDetail && (
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <span className={SECTION_TITLE}>
                  {t("telemetry.lapTiming")}
                </span>
                <span className="text-micro tabular-nums text-muted-foreground">
                  {t("telemetry.currentLap")}: {fmtLap(at(scal("Current LapTime")))}
                </span>
              </div>
              <table className="mt-1.5 w-full text-sm">
                <thead>
                  <tr className="text-micro text-muted-foreground">
                    <th className="text-left font-medium" />
                    <th className="text-right font-medium">{t("telemetry.lapWord")}</th>
                    {lapDetail.ref && <th className="text-right font-medium">{t("telemetry.refCol")}</th>}
                    {lapDetail.ref && <th className="text-right font-medium">Δ</th>}
                  </tr>
                </thead>
                <tbody>
                  <LapRow label={t("telemetry.lapWord")} cur={lapDetail.cur.lap} ref={lapDetail.ref?.lap} hasRef={!!lapDetail.ref} bold />
                  <LapRow label="S1" cur={lapDetail.cur.s1} ref={lapDetail.ref?.s1} hasRef={!!lapDetail.ref} />
                  <LapRow label="S2" cur={lapDetail.cur.s2} ref={lapDetail.ref?.s2} hasRef={!!lapDetail.ref} />
                  <LapRow label="S3" cur={lapDetail.cur.s3} ref={lapDetail.ref?.s3} hasRef={!!lapDetail.ref} />
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

      </div>
    </div>
  );
}
