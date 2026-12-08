// Turns a gated page.json into the page the rep reads. One self contained HTML file, no server,
// no internet. Marks come from page.json and are never retyped here.
//
// usage: node tools/build-page.mjs <callDir>
// in:   <callDir>/audit/page.json  (must have passed tools/gate.mjs)
// out:  <callDir>/audit/audit.html
import fs from 'node:fs';
import path from 'node:path';
import { SKILL, readJson, callDir } from './lib.mjs';

if (!process.argv[2]) { console.error('usage: node tools/build-page.mjs <call name or folder>'); process.exit(1); }
const CALL = callDir(process.argv[2]);
const AUD = path.join(CALL, 'audit');
const P = readJson(path.join(AUD, 'page.json'));
const S = readJson(path.join(SKILL, 'standard', 'standard.rep.json'));
const CRIT = Object.fromEntries(S.scorecard.map((c) => [c.id, c]));

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const WORD = { 2: 'Did it', 1: 'Part of it', 0: 'Missed it' };
const CLS = { 2: 'g', 1: 'a', 0: 'r' };

// After a trimmed start the gate gives a quote its video time too, and the video is what a rep
// scrubs, so both are shown rather than one that sends them to the wrong minute.
const quote = (q) => (!q ? '' : '<blockquote>' + esc(q.quote)
  + (q.at ? '<cite>' + esc(q.at_video ? q.at + ' in the transcript, about ' + q.at_video + ' in the video' : q.at)
    + '</cite>' : '') + '</blockquote>');

const block = (title, items, withNext) => {
  if (!items || !items.length) return '';
  return '<section><h2>' + esc(title) + '</h2>' + items.map((it) => '<div class="item">'
    + '<h3>' + esc(it.headline) + '</h3>'
    + (it.why ? '<p>' + esc(it.why) + '</p>' : '')
    + quote(it.evidence)
    + (withNext && it.next_time ? '<p class="next"><b>Next time:</b> ' + esc(it.next_time) + '</p>' : '')
    + '</div>').join('') + '</section>';
};

const scored = Object.entries(P.scores);
const got = scored.filter(([, v]) => v.score !== null).reduce((a, [, v]) => a + v.score, 0);
const outOf = scored.filter(([, v]) => v.score !== null).length * 2;
const unsettled = scored.filter(([, v]) => v.score === null);

const rows = scored.map(([id, v]) => '<tr class="' + (v.score === null ? 'u' : CLS[v.score]) + '">'
  + '<td class="c">' + (v.score === null ? 'Ask James' : esc(WORD[v.score])) + '</td>'
  + '<td><div class="crit">' + esc(CRIT[id] ? CRIT[id].criterion : '') + '</div>'
  + '<div class="rz">' + esc(v.reason) + '</div>'
  + (v.evidence ? quote(v.evidence) : '') + '</td></tr>').join('');

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(P.title)}</title>
<style>
  :root{--ink:#1b1f24;--mut:#667085;--line:#e5e8ec;--g:#167a4a;--a:#a16207;--r:#b42318;--bg:#f6f7f9}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 -apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
  .wrap{max-width:820px;margin:0 auto;padding:34px 20px 90px}
  .eyebrow{font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:var(--mut);font-weight:650}
  h1{font-size:30px;line-height:1.2;margin:6px 0 4px;letter-spacing:-.4px}
  .meta{color:var(--mut);font-size:13.5px;margin-bottom:22px}
  .score{background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px 20px;margin:0 0 24px;
    display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
  .score b{font-size:30px;letter-spacing:-.5px}
  .score span{color:var(--mut);font-size:13.5px}
  .lead p{font-size:17px}
  section{background:#fff;border:1px solid var(--line);border-radius:12px;padding:4px 22px 18px;margin:0 0 18px}
  h2{font-size:19px;margin:20px 0 10px;letter-spacing:-.2px}
  h3{font-size:15.5px;margin:18px 0 5px}
  .item{border-top:1px solid #f0f2f4;padding-top:2px}
  .item:first-of-type{border-top:0}
  p{margin:0 0 10px}
  blockquote{margin:10px 0;padding:9px 14px;border-left:3px solid #d7dbe0;background:#fafbfc;
    color:#374151;font-size:14.5px}
  cite{display:block;font-style:normal;color:var(--mut);font-size:12px;margin-top:4px}
  .next{background:#f0fdf4;border:1px solid #bbf7d0;border-radius:7px;padding:8px 12px;font-size:14.5px}
  table{width:100%;border-collapse:collapse;margin:8px 0 4px}
  td{border-top:1px solid var(--line);padding:11px 8px;vertical-align:top}
  td.c{width:104px;font-size:12px;font-weight:700;white-space:nowrap}
  tr.g td.c{color:var(--g)} tr.a td.c{color:var(--a)} tr.r td.c{color:var(--r)} tr.u td.c{color:var(--mut)}
  .crit{font-size:14.5px} .rz{color:var(--mut);font-size:13.5px;margin-top:3px}
  ul{margin:0 0 12px;padding-left:20px} li{margin:0 0 7px}
  .ask{background:#fffbeb;border:1px solid #fde68a}
  .clock{background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px 14px;font-size:14px;margin:14px 0 18px}
  .foot{color:var(--mut);font-size:12.5px;margin-top:26px}
</style></head><body><div class="wrap">
  <div class="eyebrow">${esc(P.eyebrow)}</div>
  <h1>${esc(P.title)}</h1>
  <div class="meta">${esc(P.meta)}</div>
  ${P.clock_note ? '<div class="clock">' + esc(P.clock_note) + '</div>' : ''}

  <div class="score"><b>${got} of ${outOf}</b>
    <span>on the ${scored.length - unsettled.length} lines this recording could settle${unsettled.length ? ', with ' + unsettled.length + ' left for James' : ''}</span></div>

  <section class="lead">${(P.lead || []).map((l) => '<p>' + esc(l) + '</p>').join('')}</section>

  ${block('What went well', P.went_well, false)}
  ${block('What to change', P.to_change, true)}

  ${(P.questions || []).length ? '<section><h2>What they asked you</h2>'
    + P.questions.map((q) => '<div class="item"><h3>' + esc(q.asked) + '</h3>'
      + quote(q.evidence)
      + '<p>' + esc(q.how_it_went) + '</p>'
      + (q.say_next_time ? '<p class="next"><b>Next time:</b> ' + esc(q.say_next_time) + '</p>' : '')
      + '</div>').join('') + '</section>' : ''}

  <section><h2>The twenty eight lines</h2><table>${rows}</table></section>

  ${(P.checklist || []).length ? '<section><h2>Before your next call</h2><ul>'
    + P.checklist.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul></section>' : ''}

  ${(P.ask_james || []).length ? '<section class="ask"><h2>Worth asking James</h2><ul>'
    + P.ask_james.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul></section>' : ''}

  <div class="foot">${esc(P.method || '')}</div>
</div></body></html>
`;

fs.writeFileSync(path.join(AUD, 'audit.html'), html);
console.log('wrote ' + path.join(path.basename(CALL), 'audit', 'audit.html')
  + '  ' + Math.round(Buffer.byteLength(html) / 1024) + ' KB');
console.log('score ' + got + ' of ' + outOf
  + ' | ' + unsettled.length + ' lines for James'
  + ' | ' + (P.went_well || []).length + ' went well, ' + (P.to_change || []).length + ' to change');
