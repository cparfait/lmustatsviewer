/**
 * Suite « fluidité radio » : « attends » malgré « tais-toi », « go » en fin de
 * service, réponse retenue jusqu'après le freinage (recalculée), setups par séance.
 */

import { section, eq, ok } from "../assert";
import { mutedPass } from "@/lib/engineer/rejoin";
import { pitExitCall } from "@/lib/engineer/pitBox";
import { cancelHeldAnswer, holdAnswer, HOLD_MAX_MS, shouldHold } from "@/lib/engineer/answerHold";
import type { DriverSnapshot } from "@/lib/engineer/focus";
import { parseRules, pickSessionSetup, slotOfSession, slotsOf, toggleRule, type SessionSetupRule } from "@/lib/sessionSetups";

/** Minuterie de `holdAnswer` avancée à la main : aucun délai réel, donc rien qui dépende du PC. */
function manualTimer() {
  const before = { set: globalThis.setInterval, clear: globalThis.clearInterval };
  const live = new Map<number, () => void>();
  let id = 0;
  globalThis.setInterval = ((f: () => void) => (live.set(++id, f), id)) as never;
  globalThis.clearInterval = ((i: number) => void live.delete(i)) as never;
  return {
    tick: async () => {
      for (const f of [...live.values()]) f();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    },
    restore: () => {
      globalThis.setInterval = before.set;
      globalThis.clearInterval = before.clear;
    },
  };
}
const LONG = "Ton écart avec la voiture de devant est de deux secondes quatre, il perd du temps au dernier secteur.";

export async function run(): Promise<void> {
  section("Radio — « tais-toi » : sécurité seule");
  const cands = [{ key: "rejoin:wait" }, { key: "lap:last" }, { key: "fuel:low" }];
  eq(mutedPass(cands, false).length, 3, "voix active : tout passe");
  eq(mutedPass(cands, true).map((c) => c.key), ["rejoin:wait"], "coupé en voiture : « attends » seul");

  section("Radio — sortie des stands");
  eq(pitExitCall(3, 4), "go", "arrêté → sortie : go");
  eq(pitExitCall(2, 4), "exit", "passage sans arrêt : rappel limiteur");
  eq(pitExitCall(4, 4), null, "déjà en sortie : rien");
  eq(pitExitCall(3, 3), null, "toujours arrêté : rien");

  section("Radio — réponse après le freinage");
  const now = 100_000;
  const busy: DriverSnapshot = { brake: 0.8, steer: 0, distToBrake: 500, at: now };
  const free: DriverSnapshot = { brake: 0, steer: 0, speedMs: 60, distToBrake: 2_000, at: now };
  ok(shouldHold(busy, LONG, now), "longue réponse au freinage : retenue");
  ok(!shouldHold(busy, "Deux secondes.", now), "réponse brève : tout de suite");
  ok(!shouldHold(free, LONG, now), "ligne droite longue : tout de suite");
  ok(!shouldHold(null, LONG, now), "pas de trame : tout de suite");

  const timer = manualTimer();
  try {
  // Libérée au premier créneau libre, avec la réponse recalculée.
  let said: string[] = [];
  let snap: DriverSnapshot = { ...busy, at: Date.now() };
  holdAnswer({ text: LONG, snapshot: () => snap, speak: (s) => said.push(s), recompute: async () => "recalculée" });
  await timer.tick();
  eq(said, [], "toujours au freinage : on attend");
  snap = { ...free, at: Date.now() };
  await timer.tick();
  eq(said, ["recalculée"], "créneau libre : réponse recalculée");

  // Recalcul vide ou en échec : réponse d'origine.
  said = [];
  holdAnswer({ text: LONG, snapshot: () => null, speak: (s) => said.push(s), recompute: async () => { throw new Error("x"); } });
  await timer.tick();
  eq(said, [LONG], "recalcul en échec : réponse d'origine");

  // Nouvelle question : l'ancienne réponse ne part pas.
  said = [];
  holdAnswer({ text: LONG, snapshot: () => ({ ...busy, at: Date.now() }), speak: (s) => said.push(s) });
  cancelHeldAnswer();
  await timer.tick();
  eq(said, [], "annulée par une nouvelle question");

  // Attente maximale : elle part quand même.
  said = [];
  let clock = 0;
  holdAnswer({
    text: LONG,
    snapshot: () => ({ ...busy, at: Date.now() }),
    speak: (s) => said.push(s),
    now: () => (clock++ === 0 ? 0 : HOLD_MAX_MS + 1),
  });
  await timer.tick();
  eq(said, [LONG], "attente maximale dépassée : réponse dite");
  cancelHeldAnswer();
  } finally {
    timer.restore();
  }

  section("Radio — setups par séance");
  eq([0, 1, 4, 5, 8, 9, 10, 13].map(slotOfSession), ["practice", "practice", "practice", "quali", "quali", "warmup", "race", "race"], "séances rF2");
  eq(parseRules("pas du json"), [], "config illisible : rien");
  eq(parseRules('[{"folder":"Spa","car":"BMW","slot":"bogus","name":"x"}]'), [], "case inconnue écartée");
  const r = (slot: SessionSetupRule["slot"], name: string, car = "BMW M4", folder = "Spa"): SessionSetupRule => ({ folder, car, slot, name });
  let rules: SessionSetupRule[] = [];
  rules = toggleRule(rules, r("race", "Spa\\Course"), true);
  rules = toggleRule(rules, r("quali", "Spa\\Qualif"), true);
  rules = toggleRule(rules, r("rain", "Spa\\Pluie"), true);
  rules = toggleRule(rules, r("race", "Spa\\Course v2"), true);
  eq(rules.filter((x) => x.slot === "race").map((x) => x.name), ["Spa\\Course v2"], "une seule règle par séance");
  eq(slotsOf(rules, "spa", "bmw m4", "Spa\\Qualif"), ["quali"], "casse ignorée");
  eq(parseRules(JSON.stringify(rules)), rules, "aller-retour config");
  const pick = (o: Partial<Parameters<typeof pickSessionSetup>[1]>, rs = rules) =>
    pickSessionSetup(rs, { folder: "Spa", car: "BMW M4", session: 10, wet: false, loadedKey: null, ...o })?.rule.name ?? null;
  eq(pick({}), "Spa\\Course v2", "course");
  eq(pick({ session: 6 }), "Spa\\Qualif", "qualif");
  eq(pick({ session: 9 }), null, "warm-up sans setup : rien");
  eq(pick({ wet: true }), "Spa\\Pluie", "piste mouillée : pluie d'abord");
  eq(pick({ loadedKey: "spa\\course v2" }), null, "déjà chargé : rien");
  eq(pick({ folder: "Monza" }), null, "autre circuit : rien");
  eq(pick({ car: "Ferrari 296" }), null, "autre voiture : rien");
  eq(pick({ car: null }), "Spa\\Course v2", "voiture inconnue, une seule voiture prévue : ok");
  const two = toggleRule(rules, r("race", "Spa\\F", "Ferrari 296"), true);
  eq(pick({ car: null }, two), null, "voiture inconnue, plusieurs voitures : rien");
  eq(pick({ car: "Ferrari 296" }, two), "Spa\\F", "chaque voiture son setup");
  eq(toggleRule(rules, r("race", "Spa\\Course v2"), false).some((x) => x.slot === "race"), false, "décoché : retiré");
}
