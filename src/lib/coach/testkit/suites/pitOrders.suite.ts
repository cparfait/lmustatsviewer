/**
 * Suite « Ordres du stand en une phrase » : plusieurs réglages par phrase, corrections,
 * quantités naturelles, gomme nommée, « tout sauf », questions et conditions écartées,
 * plan chiffré du menu (couverture, arrêt de plus, stock de pneus), secours IA (JSON).
 */

import { section, eq, ok } from "../assert";
import type { PitMenuItem } from "@/lib/api";
import { normalize, parsePitCommand, route } from "@/lib/engineer/router";
import { dropCorrections, mentionsPit, parsePitOrder, parsePitOrderJson } from "@/lib/engineer/pitRequest";
import type { LiveData } from "@/lib/api";
import { adjustItems, changesLabel, fuelAtBox, describeMenu, expandGlobalTyres, planAdjust, planPitCommand, planPitRequest, planTyreSet, planWheels, notesText, partialText, pitPartialReport, pitPartOf, spokenPitChange, spokenPitLabel, stopTimeNote, stopWork } from "@/lib/engineer/pitVoice";
import { planStop } from "@/lib/racePlan/stopPlan";
import { planStints } from "@/lib/racePlan/stintPlan";
import { RetirementWatch, type RetireCar } from "@/lib/engineer/retirements";
import { pickAnswer, pitOrderAnswer } from "@/lib/engineer/answerPick";
import frDict from "@/i18n/fr";
import enDict from "@/i18n/en";
import esDict from "@/i18n/es";
import deDict from "@/i18n/de";
import itDict from "@/i18n/it";
import ptDict from "@/i18n/pt";
import { answerGrammar } from "@/lib/engineer/pitOrderFlow";
import { compoundOf, fold, NO_CHANGE } from "@/lib/pitMenuText";
import { expectedChanges } from "@/lib/insights/stopCheck";
import type { RestPitRules } from "@/lib/api";

const t = ((k: string, o?: Record<string, unknown>) =>
  o && Object.keys(o).length ? `${k}(${Object.entries(o).map(([a, b]) => `${a}=${b}`).join(",")})` : k) as never;

export function run(): void {
  const p = (s: string, lang: string) => parsePitOrder(normalize(s, lang), lang);

  section("ordres du stand — phrases (FR)");
  eq(p("Le plein, quatre mediums et pas de réparation", "fr"), {
    fuel: { kind: "full" },
    tyres: { kind: "change", axle: "all", compound: "medium" },
    repair: "none",
  }, "trois réglages en une phrase");
  eq(p("Mets 20 non 25 litres", "fr")?.fuel, { kind: "litres", value: 25 }, "correction : 25 l");
  eq(p("La moitié du réservoir", "fr")?.fuel, { kind: "pct", value: 50 }, "moitié du réservoir");
  eq(p("De l'essence pour 8 tours", "fr")?.fuel, { kind: "laps", value: 8 }, "essence pour 8 tours");
  eq(p("Plein jusqu'à la fin", "fr")?.fuel, { kind: "end" }, "plein jusqu'à la fin = de quoi finir");
  eq(p("Mets des tendres", "fr")?.tyres, { kind: "change", axle: "all", compound: "soft" }, "gomme nommée");
  eq(p("Garde les pneus", "fr")?.tyres, { kind: "keep", axle: "all" }, "garder les pneus");
  eq(p("Garde les pneus non change les pneus", "fr")?.tyres?.kind, "change", "la dernière mention l'emporte");
  eq(p("Tout sauf l'essence", "fr"), { fuel: { kind: "none" }, tyres: { kind: "change", axle: "all" }, repair: "all" }, "tout sauf l'essence");
  eq(p("Tout sauf les pneus", "fr"), { tyres: { kind: "keep", axle: "all" }, fuel: { kind: "end" }, repair: "all" }, "tout sauf les pneus");
  eq(p("Je rentre ce tour", "fr"), { box: true }, "je rentre : box seul");
  eq(p("Pneus avant seulement et répare la carrosserie", "fr"), {
    tyres: { kind: "change", axle: "front" },
    repair: "body",
  }, "avant + carrosserie");
  eq(p("Pas d'essence et purge la pénalité", "fr"), { fuel: { kind: "none" }, penalty: true }, "pas d'essence + pénalité");

  section("ordres du stand — pas des ordres (FR)");
  eq(p("Est-ce que les pneus tiennent jusqu'à la fin ?", "fr"), null, "question");
  eq(p("S'il pleut mets des pneus pluie", "fr"), null, "condition");
  eq(p("Le leader a mis des durs", "fr"), null, "autre pilote");
  eq(p("Pneus pluie ou slicks ?", "fr"), null, "choix à faire");
  eq(p("Combien d'essence il me reste", "fr"), null, "question sur l'essence");

  section("ordres du stand — autres langues");
  eq(p("Fill it up, four new tyres and no repairs", "en"), {
    fuel: { kind: "full" },
    tyres: { kind: "change", axle: "all" },
    repair: "none",
  }, "EN plein + 4 pneus + pas de réparation");
  eq(p("Put 20 no 30 litres", "en")?.fuel, { kind: "litres", value: 30 }, "EN correction");
  eq(p("Add 20 no 30 litres", "en")?.fuel, { kind: "more", value: 30, unit: "l" }, "EN correction, « add » : en plus de l'ordre qui attend");
  eq(p("Half a tank and softs", "en"), { fuel: { kind: "pct", value: 50 }, tyres: { kind: "change", axle: "all", compound: "soft" } }, "EN half tank + softs");
  eq(p("Everything but the fuel", "en")?.fuel, { kind: "none" }, "EN everything but fuel");
  eq(p("If it rains give me wets", "en"), null, "EN condition");
  eq(p("Will the tyres last?", "en"), null, "EN question");
  eq(p("Llénalo y pon medios", "es"), { fuel: { kind: "full" }, tyres: { kind: "change", axle: "all", compound: "medium" } }, "ES lleno + medios");
  eq(p("Gasolina para 10 vueltas", "es")?.fuel, { kind: "laps", value: 10 }, "ES 10 vueltas");
  eq(p("Volltanken und keine Reparatur", "de"), { fuel: { kind: "full" }, repair: "none" }, "DE voll + keine Reparatur");
  eq(p("Halber Tank", "de")?.fuel, { kind: "pct", value: 50 }, "DE halber Tank");
  eq(p("Il pieno e gomme medie", "it"), { fuel: { kind: "full" }, tyres: { kind: "change", axle: "all", compound: "medium" } }, "IT pieno + medie");
  eq(p("Tutto tranne le gomme", "it")?.tyres, { kind: "keep", axle: "all" }, "IT tutto tranne le gomme");
  eq(p("Enche o tanque, quatro pneus novos e sem reparos", "pt"), {
    fuel: { kind: "full" },
    tyres: { kind: "change", axle: "all" },
    repair: "none",
  }, "PT tanque cheio + 4 pneus + sem reparos");
  eq(p("Coloca 20 não 30 litros", "pt")?.fuel, { kind: "litres", value: 30 }, "PT correction");
  eq(p("Meio tanque e pneus macios", "pt"), { fuel: { kind: "pct", value: 50 }, tyres: { kind: "change", axle: "all", compound: "soft" } }, "PT meio tanque + macios");
  eq(p("Combustível pra 8 voltas", "pt")?.fuel, { kind: "laps", value: 8 }, "PT 8 voltas");
  eq(p("Tudo menos os pneus", "pt")?.tyres, { kind: "keep", axle: "all" }, "PT tudo menos os pneus");
  eq(p("Troca os pneus dianteiros", "pt")?.tyres, { kind: "change", axle: "front" }, "PT dianteiros");
  eq(p("Se chover coloca pneus de chuva", "pt"), null, "PT condition");
  eq(p("Quantos litros eu tenho?", "pt"), null, "PT question");
  eq(p("Tô entrando, enche o tanque", "pt"), { fuel: { kind: "full" }, box: true }, "PT je rentre + plein");

  section("ordres du stand — corrections et mots du stand");
  eq(dropCorrections("mets 20 non 25 litres", "fr"), "mets 25 litres", "correction retirée");
  eq(dropCorrections("mets 25 litres", "fr"), "mets 25 litres", "rien à retirer");
  ok(mentionsPit("on change les pneus au prochain arret"), "parle du stand");
  ok(!mentionsPit("quel est mon ecart avec devant"), "ne parle pas du stand");

  section("ordres du stand — routage");
  const cmd = (s: string, lang: string) => parsePitCommand(normalize(s, lang), lang);
  eq(cmd("Le plein et quatre mediums", "fr"), "pitOrder", "plusieurs réglages → ordre complet");
  eq(cmd("Mets 20 non 25 litres", "fr"), "pitOrder", "correction → ordre complet");
  eq(cmd("Ajoute 20 litres", "fr"), "pitFuelAdd", "réglage simple : commande d'avant");
  eq(cmd("Je rentre ce tour", "fr"), "pitOrder", "je rentre → accusé + programme");
  eq(cmd("Fill it up and fresh softs", "en"), "pitOrder", "EN plusieurs réglages");

  section("ordres du stand — secours IA (JSON)");
  eq(parsePitOrderJson('{"acte":"ordre","carburant":{"sorte":"litres","valeur":40},"pneus":"changer","essieu":"arriere","gomme":"hard","reparation":"non","box":null}'), {
    fuel: { kind: "litres", value: 40 },
    tyres: { kind: "change", axle: "rear", compound: "hard" },
    repair: "none",
  }, "ordre complet");
  eq(parsePitOrderJson('Voici : {"acte":"ordre","carburant":{"sorte":"plein","valeur":null},"pneus":null}'), { fuel: { kind: "full" } }, "texte autour toléré");
  eq(parsePitOrderJson('{"acte":"question","carburant":{"sorte":"plein"}}'), null, "question → rien");
  eq(parsePitOrderJson('{"acte":"ordre","carburant":{"sorte":"litres","valeur":900}}'), null, "valeur absurde ignorée");
  eq(parsePitOrderJson("pas du json"), null, "réponse illisible");
  eq(parsePitOrderJson('{"acte":"ordre","box":true}'), { box: true }, "box seul");

  section("ordres du stand — plan chiffré (carburant relatif)");
  const fuelMenu: PitMenuItem[] = [
    { name: "FUEL:", current: 0, options: ["+ 0.0L", "+ 10.0L", "+ 20.0L", "+ 30.0L", "+ 40.0L", "+ 50.0L"] },
    { name: "TIRES:", current: 0, options: ["No Change", "Soft", "Medium"] },
    { name: "DAMAGE:", current: 0, options: ["Do Not Repair", "Repair Body", "Repair All"] },
  ];
  const ctx = { fuelNow: 10, fuelPerLap: 3, lapsLeft: 15, reserveLaps: 1, capacityL: 60, newTyres: 8 };
  {
    const r = planPitRequest({ fuel: { kind: "litres", value: 25 } }, fuelMenu, ctx, t);
    eq(r.changes, [{ name: "FUEL:", index: 3, label: "+ 30.0L" }], "25 l → +30");
    eq(r.notes, [{ key: "live.pitReqShort", vars: { n: 13, m: 2 } }], "40 l = 13 tours, il en manque 2");
  }
  {
    const r = planPitRequest({ fuel: { kind: "full" } }, fuelMenu, ctx, t);
    eq(r.changes[0]?.index, 5, "plein → option la plus haute");
    eq(r.notes, [{ key: "live.pitReqFullEnough" }], "plein : de quoi finir");
  }
  {
    const r = planPitRequest({ fuel: { kind: "full" } }, fuelMenu, { ...ctx, lapsLeft: 30 }, t);
    eq(r.notes, [{ key: "live.pitReqFullShortL", vars: { v: "2.0" } }], "plein insuffisant : 2 L/tour à tenir");
  }
  {
    const r = planPitRequest({ fuel: { kind: "laps", value: 8 } }, fuelMenu, ctx, t);
    eq(r.changes[0]?.label, "+ 20.0L", "8 tours × 3 L − 10 à bord → +20");
  }
  {
    const r = planPitRequest({ fuel: { kind: "pct", value: 50 } }, fuelMenu, ctx, t);
    eq(r.changes[0]?.label, "+ 20.0L", "moitié de 60 L − 10 à bord → +20");
  }
  {
    // Ordre donné en début de tour : 2,5 L brûlés avant le box → 7,5 L à l'arrivée.
    const r = planPitRequest({ fuel: { kind: "laps", value: 8 } }, fuelMenu, { ...ctx, fuelAtBox: 7.5 }, t);
    eq(r.changes[0]?.label, "+ 20.0L", "8 tours : 24 − 7,5 = 16,5 → +20");
    const q = planPitRequest({ fuel: { kind: "laps", value: 8 } }, fuelMenu, { ...ctx, fuelNow: 14, fuelAtBox: 3 }, t);
    eq(q.changes[0]?.label, "+ 30.0L", "14 L à bord mais 3 à l'arrivée : 21 manquants → +30 (avant : +10, ressorti court)");
  }
  section("ordres du stand — carburant à l'arrivée au box");
  {
    const base = { session: { track_length: 5000 }, telemetry: { fuel: 20, fuel_consumption: 4 } };
    const at = (lapDist: number, inPits = false) =>
      fuelAtBox({ ...base, standings: [{ is_player: true, lap_dist: lapDist, in_pits: inPits }] } as unknown as LiveData);
    eq(at(1000), 16.8, "au 1/5 du tour : 20 − 4 × 0,8");
    eq(at(4500), 19.6, "en fin de tour : presque tout");
    eq(at(1000, true), 20, "dans la voie : l'essence actuelle");
    eq(fuelAtBox({ standings: [], telemetry: { fuel: 12, fuel_consumption: 0 }, session: { track_length: 5000 } } as unknown as LiveData), 12, "sans conso : l'essence actuelle");
  }
  {
    const r = planPitRequest({ fuel: { kind: "none" } }, fuelMenu, ctx, t);
    eq(r.changes, [{ name: "FUEL:", index: 0, label: "+ 0.0L" }], "pas d'essence → +0");
    eq(r.notes, [{ key: "live.pitReqShort", vars: { n: 3, m: 12 } }], "pas d'essence : arrêt de plus");
  }
  {
    const r = planPitRequest({ fuel: { kind: "end" } }, fuelMenu, { ...ctx, fuelNeedL: 0 }, t);
    eq(r.notes, [{ key: "live.pitReqNothingToAdd" }], "rien à ajouter");
  }
  {
    const abs: PitMenuItem[] = [{ name: "FUEL:", current: 0, options: ["40l/18 laps", "60l/27 laps"] }];
    const r = planPitRequest({ fuel: { kind: "none" } }, abs, ctx, t);
    eq(r.changes, [], "menu absolu sans option basse : rien réglé");
    eq(r.notes, [{ key: "live.pitReqFuelFloor", vars: { n: 40 } }], "plancher du menu signalé");
  }

  section("ordres du stand — plan chiffré (pneus, réparation, énergie)");
  {
    const r = planPitRequest({ tyres: { kind: "change", axle: "all", compound: "hard" } }, fuelMenu, ctx, t);
    eq(r.changes, [], "gomme absente : rien réglé");
    eq(r.notes, [{ key: "live.pitReqNoHard" }], "gomme absente signalée");
  }
  {
    const r = planPitRequest({ tyres: { kind: "change", axle: "all", compound: "soft" } }, fuelMenu, { ...ctx, newTyres: 2 }, t);
    eq(r.changes, [{ name: "TIRES:", index: 1, label: "Soft" }], "tendres montés");
    eq(r.notes, [{ key: "live.pitReqTyreStock", vars: { n: 2 } }], "stock de pneus neufs bas");
  }
  {
    const r = planPitRequest({ tyres: { kind: "keep", axle: "all" }, repair: "all" }, fuelMenu, ctx, t);
    eq(r.changes, [
      { name: "TIRES:", index: 0, label: "No Change" },
      { name: "DAMAGE:", index: 2, label: "Repair All" },
    ], "garder les pneus + tout réparer");
  }
  {
    const ve: PitMenuItem[] = [{ name: "VIRTUAL ENERGY:", current: 0, options: ["No Change", "40% 8.1 laps", "60% 12.1 laps", "100% 20.2 laps"] }];
    const vctx = { energyNow: 0.2, energyPerLap: 0.05, lapsLeft: 10, reserveLaps: 1 };
    const r = planPitRequest({ fuel: { kind: "pct", value: 55 } }, ve, vctx, t);
    eq(r.changes, [{ name: "VIRTUAL ENERGY:", index: 2, label: "60% 12.1 laps" }], "énergie 55 % → 60 %");
    eq(r.notes, [{ key: "live.pitReqFinish" }], "60 % = 12 tours : de quoi finir");
    const l = planPitRequest({ fuel: { kind: "litres", value: 30 } }, ve, vctx, t);
    eq(l.notes, [{ key: "live.pitReqEnergyPct" }], "litres sur une voiture à énergie : demander un %");
  }
  eq(notesText([{ key: "a" }, { key: "a" }, { key: "b", vars: { n: 2 } }], t), "a. b(n=2)", "remarques sans doublon");

  realGameMenu();
  userIdeas();
  pressures();
  repairFallback();
}

