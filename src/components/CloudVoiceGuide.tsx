/**
 * Aide pas à pas de la voix IA en ligne (Configuration › Audio / Voix, bouton
 * « Comment ça marche ? ») : voix locale ou en ligne, phrases dites en direct ou
 * préparées, « Préparer la voix », alertes urgentes, annonces chiffrées, coût.
 * Même présentation que la visite guidée : une étape par écran, flèches et points.
 * Contenu 100 % i18n (`cloudGuide.*`).
 */

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BadgeEuro, Brain, Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, ExternalLink, Gift, Hash, KeyRound, ListChecks, Mic, Radio, ShieldCheck, Siren, Sparkles, Zap, X } from "lucide-react";
import { AiCostTable } from "@/components/AiCostTable";
import { Button } from "@/components/ui/button";
import { Modal, ModalSpeechSlot } from "@/components/ui/modal";
import { DEFAULT_LOCAL_MODEL, localModelAdvice, type LocalModelAdvice, OLLAMA_INSTALL_COMMAND, ollamaModelUrl, ollamaPullCommand } from "@/lib/ai/localModel";
import { isTauri, system } from "@/lib/api";
import { useFreeCoachProvider } from "@/lib/useCoachBilling";
import { openExternal } from "@/lib/openExternal";
import { cn } from "@/lib/utils";

type GuideStep = { key: string; icon: React.ReactNode; points: number; extra?: React.ReactNode; /** Remplace le titre et le texte de l'étape. */ title?: string; desc?: string; /** Remplace le texte de certains points (rang → texte). */ pointText?: Record<number, string>; /** Contenu ajouté sous un point (rang → rendu) ; `active` : l'étape est affichée. */ pointExtra?: Record<number, (active: boolean) => React.ReactNode> };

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
  // Texte et liens du premier point : selon la carte graphique (`CoachGuide`).
  { key: "s2", icon: <Gift className="h-6 w-6" />, points: 3 },
  { key: "cost", icon: <BadgeEuro className="h-6 w-6" />, points: 2, extra: <AiCostTable /> },
  { key: "s3", icon: <KeyRound className="h-6 w-6" />, points: 3 },
  { key: "s4", icon: <ShieldCheck className="h-6 w-6" />, points: 4 },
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

/** Étape « Où faire tourner l'IA ? » : le modèle local conseillé pour la carte de CE PC. */
function useWhereStep(base: GuideStep): GuideStep {
  const { t } = useTranslation();
  const [gpu, setGpu] = useState<{ name: string; bytes: number } | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    // Carte illisible : le conseil général reste affiché.
    system.gpuMemory().then((g) => alive && setGpu(g)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const advice = gpu ? localModelAdvice(gpu.bytes) : null;
  const model = advice?.model ?? DEFAULT_LOCAL_MODEL;
  const key = !advice ? "s2P1" : advice.kind === "fits" ? "s2P1Fits" : advice.kind === "untested" ? "s2P1Untested" : "s2P1Online";
  return {
    ...base,
    pointText: { 1: t(`coachGuide.${key}`, { gpu: gpu?.name, gb: advice?.gb, model }) },
    // Carte trop juste : pas d'étapes pour une installation déconseillée.
    pointExtra: advice?.kind === "online" ? undefined : { 1: (active) => <LocalSetup kind={advice?.kind} model={model} active={active} /> },
  };
}

export function CoachGuide({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  // Coach en local ou gratuit : l'étape des coûts le dit, et présente le tableau comme celui des IA payantes.
  const free = useFreeCoachProvider();
  const where = useWhereStep(COACH_STEPS[1]);
  const steps = COACH_STEPS.map((x) =>
    x.key === where.key ? where
    : x.key === "cost" && free ? { ...x, points: 1, title: t("coachGuide.costTitleFree"), desc: t("coachGuide.costDescFree", { provider: free }) }
    : x,
  );
  return <StepGuide ns="coachGuide" steps={steps} onClose={onClose} hideOption />;
}

export function CloudVoiceGuide({ onClose }: { onClose: () => void }) {
  return <StepGuide ns="cloudGuide" steps={STEPS} onClose={onClose} />;
}

export function EngineerGuide({ onClose }: { onClose: () => void }) {
  return <StepGuide ns="engineerGuide" steps={ENGINEER_STEPS} onClose={onClose} hideOption />;
}

/** Commande à coller dans PowerShell, avec un bouton pour la copier. */
function CommandLine({ text, active }: { text: string; active: boolean }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLElement>(null);
  const copy = () => {
    // Copie refusée : la commande est sélectionnée, prête pour Ctrl+C.
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {
      if (codeRef.current) window.getSelection()?.selectAllChildren(codeRef.current);
    });
  };
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md border border-border bg-background py-1 pl-2.5 pr-1.5" data-no-speech>
      <code ref={codeRef} className="min-w-0 select-text break-words font-mono text-xs">{text}</code>
      <button type="button" onClick={copy} tabIndex={active ? 0 : -1} className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-medium text-primary hover:bg-accent">
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {t(copied ? "coachGuide.copied" : "coachGuide.copy")}
      </button>
    </div>
  );
}

