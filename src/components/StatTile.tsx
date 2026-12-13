/** Tuile de chiffre clé (page Classement : « Classement communauté », Index voitures). */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Tile({ label, value, sub, icon: Icon, accent }: { label: string; value: string; sub?: ReactNode; icon: LucideIcon; accent?: string }) {
  return (
    <div className="relative rounded-lg border border-border/60 bg-card px-4 py-3">
      <p className="pr-7 text-xs text-muted-foreground contrast:font-semibold">{label}</p>
      <p className={cn("mt-1 font-garage text-2xl font-semibold leading-none tabular-nums contrast:text-foreground", accent)}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      <span className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-md text-muted-foreground/70">
        <Icon className="h-3.5 w-3.5" />
      </span>
    </div>
  );
}
