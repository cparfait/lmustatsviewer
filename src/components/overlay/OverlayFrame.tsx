/**
 * Cadre d'un overlay : positionnement absolu (x/y), échelle, opacité.
 *
 * En mode Édition : affiche le chrome (barre « NOM − 1.0x + ⚙ ✕ » + liseré
 * d'accent) et devient déplaçable au pointeur, aimanté aux bords des écrans et des
 * autres widgets (Alt pendant le glisser : sans aimant). ⚙ ouvre les réglages sous
 * le widget, dans la fenêtre overlay ; ✕ le retire. Hors édition : chrome masqué et
 * `pointer-events:none` (la fenêtre est de toute façon click-through).
 */

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Minus, Plus, Settings2, X } from "lucide-react";
import { useOverlaysStore, type OverlaySettings } from "@/stores/overlays";
import { OVERLAY_BY_ID, type OverlayId } from "@/lib/overlays";

interface Props {
  id: OverlayId;
  settings: OverlaySettings;
  editMode: boolean;
  /** Opacité générale (0→1), multipliée à l'opacité propre de l'overlay. */
  globalOpacity: number;
  /** Widget sélectionné (flèches du clavier, panneau ouvert) : liseré plein. */
  selected?: boolean;
  /** ⚙ : ouvre le panneau de réglages dans l'overlay. */
  onConfigure?: (id: OverlayId) => void;
  /** Clic ou glisser : ce widget devient la sélection. */
  onSelect?: (id: OverlayId) => void;
  /** ✕ : retire le widget de l'écran. */
  onRemove?: (id: OverlayId) => void;
  /** Élément racine du cadre (mesure, aimantation, placement du panneau). */
  registerEl?: (id: OverlayId, el: HTMLDivElement | null) => void;
  /** Aimantation : position proposée → position retenue (même repère). */
  snap?: (id: OverlayId, x: number, y: number) => { x: number; y: number };
  children: React.ReactNode;
}

export function OverlayFrame({
  id,
  settings,
  editMode,
  globalOpacity,
  selected = false,
  onConfigure,
  onSelect,
  onRemove,
  registerEl,
  snap,
  children,
}: Props) {
  const { t } = useTranslation();
  const def = OVERLAY_BY_ID[id];
  const accent = settings.accent ?? def.accent;
  const updateSettings = useOverlaysStore((s) => s.updateSettings);
  const flush = useOverlaysStore((s) => s.flush);

  // Position locale pendant le drag (commit au pointerup → évite de spammer le store).
  const [pos, setPos] = useState({ x: settings.x, y: settings.y });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  // Resynchronise quand la position vient d'ailleurs (config distante) et pas en drag.
  useEffect(() => {
    if (!dragRef.current) setPos({ x: settings.x, y: settings.y });
  }, [settings.x, settings.y]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!editMode) return;
    e.preventDefault();
    onSelect?.(id);
    // currentTarget (le cadre) et pas target : un glisser commencé sur un texte ou
    // un graphique du widget doit garder la capture sur le cadre.
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    // Pas de bornage à 0 : la fenêtre couvre tous les écrans et les coordonnées
    // sont relatives à l'écran principal — un widget posé sur un écran à gauche
    // (ou au-dessus) a donc légitimement un x/y négatif.
    const raw = {
      x: d.originX + (e.clientX - d.startX),
      y: d.originY + (e.clientY - d.startY),
    };
    setPos(snap && !e.altKey ? snap(id, raw.x, raw.y) : raw);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    updateSettings(id, { x: pos.x, y: pos.y });
    // Persiste + diffuse tout de suite (pas en différé) → la page principale reçoit
    // la nouvelle position avant un éventuel « Mettre à jour ».
    flush().catch(() => {});
  };

  const setScale = (delta: number) => {
    const next = Math.min(2, Math.max(0.5, +(settings.scale + delta).toFixed(2)));
    updateSettings(id, { scale: next });
  };

  return (
    <div
      ref={(el) => registerEl?.(id, el)}
      // Tout le widget se saisit en mode Édition (barre ET contenu) ; les boutons de
      // la barre stoppent la propagation, ils restent cliquables.
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={editMode ? "absolute cursor-move select-none" : "absolute"}
      style={{
        left: 0,
        top: 0,
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0) scale(${settings.scale})`,
        transformOrigin: "top left",
        // Opacité du FOND seulement (lue par `Panel` et look.css) : texte et graphes restent nets.
        ["--ov-bg-alpha" as string]: settings.opacity * globalOpacity,
        pointerEvents: editMode ? "auto" : "none",
      }}
    >
      {editMode && (
        <div
          className="flex items-center gap-1 mb-1 cursor-move select-none rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-wider backdrop-blur"
          style={{
            background: "rgba(10,12,16,0.85)",
            border: `1px solid ${accent}`,
            color: accent,
            boxShadow: `0 0 10px ${accent}55`,
          }}
        >
          <span className="mr-1 max-w-[180px] truncate">{t(`overlays.items.${id}.title`)}</span>
          <button
            type="button"
            className="grid h-5 w-5 place-items-center rounded hover:bg-white/10"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setScale(-0.1)}
            aria-label={t("overlays.scaleDown")}
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="w-9 text-center tabular-nums text-white/80">
            {settings.scale.toFixed(1)}x
          </span>
          <button
            type="button"
            className="grid h-5 w-5 place-items-center rounded hover:bg-white/10"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setScale(0.1)}
            aria-label={t("overlays.scaleUp")}
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="ml-1 grid h-5 w-5 place-items-center rounded hover:bg-white/10"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onConfigure?.(id)}
            aria-label={t("overlays.configure")}
            title={t("overlays.configure")}
          >
            <Settings2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="grid h-5 w-5 place-items-center rounded hover:bg-white/10"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onRemove?.(id)}
            aria-label={t("overlays.edit.remove")}
            title={t("overlays.edit.remove")}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
      <div
        style={{
          outline: editMode ? (selected ? `2px solid ${accent}` : `1px dashed ${accent}88`) : "none",
          outlineOffset: 2,
          borderRadius: 12,
        }}
      >
        {children}
      </div>
    </div>
  );
}
