'use strict';
/* Flow — views, actions, rituals, focus timer, celebrations. */

const S = loadState();
const UI = {
  view: 'today', day: todayKey(), week: weekStartKey(todayKey()), range: 7, search: '', tag: null,
  showDone: false, doneDays: 14, focusOpen: false, today: todayKey(), refocus: null
};
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const PRAISE = ['Nice one!', 'Boom, done!', 'Look at you go!', 'One less thing!', 'Crushed it!', 'Smooth!',
  'That felt good, right?', 'Progress!', 'You’re on a roll!', 'Keep the flow going!', 'Checked off!', 'Well played!'];
const FOCUS_LINES = ['One thing at a time.', 'Breathe. Then begin.', 'Small steps, steady flow.', 'You only need to start.',
  'Notifications can wait.', 'Deep work, calm mind.'];
const MOODS = ['😫', '😕', '😐', '🙂', '🤩'];
const MOOD_NAMES = ['Rough', 'Meh', 'Okay', 'Good', 'Great'];

/* ---------- Queries ---------- */
const T = id => S.tasks.find(t => t.id === id);
const byOrder = (a, b) => a.order - b.order || a.createdAt - b.createdAt;
const openOn = k => S.tasks.filter(t => !t.done && t.date === k).sort(byOrder);
const inbox = () => S.tasks.filter(t => !t.done && !t.date).sort(byOrder);
const overdue = () => { const t = todayKey(); return S.tasks.filter(x => !x.done && x.date && x.date < t).sort((a, b) => a.date.localeCompare(b.date) || byOrder(a, b)); };
const doneOn = k => S.tasks.filter(t => t.done && t.doneAt && dayOfTs(t.doneAt) === k).sort((a, b) => b.doneAt - a.doneAt);
const sumEst = list => list.reduce((a, t) => a + (t.estimate || 0), 0);
const liveTracked = t => t.tracked + (S.tracking && S.tracking.taskId === t.id ? (Date.now() - S.tracking.start) / 1000 : 0);
const nextOrder = date => Math.max(0, ...S.tasks.filter(t => (t.date || null) === (date || null)).map(t => t.order)) + 1;
const allTags = () => [...new Set(S.tasks.map(t => t.tag).filter(Boolean))].sort();
const focusMinOn = k => S.sessions.filter(s => s.date === k).reduce((a, s) => a + s.minutes, 0);
const trackedOn = k => doneOn(k).reduce((a, t) => a + t.tracked, 0);
const journal = k => (S.journal[k] = S.journal[k] || {});
function greeting() { const h = new Date().getHours(); return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

/* ---------- Commit & celebrate ---------- */
function commit(opts = {}) {
  saveState(S);
  const ctx = statsContext(S);
  for (const a of ACHIEVEMENTS) {
    if (!S.seenAchievements[a.id] && a.test(ctx)) {
      S.seenAchievements[a.id] = Date.now();
      setTimeout(() => {
        toast(`<b>${a.icon} Badge unlocked: ${esc(a.name)}</b><span>${esc(a.desc)}</span>`, { cls: 'gold', ms: 4500 });
        confettiBurst(innerWidth / 2, innerHeight * 0.35, 90);
        sound('level');
      }, 500);
    }
  }
  const lv = levelInfo(computeXP(S));
  if (lv.level > S.lastLevel) {
    setTimeout(() => {
      toast(`<b>Level up! You’re now level ${lv.level}</b><span>${esc(lv.name)} — keep that momentum.</span>`, { cls: 'gold', ms: 5000 });
      confettiBurst(innerWidth / 2, innerHeight * 0.3, 160);
      sound('level');
    }, 300);
  }
  S.lastLevel = lv.level;
  saveState(S);
  if (!opts.noRender) render();
}

/* ---------- Task actions ---------- */
function defaultDateForView() { return UI.view === 'today' ? UI.day : null; }
function addTask(text, fallbackDate) {
  const p = parseQuick(text);
  if (!p.title) return null;
  const date = p.date !== undefined ? p.date : fallbackDate;
  const t = makeTask({ ...p, date, order: nextOrder(date) });
  S.tasks.push(t);
  return t;
}
function setDone(t, done, anchor) {
  if (done && !t.done) {
    if (S.tracking && S.tracking.taskId === t.id) stopTracking(true);
    t.done = true; t.doneAt = Date.now();
    const today = doneOn(todayKey()).length;
    const r = anchor ? anchor.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    confettiBurst(r.left + r.width / 2, r.top + r.height / 2, 34);
    sound('pop');
    const goal = S.settings.dailyGoal;
    toast(`<b>+${taskXP(t)} XP · ${pick(PRAISE)}</b><span>${esc(t.title)}</span>`, { undo: () => { t.done = false; t.doneAt = null; commit(); } });
    if (today === goal) setTimeout(() => {
      toast(`<b>🎯 Daily goal reached!</b><span>${goal} tasks done today. +25 XP bonus.</span>`, { cls: 'gold', ms: 4500 });
      confettiBurst(innerWidth / 2, innerHeight * 0.4, 140);
      sound('level');
    }, 600);
  } else if (!done) { t.done = false; t.doneAt = null; }
}
function toggleTask(id, anchor) {
  const t = T(id); if (!t) return;
  const card = anchor && anchor.closest('.card');
  if (!t.done && card && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    card.classList.add('completing');
    setDone(t, true, anchor);
    setTimeout(() => commit(), 380);
  } else { setDone(t, !t.done, anchor); commit(); }
}
function deleteTask(id) {
  const snap = JSON.stringify(S.tasks);
  const t = T(id); if (!t) return;
  if (S.tracking && S.tracking.taskId === id) S.tracking = null;
  S.tasks = S.tasks.filter(x => x.id !== id);
  commit();
  toast(`<b>Deleted</b><span>${esc(t.title)}</span>`, { undo: () => { S.tasks = JSON.parse(snap); commit(); } });
}
function moveTask(id, date, orderedIds) {
  const t = T(id); if (!t) return;
  t.date = date || null;
  if (orderedIds) orderedIds.forEach((tid, i) => { const x = T(tid); if (x) x.order = i + 1; });
  else t.order = nextOrder(t.date);
  commit();
}
function moveTasks(list, date) { list.forEach(t => { t.date = date; t.order = nextOrder(date); }); }

/* ---------- Time tracking ---------- */
function startTracking(id) {
  if (S.focus) stopFocus(true);
  if (S.tracking) stopTracking(true);
  S.tracking = { taskId: id, start: Date.now() };
  commit();
}
function stopTracking(silent) {
  if (!S.tracking) return;
  const t = T(S.tracking.taskId);
  const sec = (Date.now() - S.tracking.start) / 1000;
  if (t) t.tracked += sec;
  S.tracking = null;
  if (!silent) { commit(); toast(`<b>Tracked ${fmtMin(sec / 60)}</b><span>${esc(t ? t.title : '')}</span>`); }
}

/* ---------- Rendering: cards ---------- */
function timeText(t) {
  const tr = liveTracked(t) / 60;
  if (tr >= 1 && t.estimate) return `${fmtMin(tr)} / ${fmtMin(t.estimate)}`;
  if (tr >= 1) return fmtMin(tr);
  return t.estimate ? fmtMin(t.estimate) : '';
}
function tagChip(tag) {
  return tag ? `<span class="tag" style="--tc: var(--t${tagColor(tag)})"><i></i>${esc(tag)}</span>` : '';
}
function card(t, opts = {}) {
  const tracking = S.tracking && S.tracking.taskId === t.id;
  const focusing = S.focus && S.focus.taskId === t.id;
  const tr = liveTracked(t);
  const over = t.estimate && tr / 60 > t.estimate;
  const late = !t.done && t.date && t.date < todayKey();
  const tt = timeText(t);
  return `<div class="card${t.done ? ' done' : ''}${t.star ? ' starred' : ''}${tracking || focusing ? ' live' : ''}" data-id="${t.id}" tabindex="0" aria-label="${esc(t.title)}">
    <button class="check" data-act="toggle" data-id="${t.id}" aria-label="${t.done ? 'Mark as not done' : 'Mark done'}">${icon('check', 14)}</button>
    <div class="card-body">
      <div class="card-title">${t.star ? `<span class="star-mark">${icon('star', 13)}</span>` : ''}${esc(t.title)}</div>
      <div class="card-meta">
        ${tagChip(t.tag)}
        ${opts.showDate && t.date ? `<span class="when${late ? ' late' : ''}">${relDay(t.date)}</span>` : ''}
        ${opts.showDate && !t.date && !t.done ? `<span class="when">Inbox</span>` : ''}
        ${tt ? `<span class="time${over ? ' over' : ''}" data-live="${t.id}">${icon('clock', 12)}<b>${tt}</b></span>` : ''}
        ${t.notes ? `<span class="has-notes" title="Has notes">≡</span>` : ''}
      </div>
      ${t.estimate && tr >= 60 && !t.done ? `<div class="prog${over ? ' over' : ''}"><i data-prog="${t.id}" style="width:${clamp(tr / 60 / t.estimate * 100, 2, 100)}%"></i></div>` : ''}
    </div>
    ${t.done ? (opts.doneXP ? `<span class="xp-pill">+${taskXP(t)} XP</span>` : '') : `<div class="card-actions">
      <button class="mini${tracking ? ' on' : ''}" data-act="track" data-id="${t.id}" title="${tracking ? 'Stop tracking' : 'Track time'}" aria-label="${tracking ? 'Stop tracking' : 'Track time'}">${icon(tracking ? 'pause' : 'play', 14)}</button>
      <button class="mini focus-btn" data-act="focus" data-id="${t.id}" title="Start focus timer" aria-label="Start focus timer">${icon('target', 14)}</button>
    </div>`}
  </div>`;
}
const cardList = (list, date, opts = {}, empty = '') =>
  `<div class="droplist${opts.cls ? ' ' + opts.cls : ''}" data-date="${date || ''}">${list.map(t => card(t, opts)).join('')}${empty ? `<div class="empty-hint">${empty}</div>` : ''}</div>`;

function ring(pct, size = 64, stroke = 7, cls = '') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg class="ring ${cls}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--ring-track)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - clamp(pct, 0, 1))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
function loadBar(min, cap, small) {
  const pct = cap ? min / cap : 0;
  return `<div class="load${small ? ' small' : ''}${pct > 1 ? ' over' : ''}" title="${fmtMin(min)} planned of ${fmtMin(cap)}"><i style="width:${clamp(pct * 100, 0, 100)}%"></i></div>`;
}

/* ---------- Views ---------- */
function viewDay() {
  const k = UI.day, t0 = todayKey(), isToday = k === t0;
  const open = openOn(k), done = doneOn(k), late = isToday ? overdue() : [];
  const goal = S.settings.dailyGoal, j = S.journal[k] || {};
  const planned = sumEst(open) + sumEst(done);
  const hour = new Date().getHours();
  const ws = weekStartKey(k);

  let banner = '';
  if (isToday && !j.planned && hour < 16) banner = `<div class="ritual morning">
      <div class="ritual-ico">${icon('sun', 22)}</div>
      <div><b>${greeting()}! Ready to plan your day?</b><span>Two minutes now saves an hour later. Pick what matters, set your one big thing.</span></div>
      <button class="btn sun" data-act="morning">Plan my day</button></div>`;
  else if (isToday && !j.recapped && hour >= 17) banner = `<div class="ritual evening">
      <div class="ritual-ico">${icon('moon', 22)}</div>
      <div><b>Time to wind down.</b><span>Look back at what you got done and set up tomorrow.</span></div>
      <button class="btn night" data-act="evening">Evening recap</button></div>`;
  const intention = j.intention ? `<div class="intention"><span>Today’s big thing</span><b>${esc(j.intention)}</b></div>` : '';

  const strip = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i), n = openOn(d).length, m = sumEst(openOn(d));
    return `<button class="daychip droptarget${d === k ? ' sel' : ''}${d === t0 ? ' is-today' : ''}" data-date="${d}" data-act="goday" data-day="${d}">
      <span class="dc-name">${DAYS[fromKey(d).getDay()].slice(0, 3)}</span><span class="dc-num">${fromKey(d).getDate()}</span>
      <span class="dc-meta">${n ? `${n} · ${fmtMin(m)}` : '—'}</span></button>`;
  }).join('');

  return `<div class="day-layout">
  <section class="day-main">
    <div class="day-head">
      <div>
        <p class="eyebrow">${isToday ? greeting() : relDay(k)}</p>
        <h1>${isToday ? 'Today' : relDay(k)}<small>${fmtDate(k, true)}</small></h1>
      </div>
      <div class="day-nav">
        <button class="icon-btn" data-act="dayprev" aria-label="Previous day">${icon('left')}</button>
        ${isToday ? '' : `<button class="btn ghost small" data-act="daytoday">Today</button>`}
        <button class="icon-btn" data-act="daynext" aria-label="Next day">${icon('right')}</button>
      </div>
    </div>
    ${banner}${intention}
    <div class="summary">
      <div class="sum-goal">${ring(done.length / goal, 64, 7, 'goal')}<div><b>${done.length}<small>/${goal}</small></b><span>${done.length >= goal ? 'Goal reached!' : 'daily goal'}</span></div></div>
      <div class="sum-load"><div class="sum-label"><span>Planned</span><b>${fmtMin(planned)} <small>of ${fmtMin(S.settings.capacity)}</small></b></div>${loadBar(planned, S.settings.capacity)}
        ${planned > S.settings.capacity ? `<p class="warn">That’s more than your day holds. Drag something to another day.</p>` : ''}</div>
      <div class="sum-stat"><span>Focus</span><b>${fmtMin(focusMinOn(k))}</b></div>
      <div class="sum-stat"><span>Tracked</span><b data-live-day>${fmtMin((trackedOn(k) + open.reduce((a, t) => a + (liveTracked(t) - t.tracked), 0)) / 60)}</b></div>
    </div>
    ${late.length ? `<div class="group late-group"><div class="group-head"><h3>From before <span class="count">${late.length}</span></h3><button class="btn ghost small" data-act="latetoday">Move all to today</button></div>
      <div class="cardlist">${late.map(t => card(t, { showDate: true })).join('')}</div></div>` : ''}
    <div class="group"><div class="group-head"><h3>${isToday ? 'Up next' : 'Planned'} <span class="count">${open.length}</span></h3><span class="muted">${fmtMin(sumEst(open))} left</span></div>
      ${cardList(open, k, {}, open.length ? '' : `<b>${isToday ? 'A fresh, clear day.' : 'Nothing planned yet.'}</b> Type a task above or drag one in from your inbox.`)}</div>
    ${done.length ? `<details class="group done-group" ${done.length <= 6 ? 'open' : ''}><summary><h3>Done ${isToday ? 'today' : ''} <span class="count good">${done.length}</span></h3><span class="muted">+${done.reduce((a, t) => a + taskXP(t), 0)} XP</span></summary>
      <div class="cardlist">${done.map(t => card(t, { doneXP: true })).join('')}</div></details>` : ''}
  </section>
  <aside class="day-side">
    <div class="side-block"><h3>This week <span class="muted">drop a task on a day</span></h3><div class="daystrip">${strip}</div></div>
    <div class="side-block inbox-block"><h3>${icon('inbox', 16)} Inbox <span class="count">${inbox().length}</span></h3>
      ${cardList(inbox(), '', { cls: 'vscroll' }, 'Inbox zero. Ideas without a day land here.')}</div>
  </aside></div>`;
}

