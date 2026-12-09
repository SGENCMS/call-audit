// Turns a gated page.json into the page the rep reads: the Dispenza dark page, laid out like the audit page
// James approved. Every point is backed by the moments that show it (who said it, their words, a note),
// with stills and strips of what was on screen, tables where numbers matter, the lines to say next time,
// and every time linked to the rep's own recording.
//
// One self contained HTML file with no script and no server. The stills are inside it. Only the fonts
// load from Google Fonts, when the computer is online; offline the page uses the computer's own fonts
// and reads the same. It is dark whatever the viewer's own setting, and a printed copy comes out light
// so it stays readable on paper. Marks come from page.json and are never retyped here.
//
// An item is told in blocks (p, ev, fig, table, timetable, why, next, say, james, sub, fold) or, on a page
// written before blocks, in the older simple fields (why, evidence, next_time, still). Both draw. A question
// is either what they asked and what was said back, marked good, part or miss, or the older form.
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
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const inWords = (n) => (n >= 0 && n < NUM.length ? NUM[n] : String(n));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const joinAnd = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1));
const stop = (s) => { const t = String(s ?? '').trim(); return /[.!?:]$/.test(t) ? t : t + '.'; };

// The dark values are the default whatever the viewer's own setting. The light ones only print. The rules
// for moments, tables, folds, the James box and the answer marks are the approved page's own.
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
.pill.keep{background:var(--keep-bg);color:var(--keep)} .pill.change{background:var(--change-bg);color:var(--change)} .pill.bad{background:var(--bad-bg);color:var(--bad)} .pill.wait{background:var(--chip);color:var(--accent)}
.pill.mini{font-size:.66rem;padding:.3rem .4rem;margin-right:.3rem}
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
.who{font:600 .72rem/1 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-right:.25rem}
.qt{font-weight:500}
.obs{color:var(--muted)}
.note{display:block;margin-top:.15rem;color:var(--muted);font-size:.9rem}
.note.tt{font:500 .75rem/1.5 var(--font-mono);font-variant-numeric:tabular-nums}
.lab{font:600 .72rem/1 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-right:.4rem}
.why .lab{color:var(--change)} .why.won .lab{color:var(--keep)}
figure{margin:0;display:flex;flex-direction:column;gap:.5rem}
figure img{display:block;width:100%;max-width:100%;height:auto;border:1px solid var(--line);border-radius:.4rem;background:#111}
figure.small img{width:auto;max-width:min(100%,20rem)}
figcaption{color:var(--muted);font-size:.875rem;display:grid;grid-template-columns:minmax(4.1rem,max-content) minmax(0,1fr);gap:.75rem;align-items:start}
figcaption>.t{justify-self:start}
figure.strip figcaption{display:block}
.frames{display:grid;gap:.6rem;grid-template-columns:repeat(3,minmax(0,1fr))}
.frames.c2{grid-template-columns:repeat(2,minmax(0,1fr))} .frames.c4{grid-template-columns:repeat(4,minmax(0,1fr))} .frames.c5{grid-template-columns:repeat(5,minmax(0,1fr))}
.fr{display:flex;flex-direction:column;align-items:flex-start;gap:.35rem;min-width:0}
.next,.say,.rec{background:var(--surface);border:1px solid var(--line);border-radius:.5rem;padding:1rem 1.1rem}
.next,.say{display:flex;flex-direction:column;gap:.6rem}
.next h4{color:var(--keep)} .say h4{color:var(--accent)}
.next ul{margin:0;padding-left:1.15rem;display:flex;flex-direction:column;gap:.35rem}
.say ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.6rem}
.say li{display:flex;flex-direction:column;gap:.2rem} .say li .lab{margin:0}
.rec .lab{color:var(--keep)}
.tbl{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.92rem;font-variant-numeric:tabular-nums}
caption{text-align:left;font:600 .8rem/1.3 var(--font-display);letter-spacing:.07em;text-transform:uppercase;color:var(--muted);padding-bottom:.5rem}
th,td{text-align:left;padding:.5rem .6rem;border-bottom:1px solid var(--line);vertical-align:top}
th{font:600 .72rem/1.3 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.r{text-align:right;white-space:nowrap} th.r{white-space:normal}
tfoot td{font-weight:600;border-bottom:0}
table.tally{max-width:26rem;margin-bottom:.5rem} table.tally td:first-child{color:var(--muted)}
details.fold>summary{cursor:pointer;color:var(--accent);font-weight:500}
details.fold>.tuck{display:flex;flex-direction:column;gap:1rem;margin-top:.8rem}
details.fold.open-all>.pt:first-of-type{margin-top:.8rem}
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
@media (max-width:30rem){.ev li,figcaption{grid-template-columns:minmax(0,1fr);gap:.3rem} .frames.c3,.frames.c4,.frames.c5{grid-template-columns:repeat(2,minmax(0,1fr))} .frames.wide{grid-template-columns:minmax(0,1fr)} table{font-size:.85rem} th,td{padding:.45rem .3rem}}
@media print{
  :root{--bg:#f6f5f9;--surface:#ffffff;--ink:#1b1924;--muted:#5f5b6e;--line:#dcd8e6;--accent:#5f38c9;--chip:#ece6fa;--keep:#17683f;--keep-bg:#e3f2e8;--change:#8f4407;--change-bg:#fbebd8;--bad:#a1261d;--bad-bg:#fbe5e2;color-scheme:light}
  body{font-size:10.5pt}
  .wrap{max-width:none;padding-block:0;gap:1.5rem}
  figure,.next,.say,.rec,.ev li,tr,.fr,.line,.tile{break-inside:avoid}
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
  const timeLink = (sec, title) => {
    timeLinks++;
    return '<a class="t" href="' + attr(hrefAt(sec)) + '" target="_blank" rel="noopener noreferrer"' + (title ? ' title="' + attr(title) + '"' : '')
      + '>' + mmss(sec) + '</a>';
  };
  // A second on the VIDEO clock: a still, a frame of a strip, something seen. On an edited recording it
  // says so, because the quote times on that page are transcript times.
  const videoChip = (sec) => (LINKS ? timeLink(sec) : '<span class="t">' + mmss(sec) + (CLOCK === 'edited' ? ' in the video' : '') + '</span>');

  // A quote shows its place in the video, which is what the link opens: one clock on the page, as on the
  // approved page, with the trim explained once at the top and in How this audit was done. After a trimmed
  // start the transcript time rides along as the chip's title, for anyone matching a line to
  // transcript.txt. A quote from the part that was trimmed off has no place in the video, so its
  // transcript time shows under it.
  let timedQuotes = 0;
  const quoteParts = (q) => {
    const cut = Boolean(OFFSET && q.at && !q.at_video);
    const title = q.at && q.at_video ? q.at + ' in the transcript' : '';
    let chip = '';
    if (q.at) {
      timedQuotes++;
      chip = cut ? '<span class="t">cut</span>'
        : LINKS && Number.isInteger(q.t_video) ? timeLink(q.t_video, title)
          : '<span class="t"' + (title ? ' title="' + attr(title) + '"' : '') + '>' + esc(q.at_video || q.at) + '</span>';
    }
    const tt = cut ? '<span class="note tt">' + esc(q.at) + ' in the transcript, in the part trimmed off the start of the video</span>' : '';
    return { chip, tt };
  };
  // The older form: one quote under its item or its line.
  const quote = (q) => {
    if (!q || typeof q.quote !== 'string' || !q.quote.trim()) return '';
    const { chip, tt } = quoteParts(q);
    return '<ul class="ev"><li' + (chip ? '' : ' class="nt"') + '>' + chip + '<div><span class="qt">“' + esc(q.quote.trim())
      + '”</span>' + tt + '</div></li></ul>';
  };

  // ------------------------------------------------------------------ the moments that show a point
  // Each one: its time, who said it ("You" for the rep, or the person's name as page.json lists it in
  // people), their exact words, then the note. Something seen carries its label and what can be seen.
  const PEOPLE = list(P.people).filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim());
  const whoName = (w) => {
    const s = String(w ?? '').trim();
    if (s.toLowerCase() === 'you') return 'You';
    return PEOPLE.find((n) => n.toLowerCase() === s.toLowerCase()) || s;
  };
  let quoted = 0; let seen = 0;
  const moment = (m) => {
    if (isObj(m) && Number.isInteger(m.see)) {
      seen++;
      return '<li>' + videoChip(m.see) + '<div><span class="who">' + esc(m.label || 'On screen') + '</span> <span class="obs">'
        + tx(m.note) + '</span></div></li>';
    }
    if (!isObj(m) || typeof m.quote !== 'string' || !m.quote.trim()) return '';
    quoted++;
    const { chip, tt } = quoteParts(m);
    return '<li' + (chip ? '' : ' class="nt"') + '>' + chip + '<div>' + (m.who ? '<span class="who">' + esc(whoName(m.who)) + '</span> ' : '')
      + '<span class="qt">“' + esc(m.quote.trim()) + '”</span>' + tt + (m.note ? '<span class="note">' + tx(m.note) + '</span>' : '') + '</div></li>';
  };
  const moments = (ms) => { const items = list(ms).map(moment).join(''); return items ? '<ul class="ev">' + items + '</ul>' : ''; };

  // ------------------------------------------------------------------ the stills, inside the page
  // A still is one picture with its time beside the caption. A strip is a row of them, each frame cut with
  // the same crop and carrying its own time, then one caption under the row.
  const take = (secs) => 'node tools/stills.mjs ' + callArg(CALL) + ' ' + secs.join(' ');
  const picture = async (sec, crop, width, where) => {
    const file = path.join(CALL, 'stills', stillName(sec));
    if (!fs.existsSync(file)) {
      problems.push(where + ': there is no still file stills/' + stillName(sec) + '. Grab it with: ' + take([sec]) + ', then run the gate again.');
      return null;
    }
    // A still that is not a picture (an empty file left by a grab that drew nothing) is named, with
    // the command that takes it again, instead of stopping the build with a message that names nothing.
    try {
      let img = sharp(file);
      const m = await sharp(file).metadata();
      if (!(m.width > 0 && m.height > 0)) throw new Error('no picture');
      if (crop) {
        const c = crop;
        const fits = ['left', 'top', 'width', 'height'].every((x) => Number.isInteger(c[x])) && c.left >= 0 && c.top >= 0
          && c.width > 0 && c.height > 0 && c.left + c.width <= m.width && c.top + c.height <= m.height;
        if (!fits) { problems.push(where + ': the crop does not fit inside the still. Run the gate first.'); return null; }
        img = img.extract({ left: c.left, top: c.top, width: c.width, height: c.height });
      }
      return await img.resize({ width, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer({ resolveWithObject: true });
    } catch {
      problems.push(where + ': stills/' + stillName(sec) + ' is not a picture. Take it again with: ' + take([sec]) + ', then run the gate again.');
      return null;
    }
  };
  const img = (r, alt) => '<img src="data:image/jpeg;base64,' + r.data.toString('base64') + '" width="' + r.info.width + '" height="'
    + r.info.height + '" alt="' + attr(alt) + '">';
  const single = async (st, where, alt) => {
    const sec = st.video_second;
    if (!Number.isInteger(sec) || sec < 0) { problems.push(where + ': video_second is not a whole second. Run the gate first.'); return ''; }
    const r = await picture(sec, st.crop, 1200, where);
    if (!r) return '';
    return '<figure class="still' + (st.small === true ? ' small' : '') + '">' + img(r, alt || 'What was on screen at ' + mmss(sec) + ' in the video')
      + '<figcaption>' + videoChip(sec) + '<span>' + tx(st.caption) + '</span></figcaption></figure>';
  };
  const COLS = { 2: 2, 3: 3, 4: 4, 5: 3, 6: 3, 7: 4, 8: 4, 9: 3, 10: 5, 11: 4, 12: 4 };
  let frames = 0; let maxGap = 0;
  const strip = async (f, where) => {
    const secs = list(f.strip);
    if (secs.length < 2 || !secs.every((s) => Number.isInteger(s) && s >= 0)) { problems.push(where + ': strip is not a list of whole seconds. Run the gate first.'); return ''; }
    const shots = [];
    for (const sec of secs) shots.push(await picture(sec, f.crop, 640, where));
    if (shots.some((r) => !r)) return '';
    frames += secs.length;
    for (let k = 1; k < secs.length; k++) maxGap = Math.max(maxGap, secs[k] - secs[k - 1]);
    // A wide, low crop, such as a row of camera tiles, drawn three across shrinks too far to read the
    // speaking bars on it, so it goes two across, and one across on a phone.
    const wide = isObj(f.crop) && f.crop.height > 0 && f.crop.width / f.crop.height > 2.2;
    return '<figure class="strip"><div class="frames ' + (wide ? 'c2 wide' : 'c' + (COLS[secs.length] || 4)) + '">'
      + shots.map((r, k) => '<div class="fr">' + img(r, stop(f.alt) + ' Frame ' + (k + 1) + ' of ' + secs.length + '.') + videoChip(secs[k]) + '</div>').join('')
      + '</div><figcaption>' + tx(f.caption) + '</figcaption></figure>';
  };
  // The older form: a still on a went_well, to_change or questions item.
  const STILL = new Map();
  for (const k of ['went_well', 'to_change', 'questions']) {
    for (const [i, it] of list(P[k]).entries()) {
      if (!it || !it.still) continue;
      const html = await single(it.still, 'page.' + k + '[' + i + '].still', '');
      if (html) STILL.set(it.still, html);
    }
  }
  // A fig block, wherever it sits in an item's blocks, a fold included.
  const FIG = new Map();
  const figsIn = (bs, where) => list(bs).flatMap((b, i) => {
    if (!isObj(b)) return [];
    if (isObj(b.fig)) return [[b.fig, where + '[' + i + '].fig']];
    if (isObj(b.fold)) return figsIn(b.fold.blocks, where + '[' + i + '].fold.blocks');
    return [];
  });
  let strips = 0;
  for (const k of ['went_well', 'to_change']) {
    for (const [i, it] of list(P[k]).entries()) {
      if (!isObj(it) || !Array.isArray(it.blocks)) continue;
      for (const [f, where] of figsIn(it.blocks, 'page.' + k + '[' + i + '].blocks')) {
        const html = Array.isArray(f.strip) ? await strip(f, where) : await single(f, where, f.alt);
        if (html) { FIG.set(f, html); if (Array.isArray(f.strip)) strips++; }
      }
    }
  }
  const stillOf = (it) => (it && it.still ? STILL.get(it.still) || '' : '');
  const nextBox = (text) => (text ? '<div class="next"><h4>Next time</h4><p>' + tx(text) + '</p></div>' : '');

  // ------------------------------------------------------------------ an item's blocks
  // A table's columns of figures are set to the right, as the approved page sets them.
  const FIGURE = /^[~+]?[$£€]?\s?\d[\d,.]*\s?(%|k|x)?$/i;
  let tables = 0; let folds = 0;
  const table = (t) => {
    tables++;
    const head = list(t.head); const rows = list(t.rows).map(list);
    const right = head.map((_, c) => c > 0 && rows.some((r) => String(r[c] ?? '').trim())
      && rows.every((r) => { const v = String(r[c] ?? '').trim(); return !v || FIGURE.test(v); }));
    const cell = (tag, v, c) => '<' + tag + (right[c] ? ' class="r"' : '') + '>' + tx(v) + '</' + tag + '>';
    return '<div class="tbl"><table>' + (t.caption ? '<caption>' + tx(t.caption) + '</caption>' : '')
      + '<thead><tr>' + head.map((h, c) => cell('th', h, c)).join('') + '</tr></thead><tbody>'
      + rows.map((r) => '<tr>' + r.map((v, c) => cell('td', v, c)).join('') + '</tr>').join('') + '</tbody></table></div>'
      + (t.note ? '<p class="aside">' + tx(t.note) + '</p>' : '');
  };
  // Where the call's time went, part by part. Each start is a time on the video clock; each length is the
  // next start less this one (the last runs to end, or to the end of the recording), so none is typed.
  let timetables = 0;
  const timetable = (t) => {
    timetables++;
    const rows = list(t.rows).map(list);
    const end = Number.isInteger(t.end) ? t.end : Math.round(VIDEO);
    if (!end || rows.length < 2 || !rows.every((r) => Number.isInteger(r[0]))) { problems.push('a timetable the gate has not passed. Run the gate first.'); return ''; }
    const len = (i) => (i + 1 < rows.length ? rows[i + 1][0] : end) - rows[i][0];
    return '<div class="tbl"><table>' + (t.caption ? '<caption>' + tx(t.caption) + '</caption>' : '')
      + '<thead><tr><th>Starts</th><th>What</th><th class="r">Length</th></tr></thead><tbody>'
      + rows.map((r, i) => '<tr><td>' + videoChip(r[0]) + '</td><td>' + tx(r[1]) + '</td><td class="r">' + mmss(len(i)) + '</td></tr>').join('')
      + '</tbody><tfoot><tr><td></td><td>' + tx(t.total_label || 'In all') + '</td><td class="r">' + mmss(end - rows[0][0]) + '</td></tr></tfoot></table></div>'
      + (t.note ? '<p class="aside">' + tx(t.note) + '</p>' : '');
  };
  // Lines from the standard: each move's own example line, printed from standard.rep.json, so the words
  // shown are the standard's and are never typed into page.json.
  const MOVES = new Map();
  for (const st of list(S.stages)) for (const m of list(st.moves)) MOVES.set(m.id, m);
  let sayLines = 0;
  const sayBox = (v) => '<div class="say"><h4>How the standard says it</h4><ul>' + list(v).map((e) => {
    const m = isObj(e) ? MOVES.get(String(e.move ?? '').trim()) : null;
    if (!m || !m.example || typeof m.example.quote !== 'string' || !m.example.quote.trim()) { problems.push('a line from the standard that is not in it. Run the gate first.'); return ''; }
    sayLines++;
    return '<li><span class="lab">' + tx(e.label) + '</span><span class="qt">“' + esc(m.example.quote.trim()) + '”</span>'
      + (e.note ? '<span class="note">' + tx(e.note) + '</span>' : '') + '</li>';
  }).join('') + '</ul></div>';
  const block = (b, kind) => {
    if (!isObj(b)) return '';
    const [k] = Object.keys(b);
    const v = b[k];
    switch (k) {
      case 'p': return '<p>' + tx(v) + '</p>';
      case 'sub': return '<h4>' + tx(v) + '</h4>';
      case 'ev': return moments(v);
      case 'fig': return FIG.get(v) || '';
      case 'table': return table(v);
      case 'timetable': return timetable(v);
      case 'why': return '<p class="why' + (kind === 'keep' ? ' won' : '') + '"><span class="lab">Why it matters</span> ' + tx(v) + '</p>';
      case 'next': return '<div class="next"><h4>Next time</h4><ul>' + list(v).map((x) => '<li>' + tx(x) + '</li>').join('') + '</ul></div>';
      case 'say': return sayBox(v);
      case 'james': return '<aside class="say"><h4>For James</h4><p>' + tx(v) + '</p></aside>';
      case 'fold':
        folds++;
        return '<details class="fold"><summary>' + tx(v.label) + '</summary><div class="tuck">' + blocks(v.blocks, kind) + '</div></details>';
      default:
        problems.push('a block the page does not draw (' + noLinks(k) + '). Run the gate first.');
        return '';
    }
  };
  const blocks = (bs, kind) => list(bs).map((b) => block(b, kind)).join('\n');
  const keepItem = (it) => '<article class="pt"><h3>' + tx(it.headline) + '</h3>'
    + (Array.isArray(it.blocks) ? blocks(it.blocks, 'keep') : (it.why ? '<p>' + tx(it.why) + '</p>' : '') + quote(it.evidence) + stillOf(it)) + '</article>';
  const changeItem = (it, i) => '<article class="pt"><h3><span class="n">' + (i + 1) + '</span><span>' + tx(it.headline) + '</span></h3>'
    + (Array.isArray(it.blocks) ? blocks(it.blocks, 'change')
      : (it.why ? '<p>' + tx(it.why) + '</p>' : '') + quote(it.evidence) + stillOf(it) + nextBox(it.next_time)) + '</article>';

  // ------------------------------------------------------------------ the questions
  // What they asked, in their words, then what you said back (or that you did not), marked good, part or
  // miss, then the short answer for next time. All of them sit behind one tap, as on the approved page.
  const QMARK = { good: ['Good answer', 'keep'], part: ['Part of it', 'change'], miss: ['Missed it', 'bad'] };
  const asked = (q) => isObj(q) && ('ask' in q || 'said' in q || 'mark' in q);
  const newQuestion = (q) => {
    const [word, cls] = QMARK[q.mark] || ['', 'wait'];
    const back = isObj(q.said) ? moment({ ...q.said, who: 'you' })
      : '<li class="none"><span aria-hidden="true"></span><div><span class="who">You</span> <span class="obs">No answer on the call.</span></div></li>';
    return '<article class="pt"><ul class="ev">' + moment(q.ask) + back + '</ul>'
      + '<p>' + (word ? '<span class="pill ' + cls + ' mini">' + word + '</span> ' : '') + tx(q.note) + '</p>'
      + (q.say_next_time ? '<p class="rec"><span class="lab">Say next time</span> ' + tx(q.say_next_time) + '</p>' : '') + '</article>';
  };
  const oldQuestion = (q) => '<article class="pt"><h3>' + tx(q.asked) + '</h3>' + quote(q.evidence)
    + (q.how_it_went ? '<p>' + tx(q.how_it_went) + '</p>' : '') + stillOf(q) + nextBox(q.say_next_time) + '</article>';

  // ------------------------------------------------------------------ the section headings
  // The approved page's own wording, unless page.json names its own in headings. The questions are named
  // for whoever asked them, not for everyone on the call. The line under a heading can be named in intros.
  const HD = isObj(P.headings) ? P.headings : {};
  const askers = [...new Set(list(P.questions).filter((q) => asked(q) && isObj(q.ask)).map((q) => whoName(q.ask.who))
    .filter((n) => n && n !== 'You'))];
  const named = askers.length ? askers : PEOPLE;
  const H = {
    went_well: 'What you did well',
    to_change: 'What to change, biggest first',
    questions: named.length ? joinAnd(named) + '\'s questions, and what to say next time' : 'Their questions, and what to say next time',
    scores: 'The full audit, line by line',
    checklist: 'Before your next demo',
    ask_james: 'Short answers to get from James',
  };
  for (const k of Object.keys(H)) if (typeof HD[k] === 'string' && HD[k].trim()) H[k] = HD[k].trim();
  const IN = isObj(P.intros) ? P.intros : {};
  const intro = (k, fallback) => (typeof IN[k] === 'string' && IN[k].trim() ? '<p class="aside">' + tx(IN[k].trim()) + '</p>'
    : fallback ? '<p class="aside">' + fallback + '</p>' : '');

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
  // Each line is named the way it reads to the rep (for_you in the standard), then its mark, why it got
  // it, the words behind it, and one thing to act on: "Keep it up" under a 2, "Next time" under the rest.
  const lineHtml = (c) => {
    const v = (P.scores || {})[c.id] || {};
    const [word, cls] = markOf(v);
    return '<article class="line"><p><span class="sc ' + cls + '">' + word + '</span></p><p class="ln">' + tx(c.for_you || c.criterion) + '</p>'
      + (v.reason ? '<p>' + tx(v.reason) + '</p>' : '')
      + (v.score === null && v.ask_james ? '<p class="aside"><span class="lab">For James</span>' + tx(v.ask_james) + '</p>' : '')
      + quote(v.evidence)
      + (typeof v.next === 'string' && v.next.trim() ? '<p class="aside"><span class="lab">' + (v.score === 2 ? 'Keep it up' : 'Next time') + '</span> ' + tx(v.next) + '</p>' : '')
      + '</article>';
  };
  // The marks counted, under the heading, as on the approved page.
  const tallyTable = scored.length ? '<div class="tbl"><table class="tally"><thead><tr><th></th><th class="r">Did it</th><th class="r">Part of it</th><th class="r">Missed it</th>'
    + (unsettled.length ? '<th class="r">Ask James</th>' : '') + '</tr></thead><tbody><tr><td>All ' + scored.length + ' lines</td><td class="r">' + tally(2)
    + '</td><td class="r">' + tally(1) + '</td><td class="r">' + tally(0) + '</td>' + (unsettled.length ? '<td class="r">' + unsettled.length + '</td>' : '')
    + '</tr></tbody></table></div>' : '';
  const stages = groups.map((g) => '<details class="pt stage"><summary><h3>' + tx(STAGE[g.stage] || g.stage) + '</h3><p class="marks">'
    + g.lines.map((c) => { const [word, cls] = markOf((P.scores || {})[c.id]); return '<span class="sc ' + cls + ' mini">' + word + '</span>'; }).join('')
    + '</p></summary>' + g.lines.map(lineHtml).join('') + '</details>').join('\n');

  // ------------------------------------------------------------------ the sections that tell the call
  const WW = list(P.went_well); const TC = list(P.to_change); const QS = list(P.questions);
  const wentWell = WW.length ? '<section class="sec"><h2><span class="pill keep">Keep</span> ' + tx(H.went_well) + '</h2>'
    + intro('went_well', 'These are real, and each one is in the recording. Do them again on your next call.')
    + WW.map(keepItem).join('\n') + '</section>' : '';
  const toChange = TC.length ? '<section class="sec"><h2><span class="pill change">Change</span> ' + tx(H.to_change) + '</h2>'
    + intro('to_change', cap(inWords(TC.length)) + ' thing' + (TC.length === 1 ? '' : 's') + '. Each one shows what happened, why it matters and what to do on your next call.')
    + TC.map(changeItem).join('\n') + '</section>' : '';
  let questions = '';
  if (QS.length && QS.some(asked)) {
    const n = QS.length;
    const marked = ['good', 'part', 'miss'].map((m) => [m, QS.filter((q) => asked(q) && q.mark === m).length]).filter(([, c]) => c);
    const markWord = { good: ' good', part: ' part of it', miss: ' missed' };
    const counted = cap(inWords(n)) + ' question' + (n === 1 ? '' : 's') + ', each in their words with what you said back'
      + (marked.length ? '. Marked ' + joinAnd(marked.map(([m, c]) => inWords(c) + markWord[m])) : '') + '.';
    const open = n === 1 ? 'Open the question' : n === 2 ? 'Open both' : 'Open all ' + inWords(n);
    questions = '<section class="sec"><h2>' + tx(H.questions) + '</h2>' + intro('questions', esc(counted))
      + '<details class="fold open-all"><summary>' + esc(open) + '</summary>'
      + QS.map((q) => (asked(q) ? newQuestion(q) : oldQuestion(q))).join('\n') + '</details></section>';
  } else if (QS.length) {
    questions = '<section class="sec"><h2>' + tx(H.questions) + '</h2>'
      + intro('questions', 'Their words, how your answer landed, and the short answer to give next time.')
      + QS.map(oldQuestion).join('\n') + '</section>';
  }

  // ------------------------------------------------------------------ how this audit was done
  const QUOTES = [];
  const findQuotes = (v) => {
    if (Array.isArray(v)) return v.forEach(findQuotes);
    if (isObj(v)) { if (typeof v.quote === 'string' && v.quote.trim()) QUOTES.push(v); Object.values(v).forEach(findQuotes); }
  };
  findQuotes(P);
  const hasTimes = QUOTES.some((q) => q.at);
  // Said only when the quote times really are links, not just the stills.
  const quotesLink = LINKS && QUOTES.some((q) => q.at && Number.isInteger(q.t_video));
  const span = trimSpan(OFFSET);
  let recording;
  if (SHARE) {
    recording = '<a href="' + attr(SHARE) + '" target="_blank" rel="noopener noreferrer">Your own Fathom recording</a>. ';
    if (CLOCK === 'edited') recording += 'It was edited after it was transcribed, so the quote times on this page are transcript times, may not match the video, and are not links.';
    else if (CLOCK === 'front_trim') recording += 'Every time on this page is a place in it as it plays today, and opens it there. The first ' + span + ' were trimmed after it was transcribed, so each time here is ' + span + ' earlier than the same line in the transcript.';
    else if (CLOCK === 'agree') recording += 'Every time on this page is a place in it as it plays today, and opens it there.';
    else recording += 'Its length could not be read, so the quote times on this page are transcript times and are not links.';
  } else if (hasTimes) {
    recording = 'This page has no link to the recording, so its times are not links.'
      + (CLOCK === 'front_trim' ? ' The first ' + span + ' were trimmed after it was transcribed, so each time here is its place in the video, ' + span + ' earlier than the same line in the transcript.' : '');
  } else {
    recording = 'This audit was made from a transcript file, without the recording’s timing data, so its quotes carry no times.';
  }
  const said = hasTimes
    ? 'Every quote on this page was matched word for word against the recording’s own transcript by a computer program, and its time is the second it starts.'
    : 'Every quote on this page was matched word for word against the transcript by a computer program.';
  // A transcript file on its own may not come from Fathom, and there is no recording to mark from.
  const fromFathom = Boolean(SHARE) || hasTimes;
  const how = [
    ['The recording.', recording],
    ['The words.', esc(said)],
    ['Who said it.', esc(fromFathom
      ? 'Fathom often files a line under the wrong person, so each line here was assigned by what was said, not by the name Fathom put on it.'
      : 'A transcript often puts a line under the wrong person, so each line here was assigned by what was said, not by the name on it.')],
    ['The twenty eight lines.', esc('Each line of the Dispenza demo standard was marked from ' + (fromFathom ? 'the recording and its transcript' : 'the transcript')
      + '. A line the ' + (fromFathom ? 'recording' : 'transcript') + ' could not settle is left for James rather than guessed.')],
  ];
  if (STILL.size || FIG.size) {
    // Said only when it is true of every row on the page: frames one or two seconds apart.
    how.push(['The stills.', esc('Each picture is the screen in the recording at the time beside it, so you can see what was up when it was said.'
      + (strips ? (maxGap <= 2 ? ' A row of pictures is the same view a second or so apart, each frame with its own time.'
        : ' A row of pictures shows the screen at the time under each frame.') : ''))]);
  }
  if (seen) how.push(['What can be seen.', esc('A line marked On camera or On screen is what the recording shows at that second, read from a frame of it.')]);
  if (sayLines) how.push(['The lines from the standard.', esc('The lines under How the standard says it are the standard’s own example lines, printed from it word for word, not written for this page.')]);
  if (timetables) how.push(['The time table.', esc('Each part starts at the time beside it, and its length runs to the start of the next part, so no length was typed.')]);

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
      + P.start_with.map((s) => '<li><strong>' + tx(stop(s.headline)) + '</strong> ' + tx(s.text) + '</li>').join('') + '</ol>'
      + (P.start_with_after ? '<p class="how">' + tx(P.start_with_after) + '</p>' : '') + '</section>' : '',

    wentWell,
    toChange,

    NM && list(NM.items).length ? '<section class="sec"><h2>' + tx(NM.title || 'Before your next meeting') + '</h2>'
      + (NM.intro ? '<p class="aside">' + tx(NM.intro) + '</p>' : '')
      + '<ul class="plain box">' + NM.items.map((x) => '<li>' + tx(x) + '</li>').join('') + '</ul></section>' : '',

    questions,

    '<section class="sec"><h2>' + tx(H.scores) + '</h2>'
      + intro('scores', 'Every line of the Dispenza demo standard, in the order of a call. Open a part of the call to see each line, why it got its mark, the words behind it and what to do next.')
      + tallyTable + stages + '</section>',

    list(P.checklist).length ? '<section class="sec"><h2>' + tx(H.checklist) + '</h2>' + intro('checklist', '') + '<ul class="check">'
      + P.checklist.map((x) => '<li>' + tx(x) + '</li>').join('') + '</ul></section>' : '',

    list(P.ask_james).length ? '<section class="sec"><h2>' + tx(H.ask_james) + '</h2>'
      + intro('ask_james', 'What this recording could not settle, and what James decides. Ask him before your next call.')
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
  console.log('score ' + got + ' of ' + outOf + ' | ' + unsettled.length + ' lines for James | ' + WW.length + ' went well, '
    + TC.length + ' to change | ' + QS.length + ' questions');
  console.log('moments ' + quoted + ' quoted, ' + seen + ' seen | tables ' + tables + (timetables ? ', time tables ' + timetables : '')
    + ' | folds ' + folds + (sayLines ? ' | lines from the standard ' + sayLines : '')
    + ' | scored lines with a next step ' + scored.filter(([, v]) => v && v.score !== null && typeof v.next === 'string' && v.next.trim()).length);
  console.log('stills ' + (STILL.size + FIG.size) + (strips ? ' (' + strips + ' strip' + (strips === 1 ? '' : 's') + ' of ' + frames + ' frames)' : '')
    + ' | quote times ' + timedQuotes + ' | time links ' + timeLinks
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
