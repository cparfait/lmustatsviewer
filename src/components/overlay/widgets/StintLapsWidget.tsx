/**
 * Overlay « Tours du relais » : liste des chronos du relais en cours (le plus
 * récent en haut), écart au meilleur du relais, moyenne, et résumé des relais
 * précédents. Les tours d'entrée / sortie des stands sont grisés et hors moyenne.
 */

import { useEffect, useState } from "react";
import { ListOrdered } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { fmtLap, fmtDelta } from "@/components/overlay/format";
import { toneColor, useOverlayLook } from "@/components/overlay/look";
import { OVERLAY_BY_ID } from "@/lib/overlays";
import {
  createStintLaps,
  stepStintLaps,
  stintStats,
  type StintLapsState,
} from "@/lib/stintLaps";
import type { LiveData } from "@/lib/api";
import type { WidgetProps } from "./types";

/** Suivi partagé par la fenêtre : survit au masquage du widget (stands, séance). */
let tracker: StintLapsState = createStintLaps();

/** Relais d'exemple pour les vignettes et l'aperçu (données `sampleLiveData`). */
const SAMPLE: StintLapsState = {
  ...createStintLaps(),
  stint: 2,
  laps: [
    { lap: 8, time: 231.4, pit: true },
    { lap: 9, time: 214.9, pit: false },
    { lap: 10, time: 214.3, pit: false },
    { lap: 11, time: 214.6, pit: false },
    { lap: 12, time: 214.7, pit: false },
  ],
  previous: [{ stint: 1, laps: 7, avg: 215.2, best: 214.5 }],
};

function track(data: LiveData): StintLapsState {
  const p = data.player;
  const sc = data.session;
  if (!p || !sc) return tracker;
  if (sc.track === "Sample") return SAMPLE;
  const me = data.standings.find((s) => s.is_player);
  tracker = stepStintLaps(tracker, {
    key: `${sc.track}|${sc.session}`,
    sessionTime: sc.session_time,
    totalLaps: p.total_laps,
    lastLapTime: p.last_lap_time,
    numPitstops: p.num_pitstops,
    inPits: me ? me.in_pits : p.pit_state >= 2,
  });
  return tracker;
}

export function StintLapsWidget({ data, content, accent, t, rows }: WidgetProps) {
  const look = useOverlayLook();
  const [state, setState] = useState<StintLapsState>(() => track(data));
  useEffect(() => {
    setState(track(data));
  }, [data]);

  const max = rows ?? OVERLAY_BY_ID.stintlaps.rows?.default ?? 8;
  const { avg, best, clean } = stintStats(state.laps);
  const shown = state.laps.slice(-max).reverse();
  const showDelta = content.delta !== false;
  const previous = content.prevStints !== false ? state.previous.slice(-3).reverse() : [];

  return (
    <Panel accent={accent} style={{ width: 260 }}>
      <PanelHeader
        accent={accent}
        icon={ListOrdered}
        title={`${t("overlays.items.stintlaps.title")} · ${t("overlays.elements.stintN", { n: state.stint })}`}
      />
      <div className="px-3 py-1.5">
        {shown.length === 0 && (
          <div className="py-1 text-center text-[11px] text-white/40">{t("overlays.elements.stintLapsIdle")}</div>
        )}
        {shown.map((l) => {
          const isBest = !l.pit && l.time > 0 && l.time === best;
          const color = l.pit
            ? "rgba(255,255,255,0.4)"
            : isBest
              ? toneColor(look, "sessionBest", "#c4b5fd")
              : "rgba(255,255,255,0.9)";
          return (
            <div key={l.lap} className="flex items-center gap-2 py-0.5">
              <span className="w-8 shrink-0 font-mono text-[10px] tabular-nums text-white/45">
                {t("overlays.elements.lapShort", { n: l.lap })}
              </span>
              <span className="flex-1 font-mono text-[13px] tabular-nums" style={{ color }}>
                {fmtLap(l.time)}
              </span>
              {l.pit ? (
                <span className="w-16 text-right text-[9px] font-bold uppercase tracking-wide text-white/40">
                  {t("overlays.elements.pitLap")}
                </span>
              ) : (
                showDelta && (
                  <span
                    className="w-16 text-right font-mono text-[11px] tabular-nums"
                    style={{ color: isBest ? color : toneColor(look, "loss", "#f87171") }}
                  >
                    {l.time > 0 && best > 0 && !isBest ? fmtDelta(l.time - best) : ""}
                  </span>
                )
              )}
            </div>
          );
        })}
        {content.stintAvg !== false && clean > 0 && (
          <>
            <div className="my-1 h-px bg-white/10" />
            <div className="flex items-center gap-2 py-0.5">
              <span className="flex-1 text-[10px] font-bold uppercase tracking-wide text-white/50">
                {t("overlays.elements.stintAvgLine", { count: clean })}
              </span>
              <span className="font-mono text-[13px] font-semibold tabular-nums" style={{ color: accent }}>
                {fmtLap(avg)}
              </span>
            </div>
          </>
        )}
        {previous.length > 0 && (
          <>
            <div className="my-1 h-px bg-white/10" />
            {previous.map((s) => (
              <div key={s.stint} className="flex items-center gap-2 py-0.5 text-[10px] text-white/50">
                <span className="flex-1 font-bold uppercase tracking-wide">
                  {t("overlays.elements.stintN", { n: s.stint })} · {t("overlays.elements.lapsCount", { count: s.laps })}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-white/70">{fmtLap(s.avg)}</span>
              </div>
            ))}
          </>
        )}
      </div>
    </Panel>
  );
}
