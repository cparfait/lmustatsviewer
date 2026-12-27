import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { releaseCache, type Release } from "../src/releases.js";
import { setup } from "./helpers.js";

const release = (tag: string, extra: Partial<Release> = {}): Release => ({
  tag_name: tag, name: tag, body: "notes", html_url: "https://example.test", published_at: null,
  created_at: "2026-12-19T00:00:00Z", prerelease: false, draft: false, assets: [], ...extra,
});

describe("notes de version relayées de GitHub", () => {
  test("un appel par période, même avec des demandes simultanées ; brouillons retirés", async () => {
    let calls = 0;
    let clock = 0;
    const read = releaseCache(async () => { calls++; return [release("v1"), release("v2", { draft: true })]; }, () => clock);
    const lists = await Promise.all([read(), read(), read()]);
    assert.deepEqual(lists[0]!.map((r) => r.tag_name), ["v1"]);
    await read();
    assert.equal(calls, 1);
    clock = 10 * 60_000;
    await read();
    assert.equal(calls, 2);
  });

  test("GitHub en panne : dernière liste gardée, nouvel essai après une minute", async () => {
    let down = false;
    let calls = 0;
    let clock = 0;
    const read = releaseCache(async () => { calls++; if (down) throw new Error("403"); return [release("v1")]; }, () => clock);
    await read();
    down = true;
    clock = 10 * 60_000;
    assert.equal((await read())!.length, 1);
    await read();
    assert.equal(calls, 2);
    clock += 60_000;
    await read();
    assert.equal(calls, 3);
  });

  test("route : liste réduite, 503 si rien n'est connu, ouverte aux robots", async () => {
    const extra = { ...release("v1.2.1"), author: { login: "x" } } as Release;
    const ok = await setup({ releases: async () => [extra], siteDir: "../site" });
    const res = await ok.app.request("/api/v1/releases");
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), [release("v1.2.1")]);
    assert.match(await (await ok.app.request("/robots.txt")).text(), /^Allow: \/api\/v1\/releases$/m);
    await ok.close();
    const ko = await setup({ releases: async () => { throw new Error("403"); } });
    assert.equal((await ko.app.request("/api/v1/releases")).status, 503);
    await ko.close();
  });
});
