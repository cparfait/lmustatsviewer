import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { groupZones, type BrakeFigures } from "../src/brakes.js";
import { capPerDriver, pooledLoss, versionsDesc, walkBack, type Sample } from "../src/racedata.js";
import { digest, register, send, session, setup } from "./helpers.js";

const RACE = "course=michelin%20raceway%20road%20atlanta&class=GT3";

const race = (over: Record<string, unknown> = {}) => ({
  stops: [60],
  fuel_per_lap: 0.03,
  wear_per_lap: 0.8,
  fuel_mult: 1,
  tire_mult: 1,
  green_laps: 20,
  compound: "Medium",
  ...over,
});

const samples = (version: string, values: number[], install = (i: number) => `p${i}`): Sample[] =>
  values.map((value, i) => ({ version, install: install(i), value }));

describe("données de course : règles", () => {
  test("versions triées numériquement", () => {
    assert.deepEqual(versionsDesc(["1.42", "1.50", "1.10", "1.41"]), ["1.50", "1.42", "1.41", "1.10"]);
  });

  test("remontée : fusion tant que rien ne change, arrêt à la première version qui diffère", () => {
    const s = [
      ...samples("1.50", [60, 61, 59, 60, 62]),
      ...samples("1.42", [61, 60, 60, 59, 61]),
      ...samples("1.41", [75, 76, 74, 75, 75]),
      ...samples("1.30", [60, 60, 60, 60, 60]),
    ];
    const w = walkBack(s, "1.50", 0.1);
    assert.equal(w.samples.length, 10);
    assert.equal(w.from, "1.42");
    assert.equal(w.to, "1.50");
  });

  test("remontée : trop peu de données pour comparer, on s'arrête", () => {
    const w = walkBack([...samples("1.50", [60, 61, 59]), ...samples("1.42", [60, 60, 60, 60, 60])], "1.50", 0.1);
    assert.equal(w.samples.length, 3);
    assert.equal(w.from, "1.50");
  });

  test("version la plus récente vide : rien, sauf pour la perte au stand", () => {
    const s = samples("1.42", [60, 61, 59]);
    assert.equal(walkBack(s, "1.50", 0.05).samples.length, 0);
    const w = walkBack(s, "1.50", 0.1, true);
    assert.equal(w.samples.length, 3);
    assert.equal(w.to, "1.42");
  });

  test("un joueur pèse 5 séances au plus", () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({ install: i < 8 ? "a" : "b", n: i }));
    assert.deepEqual(capPerDriver(rows).map((r) => r.n), [0, 1, 2, 3, 4, 8]);
  });

  test("perte regroupée : réparations et pause au box écartées", () => {
    assert.equal(pooledLoss([58, 62, 60, 115, 300]), 60);
    assert.equal(pooledLoss([60]), null);
  });
});

