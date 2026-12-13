/**
 * Suite « Banc de rejeu — questions rejouées dans `askEngineer` » : un petit
 * enregistrement synthétique (trames de la course d'exemple + questions du pilote)
 * passe dans la chaîne complète de l'ingénieur, sans IA ni Tauri. On vérifie le
 * canal (`via`) et la réponse dite, et que chaque question lit la trame de son heure.
 * Les trames passent dans la vraie boucle d'annonces (`useVoiceCallouts`) : un choc
 * suivi d'un arrêt ouvre « ça va ? », « répète » redit l'annonce, « oui ça va » y répond.
 */

import { section, eq, ok } from "../assert";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { parseJsonl, parseQuestions, toJsonl, type RecordedFrame, type RecordedQuestion } from "@/lib/replay/format";
import { replayAsks, replaySession } from "@/lib/replay/askBench";
import { radioLog } from "@/lib/engineer/radioFeedback";
import { useAppStore } from "@/stores/app";

/** Clé renvoyée telle quelle (paramètres entre parenthèses) : assertions stables. */
const t = ((k: string, o?: Record<string, unknown>) =>
  o && Object.keys(o).length ? `${k}(${Object.entries(o).map(([a, b]) => `${a}=${b}`).join(",")})` : k) as never;

/** Crevaison avant droite à partir de cette heure (ms). */
const PUNCTURE_AT = 12_000;
/** Choc (dégâts +30) à cette heure, voiture arrêtée jusqu'à `CRASH_END` (ms). */
const CRASH_AT = 14_000;
const CRASH_END = 19_000;

/** Enregistrement synthétique (JSON Lines, format 2) : 20 s de course, 7 questions. */
export function syntheticRecording(): string {
  const frames: RecordedFrame[] = [];
  for (let k = 0; k <= 40; k++) {
    const d = sampleLiveData(300 + k * 10);
    if (k * 500 >= PUNCTURE_AT && d.telemetry) d.telemetry.wheels[1] = { ...d.telemetry.wheels[1], flat: true };
    if (k * 500 >= CRASH_AT && d.telemetry) d.telemetry.damage_total = 30;
    if (k * 500 >= CRASH_AT && k * 500 < CRASH_END && d.telemetry) d.telemetry.speed_kmh = 0;
    frames.push({ t: k * 500, d });
  }
  const q = (at: number, text: string, via: string): RecordedQuestion => ({
    t: at,
    q: { text, confidence: 0.9, via, answered: via !== "fallback", cancelled: false },
  });
  const questions = [
    q(2_000, "répète", "command"),
    q(4_000, "combien d'essence il me reste", "local"),
    q(6_000, "la girafe chante faux", "fallback"),
    q(8_000, "j'ai des dégâts ?", "local"),
    q(15_000, "j'ai des dégâts ?", "local"),
    // « Ça va ? » part vers 17 s (3 s arrêté après le choc).
    q(18_000, "répète", "command"),
    q(18_500, "oui ça va", "command"),
  ];
  return toJsonl([...frames, ...questions].sort((a, b) => a.t - b.t), { version: 2, dropped: 0, longestGapMs: 0, anonymized: true });
}

export async function run(): Promise<void> {
  section("banc de rejeu — askEngineer rejoué (sans IA ni Tauri)");
  const text = syntheticRecording();
  const g = globalThis as unknown as { window?: unknown };
  const winBefore = g.window;
  const nowBefore = Date.now;
  const r = await replayAsks(parseJsonl(text), parseQuestions(text), "fr", t);
  ok(g.window === winBefore && Date.now === nowBefore, "faux pont Tauri et horloges restaurés");
  eq(r.length, 7, "sept questions rejouées");
  eq(r.map((x) => x.t), [2_000, 4_000, 6_000, 8_000, 15_000, 18_000, 18_500], "dans l'ordre, à leur heure");

  const [repeat, fuel, unknown, dmgBefore, dmgAfter] = r;
  eq(repeat.intent, "repeat", "« répète » : intention");
  eq(repeat.via, "command", "« répète » : commande");
  ok(repeat.text.length > 0, "« répète » sans annonce à redire : le point de course est dit");

  eq(fuel.intent, "fuel", "essence : intention");
  eq(fuel.via, "local", "essence : réponse locale");
  ok(/\d/.test(fuel.text), `essence : réponse chiffrée (${fuel.text})`);
  ok(!fuel.ai, "essence : l'IA n'aurait pas été appelée");

  eq(unknown.via, "fallback", "question non comprise : repli");
  ok(unknown.text.length > 0, "question non comprise : une phrase est dite");
  ok(unknown.ai, "question non comprise : signalée « → IA » (coach branché)");

  eq(dmgBefore.via, "local", "dégâts : réponse locale");
  ok(!dmgBefore.text.includes("live.vPunctureWheel"), "dégâts avant la crevaison : pas de crevaison");
  ok(dmgAfter.text.includes("live.vPunctureWheel"), `dégâts après la crevaison : la trame de l'heure est lue (${dmgAfter.text})`);
  ok(r.every((x) => x.ipc.every((c) => !c.startsWith("plugin:") && !/write|ai_|http/.test(c))), "aucune écriture, aucun appel IA ni réseau");

  section("banc de rejeu — boucle d'annonces de l'ingénieur rejouée");
  const logBefore = radioLog.entries;
  // Réglages par défaut (phases de course actives) : « ça va ? », posé 3 s après le choc,
  // passe malgré le calme qui suit le choc (`policy.ts`, suites `crash:` exemptées).
  ok(useAppStore.getState().radioPhases, "phases de course actives (réglage par défaut)");
  const s = await replaySession(parseJsonl(text), parseQuestions(text), "fr", t);
  ok(radioLog.entries === logBefore, "journal radio de l'app restauré après le rejeu");
  const keys = s.announcements.map((a) => a.key);
  ok(keys.includes("mech:puncture"), `crevaison annoncée (${keys.join(", ")})`);
  ok(keys.includes("mech:damage"), "choc annoncé (dégâts en hausse brutale)");
  const check = s.announcements.find((a) => a.key === "crash:check");
  ok(!!check && check.t >= CRASH_AT + 3_000 && check.t < 18_000, `voiture arrêtée après le choc : « ça va ? » (${check?.t} ms)`);
  ok(s.announcements.every((a) => a.t >= 0 && a.text.length > 0), "annonces datées et non vides");
  ok(
    s.announcements.every((a, i, all) => i === 0 || all[i - 1].t <= a.t),
    "annonces dans l'ordre de la séance",
  );
  eq(s.asks.length, r.length, "mêmes questions rejouées");
  const [, , , , , repeatCheck, crashOk] = s.asks;

  // « Répète » : redit la dernière annonce entendue (« ça va ? »), pas le point de course.
  eq(repeatCheck.intent, "repeat", "« répète » après une annonce : intention");
  eq(repeatCheck.text, "", "« répète » après une annonce : pas de point de course");
  eq(repeatCheck.heard, [check?.text], `« répète » redit l'annonce « ça va ? » (${repeatCheck.heard.join(" / ")})`);

  // « Oui ça va » : réponse à la question ouverte par l'annonce, pas un « oui » isolé.
  eq(crashOk.via, "command", "« oui ça va » : traité comme réponse à « ça va ? »");
  ok(crashOk.text.includes("live.spCrashOk"), `« oui ça va » : « bien reçu, on repart » (${crashOk.text})`);
}
