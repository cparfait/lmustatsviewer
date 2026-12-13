import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Thèmes et nombre de questions de chacun (textes : `coach.presets.<thème>.q<n>`). */
const THEMES: [id: string, count: number][] = [
  ["leaderboard", 4],
  ["pace", 3],
  ["time", 3],
  ["setup", 3],
  ["strategy", 3],
  ["race", 3],
  ["progress", 2],
];

/** Hors séance (page Coach) : questions à compléter, `[circuit]` / `[classe]` à remplacer. */
const GENERAL_THEMES: [id: string, count: number][] = [
  ["leaderboard", 3],
  ["progress", 3],
  ["cars", 2],
  ["weak", 2],
  ["prepare", 2],
];

/**
 * Questions toutes prêtes du coach, classées par thème : un clic **place** la question
 * dans la zone de saisie, sans l'envoyer — le pilote la complète (circuit, classe) puis
 * l'envoie. Hors séance, les questions de séance n'ont pas de données : la page Coach a
 * sa propre liste (demandes du mainteneur, 2026-12-05 et 2026-12-06).
 */
export function CoachQuestionMenu({
  onPick,
  disabled,
  iconOnly,
  scope = "session",
}: {
  /** « general » : page Coach, sans séance ouverte. */
  scope?: "session" | "general";
  onPick: (question: string) => void;
  disabled?: boolean;
  /** Bouton réduit à l'icône (barre étroite de la fenêtre d'analyse). */
  iconOnly?: boolean;
}) {
  const { t } = useTranslation();
  const general = scope === "general";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size={iconOnly ? "icon" : "sm"}
          variant="outline"
          className={iconOnly ? "h-9 w-9 shrink-0" : "h-8 shrink-0 gap-1.5"}
          disabled={disabled}
          title={t("coach.presets.open")}
          aria-label={t("coach.presets.open")}
        >
          <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
          {!iconOnly && t("coach.presets.open")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        // Bouton à droite de la barre : le menu s'ouvre vers la gauche, sans déborder.
        align="end"
        collisionPadding={12}
        className="max-h-[min(60vh,var(--radix-dropdown-menu-content-available-height))] w-[min(92vw,30rem)] overflow-y-auto"
        // Le focus va à la zone de saisie (question placée), pas au bouton du menu.
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {(general ? GENERAL_THEMES : THEMES).map(([id, count], i) => (
          <div key={id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="font-garage text-base font-semibold uppercase tracking-wide text-foreground">
              {general ? t(`coach.presetsGeneral.${id}.title`) : t(`coach.presets.${id}.title`)}
            </DropdownMenuLabel>
            {Array.from({ length: count }, (_, k) => {
              const q = general ? t(`coach.presetsGeneral.${id}.q${k + 1}`) : t(`coach.presets.${id}.q${k + 1}`);
              return (
                <DropdownMenuItem key={k} className="whitespace-normal leading-snug" onSelect={() => onPick(q)}>
                  {q}
                </DropdownMenuItem>
              );
            })}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Bouton qui ouvre/ferme le panneau d'idées intégré (page Coach). */
export function CoachQuestionIdeasToggle({
  open,
  onToggle,
  disabled,
}: {
  open: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Button
      size="sm"
      variant={open ? "secondary" : "outline"}
      className="h-8 shrink-0 gap-1.5"
      disabled={disabled}
      aria-expanded={open}
      onClick={onToggle}
    >
      <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
      {t("coach.presets.open")}
      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
    </Button>
  );
}

/**
 * Idées de questions en panneau intégré, sous la zone de saisie (page Coach, où la place
 * ne manque pas) : un onglet par thème, puis ses questions en pastilles. Remplace le menu
 * déroulant qui débordait de la carte (demande du mainteneur, 2026-12-13).
 */
export function CoachQuestionIdeas({
  onPick,
  disabled,
  scope = "general",
}: {
  onPick: (question: string) => void;
  disabled?: boolean;
  scope?: "session" | "general";
}) {
  const { t } = useTranslation();
  const general = scope === "general";
  const themes = general ? GENERAL_THEMES : THEMES;
  const key = (id: string, sub: string) => (general ? `coach.presetsGeneral.${id}.${sub}` : `coach.presets.${id}.${sub}`);
  const [active, setActive] = useState(themes[0][0]);
  const count = themes.find(([id]) => id === active)?.[1] ?? 0;
  return (
    <div className="space-y-2.5 border-t border-border/60 px-3 py-3">
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {themes.map(([id]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active === id}
            onClick={() => setActive(id)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
              active === id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
            )}
          >
            {t(key(id, "title"))}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="grid gap-1.5 sm:grid-cols-2">
        {Array.from({ length: count }, (_, k) => {
          const q = t(key(active, `q${k + 1}`));
          return (
            <button
              key={`${active}-${k}`}
              type="button"
              disabled={disabled}
              onClick={() => onPick(q)}
              className="rounded-md border border-border bg-muted/30 px-3 py-2 text-left text-sm leading-snug transition-colors hover:border-primary/40 hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-50"
            >
              {q}
            </button>
          );
        })}
      </div>
    </div>
  );
}
