// Prepares ONE of your recorded calls so it can be audited. Read-only against the recording.
//
// usage:
//   node tools/prep.mjs --share <fathom share link> --name <short name> [--frames 16]
//   node tools/prep.mjs --transcript <file.txt> --name <short name>   (when you already have a transcript)
//
// Writes into calls/<name>/ beside this skill:
//   transcript.txt   every line with the second it was said
//   cues.json        the recording's own timing data, which is what lets a quote be timed. Only the lines,
//                    their speaker labels and times, and the title and start of the call: not the share
//                    page's own copy, which also holds the link, the video's addresses and email addresses
//   notes.md         the recording's own summary, if the page carries one
//   frames/          evenly spaced stills, so a number said out loud can be checked against the slide
//   sheet.jpg        all those stills on one sheet, which is the quickest way to read a call
//   call.json        lengths, who spoke how much, and whether the two clocks agree
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { SKILL, mmss, writeJson, clockOf, maskShare } from './lib.mjs';

const argOf = (f) => { const i = process.argv.indexOf(f); return i > -1 ? process.argv[i + 1] : null; };
const SHARE = argOf('--share');
const TRANSCRIPT = argOf('--transcript');
const NAME = argOf('--name');
const FRAMES = Number(argOf('--frames')) || 16;
if (!SHARE && !TRANSCRIPT) {
  console.error('usage: node tools/prep.mjs --share <link> --name <short name> [--frames 16]');
  console.error('   or: node tools/prep.mjs --transcript <file.txt> --name <short name>');
  process.exit(1);
}

const slug = (NAME || 'call-' + new Date().toISOString().slice(0, 10))
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const OUT = path.join(SKILL, 'calls', slug);
fs.mkdirSync(OUT, { recursive: true });
const run = (file, args, env = {}) => execFileSync(process.execPath, [file, ...args], {
  encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000,
});

// ------------------------------------------------------------------ a transcript file you supply
if (TRANSCRIPT) {
  if (!fs.existsSync(TRANSCRIPT)) { console.error('no such file: ' + TRANSCRIPT); process.exit(1); }
  fs.copyFileSync(TRANSCRIPT, path.join(OUT, 'transcript.txt'));
  writeJson(path.join(OUT, 'call.json'), {
    source: 'transcript file', file: path.basename(TRANSCRIPT), slug,
    timing: 'NONE. Without the recording\'s own cue data no quote can be timed, so the audit will '
      + 'carry no clock times and cannot check a spoken number against a slide.',
  });
  console.log('prepared ' + path.relative(SKILL, OUT) + ' from a transcript file.');
  console.log('NOTE: no timings and no frames. Use --share to get those.');
  process.exit(0);
}

// ------------------------------------------------------------------ a share link
const shareDir = path.join(OUT, '_share');
let info = '';
try {
  info = run(path.join(SKILL, 'tools', 'share-info.mjs'), [SHARE.split('?')[0], shareDir]);
} catch (e) {
  // The link is on share-info's command line, and Node repeats a failed command line in its error, so
  // only what share-info itself said is passed on, with the link masked.
  const said = maskShare(SHARE.split('?')[0])(String(e.stderr || '') + '\n' + String(e.stdout || ''));
  console.error('the share page could not be read: ' + (said.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' ') || 'share-info stopped'));
  process.exit(1);
}
const videoLen = Number((info.match(/"duration":([0-9.]+)/) || [])[1] || 0);

let cuesFile = null; let notesFile = null;
for (const f of fs.readdirSync(shareDir).filter((x) => /^resp-\d+\.txt$/.test(x))) {
  const t = fs.readFileSync(path.join(shareDir, f), 'utf8');
  if (!cuesFile && t.includes('"transcriptCues"')) cuesFile = path.join(shareDir, f);
  if (!notesFile && t.includes('"aiNotes"')) notesFile = path.join(shareDir, f);
}
if (!cuesFile) {
  console.error('That share page carried no transcript. Open the link in a private (incognito) window. If');
  console.error('it asks you to sign in, it is not a link anyone can open: copy the share link from the');
  console.error('recording, or set sharing to anyone with the link, and try again. If it opens but shows');
  console.error('no transcript, the recording has not finished processing yet.');
  process.exit(2);
}
const raw = JSON.parse(fs.readFileSync(cuesFile, 'utf8'));
const paras = raw.props.transcriptCues.flat();
const call = raw.props.call || {};
// Only what the audit uses goes to disk: each line's words, speaker label and times, and the call's title
// and start. The share page's own copy also holds the share link, the addresses of the video and audio
// files and every speaker's email address, so it is not copied as it is.
const keep = (c) => ({ text: c.text, speaker_name: c.speaker_name, start_time: c.start_time, end_time: c.end_time });
writeJson(path.join(OUT, 'cues.json'), {
  props: {
    call: { title: call.title || '', started_at: call.started_at || '' },
    transcriptCues: raw.props.transcriptCues.map((group) => (Array.isArray(group) ? group : [group])
      .map((p) => ({ ...keep(p), ...(Array.isArray(p.cues) ? { cues: p.cues.map(keep) } : {}) }))),
  },
});
// The day the call was recorded, on this computer's own calendar, so an evening call does not turn into
// the next day as it would on the clock the share page uses. Empty when the share page does not say.
const started = call.started_at ? new Date(call.started_at) : null;
const recordedOn = started && !Number.isNaN(started.getTime())
  ? started.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
