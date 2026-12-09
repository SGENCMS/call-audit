// The gate. Nothing becomes a finished audit page until this passes.
//
// Two jobs:
//   1. Every quote on the page is in the recording's own transcript, word for word, and is timed
//      from it. A quote that cannot be found is a FAIL, never a warning. The whole value of an
//      audit is that the rep can check it, and a quote they did not say destroys that in one line.
//      Words said more than once need the page to say which time it means ("near"), or a link could
//      open the wrong one.
//   2. Nothing that belongs to the owner's copy of the standard reaches the page.
// Around them it checks the page is whole: all 28 lines, exactly three things to start with, every item
// in a shape the builder draws (its blocks, its moments, its tables, its questions), and every still
// and strip it names on disk, with at least three moments shown when there is a recording to take them from.
//
// When it passes it rewrites page.json with every quote's time, and leaves a receipt (audit/gate-pass.json)
// holding a fingerprint of that exact text. tools/build-page.mjs builds nothing that does not match it.
//
// usage: node tools/gate.mjs <callDir> <page.json>
import fs from 'node:fs';
import path from 'node:path';
import {
  wordIndex, findQuote, findQuotes, mmss, readJson, readJsonOrStop, callDir, skillPath, normWords, SKILL, stillName, callArg,
  readCall, trimSpan, lastStill, maskShare, gatePassFile, fingerprint,
} from './lib.mjs';

const [ARG_CALL, ARG_PAGE] = process.argv.slice(2);
if (!ARG_CALL || !ARG_PAGE) { console.error('usage: node tools/gate.mjs <call name or folder> <page.json>'); process.exit(1); }
const CALL = callDir(ARG_CALL);
const PAGE = skillPath(ARG_PAGE);

