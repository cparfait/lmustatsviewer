/** Questions non comprises (D-132) : reçues sans compte, cumulées, sans rien qui désigne un joueur. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { adminDashboard } from "../src/adminweb.js";
import { KEEP_DAYS, MAX_PER_SEND, topPhrases } from "../src/phrases.js";
import { setup } from "./helpers.js";

type App = Awaited<ReturnType<typeof setup>>["app"];
const send = (app: App, body: unknown, headers: Record<string, string> = {}) => {
  const raw = JSON.stringify(body);
  return app.request("/api/v1/phrases", {
    method: "POST",
    headers: { "content-type": "application/json", "content-digest": `sha-256=:${createHash("sha256").update(raw).digest("base64")}:`, "x-real-ip": "10.8.0.1", ...headers },
    body: raw,
  });
};
const batch = (...phrases: object[]) => ({ app_version: "1.2.1", phrases });
const p = (text: string, more: object = {}) => ({ text, lang: "fr", why: "none", n: 1, ...more });

test("phrases : cumulées par texte, visibles sur la page d'administration", async () => {
  const { app, db, close } = await setup();
  assert.equal((await send(app, batch(p("Combien on tient  encore", { n: 2 }), p("et [nom] il est où")))).status, 204);
  assert.equal((await send(app, batch(p("combien on tient encore"), p("combien on tient encore", { n: 0, topic: "fuel" })))).status, 204);
  const rows = await topPhrases(db);
  assert.deepEqual(rows.map((r) => [r.phrase, r.n, r.topic]), [["combien on tient encore", 3, ""], ["et [nom] il est où", 1, ""], ["combien on tient encore", 0, "fuel"]]);
  assert.equal((await adminDashboard(db)).phrases.length, 3);
  // Le nombre vient de l'app : plafonné par envoi, même répété.
  assert.equal((await send(app, batch(p("gonflée", { n: 999 }), p("gonflée", { n: 999 })))).status, 204);
  assert.equal((await topPhrases(db)).find((r) => r.phrase === "gonflée")?.n, MAX_PER_SEND);
  // Rien qui relie une phrase à un joueur.
  const cols = await db.query<{ c: string }>("select column_name as c from information_schema.columns where table_name = 'missed_phrases'");
  assert.deepEqual(cols.map((x) => x.c).sort(), ["app_version", "first_day", "id", "lang", "last_day", "n", "phrase", "topic", "why"]);
  await close();
});

test("phrases : contenu refusé, corps modifié, anciennes effacées, rythme limité", async () => {
  const { app, db, close } = await setup();
  const bad = [
    batch(), { app_version: "<b>", phrases: [p("les pneus")] }, { app_version: "1.2.1" }, { app_version: "1.2.1", phrases: "les pneus" },
    batch(...Array.from({ length: 51 }, (_, i) => p(`les pneus ${i}`))),
  ];
  for (const b of bad) assert.equal((await send(app, b)).status, 400, JSON.stringify(b).slice(0, 80));
  // Phrase refusée : écartée sans rien garder, et sans erreur, sinon l'app la renverrait sans fin.
  const dropped = [
    p("ecris a moi@exemple.fr"), p("va sur https://exemple.fr"), p("06 12 34 56 78"), p("a".repeat(141)), p("<a>"),
    p("les pneus", { lang: "français" }), p("les pneus", { why: "autre" }), p("les pneus", { topic: "x; drop" }), p("les pneus", { n: -1 }),
  ];
  for (const x of [...dropped.map((d) => batch(d)), batch(...dropped)]) assert.equal((await send(app, x)).status, 204, JSON.stringify(x).slice(0, 80));
  assert.equal((await send(app, batch(p("les pneus")), { "content-digest": "sha-256=:AAAA:" })).status, 400);
  assert.equal((await topPhrases(db)).length, 0);
  await db.query("insert into missed_phrases (lang, why, phrase, n, app_version, last_day) values ('fr', 'none', 'vieille', 1, '1.0.0', current_date - $1::int)", [KEEP_DAYS + 1]);
  assert.equal((await send(app, batch(p("les pneus")), { "x-real-ip": "10.8.0.2" })).status, 204);
  assert.deepEqual((await topPhrases(db)).map((r) => r.phrase), ["les pneus"]);
  // Un « < » ou une phrase refusée n'arrête plus le reste du lot (P-14).
  assert.equal((await send(app, batch(p("combien <unk> de tours"), p("06 12 34 56 78"), p("a < b > c")), { "x-real-ip": "10.8.0.4" })).status, 204);
  assert.deepEqual((await topPhrases(db)).map((r) => r.phrase).sort(), ["a b c", "combien de tours", "les pneus"]);
  let last = 0;
  for (let i = 0; i < 25; i++) last = (await send(app, batch(p("les pneus")), { "x-real-ip": "10.8.0.3" })).status;
  assert.equal(last, 429);
  await close();
});
