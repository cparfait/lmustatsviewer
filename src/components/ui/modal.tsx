/**
 * Coquille des modales de l'app, posée sur le primitive Radix Dialog :
 * `role="dialog"`, `aria-modal`, nom accessible, Tab / Maj+Tab confinés,
 * Échap, et focus rendu à l'élément qui avait le focus à l'ouverture.
 *
 * Le contenu Radix EST le voile plein écran : la carte de la modale reste
 * centrée par flex comme avant, et un clic sur le voile (pas sur la carte)
 * ferme. Le composant se monte quand la modale s'ouvre (`{ouvert && <Modal>}`).
 *
 * ⚠️ Un panneau porté dans `document.body` par un portail maison (`Combobox`,
 * `ColorPicker`) se retrouve HORS du contenu Radix, donc inerte : à traiter
 * avant d'y migrer une modale qui en contient. Les listes Radix (`Select`)
 * fonctionnent telles quelles.
 */

import { useRef, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";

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
  const returnFocusRef = useRef<HTMLElement | null>(null);
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          aria-modal="true"
          onOpenAutoFocus={() => {
            returnFocusRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const el = returnFocusRef.current;
            returnFocusRef.current = null;
            if (el && el.isConnected) el.focus();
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
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