// A damaged page.json is reported by where it stopped, never by what it holds, which could be the link.
const page = readJsonOrStop(PAGE, path.basename(PAGE));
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
const HAS_SHARE = typeof CALLINFO.share === 'string' && CALLINFO.share.trim() !== '';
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
const words = (s) => typeof s === 'string' && s.trim() !== '';
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------- 1. quotes
// Words said more than once are timed from the time the page means: "near", a whole second on the
// TRANSCRIPT clock (the clock transcript.txt shows), picks the one closest to it, and none within a minute
// of it is a FAIL. Without a near the gate cannot know which time is meant, so it lists them all and fails.
// Words said once ignore near.
let checked = 0; let timed = 0;
const NEAR = 60;
const tsecs = (all) => all.map((t) => { const s = Math.floor(t + EPS); return s + ' (' + mmss(s) + ')'; }).join(', ');
const walkQuotes = (v, p) => {
  if (Array.isArray(v)) return v.forEach((x, i) => walkQuotes(x, p + '[' + i + ']'));
  if (v && typeof v === 'object') {
    if (typeof v.quote === 'string' && v.quote.trim()) {
      checked++;
      const said = '"' + MASK(v.quote.slice(0, 90)) + '"';
      const near = v.near;
      const nearOk = near === undefined || (Number.isInteger(near) && near >= 0);
      if (!nearOk) fails.push(p + '.near: must be a whole second on the TRANSCRIPT clock, for example 512 for a line transcript.txt shows at 8:32, it is ' + MASK(JSON.stringify(near)));
      if (!hasCues) {
        // No timing data, so any time already on the quote is left over from somewhere else, and near
        // cannot pick one time from another.
        delete v.at; delete v.at_video; delete v.t_video;
        if (findQuote(TW, v.quote) === null) fails.push(p + ': this quote is not in the transcript word for word: ' + said);
        else warns.push(p + ': found in the transcript, but this call has no timing data, so it carries no time');
      }
      else {
        const all = findQuotes(W, v.quote);
        let t = null;
        if (!all.length) fails.push(p + ': this quote is not in the transcript word for word: ' + said);
        else if (all.length === 1) t = all[0];
        else if (near === undefined) {
          fails.push(p + ': these words were said ' + all.length + ' times, at transcript seconds ' + tsecs(all)
            + '. Add "near" with the transcript second of the one you mean: ' + said);
        } else if (nearOk) {
          const best = all.reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a));
          // Two times about as close to near as each other: which one is meant cannot be told, so the gate
          // asks rather than quietly taking the earlier one.
          const close = all.filter((x) => Math.abs(Math.abs(x - near) - Math.abs(best - near)) < 1);
          if (Math.abs(best - near) > NEAR) {
            fails.push(p + ': near is ' + near + ', but none of the ' + all.length + ' times these words were said is within '
              + NEAR + ' seconds of it. They were said at transcript seconds ' + tsecs(all) + ': ' + said);
          } else if (close.length > 1) {
            fails.push(p + ': near is ' + near + ', and these words were said about as close to it at transcript seconds ' + tsecs(close)
              + '. Give the second of the one you mean: ' + said);
          } else t = best;
        }
        if (t === null) { delete v.at; delete v.at_video; delete v.t_video; }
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
    + 'so a line plays ' + m + ' earlier in the video than its transcript time. Every time on this page is its place in the video as it plays today.';
  notes.push('the start of this recording was trimmed: every time on the page is its place in the video, and each quote keeps its transcript time as the link\'s title.');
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
// Everything else is read, however deep it sits: a paragraph, a moment's note, a table's cells, a fold's
// label, a caption, a picture's alt text, the headings.
const PROSE = [];
// Not read as prose: the times the gate writes, the quotes it checked, and the id of a move from the
// standard, which the page never shows (it prints that move's own example line instead).
const SAID = new Set(['at', 'at_video', 't_video', 'quote', 'move']);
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
const STD = readJson(path.join(SKILL, 'standard', 'standard.rep.json'));
const LINES = STD.scorecard.map((c) => c.id);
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
if (!Array.isArray(page.start_with) || page.start_with.length !== 3) {
  fails.push('start_with must hold exactly 3 items, each a headline and a text, it holds '
    + (Array.isArray(page.start_with) ? page.start_with.length : 0));
} else {
  page.start_with.forEach((s, i) => {
    if (!s || !words(s.headline) || !words(s.text)) fails.push('start_with[' + i + ']: needs a headline and a text');
  });
}
if (page.start_with_after !== undefined && !words(page.start_with_after)) fails.push('start_with_after must be one line of words, or left out');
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
// The lists at the end of the page. Each line is something to act on, so none is empty, and neither list
// runs so long that nobody acts on any of it.
for (const [k, most] of [['checklist', 12], ['ask_james', 10]]) {
  const v = page[k];
  if (v === undefined) continue;
  if (!Array.isArray(v) || !v.every(words)) fails.push(k + ' must be a list of plain lines, with no empty one');
  else if (v.length > most) fails.push(k + ' holds at most ' + most + ' items, it holds ' + v.length);
}
// The section headings, and the line under each, have defaults (the approved page's own wording). A page
// may name its own: a heading in headings, and the line under it in intros, for example the habit to keep
// from its questions.
const HEADS = ['went_well', 'to_change', 'questions', 'scores', 'checklist', 'ask_james'];
for (const [field, what] of [['headings', 'heading'], ['intros', 'line under the heading']]) {
  if (page[field] === undefined) continue;
  if (!isObj(page[field])) fails.push(field + ' must be an object such as { "questions": "..." }, or left out for the defaults');
  else {
    for (const [k, v] of Object.entries(page[field])) {
      if (!HEADS.includes(k)) fails.push(field + '.' + k + ': not a section the page has. The sections are ' + HEADS.join(', '));
      else if (!words(v)) fails.push(field + '.' + k + ': must be words, or left out for the default ' + what);
    }
  }
}

// ---------------------------------------------------------------- 3b. items told in blocks
// An item tells its point in blocks: what happened, the moments that show it (each with who said it), what
// was on screen, a table where numbers matter, what it cost and what to say next time. Each block is checked
// for the shape the builder draws, because anything else would get through the wording checks above and
// then never be shown. The older simple fields (why, evidence, next_time, still) still pass, so a page
// written before blocks still builds, but one item never mixes the two.
//
// Who said it. "you" is always the rep. Anybody else is one of the first names in people.
const NAME = /^\p{L}[\p{L}'’.]*(?:-\p{L}[\p{L}'’.]*)*(?: \p{L}[\p{L}'’.]*(?:-\p{L}[\p{L}'’.]*)*)?$/u;
const PEOPLE = [];
if (page.people !== undefined) {
  const ps = page.people;
  const fine = Array.isArray(ps) && ps.length > 0
    && ps.every((n) => typeof n === 'string' && n.trim().length <= 24 && NAME.test(n.trim()) && n.trim().toLowerCase() !== 'you');
  if (!fine) {
    fails.push('people must list the first names on the prospect side, for example ["Dana", "Marco"]: short names, never "you", it is '
      + MASK(JSON.stringify(ps)).slice(0, 120));
  } else {
    for (const n of ps) PEOPLE.push(n.trim());
    if (new Set(PEOPLE.map((n) => n.toLowerCase())).size !== PEOPLE.length) fails.push('people names somebody twice: ' + PEOPLE.join(', '));
  }
}
const isPerson = (w) => typeof w === 'string' && PEOPLE.some((n) => n.toLowerCase() === w.trim().toLowerCase());
let whoUsed = 0;
const checkWho = (w, p, youToo) => {
  whoUsed++;
  if (youToo && typeof w === 'string' && w.trim().toLowerCase() === 'you') return;
  if (isPerson(w)) return;
  fails.push(p + ': who said it must be ' + (youToo ? '"you" (the rep) or ' : '') + 'one of the names in people'
    + (PEOPLE.length ? ' (' + PEOPLE.join(', ') + ')' : ', and this page lists no people') + ', it is ' + MASK(JSON.stringify(w ?? null)));
};

