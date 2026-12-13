/**
 * Choix « un parmi plusieurs » en cartes : une question, puis une carte par option
 * (titre + une phrase simple). Introduit pour le choix de la voix (`VoiceChooser`),
 * repris pour le type de course des annonces et la présence du coach.
 */
import type { ComponentType, KeyboardEvent, ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChoiceCard<T extends string> {
  value: T;
  title: string;
  desc: string;
  icon?: ComponentType<{ className?: string }>;
  /** Personnage en pied : la carte devient une « fiche » (panneau teinté à gauche, le
   *  personnage debout dessus ; nom, rôle et pastilles à droite). Derek / Allan de la voix. */
  avatar?: string;
  /** Fiche : teinte du panneau du personnage. */
  accent?: "primary" | "success";
  /** Fiche : rôle en petites capitales sous le nom (« Sur ce PC »). */
  subtitle?: string;
  /** Fiche : atouts en pastilles, à la place des phrases de `desc`. */
  chips?: string[];
  /** Petite mention à droite du titre (ex. « Recommandée »). */
  tag?: string;
  /** Fiche : sous le rôle, aligné à gauche, à la place de la mention (ex. « Tester » de la voix
   *  choisie) ; carte simple : à droite du titre. */
  extra?: ReactNode;
  /** Fiche, sans `extra` : bouton avant la mention (ex. « Écouter » l'extrait d'une voix pas
   *  encore téléchargée). */
  listen?: ReactNode;
  /** Fiche : juste à droite du nom (ex. coche verte de la voix installée). */
  titleBadge?: ReactNode;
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
  hideTitle = false,
}: {
  title: string;
  value: T;
  onChange: (v: T) => void;
  cards: ChoiceCard<T>[];
  columns?: 2 | 3 | 4;
  /** Contenu affiché juste sous la carte choisie (ex. bouton « Tester » de la voix). */
  below?: ReactNode;
  /** Question gardée pour les lecteurs d'écran seulement (un en-tête la pose déjà). */
  hideTitle?: boolean;
}) {
  return (
    <div className="space-y-2">
      {!hideTitle && <div className="text-sm font-semibold">{title}</div>}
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
          const select = () => !c.disabled && onChange(c.value);
          const keys = (e: KeyboardEvent) => {
            if (c.disabled || e.target !== e.currentTarget) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onChange(c.value);
            }
          };
          if (c.avatar || c.chips?.length) {
            // Panneau vert = carte choisie (Cris : « sinon on ne comprend pas ») ; les autres, neutres.
            const tint = on ? "from-success/35 via-success/10" : "from-muted-foreground/20 via-muted-foreground/5";
            return (
              <div
                key={c.value}
                role="radio"
                aria-checked={on}
                aria-label={c.title}
                aria-disabled={c.disabled || undefined}
                tabIndex={c.disabled ? -1 : 0}
                onClick={select}
                onKeyDown={keys}
                className={cn(
                  "group relative flex min-h-32 cursor-pointer overflow-hidden rounded-xl border bg-card text-left transition-all",
                  below && cn(CARD_ORDER[i], "sm:order-none"),
                  on
                    ? "border-success shadow-md ring-2 ring-success/25"
                    : "border-border hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-md",
                  c.disabled && "cursor-not-allowed opacity-60",
                )}
              >
                {/* Panneau du personnage : teinte de l'équipe, rayures fines (pas d'ombre au sol : demande de Cris). */}
                <div className={cn("relative w-28 shrink-0 overflow-hidden bg-gradient-to-br to-transparent", tint)}>
                  <div
                    aria-hidden
                    className="absolute inset-0 opacity-60"
                    style={{
                      backgroundImage:
                        "repeating-linear-gradient(135deg, transparent 0 9px, color-mix(in oklab, currentColor 7%, transparent) 9px 11px)",
                    }}
                  />
                  {c.avatar ? (
                    <img
                      src={c.avatar}
                      alt=""
                      draggable={false}
                      className="absolute bottom-2 left-1/2 h-[90%] w-auto -translate-x-1/2 select-none drop-shadow-md transition-transform duration-300 group-hover:scale-105 origin-bottom"
                    />
                  ) : (
                    // Pas encore de personnage dessiné (Nina, D-60) : l'icône en grand.
                    Icon && (
                      <Icon className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 text-foreground/40 transition-transform duration-300 group-hover:scale-105" />
                    )
                  )}
                  {on && (
                    <span className="absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-success text-white shadow">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2 p-3 pl-4">
                  <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-lg font-bold leading-none tracking-tight">
                        {c.title}
                        {c.titleBadge && <span onClick={(e) => e.stopPropagation()}>{c.titleBadge}</span>}
                      </div>
                      {c.subtitle && (
                        <div
                          className={cn(
                            "mt-1 text-mini font-semibold uppercase tracking-wider",
                            c.accent === "success" ? "text-amber-500" : "text-primary",
                          )}
                        >
                          {c.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Sous le rôle, aligné à gauche : « Tester » de la voix choisie, sinon la mention
                      (« recommandée », « mode expert ») dans la couleur de la carte. */}
                  {c.extra ? (
                    <div className="flex" onClick={(e) => e.stopPropagation()}>
                      {c.extra}
                    </div>
                  ) : (
                    (c.tag || c.listen) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {c.listen && <span onClick={(e) => e.stopPropagation()}>{c.listen}</span>}
                        {c.tag && (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-mini font-semibold",
                            // Jamais en vert : le vert veut dire « choisie » (Cris).
                            c.accent === "success"
                              ? "border-amber-500/50 bg-amber-500/10 text-amber-500"
                              : "border-primary/50 bg-primary/10 text-primary",
                          )}
                        >
                          {c.tag}
                        </span>
                        )}
                      </div>
                    )
                  )}
                  {c.chips?.length ? (
                    <div className="mt-auto flex flex-wrap gap-1.5">
                      {c.chips.map((chip) => (
                        <span
                          key={chip}
                          className="rounded-md bg-muted px-2 py-0.5 text-mini font-medium text-foreground/80"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground">{c.desc}</div>
                  )}
                </div>
              </div>
            );
          }
          return (
            <div
              key={c.value}
              role="radio"
              aria-checked={on}
              aria-disabled={c.disabled || undefined}
              tabIndex={c.disabled ? -1 : 0}
              onClick={select}
              onKeyDown={keys}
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
