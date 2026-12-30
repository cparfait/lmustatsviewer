/**
 * Coach et IA : points A-4 à A-15 de l'audit du 28 décembre 2026 (corrigés le 30/12), et les
 * tests qui manquaient (T-6, T-7). Le service du coach tourne ici sur un faux flux de jeu et
 * une fausse base ; aucune IA n'est appelée.
 */
import { readFileSync } from "node:fs";
import { approx, eq, ok, section } from "../assert";
import { neutralCtx, synthMeasurement, synthSession } from "../synth";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { CoachRef, CoachRefSavePayload, CommunityPosition, LiveData } from "@/lib/api";
import { aiUnitText } from "@/lib/ai/aiUnits";
import { converseStream } from "@/lib/ai/coach";
import { isSetupBuildRequest, profileFromQuestion } from "@/lib/ai/coachSetup";
import { summarizeCommunityReference } from "@/lib/ai/context/community-context";
import { buildLiveContext } from "@/lib/ai/context/live-context";
import { buildTyreInsights } from "@/lib/ai/insights";
import { buildBrakingGuideText } from "@/lib/ai/knowledge/braking-guide";
import { LIVE_DATA_HEADER, dropOldLiveData, type LiveTurn } from "@/lib/ai/liveTurns";
import { radioSystemPrompt } from "@/lib/ai/prompts/radio";
import { systemPrompt } from "@/lib/ai/prompts/system";
import { anthropicProvider } from "@/lib/ai/providers/anthropic";
import { googleProvider } from "@/lib/ai/providers/google";
import { ollamaProvider } from "@/lib/ai/providers/ollama";
import { openaiProvider } from "@/lib/ai/providers/openai-compat";
import { checkVoiceAnswer } from "@/lib/ai/voiceGuard";
import { macroForCombo, mapMacroToWindows, type MacroCorner } from "@/lib/coach/apex";
import { createDiagState, diagnoseCorner, type DiagConfig, type DiagResult } from "@/lib/coach/diagnostics";
import { createDrillState, recordDrillPass, setDrillTargets } from "@/lib/coach/drill";
import { createCoachState, setCoachRef, stepCoach, type CornerMeasurement } from "@/lib/coach/engine";
import type { CoachFrame } from "@/lib/coach/frame";
import {
  onCoachEvent,
  onCoachLine,
  onCoachSpeak,
  onCoachStint,
  setStintMode,
  startCoachService,
  stopCoachService,
} from "@/lib/coach/service";
import { createShortRefState, shortRefTargets, updateShortRef } from "@/lib/coach/shortref";
import type { CoachWindow } from "@/lib/coach/windows";
import { engineer } from "@/lib/engineer/state";
import type { NamedCorner } from "@/lib/engineer/cornerVoice";
import { analyzeLap } from "@/lib/telemetry/analysis";
import type { Corner } from "@/lib/telemetry/corners";

const LANGS = ["fr", "en", "es", "de", "it", "pt", "nl", "pl", "ru"];

// ── A-4, T-6 : erreur constante ──────────────────────────────────────────────

/** Passages identiques, réf courte alimentée comme par le service ; codes rendus. */
function passes(n: number, over: Partial<CornerMeasurement>, cfg: Partial<DiagConfig> = {}): DiagResult[] {
  const st = createDiagState();
  const short = createShortRefState();
  const out: DiagResult[] = [];
  for (let lapNum = 1; lapNum <= n; lapNum++) {
    const m = synthMeasurement({ lapNum, ...over });
    const r = diagnoseCorner(m, st, { level: "intermediate", calibrationLaps: 5, shortRef: shortRefTargets(short, m.corner_uid) ?? undefined, ...cfg });
    if (r.kind !== "muted") updateShortRef(short, m);
    out.push(r);
  }
  return out;
}
const codes = (rs: DiagResult[]) => rs.map((r) => (r.kind === "diagnostic" ? r.diag.code : "-"));

function constantError(): void {
  section("audit 30/12 — une erreur répétée à chaque tour est dite (A-4)");
  const early = { brakeDist: 275 };
  const slow = passes(8, { ...early, dtVsRef: 0.2 });
  ok(codes(slow).slice(3).every((c) => c === "brake-timing"), `freine 25 m trop tôt à chaque tour, 0,2 s perdues : signalé (${codes(slow)})`);
  const said = slow[7];
  ok(said.kind === "diagnostic" && !said.diag.relative && said.diag.sign === -1, "écart donné contre la référence, dans le bon sens");
  ok(codes(passes(8, { ...early, dtVsRef: 0.08 })).slice(3).every((c) => c === "-"), "0,08 s perdues : sous le seuil, l'habitude reste non signalée");
  ok(codes(passes(8, { ...early, dtVsRef: -0.2 })).every((c) => c === "-"), "pilote plus rapide que la référence : rien");
  ok(codes(passes(8, { ...early, dtVsRef: 0.2 }, { level: "beginner" })).slice(3).every((c) => c === "-"), "débutant : seuil plus haut (0,4 s)");
  ok(codes(passes(8, { ...early, dtVsRef: 0.2, ctx: neutralCtx({ minWear: 20 }) })).slice(3).every((c) => c === "-"), "pneus usés : seuil élargi");

  const drill = createDrillState();
  setDrillTargets(drill, [{ corner_uid: "c500", n: 3 }]);
  const verdicts = slow.slice(3).map((r, i) => recordDrillPass(drill, synthMeasurement({ lapNum: i + 4, ...early, dtVsRef: 0.2 }), r));
  ok(verdicts.every((v) => v != null && !v.clean), "Drill : ces passages ne sont plus « propres »");
}

