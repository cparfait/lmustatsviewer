/**
 * Overlay Delta : barre delta (vs meilleur tour) + trace throttle/frein, et en
 * option des deltas sur d'autres références (meilleur de la séance, du relais,
 * dernier tour, meilleur tour enregistré sur ce circuit).
 */

import { useEffect, useRef } from "react";
import { Panel } from "@/components/overlay/ui";
import { fmtDelta } from "@/components/overlay/format";
import type { WidgetProps } from "./types";
import { SEMANTIC } from "@/components/overlay/look";
import { TraceCanvas } from "@/components/overlay/TraceCanvas";
import { deltaDist, DeltaRefRecorder, type DeltaRef } from "@/lib/overlayExtras";
import { useLiveDelta } from "./useLiveDelta";

/** Références en plus, dans l'ordre d'affichage (clé d'élément → référence). */
const EXTRA_REFS: { key: string; ref: DeltaRef | "allTime" }[] = [
  { key: "refSession", ref: "session" },
  { key: "refStint", ref: "stint" },
  { key: "refLast", ref: "last" },
  { key: "refAllTime", ref: "allTime" },
];

const TRACE_LEN = 140;

export function DeltaWidget({ data, content, accent, t }: WidgetProps) {
  const delta = data.player?.lap_delta ?? 0;

  // Tours du joueur enregistrés pour les références en plus (séance, relais, dernier).
  const extras = EXTRA_REFS.filter((r) => content[r.key] === true);
  const rec = useRef(new DeltaRefRecorder());
  const sessionKey = useRef("");
  const wantRec = extras.some((r) => r.ref !== "allTime");
  useEffect(() => {
    if (!wantRec || !data.connected || data.paused) return;
    const p = data.player;
    const tel = data.telemetry;
    if (!p || !tel) return;
    const key = `${data.session?.track ?? ""}|${data.session?.session ?? ""}`;
    if (key !== sessionKey.current) {
      sessionKey.current = key;
      rec.current.reset();
    }
    const me = data.standings.find((s) => s.is_player);
    rec.current.push({
      lap: p.total_laps,
      dist: deltaDist(tel),
      time: p.current_lap_time,
      inPits: me?.in_pits ?? false,
      lastLap: p.last_lap_time,
    });
  }, [data, wantRec]);
  // Meilleur tour enregistré (circuit + catégorie), seulement si l'option est cochée.
  const allTime = useLiveDelta(content.refAllTime === true ? data : null);
  const extraDelta = (ref: DeltaRef | "allTime"): number | null => {
    if (ref === "allTime") return allTime.delta;
    const p = data.player;
    const tel = data.telemetry;
    return p && tel ? rec.current.delta(ref, deltaDist(tel), p.current_lap_time) : null;
  };

  // « Barre sur la 1re référence cochée » : elle prend la grande barre, le delta
  // du jeu (meilleur tour) passe dans les lignes sous le nom « Jeu ».
  const main = content.refMain === true ? extras[0] ?? null : null;
  const lines: { key: string; ref: DeltaRef | "allTime" | "game" }[] = main
    ? [{ key: "game", ref: "game" }, ...extras.slice(1)]
    : extras;
  const lineDelta = (ref: DeltaRef | "allTime" | "game"): number | null =>
    ref === "game" ? (data.player ? delta : null) : extraDelta(ref);
  const mainDelta = main ? extraDelta(main.ref) : delta;
  const mainAhead = mainDelta != null && mainDelta < 0;

  const thr = useRef<number[]>([]);
  const brk = useRef<number[]>([]);
  useEffect(() => {
    const tel = data.telemetry;
    if (!tel) return;
    thr.current.push(tel.throttle);
    brk.current.push(tel.brake);
    if (thr.current.length > TRACE_LEN) {
      thr.current.shift();
      brk.current.shift();
    }
  }, [data.telemetry]);

  // Barre centrée : -2s..+2s.
  const clamped = Math.max(-2, Math.min(2, mainDelta ?? 0));
  const pct = (clamped / 2) * 50; // -50%..+50% depuis le centre


  return (
    <Panel accent={accent} style={{ width: 360 }}>
      <div className="px-3 pb-2.5 pt-2 leading-none tabular-nums">
        {content.bar !== false && (
          <>
            <div
              className="text-center text-[46px] font-bold"
              style={{ color: mainAhead ? SEMANTIC.gain : (mainDelta ?? 0) > 0 ? SEMANTIC.loss : "white" }}
            >
              {mainDelta == null ? "—" : fmtDelta(mainDelta)}
            </div>
            <div className="relative my-2 h-2 bg-white/15">
              <div
                className="absolute bottom-0 top-0"
                style={{
                  left: pct < 0 ? `${50 + pct}%` : "50%",
                  width: `${Math.abs(pct)}%`,
                  background: mainAhead ? SEMANTIC.gain : SEMANTIC.loss,
                }}
              />
              <div className="absolute inset-y-[-2px] left-1/2 w-0.5 -translate-x-1/2 bg-white" />
            </div>
            <div className="text-center text-[12px] text-white/75">
              {main ? t(`overlays.extras.ref_${main.ref}`) : t("overlays.extras.vsBestLap")}
            </div>
          </>
        )}
        {lines.length > 0 && (
          <div className="mt-2.5 grid gap-x-4 gap-y-2" style={{ gridTemplateColumns: `repeat(${Math.min(2, lines.length)}, minmax(0, 1fr))` }}>
            {lines.map(({ key, ref }) => {
              const d = lineDelta(ref);
              return (
                <div key={key} className="flex items-baseline justify-between gap-1 text-[15px]">
                  <span className="truncate text-[13px] leading-[16px] text-white/75">{t(`overlays.extras.ref_${ref}`)}</span>
                  <span
                    className="font-bold"
                    style={{ color: d == null ? "rgba(255,255,255,0.6)" : d < 0 ? SEMANTIC.gain : d > 0 ? SEMANTIC.loss : "white" }}
                  >
                    {d == null ? "—" : fmtDelta(d)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {content.trace !== false && (
          <div className="mt-2.5">
            <TraceCanvas
              throttle={thr.current}
              brake={brk.current}
              length={TRACE_LEN}
              height={36}
              throttleColor={SEMANTIC.throttle}
              brakeColor={SEMANTIC.brake}
            />
          </div>
        )}
      </div>
    </Panel>
  );
}
