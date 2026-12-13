/**
 * Carte « Séance en cours » : quand une séance démarre dans le jeu et que le
 * pilote n'est pas sur la page Live, propose d'y aller. Une fois par séance
 * (circuit, type, heure de départ) ; rien si on est déjà sur le Live au départ.
 * Le jeu est interrogé toutes les 3 s hors du Live (lecture ponctuelle, pas le flux).
 * Désactivable (Configuration → Préférences, ou « Ne plus proposer »).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Radio, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTauri, live, type LiveData } from "@/lib/api";
import { useAppStore } from "@/stores/app";

/**
 * Séances déjà vues depuis le lancement de l'app : circuit + type → heure de
 * départ (s). Une nouvelle séance = clé inconnue ou départ décalé de plus de 90 s
 * (le départ recalculé à chaque trame bouge d'une fraction de seconde).
 */
const seen = new Map<string, number>();

/** Nouvelle séance en cours dans le jeu ? La note comme vue dans tous les cas. */
export function isNewSession(d: LiveData, now = Date.now()): boolean {
  if (!d.connected || d.paused || !d.session?.track) return false;
  const key = `${d.session.track}|${d.session.session}`;
  const start = now / 1000 - d.session.session_time;
  const prev = seen.get(key);
  seen.set(key, start);
  return prev == null || Math.abs(start - prev) > 90;
}

/** Hors du Live, le flux n'est pas forcément démarré : on lit une trame toutes les 3 s. */
const POLL_MS = 3000;

export function LiveSuggestCard({ blocked }: { blocked: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const enabled = useAppStore((s) => s.liveSuggest);
  const [offer, setOffer] = useState<{ track: string } | null>(null);

  useEffect(() => {
    if (!isTauri() || !enabled) return;
    let disposed = false;
    let off: (() => void) | null = null;
    const check = (d: LiveData) => {
      if (disposed) return;
      if (!d.connected || !d.session) {
        // Séance finie ou jeu fermé : la proposition n'a plus d'objet.
        setOffer(null);
        return;
      }
      // Séance commencée sur le Live : notée, jamais proposée ensuite.
      if (isNewSession(d) && !window.location.pathname.startsWith("/live")) {
        setOffer({ track: d.session.track });
      }
    };
    // Flux déjà démarré par un autre (page Live, ingénieur, overlays) : on en profite.
    void live.onData(check).then((u) => {
      if (disposed) u();
      else off = u;
    });
    const timer = setInterval(async () => {
      if (window.location.pathname.startsWith("/live")) return;
      try {
        if (!(await live.isSimRunning())) {
          if (!disposed) setOffer(null);
          return;
        }
        check(await live.getData());
      } catch {
        /* jeu absent ou plugin pas chargé : on réessaie */
      }
    }, POLL_MS);
    return () => {
      disposed = true;
      off?.();
      clearInterval(timer);
    };
  }, [enabled]);

  // Arrivé sur le Live par un autre chemin : la carte n'a plus lieu d'être.
  useEffect(() => {
    if (blocked) setOffer(null);
  }, [blocked]);

  if (!offer || !enabled || blocked) return null;

  return (
    <div
      role="dialog"
      aria-label={t("liveSuggest.title")}
      className="fixed bottom-4 left-1/2 z-50 w-[380px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg border border-primary/40 bg-card p-3 text-sm shadow-2xl"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Radio className="h-4 w-4 text-primary" />
          {t("liveSuggest.title")}
        </span>
        <button
          type="button"
          onClick={() => setOffer(null)}
          aria-label={t("liveSuggest.later")}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <p className="mb-2.5 text-muted-foreground">{t("liveSuggest.text", { track: offer.track })}</p>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setOffer(null);
            void useAppStore.getState().setLiveSuggest(false);
          }}
          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          {t("liveSuggest.never")}
        </button>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setOffer(null)}>
            {t("liveSuggest.later")}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setOffer(null);
              navigate("/live");
            }}
          >
            {t("liveSuggest.go")}
          </Button>
        </div>
      </div>
    </div>
  );
}
