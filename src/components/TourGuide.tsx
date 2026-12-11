/**
 * TourGuide — le petit pilote qui présente la visite guidée, debout à côté de la bulle.
 *
 * Planche `public/guide/pilote.webp` (fond transparent, 2 × 390 × 640) : bouche ouverte |
 * bouche fermée. Sources pleine taille dans `maquettes/guide/` ; la pose ouverte de la
 * planche est la pose fermée où seule la bouche a été remplacée (rien d'autre ne bouge).
 * Bouche fermée au repos ; tant que la voix off parle, les deux poses alternent à un
 * rythme irrégulier (il parle). Il pointe la bulle du doigt : `facing="left"` le
 * retourne quand il se tient à droite.
 */

import { cn } from "@/lib/utils";

/** Largeur / hauteur d'une pose. */
export const TOUR_GUIDE_RATIO = 390 / 640;

interface Props {
  talking: boolean;
  facing?: "right" | "left";
  className?: string;
  style?: React.CSSProperties;
}

export function TourGuide({ talking, facing = "right", className, style }: Props) {
  return (
    <div className={cn("pointer-events-none select-none", className)} style={style} aria-hidden>
      {/* Retournement sur sa propre couche : l'animation garde son transform. */}
      <div className="h-full w-full" style={facing === "left" ? { transform: "scaleX(-1)" } : undefined}>
        <div className={cn("tour-guide h-full w-full", talking && "is-talking")} />
      </div>
    </div>
  );
}
