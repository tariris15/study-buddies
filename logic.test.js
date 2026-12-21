'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./logic.js');

const MIN = 60000;
// Saturday 19 December 2026, 10:00 local time
const T0 = new Date(2026, 11, 19, 10, 0, 0).getTime();

function withTask(title = 'Read chapter 1') {
  const s = L.createState();
  const t = L.addTask(s, title, T0);
  return { s, t };
}

test('formatDuration', () => {
  assert.equal(L.formatDuration(0), '0 min');
  assert.equal(L.formatDuration(30 * 1000), '< 1 min');
  assert.equal(L.formatDuration(45 * MIN), '45 min');
  assert.equal(L.formatDuration(80 * MIN), '1 h 20 min');
  assert.equal(L.formatDuration(120 * MIN), '2 h');
  assert.equal(L.formatDuration(59.9 * MIN), '59 min');
});

test('formatClock and en-GB dates', () => {
  assert.equal(L.formatClock(60 * MIN), '60:00');
  assert.equal(L.formatClock(65 * 1000 + 1), '01:06');
  assert.equal(L.formatClock(0), '00:00');
  assert.equal(L.formatClock(240 * MIN), '4:00:00');
  assert.equal(L.formatDayLong(T0), 'Saturday 19 December 2026');
});

test('add, rename, select; empty titles are ignored', () => {
  const { s, t } = withTask();
  assert.equal(s.selectedId, t.id);
  assert.equal(L.addTask(s, '   ', T0), null);
  const t2 = L.addTask(s, 'Maths', T0);
  assert.equal(s.selectedId, t.id, 'first task stays selected');
  assert.ok(L.renameTask(s, t2.id, '  Maths   set 4 '));
  assert.equal(t2.title, 'Maths set 4');
  assert.ok(L.selectTask(s, t2.id));
  assert.equal(s.selectedId, t2.id);
});

test('default duration: 60 for first pomodoro, 30 afterwards', () => {
  const { s, t } = withTask();
  assert.equal(L.defaultMinutes(s, t.id), 60);
  L.startTimer(s, t.id, null, T0);
  assert.equal(s.timer.durationMs, 60 * MIN);
  L.tick(s, T0 + 60 * MIN);
  assert.equal(L.defaultMinutes(s, t.id), 30);
});

test('custom minutes must be between 1 and 240', () => {
  assert.equal(L.clampMinutes(0), null);
  assert.equal(L.clampMinutes(241), null);
  assert.equal(L.clampMinutes('25'), 25);
  const { s, t } = withTask();
  assert.equal(L.startTimer(s, t.id, 500, T0), false);
  assert.equal(s.timer, null);
});

test('time comes from the clock; paused time does not count', () => {
  const { s, t } = withTask();
  L.startTimer(s, t.id, 30, T0);
  assert.equal(L.elapsedMs(s.timer, T0 + 5 * MIN), 5 * MIN);
  L.pauseTimer(s, T0 + 5 * MIN);
  assert.equal(L.elapsedMs(s.timer, T0 + 50 * MIN), 5 * MIN, 'frozen while paused');
  assert.equal(L.tick(s, T0 + 50 * MIN), null, 'a paused timer never expires');
  L.resumeTimer(s, T0 + 15 * MIN);
  assert.equal(L.elapsedMs(s.timer, T0 + 20 * MIN), 10 * MIN);
  assert.equal(L.remainingMs(s.timer, T0 + 20 * MIN), 20 * MIN);
});

test('time up: records the planned duration and asks the question', () => {
  const { s, t } = withTask();
  L.startTimer(s, t.id, 30, T0);
  assert.equal(L.tick(s, T0 + 29 * MIN), null);
  const ev = L.tick(s, T0 + 30 * MIN);
  assert.equal(ev.type, 'study-end');
  assert.equal(ev.breakKind, 'short', 'auto breaks: a 10 min break starts when the round ends');
  assert.equal(s.timer.mode, 'break');
  assert.equal(t.totalMs, 30 * MIN);
  assert.equal(t.pomodoros, 1);
  assert.deepEqual({ taskId: s.prompt.taskId, round: s.prompt.round }, { taskId: t.id, round: 2 });
});

test('expired while the app was closed: only the planned duration counts', () => {
  const { s, t } = withTask();
  L.startTimer(s, t.id, 25, T0);
  const reloaded = L.parse(L.serialize(s));
  L.tick(reloaded, T0 + 5 * 60 * MIN); // reopened five hours later
  const task = L.findTask(reloaded, t.id);
  assert.equal(task.totalMs, 25 * MIN);
  assert.equal(reloaded.sessions[0].end, T0 + 25 * MIN);
});

