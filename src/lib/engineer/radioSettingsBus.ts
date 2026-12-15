/**
 * Signal « un réglage de la radio a changé » (module pur) : les sujets coupés et les
 * préférences de chrono vivent dans l'ingénieur, pas dans le store de l'app. Le menu
 * « Ce que dit ton ingénieur » s'y abonne pour suivre ce qui change à la voix.
 */
let rev = 0;
const listeners = new Set<() => void>();

export const radioSettingsBus = {
  bump(): void {
    rev++;
    for (const l of listeners) l();
  },
  rev: (): number => rev,
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
