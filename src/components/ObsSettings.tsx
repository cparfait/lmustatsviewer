/**
 * Carte « OBS » de la page Overlays : un seul parcours en 3 étapes (relier OBS,
 * créer les scènes avec la capture du jeu et les widgets, choisir la scène de
 * chaque moment), puis, replié, l'ajout d'un widget à la main par son adresse.
 * Repliée par défaut, dépliée d'office si OBS est activé ; bouton « OBS » en haut de la
 * page pour y venir. L'en-tête résume l'état et porte l'interrupteur on / off des scènes OBS. Le contenu reste monté replié, pour
 * que l'en-tête suive l'état d'OBS. Les adresses de widgets n'y figurent pas : elles
 * servent aussi à la VR et restent allumées quand OBS est coupé.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronDown, Radio } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { isTauri } from "@/lib/api";
import { WidgetServerSettings } from "@/components/WidgetServerSettings";
import { ObsSceneSettings, STATE_TONE } from "@/components/ObsSceneSettings";
import { obsScenes, type ObsState } from "@/lib/obsScenes";
import { TITLE_PANEL } from "@/lib/titles";

/** `openSignal` : incrémenté par le bouton « OBS » du haut de la page → carte dépliée et amenée à l'écran. */
/** `onEnabledChange` : OBS activé ou non (le bouton « OBS » du haut n'apparaît qu'activé). */
export function ObsSettings({
  openSignal = 0,
  onEnabledChange,
}: {
  openSignal?: number;
  onEnabledChange?: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  // Ouverte depuis la carte OBS de Configuration › Vue d'ensemble : dépliée et amenée à l'écran.
  const fromHome = !!(useLocation().state as { obs?: boolean } | null)?.obs;
  const [expanded, setExpanded] = useState(fromHome);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fromHome) requestAnimationFrame(() => boxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [fromHome]);

  // OBS activé : la carte s'ouvre d'elle-même à l'arrivée sur la page (une seule fois,
  // l'utilisateur peut ensuite la replier).
  useEffect(() => {
    if (!isTauri()) return;
    void obsScenes
      .get()
      .then((s) => s.enabled && setExpanded(true))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (openSignal === 0) return;
    setExpanded(true);
    requestAnimationFrame(() => boxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [openSignal]);

  const [sceneState, setSceneState] = useState<ObsState>("off");
  const onScenes = useCallback((s: ObsState) => setSceneState(s), []);
  const toggleRef = useRef<((on: boolean) => void) | null>(null);
  const obsOn = sceneState !== "off";
  useEffect(() => onEnabledChange?.(obsOn), [obsOn, onEnabledChange]);

  return (
    <Card ref={boxRef} className="space-y-4 scroll-mt-4 p-4">
      <div className="flex w-full items-start gap-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <Radio className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className={`flex flex-wrap items-center gap-2 ${TITLE_PANEL}`}>
              {t("overlays.obsGroup.title")}
              {sceneState !== "off" && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium normal-case ${STATE_TONE[sceneState]}`}>
                  {t(`overlays.obs.state.${sceneState}`)}
                </span>
              )}
            </h3>
            <p className="text-sm text-muted-foreground">{t("overlays.obsGroup.desc")}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
            {expanded ? t("overlays.web.hide") : t("overlays.web.show")}
            <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </span>
        </button>
        {/* On / off des scènes OBS ; allumé, la carte se déplie sur l'étape ① (port, mot de passe). */}
        <Switch
          checked={obsOn}
          disabled={!isTauri()}
          aria-label={t("overlays.obsGroup.title")}
          className="shrink-0"
          onCheckedChange={(v: boolean) => {
            toggleRef.current?.(v);
            // Allumé : dépliée sur l'étape ① ; éteint : repliée.
            setExpanded(v);
          }}
        />
      </div>

      <div className={expanded ? "space-y-3" : "hidden"}>
        <ObsSceneSettings onStateChange={onScenes} toggleRef={toggleRef} />
        {/* Sans relier OBS : une adresse par widget, à coller dans une source Navigateur. */}
        <details className="rounded-md border border-border px-3 py-2">
          <summary className="cursor-pointer select-none text-sm font-medium">{t("overlays.obsGroup.manual")}</summary>
          <div className="mt-3">
            <WidgetServerSettings />
          </div>
        </details>
      </div>
    </Card>
  );
}
