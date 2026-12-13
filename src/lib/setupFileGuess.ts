/**
 * Circuit d'un setup importé depuis un fichier (module pur) : deviné d'après le nom de
 * l'archive et le chemin du `.svm` (« GO_Spa_963.zip », « Le Mans/Q.svm »), parmi les
 * dossiers de circuits du jeu. Un choix fait à la main est retenu pour la fois suivante
 * (fenêtre « setup non reconnu »), et passe avant la devinette.
 */

/** Minuscules, sans accents, séparateurs → espaces. */
export function normHint(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\.(zip|svm)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Indice dans le nom → dossiers du jeu, par ordre de préférence.
const ALIASES: [RegExp, RegExp[]][] = [
  [/\b(qatar|losail|lusail)/, [/^qatar$/]],
  [/\b(cota|americas|austin)\b/, [/americas/, /^cota$/]],
  [/\b(spa|francorchamps)\b/, [/^spa$/]],
  [/\b(bahrain|sakhir)/, [/^bahrain$/]],
  [/\b(le ?mans|sarthe|lm24)\b/, [/^lemans$/, /^le mans$/]],
  [/\b(interlagos|sao ?paulo|brazil)/, [/interlagos/]],
  [/\b(paul ?ricard|ricard|castellet)/, [/paulricard/]],
  [/\bfuji/, [/fuji/]],
  [/\b(portimao|algarve)/, [/portimao/]],
  [/\bmonza/, [/monza/]],
  [/\bsebring/, [/sebring/]],
  [/\bsilverstone/, [/^silverstone$/, /^silverstonewec$/, /silverstone/]],
  [/\b(barcelona|catalunya)/, [/barcelona/]],
  [/\b(laguna|seca)\b/, [/laguna/]],
  [/\bdaytona/, [/daytona/]],
  [/\bimola/, [/imola/]],
  [/\blong ?beach/, [/longbeach/]],
  [/\b(watkins|glen)\b/, [/^watkins glen international$/, /watkins/]],
  [/\b(indianapolis|indy)\b/, [/indianapolis/]],
  [/\broad ?atlanta/, [/road atlanta/]],
];

/** Clé retenue pour un choix manuel : nom de l'archive sans chiffres ni version. */
export function rememberKey(source: string): string {
  return normHint(source).replace(/\b(v?\d+[a-z]?)\b/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Dossier de circuit pour `source` (nom du fichier choisi) et `entry` (chemin du `.svm`),
 * ou `null` (setup non reconnu : à choisir). `remembered` : choix manuels précédents.
 */
export function guessCircuit(
  source: string,
  entry: string,
  folders: string[],
  remembered: Record<string, string> = {},
): string | null {
  const known = remembered[rememberKey(source)];
  if (known && folders.includes(known)) return known;
  const hint = ` ${normHint(`${source} ${entry}`)} `;
  const byNorm = folders.map((f) => [f, normHint(f)] as const);
  for (const [re, prefs] of ALIASES) {
    if (!re.test(hint)) continue;
    for (const p of prefs) {
      const hit = byNorm.find(([, n]) => p.test(n));
      if (hit) return hit[0];
    }
  }
  // Repli : un dossier du jeu écrit tel quel dans le nom (« Road Atlanta », « Longbeach »).
  const compact = hint.replace(/\s+/g, "");
  const direct = byNorm
    .map(([f, n]) => [f, n.replace(/\s+/g, "")] as const)
    .filter(([, n]) => n.length >= 4 && compact.includes(n))
    .sort((a, b) => b[1].length - a[1].length)[0];
  return direct ? direct[0] : null;
}
