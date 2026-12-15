/**
 * GuidedTour — visite guidée de l'application, sur l'app réelle.
 *
 * Chaque étape ouvre sa page, entoure l'élément dont elle parle (entrée du menu,
 * bouton…) — le reste de l'écran est assombri — et pose la bulle d'explication à
 * côté, avec une flèche. Élément introuvable (module masqué, fenêtre trop étroite) :
 * bulle au centre, comme avant. Les éléments visés portent un attribut `data-tour`.
 *
 * Ouverte automatiquement après la première configuration (Onboarding), après chaque mise à jour (`WhatsNewHost`) et
 * relançable depuis la modale d'aide « ? » du header. Contenu 100 % i18n
 * (`tour.*`). L'état d'ouverture vit dans `stores/tour.ts`.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Flag,
  Fuel,
  Gauge,
  LayoutGrid,
  List,
  Mic,
  Radio,
  Rocket,
  Settings,
  Trophy,
  User,
  Volume2,
  VolumeX,
  Warehouse,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { TourGuide, TOUR_GUIDE_RATIO } from "@/components/TourGuide";
import { narrate, setTourVoiceEnabled, stopNarration, tourVoiceEnabled } from "@/lib/tourNarration";
import { onSpeechEvent } from "@/lib/voice";
import { useTourStore } from "@/stores/tour";
import { useAppStore } from "@/stores/app";
import { isTauri } from "@/lib/api";
import { useVoiceChoice } from "@/lib/useVoiceChoice";
import { ninaVoiceFor, type VoicePersona } from "@/lib/voicePersona";
import { visibleMainMenu, type MainMenuKey } from "@/lib/mainMenu";
import { loadTourRecording, TOUR_BUNDLED_CLIPS, type TourSlideKey } from "@/lib/onboardingNarration";

interface Slide {
  /** Préfixe des clés i18n (`tour.<key>Title`, `<key>Desc`, `<key>P1…`). */
  key: TourSlideKey;
  icon: React.ReactNode;
  points: number;
  /** Page à ouvrir pour l'étape (rien = on reste où l'on est). */
  route?: string;
  /** Valeur `data-tour` de l'élément à entourer. */
  target?: string;
}

const MENU_ICONS: Record<MainMenuKey, typeof Compass> = {
  profile: User, records: Trophy, sessions: List, community: Gauge, setups: Warehouse,
  live: Radio, overlays: LayoutGrid, telemetry: Activity, coach: Brain, strategy: Fuel, config: Settings,
};

/** Marge autour de l'élément entouré (px). */
const PAD = 6;
const CARD_W = 620;
/** Hauteur estimée de la bulle (choix au-dessus / au-dessous de l'élément). */
const CARD_H = 400;
/** Le pilote qui présente : hauteur, largeur (proportions de l'image) et écart à la bulle (px). */
const GUIDE_H = 280;
const GUIDE_W = Math.round(GUIDE_H * TOUR_GUIDE_RATIO);
const GUIDE_GAP = 18;

interface Box {
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

/** Position de l'élément visé, suivie au redimensionnement et au défilement. */
function useTargetBox(target: string | undefined, key: string): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    if (!target) {
      setBox(null);
      return;
    }
    let raf = 0;
    let tries = 0;
    let revealed = false;
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
      if (el && (target === "config-radio" || target.startsWith("nav-")) && !revealed) {
        revealed = true;
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      const r = el?.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        setBox({ top: r.top, bottom: r.bottom, left: r.left, width: r.width, height: r.height });
      } else if (tries++ < 30) {
        // La page vient peut-être d'être ouverte : on réessaie quelques images.
        raf = requestAnimationFrame(measure);
      } else {
        setBox(null);
      }
    };
    measure();
    const onChange = () => {
      tries = 0;
      measure();
    };
    window.addEventListener("resize", onChange);
    window.addEventListener("scroll", onChange, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onChange);
      window.removeEventListener("scroll", onChange, true);
    };
  }, [target, key]);
  return box;
}

