'use strict';

const $ = (id) => document.getElementById(id);

// ---------- settings ----------
const DEFAULTS = { work: 25, brk: 5, tick: true, volume: 0.4, autoStart: true, notify: false, dbSync: false };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('pomodoro.settings') || '{}') };
const saveSettings = () => localStorage.setItem('pomodoro.settings', JSON.stringify(settings));

const phaseMs = (phase) => (phase === 'work' ? settings.work : settings.brk) * 60_000;

// ---------- timer state ----------
// The timer keeps an absolute end time instead of counting down,
// so it stays accurate even if the tab is throttled.
const state = {
  phase: 'work',
  running: false,
  endAt: 0,
  remaining: phaseMs('work'),
  total: phaseMs('work'),
  startedAt: null, // when this phase was first started (for the session log)
};

const desktop = window.pomodoro; // present when running in the Electron app

const remainingNow = () =>
  state.running ? Math.max(0, state.endAt - Date.now()) : state.remaining;

// ---------- audio ----------
let ctx = null;
let tickBus = null; // ticks go through this gain node; dropping it silences scheduled ticks
let nextTick = 0;
let tickCount = 0;

function ensureAudio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
}

function stopTicks() {
  if (tickBus) tickBus.disconnect();
  tickBus = null;
}

function startTicks() {
  stopTicks();
  tickBus = ctx.createGain();
  tickBus.gain.value = settings.volume;
  tickBus.connect(ctx.destination);
  nextTick = 0;
}

function blip(time, freq, dest, peak, dur, type = 'triangle') {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.exponentialRampToValueAtTime(peak, time + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(env).connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}

// Schedule ticks slightly ahead on the audio clock for steady timing.
function scheduleTicks() {
  if (!ctx || !tickBus || !state.running || state.phase !== 'work' || !settings.tick) return;
  if (nextTick < ctx.currentTime) nextTick = ctx.currentTime + 0.05; // first tick or after a stall
  while (nextTick < ctx.currentTime + 0.6) {
    blip(nextTick, tickCount++ % 2 ? 1500 : 2000, tickBus, 0.6, 0.035);
    nextTick += 1;
  }
}

function chime(nextPhase) {
  if (!ctx) return;
  // Falling tones = time for a break, rising tones = back to work.
  const notes = nextPhase === 'break' ? [880, 660, 523] : [523, 660, 880];
  const t0 = ctx.currentTime + 0.05;
  notes.forEach((f, i) => blip(t0 + i * 0.28, f, ctx.destination, 0.35, 1.2, 'sine'));
}

// ---------- notifications ----------
function notify(nextPhase) {
  if (!settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  const body = nextPhase === 'break'
    ? `Nice work! Take a ${settings.brk}-minute break.`
    : `Break's over. ${settings.work} minutes of focus.`;
  new Notification('TickFocus', { body, silent: true });
}

// ---------- daily counter ----------
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
function getCount() {
  const c = JSON.parse(localStorage.getItem('pomodoro.count') || '{}');
  return c.date === today() ? c.n : 0;
}
function incrementCount() {
  localStorage.setItem('pomodoro.count', JSON.stringify({ date: today(), n: getCount() + 1 }));
}

// ---------- session log ----------
// outcome: completed | skipped | reset | quit
function logSession(outcome) {
  if (!desktop || !state.startedAt) return;
  const elapsed = state.total - remainingNow();
  if (outcome !== 'completed' && elapsed < 1000) return; // nothing worth logging
  desktop.logSession({
    start: new Date(state.startedAt).toISOString(),
    end: new Date().toISOString(),
    phase: state.phase,
    plannedMin: state.total / 60_000,
    actualMin: +(elapsed / 60_000).toFixed(2),
    outcome,
    name: state.phase === 'work' ? sessionName() : null, // breaks aren't named
    toDb: settings.dbSync,
  });
}

// ---------- session name ----------
const nameInput = $('sessionName');
nameInput.value = localStorage.getItem('tickfocus.sessionName') || '';
nameInput.addEventListener('input', () => {
  localStorage.setItem('tickfocus.sessionName', nameInput.value);
  render();
});
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === 'Escape') nameInput.blur();
});
const sessionName = () => nameInput.value.trim();

// ---------- controls ----------
function setPhase(phase) {
  state.phase = phase;
  state.total = state.remaining = phaseMs(phase);
  state.startedAt = null;
}

function start() {
  ensureAudio();
  startTicks();
  if (!state.startedAt) state.startedAt = Date.now();
  state.endAt = Date.now() + state.remaining;
  state.running = true;
  render();
}

function pause() {
  state.remaining = remainingNow();
  state.running = false;
  stopTicks();
  render();
}

function toggle() {
  state.running ? pause() : start();
}

function reset() {
  logSession('reset');
  state.running = false;
  stopTicks();
  setPhase(state.phase);
  render();
}

function completePhase(skipped) {
  const wasRunning = state.running;
  const next = state.phase === 'work' ? 'break' : 'work';
  logSession(skipped ? 'skipped' : 'completed');
  if (!skipped) {
    if (state.phase === 'work') incrementCount();
    chime(next);
    notify(next);
  }
  state.running = false;
  stopTicks();
  setPhase(next);
  if (wasRunning && settings.autoStart) start();
  else render();
}

