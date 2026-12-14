/** Overlay Aides & réglages : répartition de frein, TC / TC cut / TC slip, ABS, limiteur,
 *  plus migration de freinage et régénération lues au garage du jeu, et les crans
 *  réglés au volant publiés par la mémoire du jeu (carto moteur, migration, barres).
 *  Les puces TC/ABS s'allument quand l'aide intervient réellement.
 *  (Richesse/Turbo/DRS retirés : inutilisés sur LMU.) */

import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { isTauri, live, type RestSettingBound } from "@/lib/api";
import { fresh } from "@/lib/lmuRest";
import { cachedStepLabels, stepLabel, type StepId } from "@/lib/stepLabels";
import { loadStepLabels, stepLabelCar } from "@/lib/useStepLabelLearning";
import type { WidgetProps } from "./types";

/**
 * Réglages du garage (`getPlayerGarageData`) : relus par l'app toutes les ~5 s en piste
 * seulement (LMU plante si on l'interroge au box ou dans les menus). Ici on ne lit que la
 * dernière valeur connue (`question = false` : jamais de requête au jeu). Hors Tauri
 * (widget ouvert par adresse dans OBS), rien.
 */
function useGarageSettings(enabled: boolean): Map<string, RestSettingBound> {
  const [map, setMap] = useState<Map<string, RestSettingBound>>(new Map());
  useEffect(() => {
    if (!enabled || !isTauri()) return;
    let stop = false;
    const read = () =>
      live
        .garageBounds(false)
        .then((f) => {
          if (stop) return;
          const rows = fresh(f) ?? [];
          setMap(new Map(rows.map((b) => [b.key, b])));
        })
        .catch(() => {}); // pas de garage : les puces restent masquées
    read();
    const id = window.setInterval(read, 5000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [enabled]);
  return map;
}

/** Libellé du jeu d'un réglage du garage, `null` s'il n'est pas réglable sur cette voiture. */
function garageText(map: Map<string, RestSettingBound>, key: string): string | null {
  const txt = map.get(key)?.text.trim();
  return txt && !/^n\/a$/i.test(txt) ? txt : null;
}

function Chip({
  label,
  value,
  on,
  accent,
}: {
  label: string;
  value: string;
  on: boolean;
  accent: string;
}) {
  return (
    <div
      className="flex flex-col items-center rounded-md px-1.5 py-1.5"
      style={{ background: on ? `${accent}22` : "rgba(255,255,255,0.05)" }}
    >
      <span className="text-[8px] font-medium uppercase tracking-wider text-white/45">
        {label}
      </span>
      <span
        className="font-mono text-[13px] font-bold leading-tight"
        style={{ color: on ? accent : "rgba(255,255,255,0.85)" }}
      >
        {value}
      </span>
    </div>
  );
}

/** Affiche « valeur/max » (ou « valeur » si pas de max), « — » si absent. */
function level(value?: number, max?: number): string {
  if (!value || value <= 0) return "—";
  return max && max > 0 ? `${value}/${max}` : String(value);
}

/** Cran « valeur/max » d'un réglage au volant (0 est un cran valide), « — » sans max. */
function step(value?: number, max?: number): string {
  return max && max > 0 ? `${value ?? 0}/${max}` : "—";
}

export function AidsWidget({ data, content, accent, t }: WidgetProps) {
  const tel = data.telemetry;
  const ext = data.extended;

  // Répartition de frein : `rear_brake_bias` = fraction arrière (0..1) ou déjà en %.
  // On affiche AVANT:ARRIÈRE (ex. 51.5:48.5), comme en jeu.
  const bbRaw = tel?.rear_brake_bias ?? 0;
  const bbRear = bbRaw > 1.5 ? bbRaw : bbRaw * 100;
  const bbFront = 100 - bbRear;

  const garage = useGarageSettings(content.migration !== false || content.regen !== false);
  // Migration : libellé du garage si connu, sinon cran au volant (mémoire du jeu).
  const migration =
    content.migration !== false
      ? (garageText(garage, "VM_BRAKE_MIGRATION") ??
        (ext && (ext.migration_max ?? 0) > 0
          ? (stepLabel(cachedStepLabels(), stepLabelCar(data), "migration", ext.migration, ext.migration_max) ??
            step(ext.migration, ext.migration_max))
          : null))
      : null;
  const showMap = content.motorMap !== false && !!ext && ext.motor_map > 0;
  const showArbF = content.arb !== false && !!ext && (ext.front_arb_max ?? 0) > 0;
  const showArbR = content.arb !== false && !!ext && (ext.rear_arb_max ?? 0) > 0;
  const regen = content.regen !== false ? garageText(garage, "VM_REGEN_LEVEL") : null;

  // Libellés du jeu appris au garage (« P3 », « 1.5 %F ») à la place de « 3/5 ».
  const [, setLabelsReady] = useState(false);
  useEffect(() => {
    void loadStepLabels().then(() => setLabelsReady(true));
  }, []);
  const car = stepLabelCar(data);
  const named = (id: StepId, v: number | undefined, max: number | undefined, fallback: string) =>
    fallback === "—" ? fallback : (stepLabel(cachedStepLabels(), car, id, v, max) ?? fallback);

  return (
    <Panel accent={accent} style={{ width: 360 }}>
      <PanelHeader accent={accent} icon={SlidersHorizontal} title={t("overlays.items.aids.title")} />
      <div className="grid grid-cols-4 gap-1.5 p-2.5">
        {content.bias !== false && (
          <Chip
            label={t("overlays.elements.bias")}
            value={tel && bbRear > 0 ? `${bbFront.toFixed(1)}:${bbRear.toFixed(1)}` : "—"}
            on={!!tel && bbRear > 0}
            accent={accent}
          />
        )}
        {/* Les 3 réglages TC de LMU : à bord, power cut, slip angle. */}
        {content.tc !== false && (
          <Chip
            label="TC"
            value={named("tc", ext?.tc, ext?.tc_max, level(ext?.tc, ext?.tc_max))}
            on={!!ext?.tc_active}
            accent={accent}
          />
        )}
        {content.tc !== false && (
          <Chip
            label="TC CUT"
            value={named("tc_cut", ext?.tc_cut, ext?.tc_cut_max, level(ext?.tc_cut, ext?.tc_cut_max))}
            on={!!ext && ext.tc_cut > 0}
            accent={accent}
          />
        )}
        {content.tc !== false && (
          <Chip
            label="TC SLIP"
            value={named("tc_slip", ext?.tc_slip, ext?.tc_slip_max, level(ext?.tc_slip, ext?.tc_slip_max))}
            on={!!ext && ext.tc_slip > 0}
            accent={accent}
          />
        )}
        {content.abs !== false && (
          <Chip
            label="ABS"
            value={named("abs", ext?.abs, ext?.abs_max, level(ext?.abs, ext?.abs_max))}
            on={!!ext?.abs_active}
            accent={accent}
          />
        )}
        {content.limiter !== false && (
          <Chip
            label={t("overlays.elements.limiter")}
            value={tel?.speed_limiter ? "ON" : "OFF"}
            on={!!tel?.speed_limiter}
            accent="#f59e0b"
          />
        )}
        {/* Valeurs du garage (setup chargé), affichées seulement si la voiture les règle. */}
        {migration && <Chip label={t("overlays.elements.migration")} value={migration} on accent={accent} />}
        {regen && <Chip label={t("overlays.elements.regen")} value={regen} on accent={accent} />}
        {showMap && (
          <Chip label={t("overlays.elements.mapShort")} value={named("motor_map", ext?.motor_map, ext?.motor_map_max, level(ext?.motor_map, ext?.motor_map_max))} on={false} accent={accent} />
        )}
        {showArbF && (
          <Chip label={t("overlays.elements.arbFront")} value={named("front_arb", ext?.front_arb, ext?.front_arb_max, step(ext?.front_arb, ext?.front_arb_max))} on={false} accent={accent} />
        )}
        {showArbR && (
          <Chip label={t("overlays.elements.arbRear")} value={named("rear_arb", ext?.rear_arb, ext?.rear_arb_max, step(ext?.rear_arb, ext?.rear_arb_max))} on={false} accent={accent} />
        )}
      </div>
    </Panel>
  );
}
