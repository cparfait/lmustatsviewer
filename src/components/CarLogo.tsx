import { useEffect, useState } from "react";
import { getCarLogoUrlSync, getCarLogoUrl } from "@/lib/staticData";

interface CarLogoProps {
  carName: string;
  className?: string;
}

export function CarLogo({ carName, className = "h-5 w-auto object-contain opacity-90" }: CarLogoProps) {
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

  const url = known ?? (loaded?.carName === carName ? loaded.url : null);
  if (!url) return null;
  return (
    <img
      src={url}
      alt={carName}
      className={className}
      style={{ maxWidth: "2.5rem" }}
    />
  );
}
