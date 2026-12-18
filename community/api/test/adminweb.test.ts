import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { adminDashboard, parseAdminIds } from "../src/adminweb.js";
import type { AppOptions } from "../src/app.js";
import { STEAM_OPENID } from "../src/steam.js";
import { register, send, session, setup } from "./helpers.js";

const ADMIN = "76561190000000001";
const OTHER = "76561190000000002";
const PUBLIC = "https://lmu.test";
const siteDir = resolve(import.meta.dirname, "../../site");
const open = (o: AppOptions = {}) =>
  setup({ siteDir, publicUrl: PUBLIC, adminSteamIds: [ADMIN], steamVerify: async (p) => p["openid.sig"] === "ok", ...o });
type App = Awaited<ReturnType<typeof open>>["app"];

/** « nom=valeur » d'un cookie posé par la réponse. */
const cookie = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

async function start(app: App) {
  const res = await app.request("/api/v1/cris/login");
  assert.equal(res.status, 302);
  const url = new URL(res.headers.get("location")!);
  assert.equal(url.origin + url.pathname, STEAM_OPENID);
  return { returnTo: url.searchParams.get("openid.return_to")!, cookie: cookie(res, "__Host-lmu_cris_login"), raw: res.headers.getSetCookie()[0] };
}
/** Retour de Steam, dans le navigateur porteur de `cookie`. */
function back(app: App, returnTo: string, steamId: string, cookieHeader: string, extra: Record<string, string> = {}) {
  const u = new URL(returnTo);
  for (const [k, v] of Object.entries({
    "openid.mode": "id_res", "openid.op_endpoint": STEAM_OPENID, "openid.return_to": returnTo,
    "openid.claimed_id": `https://steamcommunity.com/openid/id/${steamId}`, "openid.sig": "ok", ...extra,
  })) u.searchParams.set(k, v);
  return app.request(u.pathname + u.search, { headers: { cookie: cookieHeader } });
}
const dashboard = (app: App, c?: string) => app.request("/api/v1/cris/dashboard", { headers: c ? { cookie: c } : {} });

test("/cris : absente sans administrateur déclaré, /admin n'existe jamais", async () => {
  const off = await open({ adminSteamIds: [] });
  for (const p of ["/cris", "/cris.html", "/api/v1/cris/login", "/api/v1/cris/dashboard"]) assert.equal((await off.app.request(p)).status, 404, p);
  const on = await open();
  const page = await on.app.request("/cris");
  assert.equal(page.status, 200);
  assert.match(page.headers.get("x-robots-tag") ?? "", /noindex/);
  for (const p of ["/admin", "/admin.html", "/api/v1/admin/dashboard"]) assert.equal((await on.app.request(p)).status, 404, p);
  assert.ok(!(await (await on.app.request("/robots.txt")).text()).includes("cris"), "adresse absente de robots.txt");
  assert.deepEqual(parseAdminIds(` ${ADMIN}, ${OTHER} ;abc,123`), [ADMIN, OTHER]);
  assert.deepEqual(parseAdminIds(undefined), []);
});

