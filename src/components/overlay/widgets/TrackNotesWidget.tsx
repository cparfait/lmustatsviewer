/**
 * Overlay « Notes de piste » : notes écrites par le pilote pour ce circuit, liées
 * à une distance du tour, affichées à l'approche (250 m avant, jusqu'à 30 m après).
 * Les notes se saisissent dans les réglages du widget (page Overlays).
 */

import { fmtUnit } from "@/lib/units";
import { useEffect, useState } from "react";
import { StickyNote } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { appSetting } from "@/lib/widgetLink";
import { TRACK_NOTES_KEY, parseTrackNotes, upcomingNote, type TrackNotesMap } from "@/lib/overlayExtras";
import type { WidgetProps } from "./types";

/** Relecture des notes (modifiées depuis l'app pendant que le widget tourne). */
const REFRESH_MS = 10_000;

export function TrackNotesWidget({ data, content, accent, t, sample }: WidgetProps) {
  const [notes, setNotes] = useState<TrackNotesMap>({});
  useEffect(() => {
    if (sample) return;
    let alive = true;
    const load = () =>
      void appSetting(TRACK_NOTES_KEY)
        .then((raw) => alive && setNotes(parseTrackNotes(raw)))
        .catch(() => {});
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [sample]);

  const track = data.session?.track ?? "";
  const dist = data.telemetry?.lap_dist ?? -1;
  const next = sample
    ? { note: { dist: 0, text: t("overlays.extras.notesSample") }, inM: 120 }
    : upcomingNote(notes[track], dist, data.session?.track_length ?? 0);

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      <PanelHeader accent={accent} icon={StickyNote} title={t("overlays.items.tracknotes.title")} />
      <div className="flex min-h-[44px] items-center gap-3 px-3 py-2">
        {next ? (
          <>
            <span className="flex-1 text-[15px] font-bold leading-tight" style={{ color: next.inM <= 0 ? "#fff" : accent }}>
              {next.note.text}
            </span>
            {content.distance !== false && (
              <span className="shrink-0 font-mono text-[12px] tabular-nums text-white/55">
                {next.inM > 0 ? fmtUnit("dist", next.inM) : "▶"}
              </span>
            )}
          </>
        ) : (
          <span className="text-[11px] text-white/35">
            {notes[track]?.length ? t("overlays.extras.notesNone") : t("overlays.extras.notesEmpty")}
          </span>
        )}
      </div>
    </Panel>
  );
}
