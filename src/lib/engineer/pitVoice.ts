/**
 * Menu des stands piloté à la voix (« plein jusqu'à la fin », « quatre pneus »,
 * « répare tout »…).
 *
 * Planification **pure** (`planPitCommand`) : à partir du menu lu dans le jeu,
 * on choisit l'élément et l'option à régler, sans rien écrire. L'exécution
 * (`runPitCommand`) n'écrit que si l'utilisateur a autorisé les écritures dans le
 * jeu (Configuration), une option à la fois, chacune relue par le jeu.
 *
 * Les libellés du menu viennent du jeu et changent d'une voiture à l'autre
 * (« TIRES: », « F TIRES: », « FL TIRE: », « VIRTUAL ENERGY: »…) : on les
 * reconnaît par motifs, sans dépendre d'une liste figée. Une commande qui ne
 * trouve pas son élément répond « pas trouvé » plutôt que de régler autre chose.
 */

import type { TFunction } from "i18next";
import { live, type LiveData, type PitMenuItem } from "@/lib/api";
import { chooseEnergy, energyItem, energyNeed, energyOptions } from "@/lib/pitMenu";
import { computeStrategy } from "@/lib/strategy";
import { energyPerLap } from "./answers";
import { dropCorrections, orderSize, parsePitOrder, type PitOrder } from "./pitRequest";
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
  | "pitWet"
  | "pitDry"
  | "pitRepairAll"
  | "pitRepairBody"
  | "pitRepairNone"
  | "pitServePenalty"
  | "pitUndo"
  | "pitOrder"
  | "pitPlan";

export const PIT_CMDS = new Set<string>([
  "pitFuelEnd",
  "pitFuelAdd",
  "pitEnergy",
  "pitTyresAll",
  "pitTyresNone",
  "pitTyresFront",
  "pitTyresRear",
  "pitWet",
  "pitDry",
  "pitRepairAll",
  "pitRepairBody",
  "pitRepairNone",
  "pitServePenalty",
  "pitUndo",
  "pitOrder",
  "pitPlan",
]);

export interface PitChange {
  name: string;
  index: number;
  label: string;
}

export type PitPlan = { changes: PitChange[] } | { error: "noItem" | "noOption" | "noData" };

export interface PitCtx {
  /** Litres à embarquer pour finir (marge comprise), si connu. */
  fuelNeedL?: number | null;
  /** Niveau d'énergie virtuelle visé pour finir (0-1), si connu. */
  energyNeed?: number | null;
  /** Carburant à bord (L). */
  fuelNow?: number | null;
  /** Nombre cité (litres, pourcentage). */
  amount?: number | null;
  /** Gomme montée (avant), pour « quatre pneus » sans gomme précisée. */
  compound?: string;
  /** Capacité du réservoir (L), conso (L/tour), énergie (0-1) et conso d'énergie par tour. */
  capacityL?: number | null;
  fuelPerLap?: number | null;
  energyNow?: number | null;
  energyPerLap?: number | null;
  /** Tours restants (séance) et réserve voulue. */
  lapsLeft?: number | null;
  reserveLaps?: number;
  /** Pneus neufs restants (écran de gestion des pneus), si connus. */
  newTyres?: number | null;
  /** Règles de durée d'arrêt de la voiture (écran des stands du jeu), si connues. */
  stopRules?: RestPitRules | null;
}

// Options du menu : traduites dans la langue du jeu → `pitMenuText.ts`.
const WET = COMPOUND.wet;

const items = (menu: PitMenuItem[], re: RegExp) => menu.filter((m) => re.test(m.name));

/** Nombre en tête d'un libellé (« 75l/37 laps » → 75, « + 20.0L » → 20). */
export function leadingNumber(text: string): number | null {
  const m = /([+-]?\s*\d+(?:[.,]\d+)?)/.exec(text);
  return m ? Number(m[1].replace(/\s/g, "").replace(",", ".")) : null;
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
      const target = relative ? ctx.fuelNeedL : ctx.fuelNeedL + (ctx.fuelNow ?? 0);
      return done([atLeast(fuel, target)]);
    }
    case "pitFuelAdd": {
      const fuel = items(menu, /^fuel:?$/i)[0];
      if (!fuel) return { error: "noItem" };
      if (ctx.amount == null) return { error: "noData" };
      const relative = fuel.options.some((o) => /^\s*\+/.test(o));
      return done([atLeast(fuel, relative ? ctx.amount : ctx.amount + (ctx.fuelNow ?? 0))]);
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
      const dmg = items(menu, /damage|repair|dégâts|reparation/i)[0];
      if (!dmg) return { error: "noItem" };
      const re = cmd === "pitRepairAll" ? REPAIR_ALL : cmd === "pitRepairBody" ? REPAIR_BODY : REPAIR_NONE;
      return done([optionMatching(dmg, re)]);
    }
    case "pitServePenalty": {
      const pen = items(menu, /stop\/go|stop-go|penalt/i)[0];
      if (!pen) return { error: "noItem" };
      return done([optionMatching(pen, YES)]);
    }
    case "pitPlan":
    case "pitUndo":
    case "pitOrder":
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
export function amountFrom(norm: string): number | null {
  const m = / (\d{1,3}(?:[.,]\d+)?) ?(?:l|litres?|liters?|litri|liter|%|pour ?cent|percent|por ?ciento|prozent|per ?cento)? /.exec(` ${norm} `);
  return m ? Number(m[1].replace(",", ".")) : null;
}

