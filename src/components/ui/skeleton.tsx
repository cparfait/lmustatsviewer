/**
 * Squelettes de chargement (pilote design 2026-12-13) : la page montre la forme de ce qui
 * arrive (titre, bandeau de chiffres, tableau) au lieu d'une roue au milieu du vide.
 */
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted motion-reduce:animate-none", className)} />;
}

/** Page type : titre, bandeau de chiffres, puis un tableau. */
export function PageSkeleton({ stats = 6, rows = 8 }: { stats?: number; rows?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" data-page-skeleton aria-label={t("pageLoading.label")} className="flex flex-col gap-6">
      <Skeleton className="h-8 w-64" />
      {stats > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 overflow-hidden rounded-lg border border-border bg-card">
          {Array.from({ length: stats }, (_, i) => (
            <div key={i} className="space-y-2 px-4 py-3 [&:not(:last-child)]:border-r border-border/70">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-16" />
            </div>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="h-8 bg-muted/70" />
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-t border-border/70 px-4 py-3">
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
