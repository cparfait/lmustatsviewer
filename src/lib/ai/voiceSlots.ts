/**
 * Chiffres remplis au moment de parler (module pur).
 *
 * Entre la question et la voix, il se passe plusieurs secondes : l'écart ou le carburant
 * cités par l'IA avaient déjà bougé. L'IA écrit donc un repère (`{gap_ahead}`) à la place
 * du chiffre ; l'app met la valeur du moment, juste avant de parler (et de nouveau si la
 * réponse a attendu la fin d'un freinage). Un repère inconnu ou sans valeur retire sa
 * phrase : jamais d'accolade lue à voix haute, jamais de chiffre inventé.
 */
import type { LiveData } from "@/lib/api";
import { sayLap, saySeconds } from "@/lib/engineer/rounding";
import { scopedPosition } from "@/lib/livePosition";
import { computeStrategy, lapsBehindLeader } from "@/lib/strategy";
import { sentences } from "./voiceGuard";

/** Repères donnés à l'IA, avec leur sens et leur unité (que l'IA écrit elle-même). */
const SLOTS = {
  position: "my position (number only)",
  gap_ahead: "gap to the car ahead, in seconds",
  gap_behind: "gap to the car behind, in seconds",
  last_lap: "my last lap time",
  best_lap: "my best lap time",
  fuel_laps: "laps of fuel left, whole number",
  laps_left: "laps left in the session, whole number",
} as const;
export type SlotName = keyof typeof SLOTS;
export type SlotValues = Partial<Record<SlotName, string>>;

/** Valeurs du moment ; une donnée inconnue est absente. */
export function slotValues(d: LiveData | null | undefined, classScope: boolean): SlotValues {
  const out: SlotValues = {};
  if (!d?.session || !d.player) return out;
  const pos = scopedPosition(d.standings, classScope, d.session.track_length);
  if (pos) {
    out.position = String(pos.pos);
    if (pos.gapAhead != null) out.gap_ahead = saySeconds(pos.gapAhead, 1);
    if (pos.gapBehind != null) out.gap_behind = saySeconds(pos.gapBehind, 1);
  }
  if (d.player.last_lap_time > 0) out.last_lap = sayLap(d.player.last_lap_time);
  if (d.player.best_lap_time > 0) out.best_lap = sayLap(d.player.best_lap_time);
  const s = computeStrategy(d.session, d.player, d.telemetry, lapsBehindLeader(d), d.standings);
  if (s && Number.isFinite(s.fuelLapsRemaining)) out.fuel_laps = String(Math.max(0, Math.floor(s.fuelLapsRemaining)));
  if (s?.sessionLapsLeft != null) out.laps_left = String(Math.max(0, Math.round(s.sessionLapsLeft)));
  return out;
}

/** Bloc joint au contexte ; "" si aucune valeur n'est connue. */
export function slotsBlock(v: SlotValues): string {
  const names = (Object.keys(SLOTS) as SlotName[]).filter((k) => v[k] != null);
  if (!names.length) return "";
  return [
    "## Live tags",
    "These values change while you answer. To say one of them, write its tag exactly as shown instead of the number: the app replaces it with the value at the moment of speaking. Write the unit yourself. Never use a tag that is not listed, and never explain the tags.",
    ...names.map((k) => `- {${k}}: ${SLOTS[k]} (now ${v[k]})`),
  ].join("\n");
}

const TAG = /[{[]{1,2}\s*([a-z][a-z _-]*)\s*[}\]]{1,2}/gi;
/** Lettres seules : le nettoyage du texte retire les « _ », un petit modèle change la casse. */
const bare = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const BY_BARE = new Map((Object.keys(SLOTS) as SlotName[]).map((k) => [bare(k), k]));

export const hasSlots = (text: string) => text.search(TAG) >= 0;

/** Remplit les repères ; une phrase dont un repère n'a pas de valeur est retirée. */
export function fillSlots(text: string, v: SlotValues): string {
  if (!hasSlots(text)) return text;
  return sentences(text)
    .flatMap((s) => {
      let missing = false;
      const filled = s.replace(TAG, (m, name: string) => {
        const key = BY_BARE.get(bare(name));
        // Crochets ordinaires (« virage 1 [La Source] ») : ce n'est pas un repère.
        if (!key && m.startsWith("[")) return m;
        const value = key ? v[key] : undefined;
        if (value == null) missing = true;
        return value ?? "";
      });
      return missing ? [] : [filled];
    })
    .join(" ")
    .trim();
}