test('second round from the prompt, then a break that does not count', () => {
  const { s, t } = withTask();
  L.setAutoBreaks(s, false);
  L.startTimer(s, t.id, 60, T0);
  L.tick(s, T0 + 60 * MIN);
  assert.ok(L.answerAgain(s, L.defaultMinutes(s, t.id), T0 + 61 * MIN));
  assert.equal(s.timer.round, 2);
  assert.equal(s.timer.durationMs, 30 * MIN);
  L.tick(s, T0 + 91 * MIN);
  assert.equal(s.prompt.round, 3);
  assert.ok(L.answerBreak(s, T0 + 92 * MIN));
  assert.equal(s.timer.mode, 'break');
  assert.equal(s.timer.durationMs, 10 * MIN, 'a short break lasts 10 minutes');
  assert.equal(L.tick(s, T0 + 101 * MIN), null);
  assert.equal(L.tick(s, T0 + 102 * MIN).type, 'break-end');
  assert.equal(t.totalMs, 90 * MIN);
  assert.equal(L.totals(s, T0 + 98 * MIN).totalMs, 90 * MIN);
});

test('"Yes, done" completes the task and selects the next one', () => {
  const { s, t } = withTask();
  const t2 = L.addTask(s, 'Maths', T0);
  L.startTimer(s, t.id, 15, T0);
  L.tick(s, T0 + 15 * MIN);
  L.answerDone(s, T0 + 16 * MIN);
  assert.ok(t.done);
  assert.equal(s.prompt, null);
  assert.equal(s.selectedId, t2.id);
  assert.deepEqual(L.doneToday(s, T0 + 20 * MIN).map(x => x.id), [t.id]);
});

test('finished early: only the real time, next task selected, timer not started', () => {
  const { s, t } = withTask();
  const t2 = L.addTask(s, 'Maths', T0);
  L.startTimer(s, t.id, 60, T0);
  L.pauseTimer(s, T0 + 10 * MIN);
  L.resumeTimer(s, T0 + 12 * MIN);
  const ev = L.completeTask(s, t.id, T0 + 22 * MIN);
  assert.ok(ev);
  assert.equal(t.totalMs, 20 * MIN);
  assert.equal(t.pomodoros, 1);
  assert.ok(t.done);
  assert.equal(s.timer, null);
  assert.equal(s.selectedId, t2.id);
});

test('stop round: under 10 s does not count, otherwise the real time counts', () => {
  const { s, t } = withTask();
  L.startTimer(s, t.id, 30, T0);
  assert.equal(L.stopRound(s, T0 + 9000).recorded, false);
  assert.equal(t.pomodoros, 0);
  assert.equal(s.sessions.length, 0);
  L.startTimer(s, t.id, 30, T0 + MIN);
  assert.equal(L.stopRound(s, T0 + 8 * MIN).recorded, true);
  assert.equal(t.totalMs, 7 * MIN);
});

test('the task in progress cannot be deleted; deleted time stays in stats; undo', () => {
  const { s, t } = withTask();
  const t2 = L.addTask(s, 'Maths', T0);
  L.startTimer(s, t.id, 30, T0);
  assert.equal(L.deleteTask(s, t.id, T0 + MIN), false);
  assert.equal(L.selectTask(s, t2.id), false, 'cannot switch task during a round');
  L.tick(s, T0 + 30 * MIN);
  s.prompt = null;
  assert.ok(L.deleteTask(s, t.id, T0 + 31 * MIN));
  assert.equal(L.openTasks(s).length, 1);
  assert.equal(L.totals(s, T0 + 32 * MIN).totalMs, 30 * MIN);
  assert.equal(L.perTask(s, T0 + 32 * MIN)[0].deleted, true);
  assert.ok(L.undoDelete(s, t.id));
  assert.equal(L.openTasks(s).length, 2);
});

test('reopen a completed task', () => {
  const { s, t } = withTask();
  L.completeTask(s, t.id, T0);
  assert.equal(s.selectedId, null);
  assert.ok(L.reopenTask(s, t.id));
  assert.equal(t.done, false);
  assert.equal(s.selectedId, t.id);
});

test('week starts on Monday; daily series and per-day breakdown', () => {
  assert.equal(L.dayKey(L.weekStart(T0)), '2026-12-14');
  const { s, t } = withTask();
  L.startTimer(s, t.id, 30, L.addDays(T0, -6) + 9 * 3600000); // Sunday 13 Dec: last week
  L.tick(s, L.addDays(T0, -6) + 10 * 3600000);
  s.prompt = null;
  L.startTimer(s, t.id, 45, L.addDays(T0, -2) + 9 * 3600000); // Thursday
  L.tick(s, L.addDays(T0, -2) + 10 * 3600000);
  s.prompt = null;
  L.startTimer(s, t.id, 15, T0);
  L.tick(s, T0 + 15 * MIN);
  const tot = L.totals(s, T0 + 20 * MIN);
  assert.equal(tot.totalMs, 90 * MIN);
  assert.equal(tot.weekMs, 60 * MIN);
  assert.equal(tot.todayMs, 15 * MIN);
  assert.equal(tot.pomodoros, 3);
  const series = L.dailySeries(s, 7, T0);
  assert.equal(series.length, 7);
  assert.equal(series[0].ms, 30 * MIN);
  assert.equal(series[6].ms, 15 * MIN);
  assert.equal(L.dailySeries(s, 30, T0).length, 30);
  const day = L.dayBreakdown(s, L.addDays(T0, -2), T0);
  assert.equal(day.tasks[0].segments.length, 1);
  assert.equal(day.totalMs, 45 * MIN);
  assert.equal(L.perDay(s, T0)[0].key, '2026-12-19');
});