// ── A-5, T-6 : choc ancien ───────────────────────────────────────────────────

/** Référence tirée du 1er tour synthétique, comme le ferait le service. */
function refFromLap(frames: CoachFrame[]): CoachRef {
  const n = Math.floor(1980 / 4) + 1;
  const lap = frames.filter((f) => f.lapNum === frames[0].lapNum && f.dist > 0);
  const pick = (get: (f: CoachFrame) => number) =>
    Array.from({ length: n }, (_, i) => {
      const k = Math.max(0, lap.findIndex((f) => f.dist >= i * 4));
      return get(lap[k]);
    });
  const channels = [pick((f) => f.lapTime), pick((f) => f.speed), pick((f) => f.brake), pick((f) => f.throttle), pick((f) => f.steer), pick((f) => f.gLat), pick((f) => f.gLong), pick((f) => f.gear)].flat();
  const corner = (n0: number, apex: number, vmin: number) => ({
    corner_uid: `c${apex}`, n: n0, entry_dist: apex - 200, brake_dist: apex - 158, apex_dist: apex, exit_dist: apex + 90, vmin, ventry: 250, vexit: 150, full_throttle_dist: apex + 10,
  });
  return {
    id: 1, track: "TestTrack", car_model: "TestCar", car_class: "Hyper", kind: "best", created_at: 1, game_build: "1.0", lap_time: 40, step_m: 4, n_points: n, meta_json: "{}", channels,
    corners: [corner(1, 400, 80), corner(2, 950, 110), corner(3, 1500, 95)],
  };
}

function oldImpact(): void {
  section("audit 30/12 — un choc n'éteint que le virage où il a lieu (A-5)");
  const frames = synthSession(4);
  const run = (impactAt: (f: CoachFrame) => number) => {
    const st = createCoachState();
    const out: { lap: number; uid: string; impact: number }[] = [];
    let first = true;
    for (const f of frames) {
      const { events } = stepCoach(st, { ...f, impact: impactAt(f) });
      if (first) {
        first = false;
        setCoachRef(st, refFromLap(frames));
      }
      for (const e of events) if (e.type === "corner-passed") out.push({ lap: e.measurement.lapNum, uid: e.measurement.corner_uid, impact: e.measurement.ctx.impact });
    }
    return out;
  };
  // Le jeu garde la valeur du DERNIER choc : 900 dès le 2e virage du tour 2, puis pour toujours.
  const hit = (f: CoachFrame) => (f.lapNum > 2 || (f.lapNum === 2 && f.dist >= 900) ? 900 : 0);
  const got = run(hit);
  ok(got.length >= 8, `virages mesurés (${got.length})`);
  eq(got.filter((x) => x.impact > 100).map((x) => `${x.lap}:${x.uid}`), ["2:c950"], "un seul virage touché par le choc");
  eq(run(() => 900).filter((x) => x.impact > 100).length, 0, "choc d'avant le lancement de l'app : aucun virage éteint");
  const twice = run((f) => (hit(f) && f.lapNum === 3 && f.dist >= 1450 ? 1200 : f.lapNum > 3 ? 1200 : hit(f)));
  eq(twice.filter((x) => x.impact > 100).map((x) => `${x.lap}:${x.uid}`), ["2:c950", "3:c1500"], "un second choc compte à son tour");
}

// ── Service du coach sur un faux flux ────────────────────────────────────────

interface FakeCoach {
  push: (f: CoachFrame, over?: { wet?: number; build?: string; lat?: number; edge?: number }) => void;
  calls: string[];
  db: CoachRef[];
  settle: () => Promise<void>;
  close: () => Promise<void>;
}

async function fakeCoach(seed: CoachRef[] = []): Promise<FakeCoach> {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = { window: g.window, fetch: g.fetch };
  const calls: string[] = [];
  const db = seed.map((r) => ({ ...r }));
  const cbs = new Map<number, (e: unknown) => void>();
  let next = 1;
  let live: ((e: unknown) => void) | null = null;
  const rank = (k: string) => (k === "ghost" ? 0 : k === "stale" ? 2 : 1);
  const invoke = async (cmd: string, a: Record<string, unknown> = {}) => {
    if (cmd.startsWith("coach_")) calls.push(cmd);
    switch (cmd) {
      case "plugin:event|listen":
        if (a.event === "live-data") live = cbs.get(a.handler as number) ?? null;
        return next++;
      // Mêmes règles que `coach.rs` (le SQL a son propre test côté Rust).
      case "coach_ref_mark_stale":
        for (const r of db) if (r.kind !== "stale" && r.game_build && r.game_build !== a.currentBuild) r.kind = "stale";
        return 0;
      case "coach_ref_load":
        return structuredClone([...db].sort((x, y) => rank(x.kind) - rank(y.kind) || x.lap_time - y.lap_time)[0] ?? null);
      case "coach_ref_save": {
        const p = a.payload as CoachRefSavePayload;
        db.push({ ...p, id: 100 + db.length, created_at: db.length });
        return db[db.length - 1].id;
      }
      case "coach_history_load":
        return [];
      default:
        return null;
    }
  };
  g.fetch = (() => Promise.reject(new Error("hors ligne"))) as typeof fetch;
  g.window = {
    __TAURI_INTERNALS__: {
      invoke,
      transformCallback: (cb: (e: unknown) => void) => {
        cbs.set(next, cb);
        return next++;
      },
    },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
  };
  const settle = async () => {
    for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
  };
  stopCoachService();
  await startCoachService();
  const base = sampleLiveData(0);
  const me = base.standings.find((s) => s.is_player)!;
  return {
    calls,
    db,
    settle,
    push: (f, o = {}) => {
      const d = {
        ...base,
        session: { ...base.session!, track: f.track, session: f.sessionNum, session_time: f.elapsed, track_length: 2000 },
        player: { ...base.player!, total_laps: f.lapNum, current_lap_time: f.lapTime, last_lap_time: f.lastLapTime },
        telemetry: {
          ...base.telemetry!, lap_dist: f.dist, lap_dist_est: f.dist, speed_kmh: f.speed, brake: f.brake / 100, throttle: f.throttle / 100, steering: f.steer, g_lat: f.gLat, g_long: f.gLong, gear: f.gear,
          last_impact_magnitude: f.impact, fuel_laps_remaining: 0,
        },
        weather: { ...base.weather!, path_wetness_avg: o.wet ?? 0, path_wetness_max: o.wet ?? 0 },
        extended: { ...base.extended!, tc: 1, abs: 1, tc_active: false, abs_active: false, track_limits: 0, virtual_energy: 0, game_version: o.build ?? "1.0" },
        standings: [{ ...me, vehicle_name: f.carModel, vehicle_class: f.carClass, total_laps: f.lapNum, lap_dist: f.dist, path_lateral: o.lat, track_edge: o.edge }],
      } as unknown as LiveData;
      live?.({ event: "live-data", id: 1, payload: d });
    },
    close: async () => {
      stopCoachService();
      await settle();
      g.window = before.window;
      g.fetch = before.fetch;
    },
  };
}

