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
  var SHORT_BREAK_MIN = 10;   // break after each pomodoro or countdown
  var LONG_BREAK_MIN = 20;    // long break after every 4th one
  var LONG_EVERY = 4;
  var BREAK_MINUTES = SHORT_BREAK_MIN;
  var COUNTDOWN_PRESETS = [120, 180, 240, 300, 360, 480];  // minutes
  var MAX_COUNTDOWN_MIN = 16 * 60;
  var GENERAL_ID = 'general';  // countdown time with no task selected
  var PRESETS = [15, 30, 45, 60];
  var CHARACTERS = ['chipmunk', 'trex', 'both', 'lab'];
  var THEMES = ['system', 'light', 'dark'];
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
      finished: null,
      cycle: { rounds: 0, lastStudyAt: null },   // timers finished since the last long break
      settings: { sound: true, character: 'both', autoBreaks: true, timerKind: 'pomodoro', countdownMin: 300, theme: 'system', notify: false, widgetSync: false },
      plan: { entries: [], intervals: DEFAULT_INTERVALS.slice(), exams: [], memo: '' },
      career: { courses: [], grades: [], schedule: [] }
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
        var o = { id: String(x.id || ''), taskId: x.taskId, start: Number(x.start), end: num(x.end, Number(x.start) + Number(x.ms)), ms: Number(x.ms) };
        if (x.kind === 'countdown') o.kind = 'countdown';
        return o;
      });
    }
    s.selectedId = typeof raw.selectedId === 'string' ? raw.selectedId : null;
    s.timer = normalizeTimer(raw.timer, false);
    if (raw.prompt && typeof raw.prompt.taskId === 'string') {
      s.prompt = { taskId: raw.prompt.taskId, round: Math.max(1, num(raw.prompt.round, 1)), at: num(raw.prompt.at, 0) };
    }
    if (raw.finished && typeof raw.finished === 'object' && num(raw.finished.studiedMs, 0) > 0) {
      s.finished = { kind: 'countdown', planMs: num(raw.finished.planMs, 0), studiedMs: num(raw.finished.studiedMs, 0), at: num(raw.finished.at, 0) };
    }
    if (raw.cycle && typeof raw.cycle === 'object') {
      s.cycle.rounds = Math.max(0, Math.min(LONG_EVERY, Math.floor(num(raw.cycle.rounds, 0))));
      s.cycle.lastStudyAt = raw.cycle.lastStudyAt == null ? null : num(raw.cycle.lastStudyAt, null);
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
      if (typeof raw.plan.memo === 'string') s.plan.memo = raw.plan.memo.slice(0, MEMO_MAX);
    }
    if (raw.career && typeof raw.career === 'object') {
      if (Array.isArray(raw.career.courses)) {
        s.career.courses = raw.career.courses.filter(function (c) {
          return c && typeof c.id === 'string' && typeof c.name === 'string' && c.name.trim();
        }).map(function (c) {
          return {
            id: c.id, name: c.name, cfu: cleanCfu(c.cfu), date: isDateKey(c.date) ? c.date : '',
            status: COURSE_STATUSES.indexOf(c.status) >= 0 ? c.status : 'todo',
            programme: typeof c.programme === 'string' ? c.programme.slice(0, PROGRAMME_MAX) : '',
            createdAt: num(c.createdAt, 0), deleted: !!c.deleted
          };
        });
      }
      if (Array.isArray(raw.career.schedule)) {
        s.career.schedule = raw.career.schedule.filter(function (x) {
          return x && typeof x.id === 'string' && typeof x.name === 'string' && x.name.trim() && isDateKey(x.date);
        }).map(function (x) {
          return {
            id: x.id, name: x.name.slice(0, 80), date: x.date, time: cleanTime(x.time),
            kind: SCHED_KINDS.indexOf(x.kind) >= 0 ? x.kind : 'written',
            bookBy: isDateKey(x.bookBy) ? x.bookBy : '',
            status: SCHED_STATUSES.indexOf(x.status) >= 0 ? x.status : 'planned',
            notes: typeof x.notes === 'string' ? x.notes.slice(0, NOTES_MAX) : '',
            createdAt: num(x.createdAt, 0), deleted: !!x.deleted
          };
        });
      }
      if (Array.isArray(raw.career.grades)) {
        s.career.grades = raw.career.grades.filter(function (g) {
          return g && typeof g.id === 'string' && typeof g.name === 'string' && g.name.trim() && cleanCfu(g.cfu) &&
            (g.pass || (num(g.grade, 0) >= 18 && num(g.grade, 0) <= 30));
        }).map(function (g) {
          return {
            id: g.id, name: g.name, cfu: cleanCfu(g.cfu), grade: g.pass ? null : Math.round(Number(g.grade)),
            honours: !g.pass && Number(g.grade) === 30 && !!g.honours, pass: !!g.pass,
            date: isDateKey(g.date) ? g.date : '', createdAt: num(g.createdAt, 0), deleted: !!g.deleted
          };
        });
      }
    }
    if (raw.settings && typeof raw.settings === 'object') {
      if (typeof raw.settings.sound === 'boolean') s.settings.sound = raw.settings.sound;
      if (THEMES.indexOf(raw.settings.theme) >= 0) s.settings.theme = raw.settings.theme;
      if (typeof raw.settings.notify === 'boolean') s.settings.notify = raw.settings.notify;
      if (typeof raw.settings.widgetSync === 'boolean') s.settings.widgetSync = raw.settings.widgetSync;
      if (CHARACTERS.indexOf(raw.settings.character) >= 0) s.settings.character = raw.settings.character;
      if (typeof raw.settings.autoBreaks === 'boolean') s.settings.autoBreaks = raw.settings.autoBreaks;
      if (raw.settings.timerKind === 'countdown') s.settings.timerKind = 'countdown';
      var cm = clampCountdown(raw.settings.countdownMin);
      if (cm) s.settings.countdownMin = cm;
    }
    return s;
  }

  function normalizeTimer(t, inner) {
    if (!t || typeof t !== 'object' || (t.mode !== 'study' && t.mode !== 'break') ||
        !isFinite(Number(t.startedAt)) || !(num(t.durationMs, 0) > 0)) return null;
    var o = {
      mode: t.mode,
      kind: t.mode === 'study' ? (t.kind === 'countdown' ? 'countdown' : 'pomodoro') : (t.kind === 'long' ? 'long' : 'short'),
      taskId: typeof t.taskId === 'string' ? t.taskId : null,
      startedAt: Number(t.startedAt),
      durationMs: Number(t.durationMs),
      pausedAt: t.pausedAt == null ? null : num(t.pausedAt, null),
      pausedMs: Math.max(0, num(t.pausedMs, 0)),
      round: Math.max(1, Math.floor(num(t.round, 1))),
      flushed: num(t.flushed, 0)
    };
    if (o.mode === 'study' && o.kind === 'countdown') {
      o.priorMs = Math.max(0, num(t.priorMs, 0));
      o.planMs = Math.max(o.priorMs + o.durationMs, num(t.planMs, 0));
    }
    if (o.mode === 'break') {
      o.auto = !!t.auto;
      var r = inner ? null : normalizeTimer(t.resume, true);
      o.resume = r && r.mode === 'study' ? r : null;
      if (o.resume && o.resume.pausedAt == null) o.resume.pausedAt = o.startedAt;
    }
    return o;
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

  // The study timer in progress: running, paused, or held while a break runs.
  function studyTimer(s) {
    var t = s.timer;
    if (!t) return null;
    return t.mode === 'study' ? t : (t.resume || null);
  }

  function isStudying(s) { return !!studyTimer(s); }

  function isActiveTask(s, id) {
    var st = studyTimer(s);
    return !!(st && st.taskId === id);
  }

  // During a pomodoro the task is fixed; during a countdown you can switch task.
  function canSelect(s, id) {
    if (!isOpen(findTask(s, id))) return false;
    var st = studyTimer(s);
    if (st && st.kind === 'pomodoro' && st.taskId !== id) return false;
    return true;
  }

  function selectTask(s, id, now) {
    if (!canSelect(s, id)) return false;
    var st = studyTimer(s);
    if (st && st.kind === 'countdown' && st.taskId !== id) switchCountdownTask(s, id, now);
    s.selectedId = id;
    return true;
  }

  function completeTask(s, id, now) {
    var t = findTask(s, id);
    if (!t || t.deleted || t.done) return false;
    if (isActiveTask(s, id)) return !!finishEarly(s, now);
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

  function clampCountdown(m) {
    m = Math.round(Number(m));
    if (!isFinite(m) || m < 1 || m > MAX_COUNTDOWN_MIN) return null;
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

  /* --- break cycle: a 10 min break after each finished pomodoro or countdown, 20 min after every 4th --- */

  // Remembers when studying last stopped (to notice a long rest taken on your own).
  function flushCycle(s, at) {
    var st = studyTimer(s);
    if (!st) return;
    s.cycle.lastStudyAt = st.pausedAt != null ? Math.min(at, st.pausedAt) : at;
  }

  // Resting 20 minutes or more on your own counts as the long break.
  function restFor(s, ms) {
    if (ms >= LONG_BREAK_MIN * MINUTE) s.cycle.rounds = 0;
  }

  function beginStudy(s, now) {
    if (s.cycle.lastStudyAt != null) restFor(s, now - s.cycle.lastStudyAt);
  }

  function breakInfo(s) {
    var rounds = Math.min(LONG_EVERY, s.cycle.rounds);
    var st = studyTimer(s);
    // the break that comes after the timer in progress (or after the next one)
    var nextKind = rounds + 1 >= LONG_EVERY || rounds >= LONG_EVERY ? 'long' : 'short';
    return {
      rounds: rounds,
      nextKind: nextKind,
      untilLong: Math.max(0, LONG_EVERY - rounds),
      auto: !!s.settings.autoBreaks,
      studying: !!st
    };
  }

  // The break to offer now that a timer has finished.
  function suggestedBreak(s) { return s.cycle.rounds >= LONG_EVERY ? 'long' : 'short'; }

  function setAutoBreaks(s, on) {
    s.settings.autoBreaks = !!on;
    return true;
  }

  /* --- starting and stopping --- */

  function startTimer(s, taskId, minutes, now) {
    if (isStudying(s)) return false;
    var t = findTask(s, taskId);
    var m = clampMinutes(minutes == null ? defaultMinutes(s, taskId) : minutes);
    if (!isOpen(t) || !m) return false;
    beginStudy(s, now);
    s.timer = { mode: 'study', kind: 'pomodoro', taskId: taskId, startedAt: now, durationMs: m * MINUTE, pausedAt: null, pausedMs: 0, round: t.pomodoros + 1, flushed: 0 };
    s.selectedId = taskId;
    s.prompt = null;
    s.finished = null;
    return true;
  }

  // Countdown for a whole study session (e.g. 5 hours). Time goes to the selected task, or to "General study".
  function startCountdown(s, minutes, now) {
    if (isStudying(s)) return false;
    var m = clampCountdown(minutes == null ? s.settings.countdownMin : minutes);
    if (!m) return false;
    var taskId = isOpen(findTask(s, s.selectedId)) ? s.selectedId : GENERAL_ID;
    beginStudy(s, now);
    s.timer = { mode: 'study', kind: 'countdown', taskId: taskId, startedAt: now, durationMs: m * MINUTE, pausedAt: null, pausedMs: 0, round: 1, flushed: 0, priorMs: 0, planMs: m * MINUTE };
    s.settings.countdownMin = m;
    s.prompt = null;
    s.finished = null;
    return true;
  }

  function countdownStudied(st, now) {
    return st && st.kind === 'countdown' ? st.priorMs + elapsedMs(st, now) : 0;
  }

  function startBreak(s, now, kind, auto) {
    kind = kind === 'long' ? 'long' : 'short';
    var tm = s.timer;
    if (tm && tm.mode === 'break') return false;
    var held = null;
    if (tm && tm.mode === 'study') {
      flushCycle(s, now);
      if (tm.pausedAt == null) tm.pausedAt = now;
      held = tm;
    }
    var taskId = held ? held.taskId : (s.prompt ? s.prompt.taskId : s.selectedId);
    s.timer = {
      mode: 'break', kind: kind, auto: !!auto, taskId: taskId, startedAt: now,
      durationMs: (kind === 'long' ? LONG_BREAK_MIN : SHORT_BREAK_MIN) * MINUTE,
      pausedAt: null, pausedMs: 0, round: 1, flushed: 0, resume: held
    };
    if (kind === 'long') s.cycle.rounds = 0;
    if (!auto) { s.prompt = null; s.finished = null; }
    return true;
  }

  // Ends the break; a timer that the break interrupted carries on by itself.
  function endBreak(s, now) {
    var tm = s.timer;
    if (!tm || tm.mode !== 'break') return false;
    var r = tm.resume;
    if (r) {
      r.pausedMs += Math.max(0, now - r.pausedAt);
      r.pausedAt = null;
      s.timer = r;
    } else {
      s.timer = null;
    }
    return true;
  }

  function pauseTimer(s, now) {
    var tm = s.timer;
    if (!tm || tm.mode !== 'study' || tm.pausedAt != null) return false;
    if (remainingMs(tm, now) <= 0) return false;
    flushCycle(s, now);
    tm.pausedAt = now;
    return true;
  }

  function resumeTimer(s, now) {
    var tm = s.timer;
    if (!tm || tm.mode !== 'study' || tm.pausedAt == null) return false;
    var gap = Math.max(0, now - tm.pausedAt);
    restFor(s, gap);
    tm.pausedMs += gap;
    tm.pausedAt = null;
    return true;
  }

  function recordStudy(s, taskId, start, ms, kind) {
    if (!(ms > 0)) return null;
    var session = { id: newId(s, 's'), taskId: taskId, start: start, end: start + ms, ms: ms };
    if (kind === 'countdown') session.kind = 'countdown';
    s.sessions.push(session);
    var t = findTask(s, taskId);
    if (t) { t.totalMs += ms; if (kind !== 'countdown') t.pomodoros += 1; }
    return session;
  }

  // Countdown: save the part studied so far for the current task and start a new part.
  function cutSegment(s, st, now) {
    var at = st.pausedAt != null ? st.pausedAt : now;
    var e = elapsedMs(st, at);
    if (e < 1000) return 0;
    flushCycle(s, at);
    recordStudy(s, st.taskId, st.startedAt, e, 'countdown');
    st.priorMs += e;
    st.durationMs -= e;
    st.startedAt = at;
    st.pausedMs = 0;
    if (st.pausedAt != null) st.pausedAt = at;
    st.flushed = 0;
    return e;
  }

  function switchCountdownTask(s, id, now) {
    var st = studyTimer(s);
    if (!st || st.kind !== 'countdown') return false;
    cutSegment(s, st, now);
    st.taskId = id;
    if (s.timer.mode === 'break') s.timer.taskId = id;
    return true;
  }

  // "Stop round" / "Finish countdown": records the real time, unless it is under 10 s.
  function stopRound(s, now) {
    var tm = s.timer;
    if (!tm) return null;
    var st = studyTimer(s);
    var res = { type: 'stopped', recorded: false, ms: 0, kind: st ? st.kind : null };
    if (st) {
      flushCycle(s, now);
      var e = elapsedMs(st, now);
      var counted = e >= MIN_ROUND_MS;
      if (counted) recordStudy(s, st.taskId, st.startedAt, e, st.kind);
      res.ms = (st.kind === 'countdown' ? st.priorMs : 0) + (counted ? e : 0);
      res.recorded = res.ms > 0;
    }
    s.timer = null;
    return res;
  }

  // "Task done" while the timer runs: record only the real time and tick the task.
  // A pomodoro stops (the next task is selected, the timer doesn't start);
  // a countdown keeps going with the next task.
  function finishEarly(s, now) {
    var st = studyTimer(s);
    if (!st) return null;
    var t = findTask(s, st.taskId);
    var id = st.taskId;
    var e;
    if (st.kind === 'countdown') {
      e = cutSegment(s, st, now);
      if (t && !t.done) { t.done = true; t.doneAt = now; }
      var next = nextOpenTaskId(s, id);
      st.taskId = next || GENERAL_ID;
      if (s.timer.mode === 'break') s.timer.taskId = st.taskId;
      s.selectedId = next;
      return { type: 'done', taskId: id, ms: e, continues: true };
    }
    flushCycle(s, now);
    e = elapsedMs(st, now);
    if (e >= 1000) recordStudy(s, id, st.startedAt, e, 'pomodoro');
    s.timer = null;
    s.prompt = null;
    if (t && !t.done) { t.done = true; t.doneAt = now; }
    s.selectedId = nextOpenTaskId(s, id);
    return { type: 'done', taskId: id, ms: e };
  }

  // The timer reached its end: record the planned time, then (with auto breaks) start the break at once.
  function finishTimer(s, tm, endAt) {
    flushCycle(s, endAt);
    s.timer = null;
    var ev;
    if (tm.kind === 'countdown') {
      recordStudy(s, tm.taskId, tm.startedAt, tm.durationMs, 'countdown');
      var total = tm.priorMs + tm.durationMs;
      s.finished = { kind: 'countdown', planMs: tm.planMs, studiedMs: total, at: endAt };
      ev = { type: 'countdown-end', at: endAt, ms: total };
    } else {
      recordStudy(s, tm.taskId, tm.startedAt, tm.durationMs, 'pomodoro');
      var t = findTask(s, tm.taskId);
      if (t && isOpen(t)) s.prompt = { taskId: tm.taskId, round: t.pomodoros + 1, at: endAt };
      ev = { type: 'study-end', taskId: tm.taskId, at: endAt };
    }
    s.cycle.rounds = Math.min(LONG_EVERY, s.cycle.rounds + 1);
    if (s.settings.autoBreaks) {
      var kind = suggestedBreak(s);
      startBreak(s, endAt, kind, true);
      ev.breakKind = kind;
    }
    return ev;
  }

  // One step of the timeline: the next thing that happened at or before `now`.
  function step(s, now) {
    var tm = s.timer;
    if (!tm || tm.pausedAt != null) return null;
    var endAt = tm.startedAt + tm.pausedMs + tm.durationMs;
    if (endAt > now) return null;
    if (tm.mode === 'study') return finishTimer(s, tm, endAt);
    var resumed = !!tm.resume;
    endBreak(s, endAt);
    return { type: 'break-end', kind: tm.kind, at: endAt, resumed: resumed, timerKind: resumed ? tm.resume.kind : null };
  }

  // Called often. Works out everything that happened since the last call from the clock,
  // even if the app was closed for hours: a finished round counts exactly its planned duration.
  // Returns the last event (with every event in `all`), or null.
  function tick(s, now) {
    var events = [];
    for (var guard = 0; guard < 50; guard++) {
      var ev = step(s, now);
      if (!ev) break;
      events.push(ev);
    }
    if (!events.length) return null;
    var last = events[events.length - 1];
    last.all = events;
    return last;
  }

  // When tick() will next have something to do (ms since epoch), or null.
  function nextEventAt(s) {
    var tm = s.timer;
    if (!tm || tm.pausedAt != null) return null;
    return tm.startedAt + tm.pausedMs + tm.durationMs;
  }

  function dismissFinished(s) {
    if (!s.finished) return false;
    s.finished = null;
    return true;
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
    if (s.timer && s.timer.mode === 'break') { s.prompt = null; return true; }
    return startBreak(s, now, suggestedBreak(s, now), false);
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
    var tm = studyTimer(s);
    if (tm) {
      var e = elapsedMs(tm, now);
      if (e > 0) {
        var live = { id: 'live', taskId: tm.taskId, start: tm.startedAt, end: now, ms: e, live: true };
        if (tm.kind === 'countdown') live.kind = 'countdown';
        list.push(live);
      }
    }
    return list;
  }

  // Only finished pomodoros count as pomodoros; countdown time counts as study time only.
  function isPomodoro(x) { return !x.live && x.kind !== 'countdown'; }

  function taskTitle(s, id) {
    if (id === GENERAL_ID) return 'General study';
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
      g.segments.push({ ms: x.ms, live: !!x.live, countdown: x.kind === 'countdown' });
      if (isPomodoro(x)) { g.pomodoros += 1; count += 1; }
      total += x.ms;
    });
    return { key: key, tasks: groups, totalMs: total, pomodoros: count };
  }

  function todayPomodoros(s, now) {
    var key = dayKey(now);
    return s.sessions.filter(function (x) { return dayKey(x.start) === key && isPomodoro(x); }).length;
  }

  function totals(s, now) {
    var today = dayStart(now);
    var week = weekStart(now);
    var res = { totalMs: 0, todayMs: 0, weekMs: 0, pomodoros: s.sessions.filter(isPomodoro).length, completedTasks: 0 };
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
      if (isPomodoro(x)) it.pomodoros += 1;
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
      if (isPomodoro(x)) r.pomodoros += 1;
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
      if (isPomodoro(x)) r.pomodoros += 1;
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


  /* ---------------- memo (post-it) ---------------- */

  var MEMO_MAX = 4000;

  function setMemo(s, text) {
    s.plan.memo = String(text == null ? '' : text).slice(0, MEMO_MAX);
    return true;
  }

  /* ---------------- my exams: programme list and grades ---------------- */

  var COURSE_STATUSES = ['todo', 'studying', 'passed'];
  var STATUS_LABELS = { todo: 'To do', studying: 'Studying', passed: 'Passed' };
  var PROGRAMME_MAX = 1000;
  var MAX_CFU = 60;

  // Appearance: follow the device ('system'), or always light / always dark.
  function setTheme(s, theme) {
    if (THEMES.indexOf(theme) < 0 || s.settings.theme === theme) return false;
    s.settings.theme = theme;
    return true;
  }

  function cleanCfu(v) {
    if (v === '' || v == null) return null;
    var n = Number(v);
    if (!isFinite(n) || n <= 0 || n > MAX_CFU) return null;
    return Math.round(n * 2) / 2; // whole or half credits
  }

  function sameName(a, b) { return cleanTitle(a).toLowerCase() === cleanTitle(b).toLowerCase(); }

  function findCourse(s, id) {
    for (var i = 0; i < s.career.courses.length; i++) if (s.career.courses[i].id === id) return s.career.courses[i];
    return null;
  }

  function findGrade(s, id) {
    for (var i = 0; i < s.career.grades.length; i++) if (s.career.grades[i].id === id) return s.career.grades[i];
    return null;
  }

  function gradeFor(s, name) {
    var list = s.career.grades.filter(function (g) { return !g.deleted && sameName(g.name, name); });
    return list.length ? list[list.length - 1] : null;
  }

  function courseFor(s, name) {
    for (var i = 0; i < s.career.courses.length; i++) {
      var c = s.career.courses[i];
      if (!c.deleted && sameName(c.name, name)) return c;
    }
    return null;
  }

  // "28", "30L", "30 e lode", "30 cum laude", "pass", "idoneo" ...
  function parseGrade(text) {
    var t = String(text == null ? '' : text).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!t) return null;
    if (/^(pass|passed|p|idoneo|idonea|idoneit[aà]|approved|ok)$/.test(t)) return { grade: null, honours: false, pass: true };
    t = t.replace(/\s*\/\s*30\s*(l|e lode|lode|cum laude)?$/, function (x, h) { return h ? ' ' + h : ''; }).trim();
    var m = t.match(/^(\d{1,2})\s*(l|\+|e lode|lode|cum laude|with honours|with honors)?$/);
    if (!m) return null;
    var n = Number(m[1]);
    if (n < 18 || n > 30) return null;
    if (m[2] && n !== 30) return null;
    return { grade: n, honours: !!m[2], pass: false };
  }

  function formatGrade(g) {
    if (!g) return '';
    if (g.pass) return 'Pass';
    return g.honours ? '30 cum laude' : String(g.grade);
  }

  function shortGrade(g) {
    if (!g) return '';
    if (g.pass) return 'Pass';
    return g.honours ? '30L' : String(g.grade);
  }

  function courseAdd(s, f, now) {
    var name = cleanTitle(f.name).slice(0, 80);
    if (!name) return null;
    var c = {
      id: newId(s, 'c'), name: name, cfu: cleanCfu(f.cfu), date: isDateKey(f.date) ? f.date : '',
      status: COURSE_STATUSES.indexOf(f.status) >= 0 ? f.status : 'todo',
      programme: String(f.programme || '').slice(0, PROGRAMME_MAX).trim(), createdAt: now, deleted: false
    };
    if (gradeFor(s, name)) c.status = 'passed';
    s.career.courses.push(c);
    setCourseGrade(s, c, name, f.grade, now);
    return c;
  }

  // A grade written on a passed exam goes to "My grades" (so it counts in the averages):
  // it updates the grade already there for that exam, or adds a new one. Empty text leaves it alone.
  function setCourseGrade(s, c, oldName, text, now) {
    if (c.status !== 'passed' || text == null || String(text).trim() === '') return false;
    var g = parseGrade(text);
    if (!g || !c.cfu) return false;
    var x = gradeFor(s, oldName) || gradeFor(s, c.name);
    if (!x) {
      x = { id: newId(s, 'g'), name: c.name, cfu: c.cfu, grade: null, honours: false, pass: false,
        date: c.date || '', createdAt: now, deleted: false };
      s.career.grades.push(x);
    }
    x.name = c.name; x.cfu = c.cfu; x.grade = g.grade; x.honours = g.honours; x.pass = g.pass;
    if (c.date) x.date = c.date;
    return true;
  }

  // Exams marked as passed that have no grade yet (they cannot count in the averages).
  function passedWithoutGrade(s) {
    return s.career.courses.filter(function (c) { return !c.deleted && c.status === 'passed' && !gradeFor(s, c.name); });
  }

  function courseUpdate(s, id, f, now) {
    var c = findCourse(s, id);
    if (!c || c.deleted) return false;
    var oldName = c.name, linked = gradeFor(s, oldName);
    if (f.name !== undefined) {
      var name = cleanTitle(f.name).slice(0, 80);
      if (!name) return false;
      c.name = name;
    }
    if (f.cfu !== undefined) c.cfu = cleanCfu(f.cfu);
    if (f.date !== undefined) c.date = isDateKey(f.date) ? f.date : '';
    if (f.status !== undefined && COURSE_STATUSES.indexOf(f.status) >= 0) c.status = f.status;
    if (f.programme !== undefined) c.programme = String(f.programme || '').slice(0, PROGRAMME_MAX).trim();
    if (linked) { // keep its grade attached when the exam is renamed or its CFU change
      linked.name = c.name;
      if (c.cfu) linked.cfu = c.cfu;
      c.status = 'passed';
    }
    setCourseGrade(s, c, oldName, f.grade, now == null ? Date.now() : now);
    return true;
  }

  function courseDelete(s, id) {
    var c = findCourse(s, id);
    if (!c || c.deleted) return false;
    s.career.courses = s.career.courses.filter(function (x) { return !x.deleted; });
    c.deleted = true;
    return true;
  }

  function courseRestore(s, id) {
    var c = findCourse(s, id);
    if (!c || !c.deleted) return false;
    c.deleted = false;
    return true;
  }

  // Exams still to take first (soonest date first, undated after), passed ones at the end.
  function courseList(s, now) {
    var today = dayKey(now);
    return s.career.courses.filter(function (c) { return !c.deleted; }).map(function (c) {
      var g = gradeFor(s, c.name);
      var status = g ? 'passed' : c.status;
      return {
        id: c.id, name: c.name, cfu: c.cfu, date: c.date, programme: c.programme, status: status,
        statusLabel: STATUS_LABELS[status], grade: g, daysLeft: c.date ? daysBetween(today, c.date) : null
      };
    }).sort(function (a, b) {
      var pa = a.status === 'passed' ? 1 : 0, pb = b.status === 'passed' ? 1 : 0;
      if (pa !== pb) return pa - pb;
      if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (!!a.date !== !!b.date) return a.date ? -1 : 1;
      return findCourse(s, a.id).createdAt - findCourse(s, b.id).createdAt;
    });
  }

  function gradeAdd(s, f, now) {
    var name = cleanTitle(f.name).slice(0, 80);
    var g = parseGrade(f.grade);
    var cfu = cleanCfu(f.cfu);
    if (!name || !g || !cfu) return null;
    var x = { id: newId(s, 'g'), name: name, cfu: cfu, grade: g.grade, honours: g.honours, pass: g.pass,
      date: isDateKey(f.date) ? f.date : '', createdAt: now, deleted: false };
    s.career.grades.push(x);
    var c = courseFor(s, name);
    if (c) { c.status = 'passed'; if (!c.cfu) c.cfu = cfu; }
    return x;
  }

  function gradeUpdate(s, id, f) {
    var x = findGrade(s, id);
    if (!x || x.deleted) return false;
    var name = cleanTitle(f.name).slice(0, 80);
    var g = parseGrade(f.grade);
    var cfu = cleanCfu(f.cfu);
    if (!name || !g || !cfu) return false;
    x.name = name; x.cfu = cfu; x.grade = g.grade; x.honours = g.honours; x.pass = g.pass;
    x.date = isDateKey(f.date) ? f.date : '';
    var c = courseFor(s, name);
    if (c) c.status = 'passed';
    return true;
  }

  function gradeDelete(s, id) {
    var x = findGrade(s, id);
    if (!x || x.deleted) return false;
    s.career.grades = s.career.grades.filter(function (g) { return !g.deleted; });
    x.deleted = true;
    return true;
  }

  function gradeRestore(s, id) {
    var x = findGrade(s, id);
    if (!x || !x.deleted) return false;
    x.deleted = false;
    return true;
  }

  // Newest exam first (by date, then by when it was added).
  function gradeList(s) {
    return s.career.grades.filter(function (g) { return !g.deleted; }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return b.createdAt - a.createdAt;
    });
  }

  // Arithmetic and weighted (by CFU) average. "30 cum laude" counts as 30; pass/fail exams
  // add their CFU but are left out of both averages.
  function gradeStats(s) {
    var list = gradeList(s);
    var graded = list.filter(function (g) { return !g.pass; });
    var sum = 0, wsum = 0, wcfu = 0, cfu = 0;
    list.forEach(function (g) { cfu += g.cfu; });
    graded.forEach(function (g) { sum += g.grade; wsum += g.grade * g.cfu; wcfu += g.cfu; });
    var weighted = wcfu ? wsum / wcfu : null;
    return {
      exams: list.length,
      graded: graded.length,
      honours: graded.filter(function (g) { return g.honours; }).length,
      cfu: cfu,
      arithmetic: graded.length ? sum / graded.length : null,
      weighted: weighted,
      base110: weighted == null ? null : weighted * 110 / 30,
      plannedCfu: courseList(s, 0).reduce(function (t, c) { return t + (c.cfu || 0); }, 0)
    };
  }

  /* ---- Home Screen widget: the few numbers it shows (no task names, nothing else) ---- */

  // The end of the study timer that is running now (0 when paused, on a break or idle).
  function studyRunEnd(s, now) {
    var tm = s.timer && s.timer.mode === 'study' ? s.timer : null;
    if (!tm || tm.pausedAt != null) return 0;
    var end = tm.startedAt + tm.pausedMs + tm.durationMs;
    return end > now ? end : 0;
  }

  // today: seconds studied today up to `at`; while `run` is set the widget keeps counting until then.
  // week: minutes for each of the last 7 days (today last); hours: minutes in each hour of today.
  function widgetPayload(s, now) {
    var tot = totals(s, now);
    return {
      v: 1, day: dayKey(now), at: now, today: Math.round(tot.todayMs / 1000), run: studyRunEnd(s, now),
      pomos: todayPomodoros(s, now), total: Math.round(tot.totalMs / MINUTE),
      week: dailySeries(s, 7, now).map(function (d) { return Math.round(d.ms / MINUTE); }),
      hours: hourlySeries(s, now, now).map(function (h) { return Math.round(h.ms / MINUTE); })
    };
  }

  // Changes only when something worth sending changes (not every minute while a timer runs).
  function widgetSignature(s, now) {
    var key = dayKey(now), rec = 0;
    s.sessions.forEach(function (x) { if (dayKey(x.start) === key) rec += x.ms; });
    var tm = s.timer && s.timer.mode === 'study' ? s.timer : null;
    return [key, Math.round(rec / MINUTE), studyRunEnd(s, now), tm && tm.pausedAt != null ? 'p' + Math.round(elapsedMs(tm, now) / 1000) : '', todayPomodoros(s, now)].join('|');
  }

  /* ---- exam schedule: the dates (sessions) you plan to sit, with bookings ---- */

  var SCHED_KINDS = ['written', 'oral', 'both', 'other'];
  var SCHED_KIND_LABELS = { written: 'Written', oral: 'Oral', both: 'Written + oral', other: 'Other' };
  var SCHED_STATUSES = ['planned', 'booked', 'done', 'skipped'];
  var SCHED_STATUS_LABELS = { planned: 'Planned', booked: 'Booked', done: 'Done', skipped: 'Skipped' };
  var NOTES_MAX = 200;

  function cleanTime(t) {
    var m = String(t == null ? '' : t).trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return '';
    return (m[1].length === 1 ? '0' : '') + m[1] + ':' + m[2];
  }

  function findSession(s, id) {
    for (var i = 0; i < s.career.schedule.length; i++) if (s.career.schedule[i].id === id) return s.career.schedule[i];
    return null;
  }

  function applySessionFields(x, f) {
    if (f.time !== undefined) x.time = cleanTime(f.time);
    if (f.kind !== undefined && SCHED_KINDS.indexOf(f.kind) >= 0) x.kind = f.kind;
    if (f.bookBy !== undefined) x.bookBy = isDateKey(f.bookBy) ? f.bookBy : '';
    if (f.status !== undefined && SCHED_STATUSES.indexOf(f.status) >= 0) x.status = f.status;
    if (f.notes !== undefined) x.notes = String(f.notes || '').replace(/\s+/g, ' ').trim().slice(0, NOTES_MAX);
  }

  function scheduleAdd(s, f, now) {
    var name = cleanTitle(f.name).slice(0, 80);
    if (!name || !isDateKey(f.date)) return null;
    var x = { id: newId(s, 's'), name: name, date: f.date, time: '', kind: 'written', bookBy: '', status: 'planned',
      notes: '', createdAt: now, deleted: false };
    applySessionFields(x, f);
    s.career.schedule.push(x);
    return x;
  }

  function scheduleUpdate(s, id, f) {
    var x = findSession(s, id);
    if (!x || x.deleted) return false;
    if (f.name !== undefined) {
      var name = cleanTitle(f.name).slice(0, 80);
      if (!name) return false;
      x.name = name;
    }
    if (f.date !== undefined) {
      if (!isDateKey(f.date)) return false;
      x.date = f.date;
    }
    applySessionFields(x, f);
    return true;
  }

  function scheduleSetStatus(s, id, status) {
    var x = findSession(s, id);
    if (!x || x.deleted || SCHED_STATUSES.indexOf(status) < 0 || x.status === status) return false;
    x.status = status;
    return true;
  }

  function scheduleDelete(s, id) {
    var x = findSession(s, id);
    if (!x || x.deleted) return false;
    s.career.schedule = s.career.schedule.filter(function (y) { return !y.deleted; });
    x.deleted = true;
    return true;
  }

  function scheduleRestore(s, id) {
    var x = findSession(s, id);
    if (!x || !x.deleted) return false;
    x.deleted = false;
    return true;
  }

  // filter: 'upcoming' (today and later, soonest first), 'past' (most recent first) or 'all' (by date).
  function scheduleList(s, now, filter) {
    var today = dayKey(now);
    var list = s.career.schedule.filter(function (x) { return !x.deleted; }).map(function (x) {
      return {
        id: x.id, name: x.name, date: x.date, time: x.time, kind: x.kind, kindLabel: SCHED_KIND_LABELS[x.kind],
        bookBy: x.bookBy, status: x.status, statusLabel: SCHED_STATUS_LABELS[x.status], notes: x.notes,
        daysLeft: daysBetween(today, x.date), bookDaysLeft: x.bookBy ? daysBetween(today, x.bookBy) : null,
        past: x.date < today, createdAt: x.createdAt
      };
    });
    if (filter === 'upcoming') list = list.filter(function (x) { return !x.past; });
    if (filter === 'past') list = list.filter(function (x) { return x.past; });
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.time !== b.time) return a.time < b.time ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
    if (filter === 'past') list.reverse();
    return list;
  }

  // Counts for the header, the next exam and how many still need booking.
  function scheduleSummary(s, now) {
    var all = scheduleList(s, now, 'all');
    var upcoming = all.filter(function (x) { return !x.past; });
    var active = upcoming.filter(function (x) { return x.status === 'planned' || x.status === 'booked'; });
    return {
      total: all.length,
      upcoming: upcoming.length,
      past: all.length - upcoming.length,
      booked: active.filter(function (x) { return x.status === 'booked'; }).length,
      toBook: active.filter(function (x) { return x.status === 'planned' && x.bookBy && x.bookDaysLeft >= 0; }).length,
      next: active[0] || null
    };
  }

  function formatAverage(n) {
    if (n == null) return '\u2013';
    return (Math.round(n * 100) / 100).toFixed(2);
  }

  /* ---------------- daily count by hour ---------------- */

  // Study time in each hour of one day (0:00 to 23:00), from the sessions and the round in progress.
  function hourlySeries(s, dayTs, now) {
    var start = dayStart(dayTs);
    var hours = [];
    for (var h = 0; h < 24; h++) {
      var d = new Date(start);
      d.setHours(h, 0, 0, 0);
      hours.push({ hour: h, ts: d.getTime(), ms: 0 });
    }
    var end = addDays(start, 1);
    liveSessions(s, now).forEach(function (x) {
      var a = x.start, b = x.start + x.ms;
      if (b <= start || a >= end) return;
      for (var i = 0; i < 24; i++) {
        var hs = hours[i].ts, he = i < 23 ? hours[i + 1].ts : end;
        var ov = Math.min(b, he) - Math.max(a, hs);
        if (ov > 0) hours[i].ms += ov;
      }
    });
    return hours;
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
    // my exams: programme list and grades
    courseAdd(s, { name: 'Biology', cfu: 9, date: addDaysKey(todayKey, 24), status: 'studying', programme: 'Cell biology, genetics and evolution. Textbook chapters 1\u201312 and lab notes.' }, now);
    courseAdd(s, { name: 'Maths', cfu: 12, date: addDaysKey(todayKey, 47), status: 'todo', programme: 'Limits, derivatives, integrals, series. Written test plus oral.' }, now);
    courseAdd(s, { name: 'French oral', cfu: 6, date: addDaysKey(todayKey, 6), status: 'studying', programme: 'Conversation on two set books; grammar review.' }, now);
    courseAdd(s, { name: 'Organic chemistry', cfu: 6, status: 'todo', programme: '' }, now);
    [
      ['Chemistry', 6, '27', -160], ['History', 9, '30L', -120], ['Physics', 6, '24', -90],
      ['English B2', 3, 'Pass', -60], ['Statistics', 6, '28', -30]
    ].forEach(function (g, i) {
      courseAdd(s, { name: g[0], cfu: g[1], status: 'passed' }, now - (10 - i) * MINUTE);
      gradeAdd(s, { name: g[0], cfu: g[1], grade: g[2], date: addDaysKey(todayKey, g[3]) }, now - (10 - i) * MINUTE);
    });
    [
      ['French oral', 6, '10:30', 'oral', -6, 'booked', 'Room B2, bring the two set books'],
      ['Biology', 24, '09:00', 'written', 10, 'booked', 'Main hall, 2 hours'],
      ['Biology', 31, '', 'oral', 0, 'planned', 'Only if the written test is passed'],
      ['Maths', 47, '14:00', 'written', 5, 'planned', 'Calculator allowed'],
      ['Maths', 75, '14:00', 'written', 40, 'planned', 'Second date, if needed'],
      ['Organic chemistry', 62, '', 'both', 30, 'planned', ''],
      ['Statistics', -30, '09:30', 'written', 0, 'done', '']
    ].forEach(function (r, i) {
      scheduleAdd(s, { name: r[0], date: addDaysKey(todayKey, r[1]), time: r[2], kind: r[3],
        bookBy: r[4] > 0 ? addDaysKey(todayKey, r[4]) : r[4] < 0 ? addDaysKey(todayKey, r[4]) : '', status: r[5], notes: r[6] }, now + i);
    });
    s.plan.memo = 'Hospital internship: 11 Jan \u2013 5 Feb, Mon\u2013Fri 8:00\u201314:00\nLab placement: 3 \u2013 14 May\nSend the internship form by 20 Dec';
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
    SHORT_BREAK_MIN: SHORT_BREAK_MIN, LONG_BREAK_MIN: LONG_BREAK_MIN, LONG_EVERY: LONG_EVERY, COUNTDOWN_PRESETS: COUNTDOWN_PRESETS, MAX_COUNTDOWN_MIN: MAX_COUNTDOWN_MIN, GENERAL_ID: GENERAL_ID,
    studyTimer: studyTimer, clampCountdown: clampCountdown, startCountdown: startCountdown, countdownStudied: countdownStudied,
    breakInfo: breakInfo, suggestedBreak: suggestedBreak, setAutoBreaks: setAutoBreaks, switchCountdownTask: switchCountdownTask,
    nextEventAt: nextEventAt, dismissFinished: dismissFinished,
    DEFAULT_INTERVALS: DEFAULT_INTERVALS, MAX_INTERVALS: MAX_INTERVALS,
    keyToTs: keyToTs, isDateKey: isDateKey, addDaysKey: addDaysKey, sanitizeIntervals: sanitizeIntervals,
    findEntry: findEntry, planEntries: planEntries, planAdd: planAdd, planUpdate: planUpdate, planDelete: planDelete,
    planRestore: planRestore, setIntervals: setIntervals, toggleReview: toggleReview, reviewsForEntry: reviewsForEntry,
    reviewSchedule: reviewSchedule, reviewSummary: reviewSummary, calendarMonth: calendarMonth, dayItems: dayItems,
    ordinal: ordinal, MIN_YEAR: MIN_YEAR, MAX_YEAR: MAX_YEAR, daysBetween: daysBetween,
    findExam: findExam, examAdd: examAdd, examUpdate: examUpdate, examDelete: examDelete, examRestore: examRestore,
    setMemo: setMemo, MEMO_MAX: MEMO_MAX, COURSE_STATUSES: COURSE_STATUSES, STATUS_LABELS: STATUS_LABELS, cleanCfu: cleanCfu,
    parseGrade: parseGrade, formatGrade: formatGrade, shortGrade: shortGrade, findCourse: findCourse, findGrade: findGrade,
    setTheme: setTheme, THEMES: THEMES, widgetPayload: widgetPayload, widgetSignature: widgetSignature, studyRunEnd: studyRunEnd,
    scheduleAdd: scheduleAdd, scheduleUpdate: scheduleUpdate, scheduleSetStatus: scheduleSetStatus, scheduleDelete: scheduleDelete,
    scheduleRestore: scheduleRestore, scheduleList: scheduleList, scheduleSummary: scheduleSummary, findSession: findSession, cleanTime: cleanTime,
    SCHED_KINDS: SCHED_KINDS, SCHED_KIND_LABELS: SCHED_KIND_LABELS, SCHED_STATUSES: SCHED_STATUSES, SCHED_STATUS_LABELS: SCHED_STATUS_LABELS,
    courseAdd: courseAdd, passedWithoutGrade: passedWithoutGrade, setCourseGrade: setCourseGrade, courseUpdate: courseUpdate, courseDelete: courseDelete, courseRestore: courseRestore, courseList: courseList,
    gradeAdd: gradeAdd, gradeUpdate: gradeUpdate, gradeDelete: gradeDelete, gradeRestore: gradeRestore, gradeList: gradeList,
    gradeStats: gradeStats, formatAverage: formatAverage, gradeFor: gradeFor, hourlySeries: hourlySeries,
    examCountdowns: examCountdowns, countdownText: countdownText, formatMonth: formatMonth, formatKeyShort: formatKeyShort, formatKeyLong: formatKeyLong
  };
});
