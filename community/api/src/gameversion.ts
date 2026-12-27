/**
 * Versions du jeu : quelle est « la plus récente » ? La version arrive du client ; une seule
 * valeur inventée (« 99.99 ») devenait la dernière version pour tout le monde. Une version ne
 * compte donc comme telle qu'à partir de `RANKED_MIN_DRIVERS` pilotes (règle de D-104).
 */
import type { Db } from "./db.js";

/** Seuil de pilotes distincts à partir duquel un combo est « classé » (spec §9). */
export const RANKED_MIN_DRIVERS = 20;

/** « 1.50 » avant « 1.42 » avant « 1.5 »… : tri numérique, la plus récente d'abord. */
export function versionsDesc(vs: Iterable<string>): string[] {
  const n = (v: string) => v.split(".").map(Number);
  return [...new Set(vs)].sort((a, b) => {
    const [a1, a2 = 0] = n(a);
    const [b1, b2 = 0] = n(b);
    return b1 - a1 || b2 - a2;
  });
}

/**
 * Version de référence (D-104) : la plus récente qui compte au moins `RANKED_MIN_DRIVERS`
 * pilotes ; sinon celle qui en compte le plus (la plus récente à égalité). `""` sans version.
 */
export function referenceVersion(drivers: Map<string, number>): string {
  const versions = versionsDesc(drivers.keys());
  const count = (v: string) => drivers.get(v) ?? 0;
  const ranked = versions.find((v) => count(v) >= RANKED_MIN_DRIVERS);
  return ranked ?? versions.reduce((best, v) => (count(v) > count(best) ? v : best), versions[0] ?? "");
}

/**
 * Version de référence de TOUTE la base : une version plus récente n'est pas encore confirmée.
 * Comptée globalement, un combo peu roulé suit la nouvelle version dès qu'elle est confirmée
 * ailleurs. Les tours d'une version non confirmée restent au classement ; elle n'est juste
 * pas « la dernière ».
 */
export async function gameReference(db: Db): Promise<string> {
  const rows = await db.query<{ v: string; n: number }>(
    `select s.game_minor as v, count(distinct s.install_id)::int as n
     from sessions s join installs i on i.id = s.install_id
     where not i.hidden and s.status <> 'hidden' group by 1`,
  );
  return referenceVersion(new Map(rows.map((r) => [r.v, r.n])));
}

/** `v` n'est pas plus récente que `max`. */
export const upTo = (v: string, max: string) => versionsDesc([v, max])[0] === max;

/** La plus récente des versions confirmées d'une liste ; à défaut, la plus récente tout court. */
export function latestVersion(versions: Iterable<string>, reference: string): string | null {
  const desc = versionsDesc(versions);
  return desc.find((v) => upTo(v, reference)) ?? desc[0] ?? null;
}
