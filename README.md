# 🍅 TickFocus

A small cross-platform Pomodoro timer for **Windows, macOS and Linux**. It ticks while you work and lives in the system tray.

- Work sessions of **25–30 minutes** (adjustable)
- Breaks of **5–15 minutes** (adjustable)
- A soft clock tick during work sessions, which you can turn off or make quieter
- A chime when a phase ends, plus optional desktop notifications
- A tray icon that shows a pie of the time left. Its menu has Start/Pause, Skip, Reset, Open log and Quit. On macOS the time also appears in the menu bar.
- Closing the window hides it to the tray. Quit from the tray menu.
- Every session is logged to `logs/sessions.csv`

## Requirements

[Node.js](https://nodejs.org/) 18 or later.

## Run it

| OS            | How to launch                                         |
|---------------|-------------------------------------------------------|
| Windows       | Double-click `start.cmd`                              |
| macOS / Linux | `./start.sh` (run `chmod +x start.sh` once beforehand) |
| Any           | `npm install` then `npm start`                        |

The first launch installs dependencies. Launching again while the app is running brings up its window.

## Session log

Each session is appended to `logs/sessions.csv`:

```csv
start,end,phase,planned_min,actual_min,outcome
2026-12-13T09:00:00.000Z,2026-12-13T09:25:00.104Z,work,25,25,completed
2026-12-13T09:25:00.120Z,2026-12-13T09:27:12.500Z,break,5,2.21,skipped
```

`outcome` is one of `completed`, `skipped`, `reset` or `quit`. Times are in UTC.
Set the `POMODORO_LOG_DIR` environment variable to write the log somewhere else.
`logs/` is in `.gitignore` by default. Remove that line if you want to commit your log.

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
