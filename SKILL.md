---
name: call-audit
description: Audit one of your own recorded demo calls against the Dispenza demo standard and get back a page you can read in ten minutes: what went well, what to change with a line to say next time, the questions the prospect asked and what to say to each, and all twenty eight scorecard lines marked did it, part of it or missed it. Every quote on the page is checked word for word against the recording and timed from it, so you can jump to any moment and hear it yourself. Nothing is scored from memory and nothing is invented: a line the recording cannot settle is marked for James instead of guessed. Runs on your own machine from a recording link. Invoke with /call-audit <recording link>.
---

# call-audit

## What this is

You recorded a demo. This reads it against the standard and tells you, with evidence, what to keep
doing and what to change. It takes a few minutes and you do not need anybody else to run it.

**The one rule that makes it worth reading: every quote is checked against the recording.** If a
quote is not in the transcript word for word, the gate stops it, and the build refuses any page the
gate has not passed exactly as it stands. Nothing on your page is something you did not say.

## Before the first run

```
cd "<this skill's folder>" && node tools/selftest.mjs
```

It runs a whole audit on a made up sample call and says plainly what to fix if anything fails.
It passed only if it exits 0 and its last line starts ALL CHECKS PASSED.
`node tools/doctor.mjs` is the quick version: it only checks Node, Chrome, the two libraries and the
standard. Installing is covered in `README.md`.

## Running one

```
/call-audit <your recording link>
```

Or with a transcript you already have:

```
/call-audit --transcript path/to/transcript.txt --name "acme-dispensary"
```

## The steps

Follow these in order. Do not skip step 5b or step 6.

Claude Code does not keep a `cd` from one command to the next, so run every step below as ONE
command that starts in this skill's folder, the one this SKILL.md is in (normally
`~/.claude/skills/call-audit`), for example:

```
cd "<this skill's folder>" && node tools/inputs.mjs <name>
```

The tools find a call by its bare name, so `<name>` and `calls/<name>` both work. Give `prep.mjs`,
`stills.mjs` and the self test a long timeout (600000 ms): a long recording takes a few minutes to
fetch, and every still taken from the recording opens it in Chrome. On Windows, use the Bash tool for
these commands, not PowerShell.

### 1. Prepare the call

```
node tools/prep.mjs --share <link> --name <short name>
```

This writes `calls/<name>/` with the transcript, the recording's own timing data, evenly spaced
frames and one sheet of all of them. It is read only: nothing is changed on the recording.

From a transcript file instead: `node tools/prep.mjs --transcript <file> --name <short name>`. That
page has no times, frames or stills, and the gate asks for none.

**`call.json` holds your recording link.** Never print it whole and never open it with a file reader,
and the same goes for `cues.json`. Read the fields you need like this, which leaves the link out:

```
node -e "const c=require('./calls/<name>/call.json'); delete c.share; console.log(c)"
```

`recorded_on` in it is the day the call was recorded, for the page's header. If it is empty, ask the
rep; never guess a date.

If it prints a CLOCK NOTE, the start of the recording was trimmed after it was transcribed. The gate
puts a note on the page and times every quote on the video's clock, so do not write one yourself.
A frame is on the video's clock: the frame at video time v shows transcript time v plus
`video_starts_at_transcript_second` from `call.json`. If it prints a CLOCK WARNING, the recording was
edited somewhere other than the start. The gate says so on the page; do not type a frame time into
the prose, and find a still's moment from the frames, because a transcript time no longer tells you
where it plays in the video.

### 2. Cut the standard into reading files

```
node tools/inputs.mjs calls/<name>
```

Writes `calls/<name>/audit/inputs/`: `moves.md`, `scorecard.md`, `questions.md`, `patterns.md`.

### 3. Read the call

Read `calls/<name>/transcript.txt` end to end before scoring anything. Then look at
`calls/<name>/sheet.jpg`, which shows what was on screen through the call. Note what the slides say
where a number is spoken, because a number said out loud that does not match the slide is one of
the most useful things this audit finds.

**Decide who said each line yourself.** Fathom often puts a line under the wrong speaker, in both
directions: the rep's words filed under the prospect and the prospect's under the rep. So decide
who said each line from what was said, never from the label. Where it matters, check a still at that
second (step 5 says how to take one): a quote going on the page, and the talk share for the last
scorecard line. The video tile with the speaking bars is the person talking. Count the talk share
from that attribution, never from the labels or from the word counts at the top of the transcript.
Every moment on the page says who said it, so this is what puts each line under the right name.

