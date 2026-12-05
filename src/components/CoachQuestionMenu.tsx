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

/**
 * Questions toutes prêtes du coach, classées par thème : un clic envoie la question.
 * Sert de guide au pilote qui ne sait pas quoi demander, et donne au modèle une
 * question précise (demande du mainteneur, 2026-12-05).
 */
export function CoachQuestionMenu({
  onPick,
  disabled,
  iconOnly,
}: {
  onPick: (question: string) => void;
  disabled?: boolean;
  /** Bouton réduit à l'icône (barre étroite de la fenêtre d'analyse). */
  iconOnly?: boolean;
}) {
  const { t } = useTranslation();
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
      <DropdownMenuContent align="start" className="max-h-[60vh] w-[min(92vw,30rem)] overflow-y-auto">
        {THEMES.map(([id, count], i) => (
          <div key={id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-wide text-primary">
              {t(`coach.presets.${id}.title`)}
            </DropdownMenuLabel>
            {Array.from({ length: count }, (_, k) => {
              const q = t(`coach.presets.${id}.q${k + 1}`);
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
