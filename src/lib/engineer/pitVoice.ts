/**
 * Menu des stands piloté à la voix (« plein jusqu'à la fin », « quatre pneus »,
 * « répare tout »…).
 *
 * Planification **pure** (`planPitCommand`) : à partir du menu lu dans le jeu,
 * on choisit l'élément et l'option à régler, sans rien écrire. L'exécution
 * (`applyPitChanges`) n'écrit que si l'utilisateur a autorisé les écritures dans le
 * jeu (Configuration), une option à la fois, chacune relue par le jeu.
 *
 * Les libellés du menu viennent du jeu et changent d'une voiture à l'autre
 * (« TIRES: », « F TIRES: », « FL TIRE: », « VIRTUAL ENERGY: »…) : on les
 * reconnaît par motifs, sans dépendre d'une liste figée. Une commande qui ne
 * trouve pas son élément répond « pas trouvé » plutôt que de régler autre chose.
 */

import { addsToOrder } from "./quickAsk";
import { activeUnits, GALLON_RX, litresFromGallons } from "@/lib/units";
import { gallonsAsLitres, spokenLitres } from "./gallons";
import type { TFunction } from "i18next";
import { appLog, live, type LiveData, type PitMenuItem } from "@/lib/api";
import { chooseEnergy, energyItem, energyNeed, energyOptions } from "@/lib/pitMenu";
import { computeStrategy, finishVerdict, lapsBehindLeader, playerLapFraction } from "@/lib/strategy";
import { energyPerLap } from "./answers";
import { namesFuel, orderSize, parsePitOrder, pressUnitOf, unclearParts, type AdjustOrder, type AdjustPart, type PitOrder, type PressUnit, type Wheel } from "./pitRequest";
import { VariantPicker } from "./variants";
import { playerAtWheel } from "./driverSwap";
import { loadRatio, pickRatioOption, RATIO_MARGIN } from "./fuelRatio";
import { loadPlannedStops } from "@/lib/racePlan/planStore";
import { planStop } from "@/lib/racePlan/stopPlan";
import {
  COMPOUND,
  compoundOf,
  isTyreFit,
  NO_CHANGE,
  NOT_AVAILABLE,
  REPAIR_ALL,
  REPAIR_BODY,
  REPAIR_NONE,
  USED,
  YES,
  MIXED,
  type Matcher,
} from "@/lib/pitMenuText";
import { rulesStop } from "@/lib/racePlan/stopTime";
import type { RestPitRules } from "@/lib/api";

export type PitCmd =
  | "pitFuelEnd"
  | "pitFuelAdd"
  | "pitEnergy"
  | "pitTyresAll"
  | "pitTyresNone"
  | "pitTyresFront"
  | "pitTyresRear"
  | "pitTyresLeft"
  | "pitTyresRight"
  | "pitWet"
  | "pitDry"
  | "pitRepairAll"
  | "pitRepairBody"
  | "pitRepairNone"
  | "pitServePenalty"
  | "pitUndo"
  | "pitOrder"
  | "pitNextStop"
  | "pitPlan";

export const PIT_CMDS = new Set<string>([
  "pitFuelEnd",
  "pitFuelAdd",
  "pitEnergy",
  "pitTyresAll",
  "pitTyresNone",
  "pitTyresFront",
  "pitTyresRear",
  "pitTyresLeft",
  "pitTyresRight",
  "pitWet",
  "pitDry",
  "pitRepairAll",
  "pitRepairBody",
  "pitRepairNone",
  "pitServePenalty",
  "pitUndo",
  "pitOrder",
  "pitNextStop",
  "pitPlan",
]);

export interface PitChange {
  name: string;
  index: number;
  label: string;
}

/** `note` : remarque à dire avec le réglage (repli, clé de traduction). */
export type PitPlan = { changes: PitChange[]; note?: string } | { error: "noItem" | "noOption" | "noData" };

export interface PitCtx {
  /** Litres à embarquer pour finir (marge comprise), si connu. */
  fuelNeedL?: number | null;
  /** Niveau d'énergie virtuelle visé pour finir (0-1), si connu. */
  energyNeed?: number | null;
  /** Carburant à bord (L). */
  fuelNow?: number | null;
  /**
   * Carburant estimé à l'arrivée au box (L) : ce qui reste après la fin du tour en cours
   * (au plus tôt, l'arrêt est à la fin de ce tour). Un ordre « pour 8 tours » ou « 50 % »
   * vise le niveau à la sortie : partir de l'essence actuelle faisait ressortir court.
   */
  fuelAtBox?: number | null;
  /** Nombre cité (litres, pourcentage). */
  amount?: number | null;
  /** Gomme montée (avant), pour « quatre pneus » sans gomme précisée. */
  compound?: string;
  /** Capacité du réservoir (L), conso (L/tour), énergie (0-1) et conso d'énergie par tour. */
  capacityL?: number | null;
  fuelPerLap?: number | null;
  energyNow?: number | null;
  energyPerLap?: number | null;
  /** Tours restants (séance, marge de fin comprise), réserve voulue et marge de fin (tours). */
  lapsLeft?: number | null;
  reserveLaps?: number;
  finishMarginLaps?: number;
  /** Pneus neufs restants (écran de gestion des pneus), si connus. */
  newTyres?: number | null;
  /** Règles de durée d'arrêt de la voiture (écran des stands du jeu), si connues. */
  stopRules?: RestPitRules | null;
  /** Ratio d'essence conseillé (mesuré en piste + marge), si connu. */
  ratioAdvised?: number | null;
  /** Ordre relu qui attend encore le « oui » : « enlève 10 litres » part de lui, pas du menu. */
  pending?: PitChange[];
}

// Options du menu : traduites dans la langue du jeu → `pitMenuText.ts`.
const WET = COMPOUND.wet;

const items = (menu: PitMenuItem[], re: RegExp) => menu.filter((m) => re.test(m.name));

/** Nombre en tête d'un libellé (« 75l/37 laps » → 75, « + 20.0L » → 20). */
export function leadingNumber(text: string): number | null {
  const m = /([+-]?\s*\d+(?:[.,]\d+)?)/.exec(text);
  if (!m) return null;
  const v = Number(m[1].replace(/\s/g, "").replace(",", "."));
  // Jeu en impérial : menu en gallons, toujours compté en litres ici (D-97).
  return GALLON_RX.test(text) ? litresFromGallons(v) : v;
}

/** Plus petite option numérique ≥ `need`, sinon la plus haute. */
function atLeast(item: PitMenuItem, need: number): PitChange | null {
  const opts = item.options
    .map((label, index) => ({ label, index, v: NO_CHANGE.test(label) ? null : leadingNumber(label) }))
    .filter((o): o is { label: string; index: number; v: number } => o.v != null)
    .sort((a, b) => a.v - b.v);
  if (!opts.length) return null;
  const pick = opts.find((o) => o.v >= need - 1e-9) ?? opts[opts.length - 1];
  return { name: item.name, index: pick.index, label: pick.label };
}

function optionMatching(item: PitMenuItem, re: Matcher): PitChange | null {
  // Un train neuf avant un usé (« Neuf Medium » plutôt que « Usé Medium »).
  let index = item.options.findIndex((o) => re.test(o) && !USED.test(o) && !NOT_AVAILABLE.test(o));
  if (index < 0) index = item.options.findIndex((o) => re.test(o) && !NOT_AVAILABLE.test(o));
  return index < 0 ? null : { name: item.name, index, label: item.options[index] };
}

/** Éléments « pneus » d'un essieu (ou tous), du plus global au plus fin. */
function tyreItems(menu: PitMenuItem[], which: "all" | "front" | "rear"): PitMenuItem[] {
  const isPressure = /press/i;
  const tyres = menu.filter((m) => /tire|tyre|pneu/i.test(m.name) && !isPressure.test(m.name));
  if (which === "all") {
    const global = tyres.filter((m) => /^(tires|tyres):?$/i.test(m.name.trim()));
    return global.length ? global : tyres;
  }
  const axle = which === "front" ? /^(f|front)\b|^f tires|^f tyres/i : /^(r|rear)\b|^r tires|^r tyres/i;
  const byAxle = tyres.filter((m) => axle.test(m.name.trim()));
  if (byAxle.length) return byAxle;
  const wheels = which === "front" ? /^(fl|fr)\b/i : /^(rl|rr)\b/i;
  return tyres.filter((m) => wheels.test(m.name.trim()));
}

/** Catégories du menu (« PMC Value » du jeu) : plus sûres que les noms quand elles sont là. */
const PMC = {
  allTyres: 8,
  frontTyres: 9,
  rearTyres: 10,
  leftTyres: 11,
  rightTyres: 12,
  fl: 13,
  fr: 14,
  rl: 15,
  rr: 16,
  frontWing: 19,
  rearWing: 20,
  radiator: 22,
  ductFront: 33,
  ductRear: 34,
} as const;

const byPmc = (menu: PitMenuItem[], v: number) => menu.find((m) => m.pmc === v);

/** Ligne d'une roue (« FL TIRE: »). */
function wheelItem(menu: PitMenuItem[], w: Wheel): PitMenuItem | undefined {
  return byPmc(menu, PMC[w]) ?? menu.find((m) => new RegExp(`^${w}\\b`, "i").test(m.name.trim()) && /tire|tyre|pneu/i.test(m.name) && !/press/i.test(m.name));
}

/** Ligne globale des pneus (« TIRES: »). */
function globalTyreItem(menu: PitMenuItem[]): PitMenuItem | undefined {
  return byPmc(menu, PMC.allTyres) ?? menu.find((m) => /^(tires|tyres):?$/i.test(m.name.trim()));
}

/** Jeu de roues à changer : essieu, côté ou les quatre. */
export type TyreSet = "all" | "none" | "front" | "rear" | "left" | "right";

export const SET_WHEELS: Record<Exclude<TyreSet, "none">, Wheel[]> = {
  all: ["fl", "fr", "rl", "rr"],
  front: ["fl", "fr"],
  rear: ["rl", "rr"],
  left: ["fl", "rl"],
  right: ["fr", "rr"],
};

/**
 * Roues choisies une à une : les roues voulues reçoivent la gomme, les autres
 * « aucun changement » ; la ligne globale passe sur « pneus mixtes » (sinon elle
 * imposerait les quatre). Repli sans lignes par roue : lignes de côté ou d'essieu.
 */