### 4. Score the twenty eight lines

Work through `inputs/scorecard.md`. For each line give a score and a reason:

- **2, 1 or 0** per the wording on that line. The wording is the rule; do not soften it.
- **null** when the recording genuinely cannot settle it, for example the screen share failed, the
  audio dropped, or the call ended before that stage. A null carries `ask_james` saying what is
  missing. **A guessed score is worse than an honest gap**, because the rep checks it and stops
  trusting the whole page.
- Every score cites evidence: one quote in `evidence.quote`, or, when the point is that something
  did not happen, say so in `reason` and leave `evidence` out. `evidence` is always one
  `{ "quote": "..." }`, never a list or a sentence: the page would not show anything else, so the
  gate refuses it.
- A null score carries its own `ask_james`, which the page shows on that line. Put the same point in
  the top level `ask_james` list as well, which the page shows under "Short answers to get from James".
- Every line you score (2, 1 or 0) also carries `next`: one thing to act on, about twelve words, in
  plain words to the rep. The page shows it under the line as "Keep it up" for a 2 and "Next time" for
  a 1 or a 0. On a page told in blocks the gate refuses a scored line without one.

Be strict and be fair. The standard is what a good call looks like, not a wish list. If a line says
"all three", two is a 1 and not a 2.

### 5. Write the page

Write `calls/<name>/audit/page.json`. Each point you make is an item: a short headline and a list of
blocks that say what happened, show the moments in the call that prove it, put what was on screen
beside them, and end with what it won or cost and what to say next time.

```json
{
  "title": "Your call with <prospect>",
  "eyebrow": "Demo audit · <the rep's full name, as the recording shows it>",
  "meta": "Your demo with <first name> (<their role>) and <first name> (<their role>) of <company>, <town and state>. <Weekday>, <date>, <N> minutes. (The date is recorded_on in call.json; if it is empty ask the rep, never guess. Work the weekday out from the date. N is video_seconds from call.json divided by 60 and rounded, and the gate checks it.)",
  "people": ["<the first name of each person on the prospect side>"],
  "lead": ["two or three sentences: how the call went overall, in plain words"],
  "start_with": [
    { "headline": "short", "text": "one or two plain sentences" }
  ],
  "start_with_after": "optional: one line under the three",
  "went_well": [
    { "headline": "short", "blocks": [
      { "p": "what happened" }, { "ev": [ { "who": "you", "quote": "exact words" } ] }, { "why": "what it won" } ] }
  ],
  "to_change": [
    { "headline": "short", "blocks": [
      { "p": "what happened" }, { "ev": [ { "who": "you", "quote": "exact words" } ] }, { "why": "what it cost" },
      { "next": ["the words to say next time"] } ] }
  ],
  "next_meeting": { "title": "Before Thursday", "intro": "optional sentence or two",
    "items": ["what needs to be known before the next meeting", "..."] },
  "questions": [
    { "ask": { "who": "<a name in people>", "quote": "their exact words" },
      "said": { "quote": "your exact words back" },
      "mark": "good",
      "note": "how your answer landed, in plain words",
      "say_next_time": "optional: the short answer from questions.md" }
  ],
  "scores": {
    "S01": { "score": 1, "reason": "one line", "evidence": { "quote": "exact words" },
             "next": "one thing to do next time, about twelve words" },
    "S26": { "score": null, "reason": "what the recording does not show", "ask_james": "what James needs to settle" }
  },
  "checklist": ["up to twelve things to do on the next call"],
  "ask_james": ["up to ten things only James can settle, and anything questions.md holds back"],
  "headings": { "to_change": "optional: a section's own heading in place of the default" },
  "intros": { "questions": "optional: the line under a section's heading, such as the habit to keep from the questions" },
  "method": "one line on how this was made"
}
```

**The blocks.** Every block is an object with exactly one key. One short example of each:

