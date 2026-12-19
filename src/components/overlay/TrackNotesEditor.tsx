/**
 * Saisie des notes de piste (widget « Notes de piste ») dans les réglages du
 * widget : une liste par circuit, chaque note liée à une distance du tour. Le
 * bouton « À ma position » lit la dernière trame live déjà reçue (pas d'appel au
 * jeu en plus).
 */

import { fmtUnit, fromUnit, unitName, unitNum } from "@/lib/units";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MapPin, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { config, live } from "@/lib/api";
import { TRACK_NOTES_KEY, addTrackNote, parseTrackNotes, type TrackNote, type TrackNotesMap } from "@/lib/overlayExtras";

const inputCls = "rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground";

export function TrackNotesEditor() {
  const { t } = useTranslation();
  const [notes, setNotes] = useState<TrackNotesMap>({});
  const [track, setTrack] = useState("");
  const [liveTrack, setLiveTrack] = useState("");
  const [dist, setDist] = useState("");
  const [text, setText] = useState("");

  useEffect(() => {
    let alive = true;
    void config
      .get(TRACK_NOTES_KEY)
      .then((raw) => {
        if (!alive) return;
        const m = parseTrackNotes(raw);
        setNotes(m);
        setTrack((cur) => cur || Object.keys(m)[0] || "");
      })
      .catch(() => {});
    void live
      .getData()
      .then((d) => {
        const tr = d.session?.track ?? "";
        if (!alive || !tr) return;
        setLiveTrack(tr);
        setTrack(tr);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const save = (next: TrackNotesMap) => {
    setNotes(next);
    void config.set(TRACK_NOTES_KEY, JSON.stringify(next)).catch(() => {});
  };
  const setList = (list: TrackNote[]) => {
    const next = { ...notes };
    if (list.length) next[track] = list;
    else delete next[track];
    save(next);
  };

  const here = () => {
    void live
      .getData()
      .then((d) => {
        const tr = d.session?.track ?? "";
        if (tr) {
          setLiveTrack(tr);
          setTrack(tr);
        }
        const ld = d.telemetry?.lap_dist ?? 0;
        if (ld > 0) setDist(unitNum("dist", ld));
      })
      .catch(() => {});
  };

  const add = () => {
    // Saisie dans l'unité montrée, notes enregistrées en mètres.
    // Au décimètre : « 100 ft » arrondi au mètre reviendrait en « 98 ft » (U-8).
    const d = dist.trim() ? Math.round(fromUnit("dist", Number(dist)) * 10) / 10 : 0;
    if (!track || !text.trim() || !Number.isFinite(d) || d < 0) return;
    setList(addTrackNote(notes[track] ?? [], { dist: d, text }));
    setText("");
  };

  const tracks = [...new Set([liveTrack, ...Object.keys(notes)].filter(Boolean))].sort();
  const list = notes[track] ?? [];

  return (
    <div className="mt-1 space-y-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
      <div className="text-xs font-medium">{t("overlays.extras.notesTitle")}</div>
      <p className="text-[11px] leading-snug text-muted-foreground">{t("overlays.extras.notesHint")}</p>
      {tracks.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">{t("overlays.extras.notesNoTrack")}</p>
      ) : (
        <select
          value={track}
          onChange={(e) => setTrack(e.target.value)}
          className={`${inputCls} w-full`}
          aria-label={t("overlays.extras.notesTrack")}
        >
          {tracks.map((tr) => (
            <option key={tr} value={tr}>
              {tr}
            </option>
          ))}
        </select>
      )}
      {list.map((n, i) => (
        <div key={`${n.dist}-${i}`} className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-right font-mono text-xs text-muted-foreground">{fmtUnit("dist", n.dist)}</span>
          <span className="min-w-0 flex-1 truncate text-sm">{n.text}</span>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setList(list.filter((_, j) => j !== i))}
            aria-label={t("overlays.extras.notesDelete")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      {track && (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            value={dist}
            onChange={(e) => setDist(e.target.value)}
            placeholder={unitName("dist")}
            className={`${inputCls} w-20 font-mono`}
            aria-label={t("overlays.extras.notesDist")}
          />
          <input
            type="text"
            value={text}
            maxLength={120}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder={t("overlays.extras.notesPlaceholder")}
            className={`${inputCls} min-w-0 flex-1`}
            aria-label={t("overlays.extras.notesText")}
          />
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={here} title={t("overlays.extras.notesHere")} aria-label={t("overlays.extras.notesHere")}>
            <MapPin className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={add} aria-label={t("overlays.extras.notesAdd")}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
