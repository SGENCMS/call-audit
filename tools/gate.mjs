// The gate. Nothing becomes a finished audit page until this passes.
//
// Two jobs:
//   1. Every quote on the page is in the recording's own transcript, word for word, and is timed
//      from it. A quote that cannot be found is a FAIL, never a warning. The whole value of an
//      audit is that the rep can check it, and a quote they did not say destroys that in one line.
//   2. Nothing that belongs to the owner's copy of the standard reaches the page.
// Around them it checks the page is whole: all 28 lines, exactly three things to start with, and every
// still it names on disk, with at least three when there is a recording to take them from.
//
// When it passes it rewrites page.json with every quote's time, and leaves a receipt (audit/gate-pass.json)
// holding a fingerprint of that exact text. tools/build-page.mjs builds nothing that does not match it.
//
// usage: node tools/gate.mjs <callDir> <page.json>
import fs from 'node:fs';
import path from 'node:path';
import {
  wordIndex, findQuote, mmss, readJson, callDir, skillPath, normWords, SKILL, stillName, callArg,
  readCall, trimSpan, lastStill, maskShare, gatePassFile, fingerprint,
} from './lib.mjs';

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
const CALLINFO = readCall(CALL);
const OFFSET = CALLINFO.clock === 'front_trim' ? Number(CALLINFO.video_starts_at_transcript_second) || 0 : 0;
const VIDEO = Number(CALLINFO.video_seconds) || 0;
// Everything printed below that echoes the page goes through this, so a recording link written into the
// page is never printed, with or without its https:// in front.
const MASK = maskShare(CALLINFO.share);
// A quote's place on the video clock, in whole seconds, written as t_video so the page can open the
// recording right there. Only where the two clocks are known to line up: after a trimmed start the trim
// is taken off, and when they agree it is the transcript second. On a recording edited anywhere else,
// or one whose length could not be read, there is no place to give, so none is written. Nor is one given
// for a moment outside the video as it plays today (in a trimmed start, or past the end of a recording
// whose transcript ran on), because a link there would open the wrong moment. The tiny amount added
// before rounding down keeps a sum like 340.4 minus 100.4 (239.99999999999997) from landing a second early.
const EPS = 1e-6;
const rawVideo = (t) => (CALLINFO.clock === 'front_trim' ? t - OFFSET : CALLINFO.clock === 'agree' ? t : null);
const videoSecond = (t) => {
  const raw = rawVideo(t);
  if (raw === null || raw < -1 || (VIDEO && raw >= VIDEO)) return null;
  return Math.max(0, Math.floor(raw + EPS));
};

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
        // No timing data, so any time already on the quote is left over from somewhere else.
        delete v.at; delete v.at_video; delete v.t_video;
        if (findQuote(TW, v.quote) === null) fails.push(p + ': this quote is not in the transcript word for word: "' + MASK(v.quote.slice(0, 90)) + '"');
        else warns.push(p + ': found in the transcript, but this call has no timing data, so it carries no time');
      }
      else {
        const t = findQuote(W, v.quote);
        if (t === null) fails.push(p + ': this quote is not in the transcript word for word: "' + MASK(v.quote.slice(0, 90)) + '"');
        else {
          timed++; v.at = mmss(t);
          const raw = rawVideo(t);
          // A quote from the part trimmed off the start has no place in the video at all.
          if (OFFSET && raw >= -1) v.at_video = mmss(Math.max(0, raw + EPS)); else delete v.at_video;
          const tv = videoSecond(t);
          if (tv === null) delete v.t_video; else v.t_video = tv;
          if (raw !== null && tv === null) {
            warns.push(p + ': plays ' + (raw < -1 ? 'in the part trimmed off the start of the video' : 'after the end of the video')
              + ' as it is today, so its time is not a link');
          }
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
  // Said to the second (trimSpan in lib.mjs), so a rep counting back from a transcript time lands on it.
  const m = trimSpan(OFFSET);
  page.clock_note = 'The first ' + m + ' of this recording were trimmed after it was transcribed, '
    + 'so a line plays ' + m + ' earlier in the video than its transcript time. Each quote shows both.';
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
const SAID = new Set(['at', 'at_video', 't_video', 'quote']);
const collect = (v, key) => {
  if (typeof v === 'string') { if (!SAID.has(key)) PROSE.push(v); return; }
  if (Array.isArray(v)) return v.forEach((x) => collect(x, key));
  if (v && typeof v === 'object') for (const k of Object.keys(v)) collect(v[k], k);
};
collect(page, '');
const visible = PROSE.join('\n');
// Money, and numbers written with a comma, are checked once the card's own prices are set aside.
const MONEY_RE = /[$£€]\s?\d/;
// Any number of digit groups (2,000, 12,000, 1,250,000), but not one right after a currency sign, which
// the money check already reports.
const COMMA_RE = /(?<![$£€]\s?)\b\d{1,3}(?:,\d{3})+\b/;
const BANNED = [
  ['a ruling, which is owner material', /\bruling/i],
  ['a scorecard or move id, which reads as internal', /\b[SMRQ]\d\d\b/],
  ['how often the owner does it on his own calls', /\b\d+ of (his |the )?(7|seven)\b|James[’']s (own )?calls|on his own calls|owner target/i],
  ['audit mechanics', /provisional|skeptic|second reader|settled by hand|adjudicat/i],
  ['wording that speaks for the whole team', /whole team|for the team|team is starting/i],
  // A figure off the packages slide is allowed here: the prospect saw it, the pack prints it, and an
  // audit that cannot name it cannot tell a rep they quoted the wrong one. Any OTHER figure in
  // authored prose still fails, because the audit has no business inventing a price.
  ['a money figure that is not on the packages slide (write a card price exactly as printed, for example $4,200)', MONEY_RE],
  ['a number written with a comma (write 1500, or the number in words)', COMMA_RE],
  ['the banned word', /\bpartner/i],
  ['an em or en dash', /[–—]/],
  ['a hyphen used as a dash', / - |--/],
  ['a clock time typed into prose (leave recording times to the gate, and write a meeting time in words)', /\b\d{1,2}:\d{2}\b(?![^"]*"\s*:)/],
  // The page links the recording itself, from call.json. Written into the prose it would show as text,
  // and the gate would write it into page.json.
  ['a web address, which the page links for itself', /https?:\/\/|\bwww\.|fathom\.video/i],
  ['an email address', /[a-z0-9._-]+@[a-z0-9-]+\.[a-z]{2,}/i],
];
// The approved price card's figures, from the packages slide. Kept in step with the pack's own list
// in build-rep-standard.mjs; if the slide changes, both change.
const CARD = ['$2,500', '$4,200', '$6,500', '$3,200', '$1,500', '$450', '$200']
  .sort((a, b) => b.length - a.length);
const allowCard = (s) => CARD.reduce((a, f) => a.split(f).join('[card price]'), s);
for (const [name, re] of BANNED) {
  const hay = re === MONEY_RE || re === COMMA_RE ? allowCard(visible) : visible;
  const m = hay.match(re);
  if (m) fails.push(name + ': ' + JSON.stringify(MASK(hay.slice(Math.max(0, m.index - 70), m.index + 70))));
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
      + ' minutes. Take the length from call.json: video_seconds divided by 60, rounded. Do not type it.');
  }
}

// ---------------------------------------------------------------- 3. shape
if (!page.scores || Object.keys(page.scores).length !== 28) {
  fails.push('the page must carry all 28 scorecard lines, it carries '
    + (page.scores ? Object.keys(page.scores).length : 0));
}
// The page draws the lines in the standard's order, under its stages, so a line the standard does not
// have would never be shown and the line it was meant to be would be missing.
const LINES = readJson(path.join(SKILL, 'standard', 'standard.rep.json')).scorecard.map((c) => c.id);
for (const [id, v] of Object.entries(page.scores || {})) {
  if (!LINES.includes(id)) fails.push(id + ': not a line in the standard, whose lines run ' + LINES[0] + ' to ' + LINES.at(-1));
  if (![0, 1, 2].includes(v.score) && v.score !== null) fails.push(id + ': score is ' + v.score + ', must be 0, 1, 2 or null');
  if (v.score === null && !v.ask_james) fails.push(id + ': unscored lines must say why, with ask_james');
}
// Evidence is drawn as one quote under its item or its line. Anything else, a list of quotes or a plain
// sentence, would get through the quote check above and then never be shown, so it is refused here.
const checkEvidence = (v, p) => {
  if (Array.isArray(v)) return v.forEach((x, i) => checkEvidence(x, p + '[' + i + ']'));
  if (!v || typeof v !== 'object') return;
  for (const k of Object.keys(v)) {
    if (k !== 'evidence') { checkEvidence(v[k], p + '.' + k); continue; }
    const e = v[k];
    if (e == null) continue;
    if (typeof e !== 'object' || Array.isArray(e) || typeof e.quote !== 'string' || !e.quote.trim()) {
      fails.push(p + '.evidence: evidence must be { "quote": "exact words" }, one quote each. Put a plain statement in the reason and leave evidence out');
    }
  }
};
checkEvidence(page, 'page');
const unsettled = Object.values(page.scores || {}).filter((v) => v.score === null).length;
if (unsettled) notes.push(unsettled + ' lines could not be settled from the recording and are marked for James.');

// The three things the rep starts with, right under the score. Exactly three: one is not a plan and six
// is a list nobody acts on.
const words = (s) => typeof s === 'string' && s.trim() !== '';
if (!Array.isArray(page.start_with) || page.start_with.length !== 3) {
  fails.push('start_with must hold exactly 3 items, each a headline and a text, it holds '
    + (Array.isArray(page.start_with) ? page.start_with.length : 0));
} else {
  page.start_with.forEach((s, i) => {
    if (!s || !words(s.headline) || !words(s.text)) fails.push('start_with[' + i + ']: needs a headline and a text');
  });
}
// What has to be known before the next meeting. Only when one was booked, and then it says something.
if (page.next_meeting != null) {
  const nm = page.next_meeting;
  if (typeof nm !== 'object' || Array.isArray(nm)) fails.push('next_meeting must be an object with items, or left out when no meeting was booked');
  else {
    if (!Array.isArray(nm.items) || !nm.items.length || !nm.items.every(words)) {
      fails.push('next_meeting.items must list what needs to be known before the next meeting, with no empty item');
    }
    if (nm.title !== undefined && !words(nm.title)) fails.push('next_meeting.title must be words, or left out to read "Before your next meeting"');
    if (nm.intro !== undefined && !words(nm.intro)) fails.push('next_meeting.intro must be words, or left out');
  }
}

// ---------------------------------------------------------------- 4. the stills
// A still shows what was on screen at a moment that matters, under the item it belongs to. It names its
// second on the VIDEO clock, the clock frames/ and tools/stills.mjs name their files by, and its file has
// to be on disk, because the page is built from the file. Only a went_well, to_change or questions item
// is drawn with a still, so one anywhere else would never be shown.
const HOME = /^page\.(went_well|to_change|questions)\[\d+\]\.still$/;
const HAS_SHARE = typeof CALLINFO.share === 'string' && CALLINFO.share.trim() !== '';
const LAST = lastStill(VIDEO);
const grab = (secs) => 'node tools/stills.mjs ' + callArg(CALL) + ' ' + secs.join(' ');
const stills = [];
const findStills = (v, p) => {
  if (Array.isArray(v)) return v.forEach((x, i) => findStills(x, p + '[' + i + ']'));
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) {
      if (k === 'still') stills.push([p + '.still', v[k]]);
      else findStills(v[k], p + '.' + k);
    }
  }
};
findStills(page, 'page');
let placed = 0;
const moments = new Set();
let sharp = null;
for (const [p, st] of stills) {
  if (!HOME.test(p)) { fails.push(p + ': a still can only sit on a went_well, to_change or questions item, so this one would never be shown'); continue; }
  placed++;
  if (!st || typeof st !== 'object' || Array.isArray(st)) { fails.push(p + ': a still is an object with a video_second and a caption'); continue; }
  const sec = st.video_second;
  // The last whole second or two cannot be taken (lastStill in lib.mjs), so they are not offered.
  if (!Number.isInteger(sec) || sec < 0 || sec > LAST) {
    fails.push(p + ': video_second must be a whole second on the video clock, from 0 to '
      + (VIDEO ? LAST + ', the last second a still can be taken at' : 'the end of the recording') + ', it is ' + JSON.stringify(sec));
    continue;
  }
  moments.add(sec);
  if (!words(st.caption)) fails.push(p + ': a still needs a caption saying what is on screen and how it bears on what was said');
  if (st.small !== undefined && typeof st.small !== 'boolean') fails.push(p + ': small must be true or false');
  const file = path.join(CALL, 'stills', stillName(sec));
  const there = fs.existsSync(file);
  // Every still on disk is opened, cropped or not. A grab that drew nothing leaves an empty file, which
  // would otherwise pass here and then stop the build with a message that names no still.
  let W = 1280; let H = 720;
  if (there) {
    let readable = false;
    try {
      sharp = sharp || (await import('sharp')).default;
      const m = await sharp(file).metadata();
      if (m.width > 0 && m.height > 0) { W = m.width; H = m.height; readable = true; }
    } catch { /* reported just below */ }
    if (!readable) fails.push(p + ': stills/' + stillName(sec) + ' is empty or damaged. Take it again with: ' + grab([sec]));
  }
  if (st.crop !== undefined) {
    // Checked against the still itself when it is on disk, which for a Fathom recording is 1280 by 720.
    const c = st.crop;
    const whole = c && typeof c === 'object' && ['left', 'top', 'width', 'height'].every((k) => Number.isInteger(c[k]));
    if (!whole || c.left < 0 || c.top < 0 || c.width < 1 || c.height < 1 || c.left + c.width > W || c.top + c.height > H) {
      fails.push(p + ': crop must be whole pixels inside the ' + W + ' by ' + H + ' still (left and top from 0, left plus width at most '
        + W + ', top plus height at most ' + H + '), it is ' + JSON.stringify(c));
    }
  }
  if (!there) fails.push(p + ': there is no still file stills/' + stillName(sec) + '. Grab it with: ' + grab([sec]));
}
// With a recording to take them from, a page shows what was on screen where it matters. Without one
// (a transcript file, or no link) there is nothing to take a still from, so none is asked for.
// Three different moments: one moment shown three times does not count as three.
if (HAS_SHARE && VIDEO && moments.size < 3) {
  fails.push('this call has a recording, so the page needs at least 3 stills, of 3 different moments; it carries '
    + placed + ' still' + (placed === 1 ? '' : 's') + ' of ' + moments.size + ' moment' + (moments.size === 1 ? '' : 's')
    + '. Pick the moments where what was on screen matters and grab them with: ' + grab(['<video second>', '...']));
}
if (placed) notes.push(placed + ' still' + (placed === 1 ? '' : 's') + ' on the page.');

// ---------------------------------------------------------------- report
// The receipt is only ever for the call's own audit/page.json, the file the builder reads, so passing
// some other copy of a page never clears a build.
const RECEIPT = gatePassFile(CALL);
const CALL_PAGE = path.resolve(PAGE) === path.resolve(CALL, 'audit', 'page.json');
if (!CALL_PAGE) notes.push('this is not ' + path.join(path.basename(CALL), 'audit', 'page.json') + ', so the builder will not build from it until that file passes.');
for (const n of notes) console.log('note: ' + MASK(n));
for (const w of warns) console.log('WARN: ' + MASK(w));
for (const f of fails) console.log('FAIL: ' + MASK(f));
console.log('');
if (fails.length) {
  // A failed run takes back the last receipt, so an older pass cannot be built from by mistake.
  if (CALL_PAGE && fs.existsSync(RECEIPT)) fs.writeFileSync(RECEIPT, JSON.stringify({ page: 'audit/page.json', fingerprint: null, failed: new Date().toISOString() }, null, 1));
  console.log('GATE FAILED with ' + fails.length + ' problem' + (fails.length === 1 ? '' : 's') + '. Nothing was written.');
  process.exit(1);
}
const TEXT = JSON.stringify(page, null, 1);
fs.writeFileSync(PAGE, TEXT);
if (CALL_PAGE) fs.writeFileSync(RECEIPT, JSON.stringify({ page: 'audit/page.json', fingerprint: fingerprint(TEXT), passed: new Date().toISOString() }, null, 1));
console.log('GATE PASSED. ' + timed + ' quotes timed from the recording, ' + warns.length + ' warnings.');
