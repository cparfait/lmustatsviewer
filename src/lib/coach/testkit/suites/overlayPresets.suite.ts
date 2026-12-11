/**
 * Suite « profils d'overlays tout faits » : chaque widget a sa place, dans l'écran, sans
 * chevaucher un autre, en 1080p, 1440p et ultra-large.
 */

import { section, ok, eq } from "../assert";
import { OVERLAY_BY_ID, OVERLAY_PRESETS, PRESET_HEIGHTS, presetOf, presetPositions } from "@/lib/overlays";

const SCREENS: [number, number][] = [
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
];
const GAP = 8;

export function run(): void {
  section("overlays — profils tout faits rangés");
  for (const p of OVERLAY_PRESETS) {
    eq(presetOf([...p.ids].reverse()), p.id, `${p.id} : reconnu quel que soit l'ordre`);
    for (const [w, h] of SCREENS) {
      const pos = presetPositions(p.id, w, h);
      const boxes = p.ids.map((id) => {
        const at = pos[id];
        ok(!!at, `${p.id} ${w}×${h} : ${id} placé`);
        return { id, x: at?.x ?? 0, y: at?.y ?? 0, w: OVERLAY_BY_ID[id].width, h: PRESET_HEIGHTS[id] ?? 200 };
      });
      for (const b of boxes) ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h, `${p.id} ${w}×${h} : ${b.id} dans l'écran`);
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const apart = a.x + a.w + GAP <= b.x || b.x + b.w + GAP <= a.x || a.y + a.h + GAP <= b.y || b.y + b.h + GAP <= a.y;
          ok(apart, `${p.id} ${w}×${h} : ${a.id} et ${b.id} ne se chevauchent pas`);
        }
      }
    }
  }
  eq(presetOf(["delta"]), null, "sélection libre : positions par défaut");
}
