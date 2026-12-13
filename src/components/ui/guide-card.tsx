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
        className="animate-tour-pop-in relative flex max-h-[92vh] w-full max-w-[600px] flex-col rounded-2xl bg-card ring-2 ring-primary/80"
        style={{
          boxShadow:
            "0 0 0 6px color-mix(in oklab, var(--color-primary) 18%, transparent), 0 0 48px 4px color-mix(in oklab, var(--color-primary) 35%, transparent), 0 25px 50px -12px rgba(0,0,0,0.6)",
        }}
      >
        <div className="relative flex min-h-0 flex-col overflow-hidden rounded-2xl">
          {/* ── Bandeau : jamais lu à voix haute, seul le contenu l'est ── */}
          <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-primary via-primary to-primary/70 px-5 pb-4 pt-4 text-primary-foreground">
            <div className="pointer-events-none absolute -right-4 -top-6 rotate-12 opacity-[0.12] [&_svg]:h-32 [&_svg]:w-32" aria-hidden>
              {icon}
            </div>
            <div className="relative flex items-start gap-3 pr-20" data-no-speech>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 shadow-inner ring-1 ring-white/30 [&_svg]:h-6 [&_svg]:w-6">
                {icon}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                {eyebrow && (
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-foreground/75">{eyebrow}</p>
                )}
                <h2 className="text-lg font-bold leading-snug">{title}</h2>
              </div>
            </div>
            <div className="absolute right-3 top-3 flex items-center gap-1">
              <ModalSpeechSlot className="text-primary-foreground/85 hover:bg-white/15 hover:text-primary-foreground [&_svg]:text-current" />
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-primary-foreground/85 transition-colors hover:bg-white/15 hover:text-primary-foreground"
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
            <Button size="sm" onClick={onClose} className="gap-1.5 px-4 shadow-md shadow-primary/25">
              {doneLabel ?? t("config.helpClose")}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
