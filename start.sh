#!/usr/bin/env sh
# Launch TickFocus on macOS or Linux. Installs dependencies on first run.
set -e
cd "$(dirname "$0")"
[ -d node_modules/electron ] || npm install
# Download the Electron binary if needed (newer npm versions may skip install scripts).
node node_modules/electron/install.js
# Run detached so the terminal can be closed; the app lives in the tray / menu bar.
nohup ./node_modules/.bin/electron . >/dev/null 2>&1 &
