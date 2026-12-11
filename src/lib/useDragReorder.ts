/**
 * Liste réordonnable : poignée à saisir à la souris (ou au doigt), flèches ↑ ↓ au clavier.
 *
 * Glisser **au pointeur**, pas en glisser-déposer HTML : sous Windows, Tauri intercepte
 * le glisser-déposer natif de la fenêtre (dépôt de fichiers) et `dragover` / `drop`
 * n'arrivent jamais à la page.
 */

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/** Copie de `list` où l'élément `from` est déplacé à la place `to`. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Place visée par le pointeur : la ligne dont le milieu est le plus proche de `y`. */
export function dropIndex(y: number, rows: readonly { top: number; bottom: number }[]): number {
  let best = -1;
  let dist = Infinity;
  rows.forEach((r, i) => {
    const d = Math.abs(y - (r.top + r.bottom) / 2);
    if (d < dist) {
      dist = d;
      best = i;
    }
  });
  return best;
}

/**
 * `onMove(from, to)` : l'appelant réordonne et enregistre. `rowRef(i)` va sur chaque ligne,
 * `handleProps(i)` sur la poignée (un bouton). `drag` / `over` : pour l'affichage.
 */
export function useDragReorder(count: number, onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const rows = useRef<(HTMLElement | null)[]>([]);

  const rowRef = (i: number) => (el: HTMLElement | null) => {
    rows.current[i] = el;
  };

  const target = (y: number) =>
    dropIndex(
      y,
      rows.current.slice(0, count).map((el) => el?.getBoundingClientRect() ?? { top: Infinity, bottom: Infinity }),
    );

  const finish = () => {
    setDrag(null);
    setOver(null);
  };

  const handleProps = (i: number) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || count < 2) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag(i);
      setOver(i);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (drag === null) return;
      const to = target(e.clientY);
      if (to >= 0 && to !== over) setOver(to);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      if (drag === null) return;
      const to = target(e.clientY);
      if (to >= 0 && to !== drag) onMove(drag, to);
      finish();
    },
    onPointerCancel: finish,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "ArrowUp" && i > 0) {
        e.preventDefault();
        onMove(i, i - 1);
      } else if (e.key === "ArrowDown" && i < count - 1) {
        e.preventDefault();
        onMove(i, i + 1);
      }
    },
  });

  return { drag, over, rowRef, handleProps };
}
