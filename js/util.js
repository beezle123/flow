'use strict';
/* Date helpers, formatting, quick-add parser and icons. Dates are local "YYYY-MM-DD" keys. */

const pad = n => String(n).padStart(2, '0');
const toKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const todayKey = () => toKey(new Date());
const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return toKey(d); };
const diffDays = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5);
const weekStartKey = k => { const d = fromKey(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toKey(d); };
const dayOfTs = ts => toKey(new Date(ts));

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function fmtDate(k, long) {
  const d = fromKey(k);
  return long
    ? `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`
    : `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
function relDay(k) {
  const n = diffDays(todayKey(), k);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return DAYS[fromKey(k).getDay()];
  return fmtDate(k);
}
function fmtMin(min) {
  min = Math.round(min || 0);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
function fmtClock(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function tagColor(tag) {
  if (!tag) return 7;
  let h = 0;
  for (const c of tag) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 7;
}

/* ---------- Quick-add parser ----------
   "Write report 1h30m #work tomorrow !"  →  { title, estimate: 90, tag: 'work', date: <tomorrow>, star: true }
   date === undefined means "no date given" (caller decides the default); null means inbox. */
const WEEKDAY_WORDS = {
  sun: 0, sunday: 0, sonntag: 0, mon: 1, monday: 1, montag: 1, tue: 2, tues: 2, tuesday: 2, dienstag: 2,
  wed: 3, wednesday: 3, mittwoch: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, donnerstag: 4,
  fri: 5, friday: 5, freitag: 5, sat: 6, saturday: 6, samstag: 6
};
function parseQuick(raw, base = todayKey()) {
  let text = ` ${raw.trim()} `;
  const out = { title: '', estimate: null, tag: null, date: undefined, star: false };
  const take = (re, fn) => { text = text.replace(re, (...m) => { fn(...m); return ' '; }); };

  take(/\s(\d+(?:[.,]\d+)?)\s?(?:h|hr|hrs|hours?|std)(?:\s?(\d+)\s?(?:m|min|mins))?(?=\s)/i,
    (m, h, mm) => { out.estimate = Math.round(parseFloat(h.replace(',', '.')) * 60 + (mm ? +mm : 0)); });
  if (out.estimate == null) take(/\s(\d+)\s?(?:m|min|mins|minutes?)(?=\s)/i, (m, mm) => { out.estimate = +mm; });
  take(/\s#([\p{L}\p{N}_-]+)(?=\s)/u, (m, t) => { out.tag = t.toLowerCase(); });
  take(/\s!+(?=\s)/, () => { out.star = true; });

  const dateRes = [
    [/\s@?(today|tod|heute)(?=\s)/i, () => base],
    [/\s@?(tomorrow|tmrw?|morgen)(?=\s)/i, () => addDays(base, 1)],
    [/\s@(inbox|someday|later)(?=\s)/i, () => null],
    [/\snext week(?=\s)/i, () => addDays(weekStartKey(base), 7)],
    [/\sin (\d+) ?(?:d|days?|tagen)(?=\s)/i, (m, n) => addDays(base, +n)],
    [/\s(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m, y, mo, d) => `${y}-${mo}-${d}`],
    [/\s(\d{1,2})\.(\d{1,2})\.?(?=\s)/, (m, d, mo) => nextDayMonth(base, +d, +mo)],
    [/\s@?([a-z]+)(?=\s)/gi, (m, w) => {
      const dow = WEEKDAY_WORDS[w.toLowerCase()];
      // "sun" and "sat" are ordinary words too, so they only count with an @ prefix
      if (dow == null || (/^(sun|sat)$/i.test(w) && !m.includes('@'))) return undefined;
      const cur = fromKey(base).getDay();
      return addDays(base, (dow - cur + 7) % 7);
    }]
  ];
  for (const [re, fn] of dateRes) {
    let hit = false;
    text = text.replace(re, (...m) => {
      if (hit) return m[0];
      const v = fn(...m);
      if (v === undefined) return m[0];
      hit = true; out.date = v; return ' ';
    });
    if (hit) break;
  }
  out.title = text.replace(/\s+/g, ' ').trim();
  return out;
}
function nextDayMonth(base, d, mo) {
  const b = fromKey(base);
  let y = b.getFullYear();
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return undefined;
  let k = `${y}-${pad(mo)}-${pad(d)}`;
  if (k < base) k = `${y + 1}-${pad(mo)}-${pad(d)}`;
  return k;
}

/* ---------- Icons (inline SVG, stroke = currentColor) ---------- */
const ICONS = {
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M5.2 18.8l1.4-1.4M17.4 6.6l1.4-1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  flame: '<path d="M12 21c4 0 6.5-2.6 6.5-6.2 0-4-3-6.3-4.2-9.8-.3 2.4-1.6 3.7-3 4.6.2-2.3-.6-4.4-2.6-6.1.4 3.6-3.2 6.2-3.2 11.1C5.5 18.4 8 21 12 21z"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  week: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11"/><circle cx="4.8" cy="7" r=".9" fill="currentColor"/><circle cx="4.8" cy="12" r=".9" fill="currentColor"/><circle cx="4.8" cy="17" r=".9" fill="currentColor"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  inbox: '<path d="M3.5 13.5l2.5-8h12l2.5 8v5h-17z"/><path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5"/>',
  grip: '<circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  undo: '<path d="M9 7L4.5 11.5 9 16"/><path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0z"/><path d="M8 6.5H4.5a3 3 0 0 0 3.5 4M16 6.5h3.5a3 3 0 0 1-3.5 4M12 13.5v3M8.5 20h7l-1-3.5h-5z"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>'
};
const icon = (name, size = 18) =>
  `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

if (typeof module !== 'undefined') module.exports = { parseQuick, addDays, todayKey, weekStartKey, fmtMin, fmtClock, diffDays };
