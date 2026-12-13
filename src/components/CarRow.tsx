import type { ReactNode } from "react";
import { Link } from "react-router";
import { CAR_CLASS_COLORS, CAR_CLASS_LABELS } from "@/lib/staticData";
import { CarLogo } from "@/components/CarLogo";
import { CarImage } from "@/components/CarImage";
import { cn } from "@/lib/utils";

/**
 * Classe encadrée à sa couleur (GT3 vert, LMP2 bleu, Hypercar rouge…), dans la
 * police « garage » : même vocabulaire que les listes de voitures du jeu,
 * dessiné par nous. Teinte foncée en thème clair, claire en thème sombre.
 */
export function ClassFrame({ carClass, className }: { carClass: string; className?: string }) {
  const palette = CAR_CLASS_COLORS[carClass];
  const label = CAR_CLASS_LABELS[carClass] ?? carClass;
  const style = (
    palette
      ? { "--cf-light": palette.light ?? palette.color, "--cf-dark": palette.color }
      : {}
  ) as React.CSSProperties;
  return (
    <span
      style={style}
      className={cn(
        "inline-flex h-6 min-w-10 shrink-0 items-center justify-center whitespace-nowrap rounded-[4px] border-2 px-1 font-garage text-base font-semibold uppercase leading-none",
        palette
          ? "border-[var(--cf-light)] text-[var(--cf-light)] dark:border-[var(--cf-dark)] dark:text-[var(--cf-dark)]"
          : "border-border text-muted-foreground",
        className,
      )}
    >
      {label}
    </span>
  );
}

/** Numéro de course encadré, à la couleur de la classe. */
export function NumberFrame({ carClass, number }: { carClass: string; number: string | number }) {
  const palette = CAR_CLASS_COLORS[carClass];
  const style = (
    palette ? { "--cf-light": palette.light ?? palette.color, "--cf-dark": palette.color } : {}
  ) as React.CSSProperties;
  return (
    <span
      style={style}
      className={cn(
        "inline-flex h-6 min-w-8 shrink-0 items-center justify-center rounded-[4px] border-2 px-1 text-sm font-semibold tabular-nums leading-none",
        palette
          ? "border-[var(--cf-light)] text-[var(--cf-light)] dark:border-[var(--cf-dark)] dark:text-[var(--cf-dark)]"
          : "border-border text-muted-foreground",
      )}
    >
      {number}
    </span>
  );
}

/**
 * Ligne voiture au format du jeu : classe encadrée, numéro (si connu), logo de
 * la marque, vignette, nom, puis des valeurs à droite. Cliquable si `to`.
 */
export function CarRow({
  car,
  carClass,
  number,
  to,
  title,
  right,
  className,
}: {
  car: string;
  carClass: string;
  number?: string | number | null;
  to?: string;
  title?: string;
  right?: ReactNode;
  className?: string;
}) {
  const body = (
    <>
      <span className="flex w-[5.5rem] shrink-0">
        <ClassFrame carClass={carClass} />
      </span>
      {number != null && number !== "" && <NumberFrame carClass={carClass} number={number} />}
      <span className="flex h-6 w-7 shrink-0 items-center justify-center">
        <CarLogo carName={car} className="h-5 w-auto max-w-7 object-contain opacity-90" />
      </span>
      <span className="flex h-8 w-24 shrink-0 items-center justify-center">
        <CarImage carName={car} className="max-h-8 w-auto max-w-24 object-contain" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium" title={car}>
        {car}
      </span>
      {right && <span className="flex shrink-0 items-baseline gap-4">{right}</span>}
    </>
  );
  const cls = cn(
    "flex items-center gap-3 border-b border-border/60 px-3 py-1.5",
    to && "transition-colors hover:bg-accent/50",
    className,
  );
  return to ? (
    <Link to={to} title={title} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
