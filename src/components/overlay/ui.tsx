/**
 * Briques visuelles communes aux widgets d'overlay.
 *
 * Panneaux sombres et neutres (look.css) : la couleur d'accent d'un widget ne sert plus
 * qu'à son icône de titre et à ses propres repères, jamais à un cadre.
 */

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useOverlayLook } from "./look";

/** Panneau de base d'un widget. */
export function Panel({
  className,
  style,
  children,
}: {
  accent?: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("ov-panel", className)} style={style}>
      {children}
    </div>
  );
}

/** En-tête de widget (icône à la couleur du widget + titre neutre). */
export function PanelHeader({
  accent,
  icon: Icon,
  title,
}: {
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-white/10 px-3 py-1.5">
      <span style={{ color: accent }}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="text-[13px] font-semibold text-white/75">{title}</span>
    </div>
  );
}

/** Barre de progression verticale (pédales). */
export function VBar({
  value,
  color,
  className,
}: {
  value: number; // 0..1
  color: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={cn("relative w-3 overflow-hidden rounded bg-white/10", className)}
    >
      <div
        className="absolute bottom-0 left-0 right-0 rounded"
        style={{ height: `${pct}%`, background: color }}
      />
    </div>
  );
}

/** Barre de progression horizontale. */
export function HBar({
  value,
  color,
  className,
}: {
  value: number; // 0..1
  color: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={cn("relative h-2 overflow-hidden rounded bg-white/10", className)}>
      <div
        className="absolute bottom-0 left-0 top-0 rounded"
        style={{ width: `${pct}%`, background: color }}
      />
    </div>
  );
}

/** Petite statistique label + valeur. */
export function Stat({
  label,
  value,
  unit,
  color,
}: {
  label: string;
  value: string;
  unit?: string;
  color?: string;
}) {
  return (
    <div className="flex flex-col">
      <span className="text-[9px] uppercase tracking-wide text-white/45">
        {label}
      </span>
      <span className="font-mono text-sm font-semibold leading-tight" style={{ color }}>
        {value}
        {unit && <span className="ml-0.5 text-[10px] text-white/45">{unit}</span>}
      </span>
    </div>
  );
}

/**
 * Valeur qui « s'allume » quand un record tombe (option Animations de record) : le
 * fond se remplit de gauche à droite puis s'efface, le texte vire à la couleur du
 * record (vert = record perso, violet = meilleur de la séance). Se rejoue à chaque
 * nouvelle valeur record ; sans l'option, rend la valeur telle quelle.
 */
export function RecordFlash({
  value,
  kind,
  className,
  style,
  children,
}: {
  /** Valeur surveillée (ex. temps du dernier tour) : un changement peut rejouer l'effet. */
  value: number;
  /** Record atteint par cette valeur, ou `null`. */
  kind: "pb" | "sb" | null;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const look = useOverlayLook();
  const [run, setRun] = useState<{ kind: "pb" | "sb"; n: number } | null>(null);
  const last = useRef<number>(value);
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    if (look.recordFx && kind && value > 0) setRun((r) => ({ kind, n: (r?.n ?? 0) + 1 }));
    else setRun(null);
  }, [value, kind, look.recordFx]);
  if (!look.recordFx || !run) {
    return (
      <span className={className} style={style}>
        {children}
      </span>
    );
  }
  return (
    <span key={run.n} className={cn("ov-rec", run.kind === "pb" ? "ov-rec-pb" : "ov-rec-sb", className)} style={style}>
      {children}
    </span>
  );
}

