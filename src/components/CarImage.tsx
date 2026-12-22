import { useEffect, useRef, useState } from "react";
import { getLmuCars } from "@/lib/staticData";
import { useAppStore } from "@/stores/app";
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

/**
 * Jeu lancé : récupère d'avance l'image du jeu de **toutes** les voitures (modèles
 * de `cars.json` + voitures de la base), une par une, pour qu'elles soient sur le
 * disque avant d'être affichées. Le backend refuse pendant le lancement du jeu et
 * garde un échec deux minutes : on refait donc un tour toutes les 2 min 10 s,
 * pour les seules voitures manquantes, au plus 5 tours par lancement du jeu.
 */
export function useGameCarImagePrefetch(gameRunning: boolean) {
  const dbCars = useAppStore((s) => s.filterOptions?.cars);
  useEffect(() => {
    if (!gameRunning) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let round = 0;
    const run = async () => {
      round += 1;
      const models = (await getLmuCars().catch(() => [])).map((c) => c.model);
      const names = [...new Set([...models, ...(dbCars ?? []).map((c) => c.car)])].filter(
        (n) => n && !gameResolved.has(n),
      );
      for (const n of names) {
        if (!alive) return;
        await gameImage(n);
      }
      const missing = names.some((n) => !gameResolved.has(n));
      if (alive && missing && round < 5) timer = setTimeout(run, 130_000);
    };
    // Laisse le jeu finir de démarrer avant le premier tour.
    timer = setTimeout(run, 60_000);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [gameRunning, dbCars]);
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
    // `initial` ne dépend que de `slug` et `carName`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
