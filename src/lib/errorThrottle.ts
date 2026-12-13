/**
 * Bornage des erreurs JS globales avant le journal `app.log` (`frontGuard.ts`).
 *
 * Une erreur qui se répète dans une boucle de rendu ou un `setInterval` à 20 Hz
 * noierait le journal (et le rapport de bug) en quelques minutes. Règles :
 * - ligne bornée à `maxLen` caractères (pile comprise, raccourcie) ;
 * - un même message au plus une fois par `windowMs` ; les répétitions tues sont
 *   comptées et annoncées avec l'occurrence suivante écrite ;
 * - au plus `maxPerWindow` lignes toutes erreurs confondues par fenêtre ;
 * - mémoire bornée (`maxKeys` messages suivis, les plus anciens oubliés).
 * Module pur (horloge injectable) : testé dans `frontGuard.suite.ts`.
 */

export interface ErrorThrottleOptions {
  windowMs?: number;
  maxLen?: number;
  maxPerWindow?: number;
  maxKeys?: number;
  now?: () => number;
}

interface Seen {
  lastEmit: number;
  suppressed: number;
}

/** Coupe à `max` caractères (points de suspension compris). */
export function clip(s: string, max: number): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length <= max ? one : `${one.slice(0, Math.max(0, max - 1))}…`;
}

/** Pile courte : les `lines` premières lignes utiles, séparées par « ← ». */
export function shortStack(stack: string | undefined, lines = 4): string {
  if (!stack) return "";
  return stack
    .split("\n")
    .map((l) => l.trim().replace(/^at\s+/, ""))
    // Première ligne d'une pile V8 = « Error: message » : déjà dans le message.
    .filter((l, i) => l && !(i === 0 && !/[/\\:]\d+/.test(l)))
    .slice(0, lines)
    .join(" ← ");
}

export function createErrorThrottle(opts: ErrorThrottleOptions = {}) {
  const windowMs = opts.windowMs ?? 60_000;
  const maxLen = opts.maxLen ?? 400;
  const maxPerWindow = opts.maxPerWindow ?? 20;
  const maxKeys = opts.maxKeys ?? 200;
  const now = opts.now ?? Date.now;
  const seen = new Map<string, Seen>();
  let windowStart = -Infinity;
  let emittedInWindow = 0;

  /**
   * Ligne à écrire pour ce message (et cette pile), ou `null` s'il faut se taire.
   * La clé de répétition est le message seul (borné).
   */
  function take(message: string, stack?: string): string | null {
    const t = now();
    const key = clip(message, maxLen);
    const prev = seen.get(key);
    if (prev && t - prev.lastEmit < windowMs) {
      prev.suppressed++;
      return null;
    }
    if (t - windowStart >= windowMs) {
      windowStart = t;
      emittedInWindow = 0;
    }
    if (emittedInWindow >= maxPerWindow) {
      if (prev) prev.suppressed++;
      return null;
    }
    emittedInWindow++;
    const repeats = prev?.suppressed ?? 0;
    // Réinsertion : l'ordre de la Map suit la dernière écriture (oubli des plus anciens).
    seen.delete(key);
    seen.set(key, { lastEmit: t, suppressed: 0 });
    while (seen.size > maxKeys) seen.delete(seen.keys().next().value as string);
    const suffix = repeats > 0 ? ` (+${repeats} répétition${repeats > 1 ? "s" : ""} tue${repeats > 1 ? "s" : ""})` : "";
    const st = shortStack(stack);
    const body = st ? `${message} @ ${st}` : message;
    return clip(body, Math.max(0, maxLen - suffix.length)) + suffix;
  }

  return { take };
}