// The moments that show a point. Words that were said: { who, quote, note }, timed by the gate in step 1.
// Something seen on the recording: { see, label, note }, at a whole second on the VIDEO clock.
const QUOTE_MOMENT = ['who', 'quote', 'note', 'near', 'at', 'at_video', 't_video'];
const SEEN_MOMENT = ['see', 'label', 'note'];
const LABELS = ['On camera', 'On screen'];
const LAST_FULL = VIDEO ? Math.floor(VIDEO) - 1 : Infinity;
const notShown = (extra, what) => extra.join(', ') + (extra.length === 1 ? ' is' : ' are') + ' not part of ' + what + ', so it would never be shown';
let quoteMoments = 0; let seenMoments = 0;
const checkMoments = (ms, p) => {
  if (!Array.isArray(ms) || !ms.length) { fails.push(p + ': ev must list at least one moment'); return 0; }
  let quotes = 0;
  ms.forEach((m, i) => {
    const mp = p + '[' + i + ']';
    if (!isObj(m)) { fails.push(mp + ': a moment is { "who", "quote", "note" } or { "see", "label", "note" }'); return; }
    const q = 'quote' in m; const s = 'see' in m;
    if (q === s) {
      fails.push(mp + ': a moment is either words that were said { "who", "quote", "note" } or something seen { "see", "label", "note" }, '
        + (q ? 'not both' : 'and this is neither'));
      return;
    }
    const extra = Object.keys(m).filter((k) => !(q ? QUOTE_MOMENT : SEEN_MOMENT).includes(k));
    if (extra.length) fails.push(mp + ': ' + notShown(extra, q ? 'a quote moment' : 'a seen moment'));
    if (q) {
      quoteMoments++; quotes++;
      if (!words(m.quote)) fails.push(mp + '.quote: must be the exact words from the transcript');
      checkWho(m.who, mp + '.who', true);
      if (m.note !== undefined && !words(m.note)) fails.push(mp + '.note: must be words, or left out');
      return;
    }
    seenMoments++;
    if (!HAS_SHARE && !VIDEO) fails.push(mp + ': this call has no recording, so nothing on it can be seen. Leave the moment out');
    else if (!Number.isInteger(m.see) || m.see < 0 || m.see > LAST_FULL) {
      fails.push(mp + '.see: must be a whole second on the VIDEO clock, from 0 to '
        + (VIDEO ? LAST_FULL + ', the last full second of the recording' : 'the end of the recording') + ', it is ' + MASK(JSON.stringify(m.see ?? null)));
    }
    if (!LABELS.includes(m.label)) fails.push(mp + '.label: must be "On camera" or "On screen", it is ' + MASK(JSON.stringify(m.label ?? null)));
    if (!words(m.note)) fails.push(mp + '.note: say what can be seen at that second');
  });
  return quotes;
};

