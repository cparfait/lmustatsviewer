/**
 * Écritures dans le jeu (audit 28/12, T-3) : ordre au stand, pénalité, feuille de relais,
 * énergie automatique et setup de séance, face à un faux jeu qui accepte, refuse ou n'écrit
 * qu'à moitié. Règle commune : rien d'écrit sans raison, et tout refus est dit.
 */
import i18next, { type TFunction } from "i18next";
import { section, ok, eq } from "../assert";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData, PitMenuItem } from "@/lib/api";
import { PIT_ORDER_TTL_S } from "@/lib/engineer/pitOrder";
import { applyRegiePitSet, openPitOrder, resolvePitOrder } from "@/lib/engineer/pitOrderFlow";
import { applyPitChangesResult, hasDeferredMenu, preparePitCommand, restoreDeferredMenu, servePenaltyInMenu } from "@/lib/engineer/pitVoice";
import { engineer } from "@/lib/engineer/state";
import { savePlannedStops } from "@/lib/racePlan/planStore";
import { HookHost } from "@/lib/replay/hookHost";
import { usePitAutoEnergy } from "@/lib/usePitAutoEnergy";
import { useSessionSetupAutoload } from "@/lib/useSessionSetupAutoload";
import { useAppStore } from "@/stores/app";

const t = ((k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k)) as unknown as TFunction;

