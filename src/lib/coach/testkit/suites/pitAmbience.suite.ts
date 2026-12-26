/**
 * Suite « ambiance du stand » (D-113) : quels messages y ont droit, tirage des sons,
 * signal calculé (borné, sans couture, effet Doppler). Pur (`src/lib/pitAmbience.ts`).
 */

import { section, ok, eq } from "../assert";
import {
  AMBIENCE_RATE,
  PASSES,
  SCENES,
  TrackMoodTracker,
  ambienceFits,
  drawPass,
  nextScene,
  planAmbience,
  renderBed,
  renderPass,
  renderWheelGun,
} from "@/lib/pitAmbience";

/** Tirage reproductible (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

/** Énergie d'une raie (Goertzel). */
function tone(a: Float32Array, hz: number): number {
  const k = 2 * Math.cos((2 * Math.PI * hz) / AMBIENCE_RATE);
  let s1 = 0;
  let s2 = 0;
  for (const x of a) [s2, s1] = [s1, x + k * s1 - s2];
  return s1 * s1 + s2 * s2 - k * s1 * s2;
}
/** Régime entendu : raies d'allumage d'un moteur régulier, les plus fortes autour du régime réel. */
function heardRpm(a: Float32Array, rpm: number, cylinders: number): number {
  let best = 0;
  let e = -1;
  for (let k = 0.75; k <= 1.35; k += 0.005) {
    let v = 0;
    for (let m = 1; m <= 3; m++) v += Math.sqrt(tone(a, (m * cylinders * k * rpm) / 120));
    if (v > e) [best, e] = [k * rpm, v];
  }
  return best;
}