// Pictures. One still { video_second } or a strip { strip: [seconds] } of them; files and crops are checked
// with the stills in step 4.
const FIG_ONE = ['video_second', 'crop', 'caption', 'alt', 'small'];
const FIG_STRIP = ['strip', 'crop', 'caption', 'alt'];
const figs = [];
const figPaths = new Set();
const checkFig = (f, p) => {
  figPaths.add(p);
  if (!isObj(f)) { fails.push(p + ': a fig is one still { "video_second", "caption", "alt" } or a strip { "strip": [seconds], "caption", "alt" }'); return; }
  const strip = 'strip' in f; const one = 'video_second' in f;
  if (strip === one) { fails.push(p + ': a fig is one still (video_second) or a strip of them (strip), ' + (strip ? 'not both' : 'and this is neither')); return; }
  const extra = Object.keys(f).filter((k) => !(strip ? FIG_STRIP : FIG_ONE).includes(k));
  if (extra.length) fails.push(p + ': ' + notShown(extra, strip ? 'a strip' : 'a still'));
  if (!words(f.alt)) fails.push(p + '.alt: say in words what the picture shows, for anyone who cannot see it');
  figs.push([p, f, strip]);
};

const TABLE = ['caption', 'head', 'rows', 'note'];
const checkTable = (t, p) => {
  if (!isObj(t)) { fails.push(p + ': a table is { "caption", "head": ["..."], "rows": [["..."]], "note" }'); return; }
  const extra = Object.keys(t).filter((k) => !TABLE.includes(k));
  if (extra.length) fails.push(p + ': ' + notShown(extra, 'a table'));
  for (const k of ['caption', 'note']) if (t[k] !== undefined && !words(t[k])) fails.push(p + '.' + k + ': must be words, or left out');
  const cells = (r) => Array.isArray(r) && r.length > 0 && r.every((c) => typeof c === 'string');
  if (!cells(t.head) || !t.head.some(words)) { fails.push(p + '.head: must be a list of column headings, each one words'); return; }
  if (!Array.isArray(t.rows) || !t.rows.length) { fails.push(p + '.rows: must list at least one row'); return; }
  t.rows.forEach((r, i) => {
    if (!cells(r) || r.length !== t.head.length) {
      fails.push(p + '.rows[' + i + ']: every row is a list of ' + t.head.length + ' cells, one under each heading, each one words; this one is '
        + MASK(JSON.stringify(r ?? null)).slice(0, 90));
    }
  });
};

// Lines from the standard. A say block names moves by id, and the page prints each move's own example
// line from standard.rep.json, so those words are never typed into page.json. A move the standard marks
// NOT A TARGET is an example of what not to copy, so it cannot be shown as a line to say.
const MOVES = new Map();
for (const st of STD.stages || []) for (const m of st.moves || []) MOVES.set(m.id, m);
const SAY_LINE = ['move', 'label', 'note'];
let sayLines = 0;
const checkSay = (v, p) => {
  if (!Array.isArray(v) || v.length < 1 || v.length > 5) {
    fails.push(p + ': must list 1 to 5 lines from the standard, each { "move": "M55", "label": "Semi-exclusivity" }; it '
      + (Array.isArray(v) ? 'lists ' + v.length : 'is not a list'));
    return;
  }
  v.forEach((e, i) => {
    const ep = p + '[' + i + ']';
    if (!isObj(e)) { fails.push(ep + ': a line from the standard is { "move": "M55", "label": "Semi-exclusivity", "note": "optional" }'); return; }
    const extra = Object.keys(e).filter((k) => !SAY_LINE.includes(k));
    if (extra.length) fails.push(ep + ': ' + notShown(extra, 'a line from the standard'));
    const m = typeof e.move === 'string' ? MOVES.get(e.move.trim()) : null;
    if (!m) fails.push(ep + '.move: must be the id of a move in the standard, M01 to M' + String(MOVES.size).padStart(2, '0') + ', as moves.md lists them; it is ' + MASK(JSON.stringify(e.move ?? null)).slice(0, 40));
    else if (!m.example || !words(m.example.quote)) fails.push(ep + '.move: ' + m.id + ' has no example line in the standard to show');
    else if (m.not_a_target) fails.push(ep + '.move: ' + m.id + ' is marked NOT A TARGET in the standard, an example of what not to copy, so it cannot be a line to say');
    if (!words(e.label)) fails.push(ep + '.label: say in a few words what the line is for, for example "Semi-exclusivity"');
    if (e.note !== undefined && !words(e.note)) fails.push(ep + '.note: must be words, or left out');
    sayLines++;
  });
};