/** Contexte chiffré de l'arrêt calculé depuis les données live. */
export function pitCtxFrom(data: LiveData | null, norm: string, reserveLaps: number): PitCtx {
  const ctx: PitCtx = { amount: amountFrom(norm), reserveLaps };
  if (!data?.session || !data.player) return ctx;
  const tel = data.telemetry;
  ctx.fuelNow = tel?.fuel ?? null;
  ctx.compound = tel?.front_compound || undefined;
  ctx.capacityL = tel && tel.fuel_capacity > 0 ? tel.fuel_capacity : null;
  ctx.fuelPerLap = tel && tel.fuel_consumption > 0 ? tel.fuel_consumption : null;
  ctx.energyNow = data.extended?.virtual_energy ?? null;
  const stock = data.rest?.tires;
  ctx.newTyres = stock && stock.state === "fresh" && stock.data ? stock.data.new_tires : null;
  const pit = data.rest?.pit;
  ctx.stopRules = pit && pit.state === "fresh" && pit.data ? pit.data.pit_rules : null;
  const strat = computeStrategy(data.session, data.player, tel);
  const lapsLeft = strat?.sessionLapsLeft ?? null;
  ctx.lapsLeft = lapsLeft;
  if (tel && tel.fuel_consumption > 0 && lapsLeft != null) {
    ctx.fuelNeedL = Math.max(0, (lapsLeft + reserveLaps) * tel.fuel_consumption - tel.fuel);
  }
  const per = energyPerLap(data);
  ctx.energyPerLap = per;
  ctx.energyNeed = energyNeed(lapsLeft, per);
  return ctx;
}

/**
 * Exécute une commande du menu des stands et renvoie la réponse à dire.
 * `allowed` = écritures dans le jeu autorisées (Configuration).
 */
export async function runPitCommand(
  cmd: PitCmd,
  data: LiveData | null,
  norm: string,
  t: TFunction,
  o: { allowed: boolean; reserveLaps: number; lang?: string },
): Promise<string> {
  const r = await preparePitCommand(cmd, data, norm, t, o);
  if (!r.changes) return r.text;
  const done = await applyPitChanges(r.changes, t);
  return r.notes ? `${done}. ${r.notes}` : done;
}

/**
 * Pénalité reçue : met l'élément « pénalité » du menu sur « purger » s'il existe et
 * n'y est pas déjà. Vrai seulement si le jeu a relu le changement (rien à dire sinon).
 */
export async function servePenaltyInMenu(stopGo = false): Promise<boolean> {
  const menu = await live.pitMenu();
  const plan = planPitCommand("pitServePenalty", menu);
  if ("error" in plan) return false;
  const c = plan.changes[0];
  const item = menu.find((m) => m.name === c.name);
  if (!item || item.current === c.index) return false;
  const ok = (await live.setPitMenuItem(c.name, c.index).catch(() => false)) === true;
  // Stop-and-go : aucun service pendant la purge. Le reste de l'ordre (essence,
  // pneus…) est mis de côté puis remis pour l'arrêt suivant (`restoreDeferredMenu`).
  if (ok && stopGo) await deferMenuOrder(menu);
  return ok;
}

/** Ordre du menu mis de côté pendant un stop-and-go. */
let deferred: PitChange[] = [];

/** Éléments du menu à ne jamais vider (la purge elle-même, ratio, pilote). */
const KEEP_RX = /penal|ratio|driver|pilote/i;
/** Première option « aucun changement » d'un élément (ou « 0 L », « 0 % »). */
const NO_CHANGE_RX: Matcher = { test: (o) => NO_CHANGE.test(o) || /^\s*\+?\s*0(?:[.,]0+)?\s*(?:l|%)?\s*$/i.test(o) };