export function planWheels(menu: PitMenuItem[], wheels: Wheel[], compound: Matcher | null): PitPlan {
  const want = new Set(wheels);
  if (want.size === 4) {
    const g = globalTyreItem(menu);
    if (g) {
      const c = tyreOption(g, compound);
      return c ? { changes: [c] } : { error: "noOption" };
    }
  }
  const per = (["fl", "fr", "rl", "rr"] as Wheel[]).map((w) => [w, wheelItem(menu, w)] as const);
  const groups: [Wheel[], PitMenuItem | undefined][] = per.every(([, it]) => it)
    ? per.map(([w, it]) => [[w], it])
    : [
        [SET_WHEELS.left, byPmc(menu, PMC.leftTyres) ?? menu.find((m) => /^left\b.*(tire|tyre)/i.test(m.name.trim()))],
        [SET_WHEELS.right, byPmc(menu, PMC.rightTyres) ?? menu.find((m) => /^right\b.*(tire|tyre)/i.test(m.name.trim()))],
      ];
  let usable = groups.every(([, it]) => it) && groups.every(([ws]) => ws.every((w) => want.has(w)) || ws.every((w) => !want.has(w)));
  let use = groups;
  if (!usable) {
    // Essieux : seulement si la demande tombe pile sur un essieu.
    const axles: [Wheel[], PitMenuItem | undefined][] = [
      [SET_WHEELS.front, tyreItems(menu, "front").find((m) => !/^(fl|fr)\b/i.test(m.name.trim()))],
      [SET_WHEELS.rear, tyreItems(menu, "rear").find((m) => !/^(rl|rr)\b/i.test(m.name.trim()))],
    ];
    usable = axles.every(([, it]) => it) && axles.every(([ws]) => ws.every((w) => want.has(w)) || ws.every((w) => !want.has(w)));
    use = axles;
  }
  if (!usable) return { error: "noItem" };
  const changes: (PitChange | null)[] = [];
  const g = globalTyreItem(menu);
  if (g) changes.push(optionMatching(g, MIXED) ?? optionMatching(g, NO_CHANGE));
  for (const [ws, it] of use) {
    if (!it) continue;
    const on = ws.every((w) => want.has(w));
    const c = on ? tyreOption(it, compound) : optionMatching(it, NO_CHANGE);
    if (on && !c) return { error: "noOption" };
    changes.push(c);
  }
  const out = changes.filter((x): x is PitChange => x != null);
  return out.length ? { changes: out } : { error: "noOption" };
}

/** Jeu de roues d'un arrêt prévu → réglages (aucune roue = « aucun changement »). */
export function planTyreSet(menu: PitMenuItem[], set: TyreSet, compound: Matcher | null = null): PitPlan {
  if (set === "none") return planPitCommand("pitTyresNone", menu);
  return planWheels(menu, SET_WHEELS[set], compound);
}

// ── Réglages à crans : aileron, grille, écopes, ratio ─────────────────────────

/** Lignes du menu d'une pièce (les deux écopes pour « écopes »). */
export function adjustItems(menu: PitMenuItem[], part: AdjustPart): PitMenuItem[] {
  const one = (pmc: number, re: RegExp) => {
    const it = byPmc(menu, pmc) ?? menu.find((m) => re.test(m.name));
    return it ? [it] : [];
  };
  switch (part) {
    case "frontWing":
      return one(PMC.frontWing, /front wing|^f\.? ?wing/i);
    case "wing": {
      const rear = one(PMC.rearWing, /rear wing|^r\.? ?wing|^wing/i);
      return rear.length ? rear : one(PMC.frontWing, /wing/i);
    }
    case "grille":
      return one(PMC.radiator, /^(?!.*oil).*(radiator|grille|grill)/i);
    case "ductsFront":
      return one(PMC.ductFront, /duct.*(front|^f\b)|(front|^f\b).*duct/i);
    case "ductsRear":
      return one(PMC.ductRear, /duct.*(rear|^r\b)|(rear|^r\b).*duct/i);
    case "ducts": {
      const both = [...adjustItems(menu, "ductsFront"), ...adjustItems(menu, "ductsRear")];
      return both.length ? both : one(-1, /duct/i);
    }
    case "ratio":
      return one(-1, /ratio/i);
    case "pressure":
      return (["fl", "fr", "rl", "rr"] as Wheel[]).map((w) => pressureItem(menu, w)).filter((m): m is PitMenuItem => m != null);
  }
}

/** Ligne de pression d'une roue (« FL PRESS: »), exclue des lignes « pneus ». */
export function pressureItem(menu: PitMenuItem[], w: Wheel): PitMenuItem | undefined {
  return menu.find((m) => new RegExp(`^${w}\\b`, "i").test(m.name.trim()) && /press/i.test(m.name));
}

/** Options utilisables d'une ligne, rangées du plus bas au plus haut. */
function rankedOptions(item: PitMenuItem): { index: number; v: number }[] {
  const ok = item.options
    .map((label, index) => ({ label, index }))
    .filter((o) => o.label.trim() && !NO_CHANGE.test(o.label) && !NOT_AVAILABLE.test(o.label));
  const nums = ok.map((o) => ({ index: o.index, v: leadingNumber(o.label) }));
  // Libellés chiffrés : rangés par valeur ; sinon, l'ordre du jeu.
  if (nums.length && nums.every((o) => o.v != null)) return (nums as { index: number; v: number }[]).sort((a, b) => a.v - b.v || a.index - b.index);
  return ok.map((o) => ({ index: o.index, v: o.index }));
}

export type AdjustResult = { change: PitChange } | { error: "noItem" | "limit" | "noData" | "same" };

/** Un réglage à crans → option du menu (aucune écriture). */
export function planAdjust(item: PitMenuItem, o: AdjustOrder, ctx: PitCtx = {}): AdjustResult {
  const ranked = rankedOptions(item);
  if (!ranked.length) return { error: "noItem" };
  const pick = (index: number): AdjustResult =>
    index === item.current ? { error: "same" } : { change: { name: item.name, index, label: item.options[index] } };
  if (o.part === "ratio" && (o.advised || (o.value == null && !o.dir))) {
    if (ctx.ratioAdvised == null) return { error: "noData" };
    const i = pickRatioOption(item.options, ctx.ratioAdvised);
    return i == null ? { error: "noItem" } : pick(i);
  }
  if (o.value != null) {
    const v = o.value;
    const best = ranked.reduce((a, b) => (Math.abs(b.v - v) < Math.abs(a.v - v) ? b : a));
    return pick(best.index);
  }
  if (!o.dir) return { error: "noData" };
  let at = ranked.findIndex((r) => r.index === item.current);
  if (at < 0) {
    // Ligne sur « aucun changement » : on part de la valeur affichée la plus proche.
    const cur = leadingNumber(item.options[item.current] ?? "");
    if (cur == null) return { error: "noData" };
    at = ranked.reduce((bi, r, i) => (Math.abs(r.v - cur) < Math.abs(ranked[bi].v - cur) ? i : bi), 0);
  }
  const to = Math.min(ranked.length - 1, Math.max(0, at + o.dir * (o.steps ?? 1)));
  if (to === at) return { error: "limit" };
  return pick(ranked[to].index);
}

/** Option « pneus neufs » : la gomme visée, sinon la première qui n'est pas « No Change ». */
function tyreOption(item: PitMenuItem, compound: Matcher | null): PitChange | null {
  if (compound) {
    const c = optionMatching(item, compound);
    if (c) return c;
  }
  const fit = (o: string) => isTyreFit(o) && !WET.test(o);
  let index = item.options.findIndex((o) => fit(o) && !USED.test(o));
  if (index < 0) index = item.options.findIndex(fit);
  return index < 0 ? null : { name: item.name, index, label: item.options[index] };
}

/**
 * Gomme montée (nom anglais de la télémétrie, « Medium ») → reconnaissance dans le menu
 * traduit (« Neuf Medium », « Nuove Media »).
 */
function mountedCompound(name: string | undefined): Matcher | null {
  const k = compoundOf(name ?? "");
  return k ? COMPOUND[k] : null;
}

const DAMAGE_ROW = /damage|repair|dégâts|reparation/i;

/** Ordre de réparation alors que le jeu n'en propose aucune (« N/A » : pas de dégât compté). */
export function nothingToRepair(cmd: PitCmd, menu: PitMenuItem[]): boolean {
  if (cmd !== "pitRepairAll" && cmd !== "pitRepairBody" && cmd !== "pitRepairNone") return false;
  const dmg = items(menu, DAMAGE_ROW)[0];
  return !!dmg && dmg.options.every((o) => !o.trim() || NOT_AVAILABLE.test(o));
}

/** Option introuvable : la ligne du menu va au journal, sinon rien ne dit pourquoi. */
function traceNoOption(cmd: PitCmd, menu: PitMenuItem[]): void {
  if (!cmd.startsWith("pitRepair")) return;
  const dmg = items(menu, DAMAGE_ROW)[0];
  void appLog.write("info", "radio", `stand : ${cmd} sans option — ${dmg ? `${dmg.name} [${dmg.options.join(" | ")}]` : "pas de ligne de dégâts"}`).catch(() => {});
}

/** Choisit les réglages d'une commande (aucune écriture). */
export function planPitCommand(cmd: PitCmd, menu: PitMenuItem[], ctx: PitCtx = {}): PitPlan {
  if (!menu.length) return { error: "noData" };
  const done = (c: (PitChange | null)[]): PitPlan => {
    const changes = c.filter((x): x is PitChange => x != null);
    return changes.length ? { changes } : { error: "noOption" };
  };
  switch (cmd) {
    case "pitFuelEnd": {
      const ve = energyItem(menu);
      if (ve && ctx.energyNeed != null) {
        const o = chooseEnergy(energyOptions(ve), ctx.energyNeed);
        return o ? done([{ name: ve.name, index: o.index, label: ve.options[o.index] }]) : { error: "noOption" };
      }
      const fuel = items(menu, /^fuel:?$/i)[0];
      if (!fuel) return { error: "noItem" };
      if (ctx.fuelNeedL == null) return { error: "noData" };
      const relative = fuel.options.some((o) => /^\s*\+/.test(o));
      // Niveau absolu : ce qu'il faudra à bord en quittant le box, pas maintenant (audit M-9).
      const target = relative ? ctx.fuelNeedL : ctx.fuelNeedL + (ctx.fuelAtBox ?? ctx.fuelNow ?? 0);
      return done([atLeast(fuel, target)]);
    }
    case "pitFuelAdd": {
      const fuel = items(menu, /^fuel:?$/i)[0];
      if (!fuel) return { error: "noItem" };
      if (ctx.amount == null) return { error: "noData" };
      const relative = fuel.options.some((o) => /^\s*\+/.test(o));
      return done([atLeast(fuel, relative ? ctx.amount : ctx.amount + (ctx.fuelAtBox ?? ctx.fuelNow ?? 0))]);
    }
    case "pitEnergy": {
      const ve = energyItem(menu);
      if (!ve) return { error: "noItem" };
      if (ctx.amount == null) return { error: "noData" };
      const o = chooseEnergy(energyOptions(ve), Math.min(1, ctx.amount / 100));
      return o ? done([{ name: ve.name, index: o.index, label: ve.options[o.index] }]) : { error: "noOption" };
    }
    case "pitTyresAll":
    case "pitTyresFront":
    case "pitTyresRear": {
      const which = cmd === "pitTyresAll" ? "all" : cmd === "pitTyresFront" ? "front" : "rear";
      const list = tyreItems(menu, which);
      if (!list.length) return { error: "noItem" };
      return done(list.map((m) => tyreOption(m, mountedCompound(ctx.compound))));
    }
    case "pitTyresLeft":
    case "pitTyresRight":
      return planWheels(menu, SET_WHEELS[cmd === "pitTyresLeft" ? "left" : "right"], mountedCompound(ctx.compound));
    case "pitTyresNone": {
      const list = tyreItems(menu, "all");
      if (!list.length) return { error: "noItem" };
      return done(list.map((m) => optionMatching(m, NO_CHANGE)));
    }
    case "pitWet":
    case "pitDry": {
      const list = tyreItems(menu, "all");
      if (!list.length) return { error: "noItem" };
      if (cmd === "pitWet") return done(list.map((m) => optionMatching(m, WET)));
      const mounted = mountedCompound(ctx.compound);
      const dry = mounted && mounted !== WET ? mounted : COMPOUND.medium;
      return done(list.map((m) => tyreOption(m, dry)));
    }
    case "pitRepairAll":
    case "pitRepairBody":
    case "pitRepairNone": {
      const dmg = items(menu, DAMAGE_ROW)[0];
      if (!dmg) return { error: "noItem" };
      const re = cmd === "pitRepairAll" ? REPAIR_ALL : cmd === "pitRepairBody" ? REPAIR_BODY : REPAIR_NONE;
      const c = optionMatching(dmg, re);
      // Pas de « carrosserie seule » dans ce menu : réparation complète, annoncée.
      // Menu sans option de réparation (« N/A ») : rien ne change.
      if (!c && cmd === "pitRepairBody") {
        const all = optionMatching(dmg, REPAIR_ALL);
        if (all) return { changes: [all], note: "live.pitRepairBodyFallback" };
      }
      return done([c]);
    }
    case "pitServePenalty": {
      const pen = items(menu, /stop\/go|stop-go|penalt/i)[0];
      if (!pen) return { error: "noItem" };
      return done([optionMatching(pen, YES)]);
    }
    case "pitPlan":
    case "pitUndo":
    case "pitOrder":
    case "pitNextStop":
      return { changes: [] };
  }
}

