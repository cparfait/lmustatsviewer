import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  PenLine,
  X,
  XCircle,
} from "lucide-react";
import { ModalBody, ModalCard, ModalFooter, ModalHeader, SpokenModal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDialogStore } from "@/stores/dialogs";
import { cn } from "@/lib/utils";

/**
 * Rendu unique des toasts + modales confirm/prompt pilotés par `stores/dialogs`.
 * Monté une fois dans `App`. Remplace les boîtes natives `alert/confirm/prompt`.
 */
export function DialogHost() {
  const { t } = useTranslation();
  const { toasts, removeToast, confirm, setConfirm, prompt, setPrompt } =
    useDialogStore();

  // ── Prompt : valeur locale + focus auto ──────────────────────────────────
  const [promptValue, setPromptValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Le focus + la sélection sont faits à l'ouverture (`onOpenAutoFocus`).
    if (prompt) setPromptValue(prompt.defaultValue ?? "");
  }, [prompt]);

  // Échap, clic hors de la carte et confinement de Tab / Maj+Tab : gérés par
  // le primitive Radix Dialog. Ces modales s'ouvrent par programme (pas de
  // `Dialog.Trigger`) : Radix ne saurait pas où rendre le focus, on mémorise
  // donc l'élément actif à l'ouverture et on le restaure à la fermeture.
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const rememberFocus = () => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };
  const restoreFocus = (e: Event) => {
    e.preventDefault();
    const el = returnFocusRef.current;
    returnFocusRef.current = null;
    if (el && el.isConnected) el.focus();
  };

  function resolveConfirm(ok: boolean) {
    confirm?.resolve(ok);
    setConfirm(null);
  }
  function resolvePrompt(value: string | null) {
    prompt?.resolve(value);
    setPrompt(null);
  }

  return (
    <>
      {/* ── Toasts ──────────────────────────────────────────────────────── */}
      <div className="pointer-events-none fixed bottom-14 right-4 z-[60] flex w-full max-w-sm flex-col gap-2">
        {toasts.map((toast) => {
          const Icon =
            toast.variant === "success"
              ? CheckCircle2
              : toast.variant === "error"
                ? XCircle
                : Info;
          return (
            <div
              key={toast.id}
              role="status"
              className={cn(
                "pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-card p-3 shadow-lg",
                toast.variant === "success" && "border-success/40",
                toast.variant === "error" && "border-destructive/40",
                toast.variant === "default" && "border-border/60"
              )}
            >
              <Icon
                className={cn(
                  "mt-0.5 h-4 w-4 shrink-0",
                  toast.variant === "success" && "text-success",
                  toast.variant === "error" && "text-destructive",
                  toast.variant === "default" && "text-muted-foreground"
                )}
              />
              <p className="flex-1 text-sm break-words">{toast.message}</p>
              <button
                onClick={() => removeToast(toast.id)}
                className="text-muted-foreground hover:text-foreground"
                aria-label={t("config.cancel")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* ── Confirm ─────────────────────────────────────────────────────── */}
      <DialogPrimitive.Root
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) resolveConfirm(false);
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm" />
          <DialogPrimitive.Content
            className="fixed left-1/2 top-1/2 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 outline-none"
            onCloseAutoFocus={restoreFocus}
            onOpenAutoFocus={(e) => {
              rememberFocus();
              // Action destructive : le focus initial va sur Annuler, jamais sur
              // le bouton qui exécute (Entrée par réflexe ne doit rien détruire).
              if (confirm?.destructive) {
                e.preventDefault();
                cancelRef.current?.focus();
              }
            }}
          >
            {confirm && (
              // Confirmations muettes (demande de Cris, 2026-12-14), sauf l'installation
              // d'un circuit modé, qui demande sa lecture (`speakTitle`).
              <SpokenModal enabled={!!confirm.speakTitle}>
              <ModalCard size="sm">
                <ModalHeader
                  icon={confirm.destructive ? AlertTriangle : Info}
                  tone={confirm.destructive ? "danger" : "default"}
                  speakTitle={confirm.speakTitle}
                  title={
                    <DialogPrimitive.Title asChild>
                      <span>{confirm.title ?? t("config.confirm")}</span>
                    </DialogPrimitive.Title>
                  }
                />
                <ModalBody>
                  <DialogPrimitive.Description className="text-sm text-muted-foreground whitespace-pre-line">
                    {confirm.message}
                  </DialogPrimitive.Description>
                </ModalBody>
                <ModalFooter>
                  <Button
                    ref={cancelRef}
                    variant="outline"
                    size="sm"
                    onClick={() => resolveConfirm(false)}
                  >
                    {confirm.cancelLabel ?? t("config.cancel")}
                  </Button>
                  <Button
                    size="sm"
                    variant={confirm.destructive ? "destructive" : "default"}
                    onClick={() => resolveConfirm(true)}
                  >
                    {confirm.confirmLabel ?? t("config.confirm")}
                  </Button>
                </ModalFooter>
              </ModalCard>
              </SpokenModal>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* ── Prompt ──────────────────────────────────────────────────────── */}
      <DialogPrimitive.Root
        open={!!prompt}
        onOpenChange={(open) => {
          if (!open) resolvePrompt(null);
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm" />
          <DialogPrimitive.Content
            className="fixed left-1/2 top-1/2 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 outline-none"
            onCloseAutoFocus={restoreFocus}
            onOpenAutoFocus={(e) => {
              rememberFocus();
              // Focus + sélection du champ (valeur par défaut remplaçable).
              e.preventDefault();
              requestAnimationFrame(() => inputRef.current?.select());
            }}
            // Sans titre distinct, le message EST le titre : pas de description.
            {...(prompt?.title ? {} : { "aria-describedby": undefined })}
          >
            {prompt && (
              // Saisie d'un texte : muette (demande de Cris, 2026-12-14).
              <>
              <ModalCard size="sm">
                <ModalHeader
                  icon={PenLine}
                  title={
                    <DialogPrimitive.Title asChild>
                      <span>{prompt.title ?? prompt.message}</span>
                    </DialogPrimitive.Title>
                  }
                />
                <ModalBody className="space-y-4">
                  {prompt.title && (
                    <DialogPrimitive.Description className="text-sm text-muted-foreground whitespace-pre-line">
                      {prompt.message}
                    </DialogPrimitive.Description>
                  )}
                  <Input
                    ref={inputRef}
                    value={promptValue}
                    placeholder={prompt.placeholder}
                    aria-label={prompt.title ?? prompt.message}
                    onChange={(e) => setPromptValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && promptValue.trim()) {
                        resolvePrompt(promptValue.trim());
                      }
                    }}
                    className="text-sm"
                  />
                </ModalBody>
                <ModalFooter>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => resolvePrompt(null)}
                  >
                    {prompt.cancelLabel ?? t("config.cancel")}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() =>
                      resolvePrompt(promptValue.trim() ? promptValue.trim() : null)
                    }
                    disabled={!promptValue.trim()}
                  >
                    {prompt.confirmLabel ?? t("config.confirm")}
                  </Button>
                </ModalFooter>
              </ModalCard>
              </>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