/** Remet chaque élément du menu sur « aucun changement », en gardant l'ordre de côté. */
export async function deferMenuOrder(menu: PitMenuItem[]): Promise<number> {
  deferred = [];
  for (const it of menu) {
    if (KEEP_RX.test(it.name) || it.current <= 0 || !NO_CHANGE_RX.test(it.options[0] ?? "")) continue;
    if ((await live.setPitMenuItem(it.name, 0).catch(() => false)) === true) {
      deferred.push({ name: it.name, index: it.current, label: it.options[it.current] ?? "" });
    }
  }
  return deferred.length;
}

/** Un ordre est-il mis de côté (stop-and-go en attente de purge) ? */
export function hasDeferredMenu(): boolean {
  return deferred.length > 0;
}

/** Pénalité purgée : l'ordre mis de côté revient au menu. Vrai si tout est relu. */
export async function restoreDeferredMenu(): Promise<boolean> {
  const todo = deferred;
  deferred = [];
  let ok = todo.length > 0;
  for (const c of todo) ok = ((await live.setPitMenuItem(c.name, c.index).catch(() => false)) === true) && ok;
  return ok;
}

/** Nouvelle séance : rien de mis de côté. */
export function clearDeferredMenu(): void {
  deferred = [];
}

/** Réglages uniques d'un plan, dits à la radio (« 75l, Medium »). */
export function changesLabel(changes: PitChange[]): string {
  return [...new Set(changes.map((c) => c.label.trim()))].join(", ");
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
  o: { allowed: boolean; reserveLaps: number; lang?: string },
): Promise<{ text: string; changes?: PitChange[]; notes?: string }> {
  let menu: PitMenuItem[];
  try {
    menu = await live.pitMenu();
  } catch {
    return { text: t("live.pitCmdNoGame") };
  }
  if (cmd === "pitPlan") return { text: describeMenu(menu, t) || t("live.pitCmdNoItem") };
  if (!o.allowed) return { text: t("live.pitCmdWritesOff") };
  // « Annule le dernier ordre » : les réglages d'avant reviennent.
  if (cmd === "pitUndo") return lastUndo.length ? { text: "", changes: lastUndo } : { text: t("live.pitCmdNothingToUndo") };
  if (cmd === "pitOrder") return preparePitRequest(parsePitOrder(norm, o.lang ?? "en"), menu, data, norm, t, o.reserveLaps);
  const plan = planPitCommand(cmd, menu, pitCtxFrom(data, norm, o.reserveLaps));
  if ("error" in plan) {
    return {
      text: t(plan.error === "noItem" ? "live.pitCmdNoItem" : plan.error === "noData" ? "live.pitCmdNoData" : "live.pitCmdNoOption"),
    };
  }
  return { text: "", changes: plan.changes };
}

/** Réglages d'avant le dernier ordre écrit (« annule le dernier ordre »). */
let lastUndo: PitChange[] = [];