function viewWeek() {
  const ws = UI.week, t0 = todayKey(), cap = S.settings.capacity;
  const end = addDays(ws, 6);
  const head = `<div class="view-head">
    <div><p class="eyebrow">Week of ${fmtDate(ws)}</p><h1>${fromKey(ws).getMonth() === fromKey(end).getMonth() ? MONTHS_LONG[fromKey(ws).getMonth()] : `${MONTHS[fromKey(ws).getMonth()]} – ${MONTHS[fromKey(end).getMonth()]}`} <small>${fromKey(ws).getDate()}–${fromKey(end).getDate()}</small></h1></div>
    <div class="day-nav"><button class="icon-btn" data-act="weekprev" aria-label="Previous week">${icon('left')}</button>
      ${ws === weekStartKey(t0) ? '' : `<button class="btn ghost small" data-act="weektoday">This week</button>`}
      <button class="icon-btn" data-act="weeknext" aria-label="Next week">${icon('right')}</button></div></div>`;
  const inb = inbox();
  let cols = `<div class="col inbox-col"><div class="col-head"><div class="col-title"><b>${icon('inbox', 15)} Inbox</b><span class="count">${inb.length}</span></div><span class="muted">Unscheduled</span></div>
    ${cardList(inb, '', {}, 'Nothing waiting.')}
    <form class="col-add" data-date=""><input name="t" placeholder="+ Add to inbox" aria-label="Add to inbox"></form></div>`;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i), open = openOn(d), done = S.tasks.filter(t => t.done && t.date === d);
    const m = sumEst(open);
    const past = d < t0;
    cols += `<div class="col${d === t0 ? ' is-today' : ''}${past ? ' past' : ''}">
      <div class="col-head"><div class="col-title"><b>${DAYS[fromKey(d).getDay()].slice(0, 3)} <span>${fromKey(d).getDate()}</span></b>${d === t0 ? '<em>Today</em>' : ''}<span class="count">${open.length}</span></div>
        <div class="col-load"><span class="muted">${fmtMin(m)}</span>${loadBar(m, cap, true)}</div></div>
      ${cardList(open, d, {}, past ? '' : 'Drop tasks here')}
      ${done.length ? `<button class="col-done" data-act="goday" data-day="${d}">${icon('check', 13)} ${done.length} done</button>` : ''}
      <form class="col-add" data-date="${d}"><input name="t" placeholder="+ Add" aria-label="Add task to ${DAYS[fromKey(d).getDay()]}"></form></div>`;
  }
  return `${head}<div class="week hscroll" id="weekScroll">${cols}</div>
    <p class="hint">Drag cards between days to spread your load. The bar under each day fills up as you plan; it turns red past ${fmtMin(cap)}.</p>`;
}

function viewAll() {
  const q = UI.search.trim().toLowerCase();
  const match = t => (!q || t.title.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q) || (t.tag || '').includes(q)) && (!UI.tag || t.tag === UI.tag);
  const t0 = todayKey();
  const late = overdue().filter(match);
  const inb = inbox().filter(match);
  const dates = [...new Set(S.tasks.filter(t => !t.done && t.date && t.date >= t0).map(t => t.date))].sort();
  const tags = allTags();
  let html = `<div class="view-head"><div><p class="eyebrow">Everything in one place</p><h1>All tasks <small>${S.tasks.filter(t => !t.done).length} open</small></h1></div></div>
  <div class="filters">
    <label class="search">${icon('search', 16)}<input id="allSearch" type="search" placeholder="Search tasks" value="${esc(UI.search)}"></label>
    <div class="tagfilter"><button class="pill${!UI.tag ? ' sel' : ''}" data-act="tagf" data-tag="">All tags</button>${tags.map(g => `<button class="pill${UI.tag === g ? ' sel' : ''}" data-act="tagf" data-tag="${esc(g)}"><i style="background:var(--t${tagColor(g)})"></i>${esc(g)}</button>`).join('')}</div>
    <label class="switch"><input type="checkbox" id="showDone" ${UI.showDone ? 'checked' : ''}><span></span>Show done</label>
  </div>`;
  if (late.length) html += `<div class="group late-group"><div class="group-head"><h3>Overdue <span class="count bad">${late.length}</span></h3><button class="btn ghost small" data-act="latetoday">Move all to today</button></div><div class="cardlist">${late.map(t => card(t, { showDate: true })).join('')}</div></div>`;
  html += `<div class="group"><div class="group-head"><h3>${icon('inbox', 16)} Inbox <span class="count">${inb.length}</span></h3><span class="muted">${fmtMin(sumEst(inb))}</span></div>${cardList(inb, '', {}, 'Nothing here. New ideas without a date land in the inbox.')}</div>`;
  for (const d of dates) {
    const list = openOn(d).filter(match);
    if (!list.length) continue;
    html += `<div class="group"><div class="group-head"><h3>${relDay(d)} <span class="sub">${relDay(d) === fmtDate(d) ? '' : fmtDate(d)}</span> <span class="count">${list.length}</span></h3><span class="muted">${fmtMin(sumEst(list))}</span></div>${cardList(list, d)}</div>`;
  }
  if (UI.showDone) {
    const dl = S.tasks.filter(t => t.done && match(t)).sort((a, b) => b.doneAt - a.doneAt).slice(0, 60);
    html += `<div class="group"><div class="group-head"><h3>Done <span class="count good">${dl.length}</span></h3></div><div class="cardlist">${dl.map(t => card(t, { showDate: true, doneXP: true })).join('')}</div></div>`;
  }
  return html;
}

