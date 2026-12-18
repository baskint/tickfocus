'use strict';

// The CSV session log (logs/sessions.csv): writing rows, reading them back,
// and upgrading files written before the name column existed.

const fs = require('fs');
const path = require('path');

const HEADER = 'start,end,phase,planned_min,actual_min,outcome,name';
const OLD_HEADER = 'start,end,phase,planned_min,actual_min,outcome'; // before session names

const MAX_NAME = 200;

/** Trim a session name to one line and a sane length; empty becomes null. */
function cleanName(name) {
  const s = String(name ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, MAX_NAME);
  return s || null;
}

function csvField(value) {
  const s = value == null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Split one CSV line into fields, honoring "quoted, fields" and "" escapes. */
function parseLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Create the file with a header, or add the name column to an old file's header. */
function ensureFile(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, HEADER + '\n');
    return;
  }
  const text = fs.readFileSync(file, 'utf8');
  const nl = text.indexOf('\n');
  const first = (nl < 0 ? text : text.slice(0, nl)).replace(/\r$/, '');
  if (first === OLD_HEADER) {
    // Old rows simply have no name; only the header needs the extra column.
    fs.writeFileSync(file, HEADER + (nl < 0 ? '\n' : text.slice(nl)));
  }
}

function append(file, s) {
  ensureFile(file);
  const row = [s.start, s.end, s.phase, s.plannedMin, s.actualMin, s.outcome, cleanName(s.name)];
  fs.appendFileSync(file, row.map(csvField).join(',') + '\n');
}

/** Read all sessions from the log. Returns [] if the file doesn't exist. */
function read(file) {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).slice(1); // skip header
  return lines.map((line) => {
    const [start, end, phase, plannedMin, actualMin, outcome, name] = parseLine(line);
    return { start, end, phase, plannedMin, actualMin, outcome, name: cleanName(name) };
  });
}

module.exports = { append, read, cleanName, ensureFile };
