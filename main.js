'use strict';

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

// ---------- session log ----------
// For now sessions are logged inside the repo (logs/sessions.csv).
// Set POMODORO_LOG_DIR to log somewhere else.
const LOG_DIR = process.env.POMODORO_LOG_DIR || path.join(__dirname, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'sessions.csv');
const LOG_HEADER = 'start,end,phase,planned_min,actual_min,outcome\n';

function appendSession(s) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  if (!fs.existsSync(LOG_FILE)) fs.writeFileSync(LOG_FILE, LOG_HEADER);
  const row = [s.start, s.end, s.phase, s.plannedMin, s.actualMin, s.outcome].join(',');
  fs.appendFileSync(LOG_FILE, row + '\n');
}

// ---------- tray icon ----------
// Drawn in code (32x32 at 2x scale) so we need no image files on any OS:
// a dim disc with a bright pie slice showing the time remaining.
const COLORS = { work: [229, 83, 61], break: [63, 169, 107], idle: [150, 156, 166] };
const iconCache = new Map();

function makeIcon(colorKey, fraction) {
  const steps = Math.round(fraction * 48);
  const key = `${colorKey}:${steps}`;
  if (iconCache.has(key)) return iconCache.get(key);

  const size = 32, c = size / 2, r = size / 2 - 1;
  const [R, G, B] = COLORS[colorKey];
  const buf = Buffer.alloc(size * size * 4);
  const limit = (steps / 48) * Math.PI * 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c;
      const coverage = Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5)); // antialiased edge
      if (!coverage) continue;
      let angle = Math.atan2(dx, -dy); // 0 at 12 o'clock, clockwise
      if (angle < 0) angle += Math.PI * 2;
      const alpha = (angle <= limit ? 1 : 0.35) * coverage;
      const i = (y * size + x) * 4; // BGRA, premultiplied
      buf[i] = B * alpha; buf[i + 1] = G * alpha; buf[i + 2] = R * alpha; buf[i + 3] = 255 * alpha;
    }
  }
  const img = nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 });
  iconCache.set(key, img);
  return img;
}

// ---------- window + tray ----------
let win = null;
let tray = null;
let quitting = false;
let status = { phase: 'work', running: false, started: false, time: '25:00', fraction: 1 };

function createWindow() {
  win = new BrowserWindow({
    width: 420,
    height: 640,
    resizable: false,
    title: 'TickFocus',
    backgroundColor: '#1b1d22',
    autoHideMenuBar: true,
    icon: makeIcon('work', 1),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false, // keep the timer and ticks steady while hidden
      autoplayPolicy: 'no-user-gesture-required', // so Start from the tray can play sound
    },
  });
  win.loadFile(path.join(__dirname, 'index.html'));

  // Closing the window hides it to the tray; use "Quit" in the tray menu to exit.
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function showWindow() {
  win.show();
  win.focus();
}

const send = (cmd) => win.webContents.send('command', cmd);

function updateTray() {
  const label = status.phase === 'work' ? 'Focus' : 'Break';
  const colorKey = status.started ? status.phase : 'idle';
  tray.setImage(makeIcon(colorKey, status.fraction));
  tray.setToolTip(status.started ? `TickFocus: ${label} ${status.time}` : 'TickFocus');
  if (process.platform === 'darwin') tray.setTitle(status.started ? ` ${status.time}` : '');

  tray.setContextMenu(Menu.buildFromTemplate([
    { label: status.started ? `${label} · ${status.time}` : 'TickFocus', enabled: false },
    { type: 'separator' },
    { label: status.running ? 'Pause' : status.started ? 'Resume' : 'Start', click: () => send('toggle') },
    { label: 'Skip phase', click: () => send('skip') },
    { label: 'Reset phase', click: () => send('reset') },
    { type: 'separator' },
    { label: 'Show window', click: showWindow },
    { label: 'Open session log', click: () => fs.existsSync(LOG_FILE) ? shell.openPath(LOG_FILE) : shell.openPath(LOG_DIR) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTray() {
  tray = new Tray(makeIcon('idle', 1));
  // Clicking the icon toggles the window (Windows and most Linux desktops).
  tray.on('click', () => (win.isVisible() && win.isFocused() ? win.hide() : showWindow()));
  updateTray();
}

// ---------- IPC ----------
ipcMain.on('log-session', (event, session) => {
  try {
    appendSession(session);
    event.returnValue = true;
  } catch (err) {
    console.error('Failed to log session:', err);
    event.returnValue = false;
  }
});

let lastMenuKey = '';
ipcMain.on('status', (_e, s) => {
  status = s;
  // Rebuilding the menu every second is cheap, but skip it when nothing visible changed.
  const key = JSON.stringify(s);
  if (key !== lastMenuKey) {
    lastMenuKey = key;
    updateTray();
  }
});

// ---------- app lifecycle ----------
app.setName('TickFocus');
if (process.platform === 'win32') app.setAppUserModelId('TickFocus'); // name shown on Windows notifications
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow); // launching again just shows the running app

  app.whenReady().then(() => {
    createWindow();
    createTray();
    app.on('activate', showWindow); // macOS: clicking the dock icon
  });

  // Before exiting, let the window log any session in progress, then quit for real.
  let flushed = false;
  app.on('before-quit', (e) => {
    quitting = true;
    if (flushed || !win || win.isDestroyed()) return;
    e.preventDefault();
    flushed = true;
    const done = () => app.quit();
    ipcMain.once('flushed', done);
    setTimeout(done, 1000); // don't hang if the window doesn't answer
    send('flush');
  });
  app.on('window-all-closed', () => { /* stay alive in the tray */ });
}
