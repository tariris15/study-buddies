// Netlify Function: keeps the latest study numbers for the Home Screen widget.
// The app (same website) POSTs them to /api/study/<code>; the widget in the Claude app GETs them.
// Only minutes travel (today, last 7 days, by hour, total): no task names, exams or grades.
import { getStore } from "@netlify/blobs";

export const CODE = "sb-cr0frj13v8vhk9toq4h3ox";
const MAX_BYTES = 4096;
const KEY = "latest";

const num = (v, max) => (typeof v === "number" && isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null);
const list = (a, len, max) => (Array.isArray(a) && a.length === len && a.every((x) => num(x, max) !== null) ? a.map((x) => Math.round(x)) : null);

// The payload of PomoLogic.widgetPayload, checked field by field; null if anything is off.
export function clean(p) {
  if (!p || typeof p !== "object" || p.v !== 1) return null;
  if (typeof p.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.day)) return null;
  const out = {
    v: 1, day: p.day,
    at: num(p.at, 1e15), today: num(p.today, 86400), run: p.run == null ? 0 : num(p.run, 1e15),
    pomos: num(p.pomos, 10000), total: num(p.total, 1e9),
    week: list(p.week, 7, 1440), hours: list(p.hours, 24, 60)
  };
  for (const k in out) if (out[k] === null) return null;
  return out;
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" }
});

export async function handle(req, store) {
  const url = new URL(req.url);
  if (url.pathname.split("/").filter(Boolean).pop() !== CODE) return json({ error: "not found" }, 404);

  if (req.method === "GET") return json((await store.get(KEY, { type: "json" })) || { v: 1, none: true });

  if (req.method === "POST") {
    // only the app on this same website may write (a browser always sends Origin on a POST)
    const origin = req.headers.get("origin");
    if (origin && origin !== url.origin) return json({ error: "wrong origin" }, 403);
    const text = await req.text();
    if (text.length > MAX_BYTES) return json({ error: "too large" }, 413);
    let data;
    try { data = clean(JSON.parse(text)); } catch (e) { data = null; }
    if (!data) return json({ error: "bad data" }, 400);
    const old = await store.get(KEY, { type: "json" });
    if (!old || !(old.at > data.at)) await store.setJSON(KEY, data); // an older message never wins
    return json({ ok: true });
  }

  return json({ error: "method not allowed" }, 405);
}

export default async (req) => handle(req, getStore({ name: "study-widget", consistency: "strong" }));

export const config = { path: "/api/study/*" };
