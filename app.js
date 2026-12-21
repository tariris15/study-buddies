/* app.js — DOM, storage and timing for Study Buddies. */
(function () {
  'use strict';

  var L = window.PomoLogic;
  var F = window.Figures;
  var DEMO = /[?&]demo(=|&|$)/.test(location.search);
  var KEY = DEMO ? 'studyBuddies.demo.v1' : 'studyBuddies.v1';
  var APP_NAME = 'Study Buddies';

  /* ---------------- storage (re-read before every change) ---------------- */

  var memoryCopy = null;
  function readRaw() {
    try { return localStorage.getItem(KEY); } catch (e) { return memoryCopy; }
  }
  function writeRaw(v) {
    memoryCopy = v;
    try { localStorage.setItem(KEY, v); } catch (e) { /* private mode: keep in memory */ }
  }
  function load() {
    var raw = readRaw();
    if (raw == null) {
      var fresh = DEMO ? L.seedDemo(Date.now()) : L.createState();
      writeRaw(L.serialize(fresh));
      return fresh;
    }
    return L.parse(raw);
  }

  var state = load();

  // Every change: read the saved state again, catch up the timer, apply, save, render.
  function mutate(fn) {
    var now = Date.now();
    state = load();
    var ev = L.tick(state, now);
    var result = fn ? fn(state, now) : undefined;
    L.ensureSelection(state);
    writeRaw(L.serialize(state));
    if (ev) handleTimerEvent(ev, now);
    renderAll();
    return result;
  }

  /* ---------------- UI-only state ---------------- */

  var ui = {
    viewDay: L.dayStart(Date.now()),
    chartDays: 7,
    choice: null,          // { taskId, minutes } chosen by the user
    cdChoice: null,        // countdown length in minutes chosen by the user
    courseEditId: null,
    schedEditId: null,
    schedFilter: 'upcoming',
    gradeEditId: null,
    memoTimer: null,
    clockKey: '',
    editingId: null,
    cheerUntil: 0,
    undoFn: null,
    calYear: new Date().getFullYear(),
    calMonthIdx: new Date().getMonth(),
    calSelected: L.dayKey(Date.now()),
    planEditingId: null,
    examEditingId: null,
    showCompleted: false,
    toastTimer: null,
    builtChar: null,
    lastAcorns: -1,
    sigs: {},
    today: L.dayKey(Date.now()),
    tipIndex: -1
  };

  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  ['scene', 'stage', 'stageText', 'sceneStatus', 'timerBlock', 'timerTask', 'timerDigits', 'timerMeta', 'durations',
   'customMin', 'startBtn', 'doneBtn', 'pauseBtn', 'stopBtn', 'endBreakBtn', 'prompt', 'promptText', 'yesDoneBtn',
   'againBtn', 'breakBtn', 'addForm', 'newTask', 'taskList', 'tasksEmpty', 'doneList', 'doneEmpty', 'prevDay',
   'nextDay', 'todayBtn', 'dayLabel', 'dayTotal', 'studyList', 'studyEmpty', 'todayCard', 'bigTotal', 'totalSub',
   'kToday', 'kWeek', 'chart', 'chartAxis', 'chartTip', 'perTaskBody', 'perDayBody', 'toast', 'toastText', 'undoBtn',
   'announcer', 'soundBtn', 'resetDemo', 'demoBadge', 'brandIcon', 'todayTitle',
   'skipLink', 'tabTimer', 'planBadge', 'pomodoroView', 'planView', 'planHeading', 'planForm', 'planDate', 'planTopic',
   'planMsg', 'topicSuggestions', 'planBody', 'planEmpty', 'logCount', 'reviewSummary', 'intervalList', 'addInterval',
   'resetIntervals', 'intervalMsg', 'showCompleted', 'reviewBody', 'reviewEmpty', 'prevMonth', 'thisMonth', 'nextMonth',
   'calMonth', 'calHead', 'calBody', 'detailTitle', 'detailList', 'detailEmpty', 'logOnDay',
   'examForm', 'examName', 'examDate', 'examMsg', 'examList', 'examEmpty', 'examCount', 'calMonthSel', 'calYearInput', 'calGo',
   'settingsBtn', 'settingsDialog', 'setClose', 'setSound', 'setNotify', 'setNotifyNote', 'setWidget', 'setWidgetStatus',
   'dayDialog', 'dlgPrev', 'dlgNext', 'dlgClose', 'dlgKicker', 'dlgTitle', 'dlgSummary', 'dlgExamsBox', 'dlgExams',
   'dlgReviewsBox', 'dlgReviews', 'dlgStudiedBox', 'dlgStudied', 'dlgEmpty', 'dlgForm', 'dlgTopic',
   'kindSwitch', 'cdDurations', 'cdHours', 'cdMins', 'cdCustom', 'finished', 'finishedText', 'newCdBtn',
   'autoBreakBtn', 'breaksNext', 'hourPips', 'breakActions', 'shortBreakBtn', 'longBreakBtn',
   'nowClock', 'nowTime', 'nowDate', 'cdBreakBtn', 'memoText', 'memoSaved', 'examsView', 'examsHeading', 'chartTitle',
   'courseForm', 'courseName', 'courseCfu', 'courseDate', 'courseStatus', 'courseProg', 'courseSubmit', 'courseCancel',
   'courseMsg', 'courseBody', 'courseEmpty', 'courseSum', 'gradesFolder', 'gradeCount', 'gsWeighted', 'gsArith', 'gsCfu',
   'gsExams', 'gsBase', 'gradeForm', 'gradeName', 'gradeValue', 'gradeCfu', 'gradeDate', 'gradeSubmit', 'gradeCancel',
   'gradeMsg', 'courseSuggestions', 'gradeBody', 'gradeEmpty', 'courseGrade', 'courseGradeField', 'gradeMissing', 'missingList',
   'schedSum', 'schedNext', 'schedForm', 'schedName', 'schedDate', 'schedTime', 'schedKind', 'schedBookBy', 'schedStatus', 'schedNotes',
   'schedSubmit', 'schedCancel', 'schedMsg', 'schedSuggestions', 'schedCountUp', 'schedCountPast', 'schedBody', 'schedEmpty'
  ].forEach(function (id) { el[id] = $(id); });

  var ICON_EDIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function h(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function quote(title) { return '\u201C' + title + '\u201D'; }

  function announce(text) {
    el.announcer.textContent = '';
    setTimeout(function () { el.announcer.textContent = text; }, 30);
  }

  /* ---------------- sound ---------------- */

  var actx = null;
  function unlockAudio() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { actx = new AC(); } catch (e) { actx = null; } }
    }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  document.addEventListener('pointerdown', unlockAudio, true);
  document.addEventListener('keydown', unlockAudio, true);

  function chime(kind) {
    if (!state.settings.sound || !actx) return;
    var notes = kind === 'end' ? [659.3, 784, 987.8, 1318.5] : [784, 659.3];
    var t0 = actx.currentTime + 0.02;
    notes.forEach(function (f, i) {
      var osc = actx.createOscillator();
      var g = actx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      var t = t0 + i * 0.18;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      osc.connect(g).connect(actx.destination);
      osc.start(t);
      osc.stop(t + 0.75);
    });
  }

  /* ---------------- timer events ---------------- */

  function cheer(now) { ui.cheerUntil = now + 4000; }

  function breakWords(kind) { return kind === 'long' ? '20 minute long break' : '10 minute break'; }

  function eventText(ev) {
    if (ev.type === 'study-end') {
      var t = L.findTask(state, ev.taskId);
      return 'Time\u2019s up' + (t ? ' for ' + t.title : '') + '.' + (ev.breakKind ? ' A ' + breakWords(ev.breakKind) + ' has started.' : '');
    }
    if (ev.type === 'break-start') {
      return 'Time for a ' + breakWords(ev.kind) + '. Your ' + (ev.timerKind === 'countdown' ? 'countdown' : 'pomodoro') + ' will continue afterwards.';
    }
    if (ev.type === 'break-end') return ev.resumed ? 'Break is over. Back to studying.' : 'Break is over.';
    if (ev.type === 'countdown-end') return 'Countdown finished. ' + L.formatDuration(ev.ms) + ' added to your total study time.';
    return '';
  }

  function handleTimerEvent(ev, now) {
    // several things can happen at once after the app was closed: one sound, one message
    var list = ev.all || [ev];
    var lastRecent = null;
    list.forEach(function (e) {
      if (now - e.at >= 60000) return; // don't celebrate what happened while the app was closed
      lastRecent = e;
      if (e.type === 'study-end' || e.type === 'countdown-end') cheer(now);
    });
    if (lastRecent) chime(lastRecent.type === 'study-end' || lastRecent.type === 'countdown-end' ? 'end' : 'break');
    var text = eventText(ev);
    if (text) announce(text);
    if (lastRecent && text) notify(text);
  }

  // A system notification when a timer or break ends while the app is in the background
  // (only while the app is still running: browsers do not run it once it is closed).
  function notifySupported() { return 'Notification' in window; }
  function notify(text) {
    if (!state.settings.notify || !notifySupported() || Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible' && document.hasFocus()) return; // the app is in front: sound and screen are enough
    var opts = { body: text, tag: 'study-buddies-timer', renotify: true, icon: 'icons/squirrel-192.png', badge: 'icons/squirrel-192.png' };
    var plain = function () { try { new Notification('Study Buddies', opts); } catch (e) {} };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then(function (reg) { return reg.showNotification('Study Buddies', opts); }).catch(plain);
    } else plain();
  }

  /* ---------------- derived helpers ---------------- */

  function selectedTask() { return L.findTask(state, state.selectedId); }

  function currentMinutes() {
    var id = state.prompt ? state.prompt.taskId : state.selectedId;
    if (ui.choice && ui.choice.taskId === id) return ui.choice.minutes;
    return L.defaultMinutes(state, id);
  }

  function visualState(now) {
    if (now < ui.cheerUntil) return 'cheer';
    var t = state.timer;
    if (!t) return 'idle';
    if (t.mode === 'break') return 'break';
    if (t.pausedAt != null) return 'paused';
    return 'study';
  }

  function timerMode() {
    var t = state.timer;
    if (t) return t.mode === 'break' ? 'break' : (t.pausedAt != null ? 'paused' : 'running');
    if (state.finished) return 'finished';
    if (state.prompt) return 'prompt';
    return 'idle';
  }

  function timerKind(mode) {
    var st = L.studyTimer(state);
    if (st) return st.kind;
    if (mode === 'finished') return 'countdown';
    if (mode === 'prompt') return 'pomodoro';
    return state.settings.timerKind;
  }

  function cdMinutes() { return ui.cdChoice || state.settings.countdownMin; }

  function taskName(id) {
    if (id === L.GENERAL_ID) return 'General study';
    var t = L.findTask(state, id);
    return t ? t.title : 'Untitled';
  }

  /* ---------------- render: scene + timer ---------------- */

  var STATE_TEXT = {
    idle: 'Your study buddies are waiting.',
    study: 'Your study buddies are reading with their glasses on. The lamp is on.',
    paused: 'Your study buddies are napping. Zzz.',
    break: 'Break time: your study buddies are having a snack.',
    cheer: 'Your study buddies are cheering!'
  };

  function buildStage() {
    var mode = state.settings.character;
    if (ui.builtChar === mode) return;
    el.stage.innerHTML = F.scene(mode);
    el.scene.setAttribute('data-char', mode);
    ui.builtChar = mode;
    ui.lastAcorns = -1;
    Array.prototype.forEach.call(document.querySelectorAll('.char-switch button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-char') === mode));
    });
  }

  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }

  function renderTimer(now) {
    buildStage();
    var vis = visualState(now);
    if (el.scene.getAttribute('data-state') !== vis) {
      el.scene.setAttribute('data-state', vis);
      setText(el.stageText, STATE_TEXT[vis]);
    }
    var mode = timerMode();
    var kind = timerKind(mode);
    var t = state.timer;
    var st = L.studyTimer(state);
    var sel = selectedTask();
    var p = state.prompt;
    var fin = state.finished;
    el.timerBlock.setAttribute('data-mode', mode);
    el.timerBlock.setAttribute('data-kind', kind);

    var digits, meta, status, taskLine, progress = 0;
    if (t && t.mode === 'break') {
      digits = L.formatClock(L.remainingMs(t, now));
      progress = L.elapsedMs(t, now) / t.durationMs;
      status = t.kind === 'long' ? 'Long break' : 'Break time';
      meta = (t.kind === 'long' ? '20 min long break' : '10 min break') + ' \u00B7 ' +
        (st ? (st.kind === 'countdown' ? 'then your countdown continues' : 'then pomodoro ' + st.round + ' continues') : 'doesn\u2019t count as study');
      taskLine = st ? taskName(st.taskId) : (p ? taskName(p.taskId) : 'Break');
    } else if (st) {
      var paused = st.pausedAt != null;
      digits = L.formatClock(L.remainingMs(st, now));
      status = paused ? 'Paused' : 'Studying';
      if (st.kind === 'countdown') {
        var studied = L.countdownStudied(st, now);
        progress = studied / st.planMs;
        meta = 'Countdown \u00B7 ' + L.formatDuration(studied) + ' of ' + L.formatDuration(st.planMs) + ' studied' + (paused ? ' \u00B7 paused' : '');
      } else {
        progress = L.elapsedMs(st, now) / st.durationMs;
        meta = 'Pomodoro ' + st.round + ' \u00B7 ' + L.formatDuration(st.durationMs) + (paused ? ' \u00B7 paused' : '');
      }
      taskLine = taskName(st.taskId);
    } else if (fin) {
      digits = '00:00';
      status = 'Countdown finished!';
      meta = L.formatDuration(fin.studiedMs) + ' added to your total study time';
      taskLine = 'Study session complete';
      progress = 1;
    } else if (p) {
      digits = '00:00';
      status = 'Time\u2019s up!';
      meta = 'Pomodoro ' + (p.round - 1) + ' finished';
      taskLine = taskName(p.taskId);
      progress = 1;
    } else if (kind === 'countdown') {
      digits = L.formatClock(cdMinutes() * L.MINUTE);
      status = 'Ready to study';
      meta = 'Countdown for your study session';
      taskLine = sel ? sel.title : 'General study';
    } else {
      digits = sel ? L.formatClock(currentMinutes() * L.MINUTE) : '--:--';
      status = sel ? 'Ready to study' : 'Add a task to begin';
      meta = sel ? 'Pomodoro ' + (sel.pomodoros + 1) : 'Your buddies are waiting';
      taskLine = sel ? sel.title : 'No task selected';
    }
    if (vis === 'cheer') status = 'Well done!';

    setText(el.sceneStatus, status);
    setText(el.timerDigits, digits);
    setText(el.timerMeta, meta);
    setText(el.timerTask, taskLine);
    el.timerDigits.setAttribute('aria-label', (t ? 'Time left ' : 'Length ') + digits);

    var fill = el.stage.querySelector('.progress-fill');
    if (fill) fill.setAttribute('width', (608 * Math.max(0, Math.min(1, progress))).toFixed(1));

    // acorns on the desk: one per pomodoro today, max 10
    var count = Math.min(F.pileSize, L.todayPomodoros(state, now));
    if (count !== ui.lastAcorns) {
      var acorns = el.stage.querySelectorAll('.pile-acorn');
      Array.prototype.forEach.call(acorns, function (a, i) {
        a.classList.toggle('on', i < count);
        a.classList.toggle('pop', ui.lastAcorns >= 0 && i >= ui.lastAcorns && i < count);
      });
      ui.lastAcorns = count;
    }

    // tab title
    var title;
    if (t && t.mode === 'study') title = (t.pausedAt != null ? '\u23F8 ' : '') + digits + ' \u00B7 ' + taskLine;
    else if (t) title = digits + ' \u00B7 ' + (t.kind === 'long' ? 'Long break' : 'Break');
    else if (fin) title = 'Countdown finished! \u00B7 ' + APP_NAME;
    else if (p) title = 'Time\u2019s up! \u00B7 ' + APP_NAME;
    else title = APP_NAME + ' \u00B7 Pomodoro';
    if (document.title !== title) document.title = title;

    // the Pomodoro tab shows the countdown, so it stays visible from the study plan
    var word = '', clock = '';
    if (t && t.mode === 'study') { word = t.pausedAt != null ? 'Paused' : ''; clock = digits; }
    else if (t) { word = 'Break'; clock = digits; }
    else if (fin) { word = 'Finished'; }
    else if (p) { word = 'Time\u2019s up'; }
    var pillKey = word + '|' + clock;
    if (ui.pillKey !== pillKey) {
      ui.pillKey = pillKey;
      el.tabTimer.hidden = !(word || clock);
      el.tabTimer.className = 'tab-pill' + (t && t.pausedAt != null ? ' paused' : '') + (t && t.mode === 'break' ? ' on-break' : '') + ((p || fin) && !t ? ' due' : '');
      el.tabTimer.replaceChildren.apply(el.tabTimer, [
        word ? h('span', { class: clock ? 'pill-word' : null, text: word + (clock ? ' ' : '') }) : null,
        clock ? document.createTextNode(clock) : null
      ].filter(Boolean));
    }

    renderControls(mode, kind, sel, p);
    renderBreaks(now, mode);
    renderClock(now);
  }

  var lastMode = null;
  function renderControls(mode, kind, sel, p) {
    var t = state.timer;
    var st = L.studyTimer(state);
    var studying = mode === 'running' || mode === 'paused';
    var canSwitch = mode === 'idle' || mode === 'prompt' || mode === 'finished';
    Array.prototype.forEach.call(el.kindSwitch.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-kind') === kind));
      b.disabled = !canSwitch;
    });
    el.durations.hidden = !(mode === 'idle' && kind === 'pomodoro');
    el.cdDurations.hidden = !(mode === 'idle' && kind === 'countdown');
    el.startBtn.hidden = mode !== 'idle';
    var realTask = st && st.taskId !== L.GENERAL_ID && L.findTask(state, st.taskId);
    el.doneBtn.hidden = !(studying && realTask);
    el.pauseBtn.hidden = !studying;
    el.stopBtn.hidden = !(studying || (mode === 'break' && st));
    setText(el.stopBtn, st && st.kind === 'countdown' ? 'Finish countdown' : 'Stop round');
    el.endBreakBtn.hidden = mode !== 'break';
    setText(el.endBreakBtn, st ? 'Back to studying' : 'End break');
    el.prompt.hidden = !(p && (mode === 'prompt' || mode === 'break'));
    el.breakBtn.hidden = mode === 'break';
    var fin = state.finished;
    el.finished.hidden = !(fin && (mode === 'finished' || (mode === 'break' && !st)));
    el.cdBreakBtn.hidden = mode !== 'finished';
    setText(el.cdBreakBtn, L.suggestedBreak(state) === 'long' ? '20 min break' : '10 min break');
    setText(el.pauseBtn, mode === 'paused' ? 'Resume' : 'Pause');
    el.pauseBtn.classList.toggle('primary', mode === 'paused');

    if (mode === 'idle' && kind === 'pomodoro') {
      el.startBtn.disabled = !sel;
      setText(el.startBtn, sel ? 'Start pomodoro ' + (sel.pomodoros + 1) : 'Add a task to start');
      var m = currentMinutes();
      var preset = L.PRESETS.indexOf(m) >= 0;
      Array.prototype.forEach.call(el.durations.querySelectorAll('.chip'), function (c) {
        c.setAttribute('aria-pressed', String(Number(c.getAttribute('data-min')) === m));
        c.disabled = !sel;
      });
      el.customMin.disabled = !sel;
      el.customMin.parentNode.classList.toggle('active', !preset);
      if (document.activeElement !== el.customMin) el.customMin.value = preset ? '' : String(m);
    }
    if (mode === 'idle' && kind === 'countdown') {
      var cm = cdMinutes();
      el.startBtn.disabled = false;
      setText(el.startBtn, 'Start countdown \u00B7 ' + L.formatDuration(cm * L.MINUTE));
      var cdPreset = L.COUNTDOWN_PRESETS.indexOf(cm) >= 0;
      Array.prototype.forEach.call(el.cdDurations.querySelectorAll('.chip'), function (c) {
        c.setAttribute('aria-pressed', String(Number(c.getAttribute('data-cd')) === cm));
      });
      el.cdCustom.classList.toggle('active', !cdPreset);
      var typing = document.activeElement === el.cdHours || document.activeElement === el.cdMins;
      if (!typing) {
        el.cdHours.value = cdPreset ? '' : String(Math.floor(cm / 60));
        el.cdMins.value = cdPreset ? '' : String(cm % 60);
      }
    }
    if (p) {
      var task = L.findTask(state, p.taskId);
      setText(el.promptText, 'Time\u2019s up. Did you finish ' + quote(task ? task.title : 'this task') + '?');
      setText(el.againBtn, 'Start pomodoro ' + p.round);
      setText(el.breakBtn, L.suggestedBreak(state) === 'long' ? '20 min break' : '10 min break');
    }
    if (fin) {
      setText(el.finishedText, 'Countdown finished! ' + L.formatDuration(state.finished.studiedMs) + ' added to your total study time.');
    }
    if (mode !== lastMode) {
      // keep keyboard focus on a visible control when buttons swap
      var active = document.activeElement;
      if (lastMode !== null && active && el.scene.contains(active) && (active.hidden || active.offsetParent === null || active.disabled)) {
        var target = { idle: el.startBtn, running: el.pauseBtn, paused: el.pauseBtn, break: el.endBreakBtn, prompt: el.yesDoneBtn, finished: el.newCdBtn }[mode];
        if (target && !target.disabled) target.focus();
      }
      if ((mode === 'prompt' || mode === 'finished') && lastMode !== null && !t) {
        if (!el.scene.contains(document.activeElement) && !isTyping()) (mode === 'prompt' ? el.yesDoneBtn : el.newCdBtn).focus({ preventScroll: true });
      }
      lastMode = mode;
    }
  }

  function renderBreaks(now, mode) {
    var info = L.breakInfo(state);
    var t = state.timer;
    var st = L.studyTimer(state);
    if (el.autoBreakBtn.getAttribute('aria-checked') !== String(info.auto)) el.autoBreakBtn.setAttribute('aria-checked', String(info.auto));
    var what = info.nextKind === 'long' ? '20 min long break' : '10 min break';
    var timerWord = st && st.kind === 'countdown' ? 'countdown' : (st ? 'pomodoro' : 'timer');
    var text;
    if (t && t.mode === 'break') {
      text = (t.kind === 'long' ? 'Long break' : 'Short break') + (t.auto ? ', started automatically' : '') + '. It doesn\u2019t count as study.';
    } else if (!info.auto) {
      text = 'Auto breaks are off: a break starts only when you choose one.';
    } else if (mode === 'running' || mode === 'paused') {
      text = 'Next: ' + what + ' when this ' + timerWord + ' ends.';
    } else if (info.rounds >= L.LONG_EVERY) {
      text = 'Time for the 20 min long break.';
    } else {
      text = 'Next: ' + what + ' when your next timer ends.';
    }
    setText(el.breaksNext, text);
    Array.prototype.forEach.call(el.hourPips.querySelectorAll('.pip'), function (b, i) {
      b.classList.toggle('on', i < info.rounds);
    });
    var label = info.rounds + ' of ' + L.LONG_EVERY + ' timers done. The long break comes after the ' + L.LONG_EVERY + 'th.';
    if (el.hourPips.getAttribute('aria-label') !== label) el.hourPips.setAttribute('aria-label', label);
    el.breakActions.hidden = !!(t && t.mode === 'break') || mode === 'prompt' || mode === 'finished';
  }

  function renderClock(now) {
    var key = L.formatTime(now) + '|' + L.dayKey(now);
    if (ui.clockKey === key) return;
    ui.clockKey = key;
    setText(el.nowTime, L.formatTime(now));
    el.nowTime.setAttribute('datetime', new Date(now).toISOString());
    setText(el.nowDate, L.formatDayShort(now));
  }

  function isTyping() {
    var a = document.activeElement;
    return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA');
  }

  /* ---------------- render: tasks ---------------- */

  function taskMeta(t) {
    if (!t.pomodoros) return 'No pomodoros yet';
    return L.plural(t.pomodoros, 'pomodoro') + ' \u00B7 ' + L.formatDuration(t.totalMs);
  }

  function taskRow(t, isDone) {
    var active = !isDone && L.isActiveTask(state, t.id);
    var selected = !isDone && state.selectedId === t.id;
    var li = h('li', { class: 'task' + (selected ? ' selected' : '') + (active ? ' active' : ''), 'data-id': t.id });
    var cb = h('input', { type: 'checkbox', 'aria-label': (isDone ? 'Reopen ' : 'Mark as done: ') + t.title });
    cb.checked = !!isDone;
    li.appendChild(h('label', { class: 'check' }, [cb, h('span', { class: 'box', html: ICON_CHECK })]));

    if (ui.editingId === t.id) {
      var input = h('input', { class: 'rename-input', type: 'text', maxlength: '120', 'aria-label': 'Rename task', value: t.title });
      li.appendChild(input);
    } else {
      var badge = null;
      if (active) badge = h('span', { class: 'badge', text: state.timer.mode === 'break' ? 'Break' : state.timer.pausedAt != null ? 'Paused' : 'Now' });
      var main = h('button', {
        type: 'button', class: 'task-main', 'aria-pressed': isDone ? null : String(selected),
        disabled: isDone || (!L.canSelect(state, t.id) && !selected) ? true : null
      }, [
        h('span', { class: 'task-title' }, [t.title, badge]),
        h('span', { class: 'task-meta', text: taskMeta(t) })
      ]);
      if (!isDone) main.setAttribute('aria-label', 'Select ' + t.title + '. ' + taskMeta(t));
      li.appendChild(main);
      li.appendChild(h('button', { type: 'button', class: 'icon-btn rename', 'aria-label': 'Rename ' + t.title, title: 'Rename', html: ICON_EDIT }));
    }
    var locked = L.isActiveTask(state, t.id);
    li.appendChild(h('button', {
      type: 'button', class: 'icon-btn delete', html: ICON_TRASH,
      'aria-label': locked ? 'Can\u2019t delete ' + t.title + ' while it is in progress' : 'Delete ' + t.title,
      title: locked ? 'The task in progress can\u2019t be deleted' : 'Delete',
      disabled: locked ? true : null
    }));
    return li;
  }

  function renderTasks(now) {
    if (ui.editingId) return; // don't rebuild under the user's cursor
    var open = L.openTasks(state);
    var done = L.doneToday(state, now);
    var sig = JSON.stringify([open, done, state.selectedId, state.timer && [state.timer.mode, state.timer.taskId, state.timer.pausedAt != null, state.timer.kind]]);
    if (ui.sigs.tasks === sig) return;
    ui.sigs.tasks = sig;
    var focusSel = rememberFocus(el.taskList) || rememberFocus(el.doneList);
    el.taskList.replaceChildren.apply(el.taskList, open.map(function (t) { return taskRow(t, false); }));
    el.doneList.replaceChildren.apply(el.doneList, done.map(function (t) { return taskRow(t, true); }));
    el.tasksEmpty.hidden = open.length > 0;
    el.doneEmpty.hidden = done.length > 0;
    restoreFocus(focusSel);
  }

  function rememberFocus(list) {
    var a = document.activeElement;
    if (!a || !list.contains(a)) return null;
    var li = a.closest('li');
    var cls = a.classList.contains('task-main') ? '.task-main' : a.classList.contains('rename') ? '.rename' : a.classList.contains('delete') ? '.delete' : 'input[type=checkbox]';
    return { id: li && li.getAttribute('data-id'), cls: cls };
  }
  function restoreFocus(f) {
    if (!f) return;
    var li = document.querySelector('li[data-id="' + (window.CSS && CSS.escape ? CSS.escape(f.id) : f.id) + '"]');
    var target = li && li.querySelector(f.cls);
    if (target && !target.disabled) target.focus({ preventScroll: true });
    else if (li) { var any = li.querySelector('button:not([disabled]), input'); if (any) any.focus({ preventScroll: true }); }
    else document.getElementById('tasks').focus({ preventScroll: true });
  }

  function startEdit(id) {
    ui.editingId = id;
    ui.sigs.tasks = null;
    var t = L.findTask(state, id);
    var li = document.querySelector('li[data-id="' + id + '"]');
    if (!li || !t) { ui.editingId = null; return; }
    var main = li.querySelector('.task-main');
    var renameBtn = li.querySelector('.rename');
    var input = h('input', { class: 'rename-input', type: 'text', maxlength: '120', 'aria-label': 'Rename task' });
    input.value = t.title;
    li.replaceChild(input, main);
    if (renameBtn) renameBtn.remove();
    input.focus();
    input.select();
    var finished = false;
    function finish(save) {
      if (finished) return;
      finished = true;
      var value = input.value;
      ui.editingId = null;
      ui.sigs.tasks = null;
      if (save && value.trim() && value.trim() !== t.title) mutate(function (s) { L.renameTask(s, id, value); });
      else renderAll();
      var row = document.querySelector('li[data-id="' + id + '"] .rename');
      if (row) row.focus({ preventScroll: true });
    }
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', function () { finish(true); });
  }

  /* ---------------- render: stats ---------------- */

  function liveBucket(now, size) {
    var t = state.timer;
    return t && t.mode === 'study' ? Math.floor(L.elapsedMs(t, now) / size) : -1;
  }

  function titleSig() {
    return state.tasks.map(function (t) { return t.id + t.title + (t.done ? 1 : 0) + (t.deleted ? 1 : 0); }).join('|');
  }

  function renderDay(now) {
    var sig = [state.sessions.length, liveBucket(now, 15000), ui.viewDay, titleSig(), ui.today].join('#');
    if (ui.sigs.day === sig) return;
    ui.sigs.day = sig;
    var today = L.dayStart(now);
    var isToday = ui.viewDay === today;
    setText(el.dayLabel, (isToday ? 'Today \u00B7 ' : '') + L.formatDayLong(ui.viewDay));
    el.nextDay.disabled = ui.viewDay >= today;
    el.todayBtn.disabled = isToday;

    var d = L.dayBreakdown(state, ui.viewDay, now);
    setText(el.dayTotal, d.totalMs ? L.formatDuration(d.totalMs) + ' \u00B7 ' + L.plural(d.pomodoros, 'pomodoro') : '');
    el.studyEmpty.hidden = d.tasks.length > 0;
    var max = d.tasks.reduce(function (m, g) { return Math.max(m, g.totalMs); }, 0) || 1;
    var acornSvg = F.smallAcorn();
    el.studyList.replaceChildren.apply(el.studyList, d.tasks.map(function (g) {
      var tag = g.deleted ? ' (deleted)' : g.done ? ' \u2713' : '';
      var bar = h('div', {
        class: 'bar', role: 'img',
        style: 'width:' + Math.max(6, (g.totalMs / max) * 100).toFixed(2) + '%',
        'aria-label': g.title + ': ' + L.formatDuration(g.totalMs) + ' in ' + L.plural(g.pomodoros, 'pomodoro') +
          (g.segments.some(function (x) { return x.live; }) ? ' plus the round in progress' : '')
      }, g.segments.map(function (x) {
        return h('span', { class: 'seg' + (x.live ? ' live' : '') + (x.countdown ? ' cd' : ''), style: 'flex:' + Math.round(x.ms / 1000) + ' 1 0px', title: L.formatDuration(x.ms) + (x.countdown ? ' countdown' : '') + (x.live ? ' (in progress)' : '') });
      }));
      var acorns = [];
      for (var i = 1; i <= g.pomodoros; i++) acorns.push(h('li', { html: acornSvg }, [h('span', { text: String(i) })]));
      return h('li', { class: 'study-row' }, [
        h('div', { class: 'study-top' }, [
          h('span', { class: 'study-name' }, [g.title, tag ? h('span', { class: 'tag', text: tag }) : null]),
          h('span', { class: 'study-time', text: L.formatDuration(g.totalMs) })
        ]),
        bar,
        acorns.length ? h('ol', { class: 'acorns', 'aria-hidden': 'true' }, acorns) : null
      ]);
    }));
  }

  function niceMax(ms) {
    var H = L.HOUR;
    if (ms <= 30 * L.MINUTE) return 30 * L.MINUTE;
    if (ms <= H) return H;
    return Math.ceil(ms / H) * H;
  }

  function renderTotals(now) {
    var sig = [state.sessions.length, liveBucket(now, 30000), ui.chartDays, ui.viewDay, titleSig(), ui.today, ui.chartDays === 1 ? new Date(now).getHours() : 0].join('#');
    if (ui.sigs.totals === sig) return;
    ui.sigs.totals = sig;

    var tot = L.totals(state, now);
    setText(el.bigTotal, L.formatDuration(tot.totalMs));
    setText(el.totalSub, L.plural(tot.pomodoros, 'pomodoro') + ' \u00B7 ' + L.plural(tot.completedTasks, 'task') + ' completed');
    setText(el.kToday, L.formatDuration(tot.todayMs));
    setText(el.kWeek, L.formatDuration(tot.weekMs));

    Array.prototype.forEach.call(document.querySelectorAll('.seg-toggle button'), function (b) {
      b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-days')) === ui.chartDays));
    });

    var hourly = ui.chartDays === 1;
    var series = chartSeries(now);
    var top = niceMax(series.reduce(function (m, x) { return Math.max(m, x.ms); }, 0));
    setText(el.chartTitle, hourly ? 'Study per hour \u00B7 ' + (ui.viewDay === L.dayStart(now) ? 'today' : L.formatDayShort(ui.viewDay)) : 'Study per day');
    var nowHour = new Date(now).getHours();
    var today = L.dayStart(now);
    el.chart.className = 'chart days-' + ui.chartDays;
    var keep = document.activeElement && el.chart.contains(document.activeElement) ? document.activeElement.getAttribute('data-ts') : null;
    el.chart.replaceChildren.apply(el.chart, series.map(function (x, i) {
      var label = '';
      if (hourly) {
        if (x.hour % 3 === 0) label = String(x.hour);
        var isNow = ui.viewDay === today && x.hour === nowHour;
        return h('button', {
          type: 'button', class: 'col' + (x.ms ? '' : ' zero') + (isNow ? ' is-today' : ''),
          'data-ts': String(x.ts), 'data-i': String(i),
          'aria-label': hourRange(x.hour) + ': ' + L.formatDuration(x.ms)
        }, [
          h('span', { class: 'col-plot' }, [h('span', { class: 'col-bar', style: 'height:' + (x.ms ? Math.max(2, Math.min(100, (x.ms / top) * 100)) : 0).toFixed(2) + '%' })]),
          h('span', { class: 'col-x', 'aria-hidden': 'true', text: label })
        ]);
      }
      if (ui.chartDays === 7) label = L.formatWeekday(x.ts);
      else if ((series.length - 1 - i) % 5 === 0) label = String(new Date(x.ts).getDate());
      var pct = Math.min(100, (x.ms / top) * 100);
      var col = h('button', {
        type: 'button', class: 'col' + (x.ms ? '' : ' zero') + (x.ts === today ? ' is-today' : '') + (x.ts === ui.viewDay ? ' viewing' : ''),
        'data-ts': String(x.ts), 'data-i': String(i),
        'aria-label': L.formatDayLong(x.ts) + ': ' + L.formatDuration(x.ms) + ', ' + L.plural(x.pomodoros, 'pomodoro') + '. Show this day.'
      }, [
        h('span', { class: 'col-plot' }, [h('span', { class: 'col-bar', style: 'height:' + (x.ms ? Math.max(2, pct) : 0).toFixed(2) + '%' })]),
        h('span', { class: 'col-x', 'aria-hidden': 'true', text: label })
      ]);
      return col;
    }));
    if (keep) { var again = el.chart.querySelector('[data-ts="' + keep + '"]'); if (again) again.focus({ preventScroll: true }); }
    el.chartAxis.replaceChildren(
      h('span', { style: 'top:0', text: L.formatDuration(top).replace(' min', 'm').replace(' h', 'h') }),
      h('span', { style: 'top:80px', text: L.formatDuration(top / 2).replace(' min', 'm').replace(' h', 'h') }),
      h('span', { style: 'top:160px', text: '0' })
    );
    hideTip();

    var tasks = L.perTask(state, now);
    el.perTaskBody.replaceChildren.apply(el.perTaskBody, tasks.length ? tasks.map(function (r) {
      return h('tr', null, [
        h('td', null, [r.title, r.deleted ? h('span', { class: 'tag', text: ' (deleted)' }) : r.done ? h('span', { class: 'tag', text: ' \u2713 done' }) : null]),
        h('td', { class: 'num', text: String(r.pomodoros) }),
        h('td', { class: 'num', text: L.formatDuration(r.ms) })
      ]);
    }) : [h('tr', null, [h('td', { colspan: '3', class: 'empty', text: 'Nothing studied yet.' })])]);

    var days = L.perDay(state, now);
    el.perDayBody.replaceChildren.apply(el.perDayBody, days.length ? days.map(function (r) {
      return h('tr', null, [
        h('td', { text: L.formatDayMedium(r.ts) }),
        h('td', { class: 'num', text: String(r.pomodoros) }),
        h('td', { class: 'num', text: L.formatDuration(r.ms) })
      ]);
    }) : [h('tr', null, [h('td', { colspan: '3', class: 'empty', text: 'Nothing studied yet.' })])]);
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hourRange(hr) { return pad2(hr) + ':00\u2013' + pad2((hr + 1) % 24) + ':00'; }

  function chartSeries(now) {
    return ui.chartDays === 1 ? L.hourlySeries(state, ui.viewDay, now) : L.dailySeries(state, ui.chartDays, now);
  }

  function showTip(col) {
    var ts = Number(col.getAttribute('data-ts'));
    var series = chartSeries(Date.now());
    var x = series[Number(col.getAttribute('data-i'))];
    if (!x || x.ts !== ts) return;
    if (ui.chartDays === 1) {
      el.chartTip.replaceChildren(h('strong', { text: hourRange(x.hour) }), document.createTextNode(L.formatDuration(x.ms)));
    } else el.chartTip.replaceChildren(
      h('strong', { text: L.formatDayShort(ts) }),
      document.createTextNode(L.formatDuration(x.ms) + ' \u00B7 ' + L.plural(x.pomodoros, 'pomodoro'))
    );
    el.chartTip.hidden = false;
    var wrap = el.chart.parentNode.getBoundingClientRect();
    var r = col.getBoundingClientRect();
    var bar = col.querySelector('.col-bar').getBoundingClientRect();
    var tipW = el.chartTip.offsetWidth;
    var left = r.left - wrap.left + r.width / 2;
    left = Math.max(tipW / 2, Math.min(wrap.width - tipW / 2, left));
    var top = Math.min(bar.top, r.bottom - 26) - wrap.top - 6;
    el.chartTip.style.left = left + 'px';
    el.chartTip.style.top = Math.max(el.chartTip.offsetHeight, top) + 'px';
  }
  function hideTip() { el.chartTip.hidden = true; }

  var THEME_COLORS = { light: '#E3ECDF', dark: '#121D18' };
  var themeMetas = Array.prototype.slice.call(document.querySelectorAll('meta[name="theme-color"]'));
  themeMetas.forEach(function (m) { m.setAttribute('data-auto', m.getAttribute('content')); });
  function applyTheme(theme) {
    var root = document.documentElement;
    if (theme === 'light' || theme === 'dark') root.setAttribute('data-theme', theme);
    else root.removeAttribute('data-theme');
    themeMetas.forEach(function (m) {
      m.setAttribute('content', THEME_COLORS[theme] || m.getAttribute('data-auto'));
    });
  }

  function renderSettings() {
    setText(el.soundBtn, state.settings.sound ? 'Sound on' : 'Sound off');
    el.soundBtn.setAttribute('aria-label', state.settings.sound ? 'Sound on. Turn sound off' : 'Sound off. Turn sound on');
    applyTheme(state.settings.theme);
    Array.prototype.forEach.call(el.settingsDialog.querySelectorAll('input[name="theme"]'), function (r) {
      r.checked = r.value === state.settings.theme;
    });
    el.setSound.setAttribute('aria-checked', String(!!state.settings.sound));
    var perm = notifySupported() ? Notification.permission : 'unsupported';
    var on = !!state.settings.notify && perm === 'granted';
    el.setNotify.setAttribute('aria-checked', String(on));
    el.setNotify.disabled = perm === 'unsupported';
    el.setWidget.setAttribute('aria-checked', String(!!state.settings.widgetSync));
    el.setWidget.disabled = DEMO;
    setText(el.setWidgetStatus, DEMO ? 'Not in demo mode.' : !state.settings.widgetSync ? 'Off.'
      : widgetSync.status === 'ok' ? 'On. Last sent at ' + L.formatTime(widgetSync.sentAt) + '.'
      : widgetSync.status === 'offline' ? 'On, but no connection: it will send again when you are online.'
      : widgetSync.status === 'local' ? 'On, but it only works when the app is opened from your Netlify website.'
      : widgetSync.status === 'missing' ? 'On, but your website has no widget service yet: it comes with the GitHub link in Netlify.'
      : widgetSync.status === 'refused' ? 'On, but your website did not answer, so the widget is not updated.'
      : widgetSync.status ? 'On, but sending failed (' + widgetSync.status + ').' : 'On.');
    setText(el.setNotifyNote, perm === 'unsupported'
      ? 'This browser cannot show notifications here. On iPad, open the app from its Home Screen icon (iPadOS 16.4 or later).'
      : perm === 'denied' ? 'Notifications are blocked. Allow them in the device settings, then try again.'
      : 'Shown when a timer or break ends while the app is open in the background. They cannot arrive once the app is closed.');
  }

  /* ---------------- Home Screen widget: send today's study time ---------------- */
  // The app sends a few numbers to the small service on its own website (netlify/functions/study.mjs);
  // the widget made in the Claude app reads them there under the same private code.
  var WIDGET_URL = 'api/study/sb-cr0frj13v8vhk9toq4h3ox';
  var WIDGET_RESEND_MS = 6 * 60 * 60 * 1000; // resend now and then, so a missed message is put right
  var widgetSync = { sig: null, at: 0, wait: null, status: '', sentAt: 0 };

  function syncWidget(force) {
    if (DEMO || !state.settings.widgetSync || typeof fetch !== 'function') return;
    var now = Date.now();
    var sig = L.widgetSignature(state, now);
    if (!force && sig === widgetSync.sig && now - widgetSync.at < WIDGET_RESEND_MS) return;
    var wait = widgetSync.at + 15000 - now; // at most one message every 15 s
    if (wait > 0 && !force) {
      if (!widgetSync.wait) widgetSync.wait = setTimeout(function () { widgetSync.wait = null; syncWidget(false); }, wait);
      return;
    }
    if (!/^https?:$/.test(location.protocol)) { widgetSync.status = 'local'; return; }
    widgetSync.sig = sig;
    widgetSync.at = now;
    var body = JSON.stringify(L.widgetPayload(state, now));
    fetch(WIDGET_URL, { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).then(function (r) {
      widgetSync.status = r.ok ? 'ok' : r.status === 404 || r.status === 405 ? 'missing' : 'HTTP ' + r.status;
      if (r.ok) widgetSync.sentAt = now; else widgetSync.sig = null;
      renderSettings();
    }, function () {
      widgetSync.status = navigator.onLine === false ? 'offline' : 'refused';
      widgetSync.sig = null;
      renderSettings();
    });
  }

  function renderAll() {
    var now = Date.now();
    syncWidget(false);
    renderSettings();
    renderTimer(now);
    renderTasks(now);
    renderDay(now);
    renderTotals(now);
    renderPlan(now);
    renderCareer(now);
  }

  /* ---------------- views: Pomodoro | My study plan ---------------- */

  var view = null;
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.view-tab'));
  function currentView() { return location.hash === '#plan' ? 'plan' : location.hash === '#exams' ? 'exams' : 'pomodoro'; }
  function applyView() {
    var v = currentView();
    if (v === view) return;
    view = v;
    el.pomodoroView.hidden = v !== 'pomodoro';
    el.planView.hidden = v !== 'plan';
    el.examsView.hidden = v !== 'exams';
    tabs.forEach(function (a) {
      if (a.getAttribute('data-view') === v) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    setText(el.skipLink, v === 'plan' ? 'Skip to study plan' : v === 'exams' ? 'Skip to my exams' : 'Skip to tasks');
    ui.sigs.plan = null;
    ui.sigs.career = null;
    ui.sigs.tasks = null;
    renderAll();
  }
  window.addEventListener('hashchange', applyView);
  el.skipLink.addEventListener('click', function (e) {
    e.preventDefault();
    (view === 'plan' ? el.planHeading : view === 'exams' ? el.examsHeading : document.getElementById('tasks')).focus();
  });

  /* ---------------- render: study plan ---------------- */

  var ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  var STATUS_TEXT = { done: 'done', overdue: 'overdue', today: 'due today', upcoming: 'upcoming' };

  function keyMedium(key) { return L.formatDayMedium(L.keyToTs(key)); }

  function reviewLabel(r) {
    return L.ordinal(r.n) + ' review of ' + r.topic + ', ' + L.formatKeyLong(r.date) + ', ' + STATUS_TEXT[r.status];
  }

  function renderPlan(now) {
    var sum = L.reviewSummary(state, now);
    var due = sum.today + sum.overdue;
    el.planBadge.hidden = !due;
    setText(el.planBadge, due + ' due');
    if (view !== 'plan') return;
    var todayKey = L.dayKey(now);
    var sig = JSON.stringify([state.plan, todayKey, ui.calYear, ui.calMonthIdx, ui.calSelected, ui.showCompleted, ui.planEditingId, ui.examEditingId, titleSig()]);
    if (ui.sigs.plan === sig) return;
    ui.sigs.plan = sig;
    if (!el.planDate.value) el.planDate.value = todayKey;
    renderMemo();
    renderExams(now);
    renderLog();
    renderIntervals();
    renderReviews(now, sum);
    renderCalendar(now);
    renderDayDialog(now);
  }


  /* ---------------- memo (post-it) ---------------- */

  function renderMemo() {
    if (document.activeElement === el.memoText || ui.memoTimer) return; // never overwrite while typing
    if (el.memoText.value !== state.plan.memo) el.memoText.value = state.plan.memo;
  }
  function saveMemo() {
    clearTimeout(ui.memoTimer);
    ui.memoTimer = null;
    var text = el.memoText.value;
    mutate(function (s) { return L.setMemo(s, text); });
    setText(el.memoSaved, 'Saved');
    clearTimeout(ui.memoSavedTimer);
    ui.memoSavedTimer = setTimeout(function () { setText(el.memoSaved, ''); }, 2000);
  }
  el.memoText.addEventListener('input', function () {
    clearTimeout(ui.memoTimer);
    setText(el.memoSaved, '');
    ui.memoTimer = setTimeout(saveMemo, 500);
  });
  el.memoText.addEventListener('blur', function () { if (ui.memoTimer) saveMemo(); });

  /* ---------------- my exams: programme and grades ---------------- */

  var STATUS_ICON = { todo: '', studying: '', passed: '\u2713 ' };

  function daysLeftText(n) {
    if (n == null) return '';
    if (n === 0) return 'today';
    if (n > 0) return n === 1 ? 'in 1 day' : 'in ' + n + ' days';
    return n === -1 ? '1 day ago' : -n + ' days ago';
  }

  function cfuText(n) { return n == null ? '\u2013' : String(n); }

  function renderCareer(now) {
    if (view !== 'exams') return;
    var todayKey = L.dayKey(now);
    var sig = JSON.stringify([state.career, todayKey, ui.courseEditId, ui.gradeEditId, ui.schedEditId, ui.schedFilter]);
    if (ui.sigs.career === sig) return;
    ui.sigs.career = sig;

    var list = L.courseList(state, now);
    var open = list.filter(function (c) { return c.status !== 'passed'; });
    var openCfu = open.reduce(function (t, c) { return t + (c.cfu || 0); }, 0);
    el.courseSum.replaceChildren(
      h('span', { class: 'sum-pill' }, [L.plural(open.length, 'exam') + ' to take']),
      openCfu ? h('span', { class: 'sum-pill' }, [openCfu + ' CFU to go']) : null,
      h('span', { class: 'sum-pill passed' }, [(list.length - open.length) + ' passed'])
    );
    el.courseEmpty.hidden = list.length > 0;
    el.courseBody.replaceChildren.apply(el.courseBody, list.map(function (c) {
      var soon = c.status !== 'passed' && c.daysLeft != null && c.daysLeft >= 0 && c.daysLeft <= 14;
      var statusCell = h('span', { class: 'status-pill ' + c.status }, [
        STATUS_ICON[c.status] ? h('span', { 'aria-hidden': 'true', text: STATUS_ICON[c.status] }) : null,
        h('span', { class: 'status-label', text: c.statusLabel }),
        c.grade ? h('strong', { class: 'status-grade', text: ' \u00B7 ' + L.shortGrade(c.grade) })
          : c.status === 'passed' ? h('span', { class: 'status-grade missing', text: ' \u00B7 no grade' }) : null
      ]);
      return h('tr', { 'data-id': c.id, class: (ui.courseEditId === c.id ? 'editing ' : '') + 'st-' + c.status }, [
        h('td', { class: 'course-cell' }, [
          h('span', { class: 'course-name', text: c.name }),
          c.programme ? h('span', { class: 'course-prog', text: c.programme }) : null,
          h('span', { class: 'course-mobile-meta' }, [
            (c.cfu != null ? c.cfu + ' CFU' : 'CFU not set') + (c.date ? ' \u00B7 ' + L.formatKeyShort(c.date) : '') +
            (c.date && c.status !== 'passed' ? ' \u00B7 ' + daysLeftText(c.daysLeft) : '')
          ]),
          h('span', { class: 'status-mobile' }, [statusCell.cloneNode(true)])
        ]),
        h('td', { class: 'num cfu-cell', text: cfuText(c.cfu) }),
        h('td', { class: 'date-cell' }, c.date ? [
          h('span', { class: 'course-date', text: L.formatKeyShort(c.date) }),
          c.status !== 'passed' ? h('span', { class: 'days-left' + (soon ? ' soon' : '') + (c.daysLeft < 0 ? ' past' : ''), text: daysLeftText(c.daysLeft) }) : null
        ] : [h('span', { class: 'muted', text: 'No date' })]),
        h('td', { class: 'status-cell' }, [statusCell]),
        h('td', { class: 'actions' }, [
          h('button', { type: 'button', class: 'icon-btn edit-course', 'aria-label': 'Edit ' + c.name, title: 'Edit', html: ICON_EDIT }),
          h('button', { type: 'button', class: 'icon-btn delete-course', 'aria-label': 'Delete ' + c.name, title: 'Delete', html: ICON_TRASH })
        ])
      ]);
    }));

    // suggestions for the grade form: exams in the programme without a grade yet
    el.courseSuggestions.replaceChildren.apply(el.courseSuggestions, list.filter(function (c) { return !c.grade; }).map(function (c) {
      return h('option', { value: c.name });
    }));

    renderSchedule(now, list);

    var missing = L.passedWithoutGrade(state);
    el.gradeMissing.hidden = !missing.length;
    el.missingList.replaceChildren.apply(el.missingList, missing.map(function (c) {
      return h('button', { type: 'button', class: 'btn small add-missing', 'data-id': c.id, 'aria-label': 'Add grade for ' + c.name }, ['+ ' + c.name]);
    }));

    var grades = L.gradeList(state);
    var st = L.gradeStats(state);
    setText(el.gradeCount, st.exams ? L.plural(st.exams, 'exam') + ' \u00B7 ' + st.cfu + ' CFU' : '');
    setText(el.gsWeighted, L.formatAverage(st.weighted));
    setText(el.gsArith, L.formatAverage(st.arithmetic));
    setText(el.gsCfu, String(st.cfu));
    setText(el.gsExams, String(st.exams));
    setText(el.gsBase, st.base110 == null ? '\u2013' : (Math.round(st.base110 * 10) / 10).toFixed(1));
    el.gradeEmpty.hidden = grades.length > 0;
    el.gradeBody.replaceChildren.apply(el.gradeBody, grades.map(function (g) {
      return h('tr', { 'data-id': g.id, class: ui.gradeEditId === g.id ? 'editing' : null }, [
        h('td', { class: 'course-cell' }, [
          h('span', { class: 'course-name', text: g.name }),
          h('span', { class: 'course-mobile-meta', text: g.cfu + ' CFU' + (g.date ? ' \u00B7 ' + L.formatKeyShort(g.date) : '') })
        ]),
        h('td', { class: 'date-cell', text: g.date ? L.formatKeyShort(g.date) : '\u2013' }),
        h('td', { class: 'num cfu-cell', text: String(g.cfu) }),
        h('td', { class: 'num' }, [h('span', {
          class: 'grade-badge' + (g.pass ? ' pass' : g.honours ? ' honours' : g.grade >= 27 ? ' high' : ''),
          text: L.shortGrade(g), title: L.formatGrade(g), 'aria-label': L.formatGrade(g)
        })]),
        h('td', { class: 'actions' }, [
          h('button', { type: 'button', class: 'icon-btn edit-grade', 'aria-label': 'Edit grade for ' + g.name, title: 'Edit', html: ICON_EDIT }),
          h('button', { type: 'button', class: 'icon-btn delete-grade', 'aria-label': 'Delete grade for ' + g.name, title: 'Delete', html: ICON_TRASH })
        ])
      ]);
    }));
  }

  /* ---- exam schedule ---- */

  function keyDate(key) { return new Date(L.keyToTs(key)); }
  function keyPart(key, opts) { return keyDate(key).toLocaleDateString('en-GB', opts); }

  function untilText(n) {
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n > 1) return 'in ' + n + ' days';
    return n === -1 ? 'Yesterday' : -n + ' days ago';
  }

  function bookingCell(x) {
    if (x.status === 'done' || x.status === 'skipped') return [h('span', { class: 'muted', text: '\u2013' })];
    if (x.status === 'booked') {
      return [h('span', { class: 'book-ok', text: '\u2713 Booked' })];
    }
    if (!x.bookBy) return [h('span', { class: 'muted', text: 'No deadline' })];
    var d = x.bookDaysLeft;
    var line = d < 0 ? 'Booking closed' : d === 0 ? 'Last day to book' : d === 1 ? '1 day left to book' : d + ' days left to book';
    return [
      h('span', { class: 'book-by', text: 'Book by ' + L.formatKeyShort(x.bookBy) }),
      h('span', { class: 'days-left' + (d < 0 ? ' late' : d <= 7 ? ' soon' : ''), text: line })
    ];
  }

  function renderSchedule(now, courses) {
    var sum = L.scheduleSummary(state, now);
    el.schedSum.replaceChildren(
      h('span', { class: 'sum-pill' }, [sum.upcoming + ' upcoming']),
      sum.booked ? h('span', { class: 'sum-pill booked' }, [sum.booked + ' booked']) : null,
      sum.toBook ? h('span', { class: 'sum-pill warn' }, [L.plural(sum.toBook, 'date') + ' to book']) : null
    );
    setText(el.schedCountUp, sum.upcoming ? String(sum.upcoming) : '');
    setText(el.schedCountPast, sum.past ? String(sum.past) : '');
    Array.prototype.forEach.call(document.querySelectorAll('.sched-bar [data-filter]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-filter') === ui.schedFilter));
    });

    var nx = sum.next;
    el.schedNext.hidden = !nx;
    if (nx) {
      el.schedNext.replaceChildren(
        h('div', { class: 'next-main' }, [
          h('span', { class: 'next-label', text: 'Next exam' }),
          h('strong', { class: 'next-name', text: nx.name }),
          h('span', { class: 'next-meta', text: nx.kindLabel + ' \u00B7 ' + L.formatDayLong(L.keyToTs(nx.date)) + (nx.time ? ' \u00B7 ' + nx.time : '') })
        ]),
        h('div', { class: 'next-count' }, nx.daysLeft > 1 ? [
          h('strong', { text: String(nx.daysLeft) }), h('span', { text: 'days to go' })
        ] : [h('strong', { class: 'word', text: nx.daysLeft === 0 ? 'Today' : 'Tomorrow' })])
      );
    }

    // suggestions: exams still to take, and names already in the schedule
    var names = [];
    courses.forEach(function (c) { if (c.status !== 'passed') names.push(c.name); });
    L.scheduleList(state, now, 'all').forEach(function (x) { names.push(x.name); });
    var seen = {};
    el.schedSuggestions.replaceChildren.apply(el.schedSuggestions, names.filter(function (n) {
      var k = n.toLowerCase();
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    }).map(function (n) { return h('option', { value: n }); }));

    var list = L.scheduleList(state, now, ui.schedFilter);
    el.schedEmpty.hidden = list.length > 0;
    setText(el.schedEmpty, sum.total === 0 ? 'No exam dates yet. Add the first date you plan to sit.'
      : ui.schedFilter === 'past' ? 'No past exam dates.' : 'No upcoming exam dates. Add the next one above.');
    var rows = [], month = '', alt = false;
    list.forEach(function (x) {
      var m = x.date.slice(0, 7);
      if (m !== month) {
        month = m;
        alt = false;
        rows.push(h('tr', { class: 'month-row' }, [h('th', { colspan: '5', scope: 'colgroup', text: keyPart(x.date, { month: 'long', year: 'numeric' }) })]));
      }
      var active = x.status === 'planned' || x.status === 'booked';
      var soon = active && x.daysLeft >= 0 && x.daysLeft <= 7;
      var when = L.formatDayLong(L.keyToTs(x.date)) + (x.time ? ', ' + x.time : '');
      rows.push(h('tr', { 'data-id': x.id, class: 'sched-row st-' + x.status + (alt ? ' alt' : '') + (x.past ? ' is-past' : '') + (ui.schedEditId === x.id ? ' editing' : '') }, [
        h('td', { class: 'sched-when' }, [
          h('span', { class: 'date-block' + (soon ? ' soon' : ''), 'aria-label': when }, [
            h('span', { class: 'wd', 'aria-hidden': 'true', text: keyPart(x.date, { weekday: 'short' }) }),
            h('span', { class: 'dn', 'aria-hidden': 'true', text: String(keyDate(x.date).getDate()) }),
            h('span', { class: 'mo', 'aria-hidden': 'true', text: keyPart(x.date, { month: 'short' }) })
          ]),
          h('span', { class: 'when-side' }, [
            x.time ? h('span', { class: 'sched-time', text: x.time }) : null,
            h('span', { class: 'days-left' + (soon ? ' soon' : ''), text: untilText(x.daysLeft) })
          ])
        ]),
        h('td', { class: 'sched-exam' }, [
          h('span', { class: 'course-name', text: x.name }),
          h('span', { class: 'kind-tag kind-' + x.kind, text: x.kindLabel }),
          x.notes ? h('span', { class: 'sched-notes', text: x.notes }) : null
        ]),
        h('td', { class: 'sched-book' + (x.status !== 'planned' || !x.bookBy ? ' quiet' : '') }, bookingCell(x)),
        h('td', { class: 'sched-status' }, [
          h('select', { class: 'status-select st-' + x.status, 'data-id': x.id, 'aria-label': 'Status of ' + x.name + ', ' + when },
            L.SCHED_STATUSES.map(function (st) {
              return h('option', { value: st, selected: st === x.status, text: L.SCHED_STATUS_LABELS[st] });
            }))
        ]),
        h('td', { class: 'actions' }, [
          h('button', { type: 'button', class: 'icon-btn edit-sched', 'aria-label': 'Edit ' + x.name + ', ' + when, title: 'Edit', html: ICON_EDIT }),
          h('button', { type: 'button', class: 'icon-btn delete-sched', 'aria-label': 'Delete ' + x.name + ', ' + when, title: 'Delete', html: ICON_TRASH })
        ])
      ]));
      alt = !alt;
    });
    el.schedBody.replaceChildren.apply(el.schedBody, rows);
  }

  function fieldError(input, msgEl, msg) {
    input.setAttribute('aria-invalid', 'true');
    setText(msgEl, msg);
    input.focus();
  }
  function clearErrors(form, msgEl) {
    Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (i) { i.removeAttribute('aria-invalid'); });
    setText(msgEl, '');
  }
  [['courseForm', 'courseMsg'], ['gradeForm', 'gradeMsg'], ['schedForm', 'schedMsg']].forEach(function (p) {
    el[p[0]].addEventListener('input', function (e) {
      if (e.target.getAttribute('aria-invalid')) { e.target.removeAttribute('aria-invalid'); setText(el[p[1]], ''); }
    });
  });

  // the grade field shows when the exam is marked as passed
  function syncGradeField() {
    var on = el.courseStatus.value === 'passed';
    el.courseGradeField.hidden = !on;
    el.courseForm.classList.toggle('has-grade', on);
  }
  el.courseStatus.addEventListener('change', function () {
    syncGradeField();
    if (el.courseStatus.getAttribute('aria-invalid')) { el.courseStatus.removeAttribute('aria-invalid'); setText(el.courseMsg, ''); }
  });

  function resetCourseForm() {
    ui.courseEditId = null;
    el.courseForm.reset();
    el.courseStatus.value = 'todo';
    syncGradeField();
    setText(el.courseSubmit, 'Add exam');
    el.courseCancel.hidden = true;
    clearErrors(el.courseForm, el.courseMsg);
    ui.sigs.career = null;
  }
  function resetGradeForm() {
    ui.gradeEditId = null;
    el.gradeForm.reset();
    setText(el.gradeSubmit, 'Add grade');
    el.gradeCancel.hidden = true;
    clearErrors(el.gradeForm, el.gradeMsg);
    ui.sigs.career = null;
  }

  el.courseForm.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors(el.courseForm, el.courseMsg);
    var f = { name: el.courseName.value, cfu: el.courseCfu.value, date: el.courseDate.value, status: el.courseStatus.value, programme: el.courseProg.value,
      grade: el.courseStatus.value === 'passed' ? el.courseGrade.value.trim() : '' };
    var editing = ui.courseEditId;
    var old = editing ? L.findCourse(state, editing) : null;
    if (!f.name.trim()) return fieldError(el.courseName, el.courseMsg, 'Write the name of the exam.');
    if (f.cfu !== '' && !L.cleanCfu(f.cfu)) return fieldError(el.courseCfu, el.courseMsg, 'CFU must be a number from 0.5 to 60.');
    if (f.date && !L.isDateKey(f.date)) return fieldError(el.courseDate, el.courseMsg, 'Choose a real date, or leave it empty.');
    if (old && f.status !== 'passed' && L.gradeFor(state, old.name)) {
      return fieldError(el.courseStatus, el.courseMsg, 'This exam has a grade in My grades: delete the grade there to change its status.');
    }
    if (f.grade && !L.parseGrade(f.grade)) return fieldError(el.courseGrade, el.courseMsg, 'Write a grade from 18 to 30, 30L for cum laude, or Pass.');
    if (f.grade && !L.cleanCfu(f.cfu)) return fieldError(el.courseCfu, el.courseMsg, 'Add the CFU: they are needed to count the grade in the averages.');
    var ok = mutate(function (s, now) { return editing ? L.courseUpdate(s, editing, f, now) : L.courseAdd(s, f, now); });
    if (!ok) return;
    var avg = '';
    if (f.grade) {
      var sg = L.gradeStats(state);
      avg = ' Weighted average ' + L.formatAverage(sg.weighted) + ', arithmetic average ' + L.formatAverage(sg.arithmetic) + '.';
    }
    announce((editing ? 'Saved ' : 'Added ') + f.name.trim() + '.' + avg);
    resetCourseForm();
    renderAll();
    el.courseName.focus();
  });
  el.courseCancel.addEventListener('click', function () { resetCourseForm(); renderAll(); el.courseName.focus(); });

  el.courseBody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    var id = tr.getAttribute('data-id');
    var c = L.findCourse(state, id);
    if (!c) return;
    if (e.target.closest('.edit-course')) {
      ui.courseEditId = id;
      el.courseName.value = c.name;
      el.courseCfu.value = c.cfu == null ? '' : String(c.cfu);
      el.courseDate.value = c.date;
      var cg = L.gradeFor(state, c.name);
      el.courseStatus.value = cg ? 'passed' : c.status;
      el.courseGrade.value = cg ? L.shortGrade(cg) : '';
      syncGradeField();
      el.courseProg.value = c.programme;
      setText(el.courseSubmit, 'Save changes');
      el.courseCancel.hidden = false;
      clearErrors(el.courseForm, el.courseMsg);
      renderAll();
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.courseForm.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el.courseName.focus({ preventScroll: true });
    } else if (e.target.closest('.delete-course')) {
      if (ui.courseEditId === id) resetCourseForm();
      mutate(function (s) { return L.courseDelete(s, id); });
      toast('Deleted ' + quote(c.name) + '.', function () {
        mutate(function (s) { return L.courseRestore(s, id); });
        announce(c.name + ' restored.');
      });
      el.courseName.focus();
    }
  });

  /* exam schedule: add, edit, change status, delete */
  function resetSchedForm() {
    ui.schedEditId = null;
    el.schedForm.reset();
    el.schedKind.value = 'written';
    el.schedStatus.value = 'planned';
    setText(el.schedSubmit, 'Add date');
    el.schedCancel.hidden = true;
    clearErrors(el.schedForm, el.schedMsg);
    ui.sigs.career = null;
  }

  el.schedForm.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors(el.schedForm, el.schedMsg);
    var f = { name: el.schedName.value, date: el.schedDate.value, time: el.schedTime.value, kind: el.schedKind.value,
      bookBy: el.schedBookBy.value, status: el.schedStatus.value, notes: el.schedNotes.value };
    if (!f.name.trim()) return fieldError(el.schedName, el.schedMsg, 'Write the name of the exam.');
    if (!L.isDateKey(f.date)) return fieldError(el.schedDate, el.schedMsg, 'Choose the date of the exam.');
    if (f.time && !L.cleanTime(f.time)) return fieldError(el.schedTime, el.schedMsg, 'Write the time as hh:mm, or leave it empty.');
    if (f.bookBy && !L.isDateKey(f.bookBy)) return fieldError(el.schedBookBy, el.schedMsg, 'Choose a real date, or leave it empty.');
    if (f.bookBy && f.bookBy > f.date) return fieldError(el.schedBookBy, el.schedMsg, 'The booking deadline should be on or before the exam date.');
    var editing = ui.schedEditId;
    var ok = mutate(function (s, now) { return editing ? L.scheduleUpdate(s, editing, f) : L.scheduleAdd(s, f, now); });
    if (!ok) return;
    // show the new date where it is listed
    var past = f.date < L.dayKey(Date.now());
    if (ui.schedFilter !== 'all' && (ui.schedFilter === 'past') !== past) ui.schedFilter = past ? 'past' : 'upcoming';
    announce((editing ? 'Saved ' : 'Added ') + f.name.trim() + ' on ' + L.formatDayLong(L.keyToTs(f.date)) + '.');
    resetSchedForm();
    renderAll();
    el.schedName.focus();
  });
  el.schedCancel.addEventListener('click', function () { resetSchedForm(); renderAll(); el.schedName.focus(); });

  document.querySelector('.sched-bar').addEventListener('click', function (e) {
    var b = e.target.closest('[data-filter]');
    if (!b) return;
    ui.schedFilter = b.getAttribute('data-filter');
    ui.sigs.career = null;
    renderAll();
  });

  el.schedBody.addEventListener('change', function (e) {
    var sel = e.target.closest('.status-select');
    if (!sel) return;
    var id = sel.getAttribute('data-id'), st = sel.value;
    var x = L.findSession(state, id);
    mutate(function (s) { return L.scheduleSetStatus(s, id, st); });
    if (x) announce(x.name + ': ' + L.SCHED_STATUS_LABELS[st] + '.');
    var again = el.schedBody.querySelector('.status-select[data-id="' + id + '"]');
    if (again) again.focus();
  });

  el.schedBody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    var id = tr.getAttribute('data-id');
    var x = L.findSession(state, id);
    if (!x) return;
    if (e.target.closest('.edit-sched')) {
      ui.schedEditId = id;
      el.schedName.value = x.name;
      el.schedDate.value = x.date;
      el.schedTime.value = x.time;
      el.schedKind.value = x.kind;
      el.schedBookBy.value = x.bookBy;
      el.schedStatus.value = x.status;
      el.schedNotes.value = x.notes;
      setText(el.schedSubmit, 'Save changes');
      el.schedCancel.hidden = false;
      clearErrors(el.schedForm, el.schedMsg);
      renderAll();
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.schedForm.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el.schedName.focus({ preventScroll: true });
    } else if (e.target.closest('.delete-sched')) {
      if (ui.schedEditId === id) resetSchedForm();
      mutate(function (s) { return L.scheduleDelete(s, id); });
      toast('Deleted ' + quote(x.name) + ', ' + L.formatKeyShort(x.date) + '.', function () {
        mutate(function (s) { return L.scheduleRestore(s, id); });
        announce(x.name + ' restored.');
      });
      el.schedName.focus();
    }
  });

  // "Passed, but no grade yet": fill in the grade form for that exam
  el.missingList.addEventListener('click', function (e) {
    var b = e.target.closest('.add-missing');
    if (!b) return;
    var c = L.findCourse(state, b.getAttribute('data-id'));
    if (!c) return;
    if (ui.gradeEditId) resetGradeForm();
    el.gradeName.value = c.name;
    el.gradeCfu.value = c.cfu == null ? '' : String(c.cfu);
    el.gradeDate.value = c.date || '';
    el.gradeValue.value = '';
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.gradeForm.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    el.gradeValue.focus({ preventScroll: true });
  });

  // picking an exam from the programme fills in its CFU
  el.gradeName.addEventListener('change', function () {
    var list = L.courseList(state, Date.now());
    var name = el.gradeName.value.trim().toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (list[i].name.toLowerCase() === name && list[i].cfu && !el.gradeCfu.value) { el.gradeCfu.value = String(list[i].cfu); break; }
    }
  });

  el.gradeForm.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors(el.gradeForm, el.gradeMsg);
    var f = { name: el.gradeName.value, grade: el.gradeValue.value, cfu: el.gradeCfu.value, date: el.gradeDate.value };
    if (!f.name.trim()) return fieldError(el.gradeName, el.gradeMsg, 'Write the name of the exam.');
    if (!L.parseGrade(f.grade)) return fieldError(el.gradeValue, el.gradeMsg, 'Write a grade from 18 to 30, 30L for cum laude, or Pass.');
    if (!L.cleanCfu(f.cfu)) return fieldError(el.gradeCfu, el.gradeMsg, 'Add the CFU (0.5 to 60): they are needed for the weighted average.');
    if (f.date && !L.isDateKey(f.date)) return fieldError(el.gradeDate, el.gradeMsg, 'Choose a real date, or leave it empty.');
    var editing = ui.gradeEditId;
    var ok = mutate(function (s, now) { return editing ? L.gradeUpdate(s, editing, f) : L.gradeAdd(s, f, now); });
    if (!ok) return;
    var stt = L.gradeStats(state);
    announce((editing ? 'Saved. ' : 'Grade added. ') + 'Weighted average ' + L.formatAverage(stt.weighted) + ', arithmetic average ' + L.formatAverage(stt.arithmetic) + '.');
    resetGradeForm();
    renderAll();
    el.gradeName.focus();
  });
  el.gradeCancel.addEventListener('click', function () { resetGradeForm(); renderAll(); el.gradeName.focus(); });

  el.gradeBody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    var id = tr.getAttribute('data-id');
    var g = L.findGrade(state, id);
    if (!g) return;
    if (e.target.closest('.edit-grade')) {
      ui.gradeEditId = id;
      el.gradeName.value = g.name;
      el.gradeValue.value = L.shortGrade(g);
      el.gradeCfu.value = String(g.cfu);
      el.gradeDate.value = g.date;
      setText(el.gradeSubmit, 'Save changes');
      el.gradeCancel.hidden = false;
      clearErrors(el.gradeForm, el.gradeMsg);
      renderAll();
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.gradeForm.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el.gradeName.focus({ preventScroll: true });
    } else if (e.target.closest('.delete-grade')) {
      if (ui.gradeEditId === id) resetGradeForm();
      mutate(function (s) { return L.gradeDelete(s, id); });
      toast('Deleted the grade for ' + quote(g.name) + '.', function () {
        mutate(function (s) { return L.gradeRestore(s, id); });
        announce('Grade for ' + g.name + ' restored.');
      });
      el.gradeName.focus();
    }
  });

  /* ---------------- day pop-up ---------------- */

  function dialogOpen() { return el.dayDialog.hasAttribute('open'); }

  function renderDayDialog(now) {
    if (!dialogOpen()) return;
    var key = ui.calSelected;
    var todayKey = L.dayKey(now);
    var diff = L.daysBetween(todayKey, key);
    var items = L.dayItems(state, key, now);
    setText(el.dlgKicker, diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : diff > 0 ? 'In ' + diff + ' days' : -diff + ' days ago');
    setText(el.dlgTitle, L.formatKeyLong(key));
    var toDo = items.reviews.filter(function (r) { return !r.done; }).length;
    var bits = [];
    if (items.exams.length) bits.push(L.plural(items.exams.length, 'exam'));
    if (items.reviews.length) bits.push(toDo ? L.plural(toDo, 'review') + ' to do' : 'all reviews done');
    if (items.studied.length) bits.push(L.plural(items.studied.length, 'topic') + ' studied');
    setText(el.dlgSummary, bits.join(' \u00B7 '));
    el.dlgPrev.disabled = !L.isDateKey(L.addDaysKey(key, -1));
    el.dlgNext.disabled = !L.isDateKey(L.addDaysKey(key, 1));

    el.dlgExamsBox.hidden = !items.exams.length;
    setText(el.dlgExamsBox.querySelector('h3'), items.exams.length > 1 ? 'Exams' : 'Exam');
    el.dlgExams.replaceChildren.apply(el.dlgExams, items.exams.map(function (c) {
      return h('li', { class: 'dlg-exam' }, [
        h('span', { class: 'star', 'aria-hidden': 'true', text: '\u2605' }),
        h('div', null, [h('strong', { text: c.exam.name }), h('span', { text: L.countdownText(c.daysLeft) + (c.status === 'today' ? ' \u2014 good luck!' : '') })])
      ]);
    }));

    var focus = rememberCheckbox(el.dlgReviews);
    el.dlgReviewsBox.hidden = !items.reviews.length;
    el.dlgReviews.replaceChildren.apply(el.dlgReviews, items.reviews.map(function (r) {
      var cb = h('input', { type: 'checkbox', 'data-entry': r.entryId, 'data-offset': String(r.offset), 'aria-label': reviewLabel(r) });
      cb.checked = r.done;
      return h('li', { class: 'dlg-item st-' + r.status }, [h('label', null, [
        cb,
        h('span', { 'aria-hidden': 'true' }, [
          h('span', { class: 'big', text: r.topic }),
          h('span', { class: 'sub', text: L.ordinal(r.n) + ' review \u00B7 studied ' + L.formatKeyShort(r.studied) + ' (+' + r.offset + ' ' + (r.offset === 1 ? 'day' : 'days') + ')' +
            (r.status === 'overdue' ? ' \u00B7 overdue' : r.status === 'done' ? ' \u00B7 done' : '') })
        ])
      ])]);
    }));
    if (focus) { var f = el.dlgReviews.querySelector(focus); if (f) f.focus({ preventScroll: true }); }

    el.dlgStudiedBox.hidden = !items.studied.length;
    var total = state.plan.intervals.length;
    el.dlgStudied.replaceChildren.apply(el.dlgStudied, items.studied.map(function (e) {
      var done = e.reviewed.filter(function (o) { return state.plan.intervals.indexOf(o) >= 0; }).length;
      var next = L.reviewsForEntry(state, e, todayKey).filter(function (r) { return !r.done; })[0];
      return h('li', { class: 'dlg-item' }, [
        h('span', { class: 'mark', 'aria-hidden': 'true' }),
        h('span', null, [
          h('span', { class: 'big', text: e.topic }),
          h('span', { class: 'sub', text: done + '/' + total + ' reviews done' + (next ? ' \u00B7 next on ' + L.formatKeyShort(next.date) : '') })
        ])
      ]);
    }));
    el.dlgEmpty.hidden = !!(items.exams.length || items.reviews.length || items.studied.length);
  }

  function openDay(key) {
    selectDay(key, false);
    if (!dialogOpen()) {
      if (typeof el.dayDialog.showModal === 'function') el.dayDialog.showModal();
      else el.dayDialog.setAttribute('open', '');
    }
    ui.sigs.plan = null;
    renderAll();
    el.dlgClose.focus();
  }
  function closeDay() {
    if (typeof el.dayDialog.close === 'function') el.dayDialog.close();
    else { el.dayDialog.removeAttribute('open'); afterClose(); }
  }
  function afterClose() {
    var cell = el.calBody.querySelector('[data-key="' + ui.calSelected + '"]');
    if (cell) cell.focus({ preventScroll: true });
  }
  el.dayDialog.addEventListener('close', afterClose);
  el.dlgClose.addEventListener('click', closeDay);
  // click on the dark backdrop closes it
  el.dayDialog.addEventListener('click', function (e) { if (e.target === el.dayDialog) closeDay(); });
  el.dlgPrev.addEventListener('click', function () { selectDay(L.addDaysKey(ui.calSelected, -1), false); });
  el.dlgNext.addEventListener('click', function () { selectDay(L.addDaysKey(ui.calSelected, 1), false); });
  el.dayDialog.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if (e.key === 'ArrowLeft' && !el.dlgPrev.disabled) { e.preventDefault(); el.dlgPrev.click(); }
    if (e.key === 'ArrowRight' && !el.dlgNext.disabled) { e.preventDefault(); el.dlgNext.click(); }
  });
  el.dlgForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var topic = el.dlgTopic.value;
    if (!topic.trim()) { el.dlgTopic.focus(); announce('Write what you studied.'); return; }
    var key = ui.calSelected;
    var entry = mutate(function (s, now) { return L.planAdd(s, key, topic, now); });
    el.dlgTopic.value = '';
    el.dlgTopic.focus();
    if (entry) announce('Added ' + entry.topic + ' on ' + L.formatKeyLong(key) + '.');
  });

  function renderExams(now) {
    var list = L.examCountdowns(state, now);
    var upcoming = list.filter(function (c) { return c.daysLeft >= 0; }).length;
    setText(el.examCount, list.length ? L.plural(upcoming, 'upcoming exam') : '');
    el.examEmpty.hidden = list.length > 0;
    var a = document.activeElement;
    var keep = a && el.examList.contains(a) && a.closest('li') ? { id: a.closest('li').getAttribute('data-id'), cls: (a.className || '').split(' ').pop() } : null;
    el.examList.replaceChildren.apply(el.examList, list.map(function (c) {
      var x = c.exam;
      if (ui.examEditingId === x.id) {
        var n = h('input', { type: 'text', class: 'edit-input', 'aria-label': 'Exam name', maxlength: '80' });
        n.value = x.name;
        var d = h('input', { type: 'date', class: 'edit-input', 'aria-label': 'Exam date', min: '1970-01-01', max: '9999-12-31', value: x.date });
        return h('li', { class: 'exam editing', 'data-id': x.id }, [h('div', { class: 'edit-row' }, [
          n, d,
          h('button', { type: 'button', class: 'btn small primary save-exam', text: 'Save' }),
          h('button', { type: 'button', class: 'btn small cancel-exam', text: 'Cancel' })
        ])]);
      }
      var cls = 'exam ' + (c.status === 'past' ? 'past' : c.status === 'today' ? 'today' : c.daysLeft <= 7 ? 'soon' : 'upcoming');
      var num = c.status === 'today' ? '!' : c.status === 'past' ? '\u2713' : String(c.daysLeft);
      var unit = c.status === 'today' ? 'today' : c.status === 'past' ? 'done' : c.daysLeft === 1 ? 'day left' : 'days left';
      var when = L.countdownText(c.daysLeft) + (c.status === 'today' ? ' \u2014 good luck!' : '');
      return h('li', { class: cls, 'data-id': x.id }, [
        h('div', { class: 'exam-info' }, [
          h('span', { class: 'exam-name', text: x.name }),
          h('button', { type: 'button', class: 'exam-date-btn', text: keyMedium(x.date),
            'aria-label': L.formatKeyLong(x.date) + '. Show on the calendar' }),
          c.status === 'upcoming' ? h('span', { class: 'sr-only', text: when }) : h('span', { class: 'exam-when', text: when })
        ]),
        h('div', { class: 'exam-count', 'aria-hidden': 'true' }, [
          h('span', { class: 'exam-num', text: num }),
          h('span', { class: 'exam-unit', text: unit })
        ]),
        h('div', { class: 'exam-actions' }, [
          h('button', { type: 'button', class: 'icon-btn edit-exam', 'aria-label': 'Edit ' + x.name, title: 'Edit', html: ICON_EDIT }),
          h('button', { type: 'button', class: 'icon-btn delete-exam', 'aria-label': 'Delete ' + x.name, title: 'Delete', html: ICON_TRASH })
        ])
      ]);
    }));
    if (keep) {
      var li = el.examList.querySelector('li[data-id="' + keep.id + '"]');
      var t = li && (li.querySelector('.' + keep.cls) || li.querySelector('button, input'));
      if (t) t.focus({ preventScroll: true });
    }
  }

  function renderLog() {
    var entries = L.planEntries(state);
    setText(el.logCount, entries.length ? L.plural(entries.length, 'topic') : '');
    el.planEmpty.hidden = entries.length > 0;
    var keepFocus = document.activeElement && el.planBody.contains(document.activeElement) && document.activeElement.closest('tr')
      ? { id: document.activeElement.closest('tr').getAttribute('data-id'), cls: document.activeElement.className } : null;
    var intervals = state.plan.intervals.length;
    el.planBody.replaceChildren.apply(el.planBody, entries.map(function (e) {
      if (ui.planEditingId === e.id) {
        var d = h('input', { type: 'date', class: 'edit-input', 'aria-label': 'Date', value: e.date });
        var t = h('input', { type: 'text', class: 'edit-input', 'aria-label': 'Topic', maxlength: '120', list: 'topicSuggestions' });
        t.value = e.topic;
        return h('tr', { 'data-id': e.id, class: 'editing' }, [h('td', { colspan: '4' }, [h('div', { class: 'edit-row' }, [
          d, t,
          h('button', { type: 'button', class: 'btn small primary save-edit', text: 'Save' }),
          h('button', { type: 'button', class: 'btn small cancel-edit', text: 'Cancel' })
        ])])]);
      }
      var done = e.reviewed.filter(function (o) { return state.plan.intervals.indexOf(o) >= 0; }).length;
      return h('tr', { 'data-id': e.id }, [
        h('td', { class: 'date-cell', text: keyMedium(e.date) }),
        h('td', { class: 'topic-cell' }, [h('span', { class: 'date-inline', 'aria-hidden': 'true', text: keyMedium(e.date) }), e.topic]),
        h('td', { class: 'num' }, [h('span', {
          class: 'progress-txt' + (done === intervals ? ' complete' : ''), text: done + '/' + intervals,
          'aria-label': done + ' of ' + intervals + ' reviews done'
        })]),
        h('td', { class: 'actions' }, [
          h('button', { type: 'button', class: 'icon-btn edit-entry', 'aria-label': 'Edit ' + e.topic, title: 'Edit', html: ICON_EDIT }),
          h('button', { type: 'button', class: 'icon-btn delete-entry', 'aria-label': 'Delete ' + e.topic, title: 'Delete', html: ICON_TRASH })
        ])
      ]);
    }));
    if (keepFocus) {
      var row = el.planBody.querySelector('tr[data-id="' + keepFocus.id + '"]');
      var target = row && (row.querySelector('.' + keepFocus.cls.split(' ').pop()) || row.querySelector('button, input'));
      if (target) target.focus({ preventScroll: true });
    }
    // suggestions: earlier topics and Pomodoro tasks
    var seen = {};
    var opts = [];
    entries.map(function (e) { return e.topic; }).concat(L.openTasks(state).map(function (t) { return t.title; })).forEach(function (t) {
      if (!seen[t.toLowerCase()]) { seen[t.toLowerCase()] = 1; opts.push(h('option', { value: t })); }
    });
    el.topicSuggestions.replaceChildren.apply(el.topicSuggestions, opts.slice(0, 40));
  }

  function renderIntervals() {
    var a = document.activeElement;
    var focusIdx = a && el.intervalList.contains(a) ? Number(a.getAttribute('data-i')) : -1;
    var focusRemove = a && a.classList && a.classList.contains('rm-interval');
    var list = state.plan.intervals;
    el.intervalList.replaceChildren.apply(el.intervalList, list.map(function (d, i) {
      var input = h('input', { type: 'number', min: '1', max: '365', step: '1', inputmode: 'numeric', 'data-i': String(i),
        'aria-label': L.ordinal(i + 1) + ' review: days after studying' });
      input.value = String(d);
      return h('div', { class: 'interval-item' }, [
        h('span', { 'aria-hidden': 'true', text: L.ordinal(i + 1) }),
        input,
        h('button', { type: 'button', class: 'icon-btn rm-interval', 'data-i': String(i), html: ICON_X,
          'aria-label': 'Remove the ' + L.ordinal(i + 1) + ' review', disabled: list.length <= 1 ? true : null })
      ]);
    }));
    el.addInterval.disabled = list.length >= L.MAX_INTERVALS;
    if (focusIdx >= 0) {
      var sel = focusRemove ? '.rm-interval' : 'input';
      var items = el.intervalList.querySelectorAll(sel);
      var target = items[Math.min(focusIdx, items.length - 1)];
      if (target && !target.disabled) target.focus({ preventScroll: true });
      else if (items.length) el.intervalList.querySelector('input').focus({ preventScroll: true });
    }
  }

  function reviewPill(r) {
    var cb = h('input', { type: 'checkbox', 'data-entry': r.entryId, 'data-offset': String(r.offset), 'aria-label': reviewLabel(r) });
    cb.checked = r.done;
    return h('label', { class: 'rv st-' + r.status, title: L.ordinal(r.n) + ' review \u00B7 ' + STATUS_TEXT[r.status] }, [
      cb,
      h('span', { class: 'rv-date', 'aria-hidden': 'true', text: L.formatKeyShort(r.date) }),
      h('span', { class: 'rv-n', 'aria-hidden': 'true', text: '+' + r.offset + 'd' })
    ]);
  }

  function rememberCheckbox(container) {
    var a = document.activeElement;
    if (!a || !container.contains(a) || !a.hasAttribute('data-entry')) return null;
    return '[data-entry="' + a.getAttribute('data-entry') + '"][data-offset="' + a.getAttribute('data-offset') + '"]';
  }

  function renderReviews(now, sum) {
    var pills = [];
    if (sum.overdue) pills.push(h('span', { class: 'sum-pill overdue', text: 'Overdue: ' + sum.overdue }));
    pills.push(h('span', { class: 'sum-pill today', text: 'Due today: ' + sum.today }));
    pills.push(h('span', { class: 'sum-pill', text: 'Upcoming: ' + sum.upcoming }));
    el.reviewSummary.replaceChildren.apply(el.reviewSummary, pills);
    el.showCompleted.checked = ui.showCompleted;

    var all = L.reviewSchedule(state, now);
    var rows = all.filter(function (r) { return ui.showCompleted || !r.complete; });
    var focus = rememberCheckbox(el.reviewBody);
    el.reviewBody.replaceChildren.apply(el.reviewBody, rows.map(function (r) {
      return h('tr', null, [
        h('td', { class: 'review-topic' }, [r.entry.topic, h('small', { text: 'Studied ' + keyMedium(r.entry.date) + (r.complete ? ' \u00B7 all done' : '') })]),
        h('td', null, [h('div', { class: 'rv-list' }, r.reviews.map(reviewPill))])
      ]);
    }));
    if (focus) { var f = el.reviewBody.querySelector(focus); if (f) f.focus({ preventScroll: true }); }
    el.reviewEmpty.hidden = rows.length > 0;
    setText(el.reviewEmpty, all.length ? 'All reviews are done. Nice work!' : 'Log what you study and your review days will appear here.');
  }

  function dayAria(d) {
    var parts = [L.formatKeyLong(d.key) + (d.isToday ? ', today' : '')];
    if (d.studied.length) parts.push('studied: ' + d.studied.map(function (e) { return e.topic; }).join(', '));
    if (d.reviews.length) parts.push('reviews: ' + d.reviews.map(function (r) { return r.topic + ' (' + STATUS_TEXT[r.status] + ')'; }).join(', '));
    if (d.exams && d.exams.length) parts.unshift(L.formatKeyLong(d.key) + (d.isToday ? ', today' : '') + '. Exam: ' + d.exams.map(function (c) { return c.exam.name; }).join(', '));
    if (d.exams && d.exams.length) parts.splice(1, 1);
    if (!d.studied.length && !d.reviews.length && !(d.exams && d.exams.length)) parts.push('nothing planned');
    return parts.join('. ');
  }

  function renderCalendar(now) {
    var cal = L.calendarMonth(state, ui.calYear, ui.calMonthIdx, now);
    setText(el.calMonth, cal.title);
    if (!el.calMonthSel.options.length) {
      for (var mi = 0; mi < 12; mi++) el.calMonthSel.appendChild(h('option', { value: String(mi), text: L.formatMonth(new Date(2026, mi, 1).getTime()).split(' ')[0] }));
    }
    el.calMonthSel.value = String(ui.calMonthIdx);
    if (document.activeElement !== el.calYearInput) el.calYearInput.value = String(ui.calYear);
    el.prevMonth.disabled = ui.calYear <= L.MIN_YEAR && ui.calMonthIdx === 0;
    el.nextMonth.disabled = ui.calYear >= L.MAX_YEAR && ui.calMonthIdx === 11;
    if (!el.calHead.children.length) {
      el.calHead.replaceChildren.apply(el.calHead, cal.weeks[0].map(function (d) {
        return h('th', { scope: 'col', abbr: L.formatDayLong(d.ts).split(' ')[0], text: L.formatWeekday(d.ts) });
      }));
    }
    var a = document.activeElement;
    var focusKey = a && el.calBody.contains(a) ? a.getAttribute('data-key') : null;
    var MAX = 4;
    el.calBody.replaceChildren.apply(el.calBody, cal.weeks.map(function (week) {
      return h('tr', null, week.map(function (d) {
        var events = d.exams.map(function (c) { return h('span', { class: 'ev ev-exam', text: c.exam.name }); })
          .concat(d.studied.map(function (e) { return h('span', { class: 'ev ev-studied', text: e.topic }); }))
          .concat(d.reviews.map(function (r) { return h('span', { class: 'ev ev-review st-' + r.status, text: r.topic }); }));
        var shown = events.slice(0, MAX);
        if (events.length > MAX) shown.push(h('span', { class: 'ev-more', text: '+' + (events.length - MAX) + ' more' }));
        var dots = d.exams.map(function () { return h('i', { class: 'dot-exam' }); })
          .concat(d.studied.map(function () { return h('i', { class: 'dot-studied' }); }))
          .concat(d.reviews.map(function (r) { return h('i', { class: r.status === 'done' ? 'dot-done' : r.status === 'overdue' ? 'dot-overdue' : 'dot-review' }); }))
          .slice(0, 6);
        var btn = h('button', {
          type: 'button', class: 'cal-day' + (d.inMonth ? '' : ' out') + (d.isToday ? ' today' : '') + (d.key === ui.calSelected ? ' selected' : ''),
          'data-key': d.key, 'aria-label': dayAria(d), 'aria-haspopup': 'dialog',
          'aria-current': d.isToday ? 'date' : null, tabindex: d.key === ui.calSelected ? '0' : '-1'
        }, [
          h('span', { class: 'cal-num', 'aria-hidden': 'true' }, [h('span', { text: String(d.day) })]),
          h('span', { class: 'cal-events', 'aria-hidden': 'true' }, shown),
          h('span', { class: 'cal-dots', 'aria-hidden': 'true' }, dots)
        ]);
        return h('td', null, [btn]);
      }));
    }));
    // keep one day reachable with Tab even when the selected day is in another month
    if (!el.calBody.querySelector('[tabindex="0"]')) {
      var first = el.calBody.querySelector('.cal-day.today') || el.calBody.querySelector('.cal-day:not(.out)');
      if (first) first.setAttribute('tabindex', '0');
    }
    if (focusKey) { var again = el.calBody.querySelector('[data-key="' + focusKey + '"]'); if (again) again.focus({ preventScroll: true }); }

    // details of the selected day
    var key = ui.calSelected;
    var items = L.dayItems(state, key, now);
    setText(el.detailTitle, (key === L.dayKey(now) ? 'Today \u00B7 ' : '') + L.formatKeyLong(key));
    var focus = rememberCheckbox(el.detailList);
    var lis = items.exams.map(function (c) {
      return h('li', null, [h('span', { class: 'kind exam', text: 'Exam' }), h('span', { class: 'txt', text: c.exam.name + ' \u00B7 ' + L.countdownText(c.daysLeft) })]);
    }).concat(items.studied.map(function (e) {
      return h('li', null, [h('span', { class: 'kind studied', text: 'Studied' }), h('span', { class: 'txt', text: e.topic })]);
    })).concat(items.reviews.map(function (r) {
      var cb = h('input', { type: 'checkbox', 'data-entry': r.entryId, 'data-offset': String(r.offset), 'aria-label': reviewLabel(r) });
      cb.checked = r.done;
      return h('li', { class: r.done ? 'is-done' : '' }, [h('label', null, [
        cb,
        h('span', { class: 'kind review', 'aria-hidden': 'true', text: 'Review' }),
        h('span', { 'aria-hidden': 'true' }, [
          h('span', { class: 'txt', text: r.topic }),
          h('span', { class: 'sub', text: L.ordinal(r.n) + ' review \u00B7 studied ' + L.formatKeyShort(r.studied) + (r.status === 'overdue' ? ' \u00B7 overdue' : '') })
        ])
      ])]);
    }));
    el.detailList.replaceChildren.apply(el.detailList, lis);
    el.detailEmpty.hidden = lis.length > 0;
    if (focus) { var f = el.detailList.querySelector(focus); if (f) f.focus({ preventScroll: true }); }
  }

  function showMonthOf(key) {
    var d = new Date(L.keyToTs(key));
    ui.calYear = d.getFullYear();
    ui.calMonthIdx = d.getMonth();
  }

  function selectDay(key, focus) {
    if (!L.isDateKey(key)) return;
    ui.calSelected = key;
    var d = new Date(L.keyToTs(key));
    if (d.getFullYear() !== ui.calYear || d.getMonth() !== ui.calMonthIdx) showMonthOf(key);
    renderAll();
    if (focus) { var b = el.calBody.querySelector('[data-key="' + key + '"]'); if (b) b.focus(); }
  }

  /* ---------------- toast ---------------- */

  function toast(text, undoFn) {
    clearTimeout(ui.toastTimer);
    ui.undoFn = undoFn || null;
    el.toastText.textContent = text;
    el.undoBtn.hidden = !undoFn;
    el.toast.hidden = false;
    ui.toastTimer = setTimeout(function () { el.toast.hidden = true; ui.undoFn = null; }, undoFn ? 8000 : 3500);
  }

  /* ---------------- events ---------------- */

  el.addForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var title = el.newTask.value;
    if (!title.trim()) { el.newTask.focus(); return; }
    var t = mutate(function (s, now) { return L.addTask(s, title, now); });
    el.newTask.value = '';
    el.newTask.focus();
    if (t) announce('Added ' + t.title + '.');
  });

  function onListClick(e) {
    var li = e.target.closest('li[data-id]');
    if (!li) return;
    var id = li.getAttribute('data-id');
    if (e.target.closest('.task-main')) {
      var st = L.studyTimer(state);
      var switching = st && st.kind === 'countdown' && st.taskId !== id;
      mutate(function (s, now) { L.selectTask(s, id, now); });
      if (switching) { var nt = L.findTask(state, id); if (nt) announce('Countdown continues with ' + nt.title + '.'); }
      ui.choice = null;
      renderAll();
    } else if (e.target.closest('.rename')) {
      startEdit(id);
    } else if (e.target.closest('.delete')) {
      var t = L.findTask(state, id);
      var ok = mutate(function (s, now) { return L.deleteTask(s, id, now); });
      if (ok && t) toast('Deleted ' + quote(t.title) + '.', function () {
        mutate(function (s) { L.undoDelete(s, id); });
        announce('Task restored.');
        var row = document.querySelector('li[data-id="' + id + '"] .task-main');
        if (row) row.focus();
      });
    }
  }
  function onListChange(e) {
    if (e.target.type !== 'checkbox') return;
    var li = e.target.closest('li[data-id]');
    var id = li.getAttribute('data-id');
    var t = L.findTask(state, id);
    if (e.target.checked) {
      mutate(function (s, now) { return L.completeTask(s, id, now); });
      cheer(Date.now());
      chime('end');
      ui.choice = null;
      announce((t ? t.title : 'Task') + ' done. Well done!');
    } else {
      mutate(function (s) { return L.reopenTask(s, id); });
      announce((t ? t.title : 'Task') + ' reopened.');
    }
    renderAll();
  }
  [el.taskList, el.doneList].forEach(function (list) {
    list.addEventListener('click', onListClick);
    list.addEventListener('change', onListChange);
  });

  el.undoBtn.addEventListener('click', function () {
    var fn = ui.undoFn;
    el.toast.hidden = true;
    ui.undoFn = null;
    if (fn) fn();
  });

  /* ---------------- study plan events ---------------- */

  function planError(input, msg) {
    setText(el.planMsg, msg);
    [el.planDate, el.planTopic].forEach(function (i) { i.removeAttribute('aria-invalid'); });
    if (input) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
  }

  el.planForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var date = el.planDate.value;
    var topic = el.planTopic.value;
    if (!L.isDateKey(date)) return planError(el.planDate, 'Pick a date.');
    if (!topic.trim()) return planError(el.planTopic, 'Write what you studied.');
    planError(null, '');
    var entry = mutate(function (s, now) { return L.planAdd(s, date, topic, now); });
    if (!entry) return;
    el.planTopic.value = '';
    el.planTopic.focus();
    selectDay(date, false);
    var first = L.reviewsForEntry(state, entry, L.dayKey(Date.now()))[0];
    announce('Added ' + entry.topic + ' on ' + L.formatKeyLong(date) + '.' + (first ? ' First review on ' + L.formatKeyLong(first.date) + '.' : ''));
  });

  function saveEdit(row) {
    var id = row.getAttribute('data-id');
    var inputs = row.querySelectorAll('input');
    var date = inputs[0].value, topic = inputs[1].value;
    if (!L.isDateKey(date)) { setText(el.planMsg, 'Pick a valid date.'); inputs[0].focus(); return; }
    if (!topic.trim()) { setText(el.planMsg, 'The topic can\u2019t be empty.'); inputs[1].focus(); return; }
    setText(el.planMsg, '');
    ui.planEditingId = null;
    mutate(function (s) { L.planUpdate(s, id, date, topic); });
    var btn = el.planBody.querySelector('tr[data-id="' + id + '"] .edit-entry');
    if (btn) btn.focus();
    announce('Saved.');
  }
  function cancelEdit(id) {
    ui.planEditingId = null;
    setText(el.planMsg, '');
    renderAll();
    var btn = el.planBody.querySelector('tr[data-id="' + id + '"] .edit-entry');
    if (btn) btn.focus();
  }

  el.planBody.addEventListener('click', function (e) {
    var row = e.target.closest('tr[data-id]');
    if (!row) return;
    var id = row.getAttribute('data-id');
    if (e.target.closest('.edit-entry')) {
      ui.planEditingId = id;
      renderAll();
      var input = el.planBody.querySelector('tr[data-id="' + id + '"] input[type="text"]');
      if (input) { input.focus(); input.select(); }
    } else if (e.target.closest('.save-edit')) {
      saveEdit(row);
    } else if (e.target.closest('.cancel-edit')) {
      cancelEdit(id);
    } else if (e.target.closest('.delete-entry')) {
      var entry = L.findEntry(state, id);
      var next = row.nextElementSibling || row.previousElementSibling;
      var ok = mutate(function (s) { return L.planDelete(s, id); });
      if (ok && entry) {
        var focusNext = next && el.planBody.querySelector('tr[data-id="' + next.getAttribute('data-id') + '"] .delete-entry');
        (focusNext || el.planTopic).focus();
        toast('Deleted ' + quote(entry.topic) + ' from your study log.', function () {
          mutate(function (s) { L.planRestore(s, id); });
          announce(entry.topic + ' restored.');
        });
      }
    }
  });
  el.planBody.addEventListener('keydown', function (e) {
    var row = e.target.closest('tr.editing');
    if (!row || e.target.tagName !== 'INPUT') return;
    if (e.key === 'Enter') { e.preventDefault(); saveEdit(row); }
    else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(row.getAttribute('data-id')); }
  });

  function onReviewToggle(e) {
    var cb = e.target;
    if (!cb.hasAttribute || !cb.hasAttribute('data-entry')) return;
    var id = cb.getAttribute('data-entry');
    var off = Number(cb.getAttribute('data-offset'));
    var done = cb.checked;
    mutate(function (s) { return L.toggleReview(s, id, off, done); });
    var entry = L.findEntry(state, id);
    announce((entry ? entry.topic : 'Review') + ': review ' + (done ? 'done.' : 'not done yet.'));
  }
  el.reviewBody.addEventListener('change', onReviewToggle);
  el.detailList.addEventListener('change', onReviewToggle);
  el.dlgReviews.addEventListener('change', onReviewToggle);

  el.showCompleted.addEventListener('change', function () { ui.showCompleted = el.showCompleted.checked; renderAll(); });

  function intervalValues() {
    return Array.prototype.map.call(el.intervalList.querySelectorAll('input'), function (i) { return i.value; });
  }
  function commitIntervals(list, note) {
    var bad = list.some(function (v) { var n = Number(v); return v === '' || !isFinite(n) || n !== Math.round(n) || n < 1 || n > 365; });
    if (bad) { setText(el.intervalMsg, 'Use whole days from 1 to 365.'); return; }
    var clean = L.sanitizeIntervals(list);
    mutate(function (s) { L.setIntervals(s, clean); });
    setText(el.intervalMsg, note || (clean.length < list.length ? 'Duplicate days were merged.' : ''));
    announce('Reviews after ' + clean.join(', ') + ' days.');
  }
  el.intervalList.addEventListener('change', function (e) {
    if (e.target.tagName === 'INPUT') commitIntervals(intervalValues());
  });
  el.intervalList.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT' && e.key === 'Enter') { e.preventDefault(); commitIntervals(intervalValues()); }
  });
  el.intervalList.addEventListener('click', function (e) {
    var b = e.target.closest('.rm-interval');
    if (!b || b.disabled) return;
    var list = state.plan.intervals.slice();
    list.splice(Number(b.getAttribute('data-i')), 1);
    commitIntervals(list);
  });
  el.addInterval.addEventListener('click', function () {
    var list = state.plan.intervals.slice();
    if (list.length >= L.MAX_INTERVALS) return;
    var n = Math.min(365, (list[list.length - 1] || 0) + 3);
    while (list.indexOf(n) >= 0 && n > 1) n -= 1;
    if (list.indexOf(n) >= 0) return;
    list.push(n);
    commitIntervals(list);
    var inputs = el.intervalList.querySelectorAll('input');
    var idx = L.sanitizeIntervals(list).indexOf(n);
    if (inputs[idx]) { inputs[idx].focus(); inputs[idx].select(); }
  });
  el.resetIntervals.addEventListener('click', function () { commitIntervals(L.DEFAULT_INTERVALS.slice(), 'Back to 1, 3, 6 and 9 days.'); });

  el.calBody.addEventListener('click', function (e) {
    var b = e.target.closest('.cal-day');
    if (b) openDay(b.getAttribute('data-key'));
  });
  el.calBody.addEventListener('keydown', function (e) {
    var b = e.target.closest('.cal-day');
    if (!b) return;
    var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    selectDay(L.addDaysKey(b.getAttribute('data-key'), step), true);
  });
  function moveMonth(n) {
    var d = new Date(ui.calYear, ui.calMonthIdx + n, 1);
    if (d.getFullYear() < L.MIN_YEAR || d.getFullYear() > L.MAX_YEAR) return;
    ui.calYear = d.getFullYear();
    ui.calMonthIdx = d.getMonth();
    renderAll();
  }

  // Jump straight to any month and year (1970-9999), e.g. June 2030.
  function jumpToMonth() {
    var y = Math.round(Number(el.calYearInput.value));
    if (!isFinite(y) || y < L.MIN_YEAR || y > L.MAX_YEAR || String(el.calYearInput.value).trim() === '') {
      el.calYearInput.value = String(ui.calYear);
      announce('Enter a year from ' + L.MIN_YEAR + ' to ' + L.MAX_YEAR + '.');
      return;
    }
    ui.calYear = y;
    ui.calMonthIdx = Number(el.calMonthSel.value);
    renderAll();
  }
  el.calMonthSel.addEventListener('change', jumpToMonth);
  el.calGo.addEventListener('click', jumpToMonth);
  el.calYearInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); jumpToMonth(); } });
  el.calYearInput.addEventListener('change', jumpToMonth);

  /* exams */
  function examError(input, msg) {
    setText(el.examMsg, msg);
    [el.examName, el.examDate].forEach(function (i) { i.removeAttribute('aria-invalid'); });
    if (input) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
  }
  [el.examName, el.examDate, el.planDate, el.planTopic].forEach(function (i) {
    i.addEventListener('input', function () { i.removeAttribute('aria-invalid'); });
  });
  el.examForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = el.examName.value, date = el.examDate.value;
    if (!name.trim()) return examError(el.examName, 'Write the name of the exam.');
    if (!L.isDateKey(date)) return examError(el.examDate, 'Pick the exam date (years 1970 to 9999).');
    examError(null, '');
    var x = mutate(function (s, now) { return L.examAdd(s, name, date, now); });
    if (!x) return;
    el.examName.value = '';
    el.examDate.value = '';
    el.examName.focus();
    var days = L.daysBetween(L.dayKey(Date.now()), x.date);
    announce(x.name + ' added: ' + L.countdownText(days) + '.');
  });
  function saveExam(li) {
    var id = li.getAttribute('data-id');
    var inputs = li.querySelectorAll('input');
    if (!inputs[0].value.trim()) { setText(el.examMsg, 'The exam name can\u2019t be empty.'); inputs[0].focus(); return; }
    if (!L.isDateKey(inputs[1].value)) { setText(el.examMsg, 'Pick a valid date (years 1970 to 9999).'); inputs[1].focus(); return; }
    setText(el.examMsg, '');
    var name = inputs[0].value, date = inputs[1].value;
    ui.examEditingId = null;
    mutate(function (s) { L.examUpdate(s, id, name, date); });
    var b = el.examList.querySelector('li[data-id="' + id + '"] .edit-exam');
    if (b) b.focus();
    announce('Saved.');
  }
  function cancelExam(id) {
    ui.examEditingId = null;
    setText(el.examMsg, '');
    renderAll();
    var b = el.examList.querySelector('li[data-id="' + id + '"] .edit-exam');
    if (b) b.focus();
  }
  el.examList.addEventListener('click', function (e) {
    var li = e.target.closest('li[data-id]');
    if (!li) return;
    var id = li.getAttribute('data-id');
    var x = L.findExam(state, id);
    if (e.target.closest('.edit-exam')) {
      ui.examEditingId = id;
      renderAll();
      var input = el.examList.querySelector('li[data-id="' + id + '"] input[type="text"]');
      if (input) { input.focus(); input.select(); }
    } else if (e.target.closest('.save-exam')) {
      saveExam(li);
    } else if (e.target.closest('.cancel-exam')) {
      cancelExam(id);
    } else if (e.target.closest('.delete-exam')) {
      if (mutate(function (s) { return L.examDelete(s, id); }) && x) {
        el.examName.focus();
        toast('Deleted the ' + quote(x.name) + ' exam.', function () {
          mutate(function (s) { L.examRestore(s, id); });
          announce(x.name + ' restored.');
        });
      }
    } else if (e.target.closest('.exam-date-btn') && x) {
      selectDay(x.date, false);
      var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.querySelector('.calendar-card').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      var cell = el.calBody.querySelector('[data-key="' + x.date + '"]');
      if (cell) cell.focus({ preventScroll: true });
    }
  });
  el.examList.addEventListener('keydown', function (e) {
    var li = e.target.closest('li.editing');
    if (!li || e.target.tagName !== 'INPUT') return;
    if (e.key === 'Enter') { e.preventDefault(); saveExam(li); }
    else if (e.key === 'Escape') { e.preventDefault(); cancelExam(li.getAttribute('data-id')); }
  });
  el.prevMonth.addEventListener('click', function () { moveMonth(-1); });
  el.nextMonth.addEventListener('click', function () { moveMonth(1); });
  el.thisMonth.addEventListener('click', function () { selectDay(L.dayKey(Date.now()), false); });
  el.logOnDay.addEventListener('click', function () {
    el.planDate.value = ui.calSelected;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.planForm.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    el.planTopic.focus({ preventScroll: true });
  });

  el.durations.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (!chip || !state.selectedId) return;
    ui.choice = { taskId: state.selectedId, minutes: Number(chip.getAttribute('data-min')) };
    el.customMin.value = '';
    renderAll();
  });
  el.customMin.addEventListener('input', function () {
    var m = L.clampMinutes(el.customMin.value);
    el.customMin.setCustomValidity(el.customMin.value === '' || m ? '' : 'Enter 1 to 240 minutes');
    if (m && state.selectedId) { ui.choice = { taskId: state.selectedId, minutes: m }; renderAll(); }
  });
  el.customMin.addEventListener('blur', function () {
    if (!L.clampMinutes(el.customMin.value)) { el.customMin.setCustomValidity(''); renderAll(); }
  });
  el.customMin.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); el.startBtn.click(); }
  });

  el.startBtn.addEventListener('click', function () {
    if (timerKind(timerMode()) === 'countdown') {
      var cm = cdMinutes();
      var started = mutate(function (s, now) { return L.startCountdown(s, cm, now); });
      if (started) { ui.cdChoice = null; announce('Countdown started: ' + L.formatDuration(cm * L.MINUTE) + '.'); }
      return;
    }
    var minutes = currentMinutes();
    var ok = mutate(function (s, now) { return L.startTimer(s, s.selectedId, minutes, now); });
    if (ok) announce('Pomodoro started: ' + minutes + ' minutes.');
  });

  el.kindSwitch.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-kind]');
    if (!b || b.disabled) return;
    var k = b.getAttribute('data-kind');
    mutate(function (s) {
      if (s.timer) return;
      s.settings.timerKind = k;
      s.finished = null;
      if (k === 'countdown') s.prompt = null;
    });
    announce(k === 'countdown' ? 'Countdown mode.' : 'Pomodoro mode.');
  });
  el.cdDurations.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (!chip) return;
    ui.cdChoice = Number(chip.getAttribute('data-cd'));
    el.cdHours.value = '';
    el.cdMins.value = '';
    renderAll();
  });
  function onCdInput() {
    var hrs = el.cdHours.value === '' ? 0 : Number(el.cdHours.value);
    var mins = el.cdMins.value === '' ? 0 : Number(el.cdMins.value);
    var empty = el.cdHours.value === '' && el.cdMins.value === '';
    var okParts = hrs >= 0 && hrs <= 16 && mins >= 0 && mins <= 59 && Math.floor(hrs) === hrs && Math.floor(mins) === mins;
    var m = okParts ? L.clampCountdown(hrs * 60 + mins) : null;
    var msg = empty || m ? '' : 'Enter between 1 minute and 16 hours';
    el.cdHours.setCustomValidity(msg);
    el.cdMins.setCustomValidity(msg);
    if (m) { ui.cdChoice = m; renderAll(); }
  }
  [el.cdHours, el.cdMins].forEach(function (inp) {
    inp.addEventListener('input', onCdInput);
    inp.addEventListener('blur', function () {
      setTimeout(function () {
        if (document.activeElement === el.cdHours || document.activeElement === el.cdMins) return;
        el.cdHours.setCustomValidity(''); el.cdMins.setCustomValidity('');
        renderAll();
      }, 0);
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); el.startBtn.click(); }
    });
  });
  el.cdBreakBtn.addEventListener('click', function () { takeBreak(L.suggestedBreak(state)); });
  el.newCdBtn.addEventListener('click', function () {
    mutate(function (s) { s.settings.timerKind = 'countdown'; return L.dismissFinished(s); });
    el.startBtn.focus();
    announce('Choose how long, then start a new countdown.');
  });
  el.autoBreakBtn.addEventListener('click', function () {
    var on = !state.settings.autoBreaks;
    mutate(function (s, now) { return L.setAutoBreaks(s, on, now); });
    announce(on ? 'Auto breaks on.' : 'Auto breaks off.');
  });
  function takeBreak(kind) {
    var ok = mutate(function (s, now) { return L.startBreak(s, now, kind, false); });
    if (ok) announce((kind === 'long' ? '20' : '10') + ' minute break started.' + (L.studyTimer(state) ? ' Your timer waits for you.' : ''));
  }
  el.shortBreakBtn.addEventListener('click', function () { takeBreak('short'); });
  el.longBreakBtn.addEventListener('click', function () { takeBreak('long'); });
  el.pauseBtn.addEventListener('click', function () {
    var paused = state.timer && state.timer.pausedAt != null;
    mutate(function (s, now) { return paused ? L.resumeTimer(s, now) : L.pauseTimer(s, now); });
    announce(paused ? 'Resumed.' : 'Paused.');
  });
  el.stopBtn.addEventListener('click', function () {
    var res = mutate(function (s, now) { return L.stopRound(s, now); });
    if (!res) return;
    if (res.kind === 'countdown') {
      var msg = res.recorded ? 'Countdown finished. ' + L.formatDuration(res.ms) + ' added to your total study time.' : 'Countdown stopped. Under 10 seconds, so it wasn\u2019t counted.';
      announce(msg);
      toast(msg);
      return;
    }
    announce(res.recorded ? 'Round stopped. ' + L.formatDuration(res.ms) + ' saved.' : 'Round stopped. Under 10 seconds, so it wasn\u2019t counted.');
    if (!res.recorded) toast('Round under 10 seconds \u2014 not counted.');
  });
  el.doneBtn.addEventListener('click', function () {
    var st0 = L.studyTimer(state);
    var t = st0 && L.findTask(state, st0.taskId);
    var res = mutate(function (s, now) { return L.finishEarly(s, now); });
    if (res) {
      cheer(Date.now());
      chime('end');
      ui.choice = null;
      var more = '';
      if (res.continues) {
        var st = L.studyTimer(state);
        more = ' The countdown continues with ' + (st ? taskName(st.taskId) : 'general study') + '.';
      }
      announce((t ? t.title : 'Task') + ' done' + (res.ms ? ' in ' + L.formatDuration(res.ms) : '') + '. Well done!' + more);
      renderAll();
    }
  });
  el.endBreakBtn.addEventListener('click', function () {
    var resumes = !!L.studyTimer(state);
    mutate(function (s, now) { return L.endBreak(s, now); });
    announce(resumes ? 'Break ended. Back to studying.' : 'Break ended.');
  });
  el.yesDoneBtn.addEventListener('click', function () {
    mutate(function (s, now) { return L.answerDone(s, now); });
    cheer(Date.now());
    ui.choice = null;
    announce('Task done. Well done!');
    renderAll();
  });
  el.againBtn.addEventListener('click', function () {
    var minutes = currentMinutes();
    mutate(function (s, now) { return L.answerAgain(s, minutes, now); });
    announce('Pomodoro started: ' + minutes + ' minutes.');
  });
  el.breakBtn.addEventListener('click', function () {
    var kind = L.suggestedBreak(state);
    mutate(function (s, now) { return L.answerBreak(s, now); });
    announce((kind === 'long' ? '20' : '10') + ' minute break started.');
  });

  Array.prototype.forEach.call(document.querySelectorAll('.char-switch button'), function (b) {
    b.addEventListener('click', function () {
      var c = b.getAttribute('data-char');
      mutate(function (s) { s.settings.character = c; });
    });
  });

  /* settings dialog */
  function openSettings() {
    renderSettings();
    if (typeof el.settingsDialog.showModal === 'function') el.settingsDialog.showModal();
    else el.settingsDialog.setAttribute('open', '');
    var checked = el.settingsDialog.querySelector('input[name="theme"]:checked');
    (checked || el.setClose).focus();
  }
  function closeSettings() {
    if (typeof el.settingsDialog.close === 'function') el.settingsDialog.close();
    else { el.settingsDialog.removeAttribute('open'); el.settingsBtn.focus(); }
  }
  el.settingsBtn.addEventListener('click', openSettings);
  el.setClose.addEventListener('click', closeSettings);
  el.settingsDialog.addEventListener('close', function () { el.settingsBtn.focus(); });
  el.settingsDialog.addEventListener('click', function (e) { if (e.target === el.settingsDialog) closeSettings(); });
  el.settingsDialog.addEventListener('change', function (e) {
    if (e.target.name !== 'theme') return;
    var t = e.target.value;
    mutate(function (s) { return L.setTheme(s, t); });
    announce(t === 'system' ? 'Appearance follows your device.' : t === 'dark' ? 'Dark mode on.' : 'Light mode on.');
  });
  el.setSound.addEventListener('click', function () {
    mutate(function (s) { s.settings.sound = !s.settings.sound; });
    if (state.settings.sound) chime('break');
  });
  el.setWidget.addEventListener('click', function () {
    if (DEMO) return;
    var on = !state.settings.widgetSync;
    widgetSync.sig = null; widgetSync.at = 0;
    mutate(function (s) { s.settings.widgetSync = on; }); // sends at once when turned on
    announce(on ? 'Widget on: your study time is sent to the widget.' : 'Widget off: nothing more is sent.');
  });
  window.addEventListener('online', function () { syncWidget(true); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') syncWidget(false); });

  el.setNotify.addEventListener('click', function () {
    if (!notifySupported()) return;
    if (state.settings.notify && Notification.permission === 'granted') {
      mutate(function (s) { s.settings.notify = false; });
      return;
    }
    var ask = Notification.permission === 'granted' ? Promise.resolve('granted') : Promise.resolve(Notification.requestPermission());
    ask.then(function (perm) {
      mutate(function (s) { s.settings.notify = perm === 'granted'; });
      announce(perm === 'granted' ? 'Notifications on.' : 'Notifications are not allowed.');
    });
  });

  el.soundBtn.addEventListener('click', function () {
    mutate(function (s) { s.settings.sound = !s.settings.sound; });
    if (state.settings.sound) chime('break');
  });

  function setDay(ts, focusLabel) {
    var today = L.dayStart(Date.now());
    ui.viewDay = Math.min(L.dayStart(ts), today);
    renderAll();
    if (focusLabel) el.dayLabel.focus({ preventScroll: true });
  }
  el.prevDay.addEventListener('click', function () { setDay(L.addDays(ui.viewDay, -1)); });
  el.nextDay.addEventListener('click', function () { setDay(L.addDays(ui.viewDay, 1)); if (el.nextDay.disabled) el.todayBtn.focus(); });
  el.todayBtn.addEventListener('click', function () { setDay(Date.now()); el.prevDay.focus(); });

  Array.prototype.forEach.call(document.querySelectorAll('.seg-toggle button'), function (b) {
    b.addEventListener('click', function () { ui.chartDays = Number(b.getAttribute('data-days')); renderAll(); });
  });

  el.chart.addEventListener('click', function (e) {
    var col = e.target.closest('.col');
    if (!col) return;
    if (ui.chartDays === 1) { showTip(col); return; }
    setDay(Number(col.getAttribute('data-ts')));
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.todayCard.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    el.dayLabel.focus({ preventScroll: true });
  });
  el.chart.addEventListener('pointerover', function (e) { var c = e.target.closest('.col'); if (c) showTip(c); });
  el.chart.addEventListener('pointerleave', hideTip);
  el.chart.addEventListener('focusin', function (e) { var c = e.target.closest('.col'); if (c) showTip(c); });
  el.chart.addEventListener('focusout', hideTip);

  if (DEMO) {
    document.body.classList.add('demo');
    el.demoBadge.hidden = false;
    el.resetDemo.hidden = false;
    el.resetDemo.addEventListener('click', function () {
      var now = Date.now();
      writeRaw(L.serialize(L.seedDemo(now)));
      state = load();
      ui.choice = null; ui.viewDay = L.dayStart(now); ui.cheerUntil = 0; ui.sigs = {}; ui.builtChar = null;
      ui.planEditingId = null; ui.examEditingId = null; ui.calSelected = L.dayKey(now); showMonthOf(ui.calSelected);
      renderAll();
      toast('Sample data restored.');
    });
  }

  // Another tab changed the data: pick it up.
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY && e.key !== null) return;
    state = load();
    renderAll();
  });

  /* ---------------- ticking: a Web Worker keeps the rhythm, the clock gives the time ---------------- */

  function onTick() {
    var now = Date.now();
    var key = L.dayKey(now);
    if (key !== ui.today) {
      var wasToday = ui.viewDay === L.dayStart(now - 86400000) || L.dayKey(ui.viewDay) === ui.today;
      ui.today = key;
      if (wasToday) ui.viewDay = L.dayStart(now);
      if (!el.planTopic.value) el.planDate.value = key;
      ui.sigs = {};
      ui.lastAcorns = -1;
      renderAll();
    }
    var due = L.nextEventAt(state);
    if (due != null && now >= due) {
      mutate(null); // re-reads storage, then records the round / starts or ends the break
      return;
    }
    renderTimer(now);
    renderDay(now);
    renderTotals(now);
    if (state.settings.widgetSync && now - widgetSync.at > WIDGET_RESEND_MS) syncWidget(false);
  }

  var worker = null;
  try {
    var src = 'var id=null;onmessage=function(e){clearInterval(id);if(e.data&&e.data.ms){id=setInterval(function(){postMessage(0)},e.data.ms);}};';
    var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = onTick;
    worker.onerror = function () { worker = null; fallback(); };
    worker.postMessage({ ms: 250 });
  } catch (e) {
    worker = null;
    fallback();
  }
  var fallbackId = null;
  function fallback() { if (!fallbackId) fallbackId = setInterval(onTick, 250); }
  document.addEventListener('visibilitychange', onTick);
  window.addEventListener('focus', onTick);

  /* ---------------- start ---------------- */

  // Installable on a phone or iPad home screen when served from a website (not needed for a double-click).
  if (/^https?:$/.test(location.protocol) && !DEMO) {
    var mf = document.createElement('link');
    mf.rel = 'manifest';
    mf.href = 'manifest.webmanifest';
    document.head.appendChild(mf);
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    }
  }

  el.brandIcon.innerHTML = F.appIcon();
  applyView();
  mutate(null);
})();