function viewDone() {
  const t0 = todayKey();
  const all = S.tasks.filter(t => t.done && t.doneAt);
  const wk = weekStartKey(t0);
  const inRange = (a, b) => all.filter(t => { const d = dayOfTs(t.doneAt); return d >= a && d <= b; }).length;
  const thisWeek = inRange(wk, addDays(wk, 6)), lastWeek = inRange(addDays(wk, -7), addDays(wk, -1));
  const st = streaks(S), lv = levelInfo(computeXP(S));
  const totalMin = all.reduce((a, t) => a + t.tracked, 0) / 60;
  const headline = all.length === 0 ? 'Your wins will show up here.'
    : thisWeek > lastWeek && lastWeek > 0 ? `${thisWeek} done this week. That’s ${thisWeek - lastWeek} more than last week.`
    : st.current >= 3 ? `${st.current} days in a row. You’re building a real habit.`
    : `You’ve finished ${all.length} thing${all.length === 1 ? '' : 's'}. Every one of them counts.`;

  const groups = [];
  for (let i = 0; i < UI.doneDays; i++) {
    const d = addDays(t0, -i), list = doneOn(d);
    if (!list.length) continue;
    const min = list.reduce((a, t) => a + t.tracked, 0) / 60;
    const j = S.journal[d];
    groups.push(`<div class="done-day"><div class="done-day-head"><h3>${relDay(d)}<span class="sub">${relDay(d) === fmtDate(d) ? '' : fmtDate(d)}</span></h3>
      <div class="done-day-meta"><span><b>${list.length}</b> done</span>${min >= 1 ? `<span>${fmtMin(min)} tracked</span>` : ''}<span class="xp">+${computeXP(S, d)} XP</span>${j && j.mood ? `<span title="Mood: ${MOOD_NAMES[j.mood - 1]}">${MOODS[j.mood - 1]}</span>` : ''}</div></div>
      ${j && j.note ? `<p class="done-note">“${esc(j.note)}”</p>` : ''}
      <ul class="done-items">${list.map(t => `<li><span class="done-tick">${icon('check', 13)}</span><span class="done-title">${t.star ? icon('star', 12) : ''}${esc(t.title)}</span>${tagChip(t.tag)}<span class="done-time">${t.tracked >= 60 ? fmtMin(t.tracked / 60) : t.estimate ? '~' + fmtMin(t.estimate) : ''}</span><span class="done-xp">+${taskXP(t)}</span><button class="icon-btn tiny" data-act="toggle" data-id="${t.id}" title="Undo: mark as not done" aria-label="Mark as not done">${icon('undo', 14)}</button></li>`).join('')}</ul></div>`);
  }
  const ctx = statsContext(S);
  const badges = ACHIEVEMENTS.map(a => { const got = a.test(ctx); return `<div class="badge${got ? ' got' : ''}" title="${esc(a.desc)}"><span class="badge-ico">${got ? a.icon : '🔒'}</span><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`; }).join('');

  return `<div class="done-hero">
    <div class="done-hero-main"><p class="eyebrow">Done list</p><h1 class="big-num">${all.length}<small>things done</small></h1><p class="done-headline">${esc(headline)}</p></div>
    <div class="done-hero-stats">
      <div><span>This week</span><b>${thisWeek}</b><small>${lastWeek ? `last week ${lastWeek}` : 'keep going'}</small></div>
      <div><span>Streak</span><b>${st.current}<small> day${st.current === 1 ? '' : 's'}</small></b><small>best ${st.best}</small></div>
      <div><span>Time invested</span><b>${fmtMin(totalMin)}</b><small>tracked on done tasks</small></div>
      <div><span>Level ${lv.level}</span><b>${esc(lv.name)}</b><div class="xpbar"><i style="width:${lv.pct * 100}%"></i></div><small>${lv.to - lv.xp} XP to level ${lv.level + 1}</small></div>
    </div></div>
  <div class="done-cols">
    <section class="done-list">${groups.join('') || `<div class="empty-big"><b>Nothing checked off yet.</b><p>Finish a task and it lands here, with the XP you earned. Start with something small.</p></div>`}
      ${all.some(t => dayOfTs(t.doneAt) < addDays(t0, -UI.doneDays + 1)) ? `<button class="btn ghost" data-act="moredone">Show older wins</button>` : ''}</section>
    <aside class="badges-wrap"><h3>${icon('trophy', 16)} Badges <span class="count">${ACHIEVEMENTS.filter(a => a.test(ctx)).length}/${ACHIEVEMENTS.length}</span></h3><div class="badges">${badges}</div></aside>
  </div>`;
}