/** Seconde moitié : écrit les réglages un à un, chacun relu par le jeu. */
export async function applyPitChanges(changes: PitChange[], t: TFunction): Promise<string> {
  // Valeurs d'avant, pour pouvoir annuler l'ordre à la voix.
  const before = await live.pitMenu().catch(() => [] as PitMenuItem[]);
  const undo: PitChange[] = [];
  for (const c of changes) {
    const it = before.find((m) => m.name === c.name);
    if (it && it.current !== c.index && !undo.some((u) => u.name === c.name))
      undo.push({ name: it.name, index: it.current, label: it.options[it.current] ?? "" });
  }
  lastUndo = undo;
  for (const c of changes) {
    const ok = await live.setPitMenuItem(c.name, c.index).catch(() => false);
    if (!ok) return t("live.pitCmdNotConfirmed");
  }
  return t("live.pitCmdDone", { what: changesLabel(changes) });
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

/** Couverture (tours) après l'arrêt → remarque chiffrée. */
function rangeNote(after: number | null, perLap: number | null | undefined, ctx: PitCtx, full: boolean, unit: "l" | "pct"): PitNote | null {
  const left = ctx.lapsLeft;
  if (after == null || !perLap || perLap <= 0 || left == null || left <= 0) return null;
  const covered = after / perLap;
  if (covered >= left + (ctx.reserveLaps ?? 0)) return { key: full ? "live.pitReqFullEnough" : "live.pitReqFinish" };
  if (full) {
    const hold = unit === "l" ? (after / left).toFixed(1) : ((after * 100) / left).toFixed(1);
    return { key: unit === "l" ? "live.pitReqFullShortL" : "live.pitReqFullShortPct", vars: { v: hold } };
  }
  return { key: "live.pitReqShort", vars: { n: Math.floor(covered), m: Math.max(1, Math.ceil(left - covered)) } };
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

function planFuel(order: NonNullable<PitOrder["fuel"]>, menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan): void {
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
    const after = opts.find((x) => x.index === o.index)?.frac ?? null;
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
  const now = ctx.fuelNow ?? 0;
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
  if (order.kind === "none") {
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
      return;
    }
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
    const nc = fuel.options.findIndex((o) => NO_CHANGE.test(o));
    if (nc >= 0) out.changes.push(change(fuel, nc));
    out.notes.push({ key: "live.pitReqNothingToAdd" });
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

function planTyres(order: NonNullable<PitOrder["tyres"]>, menu: PitMenuItem[], ctx: PitCtx, out: PitRequestPlan, t: TFunction): void {
  const list = tyreItems(menu, order.kind === "keep" ? "all" : order.axle);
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
  let re: Matcher | null = null;
  const mounted = mountedCompound(ctx.compound);
  if (order.compound === "dry") re = mounted && mounted !== WET ? mounted : COMPOUND_OPTION.medium;
  else if (order.compound) re = COMPOUND_OPTION[order.compound];
  else re = mounted;
  if (order.compound && order.compound !== "dry" && !list.some((m) => m.options.some((o) => re!.test(o)))) {
    out.notes.push({ key: "live.pitReqNoCompound", vars: { what: t(`live.compoundName.${order.compound}`) } });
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
    if (v != null) out.litres = relative ? Math.max(0, v) : Math.max(0, v - (ctx.fuelNow ?? v));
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
  if (order.tyres) planTyres(order.tyres, menu, ctx, out, t);
  const simple: PitCmd[] = [];
  if (order.repair) simple.push(order.repair === "all" ? "pitRepairAll" : order.repair === "body" ? "pitRepairBody" : "pitRepairNone");
  if (order.penalty) simple.push("pitServePenalty");
  for (const cmd of simple) {
    const p = planPitCommand(cmd, menu, ctx);
    if ("error" in p) out.notes.push({ key: p.error === "noItem" ? "live.pitCmdNoItem" : "live.pitCmdNoOption" });
    else out.changes.push(...p.changes);
  }
  // Un élément réglé deux fois : la dernière valeur l'emporte.
  const seen = new Map<string, PitChange>();
  for (const c of out.changes) seen.set(c.name, c);
  out.changes = [...seen.values()];
  const time = stopTimeNote(menu, out.changes, ctx);
  if (time) out.notes.push(time);
  return out;
}

/** Remarques → une phrase (doublons retirés). */
export function notesText(notes: PitNote[], t: TFunction): string {
  return [...new Set(notes.map((n) => t(n.key, n.vars ?? {})))].join(". ");
}

/** Ordre déjà structuré (secours IA) : lecture du menu, garde-fous, plan. */
export async function preparePitOrderFrom(
  order: PitOrder,
  data: LiveData | null,
  norm: string,
  t: TFunction,
  o: { allowed: boolean; reserveLaps: number },
): Promise<{ text: string; changes?: PitChange[]; notes?: string }> {
  let menu: PitMenuItem[];
  try {
    menu = await live.pitMenu();
  } catch {
    return { text: t("live.pitCmdNoGame") };
  }
  if (!o.allowed) return { text: t("live.pitCmdWritesOff") };
  return preparePitRequest(order, menu, data, norm, t, o.reserveLaps);
}

async function preparePitRequest(
  order: PitOrder | null,
  menu: PitMenuItem[],
  data: LiveData | null,
  norm: string,
  t: TFunction,
  reserveLaps: number,
): Promise<{ text: string; changes?: PitChange[]; notes?: string }> {
  if (!order) return { text: t("live.pitCmdNoOption") };
  const boxAck = order.box ? t("live.pitReqBoxAck") : "";
  if (!orderSize(order)) {
    // « Je rentre » seul : accusé + programme du stand.
    return { text: [boxAck, describeMenu(menu, t)].filter(Boolean).join(". ") };
  }
  const plan = planPitRequest(order, menu, pitCtxFrom(data, norm, reserveLaps), t);
  const notes = [boxAck, notesText(plan.notes, t)].filter(Boolean).join(". ");
  if (!plan.changes.length) return { text: notes || t("live.pitCmdNoOption") };
  return { text: "", changes: plan.changes, notes };
}

/** Une correction (« 20 non 25 ») change la phrase : l'ordre complet la gère. */
export function hasCorrection(norm: string, lang: string): boolean {
  return dropCorrections(norm, lang) !== norm;
}
