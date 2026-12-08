/**
 * Bloc de contexte du Coach IA (en anglais, comme le reste du contexte) : ce que les
 * analyses de séance ont vu — dégradation du relais, tête-à-queue, duel par zones,
 * classement par virage face au plateau, lieux de dépassement. Le coach s'en sert
 * pour appuyer un conseil ; il ne doit rien inventer au-delà.
 */
import type { InsightsState } from "./useRaceInsights";
import { topSpots } from "./overtakes";

type CornerLabel = (dist: number) => string | null;

export function insightsContext(s: InsightsState, corner: CornerLabel = () => null): string {
  const at = (d: number) => {
    const c = corner(d);
    return c ? `${c} (${d} m)` : `${d} m`;
  };
  const lines: string[] = [];
  const d = s.deg;
  if (d && d.rate != null)
    lines.push(
      `Tyre degradation, current stint (${d.clean}/${d.n} clean laps, fuel-corrected${d.reliable ? "" : ", not yet reliable"}): ${d.rate >= 0 ? "+" : ""}${d.rate.toFixed(3)} s per lap.` +
        (d.cliffLap != null ? ` Cliff from lap ${d.cliffLap} (+${d.cliffLossS?.toFixed(1)} s above trend${d.cliffWear != null ? `, ${Math.round(d.cliffWear)} % tread left` : ""}).` : ""),
    );
  if (s.spins.length)
    lines.push(`Spins this session: ${s.spins.map((x) => `${x.cause} at ${at(x.dist)}, lap ${x.lap}, ${Math.round(x.speed)} km/h`).join("; ")}.`);
  const u = s.duel;
  if (u && (u.lose || u.gain))
    lines.push(
      `Duel with ${u.rival} (${u.ahead ? "ahead" : "behind"}, ${u.laps} laps within 2 s, ~350 m zones):` +
        (u.lose ? ` loses ${u.lose.s} s around ${at(u.lose.dist)};` : "") +
        (u.gain ? ` gains ${u.gain.s} s around ${at(u.gain.dist)}.` : ""),
    );
  const worst = [...s.ranks].filter((r) => r.lossS > 0.05).sort((a, b) => b.lossS - a.lossS).slice(0, 4);
  if (worst.length) {
    lines.push(`Corners versus the 3 fastest of the class (${s.pedalsSeen ? "opponents' pedals read" : "braking inferred from speed"}):`);
    for (const r of worst)
      lines.push(
        `- ${at(r.apex)}: P${r.rank}/${r.of}, ${r.lossS.toFixed(2)} s lost, min speed ${r.vminDelta > 0 ? "+" : ""}${r.vminDelta} km/h` +
          (r.brakeLaterM != null && Math.abs(r.brakeLaterM) >= 5 ? `, they brake ${Math.abs(r.brakeLaterM)} m ${r.brakeLaterM > 0 ? "later" : "earlier"}` : ""),
      );
  }
  const made = topSpots(s.overtakes.sameClass, "made");
  const lost = topSpots(s.overtakes.sameClass, "lost");
  if (made.length || lost.length)
    lines.push(
      `Overtakes in class on this track (all sessions): ` +
        [made.length ? `made at ${made.map((x) => `${at(x.dist)} ×${x.made}`).join(", ")}` : "", lost.length ? `suffered at ${lost.map((x) => `${at(x.dist)} ×${x.lost}`).join(", ")}` : ""]
          .filter(Boolean)
          .join("; ") +
        ".",
    );
  if (!lines.length) return "";
  return ["## Session analyses (telemetry and timing)", ...lines, "Use these to support driving or strategy advice. Never invent other measures."].join("\n");
}
