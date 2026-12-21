// node --test relay.test.mjs — the widget service (netlify/functions/study.mjs) with a pretend store.
import test from "node:test";
import assert from "node:assert/strict";
import { handle, clean, CODE } from "./netlify/functions/study.mjs";

const SITE = "https://study.example.netlify.app";
const store = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), setJSON: async (k, v) => { m.set(k, JSON.stringify(v)); } }; };
const payload = (o = {}) => ({ v: 1, day: "2026-12-21", at: 1766300000000, today: 3600, run: 0, pomos: 2, total: 900, week: [0, 30, 0, 45, 60, 0, 60], hours: Array(24).fill(0), ...o });
const post = (body, o = {}) => new Request(SITE + "/api/study/" + (o.code || CODE), { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { origin: o.origin || SITE } });
const get = (code = CODE) => new Request(SITE + "/api/study/" + code);

test("the app sends, the widget reads the same numbers", async () => {
  const s = store();
  assert.equal((await handle(post(payload()), s)).status, 200);
  const r = await handle(get(), s);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), payload());
});

test("before the first send the widget gets an empty answer, not an error", async () => {
  const r = await handle(get(), store());
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { v: 1, none: true });
});

test("a wrong code is not found, for reading and writing", async () => {
  const s = store();
  assert.equal((await handle(get("guess"), s)).status, 404);
  assert.equal((await handle(post(payload(), { code: "guess" }), s)).status, 404);
  assert.equal(s.m.size, 0);
});

test("another website cannot write", async () => {
  const s = store();
  assert.equal((await handle(post(payload(), { origin: "https://evil.example" }), s)).status, 403);
  assert.equal(s.m.size, 0);
});

test("bad, extra or oversized data is refused", async () => {
  const s = store();
  assert.equal((await handle(post("{not json"), s)).status, 400);
  assert.equal((await handle(post(payload({ week: [1, 2] })), s)).status, 400);
  assert.equal((await handle(post(payload({ today: -5 })), s)).status, 400);
  assert.equal((await handle(post(payload({ day: "<b>" })), s)).status, 400);
  assert.equal((await handle(post("x".repeat(5000)), s)).status, 413);
  assert.equal(s.m.size, 0);
  // fields the widget does not use are dropped
  assert.equal(clean(payload({ task: "Secret task" })).task, undefined);
  // a timer with no end (paused) is sent as 0 or null
  assert.equal(clean(payload({ run: null })).run, 0);
});

test("an older message never replaces a newer one", async () => {
  const s = store();
  await handle(post(payload({ at: 2000, today: 120 })), s);
  await handle(post(payload({ at: 1000, today: 60 })), s);
  assert.equal((await (await handle(get(), s)).json()).today, 120);
});

test("other methods are refused", async () => {
  assert.equal((await handle(new Request(SITE + "/api/study/" + CODE, { method: "DELETE" }), store())).status, 405);
});
