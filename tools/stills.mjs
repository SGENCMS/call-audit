// Takes the stills an audit page shows: what was on screen at the moments where it matters. Each one
// lands in calls/<name>/stills/f<video second, 5 digits>.jpg, named on the VIDEO clock the same way prep
// names a frame. A second that frames/ already holds is copied from there; any other is taken from the
// recording by tools/grab-frames.mjs.
//
// The recording link is read from call.json and handed to grab-frames.mjs in its environment only. It
// is never put on a command line and never printed: anything grab-frames prints is passed on with
// every link masked.
//
// A still counts as taken only when it opens as a picture. A file that does not (an empty one, left by
// a grab whose video never drew) is moved into stills/_broken/, never deleted, and reported as not taken.
//
// usage: node tools/stills.mjs <call name or folder> <video second> [more seconds]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { SKILL, callDir, mmss, stillName, callArg, readCall, lastStill, maskShare } from './lib.mjs';

const [ARG_CALL, ...ARG_SECS] = process.argv.slice(2);
if (!ARG_CALL || !ARG_SECS.length) {
  console.error('usage: node tools/stills.mjs <call name or folder> <video second> [more seconds]');
  process.exit(1);
}
const CALL = callDir(ARG_CALL);
const CJ = path.join(CALL, 'call.json');
if (!fs.existsSync(CJ)) {
  console.error('there is no call.json in ' + CALL + '. Prepare the call first: node tools/prep.mjs --share <link> --name <short name>');
  process.exit(1);
}
const C = readCall(CALL);
const LEN = Number(C.video_seconds) || 0;
const LAST = lastStill(LEN);

// A second is a whole number on the video clock, inside the part of the recording a still can be taken
// from: the last second or two cannot be (lastStill in lib.mjs).
const bad = ARG_SECS.filter((s) => !/^\d+$/.test(s) || Number(s) > LAST);
if (bad.length) {
  console.error('not a whole second inside this recording' + (LEN ? ' (0 to ' + LAST + ', the last second a still can be taken at)' : '') + ': ' + bad.join(' '));
  console.error('Give each still as a second on the video clock, the clock frame names use: f01045.jpg is second 1045.');
  process.exit(1);
}
const SECS = [...new Set(ARG_SECS.map(Number))];

const OUT = path.join(CALL, 'stills');
const FRAMES = path.join(CALL, 'frames');
fs.mkdirSync(OUT, { recursive: true });
// Whether a file opens as a picture with a size. An empty or damaged file does not.
const isPicture = async (f) => {
  try { const m = await sharp(f).metadata(); return m.width > 0 && m.height > 0; } catch { return false; }
};
// A file that is not a picture is moved aside, never deleted, so it can still be looked at.
const moveAside = (f) => {
  const dir = path.join(OUT, '_broken');
  fs.mkdirSync(dir, { recursive: true });
  const to = path.join(dir, path.basename(f, '.jpg') + '-' + Date.now() + '.jpg');
  fs.renameSync(f, to);
  return 'stills/_broken/' + path.basename(to);
};
const said = [];
const need = [];
for (const s of SECS) {
  const name = stillName(s);
  const frame = path.join(FRAMES, name);
  const there = path.join(OUT, name);
  // A frame prep took at that very second is the same picture, so it is copied rather than taken again.
  if (fs.existsSync(frame) && await isPicture(frame)) { fs.copyFileSync(frame, there); said.push(name + '  ' + mmss(s) + '  copied from frames/'); }
  else if (fs.existsSync(there) && await isPicture(there)) said.push(name + '  ' + mmss(s) + '  already there (move it out of stills/ to take it again)');
  else {
    if (fs.existsSync(there)) said.push(name + '  ' + mmss(s) + '  was not a picture, moved to ' + moveAside(there));
    need.push(s);
  }
}

let failed = false;
if (need.length) {
  const share = typeof C.share === 'string' && /^https?:\/\//.test(C.share.trim()) ? C.share.trim() : '';
  if (!share) {
    // What was copied above is reported first, so nothing this did goes unsaid.
    for (const l of said) console.log(l);
    console.error('this call has no recording link in call.json, so a still that frames/ does not hold cannot be taken: '
      + need.map((s) => s + ' (' + mmss(s) + ')').join(', ') + '.');
    console.error('Pick seconds that frames/ holds, or prepare the call again from its share link with tools/prep.mjs.');
    process.exit(1);
  }
  // Every link is masked in whatever is passed on, with and without its https:// in front (maskShare in
  // lib.mjs). Terminal colour codes from the browser's own messages are dropped too, so the lines read plainly.
  const masked = maskShare(share);
  const mask = (s) => masked(s).replace(/\x1b\[[0-9;]*m/g, '');
  const relay = (s) => { for (const l of mask(s).split('\n').map((x) => x.trim()).filter(Boolean)) console.log('  grab-frames: ' + l); };
  // Whether a still was taken is read from the disk, not from how grab-frames exited: none of these
  // files was there before it ran, and an error on the way out can come after every one was written.
  // grab-frames takes up to about four minutes to open the recording and some twenty seconds a still.
  try {
    relay(execFileSync(process.execPath, [path.join(SKILL, 'tools', 'grab-frames.mjs'), OUT, ...need.map(String)], {
      encoding: 'utf8', env: { ...process.env, CALL_AUDIT_SHARE: share }, stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 240000 + 20000 * need.length,
    }));
  } catch (e) {
    relay(e.stdout);
    relay(e.stderr);
    if (!e.stdout && !e.stderr) console.error('  grab-frames stopped: ' + mask(e.message).split('\n')[0]);
  }
  for (const s of need) {
    const name = stillName(s);
    const f = path.join(OUT, name);
    if (!fs.existsSync(f)) { failed = true; said.push(name + '  ' + mmss(s) + '  NOT TAKEN'); }
    else if (!(await isPicture(f))) {
      failed = true;
      said.push(name + '  ' + mmss(s) + '  NOT TAKEN: the recording\'s video did not draw, so the file was moved to ' + moveAside(f));
    } else said.push(name + '  ' + mmss(s) + '  taken from the recording');
  }
}

for (const l of said) console.log(l);
const where = path.join(path.basename(CALL), 'stills');
if (failed) {
  console.log('');
  console.log('Some stills were not taken. Check each second is inside the recording and that the link opens, then run: node tools/stills.mjs '
    + callArg(CALL) + ' ' + need.filter((s) => !fs.existsSync(path.join(OUT, stillName(s)))).join(' '));
  process.exit(1);
}
console.log(SECS.length + ' still' + (SECS.length === 1 ? '' : 's') + ' ready in ' + where + '. Look at each one before you write its caption.');
