"use client";

import * as React from "react";
import { CircleHelp } from "lucide-react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";

const TooltipProvider = TooltipPrimitive.Provider;
const Tooltip = TooltipPrimitive.Root;
const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 4, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        // Couleurs INVERSÉES (fond sombre en thème clair et inversement) : une
        // bulle `bg-popover` blanche sans bordure se fondait dans les cartes
        // blanches du thème clair (illisible « blanc sur blanc »).
        "z-50 overflow-hidden rounded-md bg-foreground px-2.5 py-1 text-mini text-background shadow-md animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
        className
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

/** Raccourci : enveloppe un élément avec un tooltip en une ligne. */
function Tip({
  children,
  content,
  side = "top",
}: {
  children: React.ReactNode;
  content: string;
  side?: "top" | "right" | "bottom" | "left";
}) {
  if (!content) return <>{children}</>;
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <span>{children}</span>
      </TooltipTrigger>
      <TooltipContent side={side}>{content}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Titre de réglage suivi d'un petit « ? » : l'explication s'affiche au survol du titre
 * (ou au focus clavier), sans alourdir la page. Sans `content`, le titre seul.
 */
function HelpTip({ content, children }: { content?: string; children?: React.ReactNode }) {
  if (!content) return <>{children}</>;
  return (
    <Tooltip delayDuration={200}>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="group inline-flex cursor-help items-center gap-1.5 rounded outline-none focus-visible:ring-1 focus-visible:ring-ring">
          {children}
          <CircleHelp aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 group-hover:text-primary group-focus-visible:text-primary" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-sm whitespace-pre-line">
        {content}
      </TooltipContent>
    </Tooltip>
  );
}

export { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent, Tip, HelpTip };