```json
{ "p": "Dana asked what it would cost and you put the slide up without saying a figure." }
{ "ev": [
  { "who": "Dana", "quote": "What would it cost us?" },
  { "who": "you", "quote": "Let me put the packages up so you can see them side by side.", "note": "The slide went up, but no figure was said." },
  { "who": "you", "quote": "Does that sound fair?", "near": 333 },
  { "see": 240, "label": "On screen", "note": "The packages slide, with all three prices on it." }
] }
{ "fig": { "video_second": 240, "crop": { "left": 40, "top": 70, "width": 960, "height": 600 },
  "caption": "The packages slide was up with every figure on it, yet the one Dana asked about was never said aloud.",
  "alt": "The packages slide, three packages with a monthly price on each." } }
{ "fig": { "strip": [161, 162, 163], "crop": { "left": 650, "top": 110, "width": 590, "height": 500 },
  "caption": "Dana's camera, one frame a second as she answers the gap.",
  "alt": "Three frames of the store owner's camera tile, the owner a little closer to the screen in each." } }
{ "table": { "caption": "What was on the slide, and what was said", "head": ["Package", "On the slide", "Said out loud"],
  "rows": [["Starter", "$2,500", "Nothing"], ["Marketing Pro", "$4,200", "Nothing"]],
  "note": "optional: one line under the table" } }
{ "timetable": { "caption": "Where the six minutes went", "rows": [[5, "Hello, and Dana on the store"], [56, "The agenda"],
  [85, "Good news, then the gap"], [211, "What it would cost, and the packages"]], "total_label": "From hello to goodbye" } }
{ "say": [ { "move": "M72", "label": "A plain answer first", "note": "optional: when to use it" },
  { "move": "M71", "label": "Asking for questions" } ] }
{ "why": "A price an owner only sees is a price they work out alone." }
{ "next": ["Read the figure off the slide while it is on screen: \"Marketing Pro is $4,200 a month.\"", "Then stop, and let them speak first."] }
{ "james": "Whether to read one package first or all three is for James to decide." }
{ "sub": "What could have answered it" }
{ "fold": { "label": "The proof that never came up", "blocks": [ { "p": "..." }, { "ev": [ { "who": "Dana", "quote": "exact words" } ] } ] } }
```

- **`p`** says what happened, plainly. Start every item with one.
- **`ev`** lists the moments that show the point. A moment is words that were said,
  `{ "who", "quote", "note" }`, or something seen on the recording, `{ "see", "label", "note" }`.
  `who` is `"you"` for the rep or one of the names in `people`, in any case. `note` is optional on
  a quote, for what the moment adds that the quote does not say, and required on a seen moment. `see`
  is a whole second on the VIDEO clock and `label` is `"On camera"` or `"On screen"`.
- **`fig`** is one still, `{ "video_second", "caption", "alt" }` with an optional `crop` and
  `"small": true`, or a strip of them, `{ "strip": [seconds], "caption", "alt" }`, 2 to 12 seconds in
  order, with an optional `crop` that cuts every frame the same way. `alt` says in words what the
  picture shows, for anyone who cannot see it.
- **`table`** has a `head` of column headings and `rows` with one cell under each heading. A column
  after the first is set to the right when every filled cell in it is a bare figure, such as 59, 13.3,
  $4,200 or 45%; put units such as seconds in the heading, not the cells.
- **`timetable`** shows where the call's time went, part by part. Each row is `[start, "what"]`, the
  start a whole second on the VIDEO clock, each later than the one before. The page links every start
  and works out each length from the next start; the last part runs to `end` (a whole second, optional)
  or to the end of the recording. So never type a length or a total. It needs the recording's length.
- **`say`** lists 1 to 5 lines from the standard, each `{ "move", "label", "note" }`. The page prints
  that move's own example line from the standard under "How the standard says it", so those words are
  never typed into page.json. Pick the move in `moves.md` whose example is the line the rep needed, and
  say in `label` what it is for. A move marked NOT A TARGET is an example of what not to copy, so the
  gate refuses it.
- **`why`** is what it won (`went_well`) or what it cost (`to_change`). **`next`** lists 1 to 5 lines
  to say or moves to make. A `to_change` item has exactly one of each and a `went_well` item at most
  one of each. Neither goes inside a fold, so neither is ever hidden.
- **`james`** is a point only James can answer, shown as an aside for him.
- **`sub`** is a small heading, to split a long item in two.
- **`fold`** holds supporting detail, closed on the page until the rep opens it. It holds blocks, but
  never another fold.

**`people` and `near`.** `people` lists the first names on the prospect side, as they were said on the
call. It is required as soon as any moment or question says who. Each name is one or two words of
letters, at most 24 characters, never "you", and no name twice. When the same words were said more
than once, add `near` to the quote: the whole second on the TRANSCRIPT clock, the clock
`transcript.txt` shows, of the time you mean. `transcript.txt` shows minutes and seconds, so a line at
8:32 is near 512. The gate takes the time closest to it and fails when none is within a minute, or when
two of the times are about as close to it as each other. If you are unsure, leave `near` out: the gate
fails and lists every second the words were said, and you copy the one you mean. Words said once
ignore `near`.

