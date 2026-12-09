// The self test. Proves this machine can run a whole audit, start to finish, on a made up call that
// ships with the skill, so nobody's recording is needed. Run it after installing and after updating.
//
// usage: node tools/selftest.mjs                 offline, about half a minute
//        node tools/selftest.mjs --live <link>   also fetches one real recording, the way an audit does
//
// Every line starts ok, WARN or FAIL. A FAIL line says what to do. The last line reads
// ALL CHECKS PASSED only when nothing failed, and the exit code is 0 only then.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { SKILL, findChrome, readJson, writeJson, maskShare, stillName, lastStill } from './lib.mjs';

const argOf = (f) => { const i = process.argv.indexOf(f); return i > -1 ? process.argv[i + 1] : null; };
const LIVE = argOf('--live');

let fails = 0;
const say = (tag, what, detail) => console.log(tag + '  ' + what.padEnd(36) + '  ' + detail);
const ok = (what, detail) => say('ok  ', what, detail);
const warn = (what, detail) => say('WARN', what, detail);
const fail = (what, fix) => { fails++; say('FAIL', what, fix); };
// A link printed into a log can end up pasted somewhere, so any address in an error is masked.
const noLinks = (s) => String(s || '').replace(/https?:\/\/\S+/g, '[link]');
const firstLine = (s) => noLinks(s).split('\n').map((l) => l.trim()).filter(Boolean)[0] || '';
// Everything a tool prints is kept, so the run can prove at the end that no recording link was printed.
const printed = [];
const runTool = (name, args, timeout = 120000, cwd = SKILL) => {
  const r = spawnSync(process.execPath, [path.join(SKILL, 'tools', name), ...args], { cwd, encoding: 'utf8', timeout });
  const out = String(r.stdout || '') + String(r.stderr || '');
  printed.push(out);
  if (r.error) throw r.error;
  return { status: r.status, out };
};
const tool = (name, args, timeout) => {
  const r = runTool(name, args, timeout);
  if (r.status !== 0) { const e = new Error(firstLine(r.out) || name + ' stopped'); e.stdout = r.out; e.stderr = r.out; throw e; }
  return r.out;
};
// Runs a tool that is expected to fail and returns what it printed.
const toolFails = (name, args) => { const r = runTool(name, args); return r.status === 0 ? null : r.out; };
const verdict = () => {
  console.log('');
  if (fails) {
    console.log(fails + ' CHECK' + (fails === 1 ? '' : 'S') + ' FAILED. Fix the FAIL line' + (fails === 1 ? '' : 's')
      + ' above and run this again: node tools/selftest.mjs');
    return 1;
  }
  console.log('ALL CHECKS PASSED. Run your first audit with: /call-audit <your recording\'s share link>');
  return 0;
};
// Stopping at once is only safe before anything has opened a socket or a browser. At the end the
// exit code is set and the process left to close on its own: on Windows, process.exit while a
// handle is still closing trips a libuv assertion (seen on Node 24), which turns a pass into a crash.
const stopNow = () => process.exit(verdict());

// ------------------------------------------------------------------ 1. Node
const [major, minor] = process.versions.node.split('.').map(Number);
if (major > 20 || (major === 20 && minor >= 9)) ok('Node ' + process.versions.node, '20.9 or newer, as needed');
else fail('Node ' + process.versions.node, 'too old. Install the LTS version from nodejs.org, then run this again.');

// ------------------------------------------------------------------ 2. where the skill sits
// Claude Code only offers /call-audit from a skills folder: ~/.claude/skills/<name> or a project's
// .claude/skills/<name>.
const parts = SKILL.split(/[\\/]+/).filter(Boolean);
const inSkills = parts.length >= 3 && parts.at(-2) === 'skills' && parts.at(-3) === '.claude';
if (inSkills) ok('where it is installed', SKILL);
else warn('where it is installed', SKILL + ' is not inside a .claude/skills folder, so /call-audit will not '
  + 'appear. Move this folder to ~/.claude/skills/call-audit.');
const skillMd = path.join(SKILL, 'SKILL.md');
if (fs.existsSync(skillMd) && /^name:\s*call-audit\s*$/m.test(fs.readFileSync(skillMd, 'utf8'))) ok('SKILL.md', 'present, named call-audit');
else fail('SKILL.md', 'missing or renamed. Install the skill again, see README.md.');

// ------------------------------------------------------------------ 3. the standard
let S = null;
try {
  S = readJson(path.join(SKILL, 'standard', 'standard.rep.json'));
  const lines = (S.scorecard || []).length;
  if (lines !== 28) throw new Error('it has ' + lines + ' scorecard lines, not 28');
  ok('the standard', S.stages.length + ' stages, ' + lines + ' scorecard lines, '
    + (S.question_bank || []).length + ' prospect questions with answers');
} catch (e) {
  fail('the standard', 'standard/standard.rep.json is missing or damaged (' + firstLine(e.message)
    + '). Run git pull in this folder, or install the skill again.');
}

