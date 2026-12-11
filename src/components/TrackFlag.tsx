import { useEffect, useState } from "react";
import { getCircuitFlagUrlSync, getCircuitFlagUrl } from "@/lib/staticData";

interface TrackFlagProps {
  track: string;
  className?: string;
}

export function TrackFlag({ track, className = "h-3.5 w-auto rounded-[2px]" }: TrackFlagProps) {
  // Drapeau chargé en async si le cache était froid, mémorisé AVEC son circuit :
  // le composant est réutilisé quand `track` change (en-tête de la page Setups),
  // il ne doit pas garder le drapeau du circuit précédent.
  const [loaded, setLoaded] = useState<{ track: string; url: string } | null>(null);
  const url = getCircuitFlagUrlSync(track) ?? (loaded?.track === track ? loaded.url : null);

  useEffect(() => {
    if (getCircuitFlagUrlSync(track)) return;
    let alive = true;
    getCircuitFlagUrl(track).then((u) => {
      if (alive && u) setLoaded({ track, url: u });
    });
    return () => {
      alive = false;
    };
  }, [track]);

  if (!url) return null;
  return (
    <img
      src={url}
      alt={track}
      className={className}
      style={{ verticalAlign: "-0.1em" }}
    />
  );
}
