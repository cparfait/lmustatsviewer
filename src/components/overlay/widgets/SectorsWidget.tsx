/**
 * Overlay Secteurs : en grand, le temps gagné ou perdu en ce moment sur son meilleur tour
 * (delta roulant du jeu), puis les trois secteurs. Un secteur bouclé dans le tour en cours
 * s'affiche tout de suite ; ceux du tour précédent sont atténués (`sectorCells`).
 */

import { Panel, RecordFlash } from "@/components/overlay/ui";
import { fmtSec, fmtLap, fmtDelta } from "@/components/overlay/format";
import { sectorCells } from "@/lib/overlayExtras";
import type { WidgetProps } from "./types";
import { SEMANTIC } from "@/components/overlay/look";

/** Vert = gagné, rouge = perdu, violet = égal à son meilleur, neutre = inconnu. */
function deltaColor(d: number | null): string {
  if (d == null) return "rgba(255,255,255,0.6)";
  if (d < -0.0005) return SEMANTIC.gain;
  return d > 0.0005 ? SEMANTIC.loss : SEMANTIC.sessionBest;
}

/** Pleine échelle de la barre, de chaque côté (s). */
const BAR_S = 1;

export function SectorsWidget({ data, content, accent, t }: WidgetProps) {
  const p = data.player;
  const best = p?.best_sectors ?? [0, 0, 0];
  const me = data.standings.find((s) => s.is_player);
  const onTrack = !!p && !!me && !me.in_pits && !me.in_garage;
  const cells = sectorCells(p, me?.current_sector ?? 1, onTrack);
  const classBest = [me?.is_class_best_s1, me?.is_class_best_s2, me?.is_class_best_s3];
  const optimal = best.every((b) => b > 0) ? best[0] + best[1] + best[2] : 0;
  const lastLap = p?.last_lap_time ?? 0;
  const bestLap = p?.best_lap_time ?? 0;
  const lapDelta = lastLap > 0 && bestLap > 0 ? lastLap - bestLap : null;
  // Sans meilleur tour, ou aux stands, le jeu ne donne pas de delta.
  const live = onTrack && bestLap > 0 && p ? p.lap_delta : null;
  // Vert ou rouge seulement : à l'affichage, 0,000 n'est ni gagné ni perdu.
  const liveColor = live == null || Math.abs(live) < 0.0005 ? "#fff" : live < 0 ? SEMANTIC.gain : SEMANTIC.loss;
  const fill = Math.min(1, Math.abs(live ?? 0) / BAR_S) * 50;

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      {content.liveDelta !== false && (
        <div className="px-3 pb-2.5 pt-2 text-center leading-none">
          <div className="text-[46px] font-bold tabular-nums" style={{ color: liveColor }}>
            {live == null ? "—" : fmtDelta(live)}
          </div>
          {/* Vers la gauche = gagné, vers la droite = perdu. */}
          <div className="relative my-2 h-2 bg-white/15">
            <div
              className="absolute inset-y-0"
              style={{ background: liveColor, width: `${fill}%`, left: live != null && live < 0 ? `${50 - fill}%` : "50%" }}
            />
            <div className="absolute inset-y-[-2px] left-1/2 w-0.5 -translate-x-1/2 bg-white" />
          </div>
          <div className="text-[12px] text-white/70">{t("overlays.extras.vsBestLap")}</div>
        </div>
      )}
      <div className="grid grid-cols-3 leading-none">
        {cells.map((c, i) => {
          const equal = c.delta != null && Math.abs(c.delta) < 0.0005;
          const record = c.delta == null || c.delta > 0.0005 ? null : c.state === "last" && equal && classBest[i] ? "sb" : "pb";
          const running = c.state === "running";
          return (
            <div
              key={i}
              className={`border-t-[3px] px-1 py-2 text-center ${i > 0 ? "border-l border-l-white/10" : ""}`}
              style={{
                borderTopColor: running ? "#fff" : deltaColor(c.delta),
                background: running ? "rgba(255,255,255,0.14)" : undefined,
              }}
            >
              <div style={{ opacity: c.state === "last" && onTrack ? 0.65 : 1 }}>
                <div className="text-[12px] font-semibold text-white/75">S{i + 1}</div>
                <RecordFlash value={running ? 0 : c.time} kind={record} className="mt-1.5 block text-[19px] font-semibold tabular-nums">
                  {fmtSec(c.time)}
                </RecordFlash>
                {content.delta !== false && (
                  <div className="mt-1.5 h-4 text-[16px] font-bold tabular-nums" style={{ color: deltaColor(c.delta) }}>
                    {c.delta != null && fmtDelta(c.delta)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {(content.lap !== false || content.optimal !== false) && (
        <div className="space-y-1.5 px-3 py-2 text-[14px] leading-none tabular-nums">
          {content.lap !== false && (
            <div className="flex items-baseline">
              <span className="flex-1 text-[13px] text-white/75">{t("overlays.elements.lastLap")}</span>
              <RecordFlash
                value={lastLap}
                kind={lapDelta != null && Math.abs(lapDelta) < 0.0005 ? (me?.is_class_best_lap ? "sb" : "pb") : null}
                className="font-semibold"
              >
                {fmtLap(lastLap)}
              </RecordFlash>
              {content.delta !== false && (
                <span className="w-[68px] text-right font-bold" style={{ color: deltaColor(lapDelta) }}>
                  {lapDelta != null && fmtDelta(lapDelta)}
                </span>
              )}
            </div>
          )}
          {content.optimal !== false && (
            <div className="flex items-baseline">
              <span className="flex-1 text-[13px] text-white/75">{t("overlays.elements.optimal")}</span>
              <span className="font-semibold" style={{ color: SEMANTIC.sessionBest }}>
                {fmtLap(optimal)}
              </span>
              {content.delta !== false && <span className="w-[68px]" />}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
