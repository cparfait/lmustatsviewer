/**
 * Suite « scènes OBS » : plan du bouton « Créer les scènes dans OBS »
 * (6 scènes, capture du jeu partagée, overlays dans le canevas).
 */

import { section, eq, ok } from "../assert";
import { buildObsPlan, LMU_GAME_WINDOW, OBS_MOMENTS } from "@/lib/obsScenes";

export function run(): void {
  section("OBS : plan des scènes");
  for (const [w, h] of [
    [1920, 1080],
    [2560, 1440],
    [1280, 720],
  ]) {
    const plan = buildObsPlan({
      canvas: { w, h },
      widgetBase: "http://127.0.0.1:8791",
      sceneName: (m) => `LMU · ${m}`,
      overlayTitle: (id) => id,
      bigText: (m) => (m === "menus" ? "Le Mans Ultimate" : "Pause"),
    });
    eq(plan.map((s) => s.moment).join(","), OBS_MOMENTS.join(","), `${w}x${h} : un plan par moment, dans l'ordre`);
    const track = plan.find((s) => s.moment === "track")!;
    eq(track.items[0].inputKind, "game_capture", `${w}x${h} : piste commence par la capture du jeu`);
    eq(track.items[0].settings.window, LMU_GAME_WINDOW, `${w}x${h} : capture de la fenêtre LMU`);
    ok(track.items.length >= 4, `${w}x${h} : overlays en piste`);
    const browsers = plan.flatMap((s) => s.items).filter((i) => i.inputKind === "browser_source");
    ok(
      browsers.every((i) => String(i.settings.url).startsWith("http://127.0.0.1:8791/?w=")),
      `${w}x${h} : adresses des widgets`,
    );
    ok(
      browsers.every((i) => (i.x ?? -1) >= 0 && (i.y ?? -1) >= 0 && (i.x ?? 0) + Number(i.settings.width) <= w),
      `${w}x${h} : overlays dans le canevas`,
    );
    // Une même source garde le même réglage d'une scène à l'autre (OBS la partage).
    const byName = new Map<string, string>();
    let same = true;
    for (const i of plan.flatMap((s) => s.items)) {
      const k = JSON.stringify(i.settings);
      if (byName.has(i.inputName) && byName.get(i.inputName) !== k) same = false;
      byName.set(i.inputName, k);
    }
    ok(same, `${w}x${h} : sources partagées identiques`);
    ok(plan.find((s) => s.moment === "pause")!.items.every((i) => i.inputKind !== "game_capture"), `${w}x${h} : pause sans le jeu`);
  }
}
