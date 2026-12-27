/**
 * Audit du 2026-12-27 : versions du jeu inventées, bannissement, coupure de Postgres, cache
 * des lectures, textes et dates impossibles, nouveau repère en passant anonyme.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import net, { type AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { normalizeName, visibleText } from "../../shared/src/session.js";
import { ReadCache, bumpCacheEpoch } from "../src/cache.js";
import { pgDb, type Db } from "../src/db.js";
import { latestVersion, referenceVersion } from "../src/gameversion.js";
import { deleteInstall, registerInstall } from "../src/ingest.js";
import { sitemapXml } from "../src/seo.js";
import { steamReturnPage } from "../src/steam.js";
import { RA, populate, register, send, session, setup } from "./helpers.js";

type Ctx = Awaited<ReturnType<typeof setup>>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const get = async (ctx: Ctx, path: string): Promise<any> => (await ctx.app.request(`/api/v1/${path}`)).json();
const patchMe = async (ctx: Ctx, token: string, body: unknown) => {
  const res = await ctx.app.request("/api/v1/me", {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const race = { stops: [60], fuel_per_lap: 0.03, wear_per_lap: 1.5, fuel_mult: 1, tire_mult: 1, green_laps: 10, compound: "Medium" };

describe("version du jeu inventée ou toute neuve", () => {
  let ctx: Ctx;
  before(async () => {
    ctx = await setup();
    // 25 pilotes en 1.42 (78 à 84 s), dont 4 déjà venus en 1.40 : une vraie paire de versions.
    const installs = await populate(ctx.app, 25, 78, 0.25, { race });
    for (const [i, inst] of installs.slice(0, 4).entries())
      await send(ctx.app, inst.token, [session({ driver_name: `Pilote ${i}`, game_version: "1.4000", race }, { time: 79 + i * 0.25 })]);
  });
  after(() => ctx.close());

  test("la borne « trop rapide » tient sur une version sans pilotes, sans refuser une vraie nouvelle version", async () => {
    const forger = await register(ctx.app);
    const reason = async (game_version: string, time: number) =>
      (await (await send(ctx.app, forger.token, [session({ driver_name: "Neuf", game_version }, { time })])).json()).rejected[0]?.reason;
    assert.equal(await reason("99.9900", 40), "too_fast");
    assert.equal(await reason("1.3000", 69), "too_fast", "ancienne version peu roulée : pareil");
    assert.equal(await reason("1.4200", 75), "too_fast", "version très roulée : borne serrée inchangée");
    assert.equal(await reason("1.4300", 72), undefined, "voitures 8 % plus rapides après une mise à jour : accepté");
  });

  test("elle ne devient « la dernière » nulle part tant que 20 pilotes n'y ont pas roulé", async () => {
    const forger = await register(ctx.app);
    const sent = await (await send(ctx.app, forger.token, [session({ driver_name: "Futur", game_version: "99.9900", race }, { time: 80 })])).json();
    assert.equal(sent.accepted, 1, "temps plausible : au classement, comme avant");

    const latest = await get(ctx, `combos/detail?${RA}&version=latest`);
    assert.deepEqual([latest.version, latest.drivers], ["1.42", 25]);
    assert.equal(latest.versions[0].version, "1.42", "la première de la liste est affichée « actuelle »");
    assert.ok(latest.versions.some((v: { version: string }) => v.version === "99.99"), "elle reste choisissable");
    assert.equal((await get(ctx, `combos/leaderboard?${RA}&version=latest`)).version, "1.42");
    assert.equal((await get(ctx, `combos/position?${RA}&version=latest&time=80`)).version, "1.42");
    for (const q of ["", "?version=latest"]) assert.equal((await get(ctx, `combos${q}`)).combos[0].version, "1.42");

    const patch = await get(ctx, "patch");
    assert.deepEqual([patch.from, patch.to, patch.pairs], ["1.40", "1.42", 4]);
    const figures = await get(ctx, `combos/race?${RA}`);
    assert.equal(figures.version, "1.42");
    assert.equal(figures.cars[0].fuel_per_lap.value, 0.03, "conso toujours donnée");
  });

  test("confirmée par 20 pilotes, une vraie nouvelle version devient la dernière, même sur un combo peu roulé", async () => {
    await populate(ctx.app, 20, 78, 0.1, { game_version: "1.5000" });
    assert.equal((await get(ctx, `combos/detail?${RA}&version=latest`)).version, "1.50");
    assert.equal((await get(ctx, "patch")).to, "1.50");
    const solo = await register(ctx.app);
    await send(ctx.app, solo.token, ["1.4200", "1.5000"].map((game_version) => session({ driver_name: "Solo", car_class: "LMP3", game_version })));
    const rare = await get(ctx, `combos/detail?${RA.replace("GT3", "LMP3")}&version=latest`);
    assert.equal(rare.version, "1.50", "un seul pilote ici, mais la version est confirmée ailleurs");
  });

  test("règle de D-104", () => {
    assert.equal(referenceVersion(new Map([["1.50", 3], ["1.42", 25], ["1.40", 90]])), "1.42");
    assert.equal(referenceVersion(new Map([["1.50", 3], ["1.42", 6]])), "1.42", "aucune à 20 : la plus roulée");
    assert.equal(referenceVersion(new Map()), "");
    assert.equal(latestVersion(["99.99", "9.10", "10.02"], "10.02"), "10.02", "tri numérique");
    assert.equal(latestVersion(["99.99"], "1.42"), "99.99", "seule version du combo");
  });
});

describe("bannissement", () => {
  test("supprimer ses données puis se reconnecter ne le lève pas ; seule l'empreinte Steam reste", async () => {
    const ctx = await setup();
    const a = await registerInstall(ctx.db, "empreinte-a");
    await send(ctx.app, a.token, [session()]);
    await ctx.db.query("update installs set hidden = true where id = $1", [a.install_id]);
    assert.equal((await ctx.app.request("/api/v1/me", { method: "DELETE", headers: { authorization: `Bearer ${a.token}` } })).status, 204);
    assert.deepEqual(await ctx.db.query("select * from bans"), [{ steam_hash: "empreinte-a" }]);
    assert.equal((await ctx.db.query("select 1 from sessions")).length, 0);

    const back = await registerInstall(ctx.db, "empreinte-a");
    assert.equal((await (await send(ctx.app, back.token, [session()])).json()).accepted, 1, "rien ne le signale au client");
    assert.equal((await get(ctx, "stats")).drivers, 0);
    // Levé par l'administration : le bannissement n'est plus nulle part.
    await ctx.db.query("update installs set hidden = false where id = $1", [back.install_id]);
    await deleteInstall(ctx.db, back.install_id);
    assert.equal((await ctx.db.query("select 1 from bans")).length, 0);
    await registerInstall(ctx.db, "empreinte-a");
    assert.equal((await ctx.db.query("select 1 from installs where hidden")).length, 0);
    await ctx.close();
  });

  test("effacer une installation qui n'est pas masquée ne garde rien", async () => {
    const ctx = await setup();
    const a = await registerInstall(ctx.db, "empreinte-b");
    await deleteInstall(ctx.db, a.install_id);
    assert.equal((await ctx.db.query("select 1 from bans")).length, 0);
    await ctx.close();
  });
});

describe("coupure de Postgres", () => {
  test("pendant une transaction : erreur rendue à l'appelant, service toujours debout", async () => {
    // Faux Postgres : accepte la connexion et BEGIN, puis coupe à la première vraie requête.
    const msg = (t: string, b: Buffer) => {
      const h = Buffer.alloc(5);
      h.write(t);
      h.writeInt32BE(b.length + 4, 1);
      return Buffer.concat([h, b]);
    };
    const ready = (s: string) => msg("Z", Buffer.from(s));
    const server = net.createServer((s) => {
      let up = false;
      s.on("error", () => {});
      s.on("data", (d) => {
        if (!up) {
          up = true;
          s.write(Buffer.concat([msg("R", Buffer.alloc(4)), ready("I")]));
        } else if (d.toString("latin1").includes("BEGIN")) s.write(Buffer.concat([msg("C", Buffer.from("BEGIN\0")), ready("T")]));
        else s.destroy();
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const pool = new pg.Pool({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, user: "x", database: "x", max: 1 });
    pool.on("error", () => {});
    const uncaught: Error[] = [];
    const seen = (e: Error) => { uncaught.push(e); };
    process.on("uncaughtException", seen);
    try {
      const db = pgDb(pool);
      // Deux fois avec une seule connexion : la première, cassée, a bien été jetée.
      for (let i = 0; i < 2; i++)
        await assert.rejects(db.transaction((tx) => tx.query("insert")), /terminated|ended|reset/i);
      await new Promise((r) => setTimeout(r, 50));
      assert.deepEqual(uncaught, []);
      assert.equal(pool.totalCount, 0);
    } finally {
      process.off("uncaughtException", seen);
      await pool.end();
      server.close();
    }
  });
});

describe("lectures lourdes en mémoire", () => {
  test("relues dans la mémoire, mais effacé, anonyme ou masqué se voit aussitôt", async () => {
    const ctx = await setup({ cache: { ttlMs: 60_000, syncMs: 0 } });
    const [a, b, c] = await populate(ctx.app, 3);
    const best = async () => (await get(ctx, "combos")).combos[0].best_driver.name;
    const profile = async (tag: string) => (await ctx.app.request(`/api/v1/drivers/profile?tag=${encodeURIComponent(tag)}`)).status;
    assert.equal(await best(), "Pilote 0");
    assert.equal((await get(ctx, "stats")).drivers, 3);
    assert.equal(await profile(a.tag), 200);

    // Un nouvel envoi attend la fin des 45 s : la réponse vient bien de la mémoire.
    const d = await register(ctx.app);
    await send(ctx.app, d.token, [session({ driver_name: "Dernier" }, { time: 90 })]);
    assert.equal((await get(ctx, "stats")).drivers, 3);

    await patchMe(ctx, a.token, { anonymous: true });
    assert.equal(await best(), null);
    assert.equal(await profile(a.tag), 404);
    await ctx.app.request("/api/v1/me", { method: "DELETE", headers: { authorization: `Bearer ${a.token}` } });
    assert.equal(await best(), "Pilote 1");
    assert.equal((await get(ctx, "stats")).drivers, 3);

    // Masquage en ligne de commande (autre processus) : signalé par le compteur en base.
    await ctx.db.query("update installs set hidden = true where id = $1", [b.install_id]);
    assert.equal(await best(), "Pilote 1");
    await bumpCacheEpoch(ctx.db);
    assert.equal(await best(), "Pilote 2");
    assert.equal(await profile(c.tag), 200);
    const res = await ctx.app.request("/api/v1/combos");
    assert.equal(res.headers.get("cache-control"), "no-cache");
    assert.match(res.headers.get("content-type") ?? "", /^application\/json/);
    await ctx.close();
  });

  test("durée, taille bornée, calcul partagé, échec non gardé, vidage pendant un calcul", async () => {
    const db = { query: async () => [{ n: 0 }] } as unknown as Db;
    let t = 0;
    let calls = 0;
    const load = (v: string) => async () => { calls++; return v; };
    const cache = new ReadCache(db, { ttlMs: 100, maxEntries: 2, maxChars: 40 }, () => t);
    await Promise.all([cache.json("a", load("1")), cache.json("a", load("1"))]);
    assert.equal(calls, 1);
    t = 100;
    await cache.json("a", load("2"));
    assert.equal(calls, 2, "périmée");
    await cache.json("b", load("b"));
    await cache.json("c", load("c"));
    await cache.json("a", load("3"));
    assert.equal(calls, 5, "« a », la plus ancienne, est partie");
    await cache.json("gros", load("x".repeat(50)));
    await cache.json("gros", load("x".repeat(50)));
    assert.equal(calls, 7, "trop grosse pour être gardée");
    await assert.rejects(cache.json("ko", async () => { throw new Error("base"); }));
    assert.equal(await cache.json("ko", load("ok")), '"ok"');

    let release!: (v: string) => void;
    const slow = cache.json("lent", () => new Promise((r) => { release = r; }));
    await new Promise((r) => setTimeout(r, 5));
    cache.clear();
    release("avant effacement");
    assert.equal(await slow, '"avant effacement"');
    assert.equal(await cache.json("lent", load("après")), '"après"');
  });

  test("fiche pilote : rangs, ex-æquo et écarts du classement, circuit par circuit", async () => {
    const ctx = await setup();
    const installs = await populate(ctx.app, 4, 78, 0.5);
    await populate(ctx.app, 1, 78.5, 0, { driver_name: "Égal" });
    await send(ctx.app, installs[1].token, [
      session({ driver_name: "Pilote 1", car_class: "LMP2", car_model: "Oreca 07" }, { time: 75 }),
      session({ driver_name: "Pilote 1", car_class: "LMP3", car_model: "Ligier", wet: true }, { time: 85 }),
    ]);
    const p = await get(ctx, `drivers/profile?tag=${encodeURIComponent(installs[1].tag)}`);
    const short = p.combos.map((c: Record<string, unknown>) => [c.car_class, c.car_model, c.time, c.rank, c.drivers, c.top_pct, c.gap_best, c.version]);
    assert.deepEqual(short, [
      ["GT3", "Lamborghini Huracan LMGT3 Evo2", 78.5, 2, 5, 40, 0.5, "all"],
      ["LMP2", "Oreca 07", 75, 1, 1, 100, 0, "all"],
    ]);
    const last = await get(ctx, `drivers/profile?tag=${encodeURIComponent(installs[2].tag)}`);
    assert.equal(last.combos[0].rank, 4, "deux 2es : le suivant est 4e, comme au classement");
    await ctx.close();
  });
});

describe("textes et dates reçus", () => {
  test("caractère invisible : même nom, donc homonyme", async () => {
    const ctx = await setup();
    const [a, b] = [await register(ctx.app), await register(ctx.app)];
    await send(ctx.app, a.token, [session({ driver_name: "Cris Tof" })]);
    await send(ctx.app, b.token, [session({ driver_name: "Cris\u200b T\u0000o\u2060f" })]);
    assert.deepEqual(await ctx.db.query("select display_name, homonym from installs where id = $1", [b.install_id]), [{ display_name: "Cris Tof", homonym: true }]);
    assert.equal(normalizeName("Cris\u3164 Tof"), normalizeName("cris tof"));
    assert.equal(visibleText("José Ñandú 山本 Łukasz"), "José Ñandú 山本 Łukasz", "les vrais noms ne bougent pas");
    await ctx.close();
  });

  test("date impossible : cette session seule est rejetée ; caractère de contrôle : retiré", async () => {
    const ctx = await setup();
    const a = await register(ctx.app);
    const res = await send(ctx.app, a.token, [
      session({ played_on: "2026-02-31" }),
      session({ track: "Piste\u0001", track_course: "Piste\u0001" }),
      session({}, { compound_f: "Med\u0000ium" }),
      session({ track: "AutÃ³dromo JosÃ© Carlos Pace", track_course: "ParquÃ\u00adstico" }),
    ]);
    assert.equal(res.status, 200);
    const ack = await res.json();
    assert.equal(ack.accepted, 3);
    assert.deepEqual(ack.rejected.map((r: { index: number; reason: string }) => [r.index, r.reason]), [[0, "invalid"]]);
    const tracks = await ctx.db.query<{ track: string; c: string }>("select track, track_course as c from sessions order by id");
    assert.equal(tracks[0].track, "Piste");
    assert.deepEqual(tracks[2], { track: "Autódromo José Carlos Pace", c: "Parquístico" });
    assert.equal((await ctx.app.request("/api/v1/drivers?q=a%00b")).status, 200, "plus d'erreur 500");
    assert.equal((await ctx.app.request(`/api/v1/combos/detail?${RA}&car=%00`)).status, 400);
    await ctx.close();
  });

  test("sitemap lisible malgré un ancien nom abîmé", () => {
    const xml = sitemapXml("https://lmu.test", [{ track: "Piste\u0001 & Co", track_course: "Piste", car_class: "GT3" }] as never);
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(xml, /[\u0000-\u0008]/);
  });
});

describe("passage en anonyme avec un nouveau repère", () => {
  test("rotate_tag : repère neuf, une seule fois ; sans lui, réponse et repère inchangés (apps ≤ 1.2.1)", async () => {
    const ctx = await setup();
    const [a, b] = await populate(ctx.app, 2);
    const old = await patchMe(ctx, b.token, { anonymous: true });
    assert.equal("tag" in old.body, false);
    assert.equal((await ctx.db.query<{ tag: string }>("select tag from installs where id = $1", [b.install_id]))[0].tag, b.tag);

    const first = await patchMe(ctx, a.token, { anonymous: true, rotate_tag: true });
    assert.equal(first.status, 200);
    assert.match(String(first.body.tag), /^#[0-9a-f]{4}$/);
    assert.notEqual(first.body.tag, a.tag);
    assert.deepEqual(Object.keys(first.body).sort(), [...Object.keys(old.body), "tag"].sort());
    const lb = await get(ctx, `combos/leaderboard?${RA}&tag=${encodeURIComponent(a.tag)}`);
    assert.equal(lb.me, null, "l'ancien repère ne mène plus à lui");
    assert.equal(lb.rows[0].driver.tag, first.body.tag);

    const again = await patchMe(ctx, a.token, { anonymous: true, rotate_tag: true });
    assert.equal(again.body.tag, first.body.tag, "renvoi après une coupure : même repère");
    const visible = await patchMe(ctx, a.token, { anonymous: false, rotate_tag: true });
    assert.equal(visible.body.tag, first.body.tag, "redevenir visible ne change rien");
    await ctx.close();
  });
});

test("site : la page de retour de Steam et « Meilleurs temps » suivent le reste du site", () => {
  const site = (p: string) => readFileSync(new URL(`../../site/${p}`, import.meta.url), "utf8");
  const css = /site\.css\?v=\d+/.exec(site("index.html"))![0];
  assert.ok(steamReturnPage("ok", "register", "fr").includes(css), css);
  const families = /FAMILIES = (\[[^\]]+\])/.exec(site("assets/js/best.js"))![1];
  const styled = new Set([...site("assets/css/accueil.css").matchAll(/\.k-([a-z0-9]+)/g)].map((m) => m[1]));
  for (const k of styled) assert.ok((JSON.parse(families) as string[]).includes(k), `famille ${k} habillée mais jamais affichée`);
});
