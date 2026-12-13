/**
 * Historique des discussions du Coach IA (page Coach), gardé sur ce PC.
 *
 * Chaque discussion garde son fil complet (le 1er message porte les données envoyées,
 * nécessaires pour la reprendre) et ses liens (noms et temps cliquables). Rangé dans le
 * stockage local de l'app, jamais envoyé ailleurs. Au-delà de `MAX_CHATS`, ou si la place
 * manque, les plus anciennes sont retirées.
 */

import type { SavedLinks } from "./lapLinks";

export interface SavedChat<T> {
  id: string;
  /** Première question (ou analyse préréglée) : titre dans la liste. */
  title: string;
  /** Dernière réponse enregistrée (ms). */
  updatedAt: number;
  turns: T[];
  links?: SavedLinks;
}

export const MAX_CHATS = 40;

const storageKey = (scope: string) => `coach.history.${scope}`;

export function newChatId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Discussions enregistrées, la plus récente en tête. */
export function loadChats<T>(scope: string): SavedChat<T>[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(scope)) ?? "[]");
    return Array.isArray(raw) ? (raw as SavedChat<T>[]) : [];
  } catch {
    return [];
  }
}

/** Écrit la liste ; place insuffisante → retire les plus anciennes jusqu'à ce que ça tienne. */
function writeChats<T>(scope: string, chats: SavedChat<T>[]): SavedChat<T>[] {
  let list = chats.slice(0, MAX_CHATS);
  for (;;) {
    try {
      if (list.length === 0) localStorage.removeItem(storageKey(scope));
      else localStorage.setItem(storageKey(scope), JSON.stringify(list));
      return list;
    } catch {
      if (list.length <= 1) return list; // même seule elle ne tient pas : on n'insiste pas
      list = list.slice(0, -1);
    }
  }
}

/** Ajoute ou met à jour une discussion (elle passe en tête). */
export function saveChat<T>(scope: string, chat: SavedChat<T>): SavedChat<T>[] {
  const rest = loadChats<T>(scope).filter((c) => c.id !== chat.id);
  return writeChats(scope, [chat, ...rest]);
}

export function deleteChat<T>(scope: string, id: string): SavedChat<T>[] {
  return writeChats(scope, loadChats<T>(scope).filter((c) => c.id !== id));
}

export function purgeChats(scope: string): void {
  localStorage.removeItem(storageKey(scope));
}
