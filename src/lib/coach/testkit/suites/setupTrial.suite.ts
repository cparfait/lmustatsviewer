/**
 * Suite « verdict d'un essai de réglage » (2026-12-19) : effet mesuré du changement
 * (talonnage, rebonds), tours propres qui manquent, phrases dites (verdict seul, verdict +
 * effet dans le même sens, rien à comparer), annonce une seule fois par essai, et la
 * question « le nouveau réglage marche ? » dans les langues du routeur.
 */
import { section, ok, eq } from "../assert";
import type { Tr } from "@/i18n";
import { route } from "@/lib/engineer/router";
import { chassisEffects } from "@/lib/chassis/effect";
import { trialProgress, trialVerdict, type LapRecord } from "@/lib/chassis/trial";
import type { ChassisReport, KerbReport, PlatformZone } from "@/lib/chassis/measure";
import { TrialAnnouncer, effectFor, trialAnswer, trialLine } from "@/lib/engineer/setupTrial";

const t = ((k: string, v?: Record<string, unknown>) => (v ? `${k}${JSON.stringify(v)}` : k)) as unknown as Tr;

function report(laps: number, touch: ("front" | "rear")[], kerbs: KerbReport[] = []): ChassisReport {
  return {
    laps,
    style: null,
    zones: [],
    electronics: null,
    bottoming: touch.map((axle) => ({ axle }) as unknown as PlatformZone),
    kerbs,
    aero: null,
    bumps: [],
    dampers: [],
    symptoms: [],
  };
}

const lap = (n: number, time: number, setup: string, clean = true): LapRecord => ({ lap: n, time, setup, clean });

function effects(): void {
  section("essai de réglage — effet mesuré sur la voiture");
  eq(chassisEffects(report(3, ["front"]), report(3, [])).join(), "frontNoTouch", "l'avant ne touche plus");
  eq(chassisEffects(report(3, []), report(3, ["rear"])).join(), "rearTouchNow", "l'arrière se met à toucher");
  eq(chassisEffects(report(1, ["front"]), report(3, [])).length, 0, "trop peu de tours avant : rien");
  eq(chassisEffects(null, report(3, [])).length, 0, "pas de bilan d'avant : rien");
  const k = (axle: "front" | "rear", passages: number, bounce: number): KerbReport => ({ axle, passages, bounce, touch: 0 });
  eq(chassisEffects(report(3, [], [k("front", 8, 4)]), report(3, [], [k("front", 8, 1)])).join(), "frontBounceLess", "rebonds avant divisés");
  eq(chassisEffects(report(3, [], [k("rear", 8, 1)]), report(3, [], [k("rear", 8, 4)])).join(), "rearBounceMore", "rebonds arrière doublés");
  eq(chassisEffects(report(3, [], [k("front", 8, 1)]), report(3, [], [k("front", 8, 0)])).length, 0, "rebonds rares des deux côtés : rien");
  eq(chassisEffects(report(3, [], [k("front", 2, 2)]), report(3, [], [k("front", 2, 0)])).length, 0, "trop peu de passages : rien");
}

function progress(): void {
  section("essai de réglage — tours qui manquent");
  const laps = [lap(1, 100, "A"), lap(2, 100.2, "A"), lap(3, 100.1, "A"), lap(4, 99.8, "B")];
  const p = trialProgress(laps);
  ok(!!p && p.from === "A" && p.to === "B", "essai A → B repéré");
  eq(p?.needAfter, 2, "encore 2 tours propres");
  eq(p?.needBefore, 0, "assez de tours avant");
  eq(trialProgress([lap(1, 100, "A"), lap(2, 100, "A")]), null, "un seul setup : pas d'essai");
  const short = trialProgress([lap(1, 100, "A"), lap(2, 99, "B"), lap(3, 99, "B"), lap(4, 99, "B")]);
  eq(short?.needBefore, 2, "trop peu de tours avec l'ancien");
  eq(trialProgress([lap(1, 100, "A"), lap(2, 100, "A", false), lap(3, 100, "A"), lap(4, 99, "B", false)])?.needAfter, 3, "tour sale non compté");
}

function lines(): void {
  section("essai de réglage — phrases dites");
  const laps = [lap(1, 100, "A"), lap(2, 100.1, "A"), lap(3, 100.2, "A"), lap(4, 99.7, "B"), lap(5, 99.8, "B"), lap(6, 99.9, "B")];
  const v = trialVerdict(laps)!;
  eq(v.outcome, "better", "3 dixièmes de mieux");
  eq(trialLine(t, v, []), 'live.spTrialBetter{"count":3}', "verdict seul");
  eq(trialLine(t, v, ["frontTouchNow", "frontNoTouch"]), 'live.spTrialBetterFx{"count":3,"fx":"live.trialFx_frontNoTouch"}', "mieux : l'effet favorable");
  eq(trialLine(t, v, ["frontTouchNow"]), 'live.spTrialBetter{"count":3}', "mieux : un effet contraire n'est pas dit");
  eq(effectFor("worse", ["rearNoTouch", "rearBounceMore"]), "rearBounceMore", "pire : l'effet défavorable");
  eq(effectFor("same", ["rearBounceLess"]), "rearBounceLess", "pareil : n'importe quel effet net");
  const tiny = trialVerdict([lap(1, 100, "A"), lap(2, 100, "A"), lap(3, 100, "A"), lap(4, 99.94, "B"), lap(5, 99.94, "B"), lap(6, 99.94, "B")])!;
  eq(trialLine(t, tiny, []), 'live.spTrialBetter{"count":1}', "au moins 1 dixième dit");
  eq(trialAnswer(t, null, null, []), "live.spTrialNone", "rien à comparer");
  eq(trialAnswer(t, null, trialProgress(laps.slice(0, 4)), []), 'live.spTrialPending{"count":2}', "encore 2 tours");
  const noBase = trialProgress([lap(1, 100, "A"), lap(2, 99, "B")]);
  eq(trialAnswer(t, null, noBase, []), "live.spTrialNoBase", "ancien setup trop court");
  eq(trialAnswer(t, null, noBase, ["rearNoTouch"]), 'live.spTrialNoBaseFx{"fx":"live.trialFx_rearNoTouch"}', "ancien trop court, mais un effet");

  const say = new TrialAnnouncer();
  ok(say.next(t, v, []) != null, "annonce au verdict");
  eq(say.next(t, v, []), null, "pas deux fois le même essai");
  const v2 = trialVerdict([...laps, lap(7, 100, "C"), lap(8, 100.1, "C"), lap(9, 100.2, "C")])!;
  ok(v2.from === "B" && say.next(t, v2, []) != null, "nouvel essai : nouvelle annonce");
  eq(say.next(t, null, []), null, "pas de verdict : rien");
}

function router(): void {
  section("essai de réglage — la question");
  const cases: [string, string][] = [
    ["fr", "le nouveau réglage marche ?"],
    ["fr", "c'est mieux avec ce réglage ?"],
    ["fr", "on garde ce setup ?"],
    ["en", "is the new setup better?"],
    ["en", "do we keep this setup"],
    ["es", "el nuevo reglaje funciona"],
    ["de", "ist das neue setup besser"],
    ["it", "il nuovo setup funziona?"],
    ["pt", "o novo acerto é melhor?"],
    ["nl", "is de nieuwe setup beter"],
    ["ru", "новый сетап лучше?"],
    ["pl", "nowy setup jest lepszy?"],
  ];
  for (const [l, p] of cases) eq(route(p, l).intent, "setupTrial", `${l} « ${p} »`);
}

export function run(): void {
  effects();
  progress();
  lines();
  router();
}
