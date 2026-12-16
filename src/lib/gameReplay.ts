/**
 * Replays du jeu (`.Vcr`) : inventaire, lien avec les séances, lecture et régie.
 * Le moteur est côté Rust (`commands/game_replay.rs`, voir D-72) ; ici, les appels,
 * les règles pures et l'enchaînement « Voir dans le replay ».
 */
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

export type ReplayKind = "practice" | "qualify" | "warmup" | "race";

export interface GameReplay {
  name: string;
  file: string;
  size: number;
  /** Fin de l'enregistrement (date du fichier, s). */
  ended_at: number;
  started_at: number | null;
  track: string;
  kind: ReplayKind | null;
  /** Identifiant de lecture du jeu, `null` si le jeu n'a pas répondu. */
  game_id: number | null;
  /** Le jeu décrit ce replay : sans description, il refuse de le charger (500). */
  game_playable: boolean;
  session_id: number | null;
  /** Résultat du joueur dans la séance liée. */
  result: ReplayResult | null;
}

export interface ReplayResult {
  position: number;
  class_position: number;
  participants: number;
  car_class: string;
  car: string;
  car_number: number;
  finish_status: string;
  laps: number;
  /** Lu dans le replay, faute de fichier de résultats. */
  from_replay: boolean;
}

export interface ReplayInventory {
  folder: string | null;
  replays: GameReplay[];
  temp_files: { file: string; size: number; modified_at: number }[];
  total_size: number;
  settings: { record: boolean | null; save_all: boolean | null; keep_per_track: number | null };
  game_online: boolean;
  /** En piste : le jeu n'est pas interrogé. */
  driving: boolean;
}

/** Filtres de la page des replays (vide = tous). */
export interface ReplayFilters {
  track: string;
  kind: string;
  carClass: string;
  car: string;
  /** `yes` : liés à une séance de l'app ; `no` : sans séance. */
  linked: string;
}

export const NO_REPLAY_FILTER: ReplayFilters = { track: "", kind: "", carClass: "", car: "", linked: "" };

export function filterReplays(replays: GameReplay[], f: ReplayFilters): GameReplay[] {
  return replays.filter(
    (r) =>
      (!f.track || r.track === f.track) &&
      (!f.kind || r.kind === f.kind) &&
      (!f.carClass || r.result?.car_class === f.carClass) &&
      (!f.car || r.result?.car === f.car) &&
      (!f.linked || (r.session_id != null) === (f.linked === "yes")),
  );
}

export interface ReplayStatus {
  playing: boolean;
  active: boolean;
  focus_slot: number | null;
  camera_name: string | null;
  camera_group: string | null;
  /** Circuit et séance réellement chargés par le jeu. */
  track: string | null;
  session: string | null;
}

/** Le replay est-il celui à l'écran, d'après ses pilotes (`maybe` : un autre a le même plateau) ? */
export type OnScreen = "yes" | "no" | "maybe" | "unknown";

/**
 * Faut-il garder le replay à l'écran ? Le contenu tranche ; dans le doute, le dernier
 * replay ouvert par l'app décide.
 */
export function keepOnScreen(seen: OnScreen, matches: boolean, openedLast: boolean): boolean {
  if (!matches || seen === "no") return false;
  return seen === "yes" || openedLast;
}

export interface ReplayCar {
  slot: number;
  driver: string;
  number: string;
  class: string;
  vehicle: string;
  position: number;
}

export interface ReplayIncident {
  et: number;
  driver: string;
  with: string;
}

export type ReplayCommand =
  | "VCRCOMMAND_PLAY"
  | "VCRCOMMAND_STOP"
  | "VCRCOMMAND_SLOW"
  | "VCRCOMMAND_FORWARDSCAN"
  | "VCRCOMMAND_FORWARDSCANFAST"
  | "VCRCOMMAND_REVERSESCAN"
  | "VCRCOMMAND_REVERSESCANFAST"
  | "VCRCOMMAND_PLAYBACKWARDS"
  | "VCRCOMMAND_SLOWBACKWARDS";

export type CameraGroup = "Driving" | "Onboard" | "Trackside";