/** Rejoue des trames en laissant filer les promesses à chaque tour. */
async function drive(app: FakeCoach, frames: CoachFrame[], over: (f: CoachFrame) => Parameters<FakeCoach["push"]>[1]): Promise<void> {
  let lap = -1;
  for (const f of frames) {
    app.push(f, over(f));
    if (f.lapNum !== lap) {
      lap = f.lapNum;
      await app.settle();
    }
  }
}

/** Séance sèche puis mouillée : `slow` km/h de moins à la corde sous la pluie. */
function dryThenWet(dry: number, wet: number, slow: number): { frames: CoachFrame[]; wetFrom: number } {
  const a = synthSession(dry);
  const b = synthSession(wet, { corners: [{ dist: 400, vmin: 80 - slow }, { dist: 950, vmin: 110 - slow }, { dist: 1500, vmin: 95 - slow }], brakeLen: 200, straightSpeed: 240 });
  const last = a[a.length - 1];
  return {
    frames: [...a, ...b.map((f) => ({ ...f, lapNum: f.lapNum + dry, elapsed: f.elapsed + last.elapsed + 0.05, lastLapTime: f.lastLapTime || last.lapTime }))],
    wetFrom: dry + 1,
  };
}

async function rainArrives(): Promise<void> {
  section("audit 30/12 — la pluie n'est pas une faute du pilote (A-6, sec puis pluie)");
  const { frames, wetFrom } = dryThenWet(9, 9, 15);
  const app = await fakeCoach();
  const said: string[] = [];
  let measured = 0;
  setStintMode(true);
  const offs = [
    onCoachSpeak((m) => said.push(`conseil ${m.suffix}`)),
    onCoachStint((a) => said.push(a.suffix)),
    onCoachLine((a) => said.push(a.suffix)),
    onCoachEvent((e) => {
      if (e.type === "corner-passed" && e.measurement.lapNum >= wetFrom) measured++;
    }),
  ];
  try {
    // Trajectoire : à la corde au sec, large sous l'eau.
    const side = (f: CoachFrame) => [400, 950, 1500].some((a) => Math.abs(f.dist - a) <= 30);
    await drive(app, frames, (f) => {
      const wet = f.lapNum >= wetFrom;
      return { wet: wet ? 0.6 : 0, lat: side(f) ? (wet ? 1 : 5) : -5, edge: side(f) ? 6 : -6 };
    });
    ok(app.db.length > 0, "référence prise au sec");
    ok(measured >= 15, `virages mesurés sous la pluie (${measured})`);
    eq(said, [], "ni « que d'habitude », ni pneus fatigués, ni corde manquée");
  } finally {
    offs.forEach((off) => off());
    setStintMode(false);
    await app.close();
  }
}

async function twoBuilds(): Promise<void> {
  section("audit 30/12 — référence d'une ancienne version du jeu (A-7)");
  const frames = synthSession(5);
  const old = { ...refFromLap(frames), game_build: "0.9", lap_time: 20 };
  const app = await fakeCoach([old]);
  try {
    await drive(app, frames, () => ({ build: "1.0" }));
    const mark = app.calls.indexOf("coach_ref_mark_stale");
    ok(mark >= 0 && mark < app.calls.indexOf("coach_ref_load"), "l'ancienne référence est périmée avant la lecture");
    eq(app.db[0].kind, "stale", "ancienne version : périmée, bien que plus rapide");
    ok(app.db.some((r) => r.kind === "best" && r.game_build === "1.0"), "un tour de la version actuelle devient la référence");
  } finally {
    await app.close();
  }
  const same = await fakeCoach([{ ...old, game_build: "1.0" }]);
  try {
    await drive(same, synthSession(2), () => ({ build: "1.0" }));
    eq(same.db[0].kind, "best", "même version : gardée");
  } finally {
    await same.close();
  }
}

// ── A-8, A-13, A-15 : contexte en course ─────────────────────────────────────

