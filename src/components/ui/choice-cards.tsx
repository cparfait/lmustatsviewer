/**
 * Choix « un parmi plusieurs » en cartes : une question, puis une carte par option
 * (titre + une phrase simple). Introduit pour le choix de la voix (`VoiceChooser`),
 * repris pour le type de course des annonces et la présence du coach.
 */
import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ChoiceCard<T extends string> {
  value: T;
  title: string;
  desc: string;
  icon?: ComponentType<{ className?: string }>;
  /** Petite mention à droite du titre (ex. « Recommandée »). */
  tag?: string;
  /** À côté du titre, à la place de la mention (ex. coche + « Tester » de la voix choisie). */
  extra?: ReactNode;
  disabled?: boolean;
}

/* Ordre en une colonne (mobile) : carte puis son contenu dessous ; en grille, rang 1 = cartes. */
const CARD_ORDER = ["order-1", "order-3", "order-5", "order-7"];
const BELOW_ORDER = ["order-2", "order-4", "order-6", "order-8"];

export function ChoiceCards<T extends string>({
  title,
  value,
  onChange,
  cards,
  columns = 3,
  below,
}: {
  title: string;
  value: T;
  onChange: (v: T) => void;
  cards: ChoiceCard<T>[];
  columns?: 2 | 3 | 4;
  /** Contenu affiché juste sous la carte choisie (ex. bouton « Tester » de la voix). */
  below?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold">{title}</div>
      <div
        className={cn(
          "grid gap-2",
          columns === 2 && "sm:grid-cols-2",
          columns === 3 && "sm:grid-cols-3",
          columns === 4 && "sm:grid-cols-2 xl:grid-cols-4",
        )}
        role="radiogroup"
        aria-label={title}
      >
        {cards.map((c, i) => {
          const on = value === c.value;
          const Icon = c.icon;
          return (
            <div
              key={c.value}
              role="radio"
              aria-checked={on}
              aria-disabled={c.disabled || undefined}
              tabIndex={c.disabled ? -1 : 0}
              onClick={() => !c.disabled && onChange(c.value)}
              onKeyDown={(e) => {
                if (c.disabled || e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onChange(c.value);
                }
              }}
              className={cn(
                "flex cursor-pointer flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors",
                below && cn(CARD_ORDER[i], "sm:order-none"),
                // Choix retenu en vert dans tous les thèmes (la couleur du thème, rouge
                // dans plusieurs, laisserait croire à une erreur).
                on ? "border-success bg-success/10" : "border-border hover:bg-accent/40",
                c.disabled && "cursor-not-allowed opacity-60 hover:bg-transparent",
              )}
            >
              <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                      on ? "border-success" : "border-muted-foreground/50",
                    )}
                  >
                    {on && <span className="h-2 w-2 rounded-full bg-success" />}
                  </span>
                  {Icon && <Icon className={cn("h-4 w-4 shrink-0", on ? "text-success" : "text-primary")} />}
                  <span className="break-words text-sm font-medium">{c.title}</span>
                </span>
                {c.extra ? (
                  <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
                    {c.extra}
                  </span>
                ) : (
                  c.tag && <span className="ml-auto text-mini text-muted-foreground">{c.tag}</span>
                )}
              </span>
              {/* Une phrase par ligne : plus lisible qu'un paragraphe serré. */}
              <span className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                {c.desc
                  .split(/(?<=[.!?])\s+(?=\S)/)
                  .filter(Boolean)
                  .map((sentence, i) => (
                    <span key={i}>{sentence}</span>
                  ))}
              </span>
            </div>
          );
        })}
        {below &&
          cards.map((c, i) => (
            <div key={`below-${c.value}`} className={cn(BELOW_ORDER[i], "sm:order-none", value !== c.value && "hidden sm:block")}>
              {value === c.value && below}
            </div>
          ))}
      </div>
    </div>
  );
}
