/**
 * Silence radio demandé à la voix : sujet et durée (module pur).
 *
 * « Ne me parle plus de la météo » coupait toute la radio jusqu'à la fin de la séance :
 * l'expression « ne me parle plus » gagnait, le sujet était ignoré, et sans « tour N »
 * le silence n'expirait jamais. Désormais :
 *  - un sujet nommé (météo, stratégie, écarts, chronos, pneus) ne coupe QUE ce sujet ;
 *  - la durée est lue : « pendant 3 tours », « jusqu'au 10e tour », « until lap 10 » ;
 *  - la sécurité (drapeaux, mécanique, box critique, dangers) passe toujours.
 */

export type RadioTopic = "weather" | "strategy" | "gaps" | "laptimes" | "tyres";

/** Mots du sujet, toutes langues (phrase normalisée : minuscules, sans accents). */
export const TOPIC_WORDS: Record<RadioTopic, string[]> = {
  weather: ["meteo", "pluie", "ciel", "weather", "rain", "forecast", "clima", "lluvia", "wetter", "regen", "pioggia", "chuva"],
  strategy: ["strategie", "strategy", "estrategia", "strategia", "arrets", "stops", "paradas", "stopps", "soste"],
  gaps: ["ecart", "ecarts", "gap", "gaps", "positions", "diferencias", "abstand", "abstande", "abstaende", "distacchi", "distacco", "posizioni", "diferencas", "posicoes", "posiciones", "positionen"],
  laptimes: ["chrono", "chronos", "laptimes", "secteurs", "sectors", "sectores", "rundenzeiten", "sektoren", "tempi", "settori", "setores", "cronos"],
  tyres: ["pneus", "pneu", "pressions", "tyres", "tires", "tyre", "tire", "pressures", "neumaticos", "presiones", "reifen", "reifendruck", "gomme", "pressioni", "pressoes"],
};
/** Suites de mots (« lap times », « temps au tour »). */
const TOPIC_PHRASES: Partial<Record<RadioTopic, string[]>> = {
  laptimes: ["temps au tour", "lap times", "lap time", "tiempos de vuelta", "tempi sul giro", "tempos de volta"],
};

/** Préfixes de clé radio coupés par sujet (jamais la sécurité : voir `policy.ts`). */
export const TOPIC_KEYS: Record<RadioTopic, string[]> = {
  weather: ["weather:", "forecast:"],
  strategy: ["pit:open", "pit:closing", "rivalpit:", "leaderpit:", "posture:", "fuel:refuel", "sc:advice", "insights:", "push:", "rivaltyres:"],
  gaps: ["pos:", "gap:", "closing:", "opening:"],
  laptimes: ["lap:", "group:lap", "sector:", "fastest", "delta", "time:"],
  tyres: ["tyres:", "pressure:", "rivaltyres:"],
};

/** Sujet nommé dans la phrase, ou null. */
export function topicOf(norm: string): RadioTopic | null {
  const toks = new Set(norm.split(" "));
  const padded = ` ${norm} `;
  for (const topic of Object.keys(TOPIC_WORDS) as RadioTopic[]) {
    if ((TOPIC_PHRASES[topic] ?? []).some((p) => padded.includes(` ${p} `))) return topic;
    if (TOPIC_WORDS[topic].some((w) => toks.has(w))) return topic;
  }
  return null;
}

const LAP_WORD = "(?:tours?|laps?|vueltas?|runden?|giri|giro|voltas?)";
const ORD = "(?:e|eme|er|ᵉ|th|st|nd|rd|te|ter|o|a|º|ª)?";

/**
 * Tour où le silence s'arrête, ou null (sans fin : jusqu'à « reprends les annonces »).
 *  - « pendant 3 tours », « for 3 laps », « durante 3 vueltas » → tour courant + 3 ;
 *  - « jusqu'au tour 10 », « jusqu'au 10e tour », « until lap 10 » → 10.
 * Un tour déjà passé est ignoré.
 */
export function quietUntilLap(norm: string, currentLap: number): number | null {
  const n = ` ${norm} `;
  const span = new RegExp(` (?:pendant|durant|pour|for|durante|por|para|fur|per) (\\d{1,2}) ${LAP_WORD} `).exec(n);
  if (span) {
    const k = Number(span[1]);
    return k > 0 ? currentLap + k : null;
  }
  const at =
    new RegExp(` ${LAP_WORD} (\\d{1,3}) `).exec(n) ??
    new RegExp(` (\\d{1,3}) ?${ORD} ${LAP_WORD} `).exec(n);
  if (at) {
    const lap = Number(at[1]);
    return lap > currentLap ? lap : null;
  }
  return null;
}
