'use strict';
/* State, persistence, sample data and gamification math. */

const STORE_KEY = 'flow.planner.v1';
const DEFAULT_SETTINGS = { dailyGoal: 5, capacity: 360, focusLen: 25, breakLen: 5, sound: true, theme: 'auto', autoPrompts: true };

function freshState() {
  return {
    tasks: [], journal: {}, sessions: [], seenAchievements: {}, lastLevel: 1,
    tracking: null, focus: null, settings: { ...DEFAULT_SETTINGS }, sample: false
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.tasks)) {
        const st = { ...freshState(), ...s };
        st.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
        return st;
      }
    }
  } catch (e) { /* storage unavailable — start fresh */ }
  return seedSample(freshState());
}
function saveState(S) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
  if (typeof Sync !== 'undefined') Sync.changed();
}

function makeTask(p) {
  return {
    id: uid(), title: p.title, notes: p.notes || '', date: p.date ?? null, order: p.order ?? Date.now(),
    estimate: p.estimate ?? null, tracked: p.tracked || 0, tag: p.tag || null, star: !!p.star,
    done: !!p.done, doneAt: p.doneAt || null, createdAt: p.createdAt || Date.now(), sample: !!p.sample
  };
}

/* Example tasks so the first open shows what Flow does. Marked sample:true and removable in one click. */
function seedSample(S) {
  const t = todayKey();
  const at = (k, h, m = 0) => { const d = fromKey(k); d.setHours(h, m, 0, 0); return d.getTime(); };
  const mk = (p) => S.tasks.push(makeTask({ ...p, sample: true }));
  let o = 1;
  mk({ title: 'Draft the project kickoff email', estimate: 30, tag: 'work', date: t, order: o++, star: true });
  mk({ title: 'Review pull requests', estimate: 45, tag: 'work', date: t, order: o++, tracked: 600 });
  mk({ title: '30 min walk outside', estimate: 30, tag: 'health', date: t, order: o++ });
  mk({ title: 'Book dentist appointment', estimate: 10, tag: 'home', date: t, order: o++ });
  mk({ title: 'Prepare slides for Thursday', estimate: 90, tag: 'work', date: addDays(t, 1), order: o++ });
  mk({ title: 'Call grandma', estimate: 20, tag: 'family', date: addDays(t, 2), order: o++ });
  mk({ title: 'Grocery run', estimate: 40, tag: 'home', date: addDays(t, 3), order: o++ });
  mk({ title: 'Read a chapter of my book', estimate: 30, tag: 'growth', date: null, order: o++ });
  mk({ title: 'Clean up downloads folder', estimate: 15, tag: 'home', date: null, order: o++ });
  mk({ title: 'Plan weekend hike', estimate: 25, tag: 'fun', date: null, order: o++ });
  // a little history for the Done list and Stats
  const hist = [
    [-1, 'Answer client questions', 'work', 30, 34, 9], [-1, 'Yoga session', 'health', 30, 30, 18], [-1, 'Fix login bug', 'work', 60, 82, 11],
    [-1, 'Water the plants', 'home', 5, 5, 8],
    [-2, 'Weekly planning', 'work', 20, 18, 9], [-2, 'Run 5k', 'health', 35, 32, 19], [-2, 'Pay electricity bill', 'home', 10, 6, 12],
    [-3, 'Write blog post outline', 'growth', 45, 50, 10], [-3, 'Team 1:1s', 'work', 60, 60, 14],
    [-4, 'Refactor settings page', 'work', 90, 120, 13], [-4, 'Cook a new recipe', 'fun', 60, 70, 19], [-4, 'Laundry', 'home', 20, 15, 17],
    [-4, 'Read 20 pages', 'growth', 30, 25, 21],
    [-5, 'Inbox zero', 'work', 30, 40, 9], [-6, 'Long bike ride', 'health', 90, 100, 11], [-6, 'Call a friend', 'family', 30, 45, 16]
  ];
  for (const [d, title, tag, est, act, hr] of hist) {
    const k = addDays(t, d);
    mk({ title, tag, estimate: est, tracked: act * 60, date: k, done: true, doneAt: at(k, hr, 10), order: o++ });
  }
  for (const d of [-1, -2, -4, -6]) S.sessions.push({ date: addDays(t, d), minutes: 25, taskId: null, sample: true, at: at(addDays(t, d), 10) });
  S.sessions.push({ date: addDays(t, -1), minutes: 25, taskId: null, sample: true, at: at(addDays(t, -1), 14) });
  S.journal[addDays(t, -1)] = { planned: true, recapped: true, mood: 4, intention: 'Ship the login fix', note: 'Bug fixed, felt great.', sample: true };
  S.journal[addDays(t, -2)] = { planned: true, recapped: true, mood: 3, intention: 'Plan the week', sample: true };
  S.sample = true;
  // Mark everything the samples unlock as already seen, so nothing pops on first open.
  S.seenAchievements = Object.fromEntries(ACHIEVEMENTS.filter(a => a.test(statsContext(S))).map(a => [a.id, Date.now()]));
  S.lastLevel = levelInfo(computeXP(S)).level;
  return S;
}
function clearSamples(S) {
  S.tasks = S.tasks.filter(t => !t.sample);
  S.sessions = S.sessions.filter(s => !s.sample);
  for (const k of Object.keys(S.journal)) if (S.journal[k].sample) delete S.journal[k];
  S.sample = false;
  S.seenAchievements = {};
  S.seenAchievements = Object.fromEntries(ACHIEVEMENTS.filter(a => a.test(statsContext(S))).map(a => [a.id, Date.now()]));
  S.lastLevel = levelInfo(computeXP(S)).level;
}

