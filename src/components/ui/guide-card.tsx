/**
 * Fenêtre d'aide / tuto d'une seule page, au style des guides (D-62 §5, D-68) : bandeau rose
 * avec pastille d'icône et titre, une phrase d'introduction, puis des points cochés.
 * Lue à voix haute sans le bandeau (D-66) : seuls l'introduction et les points sont dits.
 * Les guides en plusieurs étapes restent dans `CloudVoiceGuide` (`StepGuide`), même gabarit.
 */

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalSpeechSlot } from "@/components/ui/modal";

/** Texte d'aide en lignes : la première est l'introduction, les suivantes les points de la liste. */
export function splitHelp(text: string): { intro: string; points: string[] } {
  const [intro = "", ...points] = text.split("\n").map((l) => l.replace(/^[-•]\s*/, "").trim());
  return { intro, points: points.filter(Boolean) };
}

export function GuideCard({
  icon,
  eyebrow,
  title,
  intro,
  points,
  onClose,
  doneLabel,
  children,
}: {
  icon: ReactNode;
  /** Sur-titre en petites capitales (« Aide », « Étape 1 sur 4 »). */
  eyebrow?: ReactNode;
  title: string;
  intro?: ReactNode;
  points?: ReactNode[];
  onClose: () => void;
  doneLabel?: string;
  /** Contenu ajouté sous les points (alerte, étapes numérotées…). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Modal label={title} onClose={onClose} className="z-[60] bg-black/70 p-4">
      <div
        className="animate-tour-pop-in relative flex max-h-[92vh] w-full max-w-[600px] flex-col rounded-2xl bg-card shadow-[0_30px_70px_-10px_rgba(0,0,0,0.6)] ring-2 ring-primary"
        style={{
          boxShadow:
            "0 0 0 1px rgba(0,0,0,0.35), 0 30px 70px -10px rgba(0,0,0,0.85)",
        }}
      >
        <div className="relative flex min-h-0 flex-col overflow-hidden rounded-2xl">
          {/* ── Bandeau : jamais lu à voix haute, seul le contenu l'est ── */}
          <div className="relative shrink-0 overflow-hidden border-b border-border bg-muted px-5 pb-3.5 pt-3.5 text-foreground">
            <div className="relative flex items-start gap-3 pr-20" data-no-speech>
              <div className="flex h-8 shrink-0 items-center text-primary [&_svg]:h-5 [&_svg]:w-5">
                {icon}
              </div>
              <div className="min-w-0 flex-1 pt-0">
                {eyebrow && (
                  <p className="text-xs text-muted-foreground">{eyebrow}</p>
                )}
                <h2 className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide">{title}</h2>
              </div>
            </div>
            <div className="absolute right-3 top-3 flex items-center gap-1">
              <ModalSpeechSlot className="text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:text-current" />
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label={t("coach.close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* ── Contenu : introduction, points cochés ── */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-4 pt-4">
            {intro && <p className="text-sm leading-relaxed text-foreground/80">{intro}</p>}
            {points && points.length > 0 && (
              <ul className="space-y-1.5">
                {points.map((p, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 rounded-lg border border-border/50 bg-muted/40 px-3 py-2 text-[13px] leading-snug"
                  >
                    <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-primary" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            )}
            {children}
          </div>

          <div data-no-speech className="flex shrink-0 items-center justify-end border-t border-border/60 bg-muted/40 px-4 py-3">
            <Button size="sm" onClick={onClose} className="gap-1.5 px-4">
              {doneLabel ?? t("config.helpClose")}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
