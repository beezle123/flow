# Flow

A friendly, motivating todo planner. Plain HTML/CSS/JS — no build step, no server, no account.
Open `index.html` in a browser (or serve the folder with any static server / GitHub Pages).

## Features

- **Drag & drop cards** to sort tasks and spread them across weekdays. Works with mouse and touch
  (long-press a card on phones). Drop on a list to place it exactly, or on a day chip to append.
- **Day view** – goal ring, planned time vs. your available hours, overdue tasks, inbox and week strip on the side.
- **Week view** – Inbox + Monday–Sunday columns with a load bar per day and inline "+ Add" per column.
- **All view** – everything grouped (overdue, inbox, by date), with search, tag filter and done toggle.
- **Morning plan** – sort leftovers, pull tasks from the inbox, check capacity, set your one big thing.
- **Evening recap** – today's wins, move unfinished tasks, log your mood, note what went well, seed tomorrow.
- **Easy entry** – one input understands `45m`, `1h30m`, `#tag`, `today`, `tomorrow`, `fri`, `24.12.`,
  `in 3 days`, `next week`, `@inbox`, `!` (star). Paste a multi-line list to add many tasks at once.
- **Time estimates & tracking** – play/pause per task, progress bar against the estimate, editable later.
- **Focus timer** – Pomodoro-style full-screen timer linked to a task, breaks, +5 min, time credited to the task.
- **Statistics** – done per day, focus minutes, time by tag, strongest weekday, estimate accuracy, mood.
- **Done list** – a celebratory log of everything you finished, grouped by day with XP earned.
- **Gamification** – XP, levels, daily goal bonus, streaks, 16 badges, confetti and gentle sounds.
- Light & dark theme, keyboard shortcuts, JSON export/import.

## Keyboard

| Key | Action |
| --- | --- |
| `N` or `/` | Jump to the quick-add input |
| `1`–`5` | Day / Week / All / Done / Stats |
| `Enter` on a card | Edit |
| `X` or `Space` on a card | Toggle done |
| `F` on a card | Start focus timer |
| `Alt` + `↑`/`↓` | Reorder within the day |
| `Alt` + `←`/`→` | Move to previous / next day |
| `Delete` | Delete (with undo) |

## Data

Everything lives in your browser's `localStorage` (key `flow.planner.v1`). The first launch shows example
tasks; clear them with one click. Use **Settings → Export backup** to save a JSON copy.

## Files

- `index.html` – shell
- `styles.css` – design tokens (light/dark) and components
- `js/util.js` – dates, formatting, quick-add parser, icons
- `js/store.js` – state, persistence, sample data, XP/levels/streaks/badges
- `js/dnd.js` – pointer-based drag & drop (mouse + touch)
- `js/app.js` – views, rituals, focus timer, celebrations