/** Résumé parlé du menu actuel : carburant / énergie, pneus, réparations. */
export function describeMenu(menu: PitMenuItem[], t: TFunction): string {
  const pick = (re: RegExp) => menu.find((m) => re.test(m.name));
  const val = (m: PitMenuItem | undefined) => {
    const v = m ? (m.options[m.current] ?? "").trim() : "";
    return NOT_AVAILABLE.test(v) ? "" : v;
  };
  const parts: string[] = [];
  const ve = energyItem(menu);
  const fuel = pick(/^fuel:?$/i);
  if (ve && val(ve)) parts.push(t("live.pitPlanEnergy", { v: val(ve) }));
  else if (fuel && val(fuel)) parts.push(t("live.pitPlanFuel", { v: val(fuel) }));
  const tyres = tyreItems(menu, "all");
  if (tyres.length) parts.push(t("live.pitPlanTyres", { v: tyres.map(val).filter(Boolean).join(", ") }));
  const dmg = pick(/damage|repair/i);
  if (dmg && val(dmg)) parts.push(t("live.pitPlanRepair", { v: val(dmg) }));
  return parts.join(". ");
}

/** Nombre cité dans la commande (« ajoute 20 litres », « énergie 85 »). */
export function amountFrom(raw: string): number | null {
  const norm = gallonsAsLitres(raw, "en");
  const m = / (\d{1,3}(?:[.,]\d+)?) ?(?:l|litres?|liters?|litri|liter|litr\w*|%|pour ?cent|percent|por ?ciento|prozent|per ?cento|protsent\w*|procent\w*)? /.exec(` ${norm} `);
  return m ? spokenLitres(Number(m[1].replace(",", ".")), raw) : null;
}

/**
 * Carburant à l'arrivée au box (L) : essence actuelle moins la fin du tour en cours à la
 * conso moyenne. Déjà dans la voie des stands : l'essence actuelle. null sans essence.
 */
export function fuelAtBox(data: LiveData | null): number | null {
  const tel = data?.telemetry;
  if (!tel || !(tel.fuel >= 0)) return null;
  const me = data?.standings?.find((s) => s.is_player);
  const len = data?.session?.track_length ?? 0;
  if (!me || me.in_pits || !(len > 0) || !(tel.fuel_consumption > 0)) return tel.fuel;
  const rest = Math.min(1, Math.max(0, 1 - me.lap_dist / len));
  return Math.max(0, tel.fuel - rest * tel.fuel_consumption);
}

/** Contexte chiffré de l'arrêt calculé depuis les données live. */
export function pitCtxFrom(data: LiveData | null, norm: string, reserveLaps: number): PitCtx {
  const ctx: PitCtx = { amount: amountFrom(norm), reserveLaps };
  if (!data?.session || !data.player) return ctx;
  const tel = data.telemetry;
  ctx.fuelNow = tel?.fuel ?? null;
  ctx.fuelAtBox = fuelAtBox(data);
  ctx.compound = tel?.front_compound || undefined;
  ctx.capacityL = tel && tel.fuel_capacity > 0 ? tel.fuel_capacity : null;
  ctx.fuelPerLap = tel && tel.fuel_consumption > 0 ? tel.fuel_consumption : null;
  ctx.energyNow = data.extended?.virtual_energy ?? null;
  const stock = data.rest?.tires;
  ctx.newTyres = stock && stock.state === "fresh" && stock.data ? stock.data.new_tires : null;
  const pit = data.rest?.pit;
  ctx.stopRules = pit && pit.state === "fresh" && pit.data ? pit.data.pit_rules : null;
  const strat = computeStrategy(data.session, data.player, tel, lapsBehindLeader(data), data.standings);
  const lapsLeft = strat?.lapsToCover ?? null;
  ctx.lapsLeft = lapsLeft;
  ctx.finishMarginLaps = strat?.finishMarginLaps ?? 0;
  if (tel && tel.fuel_consumption > 0 && lapsLeft != null) {
    ctx.fuelNeedL = Math.max(0, (lapsLeft + reserveLaps) * tel.fuel_consumption - tel.fuel);
  }
  const per = energyPerLap(data);
  ctx.energyPerLap = per;
  // Niveau d'énergie visé au box : les tours qui restent après la fin de ce tour, réserve
  // du pilote comprise, comme l'énergie automatique (audit M-9, D-99).
  const me0 = data.standings?.find((s) => s.is_player);
  const restOfLap = me0 && !me0.in_pits ? 1 - playerLapFraction(data) : 0;
  ctx.energyNeed = energyNeed(lapsLeft != null ? Math.max(0, lapsLeft - restOfLap) : null, per, reserveLaps);
  // Ratio mesuré en piste pour cette voiture sur ce circuit (même clé que l'annonce).
  const me = data.standings?.find((s) => s.is_player);
  const k = loadRatio(`${me?.vehicle_name ?? ""}|${data.session.track}`);
  ctx.ratioAdvised = k != null ? k + RATIO_MARGIN : null;
  return ctx;
}

/**
 * Pénalité reçue : met l'élément « pénalité » du menu sur « purger » s'il existe et
 * n'y est pas déjà. Vrai seulement si le jeu a relu le changement (rien à dire sinon).
 */
/**
 * Sert une pénalité (stop-and-go, drive-through) dans le menu des stands.
 *
 * **Exception assumée à D-42** (voir D-45) : pas de relecture ni de « oui » ici.
 * Une pénalité non purgée dans sa fenêtre coûte un tour puis une disqualification ;
 * une relecture vocale ajouterait l'aller-retour où le pilote ne répond pas. Les
 * ordres *dictés* par le pilote, eux, restent relus avant écriture.
 */
export async function servePenaltyInMenu(stopGo = false): Promise<boolean> {
  const menu = await live.pitMenu();
  const plan = planPitCommand("pitServePenalty", menu);
  if ("error" in plan) return false;
  const c = plan.changes[0];
  const item = menu.find((m) => m.name === c.name);
  if (!item || item.current === c.index) return false;
  const ok = (await live.setPitMenuItem(c.name, c.index, c.label).catch(() => false)) === true;
  // Trace : une écriture automatique doit rester lisible dans le journal radio.
  void appLog
    .write("info", "radio", `pénalité : ${c.name} → ${c.label} (${ok ? "écrit" : "refusé"})`)
    .catch(() => {});
  // Stop-and-go : aucun service pendant la purge. Le reste de l'ordre (essence,
  // pneus…) est mis de côté puis remis pour l'arrêt suivant (`restoreDeferredMenu`).
  if (ok && stopGo) await deferMenuOrder(menu);
  return ok;
}

/** Ordre du menu mis de côté pendant un stop-and-go. */
let deferred: PitChange[] = [];

/** Éléments du menu à ne jamais vider (la purge elle-même, ratio, pilote). */
const KEEP_RX = /penal|ratio|driver|pilote/i;
/** Première option « aucun changement » d'un élément (ou « 0 L », « 0 % », « 0% 0 laps », « 0l/0 laps »). */
const NO_CHANGE_RX: Matcher = { test: (o) => NO_CHANGE.test(o) || /^\s*\+?\s*0(?:[.,]0+)?\s*(?:l|gal|%)?(?:[\s/]+\d+(?:[.,]\d+)?\s*laps?)?\s*$/i.test(o) };

/**
 * Remet chaque élément du menu sur « aucun changement », en gardant l'ordre de côté. Tout est
 * mémorisé **avant** la première écriture : une ligne vidée que le jeu relisait trop tard était
 * oubliée, et « ton ordre est remis » partait avec 0 L (audit du 01/01, J-2).
 */
export async function deferMenuOrder(menu: PitMenuItem[]): Promise<number> {
  const lines = menu.filter((it) => !KEEP_RX.test(it.name) && it.current > 0 && NO_CHANGE_RX.test(it.options[0] ?? ""));
  const now = lines.map((it) => ({ name: it.name, index: it.current, label: it.options[it.current] ?? "" }));
  deferred = [...deferred.filter((d) => !now.some((n) => n.name === d.name)), ...now];
  for (const it of lines) await live.setPitMenuItem(it.name, 0, it.options[0] ?? "").catch(() => false);
  return deferred.length;
}

/** Un ordre est-il mis de côté (stop-and-go en attente de purge) ? */
export function hasDeferredMenu(): boolean {
  return deferred.length > 0;
}

/** Un ordre plus récent règle ces lignes : ce qui était de côté pour la même famille ne vaut plus. */
function forgetDeferred(changed: readonly string[]): void {
  const parts = new Set(changed.map(pitPartOf));
  deferred = deferred.filter((d) => !changed.includes(d.name) && (pitPartOf(d.name) === "other" || !parts.has(pitPartOf(d.name))));
}

/** Essais de remise, et pause entre deux : au sortir de la purge, le jeu relit parfois lentement. */
const RESTORE_TRIES = 3;
const RESTORE_WAIT_MS = 2000;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Pénalité purgée : l'ordre mis de côté revient au menu. Seules les lignes restées vides sont
 * remises : ce que le pilote a réglé entre-temps (à la voix, sur la tablette ou au volant) est
 * gardé. `restored` seulement si le menu **relu** le montre, `failed` après plusieurs essais,
 * `none` s'il ne restait rien à remettre.
 */
export async function restoreDeferredMenu(wait: (ms: number) => Promise<void> = pause): Promise<"restored" | "failed" | "none"> {
  let put = 0;
  let sorted = false;
  for (let i = 0; i < RESTORE_TRIES && deferred.length; i++) {
    if (i) await wait(RESTORE_WAIT_MS);
    const menu = await live.pitMenu().catch(() => null);
    if (!menu) continue;
    // Une seule fois, avant nos propres écritures : les lignes que le pilote a changées lui-même.
    if (!sorted) {
      sorted = true;
      const filled = (d: PitChange) => {
        const it = menu.find((m) => m.name === d.name);
        return !!it && it.current > 0 && !NO_CHANGE_RX.test(it.options[it.current] ?? "");
      };
      forgetDeferred(deferred.filter(filled).map((d) => d.name));
    }
    const todo = [...deferred];
    for (const c of expandGlobalTyres(todo, menu)) await live.setPitMenuItem(c.name, c.index, c.label).catch(() => false);
    const after = await live.pitMenu().catch(() => null);
    if (!after) continue;
    const { lines } = pitPartialReport(todo, after);
    const back = new Set(todo.filter((_, k) => lines[k].ok).map((c) => c.name));
    put += back.size;
    deferred = deferred.filter((d) => !back.has(d.name));
  }
  const left = deferred;
  deferred = [];
  if (put || left.length)
    void appLog
      .write(left.length ? "warn" : "info", "radio", `pénalité purgée : ${put} ligne(s) remise(s)${left.length ? `, pas passé : ${left.map((c) => `${c.name.trim()} → ${c.label.trim()}`).join(" ; ")}` : ""}`)
      .catch(() => {});
  return left.length ? "failed" : put ? "restored" : "none";
}

