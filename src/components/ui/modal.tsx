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

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useTranslation } from "react-i18next";
import { Volume2, VolumeX, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PANEL_ATTR, PanelContainerContext } from "@/components/ui/use-anchored-panel";
import { useModalSpeech, useModalSpeechMuted } from "@/lib/modalSpeech";

/*
 * Lecture à voix haute des fenêtres (D-66) : `Modal` (et `DialogHost`) ouvrent une
 * `ModalSpeechScope` sur leur contenu. Le bouton haut-parleur se place dans `ModalHeader` ;
 * une fenêtre sans `ModalHeader` le reçoit en haut à droite de l'écran.
 */
const ModalSpeechContext = createContext<{ register: () => () => void } | null>(null);

/** Bouton « couper / remettre la voix » des fenêtres (choix commun, retenu). */
export function ModalSpeechButton({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [muted, setMuted] = useModalSpeechMuted();
  const label = muted ? t("modalSpeech.unmute") : t("modalSpeech.mute");
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn("h-8 w-8", className)}
      onClick={() => setMuted(!muted)}
      aria-label={label}
      aria-pressed={!muted}
      title={label}
      data-no-speech
    >
      {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-primary" />}
    </Button>
  );
}

/**
 * Bouton haut-parleur placé à la main (bandeau des guides) : remplace le bouton flottant
 * de secours, comme `ModalHeader`. Rien hors d'une fenêtre qui parle.
 */
export function ModalSpeechSlot({ className }: { className?: string }) {
  const speech = useContext(ModalSpeechContext);
  useEffect(() => speech?.register(), [speech]);
  return speech ? <ModalSpeechButton className={className} /> : null;
}

/** Lit la fenêtre `target` et fournit le bouton haut-parleur à son en-tête. */
export function ModalSpeechScope({
  target,
  enabled = true,
  children,
}: {
  target: HTMLElement | null;
  enabled?: boolean;
  children: ReactNode;
}) {
  useModalSpeech(target, enabled);
  const [headers, setHeaders] = useState(0);
  const register = useCallback(() => {
    setHeaders((h) => h + 1);
    return () => setHeaders((h) => h - 1);
  }, []);
  const value = useMemo(() => (enabled ? { register } : null), [enabled, register]);
  return (
    <ModalSpeechContext.Provider value={value}>
      {children}
      {enabled && headers === 0 && (
        <div className="pointer-events-auto fixed right-4 top-4 z-[70] rounded-full bg-card/90 shadow ring-1 ring-border">
          <ModalSpeechButton />
        </div>
      )}
    </ModalSpeechContext.Provider>
  );
}

/**
 * Lecture à voix haute d'une fenêtre qui n'est pas dans `Modal` (dialogues de `DialogHost`).
 * `enabled={false}` : fenêtre muette (ni lecture, ni bouton haut-parleur).
 */
export function SpokenModal({ enabled = true, children }: { enabled?: boolean; children: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  return (
    <ModalSpeechScope target={el} enabled={enabled}>
      <div ref={setEl} className="contents">
        {children}
      </div>
    </ModalSpeechScope>
  );
}

export function Modal({
  label,
  onClose,
  className,
  backdropClose = true,
  speech = true,
  children,
}: {
  /** `false` : fenêtre qui parle déjà elle-même (visite guidée) — pas de lecture ajoutée. */
  speech?: boolean;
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
          {/* L'en-tête est couvert : le haut du voile déplace la fenêtre à sa place. */}
          <div data-tauri-drag-region aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-8" />
          <ModalSpeechScope target={content} enabled={speech}>
            <PanelContainerContext.Provider value={content}>{children}</PanelContainerContext.Provider>
          </ModalSpeechScope>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/*
 * Carte commune des fenêtres (D-62, « style B ») : l'ADN des guides — anneau rose,
 * coins arrondis, pastille d'icône pleine — avec un en-tête sombre. Toute fenêtre
 * s'écrit ainsi :
 *
 *   <Modal label={titre} onClose={fermer} className="p-4">
 *     <ModalCard size="lg">
 *       <ModalHeader icon={Radio} title={titre} subtitle={…} onClose={fermer} />
 *       <ModalBody>…</ModalBody>
 *       <ModalFooter>…</ModalFooter>
 *     </ModalCard>
 *   </Modal>
 *
 * Le bandeau rose plein reste réservé aux guides (visite, guide des voix cloud, coût).
 */

const MODAL_SIZES = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
  "2xl": "max-w-6xl",
  full: "max-w-[min(96vw,90rem)] h-[92vh]",
} as const;

export type ModalSize = keyof typeof MODAL_SIZES;

/** Classes de la carte, pour les fenêtres hors `Modal` (dialogues système). */
export const MODAL_CARD_CLASS =
  "relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-[0_30px_70px_-10px_rgba(0,0,0,0.6)] ring-2 ring-primary";

export function ModalCard({
  size = "md",
  className,
  children,
}: {
  size?: ModalSize;
  className?: string;
  children: ReactNode;
}) {
  return <div className={cn(MODAL_CARD_CLASS, MODAL_SIZES[size], className)}>{children}</div>;
}

export function ModalHeader({
  icon: Icon,
  media,
  eyebrow,
  title,
  subtitle,
  actions,
  onClose,
  closeLabel,
  tone = "default",
  speakTitle = false,
  className,
}: {
  /** `true` : le titre est lu à voix haute (D-66) ; par défaut seuls le sous-titre et le contenu le sont. */
  speakTitle?: boolean;
  /** Petite icône devant le titre (couleur primaire). */
  icon?: LucideIcon;
  /** Pastille sur mesure (mascotte, couleur propre) à la place de `icon`. */
  media?: ReactNode;
  /** Sur-titre court, en petit texte gris. */
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Boutons compacts, avant la croix. */
  actions?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  /** `danger` : pastille rouge (confirmation d'une suppression). */
  tone?: "default" | "danger";
  className?: string;
}) {
  const { t } = useTranslation();
  const speech = useContext(ModalSpeechContext);
  useEffect(() => speech?.register(), [speech]);
  return (
    <div className={cn("flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-muted px-5 py-3.5", className)}>
      {media ??
        (Icon && (
          // Petite icône simple (plus de pastille pleine) : même en-tête sobre que les guides.
          <Icon className={cn("h-5 w-5 shrink-0", tone === "danger" ? "text-destructive" : "text-primary")} />
        ))}
      <div className="min-w-0 flex-1" {...(speakTitle ? { "data-speak-title": "" } : {})}>
        {eyebrow && (
          <p
            // Sur-titre (« Aide », « Nouveautés »…) : jamais lu à voix haute.
            data-no-speech
            className={cn(
              "text-xs",
              tone === "danger" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {eyebrow}
          </p>
        )}
        <h2 className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide">{title}</h2>
        {subtitle && <div className="mt-0.5 text-xs text-muted-foreground">{subtitle}</div>}
      </div>
      {(actions || onClose || speech) && (
        <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {actions}
          {speech && <ModalSpeechButton />}
          {onClose && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onClose}
              aria-label={closeLabel ?? t("coach.close")}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function ModalBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-4", className)}>{children}</div>;
}

/** Pied : actions secondaires à gauche (avant un `<span className="flex-1" />`), principale à droite. */
export function ModalFooter({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      // Barre du bas (boutons, cases « ne plus afficher ») : jamais lue à voix haute (D-66).
      data-no-speech
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-background/40 px-5 py-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
