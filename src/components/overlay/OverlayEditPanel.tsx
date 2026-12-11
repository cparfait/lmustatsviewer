/**
 * Réglages d'un widget **dans la fenêtre overlay** (mode Édition, bouton ⚙ de sa
 * barre) : contenu, nombre de lignes, opacité, couleur, quand l'afficher. Tout est
 * enregistré et renvoyé à l'app comme depuis la page Overlays (`useOverlaysStore`).
 *
 * Placement (`placePanel`) : sous le widget, sinon au-dessus, à droite, à gauche, à
 * défaut dans l'écran au plus près — toujours entièrement sur l'écran du widget.
 * Recalculé à chaque rendu (le widget bouge, change de taille) ; l'en-tête permet de
 * le poser ailleurs à la main (la position manuelle tient jusqu'à la fermeture).
 */

import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { emit } from "@tauri-apps/api/event";
import { ExternalLink, EyeOff, GripHorizontal, X } from "lucide-react";
import { useOverlaysStore } from "@/stores/overlays";
import { OVERLAY_BY_ID, OVERLAY_SESSION_KINDS, type OverlayId } from "@/lib/overlays";
import { placePanel, type PanelPlacement, type Rect } from "@/lib/overlayCalc";

const WIDTH = 320;

/** Couleurs proposées (en plus de celle d'origine du widget). */
const SWATCHES = ["#22d3ee", "#38bdf8", "#a78bfa", "#f472b6", "#ef4444", "#f59e0b", "#84cc16", "#10b981", "#ffffff"];

/** Interrupteur compact aux couleurs de l'overlay (indépendant du thème de l'app). */
function Toggle({
  label,
  checked,
  onChange,
  accent,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  accent: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-[12px] hover:bg-white/5"
    >
      <span className={checked ? "text-white" : "text-white/55"}>{label}</span>
      <span
        className="relative h-4 w-7 shrink-0 rounded-full transition-colors"
        style={{ background: checked ? accent : "rgba(255,255,255,0.22)" }}
      >
        <span
          className="absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-[left]"
          style={{ left: checked ? 14 : 2 }}
        />
      </span>
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-white/10 px-2 py-2">
      <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/40">{title}</div>
      {children}
    </div>
  );
}

function Range({
  value,
  min,
  max,
  step,
  onChange,
  format,
  accent,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
  accent: string;
}) {
  return (
    <div className="flex items-center gap-2 px-2 py-1">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 flex-1 cursor-pointer"
        style={{ accentColor: accent }}
      />
      <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white/60">{format(value)}</span>
    </div>
  );
}

