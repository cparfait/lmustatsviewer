/**
 * Suite « règles verrouillées » (SUIVI.md §3.5, §3.6, filtre de version) —
 * fige le comportement actuel des formats et tris partagés par toutes les pages.
 * Les règles d'indexation (§3.2 à §3.4) sont testées côté Rust (`models.rs`,
 * `indexer.rs`, `queries.rs`). Aucune I/O.
 */

import { section, ok, eq } from "../assert";
import {
  carNumberPrefix,
  classOrder,
  compareVersions,
  formatDateShort,
  formatDateTime,
  formatGap,
  formatSectorSeconds,
  formatSigned,
  formatTime,
  meanFuelUse,
  setAppTimezone,
  usableFuelUse,
} from "@/lib/utils";

export function run(): void {
  section("règles §3.5 — formatTime (m:ss.mmm)");
  eq(formatTime(83.456), "1:23.456", "temps courant");
  eq(formatTime(59.9), "0:59.900", "moins d'une minute : minute à 0");
  eq(formatTime(60), "1:00.000", "minute pile");
  eq(formatTime(605.004), "10:05.004", "plus de 10 minutes");
  eq(formatTime(119.9999), "2:00.000", "arrondi au ms avant découpage (jamais 1:60.000)");
  eq(formatTime(0.0004), "0:00.000", "arrondi vers 0 mais > 0");
  for (const v of [null, undefined, 0, -1, Infinity, NaN]) {
    eq(formatTime(v as number | null | undefined), "N/A", `N/A pour ${String(v)}`);
  }

  section("règles §3.5 — formatGap (sans minutes sous 60 s)");
  eq(formatGap(12.3456), "12.346s", "écart court");
  eq(formatGap(-0.5), "-0.500s", "écart négatif");
  eq(formatGap(0), "0.000s", "écart nul");
  eq(formatGap(252.643), "4:12.643", "écart long en m:ss.mmm");
  eq(formatGap(-119.9999), "-2:00.000", "arrondi au ms, signe conservé");
  eq(formatGap(null), "—", "absent");
  eq(formatGap(Infinity), "—", "infini");

  section("règles §3.5 — formatSectorSeconds");
  eq(formatSectorSeconds(31.2), "31.200", "secteur");
  eq(formatSectorSeconds(0), "—", "secteur nul");
  eq(formatSectorSeconds(undefined), "—", "secteur absent");

  section("règles §3.6 — ordre des classes");
  const ordered = ["Hyper", "LMP2 ELMS", "LMP2 WEC", "LMP3", "GT3", "GTE"];
  eq(ordered.map(classOrder).join(","), "1,2,3,4,5,6", "ordre canonique : LMP2 ELMS avant LMP2 WEC");
  eq(
    ["Hypercar", "LMP2_ELMS", "LMP2_WEC", " GT3 "].map(classOrder).join(","),
    "1,2,3,5",
    "mêmes rangs pour les noms du live (Hypercar, LMP2_ELMS…)",
  );
  eq(classOrder("Inconnue"), 99, "classe inconnue en dernier");
  // Aligné sur `class_order` (Rust) : une LMP2 sans catégorie WEC/ELMS reste
  // avant la LMP3, jamais après la GTE.
  eq(classOrder("LMP2"), 3, "LMP2 non résolu : famille LMP2, avant LMP3");
  ok(classOrder("LMP2") < classOrder("GTE"), "LMP2 non résolu avant la GTE");

  section("filtre de version — compareVersions");
  ok(compareVersions("1.0110", "0.9200") > 0, "1.0110 > 0.9200");
  ok(compareVersions("0.9200", "1.0110") < 0, "0.9200 < 1.0110");
  eq(compareVersions("1.1200", "1.1200"), 0, "égalité");
  ok(compareVersions("1.10", "1.9") > 0, "comparaison numérique, pas textuelle");
  eq(compareVersions("1", "1.0000"), 0, "segment manquant = 0");
  eq(compareVersions("1.x", "1.0"), 0, "segment illisible = 0");
  const sorted = ["1.1200", "0.9200", "1.0110", "1.0"].sort(compareVersions);
  eq(sorted.join(" "), "0.9200 1.0 1.0110 1.1200", "tri croissant");

  section("dates — fuseau d'affichage");
  setAppTimezone("UTC");
  eq(formatDateTime(1_700_000_000), "14/11/2023 22:13", "JJ/MM/AAAA HH:mm en UTC");
  eq(formatDateShort(1_700_000_000), "14/11/23", "JJ/MM/AA en UTC");
  setAppTimezone("Asia/Tokyo");
  eq(formatDateTime(1_700_000_000), "15/11/2023 07:13", "fuseau choisi appliqué");
  setAppTimezone(null);
  eq(formatDateTime(0), "—", "horodatage absent");
  eq(formatDateShort(0), "—", "horodatage absent (court)");

  section("affichage signé — formatSigned");
  eq(formatSigned(3), "+3", "gain");
  eq(formatSigned(0), "0", "nul");
  eq(formatSigned(-3), "-3", "perte : jamais « +-3 »");

  section("carburant — conso moyenne d'une séance");
  const fl = (fuel_used: number | null, o: { pit?: boolean; valid?: boolean } = {}) => ({ fuel_used, is_pit: o.pit ?? false, is_valid: o.valid ?? true });
  eq(usableFuelUse(-0.4), null, "ravitaillement : écarté");
  eq(usableFuelUse(0.3), null, "30 % du réservoir en un tour : écarté");
  eq(usableFuelUse(0.03), 0.03, "3 % : gardé");
  eq(meanFuelUse([fl(0.03), fl(0.05), fl(-0.5), fl(0.3), fl(0.04, { pit: true }), fl(0.02, { valid: false }), fl(null)]), { avg: 0.04, laps: 2 }, "tours valides, hors stands, conso exploitable");
  eq(meanFuelUse([fl(null), fl(-0.2)]), null, "aucun tour retenu : null");

  section("numéro de voiture");
  eq(carNumberPrefix(12), "#12 ", "préfixe avec espace");
  eq(carNumberPrefix(0), "", "numéro 0 ignoré");
  eq(carNumberPrefix(null), "", "numéro absent");
}
