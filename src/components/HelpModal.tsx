/**
 * HelpModal — aide in-app accessible via le lien « Aide » du pied de page.
 *
 * Deux listes simples : les raccourcis clavier globaux (valeurs réelles du store, pas
 * les défauts, dessinés en touches), puis les prérequis de chaque fonction ; chaque
 * ligne mène à l'écran qui la règle. En tête : « Aller à… » et la visite guidée.
 * Contenu 100 % i18n (`help.*`). Les libellés « Fonction — détail (précision) » sont
 * découpés à l'affichage (même forme dans les 5 langues) : fonction en titre, détail
 * en clair, précision entre parenthèses en pastille.
 *
 * Rendue dans `document.body` (portail) : l'en-tête qui l'ouvre a un flou d'arrière-plan,
 * qui sert de cadre aux éléments `fixed` — rendue sur place, la fenêtre se calait sur
 * l'en-tête (coupée en haut à gauche) au lieu de l'écran.
 */

import type { ComponentType } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Activity, Bot, ChevronRight, Glasses, Layers, Mic, Radio, Trophy } from "lucide-react";
import { showQuickNav } from "@/components/layout/QuickNav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal, ModalCard, ModalHeader } from "@/components/ui/modal";
import { useAppStore } from "@/stores/app";
import { useTourStore } from "@/stores/tour";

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

