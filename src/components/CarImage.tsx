import { useEffect, useState } from "react";
import { getCarImageSlugSync } from "@/lib/staticData";

/**
 * Image (rendu) d'une voiture, chargée depuis `public/cars/<slug>.png`.
 *
 * Discret par nature : si aucune image n'existe pour le modèle, le composant ne
 * rend RIEN. Aucune config requise — il suffit de déposer le fichier image nommé
 * d'après le slug du modèle.
 *
 * Tous les rendus livrés sont des `.png` : demander d'abord un `.webp` faisait
 * une requête en échec par voiture affichée. Pour livrer un autre format,
 * l'ajouter ici, dans l'ordre d'essai.
 */
const EXTS = ["png"] as const;

export function CarImage({
  carName,
  className,
}: {
  carName: string;
  className?: string;
}) {
  const slug = getCarImageSlugSync(carName);
  const [extIdx, setExtIdx] = useState(0);

  // Reset quand la voiture change.
  useEffect(() => {
    setExtIdx(0);
  }, [slug]);

  if (!slug || extIdx >= EXTS.length) return null;

  return (
    <img
      src={`/cars/${slug}.${EXTS[extIdx]}`}
      alt={carName}
      className={className}
      loading="lazy"
      onError={() => setExtIdx((i) => i + 1)}
    />
  );
}
