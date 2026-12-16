/** Motifs d'une langue slave pour `voiceGuard.ts` (comparés au texte de `plain`). */

export type Cause = "tyres" | "traffic" | "damage" | "fuel" | "brakes" | "weather" | "penalty";

export interface GuardTable {
  promise: RegExp;
  done: RegExp;
  doneObj: RegExp;
  /** Condition ou demande (« quand ce sera fait, dis-moi ») : pas un réglage dit fait. */
  doneIf: RegExp;
  ack: RegExp;
  questionStart: RegExp;
  demand: RegExp;
  problem: RegExp;
  where: RegExp;
  /** Sources des formules « d'après mes données ». */
  meta: string[];
  noDamage: RegExp;
  noPenalty: RegExp;
  coldTyres: RegExp;
  hotTyres: RegExp;
  causeAsk: RegExp;
  causeShort: RegExp;
  causeWords: Record<Cause, RegExp>;
  yesStart: RegExp;
  askTime: RegExp;
  askLaps: RegExp;
  timeIn: RegExp;
  lapsIn: RegExp;
  /** « Une seconde » en toutes lettres. */
  oneSecond: RegExp;
  /** Numéro de voiture (drapeau `g`), dans n'importe quel groupe. */
  carNo: RegExp;
  why: RegExp;
  /** Numéro du tour cité (chiffre ou ordinal en lettres), ou null. */
  lapNumber(plainText: string): number | null;
}