/**
 * Page de l'étape affichée ? Le temps qu'elle se charge, on verrait la page précédente puis un
 * tableau de chargement : la visite garde son voile jusque-là (2,5 s au plus).
 */
function usePageReady(open: boolean, route: string | undefined, pathname: string): boolean {
  const [readyRoute, setReadyRoute] = useState<string>();
  const shown = useRef(pathname);
  shown.current = pathname;
  useLayoutEffect(() => {
    if (!open || !route) return;
    const path = route.split("?")[0];
    const ok = () => shown.current === path && !document.querySelector("[data-page-skeleton]");
    if (ok()) {
      setReadyRoute(route);
      return;
    }
    const start = Date.now();
    let calm = 0;
    const id = setInterval(() => {
      // Deux relevés d'affilée : certaines pages montrent leur propre chargement juste après.
      calm = ok() ? calm + 1 : 0;
      if (calm < 2 && Date.now() - start < 2500) return;
      clearInterval(id);
      setReadyRoute(route);
    }, 60);
    return () => clearInterval(id);
  }, [open, route]);
  return !route || readyRoute === route;
}

/**
 * Qui présente : Nina si elle est choisie et installée (sa voix lit alors la visite), sinon
 * Derek et ses pistes enregistrées. `null` le temps de le savoir.
 */
function useTourGuide(open: boolean, lang: string): VoicePersona | null {
  const { choice } = useVoiceChoice();
  const [who, setWho] = useState<VoicePersona | null>(null);
  useEffect(() => {
    if (!open) return;
    if (choice !== "nina" || !isTauri()) {
      setWho("derek");
      return;
    }
    let alive = true;
    setWho(null);
    invoke<{ id: string }[]>("tts_list_voices")
      .then((v) => alive && setWho(v.some((x) => x.id === ninaVoiceFor(lang)) ? "nina" : "derek"))
      .catch(() => alive && setWho("derek"));
    return () => {
      alive = false;
    };
  }, [open, choice, lang]);
  return who;
}