/** Pressions des pneus à la voix (2026-12-13) : six langues, unités, essieu / roue, plan, relecture. */
function pressures(): void {
  const p = (s: string, lang: string) => parsePitOrder(normalize(s, lang), lang);
  const adj = (s: string, lang: string) => p(s, lang)?.adjust;
  const F: ["fl", "fr"] = ["fl", "fr"];
  const R: ["rl", "rr"] = ["rl", "rr"];

  section("pressions — phrases (FR, variantes)");
  eq(adj("Pressions à 167", "fr"), [{ part: "pressure", value: 167, unit: "kpa" }], "pressions à 167");
  eq(adj("Pressions 167", "fr"), [{ part: "pressure", value: 167, unit: "kpa" }], "sans préposition");
  eq(adj("Mets les pressions à 167", "fr"), [{ part: "pressure", value: 167, unit: "kpa" }], "avec verbe");
  eq(p("Pressions avant à 165", "fr"), { adjust: [{ part: "pressure", wheels: F, value: 165, unit: "kpa" }] }, "avant à 165 : pas un ordre de pneus");
  eq(adj("Gonfle l'avant à 165", "fr"), [{ part: "pressure", wheels: F, value: 165, unit: "kpa" }], "gonfle l'avant");
  eq(adj("Pression arrière gauche à 1,7 bar", "fr"), [{ part: "pressure", wheels: ["rl"], value: 1.7, unit: "bar" }], "roue + bar (virgule dictée)");
  eq(adj("Pression avant droite à 1 virgule 7", "fr"), [{ part: "pressure", wheels: ["fr"], value: 1.7, unit: "bar" }], "« virgule », bar déduit");
  eq(adj("Pressions à 24", "fr"), [{ part: "pressure", value: 24, unit: "psi" }], "< 60 : psi déduit");
  eq(adj("Pressions à 165 kilopascals", "fr"), [{ part: "pressure", value: 165, unit: "kpa" }], "kPa dit");
  eq(adj("Pressions avant plus 2", "fr"), [{ part: "pressure", wheels: F, dir: 1, steps: 2 }], "plus 2");
  eq(adj("Monte les pressions arrière de 1", "fr"), [{ part: "pressure", wheels: R, dir: 1, steps: 1 }], "monte de 1");
  eq(adj("Baisse les pressions arrière de 2", "fr"), [{ part: "pressure", wheels: R, dir: -1, steps: 2 }], "baisse de 2");
  eq(adj("Dégonfle un peu l'arrière", "fr"), [{ part: "pressure", wheels: R, dir: -1, steps: 1 }], "dégonfle : un cran");
  eq(adj("Monte les pressions de 0,1 bar", "fr"), [{ part: "pressure", dir: 1, delta: 0.1, unit: "bar" }], "écart chiffré en bar");
  eq(adj("Pressions avant à 165 et arrière à 170", "fr"), [
    { part: "pressure", wheels: F, value: 165, unit: "kpa" },
    { part: "pressure", wheels: R, value: 170, unit: "kpa" },
  ], "deux essieux en une phrase");
  eq(p("Le plein et pressions à 170", "fr"), { adjust: [{ part: "pressure", value: 170, unit: "kpa" }], fuel: { kind: "full" } }, "plein + pressions");

  section("pressions — questions et constats (pas des ordres)");
  eq(p("Mes pressions ?", "fr"), null, "« mes pressions ? » : question");
  eq(p("Les pressions avant", "fr"), null, "sans valeur : question");
  eq(p("Quelles pressions à l'avant", "fr"), null, "quelles pressions");
  eq(p("Les pressions avant sont à 180", "fr"), null, "constat");
  eq(route("Mes pressions ?", "fr").intent, "pressures", "route : la question des pressions");
  eq(route("Pressions avant à 165", "fr").intent, "pitOrder", "route : ordre du stand");
  ok(route("Rappelle-moi les pressions dans 5 minutes", "fr").intent !== "pitOrder", "rappel : pas un ordre");
  eq(p("What are my pressures?", "en"), null, "EN question");
  eq(route("My pressures", "en").intent, "pressures", "EN route question");

  section("pressions — autres langues (variantes)");
  eq(adj("Set the front pressures to 165", "en"), [{ part: "pressure", wheels: F, value: 165, unit: "kpa" }], "EN fronts to 165");
  eq(adj("Pressures 24 psi", "en"), [{ part: "pressure", value: 24, unit: "psi" }], "EN psi");
  eq(adj("Rear left pressure 1.7 bar", "en"), [{ part: "pressure", wheels: ["rl"], value: 1.7, unit: "bar" }], "EN wheel bar");
  eq(adj("Pressures up 2", "en"), [{ part: "pressure", dir: 1, steps: 2 }], "EN up 2");
  eq(adj("Inflate the rears by 2", "en"), [{ part: "pressure", wheels: R, dir: 1, steps: 2 }], "EN inflate the rears");
  eq(adj("Presiones delanteras a 165", "es"), [{ part: "pressure", wheels: F, value: 165, unit: "kpa" }], "ES delanteras");
  eq(adj("Sube las presiones traseras 2", "es"), [{ part: "pressure", wheels: R, dir: 1, steps: 2 }], "ES sube 2");
  eq(adj("Presión trasera izquierda a 1,7 bares", "es"), [{ part: "pressure", wheels: ["rl"], value: 1.7, unit: "bar" }], "ES rueda + bares");
  eq(adj("Reifendruck vorne auf 165", "de"), [{ part: "pressure", wheels: F, value: 165, unit: "kpa" }], "DE vorne auf 165");
  eq(adj("Druck hinten 2 runter", "de"), [{ part: "pressure", wheels: R, dir: -1, steps: 2 }], "DE 2 runter");
  eq(adj("Druck vorne links auf 1,7 bar", "de"), [{ part: "pressure", wheels: ["fl"], value: 1.7, unit: "bar" }], "DE Rad + bar");
  eq(adj("Pressioni anteriori a 165", "it"), [{ part: "pressure", wheels: F, value: 165, unit: "kpa" }], "IT anteriori");
  eq(adj("Gonfia le posteriori di 2", "it"), [{ part: "pressure", wheels: R, dir: 1, steps: 2 }], "IT gonfia");
  eq(adj("Abbassa le pressioni di 1", "it"), [{ part: "pressure", dir: -1, steps: 1 }], "IT abbassa");
  eq(adj("Pressões dianteiras em 165", "pt"), [{ part: "pressure", wheels: F, value: 165, unit: "kpa" }], "PT dianteiras em 165");
  eq(adj("Calibra os traseiros em 24 psi", "pt"), [{ part: "pressure", wheels: R, value: 24, unit: "psi" }], "PT calibra psi");
  eq(adj("Aumenta a pressão dianteira esquerda em 2", "pt"), [{ part: "pressure", wheels: ["fl"], dir: 1, steps: 2 }], "PT aumenta em 2 : écart");
  eq(p("Quais são minhas pressões", "pt"), null, "PT question");

  // Menu à quatre lignes de pression (kPa, 130 → 180, « 137 (+1) »), sur 136.
  const opts = Array.from({ length: 51 }, (_, i) => `${130 + i}${i > 6 ? ` (+${i - 6})` : i < 6 ? ` (${i - 6})` : ""}`);
  const line = (n: string, current = 6): PitMenuItem => ({ name: n, current, options: opts });
  const pm: PitMenuItem[] = [line("FL PRESS:"), line("FR PRESS:"), line("RL PRESS:"), line("RR PRESS:"), { name: "TIRES:", current: 0, options: ["No Change", "Medium"] }];
  const ch = (n: string, v: number, label: string) => ({ name: n, index: v - 130, label });
  const plan = (o: Parameters<typeof planPitRequest>[0]) => planPitRequest(o, pm, {}, t);

  section("pressions — plan sur le menu (kPa)");
  eq(adjustItems(pm, "pressure").map((m) => m.name), ["FL PRESS:", "FR PRESS:", "RL PRESS:", "RR PRESS:"], "quatre lignes de pression");
  eq(planPitCommand("pitTyresAll", pm), { changes: [{ name: "TIRES:", index: 1, label: "Medium" }] }, "pressions hors des lignes de pneus");
  {
    const lbl = "live.pitPressFront(v=165,wheel=live.pitSayAtFL)";
    const r = plan({ adjust: [{ part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" }] });
    eq(r.changes, [ch("FL PRESS:", 165, lbl), ch("FR PRESS:", 165, lbl)], "avant à 165 : deux lignes");
    eq(changesLabel(r.changes, t), lbl, "relecture groupée par essieu");
  }
  {
    const lbl = "live.pitPressAll(v=170,wheel=live.pitSayAtFL)";
    const r = plan({ adjust: [{ part: "pressure", value: 1.7, unit: "bar" }] });
    eq(r.changes.map((c) => `${c.name}${c.index}`), ["FL PRESS:40", "FR PRESS:40", "RL PRESS:40", "RR PRESS:40"], "1,7 bar → 170 kPa, quatre lignes");
    eq(changesLabel(r.changes, t), lbl, "relecture : les quatre en une fois");
  }
  {
    const r = plan({ adjust: [{ part: "pressure", value: 24, unit: "psi" }] });
    eq(r.changes[0].index, 165 - 130, "24 psi → 165 kPa");
  }
  {
    const r = plan({ adjust: [{ part: "pressure", wheels: ["fl", "fr"], value: 165, unit: "kpa" }, { part: "pressure", wheels: ["rl", "rr"], value: 170, unit: "kpa" }] });
    eq(changesLabel(r.changes, t), "live.pitPressFront(v=165,wheel=live.pitSayAtFL), live.pitPressRear(v=170,wheel=live.pitSayAtRL)", "deux essieux relus");
  }
  {
    const r = plan({ adjust: [{ part: "pressure", wheels: ["fl", "rr"], value: 160, unit: "kpa" }] });
    eq(changesLabel(r.changes, t), "live.pitPressWheel(v=160,wheel=live.pitSayAtFL), live.pitPressWheel(v=160,wheel=live.pitSayAtRR)", "roues dites une à une");
  }
  eq(plan({ adjust: [{ part: "pressure", wheels: ["rl", "rr"], dir: 1, steps: 2 }] }).changes.map((c) => c.label), ["live.pitPressRear(v=138,wheel=live.pitSayAtRL)", "live.pitPressRear(v=138,wheel=live.pitSayAtRL)"], "+2 crans : 136 → 138");
  eq(plan({ adjust: [{ part: "pressure", dir: 1, delta: 0.1, unit: "bar" }] }).changes[0].index, 146 - 130, "+0,1 bar = 10 crans de 1 kPa");
  {
    const top = pm.map((m) => (m.name.includes("PRESS") ? { ...m, current: 50 } : m));
    const r = planPitRequest({ adjust: [{ part: "pressure", dir: 1 }] }, top, {}, t);
    eq(r.changes, [], "au maximum : rien");
    eq(r.notes, [{ key: "live.pitPressMax", vars: { what: "live.pressWhat.all" } }], "borne haute dite une fois");
  }
  eq(plan({ adjust: [{ part: "pressure", wheels: ["fl", "fr"], value: 136, unit: "kpa" }] }).notes, [{ key: "live.pitPressSame", vars: { what: "live.pressWhat.front", v: "136" } }], "déjà à 136");
  {
    const r = plan({ adjust: [{ part: "pressure", wheels: ["fl", "fr"], dir: -1, steps: 10 }] });
    eq(r.changes[0].index, 0, "−10 : plafonné au minimum du menu");
  }

  section("pressions — menu réel (une seule ligne, roues absentes)");
  const real: PitMenuItem[] = [
    { name: "FL TIRE:", current: 0, options: ["Aucun changement", "Neuf Medium "] },
    { name: "FL PRESS:", current: 0, options: ["136", "137 (+1)"] },
  ];
  {
    const r = planPitRequest({ adjust: [{ part: "pressure", value: 137, unit: "kpa" }] }, real, {}, t);
    eq(r.changes, [{ name: "FL PRESS:", index: 1, label: "live.pitPressWheel(v=137,wheel=live.pitSayAtFL)" }], "seule la ligne présente");
    eq(r.notes, [
      { key: "live.pitPressNoItem", vars: { what: "live.pressWhat.fr" } },
      { key: "live.pitPressNoItem", vars: { what: "live.pressWhat.rear" } },
    ], "lignes absentes dites");
    const none = planPitRequest({ adjust: [{ part: "pressure", value: 137, unit: "kpa" }] }, real.slice(0, 1), {}, t);
    eq(none.notes, [{ key: "live.pitPressNoItem", vars: { what: "live.pressWhat.all" } }], "aucune ligne de pression");
  }
  {
    // Menu en psi (grandeur des options) : la valeur dite en kPa est convertie.
    const psi: PitMenuItem[] = [{ name: "FL PRESS:", current: 0, options: Array.from({ length: 11 }, (_, i) => `${20 + i}`) }];
    const r = planPitRequest({ adjust: [{ part: "pressure", wheels: ["fl"], value: 170, unit: "kpa" }] }, psi, {}, t);
    eq(r.changes[0].index, 5, "170 kPa ≈ 24,7 psi → 25");
  }

  section("pressions — variantes dites (une seule formulation)");
  {
    const tv = ((k: string) => (k.startsWith("live.pitPress") ? "A {{v}} | B {{v}} | C {{v}}" : k)) as never;
    const r = planPitRequest({ adjust: [{ part: "pressure", value: 165, unit: "kpa" }] }, pm, {}, tv);
    ok(r.changes.length === 4 && !r.changes[0].label.includes("|"), "relecture : une formulation");
    const n = notesText([{ key: "live.pitPressMax", vars: { what: "x" } }], tv);
    ok(!n.includes("|") && /^[ABC] /.test(n), "remarque : une formulation");
  }
}

/** Réparations : repli sur la réparation complète, suspension et aéro dans les six langues. */
function repairFallback(): void {
  const p = (s: string, lang: string) => parsePitOrder(normalize(s, lang), lang);
  section("réparations — carrosserie absente du menu");
  const noBody: PitMenuItem[] = [{ name: "DAMAGE:", current: 0, options: ["Ne pas réparer", "Tout réparer"] }];
  eq(planPitCommand("pitRepairBody", noBody), { changes: [{ name: "DAMAGE:", index: 1, label: "Tout réparer" }], note: "live.pitRepairBodyFallback" }, "repli : réparation complète annoncée");
  {
    const r = planPitRequest({ repair: "body" }, noBody, {}, t);
    eq(r.changes, [{ name: "DAMAGE:", index: 1, label: "Tout réparer" }], "ordre complet : réparation complète");
    eq(r.notes, [{ key: "live.pitRepairBodyFallback" }], "ordre complet : repli dit");
  }
  eq(planPitCommand("pitRepairBody", [{ name: "DAMAGE:", current: 0, options: ["N/A"] }]), { error: "noOption" }, "menu « N/A » : rien ne change");
  eq(planPitCommand("pitRepairBody", [{ name: "DAMAGE:", current: 0, options: ["Ne pas réparer", "Réparer la carrosserie", "Tout réparer"] }]), { changes: [{ name: "DAMAGE:", index: 1, label: "Réparer la carrosserie" }] }, "carrosserie présente : pas de repli");

  section("réparations — suspension et aéro (variantes, 6 langues)");
  for (const [s, lang, want] of [
    ["Répare la suspension", "fr", "all"], ["Répare-moi les suspensions", "fr", "all"], ["Remets tout en état", "fr", "all"],
    ["Répare juste l'aéro", "fr", "body"], ["Que l'aéro", "fr", "body"],
    ["Fix the suspension", "en", "all"], ["Suspension repair", "en", "all"], ["Just the aero", "en", "body"],
    ["Repara la suspensión", "es", "all"], ["Solo la aerodinámica", "es", "body"],
    ["Aufhängung reparieren", "de", "all"], ["Nur die Aero", "de", "body"],
    ["Ripara la sospensione", "it", "all"], ["Solo l'aero", "it", "body"],
    ["Conserta a suspensão", "pt", "all"], ["Só a aerodinâmica", "pt", "body"],
  ] as const) eq(p(s, lang)?.repair, want, `${lang} « ${s} »`);
}

/** Idées d'un utilisateur (2026-12-09) : côtés, roues, aileron, grille, écopes, ratio, prochain arrêt, abandons. */
function userIdeas(): void {
  const p = (s: string, lang: string) => parsePitOrder(normalize(s, lang), lang);
  const cmd = (s: string, lang: string) => parsePitCommand(normalize(s, lang), lang);

  section("idées — pneus par côté ou par roue (phrases)");
  eq(p("Change les pneus du côté gauche", "fr")?.tyres, { kind: "change", axle: "left" }, "FR côté gauche");
  eq(p("Mets des mediums côté droit", "fr")?.tyres, { kind: "change", axle: "right", compound: "medium" }, "FR mediums côté droit");
  eq(p("Change l'avant gauche et l'arrière gauche", "fr")?.tyres, { kind: "change", axle: "all", wheels: ["fl", "rl"] }, "FR deux roues nommées");
  eq(p("Left side tyres only", "en")?.tyres, { kind: "change", axle: "left" }, "EN left side");
  eq(p("Change the front right", "en")?.tyres, { kind: "change", axle: "all", wheels: ["fr"] }, "EN front right seule");
  eq(p("Cambia los neumáticos del lado derecho", "es")?.tyres, { kind: "change", axle: "right" }, "ES lado derecho");
  eq(p("Neue Reifen linke Seite", "de")?.tyres, { kind: "change", axle: "left" }, "DE linke Seite");
  eq(p("Cambia le gomme lato sinistro", "it")?.tyres, { kind: "change", axle: "left" }, "IT lato sinistro");
  eq(cmd("Change les pneus du côté gauche", "fr"), "pitOrder", "côté → ordre complet");

  section("idées — aileron, grille, écopes, ratio (phrases)");
  eq(p("Ajoute un cran d'aileron", "fr")?.adjust, [{ part: "wing", dir: 1, steps: 1 }], "FR +1 aileron");
  eq(p("Enlève 2 crans d'aileron", "fr")?.adjust, [{ part: "wing", dir: -1, steps: 2 }], "FR −2 aileron");
  eq(p("Aileron 7", "fr")?.adjust, [{ part: "wing", value: 7 }], "FR aileron à 7");
  eq(p("Ferme la grille", "fr")?.adjust, [{ part: "grille", dir: 1 }], "FR ferme la grille");
  eq(p("Ouvre les écopes avant", "fr")?.adjust, [{ part: "ductsFront", dir: -1 }], "FR ouvre écopes avant");
  eq(p("Ouvre les écopes à l'avant", "fr")?.tyres, undefined, "écopes à l'avant : pas des pneus avant");
  eq(p("Mets le ratio à 0.95", "fr")?.adjust, [{ part: "ratio", value: 0.95 }], "FR ratio 0.95");
  eq(p("Mets le ratio conseillé", "fr")?.adjust, [{ part: "ratio", advised: true }], "FR ratio conseillé");
  eq(p("Le plein et ajoute de l'aileron", "fr"), { adjust: [{ part: "wing", dir: 1 }], fuel: { kind: "full" } }, "FR plein + aileron");
  eq(p("Add more wing and close the grille", "en")?.adjust, [{ part: "wing", dir: 1 }, { part: "grille", dir: 1 }], "EN wing + grille");
  eq(p("Remove 2 clicks of front wing", "en")?.adjust, [{ part: "frontWing", dir: -1, steps: 2 }], "EN front wing −2");
  eq(p("Open the brake ducts", "en")?.adjust, [{ part: "ducts", dir: -1 }], "EN ducts");
  eq(p("Fuel ratio 1.02", "en")?.adjust, [{ part: "ratio", value: 1.02 }], "EN ratio 1.02");
  eq(p("Más alerón", "es")?.adjust, [{ part: "wing", dir: 1 }], "ES más alerón");
  eq(p("Mehr Heckflügel", "de")?.adjust, [{ part: "wing", dir: 1 }], "DE mehr Flügel");
  eq(p("Togli alettone", "it")?.adjust, [{ part: "wing", dir: -1 }], "IT togli alettone");
  eq(p("J'ai pas assez d'aileron", "fr")?.adjust, undefined, "constat sans verbe : rien");
  eq(cmd("Ajoute un cran d'aileron", "fr"), "pitOrder", "aileron → ordre complet");

  section("réponse à un ordre relu — oui / non");
  const yn: [string, string, string][] = [
    ["oui", "fr", "yes"], ["je confirme", "fr", "yes"], ["c'est bon", "fr", "yes"], ["vas-y", "fr", "yes"], ["valide", "fr", "yes"],
    ["annule", "fr", "no"], ["laisse tomber", "fr", "no"], ["non", "fr", "no"],
    ["go ahead", "en", "yes"], ["confirm", "en", "yes"], ["cancel", "en", "no"], ["forget it", "en", "no"],
    ["adelante", "es", "yes"], ["cancela", "es", "no"], ["bestätige", "de", "yes"], ["abbrechen", "de", "no"],
    ["confermo", "it", "yes"], ["annulla", "it", "no"],
    ["sim", "pt", "yes"], ["pode ir", "pt", "yes"], ["confirmado", "pt", "yes"], ["não", "pt", "no"], ["cancela", "pt", "no"], ["deixa pra lá", "pt", "no"],
  ];
  for (const [q, l, want] of yn) eq(route(q, l).intent, want, `${l.toUpperCase()} « ${q} »`);
  // « OK », « d'accord » : accusé de réception, compté comme oui quand un ordre attend (ask.ts).
  for (const [q, l] of [["ok", "fr"], ["d'accord", "fr"], ["copy that", "en"], ["va bene", "it"]]) {
    ok(["yes", "ackBox"].includes(route(q, l).intent ?? ""), `${l.toUpperCase()} « ${q} » : oui ou accusé`);
  }

  section("gommes — tournures");
  const gom: [string, string, string][] = [
    ["Mets des pneus souples", "fr", "soft"], ["Change les pneus en tendres", "fr", "soft"], ["Passe en softs", "fr", "soft"],
    ["Mets des pluies", "fr", "wet"], ["Quatre pneus pluie", "fr", "wet"], ["Mets les pneus de pluie", "fr", "wet"], ["Pneus mouillés", "fr", "wet"], ["Mets des inters", "fr", "wet"],
    ["Change pour des durs", "fr", "hard"], ["Mets des mediums", "fr", "medium"],
    ["Change to softs", "en", "soft"], ["Rain tyres please", "en", "wet"], ["Pon blandos", "es", "soft"], ["Neumáticos de lluvia", "es", "wet"],
    ["Weiche Reifen", "de", "soft"], ["Nassreifen drauf", "de", "wet"], ["Metti le morbide", "it", "soft"], ["Gomme da pioggia", "it", "wet"],
    ["Coloca pneus macios", "pt", "soft"], ["Bota os médios", "pt", "medium"], ["Pneus de chuva", "pt", "wet"], ["Troca pros duros", "pt", "hard"],
  ];
  for (const [q, l, want] of gom) eq(parsePitOrder(normalize(q, l), l)?.tyres?.compound, want, `${l.toUpperCase()} « ${q} »`);

  section("libellé dit : Mouillé → Pluie");
  eq(spokenPitLabel("Neuf Mouillé "), "Neuf Pluie", "FR Neuf Mouillé");
  eq(spokenPitLabel("Neuf Medium"), "Neuf Medium", "FR Neuf Medium inchangé");

  section("réglage dit avec les mots de l'app");
  const sp = (name: string, label: string) => spokenPitChange({ name, index: 1, label }, t as never);
  eq(sp("TIRES:", "Neuf Mouillé "), "live.pitSayNewWet", "FR Neuf Mouillé");
  eq(sp("FL TIRE:", "Usé Medium"), "live.pitSayUsedMedium", "pneu usé");
  eq(sp("TIRES:", "Neu Nass"), "live.pitSayNewWet", "DE Neu Nass");
  eq(sp("DAMAGE:", "Tout réparer"), "live.pitSayRepairAll", "réparer tout");
  eq(sp("DAMAGE:", "Do Not Repair"), "live.pitSayRepairNone", "ne pas réparer");
  eq(sp("FUEL:", "121l/26 tours"), "live.pitSayFuel(n=121,laps=26)", "carburant + tours");
  eq(sp("VIRTUAL ENERGY:", "40% 8.1 laps"), "live.pitSayEnergy(n=40,laps=8)", "énergie + tours");
  eq(sp("R WING:", "P3"), "P3", "autre réglage : libellé du jeu");

  section("relecture : les roues sont nommées");
  const ch = (name: string, label: string) => ({ name, index: 1, label });
  const cl = (...c: ReturnType<typeof ch>[]) => changesLabel(c, t as never);
  eq(cl(ch("TIRES:", "Neuf Medium")), "live.pitSayNewMedium", "4 pneus (ligne globale) : rien de plus");
  eq(cl(ch("FL TIRE:", "Neuf Mouillé"), ch("FR TIRE:", "Neuf Mouillé")), "live.pitSayNewWet, live.pitSayAtFront", "avant seulement");
  eq(
    cl(ch("TIRES:", "Pneus mixtes"), ch("FL TIRE:", "Neuf Medium"), ch("FR TIRE:", "Aucun changement"), ch("RL TIRE:", "Neuf Medium"), ch("RR TIRE:", "Aucun changement")),
    "live.pitSayNewMedium, live.pitSayAtLeft",
    "côté gauche : « mixtes » et « aucun changement » tus",
  );
  eq(cl(ch("RR TIRE:", "Neuf Medium")), "live.pitSayNewMedium, live.pitSayAtRR", "une seule roue");
  eq(cl(ch("F TIRES:", "Neuf Medium"), ch("FUEL:", "121l/26 tours")), "live.pitSayNewMedium, live.pitSayAtFront, live.pitSayFuel(n=121,laps=26)", "ligne d'essieu + essence");
  eq(
    cl(ch("FL TIRE:", "Neuf Mouillé"), ch("FR TIRE:", "Neuf Mouillé"), ch("RL TIRE:", "Neuf Medium"), ch("RR TIRE:", "Neuf Medium")),
    "live.pitSayNewWet, live.pitSayAtFront, live.pitSayNewMedium, live.pitSayAtRear",
    "deux gommes : chacune avec ses roues",
  );
  eq(cl(ch("TIRES:", "Aucun changement")), "live.pitSayTyresKeep", "pas de pneus : dit avec les mots de l'app (R-18)");
  for (const d of [frDict, enDict, esDict, deDict, itDict, ptDict] as unknown as { live: Record<string, string> }[])
    ok(["Front", "Rear", "Left", "Right", "FL", "FR", "RL", "RR"].every((k) => !!d.live[`pitSayAt${k}`]), "morceaux des roues traduits");

  section("pneus devant / derrière");
  const ax: [string, string | undefined][] = [
    ["change les deux pneus devant", "front"], ["change les deux pneus de devant.", "front"], ["change les roues de devant", "front"],
    ["change les pneus de derrière", "rear"], ["change les deux pneus arrière", "rear"], ["mets des pluies devant", "front"],
    ["écart devant", undefined], ["qui est devant", undefined], ["il est devant moi ?", undefined], ["combien de temps derrière", undefined],
  ];
  for (const [q, want] of ax) eq(parsePitOrder(normalize(q, "fr"), "fr")?.tyres?.axle, want, `FR « ${q} »`);

  section("réponse relue — dictée libre ou liste fermée");
  eq(pickAnswer("oui", "oui", "fr"), "oui", "les deux d'accord");
  eq(pickAnswer("où", "oui", "fr"), "oui", "« oui » mal transcrit : la liste fermée l'emporte");
  eq(pickAnswer("", "oui", "fr"), "oui", "dictée vide : la liste fermée");
  eq(pickAnswer("non", "oui", "fr"), "non", "dictée comprise : elle l'emporte");
  eq(pickAnswer("ingénieur mets trente litres", "oui", "fr"), "ingénieur mets trente litres", "phrase longue : jamais forcée en oui");
  eq(pickAnswer("combien d'essence", "oui", "fr"), "combien d'essence", "autre demande comprise : gardée");
  eq(pickAnswer("ouïe", undefined, "fr"), "ouïe", "sans lecture restreinte : la dictée");
  for (const l of ["fr", "en", "es", "de", "it", "pt"]) {
    const g = answerGrammar(l);
    ok(g.length > 5, `${l} : réponses attendues`);
    for (const w of g) ok(["yes", "no", "ackBox"].includes(route(w, l).intent ?? ""), `${l} : « ${w} » est bien un oui / non`);
  }

  section("réponse courte mal comprise (« où » pour « oui »)");
  const noise: [string, "yes" | "no"][] = [
    ["où", "yes"], ["ou", "yes"], ["bah oui", "yes"], ["ouais", "yes"], ["ok", "yes"], ["c'est bon", "yes"],
    ["ben non", "no"], ["nan", "no"], ["surtout pas", "no"], ["laisse tomber", "no"],
  ];
  for (const [q, want] of noise) eq(pitOrderAnswer(normalize(q, "fr")), want, `FR « ${q} »`);
  eq(pitOrderAnswer(normalize("où est la voiture devant", "fr")), null, "question longue : jamais une réponse");
  eq(pitOrderAnswer(normalize("combien d'essence pour finir", "fr")), null, "demande longue : jamais une réponse");
  eq(pitOrderAnswer(""), null, "rien entendu : aucune réponse");

  section("réparations — tournures de la dictée");
  const rep: [string, string, string][] = [
    ["Ingénieur répare tout", "fr", "pitRepairAll"], ["Ingénieur, réparer tout", "fr", "pitRepairAll"], ["Répare tous les dégâts", "fr", "pitRepairAll"],
    ["Répare-moi tout", "fr", "pitRepairAll"], ["Répare la voiture", "fr", "pitRepairAll"], ["Tout réparer", "fr", "pitRepairAll"],
    ["Il faut réparer", "fr", "pitRepairAll"], ["Tu peux réparer ?", "fr", "pitRepairAll"], ["Répare la suspension", "fr", "pitRepairAll"],
    ["Fais réparer la voiture", "fr", "pitRepairAll"], ["Remets la voiture en état", "fr", "pitRepairAll"], ["Réparation complète", "fr", "pitRepairAll"],
    ["Répare juste la carrosserie", "fr", "pitRepairBody"], ["Ne répare rien", "fr", "pitRepairNone"], ["Aucune réparation", "fr", "pitRepairNone"],
    ["Pas de réparation", "fr", "pitRepairNone"], ["Sans réparer", "fr", "pitRepairNone"], ["Laisse tomber les réparations", "fr", "pitRepairNone"],
    ["Fix it all", "en", "pitRepairAll"], ["Repair the car", "en", "pitRepairAll"], ["Don't fix anything", "en", "pitRepairNone"],
    ["Arréglalo todo", "es", "pitRepairAll"], ["No repares nada", "es", "pitRepairNone"],
    ["Repariere alles", "de", "pitRepairAll"], ["Nichts reparieren", "de", "pitRepairNone"],
    ["Riparami tutto", "it", "pitRepairAll"], ["Non riparare niente", "it", "pitRepairNone"],
    ["Conserta tudo", "pt", "pitRepairAll"], ["Não conserta nada", "pt", "pitRepairNone"], ["Só a carroceria", "pt", "pitRepairBody"],
  ];
  for (const [s, l, want] of rep) eq(cmd(s, l), want, `${l.toUpperCase()} « ${s} »`);
  eq(p("On répare pas", "fr")?.repair, "none", "« on répare pas » : aucune réparation");

  section("phrase de confirmation : des pneus pluie neufs (cinq langues)");
  eq(frDict.live.pitSayNewWet, "des pneus pluie neufs", "FR gomme pluie");
  eq(frDict.live.pitSayNewSoft, "des pneus tendres neufs", "FR gomme tendre");
  eq(frDict.live.pitSayUsedMedium, "des pneus mediums usés", "FR gomme usée");
  eq(frDict.live.pitSayRepairAll, "la réparation complète", "FR réparation complète");
  eq(frDict.live.pitSayRepairNone, "pas de réparation", "FR pas de réparation");
  const confirm = `Je mets ${frDict.live.pitSayNewWet}. Dis oui pour confirmer`;
  eq(confirm, "Je mets des pneus pluie neufs. Dis oui pour confirmer", "phrase dite au pilote");
  const wets: [string, string][] = [
    ["fr", frDict.live.pitSayNewWet],
    ["en", enDict.live.pitSayNewWet],
    ["es", esDict.live.pitSayNewWet],
    ["de", deDict.live.pitSayNewWet],
    ["it", itDict.live.pitSayNewWet],
    ["pt", (ptDict as unknown as { live?: { pitSayNewWet?: string } }).live?.pitSayNewWet ?? ""],
  ];
  for (const [l, w] of wets) ok(/pneu|tyre|tire|reifen|neum|gomme/i.test(w), `${l.toUpperCase()} : la gomme est nommée (« ${w} »)`);

  section("idées — prochain arrêt de la stratégie (routage)");
  eq(cmd("Prépare le prochain arrêt", "fr"), "pitNextStop", "FR");
  eq(cmd("Set next stop", "en"), "pitNextStop", "EN");
  eq(cmd("Prepara la próxima parada", "es"), "pitNextStop", "ES");
  eq(cmd("Nächsten Stopp vorbereiten", "de"), "pitNextStop", "DE");
  eq(cmd("Prepara la prossima sosta", "it"), "pitNextStop", "IT");
  eq(cmd("Prepara a próxima parada", "pt"), "pitNextStop", "PT");
  const yes: [string, string][] = [
    ["Prépare-moi le prochain arrêt", "fr"], ["Règle le prochain arrêt", "fr"], ["Le prochain arrêt, tu me le prépares", "fr"],
    ["Mets l'arrêt suivant", "fr"], ["Applique la stratégie", "fr"], ["Charge le plan d'arrêt", "fr"], ["Box comme prévu", "fr"],
    ["Programme le prochain ravito", "fr"], ["Arrêt selon la stratégie", "fr"], ["Prépare l'arrêt prévu", "fr"],
    ["Set up the next pit stop", "en"], ["Prep the next stop", "en"], ["Load the planned stop", "en"], ["Apply the strategy", "en"],
    ["Follow the plan", "en"], ["Box as planned", "en"], ["Next stop as per the strategy", "en"], ["Queue up the next stop", "en"],
    ["Get the next stop ready", "en"], ["Configure my next pit", "en"],
    ["Ponme la siguiente parada", "es"], ["Aplica la estrategia", "es"], ["Parada según la estrategia", "es"], ["Prepara el próximo pit", "es"],
    ["Bereite den nächsten Stopp vor", "de"], ["Stell den nächsten Boxenstopp ein", "de"], ["Strategie anwenden", "de"], ["Box wie geplant", "de"],
    ["Imposta la prossima sosta", "it"], ["Applica la strategia", "it"], ["Sosta come prevista", "it"], ["Preparami il prossimo pit stop", "it"],
    ["Configura a próxima parada", "pt"], ["Aplica a estratégia", "pt"], ["Parada conforme a estratégia", "pt"], ["Box como combinado", "pt"],
  ];
  for (const [s, l] of yes) eq(cmd(s, l), "pitNextStop", `${l.toUpperCase()} « ${s} »`);
  const no: [string, string][] = [
    ["Mets des mediums au prochain arrêt", "fr"], ["Le plein au prochain arrêt", "fr"], ["Quand est mon prochain arrêt", "fr"],
    ["Combien de tours avant le prochain arrêt", "fr"], ["Fit softs at the next stop", "en"], ["When is my next stop", "en"],
    ["I'll make it to the next stop", "en"], ["Wann ist mein nächster Stopp", "de"],
    ["Coloca macios na próxima parada", "pt"], ["Quando é a minha próxima parada", "pt"],
  ];
  for (const [s, l] of no) ok(cmd(s, l) !== "pitNextStop", `pas « prochain arrêt » : ${s}`);

  section("idées — pneus par roue (menu réel)");
  const opts = ["Aucun changement", "Neuf Medium ", "Neuf Mouillé ", "INVALID"];
  const menu: PitMenuItem[] = [
    { name: "TIRES:", current: 1, options: [...opts, "Pneus mixtes"], pmc: 8 },
    { name: "FL TIRE:", current: 1, options: opts, pmc: 13 },
    { name: "FR TIRE:", current: 1, options: opts, pmc: 14 },
    { name: "RL TIRE:", current: 1, options: opts, pmc: 15 },
    { name: "RR TIRE:", current: 1, options: opts, pmc: 16 },
    { name: "R WING:", current: 3, options: ["P1", "P2", "P3", "P4", "P5"], pmc: 20 },
    { name: "GRILLE:", current: 0, options: ["0%", "25%", "50%", "75%"], pmc: 22 },
    { name: "F BRAKE DUCT:", current: 1, options: ["0", "1", "2"], pmc: 33 },
    { name: "R BRAKE DUCT:", current: 2, options: ["0", "1", "2"], pmc: 34 },
    { name: "FUEL RATIO:", current: 2, options: ["0.90", "0.95", "1.00", "1.05"] },
  ];
  const lab = (n: string, i: number) => ({ name: n, index: i, label: menu.find((m) => m.name === n)!.options[i] });
  eq(planWheels(menu, ["fl", "rl"], null), {
    changes: [lab("TIRES:", 4), lab("FL TIRE:", 1), lab("FR TIRE:", 0), lab("RL TIRE:", 1), lab("RR TIRE:", 0)],
  }, "côté gauche : global mixte, gauche neuf, droite inchangée");
  eq(planTyreSet(menu, "all"), { changes: [lab("TIRES:", 1)] }, "4 pneus : ligne globale");
  eq(planTyreSet(menu, "front"), {
    changes: [lab("TIRES:", 4), lab("FL TIRE:", 1), lab("FR TIRE:", 1), lab("RL TIRE:", 0), lab("RR TIRE:", 0)],
  }, "avant seulement (plan) : arrière inchangé");
  eq(planWheels([{ name: "TIRES:", current: 0, options: opts }], ["fl"], null), { error: "noItem" }, "pas de lignes par roue : impossible");
  eq(expandGlobalTyres([lab("TIRES:", 1)], menu), [lab("FL TIRE:", 1), lab("FR TIRE:", 1), lab("RL TIRE:", 1), lab("RR TIRE:", 1), lab("TIRES:", 1)],
    "4 pneus : chaque roue réglée, ligne globale en dernier");
  eq(expandGlobalTyres([lab("TIRES:", 4)], menu), [lab("TIRES:", 4)], "pneus mixtes : rien d'ajouté");
  eq(expandGlobalTyres([lab("TIRES:", 1)], [menu[0]]), [lab("TIRES:", 1)], "sans lignes par roue : inchangé");
  eq(expandGlobalTyres([lab("TIRES:", 4), lab("FL TIRE:", 1)], menu), [lab("TIRES:", 4), lab("FL TIRE:", 1)], "ordre par roue déjà complet : inchangé");
  {
    const r = planPitRequest({ tyres: { kind: "change", axle: "right" } }, menu, { compound: "Medium" }, t);
    eq(r.changes.map((c) => `${c.name}${c.index}`), ["TIRES:4", "FL TIRE:0", "FR TIRE:1", "RL TIRE:0", "RR TIRE:1"], "ordre côté droit");
    eq(stopWork(menu.map((m) => ({ ...m, current: r.changes.find((c) => c.name === m.name)?.index ?? m.current })), {}).tyres, 2, "arrêt : 2 roues");
  }

  section("idées — réglages à crans (menu)");
  const it = (n: string) => menu.find((m) => m.name === n)!;
  eq(adjustItems(menu, "wing").map((m) => m.name), ["R WING:"], "aileron = arrière");
  eq(adjustItems(menu, "ducts").map((m) => m.name), ["F BRAKE DUCT:", "R BRAKE DUCT:"], "écopes = les deux");
  eq(planAdjust(it("R WING:"), { part: "wing", dir: 1 }), { change: lab("R WING:", 4) }, "aileron +1");
  eq(planAdjust(it("R WING:"), { part: "wing", dir: 1, steps: 3 }), { change: lab("R WING:", 4) }, "aileron +3 : plafonné");
  eq(planAdjust(it("R WING:"), { part: "wing", dir: -1, steps: 2 }), { change: lab("R WING:", 1) }, "aileron −2");
  eq(planAdjust(it("R WING:"), { part: "wing", value: 2 }), { change: lab("R WING:", 1) }, "aileron 2");
  eq(planAdjust(it("GRILLE:"), { part: "grille", dir: -1 }), { error: "limit" }, "grille déjà ouverte");
  eq(planAdjust(it("GRILLE:"), { part: "grille", value: 50 }), { change: lab("GRILLE:", 2) }, "grille 50 %");
  eq(planAdjust(it("FUEL RATIO:"), { part: "ratio", value: 0.96 }), { change: lab("FUEL RATIO:", 1) }, "ratio 0.96 → 0.95");
  eq(planAdjust(it("FUEL RATIO:"), { part: "ratio", advised: true }, { ratioAdvised: 1.02 }), { change: lab("FUEL RATIO:", 3) }, "ratio conseillé 1.02 → 1.05");
  eq(planAdjust(it("FUEL RATIO:"), { part: "ratio", advised: true }), { error: "noData" }, "ratio non mesuré");
  {
    const r = planPitRequest({ adjust: [{ part: "ducts", dir: -1 }] }, menu, {}, t);
    eq(r.changes, [{ ...lab("F BRAKE DUCT:", 0), label: "live.adjPart.ductsFront 0" }, { ...lab("R BRAKE DUCT:", 1), label: "live.adjPart.ductsRear 1" }], "ouvre les écopes : avant et arrière");
    const none = planPitRequest({ adjust: [{ part: "frontWing", dir: 1 }] }, menu, {}, t);
    eq(none.notes, [{ key: "live.pitAdjNoItem", vars: { what: "live.adjPart.frontWing" } }], "pas d'aileron avant au menu");
  }

  section("idées — arrêt prévu par la stratégie");
  {
    const plan = planStints({
      raceS: 3 * 3600, startHour: 12, lapS: 200, stintLaps: 15, pitLossS: 60, drivers: ["A"], mode: "rotate", perDriver: 1,
      tyreEvery: 1, maxDriveS: null, sun: null, tyreSets: { 1: "left", 2: "right" }, fuelPerLap: 3, fuelCap: 60,
    })!;
    eq(plan.stints.slice(0, 4).map((s) => s.tyres), ["none", "left", "right", "all"], "côtés choisis, sinon tous les N relais");
    const sp = planStop(menu, { fuelL: 40, energy: null, tyres: "left" }, 10);
    eq(sp.changes.map((c) => `${c.name}${c.index}`), ["TIRES:4", "FL TIRE:1", "FR TIRE:0", "RL TIRE:1", "RR TIRE:0"], "arrêt gauche : roues réglées");
    eq(sp.missing, ["fuel"], "pas de ligne carburant : signalé");
  }

  section("idées — abandon d'une voiture devant");
  {
    const car = (driver: string, position: number, finish_status = 0, cls = "Hypercar", is_player = false): RetireCar =>
      ({ driver, position, class_position: position, vehicle_class: cls, finish_status, is_player });
    const w = new RetirementWatch();
    const grid = [car("A", 1), car("B", 2), car("Me", 3, 0, "Hypercar", true), car("D", 4)];
    eq(w.update(0, grid, null), [], "première image : rien");
    const outB = [car("A", 1), car("B", 4, 2), car("Me", 2, 0, "Hypercar", true), car("D", 3)];
    eq(w.update(1, outB, null), [], "abandon vu : attente de confirmation");
    eq(w.update(3.5, outB, null), [{ driver: "B", dq: false, direct: true }], "B juste devant : annoncé");
    eq(w.update(5, outB, null), [], "une seule fois");
    const outD = [car("A", 1), car("B", 4, 2), car("Me", 2, 0, "Hypercar", true), car("D", 3, 2)];
    w.update(6, outD, null);
    eq(w.update(9, outD, null), [], "derrière : rien");
    const w2 = new RetirementWatch();
    w2.update(0, grid, null);
    const flick = [car("A", 1, 2), car("B", 2), car("Me", 3, 0, "Hypercar", true), car("D", 4)];
    w2.update(1, flick, null);
    eq(w2.update(1.5, grid, null), [], "clignotement (rechargement) : rien");
    const w3 = new RetirementWatch();
    const multi = [car("X", 1, 0, "LMP2"), car("A", 2), car("Me", 3, 0, "Hypercar", true)].map((c, i) => ({ ...c, class_position: c.vehicle_class === "LMP2" ? 1 : i }));
    w3.update(0, multi, "Hypercar");
    const xOut = multi.map((c) => (c.driver === "X" ? { ...c, finish_status: 3 } : c));
    w3.update(1, xOut, "Hypercar");
    eq(w3.update(4, xOut, "Hypercar"), [], "autre classe : rien");
  }
}

/** Menu relevé sur LMU en marche (jeu en français, GT3 à énergie virtuelle, 2026-12-08). */
function realGameMenu(): void {
  const ve: PitMenuItem = {
    name: "VIRTUAL ENERGY:",
    current: 30,
    options: Array.from({ length: 101 }, (_, i) => `${i}% ${Math.floor(i / 6.2)} ${i % 2 ? "tour" : "laps"}`),
  };
  const tyreOpts = ["Aucun changement", "Neuf Medium ", "Neuf Mouillé ", "INVALID"];
  const fr: PitMenuItem[] = [
    { name: "DAMAGE:", current: 0, options: ["N/A"] },
    { name: "DRIVER:", current: 0, options: ["C Tof"] },
    ve,
    { name: "TIRES:", current: 0, options: [...tyreOpts, "Pneus mixtes"] },
    { name: "FL TIRE:", current: 0, options: tyreOpts },
    { name: "FR TIRE:", current: 0, options: tyreOpts },
    { name: "RL TIRE:", current: 0, options: tyreOpts },
    { name: "RR TIRE:", current: 0, options: tyreOpts },
    { name: "FL PRESS:", current: 0, options: ["136", "137 (+1)"] },
    { name: "REPLACE BRAKES:", current: 0, options: ["Non", "Oui"] },
  ];

  section("menu réel du jeu — libellés traduits (FR)");
  ok(NO_CHANGE.test("Aucun changement"), "« Aucun changement » reconnu");
  eq(compoundOf("Neuf Mouillé "), "wet", "« Neuf Mouillé » = pluie");
  eq(compoundOf("Neuf Medium "), "medium", "« Neuf Medium »");
  eq(compoundOf("Neuf Dur"), "hard", "« Neuf Dur »");
  eq(compoundOf("Pneus mixtes"), null, "mixte : pas une gomme");
  eq(compoundOf("Pneus durables"), null, "« dur » en mot entier seulement");
  eq(fold("Ferm\u00e9"), "ferme", "repli sans accents");
  eq(planPitCommand("pitTyresAll", fr, { compound: "Medium" }), { changes: [{ name: "TIRES:", index: 1, label: "Neuf Medium " }] }, "4 pneus : Neuf Medium (plus « Aucun changement »)");
  eq(planPitCommand("pitTyresNone", fr), { changes: [{ name: "TIRES:", index: 0, label: "Aucun changement" }] }, "pas de pneus");
  eq(planPitCommand("pitWet", fr), { changes: [{ name: "TIRES:", index: 2, label: "Neuf Mouillé " }] }, "pneus pluie : Neuf Mouillé");
  eq(planPitCommand("pitDry", fr, { compound: "Wet" }), { changes: [{ name: "TIRES:", index: 1, label: "Neuf Medium " }] }, "slicks depuis la pluie");
  eq(planPitCommand("pitTyresFront", fr, { compound: "Medium" }), {
    changes: [{ name: "FL TIRE:", index: 1, label: "Neuf Medium " }, { name: "FR TIRE:", index: 1, label: "Neuf Medium " }],
  }, "avant seulement : roues FL/FR");
  eq(planPitCommand("pitRepairAll", fr), { error: "noOption" }, "pas de dégâts (N/A) : rien à régler");
  ok(!describeMenu(fr, t).includes("N/A"), "plan lu sans « N/A »");
  {
    const r = planPitRequest({ fuel: { kind: "none" } }, fr, { energyNow: 0.425 }, t);
    eq(r.changes, [{ name: "VIRTUAL ENERGY:", index: 42, label: ve.options[42] }], "pas d'énergie : niveau ≤ énergie à bord");
    eq(planPitRequest({ fuel: { kind: "none" } }, fr, {}, t).notes, [{ key: "live.pitCmdNoData" }], "énergie à bord inconnue : rien réglé");
  }

  section("menu réel du jeu — autres langues (dictionnaires du jeu)");
  const it: PitMenuItem[] = [
    { name: "TIRES:", current: 0, options: ["Nessuna modifica", "Nuove Media ", "Nuove Bagnato ", "INVALID", "Gomme miste"] },
    { name: "DAMAGE:", current: 0, options: ["Non riparare", "Ripara carrozzeria", "Ripara tutto"] },
    { name: "STOP/GO", current: 0, options: ["No", "Sì"] },
  ];
  eq(planPitCommand("pitTyresAll", it, { compound: "Medium" }), { changes: [{ name: "TIRES:", index: 1, label: "Nuove Media " }] }, "IT Nuove Media");
  eq(planPitCommand("pitWet", it), { changes: [{ name: "TIRES:", index: 2, label: "Nuove Bagnato " }] }, "IT Nuove Bagnato");
  eq(planPitCommand("pitTyresNone", it), { changes: [{ name: "TIRES:", index: 0, label: "Nessuna modifica" }] }, "IT Nessuna modifica");
  eq(planPitCommand("pitRepairAll", it), { changes: [{ name: "DAMAGE:", index: 2, label: "Ripara tutto" }] }, "IT Ripara tutto");
  eq(planPitCommand("pitRepairBody", it), { changes: [{ name: "DAMAGE:", index: 1, label: "Ripara carrozzeria" }] }, "IT carrozzeria");
  eq(planPitCommand("pitRepairNone", it), { changes: [{ name: "DAMAGE:", index: 0, label: "Non riparare" }] }, "IT Non riparare");
  eq(planPitCommand("pitServePenalty", it), { changes: [{ name: "STOP/GO", index: 1, label: "Sì" }] }, "IT Sì");
  const de: PitMenuItem[] = [
    { name: "TIRES:", current: 0, options: ["Keine Veränderung", "Gebraucht Medium", "Neu Medium", "Neu Nass"] },
    { name: "DAMAGE:", current: 0, options: ["Nicht reparieren", "Chassis reparieren", "Alles reparieren"] },
  ];
  eq(planPitCommand("pitTyresAll", de, { compound: "Medium" }), { changes: [{ name: "TIRES:", index: 2, label: "Neu Medium" }] }, "DE neuf plutôt qu'usé");
  eq(planPitCommand("pitWet", de), { changes: [{ name: "TIRES:", index: 3, label: "Neu Nass" }] }, "DE Neu Nass");
  eq(planPitCommand("pitRepairNone", de), { changes: [{ name: "DAMAGE:", index: 0, label: "Nicht reparieren" }] }, "DE Nicht reparieren");
  eq(planPitCommand("pitRepairAll", de), { changes: [{ name: "DAMAGE:", index: 2, label: "Alles reparieren" }] }, "DE Alles reparieren");

  section("menu réel du jeu — contrôle de l'arrêt (pneus prévus)");
  eq(expectedChanges([{ name: "TIRES:", text: "Aucun changement" }]), [false, false, false, false], "FR aucun changement : pas d'alerte");
  eq(expectedChanges([{ name: "TIRES:", text: "Neuf Medium" }]), [true, true, true, true], "FR Neuf Medium");
  eq(expectedChanges([
    { name: "TIRES:", text: "Pneus mixtes" },
    { name: "FL TIRE:", text: "Neuf Medium" },
    { name: "FR TIRE:", text: "Aucun changement" },
    { name: "FL PRESS:", text: "137 (+1)" },
  ]), [true, false, null, null], "mixte : les lignes par roue décident, pressions ignorées");
  eq(expectedChanges([{ name: "TIRES:", text: "Keine Veränderung" }]), [false, false, false, false], "DE Keine Veränderung");

  section("menu réel du jeu — durée d'arrêt (règles du jeu)");
  // `pitStopTimes` relevé : 4 pneus 12 s, 2 pneus 4,5 s, carburant 4 L/s (+1 s), énergie 2,5 %/s.
  const rules: RestPitRules = {
    four_tyres_s: 12, two_tyres_s: 4.5, tyres_concurrent: false,
    fuel_rate: 4, fuel_insert_s: 1, fuel_concurrent: true,
    energy_rate: 0.025, energy_insert_s: 0, energy_concurrent: true,
  };
  const sctx = { energyNow: 0.3, stopRules: rules };
  eq(stopWork(fr, sctx), { litres: null, energy: 0, tyres: 0, repair: false }, "menu actuel : rien à faire");
  {
    const r = planPitRequest({ fuel: { kind: "pct", value: 60 }, tyres: { kind: "change", axle: "all", compound: "medium" } }, fr, sctx, t);
    eq(stopTimeNote(fr, r.changes, sctx), { key: "live.pitReqStopMore", vars: { s: 24, d: 24 } }, "60 % (12 s, en même temps) + 4 pneus (12 s) = 24 s");
    ok(!r.notes.some((n) => n.key.startsWith("live.pitReqStop")), "durée plus dite à la relecture");
  }
  {
    const r = planPitRequest({ tyres: { kind: "change", axle: "front" } }, fr, { ...sctx, compound: "Medium" }, t);
    eq(stopTimeNote(fr, r.changes, { ...sctx, compound: "Medium" }), { key: "live.pitReqStopMore", vars: { s: 5, d: 5 } }, "avant seulement : 2 pneus 4,5 s");
  }
  {
    const busy = fr.map((m) => (m.name === "TIRES:" ? { ...m, current: 1 } : m));
    const r = planPitRequest({ tyres: { kind: "keep", axle: "all" } }, busy, sctx, t);
    eq(r.notes, [], "garder les pneus : arrêt à 0 s, pas de durée dite");
  }
  {
    const dmg: PitMenuItem[] = [...fr.filter((m) => m.name !== "DAMAGE:"), { name: "DAMAGE:", current: 0, options: ["Ne pas réparer", "Réparer la carrosserie", "Tout réparer"] }];
    const r = planPitRequest({ repair: "all", tyres: { kind: "change", axle: "all" } }, dmg, { ...sctx, compound: "Medium" }, t);
    eq(r.changes.map((c) => c.label), ["Neuf Medium ", "Tout réparer"], "FR Tout réparer + pneus");
    ok(!r.notes.some((n) => n.key.startsWith("live.pitReqStop")), "réparation prévue : pas de durée inventée");
  }
  eq(planPitRequest({ tyres: { kind: "change", axle: "all" } }, fr, { compound: "Medium" }, t).notes, [], "sans règles : pas de durée");

  section("menu réel du jeu — carburant LMP2 (niveau total visé, relevé 2026-12-08)");
  const lmp2: PitMenuItem[] = [
    { name: "DAMAGE:", current: 0, options: ["N/A"] },
    { name: "FUEL:", current: 70, options: Array.from({ length: 71 }, (_, i) => `${i + 5}l/${Math.floor((i + 5) / 6.1)} ${i % 2 ? "tour" : "laps"}`) },
    { name: "TIRES:", current: 0, options: ["Aucun changement", "Neuf Medium ", "Neuf Mouillé ", "INVALID", "Pneus mixtes"] },
  ];
  const fuelOpt = (l: number) => ({ name: "FUEL:", index: l - 5, label: lmp2[1].options[l - 5] });
  const lctx = { fuelNow: 30.4, fuelPerLap: 6.2, lapsLeft: 20, reserveLaps: 1, capacityL: 75 };
  eq(planPitRequest({ fuel: { kind: "full" } }, lmp2, lctx, t).changes, [fuelOpt(75)], "plein : 75 L");
  eq(planPitRequest({ fuel: { kind: "litres", value: 20 } }, lmp2, lctx, t).changes, [fuelOpt(51)], "ajoute 20 L : niveau 30,4 + 20 → 51 L");
  eq(planPitRequest({ fuel: { kind: "none" } }, lmp2, lctx, t).changes, [fuelOpt(30)], "pas d'essence : 30 L (≤ bord, jamais de vidange)");
  eq(planPitRequest({ fuel: { kind: "end" } }, lmp2, { ...lctx, fuelNeedL: 40 }, t).changes, [fuelOpt(71)], "de quoi finir : bord + 40 L → 71 L");
  eq(planPitRequest({ fuel: { kind: "none" } }, lmp2, { ...lctx, fuelNow: 3 }, t).notes[0], { key: "live.pitReqFuelFloor", vars: { n: 5 } }, "bord sous le minimum du menu : signalé");
  eq(stopWork(lmp2, { fuelNow: 30.4 }).litres, 75 - 30.4, "menu actuel (75 L) : 44,6 L à mettre");

  section("ordre écrit à moitié — relecture du menu après l'échec");
  eq(["FUEL:", "VIRTUAL ENERGY:", "FL TIRE:", "TIRES:", "FL PRESS:", "DAMAGE:", "DRIVER:"].map(pitPartOf),
    ["fuel", "fuel", "tyres", "tyres", "pressures", "repair", "other"], "familles des lignes du menu");
  {
    const order = [
      { name: "FUEL:", index: 40, label: "45l/7 tours" },
      { name: "FL TIRE:", index: 1, label: "Neuf Medium" },
      { name: "TIRES:", index: 1, label: "Neuf Medium" },
      { name: "FL PRESS:", index: 5, label: "140" },
      { name: "FR PRESS:", index: 5, label: "140" },
    ];
    const after: PitMenuItem[] = [
      { name: "FUEL:", current: 40, options: [] },
      { name: "FL TIRE:", current: 1, options: [] },
      { name: "TIRES:", current: 1, options: [] },
      { name: "FL PRESS:", current: 5, options: [] },
      { name: "FR PRESS:", current: 3, options: [] },
    ];
    const r = pitPartialReport(order, after);
    eq(r.done, ["fuel", "tyres"], "essence et pneus passés");
    eq(r.missing, ["pressures"], "pressions pas passées (une roue sur deux suffit)");
    eq(r.lines.filter((l) => !l.ok).map((l) => l.name), ["FR PRESS:"], "détail : la ligne manquée");
    eq(partialText(r, t), "live.pitCmdPartial(done=live.pitPart.fuel live.pitPartAnd live.pitPart.tyres,missing=live.pitPart.pressures)", "phrase : fait / pas passé");
    eq(pitPartialReport(order, after.filter((m) => m.name !== "TIRES:")).missing, ["tyres", "pressures"], "ligne absente du menu relu : pas passée");
    eq(partialText(pitPartialReport(order, after.map((m) => ({ ...m, current: 0 }))), t), null, "rien de passé : « pas confirmé »");
    eq(partialText(pitPartialReport(order, after.map((m) => (m.name === "FR PRESS:" ? { ...m, current: 5 } : m))), t), null, "tout relu : pas de phrase partielle");
    const tyres = ["Aucun changement", "Neuf Medium", "Neuf Dur", "Neuf Mouillé"];
    const wet = [{ name: "TIRES:", index: 2, label: "Neuf Mouillé" }];
    eq(pitPartialReport(wet, [{ name: "TIRES:", current: 2, options: tyres }]).missing, ["tyres"], "liste refaite, même numéro mais autre gomme : pas passé");
    eq(pitPartialReport(wet, [{ name: "TIRES:", current: 3, options: tyres }]).done, ["tyres"], "bonne gomme à un autre numéro : passé");
    eq(pitPartialReport([{ name: "FUEL:", index: 1, label: "45l/7 tours" }], [{ name: "FUEL:", current: 1, options: ["44l/7 tours", "45l/6 tours"] }]).done, ["fuel"], "autonomie recalculée : même option");
  }
  for (const [lang, d] of [["fr", frDict], ["en", enDict], ["es", esDict], ["de", deDict], ["it", itDict], ["pt", ptDict]] as const) {
    const live = (d as unknown as { live: Record<string, unknown> }).live;
    const vs = String(live.pitCmdPartial ?? "").split("|").map((s) => s.trim()).filter(Boolean);
    ok(vs.length >= 2 && vs.every((v) => v.includes("{{done}}") && v.includes("{{missing}}")), `${lang} : ordre à moitié, 2-3 variantes complètes`);
    ok(typeof live.pitPartAnd === "string" && Object.keys((live.pitPart ?? {}) as object).length === 5, `${lang} : familles du stand traduites`);
  }

  section("ordres du stand — réparation refusée, jamais prise pour un ordre");
  for (const [lang, q, want] of [
    ["en", "don't repair the car", "none"], ["en", "don't fix the damage", "none"], ["en", "do not repair the suspension", undefined],
    ["de", "repariere das Auto nicht", "none"], ["it", "non riparare la macchina", "none"], ["pt", "não conserte o carro", "none"],
    ["es", "no repares el coche", "none"], ["fr", "ne répare pas la voiture", "none"],
    ["en", "don't forget to repair the car", "all"], ["en", "no, repair the car", "all"], ["de", "repariere das Auto", "all"], ["it", "ripara la macchina", "all"],
  ] as const) eq(parsePitOrder(normalize(q, lang), lang)?.repair, want, `${lang} « ${q} »`);
}
