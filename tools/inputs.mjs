// Cuts the standard into small reading files for the pass that audits one call. Reading a 70 KB
// JSON file is not how anyone scores a call well, so the standard goes out as four short documents
// in the order an auditor needs them.
//
// usage: node tools/inputs.mjs <callDir>
import fs from 'node:fs';
import path from 'node:path';
import { SKILL, readJson, callDir } from './lib.mjs';

if (!process.argv[2]) { console.error('usage: node tools/inputs.mjs <call name or folder>'); process.exit(1); }
const CALL = callDir(process.argv[2]);
const S = readJson(path.join(SKILL, 'standard', 'standard.rep.json'));
const OUT = path.join(CALL, 'audit', 'inputs');
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- the moves
const mv = ['# The moves', '',
  'Each line is one thing the standard asks for, in the order it comes on a call. "How often" says',
  'how established the move is on the calls the standard was built from. A few are marked NOT A',
  'TARGET: they describe something that happens on those calls which a rep is NOT asked to copy, and',
  'the line says what to do instead. Record plainly whether the rep did it, either way.', ''];
for (const st of S.stages) {
  mv.push('## ' + st.stage, 'Objective: ' + st.objective,
    st.minutes_typical ? 'Usually runs: ' + st.minutes_typical : '', '');
  for (const m of st.moves) {
    mv.push(m.id + ' [' + m.how_often + '] ' + m.what);
    if (m.not_a_target) mv.push('    NOT A TARGET. Instead: ' + m.instead);
    if (m.example) mv.push('    example: "' + m.example.quote + '"');
  }
  if (st.avoid.length) mv.push('', 'Avoid in this stage:', ...st.avoid.map((a) => '  - ' + a));
  mv.push('');
}
fs.writeFileSync(path.join(OUT, 'moves.md'), mv.filter((l) => l !== undefined).join('\n'));

// ---------------------------------------------------------------- the scorecard
const sc = ['# The scorecard', '',
  'Twenty eight lines. Each is scored 2, 1 or 0, and every score must cite evidence from the',
  'recording. If the recording cannot settle a line, score it null and say what is missing: a',
  'guessed score is worse than an honest gap.', ''];
for (const c of S.scorecard) {
  sc.push('## ' + c.id + ' [' + c.stage + '] ' + c.criterion,
    '2 = ' + c.score_2, '1 = ' + c.score_1, '0 = ' + c.score_0,
    'Evidence to cite: ' + c.evidence_to_cite, '');
}
fs.writeFileSync(path.join(OUT, 'scorecard.md'), sc.join('\n'));

// ---------------------------------------------------------------- questions
const qb = ['# What prospects ask, and the short answer', '',
  'Use this to recognise what was asked and to judge the answer that was given. A price in here is',
  'the figure on the packages slide: on a live call read it off the slide in front of you rather',
  'than from memory. Where an answer says to take something to James, that decision belongs to',
  'James and not the rep: a rep who routed it to James did it right. Where an answer reads HELD',
  'BACK, the company has not settled its line yet: the rep should not be marked down for it, and',
  'the question belongs in the list for James.', ''];
for (const q of S.question_bank) {
  qb.push('## ' + q.id + ' ' + q.theme,
    'Asked like: ' + q.asked_like.map((a) => '"' + a + '"').join(' | '),
    'Short answer: ' + (q.answer || 'HELD BACK, waiting on James.'), '');
}
fs.writeFileSync(path.join(OUT, 'questions.md'), qb.join('\n'));

// ---------------------------------------------------------------- patterns
const pt = ['# Tie-downs, temperature checks, and the price moment', '', '## Tie-downs',
  ...S.tie_downs.map((t) => '- ' + t.pattern + '  WHEN: ' + t.when),
  '', '## Temperature checks',
  ...S.temperature_checks.map((t) => '- ' + t.pattern + '  WHEN: ' + t.when),
  '', '## The price moment', S.price_moment.pattern, '',
  ...S.price_moment.steps.map((s) => '- ' + s), ''];
fs.writeFileSync(path.join(OUT, 'patterns.md'), pt.join('\n'));

for (const f of fs.readdirSync(OUT)) {
  console.log(f.padEnd(16) + Math.round(fs.statSync(path.join(OUT, f)).size / 1024) + ' KB');
}
console.log('stages ' + S.stages.length
  + ' | moves ' + S.stages.reduce((a, s) => a + s.moves.length, 0)
  + ' | scorecard ' + S.scorecard.length
  + ' | question themes ' + S.question_bank.length
  + ' (' + S.question_bank.filter((q) => !q.answer).length + ' answers held back)');
