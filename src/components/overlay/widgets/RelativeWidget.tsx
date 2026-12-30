/**
 * Overlay Relatif : voitures physiquement devant / derrière sur la piste
 * (`relativeView`, d'après `lap_dist`), retardataires et voitures qui vous prennent
 * un tour compris. Couleurs : tour d'avance (orange), tour de retard (bleu). L'écart passe
 * sur fond blanc sous une seconde dans la même classe, en course (`isCloseDuel`).
 */

import { Panel } from "@/components/overlay/ui";
import { fmtLap } from "@/components/overlay/format";
import { isMulticlass } from "@/lib/livePosition";
import { isCloseDuel, relativeView } from "@/lib/overlayCalc";
import { standingKey } from "@/lib/overlayPit";
import type { WidgetProps } from "./types";
import { CarLead, CarState, classVar, columnsWidth, rowColumns } from "./rowParts";

/** Voiture avec un tour d'avance / de retard sur le joueur. */
const LAP_AHEAD = "#fb923c";
const LAP_BEHIND = "#60a5fa";

export function RelativeWidget({ data, content, accent, t, rows: side = 3 }: WidgetProps) {
  // Multiclasse : numéro = position dans la classe (désactivable → générale).
  const classNumbers = content.classPosition !== false && isMulticlass(data.standings);
  const race = (data.session?.session ?? 0) >= 10;
  const rows = relativeView(data.standings, data.session?.track_length ?? 0, side, race);
  const me = data.standings.find((s) => s.is_player);
  const lapColors = content.lapColors !== false;
  const cols = rowColumns(data, rows.map((l) => l.s), content);

  return (
    <Panel accent={accent} style={{ width: 346 + columnsWidth(content) + (content.lastLap === true ? 63 : 0) }}>
      <div className="ov-lines ov-relative">
        {rows.length === 0 && <div className="px-2 py-3 text-center text-[12px] text-white/60">{t("overlays.noData")}</div>}
        {rows.map((line) => {
          const { s, gap, lapDiff } = line;
          const lapColor = lapColors && lapDiff !== 0 ? (lapDiff > 0 ? LAP_AHEAD : LAP_BEHIND) : undefined;
          return (
            <div key={standingKey(s)} className={`ov-row ${s.is_player ? "ov-row-me" : ""}`} style={classVar(s.vehicle_class, content)}>
              <CarLead s={s} pos={classNumbers && s.class_position > 0 ? s.class_position : s.position} cols={cols} />
              <span className="ov-name" style={{ color: lapColor }}>
                {s.driver || s.vehicle_name}
              </span>
              {lapColor && (
                <span className="ov-note" style={{ color: lapColor }}>
                  {lapDiff > 0 ? "+" : "−"}
                  {t("overlays.elements.lapsCount", { count: Math.abs(lapDiff) })}
                </span>
              )}
              {content.pitFlag !== false && s.in_pits && <span className="ov-chip">{t("overlays.elements.pitLap")}</span>}
              <CarState data={data} s={s} cols={cols} />
              {content.lastLap === true && <span className="ov-time">{fmtLap(s.last_lap_time)}</span>}
              {content.gaps !== false && (
                // − = voiture devant sur la piste, + = derrière.
                <span className={`ov-gap ${me && isCloseDuel(line, me, race) ? "ov-gap-close" : ""}`}>
                  {s.is_player ? "—" : `${gap > 0 ? "+" : "−"}${Math.abs(gap).toFixed(1)}`}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
