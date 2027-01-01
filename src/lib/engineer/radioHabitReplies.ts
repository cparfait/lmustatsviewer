/**
 * Réponses et effets des habitudes radio (`radioHabits.ts`) : « parle plus », « parle moins »,
 * « comment on travaille ensemble ? », « oublie mes réglages radio ».
 */
import type { Tr } from "@/i18n";
import type { LiveData } from "@/lib/api";
import type { CoachPresence } from "@/lib/coach/presence";
import { watchText } from "./answers";
import { MAX_LAP_REPORTS, type LapReportTopic } from "./lapReports";
import { sessionKind, type LapPref, type SessionKind } from "./prefs";
import { engineer } from "./state";

type Say = (key: string, vars?: Record<string, string | number>) => string;

/** Sans séance, une demande vaut pour la course. */
export const kindOf = (d: LiveData | null): SessionKind => (d?.session ? sessionKind(d.session.session) : "race");

/** Points ajoutés par « parle plus », après le chrono à chaque tour. */
const MORE_TOPICS: readonly LapReportTopic[] = ["gap", "position"];

/**
 * « Parle plus » : un palier par demande. Silence ou « juste l'essentiel » → annonces
 * normales ; puis chrono à chaque tour, écarts, position. Ensuite : il a déjà tout.
 */
export function talkMore(d: LiveData | null, say: Say, reportsOn: boolean): string {
  const { policy, habits, lapReports } = engineer;
  const lap = d?.player?.total_laps ?? 0;
  if (policy.regime.kind !== "normal") {
    policy.setRegime("normal", lap, d?.player?.num_pitstops ?? 0);
    return say("live.spMoreBack");
  }
  const kind = kindOf(d);
  const pref = engineer.lapPrefs.prefs[kind];
  if (pref !== "every") {
    habits.noteExtra(kind, { pref: pref ?? "auto" });
    engineer.setLapPref(kind, "every");
    return say("live.spMoreLap");
  }
  const next = reportsOn && lapReports.size < MAX_LAP_REPORTS ? MORE_TOPICS.find((x) => !lapReports.has(x)) : undefined;
  if (!next) return say("live.spMoreFull");
  lapReports.add(next, 1, lap);
  habits.keepReport(kind, next, 1, MAX_LAP_REPORTS);
  habits.noteExtra(kind, { topic: next });
  return say(next === "gap" ? "live.spMoreGap" : "live.spMorePos");
}

/** « Parle moins » : retire d'abord ce que « parle plus » a ajouté ; null s'il n'y a rien. */
export function talkLess(d: LiveData | null, say: Say): string | null {
  const kind = kindOf(d);
  const x = engineer.habits.takeExtras(kind);
  if (!x) return null;
  if (x.pref && engineer.lapPrefs.prefs[kind] === "every") engineer.setLapPref(kind, x.pref);
  for (const topic of x.topics) {
    engineer.lapReports.remove(topic);
    engineer.habits.dropReport(kind, topic);
  }
  return say("live.spLessExtras");
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Vitesse de la voix (réglage de la Config) : bornes du curseur, et pas d'une demande. */
const RATE_MIN = 0.6;
const RATE_MAX = 1.6;
const RATE_STEP = 0.1;
/** « Parle moins vite » : nouvelle vitesse, ou null si la voix est déjà à la limite. */
export function nextVoiceRate(rate: number, dir: 1 | -1): number | null {
  const next = Math.round(Math.min(RATE_MAX, Math.max(RATE_MIN, rate + dir * RATE_STEP)) * 100) / 100;
  return Math.abs(next - rate) < 0.01 ? null : next;
}

/** Tout ce que le pilote a réglé à la voix et qui est en vigueur. */
export function radioRecap(d: LiveData | null, t: Tr, say: Say, topicLabel: (id: string) => string, presence: CoachPresence): string {
  const parts: string[] = [];
  const regime = engineer.policy.regime.kind;
  if (regime !== "normal") parts.push(t(`live.spRecap${cap(regime)}`));
  const pref: LapPref | undefined = engineer.lapPrefs.prefs[kindOf(d)];
  if (pref && pref !== "auto") parts.push(t(`live.lapPref${cap(pref)}`));
  const byEvery = new Map<number, string[]>();
  for (const s of engineer.lapReports.all()) byEvery.set(s.every, [...(byEvery.get(s.every) ?? []), topicLabel(s.topic).toLowerCase()]);
  for (const [n, list] of byEvery) parts.push(n === 1 ? t("live.spRecapEvery", { list: list.join(", ") }) : t("live.spRecapEveryN", { n, list: list.join(", ") }));
  const muted = engineer.policy.mutedTopicList();
  if (muted.length) parts.push(t("live.spRecapMuted", { list: muted.map((x) => t(`live.radioTopic_${x}`)).join(", ") }));
  for (const scope of ["race", "offRace"] as const) {
    const list = engineer.policy.scopedMutes().filter((m) => m.scope === scope).map((m) => t(`live.radioTopic_${m.topic}`));
    if (list.length) parts.push(t("live.spRecapMutedIn", { list: list.join(", "), when: t(`live.radioWhen_${scope}`) }));
  }
  // Alerte derrière retenue, mais pas encore posée (avant la course).
  const gap = engineer.habits.gapBehind;
  const conds = engineer.watches.all().map((w) => w.cond);
  if (gap != null && !conds.some((c) => c.kind === "gapBehind" && c.repeat)) conds.unshift({ kind: "gapBehind", seconds: gap, repeat: true });
  for (const c of conds.slice(0, 3)) parts.push(t("live.spRecapAlert", { what: watchText(t, c, "set") }));
  if (presence === "discreet") parts.push(t("live.spRecapCoachLess"));
  else if (presence === "present") parts.push(t("live.spRecapCoachMore"));
  return parts.length ? say("live.spRecap", { list: parts.join(", ") }) : say("live.spRecapNone");
}

/** « Oublie mes réglages radio » : retour aux annonces d'origine (menu de la Config inchangé). */
export function forgetRadio(d: LiveData | null, say: Say): string {
  engineer.habits.forget();
  engineer.lapReports.clear();
  engineer.watches.clear();
  engineer.plans.clear();
  for (const k of Object.keys(engineer.lapPrefs.prefs) as SessionKind[]) if (engineer.lapPrefs.prefs[k] !== "auto") engineer.setLapPref(k, "auto");
  engineer.policy.setRegime("normal", d?.player?.total_laps ?? 0, d?.player?.num_pitstops ?? 0);
  engineer.policy.clearTopics();
  return say("live.spForgot");
}
