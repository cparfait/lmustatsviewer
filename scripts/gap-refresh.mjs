// Mesure : combien de temps les écarts du jeu (`time_behind_next`, `time_behind_leader`)
// restent-ils figés entre deux mises à jour ? Lit une séance enregistrée par le banc de
// rejeu (Config › Maintenance, JSON Lines à 2 Hz) et sort, par écart, la durée des
// paliers (valeur inchangée, voiture en piste, hors stands, sous vert).
// Usage : node scripts/gap-refresh.mjs <seance.jsonl>
// Sert à décider s'il faut un écart calculé par repères de distance (voir le rapport
// du 2026-12-13) : utile si les paliers dépassent ~2 s.

import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Usage : node scripts/gap-refresh.mjs <seance.jsonl>");
  process.exit(2);
}

const frames = readFileSync(file, "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((x) => x && x.d && Array.isArray(x.d.standings));

const FIELDS = ["time_behind_next", "time_behind_leader"];
const holds = Object.fromEntries(FIELDS.map((f) => [f, []]));
const open = new Map(); // `${car}|${field}` → { v, t0 }

for (const { t, d } of frames) {
  const green = (d.session?.game_phase ?? 5) === 5;
  for (const s of d.standings) {
    const car = s.id ?? s.driver;
    for (const f of FIELDS) {
      const k = `${car}|${f}`;
      const v = s[f];
      const live = green && !s.in_pits && s.position > 1 && v > 0;
      const cur = open.get(k);
      if (!live) {
        open.delete(k);
        continue;
      }
      if (!cur) open.set(k, { v, t0: t });
      else if (v !== cur.v) {
        holds[f].push((t - cur.t0) / 1000);
        open.set(k, { v, t0: t });
      }
    }
  }
}

const q = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : NaN);
console.log(`${frames.length} trames, ${((frames.at(-1)?.t ?? 0) - (frames[0]?.t ?? 0)) / 1000} s`);
for (const f of FIELDS) {
  const a = holds[f].sort((x, y) => x - y);
  const over2 = a.filter((x) => x > 2).length;
  console.log(
    `${f} : ${a.length} paliers · médiane ${q(a, 0.5).toFixed(1)} s · p90 ${q(a, 0.9).toFixed(1)} s · max ${(a.at(-1) ?? NaN).toFixed(1)} s · > 2 s : ${a.length ? Math.round((100 * over2) / a.length) : 0} %`,
  );
}