function liveCtx(o: { player?: object; telemetry?: object; extended?: object } = {}): string {
  const d = sampleLiveData(300);
  return buildLiveContext({ ...d, player: { ...d.player!, ...o.player }, telemetry: { ...d.telemetry!, ...o.telemetry }, extended: { ...d.extended!, ...o.extended } } as LiveData);
}

function liveContext(): void {
  section("audit 30/12 — dernier tour et numéro du tour envoyés à l'IA (A-8, A-15)");
  const times = { last_lap_time: 214.7, best_lap_time: 214.3, lap_delta: -0.512, total_laps: 12 };
  const txt = liveCtx({ player: times });
  const last = txt.split("\n").find((l) => l.startsWith("Last lap:")) ?? "";
  ok(last.includes("+0.400s"), `dernier tour contre meilleur : +0,400 (${last})`);
  ok(!last.includes("0.512"), "l'écart du tour en cours n'est pas donné pour le dernier tour");
  ok(!/\d{3} vs best/.test(liveCtx({ player: { ...times, last_lap_time: 0 } }).split("\n").find((l) => l.startsWith("Last lap:")) ?? ""), "pas de dernier tour : aucun écart");
  ok(/12 laps completed/.test(txt) && /now on lap 13/.test(txt), "12 tours faits, donc 13e tour en cours");

  section("audit 30/12 — ressource qui limite le relais (A-13)");
  const saved = engineer.energy.perLap;
  const stint = (perLap: number | null, fuel: number, ve = 0.4) => {
    engineer.energy.perLap = () => perLap;
    try {
      return liveCtx({ telemetry: { fuel_laps_remaining: fuel }, extended: { virtual_energy: ve } }).split("\n").find((l) => l.startsWith("Stint range:")) ?? "";
    } finally {
      engineer.energy.perLap = saved;
    }
  };
  const byFuel = stint(0.05, 6.5);
  ok(/8\.0 laps on virtual energy/.test(byFuel) && /6\.5 laps on fuel/.test(byFuel) && /limiting resource: FUEL/.test(byFuel), `l'essence limite (${byFuel})`);
  ok(/limiting resource: VIRTUAL ENERGY/.test(stint(0.05, 12)), "l'énergie limite");
  ok(/not known yet/.test(stint(null, 0)), "rien de mesuré : aucune ressource désignée");
  for (const l of LANGS) {
    ok(radioSystemPrompt(l).includes("limiting resource"), `${l} : la radio suit la ressource qui limite`);
    ok(systemPrompt(l).includes("limiting resource"), `${l} : l'analyse aussi`);
  }

  section("audit 30/12 — classement pluie annoncé comme tel (A-15)");
  const pos = { rank: 4, drivers: 10, top_pct: 40, gap_best: 1.2, gap_median: -0.5, version: "1.0" } as CommunityPosition;
  const ref = { best: 120, mine: [40, 40, 40] as [number, number, number], car: "X", pos, rows: [] };
  ok(/drivers on this combo, dry & clean aids/.test(summarizeCommunityReference(ref)), "sec : inchangé");
  const wet = summarizeCommunityReference({ ...ref, wet: true });
  ok(!/\bdry\b/.test(wet.split("\n")[0]) && /wet/.test(wet.split("\n")[0]), "pluie : plus de « dry » dans le titre");
}

// ── A-9, A-10, T-7 : demande de setup ────────────────────────────────────────

function setupRequests(): void {
  section("audit 30/12 — « sur Monza » n'est pas un setup « sûr » (A-9)");
  const profile = (q: string) => profileFromQuestion(q).profile;
  eq(profile("Setup complet pour la course sur Monza"), "race", "course sur Monza : profil course");
  eq(profile("fais-moi un setup sur Spa"), null, "« sur Spa » : style du pilote");
  eq(profile("Sure, make me a race setup"), "race", "« sure » anglais n'est pas « sûre »");
  eq(profile("Bien sûr, fais-moi un setup"), null, "« bien sûr » : pas un profil");
  eq(profile("je veux un setup sûr pour la course"), "stable", "« sûr » : stable");
  eq(profile("une voiture très sure et facile à conduire"), "stable", "sans accent, « très sure » : stable");
  eq(profile("un setup plus sur"), "stable", "« plus sur » en fin de phrase : stable");

  section("audit 30/12 — demande de setup dans les 9 langues (A-10)");
  const build: [string, string[]][] = [
    ["fr", ["fais-moi un setup complet pour Spa", "crée-moi un réglage pour Monza"]],
    ["en", ["make me a setup for Monza", "full setup for Spa please"]],
    ["es", ["hazme un setup para Monza", "crea un reglaje completo para Spa"]],
    ["de", ["erstelle mir ein Setup für Spa", "mach mir eine komplette Abstimmung für Monza"]],
    ["it", ["crea un assetto completo per Imola", "fammi un setup per Monza"]],
    ["pt", ["faz-me um setup para Monza", "cria um acerto completo para Spa", "gera uma configuração para Imola"]],
    ["nl", ["maak een setup voor Spa", "geef me een volledige afstelling voor Monza", "schrijf een setup voor de race"]],
    ["pl", ["zrób mi setup na Spa", "przygotuj kompletne ustawienia na Monzę", "stwórz pełny setup"]],
    ["ru", ["сделай мне сетап для Спа", "подготовь полные настройки для Монцы", "создай настройку для гонки"]],
  ];
  for (const [l, qs] of build) for (const q of qs) ok(isSetupBuildRequest(q), `${l} « ${q} »`);
  const not: [string, string[]][] = [
    ["fr", ["compare mon setup complet", "je gère mon setup", "donne-moi des conseils de réglage"]],
    ["en", ["compare my full setup", "what do you think of race day setup"]],
    ["pt", ["analisa o meu setup completo", "qual é o melhor setup para Spa", "dá-me conselhos sobre o acerto"]],
    ["nl", ["vergelijk mijn volledige setup", "wat is de beste setup voor Spa", "geef advies over mijn afstelling"]],
    ["pl", ["porównaj moje pełne ustawienia", "jaki jest najlepszy setup na Spa", "daj mi rady co do ustawień"]],
    ["ru", ["сравни мой полный сетап", "какой сетап лучше для Спа", "дай совет по настройкам"]],
  ];
  for (const [l, qs] of not) for (const q of qs) ok(!isSetupBuildRequest(q), `${l} « ${q} » : pas une fabrication`);
  const want: [string, string][] = [
    ["cria um setup estável para a corrida", "stable"], ["cria um setup para a corrida", "race"], ["faz um setup para iniciante", "beginner"],
    ["maak een stabiele setup", "stable"], ["maak een setup voor de wedstrijd", "race"], ["maak een setup voor de kwalificatie", "qualif"],
    ["zrób stabilny setup", "stable"], ["zrób setup na wyścig", "race"], ["zrób setup dla początkującego", "beginner"], ["zrób setup na kwalifikacje", "qualif"],
    ["сделай стабильный сетап", "stable"], ["сделай сетап для гонки", "race"], ["сделай сетап для новичка", "beginner"], ["сделай сетап для квалификации", "qualif"],
  ];
  for (const [q, p] of want) eq(profile(q), p as never, `« ${q} »`);
  for (const q of ["cria um setup para chuva", "maak een setup voor regen", "zrób setup na deszcz", "сделай сетап для дождя"]) ok(profileFromQuestion(q).wet, `pluie : « ${q} »`);
}

