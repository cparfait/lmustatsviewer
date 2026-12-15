import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

/**
 * Mémoire des filtres / tris / vues de chaque page : quitter un onglet puis y
 * revenir retrouve exactement le même affichage (retour utilisateur : « les
 * filtres se remettaient à zéro à chaque affichage »).
 *
 * Deux niveaux, un seul état :
 * - **en mémoire** (toutes les clés) : le temps que l'app tourne ;
 * - **sur disque** (clés déclarées `persist`) : retrouvées au lancement suivant
 *   (retour utilisateur 2026-12 : « sauver les filtres appliqués quand on relance
 *   l'app »). Une seule entrée `localStorage` (`PERSIST_STORAGE_KEY`) regroupe
 *   toutes les clés persistées. Une valeur relue d'un autre type que la valeur
 *   par défaut, ou hors de la liste `allowed`, est ignorée (retour au défaut) ;
 *   une valeur devenue introuvable dans les données (circuit, voiture, version…
 *   disparus) est remise au défaut par `useDropStaleChoice`.
 *
 * Les `Set` sont conservés tels quels en mémoire et enregistrés en tableau.
 */
const memory = new Map<string, unknown>();

/** Clés déclarées `selection` : oubliées quand on change de page par le menu. */
const selectionKeys = new Set<string>();

/**
 * Oublie les sélections mémorisées (voiture, circuit, combo, n° de page…) : une page
 * ouverte depuis le menu repart de sa vue de base. Les filtres des tableaux, eux,
 * restent (retour utilisateur 2026-12 : « revenir à la page de base sauf quand un
 * filtre a été activé dans un tableau »).
 */
export function clearPageSelections(): void {
  for (const k of selectionKeys) memory.delete(k);
}

/** Entrée `localStorage` unique des filtres persistés (versionnée). */
export const PERSIST_STORAGE_KEY = "lmu-page-filters-v1";

/** Sous-ensemble de `Storage` utilisé (permet un faux stockage dans les tests). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Forme enregistrée d'un `Set` (JSON ne sait pas les sérialiser). */
type EncodedSet = { $set: unknown[] };

function encode(value: unknown): unknown {
  return value instanceof Set ? ({ $set: [...value] } satisfies EncodedSet) : value;
}

function decode(raw: unknown): unknown {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && Array.isArray((raw as EncodedSet).$set)) {
    return new Set((raw as EncodedSet).$set);
  }
  return raw;
}

/** Même « forme » que la valeur par défaut : type primitif, `Set`, tableau, objet. */
function sameShape(value: unknown, fallback: unknown): boolean {
  if (fallback instanceof Set) return value instanceof Set;
  if (Array.isArray(fallback)) return Array.isArray(value);
  if (fallback === null) return value === null || typeof value === "string";
  if (typeof fallback === "object") return !!value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Set);
  return typeof value === typeof fallback;
}

