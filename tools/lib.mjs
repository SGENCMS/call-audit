// Shared helpers for the call-audit tools. Nothing in this folder reaches outside the skill, so
// the whole folder can be copied to any machine that has Node and Chrome.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Chrome, not the browser playwright downloads: a Fathom recording needs the H.264 codecs that
// only a real Chrome build ships. Order: an explicit override, then the usual place on each OS.
// If none is found the caller is told exactly what to do rather than failing deep inside a launch.
const CHROME_CANDIDATES = [
  process.env.CALL_AUDIT_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
].filter(Boolean);

// A candidate counts only if it is the program itself. A folder, or a Mac .app bundle, passes an
// existence check and then fails deep inside a launch, so a bundle is turned into the program inside it.
const asProgram = (p) => (p.endsWith('.app') || p.endsWith('.app/') ? path.join(p, 'Contents/MacOS/Google Chrome') : p);
export function findChrome() {
  for (const c of CHROME_CANDIDATES) {
    if (!c) continue;
    const p = asProgram(c);
    try { if (fs.statSync(p).isFile()) return p; } catch { /* not there */ }
  }
  return null;
}

// A call can be named by its folder name ("acme"), by "calls/acme", or by a full path. Anything that
// is not an existing folder is looked for in calls/ beside this skill, so the tools work from
// whatever folder Claude Code happens to be in: it does not keep a cd from one command to the next.
export function callDir(arg) {
  if (fs.existsSync(arg) && fs.statSync(arg).isDirectory()) return path.resolve(arg);
  const parts = path.normalize(String(arg)).split(path.sep).filter(Boolean);
  if (parts[0] === 'calls') parts.shift();
  return path.join(SKILL, 'calls', ...parts);
}

// A file named relative to this skill's folder still works when the command runs from elsewhere.
export const skillPath = (p) => (fs.existsSync(p) ? p : path.join(SKILL, p));

export function needChrome() {
  const p = findChrome();
  if (p) return p;
  throw new Error(
    'Google Chrome was not found. A Fathom recording will not play without it.\n'
    + 'Install Chrome, or set CALL_AUDIT_CHROME to the full path of chrome.exe and run this again.',
  );
}

export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// A recording has two clocks, the transcript's and the video's. When a recording is cut after it was
// transcribed, Fathom drops the lines that were cut but keeps the original times on the rest, so the
// two clocks stop agreeing. gap is how far the transcript's last line runs past the end of the video.
//   agree       gap of 20s or less. The recording just ran on after the last word.
//   front_trim  the start was cut, the usual case (trimming the wait before a call). The video's 0:00
//               sits where the first surviving line starts, so a line's place in the video is its
//               transcript time minus that. Checked on a real trimmed call: a word at 25:49 on the
//               transcript plays at 15:39 in the video, and its first surviving line starts at 10:10.
//   edited      cut somewhere else. That cannot be undone from the transcript alone, so it is only
//               reported, never corrected by a guess.
//   unknown     the video length could not be read.
export function clockOf(first, last, videoLen) {
  if (!videoLen) return { clock: 'unknown', gap: null, offset: 0 };
  const gap = Number((last - videoLen).toFixed(1));
  if (gap <= 20) return { clock: 'agree', gap, offset: 0 };
  if (first >= gap - 5 && first <= gap + 60) return { clock: 'front_trim', gap, offset: Number(first.toFixed(1)) };
  return { clock: 'edited', gap, offset: 0 };
}

export const secsOf = (t) => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Every word of the transcript with the second it was said, built from the recording's own cue
// data. This is what lets a quote be checked word for word and timed without anybody typing a time.
export const normWords = (s) => String(s).toLowerCase()
  .replace(/[\u2018\u2019']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

export function wordIndex(cuesFile) {
  const W = [];
  const data = JSON.parse(fs.readFileSync(cuesFile, 'utf8'));
  for (const p of data.props.transcriptCues.flat()) {
    for (const c of (p.cues && p.cues.length ? p.cues : [p])) {
      const ws = normWords(c.text);
      const span = Math.max(0, (c.end_time ?? c.start_time) - c.start_time);
      ws.forEach((w, i) => W.push({ w, t: c.start_time + (ws.length ? (i / ws.length) * span : 0) }));
    }
  }
  return W;
}

// Finds a quote in the transcript word for word. Returns the second it starts, or null.
// Null is never papered over by a caller: a quote that cannot be found does not go on a page.
export function findQuote(W, quote) {
  const q = normWords(quote);
  if (!q.length) return null;
  for (let i = 0; i + q.length <= W.length; i++) {
    let ok = true;
    for (let j = 0; j < q.length; j++) if (W[i + j].w !== q[j]) { ok = false; break; }
    if (ok) return W[i].t;
  }
  return null;
}

export const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1));