/** Nouvelle séance : rien de mis de côté. */
export function clearDeferredMenu(): void {
  deferred = [];
}

/**
 * Réglages uniques d'un plan, dits à la radio et affichés sur la régie (« des pneus
 * pluie neufs, 121 litres, 26 tours »). Avec `t`, chaque réglage connu est dit avec les mots de
 * l'app (`spokenPitChange`), préparés dans le paquet de voix ; sinon le libellé du jeu.
 */
export function changesLabel(changes: PitChange[], t?: TFunction): string {
  if (!t) return [...new Set(changes.map((c) => spokenPitLabel(c.label)))].join(", ");
  const parts: string[] = [];
  const tyres = tyrePlacement(changes);
  for (const c of changes) {
    if (tyres.has(c)) {
      const said = tyres.get(c);
      if (said) parts.push(spokenPitChange(c, t), ...said.map((k) => t(k)));
      continue;
    }
    parts.push(spokenPitChange(c, t));
  }
  return [...new Set(parts)].join(", ");
}

/** Roues couvertes par une ligne « pneus » du menu ; null si ce n'en est pas une. */
export function tyreLineWheels(name: string): Wheel[] | null {
  const n = name.trim();
  if (!/tire|tyre|pneu/i.test(n) || /press/i.test(n)) return null;
  const one = /^(fl|fr|rl|rr)\b/i.exec(n);
  if (one) return [one[1].toLowerCase() as Wheel];
  if (/^(tires|tyres):?$/i.test(n)) return SET_WHEELS.all;
  if (/^(f|front)\b/i.test(n)) return SET_WHEELS.front;
  if (/^(r|rear)\b/i.test(n)) return SET_WHEELS.rear;
  if (/^left\b/i.test(n)) return SET_WHEELS.left;
  if (/^right\b/i.test(n)) return SET_WHEELS.right;
  return null;
}

const WHEEL_KEY: Record<Wheel, string> = { fl: "live.pitSayAtFL", fr: "live.pitSayAtFR", rl: "live.pitSayAtRL", rr: "live.pitSayAtRR" };

/** Roues → morceau dit (« à l'avant seulement »), rien pour les quatre. */
function placementKeys(ws: Set<Wheel>): string[] {
  if (ws.size === 4) return [];
  for (const [set, key] of [
    ["front", "live.pitSayAtFront"],
    ["rear", "live.pitSayAtRear"],
    ["left", "live.pitSayAtLeft"],
    ["right", "live.pitSayAtRight"],
  ] as const) {
    const want = SET_WHEELS[set];
    if (ws.size === want.length && want.every((w) => ws.has(w))) return [key];
  }
  return (["fl", "fr", "rl", "rr"] as Wheel[]).filter((w) => ws.has(w)).map((w) => WHEEL_KEY[w]);
}

/**
 * Lignes « pneus » d'un ordre, pour la relecture (2026-12-11 : « des pneus pluie neufs »
 * ne disait pas que seul l'avant changeait). Chaque gomme montée est dite une fois, suivie
 * des roues qu'elle chausse (rien pour les quatre) ; les lignes sans pneus neufs (« aucun
 * changement », « pneus mixtes ») se taisent dès qu'une roue est chaussée.
 * Clé : la ligne ; valeur : morceaux à dire après elle, `null` = ligne tue.
 */
function tyrePlacement(changes: PitChange[]): Map<PitChange, string[] | null> {
  const out = new Map<PitChange, string[] | null>();
  const fits = changes.filter((c) => tyreLineWheels(c.name) && isTyreFit(c.label));
  if (!fits.length) return out;
  const byLabel = new Map<string, { first: PitChange; wheels: Set<Wheel> }>();
  for (const c of fits) {
    const k = spokenPitLabel(c.label).toLowerCase();
    const g = byLabel.get(k) ?? { first: c, wheels: new Set<Wheel>() };
    for (const w of tyreLineWheels(c.name)!) g.wheels.add(w);
    byLabel.set(k, g);
  }
  for (const c of changes) {
    if (!tyreLineWheels(c.name)) continue;
    const g = isTyreFit(c.label) ? byLabel.get(spokenPitLabel(c.label).toLowerCase()) : undefined;
    out.set(c, g && g.first === c ? placementKeys(g.wheels) : null);
  }
  return out;
}

/**
 * Libellé du menu du jeu tel qu'on le dit au pilote : le jeu écrit « Neuf Mouillé »,
 * le pilote dit « pluie » (demande du pilote, 2026-12-09) → « Neuf Pluie ».
 */
export function spokenPitLabel(label: string): string {
  return label.trim().replace(/(^|\s)Mouill[ée]e?s?(?=\s|$)/gi, "$1Pluie");
}

const COMPOUND_KEY = { soft: "Soft", medium: "Medium", hard: "Hard", wet: "Wet" } as const;
/** « 121l/26 tours », « 40l/18 laps », « + 10.0L », « 10.6gal/18 laps » (carburant). */
const FUEL_LABEL = /^\+?\s*(\d+(?:[.,]\d+)?)\s*(?:l|g|gal(?:lons?)?)(?![a-z])\s*(?:\/\s*(\d+(?:[.,]\d+)?))?/i;
/** « 100% 28 tours », « 40% 8.1 laps » (énergie virtuelle). */
const ENERGY_LABEL = /^\+?\s*(\d+(?:[.,]\d+)?)\s*%\s*(?:(\d+(?:[.,]\d+)?)\s*\p{L})?/iu;

const num = (x: string) => Math.round(Number(x.replace(",", ".")));

/**
 * Un réglage du stand dit avec les mots de l'app (`live.pitSay*`, cinq langues) :
 * gomme neuve ou usée, réparation, carburant ou énergie (nombres entiers). Ces phrases
 * se recollent depuis le paquet de voix ; un réglage inconnu garde le libellé du jeu.
 */
export function spokenPitChange(c: PitChange, t: TFunction): string {
  const label = c.label.trim();
  if (/TIRE|TYRE/i.test(c.name) && isTyreFit(label)) {
    const comp = compoundOf(label);
    if (comp) return t(`live.pitSay${USED.test(label) ? "Used" : "New"}${COMPOUND_KEY[comp]}`);
  }
  if (/TIRE|TYRE/i.test(c.name) && NO_CHANGE.test(label)) return t("live.pitSayTyresKeep");
  if (/DAMAGE/i.test(c.name)) {
    if (REPAIR_NONE.test(label)) return t("live.pitSayRepairNone");
    if (REPAIR_ALL.test(label)) return t("live.pitSayRepairAll");
    if (REPAIR_BODY.test(label)) return t("live.pitSayRepairBody");
  }
  if (/FUEL|ENERGY/i.test(c.name) && !/RATIO/i.test(c.name)) {
    const f = FUEL_LABEL.exec(label);
    if (f) {
      // Menu en gallons : le dixième de litre est gardé, sinon la conversion inverse décale la valeur.
      const n = GALLON_RX.test(label) ? (activeUnits().imperial ? leadingNumber(label)!.toFixed(1) : Math.round(leadingNumber(label)!)) : num(f[1]);
      return f[2] ? t("live.pitSayFuel", { n, laps: num(f[2]) }) : t("live.pitSayFuelOnly", { n });
    }
    const e = ENERGY_LABEL.exec(label);
    if (e) return e[2] ? t("live.pitSayEnergy", { n: num(e[1]), laps: num(e[2]) }) : t("live.pitSayEnergyOnly", { n: num(e[1]) });
  }
  return spokenPitLabel(label);
}

/**
 * Première moitié d'une commande : lit le menu et choisit les réglages, **sans rien
 * écrire**. `changes` absent = rien à écrire, `text` est la réponse à dire (plan du
 * menu, refus, élément introuvable).
 */
export async function preparePitCommand(
  cmd: PitCmd,
  data: LiveData | null,
  norm: string,
  t: TFunction,
  o: { allowed: boolean; reserveLaps: number; lang?: string; pending?: PitChange[] },
): Promise<{ text: string; changes?: PitChange[]; notes?: string }> {
  let menu: PitMenuItem[];
  try {
    menu = await live.pitMenu();
  } catch {
    return { text: t("live.pitCmdNoGame") };
  }
  if (cmd === "pitPlan") return { text: describeMenu(menu, t) || t("live.pitCmdNoItem") };
  if (!o.allowed) return { text: t("live.pitCmdWritesOff") };
  if (notAtWheel(data)) return { text: notAtWheelText(t) };
  // « Annule le dernier ordre » : les réglages d'avant reviennent.
  if (cmd === "pitUndo") return lastUndo.length ? { text: "", changes: lastUndo } : { text: t("live.pitCmdNothingToUndo") };
  if (cmd === "pitOrder") return preparePitRequest(parsePitOrder(norm, o.lang ?? "en"), menu, data, norm, t, o);
  if (cmd === "pitNextStop") return prepareNextStop(menu, data, t);
  // « Rajoute 10 litres » : en plus de l'ordre qui attend, s'il y en a un.
  if (o.pending?.length && (cmd === "pitFuelAdd" || cmd === "pitEnergy")) {
    const order = parsePitOrder(norm, o.lang ?? "en");
    if (order?.fuel?.kind === "more") return preparePitRequest(order, menu, data, norm, t, o);
  }
  const plan = planPitCommand(cmd, menu, pitCtxFrom(data, norm, o.reserveLaps));
  if ("error" in plan) {
    if (plan.error === "noOption") traceNoOption(cmd, menu);
    if (nothingToRepair(cmd, menu)) return { text: notesText([{ key: "live.pitRepairNothing" }], t) };
    return {
      text: t(plan.error === "noItem" ? "live.pitCmdNoItem" : plan.error === "noData" ? "live.pitCmdNoData" : "live.pitCmdNoOption"),
    };
  }
  const notes: PitNote[] = plan.note ? [{ key: plan.note }] : [];
  // « 40 litres et (…) les pneus » : le sujet pas compris est dit, au lieu d'être tu.
  notes.push(...unclearNotes(parsePitOrder(norm, o.lang ?? "en"), norm, o.lang, t));
  // « Juste de l'essence » sur un ordre qui attend : son essence reste. « Décoche les pneus » : tout le reste.
  const fuelOnly = cmd === "pitTyresNone" && namesFuel(norm, o.lang ?? "en");
  const kept =
    cmd === "pitTyresNone" ? (o.pending ?? []).filter((p) => (fuelOnly ? pitPartOf(p.name) === "fuel" : !["tyres", "pressures"].includes(pitPartOf(p.name)))) : stillPending(plan.changes, norm, o);
  const changes = [...plan.changes, ...kept];
  return notes.length ? { text: "", changes, notes: notesText(notes, t) } : { text: "", changes };
}

