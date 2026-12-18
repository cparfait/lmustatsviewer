/**
 * Overlay « Direction de course » : drapeau en cours (vert, jaune, bleu), jaunes par
 * secteur, et points de limites de piste accumulés avant pénalité (ex-widget
 * « Limites de piste », mémoire native LMU).
 */

import { unitName, unitNum } from "@/lib/units";
import { useEffect, useRef, useState } from "react";
import { Flag } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { fmtLimitPoints, trackLimitPoints } from "@/lib/engineer/penalties";
import type { WidgetProps } from "./types";
import { isSectorYellow } from "@/lib/sectorFlags";
import { pitSpeedView, startLightsView } from "@/lib/overlayExtras";

/** Durée d'affichage des feux verts après le départ (ms). */
const GREEN_SHOW_MS = 3000;

/** Feux de départ (rouges allumés un par un, puis tous verts quelques secondes). */
function StartLights({ data }: Pick<WidgetProps, "data">) {
  const phase = data.flags?.game_phase ?? 0;
  const prev = useRef(phase);
  const [greenUntil, setGreenUntil] = useState(0);
  useEffect(() => {
    if (prev.current === 4 && phase === 5) {
      setGreenUntil(Date.now() + GREEN_SHOW_MS);
      const id = setTimeout(() => setGreenUntil(0), GREEN_SHOW_MS);
      prev.current = phase;
      return () => clearTimeout(id);
    }
    prev.current = phase;
  }, [phase]);
  const v = startLightsView(data.flags, greenUntil > Date.now());
  if (!v) return null;
  return (
    <div className="flex justify-center gap-1.5 py-1">
      {Array.from({ length: v.total }, (_, i) => {
        const on = v.green || i < v.lit;
        const color = v.green ? "#22c55e" : "#ef4444";
        return (
          <span
            key={i}
            className="h-5 w-5 rounded-full border border-black/50"
            style={{ background: on ? color : "rgba(255,255,255,0.08)", boxShadow: on ? `0 0 10px ${color}` : undefined }}
          />
        );
      })}
    </div>
  );
}

/** Limite de vitesse dans la voie des stands, rouge au-dessus. */
function PitSpeed({ data, t }: Pick<WidgetProps, "data" | "t">) {
  const v = pitSpeedView(data);
  if (!v) return null;
  return (
    <div
      className="flex items-center justify-between rounded-md px-2 py-1"
      style={{ background: v.over ? "#ef4444" : "rgba(255,255,255,0.08)", color: v.over ? "#000" : undefined }}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wider">{t("overlays.extras.pitLimit")}</span>
      <span className="font-mono text-[14px] font-bold tabular-nums">
        {unitNum("speed", v.speedKmh)} / {unitNum("speed", v.limitKmh)} {unitName("speed")}
      </span>
    </div>
  );
}

function TrackLimits({ data, t }: Pick<WidgetProps, "data" | "t">) {
  const ext = data.extended;
  const steps = ext?.track_limits ?? 0;
  const max = ext?.track_limits_per_penalty ?? 0;
  const perPoint = ext?.track_limits_per_point;
  const enforced = max > 0;
  const frac = enforced ? Math.min(1, steps / max) : 0;
  // Vert → jaune (≥60 %) → rouge (≥85 %, proche de la pénalité).
  const color = !enforced
    ? "rgba(255,255,255,0.4)"
    : frac >= 0.85
      ? "#ef4444"
      : frac >= 0.6
        ? "#facc15"
        : "#22c55e";
  return (
    <div>
      <div className="flex items-end justify-between">
        <span className="text-[10px] uppercase tracking-wider text-white/45">
          {t("overlays.elements.trackLimitsLine")}
        </span>
        <span className="font-mono text-[16px] font-bold" style={{ color }}>
          {enforced
            ? `${fmtLimitPoints(trackLimitPoints(steps, perPoint))}/${fmtLimitPoints(trackLimitPoints(max, perPoint))}`
            : "—"}
        </span>
      </div>
      {enforced && (
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${frac * 100}%`, background: color }}
          />
        </div>
      )}
    </div>
  );
}

export function FlagsWidget({ data, content, accent, t }: WidgetProps) {
  const f = data.flags;
  const fcy = (f?.yellow_flag_state ?? 0) > 0;
  const playerFlag = data.player?.flag ?? 0; // 0 none, 6 blue (rF2), etc.
  const blue = playerFlag === 6;

  let bannerColor = "#22c55e";
  let bannerLabel = t("overlays.flags.green");
  if (fcy) {
    bannerColor = "#facc15";
    bannerLabel = t("overlays.flags.yellow");
  } else if (blue) {
    bannerColor = "#3b82f6";
    bannerLabel = t("overlays.flags.blue");
  }
  const showSectors = content.sectors !== false && !!f;
  const showLimits = content.trackLimits !== false;

  return (
    <Panel accent={accent} style={{ width: 280 }}>
      <PanelHeader accent={accent} icon={Flag} title={t("overlays.items.flags.title")} />
      <div className="space-y-2 p-3">
        {content.banner !== false && (
          <div
            className="rounded-md py-2 text-center text-sm font-bold uppercase tracking-wider text-black"
            style={{ background: bannerColor, boxShadow: `0 0 14px ${bannerColor}99` }}
          >
            {bannerLabel}
          </div>
        )}
        {showSectors && f && (
          <div className="flex gap-1.5">
            {f.sector_flags.map((sf, i) => (
              <div
                key={i}
                className="flex-1 rounded py-1 text-center text-[10px] font-semibold"
                style={{
                  background: isSectorYellow(sf) ? "#facc15" : "rgba(255,255,255,0.08)",
                  color: isSectorYellow(sf) ? "#000" : "rgba(255,255,255,0.5)",
                }}
              >
                S{i + 1}
              </div>
            ))}
          </div>
        )}
        {content.startLights !== false && <StartLights data={data} />}
        {content.pitSpeed !== false && <PitSpeed data={data} t={t} />}
        {showLimits && <TrackLimits data={data} t={t} />}
      </div>
    </Panel>
  );
}
