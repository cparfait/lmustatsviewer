import { useEffect, useRef, useState } from "react";
import { getCarImageSlugSync } from "@/lib/staticData";
import { live } from "@/lib/api";

/**
 * Image (rendu) d'une voiture.
 *
 * 1. Image **du jeu** quand elle existe (rendu officiel complet), mise en cache
 *    sur le PC par le backend : une fois téléchargée, elle s'affiche même jeu fermé.
 *    Préférée aux rendus livrés depuis 2026-12 : plusieurs de ceux-ci ont perdu
 *    leur aileron au détourage (Oreca 07, BMW M Hybrid V8, Ligier JS P325…).
 * 2. En attendant ou à défaut : rendu livré `public/cars/<slug>.png`.
 * 3. Sinon : rien (composant discret par nature).
 */
type Source = { kind: "static"; src: string } | { kind: "game"; src: string } | { kind: "none" };

/** Réponses du jeu déjà obtenues pendant la session (évite un aller-retour par affichage). */
const gameImages = new Map<string, Promise<string | null>>();
/** Images du jeu déjà résolues : affichées d'emblée, sans passer par le rendu livré. */
const gameResolved = new Map<string, string>();

function gameImage(carName: string): Promise<string | null> {
  let p = gameImages.get(carName);
  if (!p) {
    p = live.gameCarImage(carName).catch(() => null);
    gameImages.set(carName, p);
    // Un échec n'est pas définitif : le jeu peut être lancé plus tard.
    p.then((url) => {
      if (url) gameResolved.set(carName, url);
      else gameImages.delete(carName);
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
  const initial = (): Source => {
    const known = gameResolved.get(carName);
    if (known) return { kind: "game", src: known };
    return slug ? { kind: "static", src: `/cars/${slug}.png` } : { kind: "none" };
  };
  const [source, setSource] = useState<Source>(initial);

  // Reset quand la voiture change ; l'image du jeu remplace le rendu livré dès qu'elle arrive.
  useEffect(() => {
    setSource(initial());
    if (!carName || gameResolved.has(carName)) return;
    let alive = true;
    gameImage(carName).then((url) => {
      if (alive && url) setSource({ kind: "game", src: url });
    });
    return () => {
      alive = false;
    };
  }, [slug, carName]);

  const onError = () => {
    if (source.kind === "game") {
      // Fichier du cache illisible : on revient au rendu livré.
      gameResolved.delete(carName);
      setSource(slug ? { kind: "static", src: `/cars/${slug}.png` } : { kind: "none" });
      return;
    }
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
