// Study Buddies: today's study time on the Home Screen.
// The Study Buddies app (Settings > Home Screen widget) sends a few numbers to a private ntfy.sh topic;
// this widget reads the last message there. No task names travel, only minutes.
const FEED = "https://ntfy.sh/sb-cr0frj13v8vhk9toq4h3ox/json?poll=1&since=12h";
const MIN = 60000;

const P = (light, dark) => ({ light, dark });
const GROUND = P("#23413A", "#142723"), INK = "#FBF1DC", GRAY = "#FBF1DCB8", MUTED = "#FBF1DC94", LAMP = "#F0C35A";
const INK25 = { color: INK, opacity: 0.22 };

// from start.js / parts.js, as they are
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o) => Button({ action, args, hidden: o?.hidden }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o, hidden: undefined })),
    quiet: (label, action, args, o) => Button({ action, args, hidden: o?.hidden }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o, hidden: undefined })),
    round: (icon, label, action, args, o) => Button({ action, args, hidden: o?.hidden }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o, hidden: undefined })),
    tile: (name, o = {}) => Icon(name, { font: 20, color: accent, width: 36, height: 36, background: well, cornerRadius: 12, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    pair: (title, line, font = 15, o = {}) => VStack({ align: "leading", spacing: font > 13 ? 6 : 4, maxWidth: "infinity", frameAlign: "leading" }, t(title, font, "semibold", o), line ? t(line, font, "regular", { color: gray, ...o }) : null),
    chip: (value, font = 15, o = {}) => t(value, font, "bold", { color: ground, background: accent, cornerRadius: 10, height: 36, padding: { horizontal: 8 }, ...o }),
    box: (o, ...kids) => VStack({ align: "leading", spacing: 6, padding: 12, background: well, cornerRadius: 16, ...o }, kids),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const { t, second, round, root } = system({ ground: GROUND, well: "#2E5048", ink: INK, gray: GRAY, accent: LAMP, muted: MUTED });
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };

// "2h 25m", "45 min", "0 min"
const span = ms => { const m = Math.max(0, Math.floor(ms / MIN)); return m >= 60 ? Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m" : m + " min"; };
const clock = (ctx, ms) => formatOf(ctx.locale, ctx.units.hours === 12 ? { hour: "numeric", minute: "2-digit", hour12: true } : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v : d);

// Everything the pictures need, worked out for ctx.now (each timeline entry has its own).
function view(ctx) {
  const d = ctx.state.data, today = dayOf(ctx.now, ctx.timeZone);
  if (!d) return { none: true, todayMs: 0, running: false, week: Array(7).fill(0), hours: Array(24).fill(0), pomos: 0, totalMs: 0, today };
  const same = dayOf(d.day, ctx.timeZone) === today;
  const live = same && d.run ? Math.max(0, Math.min(ctx.now, d.run) - d.at) : 0;
  const todayMs = same ? num(d.today) * 1000 + live : 0;
  const shift = today - dayOf(d.day, ctx.timeZone);
  const week = Array.from({ length: 7 }, (_, i) => (i === 6 ? todayMs / MIN : num((d.week || [])[i + shift])));
  return {
    none: false, todayMs, today, week, pomos: same ? num(d.pomos) : 0,
    running: same && d.run > ctx.now && d.at <= ctx.now, run: d.run, startRef: d.at - num(d.today) * 1000,
    hours: same ? Array.from({ length: 24 }, (_, i) => num((d.hours || [])[i])) : Array(24).fill(0),
    totalMs: num(d.total) * MIN + live
  };
}

// The hero: a live clock while a timer runs, else today's total.
function hero(ctx, v, font) {
  const label = second(v.running ? "Studying now" : "Studied today", 15);
  const value = v.running
    ? Text({ date: v.startRef, style: "timer" }, { font, weight: "bold", color: INK, monospacedDigit: true, lineLimit: 1, minScale: 0.8, accentable: true, ...LEFT })
    : t(span(v.todayMs), font, "bold", { contentTransition: "numericText", minScale: 0.8, accentable: true, ...LEFT });
  return VStack({ align: "leading", spacing: 2, ...LEFT }, label, value);
}
const status = (ctx, v) => v.none ? "No data yet" : v.running ? "Until " + clock(ctx, v.run) : v.pomos === 1 ? "1 pomodoro" : v.pomos + " pomodoros";

// The week: a lamp-lit bar for each day; a day with no study is a dot on the base line.
function week(ctx, v, h, labels) {
  const max = Math.max(60, ...v.week), w = labels ? 18 : 10;
  return HStack({ spacing: 0, ...LEFT }, v.week.map((m, i) => {
    const day = v.today - 6 + i, isToday = i === 6, name = sayDay(day, "en-GB", { weekday: "long" });
    const bar = ZStack({ align: "bottom", width: w, height: h, frameAlign: "bottom" }, Capsule({ fill: m > 0 ? (isToday ? LAMP : { color: LAMP, opacity: 0.75 }) : INK25, width: w, height: Math.max(w, (m / max) * h) }));
    return [i ? Spacer({ minLength: 0 }) : null, VStack({ spacing: 4, width: labels ? 20 : w },
      bar, labels ? t(sayDay(day, "en-GB", { weekday: "narrow" }), 13, isToday ? "semibold" : "regular", { color: isToday ? INK : MUTED, label: name + ", " + span(m * MIN) }) : null)];
  }));
}

// Today hour by hour (0 to 23), each bar out of 60 minutes.
function hours(ctx, v, h) {
  const now = Number(formatOf("en-US", { timeZone: ctx.timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date(ctx.now)));
  return VStack({ spacing: 4, ...LEFT },
    HStack({ spacing: 3, align: "bottom", height: h, ...LEFT }, v.hours.map((m, i) => ZStack({ align: "bottom", maxWidth: "infinity", height: h, frameAlign: "bottom" },
      Capsule({ fill: m > 0 ? (i === now ? LAMP : { color: LAMP, opacity: 0.6 }) : INK25, height: Math.max(4, (Math.min(m, 60) / 60) * h), maxWidth: "infinity" })))),
    HStack({ spacing: 0, ...LEFT }, ["0", "6", "12", "18"].map(s => second(s, 13, { color: MUTED, ...LEFT }))));
}

const stat = (label, value) => VStack({ align: "leading", spacing: 4, maxWidth: "infinity", frameAlign: "leading" }, second(label, 13), t(value, 15, "semibold", { minScale: 0.8 }));
const stats = v => HStack({ spacing: 12, align: "top", ...LEFT },
  stat("7 days", span(v.week.reduce((a, m) => a + m, 0) * MIN)), stat("Pomodoros", String(v.pomos)), stat("All time", span(v.totalMs)));
const head = s => t(s, 17, "semibold", { ...LEFT });
const refresh = () => round("arrow-clockwise", "Refresh", "refresh", null, { frameAlign: "topTrailing" });

function render(ctx) {
  const v = view(ctx), f = ctx.family, gap = h => Spacer({ minLength: h });
  const top = (font) => HStack({ align: "top", spacing: 8 }, hero(ctx, v, font), f === "small" ? null : refresh());
  let body;
  if (f === "small") {
    body = [hero(ctx, v, 28), gap(4), second(status(ctx, v), 15, { color: v.running ? LAMP : GRAY, ...LEFT }), gap(8), week(ctx, v, 22, false)];
  } else if (f === "medium") {
    body = [HStack({ align: "top", spacing: 16, ...FULL },
      VStack({ align: "leading", spacing: 6, ...LEFT }, hero(ctx, v, 34), gap(0), second(status(ctx, v), 15, { color: v.running ? LAMP : GRAY })),
      VStack({ spacing: 4, width: 156 }, HStack({ spacing: 0 }, second("Last 7 days", 13, { color: MUTED, ...LEFT }), refresh()), gap(0), week(ctx, v, 62, true)))];
  } else if (f === "extraWide") {
    body = [HStack({ align: "top", spacing: 32, ...FULL },
      VStack({ align: "leading", spacing: 0, ...FULL }, VStack({ align: "leading", spacing: 6, ...LEFT }, hero(ctx, v, 48), second(status(ctx, v), 15, { color: v.running ? LAMP : GRAY, ...LEFT })), gap(16), stats(v)),
      VStack({ align: "leading", spacing: 0, ...FULL }, HStack({ spacing: 0 }, head("Last 7 days"), refresh()), gap(8), week(ctx, v, 96, true), gap(16), head("Today by hour"), gap(8), hours(ctx, v, 40)))];
  } else {
    const big = f === "extraLarge";
    body = [top(48), gap(6), second(status(ctx, v), 15, { color: v.running ? LAMP : GRAY, ...LEFT }), gap(16),
      head("Last 7 days"), gap(8), week(ctx, v, big ? 110 : 76, true), gap(16),
      big ? [head("Today by hour"), gap(8), hours(ctx, v, 56), gap(16)] : null, stats(v)];
  }
  return VStack({ ...root, design: "rounded", align: "leading", spacing: 0 }, body);
}

widget = {
  layout: 2,
  initialState: { data: null },
  refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(FEED);
    if (!r.ok) throw new Error("HTTP " + r.status + " for study time: " + (await r.text()).slice(0, 200));
    let best = null;
    for (const line of (await r.text()).split("\n")) {
      if (!line.trim()) continue;
      let m, d;
      try { m = JSON.parse(line); } catch (e) { continue; }
      if (!m || m.event !== "message" || typeof m.message !== "string") continue;
      try { d = JSON.parse(m.message); } catch (e) { continue; }
      if (!d || d.v !== 1 || typeof d.day !== "string" || typeof d.at !== "number") continue;
      if (!best || d.at >= best.at) best = d;
    }
    const old = ctx.state.data;
    if (best && (!old || best.at >= old.at)) {
      ctx.state.data = { day: best.day, at: best.at, today: num(best.today), run: num(best.run), pomos: num(best.pomos), total: num(best.total),
        week: (Array.isArray(best.week) ? best.week : []).slice(0, 7).map(x => num(x)), hours: (Array.isArray(best.hours) ? best.hours : []).slice(0, 24).map(x => num(x)) };
    }
  },
  // A picture when the running timer ends (the count stops there) and at the next midnights.
  timeline(ctx) {
    const d = ctx.state.data, list = midnights(ctx.now, 2);
    if (d && d.run > ctx.now) list.unshift({ at: d.run + 1000, state: {} });
    return list;
  },
  relevantNow(ctx) { const d = ctx.state.data; return !!(d && d.run > ctx.now && d.at <= ctx.now); },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
  },
  leftOut: { small: ["refresh"] },
  render,
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const v = view(ctx); return VStack({ spacing: 0 }, Icon("book-open", { font: 15, label: "Study" }), v.running ? Text({ date: v.startRef, style: "timer" }, { font: 13, weight: "semibold", lineLimit: 1, minScale: 0.6, monospacedDigit: true }) : Text(span(v.todayMs).replace(" min", "m"), { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const v = view(ctx); return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text(v.running ? "Studying now" : "Studied today", { font: 15, weight: "semibold", lineLimit: 1 }),
      v.running ? Text({ date: v.startRef, style: "timer" }, { font: 15, lineLimit: 1, monospacedDigit: true }) : Text(span(v.todayMs), { font: 15, lineLimit: 1, minScale: 0.6 }),
      Text(status(ctx, v), { font: 15, lineLimit: 1, color: "secondary" })); },
    inline: ctx => { const v = view(ctx); return v.running ? HStack(Text("Studying"), Text({ date: v.startRef, style: "timer" })) : Text("Studied " + span(v.todayMs)); },
  },
};
