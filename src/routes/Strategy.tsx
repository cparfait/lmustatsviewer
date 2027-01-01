import { FUEL_S_PER_L } from "@/lib/insights/degradation";
import { converts, fmtUnit, fromUnit, toUnit, unitDigits, unitName } from "@/lib/units";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowLeft, ArrowRight, CheckCircle2, Circle, CircleHelp, ClipboardCheck, Download, Fuel, Moon, RotateCcw, Save, Trash2, Users, Wrench } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { isTauri, live, type LiveData, type PitMenuItem } from "@/lib/api";
import { energyPerLap } from "@/lib/engineer/answers";
import { pitMenuErrorKey } from "@/lib/lmuRest";
import { confirmDialog, promptDialog, toastError, toastSuccess } from "@/stores/dialogs";
import { pitLossMapsOf, useAppStore } from "@/stores/app";
import { measuredPitLoss } from "@/lib/storedPitLoss";
import { usePageState } from "@/lib/usePageState";
import { GOALS, OPTIONAL, REQUIRED, emptyPrep, fuelAtMult, isDone, ready, sheetWear, wearAtMult, wetRun, type PrepMeasures, type PrepState, type PrepTask } from "@/lib/racePlan/prep";
import { fuelMultOf, usePrepStore, wearMultOf } from "@/lib/racePlan/useRacePrep";
import { communityRace, ownLiveries, pickCommunityCar, wearFor } from "@/lib/communityRace";
import { clock, hm, nextPlannedStop, planStints, wholeStintLaps, type Plan, type TyreSet } from "@/lib/racePlan/stintPlan";
import { savePlannedStops } from "@/lib/racePlan/planStore";
import { cleanPlanName, findPlan, sameSheet, useSavedPlans, type SheetSnapshot } from "@/lib/racePlan/savedPlans";
import { planStop } from "@/lib/racePlan/stopPlan";
import { trackSun } from "@/lib/racePlan/sun";
import { predictStop } from "@/lib/racePlan/stopTime";
import { lastStopModel } from "@/lib/insights/useRaceInsights";
import { cn } from "@/lib/utils";
import { expandGlobalTyres } from "@/lib/engineer/pitVoice";
import { CLIFF_PCT, WHEELS } from "@/lib/engineer/tyres";
import { TITLE_PANEL } from "@/lib/titles";

/** « 1:58.4 » → 118,4 s ; « 118.4 » accepté aussi ; 0 si illisible. */
function parseLap(s: string): number {
  const m = /^(\d+):(\d{1,2}(?:[.,]\d+)?)$/.exec(s.trim());
  if (m) return Number(m[1]) * 60 + Number(m[2].replace(",", "."));
  const n = Number(s.trim().replace(",", "."));
  return s.trim() && isFinite(n) && n > 0 ? n : 0;
}

/** « 6:00 » → 6 h ; « 15:30 » → 15,5 ; NaN si illisible. */
function parseHm(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (m) return Number(m[2]) < 60 ? Number(m[1]) + Number(m[2]) / 60 : NaN;
  const n = Number(s.trim().replace(",", "."));
  return s.trim() && isFinite(n) ? n : NaN;
}

/** Nombre saisi (virgule acceptée) ; null si vide, NaN si illisible. */
function parseNum(s: string): number | null {
  if (!s.trim()) return null;
  const n = Number(s.trim().replace(",", "."));
  return isFinite(n) ? n : NaN;
}

function fmtLap(s: number): string {
  if (!(s > 0)) return "";
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
}

const round = (v: number, d: number) => String(Math.round(v * 10 ** d) / 10 ** d);

function comboLabel(c: string): string {
  const [track, car] = c.split("::");
  return car ? `${track} — ${car}` : c;
}

const STEP_IDS = ["strategy-step-1", "strategy-step-2", "strategy-step-3"] as const;

// ───────────────────────────── Feuille : état ─────────────────────────────

interface SheetForm {
  duration: string;
  start: string;
  date: string;
  track: string;
  lap: string;
  stintLaps: string;
  loss: string;
  fuel: string;
  tank: string;
  energy: string;
  /** Usure du pneu le plus sollicité (% de gomme par tour). */
  wear: string;
  /** Usure mesurée des quatre roues (« 1.2;0.9;1;0.8 »), sans champ à l'écran (`sheetWear`). */
  wearWheels: string;
  /** Tour de formation compté dans le carburant du 1er relais ("yes" / "no"). */
  formation: string;
  tyreEvery: string;
  drivers: string;
  mode: "rotate" | "balance";
  perDriver: string;
  maxDrive: string;
}
type FieldKey = keyof SheetForm;
/** D'où vient la valeur d'un champ pré-rempli (badge à côté du libellé). */
type Origin = "game" | "prep" | "community";

const emptyForm = (): SheetForm => ({
  duration: "",
  start: "15:00",
  date: new Date().toISOString().slice(0, 10),
  track: "",
  lap: "",
  stintLaps: "",
  loss: "",
  fuel: "",
  tank: "",
  energy: "",
  wear: "",
  wearWheels: "",
  formation: "no",
  tyreEvery: "2",
  drivers: "",
  mode: "rotate",
  perDriver: "2",
  maxDrive: "",
});

/** Carburant à mettre, arrondi au-dessus (litre, ou dixième de gallon). */
const ceilVol = (litres: number): string =>
  converts("vol") ? `${(Math.ceil(toUnit("vol", litres) * 10) / 10).toFixed(1)} ${unitName("vol")}` : fmtUnit("vol", Math.ceil(litres));

