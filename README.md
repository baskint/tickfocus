# 🍅 TickFocus

A small cross-platform Pomodoro timer for **Windows, macOS and Linux**. It ticks while you work and lives in the system tray.

- Work sessions of **25–30 minutes** (adjustable)
- Breaks of **5–15 minutes** (adjustable)
- A soft clock tick during work sessions, which you can turn off or make quieter
- A chime when a phase ends, plus optional desktop notifications
- A tray icon that shows a pie of the time left. Its menu has Start/Pause, Skip, Reset, Open log and Quit. On macOS the time also appears in the menu bar.
- Closing the window hides it to the tray. Quit from the tray menu.
- Name each session in "What are you working on?" (optional)
- Every session is logged to `logs/sessions.csv`

## Requirements

[Node.js](https://nodejs.org/) 20.12 or later and [Yarn 4](https://yarnpkg.com/getting-started/install).

## Run it

| OS            | How to launch                                         |
|---------------|-------------------------------------------------------|
| Windows       | Double-click `start.cmd`                              |
| macOS / Linux | `./start.sh` (run `chmod +x start.sh` once beforehand) |
| Any           | `yarn install` then `yarn start`                      |

The first launch installs dependencies. Launching again while the app is running brings up its window.

## Session log

Each session is appended to `logs/sessions.csv`:

```csv
start,end,phase,planned_min,actual_min,outcome,name
2026-12-13T09:00:00.000Z,2026-12-13T09:25:00.104Z,work,25,25,completed,Write report
2026-12-13T09:25:00.120Z,2026-12-13T09:27:12.500Z,break,5,2.21,skipped,
```

Work sessions and breaks are both logged, and `phase` tells them apart. `outcome` is one of `completed`, `skipped`, `reset` or `quit`. `name` is whatever you typed in "What are you working on?" and is empty for breaks. Times are in UTC.
Log files from before the `name` column existed are upgraded automatically.
Set the `POMODORO_LOG_DIR` environment variable to write the log somewhere else.
`logs/` is in `.gitignore` by default. Remove that line if you want to commit your log.

## Saving sessions to PostgreSQL (optional)

Sessions can also be saved to a Postgres database. The CSV is always written as well, so nothing is lost if the database can't be reached.

1. Copy `.env.example` to `.env` and set `DATABASE_URL`. `.env` is gitignored, so your credentials stay on your machine.
   ```
   DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME
   ```
2. Create the schema with `yarn db:migrate`. This adds a `tickfocus_sessions` table in the `public` schema. All TickFocus tables start with `tickfocus_`, so they can share a database with other apps. It's safe to run again, because migrations that have already run are skipped.
3. In the app, open **Settings → Advanced** and turn on **Save sessions to database**. The status line shows whether it's connected.

**Import CSV log** (or `yarn db:import`) copies rows from `logs/sessions.csv` into the database and skips rows that are already there. Use it to bring in older sessions, or ones logged while you were offline.

Migrations are plain SQL files in `migrations/`, applied in name order. To change the schema, add a new file such as `002_something.sql`.

## Keyboard shortcuts (in the window)

| Key   | Action        |
|-------|---------------|
| Space | Start / pause |
| R     | Reset phase   |
| S     | Skip phase    |

## Project layout

| File                              | Purpose                                                      |
|-----------------------------------|--------------------------------------------------------------|
| `main.js`                         | Electron main process: window, tray icon and menu, CSV logging |
| `preload.js`                      | Safe bridge between the UI and the main process              |
| `index.html`, `style.css`, `app.js` | The timer UI (also runs in a plain browser, without tray or log) |
| `start.cmd`, `start.sh`           | One-click launchers                                          |

All sounds are generated with the Web Audio API, and the tray icon is drawn in code, so the project has no binary assets.

## Notes

- **Linux:** the tray needs a desktop with AppIndicator/StatusNotifier support. GNOME needs the *AppIndicator* extension. On some desktops, clicking the icon opens the menu instead of the window. Use **Show window** in the menu.

## License

[MIT](LICENSE)
