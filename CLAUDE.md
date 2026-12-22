# CLAUDE.md

Guidance for Claude (and humans) working on **Flow**, a friendly, motivating todo planner.

## What this is

A single-page web app in plain HTML/CSS/JavaScript. **No build step, no framework, no npm dependencies.**
Two ways to run it, and both must keep working:

1. **Standalone:** open `index.html` directly (`file://`). Data lives in `localStorage` only.
2. **NAS / Docker:** `server.js` (Node built-ins only) serves the app and stores one shared state file;
   `js/sync.js` syncs browsers with it. The user asked for this so all their devices share one list.

Don't introduce bundlers, npm packages, ES modules (they break `file://`), a database or extra services
unless the user explicitly asks. The server stays a single dependency-free file.

## Layout

| File | Responsibility |
| --- | --- |
| `index.html` | Static shell: header, quick-add bar, `#view`, bottom nav, modal/focus/toast/confetti roots. Loads scripts in order. |
| `styles.css` | Design tokens on `:root` (light) + dark overrides, then all component styles. |
| `js/util.js` | Date keys, formatting, `parseQuick()` quick-add parser, `ICONS` / `icon()`, `esc()`. |
| `js/store.js` | State shape, `loadState`/`saveState`, sample seed data, XP / levels / streaks / `ACHIEVEMENTS`. |
| `js/sync.js` | `Sync` — optional server sync and the pure `mergeState(base, local, remote)` three-way merge. |
| `js/dnd.js` | `DnD` — pointer-based drag & drop (mouse + touch long-press). |
| `server.js` | Node HTTP server: whitelisted static files, `GET/PUT /api/state`, `/healthz`, atomic writes to `$DATA_DIR/flow.json`, daily backups, optional Basic auth (`FLOW_PASSWORD`). |
| `Dockerfile`, `docker-compose.yml` | `node:22-alpine`, runs as `node`, data in volume `/data`, port 8080. |
| `.github/workflows/docker.yml` | On push to `main`: builds `linux/amd64` + `linux/arm64` and pushes `ghcr.io/beezle123/flow:latest` (+ short-SHA tag). |
| `docker-compose.yml` / `docker-compose.dev.yml` | User install (pulls the published image, Watchtower auto-updates hourly) / local build from source. |
| `js/app.js` | Everything UI: queries, card rendering, the five views, modals (editor, morning, evening, settings, level), focus timer, tick loop, toasts, sound, confetti, event delegation, routing, init. |

Scripts share globals and **load order matters**: `util.js` → `store.js` → `sync.js` → `dnd.js` → `app.js`.
`util.js`, `store.js` and `sync.js` end with a `module.exports` guard so pure functions can be tested in Node.

## Core concepts

- **Dates** are local `"YYYY-MM-DD"` strings (`toKey`, `fromKey`, `todayKey`, `addDays`, `weekStartKey`).
  Never store `Date` objects or UTC ISO dates for days. `fromKey` returns noon to dodge DST edges.
- **Task**: `{ id, title, notes, date|null, order, estimate (min)|null, tracked (sec), tag|null, star, done, doneAt (ms)|null, createdAt, sample }`.
  `date === null` means **Inbox**. Ordering within a day is by `order`, then `createdAt`.
- **State `S`** (single global object, persisted whole): `tasks`, `journal` (per-day `{planned, intention, recapped, mood, note}`),
  `sessions` (focus sessions), `seenAchievements`, `lastLevel`, `tracking`, `focus`, `settings`, `sample`.
- **UI state `UI`** is ephemeral (current view, viewed day/week, filters) and not persisted.
- **XP, levels, streaks and badges are derived** from data (`computeXP`, `levelInfo`, `streaks`, `statsContext`),
  never stored as counters — so undo stays consistent. Only "already celebrated" markers are stored.

## Sync

- `saveState()` calls `Sync.changed()`, which debounces a `PUT /api/state` with `{ baseRev, state }`.
  The server answers `409` with its current document when `baseRev` is stale; the client then merges.
- Each browser stores the last agreed state and revision (`localStorage` key `flow.sync.v1`). "Dirty" is
  computed by comparing current `S` with that base, so offline edits are pushed whenever the server is back.
- `mergeState` merges tasks by `id`, journal entries by day, sessions by `at|date|minutes|taskId`;
  scalars (`settings`, `tracking`, `focus`…) take the side that changed. If both changed, this device wins.