export function OverlayEditPanel({
  id,
  anchor,
  screens,
  onClose,
}: {
  id: OverlayId;
  /** Rectangle du widget dans la fenêtre (agrandissement compris), relu à chaque rendu. */
  anchor: () => DOMRect | null;
  /** Écrans, dans le repère de la fenêtre. */
  screens: Rect[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const def = OVERLAY_BY_ID[id];
  const s = useOverlaysStore((st) => st.cfg.overlays[id]);
  const updateSettings = useOverlaysStore((st) => st.updateSettings);
  const updateContent = useOverlaysStore((st) => st.updateContent);
  const toggleOverlay = useOverlaysStore((st) => st.toggleOverlay);
  const flush = useOverlaysStore((st) => st.flush);
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<PanelPlacement | null>(null);
  const [manual, setManual] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  // Placement recalculé à chaque rendu de la fenêtre (`anchor` est neuf à chaque
  // fois, la fenêtre se redessine au rythme des données) et à chaque réglage : le
  // widget peut bouger (glissé, flèches), grandir, et le panneau changer de hauteur.
  // `setPlace` ne change l'état que si la position change : pas de boucle.
  useLayoutEffect(() => {
    const a = anchor();
    const el = ref.current;
    if (!a || !el) return;
    const scr = screens.length ? screens : [{ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }];
    const next = placePanel(
      { x: a.left, y: a.top, w: a.width, h: a.height },
      { w: el.offsetWidth, h: el.scrollHeight },
      scr,
    );
    setPlace((p) =>
      p && p.x === next.x && p.y === next.y && p.maxHeight === next.maxHeight && p.side === next.side ? p : next,
    );
  }, [anchor, screens, s]);

  if (!s) return null;
  const accent = s.accent ?? def.accent;
  const pos = manual ?? (place ? { x: place.x, y: place.y } : { x: -9999, y: -9999 });

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={t(`overlays.items.${id}.title`)}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed z-[100000] flex flex-col overflow-hidden rounded-xl border text-white shadow-2xl backdrop-blur"
      style={{
        left: pos.x,
        top: pos.y,
        width: WIDTH,
        maxHeight: place?.maxHeight,
        visibility: place || manual ? "visible" : "hidden",
        background: "rgba(10,12,16,0.94)",
        borderColor: `${accent}aa`,
        boxShadow: `0 10px 40px rgba(0,0,0,0.6), 0 0 0 1px ${accent}33`,
      }}
    >
      {/* En-tête : poignée pour déplacer le panneau à la main. */}
      <div
        className="flex shrink-0 cursor-move select-none items-center gap-2 px-3 py-2"
        style={{ borderBottom: `2px solid ${accent}` }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setManual({ x: e.clientX - d.dx, y: e.clientY - d.dy });
        }}
        onPointerUp={(e) => {
          (e.target as HTMLElement).releasePointerCapture(e.pointerId);
          drag.current = null;
        }}
      >
        <GripHorizontal className="h-3.5 w-3.5 text-white/40" />
        <span className="flex-1 truncate text-[12px] font-bold uppercase tracking-wider" style={{ color: accent }}>
          {t(`overlays.items.${id}.title`)}
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="grid h-6 w-6 place-items-center rounded hover:bg-white/10"
          aria-label={t("overlays.edit.close")}
          title={t("overlays.edit.close")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {def.elements.length > 0 && (
          <div className="px-2 py-2">
            {def.elements.map((el) => (
              <Toggle
                key={el.key}
                label={t(`overlays.elements.${el.key}`)}
                checked={s.content[el.key] !== false}
                onChange={(v) => updateContent(id, el.key, v)}
                accent={accent}
              />
            ))}
          </div>
        )}

        {def.rows && (
          <Section title={t(`overlays.rows.${id}`)}>
            <Range
              value={s.rows ?? def.rows.default}
              min={def.rows.min}
              max={def.rows.max}
              step={def.rows.step}
              onChange={(v) => updateSettings(id, { rows: Math.round(v) })}
              format={(v) => String(Math.round(v))}
              accent={accent}
            />
          </Section>
        )}

        <Section title={t("overlays.tabs.appearance")}>
          <div className="px-2 text-[11px] text-white/55">{t("overlays.opacity")}</div>
          <Range
            value={s.opacity}
            min={0.2}
            max={1}
            step={0.05}
            onChange={(v) => updateSettings(id, { opacity: v })}
            format={(v) => `${Math.round(v * 100)}%`}
            accent={accent}
          />
          <div className="flex flex-wrap items-center gap-1.5 px-2 pt-1">
            {[def.accent, ...SWATCHES.filter((c) => c.toLowerCase() !== def.accent.toLowerCase())].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updateSettings(id, { accent: c })}
                className="h-5 w-5 rounded-full"
                style={{
                  background: c,
                  outline: accent.toLowerCase() === c.toLowerCase() ? "2px solid white" : "1px solid rgba(255,255,255,0.2)",
                  outlineOffset: 1,
                }}
                aria-label={c === def.accent ? t("overlays.colorReset") : c}
                title={c === def.accent ? t("overlays.colorReset") : c}
              />
            ))}
          </div>
        </Section>

        <Section title={t("overlays.when.title")}>
          <Toggle
            label={t("overlays.when.hideInPits")}
            checked={s.hideInPits}
            onChange={(v) => updateSettings(id, { hideInPits: v })}
            accent={accent}
          />
          <div className="flex flex-wrap gap-1.5 px-2 pt-1">
            {OVERLAY_SESSION_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={s.sessions[k]}
                onClick={() => updateSettings(id, { sessions: { ...s.sessions, [k]: !s.sessions[k] } })}
                className="whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-medium"
                style={
                  s.sessions[k]
                    ? { borderColor: accent, color: "white", background: `${accent}33` }
                    : { borderColor: "rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.45)" }
                }
              >
                {t(`overlays.when.${k}`)}
              </button>
            ))}
          </div>
        </Section>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-white/10 px-3 py-2">
        <button
          type="button"
          onClick={() => {
            toggleOverlay(id, false);
            void flush().catch(() => {});
            onClose();
          }}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
        >
          <EyeOff className="h-3.5 w-3.5" /> {t("overlays.edit.remove")}
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            void emit("overlay-open-config", id);
          }}
          className="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" /> {t("overlays.edit.more")}
        </button>
      </div>
    </div>
  );
}