function niceMax(v) {
  if (v <= 5) return 5;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function barChart(data, fmt, color = 'accent') {
  const max = niceMax(Math.max(1, ...data.map(d => d.v)));
  const every = data.length > 14 ? Math.ceil(data.length / 8) : 1;
  return `<div class="chart" style="--bar: var(--${color})">
    <div class="chart-y"><span>${fmt(max)}</span><span>${fmt(max / 2)}</span><span>0</span></div>
    <div class="chart-plot" style="grid-template-columns: repeat(${data.length}, 1fr)">
      ${data.map(d => `<div class="bar-col${d.hl ? ' hl' : ''}" data-tip="${esc(d.tip)}"><div class="bar" style="height:${d.v / max * 100}%"></div></div>`).join('')}
    </div>
    <div></div>
    <div class="chart-x" style="grid-template-columns: repeat(${data.length}, 1fr)">${data.map((d, i) => `<span>${(data.length - 1 - i) % every === 0 ? d.label : ''}</span>`).join('')}</div>
  </div>`;
}
function hbars(rows, fmt) {
  const max = Math.max(1, ...rows.map(r => r.v));
  return `<div class="hbars">${rows.map(r => `<div class="hbar" data-tip="${esc(r.tip)}"><span class="hbar-label">${r.dot != null ? `<i style="background:var(--t${r.dot})"></i>` : ''}${esc(r.label)}</span><div class="hbar-track"><div style="width:${r.v / max * 100}%"></div></div><b>${fmt(r.v)}</b></div>`).join('')}</div>`;
}
function viewStats() {
  const n = UI.range, t0 = todayKey();
  const days = Array.from({ length: n }, (_, i) => addDays(t0, i - n + 1));
  const first = days[0];
  const done = S.tasks.filter(t => t.done && t.doneAt && dayOfTs(t.doneAt) >= first);
  const sessions = S.sessions.filter(s => s.date >= first);
  const focusMin = sessions.reduce((a, s) => a + s.minutes, 0);
  const trackedMin = done.reduce((a, t) => a + t.tracked, 0) / 60;
  const st = streaks(S);
  const est = done.filter(t => t.estimate && t.tracked >= 60);
  const ratio = est.length ? est.reduce((a, t) => a + t.tracked / 60, 0) / est.reduce((a, t) => a + t.estimate, 0) : null;
  const ratioText = ratio == null ? 'Track time on tasks with an estimate to see how well you plan.'
    : Math.abs(ratio - 1) <= 0.1 ? 'Your estimates are spot on. Impressive planning.'
    : ratio > 1 ? `Tasks take about ${Math.round((ratio - 1) * 100)}% longer than you plan. Try adding a small buffer.`
    : `You finish about ${Math.round((1 - ratio) * 100)}% faster than you plan. You can fit in more.`;

  const lbl = d => n <= 7 ? DAYS[fromKey(d).getDay()].slice(0, 2) : String(fromKey(d).getDate());
  const doneData = days.map(d => { const c = doneOn(d).length; return { v: c, label: lbl(d), hl: d === t0 && c > 0, tip: `${fmtDate(d)}: ${c} done` }; });
  const focusData = days.map(d => { const m = focusMinOn(d); return { v: m, label: lbl(d), hl: d === t0 && m > 0, tip: `${fmtDate(d)}: ${fmtMin(m)} focus` }; });

  const tagMin = {};
  for (const t of done) { const k = t.tag || 'untagged'; tagMin[k] = (tagMin[k] || 0) + (t.tracked >= 60 ? t.tracked / 60 : (t.estimate || 0)); }
  const tagRows = Object.entries(tagMin).sort((a, b) => b[1] - a[1]).slice(0, 7)
    .map(([k, v]) => ({ label: k, v, dot: k === 'untagged' ? 7 : tagColor(k), tip: `${k}: ${fmtMin(v)}` }));

  const wd = [0, 0, 0, 0, 0, 0, 0];
  for (const t of S.tasks) if (t.done && t.doneAt) wd[(new Date(t.doneAt).getDay() + 6) % 7]++;
  const wdNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const bestWd = wd.indexOf(Math.max(...wd));
  const wdData = wd.map((v, i) => ({ v, label: wdNames[i].slice(0, 2), hl: i === bestWd && v > 0, tip: `${wdNames[i]}: ${v} done all time` }));

  const misses = est.map(t => ({ t, d: t.tracked / 60 - t.estimate })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 4);
  const moods = days.map(d => S.journal[d] && S.journal[d].mood ? { d, m: S.journal[d].mood } : null).filter(Boolean);

  return `<div class="view-head"><div><p class="eyebrow">Statistics</p><h1>How you’re doing</h1></div>
    <div class="seg" role="tablist">${[7, 30, 90].map(r => `<button class="${UI.range === r ? 'sel' : ''}" data-act="range" data-range="${r}">${r} days</button>`).join('')}</div></div>
  <div class="tiles">
    <div class="tile"><span>Tasks done</span><b>${done.length}</b><small>${(done.length / n).toFixed(1)} per day</small></div>
    <div class="tile"><span>Focus time</span><b>${fmtMin(focusMin)}</b><small>${sessions.length} session${sessions.length === 1 ? '' : 's'}</small></div>
    <div class="tile"><span>Time tracked</span><b>${fmtMin(trackedMin)}</b><small>on finished tasks</small></div>
    <div class="tile"><span>Streak</span><b>${st.current} <small>day${st.current === 1 ? '' : 's'}</small></b><small>best ${st.best}</small></div>
    <div class="tile"><span>Estimate accuracy</span><b>${ratio == null ? '–' : Math.round(Math.min(ratio, 1 / ratio) * 100) + '%'}</b><small>${ratio == null ? 'no data yet' : ratio > 1 ? 'tasks run long' : 'tasks run short'}</small></div>
  </div>
  <div class="charts">
    <div class="panel"><h3>Tasks completed per day</h3>${barChart(doneData, v => Math.round(v))}</div>
    <div class="panel"><h3>Focus minutes per day</h3>${barChart(focusData, v => Math.round(v), 'sky')}</div>
    <div class="panel"><h3>Where your time went</h3>${tagRows.length ? hbars(tagRows, fmtMin) : '<p class="muted">Finish tagged tasks to see this.</p>'}<p class="muted small">Tracked time, or the estimate when nothing was tracked.</p></div>
    <div class="panel"><h3>Your strongest weekday</h3>${barChart(wdData, v => Math.round(v), 'sun')}<p class="muted small">${wd[bestWd] ? `${wdNames[bestWd]} is your power day. Put the hard stuff there.` : 'Not enough data yet.'}</p></div>
    <div class="panel"><h3>Estimates vs. reality</h3><p class="insight">${ratioText}</p>
      ${misses.length ? `<ul class="misses">${misses.map(({ t, d }) => `<li><span>${esc(t.title)}</span><small>planned ${fmtMin(t.estimate)} · took ${fmtMin(t.tracked / 60)}</small><b class="${d > 0 ? 'bad' : 'good'}">${d > 0 ? '+' : '−'}${fmtMin(Math.abs(d))}</b></li>`).join('')}</ul>` : ''}</div>
    <div class="panel"><h3>Mood from evening recaps</h3>${moods.length ? `<div class="moods">${moods.map(x => `<span data-tip="${fmtDate(x.d)}: ${MOOD_NAMES[x.m - 1]}"><em>${MOODS[x.m - 1]}</em><small>${lbl(x.d)}</small></span>`).join('')}</div>` : '<p class="muted">Do an evening recap to log how your day felt.</p>'}</div>
  </div>`;
}

/* ---------- Header, trackbar ---------- */
function renderHeader() {
  const st = streaks(S), lv = levelInfo(computeXP(S));
  $('#streakChip').innerHTML = `${icon('flame', 16)}<b>${st.current}</b>`;
  $('#streakChip').classList.toggle('cold', !st.today);
  $('#streakChip').title = st.today ? `${st.current}-day streak. You showed up today!` : st.current ? `${st.current}-day streak. Finish a task today to keep it alive.` : 'Finish a task to start a streak';
  $('#levelChip').innerHTML = `<span class="lv">${lv.level}</span><span class="lv-body"><b>${esc(lv.name)}</b><span class="xpbar"><i style="width:${lv.pct * 100}%"></i></span></span>`;
  $('#levelChip').title = `Level ${lv.level} · ${lv.xp} XP · ${lv.to - lv.xp} XP to next level`;
  $$('[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === UI.view));
}
function renderTrackbar() {
  const bar = $('#trackbar');
  let html = '';
  if (S.tracking) {
    const t = T(S.tracking.taskId);
    if (t) html += `<div class="tb-item track"><span class="pulse"></span><span class="tb-label">Tracking</span><b class="tb-title">${esc(t.title)}</b><span class="tb-time" data-tb-track>${fmtClock((Date.now() - S.tracking.start) / 1000)}</span><button class="btn small" data-act="stoptrack">${icon('stop', 12)} Stop</button></div>`;
  }
  if (S.focus && !UI.focusOpen) {
    const t = T(S.focus.taskId);
    html += `<div class="tb-item focus"><span class="pulse"></span><span class="tb-label">${S.focus.phase === 'break' ? 'Break' : S.focus.phase === 'ready' ? 'Break over' : 'Focus'}</span><b class="tb-title">${esc(t ? t.title : 'Free focus')}</b><span class="tb-time" data-tb-focus>${fmtClock(focusRemaining())}</span><button class="btn small" data-act="openfocus">Open</button></div>`;
  }
  bar.innerHTML = html;
  bar.hidden = !html;
}

/* ---------- Render ---------- */
function render() {
  if (DnD.active()) return;
  applyTheme();
  renderHeader();
  const view = $('#view');
  const ws = $('#weekScroll'), wsLeft = ws ? ws.scrollLeft : null;
  const ib = $('.inbox-block .droplist'), ibTop = ib ? ib.scrollTop : 0;
  view.className = `view view-${UI.view}`;
  view.innerHTML = UI.view === 'week' ? viewWeek() : UI.view === 'all' ? viewAll() : UI.view === 'done' ? viewDone() : UI.view === 'stats' ? viewStats() : viewDay();
  const ws2 = $('#weekScroll');
  if (ws2) {
    if (wsLeft != null) ws2.scrollLeft = wsLeft;
    else if (!UI.weekScrolled) { const tc = $('.col.is-today', ws2); if (tc && tc.offsetLeft + tc.offsetWidth > ws2.clientWidth) ws2.scrollLeft = tc.offsetLeft - ws2.clientWidth / 3; UI.weekScrolled = true; }
  }
  const ib2 = $('.inbox-block .droplist'); if (ib2) ib2.scrollTop = ibTop;
  if (S.sample && !$('.sample-note')) view.insertAdjacentHTML('afterbegin', `<div class="sample-note"><span>You’re looking at <b>example tasks</b> so you can see how Flow works.</span><button class="btn small" data-act="clearsample">Clear examples, start fresh</button></div>`);
  if (UI.refocus) { const el = $(UI.refocus); if (el) el.focus(); UI.refocus = null; }
  renderTrackbar();
  renderFocus();
  updateQuickPreview();
}
function applyTheme() {
  const th = S.settings.theme, root = document.documentElement;
  if (th !== 'auto') { root.setAttribute('data-theme', th); UI.themeSet = true; }
  else if (UI.themeSet) { root.removeAttribute('data-theme'); UI.themeSet = false; }
}

/* ---------- Quick add ---------- */
function updateQuickPreview() {
  const v = $('#quickInput').value;
  const box = $('#quickPreview');
  if (!v.trim()) {
    box.innerHTML = `<span class="qp-hint">Shortcuts: <code>30m</code> <code>1h</code> estimate · <code>#tag</code> · <code>today</code> <code>tomorrow</code> <code>fri</code> <code>24.12.</code> <code>@inbox</code> · <code>!</code> star · paste a list to add many · press <kbd>N</kbd> to jump here</span>`;
    return;
  }
  const p = parseQuick(v);
  const date = p.date !== undefined ? p.date : defaultDateForView();
  box.innerHTML = `<span class="qp-to">${icon(date ? 'week' : 'inbox', 13)} ${date ? relDay(date) : 'Inbox'}</span>
    ${p.estimate ? `<span class="qp-chip">${icon('clock', 12)} ${fmtMin(p.estimate)}</span>` : ''}
    ${p.tag ? tagChip(p.tag) : ''}${p.star ? `<span class="qp-chip star">${icon('star', 12)} starred</span>` : ''}
    <span class="qp-title">${esc(p.title)}</span>`;
}
function quickSubmit(e) {
  e.preventDefault();
  const inp = $('#quickInput');
  const t = addTask(inp.value, defaultDateForView());
  if (!t) return;
  inp.value = '';
  commit();
  toast(`<b>Added to ${t.date ? relDay(t.date) : 'Inbox'}</b><span>${esc(t.title)}${t.estimate ? ' · ' + fmtMin(t.estimate) : ''}</span>`, { ms: 2200 });
  inp.focus();
}
function quickPaste(e) {
  const text = (e.clipboardData || window.clipboardData).getData('text');
  if (!text || !text.includes('\n')) return;
  e.preventDefault();
  const lines = text.split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ x]\])\s*/i, '').trim()).filter(Boolean);
  lines.forEach(l => addTask(l, defaultDateForView()));
  commit();
  toast(`<b>Added ${lines.length} tasks</b><span>Drag them where they belong.</span>`);
}