- Remote state is applied only when no modal or drag is open (`canApply`), and achievements/levels
  reached elsewhere are marked seen so they don't celebrate twice.
- Sync only starts when served over http(s) **and** `/api/state` answers `{ flow: 1 }`; otherwise the app
  behaves exactly as standalone. Any new file the page loads must be added to `STATIC` in `server.js`
  and copied in the `Dockerfile`.
- **Merging to `main` ships to the user's NAS within about an hour** (CI image + Watchtower). Keep `main`
  releasable, and keep stored data backward compatible: an old browser cache may sync against a new server.

## Patterns to follow

- **Mutate `S`, then call `commit()`.** It saves, fires badge/level-up celebrations, and re-renders.
  Use `saveState(S)` only for in-modal changes where a full re-render would destroy the modal.
- **Rendering is string templates → `innerHTML`.** `render()` rebuilds the header and current view.
  Always escape user text with `esc()`. `render()` is a no-op while a drag is active.
- **Events use delegation**: buttons carry `data-act="name"` (+ `data-id` etc.) and dispatch through the
  `ACTIONS` map in `app.js`. Add new actions there instead of attaching per-element listeners.
- **Drag & drop**: a sortable list is `.droplist[data-date]` (`""` = inbox) containing only `.card` children
  (plus an optional `.empty-hint`); a single drop target is `.droptarget[data-date]`. `DnD.init` callback
  receives `(taskId, date, orderedIds|null)`. Buttons/inputs inside cards never start a drag.
- **Live clocks** (tracking, focus) update in `tick()` via `data-live`, `data-prog`, `data-tb-*` hooks rather than re-rendering.
- **Quick-add syntax** lives only in `parseQuick()`. `date: undefined` = not specified (caller picks default), `null` = inbox.
  Update the hint text in `updateQuickPreview()` and the README if you add syntax.

## Design system

- Tokens on `:root`: `--bg --surface --surface-2 --line --ink --ink-2 --ink-3 --accent* --sun* --sky* --night* --rose*`,
  tag hues `--t0`…`--t7`. Green = progress, sun yellow = rewards/XP, sky blue = focus, night = evening, rose = overdue/over-capacity.
- Every color comes from a token. Dark values are defined **twice**: in `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])`
  and in `:root[data-theme="dark"]` — keep both blocks in sync. (The focus overlay is intentionally fixed-color.)
- Fonts: Fredoka (display/headings/numbers), Nunito Sans (body). Use `font-variant-numeric: tabular-nums` for digits.
- Tone of copy: warm, short, encouraging, never guilt-tripping ("Fresh chance, no guilt."). Active voice.
- Must work at 390px width with no horizontal page scroll; bottom nav replaces tabs under 760px.
- Respect `prefers-reduced-motion` (confetti and animations are skipped).

## Testing

There is no test suite. Before committing UI changes:

1. Quick parser sanity check:
   ```bash
   node -e "const u=require('./js/util.js'); console.log(u.parseQuick('Write report 1h30m #work tomorrow !','2026-11-24'))"
   ```
2. Load the app in headless Chromium (Playwright is preinstalled in the cloud environment: `require('playwright')`),
   visit `#today #week #all #done #stats` at desktop (1360px) and phone (390px, dark) sizes, and assert no
   `pageerror`/console errors and `document.documentElement.scrollWidth <= innerWidth`.
3. For drag & drop changes, exercise a mouse drag and a touch long-press drag (CDP `Input.dispatchTouchEvent`).
4. For sync/server changes: `node server.js` (or `docker build` + `docker run -p 8099:8080`), open two separate
   browser contexts, make conflicting edits in both, and check both converge and `#syncChip` reads *Synced*.
   The merge alone can be checked in Node: `require('./js/sync.js').mergeState(base, local, remote)`.

To start clean in a browser: `localStorage.removeItem('flow.planner.v1')` (the app then re-seeds example tasks).

## Gotchas

- Changing the state shape: add defaults in `freshState()`, and teach `mergeState` how to merge any new top-level key; `loadState()` merges stored data over it. Bump
  `STORE_KEY` only for breaking changes (and migrate rather than discard user data).
- New badges go in `ACHIEVEMENTS` with a pure `test(ctx)`; add any new inputs to `statsContext()`.
- The daily-goal bonus and XP rules are mirrored in the Level modal text (`openLevel`) — update both.
- `"sun"` and `"sat"` only parse as weekdays with an `@` prefix (they're ordinary words).
