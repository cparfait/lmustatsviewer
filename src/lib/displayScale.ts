import { useSyncExternalStore } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "@/lib/api";

/** Tailles d'affichage proposées (Config › Affichage), en pour cent. */
export const DISPLAY_SCALES = [100, 110, 125, 150] as const;

const KEY = "lmusv.displayScale";
/** Largeur que les pages attendent au moins (`minWidth` de la fenêtre, `tauri.conf.json`). */
const PAGE_MIN_W = 1280;

/** Agrandissement réel : la taille choisie, réduite tant que la page n'aurait plus sa largeur minimale. */
export function fittingScale(chosen: number, windowWidth: number): number {
  return Math.max(1, Math.min(chosen / 100, Math.floor((100 * windowWidth) / PAGE_MIN_W) / 100));
}

function read(): number {
  const n = Number(localStorage.getItem(KEY));
  return (DISPLAY_SCALES as readonly number[]).includes(n) ? n : 100;
}

let chosen = read();
let applied = 1;
const listeners = new Set<() => void>();

async function apply() {
  if (!isTauri()) {
    document.documentElement.style.zoom = String(fittingScale(chosen, window.innerWidth));
    return;
  }
  try {
    // Largeur de la fenêtre elle-même : `innerWidth` change avec l'agrandissement.
    const win = getCurrentWindow();
    const [size, dpi] = await Promise.all([win.innerSize(), win.scaleFactor()]);
    if (!size.width) return; // fenêtre réduite dans la barre des tâches
    const next = fittingScale(chosen, size.width / dpi);
    if (next === applied) return;
    applied = next;
    await getCurrentWebview().setZoom(next);
  } catch (e) {
    console.error("taille de l'affichage", e);
  }
}

/** Fenêtre principale seulement : les overlays et les widgets gardent leur propre taille. */
export function startDisplayScale() {
  void apply();
  window.addEventListener("resize", () => void apply());
}

export function setDisplayScale(v: number) {
  chosen = v;
  localStorage.setItem(KEY, String(v));
  listeners.forEach((l) => l());
  void apply();
}

export const useDisplayScale = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => chosen,
  );