// A time table: where the call's time went, part by part. Each row is the second on the VIDEO clock that
// part starts at and what it was. Each part's length is worked out from the next start (the last runs to
// end, or to the end of the recording), so no length or total is ever typed.
const TIMETABLE = ['caption', 'rows', 'end', 'total_label', 'note'];
let timetables = 0;
const checkTimetable = (t, p) => {
  timetables++;
  if (!isObj(t)) { fails.push(p + ': a timetable is { "caption", "rows": [[<start, a video second>, "what"]], "total_label" }'); return; }
  const extra = Object.keys(t).filter((k) => !TIMETABLE.includes(k));
  if (extra.length) fails.push(p + ': ' + notShown(extra, 'a timetable'));
  for (const k of ['caption', 'total_label', 'note']) if (t[k] !== undefined && !words(t[k])) fails.push(p + '.' + k + ': must be words, or left out');
  if (!VIDEO) { fails.push(p + ': a timetable needs the recording\'s length, and this call has none. Leave it out'); return; }
  const END = Math.round(VIDEO);
  if (!Array.isArray(t.rows) || t.rows.length < 2) { fails.push(p + '.rows: must list at least 2 parts, each [<start, a whole second on the VIDEO clock>, "what"]'); return; }
  let prev = -1;
  t.rows.forEach((r, i) => {
    const rp = p + '.rows[' + i + ']';
    if (!Array.isArray(r) || r.length !== 2 || !words(r[1])) { fails.push(rp + ': every row is [<start, a whole second on the VIDEO clock>, "what"], it is ' + MASK(JSON.stringify(r ?? null)).slice(0, 90)); return; }
    const s = r[0];
    if (!Number.isInteger(s) || s < 0 || s > LAST_FULL || s <= prev) {
      fails.push(rp + ': its start must be a whole second on the VIDEO clock, later than the row before, from 0 to ' + LAST_FULL + ', it is ' + MASK(JSON.stringify(s ?? null)));
    }
    if (Number.isInteger(s)) prev = Math.max(prev, s);
  });
  if (t.end !== undefined && (!Number.isInteger(t.end) || t.end <= prev || t.end > END)) {
    fails.push(p + '.end: must be a whole second on the VIDEO clock after the last start and at most ' + END + ', the end of the recording, or left out for the end of the recording');
  }
};

const BLOCKS = ['p', 'ev', 'fig', 'table', 'timetable', 'why', 'next', 'say', 'james', 'sub', 'fold'];
const checkBlocks = (bs, p, inFold, tally) => {
  if (!Array.isArray(bs) || !bs.length) { fails.push(p + ': must be a list of at least one block'); return; }
  bs.forEach((b, i) => {
    const bp = p + '[' + i + ']';
    const keys = isObj(b) ? Object.keys(b) : [];
    if (keys.length !== 1 || !BLOCKS.includes(keys[0])) {
      fails.push(bp + ': a block has exactly one key, one of ' + BLOCKS.join(', ') + '; this one has '
        + (isObj(b) ? (keys.length ? keys.join(', ') : 'none') : MASK(JSON.stringify(b ?? null)).slice(0, 40))
        + (keys.length > 1 ? '. Make it one block for each' : ''));
      return;
    }
    const k = keys[0]; const v = b[k];
    if (k === 'p' || k === 'why' || k === 'james' || k === 'sub') { if (!words(v)) fails.push(bp + '.' + k + ': must be words'); }
    else if (k === 'next') {
      if (!Array.isArray(v) || v.length < 1 || v.length > 5 || !v.every(words)) {
        fails.push(bp + '.next: must list 1 to 5 lines to say or moves to make, each one words; it ' + (Array.isArray(v) ? 'lists ' + v.length : 'is not a list'));
      }
    }
    else if (k === 'ev') {
      // Quotes inside a fold count, but a point has to show at least one moment before any fold.
      const n = checkMoments(v, bp + '.ev');
      tally.quotes += n;
      if (!inFold) tally.shown += n;
    }
    else if (k === 'fig') checkFig(v, bp + '.fig');
    else if (k === 'table') checkTable(v, bp + '.table');
    else if (k === 'timetable') checkTimetable(v, bp + '.timetable');
    else if (k === 'say') checkSay(v, bp + '.say');
    else if (k === 'fold') {
      if (inFold) fails.push(bp + ': a fold cannot hold another fold. Put what it holds in the outer fold');
      else {
        if (!isObj(v) || Object.keys(v).some((x) => x !== 'label' && x !== 'blocks') || !words(v.label)) {
          fails.push(bp + '.fold: a fold is { "label": "what is inside", "blocks": [ ... ] }');
        }
        if (isObj(v)) checkBlocks(v.blocks, bp + '.fold.blocks', true, tally);
      }
    }
    if (k === 'why' || k === 'next') {
      if (inFold) fails.push(bp + ': ' + k + ' belongs in the item itself, not inside a fold, so it is never hidden');
      else tally[k]++;
    }
  });
};

