/**
 * Overlay Delta : barre delta (vs meilleur tour) + trace throttle/frein, et en
 * option des deltas sur d'autres références (meilleur de la séance, du relais,
 * dernier tour, meilleur tour enregistré sur ce circuit).
 */

import { useEffect, useRef } from "react";
import { Triangle } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { fmtDelta } from "@/components/overlay/format";
import type { WidgetProps } from "./types";
import { toneColor, useOverlayLook } from "@/components/overlay/look";
import { TraceCanvas } from "@/components/overlay/TraceCanvas";
import { DeltaRefRecorder, type DeltaRef } from "@/lib/overlayExtras";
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
  const look = useOverlayLook();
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
      dist: tel.lap_dist,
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
    return p && tel ? rec.current.delta(ref, tel.lap_dist, p.current_lap_time) : null;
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

  const W = 320;
  const H = 36;
  const toPath = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = (i / (TRACE_LEN - 1)) * W;
        const y = H - Math.max(0, Math.min(1, v)) * H;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <Panel accent={accent} style={{ width: 360 }}>
      <PanelHeader accent={accent} icon={Triangle} title={t("overlays.items.delta.title")} />
      <div className="p-3">
        {content.bar !== false && (
          <>
            <div className="mb-1 text-center font-mono text-2xl font-black tabular-nums"
              style={{ color: mainAhead ? toneColor(look, "gain", "#4ade80") : (mainDelta ?? 0) > 0 ? toneColor(look, "loss", "#f87171") : "white" }}
            >
              {mainDelta == null ? "—" : fmtDelta(mainDelta)}
              {main && (
                <span className="ml-2 align-middle text-[10px] font-semibold uppercase tracking-wider text-white/45">
                  {t(`overlays.extras.ref_${main.ref}`)}
                </span>
              )}
            </div>
            <div className="relative h-2.5 overflow-hidden rounded bg-white/10">
              <div className="absolute bottom-0 left-1/2 top-0 w-px bg-white/40" />
              <div
                className="absolute bottom-0 top-0"
                style={{
                  left: pct < 0 ? `${50 + pct}%` : "50%",
                  width: `${Math.abs(pct)}%`,
                  background: mainAhead ? toneColor(look, "gain", "#4ade80") : toneColor(look, "loss", "#f87171"),
                }}
              />
            </div>
          </>
        )}
        {lines.length > 0 && (
          <div className="mt-2 grid gap-x-3 gap-y-0.5" style={{ gridTemplateColumns: `repeat(${Math.min(2, lines.length)}, minmax(0, 1fr))` }}>
            {lines.map(({ key, ref }) => {
              const d = lineDelta(ref);
              return (
                <div key={key} className="flex items-baseline justify-between text-[11px]">
                  <span className="text-[10px] uppercase tracking-wider text-white/45">{t(`overlays.extras.ref_${ref}`)}</span>
                  <span
                    className="font-mono font-bold tabular-nums"
                    style={{ color: d == null ? "rgba(255,255,255,0.35)" : d < 0 ? toneColor(look, "gain", "#4ade80") : d > 0 ? toneColor(look, "loss", "#f87171") : "white" }}
                  >
                    {d == null ? "—" : fmtDelta(d)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {content.trace !== false && look.style === "instrument" && (
          <div className="mt-2">
            <TraceCanvas
              throttle={thr.current}
              brake={brk.current}
              length={TRACE_LEN}
              height={H}
              throttleColor={toneColor(look, "throttle", "#22c55e")}
              brakeColor={toneColor(look, "brake", "#ef4444")}
            />
          </div>
        )}
        {content.trace !== false && look.style !== "instrument" && (
          <svg width={W} height={H} className="mt-2 w-full">
            <rect x={0} y={0} width={W} height={H} fill="rgba(255,255,255,0.04)" rx={4} />
            <path d={toPath(thr.current)} fill="none" stroke={toneColor(look, "throttle", "#22c55e")} strokeWidth={1.5} />
            <path d={toPath(brk.current)} fill="none" stroke={toneColor(look, "brake", "#ef4444")} strokeWidth={1.5} />
          </svg>
        )}
      </div>
    </Panel>
  );
}