export function GuidedTour() {
  const { t, i18n } = useTranslation();
  const open = useTourStore((s) => s.open);
  const welcome = useTourStore((s) => s.welcome);
  const setHeaderTarget = useTourStore((s) => s.setHeaderTarget);
  const [stepIndex, setStep] = useState(0);
  const [voiceOn, setVoiceOn] = useState(tourVoiceEnabled);
  const menuModules = useAppStore((s) => s.menuModules);
  const coachEnabled = useAppStore((s) => s.aiCoachEnabled);
  const navigate = useNavigate();
  const location = useLocation();
  const slides: Slide[] = [
    { key: "welcome", icon: <Compass className="h-5 w-5" />, points: 3 },
    ...visibleMainMenu(menuModules, coachEnabled).map(({ key, to }): Slide => {
      const Icon = MENU_ICONS[key];
      return {
        key,
        icon: <Icon className="h-5 w-5" />,
        points: key === "setups" ? 4 : 3,
        // Live ouvre une fenêtre sans la barre de menu de la visite.
        route: key === "live" ? undefined : to,
        target: `nav-${key}`,
      };
    }),
    { key: "spotter", icon: <Mic className="h-5 w-5" />, points: 3, route: "/config?cat=radio", target: "config-radio" },
    { key: "play", icon: <Rocket className="h-5 w-5" />, points: 2, target: "play" },
    { key: "finish", icon: <Flag className="h-5 w-5" />, points: 3, route: "/", target: "help" },
  ];
  const total = slides.length;
  const step = Math.min(stepIndex, total - 1);
  const slide = slides[step];
  // Après une mise à jour sans fenêtre des nouveautés, le premier écran souhaite la bienvenue : il ne compte pas comme étape.
  const lead = welcome ? 1 : 0;
  const onWelcome = welcome && step === 0;
  const title = onWelcome ? t("onboarding.welcome") : t(`tour.${slide.key}Title`);
  // Quitter en route ramène sur Records, comme la dernière étape : « Passer » à l'étape
  // Classements laissait sur Classements. À la première étape, aucune page n'a été ouverte.
  const close = () => {
    useTourStore.getState().setOpen(false);
    if (step > 0) navigate("/");
    // Sinon la réouverture ouvrait un instant la page de l'étape quittée.
    setStep(0);
  };

  // Live et le lanceur sont présentés depuis la barre du haut de la page actuelle.
  useLayoutEffect(() => {
    if (!open || (slide.key !== "live" && slide.key !== "play")) return;
    setHeaderTarget(slide.key);
    return () => setHeaderTarget(null);
  }, [open, slide.key, setHeaderTarget]);

  const guide = useTourGuide(open, i18n.language || "en");
  const pageReady = usePageReady(open, slide.route, location.pathname);

  // Voix off : chaque étape lit son texte parlé (`tour.<key>Voice`), après un court
  // délai pour laisser la page s'ouvrir ; changer d'étape coupe la phrase en cours.
  useEffect(() => {
    if (!open || !voiceOn || !guide) return;
    const key = slide.key;
    const lang = i18n.language;
    const clip = TOUR_BUNDLED_CLIPS[key];
    const request = new AbortController();
    const id = setTimeout(async () => {
      const voice = t(`tour.${key}Voice`);
      // Nina lit avec sa voix, installée sur le PC ; les pistes livrées sont celles de Derek
      // (sans la bienvenue, seulement affichée : un texte différent rendrait la piste périmée).
      const text = onWelcome && guide === "nina" ? `${t("onboarding.welcome")}. ${voice}` : voice;
      const recording = guide === "nina" ? undefined : await loadTourRecording(clip, lang, text, request.signal);
      if (!request.signal.aborted) narrate(text, lang, recording);
    }, 350);
    return () => {
      request.abort();
      clearTimeout(id);
      stopNarration();
    };
  }, [open, slide.key, onWelcome, voiceOn, guide, i18n.language, t]);

  const toggleVoice = () => {
    const on = !voiceOn;
    setTourVoiceEnabled(on);
    setVoiceOn(on);
  };

  // Repart de la première étape à chaque ouverture.
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setStep((s) => Math.min(s + 1, total - 1));
      if (e.key === "ArrowLeft") setStep((s) => Math.max(s - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, total]);

  // Ouvre la page de l'étape (le décor change avec l'explication).
  useEffect(() => {
    if (!open || !slide.route) return;
    if (location.pathname + location.search !== slide.route) navigate(slide.route);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement au changement d'étape
  }, [open, slide.route]);

  const box = useTargetBox(open ? slide.target : undefined, `${step}:${location.pathname}`);

  // La voix parle-t-elle ? (égaliseur animé dans le bouton haut-parleur)
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!open) return;
    return onSpeechEvent((e) => setSpeaking(e.type === "start"));
  }, [open]);

  if (!open) return null;

  const isLast = step === total - 1;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const cardW = Math.min(CARD_W, vw - 24);
  const gap = PAD + 14;
  const spaceBelow = box ? vh - box.bottom - gap - 12 : 0;
  const spaceAbove = box ? box.top - gap - 12 : 0;
  const anchor = box && Math.max(spaceBelow, spaceAbove) >= 260 ? box : null;

  // Bulle près de l'élément si elle tient dans l'écran, sinon au centre. Le pilote se tient
  // à gauche de la bulle s'il y a la place, sinon à droite (retourné, il regarde toujours la
  // bulle) ; fenêtre trop étroite : il s'efface.
  const guideRoom = GUIDE_W + GUIDE_GAP;
  let guideSide: "left" | "right" | null = null;
  let cardStyle: React.CSSProperties;
  let maxHeight: number | string = "calc(100dvh - 24px)";
  let arrowLeft = 0;
  let below = true;
  if (anchor) {
    const center = anchor.left + anchor.width / 2;
    const left = Math.max(12, Math.min(vw - cardW - 12, center - cardW / 2));
    below = spaceBelow >= CARD_H || spaceBelow >= spaceAbove;
    maxHeight = below ? spaceBelow : spaceAbove;
    cardStyle = below
      ? { position: "fixed", top: anchor.bottom + gap, left, width: cardW }
      : { position: "fixed", bottom: vh - anchor.top + gap, left, width: cardW };
    arrowLeft = Math.max(20, Math.min(cardW - 20, center - left));
    if (left >= guideRoom + 12) guideSide = "left";
    else if (vw - left - cardW >= guideRoom + 12) guideSide = "right";
  } else {
    // Bulle centrée : pilote et bulle centrés ensemble (bulle un peu plus étroite au besoin).
    const narrowed = Math.min(720, vw - 24 - guideRoom);
    if (narrowed >= 460) guideSide = "left";
    const width = guideSide ? narrowed : Math.min(720, vw - 24);
    const left = (vw - width + (guideSide ? guideRoom : 0)) / 2;
    cardStyle = { position: "fixed", top: "50%", left, transform: "translateY(-50%)", width };
  }
  const talking = voiceOn && speaking;

  return (
    // Un clic à côté de la bulle ne ferme PAS la visite (fermeture accidentelle) : le
    // voile absorbe le clic. On quitte par « Passer », la croix, Échap ou la fin.
    // Coquille commune (Radix) : Tab confiné à la bulle, focus rendu à la fermeture. Le
    // voile de la coquille est rendu transparent : c'est la découpe ci-dessous qui assombrit.
    <Modal
      label={title}
      onClose={() => close()}
      backdropClose={false}
      // La visite a déjà sa voix et son propre bouton haut-parleur.
      speech={false}
      className="z-[60] block bg-transparent backdrop-blur-none"
    >
      {/* Voile flou : bulle au centre, ou page de l'étape pas encore affichée. Arrive d'un coup, part en fondu. */}
      <div
        className={cn(
          "fixed inset-0 bg-black/70 backdrop-blur-sm",
          box && pageReady && "invisible opacity-0 transition-all duration-200",
        )}
      />
      {box && pageReady && (
        // Découpe : tout est assombri sauf l'élément, entouré d'un anneau qui pulse.
        <div
          className="pointer-events-none fixed rounded-lg ring-2 ring-primary transition-all duration-300"
          style={{
            top: box.top - PAD,
            left: box.left - PAD,
            width: box.width + PAD * 2,
            height: box.height + PAD * 2,
            boxShadow:
              "0 0 0 9999px rgba(0,0,0,0.62), 0 0 24px 4px color-mix(in oklab, var(--color-primary) 55%, transparent)",
          }}
        >
          <span className="absolute inset-0 animate-ping rounded-lg ring-2 ring-primary/60" />
        </div>
      )}

      <div style={cardStyle}>
        {guideSide && guide && (
          <TourGuide
            who={guide}
            talking={talking}
            facing={guideSide === "left" ? "right" : "left"}
            className="animate-tour-guide-in absolute bottom-0"
            style={{
              height: GUIDE_H,
              width: GUIDE_W,
              [guideSide === "left" ? "right" : "left"]: `calc(100% + ${GUIDE_GAP}px)`,
            }}
          />
        )}
        <div
          // Liseré + halo à la couleur de l'app : la bulle se détache aussi en thème sombre.
          className="animate-tour-pop-in relative rounded-2xl bg-card shadow-[0_30px_70px_-10px_rgba(0,0,0,0.6)] ring-2 ring-primary"
          style={{
            boxShadow:
              "0 0 0 1px rgba(0,0,0,0.35), 0 30px 70px -10px rgba(0,0,0,0.85)",
          }}
        >
          {/* Flèche vers l'élément entouré (fond de l'en-tête, ou du pied si la bulle est au-dessus). */}
          {anchor && (
            <span
              className={cn(
                "absolute z-0 h-3.5 w-3.5 rotate-45",
                below ? "-top-[8px] border-l-2 border-t-2 border-primary bg-muted" : "-bottom-[8px] border-b-2 border-r-2 border-primary bg-muted",
              )}
              style={{ left: arrowLeft - 7 }}
            />
          )}

          {/* Queue de la bulle vers la bouche du pilote. */}
          {guideSide && (
            <span
              className={cn(
                "absolute z-0 h-4 w-4 rotate-45 bg-card",
                guideSide === "left"
                  ? "-left-[9px] border-b-2 border-l-2 border-primary"
                  : "-right-[9px] border-r-2 border-t-2 border-primary",
              )}
              style={{ top: `max(24px, calc(100% - ${Math.round(GUIDE_H * 0.62)}px))` }}
            />
          )}

          <div className="relative flex flex-col overflow-hidden rounded-2xl" style={{ maxHeight }}>
            {/* ── Bandeau : icône, étape, titre, voix, fermer ───────────────── */}
            <div className="relative shrink-0 overflow-hidden border-b border-border bg-muted px-4 pb-3.5 pt-4 text-foreground sm:px-6">
              <div className="relative flex items-start gap-3">
                <div className="flex h-8 shrink-0 items-center text-primary [&_svg]:h-5 [&_svg]:w-5">
                  {slide.icon}
                </div>
                <div className="min-w-0 flex-1 pt-0">
                  <p className="text-xs text-muted-foreground">
                    {onWelcome ? t("whatsNew.kicker") : t("tour.stepOf", { n: step + 1 - lead, total: total - lead })}
                  </p>
                  <h2 id="tour-title" className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide">
                    {title}
                  </h2>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={toggleVoice}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    aria-label={voiceOn ? t("tour.voiceOn") : t("tour.voiceOff")}
                    aria-pressed={voiceOn}
                    title={voiceOn ? t("tour.voiceOn") : t("tour.voiceOff")}
                  >
                    {voiceOn && speaking ? (
                      <span className="flex h-4 items-end gap-[3px]" aria-hidden>
                        {[0, 0.15, 0.3, 0.1].map((d, i) => (
                          <span
                            key={i}
                            className="animate-tour-eq h-full w-[3px] rounded-full bg-current"
                            style={{ animationDelay: `${d}s` }}
                          />
                        ))}
                      </span>
                    ) : voiceOn ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => close()}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    aria-label={t("tour.skip")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Progression : un segment par étape, cliquable. */}
              <div className="relative mt-3 flex gap-1">
                {!onWelcome && slides.map((s, i) => i >= lead && (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setStep(i)}
                    aria-label={t("tour.stepOf", { n: i + 1 - lead, total: total - lead })}
                    aria-current={i === step ? "step" : undefined}
                    className={cn(
                      "h-1.5 flex-1 rounded-full transition-colors",
                      i <= step ? "bg-primary" : "bg-muted hover:bg-muted-foreground/40",
                    )}
                  />
                ))}
              </div>
            </div>

            {/* ── Contenu de l'étape (transition à chaque changement) ───────── */}
            <div key={step} className="animate-tour-step-in min-h-0 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
              <p className="text-base leading-relaxed text-foreground">{t(`tour.${slide.key}Desc`)}</p>
              <ul className="space-y-2">
                {Array.from({ length: slide.points }, (_, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 rounded-lg border border-border/50 bg-muted/40 px-3 py-2.5 text-[15px] leading-relaxed"
                  >
                    <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-primary" />
                    <span>{t(`tour.${slide.key}P${i + 1}`)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* ── Pied : passer, raccourcis, précédent / suivant ────────────── */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/60 bg-muted/40 px-4 py-3 sm:px-6">
              <Button variant="ghost" size="sm" onClick={() => close()} className="text-muted-foreground">
                {t("tour.skip")}
              </Button>
              <span className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex" aria-hidden>
                <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">←</kbd>
                <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">→</kbd>
                <span className="mx-0.5">·</span>
                <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd>
              </span>
              <div className="flex items-center gap-1.5">
                {step > 0 && (
                  <Button variant="outline" size="sm" onClick={() => setStep(step - 1)} aria-label={t("tour.back")}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  size="default"
                  // Focus de départ sur « Suivant » (sinon Radix prend le premier bouton : la voix).
                  autoFocus
                  onClick={() => (isLast ? close() : setStep(step + 1))}
                  className="gap-1.5 px-4"
                >
                  {isLast ? t("tour.start") : t("tour.next")}
                  {isLast ? <Rocket className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