test('running round counts live in totals but not as a pomodoro', () => {
  const { s, t } = withTask();
  L.startTimer(s, t.id, 30, T0);
  const tot = L.totals(s, T0 + 10 * MIN);
  assert.equal(tot.todayMs, 10 * MIN);
  assert.equal(tot.pomodoros, 0);
  const day = L.dayBreakdown(s, T0, T0 + 10 * MIN);
  assert.equal(day.tasks[0].segments[0].live, true);
});

test('state round-trips and survives garbage', () => {
  const { s } = withTask();
  s.settings.character = 'trex';
  const back = L.parse(L.serialize(s));
  assert.deepEqual(back, s);
  assert.deepEqual(L.parse('not json'), L.createState());
  assert.equal(L.parse('{"settings":{"character":"dragon"}}').settings.character, 'both');
  // the Siri & Giulia pair is kept too
  assert.equal(L.parse('{"settings":{"character":"lab"}}').settings.character, 'lab');
});

test('demo data is plausible', () => {
  const s = L.seedDemo(T0);
  assert.ok(s.tasks.length >= 5);
  assert.ok(s.sessions.length > 10);
  assert.ok(L.todayPomodoros(s, T0) >= 2);
  assert.ok(L.doneToday(s, T0).length >= 1);
  assert.ok(s.sessions.every(x => x.end <= T0));
  const sum = s.tasks.reduce((a, t) => a + t.totalMs, 0);
  assert.equal(sum, L.totals(s, T0).totalMs);
});

/* ---------------- study plan ---------------- */

test('plan: add with date, reviews after 1, 3, 6 and 9 days by default', () => {
  const s = L.createState();
  assert.deepEqual(s.plan.intervals, [1, 3, 6, 9]);
  assert.equal(L.planAdd(s, '2026-12-19', '  ', T0), null);
  assert.equal(L.planAdd(s, '2026-02-30', 'Bad date', T0), null);
  const e = L.planAdd(s, '2026-12-19', 'Photosynthesis', T0);
  const r = L.reviewsForEntry(s, e, '2026-12-19');
  assert.deepEqual(r.map(x => x.date), ['2026-12-20', '2026-12-22', '2026-12-25', '2026-12-28']);
  assert.deepEqual(r.map(x => x.status), ['upcoming', 'upcoming', 'upcoming', 'upcoming']);
});

test('plan: statuses, ticking a review, summary and ordering', () => {
  const s = L.createState();
  const old = L.planAdd(s, '2026-12-13', 'Cells', T0);     // reviews 14, 16, 19, 22
  L.planAdd(s, '2026-12-18', 'Bonds', T0);                  // reviews 19, 21, 24, 27
  const sched = L.reviewSchedule(s, T0);
  assert.deepEqual(sched[0].reviews.map(x => x.status), ['overdue', 'overdue', 'today', 'upcoming']);
  assert.deepEqual(L.reviewSummary(s, T0), { today: 2, overdue: 2, upcoming: 4 });
  assert.ok(L.toggleReview(s, old.id, 1, true));
  assert.ok(L.toggleReview(s, old.id, 3, true));
  assert.equal(L.toggleReview(s, old.id, 2, true), false, 'not a configured interval');
  assert.equal(L.reviewSchedule(s, T0).find(r => r.entry.id === old.id).doneCount, 2);
  [6, 9].forEach(o => L.toggleReview(s, old.id, o, true));
  const after = L.reviewSchedule(s, T0);
  assert.equal(after[after.length - 1].entry.id, old.id, 'completed topics go last');
  assert.equal(after[after.length - 1].complete, true);
});