export function run(): void {
  section("Ambiance du stand : messages concernés");
  ok(ambienceFits("normal") && ambienceFits("chatty") && ambienceFits("coach"), "annonces ordinaires : oui");
  ok(!ambienceFits("critical") && !ambienceFits("spotter"), "alertes et spotter : non");
  ok(ambienceFits("critical", true), "réponse au pilote, jouée en critique : oui");
  ok(!ambienceFits("normal", false), "longue lecture hors course : non");

  section("Ambiance du stand : tirage");
  const seen = new Set<string>();
  for (let n = 0; n < 200; n++) {
    const rnd = seeded(n);
    for (const scene of SCENES.busy) {
      const plan = planAmbience(12, scene, "busy", rnd);
      ok(plan.every((e) => e.at < 12 && e.level > 0 && e.level <= 1 && e.pick >= 0 && e.pick < 1), "dans la durée, tirage borné");
      ok(planAmbience(7, scene, "busy", rnd).some((e) => e.kind === "pass"), "message de 7 s (« Tester ») : toujours une voiture");
      ok(nextScene(scene, "busy", rnd) !== scene, "jamais deux fois la même scène de suite");
      seen.add(JSON.stringify(plan));
    }
  }
  eq(seen.size, 800, "aucun fond identique sur 800 messages");
  const pack = planAmbience(6, "pack", "busy", seeded(4)).filter((e) => e.kind === "pass");
  ok(pack.length >= 2 && pack[1].at - pack[0].at < 2, "paquet : les voitures se suivent");
  ok(planAmbience(8, "garage", "busy", seeded(4)).some((e) => e.kind === "gun"), "arrêt au stand : pistolet à roues");
  const cars = new Set(Array.from({ length: 100 }, (_, i) => Math.round(drawPass(seeded(i)).rpm)));
  ok(cars.size > 80, `voitures variées (${cars.size} régimes sur 100 tirages)`);

  section("Ambiance du stand : moment de la séance");
  /** Deux trames à 1 s d'écart, `cars` voitures à `speed` m/s (hors joueur, qui roule vite). */
  const moodAt = (phase: number, cars: number, speed: number, extra: { in_pits?: boolean; paused?: boolean } = {}, nowMs = 1000) => {
    const tr = new TrackMoodTracker();
    for (const t of [0, 1])
      tr.push(
        {
          connected: true,
          paused: extra.paused,
          session: { game_phase: phase, session_time: 100 + t, track_length: 5000 },
          standings: Array.from({ length: cars + 1 }, (_, i) => ({
            id: i,
            driver: `P${i}`,
            is_player: i === 0,
            in_pits: i > 0 && !!extra.in_pits,
            lap_dist: (4980 + t * (i ? speed : 70)) % 5000,
          })),
        },
        t * 1000,
      );
    return tr.mood(nowMs);
  };
  for (const phase of [0, 1, 2, 3, 4]) eq(moodAt(phase, 20, 60), "quiet", `avant le départ (phase ${phase}) : pas de voiture`);
  eq(moodAt(5, 20, 60), "busy", "course au vert : du monde (ligne franchie comprise)");
  eq(moodAt(5, 3, 60), "few", "trois voitures : pas de paquet");
  eq(moodAt(5, 0, 0), "quiet", "seul en piste : rien");
  eq(moodAt(5, 20, 60, { in_pits: true }), "quiet", "tous au stand : rien");
  eq(moodAt(5, 20, 10), "quiet", "au vert mais au pas : rien");
  eq(moodAt(6, 20, 22), "neutral", "neutralisation : personne à pleine vitesse");
  eq(moodAt(7, 20, 60), "quiet", "séance arrêtée");
  eq(moodAt(8, 20, 60), "quiet", "séance finie");
  eq(moodAt(5, 20, 60, { paused: true }), "quiet", "jeu en pause");
  eq(moodAt(5, 20, 60, {}, 9000), "quiet", "plus de données : rien");
  eq(new TrackMoodTracker().mood(0), "quiet", "hors séance : rien");
  for (let n = 0; n < 100; n++) {
    const rnd = seeded(n);
    for (const mood of ["quiet", "neutral"] as const) {
      const plan = planAmbience(40, nextScene(null, mood, rnd), mood, rnd);
      ok(plan.every((e) => e.kind !== "pass"), `${mood} : jamais une voiture`);
      if (mood === "quiet") eq(plan.length, 0, "calme : la rumeur seule");
    }
    ok(nextScene(null, "few", rnd) !== "pack", "peu de monde : pas de paquet");
  }

  section("Ambiance du stand : signal");
  const bed = renderBed(seeded(3));
  eq(bed.length, 8 * AMBIENCE_RATE, "boucle de 8 s");
  let step = 0;
  for (let i = 1; i < bed.length; i++) step = Math.max(step, Math.abs(bed[i] - bed[i - 1]));
  ok(Math.abs(bed[0] - bed[bed.length - 1]) <= step, "boucle sans claquement");
  for (const [i, o] of PASSES.entries()) {
    const a = renderPass(o, seeded(i));
    ok(a.every(Number.isFinite) && peak(a) <= 1.0001, `passage ${i} borné`);
    ok(a[0] === 0 && Math.abs(a[a.length - 1]) < 1e-3, `passage ${i} : départ et fin à zéro`);
    const at = (t: number) => a.slice(Math.round(t * AMBIENCE_RATE), Math.round((t + 0.3) * AMBIENCE_RATE));
    ok(rms(at(2.1)) > 2 * rms(at(0.4)) && rms(at(2.1)) > 2 * rms(at(4)), `passage ${i} : approche puis s'éloigne`);
    const even = renderPass({ ...o, cylinders: o.cylinders.map(() => 1), uneven: o.uneven.map(() => 0) }, seeded(i));
    const cutAt = (t: number) => even.slice(Math.round(t * AMBIENCE_RATE), Math.round((t + 0.3) * AMBIENCE_RATE));
    const before = heardRpm(cutAt(1.4), o.rpm, o.cylinders.length);
    const after = heardRpm(cutAt(3.1), o.rpm, o.cylinders.length);
    ok(before > after * 1.2, `passage ${i} : le son descend au passage (${before} → ${after} tr/min)`);
    let low = 0;
    let high = 0;
    for (let f = 60; f < 700; f += 10) low += tone(at(2.1), f);
    for (let f = 1200; f < 4000; f += 10) high += tone(at(2.1), f);
    ok(low > 8 * high, `passage ${i} : grave avant tout, pas un sifflement de F1 (${(low / high).toFixed(1)})`);
  }
  const gun = renderWheelGun(seeded(5));
  ok(gun.every(Number.isFinite) && peak(gun) <= 1.0001, "pistolet borné");
}
