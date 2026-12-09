// Shared helpers for the call-audit tools. Nothing in this folder reaches outside the skill, so
// the whole folder can be copied to any machine that has Node and Chrome.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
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

// How much of a recording's start was trimmed, in words a rep can count back with: "7 minutes and 43
// seconds", never rounded to whole minutes, which can leave a rep most of a minute off. A trim under a
// minute and a half is said in seconds. No colon, so it reads as words and not as a typed clock time.
export const trimSpan = (off) => {
  const r = Math.round(Number(off) || 0);
  if (r < 90) return r + ' seconds';
  const m = Math.floor(r / 60); const s = r % 60;
  return m + ' minute' + (m === 1 ? '' : 's') + (s ? ' and ' + s + ' second' + (s === 1 ? '' : 's') : '');
};

// The last whole second a still can be taken at. tools/grab-frames.mjs skips any second within one
// second of the end, where a seek draws nothing, so the last one or two seconds of a recording cannot be
// taken: 38 on a 40 second recording, 1499 on one of 1500.4 seconds.
export const lastStill = (len) => (len ? Math.ceil(len - 1) - 1 : Infinity);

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
// Money and percent signs count as words, so a quote cannot add a $ or a % that was never said: in an
// audit that checks spoken figures against slides, "$59" for a spoken 59 is a wrong quote.
export const normWords = (s) => String(s).toLowerCase()
  .replace(/[\u2018\u2019']/g, '')
  .replace(/\$/g, ' usd ').replace(/£/g, ' gbp ').replace(/€/g, ' eur ').replace(/%/g, ' pct ')
  .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

export function wordIndex(cuesFile) {
  const W = [];
  const data = readJsonOrStop(cuesFile, 'cues.json in ' + path.dirname(cuesFile) + ' (prepare the call again with tools/prep.mjs)');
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
  const all = findQuotes(W, quote, 1);
  return all.length ? all[0] : null;
}

// Every place the same words were said, as the second each one starts, in call order. Words said more
// than once need the page to say which time it means (its "near"), or a link could open the wrong one.
export function findQuotes(W, quote, most = Infinity) {
  const q = normWords(quote);
  const out = [];
  if (!q.length) return out;
  for (let i = 0; i + q.length <= W.length && out.length < most; i++) {
    let ok = true;
    for (let j = 0; j < q.length; j++) if (W[i + j].w !== q[j]) { ok = false; break; }
    if (ok) out.push(W[i].t);
  }
  return out;
}

export const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1));

// A JSON file that may hold the recording link (cues.json does, and a page.json might), read so that a
// damaged one is reported without a word of what it holds. Left to itself, Node prints the stretch of
// text a bad JSON file stopped on, and that can be the link. Only where it stopped is said.
export function readJsonOrStop(f, what) {
  try {
    return readJson(f);
  } catch (e) {
    const where = String((e && e.message) || '').match(/line \d+ column \d+|position \d+/);
    const missing = e && e.code === 'ENOENT';
    console.error(what + (missing ? ' is missing' : ' is damaged' + (where ? ' (at ' + where[0] + ')' : '')) + ' and cannot be read.');
    process.exit(1);
  }
}

// A call's call.json, or {} when there is none. It holds the recording link, so a damaged one is reported
// without a word of what it holds: left to itself, Node prints the line a bad JSON file stopped on, and in
// call.json that can be the link. Only where it stopped is said.
export function readCall(dir) {
  const f = path.join(dir, 'call.json');
  if (!fs.existsSync(f)) return {};
  try {
    return readJson(f);
  } catch (e) {
    const where = String((e && e.message) || '').match(/line \d+ column \d+|position \d+/);
    console.error('call.json in ' + dir + ' is damaged' + (where ? ' (at ' + where[0] + ')' : '')
      + ' and cannot be read. Prepare the call again with tools/prep.mjs.');
    process.exit(1);
  }
}

// The gate's receipt. When the gate passes a page it records a fingerprint of the exact text it wrote,
// and the builder refuses a page.json that does not match it, so a page edited after it passed, or never
// put through the gate at all, is never built.
export const gatePassFile = (dir) => path.join(dir, 'audit', 'gate-pass.json');
export const fingerprint = (text) => crypto.createHash('sha256').update(text).digest('hex');

// A still is named by its second on the VIDEO clock, the same way prep names a frame, so a still and a
// frame taken at the same second are the same file name.
export const stillName = (sec) => 'f' + String(sec).padStart(5, '0') + '.jpg';

// A recording link is a secret. Anything about to be printed that might hold one goes through this.
export const noLinks = (s) => String(s ?? '').replace(/https?:\/\/[^\s"'<>]+/g, '[link]');

// The same for text that may hold one particular recording link: it is masked with and without its
// https:// in front, and so is its last part on its own, which is the secret part. Any other web address
// and any Fathom share address written without https:// are masked as well.
export const maskShare = (share) => {
  const full = String(share || '').trim();
  const bare = full.replace(/^https?:\/\//, '');
  const token = bare.split(/[/?#]/).filter(Boolean).slice(1).pop() || '';
  return (s) => {
    let out = String(s ?? '');
    for (const secret of [full, bare, token.length >= 8 ? token : '']) if (secret) out = out.split(secret).join('[link]');
    return noLinks(out).replace(/fathom\.video\/share\/[^\s"'<>]+/gi, '[link]');
  };
};

// How a printed command should name a call: by its bare name when it sits in calls/ beside this skill,
// by its full path otherwise, so the command works when it is pasted back.
export const callArg = (dir) => (path.resolve(path.dirname(dir)) === path.resolve(SKILL, 'calls')
  ? path.basename(dir) : '"' + dir + '"');
