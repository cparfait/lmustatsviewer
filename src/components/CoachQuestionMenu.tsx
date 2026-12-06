import { useTranslation } from "react-i18next";
import { Lightbulb } from "lucide-react";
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
        align="start"
        className="max-h-[60vh] w-[min(92vw,30rem)] overflow-y-auto"
        // Le focus va à la zone de saisie (question placée), pas au bouton du menu.
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {(general ? GENERAL_THEMES : THEMES).map(([id, count], i) => (
          <div key={id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-wide text-primary">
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
