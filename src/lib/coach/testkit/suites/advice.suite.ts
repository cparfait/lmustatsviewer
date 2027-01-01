/**
 * Suite « conseils locaux » : calculs de `advice.ts` (pousser, rythme, allonger le
 * relais), reconnaissance des questions dans les 6 langues du routeur, et textes
 * dans les 7 langues (3 tournures, mêmes valeurs citées dans chacune).
 */

import { section, eq, ok, approx } from "../assert";
import {
  absAdvice,
  biasAdvice,
  cutAdvice,
  gearAdvice,
  lockAdvice,
  overtakeAdvice,
  paceAdvice,
  pushAdvice,
  stintAdvice,
  tcAdvice,
  tyreLimit,
  tyreWindow,
  warmupCost,
  wearPaceLoss,
  type Electronics,
  type PushInput,
} from "@/lib/engineer/advice";
import { GearingTracker } from "@/lib/engineer/gearing";
import { FuelPaceTracker } from "@/lib/engineer/fuelPace";
import { TyreWearTracker, cliffFor, defaultWearPrior, tyreChangePlan } from "@/lib/engineer/tyres";
import type { LiveTelemetry } from "@/lib/api";
import { route } from "@/lib/engineer/router";
import { splitVariants } from "@/lib/engineer/variants";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";

const base: PushInput = {
  lapsLeft: 20,
  rangeLaps: 25,
  limitedBy: "fuel",
  savePct: null,
  tyres: { wear: [90, 90, 92, 92], perLap: [1, 1, 0.8, 0.8] },
  temps: [90, 90, 88, 88],
  window: [75, 105],
  ahead: null,
  behind: null,
};