const words = {}; const secs = {};
const lines = paras.map((p) => {
  const w = p.text.trim().split(/\s+/).filter(Boolean).length;
  words[p.speaker_name] = (words[p.speaker_name] || 0) + w;
  secs[p.speaker_name] = (secs[p.speaker_name] || 0) + Math.max(0, (p.end_time || p.start_time) - p.start_time);
  return `[${mmss(p.start_time)}] ${p.speaker_name}: ${p.text.trim()}`;
});
const first = paras[0]?.start_time ?? 0;
const last = paras.at(-1)?.end_time ?? paras.at(-1)?.start_time ?? 0;
fs.writeFileSync(path.join(OUT, 'transcript.txt'), [
  'Title: ' + (call.title || ''),
  `Paragraphs: ${paras.length} | first line at ${mmss(first)} | last line ends ${mmss(last)} | video ${mmss(videoLen)}`,
  'Words by label (the labels a recording puts on speakers are often wrong, read them as a hint): '
    + Object.entries(words).map(([k, v]) => `${k} ${v}`).join(' | '),
  '', ...lines, '',
].join('\n'));

let notes = '';
if (notesFile) {
  try { notes = JSON.parse(fs.readFileSync(notesFile, 'utf8')).props.aiNotes?.defaultNote?.noteText || ''; }
  catch { notes = ''; }
}
fs.writeFileSync(path.join(OUT, 'notes.md'), notes || '(the share page carried no notes)\n');

// ------------------------------------------------------------------ frames and one contact sheet
const framesDir = path.join(OUT, 'frames');
const step = Math.max(5, Math.floor((videoLen - 20) / FRAMES));
const times = Array.from({ length: FRAMES }, (_, i) => 10 + i * step).filter((t) => t < videoLen - 2);
try {
  run(path.join(SKILL, 'tools', 'grab-frames.mjs'), [framesDir, ...times.map(String)],
    { CALL_AUDIT_SHARE: SHARE.split('?')[0] });
} catch (e) {
  console.error('frames could not be taken: ' + String(e.message).split('\n')[0]);
}
const have = times.filter((t) => fs.existsSync(path.join(framesDir, 'f' + String(Math.round(t)).padStart(5, '0') + '.jpg')));
if (have.length) {
  const cols = 4; const TW = 460; const TH = Math.round(TW * 720 / 1280); const tiles = [];
  for (let i = 0; i < have.length; i++) {
    const t = have[i];
    const f = path.join(framesDir, 'f' + String(Math.round(t)).padStart(5, '0') + '.jpg');
    const img = await sharp(f).resize({ width: TW, height: TH }).png().toBuffer();
    const tag = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="84" height="24">'
      + '<rect width="84" height="24" fill="#111"/><text x="42" y="17" font-family="Arial" '
      + 'font-size="15" font-weight="700" fill="#fff" text-anchor="middle">' + mmss(t) + '</text></svg>');
    const x = (i % cols) * (TW + 6); const y = Math.floor(i / cols) * (TH + 6);
    tiles.push({ input: img, left: x, top: y }, { input: tag, left: x, top: y });
  }
  await sharp({ create: {
    width: cols * (TW + 6), height: Math.ceil(have.length / cols) * (TH + 6),
    channels: 3, background: '#444',
  } }).composite(tiles).jpeg({ quality: 82 }).toFile(path.join(OUT, 'sheet.jpg'));
}

// The two clocks. clockOf in lib.mjs says what each verdict means. Frames are grabbed at VIDEO times,
// so after any cut a frame time and a quote time sit on different clocks.
const C = clockOf(first, last, videoLen);
writeJson(path.join(OUT, 'call.json'), {
  slug,
  title: call.title || '',
  recorded_on: recordedOn,
  share: SHARE.split('?')[0],
  video_seconds: videoLen,
  transcript_first_second: Number(first.toFixed(1)),
  transcript_last_second: Number(last.toFixed(1)),
  clock_gap_seconds: C.gap,
  clock: C.clock,
  video_starts_at_transcript_second: C.offset,
  paragraphs: paras.length,
  words_by_label: words,
  speaking_seconds_by_label: Object.fromEntries(Object.entries(secs).map(([k, v]) => [k, Math.round(v)])),
  frames: have.length,
  frame_times: have.map(mmss),
});

fs.rmSync(shareDir, { recursive: true, force: true });
console.log('prepared ' + path.relative(SKILL, OUT));
console.log('  ' + paras.length + ' paragraphs, ' + mmss(videoLen) + ' of video, ' + have.length + ' frames');
console.log('  recorded ' + (recordedOn || 'on a day the share page does not give: ask the rep, never guess'));
// Only a transcript running PAST the video means a cut. The old check also fired when the video ran
// on after the last word, which is just a recording left going, and called it trimmed.
if (C.clock === 'front_trim') {
  console.log('  CLOCK NOTE: the start of this recording was trimmed after it was transcribed. The video');
  console.log('  begins ' + mmss(C.offset) + ' into the transcript, so the audit gives every quote both times.');
} else if (C.clock === 'edited') {
  console.log('  CLOCK WARNING: this recording was edited after it was transcribed. Quote times come from');
  console.log('  the transcript and may not match the video, and frame times will not line up with quotes.');
} else if (C.clock === 'unknown') {
  console.log('  NOTE: the video length could not be read, so the two clocks could not be compared.');
}
