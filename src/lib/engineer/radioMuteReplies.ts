/**
 * « Ne me parle plus de… » / « remets… » : applique la demande à la politique radio et dit
 * ce qui est réellement coupé. Un sujet de sécurité ne l'est qu'hors course, et la réponse le dit.
 */
import type { Tr } from "@/i18n";
import type { RadioPolicy } from "./policy";
import { isSafetyTopic, type MuteScope, type MuteTopic } from "./radioMutes";

/** Phrase dite, une variante tirée. */
type Line = (key: string, vars?: Record<string, unknown>) => string;

export interface MuteAsk {
  topics: MuteTopic[];
  scope: MuteScope | null;
  isRace: boolean;
  /** Tour de fin, `Infinity` jusqu'à l'arrivée, null sans fin. */
  until: number | null;
}

export function muteReply(t: Tr, line: Line, policy: RadioPolicy, a: MuteAsk): string {
  const names = (list: MuteTopic[]) => list.map((x) => t(`live.radioTopic_${x}`)).join(", ");
  const timed = (list: MuteTopic[], until: number) =>
    until === Infinity ? line("live.aRadioTopicOffEnd", { what: names(list) }) : line("live.aRadioTopicOffUntil", { what: names(list), n: until });
  const out: string[] = [];

  const plain = a.topics.filter((x) => !isSafetyTopic(x));
  if (plain.length) {
    // Une durée ne vaut que dans la séance en cours ; un autre type de séance l'emporte.
    const here = a.scope == null || (a.scope === "race") === a.isRace;
    const until = here ? a.until : null;
    for (const x of plain) policy.muteTopic(x, until, until == null ? a.scope : null);
    if (until != null) out.push(timed(plain, until));
    else if (a.scope) out.push(line("live.aRadioTopicOffIn", { what: names(plain), when: t(`live.radioWhen_${a.scope}`) }));
    else out.push(line("live.aRadioTopicOff", { what: names(plain) }));
  }

  const safety = a.topics.filter(isSafetyTopic);
  if (safety.length) {
    // Demandé pour la course : rien n'est coupé, et on le dit.
    if (a.scope === "race" || (a.isRace && a.until != null)) out.push(line("live.aRadioSafetyKept", { what: names(safety) }));
    else {
      const until = a.isRace ? null : a.until;
      for (const x of safety) policy.muteTopic(x, until);
      out.push(until != null ? timed(safety, until) : line("live.aRadioSafetyOff", { what: names(safety) }));
    }
  }
  return out.join(". ");
}

export function resumeReply(t: Tr, line: Line, policy: RadioPolicy, topics: MuteTopic[]): string {
  for (const x of topics) policy.unmuteTopic(x);
  return line("live.aRadioTopicOn", { what: topics.map((x) => t(`live.radioTopic_${x}`)).join(", ") });
}
