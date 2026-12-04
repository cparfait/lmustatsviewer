/**
 * Abonnements asynchrones d'un effet React (`listen()` de Tauri renvoie une
 * promesse). Si le composant est démonté AVANT que la promesse n'aboutisse, la
 * fonction de désabonnement arrive trop tard : sans garde, l'écouteur reste
 * branché pour toujours. `add` le retire aussitôt dans ce cas.
 *
 *   useEffect(() => {
 *     const bag = listenerBag();
 *     listen("evt", handler).then(bag.add);
 *     return bag.dispose;
 *   }, []);
 */
export function listenerBag(): { add: (unlisten: () => void) => void; dispose: () => void } {
  let alive = true;
  const fns: Array<() => void> = [];
  return {
    add: (unlisten) => {
      if (alive) fns.push(unlisten);
      else unlisten();
    },
    dispose: () => {
      alive = false;
      for (const fn of fns.splice(0)) fn();
    },
  };
}
