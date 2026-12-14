/**
 * Suite « comparaison de setups normalisée » : faux écarts retirés (gomme au même
 * nom, tours estimés, nombres écrits autrement), bruit masqué, vrais écarts gardés.
 */

import { section, eq, ok } from "../assert";
import type { SetupDiffParam, SetupDiffSection } from "@/lib/api";
import { isInertComment, isNoiseSetupKey, normalizeSetupDiffs, normalizeSetupValue } from "@/lib/setupDiffNormalize";

const P = (key: string, value_a: string, value_b: string, comment_a: string | null, comment_b: string | null): SetupDiffParam => ({
  key,
  value_a,
  value_b,
  comment_a,
  comment_b,
  is_diff: value_a !== value_b,
});

const find = (s: SetupDiffSection[], key: string) => s.flatMap((x) => x.params).find((p) => p.key === key);

export function run() {
  section("Setups — normalisation des valeurs");
  {
    eq(normalizeSetupValue("FuelCapacitySetting", "96.0l (19.3 laps)"), "96l", "tours estimés retirés (carburant)");
    eq(normalizeSetupValue("VirtualEnergySetting", "100% (29.2 tours)"), "100%", "tours estimés retirés (énergie, FR)");
    eq(normalizeSetupValue("CompoundSetting", "55% Medium"), "medium", "usure en tête retirée");
    eq(normalizeSetupValue("CompoundSetting", "Tendre"), "soft", "gomme traduite");
    eq(normalizeSetupValue("RevLimitSetting", "9,000"), "9000", "séparateur de milliers retiré");
    eq(normalizeSetupValue("DiffPowerSetting", "40 %"), "40%", "espace avant % retiré");
    eq(normalizeSetupValue("RWSetting", "1.50 deg"), "1.5 deg", "zéros inutiles retirés");
    eq(normalizeSetupValue("Gear1Setting", "2.69 (8.85)"), "2.69 (8.85)", "parenthèses gardées hors carburant");
    ok(isInertComment("N/A") && isInertComment("Non-adjustable"), "libellés sans effet reconnus");
    ok(!isInertComment("Detached") && !isInertComment(null), "un vrai libellé n'est pas « sans effet »");
    ok(isNoiseSetupKey("Symmetric") && isNoiseSetupKey("CGHeightSetting"), "clés de bruit");
    ok(!isNoiseSetupKey("RWSetting") && !isNoiseSetupKey("Notes"), "réglages et notes gardés");
  }

  section("Setups — comparaison nettoyée");
  {
    const raw: SetupDiffSection[] = [
      {
        name: "GENERAL",
        params: [
          P("Symmetric", "1", "0", null, null),
          P("CGHeightSetting", "0", "1", "Non-adjustable", "Non-adjustable"),
          P("Pitstop1Setting", "98", "97", "N/A", "N/A"),
          P("VirtualEnergySetting", "100", "99", "100% (18.8 laps)", "100% (11.9 laps)"),
          P("FuelSetting", "91", "87", "0.96", "0.92"),
          P("Notes", "a", "b", null, null),
        ],
      },
      { name: "LEFTFENDER", params: [P("FenderFlareSetting", "0", "1", "N/A", "N/A")] },
      {
        name: "FRONTLEFT",
        params: [
          P("CompoundSetting", "0", "1", "Medium", "Medium"),
          P("PressureSetting", "5", "7", "135 kPa", "137 kPa"),
          P("CamberSetting", "10", "10", "-2.0 deg", "-2.0 deg"),
        ],
      },
      { name: "SUSPENSION", params: [P("Front3rdTenderSpringSetting", "0", "0", "Détaché", "Detached")] },
      { name: "CONTROLS", params: [P("TCSetting", "0", "1", "N/A", "Available")] },
    ];
    const before = JSON.stringify(raw);
    const out = normalizeSetupDiffs(raw);
    eq(JSON.stringify(raw), before, "entrée non modifiée");
    ok(!find(out, "Symmetric") && !find(out, "CGHeightSetting"), "clés de bruit masquées");
    ok(!find(out, "Pitstop1Setting"), "ligne sans effet des deux côtés masquée");
    ok(!out.some((s) => s.name === "LEFTFENDER"), "section vidée retirée");
    eq(find(out, "VirtualEnergySetting")?.is_diff, false, "même énergie, tours estimés différents : pas d'écart");
    eq(find(out, "FuelSetting")?.is_diff, true, "carburant réellement différent : écart gardé");
    eq(find(out, "Notes")?.is_diff, true, "notes gardées telles quelles");
    eq(find(out, "CompoundSetting")?.is_diff, false, "même gomme à un autre index : pas d'écart");
    eq(find(out, "PressureSetting")?.is_diff, true, "pression différente : écart gardé");
    eq(find(out, "CamberSetting")?.is_diff, false, "égal reste égal");
    eq(find(out, "Front3rdTenderSpringSetting")?.is_diff, false, "même index, autre langue : jamais d'écart ajouté");
    eq(find(out, "TCSetting")?.is_diff, true, "sans effet d'un seul côté : écart gardé");
  }
}
