/**
 * Libellés des options du menu des stands, dans toutes les langues du jeu (module pur).
 *
 * Le menu lu par l'API REST garde les **noms** d'éléments en anglais (« TIRES: »,
 * « FUEL: », « DAMAGE: ») mais traduit les **options** dans la langue du jeu : en
 * français « Aucun changement », « Neuf Medium », « Neuf Mouillé », « Pneus mixtes »
 * (relevé le 2026-12-08 sur LMU en marche). Les termes ci-dessous viennent des
 * dictionnaires du jeu (`Support/Languages/*.dic`), anglais compris.
 *
 * Comparaison sans accents ni casse (`fold`). Les gommes sont reconnues par mot entier
 * pour les langues latines (« dur » ne doit pas trouver « durable ») ; pour le japonais,
 * le coréen et le chinois, par sous-chaîne.
 */

/** Minuscules, sans accents, espaces simples. */
export function fold(s: string): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface Matcher {
  test(text: string): boolean;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Mots latins (mot entier) + termes CJK (sous-chaîne), sur le texte replié. */
function terms(latin: string[], cjk: string[] = [], extra?: RegExp): Matcher {
  const parts: string[] = [];
  if (latin.length) parts.push(`(?:^|[^a-z0-9])(?:${latin.map((w) => esc(fold(w))).join("|")})(?![a-z0-9])`);
  if (cjk.length) parts.push(`(?:${cjk.map(esc).join("|")})`);
  const re = new RegExp(parts.join("|"));
  return { test: (text: string) => re.test(fold(text)) || (extra ? extra.test(text) : false) };
}

/** « Aucun changement » (élément laissé tel quel). */
export const NO_CHANGE: Matcher = terms(
  ["no change", "unchanged", "aucun changement", "pas de changement", "sin cambios", "keine veranderung", "nessuna modifica", "sem alteracao", "bez zmian"],
  ["変更なし", "변경 없음", "不更换"],
  /^\s*-\s*$/,
);

/** Option sans objet (« N/A », « INVALID ») : jamais choisie. */
export const NOT_AVAILABLE: Matcher = terms(["n/a", "n/v", "n/d", "invalid", "b.d."], ["无"]);

/** « Pneus mixtes » : combinaison par roue, jamais choisie pour un changement. */
export const MIXED: Matcher = terms(
  ["mixed tires", "mixed tyres", "pneus mixtes", "gemischte reifen", "gomme miste", "pneus mistos", "mieszane opony", "neumaticos mixtos"],
  ["混合タイヤ", "혼합 타이어"],
);

/** Train usé (« Usé Medium ») : on préfère un neuf. */
export const USED: Matcher = terms(["used", "use", "usado", "gebraucht", "usata", "usate", "zuzyte"], ["使用済み", "사용됨", "用过的"]);

export const COMPOUND: Record<"soft" | "medium" | "hard" | "wet", Matcher> = {
  soft: terms(["soft", "tendre", "souple", "blando", "weich", "morbida", "morbide", "macio", "miekkie"], ["ソフト", "소프트", "软胎"]),
  medium: terms(["medium", "medio", "media", "medie", "mittel", "srednie"], ["中性胎"]),
  hard: terms(["hard", "dur", "duro", "hart", "dura", "dure", "twarde"], ["ハード", "하드", "硬胎"]),
  wet: terms(
    ["wet", "wets", "rain", "monsoon", "intermediate", "inter", "mouille", "pluie", "mojado", "lluvia", "nass", "regen", "bagnato", "pioggia", "molhado", "chuva", "mokro", "deszcz"],
    ["ウェット", "젖음", "雨胎"],
  ),
};

export const REPAIR_ALL: Matcher = terms(
  ["repair all", "tout reparer", "reparar todo", "alles reparieren", "ripara tutto", "reparar tudo", "napraw wszystko"],
  ["すべて修理", "모두 수리", "修复全部"],
);
export const REPAIR_BODY: Matcher = terms(
  ["repair body", "reparer la carrosserie", "reparar carroceria", "chassis reparieren", "ripara carrozzeria", "napraw karoserie"],
  ["車体を修理", "차체 수리", "修复车体"],
);
export const REPAIR_NONE: Matcher = terms(
  ["do not repair", "don't repair", "ne pas reparer", "no reparar", "nicht reparieren", "non riparare", "nao reparar", "nie naprawiaj"],
  ["修理しない", "수리 금지", "不进行维修"],
);

/** « Oui » (purger la pénalité). */
export const YES: Matcher = terms(["yes", "oui", "si", "ja", "sim", "tak", "serve"], ["はい", "네", "是"]);

/** Gomme d'un libellé (option du menu ou nom de gomme de la télémétrie). */
export function compoundOf(text: string): "soft" | "medium" | "hard" | "wet" | null {
  if (!text || NO_CHANGE.test(text) || MIXED.test(text) || NOT_AVAILABLE.test(text)) return null;
  for (const k of ["wet", "soft", "hard", "medium"] as const) if (COMPOUND[k].test(text)) return k;
  return null;
}

/** Option qui monte des pneus (ni « aucun changement », ni mixte, ni sans objet). */
export function isTyreFit(text: string): boolean {
  return !!text.trim() && !NO_CHANGE.test(text) && !MIXED.test(text) && !NOT_AVAILABLE.test(text);
}