/** « Et change les pneus » : l'ordre qui attend garde ses autres réglages (essence, réparations…). */
function stillPending(changes: PitChange[], norm: string, o: { lang?: string; pending?: PitChange[] }): PitChange[] {
  if (!o.pending?.length || !changes.length || !addsToOrder(norm, o.lang)) return [];
  const parts = new Set(changes.map((c) => pitPartOf(c.name)));
  return o.pending.filter((p) => !changes.some((c) => c.name === p.name) && (pitPartOf(p.name) === "other" || !parts.has(pitPartOf(p.name))));
}

/** Remarque sur les sujets cités mais pas compris (rien n'y est changé). */
function unclearNotes(order: PitOrder | null, norm: string, lang: string | undefined, t: TFunction): PitNote[] {
  const parts = order && lang ? unclearParts(norm, order, lang) : [];
  return parts.length ? [{ key: "live.pitReqPartUnclear", vars: { what: partsList(parts, t) } }] : [];
}

/** Réglages d'avant le dernier ordre écrit (« annule le dernier ordre »). */
let lastUndo: PitChange[] = [];

/** Nouvelle séance : « annule le dernier ordre » ne relit plus ceux de la précédente. */
export function resetPitUndo(): void {
  lastUndo = [];
}

/** Seconde moitié : écrit les réglages un à un, chacun relu par le jeu. */
export async function applyPitChanges(changes: PitChange[], t: TFunction): Promise<string> {
  return (await applyPitChangesResult(changes, t)).text;
}

/**
 * Ligne « 4 pneus » (`TIRES:`) réglée sur une gomme : le jeu la **recalcule** à partir
 * des lignes par roue. Réglée seule, elle revenait sur « Aucun changement » (3 refus
 * relevés les 9 et 10/12 : « Change tous les pneus », « oui », puis « le jeu n'a pas
 * confirmé »). Chaque roue reçoit donc la même option, puis la ligne globale en dernier.
 * Sans lignes par roue, ou si une roue n'a pas l'option : ordre inchangé.
 */
export function expandGlobalTyres(changes: PitChange[], menu: PitMenuItem[]): PitChange[] {
  const g = globalTyreItem(menu);
  const gc = g ? changes.find((c) => c.name === g.name) : undefined;
  if (!g || !gc || MIXED.test(g.options[gc.index] ?? "")) return changes;
  const wheels = (["fl", "fr", "rl", "rr"] as Wheel[]).map((w) => wheelItem(menu, w));
  if (!wheels.every((w): w is PitMenuItem => w != null)) return changes;
  const label = (g.options[gc.index] ?? "").trim().toLowerCase();
  const per: PitChange[] = [];
  for (const w of wheels) {
    if (changes.some((c) => c.name === w.name)) continue; // déjà réglée par l'ordre
    const index = w.options.findIndex((o) => o.trim().toLowerCase() === label);
    if (index < 0) return changes;
    per.push({ name: w.name, index, label: w.options[index] });
  }
  return [...changes.filter((c) => c !== gc), ...per, gc];
}

/** Famille d'une ligne du menu des stands, pour dire ce qui est passé (« essence », « pneus »…). */
export type PitPart = "fuel" | "tyres" | "pressures" | "repair" | "other";
const PIT_PARTS: PitPart[] = ["fuel", "tyres", "pressures", "repair", "other"];

/** Famille d'une ligne d'après son nom dans le jeu (« FUEL: », « FL TIRE: », « FL PRESS: », « DAMAGE: »…). */
export function pitPartOf(name: string): PitPart {
  if (/press/i.test(name)) return "pressures";
  if (tyreLineWheels(name) || /tire|tyre|pneu/i.test(name)) return "tyres";
  if (/fuel|energy|essence|carbur|ratio/i.test(name)) return "fuel";
  if (/damage|repair|répar/i.test(name)) return "repair";
  return "other";
}

/** Bilan d'un ordre écrit à moitié, d'après le menu relu après l'échec. */
export interface PitPartialReport {
  /** Familles dont toutes les lignes sont relues comme demandé. */
  done: PitPart[];
  /** Familles dont au moins une ligne n'est pas passée. */
  missing: PitPart[];
  /** Détail ligne par ligne (journal). */
  lines: { name: string; label: string; ok: boolean }[];
}

/** Mots d'un libellé d'option, autonomie et écarts chiffrés à part (même règle que `option_key`, Rust). */
function optionKey(label: string): string {
  const words = label.trim().toLowerCase().replace(/^([+-])\s+/, "$1").split(/[\s/()]+/).filter(Boolean);
  const numeric = (w: string) => /^[+-]?\d/.test(w);
  return (words.length && numeric(words[0]) ? words.filter((w, i) => i === 0 || !numeric(w)) : words).join(" ");
}

/**
 * Compare l'ordre au menu relu : une ligne est passée si le jeu affiche l'option demandée.
 * Une ligne absente du menu relu compte comme non passée. Module pur (testé).
 */
export function pitPartialReport(changes: PitChange[], after: PitMenuItem[]): PitPartialReport {
  const lines = changes.map((c) => {
    const it = after.find((m) => m.name === c.name);
    const shown = it?.options[it.current];
    // Le libellé fait foi (le jeu peut refaire sa liste) ; l'index seulement si le menu n'en donne pas.
    const ok = it != null && (shown ? optionKey(shown) === optionKey(c.label) : it.current === c.index);
    return { name: c.name.trim(), label: c.label.trim(), ok };
  });
  const missing = new Set<PitPart>();
  const seen = new Set<PitPart>();
  changes.forEach((c, i) => {
    const part = pitPartOf(c.name);
    seen.add(part);
    if (!lines[i].ok) missing.add(part);
  });
  return {
    done: PIT_PARTS.filter((p) => seen.has(p) && !missing.has(p)),
    missing: PIT_PARTS.filter((p) => missing.has(p)),
    lines,
  };
}