/** Faux jeu : menu des stands, chargement de setup et flux du direct. */
function fakeGame() {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = { window: g.window, storage: g.localStorage };
  const store = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const s = {
    menu: [] as PitMenuItem[],
    writes: [] as string[],
    loads: [] as string[],
    /** Lignes que le jeu refuse. */
    refuse: new Set<string>(),
    /** Lignes écrites, mais relues trop tard : le jeu répond « non » alors que c'est fait. */
    slow: new Set<string>(),
    loadOk: true,
    rules: "[]",
  };
  const cbs = new Map<number, (e: unknown) => void>();
  let live: number | null = null;
  let id = 0;
  const invoke = async (cmd: string, a: Record<string, unknown>) => {
    if (cmd === "get_pit_menu") return structuredClone(s.menu);
    if (cmd === "set_pit_menu_item") {
      const it = s.menu.find((m) => m.name === a.name);
      s.writes.push(`${a.name}${a.index}`);
      if (!it || s.refuse.has(it.name)) return false;
      it.current = a.index as number;
      return !s.slow.has(it.name);
    }
    if (cmd === "load_setup_in_game") return s.loads.push(a.name as string), s.loadOk;
    if (cmd === "list_setup_entries") return [];
    if (cmd === "get_config") return s.rules;
    if (cmd === "plugin:event|listen" && a.event === "live-data") live = a.handler as number;
    return cmd === "plugin:event|listen" ? ++id : null;
  };
  g.window = {
    __TAURI_INTERNALS__: { invoke, transformCallback: (cb: (e: unknown) => void) => (cbs.set(++id, cb), id) },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
  const settle = async () => {
    for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
  };
  return {
    s,
    settle,
    /** Une trame du direct, puis le temps que le hook réagisse. */
    push: async (d: LiveData) => {
      if (live != null) cbs.get(live)?.({ event: "live-data", id: 1, payload: structuredClone(d) });
      await settle();
    },
    restore: () => {
      g.window = before.window;
      g.localStorage = before.storage;
    },
  };
}
type Game = ReturnType<typeof fakeGame>;

const item = (name: string, options: string[], current = 0): PitMenuItem => ({ name, options, current }) as PitMenuItem;
const TYRES = ["No Change", "New Medium", "New Wet"];
const FUEL = Array.from({ length: 76 }, (_, i) => `${i}l/${Math.round(i / 3)} laps`);
const ENERGY = Array.from({ length: 101 }, (_, i) => `${i}% ${Math.round(i / 5)} laps`);

async function orders(g: Game): Promise<void> {
  section("écritures — ordre au stand : confirmé, refusé, à moitié passé");
  g.s.menu = [item("FUEL:", FUEL), item("TIRES:", TYRES), item("FL TIRE:", TYRES), item("FR TIRE:", TYRES), item("RL TIRE:", TYRES), item("RR TIRE:", TYRES)];
  const fuel = { name: "FUEL:", index: 40, label: FUEL[40] };
  const tyres = { name: "TIRES:", index: 1, label: "New Medium" };
  let r = await applyPitChangesResult([fuel, tyres], t);
  ok(r.ok && r.text.startsWith("live.pitCmdDone"), "tout relu : « c'est fait »");
  eq(g.s.writes, ["FUEL:40", "FL TIRE:1", "FR TIRE:1", "RL TIRE:1", "RR TIRE:1", "TIRES:1"], "chaque roue, puis la ligne globale en dernier");

  g.s.menu.forEach((m) => (m.current = 0));
  g.s.writes.length = 0;
  g.s.refuse.add("FL TIRE:");
  r = await applyPitChangesResult([fuel, tyres], t);
  ok(!r.ok && r.text.startsWith("live.pitCmdPartial"), "essence passée, pneus refusés : dit à moitié fait");
  eq(g.s.writes, ["FUEL:40", "FL TIRE:1"], "arrêt au premier refus");
  g.s.refuse.add("FUEL:");
  g.s.menu[0].current = 0;
  r = await applyPitChangesResult([fuel], t);
  eq([r.ok, r.text], [false, "live.pitCmdNotConfirmed"], "tout refusé : « pas confirmé », jamais « c'est fait »");
  g.s.refuse.clear();

  section("écritures — tablette : réglage écrit tout de suite");
  g.s.writes.length = 0;
  g.s.menu[0].current = 0;
  eq(await applyRegiePitSet("FUEL:", 12, t), true, "accepté");
  eq(await applyRegiePitSet("FUEL:", 12, t), true, "déjà réglé : bon");
  eq(g.s.writes, ["FUEL:12"], "… sans seconde écriture");
  eq(await applyRegiePitSet("FUEL:", 999, t), false, "option absente : refus");
  eq(await applyRegiePitSet("WING:", 1, t), false, "ligne absente : refus");
  eq(g.s.writes.length, 1, "rien écrit pour ces deux-là");
}

async function confirmations(g: Game): Promise<void> {
  section("écritures — « oui » après la relecture : à temps, trop tard, arrêté au box");
  const change = { name: "FUEL:", index: 30, label: FUEL[30] };
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  const now = performance.now;
  const open = () => {
    g.s.menu = [item("FUEL:", FUEL)];
    g.s.writes.length = 0;
    engineer.pitOrders.reset();
    openPitOrder([change], 3);
  };
  try {
    engineer.pitOrders.reset();
    eq(await resolvePitOrder(true, d, t), null, "« oui » sans ordre : rien");
    open();
    d.player!.pit_state = 2;
    ok((await resolvePitOrder(true, d, t))?.startsWith("live.pitCmdDone") ?? false, "dans la voie des stands : encore à temps");
    eq(g.s.writes, ["FUEL:30"], "écrit une fois");
    eq(await resolvePitOrder(true, d, t), null, "second « oui » : rien de plus");
    open();
    d.player!.pit_state = 3;
    eq(await resolvePitOrder(true, d, t), "live.pitReqTooLate", "arrêté au box : trop tard");
    eq(g.s.writes, [], "… rien écrit");
    d.player!.pit_state = 0;
    open();
    eq(await resolvePitOrder(false, d, t), "live.spPitOrderCancelled", "« non »");
    eq(g.s.writes, [], "… rien écrit");
    open();
    const at = performance.now() + (PIT_ORDER_TTL_S + 5) * 1000;
    performance.now = () => at;
    eq(await resolvePitOrder(true, d, t), "live.spPitOrderStale", "« oui » périmé");
    eq(g.s.writes, [], "… rien écrit");
  } finally {
    performance.now = now;
    engineer.pitOrders.reset();
  }
}

async function penalty(g: Game): Promise<void> {
  section("écritures — pénalité mise au menu, ordre gardé pour l'arrêt suivant");
  const menu = () => [item("STOP/GO PENALTY:", ["No", "Yes"]), item("FUEL:", FUEL, 40), item("TIRES:", TYRES, 1), item("FUEL RATIO:", ["0.80", "0.85"], 1), item("VIRTUAL ENERGY:", ENERGY, 70)];
  g.s.menu = menu();
  g.s.writes.length = 0;
  eq(await servePenaltyInMenu(false), true, "drive-through : purge cochée");
  eq(g.s.writes, ["STOP/GO PENALTY:1"], "le reste du menu ne bouge pas");
  eq(await servePenaltyInMenu(false), false, "déjà cochée : rien à écrire");
  g.s.menu = menu();
  g.s.writes.length = 0;
  eq(await servePenaltyInMenu(true), true, "stop-and-go : purge cochée");
  eq(g.s.menu.map((m) => m.current), [1, 0, 0, 1, 0], "essence, pneus et énergie remis à zéro, ratio gardé");
  ok(hasDeferredMenu(), "ordre mis de côté");
  await restoreDeferredMenu();
  eq(g.s.menu.map((m) => m.current).slice(1, 3), [40, 1], "essence et pneus remis après la purge");
  ok(!hasDeferredMenu(), "plus rien de côté");
  g.s.menu = menu();
  g.s.refuse.add("STOP/GO PENALTY:");
  eq(await servePenaltyInMenu(true), false, "refusée par le jeu");
  eq(g.s.menu[1].current, 40, "… et l'ordre du pilote reste en place");
  g.s.refuse.clear();
  g.s.menu = [item("FUEL:", FUEL, 40)];
  eq(await servePenaltyInMenu(false), false, "pas de ligne de pénalité : rien");
}

async function penaltyOrderBack(g: Game): Promise<void> {
  section("écritures — stop-and-go purgé : l'ordre remis est relu dans le menu (audit 01/01, J-2)");
  const now = async () => {};
  const line = (name: string) => g.s.menu.find((m) => m.name === name)!.current;
  const defer = async () => {
    g.s.menu = [item("STOP/GO PENALTY:", ["No", "Yes"]), item("FUEL:", FUEL, 40), item("TIRES:", TYRES, 1)];
    await servePenaltyInMenu(true);
  };
  g.s.slow.add("FUEL:");
  await defer();
  eq([line("FUEL:"), line("TIRES:")], [0, 0], "menu vidé pendant la purge");
  eq(await restoreDeferredMenu(now), "restored", "le jeu relit trop tard : l'ordre est remis quand même");
  eq([line("FUEL:"), line("TIRES:")], [40, 1], "… essence comprise, pas 0 L");
  g.s.slow.clear();

  await defer();
  await applyPitChangesResult([{ name: "FUEL:", index: 30, label: FUEL[30] }], t);
  eq([await restoreDeferredMenu(now), line("FUEL:"), line("TIRES:")], ["restored", 30, 1], "30 L dictés pendant la purge : gardés, pneus remis");
  await defer();
  g.s.menu[1].current = 25;
  eq([await restoreDeferredMenu(now), line("FUEL:"), line("TIRES:")], ["restored", 25, 1], "25 L réglés au volant : gardés aussi");

  await defer();
  g.s.refuse.add("TIRES:");
  g.s.writes.length = 0;
  eq([await restoreDeferredMenu(now), line("FUEL:"), line("TIRES:")], ["failed", 40, 0], "pneus refusés : ce n'est pas « ton ordre est remis »");
  eq(g.s.writes.filter((w) => w.startsWith("TIRES:")).length, 3, "… après trois essais");
  ok(!hasDeferredMenu(), "… et rien ne ressort plus tard");
  g.s.refuse.clear();
  eq(await restoreDeferredMenu(now), "none", "rien de côté : rien à dire");
}

async function nextStop(g: Game): Promise<void> {
  section("écritures — « prépare le prochain arrêt » suit la feuille de relais");
  g.s.menu = [item("FUEL:", FUEL), item("TIRES:", TYRES)];
  g.s.writes.length = 0;
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  for (const s of d.standings) if (s.is_player) s.control = 0;
  d.telemetry!.fuel = 0;
  const ask = () => preparePitCommand("pitNextStop", d, "", t, { allowed: true, reserveLaps: 0 });
  d.player!.num_pitstops = 0;
  eq((await ask()).text, "live.pitNextNoPlan", "pas de feuille : dit");
  savePlannedStops("Spa", [{ fuelL: 30, energy: null, tyres: "none" }, { fuelL: 50, energy: null, tyres: "all" }]);
  const one = await ask();
  eq(one.changes?.find((c) => c.name === "FUEL:")?.index, 30, "premier arrêt : 30 litres");
  ok(!one.changes?.some((c) => c.name === "TIRES:" && c.index > 0), "… sans pneus");
  d.player!.num_pitstops = 1;
  const two = await ask();
  eq(two.changes?.find((c) => c.name === "FUEL:")?.index, 50, "second arrêt : 50 litres");
  ok(two.changes?.some((c) => c.name === "TIRES:" && c.index > 0) ?? false, "… avec pneus");
  d.player!.num_pitstops = 2;
  eq((await ask()).text, "live.pitNextNone", "feuille finie : dit");
  eq(g.s.writes, [], "préparer n'écrit rien : il faut le « oui »");
}

async function autoEnergy(g: Game): Promise<void> {
  section("écritures — énergie automatique avant l'arrêt");
  const host = new HookHost();
  const st = useAppStore.getState();
  const saved = { gameWrites: st.gameWrites, pitAutoEnergy: st.pitAutoEnergy, fuelReserveLaps: st.fuelReserveLaps };
  useAppStore.setState({ gameWrites: true, pitAutoEnergy: true, fuelReserveLaps: 0 });
  const perLap = engineer.energy.perLap;
  engineer.energy.perLap = () => 0.05;
  let lap = 10;
  /** Un tour de plus : autonomie `ve` / 5 %, `left` tours à faire. */
  const frame = (o: { ve?: number; left?: number; stops?: number; control?: number; pits?: boolean; session?: number } = {}): LiveData => {
    const d = structuredClone(sampleLiveData(0)) as LiveData;
    lap++;
    d.rest = null as never;
    d.paused = false;
    Object.assign(d.session!, { session: o.session ?? 10, max_laps: lap + (o.left ?? 12), end_et: 0, session_time: 1000 });
    Object.assign(d.player!, { total_laps: lap, num_pitstops: o.stops ?? 0, lap_dist: 0 });
    d.extended = { ...(d.extended ?? {}), virtual_energy: o.ve ?? 0.2 } as never;
    for (const s of d.standings) if (s.is_player) Object.assign(s, { control: o.control ?? 0, in_pits: o.pits ?? false, total_laps: lap, laps_behind_leader: 0, lap_dist: 0 });
    return d;
  };
  try {
    g.s.menu = [item("VIRTUAL ENERGY:", ENERGY, 0)];
    g.s.writes.length = 0;
    host.render(() => usePitAutoEnergy());
    await g.settle();
    await g.push(frame({ ve: 0.8, left: 30 }));
    await g.push(frame({ ve: 0.75, left: 30 }));
    eq(g.s.writes, [], "arrêt encore loin : rien d'écrit");
    await g.push(frame({ session: 5 }));
    eq(g.s.writes, [], "qualifications : rien");
    await g.push(frame({ control: 1 }));
    eq(g.s.writes, [], "IA au volant : rien");
    await g.push(frame({ pits: true }));
    eq(g.s.writes, [], "déjà aux stands : rien");
    await g.push(frame());
    eq(g.s.writes.length, 1, "arrêt proche : énergie réglée");
    const set = g.s.menu[0].current;
    ok(set >= 50 && set <= 70, `de quoi finir une dizaine de tours à 5 % (${set} %)`);
    // Le pilote change la valeur : l'app n'y touche plus jusqu'à l'arrêt.
    g.s.menu[0].current = 90;
    g.s.writes.length = 0;
    await g.push(frame({ left: 8 }));
    await g.push(frame({ left: 7 }));
    eq([g.s.writes.length, g.s.menu[0].current], [0, 90], "réglé à la main : le pilote garde la main");
    await g.push(frame({ stops: 1, left: 30, ve: 0.9 }));
    await g.push(frame({ stops: 1, left: 12 }));
    eq(g.s.writes.length, 1, "arrêt fait : l'app reprend");
    // Réglages coupés.
    g.s.writes.length = 0;
    useAppStore.setState({ gameWrites: false });
    await g.push(frame({ stops: 1, left: 6 }));
    eq(g.s.writes, [], "écritures interdites : rien");
  } finally {
    host.dispose();
    engineer.energy.perLap = perLap;
    useAppStore.setState(saved);
  }
}

async function sessionSetup(g: Game): Promise<void> {
  section("écritures — setup de la séance chargé une seule fois, au garage");
  const host = new HookHost();
  const saved = useAppStore.getState().gameWrites;
  useAppStore.setState({ gameWrites: true });
  const rule = (slot: string, name: string) => ({ folder: "Spa", car: "GT3", slot, name });
  g.s.rules = JSON.stringify([rule("quali", "Spa\\Qualif"), rule("race", "Spa\\Course"), rule("rain", "Spa\\Pluie")]);
  const frame = (session: number, garage: boolean, wet = 0, track = "Spa"): LiveData => {
    const d = structuredClone(sampleLiveData(0)) as LiveData;
    Object.assign(d.session!, { track, session });
    Object.assign(d, { connected: true, paused: false, player_in_garage_stall: garage });
    Object.assign(d.weather!, { rain: wet, path_wetness_avg: wet });
    d.rest = { setup: { state: "fresh", data: { name: "Essais", folder: "Spa", file: "Essais", track_folder: "Spa", unsaved: false } } } as never;
    return d;
  };
  try {
    host.render(() => useSessionSetupAutoload());
    await g.settle();
    await g.push(frame(1, true));
    eq(g.s.loads, [], "séance déjà en cours au lancement : rien");
    await g.push(frame(5, false));
    eq(g.s.loads, [], "en piste : rien");
    await g.push(frame(5, true));
    eq(g.s.loads, ["Spa\\Qualif"], "au garage : setup de qualification");
    await g.push(frame(5, true));
    eq(g.s.loads.length, 1, "une seule fois");
    g.s.loadOk = false;
    await g.push(frame(10, true, 0.6));
    eq(g.s.loads.at(-1), "Spa\\Pluie", "course mouillée : setup pluie");
    await g.push(frame(10, true, 0.6));
    eq(g.s.loads.length, 2, "refus du jeu : pas de nouvel essai en boucle");
    useAppStore.setState({ gameWrites: false });
    await g.push(frame(6, true));
    eq(g.s.loads.length, 2, "écritures interdites : rien");
  } finally {
    host.dispose();
    useAppStore.setState({ gameWrites: saved });
  }
}

export async function run(): Promise<void> {
  const g = fakeGame();
  // La relecture et les hooks lisent la langue de l'app : sans elle, `useTranslation` attend.
  const lang = i18next.language;
  if (!i18next.isInitialized) await i18next.init({ lng: "fr", resources: { fr: { translation: {} } }, initAsync: false });
  else i18next.language = "fr";
  try {
    await orders(g);
    await confirmations(g);
    await penalty(g);
    await penaltyOrderBack(g);
    await nextStop(g);
    await autoEnergy(g);
    await sessionSetup(g);
  } finally {
    i18next.language = lang;
    g.restore();
  }
}
