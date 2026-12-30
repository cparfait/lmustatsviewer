/**
 * Overlay « Tours du relais » : liste des chronos du relais en cours (le plus
 * récent en haut), écart au meilleur du relais, moyenne, et résumé des relais
 * précédents. Les tours d'entrée / sortie des stands sont grisés et hors moyenne.
 */

import { useEffect, useState } from "react";
import { Panel } from "@/components/overlay/ui";
import { fmtLap, fmtDelta } from "@/components/overlay/format";
import { SEMANTIC } from "@/components/overlay/look";
import { OVERLAY_BY_ID } from "@/lib/overlays";
import { stintStats, type StintLapsState } from "@/lib/stintLaps";
import { trackStint as track } from "@/components/overlay/stintTracker";
import type { WidgetProps } from "./types";

export function StintLapsWidget({ data, content, accent, t, rows }: WidgetProps) {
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
      <div className="leading-none tabular-nums">
        <div className="flex items-baseline justify-between px-3 pb-1.5 pt-2">
          <span className="text-[15px] font-bold">{t("overlays.elements.stintN", { n: state.stint })}</span>
          {state.laps.length > 0 && (
            <span className="text-[13px] text-white/75">{t("overlays.elements.lapsCount", { count: state.laps.length })}</span>
          )}
        </div>
        {/* Moyenne au-dessus de la liste : elle reste à la même place quand les tours défilent. */}
        {content.stintAvg !== false && clean > 0 && (
          <div className="flex items-baseline justify-between bg-white/10 px-3 py-2">
            <span className="text-[13px] text-white/75">{t("overlays.elements.stintAvgLine", { count: clean })}</span>
            <span className="text-[20px] font-bold">{fmtLap(avg)}</span>
          </div>
        )}
        {shown.length === 0 && (
          <div className="px-3 pb-2.5 pt-1 text-[13px] leading-tight text-white/75">{t("overlays.elements.stintLapsIdle")}</div>
        )}
        {shown.length > 0 && (
          <div className="px-3 py-1">
            {shown.map((l) => {
              const isBest = !l.pit && l.time > 0 && l.time === best;
              return (
                <div key={l.lap} className="flex items-baseline gap-2 py-[3px]">
                  <span className="w-9 shrink-0 text-[13px] text-white/75">{t("overlays.elements.lapShort", { n: l.lap })}</span>
                  <span
                    className="flex-1 text-[17px] font-semibold"
                    style={{ color: l.pit ? "rgba(255,255,255,0.6)" : isBest ? SEMANTIC.gain : undefined }}
                  >
                    {fmtLap(l.time)}
                  </span>
                  {l.pit ? (
                    <span className="text-right text-[13px] text-white/75">{t("overlays.elements.pitLap")}</span>
                  ) : (
                    showDelta && (
                      <span className="text-right text-[14px] font-semibold" style={{ color: SEMANTIC.loss }}>
                        {l.time > 0 && best > 0 && !isBest ? fmtDelta(l.time - best) : ""}
                      </span>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
        {previous.length > 0 && (
          <div className="border-t border-white/10 px-3 py-1.5 text-[13px] text-white/75">
            {previous.map((s) => (
              <div key={s.stint} className="flex items-baseline justify-between gap-2 py-0.5">
                <span className="truncate leading-[15px]">
                  {t("overlays.elements.stintN", { n: s.stint })} · {t("overlays.elements.lapsCount", { count: s.laps })}
                </span>
                <span className="font-semibold">{fmtLap(s.avg)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