// ---------- rendering ----------
const progress = $('progress');
const CIRC = 2 * Math.PI * 90;
progress.style.strokeDasharray = CIRC;

function fmt(ms) {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function render() {
  const rem = remainingNow();
  const label = state.phase === 'work' ? 'Focus' : 'Break';
  const started = state.running || rem < state.total;

  document.body.dataset.phase = state.phase;
  $('phaseLabel').textContent = label;
  $('time').textContent = fmt(rem);
  progress.style.strokeDashoffset = CIRC * (1 - rem / state.total);
  $('startBtn').textContent = state.running ? 'Pause' : started ? 'Resume' : 'Start';
  $('count').textContent = getCount();
  document.title = started ? `${fmt(rem)} · ${label}` : 'TickFocus';
  const name = state.phase === 'work' ? sessionName() : '';
  sendStatus({ phase: state.phase, running: state.running, started, time: fmt(rem), fraction: rem / state.total, name });
}

let lastStatus = '';
function sendStatus(status) {
  if (!desktop) return;
  const key = JSON.stringify({ ...status, fraction: undefined });
  if (key === lastStatus) return; // only tell the tray when the display actually changes
  lastStatus = key;
  desktop.sendStatus(status);
}

// ---------- heartbeat ----------
// A Web Worker timer is not heavily throttled when the tab is in the background.
function startHeartbeat(fn) {
  try {
    const src = 'setInterval(() => postMessage(0), 200);';
    const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = fn;
  } catch {
    setInterval(fn, 200);
  }
}

startHeartbeat(() => {
  if (state.running && Date.now() >= state.endAt) completePhase(false);
  scheduleTicks();
  render();
});

// ---------- settings UI ----------
function bindRange(id, key, outId) {
  const el = $(id);
  el.value = settings[key];
  if (outId) $(outId).textContent = settings[key];
  el.addEventListener('input', () => {
    settings[key] = Number(el.value);
    if (outId) $(outId).textContent = el.value;
    saveSettings();
    // Apply a new duration right away if this phase hasn't started yet.
    const phase = key === 'work' ? 'work' : key === 'brk' ? 'break' : null;
    if (phase && state.phase === phase && !state.running && state.remaining === state.total) {
      setPhase(phase);
    }
    if (key === 'volume' && tickBus) tickBus.gain.value = settings.volume;
    render();
  });
}

function bindCheck(id, key, onEnable) {
  const el = $(id);
  el.checked = settings[key];
  el.addEventListener('change', async () => {
    settings[key] = el.checked;
    if (el.checked && onEnable && !(await onEnable())) el.checked = settings[key] = false;
    saveSettings();
  });
}

bindRange('work', 'work', 'workOut');
bindRange('break', 'brk', 'breakOut');
bindRange('volume', 'volume');
bindCheck('tick', 'tick');
bindCheck('autoStart', 'autoStart');
bindCheck('notify', 'notify', async () =>
  'Notification' in window && (await Notification.requestPermission()) === 'granted');

// ---------- database (desktop app only, under Settings > Advanced) ----------
function showDbStatus(text, kind = '') {
  const el = $('dbStatus');
  el.textContent = text;
  el.className = `db-status ${kind}`;
}

async function checkDb() {
  showDbStatus('Checking…');
  const r = await desktop.dbCheck();
  showDbStatus(r.message, r.ok ? 'ok' : 'err');
  return r.ok;
}

if (desktop) {
  $('advanced').hidden = false;
  bindCheck('dbSync', 'dbSync', checkDb); // turning it on is refused if the database isn't reachable
  if (settings.dbSync) checkDb();
  $('dbSync').addEventListener('change', () => { if (!$('dbSync').checked) showDbStatus(''); });
  $('dbImportBtn').addEventListener('click', async () => {
    if (!(await checkDb())) return;
    const r = await desktop.dbImport();
    showDbStatus(r.ok ? `Imported ${r.added} new of ${r.total} logged session(s)` : `Import failed: ${r.message}`, r.ok ? 'ok' : 'err');
  });
}

$('startBtn').addEventListener('click', toggle);
$('resetBtn').addEventListener('click', reset);
$('skipBtn').addEventListener('click', () => completePhase(true));

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target === nameInput) return; // typing a name must not trigger shortcuts
  if (e.code === 'Space') {
    if (e.target.matches('button, input')) return; // let focused controls handle Space
    e.preventDefault();
    toggle();
  } else if (e.key === 'r' || e.key === 'R') reset();
  else if (e.key === 's' || e.key === 'S') completePhase(true);
});

if (desktop) {
  desktop.onCommand((cmd) => {
    if (cmd === 'toggle') toggle();
    else if (cmd === 'skip') completePhase(true);
    else if (cmd === 'reset') reset();
    else if (cmd === 'flush') {
      // The app is quitting: log the session in progress, then tell main it may exit.
      logSession('quit');
      state.startedAt = null; // don't log it twice
      desktop.flushed();
    }
  });
}

setPhase('work');
render();
