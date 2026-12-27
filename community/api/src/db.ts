/**
 * Accès base minimal, commun à Postgres (production, `pg`) et à PGlite (tests) :
 * les deux acceptent le même SQL paramétré `$1, $2…`.
 */
import pg from "pg";

export type Row = Record<string, unknown>;

export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Exécute `fn` dans une transaction (COMMIT si OK, ROLLBACK sinon). */
  transaction<R>(fn: (tx: Db) => Promise<R>): Promise<R>;
}

export function pgDb(pool: pg.Pool): Db {
  return {
    async query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
      return (await pool.query(sql, params)).rows as T[];
    },
    async transaction<R>(fn: (tx: Db) => Promise<R>): Promise<R> {
      const client = await pool.connect();
      // Connexion coupée PENDANT la transaction (Postgres redémarre) : `pool.on("error")` ne
      // couvre que les connexions au repos, et une erreur sans écouteur arrête tout le service.
      let broken: Error | undefined;
      const onError = (e: Error) => { broken = e; };
      client.on("error", onError);
      const tx: Db = {
        query: async <T = Row>(sql: string, params: unknown[] = []) =>
          (await client.query(sql, params)).rows as T[],
        // Pas de transactions imbriquées : on reste dans la même.
        transaction: (inner) => inner(tx),
      };
      try {
        await client.query("BEGIN");
        const out = await fn(tx);
        await client.query("COMMIT");
        return out;
      } catch (e) {
        // Un ROLLBACK impossible ne masque pas l'erreur d'origine ; la connexion est jetée.
        await client.query("ROLLBACK").catch((r: Error) => { broken ??= r; });
        throw e;
      } finally {
        // Connexion cassée : l'écouteur reste, une seconde erreur peut suivre la première.
        if (!broken) client.off("error", onError);
        client.release(broken);
      }
    },
  };
}
