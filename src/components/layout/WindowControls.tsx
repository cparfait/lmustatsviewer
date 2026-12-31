import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { cursorPosition, getCurrentWindow, PhysicalPosition } from "@tauri-apps/api/window";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

/*
 * La fenêtre principale n'a plus la barre de titre de Windows (D-118) : l'en-tête de l'app la
 * remplace. On la déplace par toute zone vide de l'en-tête (`data-tauri-drag-region`), et les
 * boutons Réduire / Agrandir / Fermer sont ici. Le clic droit maintenu, n'importe où, la déplace aussi.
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
  moveWindowOnRightDrag();
}

/**
 * Clic droit maintenu n'importe où dans la fenêtre, puis souris bougée de plus de 4 px : la fenêtre
 * suit. En deçà, c'est un clic droit ordinaire. Windows ne sait déplacer une fenêtre qu'au bouton
 * gauche (`startDragging`) : on la place nous-mêmes, une position à la fois, d'après la position de
 * la souris en pixels de l'écran donnée par Windows : juste aussi entre deux écrans d'échelle
 * différente (U-3, audit du 31/12). `data-right-drag` : une vue 3D garde son propre clic droit.
 */
function moveWindowOnRightDrag() {
  const win = getCurrentWindow();
  // Le menu du clic droit ne s'ouvre pas au relâchement d'un déplacement.
  let swallowMenu = false;
  window.addEventListener(
    "contextmenu",
    (e) => {
      if (!swallowMenu) return;
      swallowMenu = false;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );

  window.addEventListener(
    "pointerdown",
    (down) => {
      if (down.button !== 2) return;
      // Le menu du déplacement d'avant n'est jamais venu : celui-ci doit s'ouvrir.
      swallowMenu = false;
      if (down.pointerType !== "mouse" || document.fullscreenElement) return;
      if (down.target instanceof Element && down.target.closest("[data-right-drag]")) return;
      const x0 = down.screenX;
      const y0 = down.screenY;
      /** Fenêtre moins souris, en pixels de l'écran : constant pendant tout le déplacement. */
      let offset: { x: number; y: number } | null = null;
      let moving = false;
      let ended = false;
      let wanted = false;
      let sending = false;
      // Agrandie, la fenêtre reste où elle est (comme la barre de titre de Windows, sans la réduire).
      Promise.all([win.outerPosition(), win.isMaximized(), cursorPosition()])
        .then(([pos, maximized, cursor]) => {
          if (!maximized && !ended) offset = { x: pos.x - cursor.x, y: pos.y - cursor.y };
        })
        .catch(() => {});

      const send = () => {
        if (sending || !wanted || !offset) return;
        const { x, y } = offset;
        wanted = false;
        sending = true;
        cursorPosition()
          .then((c) => win.setPosition(new PhysicalPosition(Math.round(c.x + x), Math.round(c.y + y))))
          .catch(() => {})
          .finally(() => {
            sending = false;
            send();
          });
      };
      const move = (m: PointerEvent) => {
        if (!(m.buttons & 2)) return stop();
        if (!offset) return;
        if (!moving) {
          if (Math.hypot(m.screenX - x0, m.screenY - y0) <= 4) return;
          moving = true;
          swallowMenu = true;
          document.documentElement.setPointerCapture?.(m.pointerId);
        }
        wanted = true;
        send();
      };
      const stop = () => {
        ended = true;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", stop, true);
        window.removeEventListener("pointercancel", stop, true);
        window.removeEventListener("blur", stop);
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", stop, true);
      window.addEventListener("pointercancel", stop, true);
      window.addEventListener("blur", stop);
    },
    true,
  );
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