/** Champ converti : la frappe reste telle quelle, la valeur relue ne s'affiche qu'à la sortie. */
function VolumeInput({ shown, example, className, onValue }: { shown: string; example: string; className?: string; onValue: (raw: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      value={draft ?? shown}
      placeholder={example}
      className={cn("placeholder:italic placeholder:text-muted-foreground/50", className)}
      onChange={(e) => {
        setDraft(e.target.value);
        onValue(e.target.value);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** Feuille relue du disque : champs inconnus ou abîmés au défaut, date passée ramenée à aujourd'hui. */
function reviveForm(stored: SheetForm): SheetForm {
  const base = emptyForm();
  const out = { ...base };
  for (const k of Object.keys(base) as FieldKey[]) {
    if (typeof stored[k] === "string") (out as Record<string, string>)[k] = stored[k];
  }
  if (out.mode !== "rotate" && out.mode !== "balance") out.mode = base.mode;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.date) || out.date < base.date) out.date = base.date;
  return out;
}

/** Usure mesurée en essais, au multiplicateur d'usure de la séance visée. */
function wearFields(m: PrepMeasures | undefined, mult: number): Partial<SheetForm> {
  const w = wearAtMult(m, mult);
  if (!w.perLap) return {};
  return { wear: round(w.perLap, 2), wearWheels: w.wheels?.map((v) => round(v, 2)).join(";") ?? "" };
}

/** Valeurs proposées par une séance du jeu en cours. */
function fromGame(d: LiveData): Partial<SheetForm> {
  const out: Partial<SheetForm> = {};
  if (d.session?.track) out.track = d.session.track;
  const best = d.player?.best_lap_time ?? 0;
  if (best > 0) out.lap = fmtLap(best);
  const tel = d.telemetry;
  if (tel && tel.fuel_consumption > 0) out.fuel = round(tel.fuel_consumption, 2);
  if (tel && tel.fuel_capacity > 0) out.tank = round(tel.fuel_capacity, 0);
  if ((d.extended?.virtual_energy ?? 0) > 0) {
    const e = energyPerLap(d);
    if (e && e > 0) out.energy = round(e * 100, 1);
  }
  const { byCombo, current } = usePrepStore.getState();
  if (d.session?.track && current.split("::")[0] === d.session.track) Object.assign(out, wearFields(byCombo[current]?.m, wearMultOf(d)));
  if (d.session && d.session.session >= 10 && d.session.end_et > 0) out.duration = hm(d.session.end_et);
  return out;
}

/**
 * Conso et usure de la communauté pour la voiture de la séance (D-93), quand ni le jeu
 * ni les essais ne les donnent encore. La conso arrive en fraction du réservoir : il faut
 * connaître le réservoir. Toutes deux sont en x1 : ramenées aux multiplicateurs de la séance.
 */
async function fromCommunity(d: LiveData): Promise<Partial<SheetForm>> {
  const me = d.standings.find((s) => s.is_player);
  const track = d.session?.track ?? "";
  if (!me || !track) return {};
  const [r, own] = await Promise.all([communityRace(track, me.vehicle_class), ownLiveries()]);
  const car = pickCommunityCar(r, me.vehicle_name || d.player?.vehicle || "", own);
  if (!car) return {};
  const out: Partial<SheetForm> = {};
  const tank = d.telemetry?.fuel_capacity ?? 0;
  if (car.fuel_per_lap && tank > 0 && !((d.extended?.virtual_energy ?? 0) > 0)) out.fuel = round(car.fuel_per_lap.value * tank * fuelMultOf(d), 2);
  if (car.energy_per_lap && (d.extended?.virtual_energy ?? 0) > 0) out.energy = round(Math.min(1, car.energy_per_lap.value * fuelMultOf(d)) * 100, 1);
  const wear = (d.weather?.path_wetness_avg ?? 0) > 0.1 ? null : wearFor(car, d.telemetry?.front_compound);
  if (wear) out.wear = round(wear * wearMultOf(d), 2);
  return out;
}

/**
 * Valeurs mesurées en essais pour un circuit × voiture. Conso, énergie et usure sont
 * rangées en x1 : on les ramène aux multiplicateurs (`fuelMult`, `wearMult`) de la
 * séance en cours (x1 hors jeu). `wet` : séance sous la pluie, ta conso sous la pluie si elle est
 * mesurée, sinon celle du sec.
 */
function fromPrep(combo: string, m: PrepMeasures | undefined, playerLoss: number | undefined, fuelMult: number, wearMult: number, wet: boolean): Partial<SheetForm> {
  const out: Partial<SheetForm> = { track: combo.split("::")[0] };
  if (m?.lapS) out.lap = fmtLap(m.lapS);
  else if (m?.bestS) out.lap = fmtLap(m.bestS * 1.01);
  const f = fuelAtMult(m, fuelMult);
  const rain = wet ? fuelAtMult(m, fuelMult, true) : {};
  const fuel = rain.fuelPerLap ?? f.fuelPerLap;
  const energy = rain.energyPerLap ?? f.energyPerLap;
  if (fuel) out.fuel = round(fuel, 2);
  if (m?.fuelCap) out.tank = round(m.fuelCap, 0);
  if (energy) out.energy = round(energy * 100, 1);
  Object.assign(out, wearFields(m, wearMult));
  const loss = m?.pitLossS ?? playerLoss;
  if (loss) out.loss = String(Math.round(loss));
  return out;
}

function useStintSheet() {
  const storeLoss = useAppStore((s) => s.pitLossSeconds);
  const playerName = useAppStore((s) => s.playerName);
  const [form, setForm] = usePageState<SheetForm>("strategy.form", emptyForm, { persist: true, revive: reviveForm });
  const [origin, setOrigin] = usePageState<Partial<Record<FieldKey, Origin>>>("strategy.origin", {}, { persist: true });
  const [pins, setPins] = usePageState<Record<number, string>>("strategy.pins", {}, { persist: true });
  /** Roues choisies à la main pour un arrêt (index du relais qui suit → jeu de roues). */
  const [tyreSets, setTyreSets] = usePageState<Record<number, TyreSet>>("strategy.tyreSets", {}, { persist: true });
  const [autoFilled, setAutoFilled] = usePageState("strategy.autoFilled", false);
  /** Stratégie enregistrée d'où vient la feuille ("" : aucune). */
  const [savedName, setSavedName] = usePageState("strategy.savedName", "", { persist: true });

  const edit = useCallback(
    (k: FieldKey, v: string) => {
      setForm((f) => ({ ...f, [k]: v, ...(k === "wear" ? { wearWheels: "" } : {}) }));
      setOrigin((o) => {
        if (!o[k]) return o;
        const n = { ...o };
        delete n[k];
        return n;
      });
      if (k === "drivers") setPins({});
    },
    [setForm, setOrigin, setPins],
  );

  /** Applique des valeurs proposées ; sans `force`, seuls les champs vides sont remplis. Renvoie le nombre de champs changés. */
  const apply = useCallback(
    (vals: Partial<SheetForm>, src: Origin, force: boolean): number => {
      const changed = (Object.keys(vals) as FieldKey[]).filter((k) => vals[k] != null && vals[k] !== "" && (force || !form[k]) && vals[k] !== form[k]);
      if (!changed.length) return 0;
      setForm((f) => {
        const n = { ...f };
        for (const k of changed) (n as Record<string, string>)[k] = vals[k] as string;
        return n;
      });
      setOrigin((o) => {
        const n = { ...o };
        for (const k of changed) n[k] = src;
        return n;
      });
      return changed.filter((k) => k !== "wearWheels").length;
    },
    [form, setForm, setOrigin],
  );

  const fillFromGame = useCallback(
    async (force: boolean): Promise<boolean> => {
      if (!isTauri()) return false;
      const d = await live.getData().catch(() => null);
      if (!d?.session) return false;
      // Feuille gardée pour un autre circuit : ne pas y mêler les mesures de cette séance.
      if (!force && form.track && form.track !== d.session.track) return true;
      const game = fromGame(d);
      apply(game, "game", force);
      // Ce que ni le jeu ni les essais ne donnent encore : la communauté, sans rien écraser.
      const comm = await fromCommunity(d).catch(() => ({}) as Partial<SheetForm>);
      for (const k of Object.keys(game) as FieldKey[]) delete comm[k];
      apply(comm, "community", false);
      return true;
    },
    [apply, form.track],
  );

  // Premier affichage : valeurs de la séance en cours dans les champs encore vides
  // (une fois une séance vraiment lue ; sinon on réessaie au prochain affichage).
  useEffect(() => {
    if (autoFilled) return;
    void fillFromGame(false).then((ok) => ok && setAutoFilled(true));
  }, [autoFilled, fillFromGame, setAutoFilled]);

  const reset = () => {
    setForm(emptyForm());
    setOrigin({});
    setPins({});
    setTyreSets({});
    setSavedName("");
  };

  const snapshot: SheetSnapshot = { form: { ...form }, origin: { ...origin } as Record<string, string>, pins, tyreSets };
  /** Remplace la feuille par une stratégie enregistrée. */
  const loadSnapshot = (name: string, s: SheetSnapshot) => {
    setForm(reviveForm(s.form as unknown as SheetForm));
    setOrigin(s.origin as Partial<Record<FieldKey, Origin>>);
    setPins(s.pins);
    setTyreSets(s.tyreSets);
    setSavedName(name);
  };

  // ── Lecture et contrôle des champs ──
  const durationH = parseHm(form.duration);
  const startH = parseHm(form.start);
  const lapS = parseLap(form.lap);
  const fuel = parseNum(form.fuel);
  const tank = parseNum(form.tank);
  const energyPct = parseNum(form.energy);
  const wearN = parseNum(form.wear);
  const lossN = parseNum(form.loss);
  const maxDriveH = form.maxDrive.trim() ? parseHm(form.maxDrive) : null;
  const typed = parseNum(form.stintLaps);
  /** Tours par relais déduits du réservoir et de la conso (si connus). */
  const autoStintLaps = useMemo(() => {
    const fuelLaps = fuel && fuel > 0 && tank && tank > 0 ? tank / fuel : null;
    const e = energyPct && energyPct > 0 ? energyPct / 100 : null;
    return wholeStintLaps(fuelLaps, e);
  }, [fuel, tank, energyPct]);
  const stintLaps = typed != null && !isNaN(typed) ? Math.floor(typed) : autoStintLaps;

  const errors: Partial<Record<FieldKey, string>> = {};
  if (form.duration.trim() && !(durationH > 0)) errors.duration = "strategy.errHm";
  if (form.start.trim() && !(startH >= 0 && startH < 24)) errors.start = "strategy.errClock";
  if (form.lap.trim() && !(lapS > 0)) errors.lap = "strategy.errLap";
  if (typed != null && !(typed >= 1)) errors.stintLaps = "strategy.errStintLaps";
  for (const k of ["fuel", "tank", "energy", "wear", "loss"] as const) {
    const v = parseNum(form[k]);
    if (v != null && !(v >= 0)) errors[k] = "strategy.errNumber";
  }
  if (maxDriveH != null && !(maxDriveH > 0)) errors.maxDrive = "strategy.errHm";

  const missing: FieldKey[] = [];
  if (!form.duration.trim()) missing.push("duration");
  if (!form.lap.trim()) missing.push("lap");
  if (stintLaps == null) missing.push("stintLaps");

  const driverList = useMemo(() => {
    const l = form.drivers.split(",").map((s) => s.trim()).filter(Boolean);
    return l.length ? l : [playerName || "—"];
  }, [form.drivers, playerName]);

  const sun = useMemo(() => (form.track ? trackSun(form.track, new Date(`${form.date}T12:00:00Z`)) : null), [form.track, form.date]);
  const lossS = lossN != null && !isNaN(lossN) ? lossN : storeLoss || 0;
  // Durée de chaque arrêt selon le carburant et les pneus (modèle mesuré au menu des
  // stands) + temps de voie mesuré ; seulement si la perte n'a pas été tapée à la main.
  const laneLoss = useAppStore((s) => s.pitLaneLoss);
  const stopModel = useMemo(() => lastStopModel(), []);
  const typedLoss = form.loss.trim() !== "" && !origin.loss;
  const stopLoss = useMemo(
    () =>
      !typedLoss && stopModel && laneLoss != null && laneLoss > 0
        ? (addedL: number | null, tyres: number, addedEnergy: number | null) =>
            laneLoss + predictStop(stopModel.model, addedL, tyres, addedEnergy)
        : null,
    [typedLoss, stopModel, laneLoss],
  );
  const valid = Object.keys(errors).length === 0 && missing.length === 0;

  const plan = useMemo<Plan | null>(
    () =>
      valid && stintLaps != null
        ? planStints({
            raceS: durationH * 3600,
            startHour: isNaN(startH) ? 0 : startH,
            lapS,
            stintLaps: Math.max(1, stintLaps),
            pitLossS: lossS,
            drivers: driverList,
            mode: form.mode,
            perDriver: Number(form.perDriver) || 1,
            tyreEvery: Number(form.tyreEvery) || 1,
            maxDriveS: maxDriveH != null ? maxDriveH * 3600 : null,
            sun,
            pins,
            tyreSets,
            fuelPerLap: fuel && fuel > 0 ? fuel : null,
            fuelSPerL: FUEL_S_PER_L,
            fuelCap: tank && tank > 0 ? tank : null,
            energyPerLap: energyPct && energyPct > 0 ? energyPct / 100 : null,
            wearPerLap: sheetWear(wearN, form.wearWheels),
            formationLap: form.formation === "yes",
            stopLoss,
          })
        : null,
    [valid, stintLaps, durationH, startH, lapS, lossS, driverList, form.mode, form.perDriver, form.tyreEvery, maxDriveH, sun, pins, tyreSets, fuel, tank, energyPct, wearN, form.wearWheels, form.formation, stopLoss],
  );

  // Arrêts gardés pour la radio (« prépare le prochain arrêt »), même page fermée.
  useEffect(() => {
    if (!plan) return;
    savePlannedStops(
      form.track,
      plan.stints.slice(1).map((s) => ({ fuelL: s.fuelL, energy: s.energy, tyres: s.tyres })),
    );
  }, [plan, form.track]);

  return {
    form, origin, pins, setPins, tyreSets, setTyreSets, edit, apply, fillFromGame, reset,
    snapshot, loadSnapshot, savedName, setSavedName,
    errors, missing, plan, driverList, sun, autoStintLaps, storeLoss,
    stopModel: stopLoss ? stopModel : null,
    startHour: isNaN(startH) ? 0 : startH,
    hasEnergy: energyPct != null && energyPct > 0,
  };
}
type Sheet = ReturnType<typeof useStintSheet>;

// ─────────────────────────── Menu des stands : état ───────────────────────────

function usePitMenu() {
  const [menu, setMenu] = useState<PitMenuItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Arrêts déjà faits dans la séance lue (pour proposer le prochain). */
  const [stopsDone, setStopsDone] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const read = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setMenu(await live.pitMenu());
      setError(null);
    } catch (e) {
      setMenu(null);
      setError(pitMenuErrorKey(e));
    }
    const d = await live.getData().catch(() => null);
    setStopsDone(d?.session && d.session.session >= 10 ? (d.player?.num_pitstops ?? null) : null);
  }, []);
  useEffect(() => {
    void read();
  }, [read]);
  return { menu, error, stopsDone, busy, setBusy, read };
}
type PitState = ReturnType<typeof usePitMenu>;