// ------------------------------------------------------------------ 4. the two libraries
const versionOf = (dep) => {
  try { return readJson(path.join(SKILL, 'node_modules', dep, 'package.json')).version; } catch { return '?'; }
};
// Each has to be installed in this folder. Node would also find a copy in a parent folder, which can
// be any version, so that counts as missing rather than passing.
let playwright = null; let sharp = null;
const local = (dep) => fs.existsSync(path.join(SKILL, 'node_modules', dep, 'package.json'));
if (!local('playwright')) fail('playwright', 'not installed in this folder. Run: cd "' + SKILL + '" && npm install');
else {
  try { playwright = await import('playwright'); ok('playwright ' + versionOf('playwright'), 'installed'); }
  catch (e) { fail('playwright', 'installed but will not load. Run: cd "' + SKILL + '" && npm install' + ' (' + firstLine(e.message) + ')'); }
}
if (!local('sharp')) fail('sharp', 'not installed in this folder. Run: cd "' + SKILL + '" && npm install');
else {
  try { sharp = (await import('sharp')).default; ok('sharp ' + versionOf('sharp'), 'installed'); }
  catch (e) { fail('sharp', 'installed but will not load. Run: cd "' + SKILL + '" && npm install' + ' (' + firstLine(e.message) + ')'); }
}

// Nothing below can run without the standard, so stop here rather than print a pile of knock on failures.
if (!S) stopNow();

// ------------------------------------------------------------------ 5. a whole audit on the made up call
// The same tools, in the same order, that a real audit runs, on a call folder shaped exactly like
// one that prep writes, with three stills and a made up recording link. It lands in calls/_selftest,
// which the rep can open to see a sample page.
const SAMPLE_CALL = path.join(SKILL, 'test', 'sample-call');
const CALL = path.join(SKILL, 'calls', '_selftest');
const AUD = path.join(CALL, 'audit');
// Two more kinds of call the page has to work for: one with no recording link, whose times stay plain,
// and one made from a transcript file alone, with no times and no stills at all.
const NOLINK = path.join(CALL, '_variants', 'no-link');
const TEXTONLY = path.join(CALL, '_variants', 'transcript-only');
// The other clocks a recording can have (clockOf in lib.mjs), each with the made up link: a start trimmed
// by 5 seconds, a recording edited after it was transcribed, and one whose length could not be read. And
// one whose still file is empty, the way a grab that drew nothing used to leave it.
const TRIM = path.join(CALL, '_variants', 'trimmed-start');
const EDITED = path.join(CALL, '_variants', 'edited');
const UNKNOWN = path.join(CALL, '_variants', 'unknown-length');
const DAMAGED = path.join(CALL, '_variants', 'empty-still');
const copyStills = (to) => {
  fs.mkdirSync(path.join(to, 'stills'), { recursive: true });
  for (const f of fs.readdirSync(path.join(SAMPLE_CALL, 'stills'))) {
    fs.copyFileSync(path.join(SAMPLE_CALL, 'stills', f), path.join(to, 'stills', f));
  }
};
let SAMPLE = null; let SHARE = '';
try {
  for (const d of [AUD, path.join(NOLINK, 'audit'), path.join(TEXTONLY, 'audit')]) fs.mkdirSync(d, { recursive: true });
  for (const f of ['cues.json', 'call.json', 'transcript.txt']) fs.copyFileSync(path.join(SAMPLE_CALL, f), path.join(CALL, f));
  copyStills(CALL);
  SAMPLE = readJson(path.join(SKILL, 'test', 'sample-page.json'));
  const C = readJson(path.join(SAMPLE_CALL, 'call.json'));
  SHARE = C.share || '';
  if (!/^https:\/\/\S*selftest/.test(SHARE)) throw new Error('test/sample-call/call.json has lost its made up recording link');
  for (const f of ['cues.json', 'transcript.txt']) fs.copyFileSync(path.join(SAMPLE_CALL, f), path.join(NOLINK, f));
  copyStills(NOLINK);
  const { share: _left, ...noLink } = C;
  writeJson(path.join(NOLINK, 'call.json'), noLink);
  for (const [dir, clock] of [
    [TRIM, { clock: 'front_trim', video_starts_at_transcript_second: 5, video_seconds: 355 }],
    [EDITED, { clock: 'edited' }],
    [UNKNOWN, { clock: 'unknown', video_seconds: 0 }],
    [DAMAGED, {}],
  ]) {
    fs.mkdirSync(path.join(dir, 'audit'), { recursive: true });
    for (const f of ['cues.json', 'transcript.txt']) fs.copyFileSync(path.join(SAMPLE_CALL, f), path.join(dir, f));
    copyStills(dir);
    writeJson(path.join(dir, 'call.json'), { ...C, ...clock });
  }
  fs.writeFileSync(path.join(DAMAGED, 'stills', 'f00085.jpg'), '');
  fs.copyFileSync(path.join(SAMPLE_CALL, 'transcript.txt'), path.join(TEXTONLY, 'transcript.txt'));
  writeJson(path.join(TEXTONLY, 'call.json'), {
    source: 'transcript file', file: 'transcript.txt', slug: 'transcript-only',
    timing: 'NONE. Without the recording\'s own cue data no quote can be timed, so the audit will '
      + 'carry no clock times and cannot check a spoken number against a slide.',
  });
} catch (e) {
  fail('the sample call', 'the files in test/ are missing or damaged (' + firstLine(e.message) + '). Install the skill again, see README.md.');
  stopNow();
}