const OLD_ITEM = ['why', 'evidence', 'next_time', 'still'];
let blockItems = 0;
for (const k of ['went_well', 'to_change']) {
  if (page[k] !== undefined && !Array.isArray(page[k])) { fails.push(k + ' must be a list of items'); continue; }
  (page[k] || []).forEach((it, i) => {
    const p = 'page.' + k + '[' + i + ']';
    if (!isObj(it) || !('blocks' in it)) return; // the older simple form, checked as it always was
    blockItems++;
    const mixed = OLD_ITEM.filter((f) => f in it);
    if (mixed.length) {
      fails.push(p + ': an item uses blocks or the older fields, never both; this one has blocks and ' + mixed.join(', ')
        + '. Move ' + (mixed.length === 1 ? 'it' : 'them') + ' into blocks');
    }
    const extra = Object.keys(it).filter((f) => f !== 'headline' && f !== 'blocks' && !OLD_ITEM.includes(f));
    if (extra.length) fails.push(p + ': ' + notShown(extra, 'an item'));
    if (!words(it.headline)) fails.push(p + '.headline: every item needs a short headline');
    const tally = { why: 0, next: 0, quotes: 0, shown: 0 };
    checkBlocks(it.blocks, p + '.blocks', false, tally);
    if (!tally.quotes) fails.push(p + ': every point is backed by the moments that show it, so an item needs an ev block holding at least one quote');
    else if (!tally.shown) fails.push(p + ': every point shows the moments that back it, so an item needs an ev block outside its folds holding at least one quote');
    if (k === 'to_change' && (tally.why !== 1 || tally.next !== 1)) {
      fails.push(p + ': a to_change item needs exactly one why (what it cost) and one next (what to say or do next time); it has '
        + tally.why + ' why and ' + tally.next + ' next');
    }
    if (k === 'went_well' && (tally.why > 1 || tally.next > 1)) {
      fails.push(p + ': an item holds at most one why and one next; it has ' + tally.why + ' why and ' + tally.next + ' next');
    }
  });
}

