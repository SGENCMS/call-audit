// Turns a gated page.json into the page the rep reads: the Dispenza dark page, with a still of the
// screen under the moments where it matters and every time linked to the rep's own recording.
//
// One self contained HTML file with no script and no server. The stills are inside it. Only the fonts
// load from Google Fonts, when the computer is online; offline the page uses the computer's own fonts
// and reads the same. It is dark whatever the viewer's own setting, and a printed copy comes out light
// so it stays readable on paper. Marks come from page.json and are never retyped here.
//
// The recording link is read from call.json and written into the page's links, and nowhere else: not
// into page.json and not into anything this prints.
//
// usage: node tools/build-page.mjs <call name or folder>
// in:   <callDir>/audit/page.json  (must have passed tools/gate.mjs exactly as it is: the gate's receipt,
//                                   audit/gate-pass.json, is checked first and nothing else is built)
//       <callDir>/call.json        (the recording link and its clock, when there is one)
//       <callDir>/stills/          (the stills page.json names, taken with tools/stills.mjs)
// out:  <callDir>/audit/audit.html
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  SKILL, readJson, callDir, mmss, stillName, callArg, noLinks, readCall, trimSpan, gatePassFile, fingerprint,
} from './lib.mjs';

const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600'
  + '&family=Space+Grotesk:wght@500;600;700&display=swap';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');
