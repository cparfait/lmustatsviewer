/**
 * HelpModal — aide in-app accessible via le « ? » du header.
 *
 * Deux colonnes : à gauche les raccourcis clavier globaux (valeurs réelles du store,
 * pas les défauts), regroupés par fonction et dessinés en touches de clavier ; à droite
 * les prérequis de chaque fonction, chaque ligne entière menant à l'écran qui les règle.
 * En tête : visite guidée, notes de version, Discord.
 * Contenu 100 % i18n (`help.*`). Les libellés « Fonction — détail (précision) » sont
 * découpés à l'affichage (même forme dans les 5 langues) : fonction en titre, détail
 * en clair, précision entre parenthèses en pastille.
 *
 * Rendue dans `document.body` (portail) : l'en-tête qui l'ouvre a un flou d'arrière-plan,
 * qui sert de cadre aux éléments `fixed` — rendue sur place, la fenêtre se calait sur
 * l'en-tête (coupée en haut à gauche) au lieu de l'écran.
 */

import { useEffect } from "react";
import type { ComponentType } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Bot,
  ChevronRight,
  Glasses,
  Keyboard,
  Layers,
  ListChecks,
  Mic,
  PlayCircle,
  Radio,
  ScrollText,
  Settings2,
  Trophy,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/app";
import { useTourStore } from "@/stores/tour";
import { DiscordIcon } from "@/components/DiscordIcon";
import { DISCORD_URL } from "@/lib/links";

type Icon = ComponentType<{ className?: string }>;

/** « Fonction — détail (précision) » → ses trois morceaux (les deux derniers facultatifs). */
function splitLabel(label: string): { head: string; detail: string; hint: string } {
  const sep = label.indexOf(" — ");
  const head = sep >= 0 ? label.slice(0, sep) : label;
  let detail = sep >= 0 ? label.slice(sep + 3) : "";
  let hint = "";
  const m = detail.match(/^(.*\S)\s*\(([^)]+)\)$/);
  if (m) {
    detail = m[1];
    hint = m[2];
  }
  return { head, detail, hint };
}

/** Un raccourci dessiné touche par touche (« Alt+S » → [Alt] [S]). */
function Keys({ combo }: { combo: string }) {
  const keys = combo
    .split("+")
    .map((k) => k.trim())
    .filter(Boolean);
  return (
    <span className="flex shrink-0 items-center gap-1">
      {keys.map((k, i) => (
        <kbd
          key={`${k}-${i}`}
          className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-b-2 border-border bg-background px-1.5 font-sans text-[11px] font-semibold leading-none text-foreground shadow-sm"
        >
          {k}
        </kbd>
      ))}
    </span>
  );
}

function Pill({ children }: { children: string }) {
  return (
    <span className="shrink-0 rounded-full border border-border/70 px-1.5 py-px text-[10px] font-medium leading-4 text-muted-foreground">
      {children}
    </span>
  );
}

