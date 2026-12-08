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
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { SKILL, findChrome, readJson, writeJson } from './lib.mjs';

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
const tool = (name, args, timeout = 120000) => execFileSync(process.execPath, [path.join(SKILL, 'tools', name), ...args], {
  cwd: SKILL, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout,
});
// Runs a tool that is expected to fail and returns what it printed.
const toolFails = (name, args) => {
  try { tool(name, args); return null; } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); }
};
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
// one that prep writes. It lands in calls/_selftest, which the rep can open to see a sample page.
const CALL = path.join(SKILL, 'calls', '_selftest');
const AUD = path.join(CALL, 'audit');
fs.mkdirSync(AUD, { recursive: true });
let SAMPLE = null;
try {
  for (const f of ['cues.json', 'call.json']) fs.copyFileSync(path.join(SKILL, 'test', 'sample-call', f), path.join(CALL, f));
  SAMPLE = readJson(path.join(SKILL, 'test', 'sample-page.json'));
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

const PAGE = path.join(AUD, 'page.json');
writeJson(PAGE, SAMPLE);
let gated = false;
try {
  const out = tool('gate.mjs', [CALL, PAGE]);
  const P = readJson(PAGE);
  const at = P.went_well?.[0]?.evidence?.at;
  if (!out.includes('GATE PASSED')) fail('the gate, on a good page', 'it did not pass: ' + firstLine(out));
  else if (at !== '1:25') fail('the gate, on a good page', 'it passed but timed the first quote at ' + at + ', expected 1:25');
  else { gated = true; ok('the gate, on a good page', 'passed, and timed every quote from the recording'); }
} catch (e) {
  fail('the gate, on a good page', 'it failed a page it should pass: ' + firstLine(e.stdout || e.stderr || e.message));
}

// The gate is what stops an audit from putting words in a rep's mouth, so it has to be seen saying no.
const controls = [
  ['a quote nobody said', (p) => { p.went_well[0].evidence.quote = 'You rank number one everywhere on your map.'; },
    'not in the transcript word for word'],
  ['a made up price', (p) => { p.to_change[0].next_time += ' It is $1,234 a month.'; },
    'a price that is not on the packages slide'],
  ['the wrong call length', (p) => { p.meta = 'Sample Dispensary, a made up call for the self test, 50 minutes'; },
    'the header says 50 minutes'],
];
for (const [label, spoil, expect] of controls) {
  const bad = structuredClone(SAMPLE);
  spoil(bad);
  const f = path.join(AUD, 'control.json');
  writeJson(f, bad);
  const out = toolFails('gate.mjs', [CALL, f]);
  if (out === null) fail('the gate, on ' + label, 'it let the page through. Install the skill again, see README.md.');
  else if (!out.includes(expect)) fail('the gate, on ' + label, 'it failed, but not for that reason: ' + firstLine(out));
  else ok('the gate, on ' + label, 'refused it, as it should');
}
{
  const out = toolFails('gate.mjs', ['no-such-call', PAGE]);
  if (out === null) fail('the gate, on a missing call', 'it passed a page with no call to check it against. Install the skill again, see README.md.');
  else if (!out.includes('no call folder')) fail('the gate, on a missing call', 'it failed, but not for that reason: ' + firstLine(out));
  else ok('the gate, on a missing call', 'refused it, as it should');
}

const HTML = path.join(AUD, 'audit.html');
const started = Date.now();
if (gated) {
  try {
    tool('build-page.mjs', [CALL]);
    const html = fs.existsSync(HTML) ? fs.readFileSync(HTML, 'utf8') : '';
    if (fs.statSync(HTML).mtimeMs < started - 2000) fail('building the page', 'audit.html was not rewritten');
    else if (!html.includes(SAMPLE.title)) fail('building the page', 'audit.html does not carry the call\'s title');
    else ok('building the page', path.relative(SKILL, HTML));
  } catch (e) {
    fail('building the page', 'tools/build-page.mjs stopped: ' + firstLine(e.stderr || e.message));
  }
} else {
  fail('building the page', 'skipped, because the gate did not pass the good page');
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
      const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
      // Fathom serves its video as H.264 in MP4. Chromium builds without that codec cannot grab a
      // single frame, which is the whole reason this needs Google Chrome itself.
      const h264 = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'));
      if (h264 === 'probably' || h264 === 'maybe') ok('Chrome plays Fathom\'s video', 'H.264 supported');
      else fail('Chrome plays Fathom\'s video', 'this browser cannot play H.264. Point CALL_AUDIT_CHROME at Google Chrome itself.');
      if (fs.existsSync(HTML) && gated) {
        await page.goto(pathToFileURL(HTML).href);
        const h1 = (await page.textContent('h1') || '').trim();
        const rows = await page.locator('table tr').count();
        if (h1 === SAMPLE.title && rows === 28) {
          await page.screenshot({ path: path.join(AUD, 'audit.png'), fullPage: false });
          ok('the page in Chrome', 'opens, with the title and all 28 lines');
        } else {
          fail('the page in Chrome', 'it opened but showed ' + rows + ' lines and the title "' + h1 + '"');
        }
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
try {
  ok('fathom.video', 'reachable (it answered ' + (await reach('https://fathom.video/')) + ')');
} catch (e) {
  warn('fathom.video', 'could not be reached (' + firstLine(e.code || e.message) + '). An audit needs it, so '
    + 'check the internet connection or a firewall before the first one.');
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
    } else {
      fail('a real recording', 'fetched ' + (C.paragraphs || 0) + ' paragraphs, ' + (C.video_seconds || 0)
        + ' seconds of video and ' + (C.frames || 0) + ' frames. Check the link opens in your own browser.');
    }
  } catch (e) {
    fail('a real recording', 'could not be fetched: ' + firstLine(e.stderr || e.stdout || e.message));
  }
}

process.exitCode = verdict();
