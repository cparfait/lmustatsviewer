/**
 * Overlay « Direction de course » : drapeau en cours (vert, jaune, bleu) en bande pleine, jaunes par
 * secteur, et points de limites de piste accumulés avant pénalité (ex-widget
 * « Limites de piste », mémoire native LMU).
 */

import { unitName, unitNum } from "@/lib/units";
import { useEffect, useRef, useState } from "react";
import { Panel } from "@/components/overlay/ui";
import { fmtLimitPoints, trackLimitPoints } from "@/lib/engineer/penalties";
import type { WidgetProps } from "./types";
import { PANEL_BG, SEMANTIC } from "@/components/overlay/look";
import { isSectorYellow } from "@/lib/sectorFlags";
import { pitSpeedView, startLightsView } from "@/lib/overlayExtras";
import { BOX_RANGE_M } from "@/lib/engineer/pitBox";
import { classLabel } from "@/lib/staticData";
import { useLearnedPitBox, useTrackAlerts } from "@/components/overlay/useTrackAlerts";
import type { SlowCar } from "@/lib/engineer/hazards";
import type { RejoinView } from "@/lib/engineer/rejoin";

/** Durée d'affichage des feux verts après le départ (ms). */
const GREEN_SHOW_MS = 3000;

/** Ligne « libellé — valeur » commune aux informations du widget. */
const LINE = "flex items-center justify-between gap-2 px-3 py-2 leading-none";
const BLUE = "#3b82f6";

/** Feux de départ (rouges allumés un par un, puis tous verts quelques secondes). */
function StartLights({ data }: Pick<WidgetProps, "data">) {
  const phase = data.flags?.game_phase ?? 0;
  const prev = useRef(phase);
  const [greenUntil, setGreenUntil] = useState(0);
  useEffect(() => {
    if (prev.current === 4 && phase === 5) {
      setGreenUntil(Date.now() + GREEN_SHOW_MS);
      const id = setTimeout(() => setGreenUntil(0), GREEN_SHOW_MS);
      prev.current = phase;
      return () => clearTimeout(id);
    }
    prev.current = phase;
  }, [phase]);
  const v = startLightsView(data.flags, greenUntil > Date.now());
  if (!v) return null;
  return (
    <div className="flex justify-center gap-2 py-2">
      {Array.from({ length: v.total }, (_, i) => {
        const on = v.green || i < v.lit;
        const color = v.green ? SEMANTIC.gain : SEMANTIC.loss;
        return (
          <span
            key={i}
            className="h-7 w-7 rounded-full border border-black/50"
            style={{ background: on ? color : "rgba(255,255,255,0.08)" }}
          />
        );
      })}
    </div>
  );
}

/**
 * Limite de vitesse dans la voie des stands, rouge au-dessus ; en dessous, la distance
 * jusqu'à notre emplacement (jeu, sinon appris par l'ingénieur), avec une barre qui se
 * remplit sur les `BOX_RANGE_M` derniers mètres, la portée du décompte vocal.
 */
