/**
 * Échec d'une lecture (base locale, service communautaire) : un message et un
 * bouton « Réessayer », à la place d'une liste vide qui laisserait croire
 * qu'il n'y a rien à afficher.
 */

import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function LoadError({ onRetry, className }: { onRetry: () => void; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm text-muted-foreground", className)}>
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
      {t("errorBoundary.loadFailed")}
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t("errorBoundary.retry")}
      </Button>
    </span>
  );
}
