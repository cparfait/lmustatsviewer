/**
 * Attente de la page Télémétrie : la liste ouvre chaque fichier `.duckdb` pour en
 * lire le circuit, la voiture et le meilleur tour, ce qui prend du temps quand le
 * joueur a beaucoup d'enregistrements. Message tout de suite, puis une explication
 * et le temps écoulé au-delà de quelques secondes (on voit que ça avance).
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

/** Au-delà, l'attente est expliquée (s). */
const SLOW_AFTER_S = 3;

export function TelemetryLoading({ what }: { what: "list" | "view" }) {
  const { t } = useTranslation();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  const slow = elapsed >= SLOW_AFTER_S;
  // Même carte que les écrans d'attente du Live (en-tête gris, liseré primaire) : harmonisé.
  return (
    <div className="flex min-h-[calc(100vh-10rem)] items-center justify-center px-4" role="status" aria-live="polite">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-card shadow-[0_30px_70px_-10px_rgba(0,0,0,0.6)] ring-2 ring-primary">
        <div className="flex items-center gap-2.5 border-b border-border bg-muted px-5 py-3.5">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <h2 className="font-garage text-2xl font-semibold uppercase leading-none tracking-wide">{t("nav.telemetry")}</h2>
        </div>
        <div className="px-6 py-5 text-center">
          <div className="text-[15px] text-foreground/80">
            {t(what === "list" ? "telemetry.loadingList" : "telemetry.loadingView")}
          </div>
          {slow && (
            <div className="mx-auto mt-2 max-w-md text-xs text-muted-foreground">
              {t(what === "list" ? "telemetry.loadingListSlow" : "telemetry.loadingViewSlow")}
              <span className="ml-1 tabular-nums">({t("telemetry.loadingElapsed", { s: elapsed })})</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