// Curly quotes and apostrophes in the authored prose, the way the page has always been set. A quote from
// the recording is left exactly as it was said.
const smart = (s) => String(s ?? '').replace(/(\w)'(\w)/g, '$1’$2').replace(/(^|[\s(\[])'/g, '$1‘')
  .replace(/'/g, '’').replace(/(^|[\s(\[])"/g, '$1“').replace(/"/g, '”');
const tx = (s) => esc(smart(s));
const list = (v) => (Array.isArray(v) ? v : []);

// The dark values are the default whatever the viewer's own setting. The light ones only print.
const CSS = `
:root{--bg:#14121b;--surface:#1d1a27;--ink:#ece9f4;--muted:#aaa5ba;--line:#332f42;--accent:#b9a0ff;--chip:#2b2542;--keep:#74d6a0;--keep-bg:#16301f;--change:#f1aa64;--change-bg:#35250f;--bad:#ff9d92;--bad-bg:#3b1b18;
  --font-display:"Space Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif;--font-body:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--font-mono:"JetBrains Mono",ui-monospace,"Cascadia Mono",Consolas,monospace;color-scheme:dark}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;background:var(--bg);color:var(--ink);font:400 1rem/1.6 var(--font-body);-webkit-text-size-adjust:100%;overflow-wrap:break-word}
.wrap{max-width:46rem;margin:0 auto;padding-block:2rem 4rem;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));display:flex;flex-direction:column;gap:2.5rem}
h1,h2,h3,h4{font-family:var(--font-display);text-wrap:balance;margin:0}
h1{font-size:clamp(2rem,6vw,2.75rem);line-height:1.1;font-weight:700;letter-spacing:-.01em}
h2{font-size:1.4rem;line-height:1.25;font-weight:600;display:flex;flex-wrap:wrap;align-items:center;gap:.6rem}
h3{font-size:1.2rem;line-height:1.3;font-weight:600;display:flex;gap:.7rem;align-items:baseline}
h3>span:last-child{min-width:0}
h4{font-size:.8rem;line-height:1.3;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
p{margin:0} a{color:var(--accent)}
a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:.2rem}
.hd{display:flex;flex-direction:column;gap:.75rem}
.eyebrow{font:500 .8rem/1.2 var(--font-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.meta{color:var(--muted)} .links{font-weight:500}
.clock{background:var(--surface);border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:.5rem;padding:.75rem 1rem;color:var(--muted);font-size:.95rem}
.score{display:flex;flex-direction:column;gap:.9rem}
.total{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem .9rem}
.total b{font:700 2.5rem/1 var(--font-display);font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(6.5rem,1fr));gap:.75rem}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:.6rem;padding:.85rem 1rem;display:flex;flex-direction:column;gap:.15rem;min-width:0}
.tile .big{font:600 1.7rem/1.1 var(--font-display);font-variant-numeric:tabular-nums}
.tile .small{color:var(--muted);font-size:.86rem}
.s2t{color:var(--keep)} .s1t{color:var(--change)} .s0t{color:var(--bad)} .sqt{color:var(--accent)}
.lead{display:flex;flex-direction:column;gap:.9rem}
.lead>p:first-child{font-size:1.25rem;line-height:1.45;font-weight:500}
.how,.aside{color:var(--muted);font-size:.95rem}
.top3{border-block:1px solid var(--line);padding-block:1.4rem;display:flex;flex-direction:column;gap:.8rem}
.top3 h2{font-size:1.15rem}
.top3 ol{margin:0;padding-left:1.3rem;display:flex;flex-direction:column;gap:.55rem}
.pill{font:600 .72rem/1 var(--font-mono);letter-spacing:.06em;text-transform:uppercase;padding:.4rem .55rem;border-radius:.3rem;flex:none;white-space:nowrap}
.pill.keep{background:var(--keep-bg);color:var(--keep)} .pill.change{background:var(--change-bg);color:var(--change)}
.sec{display:flex;flex-direction:column}
.sec>h2{padding-bottom:1rem} .sec>.aside{padding-bottom:1rem}
.pt{display:flex;flex-direction:column;gap:1rem;padding-block:1.6rem;border-top:1px solid var(--line);min-width:0}
.pt .n{font:600 .95rem/1 var(--font-mono);color:var(--change);background:var(--change-bg);border-radius:.3rem;padding:.3rem .5rem;flex:none}
.t{font:500 .8rem/1 var(--font-mono);font-variant-numeric:tabular-nums;background:var(--chip);color:var(--accent);padding:.32rem .45rem .3rem;border-radius:.3rem;text-decoration:none;white-space:nowrap;display:inline-flex;align-items:center;gap:.35em}
a.t::before{content:"";border-left:.42em solid currentColor;border-block:.3em solid transparent}
a.t:hover{text-decoration:underline} span.t{color:var(--muted)}
.ev{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.7rem}
.ev li{display:grid;grid-template-columns:minmax(4.1rem,max-content) minmax(0,1fr);gap:.75rem;align-items:start}
.ev li.nt{grid-template-columns:minmax(0,1fr)}
.ev li>.t{justify-self:start;margin-top:.15rem}
.qt{font-weight:500}
.note{display:block;margin-top:.15rem;color:var(--muted);font-size:.9rem}
.lab{font:600 .72rem/1 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-right:.4rem}
figure{margin:0;display:flex;flex-direction:column;gap:.5rem}
figure img{display:block;width:100%;max-width:100%;height:auto;border:1px solid var(--line);border-radius:.4rem;background:#111}
figure.small img{width:auto;max-width:min(100%,20rem)}
figcaption{color:var(--muted);font-size:.875rem;display:grid;grid-template-columns:minmax(4.1rem,max-content) minmax(0,1fr);gap:.75rem;align-items:start}
figcaption>.t{justify-self:start}
.next{background:var(--surface);border:1px solid var(--line);border-radius:.5rem;padding:1rem 1.1rem;display:flex;flex-direction:column;gap:.6rem}
.next h4{color:var(--keep)}
.sc{font:600 .72rem/1 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;border-radius:.3rem;padding:.36rem .5rem;white-space:nowrap;display:inline-block}
.sc.mini{font-size:.62rem;padding:.24rem .34rem}
.s2{background:var(--keep-bg);color:var(--keep)} .s1{background:var(--change-bg);color:var(--change)} .s0{background:var(--bad-bg);color:var(--bad)} .sq{background:var(--chip);color:var(--accent)}
details.stage{gap:0}
details.stage>summary{cursor:pointer;display:flex;flex-direction:column;gap:.45rem;list-style:none}
details.stage>summary::-webkit-details-marker{display:none}
details.stage>summary h3::before{content:"";flex:none;align-self:center;border-left:.45em solid var(--accent);border-block:.32em solid transparent;transition:transform .15s}
details.stage[open]>summary h3::before{transform:rotate(90deg)}
details.stage[open]>summary{padding-bottom:.4rem}
.marks{display:flex;flex-wrap:wrap;gap:.3rem}
.line{display:flex;flex-direction:column;gap:.45rem;padding-block:1rem;border-top:1px dashed var(--line)}
.ln{font-weight:600}
@media (prefers-reduced-motion: reduce){details.stage>summary h3::before{transition:none}}
.check{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(17rem,100%),1fr));gap:.6rem 1.5rem}
.check li{display:grid;grid-template-columns:1.1rem minmax(0,1fr);gap:.6rem;align-items:start}
.check li::before{content:"";width:1rem;height:1rem;border:1.5px solid var(--muted);border-radius:.2rem;margin-top:.3rem}
.plain{margin:0;padding-left:1.25rem;display:flex;flex-direction:column;gap:.45rem}
.plain.box{background:var(--surface);border:1px solid var(--line);border-radius:.5rem;padding:1rem 1.1rem 1rem 2.2rem}
.src-notes .plain{color:var(--muted);font-size:.95rem} .src-notes strong{color:var(--ink)}
.src-notes>.aside{padding-top:1rem;padding-bottom:0}
@media (max-width:30rem){.ev li,figcaption{grid-template-columns:minmax(0,1fr);gap:.3rem}}
@media print{
  :root{--bg:#f6f5f9;--surface:#ffffff;--ink:#1b1924;--muted:#5f5b6e;--line:#dcd8e6;--accent:#5f38c9;--chip:#ece6fa;--keep:#17683f;--keep-bg:#e3f2e8;--change:#8f4407;--change-bg:#fbebd8;--bad:#a1261d;--bad-bg:#fbe5e2;color-scheme:light}
  body{font-size:10.5pt}
  .wrap{max-width:none;padding-block:0;gap:1.5rem}
  figure,.next,.ev li,.line,.tile{break-inside:avoid}
  h2,h3,h4{break-after:avoid}
  .t{text-decoration:none}
  details.stage>summary h3::before{display:none}
  details::details-content{content-visibility:visible}
}
`;

async function main() {
  if (!process.argv[2]) { console.error('usage: node tools/build-page.mjs <call name or folder>'); process.exit(1); }
  const CALL = callDir(process.argv[2]);
  const AUD = path.join(CALL, 'audit');
  const PAGE = path.join(AUD, 'page.json');
  if (!fs.existsSync(PAGE)) { console.error('there is no ' + path.join(path.basename(CALL), 'audit', 'page.json') + ' to build. Write it and pass the gate first.'); process.exit(1); }

  // Only a page the gate passed, exactly as it passed it. The gate is what checks every quote word for
  // word, so a page edited after it passed, or never put through it, could carry words nobody said.
  const TEXT = fs.readFileSync(PAGE, 'utf8');
  let receipt = null;
  try { receipt = readJson(gatePassFile(CALL)); } catch { receipt = null; }
  const why = !receipt || receipt.page !== 'audit/page.json' ? 'page.json has never passed the gate'
    : !receipt.fingerprint ? 'the gate\'s last run on page.json failed'
      : receipt.fingerprint !== fingerprint(TEXT) ? 'page.json has changed since the gate passed it' : '';
  if (why) {
    const arg = callArg(CALL);
    const pageArg = arg.startsWith('"') ? '"' + PAGE + '"' : 'calls/' + arg + '/audit/page.json';
    console.log('PROBLEMS, nothing was written:');
    console.log(' - ' + why + '. Run the gate, then build again: node tools/gate.mjs ' + arg + ' ' + pageArg);
    process.exit(1);
  }
  const P = JSON.parse(TEXT);
  const S = readJson(path.join(SKILL, 'standard', 'standard.rep.json'));
  const C = readCall(CALL);
  const problems = [];

  // ------------------------------------------------------------------ the recording and its clock
  // Times link to the recording only where they can be trusted: there has to be a link, and the
  // recording must not have been edited after it was transcribed. Otherwise a time is plain text.
  const SHARE = typeof C.share === 'string' && /^https?:\/\/\S+$/.test(C.share.trim()) ? C.share.trim() : '';
  const CLOCK = C.clock || '';
  const LINKS = Boolean(SHARE) && CLOCK !== 'edited';
  const OFFSET = CLOCK === 'front_trim' ? Number(C.video_starts_at_transcript_second) || 0 : 0;
  const VIDEO = Number(C.video_seconds) || 0;
  const hrefAt = (sec) => SHARE + (SHARE.includes('?') ? '&' : '?') + 'timestamp=' + sec;
  let timeLinks = 0;
  const timeLink = (sec) => {
    timeLinks++;
    return '<a class="t" href="' + attr(hrefAt(sec)) + '" target="_blank" rel="noopener noreferrer">' + mmss(sec) + '</a>';
  };

  // A quote shows its place in the video, which is what the link opens. After a trimmed start the
  // transcript time sits under the quote as well, so both clocks are on the page, as the note says. A
  // quote from the part that was trimmed off has no place in the video, and says so.
  let timedQuotes = 0;
  const quote = (q) => {
    if (!q || typeof q.quote !== 'string' || !q.quote.trim()) return '';
    const cut = Boolean(OFFSET && q.at && !q.at_video);
    let chip = '';
    if (q.at) {
      timedQuotes++;
      chip = cut ? '<span class="t">cut</span>'
        : LINKS && Number.isInteger(q.t_video) ? timeLink(q.t_video) : '<span class="t">' + esc(q.at_video || q.at) + '</span>';
    }
    const note = q.at && (q.at_video || cut) ? '<span class="note">' + esc(q.at) + ' in the transcript'
      + (cut ? ', in the part trimmed off the start of the video' : '') + '</span>' : '';
    return '<ul class="ev"><li' + (chip ? '' : ' class="nt"') + '>' + chip + '<div><span class="qt">“' + esc(q.quote.trim())
      + '”</span>' + note + '</div></li></ul>';
  };

  // ------------------------------------------------------------------ the stills, inside the page
  const STILL = new Map();
  for (const k of ['went_well', 'to_change', 'questions']) {
    for (const [i, it] of list(P[k]).entries()) {
      if (!it || !it.still) continue;
      const st = it.still;
      const where = 'page.' + k + '[' + i + '].still';
      const sec = st.video_second;
      if (!Number.isInteger(sec) || sec < 0) { problems.push(where + ': video_second is not a whole second. Run the gate first.'); continue; }
      const file = path.join(CALL, 'stills', stillName(sec));
      if (!fs.existsSync(file)) {
        problems.push(where + ': there is no still file stills/' + stillName(sec) + '. Grab it with: node tools/stills.mjs '
          + callArg(CALL) + ' ' + sec + ', then run the gate again.');
        continue;
      }
      // A still that is not a picture (an empty file left by a grab that drew nothing) is named, with
      // the command that takes it again, instead of stopping the build with a message that names nothing.
      let data; let info;
      try {
        let img = sharp(file);
        const m = await sharp(file).metadata();
        if (!(m.width > 0 && m.height > 0)) throw new Error('no picture');
        if (st.crop) {
          const c = st.crop;
          const fits = ['left', 'top', 'width', 'height'].every((x) => Number.isInteger(c[x])) && c.left >= 0 && c.top >= 0
            && c.width > 0 && c.height > 0 && c.left + c.width <= m.width && c.top + c.height <= m.height;
          if (!fits) { problems.push(where + ': the crop does not fit inside the still. Run the gate first.'); continue; }
          img = img.extract({ left: c.left, top: c.top, width: c.width, height: c.height });
        }
        ({ data, info } = await img.resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 80 })
          .toBuffer({ resolveWithObject: true }));
      } catch {
        problems.push(where + ': stills/' + stillName(sec) + ' is not a picture. Take it again with: node tools/stills.mjs '
          + callArg(CALL) + ' ' + sec + ', then run the gate again.');
        continue;
      }
      // A still's second is on the video clock already. On an edited recording it says so, because the
      // quote times on that page are transcript times.
      const chip = LINKS ? timeLink(sec) : '<span class="t">' + mmss(sec) + (CLOCK === 'edited' ? ' in the video' : '') + '</span>';
      STILL.set(st, '<figure class="still' + (st.small === true ? ' small' : '') + '"><img src="data:image/jpeg;base64,'
        + data.toString('base64') + '" width="' + info.width + '" height="' + info.height + '" alt="What was on screen at '
        + mmss(sec) + ' in the video"><figcaption>' + chip + '<span>' + tx(st.caption) + '</span></figcaption></figure>');
    }
  }
  const stillOf = (it) => (it && it.still ? STILL.get(it.still) || '' : '');
  const nextBox = (text) => (text ? '<div class="next"><h4>Next time</h4><p>' + tx(text) + '</p></div>' : '');
  const stop = (s) => { const t = String(s ?? '').trim(); return /[.!?:]$/.test(t) ? t : t + '.'; };

  // ------------------------------------------------------------------ the score
  const scored = Object.entries(P.scores || {});
  const got = scored.filter(([, v]) => v.score !== null).reduce((a, [, v]) => a + v.score, 0);
  const outOf = scored.filter(([, v]) => v.score !== null).length * 2;
  const unsettled = scored.filter(([, v]) => v.score === null);
  const tally = (n) => scored.filter(([, v]) => v.score === n).length;
  const tile = (n, label, cls) => '<div class="tile"><span class="big ' + cls + '">' + n + '</span><span class="small">' + label + '</span></div>';
  const MARK = { 2: ['Did it', 's2'], 1: ['Part of it', 's1'], 0: ['Missed it', 's0'] };
  const markOf = (v) => (v && MARK[v.score]) || ['Ask James', 'sq'];

  // ------------------------------------------------------------------ the twenty eight lines, by stage
  const STAGE = { Open: 'Opening', "Prospect's own numbers": 'Their own numbers', 'Call mechanics': 'Running the call' };
  const groups = [];
  for (const c of S.scorecard) {
    if (!groups.length || groups.at(-1).stage !== c.stage) groups.push({ stage: c.stage, lines: [] });
    groups.at(-1).lines.push(c);
  }
  const lineHtml = (c) => {
    const v = (P.scores || {})[c.id] || {};
    const [word, cls] = markOf(v);
    return '<article class="line"><p><span class="sc ' + cls + '">' + word + '</span></p><p class="ln">' + tx(c.criterion) + '</p>'
      + (v.reason ? '<p>' + tx(v.reason) + '</p>' : '')
      + (v.score === null && v.ask_james ? '<p class="aside"><span class="lab">For James</span>' + tx(v.ask_james) + '</p>' : '')
      + quote(v.evidence) + '</article>';
  };
  const stages = groups.map((g) => '<details class="pt stage"><summary><h3>' + tx(STAGE[g.stage] || g.stage) + '</h3><p class="marks">'
    + g.lines.map((c) => { const [word, cls] = markOf((P.scores || {})[c.id]); return '<span class="sc ' + cls + ' mini">' + word + '</span>'; }).join('')
    + '</p></summary>' + g.lines.map(lineHtml).join('') + '</details>').join('\n');

  // ------------------------------------------------------------------ how this audit was done
  const evidence = [...scored.map(([, v]) => v && v.evidence),
    ...['went_well', 'to_change', 'questions'].flatMap((k) => list(P[k]).map((it) => it && it.evidence))].filter(Boolean);
  const hasTimes = evidence.some((q) => q.at);
  // Said only when the quote times really are links, not just the stills.
  const quotesLink = LINKS && evidence.some((q) => q.at && Number.isInteger(q.t_video));
  const span = trimSpan(OFFSET);
  let recording;
  if (SHARE) {
    recording = '<a href="' + attr(SHARE) + '" target="_blank" rel="noopener noreferrer">Your own Fathom recording</a>. ';
    if (CLOCK === 'edited') recording += 'It was edited after it was transcribed, so the quote times on this page are transcript times, may not match the video, and are not links.';
    else if (CLOCK === 'front_trim') recording += 'Every time on this page is a place in it as it plays today, and opens it there. The first ' + span + ' were trimmed after it was transcribed, so each quote also shows its time in the transcript.';
    else if (CLOCK === 'agree') recording += 'Every time on this page is a place in it as it plays today, and opens it there.';
    else recording += 'Its length could not be read, so the quote times on this page are transcript times and are not links.';
  } else if (hasTimes) {
    recording = 'This page has no link to the recording, so its times are not links.'
      + (CLOCK === 'front_trim' ? ' The first ' + span + ' were trimmed after it was transcribed, so each quote shows its place in the video and its time in the transcript.' : '');
  } else {
    recording = 'This audit was made from a transcript file, without the recording’s timing data, so its quotes carry no times.';
  }
  const words = hasTimes
    ? 'Every quote on this page was matched word for word against the recording’s own transcript by a computer program, and its time is the second it starts.'
    : 'Every quote on this page was matched word for word against the transcript by a computer program.';
  // A transcript file on its own may not come from Fathom, and there is no recording to mark from.
  const fromFathom = Boolean(SHARE) || hasTimes;
  const how = [
    ['The recording.', recording],
    ['The words.', esc(words)],
    ['Who said it.', esc(fromFathom
      ? 'Fathom often files a line under the wrong person, so each line here was assigned by what was said, not by the name Fathom put on it.'
      : 'A transcript often puts a line under the wrong person, so each line here was assigned by what was said, not by the name on it.')],
    ['The twenty eight lines.', esc('Each line of the Dispenza demo standard was marked from ' + (fromFathom ? 'the recording and its transcript' : 'the transcript')
      + '. A line the ' + (fromFathom ? 'recording' : 'transcript') + ' could not settle is left for James rather than guessed.')],
  ];
  if (STILL.size) how.push(['The stills.', esc('Each picture is the screen in the recording at the time beside it, so you can see what was up when it was said.')]);

  // ------------------------------------------------------------------ the page, in order
  const NM = P.next_meeting && typeof P.next_meeting === 'object' && !Array.isArray(P.next_meeting) ? P.next_meeting : null;
  const body = [
    '<header class="hd">',
    '<p class="eyebrow">' + tx(P.eyebrow || 'Call audit') + '</p>',
    '<h1>' + tx(P.title) + '</h1>',
    P.meta ? '<p class="meta">' + tx(P.meta) + '</p>' : '',
    P.clock_note ? '<p class="clock">' + tx(P.clock_note) + '</p>' : '',
    SHARE ? '<p class="links"><a href="' + attr(SHARE) + '" target="_blank" rel="noopener noreferrer">The recording</a></p>' : '',
    '</header>',

    '<section class="score" aria-label="Score">',
    '<p class="total"><b>' + got + ' of ' + outOf + '</b><span class="aside">on the ' + (scored.length - unsettled.length)
      + ' lines this recording could settle' + (unsettled.length ? ', with ' + unsettled.length + ' left for James' : '') + '</span></p>',
    '<div class="stats">' + tile(tally(2), 'Did it', 's2t') + tile(tally(1), 'Part of it', 's1t') + tile(tally(0), 'Missed it', 's0t')
      + (unsettled.length ? tile(unsettled.length, 'Ask James', 'sqt') : '') + '</div>',
    '</section>',

    '<section class="lead">',
    ...(Array.isArray(P.lead) ? P.lead : [P.lead]).filter(Boolean).map((l) => '<p>' + tx(l) + '</p>'),
    quotesLink ? '<p class="how">Each time on this page opens your recording at that moment.</p>' : '',
    '</section>',

    list(P.start_with).length ? '<section class="top3"><h2>Start with these three</h2><ol>'
      + P.start_with.map((s) => '<li><strong>' + tx(stop(s.headline)) + '</strong> ' + tx(s.text) + '</li>').join('') + '</ol></section>' : '',

    list(P.went_well).length ? '<section class="sec"><h2><span class="pill keep">Keep</span> What went well</h2>'
      + '<p class="aside">Each of these is in the recording. Do them again on your next call.</p>'
      + P.went_well.map((it) => '<article class="pt"><h3>' + tx(it.headline) + '</h3>' + (it.why ? '<p>' + tx(it.why) + '</p>' : '')
        + quote(it.evidence) + stillOf(it) + '</article>').join('\n') + '</section>' : '',

    list(P.to_change).length ? '<section class="sec"><h2><span class="pill change">Change</span> What to change</h2>'
      + '<p class="aside">Each one says what happened, what it cost and what to do on your next call.</p>'
      + P.to_change.map((it, i) => '<article class="pt"><h3><span class="n">' + (i + 1) + '</span><span>' + tx(it.headline) + '</span></h3>'
        + (it.why ? '<p>' + tx(it.why) + '</p>' : '') + quote(it.evidence) + stillOf(it) + nextBox(it.next_time) + '</article>').join('\n') + '</section>' : '',

    NM && list(NM.items).length ? '<section class="sec"><h2>' + tx(NM.title || 'Before your next meeting') + '</h2>'
      + (NM.intro ? '<p class="aside">' + tx(NM.intro) + '</p>' : '')
      + '<ul class="plain box">' + NM.items.map((x) => '<li>' + tx(x) + '</li>').join('') + '</ul></section>' : '',

    list(P.questions).length ? '<section class="sec"><h2>What they asked you</h2>'
      + '<p class="aside">Their words, how your answer landed, and the short answer to give next time.</p>'
      + P.questions.map((q) => '<article class="pt"><h3>' + tx(q.asked) + '</h3>' + quote(q.evidence)
        + (q.how_it_went ? '<p>' + tx(q.how_it_went) + '</p>' : '') + stillOf(q) + nextBox(q.say_next_time) + '</article>').join('\n') + '</section>' : '',

    '<section class="sec"><h2>The twenty eight lines</h2>'
      + '<p class="aside">Every line of the Dispenza demo standard, in the order of a call. Open a part of the call to see each line, why it got its mark and the words behind it.</p>'
      + stages + '</section>',

    list(P.checklist).length ? '<section class="sec"><h2>Before your next call</h2><ul class="check">'
      + P.checklist.map((x) => '<li>' + tx(x) + '</li>').join('') + '</ul></section>' : '',

    list(P.ask_james).length ? '<section class="sec"><h2>Worth asking James</h2>'
      + '<p class="aside">What this recording could not settle, and what James decides. Ask him before your next call.</p>'
      + '<ol class="plain">' + P.ask_james.map((x) => '<li>' + tx(x) + '</li>').join('') + '</ol></section>' : '',

    '<section class="sec src-notes"><h2>How this audit was done</h2><ul class="plain">'
      + how.map(([a, b]) => '<li><strong>' + a + '</strong> ' + b + '</li>').join('') + '</ul>'
      + (P.method ? '<p class="aside">' + tx(P.method) + '</p>' : '') + '</section>',
  ].filter(Boolean).join('\n');

  // ------------------------------------------------------------------ checks before anything is written
  // Every link opens the recording, and a time link's label is the second it opens. The link itself
  // never shows as text, and the page runs no script.
  for (const m of body.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    const label = m[2].replace(/<[^>]+>/g, '');
    const ts = href.match(/[?&]timestamp=(\d+)$/);
    if (!SHARE || !(href === SHARE || (ts && href === hrefAt(Number(ts[1]))))) problems.push('a link to something other than the recording');
    else if (ts && mmss(Number(ts[1])) !== label) problems.push('a time link labelled ' + label + ' opens the recording at ' + mmss(Number(ts[1])));
    else if (ts && VIDEO && Number(ts[1]) >= VIDEO) problems.push('a time link at ' + label + ', past the end of the recording. Run the gate again.');
  }
  // No web address shows as text, the recording's least of all, with or without its https:// in front.
  if (/fathom\.video|https?:\/\/|\bwww\./i.test(body.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&'))) {
    problems.push('a web address shows as text on the page; the recording may only sit inside a link');
  }
  if (/<(script|iframe|form)\b/i.test(body)) problems.push('script, iframe or form in the page');
  if (problems.length) {
    console.log('PROBLEMS, nothing was written:');
    for (const p of problems) console.log(' - ' + noLinks(p));
    process.exit(1);
  }

  const html = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
    + '<meta name="robots" content="noindex, nofollow">\n<meta name="referrer" content="no-referrer">\n'
    + '<title>' + tx(P.title) + '</title>\n'
    + '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
    + '<link rel="stylesheet" href="' + attr(FONTS) + '">\n'
    + '<style>' + CSS + '</style>\n</head>\n<body>\n<div class="wrap">\n' + body + '\n</div>\n</body>\n</html>\n';
  fs.writeFileSync(path.join(AUD, 'audit.html'), html);

  console.log('wrote ' + path.join(path.basename(CALL), 'audit', 'audit.html') + '  ' + Math.round(Buffer.byteLength(html) / 1024) + ' KB');
  console.log('score ' + got + ' of ' + outOf + ' | ' + unsettled.length + ' lines for James | ' + list(P.went_well).length + ' went well, '
    + list(P.to_change).length + ' to change');
  console.log('stills ' + STILL.size + ' | quote times ' + timedQuotes + ' | time links ' + timeLinks
    + (!SHARE ? ' | no recording link, so times are plain'
      : !LINKS ? ' | times are plain: the recording was edited after it was transcribed'
        : quotesLink || !hasTimes ? ' | times open the recording'
          : ' | only the stills open the recording: its length could not be read, so quote times are transcript times'));
}

// Nothing this prints may carry the recording link, so even an unexpected stop is reported masked.
try { await main(); } catch (e) {
  console.error('build-page stopped: ' + noLinks(e && e.message ? e.message : e).split('\n')[0]);
  process.exit(1);
}
