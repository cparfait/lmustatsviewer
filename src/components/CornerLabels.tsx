/**
 * Numéros (et noms en infobulle) des virages sur la carte Live : officiels, sinon
 * ordre du tour. Les mêmes que dit l'ingénieur. Rien tant que le tracé est incomplet.
 */

import { useMemo } from "react";
import type { Pt } from "@/lib/trackMapGeom";
import { circuitCorners } from "@/lib/engineer/cornerVoice";
import { nearestIndex } from "@/lib/trackMapGeom";

export function CornerLabels({
  track,
  pts,
  dists,
  lapLen,
  project,
}: {
  track: string;
  pts: Pt[];
  dists: number[];
  lapLen: number;
  project: (p: Pt) => Pt;
}) {
  // Le tracé change peu : on ne recalcule qu'au changement de taille.
  const labels = useMemo(
    () => circuitCorners([track], pts, dists, lapLen).map((c) => ({ ...c, idx: nearestIndex(dists, c.dist) })).filter((c) => c.idx >= 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [track, pts.length, dists.length, lapLen],
  );
  if (!labels.length) return null;
  return (
    <g pointerEvents="none">
      {labels.map((c) => {
        const [x, y] = project(pts[c.idx]);
        return (
          <g key={c.n}>
            {c.name && <title>{`${c.n} — ${c.name}`}</title>}
            <circle cx={x} cy={y} r={15} fill="#0A0E1A" stroke="#ffffff" strokeWidth={2} opacity={0.85} />
            <text x={x} y={y + 6} textAnchor="middle" fontSize={17} fontWeight="bold" fill="#ffffff">
              {c.n}
            </text>
          </g>
        );
      })}
    </g>
  );
}
