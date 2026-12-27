/**
 * Réponses des lectures publiques lourdes, gardées quelques dizaines de secondes en mémoire.
 *
 * Promesse faite au joueur : effacé ou anonyme, il disparaît TOUT DE SUITE. Le cache est donc
 * vidé à chaque effacement et à chaque changement de profil ; les commandes d'administration,
 * qui tournent dans un autre processus, avancent un compteur en base relu par le serveur.
 */
import type { Db } from "./db.js";

export interface CacheOptions {
  /** Durée de vie (ms) ; 0 = pas de cache. */
  ttlMs: number;
  /** Relecture du compteur en base, au plus une fois par période (ms). */
  syncMs?: number;
  maxEntries?: number;
  /** Taille totale des réponses gardées (caractères). */
  maxChars?: number;
}

export const DEFAULT_CACHE: CacheOptions = { ttlMs: 45_000 };

interface Entry {
  at: number;
  size: number;
  body: Promise<string>;
}

export class ReadCache {
  private entries = new Map<string, Entry>();
  private chars = 0;
  private epoch: string | null = null;
  private syncedAt = -Infinity;

  constructor(private db: Db, private opts: CacheOptions = DEFAULT_CACHE, private now: () => number = Date.now) {}

  /** JSON de `load()`, gardé `ttlMs`. Des demandes simultanées partagent le même calcul. */
  async json(key: string, load: () => Promise<unknown>): Promise<string> {
    if (this.opts.ttlMs <= 0) return JSON.stringify(await load());
    await this.sync();
    const hit = this.entries.get(key);
    if (hit && this.now() - hit.at < this.opts.ttlMs) return hit.body;
    this.drop(key);
    const entry: Entry = { at: this.now(), size: 0, body: load().then((v) => JSON.stringify(v)) };
    this.entries.set(key, entry);
    try {
      const body = await entry.body;
      // Vidé pendant le calcul : la réponse sert à ceux qui l'attendaient, elle n'est pas gardée.
      if (this.entries.get(key) === entry) {
        entry.size = body.length;
        this.chars += body.length;
        this.trim();
      }
      return body;
    } catch (e) {
      // Un échec n'est jamais gardé.
      if (this.entries.get(key) === entry) this.drop(key);
      throw e;
    }
  }

  clear(): void {
    this.entries.clear();
    this.chars = 0;
  }

  private drop(key: string): void {
    this.chars -= this.entries.get(key)?.size ?? 0;
    this.entries.delete(key);
  }

  /** Mémoire bornée : les plus anciennes réponses partent d'abord. */
  private trim(): void {
    const { maxEntries = 300, maxChars = 12_000_000 } = this.opts;
    for (const key of this.entries.keys()) {
      if (this.entries.size <= maxEntries && this.chars <= maxChars) return;
      this.drop(key);
    }
  }

  /** Une commande d'administration est passée depuis la dernière lecture : on repart de zéro. */
  private async sync(): Promise<void> {
    if (this.now() - this.syncedAt < (this.opts.syncMs ?? 2_000)) return;
    this.syncedAt = this.now();
    const [row] = await this.db.query<{ n: string | number }>("select n from cache_epoch");
    const epoch = String(row?.n ?? "");
    if (this.epoch !== null && epoch !== this.epoch) this.clear();
    this.epoch = epoch;
  }
}

/** Signale au serveur (autre processus) que des données ont été masquées ou effacées. */
export async function bumpCacheEpoch(db: Db): Promise<void> {
  await db.query("update cache_epoch set n = n + 1");
}