// ── A-11, T-7 : écarts en unités impériales ──────────────────────────────────

function imperialGaps(): void {
  section("audit 30/12 — un écart de température n'est pas une température (A-11)");
  const ai = (s: string) => aiUnitText(s, { mph: true, imperial: true });
  const gaps: [string, string][] = [
    ["22 °C de plus que la cible", "40 °F de plus que la cible"],
    ["front: inner edge 14°C hotter", "front: inner edge 25°F hotter"],
    ["10°C below the window", "18°F below the window"],
    ["un écart de 10 °C", "un écart de 18 °F"],
    ["a 10°C difference", "a 18°F difference"],
    ["5 °C más caliente", "9 °F más caliente"],
    ["10 °C wärmer", "18 °F wärmer"],
    ["10 °C in più", "18 °F in più"],
    ["10 °C a mais", "18 °F a mais"],
    ["10 °C warmer dan links", "18 °F warmer dan links"],
    ["10 °C więcej", "18 °F więcej"],
    ["10 °C больше", "18 °F больше"],
  ];
  for (const [a, b] of gaps) eq(ai(a), b, a);
  for (const [a, b] of [["track 31°C", "track 88°F"], ["FL 85°C · FR 85°C", "FL 185°F · FR 185°F"], ["+12°C vs avg", "+22°F vs avg"], ["Tyres at 85 °C, plus grippy", "Tyres at 185 °F, plus grippy"], ["piste à 31 °C mais humide", "piste à 88 °F mais humide"], ["at 31°C more grip", "at 88°F more grip"], ["FL 110°C too hot", "FL 230°F too hot"]] as const)
    eq(ai(a), b, `inchangé : ${a}`);

  // Liste « contre la température idéale » : chaque écart porte son unité et se convertit.
  const d = sampleLiveData(0);
  const wheels = d.telemetry!.wheels.map((w) => ({ ...w, optimal_temp: 95 }));
  const mean = { temp: [85, 85, 100, 100], temp3: [[85, 85, 85], [85, 85, 85], [100, 100, 100], [100, 100, 100]], spanS: 90 } as never;
  const line = (ai(buildTyreInsights({ ...d, telemetry: { ...d.telemetry!, wheels } } as LiveData, mean)).split("\n").find((l) => l.startsWith("Versus")) ?? "");
  ok(line.includes("203°F") && /FL 18°F below/.test(line) && /RL 9°F above/.test(line), `écarts à l'idéal convertis (${line})`);
}

// ── A-12, T-7 : mauvaise unité ───────────────────────────────────────────────