function PitSpeed({ data, t, box }: Pick<WidgetProps, "data" | "t"> & { box: boolean }) {
  const learned = useLearnedPitBox(data.session?.track, box);
  const v = pitSpeedView(data, learned);
  if (!v) return null;
  const boxM = box ? v.boxM : null;
  const near = boxM != null ? Math.max(0, Math.min(1, 1 - boxM / BOX_RANGE_M)) : 0;
  const boxColor = near >= 0.8 ? SEMANTIC.reference : "#fff";
  return (
    <div>
      <div className={LINE} style={v.over ? { background: SEMANTIC.loss, color: PANEL_BG } : undefined}>
        <span className={`text-[13px] ${v.over ? "font-semibold" : "text-white/75"}`}>{t("overlays.extras.pitLimit")}</span>
        <span className="whitespace-nowrap text-[20px] font-bold tabular-nums">
          {unitNum("speed", v.speedKmh)} <span className="text-[14px]">/ {unitNum("speed", v.limitKmh)} {unitName("speed")}</span>
        </span>
      </div>
      {boxM != null && (
        <div>
          <div className={LINE}>
            <span className="text-[13px] text-white/75">{t("overlays.extras.pitBox")}</span>
            <span className="whitespace-nowrap text-[20px] font-bold tabular-nums" style={{ color: boxColor }}>
              {unitNum("dist", boxM)} {unitName("dist")}
            </span>
          </div>
          <div className="mx-3 mb-2 h-1.5 bg-white/15">
            <div className="h-full" style={{ width: `${near * 100}%`, background: boxColor }} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Voitures lentes ou arrêtées devant (mêmes seuils que l'annonce de l'ingénieur). */
function SlowAhead({ cars, t }: { cars: SlowCar[]; t: WidgetProps["t"] }) {
  if (!cars.length) return null;
  return (
    <div>
      {cars.map((c, i) => {
        const color = c.stopped ? SEMANTIC.loss : SEMANTIC.reference;
        return (
          <div key={`${c.driver}-${i}`} className="border-l-4 px-2 py-2 leading-none" style={{ borderColor: color, background: `${color}26` }}>
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold leading-[18px]">{c.driver}</span>
              <span className="shrink-0 text-[20px] font-bold tabular-nums">
                {unitNum("dist", c.aheadM)} {unitName("dist")}
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-2 text-[12px] text-white/75">
              <span className="font-bold" style={{ color }}>
                {c.stopped ? t("overlays.extras.stopped") : t("overlays.extras.slow")}
              </span>
              {c.cls && <span>{classLabel(c.cls)}</span>}
              {c.offTrack && <span className="truncate">{t("overlays.extras.offTrack")}</span>}
              {!c.stopped && (
                <span className="ml-auto shrink-0 tabular-nums">
                  {unitNum("speed", c.speedKmh)} {unitName("speed")}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Retour en piste après une sortie : attendre la voiture qui arrive, ou voie libre. */
function Rejoin({ view, t }: { view: RejoinView | null; t: WidgetProps["t"] }) {
  if (!view) return null;
  const wait = view.kind === "wait";
  return (
    <div className="px-3 py-2.5 text-center leading-tight" style={{ color: PANEL_BG, background: wait ? SEMANTIC.loss : SEMANTIC.gain }}>
      <div className="text-[22px] font-bold">{t(wait ? "overlays.extras.rejoinWait" : "overlays.extras.rejoinClear")}</div>
      {wait && (view.driver || view.etaS != null) && (
        <div className="text-[14px] font-semibold">
          {view.etaS != null
            ? t("overlays.extras.rejoinEta", { driver: view.driver, s: view.etaS.toFixed(1) })
            : view.driver}
        </div>
      )}
    </div>
  );
}

function TrackLimits({ data, t }: Pick<WidgetProps, "data" | "t">) {
  const ext = data.extended;
  const steps = ext?.track_limits ?? 0;
  const max = ext?.track_limits_per_penalty ?? 0;
  const perPoint = ext?.track_limits_per_point;
  const enforced = max > 0;
  const frac = enforced ? Math.min(1, steps / max) : 0;
  // Vert → jaune (≥60 %) → rouge (≥85 %, proche de la pénalité).
  const color = !enforced
    ? "rgba(255,255,255,0.6)"
    : frac >= 0.85
      ? SEMANTIC.loss
      : frac >= 0.6
        ? SEMANTIC.reference
        : SEMANTIC.gain;
  return (
    <div>
      <div className={LINE}>
        <span className="text-[13px] text-white/75">{t("overlays.elements.trackLimitsLine")}</span>
        <span className="text-[20px] font-bold tabular-nums" style={{ color }}>
          {enforced
            ? `${fmtLimitPoints(trackLimitPoints(steps, perPoint))}/${fmtLimitPoints(trackLimitPoints(max, perPoint))}`
            : "—"}
        </span>
      </div>
      {enforced && (
        <div className="mx-3 mb-2.5 h-1.5 bg-white/15">
          <div className="h-full transition-[width] duration-300" style={{ width: `${frac * 100}%`, background: color }} />
        </div>
      )}
    </div>
  );
}

export function FlagsWidget({ data, content, accent, t }: WidgetProps) {
  const f = data.flags;
  const fcy = (f?.yellow_flag_state ?? 0) > 0;
  const playerFlag = data.player?.flag ?? 0; // 0 none, 6 blue (rF2), etc.
  const blue = playerFlag === 6;

  // Bande pleine, texte à la couleur du panneau ; pas de bande sans donnée du jeu.
  const flag = !f
    ? null
    : fcy
      ? { color: SEMANTIC.reference, label: t("overlays.flags.yellow") }
      : blue
        ? { color: BLUE, label: t("overlays.flags.blue") }
        : { color: SEMANTIC.gain, label: t("overlays.flags.green") };
  const showSectors = content.sectors !== false && !!f;
  const showLimits = content.trackLimits !== false;
  const alerts = useTrackAlerts(data, { slow: content.slowAhead !== false, rejoin: content.rejoin !== false });

  return (
    <Panel accent={accent} style={{ width: 280 }}>
      <div className="divide-y divide-white/10">
        {content.banner !== false && (
          <div
            className="py-2 text-center text-[24px] font-bold leading-tight"
            style={flag ? { background: flag.color, color: PANEL_BG } : { color: "rgba(255,255,255,0.6)" }}
          >
            {flag?.label ?? "—"}
          </div>
        )}
        {showSectors && f && (
          <div className="flex divide-x divide-white/10">
            {f.sector_flags.map((sf, i) => {
              const yellow = isSectorYellow(sf);
              return (
                <div
                  key={i}
                  className="flex-1 py-2 text-center text-[15px] font-bold leading-none"
                  style={{ background: yellow ? SEMANTIC.reference : undefined, color: yellow ? PANEL_BG : "rgba(255,255,255,0.7)" }}
                >
                  S{i + 1}
                </div>
              );
            })}
          </div>
        )}
        {content.startLights !== false && <StartLights data={data} />}
        {content.rejoin !== false && <Rejoin view={alerts.rejoin} t={t} />}
        {content.slowAhead !== false && <SlowAhead cars={alerts.slow} t={t} />}
        {content.pitSpeed !== false && <PitSpeed data={data} t={t} box={content.pitBox !== false} />}
        {showLimits && <TrackLimits data={data} t={t} />}
      </div>
    </Panel>
  );
}