/** Contenu brut de l'entrée unique ; `{}` si absente, illisible ou stockage indisponible. */
export function readPersistedAll(storage: KeyValueStorage | null): Record<string, unknown> {
  if (!storage) return {};
  try {
    const parsed: unknown = JSON.parse(storage.getItem(PERSIST_STORAGE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Valeur persistée de `key`, ou `undefined` si absente ou inutilisable (forme
 * différente de `fallback`, ou hors de `allowed` quand la liste est donnée).
 */
export function readPersisted<T>(
  storage: KeyValueStorage | null,
  key: string,
  fallback: T,
  allowed?: readonly T[],
): T | undefined {
  const all = readPersistedAll(storage);
  if (!(key in all)) return undefined;
  const value = decode(all[key]);
  if (!sameShape(value, fallback)) return undefined;
  if (allowed && !allowed.includes(value as T)) return undefined;
  return value as T;
}

/** Enregistre `value` sous `key` dans l'entrée unique (erreurs de stockage ignorées). */
export function writePersisted(storage: KeyValueStorage | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    const all = readPersistedAll(storage);
    all[key] = encode(value);
    storage.setItem(PERSIST_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* stockage plein ou indisponible : la mémoire de session suffit */
  }
}

/**
 * Choix devenu invalide : non vide (≠ `empty`) et absent de la liste des choix
 * possibles. Une liste vide n'invalide rien (données pas encore chargées, hors
 * ligne…) : on ne jette pas le filtre d'un joueur faute de données.
 */
export function isStaleChoice<T>(value: T, options: readonly T[] | null | undefined, empty: T): boolean {
  if (!options || options.length === 0) return false;
  return !Object.is(value, empty) && !options.includes(value);
}

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export interface PageStateOptions<T> {
  /** Ignore la valeur mémorisée (ex. lien profond qui impose ses propres filtres). */
  fresh?: boolean;
  /** Conserve aussi la valeur d'un lancement de l'app à l'autre. */
  persist?: boolean;
  /** Valeurs acceptées à la relecture du disque (ex. clés de tri) ; autre → défaut. */
  allowed?: readonly T[];
  /** Remet en état une valeur relue du disque (champs manquants, date passée…). */
  revive?: (stored: T) => T;
  /**
   * Sélection (et non filtre) : gardée au retour depuis une sous-page, oubliée quand
   * on rouvre la page depuis le menu (`clearPageSelections`). Jamais persistée.
   */
  selection?: boolean;
}

/**
 * `useState` dont la valeur survit au démontage de la page. `key` doit être
 * unique dans l'app (convention `page.champ`). Le 3ᵉ argument est soit `fresh`
 * (booléen, forme historique), soit des `PageStateOptions`.
 */
export function usePageState<T>(
  key: string,
  initial: T | (() => T),
  options: boolean | PageStateOptions<T> = false,
): [T, Dispatch<SetStateAction<T>>] {
  const { fresh = false, persist = false, allowed, revive, selection = false } =
    typeof options === "boolean" ? { fresh: options } : options;
  if (selection) selectionKeys.add(key);
  const [value, setValue] = useState<T>(() => {
    const fallback = typeof initial === "function" ? (initial as () => T)() : initial;
    if (fresh) return fallback;
    if (memory.has(key)) return memory.get(key) as T;
    if (persist) {
      const stored = readPersisted(browserStorage(), key, fallback, allowed);
      if (stored !== undefined) return revive ? revive(stored) : stored;
    }
    return fallback;
  });
  useEffect(() => {
    memory.set(key, value);
    if (persist) writePersisted(browserStorage(), key, value);
  }, [key, value, persist]);
  return [value, setValue];
}

/**
 * Remet `value` à `empty` si, une fois la liste des choix chargée (non vide),
 * elle n'y figure plus (circuit, voiture ou version disparus depuis le dernier
 * lancement). Vérifié **une fois** par affichage de la page, à la première liste
 * disponible : on ne touche pas aux choix faits ensuite par le joueur.
 */
export function useDropStaleChoice<T>(
  value: T,
  setValue: (v: T) => void,
  options: readonly T[] | null | undefined,
  empty: T,
) {
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current || !options || options.length === 0) return;
    checked.current = true;
    if (isStaleChoice(value, options, empty)) setValue(empty);
    // Seule l'arrivée de la liste déclenche la vérification.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options]);
}

/**
 * `useEffect` qui ne s'exécute que quand une dépendance **change** — jamais au
 * montage. Sert aux remises à zéro en cascade (circuit → tracé, filtre → page 1)
 * qui, lancées au montage, effaceraient les valeurs restaurées par
 * `usePageState`. Comparaison aux dépendances précédentes (et non un simple
 * drapeau « premier rendu ») pour rester correct sous `StrictMode`, qui rejoue
 * les effets au montage.
 */
export function useChangeEffect(effect: () => void, deps: readonly unknown[]) {
  const prev = useRef(deps);
  useEffect(() => {
    const changed = deps.some((d, i) => !Object.is(d, prev.current[i]));
    prev.current = deps;
    if (changed) effect();
    // `effect` est volontairement hors dépendances : seules `deps` déclenchent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
