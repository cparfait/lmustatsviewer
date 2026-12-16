import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

/** Dernier palier : 1 texte réduit, 2 sans icônes, 3 icônes seules (l'onglet actif garde son nom). */
const MAX_FIT = 3;

/**
 * Menu du haut toujours entier : pose `data-fit` sur la barre, au premier palier où tous les
 * onglets tiennent (pas d'attribut quand la place suffit). Mesuré plutôt que fixé par largeur de
 * fenêtre : la place dépend aussi de la langue, du nom du joueur et des onglets affichés.
 */
export function useFitNav() {
  const nav = useRef<HTMLElement>(null);

  const fit = useCallback(() => {
    const el = nav.current;
    if (!el) return;
    delete el.dataset.fit;
    for (let step = 1; step <= MAX_FIT && el.scrollWidth > el.clientWidth; step++) el.dataset.fit = String(step);
  }, []);

  // À chaque rendu (langue, onglets, page active), avant l'affichage : pas de clignotement.
  useLayoutEffect(fit);

  useEffect(() => {
    const row = nav.current?.parentElement;
    if (!row) return;
    // La rangée et le bloc de droite, jamais la barre elle-même : sa largeur dépend du palier.
    const watch = new ResizeObserver(fit);
    watch.observe(row);
    if (row.lastElementChild) watch.observe(row.lastElementChild);
    void document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, [fit]);

  return nav;
}
