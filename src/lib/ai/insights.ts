/**
 * Verdicts **déterministes** pour le Coach IA (Axe 2).
 *
 * Le LLM lit mal les tableaux de 4 valeurs par roue et est mauvais en
 * arithmétique. On pré-calcule donc en code des constats fiables et
 * **indépendants de la voiture** (déséquilibres relatifs), que le modèle n'a
 * plus qu'à **formuler**. Même principe que le « STRATEGY COMPUTER » du
 * carburant : le contexte indique au modèle de faire confiance à ces lignes.
 *
 * Roues : index 0=FL, 1=FR, 2=RL, 3=RR. `temp3` = bord gauche / centre / bord
 * droit de la bande de roulement (→ indice de gonflage).
 *
 * Températures : moyenne sur ~1 tour de roulage (`TyreTempAverage`), pas un relevé isolé —
 * en sortie d'épingle l'extérieur est toujours plus chaud. Sans moyenne, on donne les
 * valeurs mais aucune conclusion. L'équilibre (sous/survirage) ne se déduit PAS d'un
 * écart avant/arrière de température : il vient de la dérive mesurée (`chassis/measure.ts`)
 * (audit 2026-12-22, C-15).
 */

import type { LiveData } from "@/lib/api";

const W = ["FL", "FR", "RL", "RR"];

/** Roulage retenu pour la moyenne, et minimum pour conclure (s de séance). */
const AVG_WINDOW_S = 120;
const AVG_MIN_S = 60;
const AVG_STEP_S = 1;

interface TempSample {
  t: number;
  temp: number[];
  temp3: [number, number, number][];
}

export interface TyreAverage {
  temp: number[];
  temp3: [number, number, number][];
  /** Durée de roulage moyennée (s). */
  spanS: number;
}

/** Températures de pneus moyennées en roulant, sur environ un tour. */
export class TyreTempAverage {
  private pts: TempSample[] = [];
  private key = "";

  push(d: LiveData): void {
    const w = d.telemetry?.wheels;
    const sc = d.session;
    const me = d.standings.find((s) => s.is_player);
    if (!d.connected || d.paused || !w || !sc || !me) return;
    const key = `${sc.track}|${sc.session}|${me.vehicle_name}`;
    const last = this.pts[this.pts.length - 1];
    // Autre séance, voiture aux stands (pneus peut-être changés) ou horloge revenue en arrière.
    if (key !== this.key || me.in_pits || (last && sc.session_time < last.t)) this.pts = [];
    this.key = key;
    if (me.in_pits || !(d.telemetry!.speed_kmh > 40)) return;
    const prev = this.pts[this.pts.length - 1];
    if (prev && sc.session_time - prev.t < AVG_STEP_S) return;
    if (!w.every((x) => x.temp > -50 && x.temp < 250)) return;
    this.pts.push({
      t: sc.session_time,
      temp: w.map((x) => x.temp),
      temp3: w.map((x) => [...x.temp3] as [number, number, number]),
    });
    while (this.pts.length && sc.session_time - this.pts[0].t > AVG_WINDOW_S) this.pts.shift();
  }

  value(): TyreAverage | null {
    const n = this.pts.length;
    if (n < AVG_MIN_S / 2) return null;
    const spanS = this.pts[n - 1].t - this.pts[0].t;
    if (spanS < AVG_MIN_S) return null;
    const mean = (f: (p: TempSample) => number) => this.pts.reduce((s, p) => s + f(p), 0) / n;
    return {
      temp: [0, 1, 2, 3].map((i) => mean((p) => p.temp[i])),
      temp3: [0, 1, 2, 3].map((i) => [0, 1, 2].map((k) => mean((p) => p.temp3[i][k])) as [number, number, number]),
      spanS,
    };
  }

  reset(): void {
    this.pts = [];
  }
}

/**
 * Bord intérieur − bord extérieur (°C), moyenne de l'essieu. `temp3` va de gauche à droite :
 * l'intérieur est à droite pour une roue gauche, à gauche pour une roue droite. La moyenne
 * des deux côtés annule l'effet d'un circuit qui tourne surtout dans un sens (A-06).
 */
export function innerOuter(temp3: [number, number, number][], axle: "front" | "rear"): number | null {
  const [l, r] = axle === "front" ? [temp3[0], temp3[1]] : [temp3[2], temp3[3]];
  if (![...l, ...r].every((x) => x > 0)) return null;
  return (l[2] - l[0] + (r[0] - r[2])) / 2;
}

