/**
 * Overlay Classement : une voiture par ligne, groupées par classe (`classStandingsView`) :
 * la classe du joueur montre plus de lignes que les autres et les écarts partent du leader
 * de chaque classe. Bandeaux décochés : une seule liste (`standingsView`). Le joueur est
 * toujours visible. Chaque information se coche ou se décoche dans les réglages du widget.
 */

import { Fragment } from "react";
import { classLabel } from "@/lib/staticData";
import { Panel, RecordFlash } from "@/components/overlay/ui";
import { SEMANTIC } from "@/components/overlay/look";
import { fmtLap, remaining } from "@/components/overlay/format";
import { isMulticlass } from "@/lib/livePosition";
import { classStandingsView, fmtGap, standingsView, type ClassGroup, type StandingLine } from "@/lib/overlayCalc";
import { pitExitView, pitMoment, standingKey } from "@/lib/overlayPit";
import { usePitLossSetting } from "@/components/overlay/usePitLossSetting";
import type { WidgetProps } from "./types";
import { CarLead, CarState, classVar, columnsWidth, rowColumns } from "./rowParts";
import { classCounts } from "@/lib/overlayExtras";

export function StandingsWidget({ data, content, accent, t, rows: maxRows = 12, sample }: WidgetProps) {
  const multi = isMulticlass(data.standings);
  const classOnly = content.classOnly === true && multi;
  const bands = content.classBands !== false && multi;
  const opts = {
    max: maxRows,
    classOnly,
    // Multiclasse : numéro = position dans la classe (désactivable → générale).
    classNumbers: content.classPosition !== false && multi,
    trackLen: data.session?.track_length ?? 0,
  };
  const groups: ClassGroup[] = bands
    ? classStandingsView(data.standings, opts)
    : [{ cls: "", total: data.standings.length, mine: true, ...standingsView(data.standings, opts) }];
  const lines = groups.flatMap((g) => g.lines);
  const cols = rowColumns(data, lines.map((l) => l.s), content);
  const counts = content.classCounts === true && multi ? classCounts(data.standings) : [];

  // Repère « sortie des stands » : après la dernière voiture qui passerait devant
  // pendant un arrêt maintenant (sinon juste après nous). Avec les bandeaux, dans notre classe.
  const { loss } = usePitLossSetting(data, sample);
  const exit = content.pitExit === true && pitMoment(data) ? pitExitView(data, loss, content.classPosition !== false) : null;
  let exitAfter: StandingLine | null = null;
  if (exit) {
    for (const l of groups.find((g) => g.mine)?.lines ?? []) {
      if (l.s.is_player || exit.passing.has(standingKey(l.s))) exitAfter = l;
    }
  }

  const left = content.timeHeader !== false ? remaining(data, t) : null;
  const width =
    346 + columnsWidth(content) + (content.bestLap !== false ? 63 : 0) + (content.lastLap === true ? 63 : 0);

  return (
    <Panel accent={accent} style={{ width }}>
      <div className="ov-lines">
        {left && (
          <div className="ov-lines-top">
            <b>{left}</b>
            {t("overlays.extras.left")}
            <span>{data.player && t("overlays.extras.lapN", { n: data.player.total_laps + 1 })}</span>
          </div>
        )}
        {!bands && counts.length > 0 && (
          // « GT3 12/18 » : voitures en piste / engagées, par classe.
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-2.5 py-1.5 text-[12px]">
            {counts.map((c) => (
              <span key={c.cls} className={`flex items-center ${c.mine ? "font-bold" : "text-white/70"}`} style={classVar(c.cls, content)}>
                <span className="mr-1.5 h-2.5 w-1 rounded-sm" style={{ background: "var(--ov-c)" }} />
                {classLabel(c.cls)} {c.active}/{c.total}
              </span>
            ))}
          </div>
        )}
        {lines.length === 0 && <div className="px-2 py-3 text-center text-[12px] text-white/60">{t("overlays.noData")}</div>}
        {groups.map((g) => {
          const count = counts.find((c) => c.cls === (g.cls || "?"));
          return (
            <Fragment key={g.cls}>
              {bands && (
                <div className="ov-band" style={classVar(g.cls, content)}>
                  <b>{classLabel(g.cls)}</b>
                  <span>{count ? `${count.active}/${count.total}` : t("overlays.extras.cars", { count: g.total })}</span>
                </div>
              )}
              {g.lines.map((line, i) => {
                const { s, pos, leaderGap, interval } = line;
                return (
                  <Fragment key={standingKey(s)}>
                    <div className={`ov-row ${s.is_player ? "ov-row-me" : ""}`} style={classVar(s.vehicle_class, content)}>
                      <CarLead s={s} pos={pos} cols={cols} />
                      <span className="ov-name">{s.driver || s.vehicle_name}</span>
                      {content.penalties !== false && s.num_penalties > 0 && (
                        <span className="ov-chip ov-chip-penalty">{s.num_penalties}</span>
                      )}
                      {content.pits !== false && s.in_pits && <span className="ov-chip">{t("overlays.elements.pitLap")}</span>}
                      {content.pits !== false && !s.in_pits && s.num_pitstops > 0 && (
                        <span className="ov-note font-normal text-white/60">{s.num_pitstops}×</span>
                      )}
                      <CarState data={data} s={s} cols={cols} />
                      {content.lastLap === true && <span className="ov-time">{fmtLap(s.last_lap_time)}</span>}
                      {content.bestLap !== false && (
                        // Meilleur tour de la classe : violet, avec l'animation de record si elle est activée.
                        <RecordFlash
                          value={s.best_lap_time}
                          kind={s.is_class_best_lap ? "sb" : null}
                          className="ov-time"
                          style={s.is_class_best_lap ? { color: SEMANTIC.sessionBest } : undefined}
                        >
                          {fmtLap(s.best_lap_time)}
                        </RecordFlash>
                      )}
                      {content.gaps !== false && (
                        <span className="ov-gap">{fmtGap(content.interval === true ? interval : leaderGap)}</span>
                      )}
                    </div>
                    {line === exitAfter && (
                      <div aria-hidden className="ov-mark">
                        {t("overlays.pitExit.here")}
                      </div>
                    )}
                    {i === g.splitAfter && (
                      <div aria-hidden className="ov-split">
                        ⋯
                      </div>
                    )}
                  </Fragment>
                );
              })}
            </Fragment>
          );
        })}
      </div>
    </Panel>
  );
}
