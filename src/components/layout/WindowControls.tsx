import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

/*
 * La fenêtre principale n'a plus la barre de titre de Windows (D-118) : l'en-tête de l'app la
 * remplace. On la déplace par toute zone vide de l'en-tête (`data-tauri-drag-region`), et les
 * boutons Réduire / Agrandir / Fermer sont ici.
 */

/** Traits fins de 10 px, comme les boutons de Windows. */
function Glyph({ d }: { d: string }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const MINIMIZE = "M0 5.5h10";
const MAXIMIZE = "M.5.5h9v9h-9z";
const RESTORE = "M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2";
const CLOSE = "M.5.5l9 9M9.5.5l-9 9";

function WindowControls() {
  const { t } = useTranslation();
  const bar = useRef<HTMLDivElement>(null);
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const read = () => {
      setFullscreen(Boolean(document.fullscreenElement));
      getCurrentWindow().isMaximized().then(setMaximized).catch(() => {});
    };
    read();
    window.addEventListener("resize", read);
    document.addEventListener("fullscreenchange", read);
    return () => {
      window.removeEventListener("resize", read);
      document.removeEventListener("fullscreenchange", read);
    };
  }, []);

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    // Une modale se ferme au clic « dehors » : réduire la fenêtre ne doit pas la fermer.
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener("pointerdown", stop);
    return () => el.removeEventListener("pointerdown", stop);
  }, []);

  const button = (label: string, d: string, act: () => Promise<void>, danger = false) => (
    <button
      type="button"
      // Hors du parcours au clavier, comme la barre de Windows (Alt+F4, Win+flèches).
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={() => void act().catch((e) => console.error("fenêtre", e))}
      className={cn(
        "flex h-full w-[46px] items-center justify-center text-foreground/80 transition-colors",
        danger ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-foreground/10 hover:text-foreground",
      )}
    >
      <Glyph d={d} />
    </button>
  );

  return (
    <div
      ref={bar}
      // Le focus reste où il est : une modale ouverte le garde.
      onMouseDown={(e) => e.preventDefault()}
      // Au-dessus de tout, et cliquable même quand une modale bloque la page.
      className={cn("pointer-events-auto fixed right-0 top-0 z-[300] flex h-8 select-none", fullscreen && "hidden")}
    >
      {button(t("header.winMinimize"), MINIMIZE, () => getCurrentWindow().minimize())}
      {button(
        t(maximized ? "header.winRestore" : "header.winMaximize"),
        maximized ? RESTORE : MAXIMIZE,
        () => getCurrentWindow().toggleMaximize(),
      )}
      {/* Même chemin que l'ancienne croix : zone de notification ou arrêt, selon le réglage. */}
      {button(t("header.winClose"), CLOSE, () => getCurrentWindow().close(), true)}
    </div>
  );
}

/** Racine React à part : les boutons restent là même si l'affichage de l'app plante. */
export function mountWindowControls() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<WindowControls />);
}

/** Souris bougée de plus de 4 px bouton enfoncé : on déplace la fenêtre. En deçà, c'est un clic. */
export function dragWindowOnMove(e: React.MouseEvent) {
  if (e.button !== 0) return;
  const { clientX, clientY } = e;
  const stop = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", stop);
  };
  const move = (m: MouseEvent) => {
    if (Math.hypot(m.clientX - clientX, m.clientY - clientY) <= 4) return;
    stop();
    // Windows prend la main jusqu'au relâchement : le lien ne reçoit pas de clic.
    if (m.buttons & 1) getCurrentWindow().startDragging().catch(() => {});
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", stop);
}

/** Bande de déplacement des écrans sans en-tête (chargement, premier lancement, Live en piste). */
export function WindowDragStrip() {
  return <div data-tauri-drag-region className="sticky top-0 z-40 h-8 w-full shrink-0 bg-background [:fullscreen_&]:hidden" />;
}
