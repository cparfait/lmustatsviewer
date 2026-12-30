/**
 * Overlay Corner Delta : écart de temps LIVE par rapport à ton meilleur tour de
 * la session, aligné par distance — grand chiffre + barre, et détail par virage
 * qui se remplit au passage de chaque apex. Moteur : `useLiveDelta`.
 */

import { Panel } from "@/components/overlay/ui";
import { fmtDelta } from "@/components/overlay/format";
import { formatTime } from "@/lib/utils";
import type { Tr } from "@/i18n";
import { useLiveDelta } from "./useLiveDelta";
import { useAlienTarget, type TierKey } from "./useAlienTarget";
import type { WidgetProps } from "./types";
import { SEMANTIC } from "@/components/overlay/look";

/** Libellé localisé d'un tier (paliers non sélectionnables → repli sur le brut). */
function tierLabel(t: Tr, tier: TierKey): string {
  const key: Partial<Record<TierKey, string>> = {
    alien: "config.targetAlien",
    competitive: "config.targetCompetitive",
    good: "config.targetGood",
    midpack: "config.targetMidpack",
  };
  return key[tier] ? t(key[tier]) : tier;
}

function deltaColor(d: number | null): string {
  if (d == null || d === 0) return "white";
  return d < 0 ? SEMANTIC.gain : SEMANTIC.loss;
}

export function CornerDeltaWidget({ data, content, accent, t }: WidgetProps) {
  const live = useLiveDelta(data);
  const target = useAlienTarget(data);
  const delta = live.delta;
  const ahead = delta != null && delta < 0;

  // Barre centrée : -2s..+2s.
  const clamped = Math.max(-2, Math.min(2, delta ?? 0));
  const pct = (clamped / 2) * 50; // -50%..+50% depuis le centre

  return (
    <Panel accent={accent} style={{ width: 360 }}>
      <div className="leading-none tabular-nums">
        {content.bar !== false && (
          <div className="px-3 pb-2.5 pt-2 text-center">
            <div className="text-[46px] font-bold" style={{ color: deltaColor(delta) }}>
              {delta == null ? "—" : fmtDelta(delta)}
            </div>
            <div className="relative mt-2 h-2 bg-white/15">
              {delta != null && (
                <div
                  className="absolute bottom-0 top-0"
                  style={{
                    left: pct < 0 ? `${50 + pct}%` : "50%",
                    width: `${Math.abs(pct)}%`,
                    background: ahead ? SEMANTIC.gain : SEMANTIC.loss,
                  }}
                />
              )}
              <div className="absolute inset-y-[-2px] left-1/2 w-0.5 -translate-x-1/2 bg-white" />
            </div>
            <div className="mt-2 text-[13px] leading-tight text-white/75">
              {t(live.refReady ? "overlays.extras.vsTrackBest" : "overlays.cdNoRef")}
            </div>
          </div>
        )}

        {content.target !== false && target && (
          <div className="flex items-baseline justify-between gap-2 border-t border-white/10 px-3 py-2 text-[16px] font-bold">
            <span className="truncate text-[13px] font-normal leading-[16px] text-white/75">{tierLabel(t, target.tier)}</span>
            <span className="ml-auto">{formatTime(target.targetMs / 1000)}</span>
            {target.gapToTargetS != null && (
              <span style={{ color: target.gapToTargetS <= 0 ? SEMANTIC.gain : SEMANTIC.loss }}>{fmtDelta(target.gapToTargetS)}</span>
            )}
          </div>
        )}

        {content.corners !== false && live.refReady && live.corners.length > 0 && (
          <div className="grid grid-cols-4 gap-y-2.5 border-t border-white/10 px-1 py-2 text-center">
            {live.corners.slice(-8).map((c) => (
              <div key={c.n}>
                <div className="text-[12px] text-white/75">T{c.n}</div>
                <div className="mt-1 text-[16px] font-bold" style={{ color: deltaColor(c.delta) }}>
                  {fmtDelta(c.delta)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
