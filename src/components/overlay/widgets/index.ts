import { createElement, type FC } from "react";
import { OVERLAY_BY_ID, TITLE_KEY, type OverlayId } from "@/lib/overlays";
import { PanelTitleContext } from "@/components/overlay/look";
import type { WidgetProps } from "./types";
import { TelemetryWidget } from "./TelemetryWidget";
import { StandingsWidget } from "./StandingsWidget";
import { RelativeWidget } from "./RelativeWidget";
import { FuelWidget } from "./FuelWidget";
import { TyresWidget } from "./TyresWidget";
import { DeltaWidget } from "./DeltaWidget";
import { WeatherWidget } from "./WeatherWidget";
import { FlagsWidget } from "./FlagsWidget";
import { TrackMapWidget } from "./TrackMapWidget";
import { DashboardWidget } from "./DashboardWidget";
import { RivalWidget } from "./RivalWidget";
import { DamageWidget } from "./DamageWidget";
import { LiftCoastWidget } from "./LiftCoastWidget";
import { CornerDeltaWidget } from "./CornerDeltaWidget";
import { RadarWidget } from "./RadarWidget";
import { AidsWidget } from "./AidsWidget";
import { GForceWidget } from "./GForceWidget";
import { SectorsWidget } from "./SectorsWidget";
import { CornerCoachWidget } from "./CornerCoachWidget";
import { RadioWidget } from "./RadioWidget";
import { StintLapsWidget } from "./StintLapsWidget";
import { ChatWidget } from "./ChatWidget";
import { PitStopWidget } from "./PitStopWidget";
import { TrafficWidget } from "./TrafficWidget";
import { TrackNotesWidget } from "./TrackNotesWidget";
import { BrakeMarkerWidget } from "./BrakeMarkerWidget";
import { ClassLanesWidget } from "./ClassLanesWidget";

const RAW: Record<OverlayId, FC<WidgetProps>> = {
  telemetry: TelemetryWidget,
  standings: StandingsWidget,
  relative: RelativeWidget,
  fuel: FuelWidget,
  tyres: TyresWidget,
  delta: DeltaWidget,
  weather: WeatherWidget,
  flags: FlagsWidget,
  trackmap: TrackMapWidget,
  dashboard: DashboardWidget,
  rival: RivalWidget,
  damage: DamageWidget,
  liftcoast: LiftCoastWidget,
  cornerdelta: CornerDeltaWidget,
  radar: RadarWidget,
  aids: AidsWidget,
  gforce: GForceWidget,
  sectors: SectorsWidget,
  cornercoach: CornerCoachWidget,
  radio: RadioWidget,
  stintlaps: StintLapsWidget,
  chat: ChatWidget,
  pitstop: PitStopWidget,
  traffic: TrafficWidget,
  tracknotes: TrackNotesWidget,
  brakemarker: BrakeMarkerWidget,
  classlanes: ClassLanesWidget,
};

/** Ajoute le titre du widget (icône + nom) en tête de son panneau, si la case est cochée. */
function withTitle(id: OverlayId, Widget: FC<WidgetProps>): FC<WidgetProps> {
  return function TitledWidget(props) {
    const head =
      props.content[TITLE_KEY] === true
        ? { accent: props.accent, icon: OVERLAY_BY_ID[id].icon, title: props.t(`overlays.items.${id}.title`) }
        : null;
    return createElement(PanelTitleContext.Provider, { value: head }, createElement(Widget, props));
  };
}

export const WIDGETS = Object.fromEntries(
  Object.entries(RAW).map(([id, Widget]) => [id, withTitle(id as OverlayId, Widget)]),
) as Record<OverlayId, FC<WidgetProps>>;
