// Checks this machine can run an audit, and says plainly what to do about anything missing.
// Run it once after installing, and again any time something stops working.
// usage: node tools/doctor.mjs
import fs from 'node:fs';
import path from 'node:path';
import { SKILL, findChrome } from './lib.mjs';

const rows = [];
const ok = (what, detail) => rows.push(['ok  ', what, detail]);
const bad = (what, fix) => rows.push(['MISS', what, fix]);

// 20.9 because sharp 0.35 will not install below it, and playwright needs 20. The check has to match
// what the packages need, or a rep gets a green line here and a broken install a minute later.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major > 20 || (major === 20 && minor >= 9)) ok('Node ' + process.versions.node, 'good, 20.9 or newer is what this needs');
else bad('Node ' + process.versions.node, 'too old. Install the LTS version from nodejs.org and run this again.');

const chrome = findChrome();
if (chrome) ok('Google Chrome', chrome);
else bad('Google Chrome', 'Install Chrome, or set CALL_AUDIT_CHROME to the full path of chrome.exe. '
  + 'A recording will not play without it.');

for (const dep of ['playwright', 'sharp']) {
  try {
    await import(dep);
    ok(dep, 'installed');
  } catch {
    bad(dep, 'run "npm install" inside this folder');
  }
}

const std = path.join(SKILL, 'standard', 'standard.rep.json');
if (fs.existsSync(std)) {
  const S = JSON.parse(fs.readFileSync(std, 'utf8'));
  const moves = S.stages.reduce((a, s) => a + s.moves.length, 0);
  ok('the standard', S.stages.length + ' stages, ' + moves + ' moves, ' + S.scorecard.length + ' scorecard lines');
} else {
  bad('the standard', 'standard/standard.rep.json is missing. Install the skill again, see README.md.');
}

const w = Math.max(...rows.map((r) => r[1].length));
for (const [s, what, detail] of rows) console.log(s + '  ' + what.padEnd(w) + '  ' + detail);
const missing = rows.filter((r) => r[0] === 'MISS').length;
console.log('');
console.log(missing ? missing + ' thing' + (missing === 1 ? '' : 's') + ' to fix before this will run.'
  : 'Ready. Run an audit with: /call-audit <your recording link>');
process.exit(missing ? 1 : 0);