export const gameReplayApi = {
  inventory: (askGame: boolean) => invoke<ReplayInventory>("game_replays", { askGame }),
  forSession: (sessionId: number) => invoke<GameReplay | null>("game_replay_for_session", { sessionId }),
  trash: (files: string[]) => invoke<number>("game_replays_trash", { files }),
  play: (gameId: number) => invoke<void>("game_replay_play", { gameId }),
  quit: () => invoke<void>("game_replay_quit"),
  onScreen: (file: string) => invoke<OnScreen>("game_replay_on_screen", { file }),
  status: () => invoke<ReplayStatus>("game_replay_status"),
  cars: () => invoke<ReplayCar[]>("game_replay_cars"),
  incidents: () => invoke<ReplayIncident[]>("game_replay_incidents"),
  seek: (seconds: number) => invoke<void>("game_replay_seek", { seconds }),
  focus: (slot: number) => invoke<void>("game_replay_focus", { slot }),
  command: (command: ReplayCommand) => invoke<void>("game_replay_command", { command }),
  camera: (group: CameraGroup, direction: 1 | -1) => invoke<void>("game_replay_camera", { group, direction }),
  show: (seconds: number, slot: number | null) => invoke<void>("game_replay_show", { seconds, slot }),
};

const ERROR_KEYS: Record<string, string> = {
  driving: "gameReplay.errDriving",
  no_replay: "gameReplay.errNoReplay",
  no_response: "gameReplay.errNoGame",
  refused: "gameReplay.errRefused",
  no_folder: "gameReplay.errNoFolder",
  load_timeout: "gameReplay.errLoadTimeout",
  replay_open: "gameReplay.errReplayOpen",
  wrong_replay: "gameReplay.errWrongReplay",
  unplayable: "gameReplay.errUnplayable",
  camera_unsafe: "gameReplay.errCameraUnsafe",
};

/** Clé de traduction d'une erreur `game_replay:<code>`. */
export function gameReplayErrorKey(e: unknown): string {
  const code = /game_replay:(\w+)/.exec(String(e))?.[1];
  return (code && ERROR_KEYS[code]) || "gameReplay.errOther";
}

/** Secondes avant le moment visé : on arrive un peu avant le contact pour le voir venir. */
export const LEAD_IN_S = 5;

/** Temps de replay à viser pour revoir un moment de la séance (`et` des résultats). */
export function seekTarget(et: number, leadIn = LEAD_IN_S): number {
  return Math.max(0, Math.round((et - leadIn) * 100) / 100);
}