export function HelpModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const spotterKeyStatus = useAppStore((s) => s.spotterKeyStatus);
  const spotterKeyMute = useAppStore((s) => s.spotterKeyMute);
  const spotterKeyRepeat = useAppStore((s) => s.spotterKeyRepeat);
  const spotterKeyCoach = useAppStore((s) => s.spotterKeyCoach);
  const overlayToggleKey = useAppStore((s) => s.overlayToggleKey);

  // Chaque raccourci se règle dans un menu différent : le lien « Régler » de chaque groupe
  // ouvre le bon menu et descend au réglage (titre cherché par la Config, `&label=`).
  const setAt = (cat: string, label: string) => `/config?cat=${cat}&label=${encodeURIComponent(label)}`;
  const spotterTo = setAt("radio", t("config.spotterKeyStatus"));
  const shortcuts: { label: string; value: string; icon: Icon; to: string }[] = [
    { label: t("help.shortcutStatus"), value: spotterKeyStatus, icon: Radio, to: spotterTo },
    { label: t("help.shortcutMute"), value: spotterKeyMute, icon: Radio, to: spotterTo },
    { label: t("help.shortcutRepeat"), value: spotterKeyRepeat, icon: Radio, to: spotterTo },
    { label: t("help.shortcutCoach"), value: spotterKeyCoach, icon: Bot, to: setAt("radio", t("config.engineerKey")) },
    { label: t("help.shortcutOverlay"), value: overlayToggleKey, icon: Layers, to: setAt("display", t("config.overlayToggleKey")) },
  ];

  // Regroupe les raccourcis par fonction (« Spotter », « Coach IA », « Overlays »),
  // dans l'ordre d'apparition.
  const groups: { head: string; icon: Icon; to: string; rows: { detail: string; hint: string; value: string }[] }[] = [];
  for (const s of shortcuts) {
    const { head, detail, hint } = splitLabel(s.label);
    let g = groups.find((x) => x.head === head);
    if (!g) {
      g = { head, icon: s.icon, to: s.to, rows: [] };
      groups.push(g);
    }
    g.rows.push({ detail: detail || head, hint, value: s.value });
  }

  const requirements: { title: string; desc: string; icon: Icon; to?: string }[] = [
    { title: t("help.reqPlugin"), desc: t("help.reqPluginDesc"), icon: Radio, to: "/live" },
    { title: t("help.reqTelemetry"), desc: t("help.reqTelemetryDesc"), icon: Activity, to: "/telemetry" },
    { title: t("help.reqVoice"), desc: t("help.reqVoiceDesc"), icon: Mic, to: "/config?cat=radio" },
    { title: t("help.reqAi"), desc: t("help.reqAiDesc"), icon: Bot, to: "/config?cat=ai" },
    { title: t("help.reqVr"), desc: t("help.reqVrDesc"), icon: Glasses, to: "/overlays" },
    { title: t("help.reqCommunity"), desc: t("help.reqCommunityDesc"), icon: Trophy, to: `/config?cat=share&label=${encodeURIComponent(t("community.shareTitle"))}` },
  ];

  // Version simple (demande de Cris, 2026-12-13) : deux listes sans cartes ni icônes,
  // deux liens en tête (Aller à…, visite guidée) ; plus de Discord ni de notes de version.
  return (
    // Aide : pas de lecture à voix haute (demande de Cris, D-66 §6).
    <Modal label={t("help.title")} onClose={onClose} speech={false} className="p-4">
      <ModalCard size="2xl">
        <ModalHeader
          title={t("help.title")}
          onClose={onClose}
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  onClose();
                  setTimeout(showQuickNav, 0);
                }}
              >
                {t("quickNav.button")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  onClose();
                  useTourStore.getState().setOpen(true);
                }}
              >
                {t("help.replayTour")}
              </Button>
            </>
          }
        />

        {/* Deux colonnes côte à côte : tout tient sans défiler (demande de Cris, 2026-12-15). */}
        <div className="grid min-h-0 items-start gap-4 overflow-y-auto bg-background/40 px-5 py-4 lg:grid-cols-[23rem_minmax(0,1fr)]">
          {/* Raccourcis : une ligne par raccourci, la ligne mène à son réglage. */}
          <Card className="overflow-hidden">
            <h3 className="px-4 pt-3 pb-2 font-garage text-xl font-semibold uppercase tracking-wide">{t("help.shortcuts")}</h3>
            <div className="border-t border-border">
              {groups.flatMap((g) =>
                g.rows.map((r) => (
                  <Link
                    key={`${g.head}-${r.detail}`}
                    to={g.to}
                    onClick={onClose}
                    title={t("help.setShortcut")}
                    className="flex items-center gap-3 border-b border-border/40 px-4 py-2 text-sm transition-colors last:border-0 odd:bg-muted/30 hover:bg-accent/40"
                  >
                    <span className="w-24 shrink-0 text-xs text-muted-foreground">{g.head}</span>
                    <span className="min-w-0 flex-1 first-letter:uppercase">
                      {r.detail}
                      {r.hint && <span className="ml-1.5 text-xs text-muted-foreground">({r.hint})</span>}
                    </span>
                    {r.value ? (
                      <Keys combo={r.value} />
                    ) : (
                      <span className="shrink-0 text-xs text-muted-foreground">{t("help.notSet")}</span>
                    )}
                  </Link>
                )),
              )}
            </div>
            <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">{t("help.shortcutsNote")}</p>
          </Card>

          {/* Prérequis : nom, puis ce qu'il faut ; la ligne mène à l'écran qui le règle. */}
          <Card className="overflow-hidden">
            <h3 className="px-4 pt-3 pb-2 font-garage text-xl font-semibold uppercase tracking-wide">{t("help.requirements")}</h3>
            <div className="border-t border-border">
              {requirements.map((r) => {
                const { head, detail, hint } = splitLabel(r.title);
                const inner = (
                  <span className="min-w-0 flex-1">
                    <span className="text-sm font-semibold">{head}</span>
                    {detail && <span className="ml-2 text-sm text-muted-foreground">{detail}</span>}
                    {hint && <span className="ml-1.5 text-xs text-muted-foreground">({hint})</span>}
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{r.desc}</span>
                  </span>
                );
                return r.to ? (
                  <Link
                    key={r.title}
                    to={r.to}
                    onClick={onClose}
                    title={t("help.go")}
                    className="group flex items-start gap-2 border-b border-border/40 px-4 py-2.5 transition-colors last:border-0 odd:bg-muted/30 hover:bg-accent/40"
                  >
                    {inner}
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50 group-hover:text-primary" />
                  </Link>
                ) : (
                  <div key={r.title} className="flex items-start gap-2 border-b border-border/40 px-4 py-2.5 last:border-0 odd:bg-muted/30">
                    {inner}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </ModalCard>
    </Modal>
  );
}
