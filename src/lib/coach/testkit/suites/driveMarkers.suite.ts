/**
 * Suite « repère de freinage visuel » et « bip de passage de rapport ».
 */

import { section, eq, ok } from "../assert";
import { brakeMarkerView } from "@/lib/brakeCue";
import { createShiftCueState, stepShiftCue } from "@/lib/shiftCue";

export function run(): void {
  section("repère de freinage visuel");
  {
    const pts = [1000, 5000];
    eq(brakeMarkerView(pts, 500, 50, 7000), null, "10 s avant : rien");
    const v = brakeMarkerView(pts, 900, 50, 7000)!;
    eq(v.gapM, 100, "2 s avant : 100 m");
    eq(v.color, "#2dd4bf", "encore loin : turquoise");
    ok(Math.abs(v.fill - 1 / 3) < 1e-9, "barre au tiers");
    eq(brakeMarkerView(pts, 960, 50, 7000)?.color, "#f59e0b", "0,8 s : orange");
    eq(brakeMarkerView(pts, 990, 50, 7000)?.color, "#ef4444", "0,2 s : rouge");
    eq(brakeMarkerView([100], 6950, 50, 7000)?.gapM, 150, "le point est après la ligne");
    eq(brakeMarkerView(pts, 900, 10, 7000), null, "sous 15 m/s : rien (stands, départ)");
    eq(brakeMarkerView([], 900, 50, 7000), null, "sans référence : rien");
  }

  section("bip de passage de rapport");
  {
    const s = createShiftCueState();
    eq(stepShiftCue(s, 6000, 8000, 3, 6, 10, -Infinity), false, "75 % : rien");
    eq(stepShiftCue(s, 7800, 8000, 3, 6, 10.1, -Infinity), true, "97,5 % : bip");
    eq(stepShiftCue(s, 7900, 8000, 3, 6, 10.2, -Infinity), false, "une seule fois par rapport");
    eq(stepShiftCue(s, 7800, 8000, 4, 6, 10.5, -Infinity), true, "rapport suivant : réarmé");
    eq(stepShiftCue(s, 7000, 8000, 4, 6, 11, -Infinity), false, "redescend sous 90 %");
    eq(stepShiftCue(s, 7800, 8000, 4, 6, 11.5, -Infinity), true, "remonte : nouveau bip");
    eq(stepShiftCue(s, 7800, 8000, 6, 6, 12, -Infinity), false, "dernier rapport : jamais");
    const b = createShiftCueState();
    eq(stepShiftCue(b, 7800, 8000, 2, 6, 20, 19.7), false, "0,3 s après un bip de freinage : muet");
    eq(stepShiftCue(b, 7800, 8000, 2, 6, 21, 19.7), false, "et pas rejoué plus tard au même rapport");
    eq(stepShiftCue(createShiftCueState(), 7800, 0, 2, 6, 20, -Infinity), false, "régime maxi inconnu : rien");
  }
}
