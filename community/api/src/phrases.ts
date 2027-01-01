/**
 * Questions que l'ingénieur radio n'a pas comprises (D-132), envoyées par l'app à la demande du
 * pilote. Aucun lien avec un compte : ni installation, ni adresse, ni heure, seulement le jour.
 * L'app masque déjà les noms ; ici on refuse ce qui ressemble à une adresse ou à un numéro.
 */
import { z } from "zod";
import type { Db } from "./db.js";

/** Fois comptées au plus par envoi et par phrase : le nombre vient de l'app, il ne doit pas suffire à passer en tête. */
export const MAX_PER_SEND = 5;

/** Phrases non redites depuis : effacées. */
export const KEEP_DAYS = 365;

const phrase = z
  .string()
  // « <unk> » d'une dictée : retiré, le reste de la phrase sert toujours.
  .transform((s) => s.replace(/<\w+>|[<>]/g, " ").replace(/\s+/g, " ").trim().toLowerCase())
  // Caractères de contrôle : jamais dans une phrase dictée.
  .refine((s) => s.length >= 3 && s.length <= 140 && !/[\u0000-\u001f\u007f@]|https?:|www\./.test(s) && (s.match(/\d/g) ?? []).length <= 6);

const item = z.object({
  text: phrase,
  lang: z.string().regex(/^[a-z]{2}$/),
  why: z.enum(["none", "wrong"]),
  n: z.number().int().min(0).max(999),
  topic: z.string().regex(/^[A-Za-z]{1,40}$/).optional(),
});

/**
 * Chaque phrase est jugée seule et une phrase refusée est simplement écartée : avant, un seul « < »
 * faisait refuser les 50 du lot, que l'app renvoyait ensuite en vain à chaque envoi (P-14).
 */
export const phrasesBatch = z.object({
  app_version: z.string().regex(/^[\w.+-]{1,40}$/),
  phrases: z
    .array(z.unknown())
    .min(1)
    .max(50)
    .transform((list) => list.map((p) => item.safeParse(p)).flatMap((r) => (r.success ? [r.data] : []))),
});

export async function savePhrases(db: Db, batch: z.infer<typeof phrasesBatch>): Promise<void> {
  await db.transaction(async (tx) => {
    const seen = new Map<string, number>();
    for (const p of batch.phrases) {
      const key = [p.lang, p.why, p.text, p.topic ?? ""].join("|");
      const before = seen.get(key) ?? 0;
      const n = Math.min(p.n, MAX_PER_SEND - before);
      seen.set(key, before + n);
      await tx.query(
        `insert into missed_phrases (lang, why, phrase, topic, n, app_version) values ($1, $2, $3, $4, $5, $6)
         on conflict (lang, why, phrase, topic) do update
           set n = missed_phrases.n + excluded.n, app_version = excluded.app_version, last_day = current_date`,
        [p.lang, p.why, p.text, p.topic ?? "", n, batch.app_version],
      );
    }
    await tx.query("delete from missed_phrases where last_day < current_date - $1::int", [KEEP_DAYS]);
  });
}

export interface PhraseRow {
  id: number;
  lang: string;
  why: string;
  phrase: string;
  topic: string;
  n: number;
  app_version: string;
  last_day: string;
}

/** Les plus fréquentes d'abord (page d'administration, commande `phrases`). */
export function topPhrases(db: Db, limit = 200): Promise<PhraseRow[]> {
  return db.query<PhraseRow>(
    `select id::int as id, lang, why, phrase, topic, n, app_version, to_char(last_day, 'YYYY-MM-DD') as last_day
     from missed_phrases order by n desc, last_day desc, id desc limit $1`,
    [limit],
  );
}