try {
  tool('inputs.mjs', [CALL]);
  const want = ['moves.md', 'scorecard.md', 'questions.md', 'patterns.md'];
  const missing = want.filter((f) => !fs.existsSync(path.join(AUD, 'inputs', f)));
  if (missing.length) fail('cutting the standard', 'did not write ' + missing.join(', '));
  else ok('cutting the standard', 'the four reading files were written');
} catch (e) {
  fail('cutting the standard', 'tools/inputs.mjs stopped: ' + firstLine(e.stderr || e.message));
}

// Claude Code does not keep a cd between commands, so a tool may be started from any folder. Named by
// its bare name, a call must still be found beside the skill.
try {
  const probe = path.join(AUD, 'inputs', 'moves.md');
  fs.writeFileSync(probe, 'stale');
  execFileSync(process.execPath, [path.join(SKILL, 'tools', 'inputs.mjs'), '_selftest'], {
    cwd: os.tmpdir(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
  });
  if (fs.readFileSync(probe, 'utf8') !== 'stale') ok('a tool run from another folder', 'found the call by its name');
  else fail('a tool run from another folder', 'did not find the call. Install the skill again, see README.md.');
} catch (e) {
  fail('a tool run from another folder', 'stopped: ' + firstLine(e.stderr || e.message));
}

// A second that prep already took a frame at is copied from frames/, with no recording needed. The
// frame is a new picture each run, so a copy left by an earlier run cannot pass for this one.
if (sharp) {
  try {
    const frame = path.join(CALL, 'frames', 'f00100.jpg');
    fs.mkdirSync(path.dirname(frame), { recursive: true });
    await sharp({ create: { width: 1280, height: 720, channels: 3, background: { r: Date.now() % 256, g: 60, b: 120 } } })
      .jpeg().toFile(frame);
    const out = tool('stills.mjs', ['_selftest', '100']);
    const still = path.join(CALL, 'stills', 'f00100.jpg');
    if (fs.existsSync(still) && fs.readFileSync(still).equals(fs.readFileSync(frame))) ok('a still from frames/', 'copied to stills/f00100.jpg, no recording needed');
    else fail('a still from frames/', 'tools/stills.mjs did not copy the frame: ' + firstLine(out));
  } catch (e) {
    fail('a still from frames/', 'tools/stills.mjs stopped: ' + firstLine(e.stdout || e.message));
  }
}
// Without a recording link a still that frames/ does not hold cannot be taken, and it says so plainly.
{
  const out = toolFails('stills.mjs', [NOLINK, '101']);
  if (out === null) fail('a still with no recording link', 'tools/stills.mjs claimed a still it could not take. Install the skill again, see README.md.');
  else if (!out.includes('no recording link') || /https?:\/\//.test(out)) fail('a still with no recording link', 'it stopped, but not for that reason: ' + firstLine(out));
  else ok('a still with no recording link', 'refused, and said why');
}

const PAGE = path.join(AUD, 'page.json');
writeJson(PAGE, SAMPLE);
let gated = false;
try {
  const out = tool('gate.mjs', [CALL, PAGE]);
  const P = readJson(PAGE);
  const q = P.went_well?.[0]?.evidence || {};
  if (!out.includes('GATE PASSED')) fail('the gate, on a good page', 'it did not pass: ' + firstLine(out));
  else if (q.at !== '1:25' || q.t_video !== 85) {
    fail('the gate, on a good page', 'it passed but timed the first quote at ' + q.at + ', video second ' + q.t_video + ', expected 1:25 and 85');
  } else if (!fs.existsSync(path.join(AUD, 'gate-pass.json'))) {
    fail('the gate, on a good page', 'it passed but left no receipt (audit/gate-pass.json), so the page cannot be built. Install the skill again, see README.md.');
  } else { gated = true; ok('the gate, on a good page', 'passed, and timed every quote from the recording'); }
} catch (e) {
  fail('the gate, on a good page', 'it failed a page it should pass: ' + firstLine(e.stdout || e.stderr || e.message));
}

// The gate and the stills tool started from another folder, with the call named by its bare name.
if (gated && sharp) {
  try {
    const g = runTool('gate.mjs', ['_selftest', 'calls/_selftest/audit/page.json'], 120000, os.tmpdir());
    const s = runTool('stills.mjs', ['_selftest', '100'], 120000, os.tmpdir());
    if (g.status !== 0 || !g.out.includes('GATE PASSED')) fail('the gate and stills from another folder', 'the gate did not find the call: ' + firstLine(g.out));
    else if (s.status !== 0 || !s.out.includes('copied from frames/')) fail('the gate and stills from another folder', 'tools/stills.mjs did not find the call: ' + firstLine(s.out));
    else ok('the gate and stills from another folder', 'both found the call by its name');
  } catch (e) {
    fail('the gate and stills from another folder', 'stopped: ' + firstLine(e.message));
  }
}

// The recording link is masked in anything a tool passes on: with and without its https:// in front,
// and its secret last part on its own.
{
  const token = SHARE.split('/').pop();
  const said = maskShare(SHARE)('a ' + SHARE + ' b ' + SHARE.replace(/^https?:\/\//, '') + ' c ' + token + ' d');
  if (!token || said.includes(token)) fail('masking the recording link', 'the link got through the mask. Install the skill again, see README.md.');
  else ok('masking the recording link', 'masked with and without https://, and on its own');
}

// The gate is what stops an audit from putting words in a rep's mouth, so it has to be seen saying no.
// The last few prove the new parts of a page (the stills, the three to start with, the next meeting)
// go through the same wording checks as the rest.
const controls = [
  ['a quote nobody said', (p) => { p.went_well[0].evidence.quote = 'You rank number one everywhere on your map.'; },
    'not in the transcript word for word'],
  ['a made up price', (p) => { p.to_change[0].next_time += ' It is $1,234 a month.'; },
    'a money figure that is not on the packages slide'],
  ['a number with a comma', (p) => { p.went_well[0].why += ' About 12,000 searches a month.'; },
    'a number written with a comma'],
  ['the wrong call length', (p) => { p.meta = 'Sample Dispensary, a made up call for the self test, 50 minutes'; },
    'the header says 50 minutes'],
  ['a missing still file', (p) => { p.went_well[0].still.video_second = 99; },
    'there is no still file stills/f00099.jpg. Grab it with: node tools/stills.mjs _selftest 99'],
  ['too few stills', (p) => { delete p.to_change[0].still; delete p.questions[0].still; },
    'needs at least 3 stills'],
  ['a crop outside the still', (p) => { p.to_change[0].still.crop.width = 1300; },
    'crop must be whole pixels inside the 1280 by 720 still'],
  ['two things to start with', (p) => { p.start_with.pop(); },
    'start_with must hold exactly 3 items'],
  ['a meeting with nothing to know', (p) => { p.next_meeting.items = []; },
    'next_meeting.items must list'],
  ['a clock time in a still caption', (p) => { p.went_well[0].still.caption += ' It was up at 1:25.'; },
    'a clock time typed into prose'],
  ['a dash in the three to start with', (p) => { p.start_with[0].text += ' \u2014 then stop.'; },
    'an em or en dash'],
  ['the banned word in the next meeting', (p) => { p.next_meeting.items.push('Bring your business ' + ['part', 'ner'].join('') + '.'); },
    'the banned word'],
  ['a hyphen used as a dash', (p) => { p.start_with[1].text += ' Say it back - then stop.'; },
    'a hyphen used as a dash'],
  ['an email address', (p) => { p.checklist.push('Send the links to owner@example.com.'); },
    'an email address'],
  ['the recording link in the prose', (p) => { p.went_well[0].why += ' Hear it again at ' + SHARE.replace(/^https?:\/\//, '') + '.'; },
    'a web address, which the page links for itself'],
  ['evidence that is a list', (p) => { p.went_well[1].evidence = [p.went_well[1].evidence, { quote: 'What would it cost us?' }]; },
    'evidence must be { "quote": "exact words" }'],
  ['a still in the last seconds', (p) => { p.went_well[0].still.video_second = 359; },
    'the last second a still can be taken at'],
  ['three stills of one moment', (p) => { p.to_change[0].still.video_second = 85; p.questions[0].still.video_second = 85; },
    'of 3 different moments'],
];
for (const [label, spoil, expect] of controls) {
  const bad = structuredClone(SAMPLE);
  spoil(bad);
  const f = path.join(AUD, 'control.json');
  writeJson(f, bad);
  const out = toolFails('gate.mjs', [CALL, f]);
  if (out === null) fail('the gate, on ' + label, 'it let the page through. Install the skill again, see README.md.');
  else if (!out.includes(expect)) fail('the gate, on ' + label, 'it failed, but not for that reason: ' + firstLine(out.split('\n').filter((l) => l.startsWith('FAIL')).join('\n') || out));
  else ok('the gate, on ' + label, 'refused it, as it should');
}
{
  const out = toolFails('gate.mjs', ['no-such-call', PAGE]);
  if (out === null) fail('the gate, on a missing call', 'it passed a page with no call to check it against. Install the skill again, see README.md.');
  else if (!out.includes('no call folder')) fail('the gate, on a missing call', 'it failed, but not for that reason: ' + firstLine(out));
  else ok('the gate, on a missing call', 'refused it, as it should');
}

// How many quotes on a gated page carry a time, so the links on the built page can be counted against it.
const timedOf = (P) => {
  let n = 0;
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === 'object') { if (typeof v.quote === 'string' && v.at) n++; Object.values(v).forEach(walk); }
  };
  walk(P);
  return n;
};
const count = (s, needle) => s.split(needle).length - 1;
const IMG = 'src="data:image/jpeg;base64,';

const HTML = path.join(AUD, 'audit.html');
const started = Date.now();
let built = false;
if (gated) {
  try {
    tool('build-page.mjs', [CALL]);
    const html = fs.existsSync(HTML) ? fs.readFileSync(HTML, 'utf8') : '';
    const want = timedOf(readJson(PAGE)) + 3;
    const links = count(html, '<a class="t" href="' + SHARE + '?timestamp=');
    if (fs.statSync(HTML).mtimeMs < started - 2000) fail('building the page', 'audit.html was not rewritten');
    else if (!html.includes(SAMPLE.title)) fail('building the page', 'audit.html does not carry the call\'s title');
    else if (links !== want) fail('building the page', 'it has ' + links + ' times that open the recording, expected ' + want + ': every quote and every still');
    else if (!html.includes('href="' + SHARE + '?timestamp=85" target="_blank" rel="noopener noreferrer">1:25</a>')) fail('building the page', 'the first quote does not open the recording at 1:25');
    else if (!html.includes('<a href="' + SHARE + '" target="_blank" rel="noopener noreferrer">The recording</a>')) fail('building the page', 'the header has no link to the recording');
    else if (count(html, IMG) !== 3) fail('building the page', 'it carries ' + count(html, IMG) + ' stills inside it, expected 3');
    else if (!html.includes('<h2>Start with these three</h2>') || !html.includes('<h2>' + SAMPLE.next_meeting.title + '</h2>')) fail('building the page', 'the three to start with or the next meeting is missing');
    else { built = true; ok('building the page', path.relative(SKILL, HTML) + ', ' + links + ' times that open the recording, 3 stills inside'); }
  } catch (e) {
    fail('building the page', 'tools/build-page.mjs stopped: ' + firstLine(e.stderr || e.message));
  }
} else {
  fail('building the page', 'skipped, because the gate did not pass the good page');
}

// The same page on the other two kinds of call. Each has to pass the gate and build, with the times
// plain where there is no recording to open, and no stills asked for where there is nothing to take them from.
const variant = (label, dir, page, check, said) => {
  try {
    const f = path.join(dir, 'audit', 'page.json');
    writeJson(f, page);
    const g = toolFails('gate.mjs', [dir, f]);
    if (g !== null) return fail(label, 'the gate failed it: ' + firstLine(g.split('\n').filter((l) => l.startsWith('FAIL')).join('\n') || g));
    tool('build-page.mjs', [dir]);
    const why = check(fs.readFileSync(path.join(dir, 'audit', 'audit.html'), 'utf8'), readJson(f));
    return why ? fail(label, why) : ok(label, said);
  } catch (e) {
    return fail(label, 'stopped: ' + firstLine(e.stdout || e.message));
  }
};
variant('a call with no recording link', NOLINK, SAMPLE, (html, P) => {
  const want = timedOf(P) + 3;
  if (html.includes('<a ')) return 'the page still links somewhere';
  if (count(html, '<span class="t">') !== want) return 'it shows ' + count(html, '<span class="t">') + ' plain times, expected ' + want;
  if (count(html, IMG) !== 3) return 'the stills are not inside the page';
  return '';
}, 'passed and built, every time plain, the stills still shown');

// The build refuses a page that was changed after the gate passed it, so a quote nobody said cannot reach
// a page by being typed in after the check.
{
  const label = 'a page edited after the gate';
  try {
    const f = path.join(NOLINK, 'audit', 'page.json');
    const out = path.join(NOLINK, 'audit', 'audit.html');
    const P = readJson(f);
    P.went_well[0].evidence.quote = 'You rank number one everywhere on your map.';
    writeJson(f, P);
    const before = fs.existsSync(out) ? fs.statSync(out).mtimeMs : 0;
    const said = toolFails('build-page.mjs', [NOLINK]);
    if (said === null) fail(label, 'it was built. Install the skill again, see README.md.');
    else if (!said.includes('changed since the gate passed it')) fail(label, 'it was refused, but not for that reason: ' + firstLine(said));
    else if ((fs.existsSync(out) ? fs.statSync(out).mtimeMs : 0) !== before) fail(label, 'it was refused, but audit.html was written anyway');
    else ok(label, 'refused until the gate passes it again');
  } catch (e) {
    fail(label, 'stopped: ' + firstLine(e.message));
  }
}

// The other clocks. A trimmed start: every link opens the video at the quote's place in it, which is the
// transcript time less the trim, and the transcript time shows under the quote.
variant('a recording with a trimmed start', TRIM, SAMPLE, (html, P) => {
  const q = P.went_well[0].evidence;
  if (q.at !== '1:25' || q.at_video !== '1:20' || q.t_video !== 80) {
    return 'the first quote was timed ' + q.at + ', ' + q.at_video + ' in the video, video second ' + q.t_video + ', expected 1:25, 1:20 and 80';
  }
  if (!/\b5 seconds\b/.test(P.clock_note || '')) return 'the clock note is missing, or does not say 5 seconds';
  if (!html.includes('href="' + SHARE + '?timestamp=80" target="_blank" rel="noopener noreferrer">1:20</a>')) return 'the first quote does not open the recording at 1:20';
  if (!html.includes('1:25 in the transcript')) return 'the first quote does not show its transcript time';
  const links = count(html, '<a class="t" href="' + SHARE + '?timestamp=');
  if (links !== timedOf(P) + 3) return 'it has ' + links + ' times that open the recording, expected ' + (timedOf(P) + 3);
  return '';
}, 'every time opens the video 5 seconds before its transcript time');
// Edited after it was transcribed: no place in the video can be known, so no quote time is a link.
variant('a recording edited after transcribing', EDITED, SAMPLE, (html, P) => {
  if (JSON.stringify(P).includes('"t_video"')) return 'the gate gave quotes a place in the video, which an edited recording cannot tell';
  if (count(html, '<a class="t"') !== 0) return 'it has ' + count(html, '<a class="t"') + ' time links, expected none';
  if (!html.includes('rel="noopener noreferrer">The recording</a>')) return 'the header has no link to the recording';
  const chips = [...html.matchAll(/<figcaption><span class="t">([^<]*)<\/span>/g)].map((m) => m[1]);
  if (chips.length !== 3 || !chips.every((c) => c.endsWith(' in the video'))) return 'the still times do not say they are video times: ' + chips.join(', ');
  return '';
}, 'every time plain, the stills marked as video times');
// Its length could not be read: the quote times are transcript times, so only the stills open it.
variant('a recording of unknown length', UNKNOWN, SAMPLE, (html, P) => {
  if (JSON.stringify(P).includes('"t_video"')) return 'the gate gave quotes a place in the video it cannot know';
  if (count(html, '<a class="t"') !== 3) return 'it has ' + count(html, '<a class="t"') + ' time links, expected the 3 stills only';
  return '';
}, 'quote times plain, only the 3 stills open the recording');
// A still file that is not a picture is named by the gate, with the command that takes it again.
{
  const label = 'the gate, on an empty still file';
  const f = path.join(DAMAGED, 'audit', 'page.json');
  writeJson(f, SAMPLE);
  const out = toolFails('gate.mjs', [DAMAGED, f]);
  if (out === null) fail(label, 'it let the page through. Install the skill again, see README.md.');
  else if (!out.includes('stills/f00085.jpg is empty or damaged. Take it again with: node tools/stills.mjs')) {
    fail(label, 'it failed, but not for that reason: ' + firstLine(out.split('\n').filter((l) => l.startsWith('FAIL')).join('\n') || out));
  } else ok(label, 'refused it, and gave the command that takes it again');
}
{
  const bare = structuredClone(SAMPLE);
  for (const k of ['went_well', 'to_change', 'questions']) for (const it of bare[k] || []) delete it.still;
  variant('a call from a transcript file only', TEXTONLY, bare, (html) => {
    if (html.includes('<a ')) return 'the page links somewhere';
    if (html.includes('class="t"')) return 'it shows times that a transcript file cannot give';
    if (html.includes('<img')) return 'it shows a still';
    if (!html.includes('<h2>Start with these three</h2>')) return 'the three to start with are missing';
    return '';
  }, 'passed and built, no times, links or stills needed');
}

// The recording link is only ever written into the page's own links: never into page.json and never
// into anything a tool printed.
{
  const bare = SHARE.replace(/^https?:\/\//, '');
  if (!SHARE) fail('the recording link stays secret', 'the sample call has no link to check with. Install the skill again, see README.md.');
  else if (printed.some((o) => o.includes(bare))) fail('the recording link stays secret', 'a tool printed it. Install the skill again, see README.md.');
  else if (fs.readFileSync(PAGE, 'utf8').includes(bare)) fail('the recording link stays secret', 'the gate wrote it into page.json. Install the skill again, see README.md.');
  else ok('the recording link stays secret', 'only the page\'s own links carry it');
}

// ------------------------------------------------------------------ 6. Chrome
const chrome = findChrome();
if (!chrome) {
  fail('Google Chrome', 'not found. Install Google Chrome (not Edge or Chromium), or set CALL_AUDIT_CHROME '
    + 'to the full path of the Chrome program.');
} else {
  ok('Google Chrome', chrome);
  if (playwright) {
    let browser = null;
    try {
      browser = await playwright.chromium.launch({ executablePath: chrome, headless: true });
      // The computer is set to light on purpose: the page has to come out dark anyway.
      const context = await browser.newContext({ viewport: { width: 900, height: 1200 }, colorScheme: 'light' });
      // The page loads its fonts from Google Fonts. The self test does not, so nothing leaves the machine.
      await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      const page = await context.newPage();
      // Fathom serves its video as H.264 in MP4. Chromium builds without that codec cannot grab a
      // single frame, which is the whole reason this needs Google Chrome itself.
      const h264 = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'));
      if (h264 === 'probably' || h264 === 'maybe') ok('Chrome plays Fathom\'s video', 'H.264 supported');
      else fail('Chrome plays Fathom\'s video', 'this browser cannot play H.264. Point CALL_AUDIT_CHROME at Google Chrome itself.');
      if (fs.existsSync(HTML) && built) {
        await page.goto(pathToFileURL(HTML).href, { waitUntil: 'domcontentloaded' });
        const h1 = (await page.textContent('h1') || '').trim();
        const lines = await page.locator('.line').count();
        if (h1 === SAMPLE.title && lines === 28) {
          await page.screenshot({ path: path.join(AUD, 'audit.png'), fullPage: false });
          ok('the page in Chrome', 'opens, with the title and all 28 lines');
        } else {
          fail('the page in Chrome', 'it opened but showed ' + lines + ' lines and the title "' + h1 + '"');
        }

        // The fonts themselves are blocked here, so this checks what the page declares and what it asks
        // Google Fonts for, spelled the way each side spells them. Section 8 loads them when online.
        const look = await page.evaluate(() => {
          const b = getComputedStyle(document.body);
          const fam = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).fontFamily : ''; };
          const link = document.querySelector('link[rel=stylesheet]');
          return { bg: b.backgroundColor, ink: b.color, head: fam('h1'), body: b.fontFamily, mono: fam('.t'), href: link ? link.href : '' };
        });
        const first = (s) => String(s).split(',')[0].replace(/["']/g, '').trim();
        const asked = ['Inter', 'JetBrains+Mono', 'Space+Grotesk'].filter((f) => look.href.includes('family=' + f + ':'));
        if (look.bg === 'rgb(20, 18, 27)' && look.ink === 'rgb(236, 233, 244)' && first(look.head) === 'Space Grotesk'
          && first(look.body) === 'Inter' && first(look.mono) === 'JetBrains Mono' && asked.length === 3) {
          ok('the dark Dispenza look', 'dark on a computer set to light, the Dispenza fonts declared and asked for');
        } else {
          fail('the dark Dispenza look', 'the page came out ' + look.bg + ' with ' + look.ink + ' text, headings in ' + first(look.head)
            + ', text in ' + first(look.body) + ', times in ' + first(look.mono) + ', and asks Google Fonts for '
            + (asked.join(', ') || 'none of the three') + '. Install the skill again, see README.md.');
        }

        const order = ['Start with these three', 'What went well', 'What to change', SAMPLE.next_meeting.title,
          'What they asked you', 'The twenty eight lines', 'Before your next call', 'Worth asking James', 'How this audit was done'];
        const h2 = await page.$$eval('h2', (els) => els.map((e) => e.textContent.trim()));
        const at = order.map((t) => h2.findIndex((x) => x.endsWith(t)));
        // The three to start with and the next meeting are counted item by item, not just by their headings.
        const drawn = await page.evaluate((title) => {
          const sec = [...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === title);
          return { top3: document.querySelectorAll('.top3 li').length, meeting: sec ? sec.querySelectorAll('li').length : 0 };
        }, SAMPLE.next_meeting.title);
        if (!at.every((i, n) => i > -1 && (n === 0 || i > at[n - 1]))) fail('the sections', 'expected ' + order.join(', ') + ' but found ' + h2.join(', '));
        else if (drawn.top3 !== 3 || drawn.meeting !== SAMPLE.next_meeting.items.length) {
          fail('the sections', 'the three to start with show ' + drawn.top3 + ' items and the next meeting ' + drawn.meeting
            + ', expected 3 and ' + SAMPLE.next_meeting.items.length);
        } else ok('the sections', 'all there, in the order of the Dispenza page, the three and the next meeting in full');

        const imgs = await page.$$eval('figure img', (els) => Promise.all(els.map(async (i) => {
          try { await i.decode(); } catch { /* a still that will not draw shows as 0 wide */ }
          return { w: i.naturalWidth, shown: Math.round(i.getBoundingClientRect().width), small: i.closest('figure').classList.contains('small') };
        })));
        const small = imgs.filter((i) => i.small);
        if (imgs.length === 3 && imgs.every((i) => i.w > 0) && imgs.some((i) => i.w === 960) && small.length === 1 && small[0].shown <= 320) {
          ok('the stills in Chrome', '3 drawn from inside the page, one cropped, one kept small');
        } else {
          fail('the stills in Chrome', 'expected 3 stills drawn, one 960 wide from its crop and one at most 320 wide, got '
            + JSON.stringify(imgs));
        }

        await page.setViewportSize({ width: 390, height: 844 });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (over <= 0) ok('the page on a phone', 'fits 390 wide, no sideways scrolling');
        else fail('the page on a phone', 'it is ' + over + ' pixels too wide at 390. Install the skill again, see README.md.');

        await page.emulateMedia({ media: 'print' });
        const paper = await page.evaluate(() => ({
          bg: getComputedStyle(document.body).backgroundColor,
          ink: getComputedStyle(document.body).color,
          open: [...document.querySelectorAll('.line')].filter((l) => l.checkVisibility()).length,
        }));
        if (paper.bg === 'rgb(246, 245, 249)' && paper.ink === 'rgb(27, 25, 36)' && paper.open === 28) ok('a printed copy', 'light on paper, with all 28 lines open');
        else fail('a printed copy', 'it prints ' + paper.bg + ' with ' + paper.ink + ' text and ' + paper.open + ' of 28 lines showing');
      }
    } catch (e) {
      fail('Chrome', 'could not be started by playwright: ' + firstLine(e.message));
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }
}

// ------------------------------------------------------------------ 7. sharp, the way prep uses it
if (sharp) {
  try {
    const still = await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#2b6cb0' } }).jpeg().toBuffer();
    const tile = await sharp(still).resize({ width: 460, height: 259 }).png().toBuffer();
    const tag = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="84" height="24"><rect width="84" height="24" '
      + 'fill="#111"/><text x="42" y="17" font-family="Arial" font-size="15" fill="#fff" text-anchor="middle">0:10</text></svg>');
    const out = path.join(CALL, 'sheet.jpg');
    await sharp({ create: { width: 926, height: 265, channels: 3, background: '#444' } })
      .composite([{ input: tile, left: 0, top: 0 }, { input: tag, left: 0, top: 0 }, { input: tile, left: 466, top: 0 }])
      .jpeg({ quality: 82 }).toFile(out);
    const m = await sharp(out).metadata();
    if (m.width === 926 && m.height === 265) ok('making a frame sheet', 'sharp resized, labelled and joined two frames');
    else fail('making a frame sheet', 'the sheet came out ' + m.width + ' by ' + m.height);
  } catch (e) {
    fail('making a frame sheet', 'sharp stopped: ' + firstLine(e.message) + '. Run: cd "' + SKILL + '" && npm install');
  }
}

// ------------------------------------------------------------------ 8. can it reach Fathom
// Only checks the site answers. Nothing about this machine or any recording is sent.
// A one off request with no kept alive connection, so nothing is left open behind it.
const reach = (url) => new Promise((resolve, reject) => {
  const req = https.request(url, { method: 'HEAD', agent: false, timeout: 15000 }, (res) => { res.resume(); resolve(res.statusCode); });
  req.on('timeout', () => req.destroy(new Error('no answer in 15 seconds')));
  req.on('error', reject);
  req.end();
});
let online = false;
try {
  const code = await reach('https://fathom.video/');
  online = true;
  ok('fathom.video', 'reachable (it answered ' + code + ')');
} catch (e) {
  warn('fathom.video', 'could not be reached (' + firstLine(e.code || e.message) + '). An audit needs it, so '
    + 'check the internet connection or a firewall before the first one.');
}

// The built page's fonts, which come from Google Fonts when the page is opened on a computer that is
// online. Checked only when this one is, with every other request refused, so nothing else leaves it.
if (online && chrome && playwright && built) {
  let browser = null;
  try {
    browser = await playwright.chromium.launch({ executablePath: chrome, headless: true });
    const page = await browser.newPage();
    await page.route((url) => !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url.href) && url.protocol !== 'file:', (r) => r.abort());
    await page.goto(pathToFileURL(HTML).href, { waitUntil: 'load', timeout: 30000 });
    const loaded = await page.evaluate(async () => {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 15000))]);
      return ['Inter', 'Space Grotesk', 'JetBrains Mono']
        .filter((f) => [...document.fonts].some((x) => x.family.replace(/["']/g, '') === f && x.status === 'loaded'));
    });
    if (loaded.length === 3) ok('the fonts from Google Fonts', 'Inter, Space Grotesk and JetBrains Mono all loaded');
    else {
      warn('the fonts from Google Fonts', (loaded.length ? 'only ' + loaded.join(' and ') : 'none of the three') + ' loaded. A page '
        + 'opened on this computer will fall back to its own fonts until Google Fonts can be reached.');
    }
  } catch (e) {
    warn('the fonts from Google Fonts', 'could not be checked (' + firstLine(e.message) + ')');
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ------------------------------------------------------------------ 9. one real recording, if asked
if (LIVE) {
  try {
    const out = tool('prep.mjs', ['--share', LIVE, '--name', 'selftest-live'], 900000);
    const C = readJson(path.join(SKILL, 'calls', 'selftest-live', 'call.json'));
    if (C.paragraphs > 0 && C.video_seconds > 0 && C.frames > 0) {
      ok('a real recording', C.paragraphs + ' transcript paragraphs, ' + Math.round(C.video_seconds / 60)
        + ' minutes of video, ' + C.frames + ' frames');
      if (/CLOCK (NOTE|WARNING)/.test(out)) warn('that recording\'s clocks', firstLine(out.slice(out.search(/CLOCK (NOTE|WARNING)/))));
      // A still taken from the recording itself, at a second prep took no frame at and no earlier run
      // took a still at: the path where the link is handed to grab-frames in its environment only.
      const LIVE_CALL = path.join(SKILL, 'calls', 'selftest-live');
      const taken = (s) => fs.existsSync(path.join(LIVE_CALL, 'frames', stillName(s))) || fs.existsSync(path.join(LIVE_CALL, 'stills', stillName(s)));
      let sec = Math.min(lastStill(C.video_seconds), Math.floor(C.video_seconds / 2) + 1);
      while (sec > 0 && taken(sec)) sec--;
      try {
        tool('stills.mjs', ['selftest-live', String(sec)], 600000);
        const m = sharp ? await sharp(path.join(LIVE_CALL, 'stills', stillName(sec))).metadata() : { width: 1 };
        if (m.width > 0) ok('a still from that recording', stillName(sec) + (m.height ? ', ' + m.width + ' by ' + m.height : '') + ', taken from the recording');
        else fail('a still from that recording', stillName(sec) + ' is not a picture. Check the link opens in your own browser.');
      } catch (e) {
        fail('a still from that recording', 'tools/stills.mjs could not take one: ' + firstLine(e.stdout || e.message));
      }
    } else {
      fail('a real recording', 'fetched ' + (C.paragraphs || 0) + ' paragraphs, ' + (C.video_seconds || 0)
        + ' seconds of video and ' + (C.frames || 0) + ' frames. Check the link opens in your own browser.');
    }
  } catch (e) {
    fail('a real recording', 'could not be fetched: ' + firstLine(e.stderr || e.stdout || e.message));
  }
  // The link given to --live is never printed by a tool either.
  const bareLive = LIVE.split('?')[0].replace(/^https?:\/\//, '');
  if (printed.some((o) => o.includes(bareLive))) fail('that recording\'s link stays secret', 'a tool printed it. Install the skill again, see README.md.');
  else ok('that recording\'s link stays secret', 'no tool printed it');
}

process.exitCode = verdict();
