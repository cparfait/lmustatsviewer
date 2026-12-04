/**
 * Coquille des modales de l'app, posée sur le primitive Radix Dialog :
 * `role="dialog"`, `aria-modal`, nom accessible, Tab / Maj+Tab confinés,
 * Échap, et focus rendu à l'élément qui avait le focus à l'ouverture.
 *
 * Le contenu Radix EST le voile plein écran : la carte de la modale reste
 * centrée par flex comme avant, et un clic sur le voile (pas sur la carte)
 * ferme. Le composant se monte quand la modale s'ouvre (`{ouvert && <Modal>}`).
 *
 * Les panneaux maison (`Combobox`, `ColorPicker`) sont portés DANS le contenu
 * de la modale (`PanelContainerContext`) : dans `document.body`, ils seraient
 * hors du dialogue Radix, donc inertes. Échap ferme d'abord un panneau ouvert,
 * puis la modale. Les listes Radix (`Select`) fonctionnent telles quelles.
 */

import { useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";
import { PANEL_ATTR, PanelContainerContext } from "@/components/ui/use-anchored-panel";

export function Modal({
  label,
  onClose,
  className,
  backdropClose = true,
  children,
}: {
  /** Nom annoncé par les lecteurs d'écran (titre de la modale). */
  label: string;
  onClose: () => void;
  /** `false` : un clic sur le voile ne ferme pas (guides pas à pas). Échap ferme toujours. */
  backdropClose?: boolean;
  /** Classes du voile (marges, z-index…). */
  className?: string;
  children: ReactNode;
}) {
  // Modale ouverte par programme (pas de `Dialog.Trigger`) : Radix ne sait pas où
  // rendre le focus. On retient l'élément actif à l'ouverture et on le lui rend.
  // Relevé au premier rendu, AVANT le montage du contenu : un champ `autoFocus`
  // de la modale prend le focus au montage, et serait retenu à sa place.
  const [opener] = useState<HTMLElement | null>(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const [content, setContent] = useState<HTMLElement | null>(null);
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          ref={setContent}
          aria-describedby={undefined}
          onEscapeKeyDown={(e) => {
            // Un panneau maison est ouvert : Échap le ferme (son propre écouteur), pas la modale.
            if (content?.querySelector(`[${PANEL_ATTR}]`)) e.preventDefault();
          }}
          aria-modal="true"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (opener && opener.isConnected) opener.focus();
          }}
          className={cn(
            "fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm outline-none",
            className,
          )}
          onClick={(e) => {
            if (backdropClose && e.target === e.currentTarget) onClose();
          }}
        >
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          <PanelContainerContext.Provider value={content}>{children}</PanelContainerContext.Provider>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
