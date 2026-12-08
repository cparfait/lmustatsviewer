import { useEffect, useRef, useState } from "react";
import { getCarImageSlugSync } from "@/lib/staticData";
import { live } from "@/lib/api";

/**
 * Image (rendu) d'une voiture.
 *
 * 1. Rendu livré `public/cars/<slug>.png` (modèles connus de `cars.json`).
 * 2. À défaut (voiture absente, nouveau DLC…), image servie **par le jeu**
 *    (`/rest/race/car/{id}/image`), mise en cache sur le PC par le backend :
 *    une fois téléchargée, elle s'affiche même jeu fermé.
 * 3. Sinon : rien (composant discret par nature).
 */
type Source = { kind: "static"; src: string } | { kind: "game"; src: string } | { kind: "none" };

/** Réponses du jeu déjà obtenues pendant la session (évite un aller-retour par affichage). */
const gameImages = new Map<string, Promise<string | null>>();

function gameImage(carName: string): Promise<string | null> {
  let p = gameImages.get(carName);
  if (!p) {
    p = live.gameCarImage(carName).catch(() => null);
    gameImages.set(carName, p);
    // Un échec n'est pas définitif : le jeu peut être lancé plus tard.
    p.then((url) => {
      if (!url) gameImages.delete(carName);
    });
  }
  return p;
}

export function CarImage({
  carName,
  className,
}: {
  carName: string;
  className?: string;
}) {
  const slug = getCarImageSlugSync(carName);
  // Voiture affichée : une réponse arrivée après un changement de voiture est ignorée.
  const current = useRef(carName);
  current.current = carName;
  const [source, setSource] = useState<Source>(() =>
    slug ? { kind: "static", src: `/cars/${slug}.png` } : { kind: "none" },
  );

  // Reset quand la voiture change ; sans slug, on demande directement au jeu.
  useEffect(() => {
    if (slug) {
      setSource({ kind: "static", src: `/cars/${slug}.png` });
      return;
    }
    setSource({ kind: "none" });
    if (!carName) return;
    let alive = true;
    gameImage(carName).then((url) => {
      if (alive && url) setSource({ kind: "game", src: url });
    });
    return () => {
      alive = false;
    };
  }, [slug, carName]);

  const onError = () => {
    if (source.kind !== "static") {
      setSource({ kind: "none" });
      return;
    }
    setSource({ kind: "none" });
    const asked = carName;
    gameImage(asked).then((url) => {
      if (url && current.current === asked) setSource({ kind: "game", src: url });
    });
  };

  if (source.kind === "none") return null;

  return (
    <img
      src={source.src}
      alt={carName}
      className={className}
      loading="lazy"
      onError={onError}
    />
  );
}
