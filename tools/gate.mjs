// The gate. Nothing becomes a finished audit page until this passes.
//
// Two jobs:
//   1. Every quote on the page is in the recording's own transcript, word for word, and is timed
//      from it. A quote that cannot be found is a FAIL, never a warning. The whole value of an
//      audit is that the rep can check it, and a quote they did not say destroys that in one line.
//   2. Nothing that belongs to the owner's copy of the standard reaches the page.
//
// usage: node tools/gate.mjs <callDir> <page.json>
import fs from 'node:fs';
import path from 'node:path';
import { wordIndex, findQuote, mmss, readJson, callDir, skillPath, normWords } from './lib.mjs';

const [ARG_CALL, ARG_PAGE] = process.argv.slice(2);
if (!ARG_CALL || !ARG_PAGE) { console.error('usage: node tools/gate.mjs <call name or folder> <page.json>'); process.exit(1); }
const CALL = callDir(ARG_CALL);
const PAGE = skillPath(ARG_PAGE);

const page = readJson(PAGE);
const cues = path.join(CALL, 'cues.json');
const hasCues = fs.existsSync(cues);
const TXT = path.join(CALL, 'transcript.txt');
// A gate that cannot see the call has nothing to check a quote against, so it must not pass. A call
// folder named wrong, or looked for from the wrong place, lands here.
if (!hasCues && !fs.existsSync(TXT)) {
  console.log('FAIL: no call folder with a transcript at ' + CALL);
  console.log('');
  console.log('GATE FAILED with 1 problem. Nothing was written.');
  process.exit(1);
}
const W = hasCues ? wordIndex(cues) : null;
// Without the recording's timing data a quote is still checked word for word against the transcript
// file. It just cannot be timed.
const TW = hasCues ? null : normWords(fs.readFileSync(TXT, 'utf8')).map((w) => ({ w, t: 0 }));

// The recording's two clocks, as prep classified them (clockOf in lib.mjs). When the start was
// trimmed, every quote also gets its place in the video, because that is the clock a rep scrubs.
const CJ = path.join(CALL, 'call.json');
const CALLINFO = fs.existsSync(CJ) ? readJson(CJ) : {};
const OFFSET = CALLINFO.clock === 'front_trim' ? Number(CALLINFO.video_starts_at_transcript_second) || 0 : 0;

const fails = [];
const warns = [];
const notes = [];

// ---------------------------------------------------------------- 1. quotes
let checked = 0; let timed = 0;
const walkQuotes = (v, p) => {
  if (Array.isArray(v)) return v.forEach((x, i) => walkQuotes(x, p + '[' + i + ']'));
  if (v && typeof v === 'object') {
    if (typeof v.quote === 'string' && v.quote.trim()) {
      checked++;
      if (!hasCues) {
        if (findQuote(TW, v.quote) === null) fails.push(p + ': this quote is not in the transcript word for word: "' + v.quote.slice(0, 90) + '"');
        else warns.push(p + ': found in the transcript, but this call has no timing data, so it carries no time');
      }
      else {
        const t = findQuote(W, v.quote);
        if (t === null) fails.push(p + ': this quote is not in the transcript word for word: "' + v.quote.slice(0, 90) + '"');
        else {
          timed++; v.at = mmss(t);
          if (OFFSET) v.at_video = mmss(Math.max(0, t - OFFSET)); else delete v.at_video;
        }
      }
    }
    for (const k of Object.keys(v)) if (k !== 'quote') walkQuotes(v[k], p + '.' + k);
  }
};
walkQuotes(page, 'page');
notes.push(checked + ' quotes on the page, ' + timed + ' found and timed against the recording.');
// Written by the gate, not the page's author, so it is the same on every trimmed call and cannot be
// forgotten.
if (CALLINFO.clock === 'front_trim') {
  const m = Math.round(OFFSET / 60);
  page.clock_note = 'The first ' + m + ' minutes of this recording were trimmed after it was transcribed, '
    + 'so a line plays ' + m + ' minutes earlier in the video than its transcript time. Each quote shows both.';
  notes.push('the start of this recording was trimmed: every quote carries its video time as well.');
} else if (CALLINFO.clock === 'edited') {
  page.clock_note = 'This recording was edited after it was transcribed, so a quote time may not match where '
    + 'it plays in the video. Search the transcript for the words instead.';
  notes.push('the recording was edited after it was transcribed: quote times are the transcript times.');
} else delete page.clock_note;

