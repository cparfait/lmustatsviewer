/**
 * Suite « Setup des enregistrements » : écarts lisibles entre les setups de deux
 * enregistrements de télémétrie (`src/lib/telemetry/recordingSetup.ts`).
 */

import { section, eq } from "../assert";
import type { SetupDiffParam, SetupDiffSection } from "@/lib/api";
import { recordingSetupDiffs } from "@/lib/telemetry/recordingSetup";

const P = (key: string, value_a: string, value_b: string, comment_a: string | null, comment_b: string | null, is_diff = true): SetupDiffParam => ({
  key,
  value_a,
  value_b,
  comment_a,
  comment_b,
  is_diff,
});

export function run(): void {
  section("Setup des enregistrements — écarts lisibles");
  const diffs: SetupDiffSection[] = [
    { name: "REARWING", params: [P("RWSetting", "7", "8", "7.0 deg", "7.5 deg")] },
    { name: "CONTROLS", params: [P("TractionControlMapSetting", "5", "5", "5", "Cinq"), P("RearBrakeSetting", "33", "33", "48.8:51.2", "48.8:51.2", false)] },
    { name: "GENERAL", params: [P("Notes", "\"a\"", "\"b\"", null, null)] },
    { name: "FRONTWING", params: [P("FWSetting", "0", "1", "N/A", "N/A")] },
    { name: "FRONTLEFT", params: [P("PressureSetting", "", "5", "138 kPa", "140 kPa"), P("CamberSetting", "", "20", "-1.0 deg", "-1.0 deg")] },
    { name: "SUSPENSION", params: [P("FrontAntiSwaySetting", "", "3", null, "P4")] },
  ];
  const rows = recordingSetupDiffs(diffs, "fr");
  eq(
    rows.map((r) => [r.key, r.a, r.b]).sort(),
    [
      ["FrontAntiSwaySetting", null, "P4"],
      ["PressureSetting", "138 kPa", "140 kPa"],
      ["RWSetting", "7.0 deg", "7.5 deg"],
    ],
    "seuls les vrais écarts : même cran, notes, figés et même affichage écartés ; réglage absent d'un côté = null",
  );
  eq(rows.every((r) => r.label.length > 0 && r.label !== r.key), true, "libellés du garage, pas les clés .svm");
  eq(recordingSetupDiffs([]), [], "aucun écart");
}