**Questions.** Every question the prospect asked, in their own words (`ask`), with what you said back
(`said`, your exact words, or `null` when you never answered it) and a `mark`: `good`, `part` or
`miss`. A question you never answered is always a `miss`. `note` says how it went, and
`say_next_time` is the short answer from `questions.md`. The page shows them one tap away, each with
its mark.

Rules for the writing:

- **Write to the rep as "you".** This is their page.
- **Write each `to_change` headline as what to do next time**, for example "Share your whole screen,
  not one tab", never as what went wrong. `start_with` copies the three biggest of them word for word.
- **As many points as the call genuinely supports, biggest first.** Typically 5 to 10 in `went_well`
  and 4 to 7 in `to_change`, each list in order of what won or cost the most. Never pad either list
  to reach a number: one thin point makes the rep doubt the strong ones.
- **Every point is backed by all the moments that show it**, usually 3 to 12, each with who said it,
  and a `note` when it adds something the quote does not say. Start the item with a `p` that says
  what happened.
- **Read the recording only where it plainly shows.** An `"On camera"` or `"On screen"` moment is only
  for what is plainly visible on a frame you have looked at, at that second. Never a mood guessed
  from the transcript.
- **Show a reaction with a strip**: frames a second apart from that person's tile, cut with one
  `crop`, so the rep sees how the moment landed.
- **Use a table when the rep's figures and the slide's differ.** A table cell is prose, so it can
  only carry a card price as printed: put a figure the rep said that is not on the card in a quote,
  and say in the cell that it differs.
- **`next` holds the actual words** to say, or the move to make, never "be more consultative". If you
  cannot write the words, the item is not ready.
- **`james` is for what only James can answer**, such as a discount or a pricing decision.
- **Every question carries what you said back and a mark.**
- **Every `quote` is copied from the transcript exactly.** Do not tidy it, do not fix grammar. The
  gate checks it word for word, and the build refuses a page the gate has not passed. A money or
  percent sign counts as a word, so never add a $ or a % that the transcript does not show.
- **Words someone said go in an `ev` moment, a question or a score's `evidence`**, where the gate
  checks and times them; never put them in quotation marks inside prose. Quotation marks in prose are
  only for slide text and the lines to say next time.
- **Never type a clock time into prose.** The gate fills every time from the recording.
- **`scores` carries all twenty eight lines.** Every one.
- Plain English. No em dashes, no en dashes. Never the word "partner".
- **Everything you write is prose**: paragraphs, notes, captions, alt text, table cells, fold labels,
  headings, `start_with` and `next_meeting`. Every rule here applies to all of it, and the gate checks
  all of it the same way.
- **The gate also refuses, anywhere in what you write:**
  - a number written with a comma: write 1500, or the number in words;
  - any money figure except the packages slide's, written exactly as printed: $2,500, $4,200,
    $6,500, $3,200, $1,500, $450 or $200;
  - any time with a colon, a meeting time included: write "at two thirty";
  - a hyphen used as a dash, a spaced " - " or a "--";
  - a web address or an email address: the page links the recording itself;
  - scorecard or move ids such as S07;
  - the words ruling, provisional, settled by hand, whole team, for the team and team is starting,
    other words about how an audit is checked inside the business (the gate names any it finds), and
    anything about James's own calls or an owner target.

  Where `scorecard.md` asks for a time, put it in a quote, which the gate times, or say it in words:
  about two minutes in, after the packages went up.

The other parts:

- **`start_with`** is required: exactly 3 items, each `{ "headline": "short", "text": "one or two plain
  sentences" }`. The page shows them as "Start with these three", right under the score and the
  lead. Pick the three changes that would move the next call most. `start_with_after` is an optional
  line under them, for example where on the page to work from.
- **`next_meeting`** is only for a call that booked a next meeting; leave it out otherwise.
  `title` defaults to "Before your next meeting". `items` is required and not empty: what the rep, or
  James if he is taking it, has to know or settle first.
