/**
 * Overlay Dégâts : carrosserie et gomme restante en tête, puis crevaisons, moteur et chocs.
 * Tout reste neutre tant que la voiture va bien : une couleur signale un problème.
 */

import { unitNum } from "@/lib/units";
import { Panel } from "@/components/overlay/ui";
import { wheelLabels } from "@/components/overlay/format";
import type { WidgetProps } from "./types";
import { PANEL_BG, SEMANTIC } from "@/components/overlay/look";

/** Traduit une magnitude d'impact en niveau (null = aucun). */
function severity(
  mag: number,
  t1: number,
  t2: number,
): { key: string; color: string } | null {
  if (mag <= 0) return null;
  if (mag < t1) return { key: "impactLight", color: "#fff" };
  if (mag < t2) return { key: "impactMedium", color: SEMANTIC.reference };
  return { key: "impactHeavy", color: SEMANTIC.loss };
}

/** Libellé, valeur en grand (un peu moins si c'est un mot, `text`) et barre éventuelle. */
function Cell({ label, value, color, pct, text }: { label: string; value: string; color?: string; pct?: number; text?: boolean }) {
  return (
    <div className="min-w-0 flex-1 px-3 py-2">
      <div className="truncate text-[12px] font-semibold leading-[14px] text-white/75">{label}</div>
      <div className={`mt-1 truncate font-bold leading-[22px] ${text ? "text-[16px]" : "text-[20px]"}`} style={{ color }}>
        {value}
      </div>
      {pct != null && (
        <div className="mt-1 h-1 bg-white/15">
          <div className="h-full" style={{ width: `${Math.min(1, Math.max(0, pct)) * 100}%`, background: color ?? "rgba(255,255,255,0.85)" }} />
        </div>
      )}
    </div>
  );
}

export function DamageWidget({ data, content, accent, t }: WidgetProps) {
  const tel = data.telemetry;
  const wheelL = wheelLabels(t);
  const dmg = (tel?.damage_total ?? 0) / 100; // 0 = intact, 1 = partout (le jeu donne 0-100)
  const wheels = tel?.wheels;
  const avgWear = wheels
    ? wheels.reduce((s, w) => s + w.wear, 0) / wheels.length
    : 0;
  const overheating = tel?.overheating ?? false;

  // Les nombres bruts rF2 (impacts) ne sont pas parlants → on les traduit en niveau
  // Aucun / Léger / Moyen / Fort (seuils ajustables ; plus élevés pour le cumul).
  const impactMag = tel?.last_impact_magnitude ?? 0;
  const accumImpact = data.extended?.damage_accum_impact ?? 0;
  const impactSev = severity(impactMag, 2000, 20000);
  const totalSev = severity(accumImpact, 10000, 100000);

  // Mêmes seuils que le widget Pneus et la page Live.
  const wearColor = !wheels ? undefined : avgWear < 30 ? SEMANTIC.loss : avgWear < 60 ? SEMANTIC.reference : undefined;
  const hits = [
    { label: t("overlays.elements.impact"), sev: impactSev, raw: impactMag, known: !!tel },
    // Cumul des chocs de la course.
    { label: t("overlays.elements.totalImpact"), sev: totalSev, raw: accumImpact, known: !!data.extended },
  ];

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      <div className="divide-y divide-white/10 leading-none tabular-nums">
        {(content.bodywork !== false || content.tyreWear !== false) && (
          <div className="flex divide-x divide-white/10">
            {content.bodywork !== false && (
              <Cell
                label={t("overlays.elements.bodywork")}
                value={tel ? `${Math.round(dmg * 100)}%` : "—"}
                color={dmg > 0.3 ? SEMANTIC.loss : dmg > 0 ? SEMANTIC.reference : undefined}
                pct={dmg}
              />
            )}
            {content.tyreWear !== false && (
              <Cell
                label={t("overlays.elements.tyreWear")}
                value={wheels ? `${Math.round(avgWear)}%` : "—"}
                color={wearColor}
                pct={avgWear / 100}
              />
            )}
          </div>
        )}

        {/* Crevaisons / roues détachées : case rouge par roue concernée. */}
        {content.punctures !== false && wheels && (
          <div className="px-3 py-2">
            <div className="text-[12px] font-semibold text-white/75">{t("overlays.elements.punctures")}</div>
            <div className="mt-1.5 grid grid-cols-4 gap-1">
              {wheels.map((w, i) => {
                const bad = w.flat || w.detached;
                return (
                  <span
                    key={i}
                    className="py-1.5 text-center text-[14px] font-bold"
                    style={{
                      background: bad ? SEMANTIC.loss : "rgba(255,255,255,0.08)",
                      color: bad ? PANEL_BG : "rgba(255,255,255,0.75)",
                    }}
                  >
                    {w.detached ? "✕ " : ""}
                    {wheelL[i]}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Moteur : surchauffe (signal le plus proche d'un souci moteur) + températures. */}
        {content.engine !== false && (
          <div className="flex divide-x divide-white/10">
            <div className="min-w-0 flex-[3]">
              <Cell
                text
                label={t("overlays.elements.engine")}
                value={!tel ? "—" : overheating ? t("overlays.damage.overheating") : t("overlays.damage.ok")}
                color={overheating ? SEMANTIC.loss : undefined}
              />
            </div>
            <Cell
              label={t("overlays.damage.water")}
              value={tel ? `${unitNum("temp", tel.water_temp)}°` : "—"}
              color={tel && tel.water_temp > 110 ? SEMANTIC.loss : undefined}
            />
            <Cell
              label={t("overlays.damage.oil")}
              value={tel ? `${unitNum("temp", tel.oil_temp)}°` : "—"}
              color={tel && tel.oil_temp > 130 ? SEMANTIC.loss : undefined}
            />
          </div>
        )}

        {content.impact !== false && (
          <div className="space-y-2 px-3 py-2">
            {hits.map((h) => (
              <div key={h.label} className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] text-white/75">{h.label}</span>
                <span className="text-[16px] font-bold" style={{ color: h.sev?.color ?? "rgba(255,255,255,0.75)" }}>
                  {h.raw > 0 && <span className="mr-2 text-[12px] font-normal text-white/70">{Math.round(h.raw)}</span>}
                  {h.known ? t(`overlays.damage.${h.sev?.key ?? "impactNone"}`) : "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
