/** Tuile de chiffre clé (page Classement : « Classement communauté », Index voitures). */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Tile({ label, value, sub, icon: Icon, accent }: { label: string; value: string; sub?: ReactNode; icon: LucideIcon; accent?: string }) {
  return (
    <div className="relative rounded-lg border border-border/60 bg-card px-4 py-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground contrast:pr-7 contrast:text-xs contrast:font-semibold contrast:normal-case contrast:tracking-normal">{label}</p>
      <p className={cn("mt-1 text-lg font-bold contrast:text-xl contrast:text-foreground", accent)}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      <span className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-md bg-primary/10 text-primary contrast:bg-transparent contrast:text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
      </span>
    </div>
  );
}