// Questions: what they asked, in their words, and what the rep said back, marked good, part or miss.
const Q_NEW = ['ask', 'said', 'mark', 'note', 'say_next_time'];
const Q_OLD = ['asked', 'evidence', 'how_it_went', 'still'];
const SAID_KEYS = ['who', 'quote', 'near', 'at', 'at_video', 't_video'];
const MARKS = ['good', 'part', 'miss'];
let askedQuestions = 0;
(Array.isArray(page.questions) ? page.questions : []).forEach((q, i) => {
  const p = 'page.questions[' + i + ']';
  if (!isObj(q) || !['ask', 'said', 'mark'].some((k) => k in q)) return; // the older form, checked as it always was
  askedQuestions++;
  const mixed = Q_OLD.filter((k) => k in q);
  if (mixed.length) fails.push(p + ': a question uses ask, said and mark or the older fields, never both; this one also has ' + mixed.join(', '));
  const extra = Object.keys(q).filter((k) => !Q_NEW.includes(k) && !Q_OLD.includes(k));
  if (extra.length) fails.push(p + ': ' + notShown(extra, 'a question'));
  const spoken = (o, qp, theirs) => {
    if (!isObj(o) || !words(o.quote)) {
      fails.push(qp + ': must be { ' + (theirs ? '"who": a name in people, ' : '') + '"quote": "the exact words" }');
      return;
    }
    const x = Object.keys(o).filter((k) => !SAID_KEYS.includes(k));
    if (x.length) fails.push(qp + ': ' + notShown(x, 'it'));
    if (theirs) checkWho(o.who, qp + '.who', false);
    else if (o.who !== undefined && !(typeof o.who === 'string' && o.who.trim().toLowerCase() === 'you')) {
      fails.push(qp + '.who: what was said back is always yours, so leave who out or make it "you"');
    }
  };
  spoken(q.ask, p + '.ask', true);
  if (!('said' in q)) fails.push(p + '.said: give your exact words back, { "quote": "..." }, or null when you never answered it');
  else if (q.said !== null) spoken(q.said, p + '.said', false);
  if (!MARKS.includes(q.mark)) fails.push(p + '.mark: must be "good", "part" or "miss", it is ' + MASK(JSON.stringify(q.mark ?? null)));
  else if (q.said === null && q.mark !== 'miss') fails.push(p + '.mark: a question you never answered is a miss, it is marked ' + q.mark);
  if (!words(q.note)) fails.push(p + '.note: say how it went and what to say next time, in plain words');
  if (q.say_next_time !== undefined && !words(q.say_next_time)) fails.push(p + '.say_next_time: must be words, or left out');
});
if (whoUsed && page.people === undefined) {
  fails.push('this page says who said each moment, so it needs people: the first names on the prospect side, for example ["Dana", "Marco"]');
}
// A fig anywhere but in an item's blocks would never be shown.
const strayFigs = (v, p) => {
  if (Array.isArray(v)) return v.forEach((x, i) => strayFigs(x, p + '[' + i + ']'));
  if (!isObj(v)) return;
  for (const k of Object.keys(v)) {
    if (k === 'fig' && !figPaths.has(p + '.fig')) fails.push(p + '.fig: a fig can only be a block of a went_well or to_change item, so this one would never be shown');
    strayFigs(v[k], p + '.' + k);
  }
};
strayFigs(page, 'page');
// On a page told in blocks, every line you scored ends with one thing to act on, as on the approved page:
// "Keep it up" under a 2, "Next time" under a 1 or a 0. A line left for James has his question instead.
if (blockItems) {
  for (const [id, v] of Object.entries(page.scores || {})) {
    if (!isObj(v)) continue;
    if (v.score !== null && !words(v.next)) {
      fails.push(id + '.next: every line you scored carries one line to act on, about twelve words, shown as '
        + (v.score === 2 ? '"Keep it up"' : '"Next time"') + ' under it');
    } else if (v.score === null && v.next !== undefined && !words(v.next)) fails.push(id + '.next: must be words, or left out');
  }
}
if (blockItems) {
  notes.push(blockItems + ' items told in blocks, with ' + quoteMoments + ' quoted moments and ' + seenMoments + ' seen'
    + (sayLines ? ', ' + sayLines + ' line' + (sayLines === 1 ? '' : 's') + ' from the standard' : '')
    + (timetables ? ', ' + timetables + ' time table' + (timetables === 1 ? '' : 's') : '') + '.');
}
if (askedQuestions) notes.push(askedQuestions + ' questions with what was asked and what was said back.');