/* ---------- Modals ---------- */
let modalClose = null;
function openModal(html, { cls = '', onMount, onClose } = {}) {
  closeModal();
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal-back"><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;
  const back = $('.modal-back', root);
  const prevFocus = document.activeElement;
  back.addEventListener('pointerdown', e => { if (e.target === back) back.dataset.down = '1'; });
  back.addEventListener('click', e => { if (e.target === back && back.dataset.down) closeModal(); back.dataset.down = ''; });
  modalClose = () => { root.innerHTML = ''; modalClose = null; onClose && onClose(); prevFocus && prevFocus.focus && prevFocus.focus(); };
  onMount && onMount($('.modal', root));
  requestAnimationFrame(() => back.classList.add('in'));
}
function closeModal() { if (modalClose) modalClose(); }

function openEditor(id) {
  const t = T(id); if (!t) return;
  const ests = [10, 15, 25, 30, 45, 60, 90, 120];
  const t0 = todayKey();
  openModal(`<form id="edForm" class="editor">
    <div class="modal-head"><label class="check-lg${t.done ? ' on' : ''}"><input type="checkbox" id="edDone" ${t.done ? 'checked' : ''}><span>${icon('check', 16)}</span></label>
      <textarea id="edTitle" rows="1" class="ed-title" aria-label="Task title">${esc(t.title)}</textarea>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="field"><span class="flabel">When</span><div class="row wrap">
      <input type="date" id="edDate" value="${t.date || ''}" aria-label="Date">
      <button type="button" class="pill${t.date === t0 ? ' sel' : ''}" data-setdate="${t0}">Today</button>
      <button type="button" class="pill${t.date === addDays(t0, 1) ? ' sel' : ''}" data-setdate="${addDays(t0, 1)}">Tomorrow</button>
      <button type="button" class="pill${t.date === addDays(weekStartKey(t0), 7) ? ' sel' : ''}" data-setdate="${addDays(weekStartKey(t0), 7)}">Next week</button>
      <button type="button" class="pill${!t.date ? ' sel' : ''}" data-setdate="">Inbox</button></div></div>
    <div class="field"><span class="flabel">Estimate</span><div class="row wrap">
      ${ests.map(m => `<button type="button" class="pill${t.estimate === m ? ' sel' : ''}" data-setest="${m}">${fmtMin(m)}</button>`).join('')}
      <label class="num"><input type="number" id="edEst" min="0" step="5" value="${t.estimate || ''}" placeholder="min" aria-label="Estimate in minutes"><span>min</span></label></div></div>
    <div class="row two">
      <div class="field"><span class="flabel">Tag</span><input id="edTag" list="tagList" value="${esc(t.tag || '')}" placeholder="e.g. work"><datalist id="tagList">${allTags().map(g => `<option value="${esc(g)}">`).join('')}</datalist></div>
      <div class="field"><span class="flabel">Time tracked</span><label class="num"><input type="number" id="edTracked" min="0" value="${Math.round(liveTracked(t) / 60)}" aria-label="Tracked minutes"><span>min</span></label></div>
    </div>
    <label class="switch"><input type="checkbox" id="edStar" ${t.star ? 'checked' : ''}><span></span>Star it. Big rock for the day (+5 XP)</label>
    <div class="field"><span class="flabel">Notes</span><textarea id="edNotes" rows="3" placeholder="Links, details, next steps…">${esc(t.notes)}</textarea></div>
    <div class="modal-foot">
      <button type="button" class="btn ghost danger" id="edDel">${icon('trash', 15)} Delete</button>
      <button type="button" class="btn ghost" id="edFocus">${icon('target', 15)} Focus</button>
      <span class="grow"></span>
      <button type="submit" class="btn primary">Save</button></div>
  </form>`, {
    cls: 'narrow',
    onMount: m => {
      const title = $('#edTitle', m);
      const fit = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
      fit(); title.addEventListener('input', fit);
      title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#edForm').requestSubmit(); } });
      setTimeout(() => { title.focus(); title.setSelectionRange(title.value.length, title.value.length); }, 30);
      m.addEventListener('click', e => {
        const sd = e.target.closest('[data-setdate]');
        if (sd) { $('#edDate', m).value = sd.dataset.setdate; $$('[data-setdate]', m).forEach(b => b.classList.toggle('sel', b === sd)); }
        const se = e.target.closest('[data-setest]');
        if (se) { $('#edEst', m).value = se.dataset.setest; $$('[data-setest]', m).forEach(b => b.classList.toggle('sel', b === se)); }
      });
      $('#edDone', m).addEventListener('change', e => e.target.parentNode.classList.toggle('on', e.target.checked));
      $('#edDel', m).addEventListener('click', () => { closeModal(); deleteTask(id); });
      $('#edFocus', m).addEventListener('click', () => { save(); closeModal(); startFocus(id); });
      const save = () => {
        const nt = $('#edTitle', m).value.trim();
        if (nt) t.title = nt.replace(/\s+/g, ' ');
        const nd = $('#edDate', m).value || null;
        if (nd !== t.date) { t.date = nd; t.order = nextOrder(nd); }
        const est = parseInt($('#edEst', m).value, 10);
        t.estimate = est > 0 ? est : null;
        t.tag = $('#edTag', m).value.trim().toLowerCase().replace(/^#/, '') || null;
        t.star = $('#edStar', m).checked;
        t.notes = $('#edNotes', m).value;
        const trMin = parseInt($('#edTracked', m).value, 10);
        if (!isNaN(trMin) && trMin !== Math.round(liveTracked(t) / 60)) {
          if (S.tracking && S.tracking.taskId === t.id) S.tracking.start = Date.now();
          t.tracked = Math.max(0, trMin * 60);
        }
        const wantDone = $('#edDone', m).checked;
        if (wantDone !== t.done) setDone(t, wantDone, null);
      };
      $('#edForm', m).addEventListener('submit', e => { e.preventDefault(); save(); closeModal(); commit(); });
    }
  });
}

/* Morning plan */
function openMorning() {
  const k = todayKey();
  const j = journal(k);
  let intention = j.intention || '';
  const y = addDays(k, -1), yDone = doneOn(y).length;
  const draw = m => {
    const late = overdue(), inb = inbox(), today = openOn(k);
    const planned = sumEst(today), cap = S.settings.capacity;
    const row = (t, btns) => `<li class="plan-row" data-id="${t.id}"><span class="plan-title">${t.star ? icon('star', 12) : ''}${esc(t.title)}</span>${tagChip(t.tag)}${t.estimate ? `<span class="muted">${fmtMin(t.estimate)}</span>` : ''}<span class="plan-btns">${btns}</span></li>`;
    $('.ritual-body', m).innerHTML = `
      <p class="ritual-lead">${yDone ? `Yesterday you finished <b>${yDone} task${yDone === 1 ? '' : 's'}</b>. Let’s build on that.` : 'A new day, a clean slate. Let’s set it up.'}</p>
      ${late.length ? `<section><h3>1 · Left over <span class="count">${late.length}</span><button class="link" data-pm="alltoday">Move all to today</button></h3>
        <p class="muted small">Unfinished tasks from earlier days. Decide where each one goes.</p>
        <ul class="plan-list">${late.map(t => row(t, `<button class="pill" data-pm="today" data-id="${t.id}">Today</button><button class="pill" data-pm="tomorrow" data-id="${t.id}">Tomorrow</button><button class="pill" data-pm="inbox" data-id="${t.id}">Inbox</button><button class="icon-btn tiny" data-pm="drop" data-id="${t.id}" title="Delete" aria-label="Delete">${icon('trash', 14)}</button>`)).join('')}</ul></section>` : ''}
      <section><h3>${late.length ? 2 : 1} · Pick from your inbox <span class="count">${inb.length}</span></h3>
        ${inb.length ? `<ul class="plan-list">${inb.slice(0, 12).map(t => row(t, `<button class="pill add" data-pm="today" data-id="${t.id}">${icon('plus', 12)} Today</button>`)).join('')}</ul>` : '<p class="muted small">Your inbox is empty.</p>'}</section>
      <section><h3>${late.length ? 3 : 2} · Today’s plan <span class="count">${today.length}</span></h3>
        <div class="cap-row"><div class="grow">${loadBar(planned, cap)}<p class="small ${planned > cap ? 'warn' : 'muted'}">${fmtMin(planned)} planned of ${fmtMin(cap)} available. ${planned > cap ? 'That’s a lot. Consider moving something.' : planned === 0 ? 'Add a few tasks to get going.' : 'Looks doable.'}</p></div>
          <label class="num"><input type="number" min="1" max="16" step="0.5" value="${cap / 60}" data-pm-cap aria-label="Hours available today"><span>h free</span></label></div>
        <ul class="plan-list">${today.map(t => row(t, `<button class="pill" data-pm="star" data-id="${t.id}" title="Star">${icon('star', 12)}</button><button class="pill" data-pm="tomorrow" data-id="${t.id}">Later</button>`)).join('') || '<li class="muted small">Nothing yet.</li>'}</ul></section>
      <section><h3>${late.length ? 4 : 3} · Your one big thing</h3>
        <input id="pmIntention" class="big-input" placeholder="What would make today a win?" value="${esc(intention)}"></section>`;
  };
  openModal(`<div class="ritual-modal morning"><div class="ritual-top"><div class="sun-art" aria-hidden="true"></div><div><p class="eyebrow">Morning plan · ${fmtDate(k, true)}</p><h2>${greeting()}! Let’s plan your day.</h2></div>
      <button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="ritual-body"></div>
    <div class="modal-foot"><span class="muted small">+15 XP for planning</span><span class="grow"></span><button class="btn sun big" id="pmGo">Start my day</button></div></div>`, {
    cls: 'wide',
    onMount: m => {
      draw(m);
      m.addEventListener('input', e => {
        if (e.target.id === 'pmIntention') intention = e.target.value;
        if (e.target.matches('[data-pm-cap]')) { const h = parseFloat(e.target.value); if (h > 0) { S.settings.capacity = Math.round(h * 60); saveState(S); const v = e.target.value; draw(m); const inp = $('[data-pm-cap]', m); inp.focus(); inp.value = v; } }
      });
      m.addEventListener('click', e => {
        const b = e.target.closest('[data-pm]'); if (!b) return;
        const t = b.dataset.id && T(b.dataset.id), a = b.dataset.pm;
        if (a === 'alltoday') moveTasks(overdue(), k);
        else if (t && a === 'today') moveTasks([t], k);
        else if (t && a === 'tomorrow') moveTasks([t], addDays(k, 1));
        else if (t && a === 'inbox') moveTasks([t], null);
        else if (t && a === 'star') t.star = !t.star;
        else if (t && a === 'drop') S.tasks = S.tasks.filter(x => x !== t);
        saveState(S); draw(m);
      });
      $('#pmGo', m).addEventListener('click', () => {
        const first = !j.planned;
        j.planned = true; j.intention = intention.trim();
        closeModal(); commit();
        confettiBurst(innerWidth / 2, innerHeight * 0.3, 80); sound('level');
        toast(`<b>${first ? '+15 XP · ' : ''}Your day is set.</b><span>${j.intention ? esc(j.intention) : 'Start with the first card. You’ve got this.'}</span>`, { cls: 'gold' });
      });
    },
    onClose: () => { render(); }
  });
}

/* Evening recap */
function openEvening() {
  const k = todayKey(), tm = addDays(k, 1);
  const j = journal(k);
  let mood = j.mood || 0, note = j.note || '';
  const draw = m => {
    const done = doneOn(k), open = openOn(k);
    const xp = computeXP(S, k), focus = focusMinOn(k), tracked = trackedOn(k) / 60;
    $('.ritual-body', m).innerHTML = `
      <div class="recap-stats"><div><b>${done.length}</b><span>done</span></div><div><b>${fmtMin(focus)}</b><span>focused</span></div><div><b>${fmtMin(tracked)}</b><span>tracked</span></div><div class="xp"><b>+${xp}</b><span>XP today</span></div></div>
      <p class="ritual-lead">${done.length === 0 ? 'Some days are for rest and recovery. That counts too.' : done.length >= S.settings.dailyGoal ? `You hit your goal of ${S.settings.dailyGoal}. That’s a great day.` : `${done.length} thing${done.length === 1 ? '' : 's'} done. Small steps add up.`}</p>
      ${done.length ? `<section><h3>Today’s wins</h3><ul class="wins">${done.map(t => `<li>${icon('check', 13)} ${esc(t.title)}</li>`).join('')}</ul></section>` : ''}
      ${open.length ? `<section><h3>Still open <span class="count">${open.length}</span><button class="link" data-em="alltom">Move all to tomorrow</button></h3>
        <ul class="plan-list">${open.map(t => `<li class="plan-row"><span class="plan-title">${esc(t.title)}</span>${t.estimate ? `<span class="muted">${fmtMin(t.estimate)}</span>` : ''}<span class="plan-btns"><button class="pill" data-em="tom" data-id="${t.id}">Tomorrow</button><button class="pill" data-em="inbox" data-id="${t.id}">Inbox</button></span></li>`).join('')}</ul></section>` : ''}
      <section><h3>How did today feel?</h3><div class="mood-pick">${MOODS.map((e, i) => `<button type="button" class="${mood === i + 1 ? 'sel' : ''}" data-mood="${i + 1}" aria-label="${MOOD_NAMES[i]}"><span>${e}</span><small>${MOOD_NAMES[i]}</small></button>`).join('')}</div></section>
      <section><h3>What went well?</h3><textarea id="emNote" rows="2" placeholder="One thing you’re glad about…">${esc(note)}</textarea></section>
      <section><h3>First thing tomorrow <span class="muted small">optional</span></h3><input id="emTomorrow" placeholder="e.g. Finish the slides 45m"></section>`;
  };
  openModal(`<div class="ritual-modal evening"><div class="ritual-top"><div class="moon-art" aria-hidden="true"></div><div><p class="eyebrow">Evening recap · ${fmtDate(k, true)}</p><h2>Nice work today.</h2></div>
      <button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="ritual-body"></div>
    <div class="modal-foot"><span class="muted small">+15 XP for reflecting</span><span class="grow"></span><button class="btn night big" id="emGo">Close the day</button></div></div>`, {
    cls: 'wide',
    onMount: m => {
      draw(m);
      m.addEventListener('input', e => { if (e.target.id === 'emNote') note = e.target.value; });
      m.addEventListener('click', e => {
        const mb = e.target.closest('[data-mood]');
        if (mb) { mood = +mb.dataset.mood; $$('[data-mood]', m).forEach(b => b.classList.toggle('sel', b === mb)); return; }
        const b = e.target.closest('[data-em]'); if (!b) return;
        const t = b.dataset.id && T(b.dataset.id);
        if (b.dataset.em === 'alltom') moveTasks(openOn(k), tm);
        else if (t) moveTasks([t], b.dataset.em === 'tom' ? tm : null);
        saveState(S);
        const keepTom = $('#emTomorrow', m).value;
        draw(m); $('#emTomorrow', m).value = keepTom;
      });
      $('#emGo', m).addEventListener('click', () => {
        const first = !j.recapped;
        j.recapped = true; j.mood = mood || null; j.note = note.trim();
        const nt = $('#emTomorrow', m).value.trim();
        if (nt) { const t = addTask(nt, tm); if (t) { t.order = 0; t.star = true; } }
        closeModal(); commit();
        confettiBurst(innerWidth / 2, innerHeight * 0.3, 70); sound('level');
        toast(`<b>${first ? '+15 XP · ' : ''}Day closed. Rest well.</b><span>${nt ? 'Tomorrow starts with: ' + esc(nt) : 'See you tomorrow.'}</span>`, { cls: 'gold' });
      });
    },
    onClose: () => render()
  });
}

/* Settings & level */
function openSettings() {
  const s = S.settings;
  openModal(`<form id="setForm" class="settings">
    <div class="modal-head"><h2>Settings</h2><span class="grow"></span><button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="row two">
      <div class="field"><span class="flabel">Daily goal</span><label class="num"><input type="number" id="stGoal" min="1" max="30" value="${s.dailyGoal}"><span>tasks</span></label></div>
      <div class="field"><span class="flabel">Hours you can plan per day</span><label class="num"><input type="number" id="stCap" min="1" max="16" step="0.5" value="${s.capacity / 60}"><span>hours</span></label></div>
      <div class="field"><span class="flabel">Focus length</span><label class="num"><input type="number" id="stFocus" min="5" max="120" step="5" value="${s.focusLen}"><span>min</span></label></div>
      <div class="field"><span class="flabel">Break length</span><label class="num"><input type="number" id="stBreak" min="1" max="60" value="${s.breakLen}"><span>min</span></label></div>
    </div>
    <div class="field"><span class="flabel">Theme</span><div class="seg">${['auto', 'light', 'dark'].map(t => `<button type="button" data-theme-set="${t}" class="${s.theme === t ? 'sel' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
    <label class="switch"><input type="checkbox" id="stSound" ${s.sound ? 'checked' : ''}><span></span>Sounds for completions and timers</label>
    <div class="field"><span class="flabel">Your data</span><p class="muted small">${Sync.enabled ? 'Synced to your NAS, with daily backups there. This browser keeps a copy for offline use.' : 'Everything is stored in this browser only. Export a backup now and then.'}</p>
      <div class="row wrap"><button type="button" class="btn ghost" id="stExport">Export backup</button><label class="btn ghost file">Import backup<input type="file" id="stImport" accept="application/json"></label>
      ${S.sample ? `<button type="button" class="btn ghost" data-act="clearsample">Clear examples</button>` : ''}
      <button type="button" class="btn ghost danger" id="stReset">Erase everything</button></div><p class="small" id="stMsg"></p></div>
    <div class="modal-foot"><span class="grow"></span><button class="btn primary" type="submit">Save</button></div></form>`, {
    cls: 'narrow',
    onMount: m => {
      let theme = s.theme;
      m.addEventListener('click', e => { const b = e.target.closest('[data-theme-set]'); if (b) { theme = b.dataset.themeSet; $$('[data-theme-set]', m).forEach(x => x.classList.toggle('sel', x === b)); } });
      $('#stExport', m).addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `flow-backup-${todayKey()}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        $('#stMsg', m).textContent = 'Backup file created. If no download started, your browser blocked it.';
      });
      $('#stImport', m).addEventListener('change', e => {
        const f = e.target.files[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          try { const d = JSON.parse(r.result); if (!Array.isArray(d.tasks)) throw 0; Object.keys(S).forEach(k => delete S[k]); Object.assign(S, freshState(), d); S.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) }; closeModal(); commit(); toast('<b>Backup restored</b>'); }
          catch (_) { $('#stMsg', m).textContent = 'That file isn’t a Flow backup. Pick the .json file you exported.'; }
        };
        r.readAsText(f);
      });
      let armed = false;
      $('#stReset', m).addEventListener('click', e => {
        if (!armed) { armed = true; e.currentTarget.textContent = 'Click again to erase all tasks'; return; }
        const fresh = freshState(); fresh.settings = S.settings;
        Object.keys(S).forEach(k => delete S[k]); Object.assign(S, fresh);
        closeModal(); commit(); toast('<b>All data erased</b><span>A fresh start.</span>');
      });
      $('#setForm', m).addEventListener('submit', e => {
        e.preventDefault();
        s.dailyGoal = clamp(parseInt($('#stGoal', m).value, 10) || 5, 1, 30);
        s.capacity = Math.round(clamp(parseFloat($('#stCap', m).value) || 6, 0.5, 16) * 60);
        s.focusLen = clamp(parseInt($('#stFocus', m).value, 10) || 25, 1, 180);
        s.breakLen = clamp(parseInt($('#stBreak', m).value, 10) || 5, 1, 60);
        s.sound = $('#stSound', m).checked; s.theme = theme;
        closeModal(); commit();
      });
    }
  });
}
function openLevel() {
  const lv = levelInfo(computeXP(S)), ctx = statsContext(S);
  openModal(`<div class="level-modal"><div class="modal-head"><h2>Level ${lv.level} · ${esc(lv.name)}</h2><span class="grow"></span><button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="lvl-big">${ring(lv.pct, 120, 12, 'xp')}<div><b>${lv.xp} XP</b><span>${lv.to - lv.xp} XP to level ${lv.level + 1} · ${esc(LEVEL_NAMES[Math.min(lv.level, LEVEL_NAMES.length - 1)])}</span><span class="muted">Today: +${computeXP(S, todayKey())} XP</span></div></div>
    <h3>How to earn XP</h3>
    <ul class="xp-rules"><li><b>+10</b> per finished task, more for bigger estimates</li><li><b>+5</b> bonus for starred tasks</li><li><b>+25</b> when you hit your daily goal</li><li><b>+5</b> per focus session, +1 per 5 minutes</li><li><b>+15</b> for a morning plan, <b>+15</b> for an evening recap</li></ul>
    <h3>Badges <span class="count">${ACHIEVEMENTS.filter(a => a.test(ctx)).length}/${ACHIEVEMENTS.length}</span></h3>
    <div class="badges">${ACHIEVEMENTS.map(a => { const got = a.test(ctx); return `<div class="badge${got ? ' got' : ''}"><span class="badge-ico">${got ? a.icon : '🔒'}</span><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`; }).join('')}</div></div>`, { cls: 'wide' });
}

