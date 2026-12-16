/**
 * Suite « replays du jeu » : moment visé (quelques secondes avant), voiture du jeu
 * d'un incident, voiture d'un pilote dans le replay, temps, tailles, erreurs.
 */

import { section, eq } from "../assert";
import {
  NO_REPLAY_FILTER,
  filterReplays,
  formatReplayTime,
  formatSize,
  gameReplayErrorKey,
  keepOnScreen,
  kindFromGameSession,
  replayMatches,
  seekTarget,
  slotForDriver,
  slotFromIncident,
  type GameReplay,
  type ReplayCar,
} from "@/lib/gameReplay";

const car = (slot: number, driver: string): ReplayCar => ({ slot, driver, number: "", class: "", vehicle: "", position: slot + 1 });

export function run() {
  section("Replays du jeu — moment visé");
  eq(seekTarget(26.2), 21.2, "5 s avant le contact");
  eq(seekTarget(2), 0, "jamais avant le départ du replay");
  eq(seekTarget(100, 0), 100, "sans avance");

  section("Replays du jeu — replay déjà à l'écran");
  eq(keepOnScreen("yes", true, false), true, "reconnu par ses pilotes, même ouvert ailleurs");
  eq(keepOnScreen("no", true, true), false, "autre plateau : changer de replay");
  eq(keepOnScreen("maybe", true, true), true, "même plateau deux fois : le dernier ouvert");
  eq(keepOnScreen("maybe", true, false), false, "même plateau, pas ouvert par l'app : rouvrir le bon");
  eq(keepOnScreen("unknown", true, true), true, "fichier illisible : le dernier ouvert");
  eq(keepOnScreen("yes", false, true), false, "autre circuit ou autre séance");

  section("Replays du jeu — voiture d'un incident");
  eq(slotFromIncident("Cris Tof(0) reported contact (2596.08) with Immovable"), 0, "numéro entre parenthèses");
  eq(slotFromIncident("Robin Frijns(8) reported contact (1315.69) with another vehicle Mike Conway(3)"), 8, "le pilote qui signale");
  eq(slotFromIncident("Pit stop"), null, "message sans contact");

  section("Replays du jeu — voiture d'un pilote");
  const cars = [car(0, "Cris Tof"), car(3, "Mike Conway"), car(5, "Sébastien Buemi")];
  eq(slotForDriver(cars, "mike conway"), 3, "casse ignorée");
  eq(slotForDriver(cars, "Sebastien Buemi"), 5, "accents ignorés");
  eq(slotForDriver(cars, "Inconnu", 7), 7, "sinon le numéro de l'incident");
  eq(slotForDriver([], null), null, "rien");

  section("Replays du jeu — bon replay ouvert");
  eq(kindFromGameSession("QUALIFY1"), "qualify", "qualif");
  eq(kindFromGameSession("RACE1"), "race", "course");
  const r1 = { track: "Watkins Glen International", kind: "race" as const };
  eq(replayMatches(r1, { track: "Paul Ricard - ELMS", session: "QUALIFY1" }), false, "relevé : play/2 a ouvert Paul Ricard");
  eq(replayMatches(r1, { track: "Watkins Glen International", session: "QUALIFY1" }), false, "même circuit, autre séance");
  eq(replayMatches(r1, { track: "watkins glen international", session: "RACE1" }), true, "le bon");
  eq(replayMatches(r1, { track: null, session: null }), true, "sans information : on laisse passer");

  section("Replays du jeu — filtres");
  const rep = (file: string, track: string, kind: GameReplay["kind"], cls?: string): GameReplay => ({
    name: file, file, size: 1, ended_at: 0, started_at: null, track, kind, game_id: null, game_playable: false,
    session_id: cls ? 1 : null,
    result: cls ? { position: 1, class_position: 1, participants: 2, car_class: cls, car: `car ${cls}`, car_number: 1, finish_status: "", laps: 1, from_replay: false } : null,
  });
  const reps = [rep("a", "Spa", "race", "GT3"), rep("b", "Spa", "qualify"), rep("c", "Monza", "race", "LMP2")];
  const files = (f: Partial<typeof NO_REPLAY_FILTER>) => filterReplays(reps, { ...NO_REPLAY_FILTER, ...f }).map((r) => r.file).join("");
  eq(files({}), "abc", "sans filtre : tous");
  eq(files({ track: "Spa" }), "ab", "circuit");
  eq(files({ track: "Spa", kind: "race" }), "a", "circuit et séance");
  eq(files({ carClass: "LMP2" }), "c", "classe : seulement les replays liés");
  eq(files({ car: "car GT3" }), "a", "voiture");
  eq(files({ linked: "yes" }) + "/" + files({ linked: "no" }), "ac/b", "liés ou non à une séance");

  section("Replays du jeu — affichage");
  eq(formatReplayTime(68), "1:08", "minutes");
  eq(formatReplayTime(3725), "1:02:05", "heures");
  eq(formatSize(10583792, "Mo", "Go"), "10 Mo", "Mo");
  eq(formatSize(2512703), "2.4 MB", "petite taille");
  eq(formatSize(3 * 1024 ** 3, "Mo", "Go"), "3.0 Go", "Go");
  eq(gameReplayErrorKey("Unsupported: game_replay:driving"), "gameReplay.errDriving", "erreur connue");
  eq(gameReplayErrorKey("boom"), "gameReplay.errOther", "erreur inconnue");
}
