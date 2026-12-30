/** Overlay Track Map : tracé du circuit (figé) + voie des stands + repères + voitures. */

import { useEffect, useRef, useState } from "react";
import { Panel } from "@/components/overlay/ui";
import { liveClassColor } from "@/components/overlay/format";
import { appSetting } from "@/lib/widgetLink";
import { fitTransform, mapComplete, pathOfRuns, tickNormal, trackPaths, trackTicks, type Pt } from "@/lib/trackMapGeom";
import { nearestByDist, pitExitView, pitMoment } from "@/lib/overlayPit";
import { usePitLossSetting } from "@/components/overlay/usePitLossSetting";
import type { WidgetProps } from "./types";
import { inView, zoomProject } from "@/lib/overlayExtras";

const SIZE = 300;

/** Tracé figé, en coordonnées du monde : la projection est recalculée à l'affichage. */
interface Outline {
  pts: Pt[];
  dists: number[];
  lapLen: number;
  /** Voie des stands (fournie par le jeu), vide sinon. */
  pit: Pt[];
}

// v3 : tracé en coordonnées du monde (orientation commune appliquée à
// l'affichage). Les caches v2 (chemins déjà projetés, sans rotation) sont ignorés.
const cacheKey = (track: string) => `lmu_trackmap_v3_${track}`;
function loadCache(track: string): Outline | null {
  if (!track) return null;
  try {
    const raw = localStorage.getItem(cacheKey(track));
    const o = raw ? (JSON.parse(raw) as Outline) : null;
    return o && Array.isArray(o.pts) && Array.isArray(o.dists) ? o : null;
  } catch {
    return null;
  }
}
function saveCache(track: string, o: Outline) {
  if (!track) return;
  try {
    localStorage.setItem(cacheKey(track), JSON.stringify(o));
  } catch {
    /* quota / indisponible : ignore */
  }
}

