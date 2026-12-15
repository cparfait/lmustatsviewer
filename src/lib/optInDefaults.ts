/**
 * Coach IA et régie tablette : éteints tant que le joueur ne les a pas activés (D-83), à
 * l'installation comme à la mise à jour. Jusqu'à la 1.0.10 ils étaient allumés d'office, sans
 * que rien ne soit enregistré : pour un réglage absent, on cherche donc une trace d'usage.
 * `init` (`stores/app.ts`) lui passe les réglages et enregistre la réponse.
 */

/** Réglage enregistré (choix du joueur) s'il existe, sinon allumé seulement si l'option a servi. */
export function optInDefault(saved: string | undefined, used: boolean): boolean {
  return saved ? saved !== "false" && saved !== "0" : used;
}

/**
 * Coach IA déjà réglé : fournisseur personnalisé, fournisseur sans clé (Ollama), ou clé saisie.
 * `ai_key_enc_<id>` reste dans la base (vide) quand la clé est dans le coffre de Windows : si le
 * coffre ne répond pas, on ne prend pas ce joueur pour quelqu'un qui n'a jamais rien réglé.
 */
export function coachWasUsed(o: {
  cfg: Record<string, string>;
  providers: readonly string[];
  customCount: number;
  keys: Record<string, string>;
  needsKey: (id: string) => boolean;
}): boolean {
  if (o.customCount > 0) return true;
  return o.providers.some((id) => !o.needsKey(id) || !!o.keys[id] || `ai_key_enc_${id}` in o.cfg);
}

/** Tablettes déjà vues sur ce PC (`lib/regie.ts`). */
export const REGIE_KNOWN_KEY = "regie_known_devices";

/** Vrai si une tablette s'est déjà connectée à la régie de ce PC. */
export function hasKnownRegieDevice(): boolean {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(REGIE_KNOWN_KEY) ?? "[]");
    return Array.isArray(v) && v.length > 0;
  } catch {
    return false;
  }
}