function wrongUnit(): void {
  section("audit 30/12 — un chiffre juste avec la mauvaise unité est refusé (A-12)");
  const sources = "Air 22°C · track 31°C · rain 45% · fuel 40.0 L (3.20 L/lap) · range 12.5 laps · gap 8.4 s · apex 96 km/h";
  const ask = (answer: string, lang: string, src = sources) => checkVoiceAnswer({ answer, sources: src, question: "fuel?", lang })?.reason ?? null;
  const bad: [string, string][] = [
    ["fr", "Il te reste 31 litres."], ["en", "You have 31 litres left."], ["es", "Te quedan 31 litros."], ["de", "Du hast noch 31 Liter."], ["it", "Ti restano 31 litri."],
    ["pt", "Restam 31 litros."], ["nl", "Je hebt nog 31 liter."], ["pl", "Zostało 31 litrów."], ["ru", "Осталось 31 литров."],
  ];
  for (const [l, a] of bad) eq(ask(a, l), "number", `${l} « ${a} » (31 est la piste en °C)`);
  const good: [string, string][] = [
    ["fr", "La piste est à 31 degrés, il te reste 40 litres."], ["en", "Track is 31 degrees, 45 percent rain."], ["de", "Die Strecke hat 31 Grad."], ["es", "La pista está a 31 grados."],
    ["it", "La pista è a 31 gradi."], ["pt", "A pista está a 31 graus."], ["nl", "De baan is 31 graden."], ["pl", "Tor ma 31 stopni."], ["ru", "Трасса 31 градус."],
    ["fr", "Tu es à 96 km/h à la corde, écart 8,4 secondes."], ["fr", "Consommation 3,2 litres par tour."],
  ];
  for (const [l, a] of good) eq(ask(a, l), null, `${l} « ${a} » : juste`);
  for (const [l, a, src] of [["fr", "La 14 s'arrête, la 27 m'a doublé, la 38 l'a suivie.", "14 laps · 27 °C · 38 %"], ["ru", "Запас 12 с половиной кругов.", "range 12 laps"]] as const) eq(ask(a, l, src), null, `« ${a} » : pas des unités`);
  eq(ask("Il te reste 31 litres.", "fr", "Rubber 31 / 40"), null, "source sans unité : le doute profite à la réponse");
  eq(ask("Il te reste 31 litres.", "fr", "track 31°C · fuel 31.2 L"), null, "le même chiffre existe aussi en litres");
}

// ── A-14 : LMP3 et Innovative ────────────────────────────────────────────────

function noReferenceClasses(): void {
  section("audit 30/12 — aucun repère de freinage inventé pour la LMP3 et l'Innovative (A-14)");
  const track = "Autodromo Nazionale Monza";
  for (const carClass of ["LMP3", "Innovative", "NASCAR"]) {
    eq(buildBrakingGuideText({ track, carClass }), "", `${carClass} : aucun repère envoyé à l'IA`);
    eq(macroForCombo({ track, carClass }).length, 0, `${carClass} : aucune annonce avant freinage`);
  }
  for (const carClass of ["Hypercar", "LMP2", "GT3", ""]) {
    ok(buildBrakingGuideText({ track, carClass }).length > 200, `${carClass || "classe inconnue"} : repères inchangés`);
    ok(macroForCombo({ track, carClass }).length > 0, `${carClass || "classe inconnue"} : annonces inchangées`);
  }
}

// ── A-15 : « Stop » ──────────────────────────────────────────────────────────

async function stopStream(): Promise<void> {
  section("audit 30/12 — « Stop » arrête la requête de l'IA (A-15)");
  const g = globalThis as unknown as Record<string, unknown>;
  const before = g.window;
  const calls: { cmd: string; id: unknown }[] = [];
  const handlers = new Map<number, (e: unknown) => void>();
  let next = 1;
  let onLine: ((e: unknown) => void) | null = null;
  let finish: (() => void) | null = null;
  g.window = {
    __TAURI_INTERNALS__: {
      transformCallback: (cb: (e: unknown) => void) => {
        handlers.set(next, cb);
        return next++;
      },
      invoke: async (cmd: string, a: Record<string, unknown> = {}) => {
        if (cmd.startsWith("ai_chat")) calls.push({ cmd, id: a.streamId });
        if (cmd === "plugin:event|listen") {
          onLine = handlers.get(a.handler as number) ?? null;
          return next++;
        }
        if (cmd === "ai_chat_stream") await new Promise<void>((r) => (finish = r));
        if (cmd === "ai_chat_stream_cancel") finish?.();
        return null;
      },
    },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
  };
  const tick = async () => {
    for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
  };
  const start = (signal: AbortSignal, tokens: string[] = []) =>
    converseStream({
      provider: openaiProvider,
      model: "m", apiKey: "k", lang: "fr", history: [{ role: "user", content: "question" }], maxTokens: 50, onToken: (x) => tokens.push(x), signal,
    } as Parameters<typeof converseStream>[0]);
  const bounded = <T,>(p: Promise<T>) => Promise.race([p, new Promise<"bloqué">((r) => setTimeout(() => r("bloqué"), 200))]);
  try {
    const stop = new AbortController();
    const tokens: string[] = [];
    const answer = start(stop.signal, tokens);
    await tick();
    (onLine as ((e: unknown) => void) | null)?.({ event: "x", id: 1, payload: 'data: {"choices":[{"delta":{"content":"Début"}}]}' });
    stop.abort();
    eq(await bounded(answer), "Début", "la demande se termine tout de suite, le texte reçu est rendu");
    eq(calls.map((c) => c.cmd), ["ai_chat_stream", "ai_chat_stream_cancel"], "le serveur est prévenu, rien n'est relancé ailleurs");
    ok(!!calls[0]?.id && calls[0]?.id === calls[1]?.id, "c'est bien ce flux qui est arrêté");

    calls.length = 0;
    const gone = new AbortController();
    gone.abort();
    await bounded(start(gone.signal));
    eq(calls.filter((c) => c.cmd === "ai_chat_stream").length, 0, "arrêt avant l'envoi : aucune requête");
  } finally {
    (finish as (() => void) | null)?.();
    // Désabonnement asynchrone : fini avant de rendre la fenêtre d'origine.
    for (let i = 0; i < 5; i++) await tick();
    g.window = before;
  }
  const panel = readFileSync("src/components/AICoachPanel.tsx", "utf8");
  const body = (name: string) => panel.slice(panel.indexOf(`const ${name} = `), panel.indexOf("\n  };", panel.indexOf(`const ${name} = `)));
  for (const f of ["stopGeneration", "newChat", "openChat"]) ok(body(f).includes("abandonTurn()"), `panneau : ${f} arrête la requête`);
  ok(readFileSync("src-tauri/src/lib.rs", "utf8").includes("commands::ai::ai_chat_stream_cancel"), "commande enregistrée côté Rust");
}