/** « l'essence, les pneus et les pressions » (conjonction de la langue). */
function partsList(parts: PitPart[], t: TFunction): string {
  const words = parts.map((p) => String(t(`live.pitPart.${p}`)));
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} ${String(t("live.pitPartAnd"))} ${words[words.length - 1]}`;
}

const partialPicker = new VariantPicker();

/**
 * Phrase d'un ordre passé à moitié (« essence et pneus faits, pressions pas passées »),
 * ou null s'il n'y a rien de passé (ou rien de manqué) : on garde alors « pas confirmé ».
 */
export function partialText(r: PitPartialReport, t: TFunction): string | null {
  if (!r.done.length || !r.missing.length) return null;
  const key = "live.pitCmdPartial";
  return partialPicker.pick(key, String(t(key, { done: partsList(r.done, t), missing: partsList(r.missing, t) })));
}

/** Comme `applyPitChanges`, avec le résultat : `ok` si le jeu a relu chaque réglage. */
export async function applyPitChangesResult(changes: PitChange[], t: TFunction): Promise<{ ok: boolean; text: string }> {
  // Valeurs d'avant, pour pouvoir annuler l'ordre à la voix.
  const before = await live.pitMenu().catch(() => [] as PitMenuItem[]);
  const spoken = changes;
  changes = expandGlobalTyres(changes, before);
  const undo: PitChange[] = [];
  for (const c of changes) {
    const it = before.find((m) => m.name === c.name);
    if (it && it.current !== c.index && !undo.some((u) => u.name === c.name))
      undo.push({ name: it.name, index: it.current, label: it.options[it.current] ?? "" });
  }
  lastUndo = undo;
  // Stop-and-go en attente : cet ordre-ci remplace ce qui était de côté (audit du 01/01, J-2).
  forgetDeferred(changes.map((c) => c.name));
  // Journal : chaque ligne écrite et la réponse du jeu (relu ✓ / non relu ✗ / erreur).
  const trace: string[] = [];
  const log = (ok: boolean) =>
    void appLog.write(ok ? "info" : "warn", "radio", `stand : ${ok ? "écrit" : "échec"} — ${trace.join(" ; ")}`).catch(() => {});
  for (const c of changes) {
    let err = "";
    const ok = await live.setPitMenuItem(c.name, c.index, c.label).catch((e) => {
      err = String(e?.message ?? e);
      return false;
    });
    trace.push(`${c.name.trim()} → ${c.label.trim()} ${ok ? "✓" : err ? `✗ (${err})` : "✗ (le jeu affiche autre chose)"}`);
    if (!ok) {
      // Écrit à moitié ? Le menu relu dit quelles lignes sont passées.
      const after = await live.pitMenu().catch(() => null);
      const report = after ? pitPartialReport(changes, after) : null;
      if (report) trace.push(`relu : ${report.lines.map((l) => `${l.name} ${l.ok ? "✓" : "✗"}`).join(", ")}`);
      else trace.push("menu non relu après l'échec");
      log(false);
      return { ok: false, text: (report && partialText(report, t)) || t("live.pitCmdNotConfirmed") };
    }
  }
  log(true);
  return { ok: true, text: t("live.pitCmdDone", { what: changesLabel(spoken, t) }) };
}

// ═══════════════════════════════════════════════════════════════════════════
// Ordre complet (« le plein, quatre mediums, pas de réparation ») → réglages
// ═══════════════════════════════════════════════════════════════════════════

/** Remarque à dire avec l'ordre (clé de traduction + variables). */
export interface PitNote {
  key: string;
  vars?: Record<string, string | number>;
}

export interface PitRequestPlan {
  changes: PitChange[];
  notes: PitNote[];
}

const COMPOUND_OPTION = COMPOUND;

/** Options numériques d'un élément (« No Change » exclu), triées. */
function numericOptions(item: PitMenuItem): { index: number; v: number; label: string }[] {
  return item.options
    .map((label, index) => ({ label, index, v: NO_CHANGE.test(label) ? null : leadingNumber(label) }))
    .filter((o): o is { label: string; index: number; v: number } => o.v != null)
    .sort((a, b) => a.v - b.v);
}

const change = (item: PitMenuItem, index: number): PitChange => ({ name: item.name, index, label: item.options[index] });

/**
 * Couverture (tours) après l'arrêt → remarque chiffrée. Même verdict que la fenêtre d'arrêt :
 * ni la réserve ni la marge de fin ne font annoncer « un arrêt de plus » (D-99, D-103).
 */
function rangeNote(after: number | null, perLap: number | null | undefined, ctx: PitCtx, full: boolean, unit: "l" | "pct"): PitNote | null {
  const left = ctx.lapsLeft;
  if (after == null || !perLap || perLap <= 0 || left == null || left <= 0) return null;
  const covered = after / perLap;
  const margin = ctx.finishMarginLaps ?? 0;
  const verdict = finishVerdict(covered, left, ctx.reserveLaps ?? 0, margin)?.kind;
  if (verdict === "ok") return { key: full ? "live.pitReqFullEnough" : "live.pitReqFinish" };
  if (full) {
    const hold = unit === "l" ? (after / left).toFixed(1) : ((after * 100) / left).toFixed(1);
    return { key: unit === "l" ? "live.pitReqFullShortL" : "live.pitReqFullShortPct", vars: { v: hold } };
  }
  if (verdict === "tight") return { key: "live.pitReqTight" };
  return { key: "live.pitReqShort", vars: { n: Math.floor(covered), m: Math.max(1, Math.ceil(left - margin - covered)) } };
}

/**
 * « Pas d'énergie » : rien à remettre. L'élément du jeu n'a pas toujours d'option
 * « aucun changement » (relevé : 101 niveaux de « 0% 0 laps » à « 100% … ») ; un niveau
 * visé au plus égal à l'énergie à bord ne remet rien, on prend le plus haut d'entre eux.
 */
function keepEnergy(ve: PitMenuItem, energyNow: number | null | undefined): PitChange | null {
  const nc = ve.options.findIndex((o) => NO_CHANGE.test(o));
  if (nc >= 0) return change(ve, nc);
  if (energyNow == null) return null;
  const below = energyOptions(ve)
    .filter((o) => o.frac <= energyNow + 1e-9)
    .sort((a, b) => b.frac - a.frac)[0];
  return below ? change(ve, below.index) : null;
}

/** Option prévue pour une ligne : celle de l'ordre en attente s'il la règle, sinon le menu. */
const plannedIndex = (item: PitMenuItem, ctx: PitCtx): number => ctx.pending?.find((c) => c.name === item.name)?.index ?? item.current;

/**
 * « Enlève 10 litres », « 10 % de moins » : le niveau prévu (ordre en attente, sinon menu)
 * moins la quantité, sans jamais descendre sous ce qu'il y aura à bord. Rien de prévu :
 * on le dit, sans rien régler (audit du 28/12, R-8).
 */
function planLess(order: Extract<NonNullable<PitOrder["fuel"]>, { kind: "less" }>, menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan): void {
  const nearest = <T extends { v: number }>(list: T[], target: number): T | null =>
    list.length ? list.reduce((a, b) => (Math.abs(b.v - target) < Math.abs(a.v - target) ? b : a)) : null;
  const ve = energyItem(menu);
  if (ve) {
    if (order.unit === "l") {
      out.notes.push({ key: "live.pitReqEnergyPct" });
      return;
    }
    const opts = energyOptions(ve).map((o) => ({ index: o.index, v: o.frac }));
    const base = opts.find((o) => o.index === plannedIndex(ve, ctx))?.v ?? null;
    const aboard = ctx.energyNow ?? 0;
    if (base == null || base <= aboard + 1e-9) {
      out.notes.push({ key: "live.pitReqNothingToRemove" });
      return;
    }
    const target = base - order.value / 100;
    if (target <= aboard) return planFuel({ kind: "none" }, menu, ctx, out);
    const pick = nearest(opts.filter((o) => o.v < base - 1e-9), target);
    if (!pick) {
      out.notes.push({ key: "live.pitCmdNoOption" });
      return;
    }
    out.changes.push(change(ve, pick.index));
    const r = rangeNote(pick.v, ctx.energyPerLap, ctx, false, "pct");
    if (r) out.notes.push(r);
    return;
  }
  const fuel = items(menu, /^fuel:?$/i)[0];
  if (!fuel) {
    out.notes.push({ key: "live.pitCmdNoItem" });
    return;
  }
  const relative = fuel.options.some((o) => /^\s*\+/.test(o));
  const nums = numericOptions(fuel);
  const now = ctx.fuelAtBox ?? ctx.fuelNow ?? 0;
  const base = nums.find((o) => o.index === plannedIndex(fuel, ctx))?.v ?? null;
  /** Litres que l'équipe mettrait aujourd'hui. */
  const added = base == null ? 0 : relative ? base : base - now;
  if (base == null || added <= 0.5) {
    out.notes.push({ key: "live.pitReqNothingToRemove" });
    return;
  }
  const less = order.unit === "l" ? order.value : ctx.capacityL ? (order.value / 100) * ctx.capacityL : null;
  if (less == null) {
    out.notes.push({ key: "live.pitCmdNoData" });
    return;
  }
  if (added - less <= 0.5) return planFuel({ kind: "none" }, menu, ctx, out);
  const pick = nearest(nums.filter((o) => o.v < base - 1e-9), base - less);
  if (!pick) {
    out.notes.push({ key: "live.pitCmdNoOption" });
    return;
  }
  out.changes.push(change(fuel, pick.index));
  const r = rangeNote(relative ? now + pick.v : Math.max(pick.v, now), ctx.fuelPerLap, ctx, false, "l");
  if (r) out.notes.push(r);
}

/** Ligne d'essence ou d'énergie réglée par l'ordre qui attend, avec son unité. */
export function pendingFuel(pending: readonly PitChange[] | undefined): { change: PitChange; unit: "l" | "pct" } | null {
  const c = pending?.find((p) => pitPartOf(p.name) === "fuel" && !/ratio/i.test(p.name));
  return c ? { change: c, unit: /energy/i.test(c.name) ? "pct" : "l" } : null;
}

/**
 * « Rajoute 10 litres », « 10 % de plus » : la quantité de l'ordre qui attend, plus celle-ci
 * (audit du 31/12, R-4). Pas d'essence dans l'ordre : la quantité dite, comme avant.
 */
function planMore(order: Extract<NonNullable<PitOrder["fuel"]>, { kind: "more" }>, menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan): void {
  const alone = order.unit === "l" ? ({ kind: "litres", value: order.value } as const) : ({ kind: "pct", value: order.value } as const);
  const ve = energyItem(menu);
  const item = ve ?? items(menu, /^fuel:?$/i)[0];
  const index = ctx.pending?.find((c) => c.name === item?.name)?.index;
  if (!item || index == null) return planFuel(alone, menu, ctx, out);
  if (ve) {
    if (order.unit === "l") return planFuel(alone, menu, ctx, out);
    const level = Math.max(energyOptions(ve).find((o) => o.index === index)?.frac ?? 0, ctx.energyNow ?? 0);
    return planFuel({ kind: "pct", value: Math.min(100, level * 100 + order.value) }, menu, ctx, out);
  }
  const more = order.unit === "l" ? order.value : ctx.capacityL ? (order.value / 100) * ctx.capacityL : null;
  if (more == null) {
    out.notes.push({ key: "live.pitCmdNoData" });
    return;
  }
  const v = numericOptions(item).find((o) => o.index === index)?.v ?? 0;
  const now = ctx.fuelAtBox ?? ctx.fuelNow ?? 0;
  const added = item.options.some((o) => /^\s*\+/.test(o)) ? v : Math.max(0, v - now);
  planFuel({ kind: "litres", value: added + more }, menu, ctx, out);
}

/**
 * « La moitié suffit » : la moitié de ce que règle l'ordre en attente (D-140). Énergie : la
 * moitié du niveau visé. Essence : la moitié des litres à mettre, pas de ce qui reste à bord.
 */
function planHalf(menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan): void {
  const ve = energyItem(menu);
  const item = ve ?? items(menu, /^fuel:?$/i)[0];
  const index = ctx.pending?.find((c) => c.name === item?.name)?.index;
  if (!item || index == null) {
    out.notes.push({ key: "live.pitCmdNoData" });
    return;
  }
  if (ve) {
    const level = energyOptions(ve).find((o) => o.index === index)?.frac ?? 0;
    return planFuel({ kind: "pct", value: Math.round(level * 50) }, menu, ctx, out);
  }
  const v = numericOptions(item).find((o) => o.index === index)?.v ?? 0;
  const added = item.options.some((o) => /^\s*\+/.test(o)) ? v : Math.max(0, v - (ctx.fuelAtBox ?? ctx.fuelNow ?? 0));
  planFuel({ kind: "litres", value: Math.round(added / 2) }, menu, ctx, out);
}

function planFuel(order: NonNullable<PitOrder["fuel"]>, menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan): void {
  if (order.kind === "half") return planHalf(menu, ctx, out);
  if (order.kind === "less") return planLess(order, menu, ctx, out);
  if (order.kind === "more") return planMore(order, menu, ctx, out);
  const ve = energyItem(menu);
  if (ve) {
    // Voiture à énergie virtuelle : le stand se règle en % d'énergie (niveau visé).
    if (order.kind === "litres") {
      out.notes.push({ key: "live.pitReqEnergyPct" });
      return;
    }
    const opts = energyOptions(ve);
    if (order.kind === "none") {
      const keep = keepEnergy(ve, ctx.energyNow);
      if (keep) out.changes.push(keep);
      else out.notes.push({ key: ctx.energyNow == null ? "live.pitCmdNoData" : "live.pitCmdNoOption" });
      const r = rangeNote(ctx.energyNow ?? null, ctx.energyPerLap, ctx, false, "pct");
      if (r && r.key === "live.pitReqShort") out.notes.push(r);
      return;
    }
    let need: number | null = null;
    if (order.kind === "full") need = 1;
    else if (order.kind === "pct") need = order.value / 100;
    else if (order.kind === "laps") need = ctx.energyPerLap ? Math.min(1, order.value * ctx.energyPerLap) : null;
    else if (order.kind === "end") need = ctx.energyNeed ?? null;
    if (need == null) {
      out.notes.push({ key: "live.pitCmdNoData" });
      return;
    }
    if (order.kind === "end" && ctx.energyNow != null && need <= ctx.energyNow) {
      const keep = keepEnergy(ve, ctx.energyNow);
      if (keep) out.changes.push(keep);
      out.notes.push({ key: "live.pitReqNothingToAdd" });
      return;
    }
    const o = chooseEnergy(opts, need);
    if (!o) {
      out.notes.push({ key: "live.pitCmdNoOption" });
      return;
    }
    out.changes.push(change(ve, o.index));
    // Un niveau visé sous l'énergie à bord n'en retire pas.
    const level = opts.find((x) => x.index === o.index)?.frac ?? null;
    const after = level != null ? Math.max(level, ctx.energyNow ?? 0) : null;
    const r = rangeNote(after, ctx.energyPerLap, ctx, order.kind === "full", "pct");
    if (r) out.notes.push(r);
    return;
  }
  const fuel = items(menu, /^fuel:?$/i)[0];
  if (!fuel) {
    out.notes.push({ key: "live.pitCmdNoItem" });
    return;
  }
  const relative = fuel.options.some((o) => /^\s*\+/.test(o));
  const nums = numericOptions(fuel);
  // Niveau de référence : l'essence à l'arrivée au box, pas celle d'aujourd'hui.
  const now = ctx.fuelAtBox ?? ctx.fuelNow ?? 0;
  if (!nums.length) {
    out.notes.push({ key: "live.pitCmdNoOption" });
    return;
  }
  /** Litres dans le réservoir après l'arrêt pour une option. */
  const afterOf = (v: number) => (relative ? now + v : Math.max(v, now));
  if (order.kind === "full") {
    const top = nums[nums.length - 1];
    out.changes.push(change(fuel, top.index));
    const r = rangeNote(ctx.capacityL ?? afterOf(top.v), ctx.fuelPerLap, ctx, true, "l");
    if (r) out.notes.push(r);
    return;
  }
  /** Pas d'essence à l'arrêt ; faux si le menu ne sait pas le faire (et c'est dit). */
  const keepFuel = (): boolean => {
    const nc = fuel.options.findIndex((o) => NO_CHANGE.test(o));
    // Menu absolu (relevé LMP2 : « 5l/0 laps » … « 75l/12 laps », niveau total visé) : le
    // niveau le plus haut sans dépasser le bord, pour ne jamais demander de vidange.
    const zero = relative
      ? nums.find((x) => x.v <= 0)
      : [...nums].reverse().find((x) => x.v <= now + 0.5);
    if (nc >= 0) out.changes.push(change(fuel, nc));
    else if (zero) out.changes.push(change(fuel, zero.index));
    else {
      // Le menu ne descend pas assez bas : on ne règle pas une quantité au hasard.
      out.notes.push({ key: "live.pitReqFuelFloor", vars: { n: Math.round(nums[0].v) } });
      return false;
    }
    return true;
  };
  if (order.kind === "none") {
    if (!keepFuel()) return;
    const r = rangeNote(now, ctx.fuelPerLap, ctx, false, "l");
    if (r && r.key === "live.pitReqShort") out.notes.push(r);
    return;
  }
  let add: number | null = null;
  if (order.kind === "litres") add = order.value;
  else if (order.kind === "pct") add = ctx.capacityL ? Math.max(0, (order.value / 100) * ctx.capacityL - now) : null;
  else if (order.kind === "laps") add = ctx.fuelPerLap ? Math.max(0, order.value * ctx.fuelPerLap - now) : null;
  else if (order.kind === "end") add = ctx.fuelNeedL ?? null;
  if (add == null) {
    out.notes.push({ key: "live.pitCmdNoData" });
    return;
  }
  if (add <= 0.5 && order.kind !== "litres") {
    // Déjà à bord de quoi faire ce qui est demandé (« pour 5 tours ») : pas d'essence. « Tu as
    // de quoi finir » seulement si les tours qui restent sont couverts, réserve comprise.
    if (!keepFuel()) return;
    const r = order.kind === "end" ? null : rangeNote(now, ctx.fuelPerLap, ctx, false, "l");
    if (order.kind === "end" || r?.key === "live.pitReqFinish") out.notes.push({ key: "live.pitReqNothingToAdd" });
    else if (r) out.notes.push(r);
    return;
  }
  const pick = atLeast(fuel, relative ? add : add + now);
  if (!pick) {
    out.notes.push({ key: "live.pitCmdNoOption" });
    return;
  }
  out.changes.push(pick);
  const v = leadingNumber(pick.label);
  const r = rangeNote(v != null ? afterOf(v) : null, ctx.fuelPerLap, ctx, false, "l");
  if (r) out.notes.push(r);
}

function planTyres(order: NonNullable<PitOrder["tyres"]>, menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan): void {
  if (order.kind === "change" && (order.wheels?.length || order.axle === "left" || order.axle === "right")) {
    const wheels = order.wheels?.length ? order.wheels : SET_WHEELS[order.axle as "left" | "right"];
    const re = compoundMatcher(order, ctx);
    if (order.compound && order.compound !== "dry" && re && !menu.some((m) => /tire|tyre|pneu/i.test(m.name) && m.options.some((x) => re.test(x)))) {
      out.notes.push({ key: `live.pitReqNo${COMPOUND_KEY[order.compound]}` });
      return;
    }
    const p = planWheels(menu, wheels, re);
    if ("error" in p) out.notes.push({ key: p.error === "noItem" ? "live.pitReqNoWheels" : "live.pitCmdNoOption" });
    else out.changes.push(...p.changes);
    if (ctx.newTyres != null && ctx.newTyres < wheels.length) out.notes.push({ key: "live.pitReqTyreStock", vars: { n: ctx.newTyres } });
    return;
  }
  const list = tyreItems(menu, order.kind === "keep" ? "all" : (order.axle as "all" | "front" | "rear"));
  if (!list.length) {
    out.notes.push({ key: "live.pitCmdNoItem" });
    return;
  }
  if (order.kind === "keep") {
    for (const m of list) {
      const c = optionMatching(m, NO_CHANGE);
      if (c) out.changes.push(c);
    }
    return;
  }
  const re = compoundMatcher(order, ctx);
  if (order.compound && order.compound !== "dry" && !list.some((m) => m.options.some((o) => re!.test(o)))) {
    out.notes.push({ key: `live.pitReqNo${COMPOUND_KEY[order.compound]}` });
    return;
  }
  for (const m of list) {
    const c = tyreOption(m, re);
    if (c) out.changes.push(c);
  }
  // Stock de pneus neufs (écran de gestion des pneus) : prévenir s'il en manque.
  const want = order.axle === "all" ? 4 : 2;
  if (ctx.newTyres != null && ctx.newTyres < want) out.notes.push({ key: "live.pitReqTyreStock", vars: { n: ctx.newTyres } });
}

/** Gomme visée par un ordre de pneus (sinon celle montée). */
function compoundMatcher(order: NonNullable<PitOrder["tyres"]>, ctx: PitCtx): Matcher | null {
  const mounted = mountedCompound(ctx.compound);
  if (order.compound === "dry") return mounted && mounted !== WET ? mounted : COMPOUND_OPTION.medium;
  if (order.compound) return COMPOUND_OPTION[order.compound];
  return mounted;
}

// ── Pressions des pneus ──────────────────────────────────────────────────────

const ALL_WHEELS: Wheel[] = ["fl", "fr", "rl", "rr"];
const KPA: Record<PressUnit, number> = { kpa: 1, bar: 100, psi: 6.894757 };

/** Pression convertie d'une unité à l'autre (passage par le kPa). */
export function convertPressure(v: number, from: PressUnit, to: PressUnit): number {
  return (v * KPA[from]) / KPA[to];
}

/** Unité affichée par une ligne de pression du menu, déduite de la grandeur de ses options. */
export function menuPressUnit(item: PitMenuItem): PressUnit {
  const vs = rankedOptions(item).map((o) => o.v);
  return pressUnitOf(vs.length ? vs[Math.floor(vs.length / 2)] : 100);
}

/** Écart entre deux options voisines (le cran), 1 par défaut. */
function pressStep(item: PitMenuItem): number {
  const vs = rankedOptions(item).map((o) => o.v);
  let step = Infinity;
  for (let i = 1; i < vs.length; i++) if (vs[i] - vs[i - 1] > 1e-9) step = Math.min(step, vs[i] - vs[i - 1]);
  return Number.isFinite(step) ? step : 1;
}

/** Valeur dite d'une option de pression (« 137 (+1) » → « 137 »). */
const pressText = (label: string) => label.replace(/\(.*?\)/g, "").trim();

/**
 * Roues regroupées pour la relecture : les quatre si toutes ont la même valeur, sinon
 * par essieu quand les deux roues l'ont, sinon roue par roue.
 */
function pressGroups(vals: Map<Wheel, string>): { wheels: Wheel[]; v: string }[] {
  const all = ALL_WHEELS.filter((w) => vals.has(w));
  if (all.length === 4 && new Set(all.map((w) => vals.get(w))).size === 1) return [{ wheels: ALL_WHEELS, v: vals.get("fl")! }];
  const out: { wheels: Wheel[]; v: string }[] = [];
  for (const axle of [SET_WHEELS.front, SET_WHEELS.rear]) {
    const [a, b] = axle;
    if (vals.has(a) && vals.has(b) && vals.get(a) === vals.get(b)) out.push({ wheels: axle, v: vals.get(a)! });
    else for (const w of axle) if (vals.has(w)) out.push({ wheels: [w], v: vals.get(w)! });
  }
  return out;
}

const PRESS_WHEEL_KEY: Record<Wheel, string> = { fl: "FL", fr: "FR", rl: "RL", rr: "RR" };

/** Groupe de roues → clé de « ce qu'on règle » (`live.pressWhat.*`). */
function pressWhat(ws: Wheel[], t: TFunction): string {
  if (ws.length === 4) return t("live.pressWhat.all");
  if (ws.length === 2 && ws.every((w) => SET_WHEELS.front.includes(w))) return t("live.pressWhat.front");
  if (ws.length === 2 && ws.every((w) => SET_WHEELS.rear.includes(w))) return t("live.pressWhat.rear");
  return ws.map((w) => t(`live.pressWhat.${w}`)).join(", ");
}

const pressPicker = new VariantPicker();

/** Relecture d'un groupe : « pressions avant à 165 », « avant gauche à 170 ». */
function pressLabel(g: { wheels: Wheel[]; v: string }, t: TFunction): string {
  const key =
    g.wheels.length === 4
      ? "live.pitPressAll"
      : g.wheels.length === 2
        ? g.wheels[0] === "fl"
          ? "live.pitPressFront"
          : "live.pitPressRear"
        : "live.pitPressWheel";
  const vars = { v: g.v, wheel: t(`live.pitSayAt${PRESS_WHEEL_KEY[g.wheels[0]]}`) };
  return pressPicker.pick(key, String(t(key, vars)));
}

/**
 * Ordre de pressions → lignes du menu (une par roue, quatre au plus) + remarques. Valeur
 * dite convertie dans l'unité du menu (déduite de la grandeur de ses options), option la
 * plus proche ; écart en crans (ou chiffré dans une unité, ramené en crans).
 */
export function planPressure(o: AdjustOrder, menu: PitMenuItem[], out: PitRequestPlan, t: TFunction): void {
  const ws = o.wheels?.length ? o.wheels : ALL_WHEELS;
  const found = ws.map((w) => [w, pressureItem(menu, w)] as const);
  const missing = found.filter(([, it]) => !it).map(([w]) => w);
  if (missing.length) {
    for (const g of pressGroups(new Map(missing.map((w) => [w, ""] as const))))
      out.notes.push({ key: "live.pitPressNoItem", vars: { what: pressWhat(g.wheels, t) } });
  }
  const set = new Map<Wheel, string>();
  const changes = new Map<Wheel, PitChange>();
  const atMax = new Map<Wheel, string>();
  const atMin = new Map<Wheel, string>();
  const same = new Map<Wheel, string>();
  let noData = false;
  for (const [w, it] of found) {
    if (!it) continue;
    const unit = menuPressUnit(it);
    let ord: AdjustOrder;
    if (o.value != null) ord = { part: "pressure", value: convertPressure(o.value, o.unit ?? pressUnitOf(o.value), unit) };
    else if (o.delta != null && o.unit && o.dir)
      ord = { part: "pressure", dir: o.dir, steps: Math.max(1, Math.round(convertPressure(o.delta, o.unit, unit) / pressStep(it))) };
    else ord = { part: "pressure", dir: o.dir, steps: o.steps };
    const r = planAdjust(it, ord);
    const cur = pressText(it.options[it.current] ?? "");
    if ("change" in r) {
      changes.set(w, r.change);
      set.set(w, pressText(r.change.label));
    } else if (r.error === "limit") (o.dir === 1 ? atMax : atMin).set(w, "");
    else if (r.error === "same") same.set(w, cur);
    else if (r.error === "noData") noData = true;
    else out.notes.push({ key: "live.pitPressNoItem", vars: { what: pressWhat([w], t) } });
  }
  for (const g of pressGroups(set)) {
    const label = pressLabel(g, t);
    for (const w of g.wheels) out.changes.push({ ...changes.get(w)!, label });
  }
  for (const g of pressGroups(atMax)) out.notes.push({ key: "live.pitPressMax", vars: { what: pressWhat(g.wheels, t) } });
  for (const g of pressGroups(atMin)) out.notes.push({ key: "live.pitPressMin", vars: { what: pressWhat(g.wheels, t) } });
  for (const g of pressGroups(same)) out.notes.push({ key: "live.pitPressSame", vars: { what: pressWhat(g.wheels, t), v: g.v } });
  if (noData) out.notes.push({ key: "live.pitCmdNoData" });
}

/** Réglages à crans d'un ordre → réglages + remarques. */
function planAdjusts(list: AdjustOrder[], menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan, t: TFunction): void {
  for (const o of list) {
    if (o.part === "pressure") {
      planPressure(o, menu, out, t);
      continue;
    }
    const what = t(`live.adjPart.${o.part}`);
    const its = adjustItems(menu, o.part);
    if (!its.length) {
      out.notes.push({ key: "live.pitAdjNoItem", vars: { what } });
      continue;
    }
    for (const it of its) {
      const r = planAdjust(it, o, ctx);
      const name = its.length > 1 ? t(`live.adjPart.${/rear|^r\b/i.test(it.name) || it.pmc === PMC.ductRear ? "ductsRear" : "ductsFront"}`) : what;
      if ("change" in r) out.changes.push({ ...r.change, label: `${name} ${r.change.label.trim()}` });
      else if (r.error === "limit") out.notes.push({ key: o.dir === 1 ? "live.pitAdjMax" : "live.pitAdjMin", vars: { what: name } });
      else if (r.error === "same") out.notes.push({ key: "live.pitAdjSame", vars: { what: name, v: (it.options[it.current] ?? "").trim() } });
      else if (r.error === "noData") out.notes.push({ key: o.part === "ratio" ? "live.pitAdjNoRatio" : "live.pitCmdNoData" });
      else out.notes.push({ key: "live.pitAdjNoItem", vars: { what } });
    }
  }
}

/** Travail demandé par le menu : litres, énergie remise (0-1), roues changées, réparation. */
export interface StopWork {
  litres: number | null;
  energy: number | null;
  tyres: number;
  repair: boolean;
}

/** Ce que le menu (tel qu'il est réglé) fait faire à l'équipe. */
export function stopWork(menu: PitMenuItem[], ctx: PitCtx): StopWork {
  const cur = (m: PitMenuItem) => m.options[m.current] ?? "";
  const out: StopWork = { litres: null, energy: null, tyres: 0, repair: false };
  const fuel = items(menu, /^fuel:?$/i)[0];
  if (fuel) {
    const v = NO_CHANGE.test(cur(fuel)) ? 0 : leadingNumber(cur(fuel));
    const relative = fuel.options.some((o) => /^\s*\+/.test(o));
    if (v != null) out.litres = relative ? Math.max(0, v) : Math.max(0, v - (ctx.fuelAtBox ?? ctx.fuelNow ?? v));
  }
  const ve = energyItem(menu);
  if (ve) {
    const o = energyOptions(ve).find((x) => x.index === ve.current);
    if (NO_CHANGE.test(cur(ve))) out.energy = 0;
    else if (o && ctx.energyNow != null) out.energy = Math.max(0, o.frac - ctx.energyNow);
  }
  const tyres = menu.filter((m) => /tire|tyre|pneu/i.test(m.name) && !/press/i.test(m.name));
  const global = tyres.find((m) => /^(tires|tyres):?$/i.test(m.name.trim()));
  // Ligne globale qui monte un train : 4 pneus. Sinon (aucun changement, mixte) ce sont
  // les lignes par roue ou par essieu qui comptent (« l'avant seulement »).
  if (global && isTyreFit(cur(global)) && !MIXED.test(cur(global))) out.tyres = 4;
  else {
    const wheels = tyres.filter((m) => /^(fl|fr|rl|rr)\b/i.test(m.name.trim()));
    const axles = tyres.filter((m) => m !== global && /^(f|r|front|rear)\b/i.test(m.name.trim()));
    out.tyres = wheels.length ? wheels.filter((m) => isTyreFit(cur(m))).length : axles.filter((m) => isTyreFit(cur(m))).length * 2;
  }
  const dmg = items(menu, /damage|repair/i)[0];
  out.repair = !!dmg && (REPAIR_ALL.test(cur(dmg)) || REPAIR_BODY.test(cur(dmg)));
  return out;
}

/** Copie du menu avec les réglages appliqués. */
function withChanges(menu: PitMenuItem[], changes: PitChange[]): PitMenuItem[] {
  return menu.map((m) => {
    const c = changes.find((x) => x.name === m.name);
    return c ? { ...m, current: c.index } : m;
  });
}

/**
 * Durée de l'arrêt immobile après l'ordre, et écart avec le menu actuel, d'après les
 * règles du jeu pour la voiture (débits, temps de changement des pneus). Pas de
 * remarque si une réparation est prévue (sa durée dépend des dégâts) ou sans règles.
 */
export function stopTimeNote(menu: PitMenuItem[], changes: PitChange[], ctx: PitCtx): PitNote | null {
  const r = ctx.stopRules;
  if (!r || !changes.length) return null;
  const after = stopWork(withChanges(menu, changes), ctx);
  if (after.repair) return null;
  const sAfter = rulesStop(r, after.litres, after.tyres, after.energy);
  if (!(sAfter > 0)) return null;
  const before = stopWork(menu, ctx);
  const s = Math.round(sAfter);
  if (!before.repair) {
    const d = Math.round(sAfter - rulesStop(r, before.litres, before.tyres, before.energy));
    if (d >= 1) return { key: "live.pitReqStopMore", vars: { s, d } };
    if (d <= -1) return { key: "live.pitReqStopLess", vars: { s, d: -d } };
  }
  return { key: "live.pitReqStopTime", vars: { s } };
}

/** Ordre complet → réglages du menu + remarques (aucune écriture). */
export function planPitRequest(order: PitOrder, menu: PitMenuItem[], ctx: PitCtx, t: TFunction): PitRequestPlan {
  const out: PitRequestPlan = { changes: [], notes: [] };
  if (order.fuel) planFuel(order.fuel, menu, ctx, out);
  if (order.tyres) planTyres(order.tyres, menu, ctx, out);
  if (order.adjust?.length) planAdjusts(order.adjust, menu, ctx, out, t);
  const simple: PitCmd[] = [];
  if (order.repair) simple.push(order.repair === "all" ? "pitRepairAll" : order.repair === "body" ? "pitRepairBody" : "pitRepairNone");
  if (order.penalty) simple.push("pitServePenalty");
  for (const cmd of simple) {
    const p = planPitCommand(cmd, menu, ctx);
    if ("error" in p) {
      if (p.error === "noOption") traceNoOption(cmd, menu);
      out.notes.push({ key: p.error === "noItem" ? "live.pitCmdNoItem" : nothingToRepair(cmd, menu) ? "live.pitRepairNothing" : "live.pitCmdNoOption" });
    } else {
      out.changes.push(...p.changes);
      if (p.note) out.notes.push({ key: p.note });
    }
  }
  // Un élément réglé deux fois : la dernière valeur l'emporte.
  const seen = new Map<string, PitChange>();
  for (const c of out.changes) seen.set(c.name, c);
  out.changes = [...seen.values()];
  // Durée d'arrêt plus dite à la relecture (demande du pilote, 2026-12-09 : inutile et
  // jugée fausse). `stopTimeNote` reste disponible pour les tests et un usage futur.
  return out;
}

const notePicker = new VariantPicker();

/**
 * Remarques → une phrase (doublons retirés). Une remarque à variantes (« A | B ») est dite
 * sous une seule formulation, en rotation : la phrase entière n'est pas découpée plus loin.
 */
export function notesText(notes: PitNote[], t: TFunction): string {
  const seen = new Map<string, PitNote>();
  for (const n of notes) seen.set(`${n.key}|${JSON.stringify(n.vars ?? {})}`, n);
  return [...new Set([...seen.values()].map((n) => notePicker.pick(n.key, String(t(n.key, n.vars ?? {})))))].join(". ");
}

/**
 * Le joueur ne conduit pas sa voiture (champ `control` du jeu : 1 IA locale, 2 coéquipier
 * en relais, 3 replay ; 0 = joueur local) : le menu des stands appartient à celui qui
 * conduit, l'app n'y écrit rien. Inconnu → on considère que le joueur conduit.
 */
export function notAtWheel(data: LiveData | null | undefined): boolean {
  const me = data?.standings?.find((s) => s.is_player);
  return !!me && !playerAtWheel(me.control);
}

const wheelPicker = new VariantPicker();
/** « Ce n'est pas toi au volant, je ne touche pas au menu » (variantes). */
export function notAtWheelText(t: TFunction): string {
  return wheelPicker.pick("live.pitCmdNotAtWheel", String(t("live.pitCmdNotAtWheel")));
}

/** Ordre déjà structuré (secours IA) : lecture du menu, garde-fous, plan. */
export async function preparePitOrderFrom(
  order: PitOrder,
  data: LiveData | null,
  norm: string,
  t: TFunction,
  o: { allowed: boolean; reserveLaps: number; lang?: string; pending?: PitChange[]; amend?: boolean },
): Promise<{ text: string; changes?: PitChange[]; notes?: string }> {
  let menu: PitMenuItem[];
  try {
    menu = await live.pitMenu();
  } catch {
    return { text: t("live.pitCmdNoGame") };
  }
  if (!o.allowed) return { text: t("live.pitCmdWritesOff") };
  if (notAtWheel(data)) return { text: notAtWheelText(t) };
  return preparePitRequest(order, menu, data, norm, t, o);
}

async function preparePitRequest(
  order: PitOrder | null,
  menu: PitMenuItem[],
  data: LiveData | null,
  norm: string,
  t: TFunction,
  o: { reserveLaps: number; lang?: string; pending?: PitChange[]; amend?: boolean },
): Promise<{ text: string; changes?: PitChange[]; notes?: string }> {
  if (!order) return { text: t("live.pitCmdNoOption") };
  // « Change 2 pneus » : quatre roues changées en silence serait faux ; on demande lesquels.
  if (order.tyres?.axleUnclear) return { text: t("live.pitReqWhichAxle") };
  const boxAck = order.box ? t("live.pitReqBoxAck") : "";
  if (!orderSize(order)) {
    // « Je rentre » seul : accusé + programme du stand.
    return { text: [boxAck, describeMenu(menu, t)].filter(Boolean).join(". ") };
  }
  const plan = planPitRequest(order, menu, { ...pitCtxFrom(data, norm, o.reserveLaps), pending: o.pending }, t);
  plan.notes.push(...unclearNotes(order, norm, o.lang, t));
  const notes = [boxAck, notesText(plan.notes, t)].filter(Boolean).join(". ");
  if (!plan.changes.length) return { text: notes || t("live.pitCmdNoOption") };
  // « Enlève 10 litres », « rajoute 10 litres », « 35 en fait » corrigent l'ordre en attente : ses autres réglages restent.
  const kept = o.amend || order.fuel?.kind === "less" || order.fuel?.kind === "more" ? (o.pending ?? []).filter((p) => !plan.changes.some((c) => c.name === p.name) && !(order.tyres && pitPartOf(p.name) === "tyres")) : stillPending(plan.changes, norm, o);
  return { text: "", changes: [...plan.changes, ...kept], notes };
}

/**
 * « Prépare le prochain arrêt » : l'arrêt suivant de la feuille de relais (page
 * Stratégie), d'après le nombre d'arrêts déjà faits dans la course.
 */
function prepareNextStop(menu: PitMenuItem[], data: LiveData | null, t: TFunction): { text: string; changes?: PitChange[]; notes?: string } {
  const saved = loadPlannedStops();
  if (!saved || !saved.stops.length) return { text: t("live.pitNextNoPlan") };
  const done = data?.player?.num_pitstops ?? 0;
  if (done >= saved.stops.length) return { text: t("live.pitNextNone") };
  const stop = saved.stops[done];
  const plan = planStop(menu, stop, data?.telemetry?.fuel ?? null);
  const notes = [t("live.pitNextStopN", { n: done + 1, total: saved.stops.length })];
  if (plan.missing.length) notes.push(t("live.pitNextMissing", { what: plan.missing.map((x) => t(`strategy.stopPart.${x}`)).join(", ") }));
  if (!plan.changes.length) return { text: notes.join(". ") };
  return { text: "", changes: plan.changes, notes: notes.join(". ") };
}
