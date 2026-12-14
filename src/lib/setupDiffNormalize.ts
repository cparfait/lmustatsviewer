/**
 * Normalisation d'une comparaison de setups avant affichage.
 *
 * La comparaison Rust (`diff_svm`) compare l'index brut de chaque réglage. Deux
 * cas donnent alors un faux écart, ou un écart qui n'a aucun sens :
 *
 * 1. **Même valeur affichée, index différent** : une gomme « Medium » est à
 *    l'index 0 sur une voiture et à l'index 1 sur une autre ; un carburant ou une
 *    énergie porte une estimation de tours entre parenthèses (« 96.0l (19.3 laps) »)
 *    qui dépend du circuit ; une gomme peut être précédée de son usure (« 55% Medium ») ;
 *    les nombres changent d'écriture (« 9,000 » / « 9000 », « 40 % » / « 40% »).
 * 2. **Réglage sans effet** des deux côtés (« N/A », « Non-adjustable ») ou clé
 *    qui ne sert jamais (symétrie, centre de gravité non réglable) : bruit.
 *
 * Règle prudente : la normalisation **retire** des écarts, elle n'en ajoute
 * jamais. Deux index identiques restent « égaux » même si leurs libellés
 * diffèrent (setup écrit dans une autre langue du jeu : « Détaché » / « Detached »).
 */

import type { SetupDiffParam, SetupDiffSection } from "@/lib/api";

/** Clés qui ne comptent jamais dans une comparaison (masquées). */
const NOISE_KEYS = /^(Symmetric|CG(Height|Right|Rear)Setting)$/i;

/** Libellés « sans effet » écrits par le jeu (toutes langues vues dans les `.svm`). */
const INERT = /^(n\/a|non[- ]?adjustable|non r[ée]glable|no ajustable|nicht einstellbar|non regolabile|n[ãa]o ajust[áa]vel)$/i;

/** Réglages dont le commentaire porte une estimation de tours entre parenthèses. */
const FUEL_KEYS = /^(VirtualEnergy|FuelCapacity|Fuel)Setting$/i;

/** Noms de gomme du jeu → nom canonique (FR, EN, ES, DE, IT, PT). */
const COMPOUND: [RegExp, string][] = [
  [/^(soft|tendre|blando|weich|morbida|macio|mole)$/, "soft"],
  [/^(medium|moyen|medio|mittel|media|m[ée]dio)$/, "medium"],
  [/^(hard|dur|duro|hart|dura)$/, "hard"],
  [/^(wet|pluie|lluvia|regen|bagnato|chuva|intermediate|interm[ée]diaire)$/, "wet"],
];

/** Un réglage est-il du bruit pur (masqué de la comparaison) ? */
export function isNoiseSetupKey(key: string): boolean {
  return NOISE_KEYS.test(key.trim());
}

/** Le libellé dit-il que le réglage n'existe pas sur cette voiture ? */
export function isInertComment(comment: string | null | undefined): boolean {
  return comment != null && INERT.test(comment.trim());
}

/** Nombres réécrits d'une seule façon : « 9,000 » → « 9000 », « 1.50 » → « 1.5 ». */
function canonicalNumbers(s: string): string {
  return s
    .replace(/(\d),(\d{3})(?!\d)/g, "$1$2")
    .replace(/-?\d+(?:\.\d+)?/g, (n) => String(Number(n)))
    .replace(/\s*%/g, "%");
}

/**
 * Valeur affichée d'un réglage, réduite à ce qui compte pour comparer :
 * minuscules, espaces resserrés, nombres canoniques, estimation de tours retirée
 * (carburant, énergie), usure en tête retirée et nom traduit (gomme).
 */
export function normalizeSetupValue(key: string, comment: string): string {
  let s = comment.trim().toLowerCase().replace(/\s+/g, " ");
  if (FUEL_KEYS.test(key)) s = s.replace(/\s*\([^)]*\)\s*$/, "");
  if (/compound/i.test(key)) {
    s = s.replace(/^\d+(?:\.\d+)?\s*%\s*/, "");
    for (const [rx, name] of COMPOUND) if (rx.test(s)) s = name;
  }
  return canonicalNumbers(s).trim();
}

/** Écart retenu pour une ligne : seulement retiré, jamais ajouté. */
function keepDiff(p: SetupDiffParam): boolean {
  if (!p.is_diff) return false;
  if (p.comment_a == null || p.comment_b == null) return true;
  if (isInertComment(p.comment_a) && isInertComment(p.comment_b)) return false;
  return normalizeSetupValue(p.key, p.comment_a) !== normalizeSetupValue(p.key, p.comment_b);
}

/**
 * Comparaison nettoyée : clés de bruit et lignes sans effet des deux côtés
 * masquées, faux écarts (même valeur écrite autrement) remis à « égal ».
 * Les sections vidées disparaissent. Fonction pure (entrée non modifiée).
 */
export function normalizeSetupDiffs(sections: readonly SetupDiffSection[]): SetupDiffSection[] {
  const out: SetupDiffSection[] = [];
  for (const s of sections) {
    const params = s.params
      .filter((p) => !isNoiseSetupKey(p.key) && !(isInertComment(p.comment_a) && isInertComment(p.comment_b)))
      .map((p) => {
        const d = keepDiff(p);
        return d === p.is_diff ? p : { ...p, is_diff: d };
      });
    if (params.length) out.push({ name: s.name, params });
  }
  return out;
}