/* ---------- Focus timer ---------- */
function focusRemaining() {
  const f = S.focus; if (!f) return 0;
  return f.endsAt ? Math.max(0, (f.endsAt - Date.now()) / 1000) : f.remaining;
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (_) { wakeLock = null; }
}
function startFocus(id) {
  if (S.tracking) stopTracking(true);
  if (S.focus) stopFocus(true);
  const total = S.settings.focusLen * 60;
  S.focus = { taskId: id || null, phase: 'focus', total, endsAt: Date.now() + total * 1000, remaining: total, line: pick(FOCUS_LINES) };
  UI.focusOpen = true;
  keepAwake(true);
  sound('start');
  commit();
}
function creditFocus(sec, completed) {
  const f = S.focus; if (!f || sec < 60) return 0;
  const t = f.taskId && T(f.taskId);
  if (t) t.tracked += sec;
  const s = { date: todayKey(), minutes: Math.round(sec / 60), taskId: f.taskId, at: Date.now(), completed: !!completed };
  S.sessions.push(s);
  return sessionXP(s);
}
function focusTogglePause() {
  const f = S.focus; if (!f || f.phase === 'ready') return;
  if (f.endsAt) { f.remaining = focusRemaining(); f.endsAt = null; keepAwake(false); }
  else { f.endsAt = Date.now() + f.remaining * 1000; keepAwake(true); }
  commit();
}
function focusAdd(min) {
  const f = S.focus; if (!f) return;
  f.total += min * 60;
  if (f.endsAt) f.endsAt += min * 60e3; else f.remaining += min * 60;
  commit();
}
function stopFocus(silent) {
  const f = S.focus; if (!f) return;
  let xp = 0;
  if (f.phase === 'focus') xp = creditFocus(f.total - focusRemaining(), false);
  S.focus = null; UI.focusOpen = false;
  keepAwake(false);
  document.title = 'Flow Planner';
  if (!silent) { commit(); if (xp) toast(`<b>+${xp} XP · Focus logged</b><span>Every minute of focus counts.</span>`); }
}
function focusPhaseEnd() {
  const f = S.focus;
  if (f.phase === 'focus') {
    const xp = creditFocus(f.total, true);
    sound('chime');
    confettiBurst(innerWidth / 2, innerHeight * 0.4, 110);
    toast(`<b>+${xp} XP · Focus session complete!</b><span>Take a ${S.settings.breakLen}-minute break. You earned it.</span>`, { cls: 'gold', ms: 5000 });
    const total = S.settings.breakLen * 60;
    Object.assign(f, { phase: 'break', total, endsAt: Date.now() + total * 1000, remaining: total });
  } else if (f.phase === 'break') {
    sound('chime');
    Object.assign(f, { phase: 'ready', endsAt: null, remaining: 0 });
    keepAwake(false);
  }
  commit();
}
function focusNext() {
  const f = S.focus;
  const total = S.settings.focusLen * 60;
  Object.assign(f, { phase: 'focus', total, endsAt: Date.now() + total * 1000, remaining: total, line: pick(FOCUS_LINES) });
  keepAwake(true); sound('start'); commit();
}
function focusDoneTask() {
  const f = S.focus, t = f && f.taskId && T(f.taskId);
  stopFocus(true);
  if (t) setDone(t, true, null);
  commit();
}
function renderFocus() {
  const root = $('#focusRoot');
  const f = S.focus;
  if (!f || !UI.focusOpen) { root.innerHTML = ''; return; }
  const t = f.taskId && T(f.taskId);
  const R = 130, C = 2 * Math.PI * R;
  const todaySessions = S.sessions.filter(s => s.date === todayKey() && s.completed !== false).length;
  root.innerHTML = `<div class="focus-overlay phase-${f.phase}" role="dialog" aria-label="Focus timer">
    <div class="focus-top"><span class="eyebrow">${f.phase === 'focus' ? 'Focus' : f.phase === 'break' ? 'Break' : 'Break is over'}</span>
      <button class="btn ghost small" data-act="minfocus">Minimize</button></div>
    <div class="focus-center">
      <div class="focus-ring">
        <svg viewBox="0 0 300 300" aria-hidden="true"><circle cx="150" cy="150" r="${R}" fill="none" stroke="var(--focus-track)" stroke-width="14"/>
          <circle id="focusArc" cx="150" cy="150" r="${R}" fill="none" stroke="currentColor" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (f.total ? 1 - focusRemaining() / f.total : 1))}" transform="rotate(-90 150 150)" data-c="${C}"/></svg>
        <div class="focus-time"><b id="focusClock">${f.phase === 'ready' ? '0:00' : fmtClock(focusRemaining())}</b><span>${f.phase === 'focus' ? (f.endsAt ? 'stay with it' : 'paused') : f.phase === 'break' ? 'stretch, sip water' : 'ready when you are'}</span></div>
      </div>
      <h2 class="focus-task">${t ? esc(t.title) : 'Free focus'}</h2>
      <p class="focus-line">${esc(f.line || '')}</p>
      <div class="focus-dots" title="Focus sessions today">${Array.from({ length: Math.max(4, todaySessions) }, (_, i) => `<i class="${i < todaySessions ? 'on' : ''}"></i>`).join('')}<span>${todaySessions} today</span></div>
      <div class="focus-btns">
        ${f.phase === 'ready' ? `<button class="btn primary big" data-act="focusnext">${icon('play', 16)} Another round</button><button class="btn ghost big" data-act="stopfocus">Done for now</button>`
        : `<button class="btn primary big round" data-act="focuspause" aria-label="${f.endsAt ? 'Pause' : 'Resume'}">${icon(f.endsAt ? 'pause' : 'play', 22)}</button>
           <button class="btn ghost" data-act="focusadd">+5 min</button>
           ${f.phase === 'break' ? `<button class="btn ghost" data-act="focusnext">Skip break</button>` : ''}
           ${t && f.phase === 'focus' ? `<button class="btn ghost" data-act="focusdone">${icon('check', 15)} Task done</button>` : ''}
           <button class="btn ghost" data-act="stopfocus">${icon('stop', 13)} Stop</button>`}
      </div></div></div>`;
}