/* ---------- Gamification ---------- */
const taskXP = t => 10 + Math.min(20, Math.round((t.estimate || 0) / 15) * 2) + (t.star ? 5 : 0);
const sessionXP = s => 5 + Math.floor(s.minutes / 5);

function doneByDay(S) {
  const m = {};
  for (const t of S.tasks) if (t.done && t.doneAt) { const k = dayOfTs(t.doneAt); (m[k] = m[k] || []).push(t); }
  return m;
}
function computeXP(S, onlyDay) {
  let xp = 0;
  const byDay = doneByDay(S);
  for (const [k, list] of Object.entries(byDay)) {
    if (onlyDay && k !== onlyDay) continue;
    for (const t of list) xp += taskXP(t);
    if (list.length >= S.settings.dailyGoal) xp += 25;
  }
  for (const s of S.sessions) if (!onlyDay || s.date === onlyDay) xp += sessionXP(s);
  for (const [k, j] of Object.entries(S.journal)) {
    if (onlyDay && k !== onlyDay) continue;
    if (j.planned) xp += 15;
    if (j.recapped) xp += 15;
  }
  return xp;
}
const LEVEL_NAMES = ['Spark', 'Kindling', 'Warm-up', 'Mover', 'Doer', 'Go-getter', 'Achiever', 'Flow rider', 'Momentum maker', 'Steady star', 'Zen master', 'Legend'];
const levelNeed = L => 50 * L * (L - 1); // XP needed to reach level L
function levelInfo(xp) {
  let L = 1;
  while (levelNeed(L + 1) <= xp) L++;
  const from = levelNeed(L), to = levelNeed(L + 1);
  return { level: L, name: LEVEL_NAMES[Math.min(L - 1, LEVEL_NAMES.length - 1)], xp, from, to, pct: (xp - from) / (to - from) };
}
function streaks(S) {
  const days = new Set(Object.keys(doneByDay(S)));
  const t = todayKey();
  let cur = 0, k = days.has(t) ? t : addDays(t, -1);
  while (days.has(k)) { cur++; k = addDays(k, -1); }
  let best = 0, run = 0, prev = null;
  for (const d of [...days].sort()) { run = prev && diffDays(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return { current: cur, best, today: days.has(t) };
}
function statsContext(S) {
  const byDay = doneByDay(S);
  const done = S.tasks.filter(t => t.done);
  const hours = done.filter(t => t.doneAt).map(t => new Date(t.doneAt).getHours());
  return {
    done: done.length,
    maxDay: Math.max(0, ...Object.values(byDay).map(l => l.length)),
    sessions: S.sessions.length,
    focusMin: S.sessions.reduce((a, s) => a + s.minutes, 0),
    plans: Object.values(S.journal).filter(j => j.planned).length,
    recaps: Object.values(S.journal).filter(j => j.recapped).length,
    best: streaks(S).best,
    early: hours.some(h => h < 9),
    late: hours.some(h => h >= 21),
    spotOn: done.some(t => t.estimate >= 10 && t.tracked && Math.abs(t.tracked / 60 - t.estimate) <= t.estimate * 0.1),
    stars: done.filter(t => t.star).length,
    goalDays: Object.values(byDay).filter(l => l.length >= S.settings.dailyGoal).length
  };
}
const ACHIEVEMENTS = [
  { id: 'first', icon: '🌱', name: 'First step', desc: 'Finish your first task', test: c => c.done >= 1 },
  { id: 'hat', icon: '🎩', name: 'Hat trick', desc: '3 tasks done in one day', test: c => c.maxDay >= 3 },
  { id: 'goal', icon: '🎯', name: 'Goal getter', desc: 'Hit your daily goal', test: c => c.goalDays >= 1 },
  { id: 'ten', icon: '🔟', name: 'Ten in a day', desc: '10 tasks done in one day', test: c => c.maxDay >= 10 },
  { id: 'zone', icon: '🎧', name: 'In the zone', desc: 'Complete a focus session', test: c => c.sessions >= 1 },
  { id: 'deep', icon: '🧠', name: 'Deep worker', desc: '10 focus sessions', test: c => c.sessions >= 10 },
  { id: 'plan', icon: '☀️', name: 'Morning person', desc: 'Plan your day 3 times', test: c => c.plans >= 3 },
  { id: 'recap', icon: '🌙', name: 'Reflector', desc: 'Do 3 evening recaps', test: c => c.recaps >= 3 },
  { id: 'streak3', icon: '🔥', name: 'On fire', desc: '3-day streak', test: c => c.best >= 3 },
  { id: 'streak7', icon: '⚡', name: 'Unstoppable', desc: '7-day streak', test: c => c.best >= 7 },
  { id: 'early', icon: '🐦', name: 'Early bird', desc: 'Finish a task before 9 am', test: c => c.early },
  { id: 'owl', icon: '🦉', name: 'Night owl', desc: 'Finish a task after 9 pm', test: c => c.late },
  { id: 'spot', icon: '📐', name: 'Spot on', desc: 'Track within 10% of your estimate', test: c => c.spotOn },
  { id: 'star', icon: '⭐', name: 'Big rocks', desc: 'Finish 5 starred tasks', test: c => c.stars >= 5 },
  { id: 'fifty', icon: '🏔️', name: 'Fifty', desc: '50 tasks done', test: c => c.done >= 50 },
  { id: 'hundred', icon: '🏆', name: 'Centurion', desc: '100 tasks done', test: c => c.done >= 100 }
];

if (typeof module !== 'undefined') module.exports = { levelInfo, levelNeed };