test("/cris : connexion, lecture des chiffres, déconnexion", async () => {
  const { app } = await open();
  assert.equal((await dashboard(app)).status, 401);
  assert.equal((await dashboard(app, "__Host-lmu_cris=inventé")).status, 401);
  const l = await start(app);
  assert.match(l.raw, /HttpOnly/);
  assert.match(l.raw, /Secure/);
  const res = await back(app, l.returnTo, ADMIN, l.cookie);
  assert.equal(res.headers.get("location"), "/cris");
  const set = res.headers.getSetCookie().find((c) => c.startsWith("__Host-lmu_cris="))!;
  for (const flag of [/HttpOnly/, /Secure/, /SameSite=Strict/, /Path=\//]) assert.match(set, flag);
  const c = cookie(res, "__Host-lmu_cris");
  const ok = await dashboard(app, c);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.equal(ok.headers.get("access-control-allow-origin"), null, "illisible depuis un autre site");
  assert.equal((await app.request("/api/v1/cris/logout", { method: "POST" })).status, 401);
  assert.equal((await app.request("/api/v1/cris/logout", { method: "POST", headers: { cookie: c } })).status, 204);
  assert.equal((await dashboard(app, c)).status, 401, "session fermée côté serveur");
});

test("/cris : autre compte, autre navigateur, retour rejoué ou falsifié = refusés", async () => {
  const { app } = await open();
  const refused = async (res: Response, why: string) => {
    assert.equal(res.headers.get("location"), `/cris?erreur=${why}`);
    assert.equal(cookie(res, "__Host-lmu_cris"), "");
  };
  let l = await start(app);
  await refused(await back(app, l.returnTo, OTHER, l.cookie), "compte");
  l = await start(app);
  await refused(await back(app, l.returnTo, ADMIN, ""), "expire");
  await refused(await back(app, l.returnTo, ADMIN, (await start(app)).cookie), "expire");
  await refused(await back(app, l.returnTo, ADMIN, l.cookie, { "openid.sig": "faux" }), "steam");
  await refused(await back(app, l.returnTo, ADMIN, l.cookie), "expire");
  l = await start(app);
  await refused(await back(app, l.returnTo, ADMIN, l.cookie, { "openid.return_to": "https://ailleurs.test/" }), "steam");
  // Assertion valable obtenue pour la connexion normale de l'app : pas acceptée ici.
  l = await start(app);
  await refused(await back(app, l.returnTo, ADMIN, l.cookie, { "openid.return_to": l.returnTo.replace("/cris/", "/steam/") }), "steam");
});

test("chiffres : actifs, nouveaux, versions par période, masqués exclus", async () => {
  const { app, db } = await open();
  const [a, b, hidden] = [await register(app, "10.9.0.1"), await register(app, "10.9.0.2"), await register(app, "10.9.0.3")];
  const sentAt = async (token: string, days: number, over: Parameters<typeof session>[0]) => {
    const s = session(over);
    await send(app, token, [s]);
    await db.query(`update sessions set received_at = now() - interval '${days} days', played_on = (now() - interval '${days} days')::date where session_key = $1`, [s.session_key]);
  };
  await sentAt(a.token, 40, { app_version: "1.0.9" });
  await sentAt(a.token, 0, { app_version: "1.0.10" });
  await sentAt(a.token, 0, { app_version: "1.0.10" });
  await sentAt(b.token, 10, { app_version: "1.0.9" });
  await sentAt(hidden.token, 0, { app_version: "1.0.10" });
  await db.query("update installs set hidden = true where id = $1", [hidden.install_id]);

  const d = await adminDashboard(db);
  assert.deepEqual(d.kpi, { active_7d: 1, active_7d_before: 1, active_30d: 2, active_30d_before: 1, sessions_7d: 2, sessions_7d_before: 1, sessions: 4 });
  const day = d.periods.day;
  assert.equal(day.length, 41, "du premier envoi à aujourd'hui, jours vides compris");
  assert.deepEqual([day[0].active, day[0].fresh], [1, 1]);
  assert.deepEqual([day[1].active, day[1].sessions], [0, 0]);
  const { start: _, ...today } = day[40];
  assert.deepEqual(today, { active: 1, fresh: 0, sessions: 2, versions: { "1.0.10": 1 } });
  for (const u of ["day", "week", "month", "year"] as const) {
    assert.equal(d.periods[u].reduce((n, p) => n + p.fresh, 0), 2, `${u} : chaque joueur est nouveau une seule fois`);
    assert.equal(d.periods[u].reduce((n, p) => n + p.sessions, 0), 4, u);
  }
  assert.equal(d.hours.reduce((n, h) => n + h.n, 0), 3, "un joueur compte une fois par heure");
  assert.equal(d.top.classes[0].drivers, 2);
  const row = d.players.find((p) => p.tag === a.tag)!;
  assert.deepEqual([row.app_version, row.sessions, row.sent_7d, row.sent_30d], ["1.0.10", 3, true, true]);
  assert.deepEqual([d.players.length, d.players.find((p) => p.tag === b.tag)!.sent_7d], [2, false]);

  const empty = await adminDashboard((await open()).db);
  assert.deepEqual([empty.players.length, empty.periods.week.reduce((n, p) => n + p.active, 0)], [0, 0], "base vide : pas d'erreur");
});
