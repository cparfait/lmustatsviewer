/**
 * « Je passe en slicks ? » : une demande de conseil, pas un ordre (D-142). Elle était prise pour
 * un ordre de stand en français, espagnol, allemand, italien et portugais ; ailleurs elle allait
 * à l'IA, qui disait oui sur une piste mouillée à 60 %. L'app répond avec l'humidité mesurée.
 *
 * « Passe en slicks », « tu peux mettre les slicks ? » restent des ordres, relus.
 */

import type { LiveData } from "@/lib/api";
import { isWetCompound, WET_OFF, WET_ON, type Crossover, type WetnessTrend } from "./tyres";

/** « La pluie s'est arrêtée » ne nomme pas une gomme : il faut « pneus pluie », « en pluie ». */
const DRY = / (?:slick\w*|slik\w*|(?:pneus?|gommes?) (?:secs?|seches?)|(?:dry|dries)(?: tyres| tires)?|(?:neumaticos|pneus) de seco|trockenreifen|gomme da asciutto|droogweerbanden|suche|sukhie) /;
const WET = / (?:(?:pneus?|gommes?|en|les|des) pluies?|wets|(?:wet|rain) (?:tyres|tires)|(?:neumaticos|pneus|gomme) (?:de |da )?(?:lluvia|chuva|pioggia)|regenreifen|regenbanden|deszczow\w*|dozhdev\w*) /;
/** « Je dois… ? », « should I… » : une demande de conseil, même sans point d'interrogation. */
const SHOULD =
  / (?:est ce (?:que|qu) (?:je|on|il)|(?:je |on )?(?:dois|doit|devrais) (?:je|on)|faut il|vaut il mieux|should (?:i|we)|do (?:i|we) (?:need|have)|is it time|debo|deberia|conviene|es hora de|soll(?:te|en|ten)? (?:ich|wir)|muss ich|devo|dovrei|e ora di|deveria|vale a pena|e hora de|moet(?:en)? (?:ik|we)|zal ik|is het tijd|powinienem|powinnam|czy|pora na|stoit li|mne|pora) /;
/** Le pilote parle de lui : conseil seulement si la phrase est une question (« ? »). */
const SELF =
  / (?:je|on|faut|c est le moment|i|we|time|pongo|ponemos|paso|cambio|monto|hay que|puedo|ich|wir|metto|mettiamo|passo|posso|coloco|ponho|troco|monto|hora|ik|we|zmieniam|zakladam|biore|moge|ya|stavit|stavlyu|nado|mozhno) /;
/** Demande polie à l'ingénieur : un ordre. */
const POLITE = / (?:tu peux|peux tu|vous pouvez|pouvez vous|(?:can|could|will|would) you|puedes|podrias|kannst du|konntest du|puoi|potresti|(?:voce )?(?:pode|poderia)|kun je|kan je|mozesz|mozhesh) /;
/** Autre question que « est-ce le moment ? ». */
const OTHER = / (?:combien|comment|pourquoi|pression\w*|how|why|pressures?|cuant\w*|como|por que|wie|warum|quant\w*|come|perche|hoe|hoeveel|waarom|ile|jak|dlaczego|skolko|kak|pochemu|difference|differenza|diferencia|diferenca|unterschied|verschil|roznic\w*|raznits\w*) /;

/** Gomme dont le pilote demande si c'est le moment ; null : autre chose, ou un ordre. */
export function compoundAsked(norm: string, text: string): "dry" | "wet" | null {
  const n = ` ${norm.trim()} `;
  const [dry, wet] = [DRY.test(n), WET.test(n)];
  if (dry === wet || POLITE.test(n) || OTHER.test(n)) return null; // « slicks ou pluie ? » : sujet « tyreChange »
  if (!SHOULD.test(n) && !(SELF.test(n) && /[?？]/.test(text))) return null;
  return dry ? "dry" : "wet";
}

export type CompoundVerdict = "toSlicks" | "toWets" | "keepWets" | "keepSlicks" | "onSlicks" | "onWets";

/** Réponse à la demande, d'après la trajectoire (0-1) et le conseil de gomme du moteur. */
export function compoundVerdict(want: "dry" | "wet", o: { onWets: boolean; wetness: number; call: Crossover }): CompoundVerdict {
  // Le conseil seul ne suffit pas : sans mesure encore reçue, il croit la piste sèche.
  const toSlicks = o.onWets && o.call === "toSlicks" && o.wetness <= WET_OFF;
  const toWets = !o.onWets && (o.call === "toWets" || (o.call == null && want === "dry" && o.wetness >= WET_ON));
  if (toSlicks) return "toSlicks";
  if (toWets) return "toWets";
  if (want === "dry") return o.onWets ? "keepWets" : "onSlicks";
  return o.onWets ? "onWets" : "keepSlicks";
}

const KEY: Record<CompoundVerdict, string> = {
  toSlicks: "live.spTyresToSlicks",
  toWets: "live.spTyresToWets",
  keepWets: "live.spCompoundKeepWets",
  keepSlicks: "live.spCompoundKeepSlicks",
  onSlicks: "live.spCompoundOnSlicks",
  onWets: "live.spCompoundOnWets",
};

/** Clé de la phrase à dire, ou null : pas cette question, ou piste et gomme inconnues. */
export function compoundAnswerKey(norm: string, text: string, d: LiveData | null, trend: WetnessTrend): string | null {
  const want = compoundAsked(norm, text);
  if (!want || !d?.weather || !d.telemetry) return null;
  const onWets = isWetCompound(d.telemetry.front_compound) || isWetCompound(d.telemetry.rear_compound);
  return KEY[compoundVerdict(want, { onWets, wetness: d.weather.path_wetness_avg, call: trend.call(onWets, d.weather.rain) })];
}