// ── T-6, T-7 : tests qui manquaient ──────────────────────────────────────────

function missingTests(): void {
  section("audit 30/12 — mapMacroToWindows (T-6)");
  const win = (n: number, apexDist: number) => ({ corner_uid: `c${apexDist}`, n, apexDist, brakeDist: apexDist - 80 }) as unknown as CoachWindow;
  const macro = macroForCombo({ track: "Autodromo Nazionale Monza", carClass: "GT3" });
  const official = ([["2", "Prima Variante", 700], ["5", "Variante della Roggia", 2100], ["6", "Lesmo 1", 2500], ["7", "Lesmo 2", 2850], ["8", "Variante Ascari", 4000], ["11", "Curva Alboreto", 5000]] as const).map(
    ([n, name, dist]) => ({ n, name, dist }) as NamedCorner,
  );
  const wins = [win(1, 710), win(2, 2110), win(3, 2490), win(4, 2860), win(5, 4010), win(6, 5010)];
  const named = (m: MacroCorner[], w: CoachWindow[]) => Object.fromEntries(mapMacroToWindows("monza", m, w, official, 5793).filter((x) => x.windowIndex != null).map((x) => [x.corner.number, w[x.windowIndex!].apexDist]));
  eq(named(macro, wins), { "T1-T2": 710, "T5-T6": 2110, T7: 2490, T8: 2860, "T9-T10": 4010, T11: 5010 }, "chaque virage à sa place");
  eq(named(macro, wins.filter((w) => w.apexDist !== 2110)), { "T1-T2": 710, T7: 2490, T8: 2860, "T9-T10": 4010, T11: 5010 }, "un virage non détecté ne décale pas les suivants");
  eq(named([], wins), {}, "guide vide : rien");

  section("audit 30/12 — lignes de flux des quatre fournisseurs (T-7)");
  const cases: [string, { parseStreamChunk: (l: string) => unknown }, [string, unknown, string][]][] = [
    ["anthropic", anthropicProvider, [
      ['data: {"type":"content_block_delta","delta":{"text":"Salut"}}', { kind: "text", text: "Salut" }, "texte"],
      ["event: content_block_delta", null, "ligne d'événement ignorée"],
      ['data: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}', { kind: "error", message: "Overloaded" }, "erreur en cours de flux"],
      ['data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}', { kind: "stop", reason: "max_tokens" }, "réponse coupée"],
      ['data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}', null, "fin normale"],
    ]],
    ["google", googleProvider, [
      ['data: {"candidates":[{"content":{"parts":[{"text":"Salut"}]}}]}', { kind: "text", text: "Salut" }, "texte"],
      ['data: {"candidates":[{"content":{"parts":[{"text":"fin"}]},"finishReason":"MAX_TOKENS"}]}', { kind: "text", text: "fin", stop: "MAX_TOKENS" }, "dernier texte et coupure ensemble"],
      ['data: {"candidates":[{"finishReason":"SAFETY"}]}', { kind: "stop", reason: "SAFETY" }, "réponse filtrée"],
      ['data: {"candidates":[{"finishReason":"STOP"}]}', null, "fin normale"],
    ]],
    ["ollama", ollamaProvider, [
      ['{"message":{"content":"Salut"},"done":false}', { kind: "text", text: "Salut" }, "texte"],
      ['{"error":"model not found"}', { kind: "error", message: "model not found" }, "erreur"],
      ['{"message":{"content":""},"done":true,"done_reason":"length"}', { kind: "stop", reason: "length" }, "réponse coupée"],
      ['{"message":{"content":"fin"},"done":true,"done_reason":"length"}', { kind: "text", text: "fin", stop: "length" }, "dernier texte et coupure ensemble"],
      ['{"message":{"content":""},"done":true,"done_reason":"stop"}', null, "fin normale"],
    ]],
    ["compatible OpenAI", openaiProvider, [
      ['data: {"choices":[{"delta":{"content":"Salut"}}]}', { kind: "text", text: "Salut" }, "texte"],
      ["data: [DONE]", null, "fin du flux"],
      ['data: {"error":{"message":"Quota"}}', { kind: "error", message: "Quota" }, "erreur dans un corps 200"],
      ['data: {"choices":[{"delta":{"content":"fin"},"finish_reason":"length"}]}', { kind: "text", text: "fin", stop: "length" }, "dernier texte et coupure ensemble"],
      ['data: {"choices":[{"delta":{},"finish_reason":"content_filter"}]}', { kind: "stop", reason: "content_filter" }, "réponse filtrée"],
      [": keep-alive", null, "commentaire ignoré"],
    ]],
  ];
  for (const [name, p, lines] of cases) {
    for (const [line, want, what] of lines) eq(p.parseStreamChunk(line), want, `${name} : ${what}`);
    eq(p.parseStreamChunk("data: {pas du json"), null, `${name} : ligne abîmée ignorée`);
  }
  ok((googleProvider.parseStreamChunk('data: {"promptFeedback":{"blockReason":"SAFETY"}}') as { kind: string }).kind === "error", "google : invite bloquée");

  section("audit 30/12 — deuxième question en course (T-7)");
  const q = (display: string, lap: string): LiveTurn => ({ role: "user", content: `${display}\n\n${LIVE_DATA_HEADER}\n${lap}`, display, live: true });
  let thread: LiveTurn[] = [q("Ma position ?", "Lap 3, P8"), { role: "assistant", content: "Huitième." }];
  thread = [...dropOldLiveData(thread), q("Et maintenant ?", "Lap 20, P4"), { role: "assistant", content: "Quatrième." }];
  thread = [...dropOldLiveData(thread), q("L'essence ?", "Lap 21, 30 L")];
  const all = thread.map((x) => x.content).join("\n");
  ok(!all.includes("Lap 3,") && !all.includes("Lap 20,") && all.includes("Lap 21, 30 L"), "seules les données de la dernière question partent");
  eq(all.split(LIVE_DATA_HEADER).length - 1, 1, "un seul bloc de données");
  eq(thread.filter((x) => x.role === "user").map((x) => x.display), ["Ma position ?", "Et maintenant ?", "L'essence ?"], "les questions restent");
}

