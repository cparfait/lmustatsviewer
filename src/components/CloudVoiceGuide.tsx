/**
 * Aide pas à pas de la voix IA en ligne (Configuration › Audio / Voix, bouton
 * « Comment ça marche ? ») : voix locale ou en ligne, phrases dites en direct ou
 * préparées, « Préparer la voix », alertes urgentes, annonces chiffrées, coût.
 * Même présentation que la visite guidée : une étape par écran, flèches et points.
 * Contenu 100 % i18n (`cloudGuide.*`).
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BadgeEuro, Brain, CheckCircle2, ChevronLeft, ChevronRight, Gift, Hash, KeyRound, ListChecks, Mic, Radio, ShieldCheck, Siren, Sparkles, Zap, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalSpeechSlot } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

type GuideStep = { key: string; icon: React.ReactNode; points: number };

const STEPS: GuideStep[] = [
  { key: "s1", icon: <Sparkles className="h-6 w-6" />, points: 4 },
  { key: "s2", icon: <Radio className="h-6 w-6" />, points: 2 },
  { key: "s3", icon: <Zap className="h-6 w-6" />, points: 4 },
  { key: "s4", icon: <Siren className="h-6 w-6" />, points: 3 },
  { key: "s5", icon: <Hash className="h-6 w-6" />, points: 2 },
  { key: "s6", icon: <BadgeEuro className="h-6 w-6" />, points: 3 },
];

/** Aide de l'ingénieur radio, ouverte quand on l'active (`engineerGuide.*`). */
const ENGINEER_STEPS: GuideStep[] = [
  { key: "s1", icon: <Radio className="h-6 w-6" />, points: 3 },
  { key: "s2", icon: <Sparkles className="h-6 w-6" />, points: 2 },
  { key: "s3", icon: <ListChecks className="h-6 w-6" />, points: 3 },
  { key: "s4", icon: <Mic className="h-6 w-6" />, points: 2 },
];

/** Aide du Coach IA, ouverte quand on l'active ou par « Comment ça marche ? » (`coachGuide.*`). */
const COACH_STEPS: GuideStep[] = [
  { key: "s1", icon: <Brain className="h-6 w-6" />, points: 3 },
  { key: "s2", icon: <Gift className="h-6 w-6" />, points: 3 },
  { key: "s3", icon: <KeyRound className="h-6 w-6" />, points: 3 },
  { key: "s4", icon: <ShieldCheck className="h-6 w-6" />, points: 3 },
];

/*
 * Guides ouverts tout seuls à l'activation (Coach IA, ingénieur) : une case « Ne plus afficher
 * à l'activation » les coupe, pour qui allume et éteint souvent. « Comment ça marche ? » les
 * ouvre toujours.
 */
const HIDE_ON_ENABLE_KEY = "guide.hideOnEnable";

