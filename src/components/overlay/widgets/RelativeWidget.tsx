/**
 * Overlay Relative : voitures physiquement devant / derrière sur la piste
 * (`relativeView`, d'après `lap_dist`), retardataires et voitures qui vous prennent
 * un tour compris. Couleurs : tour d'avance (rouge orangé), tour de retard (bleu).
 */

import { ArrowUpDown } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { fmtLap, liveClassColor } from "@/components/overlay/format";
import { isMulticlass } from "@/lib/livePosition";
import { relativeView } from "@/lib/overlayCalc";
import type { WidgetProps } from "./types";
import { toneColor, useOverlayLook } from "@/components/overlay/look";
import { CompoundTag } from "./CompoundTag";

/** Voiture avec un tour d'avance / de retard sur le joueur. */
const LAP_AHEAD = "#fb923c";
const LAP_BEHIND = "#60a5fa";

export function RelativeWidget({ data, content, accent, t, rows: side = 3 }: WidgetProps) {
  const look = useOverlayLook();
  const instrument = look.style === "instrument";
  // Multiclasse : numéro = position dans la classe (désactivable → générale).
  const classNumbers = content.classPosition !== false && isMulticlass(data.standings);
  const rows = relativeView(data.standings, data.session?.track_length ?? 0, side, (data.session?.session ?? 0) >= 10);
  const lapColors = content.lapColors !== false;

  return (
    <Panel accent={accent} style={{ width: 440 }}>
      <PanelHeader accent={accent} icon={ArrowUpDown} title={t("overlays.items.relative.title")} />
      <div className="px-2 py-1.5">
        {rows.length === 0 ? (
          <div className="px-2 py-3 text-center text-[11px] text-white/40">
            {t("overlays.noData")}
          </div>
        ) : (
          <table className="w-full text-[11px]">
            <tbody>
              {rows.map(({ s, gap, lapDiff }) => {
                const color = content.classColors !== false ? liveClassColor(s.vehicle_class) : null;
                const nameColor =
                  lapColors && lapDiff > 0 ? LAP_AHEAD : lapColors && lapDiff < 0 ? LAP_BEHIND : undefined;
                return (
                  <tr
                    key={s.id ?? s.position}
                    className={`ov-row border-b border-white/5 last:border-0 ${s.is_player ? "ov-row-me" : ""}`}
                    style={
                      // Style Instrument : fond dessiné par look.css (teinte de classe en biais).
                      instrument
                        ? { ["--ov-row-class" as string]: color ?? "transparent" }
                        : { background: s.is_player ? `${accent}22` : "transparent" }
                    }
                  >
                    <td className="w-6 py-0.5 text-center font-mono font-bold text-white/70">
                      {classNumbers ? s.class_position : s.position}
                    </td>
                    <td className="w-1 py-0.5">
                      <span
                        className="ov-class-chip inline-block h-3 w-1 rounded-sm"
                        style={{ background: color ?? "transparent" }}
                      />
                    </td>
                    <td className="max-w-[170px] truncate py-0.5 pl-1.5 font-medium" style={{ color: nameColor }}>
                      {s.driver || s.vehicle_name}
                    </td>
                    <td className="w-8 py-0.5 text-right text-[9px] font-bold">
                      {lapColors && lapDiff !== 0 && (
                        <span style={{ color: nameColor }}>{lapDiff > 0 ? `+${lapDiff}L` : `${lapDiff}L`}</span>
                      )}
                    </td>
                    <td className="w-7 py-0.5 text-center text-[9px] font-bold text-amber-400">
                      {content.pitFlag !== false && s.in_pits ? "PIT" : ""}
                    </td>
                    {content.compound === true && (
                      <td className="w-7 py-0.5 text-center font-mono text-[9px] font-bold">
                        <CompoundTag s={s} />
                      </td>
                    )}
                    {content.lastLap === true && (
                      <td className="py-0.5 pl-1 text-right font-mono text-white/55 tabular-nums">
                        {fmtLap(s.last_lap_time)}
                      </td>
                    )}
                    {content.gaps !== false && (
                      // gap < 0 = voiture DEVANT sur la piste (cible) → vert ; gap > 0 = DERRIÈRE → rouge.
                      <td
                        className="w-16 py-0.5 pr-1 text-right font-mono tabular-nums"
                        style={{ color: s.is_player ? accent : gap < 0 ? toneColor(look, "gain", "#4ade80") : toneColor(look, "loss", "#f87171") }}
                      >
                        {s.is_player ? "—" : `${gap > 0 ? "+" : ""}${gap.toFixed(1)}`}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  );
}