// ───────────────────────────────── Page ─────────────────────────────────

/**
 * Stratégie, en trois étapes : 1. mesurer la voiture en essais (coché tout
 * seul), 2. bâtir la feuille de relais à partir de ces mesures, 3. préparer
 * chaque arrêt dans le menu des stands du jeu depuis le plan.
 */
export function Strategy() {
  const { t } = useTranslation();
  const sheet = useStintSheet();
  const pit = usePitMenu();
  const gameWrites = useAppStore((s) => s.gameWrites);
  const byCombo = usePrepStore((s) => s.byCombo);
  const current = usePrepStore((s) => s.current);
  const [picked, setPicked] = usePageState("strategy.prepCombo", "", { selection: true });
  const combos = useMemo(() => {
    const all = new Set(Object.keys(byCombo));
    if (current) all.add(current);
    return [...all].sort();
  }, [byCombo, current]);
  const combo = picked && combos.includes(picked) ? picked : current || combos[0] || "";
  const prep = byCombo[combo] ?? emptyPrep();
  const doneCount = REQUIRED.filter((k) => isDone(prep, k)).length;

  const steps = [
    {
      title: t("strategy.step1"),
      status: !combo ? t("strategy.step1None") : ready(prep) ? t("strategy.ready") : t("strategy.step1Progress", { done: doneCount, total: REQUIRED.length }),
      done: !!combo && ready(prep),
    },
    {
      title: t("strategy.step2"),
      status: sheet.plan ? t("strategy.step2Done", { count: sheet.plan.stints.length, stops: sheet.plan.stops }) : t("strategy.step2Todo"),
      done: !!sheet.plan,
    },
    {
      title: t("strategy.step3"),
      status: !pit.menu ? t("strategy.step3Offline") : gameWrites ? t("strategy.step3Write") : t("strategy.step3Read"),
      done: !!pit.menu && gameWrites,
    },
  ];

  // Une étape à la fois (demande de Cris, 2026-12-14 : « on ne sait pas dans quel ordre
  // faire les choses ») : onglets d'étapes, bandeau « À faire maintenant » calculé.
  const [step, setStepRaw] = usePageState<number>("strategy.step", () => (combo && ready(prep) ? 1 : 0));
  const setStep = (i: number) => {
    setStepRaw(i);
    document.getElementById("strategy-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const firstTodo = REQUIRED.find((k) => !isDone(prep, k));
  const plan = sheet.plan;
  const nextAction: { text: string; go?: { label: string; step: number }; alt?: { label: string; step: number } } = plan
    ? pit.menu
      ? { text: t("strategy.nextInRace"), go: { label: t("strategy.goPit"), step: 2 } }
      : { text: t("strategy.nextRace", { count: plan.stints.length, stops: plan.stops }), go: { label: t("strategy.goPit"), step: 2 } }
    : !combo
      ? { text: t("strategy.nextDrive"), alt: { label: t("strategy.goPlanAnyway"), step: 1 } }
      : firstTodo
        ? {
            text: t("strategy.nextMeasure", { task: t(`strategy.task.${firstTodo}`), tip: t(`strategy.taskTip.${firstTodo}`) }),
            go: { label: t("strategy.goPrep"), step: 0 },
            alt: { label: t("strategy.goPlanAnyway"), step: 1 },
          }
        : { text: t("strategy.nextPlan"), go: { label: t("strategy.goPlan"), step: 1 } };

  const stepNav = (
    <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
      {step > 0 ? (
        <Button variant="ghost" size="sm" onClick={() => setStep(step - 1)}>
          <ArrowLeft className="mr-1 h-3.5 w-3.5" />
          {steps[step - 1].title}
        </Button>
      ) : (
        <span />
      )}
      {step < steps.length - 1 && (
        <Button size="sm" onClick={() => setStep(step + 1)}>
          {t("strategy.nextStep", { step: steps[step + 1].title })}
          <ArrowRight className="ml-1 h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );

  return (
    <div id="strategy-top" className="flex scroll-mt-4 flex-col gap-4">
      <div>
        <h1 className="font-garage text-3xl font-semibold uppercase tracking-wide">{t("strategy.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("strategy.subtitle")}</p>
      </div>

      {/* À faire maintenant : une phrase, un bouton. */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 px-4 py-3">
        <span className="font-garage text-base font-semibold uppercase tracking-wide text-primary">{t("strategy.nextTitle")}</span>
        <span className="min-w-0 flex-1 text-sm">{nextAction.text}</span>
        {nextAction.alt && nextAction.alt.step !== step && (
          <Button variant="ghost" size="sm" onClick={() => setStep(nextAction.alt!.step)}>
            {nextAction.alt.label}
          </Button>
        )}
        {nextAction.go && nextAction.go.step !== step && (
          <Button size="sm" onClick={() => setStep(nextAction.go!.step)}>
            {nextAction.go.label}
            <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {/* Étapes en onglets, avec leur état. */}
      <ol className="grid grid-cols-1 gap-2 md:grid-cols-3" role="tablist">
        {steps.map((st, i) => (
          <li key={i}>
            <button
              type="button"
              role="tab"
              aria-selected={step === i}
              onClick={() => setStep(i)}
              className={cn(
                "flex h-full w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none",
                step === i ? "border-primary bg-card ring-1 ring-primary" : "border-border hover:bg-muted/50",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  st.done ? "bg-emerald-500 text-white" : step === i ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {st.done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block font-garage text-base font-semibold uppercase leading-tight tracking-wide">{st.title}</span>
                <span className="block text-xs text-muted-foreground">{st.status}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <PrepCard
          combo={combo}
          combos={combos}
          current={current}
          state={prep}
          hasSaved={!!byCombo[combo]}
          onPick={setPicked}
          onUse={async () => {
            // Multiplicateurs de carburant et d'usure de la séance en cours (x1 hors jeu ou inconnu).
            const d = isTauri() ? await live.getData().catch(() => null) : null;
            const n = sheet.apply(fromPrep(combo, prep.m, measuredPitLoss(pitLossMapsOf(useAppStore.getState()), combo) ?? undefined, fuelMultOf(d), wearMultOf(d), !!d && wetRun(d)), "prep", true);
            if (n) toastSuccess(t("strategy.usedMeasures", { count: n }));
            setStep(1);
          }}
          footer={stepNav}
        />
      )}
      {step === 1 && <StintSheet sheet={sheet} gameTrack={current.split("::")[0]} footer={stepNav} />}
      {step === 2 && <PitCard pit={pit} sheet={sheet} gameWrites={gameWrites} footer={stepNav} />}
    </div>
  );
}

function StepHeader({ icon, title, why, children }: { n: number; icon: ReactNode; title: string; why: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        {icon}
        <h2 className="font-garage text-xl font-semibold uppercase tracking-wide">{title}</h2>
        {children}
      </div>
      <p className="text-xs text-muted-foreground">{why}</p>
    </div>
  );
}

// ─────────────────────────── 1. Préparation ───────────────────────────

function PrepCard({
  combo, combos, current, state, hasSaved, onPick, onUse, footer,
}: {
  footer: ReactNode;
  combo: string;
  combos: string[];
  current: string;
  state: PrepState;
  hasSaved: boolean;
  onPick: (c: string) => void;
  onUse: () => void;
}) {
  const { t, i18n } = useTranslation();
  const m = state.m;
  const nf = (v: number, d: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: d, minimumFractionDigits: d });

  /** Valeur mesurée affichée à droite d'une tâche. */
  const value = (task: PrepTask): string | null => {
    if (!m) return null;
    switch (task) {
      case "pace":
        return m.lapS ? t("strategy.valAvg", { v: fmtLap(m.lapS) }) : null;
      case "fuel":
      case "wet": {
        // Valeurs rangées en x1 (multiplicateur de carburant du jeu) : affichées comme telles.
        const { fuelPerLap, energyPerLap: energy } = fuelAtMult(m, 1, task === "wet");
        const parts = [fuelPerLap ? t("strategy.valFuel", { v: nf(fuelPerLap, 2) }) : null, energy ? t("strategy.valEnergy", { v: nf(energy * 100, 1) }) : null];
        const txt = parts.filter(Boolean).join(" · ");
        return txt ? `${txt} (x1)` : null;
      }
      case "wear":
        return m.wearPerLap ? `${t("strategy.valWear", { v: nf(m.wearPerLap, 1) })} (x1)` : null;
      case "pitLoss":
        return m.pitLossS ? t("strategy.valSeconds", { v: Math.round(m.pitLossS) }) : null;
      default:
        return null;
    }
  };

  const row = (task: PrepTask, optional: boolean) => {
    const done = isDone(state, task);
    const goal = GOALS[task];
    const v = value(task);
    return (
      <div key={task} className="flex items-start gap-3 py-2 border-b border-border/40 last:border-0">
        {done ? <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" /> : <Circle className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />}
        <div className="min-w-0 flex-1">
          <div className={cn("text-sm font-medium", done && "text-muted-foreground")}>
            {t(`strategy.task.${task}`)}
            {optional && <span className="ml-2 text-xs font-normal text-muted-foreground">{t("strategy.optional")}</span>}
          </div>
          <div className="text-xs text-muted-foreground">{t(`strategy.taskTip.${task}`)}</div>
        </div>
        <div className="text-right shrink-0">
          {v && <div className="text-sm font-medium tabular-nums">{v}</div>}
          {goal > 1 && (
            <div className="text-xs tabular-nums text-muted-foreground">
              {Math.min(state[task], goal)}/{goal}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Card id={STEP_IDS[0]} className="scroll-mt-4">
      <CardContent className="p-4 flex flex-col gap-3">
        <StepHeader n={1} icon={<ClipboardCheck className="h-5 w-5 text-primary" />} title={t("strategy.prepTitle")} why={t("strategy.prepDesc")}>
          {combo && ready(state) && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-600">{t("strategy.ready")}</span>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {combos.length > 0 && (
              <Select
                value={combo}
                onValueChange={onPick}
                className="w-72"
                ariaLabel={t("strategy.combo")}
                options={combos.map((c) => ({ value: c, label: c === current ? `● ${comboLabel(c)}` : comboLabel(c) }))}
              />
            )}
            {hasSaved && (
              <Button variant="outline" size="sm" onClick={() => usePrepStore.getState().clear(combo)}>
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                {t("strategy.restart")}
              </Button>
            )}
          </div>
        </StepHeader>
        {!combo ? (
          <p className="text-sm text-muted-foreground">{t("strategy.prepEmpty")}</p>
        ) : (
          <>
            <div>
              {REQUIRED.map((k) => row(k, false))}
              {OPTIONAL.map((k) => row(k, true))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={onUse}>
                <ArrowDown className="h-3.5 w-3.5 mr-1" />
                {t("strategy.useMeasures")}
              </Button>
              <span className="text-xs text-muted-foreground">{t("strategy.useMeasuresTip")}</span>
            </div>
          </>
        )}
        {footer}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────── 2. Feuille de relais ───────────────────────────

/** Stratégies nommées : ouvrir, enregistrer, enregistrer sous un autre nom, supprimer. */
function SavedPlansBar({ sheet }: { sheet: Sheet }) {
  const { t } = useTranslation();
  const { snapshot, savedName, setSavedName, loadSnapshot } = sheet;
  const { plans, loaded, load, save, remove } = useSavedPlans();
  useEffect(() => {
    if (isTauri()) void load().catch(() => {});
  }, [load]);

  const active = savedName ? findPlan(plans, savedName) : undefined;
  // Comparaison après remise en état : une date passée est ramenée à aujourd'hui des deux côtés.
  const revived = (s: SheetSnapshot): SheetSnapshot => ({ ...s, form: { ...reviveForm(s.form as unknown as SheetForm) } });
  const blank: SheetSnapshot = { form: { ...emptyForm() }, origin: {}, pins: {}, tyreSets: {} };
  const changed = !sameSheet(revived(snapshot), active ? revived(active) : blank);

  const store = async (name: string) => {
    try {
      await save({ ...snapshot, name, savedAt: Date.now() });
      setSavedName(name);
      toastSuccess(t("strategy.saved.done", { name }));
    } catch {
      toastError(t("strategy.saved.error"));
    }
  };
  const saveAs = async () => {
    const raw = await promptDialog({
      title: t("strategy.saved.saveAs"),
      message: t("strategy.saved.nameAsk"),
      defaultValue: cleanPlanName([snapshot.form.track, snapshot.form.duration].filter(Boolean).join(" ")),
      confirmLabel: t("strategy.saved.save"),
    });
    const name = cleanPlanName(raw ?? "");
    if (!name) return;
    if (findPlan(plans, name) && !(await confirmDialog({ message: t("strategy.saved.replaceAsk", { name }), confirmLabel: t("strategy.saved.replace") }))) return;
    await store(name);
  };
  const open = async (name: string) => {
    const p = findPlan(plans, name);
    if (!p || p === active) return;
    // Choix fait avec Entrée : le même appui répondrait aussitôt à la question (vérifié).
    await new Promise((r) => setTimeout(r, 50));
    if (changed && !(await confirmDialog({ message: t("strategy.saved.openAsk", { name }), confirmLabel: t("strategy.saved.open") }))) return;
    loadSnapshot(p.name, p);
  };
  const del = async () => {
    if (!active) return;
    const name = active.name;
    if (!(await confirmDialog({ message: t("strategy.saved.deleteAsk", { name }), confirmLabel: t("strategy.saved.delete"), destructive: true }))) return;
    try {
      await remove(name);
      setSavedName("");
    } catch {
      toastError(t("strategy.saved.error"));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2">
      <span className="text-sm font-medium">{t("strategy.saved.title")}</span>
      {plans.length > 0 && (
        <Select
          value={active?.name ?? ""}
          onValueChange={(v) => void open(v)}
          className="h-8 w-64 max-w-full"
          ariaLabel={t("strategy.saved.title")}
          options={[...(active ? [] : [{ value: "", label: t("strategy.saved.choose") }]), ...plans.map((p) => ({ value: p.name, label: p.name }))]}
        />
      )}
      {active && changed && <span className="text-xs text-amber-600">{t("strategy.saved.changed")}</span>}
      {loaded && !plans.length && <span className="text-xs text-muted-foreground">{t("strategy.saved.none")}</span>}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {active && (
          <Button size="sm" variant="outline" disabled={!changed} onClick={() => void store(active.name)}>
            <Save className="h-3.5 w-3.5 mr-1" />
            {t("strategy.saved.save")}
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={!loaded || (!active && !changed)} onClick={() => void saveAs()}>
          {!active && <Save className="h-3.5 w-3.5 mr-1" />}
          {t("strategy.saved.saveAs")}
        </Button>
        {active && (
          <Button size="sm" variant="ghost" onClick={() => void del()} title={t("strategy.saved.delete")} aria-label={t("strategy.saved.delete")}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

function StintSheet({ sheet, gameTrack, footer }: { sheet: Sheet; gameTrack: string; footer: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { form, origin, errors, missing, plan, edit, pins, setPins, tyreSets, setTyreSets, driverList, sun, startHour } = sheet;
  const tyreOptions = (["all", "none", "front", "rear", "left", "right"] as TyreSet[]).map((v) => ({ value: v, label: t(`strategy.tyreSet.${v}`) }));
  /** Un côté à chaque arrêt, en alternant (gauche, droite, gauche…). */
  const alternateSides = () => {
    if (!plan) return;
    const out: Record<number, TyreSet> = {};
    plan.stints.slice(1).forEach((s, i) => (out[s.index] = i % 2 === 0 ? "left" : "right"));
    setTyreSets(out);
  };
  const team = driverList.length > 1;
  const nf = (v: number, d: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: d });
  const small = [1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }));

  /** `hint` : aide en bulle « ? » (moins de texte à l'écran) ; `note` : info courte toujours visible. */
  const field = (k: FieldKey, label: string, el: ReactNode, hint?: string, note?: string) => (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground min-w-0">
      <span className="flex items-center gap-1.5">
        {label}
        {hint && (
          <span title={hint} aria-label={hint} className="cursor-help text-muted-foreground/70 hover:text-foreground">
            <CircleHelp className="h-3.5 w-3.5" />
          </span>
        )}
        {missing.includes(k) && (
          <span className="rounded bg-amber-500/15 px-1 py-px text-[10px] font-medium text-amber-600">{t("strategy.toFill")}</span>
        )}
        {origin[k] && (
          <span className="rounded bg-primary/10 px-1 py-px text-[10px] font-medium text-primary">
            {t(origin[k] === "game" ? "strategy.fromGame" : origin[k] === "community" ? "strategy.fromCommunity" : "strategy.fromPrep")}
          </span>
        )}
      </span>
      {el}
      {errors[k] ? <span className="text-destructive">{t(errors[k]!)}</span> : note ? <span>{note}</span> : null}
    </label>
  );
  /** `example` : un exemple de saisie, affiché « ex. … » en italique pâle (jamais confondu avec une valeur). */
  const input = (k: Exclude<FieldKey, "mode">, example?: string, type?: string) => (
    <Input
      value={form[k]}
      type={type}
      onChange={(e) => edit(k, e.target.value)}
      placeholder={example ? t("strategy.example", { v: example }) : undefined}
      className={cn(
        "placeholder:italic placeholder:text-muted-foreground/50",
        missing.includes(k) && "border-dashed border-amber-500/70",
        errors[k] && "border-destructive focus-visible:ring-destructive",
      )}
    />
  );
  /** Volume : saisi et montré dans l'unité du pilote, gardé en litres dans la feuille (D-97). */
  const volInput = (k: "fuel" | "tank", litres: number, digits: number) => {
    if (!converts("vol")) return input(k, String(litres));
    const l = parseNum(form[k]);
    return (
      <VolumeInput
        shown={l != null && isFinite(l) ? String(Number(toUnit("vol", l).toFixed(digits))) : form[k]}
        example={t("strategy.example", { v: Number(toUnit("vol", litres).toFixed(digits)) })}
        className={cn(missing.includes(k) && "border-dashed border-amber-500/70", errors[k] && "border-destructive focus-visible:ring-destructive")}
        onValue={(raw) => {
          const v = parseNum(raw);
          edit(k, v != null && isFinite(v) ? String(Number(fromUnit("vol", v).toFixed(3))) : raw);
        }}
      />
    );
  };
  /** Bloc de réglages repliable (ouvert par défaut, sauf l'équipe quand on roule seul). */
  const group = (title: string, children: ReactNode, open = true) => (
    <details open={open} className="group rounded-lg border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 font-garage text-base font-semibold uppercase tracking-wide [&::-webkit-details-marker]:hidden">
        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-open:rotate-90" />
        {title}
      </summary>
      <div className="grid grid-cols-2 gap-3 border-t border-border px-3 py-3">{children}</div>
    </details>
  );

  const mismatch = gameTrack && form.track && gameTrack !== form.track;
  const wearCol = plan?.stints.some((s) => s.tyreLeft);
  /** Relais finis sous le seuil où le rythme s'effondre. */
  const wornStints = plan?.stints.filter((s) => s.tyreLeft && Math.min(...s.tyreLeft) < CLIFF_PCT) ?? [];
  const fuelCol = plan?.stints.some((s) => s.fuelL != null || s.energy != null);

  return (
    <Card id={STEP_IDS[1]} className="scroll-mt-4">
      <CardContent className="p-4 flex flex-col gap-4">
        <StepHeader n={2} icon={<Users className="h-5 w-5 text-primary" />} title={t("strategy.sheetTitle")} why={t("strategy.sheetDesc")}>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {isTauri() && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void sheet.fillFromGame(true).then((ok) => (ok ? toastSuccess(t("strategy.filledFromGame")) : toastError(t("strategy.noSession"))))}
              >
                <Download className="h-3.5 w-3.5 mr-1" />
                {t("strategy.fillFromGame")}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={sheet.reset}>
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              {t("strategy.resetSheet")}
            </Button>
          </div>
        </StepHeader>

        <SavedPlansBar sheet={sheet} />

        {mismatch && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm flex flex-wrap items-center gap-2">
            {t("strategy.trackMismatch", { game: gameTrack, sheet: form.track })}
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => void sheet.fillFromGame(true)}>
              {t("strategy.fillFromGame")}
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Gauche : les réglages. */}
        <div className="flex flex-col gap-3">
        {group(
          t("strategy.groupRace"),
          <>
            {field("duration", t("strategy.duration"), input("duration", "6:00"))}
            {field("start", t("strategy.start"), input("start", "15:00"))}
            {field("date", t("strategy.date"), input("date", undefined, "date"))}
            {field(
              "track",
              t("strategy.track"),
              input("track", "Circuit de la Sarthe"),
              undefined,
              form.track ? (sun ? t("strategy.sun", { rise: clock(sun.rise, 0), set: clock(sun.set, 0) }) : t("strategy.sunUnknown")) : undefined,
            )}
          </>,
        )}
        {group(
          t("strategy.groupCar"),
          <>
            {field("lap", t("strategy.lap"), input("lap", "1:58.4"), t("strategy.lapHint"))}
            {field(
              "stintLaps",
              t("strategy.stintLaps"),
              input("stintLaps", sheet.autoStintLaps != null ? undefined : "20", "number"),
              sheet.autoStintLaps != null ? undefined : t("strategy.stintLapsHint"),
              sheet.autoStintLaps != null ? t("strategy.stintLapsAuto", { n: sheet.autoStintLaps }) : undefined,
            )}
            {field("loss", t("strategy.pitLoss"), input("loss"), sheet.stopModel?.model.rules
                ? t("strategy.pitLossRules", {
                    rate: sheet.stopModel.model.rules.fuel_rate,
                    tyres: sheet.stopModel.model.rules.four_tyres_s,
                    car: sheet.stopModel.car,
                  })
                : sheet.stopModel
                ? t("strategy.pitLossModel", {
                    fixed: sheet.stopModel.model.fixedS,
                    perL: sheet.stopModel.model.perLitreS,
                    perTyre: sheet.stopModel.model.perTyreS,
                    car: sheet.stopModel.car,
                  })
                : form.loss.trim() || !sheet.storeLoss ? t("strategy.pitLossHint") : t("strategy.pitLossDefault", { v: Math.round(sheet.storeLoss) }))}
            {field("tyreEvery", t("strategy.tyreEvery"), <Select value={form.tyreEvery} onValueChange={(v) => edit("tyreEvery", v)} options={small} />)}
            {field("fuel", t("strategy.fuel"), volInput("fuel", 3.2, 2))}
            {field("tank", t("strategy.tank"), volInput("tank", 90, 1))}
            {field("energy", t("strategy.energy"), input("energy"), t("strategy.energyHint"))}
            {field("wear", t("strategy.wear"), input("wear", "1.5"), t("strategy.wearHint"))}
            {field(
              "formation",
              t("strategy.formation"),
              <Select
                value={form.formation ?? "no"}
                onValueChange={(v) => edit("formation", v)}
                options={[
                  { value: "no", label: t("strategy.formationNo") },
                  { value: "yes", label: t("strategy.formationYes") },
                ]}
              />,
              t("strategy.formationHint"),
            )}
          </>,
        )}
        {group(
          t("strategy.groupTeam"),
          <>
            <div className="col-span-2">{field("drivers", t("strategy.drivers"), input("drivers", "Alice, Bob"), team ? undefined : t("strategy.soloHint"))}</div>
            {team && (
              <>
                {field(
                  "mode",
                  t("strategy.mode"),
                  <Select
                    value={form.mode}
                    onValueChange={(v) => edit("mode", v)}
                    options={[
                      { value: "rotate", label: t("strategy.modeRotate") },
                      { value: "balance", label: t("strategy.modeBalance") },
                    ]}
                  />,
                )}
                {field("perDriver", t("strategy.perDriver"), <Select value={form.perDriver} onValueChange={(v) => edit("perDriver", v)} options={small} />)}
                {field("maxDrive", t("strategy.maxDrive"), input("maxDrive", "4:00"), t("strategy.maxDriveHint"))}
              </>
            )}
          </>,
          team || !!form.drivers.trim(),
        )}
        </div>

        {/* Droite : le résultat (résumé puis relais). */}
        <div className="flex min-w-0 flex-col gap-3">

        {!plan ? (
          <p className="rounded-md border border-dashed border-border bg-muted/40 px-3 py-6 text-center text-sm text-muted-foreground">
            {Object.keys(errors).length
              ? t("strategy.fixErrors")
              : t("strategy.missing", { fields: missing.map((k) => t(`strategy.${k}`)).join(", ") })}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {[
                [t("strategy.sumStints"), String(plan.stints.length)],
                [t("strategy.sumStops"), String(plan.stops)],
                [t("strategy.sumLaps"), `≈ ${plan.totalLaps}`],
                [t("strategy.sumFuel"), plan.fuelTotalL != null ? `≈ ${nf(toUnit("vol", plan.fuelTotalL), unitDigits("vol", 0))} ${unitName("vol")}` : "—"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-md bg-muted/40 px-3 py-2">
                  <div className="text-xs text-muted-foreground">{k}</div>
                  <div className="text-lg font-semibold tabular-nums">{v}</div>
                </div>
              ))}
            </div>
            {team && (
              <div className="flex flex-wrap gap-4 text-sm">
                <span className="text-muted-foreground">{t("strategy.driveTime")}</span>
                {Object.entries(plan.driveS).map(([d, s]) => (
                  <span key={d} className={cn(plan.overLimit.includes(d) && "text-destructive font-medium")}>
                    {d} : {hm(s)}
                    {plan.overLimit.includes(d) && ` — ${t("strategy.overLimit")}`}
                  </span>
                ))}
              </div>
            )}
            {wornStints.length > 0 && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                {t("strategy.wearLow", { pct: CLIFF_PCT, stints: wornStints.map((s) => s.index + 1).join(", ") })}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b border-border/60">
                    <th className="text-left py-1.5 pr-3">#</th>
                    {team && <th className="text-left py-1.5 pr-3">{t("strategy.colDriver")}</th>}
                    <th className="text-left py-1.5 pr-3">{t("strategy.colStart")}</th>
                    <th className="text-left py-1.5 pr-3">{t("strategy.colEnd")}</th>
                    <th className="text-right py-1.5 pr-3">{t("strategy.colLaps")}</th>
                    {fuelCol && <th className="text-right py-1.5 pr-3">{t(sheet.hasEnergy ? "strategy.colEnergy" : "strategy.colFuel")}</th>}
                    <th className="text-center py-1.5 pr-3">{t("strategy.colTyres")}</th>
                    {wearCol && <th className="text-right py-1.5 pr-3">{t("strategy.colWear")}</th>}
                    <th className="text-center py-1.5">{t("strategy.colNight")}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.stints.map((s) => (
                    <tr key={s.index} className={cn("border-b border-border/30", s.night && "bg-indigo-500/5")}>
                      <td className="py-1 pr-3 tabular-nums">{s.index + 1}</td>
                      {team && (
                        <td className="py-1 pr-3">
                          <Select
                            value={s.driver}
                            onValueChange={(v) => setPins((p) => ({ ...p, [s.index]: v }))}
                            className="h-7 w-40"
                            options={driverList.map((d) => ({ value: d, label: pins[s.index] === d ? `📌 ${d}` : d }))}
                          />
                        </td>
                      )}
                      <td className="py-1 pr-3 tabular-nums">
                        {clock(startHour, s.startS)} <span className="text-xs text-muted-foreground">({hm(s.startS)})</span>
                      </td>
                      <td className="py-1 pr-3 tabular-nums">
                        {clock(startHour, s.endS)} <span className="text-xs text-muted-foreground">({hm(s.endS)})</span>
                      </td>
                      <td className="py-1 pr-3 text-right tabular-nums">{s.laps}</td>
                      {fuelCol && (
                        <td className="py-1 pr-3 text-right tabular-nums">
                          {sheet.hasEnergy && s.energy != null ? `${Math.ceil(s.energy * 100)} %` : s.fuelL != null ? ceilVol(s.fuelL) : "—"}
                        </td>
                      )}
                      <td className="py-1 pr-3 text-center">
                        {s.index > 0 ? (
                          <Select
                            value={s.tyres}
                            onValueChange={(v) => setTyreSets((p) => ({ ...p, [s.index]: v as TyreSet }))}
                            className={cn("h-7 w-36", tyreSets[s.index] && "border-primary/60")}
                            ariaLabel={t("strategy.colTyres")}
                            options={tyreOptions}
                          />
                        ) : (
                          ""
                        )}
                      </td>
                      {wearCol && (
                        <td
                          className={cn("py-1 pr-3 text-right tabular-nums", wornStints.includes(s) && "font-medium text-destructive")}
                          title={s.tyreLeft?.map((v, w) => `${t(`overlays.wheels.${WHEELS[w]}`)} ${Math.round(v)} %`).join(" · ")}
                        >
                          {s.tyreLeft ? `${Math.round(Math.min(...s.tyreLeft))} %` : "—"}
                        </td>
                      )}
                      <td className="py-1 text-center">{s.night ? <Moon className="h-3.5 w-3.5 inline text-indigo-400" /> : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Moon className="h-3 w-3 text-indigo-400" /> {t("strategy.legendNight")}</span>
              {fuelCol && <span>{t("strategy.legendFuel")}</span>}
              {wearCol && <span>{t("strategy.legendWear")}</span>}
              {team && <span>{t("strategy.legendPin")}</span>}
              <Button variant="ghost" size="sm" className="h-6" onClick={alternateSides} title={t("strategy.alternateSidesTip")}>
                <Wrench className="h-3 w-3 mr-1" />
                {t("strategy.alternateSides")}
              </Button>
              {Object.keys(tyreSets).length > 0 && (
                <Button variant="ghost" size="sm" className="h-6" onClick={() => setTyreSets({})}>
                  <RotateCcw className="h-3 w-3 mr-1" />
                  {t("strategy.tyreSetsReset")}
                </Button>
              )}
              {Object.keys(pins).length > 0 && (
                <Button variant="ghost" size="sm" className="h-6" onClick={() => setPins({})}>
                  <RotateCcw className="h-3 w-3 mr-1" />
                  {t("strategy.unpin")}
                </Button>
              )}
            </div>
          </>
        )}
        </div>
        </div>
        {footer}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────── 3. Menu des stands ───────────────────────────

function PitCard({ pit, sheet, gameWrites, footer }: { pit: PitState; sheet: Sheet; gameWrites: boolean; footer: ReactNode }) {
  const { t } = useTranslation();
  const { menu, error, busy, setBusy, read, stopsDone } = pit;
  const plan = sheet.plan;
  const stops = plan ? plan.stints.slice(1) : [];
  // Tous les arrêts du plan sont faits : rien à proposer (le dernier l'était de nouveau, C-8).
  const defaultStop = nextPlannedStop(stopsDone, stops.length);
  const [stopPick, setStopPick] = useState<string>("");
  const stopIdx = stopPick !== "" && Number(stopPick) < stops.length ? Number(stopPick) : defaultStop;
  const next = stopIdx != null ? stops[stopIdx] : undefined;

  const change = async (item: PitMenuItem, index: number) => {
    setBusy(true);
    try {
      const ok = await live.setPitMenuItem(item.name, index, item.options[index] ?? "");
      if (ok) toastSuccess(t("strategy.pitSet", { name: item.name.replace(/:$/, ""), value: item.options[index] }));
      else toastError(t("live.pitEnergyNotConfirmed"));
    } catch (e) {
      toastError(t(pitMenuErrorKey(e)));
    } finally {
      setBusy(false);
      void read();
    }
  };

  const applyStop = async () => {
    if (!menu || !next) return;
    setBusy(true);
    try {
      const d = await live.getData().catch(() => null);
      const r = planStop(menu, next, d?.telemetry?.fuel ?? null);
      const labels: string[] = [];
      // 4 pneus : chaque roue aussi, sinon le jeu remet la ligne globale à « aucun changement ».
      for (const c of expandGlobalTyres(r.changes, menu)) {
        const ok = await live.setPitMenuItem(c.name, c.index, c.label).catch(() => false);
        if (!ok) {
          toastError(t("live.pitEnergyNotConfirmed"));
          return;
        }
        labels.push(`${c.name.replace(/:$/, "")} ${c.label}`);
      }
      if (labels.length) toastSuccess(t("strategy.stopApplied", { what: labels.join(", ") }));
      if (r.missing.length) toastError(t("strategy.stopMissing", { what: r.missing.map((x) => t(`strategy.stopPart.${x}`)).join(", ") }));
    } finally {
      setBusy(false);
      void read();
    }
  };

  const nextAmount = next
    ? sheet.hasEnergy && next.energy != null
      ? `${Math.ceil(next.energy * 100)} %`
      : next.fuelL != null
        ? ceilVol(next.fuelL)
        : t("strategy.stopFuelUnknown")
    : "";

  return (
    <Card id={STEP_IDS[2]} className="scroll-mt-4">
      <CardContent className="p-4 flex flex-col gap-4">
        <StepHeader n={3} icon={<Fuel className="h-5 w-5 text-primary" />} title={t("strategy.pitTitle")} why={t("strategy.pitDesc")}>
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => void read()} disabled={busy}>
            <RotateCcw className="h-3.5 w-3.5 mr-1" />
            {t("strategy.pitRead")}
          </Button>
        </StepHeader>

        <label className="flex items-start gap-3 rounded-md border border-border/60 px-3 py-2 cursor-pointer">
          <Switch checked={gameWrites} onCheckedChange={(v) => void useAppStore.getState().setGameWrites(v)} className="mt-0.5" />
          <span className="min-w-0">
            <span className="block text-sm font-medium">{t("config.gameWrites")}</span>
            <span className="block text-xs text-muted-foreground">{t("strategy.writesTip")}</span>
          </span>
        </label>

        {/* Arrêt prévu par la feuille */}
        <div className="rounded-md bg-muted/40 p-3 flex flex-col gap-2">
          <div className={TITLE_PANEL}>{t("strategy.nextStop")}</div>
          {!plan ? (
            <p className="text-sm text-muted-foreground">{t("strategy.nextStopNoPlan")}</p>
          ) : !stops.length ? (
            <p className="text-sm text-muted-foreground">{t("strategy.nextStopNone")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  value={stopIdx != null ? String(stopIdx) : ""}
                  onValueChange={setStopPick}
                  className="w-72"
                  ariaLabel={t("strategy.nextStop")}
                  options={[
                    ...(defaultStop == null ? [{ value: "", label: t("strategy.nextStopAllDone") }] : []),
                    ...stops.map((s, i) => ({
                      value: String(i),
                      label: t("strategy.stopOption", { n: i + 1, at: clock(sheet.startHour, s.startS) }),
                    })),
                  ]}
                />
                {stopsDone != null && <span className="text-xs text-muted-foreground">{t("strategy.stopsDone", { count: stopsDone })}</span>}
              </div>
              {next && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
                  <div>
                    <span className="text-muted-foreground">{t(sheet.hasEnergy ? "strategy.colEnergy" : "strategy.colFuel")} : </span>
                    <span className="font-medium">{nextAmount}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">{t("strategy.colTyres")} : </span>
                    <span className="font-medium">{t(`strategy.tyreSet.${next.tyres}`)}</span>
                  </div>
                  {sheet.driverList.length > 1 && (
                    <div>
                      <span className="text-muted-foreground">{t("strategy.colDriver")} : </span>
                      <span className="font-medium">{next.driver}</span>
                    </div>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" disabled={!gameWrites || !menu || busy || !next} onClick={() => void applyStop()}>
                  <Wrench className="h-3.5 w-3.5 mr-1" />
                  {t("strategy.applyStop")}
                </Button>
                {(!gameWrites || !menu) && (
                  <span className="text-xs text-muted-foreground">{t(!menu ? "strategy.applyNeedsTrack" : "strategy.applyNeedsWrites")}</span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Menu tel qu'il est dans le jeu */}
        <div className="flex flex-col gap-2">
          <div className={TITLE_PANEL}>{t("strategy.pitCurrent")}</div>
          {error || !menu ? (
            <p className="text-sm text-muted-foreground">{t(error ?? "strategy.pitNone")}</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {menu.map((m) => (
                <div key={m.name} className="flex items-center gap-3 text-sm">
                  <span className="w-44 shrink-0 text-muted-foreground truncate">{m.name.replace(/:$/, "")}</span>
                  {gameWrites && m.options.length > 1 ? (
                    <Select
                      value={String(m.current)}
                      disabled={busy}
                      onValueChange={(v) => void change(m, Number(v))}
                      className="flex-1"
                      options={m.options.map((o, i) => ({ value: String(i), label: o || "—" }))}
                    />
                  ) : (
                    <span className="font-medium">{m.options[m.current] ?? "—"}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        {footer}
      </CardContent>
    </Card>
  );
}