const GUIDE_LINK = "ml-1 inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline";

/** Installer l'IA locale en trois étapes : Ollama, le modèle conseillé, sa commande (demande de Cris). */
function LocalSetup({ kind, model, active }: { kind?: LocalModelAdvice["kind"]; model: string; active: boolean }) {
  const { t } = useTranslation();
  // Étapes du guide empilées : un lien d'une étape cachée ne prend pas le clavier (`active`).
  const link = (url: string, label: string) => (
    <button type="button" onClick={() => openExternal(url)} tabIndex={active ? 0 : -1} className={GUIDE_LINK}>
      <ExternalLink className="h-3 w-3" />
      {label}
    </button>
  );
  const steps = [
    <>
      {t("coachGuide.setup1")} {link("https://ollama.com/download", t("coachGuide.setupDownload"))}
      <CommandLine text={OLLAMA_INSTALL_COMMAND} active={active} />
    </>,
    <>
      {t(kind === "fits" ? "coachGuide.setup2" : kind === "untested" ? "coachGuide.setup2Try" : "coachGuide.setup2Any")}{" "}
      <strong className="font-semibold text-foreground">{model}</strong> {link(ollamaModelUrl(model), t("coachGuide.setupModel"))}
    </>,
    <>
      {t("coachGuide.setup3")}
      <CommandLine text={ollamaPullCommand(model)} active={active} />
    </>,
  ];
  return (
    <ol className="mt-2.5 space-y-2.5">
      {steps.map((body, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{i + 1}</span>
          <div className="min-w-0 flex-1 text-foreground/80 [&_button]:whitespace-nowrap">{body}</div>
        </li>
      ))}
    </ol>
  );
}

/** « Titre\ntexte » : le titre en majuscules, seul sur sa ligne (demande de Cris). Sans saut de ligne : le texte seul. */
function PointText({ text, children }: { text: string; children?: React.ReactNode }) {
  const cut = text.indexOf("\n");
  if (cut < 0) return <span>{text}</span>;
  return (
    <div className="min-w-0 flex-1">
      <p className="font-semibold uppercase tracking-wide">{text.slice(0, cut)}</p>
      <p className="mt-0.5 text-foreground/80">{text.slice(cut + 1)}</p>
      {children}
    </div>
  );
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
        className="animate-tour-pop-in relative w-full max-w-[600px] rounded-2xl bg-card shadow-[0_30px_70px_-10px_rgba(0,0,0,0.6)] ring-2 ring-primary"
        style={{
          boxShadow:
            "0 0 0 1px rgba(0,0,0,0.35), 0 30px 70px -10px rgba(0,0,0,0.85)",
        }}
      >
        <div className="relative overflow-hidden rounded-2xl">
          {/* ── Bandeau : icône, étape, titre, fermer, progression ── */}
          <div className="relative overflow-hidden border-b border-border bg-muted px-5 pb-3 pt-4 text-foreground">
            <div className="grid">
              {STEPS.map((x, n) => (
                <div key={x.key} aria-hidden={n !== step} className={cn("[grid-area:1/1]", n !== step && "invisible")}>
                  {/* Bandeau : non lu, seul le contenu de l'étape l'est (D-66). */}
                  <div className="relative flex items-start gap-3 pr-9" data-no-speech>
                    <div className="flex h-8 shrink-0 items-center text-primary [&_svg]:h-5 [&_svg]:w-5">
                      {x.icon}
                    </div>
                    <div className="min-w-0 flex-1 pt-0">
                      <p className="text-xs text-muted-foreground">
                        {t("tour.stepOf", { n: n + 1, total })}
                      </p>
                      <h2 className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide">{x.title ?? t(`${ns}.${x.key}Title`)}</h2>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <ModalSpeechSlot className="absolute right-14 top-4 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:text-current" />
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
                  className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= step ? "bg-primary" : "bg-muted hover:bg-muted-foreground/40")}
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
                <p className="text-sm leading-relaxed text-foreground/80">{x.desc ?? t(`${ns}.${x.key}Desc`)}</p>
                {x.extra}
                <ul className="space-y-1.5">
                  {Array.from({ length: x.points }, (_, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 rounded-lg border border-border/50 bg-muted/40 px-3 py-2 text-[13px] leading-snug"
                    >
                      <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-primary" />
                      <PointText text={x.pointText?.[i + 1] ?? t(`${ns}.${x.key}P${i + 1}`)}>{x.pointExtra?.[i + 1]?.(n === step)}</PointText>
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
              <Button size="sm" onClick={() => (last ? onClose() : setStep((n) => n + 1))} className="gap-1.5 px-4">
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