test('plan: custom intervals are cleaned, ticks follow the interval', () => {
  const s = L.createState();
  const e = L.planAdd(s, '2026-12-01', 'Verbs', T0);
  L.toggleReview(s, e.id, 3, true);
  assert.equal(L.setIntervals(s, []), false);
  assert.equal(L.setIntervals(s, ['14', 2, 2, 0, 400, 'x', 3]), true);
  assert.deepEqual(s.plan.intervals, [2, 3, 14]);
  const r = L.reviewsForEntry(s, e, '2026-12-19');
  assert.deepEqual(r.map(x => [x.date, x.done]), [['2026-12-03', false], ['2026-12-04', true], ['2026-12-15', false]]);
  assert.equal(L.sanitizeIntervals([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).length, L.MAX_INTERVALS);
});

test('plan: edit, delete with undo, and the month calendar', () => {
  const s = L.createState();
  const e = L.planAdd(s, '2026-12-18', 'Bonds', T0);
  const cal = L.calendarMonth(s, 2026, 11, T0);
  assert.equal(cal.title, 'December 2026');
  assert.equal(cal.weeks.length, 5);
  assert.equal(cal.weeks[0][0].key, '2026-11-30', 'weeks start on Monday');
  const day = key => cal.weeks.flat().find(d => d.key === key);
  assert.equal(day('2026-12-18').studied[0].topic, 'Bonds');
  assert.equal(day('2026-12-19').reviews[0].n, 1);
  assert.equal(day('2026-12-19').isToday, true);
  assert.ok(L.planUpdate(s, e.id, '2026-12-17', 'Chemical bonds'));
  assert.equal(L.dayItems(s, '2026-12-18', T0).reviews[0].topic, 'Chemical bonds');
  assert.ok(L.planDelete(s, e.id));
  assert.equal(L.planEntries(s).length, 0);
  assert.equal(L.dayItems(s, '2026-12-18', T0).reviews.length, 0);
  assert.ok(L.planRestore(s, e.id));
  assert.equal(L.planEntries(s).length, 1);
  const back = L.parse(L.serialize(s));
  assert.deepEqual(back.plan, s.plan);
});

test('plan: demo data has due and completed reviews', () => {
  const s = L.seedDemo(T0);
  const sum = L.reviewSummary(s, T0);
  assert.ok(sum.today >= 1 && sum.overdue >= 1);
  assert.ok(L.reviewSchedule(s, T0).some(r => r.complete));
});

/* ---------------- far-away dates and exams ---------------- */

test('dates keep going: 2030 and beyond, leap years, year changes', () => {
  const s = L.createState();
  for (const d of ['2030-06-15', '2045-12-31', '2099-12-31', '2028-02-29', '9999-12-31']) assert.ok(L.isDateKey(d), d);
  for (const d of ['2100-02-29', '2027-02-29', '12026-01-01', '1969-12-31', '2030-13-01']) assert.equal(L.isDateKey(d), false, d);
  const e = L.planAdd(s, '2099-12-31', 'Far away', T0);
  assert.deepEqual(L.reviewsForEntry(s, e, '2026-12-19').map(r => r.date), ['2100-01-01', '2100-01-03', '2100-01-06', '2100-01-09']);
  assert.equal(L.calendarMonth(s, 2030, 0, T0).title, 'January 2030');
  assert.equal(L.calendarMonth(s, 2027, 1, T0).weeks.length, 4);
  const feb2028 = L.calendarMonth(s, 2028, 1, T0).weeks.flat().filter(d => d.inMonth);
  assert.equal(feb2028.length, 29);
  const jan2100 = L.calendarMonth(s, 2100, 0, T0).weeks.flat();
  assert.equal(jan2100.find(d => d.key === '2100-01-03').reviews[0].topic, 'Far away');
  assert.equal(L.daysBetween('2026-12-19', '2030-12-19'), 1461);
});

test('exams: countdown in days, order, edit, delete with undo, on the calendar', () => {
  const s = L.createState();
  assert.equal(L.examAdd(s, '', '2027-01-20', T0), null);
  assert.equal(L.examAdd(s, 'Bio', 'soon', T0), null);
  const bio = L.examAdd(s, 'Biology', '2027-01-20', T0);
  L.examAdd(s, 'Maths', '2026-12-20', T0);
  L.examAdd(s, 'History', '2026-12-10', T0);
  L.examAdd(s, 'Physics', '2030-06-01', T0);
  L.examAdd(s, 'Today', '2026-12-19', T0);
  const c = L.examCountdowns(s, T0);
  assert.deepEqual(c.map(x => [x.exam.name, x.daysLeft]), [['Today', 0], ['Maths', 1], ['Biology', 32], ['Physics', 1260], ['History', -9]]);
  assert.deepEqual(c.map(x => L.countdownText(x.daysLeft)), ['Exam today', '1 day left', '32 days left', '1260 days left', '9 days ago']);
  const later = new Date(2026, 11, 21, 23, 30).getTime(); // counts calendar days, not hours
  assert.equal(L.examCountdowns(s, later).find(x => x.exam.id === bio.id).daysLeft, 30);
  assert.ok(L.examUpdate(s, bio.id, 'Biology II', '2027-01-25'));
  assert.equal(L.dayItems(s, '2027-01-25', T0).exams[0].exam.name, 'Biology II');
  assert.equal(L.calendarMonth(s, 2030, 5, T0).weeks.flat().find(d => d.key === '2030-06-01').exams.length, 1);
  assert.ok(L.examDelete(s, bio.id));
  assert.equal(L.examCountdowns(s, T0).length, 4);
  assert.ok(L.examRestore(s, bio.id));
  assert.deepEqual(L.parse(L.serialize(s)).plan.exams, s.plan.exams);
});

/* ---------------- breaks and countdown ---------------- */

test('auto breaks: 10 min after each pomodoro, 20 min after the 4th, then it starts again', () => {
  const { s, t } = withTask();
  const kinds = [];
  let now = T0;
  for (let i = 0; i < 5; i++) {
    L.startTimer(s, t.id, 25, now);
    assert.equal(L.tick(s, now + 24 * MIN), null, 'nothing happens during the round');
    const ev = L.tick(s, now + 25 * MIN);
    kinds.push(ev.breakKind);
    assert.equal(s.timer.mode, 'break');
    assert.ok(s.prompt, 'the question stays next to the break');
    now += 25 * MIN + s.timer.durationMs;
    assert.equal(L.tick(s, now).type, 'break-end');
    assert.equal(s.timer, null, 'after the break you start the next round yourself');
  }
  assert.deepEqual(kinds, ['short', 'short', 'short', 'long', 'short']);
  assert.equal(t.totalMs, 125 * MIN, 'breaks never count as study');
});

test('a countdown runs without breaks and gets its break when it ends', () => {
  const s0 = L.createState();
  L.startCountdown(s0, 300, T0);
  assert.equal(s0.timer.taskId, L.GENERAL_ID, 'no task: general study');
  const s = L.parse(L.serialize(s0));
  assert.equal(L.tick(s, T0 + 299 * MIN), null, 'no break in the middle');
  assert.equal(L.nextEventAt(s), T0 + 300 * MIN);
  const ev = L.tick(s, T0 + 305 * MIN);
  assert.deepEqual(ev.all.map(e => e.type), ['countdown-end']);
  assert.equal(ev.breakKind, 'short');
  assert.equal(s.timer.mode, 'break');
  assert.equal(s.finished.studiedMs, 300 * MIN, 'the finished message stays during the break');
  assert.equal(L.totals(s, T0 + 305 * MIN).totalMs, 300 * MIN);
  assert.equal(L.totals(s, T0 + 305 * MIN).pomodoros, 0, 'countdown time is not counted as pomodoros');
  assert.equal(L.perTask(s, T0 + 305 * MIN)[0].title, 'General study');
  // app closed all evening: the break ended too
  const ev2 = L.tick(s, T0 + 600 * MIN);
  assert.equal(ev2.type, 'break-end');
  assert.equal(s.timer, null);
  assert.ok(L.dismissFinished(s));
  assert.ok(L.startCountdown(s, 120, T0 + 601 * MIN), 'a new countdown can start');
});

test('auto breaks off: nothing starts by itself, the break is offered', () => {
  const { s, t } = withTask();
  L.setAutoBreaks(s, false);
  L.startTimer(s, t.id, 30, T0);
  const ev = L.tick(s, T0 + 30 * MIN);
  assert.equal(ev.breakKind, undefined);
  assert.equal(s.timer, null);
  assert.equal(L.suggestedBreak(s), 'short');
  assert.ok(L.answerBreak(s, T0 + 31 * MIN));
  assert.equal(s.timer.durationMs, 10 * MIN);
  const c = L.createState();
  L.setAutoBreaks(c, false);
  L.startCountdown(c, 60, T0);
  L.tick(c, T0 + 60 * MIN);
  assert.equal(c.timer, null);
  assert.equal(c.finished.studiedMs, 60 * MIN);
});

test('countdown: pause, resume, finish early adds the real time', () => {
  const { s, t } = withTask();
  L.startCountdown(s, 300, T0);
  assert.equal(s.timer.taskId, t.id);
  L.pauseTimer(s, T0 + 20 * MIN);
  assert.equal(L.tick(s, T0 + 3 * 60 * MIN), null, 'a paused countdown never expires');
  L.resumeTimer(s, T0 + 25 * MIN);
  const res = L.stopRound(s, T0 + 45 * MIN);
  assert.equal(res.ms, 40 * MIN);
  assert.equal(res.kind, 'countdown');
  assert.equal(t.totalMs, 40 * MIN);
  assert.equal(t.pomodoros, 0);
  assert.equal(s.timer, null);
  assert.equal(s.finished, null, 'finishing early is not the countdown running out');
});

test('countdown: switch task and "Task done" split the time, the countdown keeps going', () => {
  const { s, t } = withTask();
  const t2 = L.addTask(s, 'Maths', T0);
  L.startCountdown(s, 240, T0);
  assert.ok(L.canSelect(s, t2.id), 'switching task is allowed in a countdown');
  assert.ok(L.selectTask(s, t2.id, T0 + 30 * MIN));
  assert.equal(t.totalMs, 30 * MIN);
  assert.equal(s.timer.taskId, t2.id);
  assert.ok(L.completeTask(s, t2.id, T0 + 50 * MIN));
  assert.ok(t2.done);
  assert.equal(t2.totalMs, 20 * MIN);
  assert.equal(s.timer.taskId, t.id, 'continues with the next open task');
  assert.equal(L.countdownStudied(s.timer, T0 + 55 * MIN), 55 * MIN);
  assert.equal(L.remainingMs(s.timer, T0 + 55 * MIN), 185 * MIN);
  assert.equal(L.totals(s, T0 + 55 * MIN).totalMs, 55 * MIN);
});

test('manual breaks: 10 or 20 min whenever you like; the running timer waits and then resumes', () => {
  const s = L.createState();
  L.startCountdown(s, 120, T0);
  assert.ok(L.startBreak(s, T0 + 30 * MIN, 'long'));
  assert.equal(s.timer.durationMs, 20 * MIN);
  assert.equal(s.timer.resume.kind, 'countdown');
  assert.equal(L.parse(L.serialize(s)).timer.resume.kind, 'countdown', 'a held countdown survives a reload');
  assert.ok(L.endBreak(s, T0 + 40 * MIN), 'ending early');
  assert.equal(s.timer.mode, 'study');
  assert.equal(L.countdownStudied(s.timer, T0 + 50 * MIN), 40 * MIN);
  assert.equal(L.stopRound(s, T0 + 50 * MIN).ms, 40 * MIN);
});

test('the long break resets the count; resting 20 min on your own does too', () => {
  const { s, t } = withTask();
  L.setAutoBreaks(s, false);
  let now = T0;
  for (let i = 0; i < 3; i++) { L.startTimer(s, t.id, 25, now); L.tick(s, now + 25 * MIN); now += 26 * MIN; }
  assert.equal(L.breakInfo(s).rounds, 3);
  assert.equal(L.breakInfo(s).nextKind, 'long', 'the next round ends with the long break');
  L.startTimer(s, t.id, 25, now + 25 * MIN);   // 25 min away first
  assert.equal(L.breakInfo(s).rounds, 0);
  L.tick(s, now + 50 * MIN);
  assert.equal(L.suggestedBreak(s), 'short');
});

/* ---------------- my exams, grades, memo, hours ---------------- */

test('grades: arithmetic and weighted average, 30 cum laude, pass/fail exams', () => {
  const s = L.createState();
  assert.deepEqual(L.parseGrade('30 e lode'), { grade: 30, honours: true, pass: false });
  assert.deepEqual(L.parseGrade('30L'), { grade: 30, honours: true, pass: false });
  assert.equal(L.parseGrade('28L'), null);
  assert.equal(L.parseGrade('17'), null);
  assert.equal(L.parseGrade('31'), null);
  assert.equal(L.parseGrade('idoneo').pass, true);
  assert.equal(L.gradeAdd(s, { name: 'X', cfu: 0, grade: '28' }, T0), null, 'CFU are needed');
  L.gradeAdd(s, { name: 'Chemistry', cfu: 6, grade: '27' }, T0);
  L.gradeAdd(s, { name: 'History', cfu: 9, grade: '30L' }, T0);
  L.gradeAdd(s, { name: 'Physics', cfu: 12, grade: '24' }, T0);
  L.gradeAdd(s, { name: 'English B2', cfu: 3, grade: 'pass' }, T0);
  const st = L.gradeStats(s);
  assert.equal(st.exams, 4);
  assert.equal(st.cfu, 30);
  assert.equal(L.formatAverage(st.arithmetic), '27.00');            // (27 + 30 + 24) / 3
  assert.equal(L.formatAverage(st.weighted), '26.67');              // (162 + 270 + 288) / 27
  assert.equal(L.formatAverage(st.base110), '97.78');
  assert.equal(st.honours, 1);
  const g = L.gradeList(s).find(x => x.name === 'Physics');
  assert.ok(L.gradeDelete(s, g.id));
  assert.equal(L.formatAverage(L.gradeStats(s).weighted), '28.80');
  assert.ok(L.gradeRestore(s, g.id));
  assert.equal(L.gradeStats(s).exams, 4);
  assert.equal(L.formatAverage(L.gradeStats(L.createState()).weighted), '\u2013');
});

test('exam programme list: order, days left, passed when a grade is added', () => {
  const s = L.createState();
  const today = L.dayKey(T0);
  const bio = L.courseAdd(s, { name: 'Biology', cfu: 9, date: L.addDaysKey(today, 30), programme: 'Cells' }, T0);
  L.courseAdd(s, { name: 'Maths', cfu: '12', date: L.addDaysKey(today, 10) }, T0);
  L.courseAdd(s, { name: 'Organic chemistry' }, T0);
  assert.equal(L.courseAdd(s, { name: '  ' }, T0), null);
  let list = L.courseList(s, T0);
  assert.deepEqual(list.map(c => c.name), ['Maths', 'Biology', 'Organic chemistry']);
  assert.equal(list[0].daysLeft, 10);
  L.gradeAdd(s, { name: 'maths', cfu: 12, grade: '29' }, T0);
  list = L.courseList(s, T0);
  assert.equal(list[2].name, 'Maths');
  assert.equal(list[2].status, 'passed');
  assert.equal(L.shortGrade(list[2].grade), '29');
  assert.ok(L.courseUpdate(s, bio.id, { status: 'studying', cfu: '7.5', date: '' }));
  assert.equal(L.findCourse(s, bio.id).cfu, 7.5);
  assert.deepEqual(L.courseList(s, T0).map(c => c.name), ['Biology', 'Organic chemistry', 'Maths'], 'no date: in the order added');
  assert.ok(L.courseDelete(s, bio.id));
  assert.equal(L.courseList(s, T0).length, 2);
  assert.ok(L.courseRestore(s, bio.id));
  const back = L.parse(L.serialize(s));
  assert.equal(back.career.courses.length, 3);
  assert.equal(back.career.grades[0].grade, 29);
});

test('memo and study time per hour of the day', () => {
  const { s, t } = withTask();
  L.setMemo(s, 'Internship: 11 Jan - 5 Feb');
  assert.equal(L.parse(L.serialize(s)).plan.memo, 'Internship: 11 Jan - 5 Feb');
  assert.equal(L.setMemo(s, 'x'.repeat(9000)) && s.plan.memo.length, L.MEMO_MAX);
  L.startTimer(s, t.id, 60, T0 + 30 * MIN);   // 10:30 to 11:30
  const hours = L.hourlySeries(s, T0, T0 + 50 * MIN);
  assert.equal(hours.length, 24);
  assert.equal(hours[10].ms, 20 * MIN, 'the round in progress counts live');
  L.tick(s, T0 + 90 * MIN);
  const h2 = L.hourlySeries(s, T0, T0 + 120 * MIN);
  assert.equal(h2[10].ms, 30 * MIN);
  assert.equal(h2[11].ms, 30 * MIN);
  assert.equal(h2.reduce((a, x) => a + x.ms, 0), 60 * MIN);
});

test('a grade written on a passed exam counts in the averages', () => {
  const s = L.createState();
  // added straight as passed, with its result
  const a = L.courseAdd(s, { name: 'Anatomy', cfu: 9, status: 'passed', grade: '28', date: '2026-06-20' }, T0);
  assert.equal(L.gradeList(s).length, 1);
  let st = L.gradeStats(s);
  assert.equal(st.weighted, 28);
  assert.equal(st.cfu, 9);
  assert.equal(L.gradeList(s)[0].date, '2026-06-20');
  // marked as passed later, by editing it
  const b = L.courseAdd(s, { name: 'Genetics', cfu: 6, status: 'studying' }, T0 + 1);
  assert.deepEqual(L.passedWithoutGrade(s), []);
  L.courseUpdate(s, b.id, { status: 'passed' }, T0 + 2);
  assert.deepEqual(L.passedWithoutGrade(s).map(c => c.name), ['Genetics']);
  L.courseUpdate(s, b.id, { status: 'passed', grade: '30L/30' }, T0 + 3);
  assert.deepEqual(L.passedWithoutGrade(s), []);
  st = L.gradeStats(s);
  assert.equal(st.exams, 2);
  assert.equal(L.formatAverage(st.weighted), '28.80'); // (28*9 + 30*6) / 15
  assert.equal(L.formatAverage(st.arithmetic), '29.00');
  // editing the grade again updates the same entry, renaming keeps it attached
  L.courseUpdate(s, a.id, { name: 'Human anatomy', cfu: 12, grade: '27/30' }, T0 + 4);
  const g = L.gradeFor(s, 'Human anatomy');
  assert.equal(g.grade, 27);
  assert.equal(g.cfu, 12);
  assert.equal(L.gradeList(s).length, 2);
  // a grade needs CFU; text that is not a grade changes nothing
  const c = L.courseAdd(s, { name: 'Ethics', status: 'passed', grade: '25' }, T0 + 5);
  assert.equal(L.gradeFor(s, 'Ethics'), null);
  L.courseUpdate(s, c.id, { cfu: 3, grade: 'great' }, T0 + 6);
  assert.equal(L.gradeFor(s, 'Ethics'), null);
  L.courseUpdate(s, c.id, { grade: '25' }, T0 + 7);
  assert.equal(L.gradeFor(s, 'Ethics').grade, 25);
  // not passed: a grade field is ignored
  L.courseAdd(s, { name: 'Logic', cfu: 6, status: 'todo', grade: '30' }, T0 + 8);
  assert.equal(L.gradeFor(s, 'Logic'), null);
  assert.deepEqual(L.parseGrade('28/30'), { grade: 28, honours: false, pass: false });
  assert.deepEqual(L.parseGrade('30 e lode/30'), { grade: 30, honours: true, pass: false });
});

test('exam schedule: dates, booking deadlines, filters and status', () => {
  const s = L.createState();
  const today = L.dayKey(T0);
  assert.equal(L.scheduleAdd(s, { name: 'Maths', date: '' }, T0), null, 'a date is needed');
  assert.equal(L.scheduleAdd(s, { name: ' ', date: today }, T0), null, 'a name is needed');
  const a = L.scheduleAdd(s, { name: 'Maths', date: L.addDaysKey(today, 20), time: '9.30', kind: 'written', bookBy: L.addDaysKey(today, 5) }, T0);
  assert.equal(a.time, '09:30');
  assert.equal(a.status, 'planned');
  const b = L.scheduleAdd(s, { name: 'Maths', date: L.addDaysKey(today, 20), time: '08:00', kind: 'oral', status: 'booked' }, T0 + 1);
  const c = L.scheduleAdd(s, { name: 'Physics', date: L.addDaysKey(today, -10), status: 'done' }, T0 + 2);
  L.scheduleAdd(s, { name: 'Logic', date: L.addDaysKey(today, 3), time: '25:00', kind: 'nope' }, T0 + 3);
  const up = L.scheduleList(s, T0, 'upcoming');
  assert.deepEqual(up.map(x => x.name + ' ' + x.time), ['Logic ', 'Maths 08:00', 'Maths 09:30']);
  assert.equal(up[0].kind, 'written');
  assert.equal(up[2].daysLeft, 20);
  assert.equal(up[2].bookDaysLeft, 5);
  assert.deepEqual(L.scheduleList(s, T0, 'past').map(x => x.id), [c.id]);
  assert.equal(L.scheduleList(s, T0, 'all').length, 4);
  let sum = L.scheduleSummary(s, T0);
  assert.equal(sum.upcoming, 3);
  assert.equal(sum.past, 1);
  assert.equal(sum.booked, 1);
  assert.equal(sum.toBook, 1);
  assert.equal(sum.next.name, 'Logic');
  assert.ok(L.scheduleSetStatus(s, a.id, 'booked'));
  assert.equal(L.scheduleSetStatus(s, a.id, 'booked'), false);
  assert.equal(L.scheduleSummary(s, T0).toBook, 0);
  assert.ok(L.scheduleUpdate(s, b.id, { date: L.addDaysKey(today, 1), notes: '  Room   4 ' }));
  assert.equal(L.findSession(s, b.id).notes, 'Room 4');
  assert.equal(L.scheduleUpdate(s, b.id, { date: 'x' }), false);
  assert.ok(L.scheduleDelete(s, b.id));
  assert.equal(L.scheduleList(s, T0, 'all').length, 3);
  assert.ok(L.scheduleRestore(s, b.id));
  // survives a save and reload
  const r = L.parse(L.serialize(s));
  assert.equal(L.scheduleList(r, T0, 'all').length, 4);
  assert.equal(L.findSession(r, b.id).notes, 'Room 4');
});

test('appearance: automatic, light or dark, saved with the other settings', () => {
  const s = L.createState();
  assert.equal(s.settings.theme, 'system');
  assert.equal(s.settings.notify, false);
  assert.ok(L.setTheme(s, 'dark'));
  assert.equal(L.setTheme(s, 'dark'), false);
  assert.equal(L.setTheme(s, 'purple'), false);
  s.settings.notify = true;
  const r = L.parse(L.serialize(s));
  assert.equal(r.settings.theme, 'dark');
  assert.equal(r.settings.notify, true);
  assert.equal(L.normalize({ settings: { theme: 'neon' } }).settings.theme, 'system');
});

test('widget: today in seconds, live end of the timer, week and hours, quiet signature', () => {
  const s = L.createState();
  const t = L.addTask(s, 'Physics', T0);
  L.startTimer(s, t.id, 25, T0);
  const p = L.widgetPayload(s, T0 + 10 * MIN);
  assert.equal(p.day, L.dayKey(T0));
  assert.equal(p.today, 600);
  assert.equal(p.run, T0 + 25 * MIN);
  assert.equal(p.week.length, 7);
  assert.equal(p.week[6], 10);
  assert.equal(p.hours.length, 24);
  assert.equal(p.hours.reduce((a, b) => a + b, 0), 10);
  assert.ok(!('title' in p) && !JSON.stringify(p).includes('Physics'), 'no task names');
  // the signature does not change while the timer simply runs
  assert.equal(L.widgetSignature(s, T0 + 10 * MIN), L.widgetSignature(s, T0 + 12 * MIN));
  const running = L.widgetSignature(s, T0 + 12 * MIN);
  L.pauseTimer(s, T0 + 12 * MIN);
  assert.notEqual(L.widgetSignature(s, T0 + 13 * MIN), running);
  assert.equal(L.widgetPayload(s, T0 + 13 * MIN).run, 0);
  assert.equal(L.widgetPayload(s, T0 + 13 * MIN).today, 720);
  L.resumeTimer(s, T0 + 20 * MIN);
  assert.equal(L.widgetPayload(s, T0 + 20 * MIN).run, T0 + 33 * MIN);
  L.tick(s, T0 + 34 * MIN);
  const done = L.widgetPayload(s, T0 + 34 * MIN);
  assert.equal(done.run, 0);
  assert.equal(done.today, 1500);
  assert.equal(done.pomos, 1);
  assert.ok(JSON.stringify(done).length < 1000);
});