export function buildTyreInsights(data: LiveData, mean: TyreAverage | null = null): string {
  const tel = data.telemetry;
  if (!tel || !tel.wheels) return "";
  const wheels = tel.wheels;
  const temps = mean ? mean.temp : wheels.map((x) => x.temp);
  // Pas encore de données pneus, ou voiture au garage (0 K → −273 °C).
  if (temps.every((t) => t <= 0) || temps.some((t) => !(t > -50 && t < 250))) return "";

  const lines: string[] = [];
  lines.push(
    "## Computed tyre/brake insights (deterministic — trust these, do not re-derive)",
  );

  // 1) Balance de température (carcasse)
  const avg = temps.reduce((a, b) => a + b, 0) / 4;
  const frontAvg = (temps[0] + temps[1]) / 2;
  const rearAvg = (temps[2] + temps[3]) / 2;
  const leftAvg = (temps[0] + temps[2]) / 2;
  const rightAvg = (temps[1] + temps[3]) / 2;
  const hottest = temps.indexOf(Math.max(...temps));
  const coldest = temps.indexOf(Math.min(...temps));
  const spread = temps[hottest] - temps[coldest];
  lines.push(
    `Carcass temps${mean ? ` (mean over the last ${Math.round(mean.spanS)} s of running)` : " (single reading: do not conclude on balance or pressure)"}: FL ${temps[0].toFixed(0)}°C · FR ${temps[1].toFixed(0)}°C · RL ${temps[2].toFixed(0)}°C · RR ${temps[3].toFixed(0)}°C (avg ${avg.toFixed(0)}°C)`,
  );
  const bal: string[] = [];
  if (Math.abs(frontAvg - rearAvg) >= 10)
    bal.push(
      frontAvg > rearAvg
        ? "front axle hotter (the front tyres work harder)"
        : "rear axle hotter (the rear tyres work harder)",
    );
  if (Math.abs(leftAvg - rightAvg) >= 10)
    bal.push(leftAvg > rightAvg ? "left side hotter" : "right side hotter");
  if (spread >= 12)
    bal.push(
      `hottest ${W[hottest]} (+${(temps[hottest] - avg).toFixed(0)}°C vs avg), coldest ${W[coldest]}`,
    );
  if (mean) {
    lines.push(
      `${bal.length ? `Temp balance: ${bal.join("; ")}.` : "Temp balance: even."} ` +
        "Temperature alone does not tell understeer from oversteer: use the measured slip or the driver's feeling.",
    );
  }

  // Température idéale du pneu monté, donnée par le jeu.
  const opt = wheels.map((x) => x.optimal_temp ?? null);
  if (mean && opt.every((x): x is number => x != null && x > 0)) {
    const off = temps.map((t, i) => t - (opt[i] as number));
    lines.push(
      `Versus the tyre's optimal temperature (game value ${(opt[0] as number).toFixed(0)}°C front / ${(opt[2] as number).toFixed(0)}°C rear): ` +
        // Chaque écart porte son unité : une liste suivie d'un seul « °C » ne se convertissait pas (A-11).
        off.map((d, i) => (Math.abs(d) < 0.5 ? `${W[i]} on target` : `${W[i]} ${Math.abs(d).toFixed(0)}°C ${d > 0 ? "above" : "below"}`)).join(" · ") +
        ".",
    );
  }

  // 2) Gonflage déduit du profil de bande (centre vs bords)
  const infl: string[] = [];
  for (let i = 0; mean && i < 4; i++) {
    const [l, c, r] = mean.temp3[i];
    if (l <= 0 || c <= 0 || r <= 0) continue;
    const edges = (l + r) / 2;
    if (c - edges >= 8) infl.push(`${W[i]} over-inflated (centre hotter)`);
    else if (edges - c >= 8) infl.push(`${W[i]} under-inflated (edges hotter)`);
  }
  if (infl.length) lines.push(`Pressure (tread profile): ${infl.join("; ")}.`);

  // Carrossage : bord intérieur contre bord extérieur, par essieu.
  if (mean) {
    const cam: string[] = [];
    for (const axle of ["front", "rear"] as const) {
      const d = innerOuter(mean.temp3, axle);
      if (d == null) continue;
      if (d >= 12) cam.push(`${axle}: inner edge ${d.toFixed(0)}°C hotter (a bit less negative camber may help)`);
      else if (d <= -2) cam.push(`${axle}: outer edge ${(-d).toFixed(0)}°C hotter (a bit more negative camber may help)`);
    }
    if (cam.length) lines.push(`Camber (inner vs outer edge, mean over the lap): ${cam.join("; ")}.`);
  }

  // 3) Usure (gomme restante %)
  const wears = wheels.map((x) => x.wear);
  if (wears.some((x) => x > 0)) {
    const minW = Math.min(...wears);
    const maxW = Math.max(...wears);
    const mostWorn = wears.indexOf(minW);
    lines.push(
      `Rubber remaining %: FL ${wears[0].toFixed(0)} · FR ${wears[1].toFixed(0)} · RL ${wears[2].toFixed(0)} · RR ${wears[3].toFixed(0)}` +
        (maxW - minW >= 10 ? ` → most worn ${W[mostWorn]}.` : "."),
    );
  }

  // 4) Balance de freins avant/arrière (si températures significatives)
  const bt = wheels.map((x) => x.brake_temp);
  if (bt.every((x) => x > 0)) {
    const fAvg = (bt[0] + bt[1]) / 2;
    const rAvg = (bt[2] + bt[3]) / 2;
    if (Math.abs(fAvg - rAvg) >= 80)
      lines.push(
        `Brake temps: ${fAvg > rAvg ? "front" : "rear"} hotter (F ${fAvg.toFixed(0)}°C / R ${rAvg.toFixed(0)}°C).`,
      );
  }

  return lines.join("\n");
}