export function TrackMapWidget({ data, content, accent, t, sample }: WidgetProps) {
  const pts = data.track_points as Pt[];
  const dists = data.track_dists;
  const lapLen = data.session?.track_length ?? 0;
  const pit = data.pit_lane_points as Pt[] | undefined;
  const trackKey = data.session?.track ?? "";

  // Orientation commune (Configuration › options Live) ; la fenêtre overlay a
  // son propre contexte : relue dans la configuration.
  const [northUp, setNorthUp] = useState(false);
  useEffect(() => {
    void appSetting("map_north_up").then((v) => setNorthUp(v === "true")).catch(() => {});
  }, []);

  // Tracé FIGÉ. On le construit pendant le 1er tour, puis on le gèle et on le
  // met en cache par circuit → carte statique, seules les voitures bougent. Gel
  // seulement quand le tour est COMPLET (≥ 95 % de la longueur, sans trou).
  // Au rechargement d'un circuit connu, il est figé immédiatement.
  const [outline, setOutline] = useState<Outline | null>(null);
  const stateRef = useRef<{ track: string; len: number; frozen: boolean }>({
    track: "",
    len: 0,
    frozen: false,
  });

  useEffect(() => {
    const st = stateRef.current;

    // Changement de circuit → reset + tentative de cache.
    if (trackKey !== st.track) {
      const cached = loadCache(trackKey);
      stateRef.current = { track: trackKey, len: 0, frozen: !!cached };
      setOutline(cached);
      if (cached) return;
    }
    if (stateRef.current.frozen || pts.length < 2) return;

    const o: Outline = { pts, dists, lapLen, pit: pit ?? [] };
    setOutline(o);

    // Gèle quand le tour est complet ET stable (plus de nouveaux points).
    const complete = lapLen > 0 ? mapComplete(dists, lapLen) : pts.length >= 80;
    if (complete && pts.length === stateRef.current.len) {
      stateRef.current.frozen = true;
      saveCache(trackKey, o);
    }
    stateRef.current.len = pts.length;
  }, [pts, dists, lapLen, pit, trackKey]);

  const view = outline
    ? fitTransform(outline.pts, [...outline.pts, ...outline.pit], {
        mode: northUp ? "north" : "auto",
        width: SIZE,
        height: SIZE,
        pad: 0.05,
      })
    : null;
  const clamp = (v: number) => Math.max(3, Math.min(SIZE - 3, v));
  // Un texte centré a besoin de plus de marge pour ne pas être coupé au bord.
  const clampText = (v: number) => Math.max(13, Math.min(SIZE - 13, v));
  // Carte « navigation » : zoomée et centrée sur notre voiture (orientation inchangée).
  const meCar = data.standings.find((s) => s.is_player);
  const zoomed = content.navZoom === true && !!view && !!meCar;
  const project = view && meCar && zoomed ? zoomProject(view.project, view.project([meCar.pos_x, meCar.pos_z]), SIZE) : view?.project;
  const paths = outline && project ? trackPaths(outline.pts, outline.dists, outline.lapLen, project) : [];
  const pitPath = outline && project && outline.pit.length >= 2 ? pathOfRuns(outline.pit, project) : null;
  // Ligne de départ et bornes de secteurs : mesurées en roulant, donc lues à chaque trame
  // (le tracé figé garde ses distances pour les situer).
  const ticks = outline && view ? trackTicks(outline.dists, data.sector_dists ?? []) : [];
  // Fantôme « si je rentre maintenant, je ressors ici » (perte au stand → distance).
  const { loss } = usePitLossSetting(data, sample);
  const exit = content.pitExit === true && outline && view && pitMoment(data) ? pitExitView(data, loss) : null;
  const exitIdx = exit && outline ? nearestByDist(outline.dists, exit.exitDist) : -1;
  const exitAt = exitIdx >= 0 && outline && project ? project(outline.pts[exitIdx]) : null;
  const exitPt = exitAt && (!zoomed || inView(exitAt, SIZE)) ? exitAt : null;

  return (
    <Panel accent={accent} style={{ width: 332 }}>
      <div className="p-2">
        {outline && view && project ? (
          <svg
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            preserveAspectRatio="xMidYMid meet"
            className="aspect-square w-full"
            style={{ overflow: "hidden" }}
          >
            {pitPath && (
              <path
                d={pitPath}
                fill="none"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth={2}
                strokeDasharray="4 3"
                strokeLinejoin="round"
              />
            )}
            {paths.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="none"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth={3}
                strokeLinejoin="round"
              />
            ))}
            {ticks.map((tk) => {
              const { at, normal } = tickNormal((i) => project(outline.pts[i]), outline.pts.length, tk.idx, [SIZE / 2, SIZE / 2]);
              if (zoomed && !inView(at, SIZE)) return null;
              const [x, y] = at;
              const [nx, ny] = normal;
              // Dehors si le texte tient dans le cadre, sinon à l'intérieur du tracé.
              const fits = (v: number) => clampText(v) === v;
              const side = fits(x + nx * 15) && fits(y + ny * 15) ? 15 : -17;
              return (
                <g key={tk.label}>
                  <line x1={x - nx * 7} y1={y - ny * 7} x2={x + nx * 7} y2={y + ny * 7} stroke="#0A0E1A" strokeWidth={3.5} strokeLinecap="round" />
                  <line
                    x1={x - nx * 6}
                    y1={y - ny * 6}
                    x2={x + nx * 6}
                    y2={y + ny * 6}
                    stroke="#fff"
                    strokeWidth={2}
                    strokeLinecap={tk.start ? "butt" : "round"}
                    strokeDasharray={tk.start ? "2 2" : undefined}
                  />
                  <text
                    x={clampText(x + nx * side)}
                    y={clampText(y + ny * side) + 4}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight="bold"
                    fill="#fff"
                    stroke="#0A0E1A"
                    strokeWidth={2.5}
                    paintOrder="stroke"
                  >
                    {tk.label}
                  </text>
                </g>
              );
            })}
            {exitPt && (
              <g>
                <circle
                  cx={clamp(exitPt[0])}
                  cy={clamp(exitPt[1])}
                  r={6}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={1.6}
                  strokeDasharray="2.5 2"
                />
                <text
                  x={clampText(exitPt[0])}
                  y={clampText(exitPt[1] - 9)}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight="bold"
                  fill="#fbbf24"
                  stroke="#0A0E1A"
                  strokeWidth={2.5}
                  paintOrder="stroke"
                >
                  {t("overlays.pitExit.short")}
                </text>
              </g>
            )}
            {data.standings.map((s) => {
              const [cx, cy] = project([s.pos_x, s.pos_z]);
              // Vue zoomée : les voitures hors du cadre ne sont pas collées au bord.
              if (zoomed && !inView([cx, cy], SIZE, 4)) return null;
              const color =
                content.classColors !== false
                  ? liveClassColor(s.vehicle_class) ?? "#fff"
                  : "#fff";
              const isPlayer = s.is_player && content.playerHighlight !== false;
              return (
                <circle
                  key={s.id || s.position}
                  cx={clamp(cx)}
                  cy={clamp(cy)}
                  r={isPlayer ? 5 : 3.5}
                  fill={isPlayer ? accent : color}
                  stroke={isPlayer ? "#fff" : "rgba(0,0,0,0.5)"}
                  strokeWidth={isPlayer ? 1.5 : 0.5}
                />
              );
            })}
          </svg>
        ) : (
          <div className="grid h-[200px] place-items-center text-[13px] text-white/75">
            {t("overlays.trackmap.building")}
          </div>
        )}
      </div>
    </Panel>
  );
}
