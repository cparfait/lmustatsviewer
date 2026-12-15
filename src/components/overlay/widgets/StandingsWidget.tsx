/**
 * Overlay Standings : classement, écarts, couleurs de classe.
 *
 * Le joueur est toujours visible : au-delà des N premières lignes, la liste montre
 * les premiers puis une fenêtre autour de lui (`standingsView`). Option « Ma classe »
 * pour ne garder que sa catégorie en multiclasse.
 */

import { classLabel } from "@/lib/staticData";
import { Fragment } from "react";
import { List } from "lucide-react";
import { Panel, PanelHeader, RecordFlash } from "@/components/overlay/ui";
import { toneColor, useOverlayLook } from "@/components/overlay/look";
import { fmtLap, liveClassColor } from "@/components/overlay/format";
import { isMulticlass } from "@/lib/livePosition";
import { fmtGap, standingsView } from "@/lib/overlayCalc";
import { pitExitView, pitMoment, standingKey } from "@/lib/overlayPit";
import { usePitLossSetting } from "@/components/overlay/usePitLossSetting";
import type { WidgetProps } from "./types";
import { CompoundTag } from "./CompoundTag";
import { classCounts } from "@/lib/overlayExtras";

export function StandingsWidget({ data, content, accent, t, rows: maxRows = 12, sample }: WidgetProps) {
  const look = useOverlayLook();
  const instrument = look.style === "instrument";
  const multi = isMulticlass(data.standings);
  const classOnly = content.classOnly === true && multi;
  const view = standingsView(data.standings, {
    max: maxRows,
    classOnly,
    // Multiclasse : numéro = position dans la classe (désactivable → générale).
    classNumbers: content.classPosition !== false && multi,
  });
  const me = data.standings.find((s) => s.is_player);
  const title = classOnly && me
    ? `${t("overlays.items.standings.title")} · ${classLabel(me.vehicle_class)}`
    : t("overlays.items.standings.title");
  const showInterval = content.interval === true;
  // Repère « sortie des stands » : après la dernière voiture qui passerait devant
  // pendant un arrêt maintenant (sinon juste après nous).
  const { loss } = usePitLossSetting(data, sample);
  const exit = content.pitExit === true && pitMoment(data) ? pitExitView(data, loss, content.classPosition !== false) : null;
  let exitAfter = -1;
  if (exit) {
    view.lines.forEach(({ s }, i) => {
      if (s.is_player || exit.passing.has(standingKey(s))) exitAfter = i;
    });
  }

  return (
    <Panel accent={accent} style={{ width: 460 }}>
      <PanelHeader accent={accent} icon={List} title={title} />
      {content.classCounts === true && multi && (
        // « GT3 12/18 » : voitures en piste / engagées, par classe.
        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 px-3 pt-1.5 text-[10px]">
          {classCounts(data.standings).map((c) => (
            <span key={c.cls} className={`whitespace-nowrap font-mono ${c.mine ? "font-bold text-white" : "text-white/55"}`}>
              <span
                className="mr-1 inline-block h-2 w-1 rounded-sm align-middle"
                style={{ background: content.classColors !== false ? (liveClassColor(c.cls) ?? "transparent") : "transparent" }}
              />
              {classLabel(c.cls)} {c.active}/{c.total}
            </span>
          ))}
        </div>
      )}
      <div className="px-2 py-1.5">
        {view.lines.length === 0 ? (
          <div className="px-2 py-3 text-center text-[11px] text-white/40">
            {t("overlays.noData")}
          </div>
        ) : (
          <table className="w-full text-[11px]">
            <tbody>
              {view.lines.map(({ s, pos, leaderGap, interval }, i) => {
                const color = content.classColors !== false ? liveClassColor(s.vehicle_class) : null;
                return (
                  <Fragment key={s.id ?? s.position}>
                    <tr
                      className={`ov-row border-b border-white/5 last:border-0 ${s.is_player ? "ov-row-me" : ""}`}
                      style={
                        // Style Instrument : fond dessiné par look.css (teinte de classe en biais).
                        instrument
                          ? { ["--ov-row-class" as string]: color ?? "transparent" }
                          : { background: s.is_player ? `${accent}22` : "transparent" }
                      }
                    >
                      <td className="w-6 py-0.5 text-center font-mono font-bold text-white/70">{pos}</td>
                      <td className="w-1 py-0.5">
                        <span
                          className="ov-class-chip inline-block h-3 w-1 rounded-sm"
                          style={{ background: color ?? "transparent" }}
                        />
                      </td>
                      <td className="max-w-[150px] truncate py-0.5 pl-1.5 font-medium">
                        {s.driver || s.vehicle_name}
                      </td>
                      <td className="w-14 py-0.5 text-right text-[9px] font-bold whitespace-nowrap">
                        {content.pits !== false && s.in_pits && <span className="text-amber-400">PIT</span>}
                        {content.pits !== false && !s.in_pits && s.num_pitstops > 0 && (
                          <span className="font-mono font-normal text-white/35">{s.num_pitstops}×</span>
                        )}
                        {content.penalties !== false && s.num_penalties > 0 && (
                          <span className="ml-1 rounded bg-red-500/80 px-1 text-white">{s.num_penalties}</span>
                        )}
                      </td>
                      {content.compound === true && (
                        <td className="w-7 py-0.5 text-center font-mono text-[9px] font-bold">
                          <CompoundTag s={s} />
                        </td>
                      )}
                      {content.lastLap === true && (
                        <td className="py-0.5 pl-2 text-right font-mono text-white/55 tabular-nums">
                          {fmtLap(s.last_lap_time)}
                        </td>
                      )}
                      {content.bestLap !== false && (
                        <td className="py-0.5 pl-2 text-right font-mono text-white/70 tabular-nums">
                          {/* Meilleur tour de la classe : violet (style Instrument) + animation. */}
                          <RecordFlash
                            value={s.best_lap_time}
                            kind={s.is_class_best_lap ? "sb" : null}
                            style={instrument && s.is_class_best_lap ? { color: toneColor(look, "sessionBest", "") } : undefined}
                          >
                            {fmtLap(s.best_lap_time)}
                          </RecordFlash>
                        </td>
                      )}
                      {content.gaps !== false && (
                        <td className="w-14 py-0.5 pr-1 text-right font-mono text-white/55 tabular-nums">
                          {fmtGap(showInterval ? interval : leaderGap)}
                        </td>
                      )}
                    </tr>
                    {i === exitAfter && (
                      <tr aria-hidden>
                        <td colSpan={8} className="py-0">
                          <div className="flex items-center gap-1.5 text-[9px] font-bold leading-3 text-amber-400">
                            <span className="h-px flex-1 border-t border-dashed border-amber-400/70" />
                            {t("overlays.pitExit.here")}
                            <span className="h-px flex-1 border-t border-dashed border-amber-400/70" />
                          </div>
                        </td>
                      </tr>
                    )}
                    {i === view.splitAfter && (
                      <tr aria-hidden>
                        <td colSpan={8} className="py-0 text-center text-[9px] leading-3 text-white/30">⋯</td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </Panel>
  );
}
