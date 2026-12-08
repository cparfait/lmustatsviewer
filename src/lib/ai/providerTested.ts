/**
 * Fournisseurs IA testés avec succès (bouton « Tester la connexion » ou « Tester l'IA ») :
 * gardé d'une séance à l'autre, par fournisseur et par clé (empreinte seulement, jamais la
 * clé). Le voyant vert d'un fournisseur demande un test réussi ET un service qui répond.
 */
import { useSyncExternalStore } from "react";

const STORAGE = "aiProviderTested";

/** Empreinte courte d'une clé (FNV-1a) : change quand la clé change. */
function fingerprint(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function read(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

let snapshot = read();
const listeners = new Set<() => void>();

function write(next: Record<string, string>) {
  snapshot = next;
  try {
    localStorage.setItem(STORAGE, JSON.stringify(next));
  } catch {
    /* stockage plein ou indisponible : l'état reste en mémoire */
  }
  listeners.forEach((l) => l());
}

/** Note le résultat d'un test de connexion pour ce fournisseur et cette clé. */
export function markProviderTested(id: string, apiKey: string, ok: boolean): void {
  const next = { ...snapshot };
  if (ok) next[id] = fingerprint(apiKey);
  else delete next[id];
  write(next);
}

export function isProviderTested(id: string, apiKey: string, state = snapshot): boolean {
  return state[id] === fingerprint(apiKey);
}

/** Vrai si ce fournisseur a réussi un test avec cette clé (réactif). */
export function useProviderTested(id: string, apiKey: string): boolean {
  const state = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
  return isProviderTested(id, apiKey, state);
}