/** Numéro de voiture du jeu d'un message d'incident (`Cris Tof(0) reported contact…`). */
export function slotFromIncident(text: string): number | null {
  const m = /^\s*.+?\((\d+)\)\s+reported contact/.exec(text);
  return m ? Number(m[1]) : null;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/** Voiture du replay d'un pilote (nom, sans accents ni casse) ; sinon le numéro donné. */
export function slotForDriver(cars: ReplayCar[], driver: string | null | undefined, fallback: number | null = null): number | null {
  if (driver) {
    const want = fold(driver);
    const hit = cars.find((c) => fold(c.driver) === want);
    if (hit) return hit.slot;
  }
  return fallback;
}

/** Type de séance d'après `sessionInfo.session` (`RACE1`, `QUALIFY1`, `PRACTICE2`, `WARMUP`). */
export function kindFromGameSession(s: string | null | undefined): ReplayKind | null {
  const u = (s ?? "").toUpperCase();
  if (u.startsWith("RACE")) return "race";
  if (u.startsWith("QUAL")) return "qualify";
  if (u.startsWith("WARM")) return "warmup";
  if (u.startsWith("PRAC")) return "practice";
  return null;
}

/**
 * Le jeu a-t-il ouvert le replay demandé ? Relevé 2026-12-13 : `watch/play/{id}` a
 * ouvert un autre replay que celui de la liste. On compare le circuit (l'un contient
 * l'autre, sans accents ni casse) et le type de séance ; sans information, on laisse passer.
 */
export function replayMatches(replay: Pick<GameReplay, "track" | "kind">, status: Pick<ReplayStatus, "track" | "session">): boolean {
  if (status.track) {
    const a = fold(status.track);
    const b = fold(replay.track);
    if (a && b && !a.includes(b) && !b.includes(a)) return false;
  }
  const k = kindFromGameSession(status.session);
  return !(k && replay.kind && k !== replay.kind);
}

/** Temps lisible (h:mm:ss ou m:ss). */
export function formatReplayTime(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = (t % 60).toString().padStart(2, "0");
  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Taille lisible, unités traduites (`gameReplay.unitMb` / `unitGb`). */
export function formatSize(bytes: number, mbUnit = "MB", gbUnit = "GB"): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} ${gbUnit}` : `${mb >= 10 ? mb.toFixed(0) : mb.toFixed(1)} ${mbUnit}`;
}

/** Délai maximal de chargement d'un replay par le jeu (relevé : ~35 s). */
export const LOAD_TIMEOUT_MS = 120_000;
const POLL_MS = 1500;

export interface PendingMoment {
  et: number;
  driver: string | null;
  slot: number | null;
}

type Phase = "idle" | "loading" | "ready";

interface ReplayStore {
  /** Replay que l'app a demandé au jeu (le jeu ne dit pas lequel est à l'écran). */
  loadedName: string | null;
  phase: Phase;
  error: string | null;
  /** Le jeu quitte un autre replay avant d'ouvrir celui demandé. */
  switching: boolean;
  /** Rappel de la dernière visite (« moment suivant »). */
  lastEt: number | null;
  setError: (e: string | null) => void;
  /** Ouvre un replay dans le jeu, puis (option) va au moment visé. */
  watch: (replay: GameReplay, moment?: PendingMoment) => Promise<void>;
  /** Le jeu a quitté le replay. */
  reset: () => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitReady(deadline: number): Promise<ReplayStatus> {
  while (Date.now() < deadline) {
    const s = await gameReplayApi.status().catch(() => null);
    if (s?.playing && s.active) return s;
    await sleep(POLL_MS);
  }
  throw new Error("game_replay:load_timeout");
}

async function goTo(moment: PendingMoment): Promise<void> {
  const cars = moment.driver ? await gameReplayApi.cars().catch(() => [] as ReplayCar[]) : [];
  const slot = slotForDriver(cars, moment.driver, moment.slot);
  await gameReplayApi.show(seekTarget(moment.et), slot);
}

/** Dernier replay ouvert par l'app, gardé même si le jeu a paru quitter la lecture un instant. */
let lastOpened: string | null = null;

export const useGameReplay = create<ReplayStore>((set, get) => ({
  loadedName: null,
  phase: "idle",
  error: null,
  switching: false,
  lastEt: null,
  setError: (error) => set({ error }),
  reset: () => {
    // Pendant un chargement, le jeu quitte forcément la lecture : rien à oublier.
    if (get().phase !== "loading") set({ loadedName: null, phase: "idle" });
  },
  watch: async (replay, moment) => {
    if (replay.game_id != null && !replay.game_playable) {
      set({ error: "gameReplay.errUnplayable" });
      return;
    }
    if (replay.game_id == null) {
      set({ error: "gameReplay.errNoGame" });
      return;
    }
    // Un changement de replay est en cours : pas deux demandes à la fois.
    if (get().phase === "loading") return;
    set({ error: null });
    try {
      const status = await gameReplayApi.status().catch(() => null);
      let already = false;
      if (status?.playing && status.active) {
        const seen = await gameReplayApi.onScreen(replay.file).catch(() => "unknown" as const);
        already = keepOnScreen(seen, replayMatches(replay, status), lastOpened === replay.name);
      }
      if (!already) {
        set({ phase: "loading", loadedName: replay.name });
        // Le jeu ignore une ouverture pendant un replay : on quitte d'abord celui à l'écran.
        if (status?.playing) {
          set({ switching: true });
          await gameReplayApi.quit();
          set({ switching: false });
        }
        await gameReplayApi.play(replay.game_id);
        // Le replay précédent reste « à l'écran » le temps que le jeu bascule.
        await sleep(3000);
        const ready = await waitReady(Date.now() + LOAD_TIMEOUT_MS);
        if (!replayMatches(replay, ready)) {
          // Un autre replay est à l'écran : ne surtout pas sauter dedans.
          lastOpened = null;
          set({ loadedName: null, phase: "ready" });
          throw new Error("game_replay:wrong_replay");
        }
        // Les premières commandes juste après le chargement sont parfois ignorées.
        await sleep(1500);
      }
      lastOpened = replay.name;
      set({ phase: "ready", loadedName: replay.name });
      if (moment) {
        await goTo(moment);
        set({ lastEt: moment.et });
      } else if (!already) {
        await gameReplayApi.command("VCRCOMMAND_PLAY");
      }
    } catch (e) {
      // Échec du chargement : plus rien de connu à l'écran ; échec d'un saut : le replay reste.
      if (get().phase === "loading") set({ phase: "idle", loadedName: null });
      set({ error: gameReplayErrorKey(e), switching: false });
    }
  },
}));