export function run(): void {
  section("Conseil « je peux pousser ? »");
  eq(pushAdvice(base), { verdict: "push", toFinish: true, reason: "free", rival: null }, "marges partout : oui, jusqu'à l'arrivée");
  eq(pushAdvice({ ...base, rangeLaps: 20.5 }).verdict, "fuelShort", "0,5 tour d'essence de marge : non");
  eq(pushAdvice({ ...base, rangeLaps: 20.5, limitedBy: "energy" }), { verdict: "fuelShort", marginLaps: 0.5, energy: true }, "limité par l'énergie : dit l'énergie");
  eq(pushAdvice({ ...base, rangeLaps: 21.5 }).verdict, "push", "1,5 tour de marge sur 20 : oui (surplus 0,6 + 3 % × 20)");
  eq(pushAdvice({ ...base, rangeLaps: 10, savePct: 2 }), { verdict: "saveStop", pct: 2 }, "2 % d'économie retirent un arrêt : économiser");
  eq(pushAdvice({ ...base, rangeLaps: 10, savePct: 6 }).verdict, "push", "6 % d'économie : trop cher, on peut pousser");
  eq(pushAdvice({ ...base, rangeLaps: 10 }), { verdict: "push", toFinish: false, reason: "free", rival: null }, "arrêt prévu : oui jusqu'à l'arrêt");
  const worn = { wear: [45, 90, 90, 90], perLap: [1, 1, 1, 1] };
  eq(pushAdvice({ ...base, tyres: worn }), { verdict: "tyresLimit", wheel: "fl", laps: 21, toFinish: true }, "avant gauche à 45 % : ne finira pas en poussant (falaise 20 %, D-105)");
  eq(pushAdvice({ ...base, rangeLaps: 10, tyres: worn }).verdict, "push", "le même pneu tient jusqu'à l'arrêt (10 tours)");
  eq(pushAdvice({ ...base, temps: [90, 114, 88, 88] }), { verdict: "tyresHot", wheel: "fr", temp: 114 }, "avant droit à 114 °C : pas tout de suite");
  eq(pushAdvice({ ...base, temps: [90, 108, 88, 88] }).verdict, "push", "108 °C : chaud mais dans la tolérance");
  const behind = { driver: "Durand", gap: 1.2, rate: 0.4, trend: "closing" as const };
  const ahead = { driver: "Martin", gap: 2.5, rate: 0.3, trend: "closing" as const };
  eq(pushAdvice({ ...base, behind }).verdict === "push" && (pushAdvice({ ...base, behind }) as { reason: string }).reason, "defend", "on revient sur moi : défendre");
  eq((pushAdvice({ ...base, ahead }) as { reason: string }).reason, "attack", "je reviens : attaquer");
  eq((pushAdvice({ ...base, ahead, behind }) as { reason: string }).reason, "defend", "les deux : défendre d'abord");
  eq((pushAdvice({ ...base, behind: { ...behind, gap: 6 } }) as { reason: string }).reason, "free", "poursuivant à 6 s : pas une menace");
  eq(pushAdvice({ ...base, rangeLaps: null, lapsLeft: null, tyres: null }).verdict, "unknown", "rien de mesuré : inconnu");

  section("Pneus : tour de la falaise");
  eq(tyreLimit({ wear: [50, 60, 70, 80], perLap: [1, 1, null, 1] }), { wheel: "fl", laps: 30 }, "la roue la plus pressée (50 − 20 % de falaise)");
  eq(tyreLimit({ wear: [90, 90, 90, 90], perLap: [null, null, null, null] }), null, "pas d'usure mesurée : pas de limite");

  section("Conseil « mon rythme est bon ? »");
  const cls = [101.0, 101.4, 101.8, 102.2];
  eq(paceAdvice({ last: 100.6, best: 100.4, classPaces: cls }).verdict, "fastest", "plus rapide que toute la classe");
  eq(paceAdvice({ last: 101.2, best: 101.0, classPaces: cls }).verdict, "faster", "mieux que la médiane, pas le plus rapide");
  eq(paceAdvice({ last: 101.5, best: 101.3, classPaces: cls }).verdict, "even", "dans la médiane à ±0,3 s");
  const slower = paceAdvice({ last: 102.5, best: 101.6, classPaces: cls });
  eq(slower, { verdict: "slower", delta: 0.9, faster: 4, of: 5, offBest: 0.9 }, "plus lent : écart à la médiane et au meilleur");
  eq(paceAdvice({ last: 110, best: 101, classPaces: cls }), { verdict: "slowLap", offBest: 9 }, "tour de stand / faute : pas jugé");
  eq(paceAdvice({ last: 101.3, best: 101, classPaces: [] }), { verdict: "ownOnly", offBest: 0.3 }, "seul dans sa classe : comparé à son meilleur");
  eq(paceAdvice({ last: 0, best: 0, classPaces: cls }).verdict, "unknown", "aucun tour : inconnu");
  eq(paceAdvice({ last: 101.2, best: 101.0, classPaces: [101.4, 140] }).verdict, "ownOnly", "un rythme aberrant (tour de stand d'un rival) est écarté");

  section("Conseil « je peux allonger le relais ? »");
  const fresh = { wear: [95, 95, 95, 95], perLap: [1, 1, 1, 1] };
  eq(stintAdvice({ lap: 10, lapsLeft: 15, rangeLaps: 18, limitedBy: "fuel", tyres: fresh }), { verdict: "noStop", marginLaps: 3 }, "finit sans arrêt : rien à allonger");
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 20, limitedBy: "fuel", tyres: fresh }), { verdict: "fuel", lastLap: 30, extra: [], tooMuchPct: null, energy: false }, "20 tours d'autonomie : tour 30, conso inconnue : rien de chiffré");
  const s = stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 33, limitedBy: "fuel", tyres: { wear: [95, 95, 95, 95], perLap: [0.5, 0.5, 0.5, 0.5] } });
  eq(s, { verdict: "fuel", lastLap: 43, extra: [], tooMuchPct: null, energy: false }, "33 tours d'autonomie : tour 43");

  // Un ou deux tours de plus, chiffrés (D-136).
  const hard = { wear: [95, 95, 95, 95], perLap: [0.5, 0.5, 0.5, 0.5] };
  const more = (o: Partial<Parameters<typeof stintAdvice>[0]>) =>
    stintAdvice({ lap: 10, lapsLeft: 60, rangeLaps: 33, limitedBy: "fuel", tyres: hard, perLap: 3, ...o }) as Extract<ReturnType<typeof stintAdvice>, { verdict: "fuel" }>;
  eq(more({}).extra.map((x) => [x.target.toFixed(3), x.pct]), [["2.912", 3], ["2.829", 6]], "un tour : 33/34 de la conso ; deux : 33/35");
  eq(more({ rangeLaps: 15 }).extra.map((x) => x.pct), [7], "deux tours demanderaient 12 % : un seul proposé");
  eq([more({ rangeLaps: 5 }).extra.length, more({ rangeLaps: 5 }).tooMuchPct], [0, 17], "cinq tours à bord : un de plus, c'est trop, et de combien");
  eq(more({ rangeLaps: 5.6, lapFrac: 0.5 }).tooMuchPct, 14, "en cours de tour : compté d'ici à la ligne visée");
  eq(more({ rangeLaps: 33.9 }).extra[0].pct, 1, "presque un tour en réserve : 1 % suffit");
  eq(more({ lapsLeft: 34 }).extra.length, 1, "jamais au-delà de l'arrivée");
  eq(more({ lapsLeft: 33.5, rangeLaps: 33, lapFrac: 0.5 }).extra.length, 1, "arrivée comptée depuis la place en piste");
  eq(more({ tyres: { wear: [37.5, 95, 95, 95], perLap: [0.5, 0.5, 0.5, 0.5] } }).extra.length, 2, "pneus bons pour 35 tours : deux tours de plus");
  eq(more({ tyres: { wear: [37, 95, 95, 95], perLap: [0.5, 0.5, 0.5, 0.5] } }).extra.length, 1, "pneus à la limite au 34e : un seul");
  // La conso visée tient vraiment la distance, arrondi compris.
  for (const range of [14.2, 21.7, 33, 48.9])
    for (const lapFrac of [0, 0.3, 0.8]) {
      const a = more({ rangeLaps: range, lapFrac, lapsLeft: 90, tyres: null });
      a.extra.forEach((x, k) => ok((range * 3) / (Math.floor(x.target * 100) / 100) >= a.lastLap + k + 1 - 10 - lapFrac - 1e-9, `${range} tours, ${lapFrac} de tour : la cible ${k + 1} va au bout`));
    }
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 25, limitedBy: "fuel", tyres: { wear: [40, 95, 95, 95], perLap: [1, 1, 1, 1] } }), { verdict: "tyres", lastLap: 30, fuelLap: 35, wheel: "fl" }, "les pneus avant l'essence");
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 25, limitedBy: "energy", tyres: null }).verdict === "fuel" && (stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 25, limitedBy: "energy", tyres: null }) as { energy: boolean }).energy, true, "énergie : dite comme limite");
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: null, limitedBy: "fuel", tyres: fresh }).verdict, "unknown", "conso inconnue");

  section("Conseil TC / ABS / répartition (mesures de patinage et de blocage)");
  const el = (o: Partial<Electronics>): Electronics => ({ laps: 4, spinsPerLap: 0, longSpinsPerLap: 0, lockFrontPerLap: 0, lockRearPerLap: 0, ...o });
  eq(tcAdvice({ el: el({ spinsPerLap: 3.2 }), level: 4, max: 10, wet: false }), { verdict: "up", from: 4, to: 5, perLap: 3.2 }, "TC : 3 patinages par tour → un cran de plus");
  eq(tcAdvice({ el: el({ spinsPerLap: 1, longSpinsPerLap: 0.75 }), level: 4, max: 10, wet: false }).verdict, "up", "TC : longs patinages → un cran de plus");
  eq(tcAdvice({ el: el({ spinsPerLap: 3 }), level: 10, max: 10, wet: false }).verdict, "max", "TC déjà au maximum → doser l'accélérateur");
  eq(tcAdvice({ el: el({ spinsPerLap: 0.1 }), level: 4, max: 10, wet: false }), { verdict: "down", from: 4, to: 3 }, "TC : aucun patinage sur le sec → un cran de moins");
  eq(tcAdvice({ el: el({ spinsPerLap: 0.1 }), level: 4, max: 10, wet: true }).verdict, "keep", "TC : sous la pluie, on ne descend pas");
  eq(tcAdvice({ el: el({ spinsPerLap: 1 }), level: 4, max: 10, wet: false }).verdict, "keep", "TC : patinages rares → ne rien changer");
  eq(tcAdvice({ el: el({}), level: 0, max: 0, wet: false }).verdict, "none", "TC non réglable");
  eq(tcAdvice({ el: el({ laps: 1, spinsPerLap: 5 }), level: 4, max: 10, wet: false }).verdict, "unknown", "TC : un seul tour mesuré → pas de conseil");
  eq(tcAdvice({ el: null, level: 4, max: 10, wet: false }).verdict, "unknown", "TC : pas de mesure → pas de conseil");
  eq(absAdvice({ el: el({ lockFrontPerLap: 1, lockRearPerLap: 1 }), level: 3, max: 12, wet: false }), { verdict: "up", from: 3, to: 4, perLap: 2 }, "ABS : 2 blocages par tour → un cran de plus");
  eq(absAdvice({ el: el({ lockRearPerLap: 1 }), level: 3, max: 12, wet: false }).verdict, "up", "ABS : blocage arrière fréquent → un cran de plus");
  eq(absAdvice({ el: el({}), level: 3, max: 12, wet: false }).verdict, "down", "ABS : aucun blocage → un cran de moins");
  eq(biasAdvice(el({ lockFrontPerLap: 2 }), 0.44), { verdict: "rearward", front: 56, to: 55.5, perLap: 2 }, "Répartition : l'avant bloque → reculer d'un demi-point");
  eq(biasAdvice(el({ lockRearPerLap: 1.2, lockFrontPerLap: 0.4 }), 0.44), { verdict: "forward", front: 56, to: 56.5, perLap: 1.2 }, "Répartition : l'arrière bloque → avancer");
  eq(biasAdvice(el({ lockFrontPerLap: 1.6, lockRearPerLap: 1 }), 0.44).verdict, "keep", "Répartition : les deux essieux bloquent → ce n'est pas la répartition");
  eq(biasAdvice(el({ lockFrontPerLap: 0.5 }), 0.44), { verdict: "keep", front: 56 }, "Répartition : peu de blocages → garder");
  eq(biasAdvice(el({ lockFrontPerLap: 3 }), null).verdict, "unknown", "Répartition illisible → pas de conseil");

  section("Conseil « pourquoi je bloque ? »");
  const lk = { absLevel: 3, absMax: 12, rearBias: 0.44, wet: false, tyresCold: false, brakesCold: false, corners: [7, 3] };
  eq(lockAdvice({ ...lk, el: el({}) }).verdict, "none", "Aucun blocage → freinages propres");
  eq(lockAdvice({ ...lk, el: null }).verdict, "unknown", "Pas de mesure → on attend");
  const wet = lockAdvice({ ...lk, wet: true, el: el({ lockFrontPerLap: 2 }) });
  ok(wet.verdict === "locks" && wet.cause === "wet" && wet.axle === "front" && wet.corner === 7, "Piste mouillée : cause eau, avant, virage le plus fréquent");
  const cold = lockAdvice({ ...lk, tyresCold: true, el: el({ lockFrontPerLap: 2 }) });
  ok(cold.verdict === "locks" && cold.cause === "coldTyres", "Pneus froids passent avant l'ABS");
  const absLow = lockAdvice({ ...lk, el: el({ lockFrontPerLap: 2 }) });
  ok(absLow.verdict === "locks" && absLow.cause === "absLow" && absLow.absTo === 4, "ABS réglable et pas au max → un cran d'ABS");
  const bias = lockAdvice({ ...lk, absLevel: 0, absMax: 0, el: el({ lockFrontPerLap: 2 }) });
  ok(bias.verdict === "locks" && bias.cause === "biasFront" && bias.biasTo === 55.5, "Sans ABS : l'avant bloque → reculer la répartition");
  const rear = lockAdvice({ ...lk, absLevel: 0, absMax: 0, el: el({ lockRearPerLap: 1.2 }) });
  ok(rear.verdict === "locks" && rear.axle === "rear" && rear.cause === "biasRear" && rear.biasTo === 56.5, "Sans ABS : l'arrière bloque → avancer la répartition");
  const drv = lockAdvice({ ...lk, absLevel: 0, absMax: 0, corners: [], el: el({ lockFrontPerLap: 0.8, lockRearPerLap: 0.6 }) });
  ok(drv.verdict === "locks" && drv.cause === "driving" && drv.corner === null, "Réglages équilibrés → c'est le pilotage");
  const pedal = lockAdvice({ ...lk, el: el({ lockFrontPerLap: 2, lockHardPerLap: 1.6 }) });
  ok(pedal.verdict === "locks" && pedal.cause === "pedal" && pedal.absTo === null, "Blocages pédale enfoncée : trop d'attaque, pas de réglage proposé");
  const relAbs = lockAdvice({ ...lk, el: el({ lockFrontPerLap: 2, lockHardPerLap: 0.4 }) });
  ok(relAbs.verdict === "locks" && relAbs.cause === "absLow", "Blocages au relâchement, ABS réglable → un cran d'ABS");
  const rel = lockAdvice({ ...lk, absLevel: 0, absMax: 0, el: el({ lockFrontPerLap: 0.8, lockRearPerLap: 0.6, lockHardPerLap: 0.2 }) });
  ok(rel.verdict === "locks" && rel.cause === "release", "Au relâchement, rien à régler → relâcher plus doucement");
  const cold2 = lockAdvice({ ...lk, tyresCold: true, el: el({ lockFrontPerLap: 2, lockHardPerLap: 2 }) });
  ok(cold2.verdict === "locks" && cold2.cause === "coldTyres", "Pneus froids passent avant la pédale");

  section("Conseil « je peux le dépasser ? »");
  const rv = (gap: number, trend: "closing" | "opening" | "stable" | "unknown" = "unknown", lapsToCatch: number | null = null) => ({ driver: "Durand", gap, rate: 0, trend, lapsToCatch });
  eq(overtakeAdvice({ ahead: null, myPace: 100, rivalPace: 100, lapsLeft: 10 }).verdict, "noCar", "Personne devant");
  eq(overtakeAdvice({ ahead: rv(0.8), myPace: 100, rivalPace: 100.5, lapsLeft: 10 }), { verdict: "attack", driver: "Durand", edge: 0.5 }, "Collé et plus rapide → attaque");
  eq(overtakeAdvice({ ahead: rv(0.8), myPace: 100, rivalPace: 100.1, lapsLeft: 10 }).verdict, "even", "Collé, même rythme");
  eq(overtakeAdvice({ ahead: rv(0.8), myPace: 100.6, rivalPace: 100, lapsLeft: 10 }).verdict, "slower", "Collé mais plus lent");
  eq(overtakeAdvice({ ahead: rv(4, "closing", 6), myPace: 100, rivalPace: 100.6, lapsLeft: 10 }), { verdict: "catching", driver: "Durand", laps: 6, gap: 4 }, "Il revient : dans 6 tours");
  eq(overtakeAdvice({ ahead: rv(4, "closing", 12), myPace: 100, rivalPace: 100.6, lapsLeft: 5.4 }), { verdict: "notInTime", driver: "Durand", laps: 12, lapsLeft: 5 }, "Pas avant l'arrivée");
  eq(overtakeAdvice({ ahead: rv(3.2), myPace: 100, rivalPace: 100.4, lapsLeft: null }), { verdict: "catching", driver: "Durand", laps: 5, gap: 3.2 }, "Sans tendance : calcul par le rythme");
  eq(overtakeAdvice({ ahead: rv(3.2, "opening"), myPace: 100.3, rivalPace: 100, lapsLeft: 10 }).verdict, "noGain", "Il s'éloigne → on ne revient pas");

  section("Conseil undercut / overcut");
  const cut = { stopAhead: true, ahead: { driver: "Durand", gap: 1.2 }, behind: null, last: 102.4, best: 100.6, warmupS: 1.5 };
  eq(cutAdvice({ ...cut, stopAhead: false }).verdict, "noStop", "Plus d'arrêt → rien à jouer");
  eq(cutAdvice(cut), { verdict: "undercut", driver: "Durand", gain: 2.1, gap: 1.2 }, "Pneus usés (1,8 s) : undercut à 2,1 s pour 1,2 s d'écart");
  eq(cutAdvice({ ...cut, ahead: { driver: "Durand", gap: 4 } }).verdict, "neither", "Écart trop grand → ni l'un ni l'autre");
  eq(cutAdvice({ ...cut, last: 100.9, warmupS: 2.5 }), { verdict: "overcut", warmup: 2.5, loss: 0.3 }, "Pneus encore bons, chauffe chère → overcut");
  eq(cutAdvice({ ...cut, last: 110 }).verdict, "unknown", "Dernier tour anormal → pas de calcul");
  eq(cutAdvice({ ...cut, warmupS: null }).verdict, "overcut", "Chauffe inconnue : 4 s + 2 s, l'undercut ne passe plus");
  eq(cutAdvice({ ...cut, warmupS: null, wet: true }), { verdict: "overcut", warmup: 15, loss: 1.8 }, "Sous la pluie : chauffe ×2,5");
  eq(cutAdvice({ ...cut, wearPct: 25, warmupS: 2 }), { verdict: "undercut", driver: "Durand", gain: 1.8, gap: 1.2 }, "Gain d'après l'usure (25 % restants → 1,9 s/tour)");
  eq(cutAdvice({ ...cut, wearPct: 30, warmupS: 2 }).verdict, "neither", "30 % restants : 1,3 s de gain, juste trop court pour 1,2 s d'écart");
  eq(cutAdvice({ ...cut, wearPct: 85, warmupS: 2 }).verdict, "overcut", "Pneus encore frais : l'usure ne coûte rien, overcut");
  eq(cutAdvice({ ...cut, last: 120, wearPct: 25, warmupS: 2 }).verdict, "undercut", "Usure connue : un dernier tour anormal ne gêne plus");

  section("Modèles pneus : fenêtre par classe, perte d'usure, chauffe");
  eq(tyreWindow("GT3", false), [65, 95], "GT3 au sec : 65–95 °C");
  eq(tyreWindow("LMGT3", true), [40, 75], "GT3 sous la pluie : 40–75 °C");
  eq(tyreWindow("LMP3", false), [70, 100], "LMP3 au sec : 70–100 °C");
  eq(tyreWindow("Hypercar", false), [75, 105], "Hypercar au sec : 75–105 °C");
  eq(tyreWindow("LMP2", true), [45, 80], "LMP2 sous la pluie : 45–80 °C");
  eq(tyreWindow(null, false), [75, 105], "Classe inconnue : fenêtre prototype");
  eq(wearPaceLoss(90), 0, "90 % de gomme : aucune perte");
  eq(wearPaceLoss(70), 0, "70 % : la perte commence à peine");
  ok(Math.abs(wearPaceLoss(45) - 2.2 * 0.5 ** 1.3) < 1e-9, "45 % : mi-chemin de la courbe");
  ok(Math.abs(wearPaceLoss(20) - 2.2) < 1e-9, "20 % : 2,2 s, la falaise");
  ok(Math.abs(wearPaceLoss(10) - 4.7) < 1e-9, "10 % : 2,2 s + 10 × 0,25 s");
  eq(wearPaceLoss(null), 0, "Usure inconnue : 0");
  eq(warmupCost(4, false), 6, "Train sec : 6 s");
  eq(warmupCost(2, false), 3, "Deux pneus : moitié");
  eq(warmupCost(4, true), 15, "Train pluie : ×2,5");
  eq(warmupCost(0, false), 0, "Aucun pneu changé : rien");

  section("Rapports de boîte (rupteur, dernier rapport)");
  eq(gearAdvice([], 6).verdict, "unknown", "Aucun tour → on attend");
  eq(gearAdvice([{ limiterS: 1.4, topUsed: true, topPeak: 1 }, { limiterS: 1.0, topUsed: true, topPeak: 1 }], 6), { verdict: "short", limiterS: 1.2 }, "1,2 s au rupteur par tour → trop courte");
  eq(gearAdvice([{ limiterS: 0, topUsed: false, topPeak: 0 }, { limiterS: 0, topUsed: false, topPeak: 0 }], 6).verdict, "topUnused", "Dernier rapport jamais utilisé → trop longue");
  eq(gearAdvice([{ limiterS: 0, topUsed: true, topPeak: 0.88 }, { limiterS: 0, topUsed: true, topPeak: 0.9 }], 6), { verdict: "long", pct: 89 }, "Plafonne à 89 % → un peu longue");
  eq(gearAdvice([{ limiterS: 0.2, topUsed: true, topPeak: 0.97 }, { limiterS: 0.1, topUsed: true, topPeak: 0.98 }], 6).verdict, "ok", "Haut du dernier rapport sans rupteur → bonne");
  const g = new GearingTracker();
  const tel = (o: Partial<LiveTelemetry>) => ({ gear: 6, max_gears: 6, rpm: 8000, max_rpm: 8000, throttle: 1, lap_dist: 0, lap_dist_est: 0, ...o }) as LiveTelemetry;
  for (let lap = 1; lap <= 3; lap++) for (let i = 0; i < 40; i++) g.push(tel({ lap_dist_est: i * 10 + 1 }), lap, lap * 100_000 + i * 50);
  g.push(tel({ lap_dist_est: 1 }), 4, 400_000);
  const h = g.history();
  ok(h.length === 3 && Math.abs(h[0].limiterS - 1.95) < 0.01 && h[0].topUsed, `Rupteur mesuré : 1,95 s par tour sur 3 tours (${h.map((x) => x.limiterS.toFixed(2)).join(", ")})`);
  g.push(tel({ lap_dist_est: 1 }), 4, 400_050);
  ok(g.history().length === 3, "Même trame vue deux fois (coach + ingénieur) : comptée une fois");

  section("Rythme à masse égale (poids d'essence)");
  const fp = new FuelPaceTracker();
  eq(fp.massPenalty(), null, "Rien de mesuré");
  fp.push(130, 90, false); // ligne de départ : 90 L
  fp.push(105, 86, false); // tour de sortie, non propre
  fp.push(101.0, 82, true); // départ à 86 L
  fp.push(100.5, 78, true); // départ à 82 L : meilleur
  fp.push(100.9, 74, true); // départ à 78 L : dernier
  approx(fp.massPenalty()!, -0.088, 1e-9, "Dernier tour plus léger que le meilleur : −0,088 s");
  const fp2 = new FuelPaceTracker();
  fp2.push(0, 30, false);
  fp2.push(99.5, 26, true); // meilleur, départ 30 L
  fp2.push(100, 90, false); // ravitaillement : on repart de 90 L
  fp2.push(100.4, 86, true); // départ 90 L
  approx(fp2.massPenalty()!, 1.32, 1e-9, "Après le plein : 60 L de plus = 1,32 s expliqués");
  const lean = paceAdvice({ last: 101.6, best: 100, classPaces: [], massPenalty: 1.32 });
  ok(lean.verdict === "ownOnly" && lean.offBest === 0.3, "Écart au meilleur tour à masse égale (1,6 − 1,3 s)");
  const lean2 = paceAdvice({ last: 101.6, best: 100, classPaces: [101, 101.2, 101.4], massPenalty: 1.32 });
  eq("offBest" in lean2 ? lean2.offBest : "absent", null, "Sous 0,5 s à masse égale : pas cité");
  eq(cutAdvice({ ...cut, massPenalty: 1.5, warmupS: 1 }), { verdict: "overcut", warmup: 1, loss: 0.3 }, "Undercut : l'essence n'est pas de l'usure (1,8 s dont 1,5 s d'essence)");

  section("Usure attendue avant mesure (classe × gomme × circuit)");
  approx(defaultWearPrior("Hypercar", "Medium", "Circuit de la Sarthe", false), 3.339, 1e-9, "Hypercar medium au Mans : 2,1 × 1,59");
  approx(defaultWearPrior("GT3", "Soft", "Autodromo Nazionale Monza", false), 1.588, 1e-9, "GT3 tendre à Monza : 1,4 × 1,4 × 0,81");
  approx(defaultWearPrior("LMP2", "Hard", "Fuji Speedway", false), 0.821, 1e-9, "LMP2 dur à Fuji : 1,2 × 0,72 × 0,95");
  approx(defaultWearPrior("LMP2", "Wet", "Spa-Francorchamps", true), 1.117, 1e-9, "Pluie à Spa : 1,2 × 0,7 × 1,33");
  approx(defaultWearPrior("", "", "Inconnu", false), 1.5, 1e-9, "Rien de connu : 1,5 % par tour");
  const tw = new TyreWearTracker();
  eq(tw.perLap()[0], null, "Ni essais ni estimation : inconnu");
  tw.setFallback(2);
  eq(tw.perLap()[0], 2, "Estimation de repli avant toute mesure");
  tw.setPrior(3);
  eq(tw.perLap()[0], 3, "L'usure des essais passe avant l'estimation");
  tw.setPrior(null);
  for (const w of [100, 97, 94, 91]) tw.push([w, w, w, w]);
  approx(tw.perLap()[0]!, (4 * 2 + 3 * 3) / 7, 1e-3, "3 tours mesurés : mélange 4/7 estimation, 3/7 mesure");

  section("Falaise selon la gomme");
  eq(cliffFor("Soft"), 22, "Tendre : 22 % (D-105)");
  eq(cliffFor("Medium"), 20, "Medium : 20 %");
  eq(cliffFor("Hard"), 18, "Dure : 18 %");
  eq(cliffFor("Wet"), 20, "Pluie : base");
  eq(tyreLimit({ wear: [45, 50, 50, 50], perLap: [2, 2, 2, 2], cliff: 27 }), { wheel: "fl", laps: 9 }, "Tendre : falaise atteinte un tour plus tôt");
  eq(tyreChangePlan([30, 30, 30, 30], [0.5, 0.5, 0.5, 0.5], 10, null, 23).change, [], "Dure : 25 % en fin de relais, on garde");
  eq(tyreChangePlan([30, 30, 30, 30], [0.5, 0.5, 0.5, 0.5], 10, null, 27).change.length, 4, "Tendre : à changer");

  section("Conseils : questions reconnues sans IA (6 langues)");
  const cases: [string, string, string][] = [
    ["je peux pousser ?", "fr", "canPush"],
    ["est-ce que je peux attaquer maintenant", "fr", "canPush"],
    ["tu penses que je peux pousser ?", "fr", "canPush"],
    ["mon rythme est bon ?", "fr", "paceVerdict"],
    ["est-ce que je suis rapide", "fr", "paceVerdict"],
    ["je peux allonger le relais ?", "fr", "extendStint"],
    ["je peux rester dehors plus longtemps", "fr", "extendStint"],
    ["can I push?", "en", "canPush"],
    ["should I push now", "en", "canPush"],
    ["is my pace good", "en", "paceVerdict"],
    ["am I fast enough", "en", "paceVerdict"],
    ["can I extend the stint", "en", "extendStint"],
    ["how long can I stay out", "en", "extendStint"],
    ["¿puedo apretar?", "es", "canPush"],
    ["¿mi ritmo es bueno?", "es", "paceVerdict"],
    ["¿puedo alargar el stint?", "es", "extendStint"],
    ["kann ich pushen", "de", "canPush"],
    ["ist mein Tempo gut", "de", "paceVerdict"],
    ["kann ich den Stint verlängern", "de", "extendStint"],
    ["posso spingere?", "it", "canPush"],
    ["il mio passo è buono?", "it", "paceVerdict"],
    ["posso allungare lo stint?", "it", "extendStint"],
    ["posso acelerar?", "pt", "canPush"],
    ["meu ritmo está bom?", "pt", "paceVerdict"],
    ["posso esticar o stint?", "pt", "extendStint"],
    ["je mets quoi en TC ?", "fr", "adviseTc"],
    ["je dois monter le TC ?", "fr", "adviseTc"],
    ["quel ABS je mets", "fr", "adviseAbs"],
    ["je recule la répartition ?", "fr", "adviseBias"],
    ["quelle map je mets ?", "fr", "adviseMap"],
    ["je règle quoi au volant ?", "fr", "adviseWheel"],
    ["pourquoi je bloque ?", "fr", "whyLock"],
    ["je bloque l'avant", "fr", "whyLock"],
    ["je peux le passer ?", "fr", "canOvertake"],
    ["est-ce que je peux le doubler", "fr", "canOvertake"],
    ["l'undercut marche ?", "fr", "undercut"],
    ["ma boîte est trop longue ?", "fr", "gearing"],
    ["je tape le rupteur", "fr", "gearing"],
    ["what TC should I run", "en", "adviseTc"],
    ["should I raise the ABS", "en", "adviseAbs"],
    ["should I move the bias", "en", "adviseBias"],
    ["which engine map", "en", "adviseMap"],
    ["why am I locking", "en", "whyLock"],
    ["can I pass him", "en", "canOvertake"],
    ["will the undercut work", "en", "undercut"],
    ["are my gears too long", "en", "gearing"],
    ["¿qué TC pongo?", "es", "adviseTc"],
    ["¿por qué bloqueo?", "es", "whyLock"],
    ["¿puedo adelantarle?", "es", "canOvertake"],
    ["¿marchas muy largas?", "es", "gearing"],
    ["welche TC Stufe", "de", "adviseTc"],
    ["warum blockiere ich", "de", "whyLock"],
    ["kann ich ihn überholen", "de", "canOvertake"],
    ["Gänge zu kurz", "de", "gearing"],
    ["che TC metto?", "it", "adviseTc"],
    ["perché blocco?", "it", "whyLock"],
    ["posso superarlo?", "it", "canOvertake"],
    ["marce troppo lunghe?", "it", "gearing"],
    ["que TC eu coloco?", "pt", "adviseTc"],
    ["por que eu travo?", "pt", "whyLock"],
    ["posso ultrapassar?", "pt", "canOvertake"],
    ["marchas muito curtas?", "pt", "gearing"],
  ];
  for (const [q, lang, want] of cases) eq(route(q, lang).intent, want, `${lang} « ${q} »`);
  eq(route("mon dernier tour", "fr").intent, "pace", "« mon dernier tour » reste une lecture du chrono");
  eq(route("je reste dehors", "fr").intent, "stayOut", "« je reste dehors » reste un ordre");

  section("Conseils : textes (7 langues, 3 tournures, mêmes valeurs)");
  const bundles = { fr, en, es, de, it, pt, "pt-PT": ptPT } as unknown as Record<string, { live: Record<string, string> }>;
  const keys = Object.keys((fr as unknown as { live: Record<string, string> }).live).filter((k) => /^sp(Push|Pace|Stint|Tc|Abs|Aid|Bias|Map|Lock|Pass|Cut|Gear)/.test(k));
  ok(keys.length === 85, `85 phrases de conseil (${keys.length})`);
  const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");
  for (const [lang, b] of Object.entries(bundles)) {
    for (const k of keys) {
      const txt = b.live[k];
      ok(typeof txt === "string" && txt.length > 0, `${lang}.${k} présent`);
      if (typeof txt !== "string") continue;
      const v = splitVariants(txt);
      const fragment = k === "spPaceOffBest" || k === "spLockCorner";
      ok(fragment ? v.length === 1 : v.length === 3, `${lang}.${k} : ${fragment ? "1 fragment" : "3 tournures"} (${v.length})`);
      // Chaque tournure ne cite que des valeurs fournies (elle peut en taire une, jamais en inventer une).
      const known = new Set(splitVariants(fr.live[k as keyof typeof fr.live] as string).flatMap((x) => vars(x).split(",").filter(Boolean)));
      ok(v.every((x) => vars(x).split(",").filter(Boolean).every((n) => known.has(n))), `${lang}.${k} : valeurs connues seulement (${[...known].join(",") || "rien"})`);
    }
  }
}
