/*
 * logic.js — pure Pomodoro logic (no DOM).
 * Works in the browser (window.PomoLogic) and in Node (require('./logic.js')).
 * Every function that depends on time takes `now` (ms since epoch) as a parameter.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.PomoLogic = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MINUTE = 60000;
  var HOUR = 60 * MINUTE;
  var MIN_ROUND_MS = 10000;   // "Stop round" under 10 s does not count
  var BREAK_MINUTES = 5;
  var PRESETS = [15, 30, 45, 60];
  var CHARACTERS = ['chipmunk', 'trex', 'both'];
  var DEFAULT_INTERVALS = [1, 3, 6, 9];   // spaced repetition: days after studying
  var MAX_INTERVALS = 8;

  /* ---------------- state ---------------- */

  function createState() {
    return {
      version: 1,
      seq: 0,
      tasks: [],
      selectedId: null,
      sessions: [],
      timer: null,
      prompt: null,
      settings: { sound: true, character: 'both' },
      plan: { entries: [], intervals: DEFAULT_INTERVALS.slice(), exams: [] }
    };
  }

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
  }

  function normalize(raw) {
    var s = createState();
    if (!raw || typeof raw !== 'object') return s;
    s.seq = num(raw.seq, 0);
    if (Array.isArray(raw.tasks)) {
      s.tasks = raw.tasks.filter(function (t) {
        return t && typeof t.id === 'string';
      }).map(function (t) {
        return {
          id: t.id,
          title: String(t.title == null ? 'Untitled' : t.title),
          createdAt: num(t.createdAt, 0),
          done: !!t.done,
          doneAt: t.doneAt == null ? null : num(t.doneAt, null),
          totalMs: Math.max(0, num(t.totalMs, 0)),
          pomodoros: Math.max(0, Math.floor(num(t.pomodoros, 0))),
          deleted: !!t.deleted
        };
      });
    }
    if (Array.isArray(raw.sessions)) {
      s.sessions = raw.sessions.filter(function (x) {
        return x && typeof x.taskId === 'string' && num(x.ms, 0) > 0 && isFinite(Number(x.start));
      }).map(function (x) {
        return { id: String(x.id || ''), taskId: x.taskId, start: Number(x.start), end: num(x.end, Number(x.start) + Number(x.ms)), ms: Number(x.ms) };
      });
    }
    s.selectedId = typeof raw.selectedId === 'string' ? raw.selectedId : null;
    var t = raw.timer;
    if (t && typeof t === 'object' && (t.mode === 'study' || t.mode === 'break') &&
        isFinite(Number(t.startedAt)) && num(t.durationMs, 0) > 0) {
      s.timer = {
        mode: t.mode,
        taskId: typeof t.taskId === 'string' ? t.taskId : null,
        startedAt: Number(t.startedAt),
        durationMs: Number(t.durationMs),
        pausedAt: t.pausedAt == null ? null : num(t.pausedAt, null),
        pausedMs: Math.max(0, num(t.pausedMs, 0)),
        round: Math.max(1, Math.floor(num(t.round, 1)))
      };
    }
    if (raw.prompt && typeof raw.prompt.taskId === 'string') {
      s.prompt = { taskId: raw.prompt.taskId, round: Math.max(1, num(raw.prompt.round, 1)), at: num(raw.prompt.at, 0) };
    }
    if (raw.plan && typeof raw.plan === 'object') {
      if (Array.isArray(raw.plan.entries)) {
        s.plan.entries = raw.plan.entries.filter(function (e) {
          return e && typeof e.id === 'string' && isDateKey(e.date) && typeof e.topic === 'string' && e.topic.trim();
        }).map(function (e) {
          return {
            id: e.id, date: e.date, topic: e.topic, createdAt: num(e.createdAt, 0),
            reviewed: Array.isArray(e.reviewed) ? e.reviewed.map(Number).filter(function (n) { return n >= 1 && n <= 365; }) : [],
            deleted: !!e.deleted
          };
        });
      }
      if (Array.isArray(raw.plan.exams)) {
        s.plan.exams = raw.plan.exams.filter(function (x) {
          return x && typeof x.id === 'string' && isDateKey(x.date) && typeof x.name === 'string' && x.name.trim();
        }).map(function (x) {
          return { id: x.id, name: x.name, date: x.date, createdAt: num(x.createdAt, 0), deleted: !!x.deleted };
        });
      }
      var iv = sanitizeIntervals(raw.plan.intervals);
      if (iv.length) s.plan.intervals = iv;
    }
    if (raw.settings && typeof raw.settings === 'object') {
      if (typeof raw.settings.sound === 'boolean') s.settings.sound = raw.settings.sound;
      if (CHARACTERS.indexOf(raw.settings.character) >= 0) s.settings.character = raw.settings.character;
    }
    return s;
  }

  function parse(json) {
    if (json == null || json === '') return createState();
    try { return normalize(JSON.parse(json)); } catch (e) { return createState(); }
  }

  function serialize(s) { return JSON.stringify(s); }

  function newId(s, prefix) {
    s.seq = (s.seq || 0) + 1;
    return prefix + s.seq.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ---------------- tasks ---------------- */

  function findTask(s, id) {
    for (var i = 0; i < s.tasks.length; i++) if (s.tasks[i].id === id) return s.tasks[i];
    return null;
  }

  function isOpen(t) { return !!t && !t.done && !t.deleted; }

  function openTasks(s) { return s.tasks.filter(isOpen); }

  function doneToday(s, now) {
    var key = dayKey(now);
    return s.tasks.filter(function (t) {
      return t.done && !t.deleted && t.doneAt != null && dayKey(t.doneAt) === key;
    });
  }

  function cleanTitle(title) {
    return String(title == null ? '' : title).replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  function nextOpenTaskId(s, fromId) {
    var idx = -1;
    for (var i = 0; i < s.tasks.length; i++) if (s.tasks[i].id === fromId) idx = i;
    for (var j = idx + 1; j < s.tasks.length; j++) if (isOpen(s.tasks[j]) && s.tasks[j].id !== fromId) return s.tasks[j].id;
    for (var k = 0; k < s.tasks.length; k++) if (isOpen(s.tasks[k]) && s.tasks[k].id !== fromId) return s.tasks[k].id;
    return null;
  }

  function ensureSelection(s) {
    if (!isOpen(findTask(s, s.selectedId))) {
      var open = openTasks(s);
      s.selectedId = open.length ? open[0].id : null;
    }
  }

  function addTask(s, title, now) {
    title = cleanTitle(title);
    if (!title) return null;
    var t = { id: newId(s, 't'), title: title, createdAt: now, done: false, doneAt: null, totalMs: 0, pomodoros: 0, deleted: false };
    s.tasks.push(t);
    if (!isOpen(findTask(s, s.selectedId))) s.selectedId = t.id;
    return t;
  }

  function renameTask(s, id, title) {
    var t = findTask(s, id);
    title = cleanTitle(title);
    if (!t || !title) return false;
    t.title = title;
    return true;
  }

  function isStudying(s) { return !!(s.timer && s.timer.mode === 'study'); }

  function isActiveTask(s, id) { return !!(s.timer && s.timer.taskId === id); }

  function canSelect(s, id) {
    if (!isOpen(findTask(s, id))) return false;
    if (isStudying(s) && s.timer.taskId !== id) return false;
    return true;
  }

  function selectTask(s, id) {
    if (!canSelect(s, id)) return false;
    s.selectedId = id;
    return true;
  }

  function completeTask(s, id, now) {
    var t = findTask(s, id);
    if (!t || t.deleted || t.done) return false;
    if (isStudying(s) && s.timer.taskId === id) return !!finishEarly(s, now);
    t.done = true;
    t.doneAt = now;
    if (s.prompt && s.prompt.taskId === id) s.prompt = null;
    if (s.selectedId === id) s.selectedId = nextOpenTaskId(s, id);
    return true;
  }

  function reopenTask(s, id) {
    var t = findTask(s, id);
    if (!t || t.deleted || !t.done) return false;
    t.done = false;
    t.doneAt = null;
    if (!isOpen(findTask(s, s.selectedId))) s.selectedId = id;
    return true;
  }

  function deleteTask(s, id, now) {
    var t = findTask(s, id);
    if (!t || t.deleted) return false;
    if (isActiveTask(s, id)) return false;     // the task in progress can't be deleted
    t.deleted = true;
    t.deletedAt = now;
    if (s.prompt && s.prompt.taskId === id) s.prompt = null;
    if (s.selectedId === id) s.selectedId = nextOpenTaskId(s, id);
    return true;
  }

  function undoDelete(s, id) {
    var t = findTask(s, id);
    if (!t || !t.deleted) return false;
    t.deleted = false;
    delete t.deletedAt;
    if (!isOpen(findTask(s, s.selectedId)) && isOpen(t)) s.selectedId = id;
    return true;
  }

  /* ---------------- timer ---------------- */

  function defaultMinutes(s, taskId) {
    var t = findTask(s, taskId);
    return t && t.pomodoros > 0 ? 30 : 60;
  }

  function clampMinutes(m) {
    m = Math.round(Number(m));
    if (!isFinite(m) || m < 1 || m > 240) return null;
    return m;
  }

  function elapsedMs(timer, now) {
    if (!timer) return 0;
    var end = timer.pausedAt != null ? timer.pausedAt : now;
    var e = end - timer.startedAt - timer.pausedMs;
    return Math.max(0, Math.min(timer.durationMs, e));
  }

  function remainingMs(timer, now) {
    return timer ? timer.durationMs - elapsedMs(timer, now) : 0;
  }

  function startTimer(s, taskId, minutes, now) {
    if (isStudying(s)) return false;
    var t = findTask(s, taskId);
    var m = clampMinutes(minutes == null ? defaultMinutes(s, taskId) : minutes);
    if (!isOpen(t) || !m) return false;
    s.timer = { mode: 'study', taskId: taskId, startedAt: now, durationMs: m * MINUTE, pausedAt: null, pausedMs: 0, round: t.pomodoros + 1 };
    s.selectedId = taskId;
    s.prompt = null;
    return true;
  }

  function startBreak(s, now) {
    if (isStudying(s)) return false;
    var taskId = s.prompt ? s.prompt.taskId : s.selectedId;
    s.timer = { mode: 'break', taskId: taskId, startedAt: now, durationMs: BREAK_MINUTES * MINUTE, pausedAt: null, pausedMs: 0, round: 1 };
    s.prompt = null;
    return true;
  }

  function endBreak(s) {
    if (!s.timer || s.timer.mode !== 'break') return false;
    s.timer = null;
    return true;
  }

  function pauseTimer(s, now) {
    if (!s.timer || s.timer.pausedAt != null) return false;
    if (remainingMs(s.timer, now) <= 0) return false;
    s.timer.pausedAt = now;
    return true;
  }

  function resumeTimer(s, now) {
    if (!s.timer || s.timer.pausedAt == null) return false;
    s.timer.pausedMs += Math.max(0, now - s.timer.pausedAt);
    s.timer.pausedAt = null;
    return true;
  }

  function recordStudy(s, taskId, start, ms) {
    if (!(ms > 0)) return null;
    var session = { id: newId(s, 's'), taskId: taskId, start: start, end: start + ms, ms: ms };
    s.sessions.push(session);
    var t = findTask(s, taskId);
    if (t) { t.totalMs += ms; t.pomodoros += 1; }
    return session;
  }

  // "Stop round": records the real time, unless it is under 10 s.
  function stopRound(s, now) {
    var tm = s.timer;
    if (!tm) return null;
    var res = { type: 'stopped', recorded: false, ms: 0 };
    if (tm.mode === 'study') {
      var e = elapsedMs(tm, now);
      if (e >= MIN_ROUND_MS) {
        recordStudy(s, tm.taskId, tm.startedAt, e);
        res.recorded = true;
        res.ms = e;
      }
    }
    s.timer = null;
    return res;
  }

  // "Task done" while the timer runs: record only the real time, tick the task,
  // select the next one, but don't start the timer.
  function finishEarly(s, now) {
    var tm = s.timer;
    if (!tm || tm.mode !== 'study') return null;
    var e = elapsedMs(tm, now);
    if (e >= 1000) recordStudy(s, tm.taskId, tm.startedAt, e);
    var t = findTask(s, tm.taskId);
    s.timer = null;
    s.prompt = null;
    if (t && !t.done) { t.done = true; t.doneAt = now; }
    s.selectedId = nextOpenTaskId(s, tm.taskId);
    return { type: 'done', taskId: tm.taskId, ms: e };
  }

  // Called often. When the time is up it records exactly the planned duration
  // (even if the app was closed for hours) and raises the "Time's up" prompt.
  function tick(s, now) {
    var tm = s.timer;
    if (!tm || tm.pausedAt != null) return null;
    if (remainingMs(tm, now) > 0) return null;
    var endAt = tm.startedAt + tm.pausedMs + tm.durationMs;
    s.timer = null;
    if (tm.mode === 'study') {
      recordStudy(s, tm.taskId, tm.startedAt, tm.durationMs);
      var t = findTask(s, tm.taskId);
      if (t && isOpen(t)) {
        s.prompt = { taskId: tm.taskId, round: t.pomodoros + 1, at: endAt };
      }
      return { type: 'study-end', taskId: tm.taskId, at: endAt };
    }
    return { type: 'break-end', at: endAt };
  }

  function answerDone(s, now) {
    if (!s.prompt) return false;
    var id = s.prompt.taskId;
    s.prompt = null;
    return completeTask(s, id, now);
  }

  function answerAgain(s, minutes, now) {
    if (!s.prompt) return false;
    return startTimer(s, s.prompt.taskId, minutes, now);
  }

  function answerBreak(s, now) {
    if (!s.prompt) return false;
    return startBreak(s, now);
  }

  /* ---------------- dates ---------------- */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function dayStart(ts) {
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function addDays(ts, n) {
    var d = new Date(dayStart(ts));
    d.setDate(d.getDate() + n);
    return d.getTime();
  }

  function weekStart(ts) {
    var d = new Date(dayStart(ts));
    var dow = (d.getDay() + 6) % 7; // Monday = 0
    d.setDate(d.getDate() - dow);
    return d.getTime();
  }

  /* ---------------- stats ---------------- */

  // Recorded sessions plus the round in progress (marked live), so totals update live.
  function liveSessions(s, now) {
    var list = s.sessions.slice();
    var tm = s.timer;
    if (tm && tm.mode === 'study') {
      var e = elapsedMs(tm, now);
      if (e > 0) list.push({ id: 'live', taskId: tm.taskId, start: tm.startedAt, end: now, ms: e, live: true });
    }
    return list;
  }

  function taskTitle(s, id) {
    var t = findTask(s, id);
    return t ? t.title : 'Untitled';
  }

  function dayBreakdown(s, dayTs, now) {
    var key = dayKey(dayTs);
    var groups = [];
    var byId = {};
    var total = 0;
    var count = 0;
    liveSessions(s, now).slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (x) {
      if (dayKey(x.start) !== key) return;
      var g = byId[x.taskId];
      if (!g) {
        var t = findTask(s, x.taskId);
        g = byId[x.taskId] = { taskId: x.taskId, title: taskTitle(s, x.taskId), done: !!(t && t.done), deleted: !!(t && t.deleted), totalMs: 0, pomodoros: 0, segments: [] };
        groups.push(g);
      }
      g.totalMs += x.ms;
      g.segments.push({ ms: x.ms, live: !!x.live });
      if (!x.live) { g.pomodoros += 1; count += 1; }
      total += x.ms;
    });
    return { key: key, tasks: groups, totalMs: total, pomodoros: count };
  }

  function todayPomodoros(s, now) {
    var key = dayKey(now);
    return s.sessions.filter(function (x) { return dayKey(x.start) === key; }).length;
  }

  function totals(s, now) {
    var today = dayStart(now);
    var week = weekStart(now);
    var res = { totalMs: 0, todayMs: 0, weekMs: 0, pomodoros: s.sessions.length, completedTasks: 0 };
    liveSessions(s, now).forEach(function (x) {
      res.totalMs += x.ms;
      var d = dayStart(x.start);
      if (d === today) res.todayMs += x.ms;
      if (d >= week) res.weekMs += x.ms;
    });
    res.completedTasks = s.tasks.filter(function (t) { return t.done; }).length;
    return res;
  }

  function dailySeries(s, days, now) {
    var first = addDays(now, -(days - 1));
    var out = [];
    var index = {};
    for (var i = 0; i < days; i++) {
      var ts = addDays(first, i);
      var item = { ts: ts, key: dayKey(ts), ms: 0, pomodoros: 0 };
      index[item.key] = item;
      out.push(item);
    }
    liveSessions(s, now).forEach(function (x) {
      var it = index[dayKey(x.start)];
      if (!it) return;
      it.ms += x.ms;
      if (!x.live) it.pomodoros += 1;
    });
    return out;
  }

  function perTask(s, now) {
    var map = {};
    var list = [];
    liveSessions(s, now).forEach(function (x) {
      var r = map[x.taskId];
      if (!r) {
        var t = findTask(s, x.taskId);
        r = map[x.taskId] = { taskId: x.taskId, title: taskTitle(s, x.taskId), done: !!(t && t.done), deleted: !!(t && t.deleted), ms: 0, pomodoros: 0 };
        list.push(r);
      }
      r.ms += x.ms;
      if (!x.live) r.pomodoros += 1;
    });
    return list.sort(function (a, b) { return b.ms - a.ms; });
  }

  function perDay(s, now) {
    var map = {};
    var list = [];
    liveSessions(s, now).forEach(function (x) {
      var k = dayKey(x.start);
      var r = map[k];
      if (!r) { r = map[k] = { key: k, ts: dayStart(x.start), ms: 0, pomodoros: 0 }; list.push(r); }
      r.ms += x.ms;
      if (!x.live) r.pomodoros += 1;
    });
    return list.sort(function (a, b) { return b.ts - a.ts; });
  }

  /* ---------------- study plan + spaced repetition ---------------- */

  function keyToTs(key) {
    var p = String(key).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getTime();
  }

  // Any real calendar day from 1970 to 9999: no upper limit like "only until 2030".
  var MIN_YEAR = 1970, MAX_YEAR = 9999;
  function isDateKey(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    var y = Number(key.slice(0, 4));
    return y >= MIN_YEAR && y <= MAX_YEAR && dayKey(keyToTs(key)) === key;
  }

  // Whole calendar days from a to b (DST-safe).
  function daysBetween(aKey, bKey) {
    return Math.round((keyToTs(bKey) - keyToTs(aKey)) / 86400000);
  }

  function addDaysKey(key, n) { return dayKey(addDays(keyToTs(key), n)); }

  function sanitizeIntervals(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (v) {
      var n = Math.round(Number(v));
      if (isFinite(n) && n >= 1 && n <= 365 && out.indexOf(n) < 0) out.push(n);
    });
    out.sort(function (a, b) { return a - b; });
    return out.slice(0, MAX_INTERVALS);
  }

  function findEntry(s, id) {
    for (var i = 0; i < s.plan.entries.length; i++) if (s.plan.entries[i].id === id) return s.plan.entries[i];
    return null;
  }

  // Newest first.
  function planEntries(s) {
    return s.plan.entries.filter(function (e) { return !e.deleted; }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return b.createdAt - a.createdAt;
    });
  }

  function planAdd(s, date, topic, now) {
    topic = cleanTitle(topic);
    if (!topic || !isDateKey(date)) return null;
    var e = { id: newId(s, 'p'), date: date, topic: topic, createdAt: now, reviewed: [], deleted: false };
    s.plan.entries.push(e);
    return e;
  }

  // Changing the date moves the reviews with it; ticks stay on the same interval.
  function planUpdate(s, id, date, topic) {
    var e = findEntry(s, id);
    topic = cleanTitle(topic);
    if (!e || e.deleted || !topic || !isDateKey(date)) return false;
    e.date = date;
    e.topic = topic;
    return true;
  }

  function planDelete(s, id) {
    var e = findEntry(s, id);
    if (!e || e.deleted) return false;
    // forget entries deleted earlier, keep only the one that can still be undone
    s.plan.entries = s.plan.entries.filter(function (x) { return !x.deleted; });
    e.deleted = true;
    return true;
  }

  function planRestore(s, id) {
    var e = findEntry(s, id);
    if (!e || !e.deleted) return false;
    e.deleted = false;
    return true;
  }

  function setIntervals(s, list) {
    var clean = sanitizeIntervals(list);
    if (!clean.length) return false;
    s.plan.intervals = clean;
    return true;
  }

  function toggleReview(s, id, offset, done) {
    var e = findEntry(s, id);
    offset = Number(offset);
    if (!e || e.deleted || s.plan.intervals.indexOf(offset) < 0) return false;
    var i = e.reviewed.indexOf(offset);
    if (done && i < 0) e.reviewed.push(offset);
    if (!done && i >= 0) e.reviewed.splice(i, 1);
    return true;
  }

  function reviewStatus(date, done, todayKey) {
    if (done) return 'done';
    if (date < todayKey) return 'overdue';
    if (date === todayKey) return 'today';
    return 'upcoming';
  }

  function reviewsForEntry(s, e, todayKey) {
    return s.plan.intervals.map(function (off, i) {
      var date = addDaysKey(e.date, off);
      var done = e.reviewed.indexOf(off) >= 0;
      return { entryId: e.id, topic: e.topic, studied: e.date, n: i + 1, offset: off, date: date, done: done, status: reviewStatus(date, done, todayKey) };
    });
  }

  // One row per logged topic: open ones first, ordered by their next review.
  function reviewSchedule(s, now) {
    var todayKey = dayKey(now);
    var rows = planEntries(s).map(function (e) {
      var reviews = reviewsForEntry(s, e, todayKey);
      var pending = reviews.filter(function (r) { return !r.done; });
      return {
        entry: e, reviews: reviews, next: pending[0] || null, complete: pending.length === 0,
        doneCount: reviews.length - pending.length,
        dueCount: pending.filter(function (r) { return r.status !== 'upcoming'; }).length
      };
    });
    return rows.sort(function (a, b) {
      if (a.complete !== b.complete) return a.complete ? 1 : -1;
      if (!a.complete && a.next.date !== b.next.date) return a.next.date < b.next.date ? -1 : 1;
      return a.entry.date < b.entry.date ? 1 : a.entry.date > b.entry.date ? -1 : 0;
    });
  }

  function reviewSummary(s, now) {
    var todayKey = dayKey(now);
    var res = { today: 0, overdue: 0, upcoming: 0 };
    planEntries(s).forEach(function (e) {
      reviewsForEntry(s, e, todayKey).forEach(function (r) { if (!r.done) res[r.status] += 1; });
    });
    return res;
  }

  /* exams */

  function findExam(s, id) {
    for (var i = 0; i < s.plan.exams.length; i++) if (s.plan.exams[i].id === id) return s.plan.exams[i];
    return null;
  }

  function examAdd(s, name, date, now) {
    name = cleanTitle(name).slice(0, 80);
    if (!name || !isDateKey(date)) return null;
    var x = { id: newId(s, 'e'), name: name, date: date, createdAt: now, deleted: false };
    s.plan.exams.push(x);
    return x;
  }

  function examUpdate(s, id, name, date) {
    var x = findExam(s, id);
    name = cleanTitle(name).slice(0, 80);
    if (!x || x.deleted || !name || !isDateKey(date)) return false;
    x.name = name;
    x.date = date;
    return true;
  }

  function examDelete(s, id) {
    var x = findExam(s, id);
    if (!x || x.deleted) return false;
    s.plan.exams = s.plan.exams.filter(function (e) { return !e.deleted; });
    x.deleted = true;
    return true;
  }

  function examRestore(s, id) {
    var x = findExam(s, id);
    if (!x || !x.deleted) return false;
    x.deleted = false;
    return true;
  }

  // Upcoming exams first (soonest first), then past ones (most recent first).
  function examCountdowns(s, now) {
    var todayKey = dayKey(now);
    return s.plan.exams.filter(function (x) { return !x.deleted; }).map(function (x) {
      var days = daysBetween(todayKey, x.date);
      return { exam: x, daysLeft: days, status: days > 0 ? 'upcoming' : days === 0 ? 'today' : 'past' };
    }).sort(function (a, b) {
      var pa = a.daysLeft < 0, pb = b.daysLeft < 0;
      if (pa !== pb) return pa ? 1 : -1;
      if (a.exam.date !== b.exam.date) return pa ? (a.exam.date < b.exam.date ? 1 : -1) : (a.exam.date < b.exam.date ? -1 : 1);
      return a.exam.createdAt - b.exam.createdAt;
    });
  }

  function countdownText(days) {
    if (days === 0) return 'Exam today';
    if (days === 1) return '1 day left';
    if (days > 1) return days + ' days left';
    if (days === -1) return 'Yesterday';
    return -days + ' days ago';
  }

  function planItemsByDay(s, now) {
    var todayKey = dayKey(now);
    var map = {};
    function slot(k) { return map[k] || (map[k] = { studied: [], reviews: [], exams: [] }); }
    examCountdowns(s, now).forEach(function (c) { slot(c.exam.date).exams.push(c); });
    planEntries(s).slice().reverse().forEach(function (e) {
      slot(e.date).studied.push(e);
      reviewsForEntry(s, e, todayKey).forEach(function (r) { slot(r.date).reviews.push(r); });
    });
    return map;
  }

  // Month grid, weeks start on Monday. month is 0-11.
  function calendarMonth(s, year, month, now) {
    var todayKey = dayKey(now);
    var items = planItemsByDay(s, now);
    var first = new Date(year, month, 1).getTime();
    var last = new Date(year, month + 1, 0).getTime();
    var cursor = weekStart(first);
    var weeks = [];
    while (cursor <= last) {
      var week = [];
      for (var i = 0; i < 7; i++) {
        var key = dayKey(cursor);
        var d = new Date(cursor);
        var it = items[key] || { studied: [], reviews: [], exams: [] };
        week.push({ key: key, ts: cursor, day: d.getDate(), inMonth: d.getMonth() === month, isToday: key === todayKey, studied: it.studied, reviews: it.reviews, exams: it.exams });
        cursor = addDays(cursor, 1);
      }
      weeks.push(week);
    }
    return { year: year, month: month, title: formatMonth(first), weeks: weeks };
  }

  function dayItems(s, key, now) {
    return planItemsByDay(s, now)[key] || { studied: [], reviews: [], exams: [] };
  }

  function ordinal(n) {
    var v = n % 100;
    if (v >= 11 && v <= 13) return n + 'th';
    return n + (['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  }

  /* ---------------- formatting ---------------- */

  function formatDuration(ms) {
    if (!(ms > 0)) return '0 min';
    if (ms < MINUTE) return '< 1 min';
    var totalMin = Math.floor(ms / MINUTE);
    var h = Math.floor(totalMin / 60);
    var m = totalMin % 60;
    if (h && m) return h + ' h ' + m + ' min';
    if (h) return h + ' h';
    return m + ' min';
  }

  function formatClock(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    // 60:00 reads better than 1:00:00 for the most common length
    var h = sec > 3600 ? Math.floor(sec / 3600) : 0;
    var m = Math.floor((sec - h * 3600) / 60);
    var ss = sec % 60;
    return (h ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(ss);
  }

  // Built from parts so every engine gives the same en-GB text ("Saturday 19 December 2026").
  function fmt(ts, opts) {
    var d = new Date(ts);
    try {
      var parts = new Intl.DateTimeFormat('en-GB', opts).formatToParts(d);
      var get = function (type) {
        for (var i = 0; i < parts.length; i++) if (parts[i].type === type) return parts[i].value;
        return null;
      };
      return ['weekday', 'day', 'month', 'year'].map(get).filter(Boolean).join(' ');
    } catch (e) {
      return d.toLocaleDateString('en-GB', opts).replace(',', '');
    }
  }
  function formatDayLong(ts) { return fmt(ts, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  function formatDayMedium(ts) { return fmt(ts, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }
  function formatDayShort(ts) { return fmt(ts, { weekday: 'short', day: 'numeric', month: 'short' }); }
  function formatWeekday(ts) { return fmt(ts, { weekday: 'short' }); }
  function formatMonth(ts) { return fmt(ts, { month: 'long', year: 'numeric' }); }
  function formatKeyShort(key) { return formatDayShort(keyToTs(key)); }
  function formatKeyLong(key) { return formatDayLong(keyToTs(key)); }
  function formatTime(ts) { return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  /* ---------------- demo data ---------------- */

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seedDemo(now) {
    var s = createState();
    var rnd = rng(20261219);
    var today = dayStart(now);
    var defs = [
      { title: 'Biology: cell structure', doneDaysAgo: 5 },
      { title: 'Maths problem set 4', doneDaysAgo: 1 },
      { title: 'Revise French vocabulary', doneDaysAgo: 0 },
      { title: 'Read chapter 1' },
      { title: 'History essay outline' },
      { title: 'Chemistry flashcards' }
    ];
    var tasks = defs.map(function (d) {
      var t = addTask(s, d.title, addDays(today, -28));
      t._doneDaysAgo = d.doneDaysAgo;
      return t;
    });
    var raw = [];
    var lengths = [25, 30, 30, 45, 60];
    for (var d = 27; d >= 1; d--) {
      if (rnd() < 0.25) continue;
      var n = 1 + Math.floor(rnd() * 4);
      var cursor = addDays(today, -d) + (9 + Math.floor(rnd() * 5)) * HOUR;
      for (var k = 0; k < n; k++) {
        var eligible = tasks.filter(function (t) {
          return t._doneDaysAgo === undefined ? d <= 22 : d >= t._doneDaysAgo && d <= t._doneDaysAgo + 24;
        });
        if (!eligible.length) eligible = tasks;
        var task = eligible[Math.floor(rnd() * eligible.length)];
        var mins = lengths[Math.floor(rnd() * lengths.length)];
        raw.push({ taskId: task.id, start: cursor, ms: mins * MINUTE });
        cursor += (mins + 5 + Math.floor(rnd() * 10)) * MINUTE;
      }
    }
    // Today: finished backwards from a couple of minutes ago.
    var french = tasks[2];
    var reading = tasks[3];
    var todayPlan = [[reading, 30], [reading, 60], [french, 30]];
    var end = now - 2 * MINUTE;
    todayPlan.forEach(function (p) {
      var start = end - p[1] * MINUTE;
      if (start >= today) raw.push({ taskId: p[0].id, start: start, ms: p[1] * MINUTE });
      end = start - 7 * MINUTE;
    });
    raw.sort(function (a, b) { return a.start - b.start; }).forEach(function (r) {
      recordStudy(s, r.taskId, r.start, r.ms);
    });
    tasks.forEach(function (t) {
      if (t._doneDaysAgo !== undefined) {
        t.done = true;
        var last = 0;
        s.sessions.forEach(function (x) { if (x.taskId === t.id) last = Math.max(last, x.end); });
        t.doneAt = t._doneDaysAgo === 0 ? Math.min(now - MINUTE, Math.max(last, today)) : addDays(today, -t._doneDaysAgo) + 18 * HOUR;
      }
      delete t._doneDaysAgo;
    });
    s.selectedId = reading.id;
    s.settings.character = 'both';
    // study plan: topics from the last days, with some reviews already ticked
    var todayKey = dayKey(now);
    [
      [12, 'Cell membranes', [1, 3, 6, 9]],
      [9, 'Quadratic equations', [1, 3, 6]],
      [7, 'French: passé composé', [1, 3]],
      [5, 'Photosynthesis', [1, 3]],
      [3, 'Causes of World War I', [1]],
      [1, 'Chemical bonds', []],
      [0, 'Read chapter 1', []]
    ].forEach(function (p, i) {
      var e = planAdd(s, addDaysKey(todayKey, -p[0]), p[1], now - (20 - i) * MINUTE);
      e.reviewed = p[2].slice();
    });
    examAdd(s, 'Biology', addDaysKey(todayKey, 24), now);
    examAdd(s, 'Maths', addDaysKey(todayKey, 47), now);
    examAdd(s, 'French oral', addDaysKey(todayKey, 6), now);
    return s;
  }

  return {
    MINUTE: MINUTE, HOUR: HOUR, MIN_ROUND_MS: MIN_ROUND_MS, BREAK_MINUTES: BREAK_MINUTES, PRESETS: PRESETS, CHARACTERS: CHARACTERS,
    createState: createState, normalize: normalize, parse: parse, serialize: serialize,
    findTask: findTask, isOpen: isOpen, openTasks: openTasks, doneToday: doneToday, nextOpenTaskId: nextOpenTaskId, ensureSelection: ensureSelection,
    addTask: addTask, renameTask: renameTask, selectTask: selectTask, canSelect: canSelect, completeTask: completeTask, reopenTask: reopenTask,
    deleteTask: deleteTask, undoDelete: undoDelete, isActiveTask: isActiveTask, isStudying: isStudying,
    defaultMinutes: defaultMinutes, clampMinutes: clampMinutes, elapsedMs: elapsedMs, remainingMs: remainingMs,
    startTimer: startTimer, startBreak: startBreak, endBreak: endBreak, pauseTimer: pauseTimer, resumeTimer: resumeTimer,
    stopRound: stopRound, finishEarly: finishEarly, tick: tick, answerDone: answerDone, answerAgain: answerAgain, answerBreak: answerBreak,
    dayKey: dayKey, dayStart: dayStart, addDays: addDays, weekStart: weekStart,
    liveSessions: liveSessions, dayBreakdown: dayBreakdown, todayPomodoros: todayPomodoros, totals: totals, dailySeries: dailySeries,
    perTask: perTask, perDay: perDay, taskTitle: taskTitle,
    formatDuration: formatDuration, formatClock: formatClock, formatDayLong: formatDayLong, formatDayMedium: formatDayMedium,
    formatDayShort: formatDayShort, formatWeekday: formatWeekday, formatTime: formatTime, plural: plural,
    seedDemo: seedDemo,
    DEFAULT_INTERVALS: DEFAULT_INTERVALS, MAX_INTERVALS: MAX_INTERVALS,
    keyToTs: keyToTs, isDateKey: isDateKey, addDaysKey: addDaysKey, sanitizeIntervals: sanitizeIntervals,
    findEntry: findEntry, planEntries: planEntries, planAdd: planAdd, planUpdate: planUpdate, planDelete: planDelete,
    planRestore: planRestore, setIntervals: setIntervals, toggleReview: toggleReview, reviewsForEntry: reviewsForEntry,
    reviewSchedule: reviewSchedule, reviewSummary: reviewSummary, calendarMonth: calendarMonth, dayItems: dayItems,
    ordinal: ordinal, MIN_YEAR: MIN_YEAR, MAX_YEAR: MAX_YEAR, daysBetween: daysBetween,
    findExam: findExam, examAdd: examAdd, examUpdate: examUpdate, examDelete: examDelete, examRestore: examRestore,
    examCountdowns: examCountdowns, countdownText: countdownText, formatMonth: formatMonth, formatKeyShort: formatKeyShort, formatKeyLong: formatKeyLong
  };
});