function hiddenGuides(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(HIDE_ON_ENABLE_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** `true` si le guide `ns` doit s'ouvrir à l'activation de sa fonction. */
export function showGuideOnEnable(ns: "coachGuide" | "engineerGuide"): boolean {
  return !hiddenGuides().includes(ns);
}

function setGuideHidden(ns: string, hidden: boolean) {
  const rest = hiddenGuides().filter((x) => x !== ns);
  localStorage.setItem(HIDE_ON_ENABLE_KEY, JSON.stringify(hidden ? [...rest, ns] : rest));
}

export function CoachGuide({ onClose }: { onClose: () => void }) {
  return <StepGuide ns="coachGuide" steps={COACH_STEPS} onClose={onClose} hideOption />;
}

export function CloudVoiceGuide({ onClose }: { onClose: () => void }) {
  return <StepGuide ns="cloudGuide" steps={STEPS} onClose={onClose} />;
}

export function EngineerGuide({ onClose }: { onClose: () => void }) {
  return <StepGuide ns="engineerGuide" steps={ENGINEER_STEPS} onClose={onClose} hideOption />;
}

function StepGuide({
  ns,
  steps: STEPS,
  onClose,
  hideOption = false,
}: {
  ns: string;
  steps: GuideStep[];
  onClose: () => void;
  /** Case « Ne plus afficher à l'activation » dans le pied. */
  hideOption?: boolean;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const [hidden, setHidden] = useState(() => hiddenGuides().includes(ns));
  const last = step === STEPS.length - 1;
  const total = STEPS.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setStep((n) => Math.min(n + 1, STEPS.length - 1));
      if (e.key === "ArrowLeft") setStep((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [STEPS.length]);

  // Même présentation que la visite guidée (`GuidedTour`) : bandeau orange avec icône, étape et
  // barre de progression, points cochés, pied avec raccourcis. Toutes les étapes sont empilées
  // dans la même case de grille (une seule visible) : la fenêtre ne change pas de taille.
  return (
    // Comme la visite : un clic à côté ne ferme pas (fermeture accidentelle).
    <Modal label={t(`${ns}.title`)} onClose={onClose} backdropClose={false} className="z-[60] bg-black/70 p-4">
      <div
        className="animate-tour-pop-in relative w-full max-w-[600px] rounded-2xl bg-card ring-2 ring-primary/80"
        style={{
          boxShadow:
            "0 0 0 6px color-mix(in oklab, var(--color-primary) 18%, transparent), 0 0 48px 4px color-mix(in oklab, var(--color-primary) 35%, transparent), 0 25px 50px -12px rgba(0,0,0,0.6)",
        }}
      >
        <div className="relative overflow-hidden rounded-2xl">
          {/* ── Bandeau : icône, étape, titre, fermer, progression ── */}
          <div className="relative overflow-hidden bg-gradient-to-br from-primary via-primary to-primary/70 px-5 pb-3 pt-4 text-primary-foreground">
            <div className="grid">
              {STEPS.map((x, n) => (
                <div key={x.key} aria-hidden={n !== step} className={cn("[grid-area:1/1]", n !== step && "invisible")}>
                  {/* Grande icône décorative, en filigrane. */}
                  <div className="pointer-events-none absolute -right-4 -top-6 rotate-12 opacity-[0.12] [&_svg]:h-32 [&_svg]:w-32">
                    {x.icon}
                  </div>
                  {/* Bandeau : non lu, seul le contenu de l'étape l'est (D-66). */}
                  <div className="relative flex items-start gap-3 pr-9" data-no-speech>
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 shadow-inner ring-1 ring-white/30 [&_svg]:h-6 [&_svg]:w-6">
                      {x.icon}
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-foreground/75">
                        {t("tour.stepOf", { n: n + 1, total })}
                      </p>
                      <h2 className="text-lg font-bold leading-snug">{t(`${ns}.${x.key}Title`)}</h2>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <ModalSpeechSlot className="absolute right-14 top-4 text-primary-foreground/85 hover:bg-white/15 hover:text-primary-foreground [&_svg]:text-current" />
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-primary-foreground/85 transition-colors hover:bg-white/15 hover:text-primary-foreground"
              aria-label={t("tour.skip")}
            >
              <X className="h-4 w-4" />
            </button>

            {/* Progression : un segment par étape, cliquable. */}
            <div className="relative mt-3 flex gap-1">
              {STEPS.map((x, i) => (
                <button
                  key={x.key}
                  type="button"
                  onClick={() => setStep(i)}
                  aria-label={t("tour.stepOf", { n: i + 1, total })}
                  aria-current={i === step ? "step" : undefined}
                  className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= step ? "bg-white" : "bg-white/25 hover:bg-white/45")}
                />
              ))}
            </div>
          </div>

          {/* ── Contenu de l'étape ── */}
          <div className="grid">
            {STEPS.map((x, n) => (
              <div
                key={x.key}
                aria-hidden={n !== step}
                className={cn("space-y-3 px-5 pb-4 pt-4 [grid-area:1/1]", n !== step ? "invisible" : "animate-tour-step-in")}
              >
                <p className="text-sm leading-relaxed text-foreground/80">{t(`${ns}.${x.key}Desc`)}</p>
                <ul className="space-y-1.5">
                  {Array.from({ length: x.points }, (_, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 rounded-lg border border-border/50 bg-muted/40 px-3 py-2 text-[13px] leading-snug"
                    >
                      <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-primary" />
                      <span>{t(`${ns}.${x.key}P${i + 1}`)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* ── Pied : passer, raccourcis, précédent / suivant ── */}
          {/* Barre du bas : jamais lue à voix haute (D-66). */}
          <div data-no-speech className="flex items-center justify-between gap-2 border-t border-border/60 bg-muted/40 px-4 py-3">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={onClose} className="text-muted-foreground">
                {t("tour.skip")}
              </Button>
              {hideOption && (
                <label className="flex cursor-pointer select-none items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-primary"
                    checked={hidden}
                    onChange={(e) => {
                      setHidden(e.target.checked);
                      setGuideHidden(ns, e.target.checked);
                    }}
                  />
                  {t("guide.hideOnEnable")}
                </label>
              )}
            </div>
            <span className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex" aria-hidden>
              <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">←</kbd>
              <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">→</kbd>
              <span className="mx-0.5">·</span>
              <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd>
            </span>
            <div className="flex items-center gap-1.5">
              {step > 0 && (
                <Button variant="outline" size="sm" onClick={() => setStep((n) => n - 1)} aria-label={t("tour.back")}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              )}
              <Button size="sm" onClick={() => (last ? onClose() : setStep((n) => n + 1))} className="gap-1.5 px-4 shadow-md shadow-primary/25">
                {last ? t(`${ns}.done`) : t("tour.next")}
                {!last && <ChevronRight className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