// ---------------------------------------------------------------- 4. the stills
// A still shows what was on screen at a moment that matters, under the item it belongs to. It names its
// second on the VIDEO clock, the clock frames/ and tools/stills.mjs name their files by, and its file has
// to be on disk, because the page is built from the file. Only a went_well, to_change or questions item
// is drawn with a still, so one anywhere else would never be shown. A fig block is a still too, and a strip
// is a row of them, each second its own file, all cut with the same crop.
const HOME = /^page\.(went_well|to_change|questions)\[\d+\]\.still$/;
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
const shots = [];
for (const [p, st] of stills) {
  if (!HOME.test(p)) { fails.push(p + ': a still can only sit on a went_well, to_change or questions item, so this one would never be shown'); continue; }
  if (!st || typeof st !== 'object' || Array.isArray(st)) { fails.push(p + ': a still is an object with a video_second and a caption'); continue; }
  shots.push({ p, strip: false, secs: [st.video_second], crop: st.crop, caption: st.caption, small: st.small });
}
for (const [p, f, strip] of figs) shots.push({ p, strip, secs: strip ? f.strip : [f.video_second], crop: f.crop, caption: f.caption, small: f.small });
let placed = 0; let strips = 0;
const moments = new Set();
let sharp = null;
const range = () => (VIDEO ? LAST + ', the last second a still can be taken at' : 'the end of the recording');
for (const s of shots) {
  const { p } = s;
  placed++;
  if (s.strip) {
    strips++;
    const v = s.secs;
    const fine = Array.isArray(v) && v.length >= 2 && v.length <= 12
      && v.every((x, i) => Number.isInteger(x) && x >= 0 && x <= LAST && (i === 0 || x > v[i - 1]));
    if (!fine) {
      fails.push(p + '.strip: must list 2 to 12 whole seconds on the video clock, each later than the one before, from 0 to '
        + range() + ', it is ' + MASK(JSON.stringify(v ?? null)).slice(0, 120));
      continue;
    }
  } else {
    const sec = s.secs[0];
    // The last whole second or two cannot be taken (lastStill in lib.mjs), so they are not offered.
    if (!Number.isInteger(sec) || sec < 0 || sec > LAST) {
      fails.push(p + ': video_second must be a whole second on the video clock, from 0 to ' + range() + ', it is ' + MASK(JSON.stringify(sec ?? null)));
      continue;
    }
  }
  moments.add(s.secs[0]);
  if (!words(s.caption)) fails.push(p + ': a still needs a caption saying what is on screen and how it bears on what was said');
  if (s.small !== undefined && typeof s.small !== 'boolean') fails.push(p + ': small must be true or false');
  // Every still on disk is opened, cropped or not. A grab that drew nothing leaves an empty file, which
  // would otherwise pass here and then stop the build with a message that names no still.
  const missing = [];
  const sizes = [];
  for (const sec of s.secs) {
    const file = path.join(CALL, 'stills', stillName(sec));
    if (!fs.existsSync(file)) { missing.push(sec); continue; }
    let readable = false;
    try {
      sharp = sharp || (await import('sharp')).default;
      const m = await sharp(file).metadata();
      if (m.width > 0 && m.height > 0) { sizes.push([m.width, m.height]); readable = true; }
    } catch { /* reported just below */ }
    if (!readable) fails.push(p + ': stills/' + stillName(sec) + ' is empty or damaged. Take it again with: ' + grab([sec]));
  }
  if (s.crop !== undefined) {
    // Checked against the stills themselves when they are on disk, which for a Fathom recording are 1280
    // by 720. A strip is cut with one crop, so it has to fit every frame in it.
    const FW = sizes.length ? Math.min(...sizes.map((x) => x[0])) : 1280;
    const FH = sizes.length ? Math.min(...sizes.map((x) => x[1])) : 720;
    const c = s.crop;
    const whole = c && typeof c === 'object' && ['left', 'top', 'width', 'height'].every((k) => Number.isInteger(c[k]));
    if (!whole || c.left < 0 || c.top < 0 || c.width < 1 || c.height < 1 || c.left + c.width > FW || c.top + c.height > FH) {
      fails.push(p + ': crop must be whole pixels inside the ' + FW + ' by ' + FH + ' still (left and top from 0, left plus width at most '
        + FW + ', top plus height at most ' + FH + '), it is ' + MASK(JSON.stringify(c)));
    }
  }
  if (missing.length) {
    fails.push(p + ': there is no still file ' + missing.map((x) => 'stills/' + stillName(x)).join(', ') + '. Grab '
      + (missing.length === 1 ? 'it' : 'them') + ' with: ' + grab(missing));
  }
}
// With a recording to take them from, a page shows what was on screen where it matters. Without one
// (a transcript file, or no link) there is nothing to take a still from, so none is asked for.
// Three different moments: one moment shown three times does not count as three, and a strip is one moment.
if (HAS_SHARE && VIDEO && moments.size < 3) {
  fails.push('this call has a recording, so the page needs at least 3 stills, of 3 different moments; it carries '
    + placed + ' still' + (placed === 1 ? '' : 's') + ' of ' + moments.size + ' moment' + (moments.size === 1 ? '' : 's')
    + '. Pick the moments where what was on screen matters and grab them with: ' + grab(['<video second>', '...']));
}
if (placed) notes.push(placed + ' still' + (placed === 1 ? '' : 's') + ' on the page' + (strips ? ', ' + strips + (strips === 1 ? ' of them a strip' : ' of them strips') : '') + '.');

// ---------------------------------------------------------------- report
// The receipt is only ever for the call's own audit/page.json, the file the builder reads, so passing
// some other copy of a page never clears a build.
const RECEIPT = gatePassFile(CALL);
// Compared as the files they are, not as typed: on Windows a short 8.3 path or a call named in another
// letter case is the same file, and would otherwise pass with no receipt.
const real = (f) => { try { return fs.realpathSync.native(f); } catch { return path.resolve(f); } };
const samePath = (a, b) => (process.platform === 'win32' ? real(a).toLowerCase() === real(b).toLowerCase() : real(a) === real(b));
const CALL_PAGE = samePath(PAGE, path.join(CALL, 'audit', 'page.json'));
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
