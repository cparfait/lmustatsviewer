/**
 * Voiture vue de dessus, avec un contenu à chaque roue (gomme, pression…),
 * comme l'écran « Basique » du garage du jeu. Silhouette générique dessinée en
 * SVG (aucune image de voiture vue de dessus n'est fournie), aux couleurs du thème.
 */

import type { ReactNode } from "react";

export function GarageCarTop({ fl, fr, rl, rr }: { fl?: ReactNode; fr?: ReactNode; rl?: ReactNode; rr?: ReactNode }) {
  const corner = (node: ReactNode, side: "left" | "right") => (
    <div className={side === "left" ? "flex flex-col items-end gap-1 text-right" : "flex flex-col items-start gap-1 text-left"}>{node}</div>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] items-center gap-x-4 rounded-lg border border-border/60 bg-background/40 px-4 py-5">
      <div className="flex h-full flex-col justify-around gap-10">
        {corner(fl, "left")}
        {corner(rl, "left")}
      </div>
      <svg viewBox="0 0 120 260" className="h-64 w-full text-muted-foreground" aria-hidden>
        {/* Roues */}
        {[
          [6, 46],
          [96, 46],
          [6, 178],
          [96, 178],
        ].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="18" height="40" rx="5" className="fill-foreground/80" />
        ))}
        {/* Caisse */}
        <path
          d="M60 8 C 84 8 98 24 100 48 L 102 110 C 104 140 104 170 102 200 L 100 236 C 98 250 84 254 60 254 C 36 254 22 250 20 236 L 18 200 C 16 170 16 140 18 110 L 20 48 C 22 24 36 8 60 8 Z"
          className="fill-primary/25 stroke-primary"
          strokeWidth="2"
        />
        {/* Cockpit et aileron */}
        <path d="M44 92 C 44 80 76 80 76 92 L 78 138 C 78 146 42 146 42 138 Z" className="fill-background/80 stroke-primary/70" strokeWidth="1.5" />
        <rect x="16" y="238" width="88" height="10" rx="3" className="fill-primary/60" />
        <path d="M30 18 L 90 18" className="stroke-primary/60" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <div className="flex h-full flex-col justify-around gap-10">
        {corner(fr, "right")}
        {corner(rr, "right")}
      </div>
    </div>
  );
}