// ── Répartition du temps entre les virages ───────────────────────────────────

function cornerTimes(): void {
  section("audit 30/12 — temps réparti entre les virages");
  // 200 points tous les 10 m ; deux virages : freinages en 600 m et 1 400 m, cordes en 700 m et 1 500 m.
  const n = 200;
  const dist = Array.from({ length: n }, (_, i) => i * 10);
  const shape = (b1: number, b2: number) =>
    dist.map((d) => {
      let v = 250;
      for (const [b, a] of [[b1, 700], [b2, 1500]]) {
        if (d >= b && d <= a) v = 250 - (150 * (d - b)) / (a - b);
        else if (d > a && d < a + 300) v = Math.min(v, 100 + (150 * (d - a)) / 300);
      }
      return v;
    });
  const corners: Corner[] = [
    { n: 1, brakeIdx: 60, brakeDist: 600, apexIdx: 70, minSpeed: 100 },
    { n: 2, brakeIdx: 140, brakeDist: 1400, apexIdx: 150, minSpeed: 100 },
  ];
  const ramp = (from: number, to: number, s: number) => (d: number) => (d <= from ? 0 : d >= to ? s : (s * (d - from)) / (to - from));
  const delta = (...parts: ((d: number) => number)[]) => dist.map((d) => parts.reduce((x, f) => x + f(d), 0));
  const brake = (b1: number, b2: number) => dist.map((d) => ((d >= b1 && d < 690) || (d >= b2 && d < 1490) ? 80 : 0));
  const gas = dist.map((d) => ((d >= 600 && d <= 710) || (d >= 1400 && d <= 1510) ? 0 : 100));

  // La référence freine 60 m plus tôt au virage 2 : ce que je gagne là est au virage 2.
  const late = analyzeLap(corners, shape(600, 1400), dist, delta(ramp(1340, 1400, -0.2)), shape(600, 1340), brake(600, 1400), gas);
  approx(late.corners[0].timeLost!, 0, 0.02, "virage 1 : rien");
  approx(late.corners[1].timeLost!, -0.2, 0.02, "freiner plus tard que la référence compte au virage suivant");
  approx(late.corners[1].phaseLoss!.braking, -0.2, 0.02, "… dans sa phase de freinage");

  // Lever de pied 80 m avant le freinage du virage 2.
  const mine = shape(600, 1400).map((v, i) => (dist[i] >= 1320 && dist[i] < 1400 ? 250 - (dist[i] - 1320) / 4 : dist[i] >= 1400 && dist[i] <= 1500 ? Math.min(v, 230) : v));
  const lift = analyzeLap(corners, mine, dist, delta(ramp(1320, 1400, 0.15)), shape(600, 1400), brake(600, 1400), gas);
  approx(lift.corners[1].timeLost!, 0.15, 0.02, "lever de pied avant le freinage : perdu au virage 2");
  approx(lift.corners[0].timeLost!, 0, 0.02, "… pas en sortie du virage 1");

  // Perte entre la ligne et le premier freinage : ligne droite du dernier virage.
  const start = analyzeLap(corners, shape(600, 1400), dist, delta(ramp(0, 500, 0.3)), shape(600, 1400), brake(600, 1400), gas);
  approx(start.corners[1].timeLost!, 0.3, 0.02, "début du tour : compté en sortie du dernier virage");
  approx(start.corners[1].phaseLoss!.exit, 0.3, 0.02, "… en sortie");
  eq(start.corners[1].focusRank, 1, "et ce virage ressort");

  // Rien ne se perd : la somme des virages est l'écart du tour, et celle des phases l'écart du virage.
  const mix = delta(ramp(0, 500, 0.3), ramp(650, 800, 0.1), ramp(1340, 1400, -0.2), ramp(1520, 1900, 0.05));
  const a = analyzeLap(corners, shape(600, 1400), dist, mix, shape(600, 1340), brake(600, 1400), gas);
  approx(a.corners.reduce((s, c) => s + c.timeLost!, 0), mix[n - 1] - mix[0], 1e-9, "somme des virages = écart du tour");
  for (const c of a.corners) approx(c.phaseLoss!.braking + c.phaseLoss!.mid + c.phaseLoss!.exit, c.timeLost!, 1e-9, `virage ${c.n} : les phases font le total`);
}

export async function run(): Promise<void> {
  constantError();
  oldImpact();
  liveContext();
  setupRequests();
  imperialGaps();
  wrongUnit();
  noReferenceClasses();
  missingTests();
  cornerTimes();
  await rainArrives();
  await twoBuilds();
  await stopStream();
}