/* ---------- Tick: live clocks ---------- */
function tick() {
  if (todayKey() !== UI.today) { const old = UI.today; UI.today = todayKey(); if (UI.day === old) UI.day = UI.today; render(); return; }
  if (S.tracking) {
    const t = T(S.tracking.taskId);
    if (t) {
      $$(`[data-live="${t.id}"] b`).forEach(el => el.textContent = timeText(t));
      $$(`[data-prog="${t.id}"]`).forEach(el => el.style.width = clamp(liveTracked(t) / 60 / (t.estimate || 1) * 100, 2, 100) + '%');
      const tb = $('[data-tb-track]'); if (tb) tb.textContent = fmtClock((Date.now() - S.tracking.start) / 1000);
    }
  }
  if (S.focus) {
    const f = S.focus, rem = focusRemaining();
    if (f.endsAt && rem <= 0) { focusPhaseEnd(); return; }
    const clk = $('#focusClock'); if (clk && f.phase !== 'ready') clk.textContent = fmtClock(rem);
    const arc = $('#focusArc'); if (arc) arc.style.strokeDashoffset = arc.dataset.c * (rem / f.total);
    const tb = $('[data-tb-focus]'); if (tb) tb.textContent = fmtClock(rem);
    document.title = f.phase === 'ready' ? 'Break over · Flow' : `${fmtClock(rem)} ${f.phase === 'focus' ? 'Focus' : 'Break'} · Flow`;
  }
}

