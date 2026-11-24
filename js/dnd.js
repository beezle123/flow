'use strict';
/* Pointer-based drag & drop for task cards.
   - Sortable lists:   .droplist[data-date]   ("" = inbox)
   - Drop targets:     .droptarget[data-date] (append to that day)
   Mouse: drag after 5px of movement. Touch: long-press (~250ms), then drag. */
const DnD = (() => {
  let st = null;
  let onDrop = () => {};
  let swallowClick = false;

  function init(cb) {
    onDrop = cb;
    document.addEventListener('pointerdown', down);
    document.addEventListener('touchmove', e => { if (st && st.started) e.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', e => { if (st && st.touch) e.preventDefault(); });
    document.addEventListener('click', e => {
      if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; }
    }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && st && st.started) finish(false); });
  }

  function down(e) {
    if (e.button > 0 || st) return;
    const card = e.target.closest('.card[data-id]');
    if (!card || e.target.closest('button, input, textarea, select, a, label')) return;
    st = { id: card.dataset.id, card, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pid: e.pointerId,
      started: false, touch: e.pointerType !== 'mouse', target: null };
    if (st.touch) {
      card.classList.add('press');
      st.timer = setTimeout(() => { if (st && !st.started) { start(); try { navigator.vibrate && navigator.vibrate(12); } catch (_) {} } }, 260);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  }

  function start() {
    const r = st.card.getBoundingClientRect();
    st.offX = st.x0 - r.left;
    st.offY = st.y0 - r.top;
    st.card.classList.remove('press');
    const ghost = st.card.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.removeAttribute('id');
    ghost.style.width = r.width + 'px';
    document.body.appendChild(ghost);
    const ph = document.createElement('div');
    ph.className = 'drop-ph';
    ph.style.height = r.height + 'px';
    st.card.parentNode.insertBefore(ph, st.card);
    st.card.classList.add('drag-src');
    st.ghost = ghost; st.ph = ph; st.started = true;
    document.body.classList.add('is-dragging');
    place();
    st.loop = setInterval(autoScroll, 16);
  }

  function move(e) {
    if (!st || e.pointerId !== st.pid) return;
    st.x = e.clientX; st.y = e.clientY;
    const dist = Math.hypot(st.x - st.x0, st.y - st.y0);
    if (!st.started) {
      if (st.touch) { if (dist > 10) cleanup(); }
      else if (dist > 5) start();
      return;
    }
    e.preventDefault();
    place();
  }

  function place() {
    st.ghost.style.transform = `translate(${st.x - st.offX}px, ${st.y - st.offY}px) rotate(1.5deg)`;
    locate();
  }

  function locate() {
    document.querySelectorAll('.drop-hover').forEach(n => n.classList.remove('drop-hover'));
    const el = document.elementFromPoint(st.x, st.y);
    const tgt = el && el.closest('.droptarget');
    const list = el && el.closest('.droplist');
    if (tgt) {
      tgt.classList.add('drop-hover');
      st.target = { type: 'target', date: tgt.dataset.date };
      st.ph.classList.add('faded');
    } else if (list) {
      list.classList.add('drop-hover');
      st.ph.classList.remove('faded');
      const cards = [...list.querySelectorAll(':scope > .card:not(.drag-src)')];
      let before = null;
      for (const c of cards) {
        const r = c.getBoundingClientRect();
        if (st.y < r.top + r.height / 2) { before = c; break; }
      }
      if (before) list.insertBefore(st.ph, before);
      else if (cards.length) cards[cards.length - 1].after(st.ph);
      else list.prepend(st.ph);
      st.target = { type: 'list', list };
    } else {
      st.target = null;
      st.ph.classList.add('faded');
    }
  }

  function autoScroll() {
    if (!st || !st.started) return;
    const edge = 70, speed = 14;
    if (st.y < edge) window.scrollBy(0, -speed);
    else if (st.y > innerHeight - edge) window.scrollBy(0, speed);
    const el = document.elementFromPoint(st.x, st.y);
    const hs = el && el.closest('.hscroll');
    if (hs) {
      const r = hs.getBoundingClientRect();
      if (st.x < r.left + edge) hs.scrollLeft -= speed;
      else if (st.x > r.right - edge) hs.scrollLeft += speed;
    }
    const vs = el && el.closest('.vscroll');
    if (vs) {
      const r = vs.getBoundingClientRect();
      if (st.y < r.top + 40) vs.scrollTop -= speed;
      else if (st.y > r.bottom - 40) vs.scrollTop += speed;
    }
    locate();
  }

  function up(e) {
    if (!st || e.pointerId !== st.pid) return;
    if (!st.started) { cleanup(); return; }
    finish(true);
  }
  function cancel() { if (st && st.started) finish(false); else cleanup(); }

  function finish(commit) {
    const s = st;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0);
    let result = null;
    if (commit && s.target) {
      if (s.target.type === 'target') result = [s.id, s.target.date || null, null];
      else {
        const list = s.target.list;
        const ids = [...list.children]
          .filter(n => n === s.ph || (n.classList.contains('card') && !n.classList.contains('drag-src')))
          .map(n => (n === s.ph ? s.id : n.dataset.id));
        result = [s.id, list.dataset.date || null, ids];
      }
    }
    cleanup();
    if (result) onDrop(...result);
    else window.dispatchEvent(new Event('dnd:cancel'));
  }

  function cleanup() {
    if (!st) return;
    clearTimeout(st.timer);
    clearInterval(st.loop);
    st.card.classList.remove('press', 'drag-src');
    st.ghost && st.ghost.remove();
    st.ph && st.ph.remove();
    document.querySelectorAll('.drop-hover').forEach(n => n.classList.remove('drop-hover'));
    document.body.classList.remove('is-dragging');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    st = null;
  }

  return { init, active: () => !!(st && st.started) };
})();
