/**
 * Phrases gardées prêtes à dire (D-134) : le fichier audio d'origine (WAV 22 kHz 16 bits,
 * MP3, Opus) reste en mémoire, pas le son décodé. Décodée à 48 kHz en 32 bits, une phrase
 * pèse 4 à 9 fois plus ; la redécoder prend quelques millisecondes, sans disque ni Piper.
 * Les dernières phrases dites restent décodées : le spotter répète souvent les mêmes.
 */

/** Phrases gardées décodées (environ 0,5 Mo chacune). */
export const DECODED_MAX = 12;

/** Ce qu'il faut du contexte audio (une imitation suffit aux tests). */
export type AudioDecoder<B> = { decodeAudioData(bytes: ArrayBuffer): Promise<B> };

export class PhraseCache<B extends object> {
  private readonly encoded = new Map<string, ArrayBuffer>();
  /** Du plus ancien au plus récent. */
  private readonly decoded = new Map<string, B>();

  get size(): number {
    return this.encoded.size;
  }

  has(key: string): boolean {
    return this.encoded.has(key);
  }

  set(key: string, bytes: ArrayBuffer): void {
    this.encoded.set(key, bytes);
    this.decoded.delete(key);
  }

  delete(key: string): void {
    this.encoded.delete(key);
    this.decoded.delete(key);
  }

  clear(): void {
    this.encoded.clear();
    this.decoded.clear();
  }

  /** Son décodé, ou `null` : phrase absente ou illisible (elle est alors oubliée). */
  async get(ctx: AudioDecoder<B>, key: string): Promise<B | null> {
    const ready = this.decoded.get(key);
    if (ready) {
      this.keepDecoded(key, ready);
      return ready;
    }
    const bytes = this.encoded.get(key);
    if (!bytes) return null;
    try {
      // Copie : `decodeAudioData` vide le tampon qu'on lui donne.
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      // Oubliée ou remplacée pendant le décodage : elle ne revient pas dans le cache.
      if (this.encoded.get(key) === bytes) this.keepDecoded(key, buffer);
      return buffer;
    } catch {
      if (this.encoded.get(key) === bytes) this.delete(key);
      return null;
    }
  }

  private keepDecoded(key: string, buffer: B): void {
    this.decoded.delete(key);
    this.decoded.set(key, buffer);
    if (this.decoded.size > DECODED_MAX) this.decoded.delete(this.decoded.keys().next().value!);
  }
}
