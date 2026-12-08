/**
 * Suite « Ordres du stand en une phrase » : plusieurs réglages par phrase, corrections,
 * quantités naturelles, gomme nommée, « tout sauf », questions et conditions écartées,
 * plan chiffré du menu (couverture, arrêt de plus, stock de pneus), secours IA (JSON).
 */

import { section, eq, ok } from "../assert";
import type { PitMenuItem } from "@/lib/api";
import { normalize, parsePitCommand } from "@/lib/engineer/router";
import { dropCorrections, mentionsPit, parsePitOrder, parsePitOrderJson } from "@/lib/engineer/pitRequest";
import { describeMenu, planPitCommand, planPitRequest, notesText, stopWork } from "@/lib/engineer/pitVoice";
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
  eq(p("Add 20 no 30 litres", "en")?.fuel, { kind: "litres", value: 30 }, "EN correction");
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
    eq(r.notes, [{ key: "live.pitReqNoCompound", vars: { what: "live.compoundName.hard" } }], "gomme absente signalée");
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
    eq(r.notes, [{ key: "live.pitReqStopMore", vars: { s: 24, d: 24 } }], "60 % (12 s, en même temps) + 4 pneus (12 s) = 24 s");
  }
  {
    const r = planPitRequest({ tyres: { kind: "change", axle: "front" } }, fr, { ...sctx, compound: "Medium" }, t);
    eq(r.notes, [{ key: "live.pitReqStopMore", vars: { s: 5, d: 5 } }], "avant seulement : 2 pneus 4,5 s");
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
}