/* ---------- Toasts, sound, confetti ---------- */
function toast(html, { undo, ms = 3200, cls = '' } = {}) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${cls}`;
  el.innerHTML = `<div class="toast-text">${html}</div>${undo ? `<button class="btn small ghost">${icon('undo', 13)} Undo</button>` : ''}`;
  if (undo) el.querySelector('button').addEventListener('click', () => { undo(); el.remove(); });
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, undo ? Math.max(ms, 5000) : ms);
}
let actx = null;
function sound(kind) {
  if (!S.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = { pop: [[660, 0], [990, 0.07]], level: [[523, 0], [659, 0.09], [784, 0.18], [1047, 0.27]], chime: [[784, 0], [659, 0.28], [523, 0.56], [784, 0.9]], start: [[523, 0], [784, 0.1]] }[kind] || [];
    for (const [f, at] of notes) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t0 = actx.currentTime + at, dur = kind === 'chime' ? 0.6 : 0.18;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t0); o.stop(t0 + dur + 0.05);
    }
  } catch (_) { /* audio unavailable */ }
}
const confetti = { parts: [], raf: 0 };
function confettiBurst(x, y, n = 40) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cs = getComputedStyle(document.documentElement);
  const cols = ['--accent', '--sun', '--sky', '--t2', '--t3', '--t4'].map(v => cs.getPropertyValue(v).trim());
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * (n > 60 ? 9 : 6);
    confetti.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
      w: 5 + Math.random() * 6, h: 3 + Math.random() * 4, c: cols[i % cols.length], life: 70 + Math.random() * 40 });
  }
  if (!confetti.raf) confetti.raf = requestAnimationFrame(confettiStep);
}
function confettiStep() {
  const cv = $('#confetti'), ctx = cv.getContext('2d');
  const dpr = devicePixelRatio || 1;
  if (cv.width !== innerWidth * dpr) { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  confetti.parts = confetti.parts.filter(p => p.life > 0 && p.y < innerHeight + 20);
  for (const p of confetti.parts) {
    p.vy += 0.25; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life--;
    ctx.save(); ctx.globalAlpha = Math.min(1, p.life / 25); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
  }
  confetti.raf = confetti.parts.length ? requestAnimationFrame(confettiStep) : 0;
  if (!confetti.raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
}

/* ---------- Events ---------- */
const ACTIONS = {
  toggle: (b) => toggleTask(b.dataset.id, b),
  track: (b) => { const id = b.dataset.id; if (S.tracking && S.tracking.taskId === id) stopTracking(); else startTracking(id); },
  stoptrack: () => stopTracking(),
  focus: (b) => startFocus(b.dataset.id),
  openfocus: () => { UI.focusOpen = true; render(); },
  minfocus: () => { UI.focusOpen = false; render(); },
  focuspause: focusTogglePause,
  focusadd: () => focusAdd(5),
  focusnext: focusNext,
  focusdone: focusDoneTask,
  stopfocus: () => stopFocus(false),
  morning: openMorning,
  evening: openEvening,
  dayprev: () => { UI.day = addDays(UI.day, -1); render(); },
  daynext: () => { UI.day = addDays(UI.day, 1); render(); },
  daytoday: () => { UI.day = todayKey(); render(); },
  goday: (b) => { UI.day = b.dataset.day; if (UI.view !== 'today') location.hash = '#today'; else render(); },
  weekprev: () => { UI.week = addDays(UI.week, -7); render(); },
  weeknext: () => { UI.week = addDays(UI.week, 7); render(); },
  weektoday: () => { UI.week = weekStartKey(todayKey()); render(); },
  latetoday: () => { moveTasks(overdue(), todayKey()); commit(); toast('<b>Moved to today</b><span>Fresh chance, no guilt.</span>'); },
  tagf: (b) => { UI.tag = b.dataset.tag || null; render(); },
  range: (b) => { UI.range = +b.dataset.range; render(); },
  moredone: () => { UI.doneDays += 30; render(); },
  clearsample: () => { clearSamples(S); closeModal(); commit(); toast('<b>Examples cleared</b><span>Your own flow starts now. Add your first task above.</span>'); $('#quickInput').focus(); }
};
document.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) { closeModal(); return; }
  const b = e.target.closest('[data-act]');
  if (b && ACTIONS[b.dataset.act]) { e.preventDefault(); ACTIONS[b.dataset.act](b); return; }
  const c = e.target.closest('.card[data-id]');
  if (c && !e.target.closest('button')) openEditor(c.dataset.id);
});
document.addEventListener('submit', e => {
  const f = e.target.closest('.col-add');
  if (!f) return;
  e.preventDefault();
  const inp = f.querySelector('input');
  const t = addTask(inp.value, f.dataset.date || null);
  if (!t) return;
  UI.refocus = `.col-add[data-date="${f.dataset.date}"] input`;
  commit();
});
document.addEventListener('input', e => {
  if (e.target.id === 'allSearch') {
    UI.search = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const s = $('#allSearch'); s.focus(); s.setSelectionRange(pos, pos);
  }
});
document.addEventListener('change', e => { if (e.target.id === 'showDone') { UI.showDone = e.target.checked; render(); } });
document.addEventListener('mouseover', e => {
  const tip = e.target.closest('[data-tip]');
  const tt = $('#tooltip');
  if (!tip) { tt.hidden = true; return; }
  tt.textContent = tip.dataset.tip; tt.hidden = false;
  const r = tip.getBoundingClientRect();
  const w = tt.offsetWidth;
  tt.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
  tt.style.top = Math.max(8, r.top - tt.offsetHeight - 8) + 'px';
});
document.addEventListener('keydown', e => {
  const inField = e.target.closest('input, textarea, select, [contenteditable]');
  if (e.key === 'Escape') {
    if (modalClose) { closeModal(); return; }
    if (S.focus && UI.focusOpen) { UI.focusOpen = false; render(); return; }
    if (inField) e.target.blur();
    return;
  }
  if (inField || modalClose || e.metaKey || e.ctrlKey) return;
  if (e.key === 'n' || e.key === '/') { e.preventDefault(); $('#quickInput').focus(); return; }
  const views = { 1: 'today', 2: 'week', 3: 'all', 4: 'done', 5: 'stats' };
  if (views[e.key] && !e.altKey) { location.hash = '#' + views[e.key]; return; }
  const c = e.target.closest('.card[data-id]');
  if (!c) return;
  const t = T(c.dataset.id);
  if (e.key === 'Enter') { e.preventDefault(); openEditor(t.id); }
  else if (e.key === 'x' || e.key === ' ') { e.preventDefault(); toggleTask(t.id, c.querySelector('.check')); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteTask(t.id); }
  else if (e.key === 'f') startFocus(t.id);
  else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !t.done) {
    e.preventDefault();
    const list = S.tasks.filter(x => !x.done && (x.date || null) === (t.date || null)).sort(byOrder);
    const i = list.indexOf(t), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((x, n) => x.order = n + 1);
    commit();
    const el = $(`.card[data-id="${t.id}"]`); el && el.focus();
  } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !t.done) {
    e.preventDefault();
    const nd = t.date ? addDays(t.date, e.key === 'ArrowLeft' ? -1 : 1) : todayKey();
    t.date = nd; t.order = nextOrder(nd); commit();
    toast(`<b>Moved to ${relDay(nd)}</b><span>${esc(t.title)}</span>`, { ms: 1600 });
    const el = $(`.card[data-id="${t.id}"]`); el && el.focus();
  }
});

function route() {
  const h = location.hash.replace('#', '');
  UI.view = ['today', 'week', 'all', 'done', 'stats'].includes(h) ? h : 'today';
  if (UI.view !== 'week') UI.weekScrolled = false;
  render();
  window.scrollTo(0, 0);
}

/* ---------- Init ---------- */
$$('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon, 20); });
$('#settingsBtn').innerHTML = icon('gear', 20);
$('.quick-plus').innerHTML = icon('plus', 18);
$('#settingsBtn').addEventListener('click', openSettings);
$('#levelChip').addEventListener('click', openLevel);
$('#streakChip').addEventListener('click', () => { location.hash = '#done'; });
$('#quickForm').addEventListener('submit', quickSubmit);
$('#quickInput').addEventListener('input', updateQuickPreview);
$('#quickInput').addEventListener('paste', quickPaste);
window.addEventListener('hashchange', route);
window.addEventListener('dnd:cancel', () => render());
DnD.init((id, date, ids) => {
  const t = T(id);
  const moved = t && (t.date || null) !== (date || null);
  moveTask(id, date, ids);
  if (moved) toast(`<b>Moved to ${date ? relDay(date) : 'Inbox'}</b><span>${esc(t.title)}</span>`, { ms: 1800 });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); if (S.focus && S.focus.endsAt) keepAwake(true); } });
if (S.focus && S.focus.endsAt) UI.focusOpen = true;
route();
setInterval(tick, 1000);

/* ---------- NAS sync (only active when served by server.js) ---------- */
function markAllSeen() {
  const ctx = statsContext(S);
  for (const a of ACHIEVEMENTS) if (!S.seenAchievements[a.id] && a.test(ctx)) S.seenAchievements[a.id] = Date.now();
  S.lastLevel = levelInfo(computeXP(S)).level;   // no celebrations for progress made on another device
}
const SYNC_TEXT = { synced: 'Synced', syncing: 'Syncing…', offline: 'Offline', error: 'Sync problem' };
Sync.start({
  get: () => S,
  canApply: () => !modalClose && !DnD.active(),
  apply: st => {
    Object.keys(S).forEach(k => delete S[k]);
    Object.assign(S, freshState(), st);
    S.settings = { ...DEFAULT_SETTINGS, ...(st.settings || {}) };
    if (!S.focus) UI.focusOpen = false;
    markAllSeen();
    saveState(S);
    render();
  },
  status: (state, detail, lastOk) => {
    const chip = $('#syncChip');
    chip.hidden = false;
    chip.className = `sync-chip ${state}`;
    chip.innerHTML = `<i></i><span>${SYNC_TEXT[state] || state}</span>`;
    chip.title = state === 'synced' ? `Saved on your NAS${lastOk ? ' at ' + new Date(lastOk).toLocaleTimeString() : ''}. Click to check now.`
      : state === 'offline' ? 'Can’t reach your NAS. Changes are kept in this browser and sync when it’s back.'
      : state === 'error' ? `Sync problem: ${detail || 'unknown'}. Changes are kept in this browser.` : 'Saving to your NAS…';
  }
});
$('#syncChip').addEventListener('click', () => Sync.poll());