- **`headings`** is optional. It names a section's own heading in place of the default: `went_well`
  ("What you did well"), `to_change` ("What to change, biggest first"), `questions` (the names of
  whoever asked, then "questions, and what to say next time"), `scores` ("The full audit, line by
  line"), `checklist` ("Before your next demo") and `ask_james` ("Short answers to get from James").
- **`intros`** is optional, with the same keys. It replaces the line under a section's heading: for
  `questions`, the habit to keep (how many answers landed in the first sentence); for `scores`, how to
  read the marks (where this call stood, not a grade).
- **A page written before blocks still passes and builds**, once any words it quotes that were said
  more than once carry a `near`: items with `why`, `evidence`, `next_time` and `still`, and questions
  with `asked`, `evidence`, `how_it_went` and `still`. Write every new page in blocks, and never mix the
  two in one item or one question.

Stills and strips, step by step:

1. **Choose the moments where what was on screen matters**: a number read out against the slide it
   was read from, a screen the prospect could not see, the slide that was up when a point landed or
   failed, the prospect's own tile reacting. The gate wants at least 3 different moments when the call
   has a recording link and its length is known, and a strip counts as one. Seen moments do not count
   toward the three; stills and strips do. A still that only shows a talking head where nothing on
   screen matters is not worth its place.
2. **Find each moment's video second.** A frame's file name is its video second. For a quote at
   transcript second t: on a trimmed recording (CLOCK NOTE) the video second is t minus
   `video_starts_at_transcript_second` from `call.json`; when the clocks agree it is t; on an edited
   recording (CLOCK WARNING) find it from the frames instead. The last second or two of a recording
   cannot be taken; the gate and `stills.mjs` both say which second is the last.
3. **Take them**, all in one command:

   ```
   node tools/stills.mjs <name> <video second> [more seconds]
   ```

   Each lands in `calls/<name>/stills/f<second, 5 digits>.jpg`, for example `stills/f01045.jpg`. For a
   strip, take every second in it: `node tools/stills.mjs <name> 1044 1045 1046`. A second that
   `frames/` already holds is copied from there; any other is taken from the recording. The link stays
   inside the tool: it is never printed. A still the recording did not draw is reported NOT TAKEN and
   its empty file is moved to `stills/_broken/`; run the command again.
4. **Look at every still before you write its caption.** Open the image and read it. If it does not
   show what you expected, take another second rather than caption what you hoped was there. Do the
   same for every seen moment: take the still at its second, look at it, and write only what is
   plainly on it.
5. **Write the caption and the alt.** The caption says what is on screen and how it bears on what was
   said, for example "The packages slide was up with every figure on it, yet the one they asked about
   was never said aloud." The alt says in words what the picture shows. No clock times: the page puts
   the time beside it. Use `crop` to show only the part that matters, and `"small": true` on a single
   still for anything private on screen.

### 5b. Have the page checked before the gate

The gate proves every quote was said. It cannot tell whether a claim is fair, whether a moment sits
under the right speaker, or whether a number matches its slide. So before the gate, hand the page to
a fresh subagent that has seen none of your work (the Agent tool, a general purpose agent). Give it
only three things: `calls/<name>/transcript.txt`, the pictures (`calls/<name>/frames/`,
`calls/<name>/stills/` and `calls/<name>/sheet.jpg`) and `calls/<name>/audit/page.json`. Never give it
`call.json` or `cues.json`: they hold the recording link. Ask it to read the transcript end to end,
then list, with the transcript line or the frame behind each one:

- every claim on the page that the transcript or a frame does not support, and every point its own
  moments do not show;
- every moment under the wrong speaker, judged from what was said and from the speaking bars on the
  frames, never from Fathom's labels;
- every number on the page that does not match the slide it was read from;
- every `"On camera"` or `"On screen"` read it cannot plainly see on the frame at that second;
- every quote cut short so that it says something the whole line does not.

It reads and reports; it changes nothing. Fix every finding it backs with a line or a frame: correct
the page, or take the claim out. Where you think it is wrong, look at the line or the frame again
yourself, and never keep a claim you cannot point to. Then go to step 6.

### 6. Gate it

```
node tools/gate.mjs calls/<name> calls/<name>/audit/page.json
```

It fails on a quote that is not in the recording, on a price that is not on the packages slide, on
anything that belongs to the owner's copy of the standard, on any of the wording above, and on a page
that is missing lines. It also fails on a `start_with` that is not exactly three, on `evidence` that
is not one quote, on a still whose file is not in `stills/` or is not a picture (it prints the command
that takes it), on stills of fewer than three different moments when the call has a recording link
and its length is known, and on a `page.json` or `cues.json` that is not valid JSON (it says only where
it stopped, never what the file holds). On a page told in blocks it also fails on:

- words said more than once with no `near`, with a `near` that none of the times is within a minute
  of, or with a `near` about as close to two of the times as to each other (it lists the times), and
  a `near` that is not a whole second on the transcript clock;
- a `who` that is not "you" or a name in `people`, a question asked by anyone not in `people`, and a
  page that says who but has no `people`;
- a seen moment outside the video, with a label other than "On camera" or "On screen" or with no note,
  and any seen moment on a call with no recording;
- a strip that is not 2 to 12 whole seconds in order inside the video, a frame of it whose file is
  missing or is not a picture, a crop outside the frames, and a picture with no alt;
- a block with more than one key or none, or a key the page does not draw; a fold inside a fold, an
  empty fold, and a `why` or `next` inside a fold; a table whose rows do not match its headings;
- a `to_change` item without exactly one `why` and one `next` of 1 to 5 lines, an item with no `ev`
  holding a quote outside its folds, and an item or question that mixes blocks with the older fields;
- a `say` line whose move is not in the standard, has no example line or is marked NOT A TARGET, a
  `say` line with no label, and a `say` of more than 5 lines;
- a `timetable` whose starts are not whole seconds in order inside the video, whose `end` is not after
  its last start, or on a call whose length is unknown;
- a line you scored with no `next`, and a `headings` or `intros` key that is not a section of the page;
- a question without `said` (`null` when you never answered it) or without a `mark` of good, part or
  miss, and an unanswered question marked anything but miss;
- a `checklist` of more than 12 lines or an `ask_james` of more than 10.

It writes each quote's time onto the page, including `t_video`, its second on the video clock, which
is what the page's links open: every moment, both sides of every question and every score's
evidence. **If it fails, fix the page and run it again. Never build a page that has not passed.**

When it passes it leaves a receipt, `audit/gate-pass.json`, and the build refuses a `page.json` that
has changed since. So after any edit, even a caption, run the gate again before building.

### 7. Build and open

```
node tools/build-page.mjs calls/<name>
```

Then open `calls/<name>/audit/audit.html` for the rep (`start "" "<path>"` on Windows,
`open "<path>"` on a Mac) and tell them to read it. It is the dark Dispenza page: the three things
to start with under the score, then what they did well and what to change, biggest first. Each item
says what happened and lists its moments, each with who said it and a time that opens the rep's own
recording at that moment; its stills, strips of frames, tables and time tables sit beside the moments
they belong to, and every thing to change ends with what it cost and the words to say next time, with
the standard's own lines where they help. Supporting detail sits in closed folds, and the questions,
each with what the rep said back and its mark, sit one tap away. The twenty eight lines come under a
count of the marks, each named as an instruction to the rep and ending with what to keep doing or do
next time. It is one file: the stills are inside it, and only the fonts come from Google Fonts when
the computer is online.

## What this cannot do, and you should say so

- **It cannot settle a judgement call.** Where the recording is genuinely ambiguous the line is
  marked for James rather than scored.
- **Some answers send one decision to James.** All fifteen themes in `questions.md` carry a full
  answer. A few hand one specific call to James instead of the rep: a discount, and whether an exit
  counts as amicable. A rep who routed that to James did it right; a rep who made that call
  themselves on the call is the thing to flag. If a theme ever reads HELD BACK, do not invent a
  line: put the question in `ask_james`.
- **A price in `questions.md` is the packages slide's figure.** Score whether the rep read it off the
  slide, not whether it matches the number here. A figure said from memory is the thing to flag.
- **It reads one call.** It does not know what was promised on the call before or agreed after.

## Where things live

```
calls/<name>/transcript.txt     every line with the second it was said
calls/<name>/call.json          lengths, clocks, the day it was recorded and the recording link (never print it)
calls/<name>/cues.json          the recording's own timing data, which is what times a quote (never print it)
calls/<name>/frames/            the evenly spaced frames, each named by its second on the video clock
calls/<name>/sheet.jpg          every frame on one sheet
calls/<name>/stills/            the stills the page shows, taken with tools/stills.mjs
calls/<name>/audit/inputs/      the standard, cut into four reading files
calls/<name>/audit/page.json    what you write
calls/<name>/audit/gate-pass.json  the gate's receipt for the page.json it passed
calls/<name>/audit/audit.html   what the rep reads
standard/standard.rep.json      the standard
tools/stills.mjs                takes the stills, from frames/ or from the recording
tools/doctor.mjs                checks this machine can run it
tools/selftest.mjs              runs a whole audit on a made up call to prove the install works
```
