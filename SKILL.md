---
name: call-audit
description: Audit one of your own recorded demo calls against the Dispenza demo standard and get back a page you can read in ten minutes: what went well, what to change with a line to say next time, the questions the prospect asked and what to say to each, and all twenty eight scorecard lines marked did it, part of it or missed it. Every quote on the page is checked word for word against the recording and timed from it, so you can jump to any moment and hear it yourself. Nothing is scored from memory and nothing is invented: a line the recording cannot settle is marked for James instead of guessed. Runs on your own machine from a recording link. Invoke with /call-audit <recording link>.
---

# call-audit

## What this is

You recorded a demo. This reads it against the standard and tells you, with evidence, what to keep
doing and what to change. It takes a few minutes and you do not need anybody else to run it.

**The one rule that makes it worth reading: every quote is checked against the recording.** If a
quote is not in the transcript word for word, the build stops. Nothing on your page is something
you did not say.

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

The tools find a call by its bare name, so `<name>` and `calls/<name>` both work. Give `prep.mjs`
and the self test a long timeout (600000 ms): a long recording takes a few minutes to fetch. On
Windows, use the Bash tool for these commands, not PowerShell.

### 1. Prepare the call

```
node tools/prep.mjs --share <link> --name <short name>
```

This writes `calls/<name>/` with the transcript, the recording's own timing data, evenly spaced
frames and one sheet of all of them. It is read only: nothing is changed on the recording.

If it prints a CLOCK NOTE, the start of the recording was trimmed after it was transcribed. The gate
puts a note on the page and gives every quote its video time as well, so do not write one yourself.
A frame is on the video's clock: the frame at video time v shows transcript time v plus
`video_starts_at_transcript_second` from `call.json`. If it prints a CLOCK WARNING, the recording was
edited somewhere other than the start. The gate says so on the page; do not cite a frame time.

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

### 4. Score the twenty eight lines

Work through `inputs/scorecard.md`. For each line give a score and a reason:

- **2, 1 or 0** per the wording on that line. The wording is the rule; do not soften it.
- **null** when the recording genuinely cannot settle it, for example the screen share failed, the
  audio dropped, or the call ended before that stage. A null carries `ask_james` saying what is
  missing. **A guessed score is worse than an honest gap**, because the rep checks it and stops
  trusting the whole page.
- Every score cites evidence: a quote, or a plain statement of what did not happen and when.

Be strict and be fair. The standard is what a good call looks like, not a wish list. If a line says
"all three", two is a 1 and not a 2.

### 5. Write the page

Write `calls/<name>/audit/page.json`:

```json
{
  "title": "Your call with <prospect>",
  "eyebrow": "Call audit",
  "meta": "<company>, recorded <date>, <N> minutes (N is video_seconds from calls/<name>/call.json, rounded; the gate checks it)",
  "lead": ["two or three sentences: how the call went overall, in plain words"],
  "went_well": [
    { "headline": "short", "why": "why it worked", "evidence": { "quote": "exact words from the transcript" } }
  ],
  "to_change": [
    { "headline": "short", "why": "what it cost", "evidence": { "quote": "exact words" },
      "next_time": "the line to say instead, or the move to make" }
  ],
  "questions": [
    { "asked": "what they asked, in your words", "evidence": { "quote": "their exact words" },
      "how_it_went": "how the answer landed", "say_next_time": "the short answer from questions.md" }
  ],
  "scores": { "S01": { "score": 1, "reason": "one line", "evidence": { "quote": "exact words" } } },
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
  gate checks it word for word and the build stops on a miss.
- **Never type a clock time into prose.** The gate fills every time from the recording.
- **`scores` carries all twenty eight lines.** Every one.
- Plain English. No em dashes, no en dashes. Never the word "partner".

### 6. Gate it

```
node tools/gate.mjs calls/<name> calls/<name>/audit/page.json
```

It fails on a quote that is not in the recording, on a price that is not on the packages slide, on anything that belongs to the
owner's copy of the standard, and on a page that is missing lines. **If it fails, fix the page and
run it again. Never build a page that has not passed.**

### 7. Build and open

```
node tools/build-page.mjs calls/<name>
```

Then open `calls/<name>/audit/audit.html` for the rep (`start "" "<path>"` on Windows,
`open "<path>"` on a Mac) and tell them to read it.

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
calls/<name>/cues.json          the recording's own timing data, which is what times a quote
calls/<name>/sheet.jpg          every frame on one sheet
calls/<name>/audit/inputs/      the standard, cut into four reading files
calls/<name>/audit/page.json    what you write
calls/<name>/audit/audit.html   what the rep reads
standard/standard.rep.json      the standard
tools/doctor.mjs                checks this machine can run it
tools/selftest.mjs              runs a whole audit on a made up call to prove the install works
```