describe("données de course : réception et lecture", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  before(async () => {
    ctx = await setup();
  });
  after(async () => {
    await ctx.close();
  });

  test("3 pilotes : perte au stand, conso et usure ramenées en x1", async () => {
    const losses = [[59, 61], [60], [62, 118]];
    for (const [i, stops] of losses.entries()) {
      const inst = await register(ctx.app, `10.9.0.${i}`);
      const res = await send(ctx.app, inst.token, [
        session({ driver_name: `Coureur ${i}`, game_version: "1.5000", race: race({ stops, fuel_mult: i === 2 ? 2 : 1, fuel_per_lap: i === 2 ? 0.062 : 0.03 }) }),
      ]);
      assert.equal(res.status, 200);
      assert.equal(((await res.json()) as { accepted: number }).accepted, 1);
    }
    const r = (await (await ctx.app.request(`/api/v1/combos/race?${RACE}`)).json()) as {
      version: string;
      pit_loss: { value: number; drivers: number } | null;
      cars: { car: string; fuel_per_lap: { value: number } | null; wear: { compound: string; value: number }[] }[];
    };
    assert.equal(r.version, "1.50");
    assert.equal(r.pit_loss?.value, 60.5, "118 s (réparations) écarté");
    assert.equal(r.pit_loss?.drivers, 3);
    assert.equal(r.cars[0].car, "Lamborghini Huracan LMGT3 Evo2");
    assert.equal(r.cars[0].fuel_per_lap?.value, 0.03, "conso à x2 ramenée en x1");
    assert.equal(r.cars[0].wear[0].compound, "Medium");
  });

  test("renvoi d'une séance déjà reçue : données de course ajoutées, sans doublon", async () => {
    const inst = await register(ctx.app, "10.9.1.1");
    const s = session({ driver_name: "Renvoi" });
    await send(ctx.app, inst.token, [s]);
    const res = await send(ctx.app, inst.token, [{ ...s, race: race({ stops: [61] }) }]);
    const ack = (await res.json()) as { duplicates: number; received: string[] };
    assert.equal(ack.duplicates, 1);
    assert.deepEqual(ack.received, [s.session_key]);
    const [row] = await ctx.db.query<{ n: number }>(
      "select count(*)::int as n from race_data r join sessions s on s.id = r.session_id where s.session_key = $1",
      [s.session_key],
    );
    assert.equal(row.n, 1);
  });

  test("données de course hors bornes : séance refusée", async () => {
    const inst = await register(ctx.app, "10.9.2.1");
    const res = await send(ctx.app, inst.token, [session({ race: race({ stops: [400] }) })]);
    const ack = (await res.json()) as { rejected: { reason: string }[] };
    assert.equal(ack.rejected[0].reason, "invalid");
  });

  test("moins de 3 pilotes : aucune valeur", async () => {
    const r = (await (await ctx.app.request(`/api/v1/combos/race?course=X&class=GT3`)).json()) as { pit_loss: unknown; cars: unknown[] };
    assert.equal(r.pit_loss, null);
    assert.deepEqual(r.cars, []);
  });

  test("mesures en direct : voie, chauffe, énergie ; dernière valeur gardée, effacées avec l'installation", async () => {
    const m = (over: Record<string, unknown> = {}) => ({
      game_version: "1.5000", measured_on: "2026-09-20", track_course: "Bahrain Outer Circuit", car_class: "GT3",
      car_model: "Porsche 911 GT3 R LMGT3", lane_s: 20, warmup_s: 4, energy_per_lap: 0.05, ...over,
    });
    const post = (token: string, measures: unknown[]) => {
      const body = JSON.stringify({ measures });
      return ctx.app.request("/api/v1/measures", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "content-digest": digest(body), "x-real-ip": "10.9.5.1" },
        body,
      });
    };
    const read = async () =>
      (await (await ctx.app.request("/api/v1/combos/race?course=Bahrain%20Outer%20Circuit&class=GT3")).json()) as {
        pit_lane: { value: number; drivers: number } | null; warmup: { value: number } | null; cars: { energy_per_lap: { value: number } | null }[];
      };
    const inst = [];
    for (let i = 0; i < 3; i++) inst.push(await register(ctx.app, `10.9.4.${i}`));
    assert.deepEqual(await (await post(inst[0].token, [m({ lane_s: 25 }), m({ lane_s: 999 }), {}])).json(), { stored: 1 }, "mesure fausse ignorée, l'autre gardée");
    await post(inst[0].token, [m({ lane_s: 21, warmup_s: null })]);
    await post(inst[1].token, [m({ lane_s: 22, warmup_s: 5 })]);
    assert.equal((await read()).pit_lane, null, "2 pilotes : pas encore de valeur");
    await post(inst[2].token, [m({ lane_s: 23, warmup_s: 6, energy_per_lap: 0.052 })]);
    const r = await read();
    assert.equal(r.pit_lane?.value, 22);
    assert.equal(r.pit_lane?.drivers, 3);
    assert.equal(r.warmup?.value, 5, "chauffe du 1er pilote gardée (4) malgré l'envoi sans valeur");
    assert.equal(r.cars[0].energy_per_lap?.value, 0.05);
    assert.equal((await ctx.app.request("/api/v1/measures", { method: "POST", body: "{}" })).status, 401);
    await ctx.app.request("/api/v1/me", { method: "DELETE", headers: { authorization: `Bearer ${inst[2].token}` } });
    assert.equal((await read()).pit_lane, null, "données effacées avec l'installation");
  });

  test("zones de freinage : 3 pilotes, médiane, meilleur tour gardé, effacement", async () => {
    const lap = (lap_s: number, shift: number) => ({ lap_s, lap_m: 5400, mark: [505 + shift, 100, -200], zones: [[600 + shift, 280, 80, 720 + shift], [2000 + shift, 220, 120, 2080 + shift]] });
    const send = (token: string, brakes: unknown, extra = {}) => {
      const body = JSON.stringify({ measures: [{ game_version: "1.5000", measured_on: new Date().toISOString().slice(0, 10), track_course: "Bahrain Paddock Circuit", car_class: "GT3", car_model: "Porsche", lane_s: null, warmup_s: null, energy_per_lap: null, brakes, ...extra }] });
      return ctx.app.request("/api/v1/measures", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "content-digest": digest(body), "x-real-ip": "10.9.8.1" },
        body,
      });
    };
    const read = async (more = "") =>
      (await (await ctx.app.request(`/api/v1/combos/brakes?course=Bahrain%20Paddock%20Circuit&class=GT3${more}`)).json()) as BrakeFigures;
    const inst = [];
    for (let i = 0; i < 4; i++) inst.push(await register(ctx.app, `10.9.7.${i}`));
    assert.deepEqual(await (await send(inst[0].token, lap(120, 0))).json(), { stored: 1 });
    assert.deepEqual(await (await send(inst[0].token, { ...lap(110, 0), zones: [[700, 80, 280, 720]] })).json(), { stored: 0 }, "zone impossible refusée");
    await send(inst[0].token, lap(125, 35)); // plus lent : ignoré
    await send(inst[1].token, lap(121, 10));
    assert.deepEqual([(await read()).drivers, (await read()).zones.length], [2, 0], "2 pilotes : rien d'affiché");
    await send(inst[2].token, lap(122, 20));
    await send(inst[3].token, lap(140, 30)); // hors du rythme (107 %)
    const r = await read();
    assert.equal(r.drivers, 3);
    assert.equal(r.lap_m, 5400);
    assert.deepEqual(r.mark, [515, 100, -200]);
    assert.deepEqual(r.zones.map((z) => [z.at, z.early, z.late, z.end, z.v_in, z.v_min, z.drivers]), [[610, 605, 615, 730, 280, 80, 3], [2010, 2005, 2015, 2090, 220, 120, 3]]);
    assert.equal((await read("&car=Autre")).drivers, 0);
    assert.equal((await read("&m=5380")).drivers, 3);
    assert.equal((await read("&m=25000")).drivers, 0, "mod au même nom de tracé, autre longueur");
    await ctx.app.request("/api/v1/me", { method: "DELETE", headers: { authorization: `Bearer ${inst[2].token}` } });
    assert.equal((await read()).zones.length, 0, "données effacées avec l'installation");
  });

  test("zones de freinage : deux virages proches restent séparés malgré beaucoup de pilotes", () => {
    const laps = Array.from({ length: 60 }, (_, i) => ({
      install: String(i), lap_s: 100, lap_m: 5000,
      zones: [[1000 + (i % 31) * 2, 250, 120, 1090], [1150 + (i % 21) * 2, 180, 90, 1220]] as [number, number, number, number][],
    }));
    const z = groupZones(laps);
    assert.equal(z.length, 2, JSON.stringify(z));
    assert.ok(z[0].v_in === 250 && z[1].v_in === 180);
  });

  test("classe exigée", async () => {
    assert.equal((await ctx.app.request(`/api/v1/combos/race?course=X`)).status, 400);
  });
});