export function HelpModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const spotterKeyStatus = useAppStore((s) => s.spotterKeyStatus);
  const spotterKeyMute = useAppStore((s) => s.spotterKeyMute);
  const spotterKeyRepeat = useAppStore((s) => s.spotterKeyRepeat);
  const spotterKeyTalk = useAppStore((s) => s.spotterKeyTalk);
  const spotterKeyCoach = useAppStore((s) => s.spotterKeyCoach);
  const overlayToggleKey = useAppStore((s) => s.overlayToggleKey);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shortcuts: { label: string; value: string; icon: Icon }[] = [
    { label: t("help.shortcutStatus"), value: spotterKeyStatus, icon: Radio },
    { label: t("help.shortcutMute"), value: spotterKeyMute, icon: Radio },
    { label: t("help.shortcutRepeat"), value: spotterKeyRepeat, icon: Radio },
    { label: t("help.shortcutTalk"), value: spotterKeyTalk, icon: Radio },
    { label: t("help.shortcutCoach"), value: spotterKeyCoach, icon: Bot },
    { label: t("help.shortcutOverlay"), value: overlayToggleKey, icon: Layers },
  ];

  // Regroupe les raccourcis par fonction (« Spotter », « Coach IA », « Overlays »),
  // dans l'ordre d'apparition.
  const groups: { head: string; icon: Icon; rows: { detail: string; hint: string; value: string }[] }[] = [];
  for (const s of shortcuts) {
    const { head, detail, hint } = splitLabel(s.label);
    let g = groups.find((x) => x.head === head);
    if (!g) {
      g = { head, icon: s.icon, rows: [] };
      groups.push(g);
    }
    g.rows.push({ detail: detail || head, hint, value: s.value });
  }

  const requirements: { title: string; desc: string; icon: Icon; to?: string }[] = [
    { title: t("help.reqPlugin"), desc: t("help.reqPluginDesc"), icon: Radio, to: "/live" },
    { title: t("help.reqTelemetry"), desc: t("help.reqTelemetryDesc"), icon: Activity },
    { title: t("help.reqVoice"), desc: t("help.reqVoiceDesc"), icon: Mic, to: "/config?cat=voice" },
    { title: t("help.reqAi"), desc: t("help.reqAiDesc"), icon: Bot, to: "/config?cat=ai" },
    { title: t("help.reqVr"), desc: t("help.reqVrDesc"), icon: Glasses, to: "/overlays" },
    { title: t("help.reqCommunity"), desc: t("help.reqCommunityDesc"), icon: Trophy, to: "/config?cat=community" },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête : titre + actions principales */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 border-b border-border/60 px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="help-modal-title" className="text-xl font-bold leading-tight tracking-tight">
              {t("help.title")}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{t("help.subtitle")}</p>
          </div>
          <Button
            size="sm"
            onClick={() => {
              onClose();
              useTourStore.getState().setOpen(true);
            }}
          >
            <PlayCircle className="mr-1.5 h-4 w-4" />
            {t("help.replayTour")}
          </Button>
          <Link
            to="/changelog"
            onClick={onClose}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border/70 px-3 text-xs font-medium text-foreground/80 transition-colors hover:bg-accent/60 hover:text-foreground"
          >
            <ScrollText className="h-3.5 w-3.5" />
            {t("changelog.title")}
          </Link>
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#5865F2]/30 px-3 text-xs font-medium text-[#5865F2] transition-colors hover:bg-[#5865F2]/10"
          >
            <DiscordIcon className="h-3.5 w-3.5" />
            Discord
          </a>
          <button
            type="button"
            onClick={onClose}
            className="ml-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label={t("coach.close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid min-h-0 overflow-y-auto md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
          {/* Raccourcis clavier : panneau teinté, une carte par fonction */}
          <section className="border-b border-border/60 bg-muted/40 px-6 py-5 md:border-b-0 md:border-r">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <Keyboard className="h-4 w-4 text-primary" />
              {t("help.shortcuts")}
            </h3>
            <div className="space-y-3">
              {groups.map((g) => (
                <div key={g.head} className="rounded-xl border border-border/60 bg-background px-3.5 py-3">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <g.icon className="h-3.5 w-3.5" />
                    {g.head}
                  </div>
                  {g.rows.map((r) => (
                    <div key={r.detail} className="flex min-h-9 items-center justify-between gap-3 py-1 text-sm">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-block first-letter:uppercase">{r.detail}</span>
                        {r.hint && <Pill>{r.hint}</Pill>}
                      </span>
                      {r.value ? (
                        <Keys combo={r.value} />
                      ) : (
                        <span className="shrink-0 text-xs italic text-muted-foreground/70">{t("help.notSet")}</span>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{t("help.shortcutsNote")}</p>
            <Link
              to="/config?cat=voice"
              onClick={onClose}
              className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md border border-border/70 bg-background px-3 text-xs font-medium transition-colors hover:border-primary/50 hover:text-primary"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {t("help.setShortcuts")}
            </Link>
          </section>

          {/* Prérequis : une ligne par fonction, entièrement cliquable quand un écran la règle */}
          <section className="px-6 py-5">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <ListChecks className="h-4 w-4 text-primary" />
              {t("help.requirements")}
            </h3>
            <div className="-mx-3 divide-y divide-border/50">
              {requirements.map((r) => {
                const { head, detail, hint } = splitLabel(r.title);
                const inner = (
                  <>
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <r.icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold">{head}</span>
                        {detail && <span className="text-sm text-foreground/60">{detail}</span>}
                        {hint && <Pill>{hint}</Pill>}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{r.desc}</span>
                    </span>
                  </>
                );
                return r.to ? (
                  <Link
                    key={r.title}
                    to={r.to}
                    onClick={onClose}
                    title={t("help.go")}
                    className="group flex items-start gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none"
                  >
                    {inner}
                    <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-primary group-focus-visible:text-primary" />
                  </Link>
                ) : (
                  <div key={r.title} className="flex items-start gap-3 px-3 py-3">
                    {inner}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