// ---------------------------------------------------------------- 2. what must never appear
// Only what a rep will actually READ. Not the JSON keys, which carry scorecard ids on purpose, and
// not the "at" times this gate itself just wrote from the recording. Checking the raw JSON instead
// fails on the page's own structure, which is a check that cries wolf and gets switched off.
// Quotes are left out too. Every quote on this page was already checked word for word against the
// recording in step 1, so it is provably what somebody said, and the rules below are about what the
// audit AUTHORS. Checking them would fail a page for a prospect saying "my business partner", or
// for the rep's own misquoted price, which is the single most useful thing this page can report.
const PROSE = [];
const SAID = new Set(['at', 'at_video', 'quote']);
const collect = (v, key) => {
  if (typeof v === 'string') { if (!SAID.has(key)) PROSE.push(v); return; }
  if (Array.isArray(v)) return v.forEach((x) => collect(x, key));
  if (v && typeof v === 'object') for (const k of Object.keys(v)) collect(v[k], k);
};
collect(page, '');
const visible = PROSE.join('\n');
const MONEY_RE = /[$£€]\s?\d|\b\d,\d{3}\b/;
const BANNED = [
  ['a ruling, which is owner material', /\bruling/i],
  ['a scorecard or move id, which reads as internal', /\b[SMRQ]\d\d\b/],
  ['how often the owner does it on his own calls', /\b\d+ of (his |the )?(7|seven)\b|James[’']s (own )?calls|on his own calls|owner target/i],
  ['audit mechanics', /provisional|skeptic|second reader|settled by hand|adjudicat/i],
  ['wording that speaks for the whole team', /whole team|for the team|team is starting/i],
  // A figure off the packages slide is allowed here: the prospect saw it, the pack prints it, and an
  // audit that cannot name it cannot tell a rep they quoted the wrong one. Any OTHER figure in
  // authored prose still fails, because the audit has no business inventing a price.
  ['a price that is not on the packages slide', MONEY_RE],
  ['the banned word', /\bpartner/i],
  ['an em or en dash', /[–—]/],
  ['a clock time typed into prose instead of taken from the recording', /\b\d{1,2}:\d{2}\b(?![^"]*"\s*:)/],
];
// The approved price card's figures, from the packages slide. Kept in step with the pack's own list
// in build-rep-standard.mjs; if the slide changes, both change.
const CARD = ['$2,500', '$4,200', '$6,500', '$3,200', '$1,500', '$450', '$200']
  .sort((a, b) => b.length - a.length);
const allowCard = (s) => CARD.reduce((a, f) => a.split(f).join('[card price]'), s);
for (const [name, re] of BANNED) {
  const hay = re === MONEY_RE ? allowCard(visible) : visible;
  const m = hay.match(re);
  if (m) fails.push(name + ': ' + JSON.stringify(hay.slice(Math.max(0, m.index - 70), m.index + 70)));
}

// ---------------------------------------------------------------- 2b. the length in the header
// Whoever writes the page types the header line, so its length is checked against the recording the
// same way a quote is. A page once said 50 minutes for a recording that plays 33, and nothing caught
// it. A transcript-only call has no recording length, so there is nothing to check it against.
if (typeof page.meta === 'string') {
  const secs = Number(CALLINFO.video_seconds) || 0;
  const said = page.meta.match(/\b(\d+)\s*min(?:ute)?s?\b/i);
  if (secs && said && Math.abs(Number(said[1]) - Math.round(secs / 60)) > 2) {
    fails.push('the header says ' + said[1] + ' minutes but the recording is ' + Math.round(secs / 60)
      + ' minutes. Take the length from call.json (video_seconds), do not type it.');
  }
}

// ---------------------------------------------------------------- 3. shape
if (!page.scores || Object.keys(page.scores).length !== 28) {
  fails.push('the page must carry all 28 scorecard lines, it carries '
    + (page.scores ? Object.keys(page.scores).length : 0));
}
for (const [id, v] of Object.entries(page.scores || {})) {
  if (![0, 1, 2].includes(v.score) && v.score !== null) fails.push(id + ': score is ' + v.score + ', must be 0, 1, 2 or null');
  if (v.score === null && !v.ask_james) fails.push(id + ': unscored lines must say why, with ask_james');
}
const unsettled = Object.values(page.scores || {}).filter((v) => v.score === null).length;
if (unsettled) notes.push(unsettled + ' lines could not be settled from the recording and are marked for James.');

// ---------------------------------------------------------------- report
for (const n of notes) console.log('note: ' + n);
for (const w of warns) console.log('WARN: ' + w);
for (const f of fails) console.log('FAIL: ' + f);
console.log('');
if (fails.length) {
  console.log('GATE FAILED with ' + fails.length + ' problem' + (fails.length === 1 ? '' : 's') + '. Nothing was written.');
  process.exit(1);
}
fs.writeFileSync(PAGE, JSON.stringify(page, null, 1));
console.log('GATE PASSED. ' + timed + ' quotes timed from the recording, ' + warns.length + ' warnings.');
