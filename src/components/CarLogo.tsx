import { useEffect, useState } from "react";
import { carLogoForScheme, getCarLogoUrlSync, getCarLogoUrl } from "@/lib/staticData";
import { useTheme } from "@/stores/theme";
import { cn } from "@/lib/utils";

interface CarLogoProps {
  carName: string;
  className?: string;
  /** Fond sur lequel le logo est posé, quand il ne suit pas le thème (overlays : toujours sombre). */
  scheme?: "light" | "dark";
}

export function CarLogo({ carName, className = "h-5 w-auto object-contain opacity-90", scheme }: CarLogoProps) {
  // Table des marques pas encore chargée au premier rendu : on l'attend, puis on
  // affiche le logo (avant : chargement lancé pendant le rendu, et rien ne
  // redessinait le composant une fois la table arrivée).
  const [loaded, setLoaded] = useState<{ carName: string; url: string | null } | null>(null);
  const known = getCarLogoUrlSync(carName);
  useEffect(() => {
    if (known) return;
    let alive = true;
    void getCarLogoUrl(carName)
      .then((url) => alive && setLoaded({ carName, url }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [carName, known]);

  const { colorScheme } = useTheme();
  const url = known ?? (loaded?.carName === carName ? loaded.url : null);
  if (!url) return null;
  // Logos du jeu : version pour fond clair quand le jeu en a une, sinon logo blanc inversé.
  const { src, invert } = carLogoForScheme(url, scheme ?? colorScheme);
  return (
    <img
      src={src}
      alt={carName}
      className={cn(className, invert && "invert")}
      // Largeur bornée par défaut (anciens logos en bandeau) ; un `max-w-*` passé la remplace.
      style={/\bmax-w-/.test(className) ? undefined : { maxWidth: "2.5rem" }}
    />
  );
}
