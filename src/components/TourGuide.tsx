/**
 * TourGuide — l'ingénieur qui présente la visite guidée, debout à côté de la bulle.
 *
 * Derek (`derek.webp`), ou Nina (`nina.webp`, même planche) quand c'est sa voix qui lit.
 * Planche `public/guide/derek.webp` (fond transparent, 2 × 432 × 640) : bouche ouverte |
 * bouche fermée. Sources pleine taille dans `maquettes/guide/` : deux dessins identiques au
 * bas du visage près, réduits ensemble (sinon la silhouette sauterait quand il parle).
 * Bouche fermée au repos ; tant que la voix off parle, les deux poses alternent à un
 * rythme irrégulier (il parle). Il pointe la bulle du doigt : `facing="left"` le
 * retourne quand il se tient à droite.
 */

import { cn } from "@/lib/utils";
import type { VoicePersona } from "@/lib/voicePersona";

/** Largeur / hauteur d'une pose. */
export const TOUR_GUIDE_RATIO = 432 / 640;

interface Props {
  who?: VoicePersona;
  talking: boolean;
  facing?: "right" | "left";
  className?: string;
  style?: React.CSSProperties;
}

export function TourGuide({ who = "derek", talking, facing = "right", className, style }: Props) {
  return (
    <div className={cn("pointer-events-none select-none", className)} style={style} aria-hidden>
      {/* Retournement sur sa propre couche : l'animation garde son transform. */}
      <div className="h-full w-full" style={facing === "left" ? { transform: "scaleX(-1)" } : undefined}>
        <div className={cn("tour-guide h-full w-full", who === "nina" && "is-nina", talking && "is-talking")} />
      </div>
    </div>
  );
}
