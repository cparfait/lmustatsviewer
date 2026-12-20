import assert from "node:assert/strict";
import { test } from "node:test";
import { appVersionFromAgent, findInstallByToken } from "../src/ingest.js";
import { appVersions } from "../src/stats.js";
import { register, send, session, setup } from "./helpers.js";

test("versions de l'app : dernier envoi de chaque joueur, masqués exclus", async () => {
  const ctx = await setup();
  const [a, b, hidden] = [await register(ctx.app, "10.8.0.1"), await register(ctx.app, "10.8.0.2"), await register(ctx.app, "10.8.0.3")];
  await send(ctx.app, a.token, [session({ app_version: "1.0.9" })]);
  await ctx.db.query("update sessions set received_at = now() - interval '1 day'");
  await send(ctx.app, a.token, [session({ app_version: "1.2.0" })]);
  await send(ctx.app, b.token, [session({ app_version: "1.0.10" })]);
  await send(ctx.app, hidden.token, [session({ app_version: "1.0.10" })]);
  await register(ctx.app, "10.8.0.4"); // rien envoyé : pas au classement
  await ctx.db.query("update installs set hidden = true where id = $1", [hidden.install_id]);
  await ctx.db.query("update installs set last_seen_at = now() - interval '30 days' where id = $1", [b.install_id]);

  const r = await appVersions(ctx.db);
  assert.deepEqual(r.drivers.map((d) => [d.tag, d.app_version]), [[a.tag, "1.2.0"], [b.tag, "1.0.10"]]);
  assert.deepEqual(r.versions.find((v) => v.app_version === "1.2.0"), { app_version: "1.2.0", drivers: 1, active_7d: 1 });
  assert.equal(r.versions.find((v) => v.app_version === "1.0.10")?.active_7d, 0, "vu il y a 30 jours");
});

test("versions de l'app : la visite d'une app à jour l'emporte sur le dernier envoi", async () => {
  const ctx = await setup();
  const a = await register(ctx.app, "10.8.0.1");
  await send(ctx.app, a.token, [session({ app_version: "1.0.7" })]);
  assert.equal((await appVersions(ctx.db)).drivers[0].app_version, "1.0.7", "rien d'autre connu");
  await findInstallByToken(ctx.db, a.token, "LMU-Stats-Viewer/1.2.1");
  await findInstallByToken(ctx.db, a.token, "Mozilla/5.0"); // en-tête étranger : version gardée
  assert.equal((await appVersions(ctx.db)).drivers[0].app_version, "1.2.1");
  assert.equal(appVersionFromAgent("LMU-Stats-Viewer/1.2.0-beta.3"), "1.2.0-beta.3");
  assert.equal(appVersionFromAgent("LMU-Stats-Viewer/1.2 ; x"), null);
});

test("présence : POST /hello note la visite et la version de l'app", async () => {
  const ctx = await setup();
  const a = await register(ctx.app, "10.8.0.1");
  await send(ctx.app, a.token, [session({ app_version: "1.0.7" })]);
  const r = await ctx.app.request("/api/v1/hello", {
    method: "POST",
    headers: { authorization: `Bearer ${a.token}`, "user-agent": "LMU-Stats-Viewer/1.2.2" },
  });
  assert.equal(r.status, 204);
  assert.equal((await appVersions(ctx.db)).drivers[0].app_version, "1.2.2");
  assert.equal((await ctx.app.request("/api/v1/hello", { method: "POST" })).status, 401);
});
