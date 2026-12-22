# Flow

A friendly, motivating todo planner. Plain HTML/CSS/JS — no build step, no account.
Open `index.html` in a browser for a single-device setup, or run it in Docker on your NAS so every
device shares one task list.

## Run it on your NAS (Docker)

The container serves the app and saves your tasks to a file on the NAS, so your phone, laptop and
desktop all see the same list. Each browser keeps an offline copy and syncs when it can reach the NAS;
edits made on two devices at the same time are merged task by task.

**Install:** download [`docker-compose.yml`](docker-compose.yml) to your NAS and start it. That's all;
there's nothing to clone or build. With SSH:

```bash
mkdir flow && cd flow
curl -fsSLO https://raw.githubusercontent.com/beezle123/flow/main/docker-compose.yml
docker compose up -d
```

With a GUI (Synology Container Manager, QNAP Container Station, Portainer, Unraid…): create a new
*project / stack* and paste the contents of `docker-compose.yml`.

Then open `http://<your-nas-ip>:8080` on any device in your network.

**Updates are automatic.** Every change to `main` publishes a new image (`ghcr.io/beezle123/flow`, for
both Intel/AMD and ARM NAS models). The bundled Watchtower container checks hourly and restarts Flow
on the new version; your data is kept. To update right away instead:
`docker compose pull && docker compose up -d`.

| Setting (in `docker-compose.yml`) | What it does |
| --- | --- |
| `ports: "8080:8080"` | Change the first number if port 8080 is already used on the NAS. |
| `FLOW_PASSWORD` | Turn on a login (user name `flow`). Recommended if others use your network. |
| `volumes:` | Data lives in the Docker volume `flow-data`. To keep it in a normal NAS share, use a folder path such as `/volume1/docker/flow:/data` (it must be writable for user ID 1000). |
| `TZ` | Your time zone, used for backup file names. |
| `watchtower` service | Automatic updates. Delete it to update only by hand. |

**Your data on the NAS:** `/data/flow.json`, plus one backup per day in `/data/backups/`
(the last 14 are kept). To restore, stop the container, copy a backup over `flow.json`, start it again.

**Phone home screen:**
- *iPhone / iPad:* open `http://<your-nas-ip>:8080` in **Safari**, tap the Share button, then
  *Add to Home Screen* → *Add*. Flow opens full screen with its own icon, like an app.
- *Android:* open it in Chrome, tap ⋮ → *Add to Home screen*.

Give your NAS a fixed IP address (or use its host name) so the home-screen icon keeps working.

The sync chip next to the streak in the header shows the status: *Synced*, *Syncing…*, *Offline*
(changes stay in the browser and sync later) or *Sync problem* (hover it for the reason).

Keep it on your home network. If you want access from outside, put it behind your NAS's reverse proxy
with HTTPS and set `FLOW_PASSWORD`; don't forward the port directly to the internet.

Without Docker, any machine with Node 18+ works: `node server.js` (data goes to `./data`).
To build the image yourself from a clone: `docker compose -f docker-compose.dev.yml up -d --build`.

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

Opened as a file, everything lives in your browser's `localStorage` (key `flow.planner.v1`). Served by
`server.js` (Docker), the NAS holds the shared copy and each browser keeps a local copy for offline use.
The first launch shows example tasks; clear them with one click. **Settings → Export backup** saves a JSON copy.

## Files

- `index.html` – shell
- `styles.css` – design tokens (light/dark) and components
- `js/util.js` – dates, formatting, quick-add parser, icons
- `js/store.js` – state, persistence, sample data, XP/levels/streaks/badges
- `js/sync.js` – optional sync with the NAS server (three-way merge)
- `js/dnd.js` – pointer-based drag & drop (mouse + touch)
- `server.js` – dependency-free Node server: serves the app, stores state, daily backups, optional login
- `Dockerfile`, `docker-compose.yml` – container setup (`docker-compose.dev.yml` builds locally)
- `.github/workflows/docker.yml` – publishes the image to GitHub's container registry on every push to `main`
- `js/app.js` – views, rituals, focus timer, celebrations
