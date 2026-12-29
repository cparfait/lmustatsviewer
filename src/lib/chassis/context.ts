/**
 * Bloc de contexte du Coach IA (en anglais, comme le reste du contexte) : ce que les
 * mesures châssis de la séance en cours ont vu. Le coach s'en sert pour appuyer ou
 * nuancer un conseil de setup ; il ne doit rien inventer au-delà.
 */
import type { ChassisReport } from "./measure";
import type { TrialVerdict } from "./trial";

const DRIVER: Record<string, string> = {
  entrySpeed: "only on laps entering about 5 km/h faster: driving, not setup",
  lateBraking: "only on laps braking about 15 m later: driving, not setup",
  trailBraking: "only on laps keeping more brake while turning: driving, not setup",
};

export function chassisContext(
  r: ChassisReport | null,
  trial: TrialVerdict | null,
  where: { car: string | null; track: string | null },
): string {
  if (!r || r.laps < 2) return "";
  const lines = [
    `## Measured on track this session (${[where.car, where.track].filter(Boolean).join(" · ")}, ${r.laps} laps, telemetry)`,
  ];
  if (r.style) lines.push(`Overall balance: ${r.style}.`);
  for (const z of r.zones.slice(0, 8)) {
    const m = [
      z.slipDiff !== null ? `front−rear slip ${z.slipDiff > 0 ? "+" : ""}${z.slipDiff}°` : null,
      z.counterShare >= 0.15 ? `countersteer ${Math.round(z.counterShare * 100)} %` : null,
    ]
      .filter(Boolean)
      .join(", ");
    lines.push(
      `- ${z.kind} at ${z.dist} m (${z.phase}, ${z.regime} corner, ~${z.speed} km/h, ${z.severity}; ${m}; ${z.laps} laps)${z.driver ? ` — ${DRIVER[z.driver]}` : ""}`,
    );
  }
  const e = r.electronics;
  if (e)
    lines.push(
      `Per lap: ${e.spinsPerLap} wheelspins (${e.longSpinsPerLap} long), ${e.lockFrontPerLap} front lock-ups, ${e.lockRearPerLap} rear lock-ups, ${e.driftsPerLap} drifts over 7°.`,
    );
  if (r.bottoming.length)
    lines.push(`Bottoming: ${r.bottoming.map((b) => `${b.axle} at ${b.dist} m (${b.laps} laps)`).join(", ")}.`);
  const a = r.aero;
  if (a)
    lines.push(
      `Aero platform above 200 km/h off the brakes (${a.laps} laps): lowest ride height front ${a.frontMinMm} mm, rear ${a.rearMinMm} mm; rake ${a.rakeMm} mm (varies by ${a.rakeRangeMm} mm)${a.contactLaps ? `; under 6 mm on ${a.contactLaps} laps` : ""}.`,
    );
  if (r.bumps.length)
    lines.push(`Bumps hitting the suspension (fast, off kerbs): ${r.bumps.map((b) => `${b.axle} at ${b.dist} m (${b.hits} hits, ${b.laps} laps)`).join(", ")}.`);
  for (const h of r.dampers)
    lines.push(
      `Damper speed share, ${h.axle}: <10 mm/s ${h.pct[0]} %, 10–25 ${h.pct[1]} %, 25–50 ${h.pct[2]} %, 50–100 ${h.pct[3]} %, 100–200 ${h.pct[4]} %, ≥200 ${h.pct[5]} %.`,
    );
  for (const k of r.kerbs)
    lines.push(`Kerbs, ${k.axle} axle: ${k.passages} passages, ${k.bounce} bouncing, ${k.touch} touching the ground.`);
  if (trial)
    lines.push(
      `Last setup trial (${trial.from} → ${trial.to}): ${trial.unsure ? "undecided (gap smaller than the lap-to-lap spread)" : trial.outcome}, ${trial.delta > 0 ? "+" : ""}${trial.delta.toFixed(3)} s on the mean of the 3 best clean laps (${trial.lapsBefore} vs ${trial.lapsAfter} laps).`,
    );
  lines.push(
    "Use these measures to support or question a setup advice. A fault marked as driving must be answered with a driving tip, not a setting change. Never invent other measures.",
  );
  return lines.join("\n");
}
