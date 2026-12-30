/**
 * Overlay « Carte par classe » : le tour déroulé en ligne droite, une voie par
 * classe, chaque voiture à sa place (ligne de départ à gauche). Ta voiture est
 * cerclée de blanc, les voitures aux stands sont pâles.
 */

import { classLabel } from "@/lib/staticData";
import { Panel } from "@/components/overlay/ui";
import { liveClassColor } from "@/components/overlay/format";
import { classLanes, type ClassLane } from "@/lib/overlayExtras";
import type { WidgetProps } from "./types";

const SAMPLE: ClassLane[] = [
  { cls: "Hypercar", mine: false, cars: [0.08, 0.3, 0.36, 0.62, 0.9].map((at, i) => ({ at, classPos: i + 1, player: false, inPits: false })) },
  { cls: "LMP2", mine: false, cars: [0.2, 0.47, 0.74].map((at, i) => ({ at, classPos: i + 1, player: false, inPits: i === 2 })) },
  {
    cls: "GT3",
    mine: true,
    cars: [0.12, 0.4, 0.55, 0.57, 0.81].map((at, i) => ({ at, classPos: i + 1, player: i === 2, inPits: false })),
  },
];

const W = 460;
const LABEL_W = 82;
/** Hauteur d'une voie, et avec les positions écrites au-dessus des voitures. */
const LANE_H = 22;
const LANE_H_POS = 32;

export function ClassLanesWidget({ data, content, accent, t, sample }: WidgetProps) {
  const lanes = sample ? SAMPLE : classLanes(data.standings, data.session?.track_length ?? 0, content.pitCars !== false);
  const track = W - LABEL_W - 16;
  const positions = content.positions === true;
  const h = positions ? LANE_H_POS : LANE_H;
  const cy = h - LANE_H / 2;
  return (
    <Panel accent={accent} style={{ width: W }}>
      <div className="px-2 py-2">
        {lanes.length ? (
          lanes.map((lane) => {
            const color = liveClassColor(lane.cls) ?? "#9ca3af";
            return (
              <div key={lane.cls} className="flex items-center" style={{ height: h }}>
                <span
                  className="truncate pr-2 text-[13px] font-semibold"
                  style={{ width: LABEL_W, color: lane.mine ? "#fff" : "rgba(255,255,255,0.75)", paddingTop: h - LANE_H }}
                >
                  {classLabel(lane.cls)}
                </span>
                <svg width={track + 12} height={h} className="overflow-visible">
                  <line x1={6} x2={track + 6} y1={cy} y2={cy} stroke="rgba(255,255,255,0.15)" strokeWidth={2} />
                  <line x1={6} x2={6} y1={cy - 7} y2={cy + 7} stroke="rgba(255,255,255,0.4)" strokeWidth={1} />
                  {lane.cars.map((c, i) => (
                    <g key={i} opacity={c.inPits ? 0.35 : 1}>
                      <circle
                        cx={6 + c.at * track}
                        cy={cy}
                        r={c.player ? 7 : 5}
                        fill={color}
                        stroke={c.player ? "#fff" : "rgba(0,0,0,0.5)"}
                        strokeWidth={c.player ? 2 : 1}
                      />
                      {positions && (
                        <text x={6 + c.at * track} y={cy - 10} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">
                          {c.classPos}
                        </text>
                      )}
                    </g>
                  ))}
                </svg>
              </div>
            );
          })
        ) : (
          <div className="py-2 text-center text-[13px] text-white/75">{t("overlays.noData")}</div>
        )}
      </div>
    </Panel>
  );
}
