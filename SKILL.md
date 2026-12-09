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

Follow these in order. Do not skip step 6.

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
puts a note on the page and gives every quote its video time as well, so do not write one yourself.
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
  the top level `ask_james` list as well, which the page shows under "Worth asking James".

Be strict and be fair. The standard is what a good call looks like, not a wish list. If a line says
"all three", two is a 1 and not a 2.

### 5. Write the page

Write `calls/<name>/audit/page.json`:

```json
{
  "title": "Your call with <prospect>",
  "eyebrow": "Call audit",
  "meta": "<company>, recorded <date>, <N> minutes (the date is recorded_on in call.json, and if it is empty ask the rep, never guess; N is video_seconds from call.json divided by 60 and rounded, and the gate checks it)",
  "lead": ["two or three sentences: how the call went overall, in plain words"],
  "start_with": [
    { "headline": "short", "text": "one or two plain sentences" }
  ],
  "went_well": [
    { "headline": "short", "why": "why it worked", "evidence": { "quote": "exact words from the transcript" },
      "still": { "video_second": 1045, "caption": "what is on screen and how it bears on what was said" } }
  ],
  "to_change": [
    { "headline": "short", "why": "what it cost", "evidence": { "quote": "exact words" },
      "next_time": "the line to say instead, or the move to make" }
  ],
  "next_meeting": { "title": "Before Thursday", "intro": "optional sentence or two",
    "items": ["what needs to be known before the next meeting", "..."] },
  "questions": [
    { "asked": "what they asked, in your words", "evidence": { "quote": "their exact words" },
      "how_it_went": "how the answer landed", "say_next_time": "the short answer from questions.md" }
  ],
  "scores": {
    "S01": { "score": 1, "reason": "one line", "evidence": { "quote": "exact words" } },
    "S26": { "score": null, "reason": "what the recording does not show", "ask_james": "what James needs to settle" }
  },
  "checklist": ["three to six things to do on the next call"],
  "ask_james": ["anything the recording could not settle, and anything questions.md holds back"],
  "method": "one line on how this was made"
}
```

Rules for the writing:

- **Write to the rep as "you".** This is their page.
- **Three to five things in `went_well`, three to five in `to_change`.** More than that and nobody
  acts on any of it. Pick the ones that cost or won the most.
- **`next_time` is a line to say or a move to make**, never "be more consultative". If you cannot
  write the actual words, the item is not ready.
- **Every `quote` is copied from the transcript exactly.** Do not tidy it, do not fix grammar. The
  gate checks it word for word, and the build refuses a page the gate has not passed.
- **Never type a clock time into prose.** The gate fills every time from the recording.
- **`scores` carries all twenty eight lines.** Every one.
- Plain English. No em dashes, no en dashes. Never the word "partner".
- **`start_with`, `next_meeting` and every still caption are prose too.** Every rule above applies to
  them, and the gate checks them the same way.
- **The gate also refuses, anywhere in what you write:**
  - a number written with a comma: write 1500, or the number in words;
  - any money figure except the packages slide's, written exactly as printed: $2,500, $4,200,
    $6,500, $3,200, $1,500, $450 or $200;
  - any time with a colon, a meeting time included: write "at two thirty";
  - a hyphen used as a dash, a spaced " - " or a "--";
  - a web address or an email address: the page links the recording itself;
  - scorecard or move ids such as S07;
  - the words ruling, provisional, skeptic, second reader, settled by hand, adjudicate, whole team,
    for the team and team is starting, and anything about James's own calls or an owner target.

  Where `scorecard.md` asks for a time, put it in a quote, which the gate times, or say it in words:
  about two minutes in, after the packages went up.

The three newer parts:

- **`start_with`** is required: exactly 3 items, each `{ "headline": "short", "text": "one or two plain
  sentences" }`. The page shows them as "Start with these three", right under the score and the
  lead. Pick the three changes that would move the next call most.
- **`next_meeting`** is only for a call that booked a next meeting; leave it out otherwise.
  `{ "title": "Before Thursday", "intro": "optional sentence or two", "items": ["what needs to be known
  before the next meeting", "..."] }`. `title` defaults to "Before your next meeting". `items` is
  required and not empty: what the rep, or James if he is taking it, has to know or settle first.
- **`still`** is optional on any `went_well`, `to_change` or `questions` item:
  `{ "video_second": 1045, "caption": "what is on screen and how it bears on what was said",
  "crop": { "left": 0, "top": 0, "width": 1280, "height": 720 }, "small": false }`.
  `video_second` is a whole second on the VIDEO clock, the clock frame file names use (`f01045.jpg`
  is second 1045). `crop` is optional, in pixels of the 1280 by 720 still. `small: true` shows it at
  most 20rem wide, for anything private on screen.

Stills, step by step:

1. **Choose 3 to 6 moments where what was on screen matters**: a number read out against the slide
   it was read from, a screen the prospect could not see, the slide that was up when a point landed
   or failed, the prospect's own tile reacting. The gate wants at least 3 different moments when the
   call has a recording link. A still that only shows a talking head where nothing on screen matters
   is not worth its place.
2. **Find each moment's video second.** A frame's file name is its video second. For a quote at
   transcript second t: on a trimmed recording (CLOCK NOTE) the video second is t minus
   `video_starts_at_transcript_second` from `call.json`; when the clocks agree it is t; on an edited
   recording (CLOCK WARNING) find it from the frames instead. The last second or two of a recording
   cannot be taken; the gate and `stills.mjs` both say which second is the last.
3. **Take them**, all in one command:

   ```
   node tools/stills.mjs <name> <video second> [more seconds]
   ```

   Each lands in `calls/<name>/stills/f<second, 5 digits>.jpg`, for example `stills/f01045.jpg`. A
   second that `frames/` already holds is copied from there; any other is taken from the recording.
   The link stays inside the tool: it is never printed. A still the recording did not draw is
   reported NOT TAKEN and its empty file is moved to `stills/_broken/`; run the command again.
4. **Look at every still before you write its caption.** Open the image and read it. If it does not
   show what you expected, take another second rather than caption what you hoped was there.
5. **Write the caption**: what is on screen and how it bears on what was said, for example "The
   packages slide was up with every figure on it, yet the one they asked about was never said
   aloud." No clock times: the page puts the time beside it. Use `crop` to show only the part that
   matters, and `small: true` for anything private on screen.

### 6. Gate it

```
node tools/gate.mjs calls/<name> calls/<name>/audit/page.json
```

It fails on a quote that is not in the recording, on a price that is not on the packages slide, on anything that belongs to the
owner's copy of the standard, on any of the wording above, and on a page that is missing lines. It
also fails on a `start_with` that is not exactly three, on `evidence` that is not one quote, on a still
whose file is not in `stills/` or is not a picture (it prints the command that takes it), and on
stills of fewer than three different moments when the call has a recording link. It writes each
quote's time onto the page, including `t_video`, its second on the video clock, which is what the
page's links open. **If it fails, fix the page and run it again. Never build a page that has not
passed.**

When it passes it leaves a receipt, `audit/gate-pass.json`, and the build refuses a `page.json` that
has changed since. So after any edit, even a caption, run the gate again before building.

### 7. Build and open

```
node tools/build-page.mjs calls/<name>
```

Then open `calls/<name>/audit/audit.html` for the rep (`start "" "<path>"` on Windows,
`open "<path>"` on a Mac) and tell them to read it. It is the dark Dispenza page: the three things
to start with under the score, the stills under the moments they belong to, and every time on it
opens the rep's own recording at that moment. It is one file: the stills are inside it, and only the
fonts come from Google Fonts when the computer is online.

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
