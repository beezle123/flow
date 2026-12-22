'use strict';
/* Optional sync with the Flow server (server.js / Docker). Inactive when opened from file:// or any host
   that doesn't answer /api/state like a Flow server, so the app keeps working fully offline.

   Model: the server holds one state document with a revision number. Each device remembers the last
   state it agreed on with the server ("base"). Local edits are pushed with that base revision; if the
   server moved on meanwhile (409), the device does a three-way merge (base, local, server) per task,
   per journal day and per focus session, then pushes the result. */

function mergeMap(base, local, remote) {
  const out = {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const b = base[k], l = local[k], r = remote[k];
    const v = same(l, b) ? r : same(r, b) ? l : (l !== undefined ? l : r); // both changed: this device wins
    if (v !== undefined) out[k] = v;
  }
  return out;
}
function mergeList(base, local, remote, key) {
  const toMap = arr => Object.fromEntries((arr || []).map(x => [key(x), x]));
  return Object.values(mergeMap(toMap(base), toMap(local), toMap(remote)));
}
const sessionKey = s => `${s.at}|${s.date}|${s.minutes}|${s.taskId}`;
function mergeState(base, local, remote) {
  base = base || {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = { ...remote };
  out.tasks = mergeList(base.tasks, local.tasks, remote.tasks, t => t.id);
  out.sessions = mergeList(base.sessions, local.sessions, remote.sessions, sessionKey).sort((a, b) => (a.at || 0) - (b.at || 0));
  out.journal = mergeMap(base.journal || {}, local.journal || {}, remote.journal || {});
  out.seenAchievements = { ...(remote.seenAchievements || {}), ...(local.seenAchievements || {}) };
  for (const k of ['settings', 'tracking', 'focus', 'sample', 'lastLevel']) {
    out[k] = same(local[k], base[k]) ? remote[k] : local[k];
  }
  return out;
}

const Sync = (() => {
  const META_KEY = 'flow.sync.v1';
  let h = null;               // hooks from app.js: get, apply, canApply, status
  let meta = { rev: null, base: null };
  let enabled = false, applying = false, pushTimer = 0, queue = Promise.resolve(), lastOk = 0;
  const clone = o => JSON.parse(JSON.stringify(o));
  const dirty = () => JSON.stringify(h.get()) !== JSON.stringify(meta.base);

  function loadMeta() { try { const m = JSON.parse(localStorage.getItem(META_KEY)); if (m && 'rev' in m) meta = m; } catch (_) {} }
  function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (_) {} }
  function status(s, detail) { if (s === 'synced') lastOk = Date.now(); h.status(s, detail, lastOk); }
  const enqueue = fn => (queue = queue.then(fn).catch(e => { status('offline', e && e.message); }));

  async function api(method, body, query = '') {
    const r = await fetch('api/state' + query, {
      method, cache: 'no-store', credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    let j = null;
    try { j = await r.json(); } catch (_) {}
    return { status: r.status, j };
  }

  function adopt(rev, base, merged) {
    applying = true;
    try { h.apply(clone(merged)); } finally { applying = false; }
    meta = { rev, base: clone(base) };
    saveMeta();
  }

  async function reconcile(remote) {
    if (!h.canApply()) { setTimeout(poll, 2000); return; }   // a dialog or drag is open: try again shortly
    const local = h.get();
    if (meta.rev === null) {                                   // first contact from this browser
      if (!remote.state) { meta = { rev: remote.rev, base: null }; return push(); }
      const untouched = local.tasks.every(t => t.sample);      // only the example tasks: take the server's data
      adopt(remote.rev, remote.state, untouched ? remote.state : mergeState({}, local, remote.state));
    } else if (!remote.state) {                                // server data was deleted: upload ours again
      meta = { rev: remote.rev, base: null };
    } else if (remote.rev !== meta.rev) {
      adopt(remote.rev, remote.state, dirty() ? mergeState(meta.base, local, remote.state) : remote.state);
    }
    if (dirty()) return push();
    status('synced');
  }

  async function push() {
    status('syncing');
    const state = clone(h.get());
    const r = await api('PUT', { baseRev: meta.rev ?? 0, state });
    if (r.status === 200) {
      meta = { rev: r.j.rev, base: state };
      saveMeta();
      if (dirty()) schedule(); else status('synced');
    } else if (r.status === 409 && r.j) {
      return reconcile(r.j);
    } else if (r.status === 401) {
      status('error', 'Login needed. Reload the page.');
    } else {
      status('error', (r.j && r.j.error) || `Server answered ${r.status}`);
    }
  }

  function poll() {
    if (!enabled || document.hidden) return;
    enqueue(async () => {
      const r = await api('GET', null, meta.rev === null ? '' : `?have=${meta.rev}`);
      if (r.status !== 200 || !r.j) { status('error', `Server answered ${r.status}`); return; }
      if (r.j.unchanged) { if (dirty()) return push(); status('synced'); return; }
      return reconcile(r.j);
    });
  }
  function schedule() {
    if (!enabled) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => enqueue(async () => { if (dirty()) return push(); status('synced'); }), 700);
  }

  async function start(hooks) {
    h = hooks;
    if (!/^https?:$/.test(location.protocol)) return;
    loadMeta();
    let r;
    try { r = await api('GET'); } catch (_) { return; }
    if (!r.j || r.j.flow !== 1) return;                          // not served by the Flow server
    enabled = true;
    status('syncing');
    enqueue(() => reconcile(r.j));
    setInterval(poll, 15000);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('focus', poll);
    window.addEventListener('online', poll);
  }

  return {
    start, poll,
    changed() { if (!applying) schedule(); },
    get enabled() { return enabled; }
  };
})();

if (typeof module !== 'undefined') module.exports = { mergeState };
