# Call audit

Audits one of your recorded demo calls against the Dispenza demo standard. You get back a page you
can read in ten minutes: what went well, what to change and the line to say next time, the questions
the prospect asked and the answer to each, and all twenty eight scorecard lines marked. Every quote
on the page is checked word for word against your recording, so you can jump to the moment and
hear it yourself.

It runs on your own computer, inside Claude Code.

## Install it

Open Claude Code and send it this one message:

    Install the call audit skill from https://github.com/SGENCMS/call-audit and run its self test.

Claude checks your computer, installs anything missing and tests the whole thing. It may ask you
to click Yes on an installer. It is finished when it tells you **ALL CHECKS PASSED**.

## Run an audit

In Claude Code, type:

    /call-audit <your recording's share link>

Use the share link from Fathom, the same link you would send someone so they could watch the call.
A few minutes later the page opens in your browser.

## Update it

Send Claude: `Update the call audit skill and run its self test.`

---

## For Claude: installing this skill

Do these in order. Check before installing anything, and install only what is missing. Do not tell
the user it is installed until step 5 passes.

### 1. Node.js 20.9 or newer

Check: `node --version`

If it is missing or older than v20.9:

- **Windows:** `winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements`
  (the two flags accept the installer's terms, so ask the user before running it).
- **macOS with Homebrew:** `brew install node`
- **macOS without Homebrew:** open https://nodejs.org for the user and ask them to run the LTS installer.

A shell started before the install may not see `node` yet. Put it on the path inside the same
command: Windows Git Bash `export PATH="/c/Program Files/nodejs:$PATH"`, macOS
`export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"`. If it still cannot be found, ask the user to
restart Claude Code and then say "carry on with the call audit install".

### 2. Google Chrome

It has to be Google Chrome. Fathom's video needs the H.264 codec, which Chrome has and the browser
Playwright downloads for itself does not, and the tools look for Chrome by name.

Chrome is found in any of these places:

- Windows: `C:/Program Files/Google/Chrome/Application/chrome.exe`,
  `C:/Program Files (x86)/Google/Chrome/Application/chrome.exe`, or
  `AppData/Local/Google/Chrome/Application/chrome.exe` inside the user's home folder
- macOS: `/Applications/Google Chrome.app`, or `Applications/Google Chrome.app` inside the user's
  home folder

If it is in none of them:

- **Windows:** `winget install --id Google.Chrome -e --accept-source-agreements --accept-package-agreements`
  (ask the user first, as above).
- **macOS:** `brew install --cask google-chrome`, or open https://www.google.com/chrome/ for the user.

If Chrome is installed somewhere else, set `CALL_AUDIT_CHROME` to the full path of the Chrome program.

### 3. Put the skill in the user's skills folder

It goes in `~/.claude/skills/call-audit`, so `/call-audit` works in every project.

- **Git Bash, macOS, Linux:** `git clone https://github.com/SGENCMS/call-audit.git ~/.claude/skills/call-audit`
- **PowerShell:** `git clone https://github.com/SGENCMS/call-audit.git "$HOME/.claude/skills/call-audit"`

If the folder is already there, update it instead: `git -C ~/.claude/skills/call-audit pull`

No git? Download https://github.com/SGENCMS/call-audit/archive/refs/heads/main.zip, unzip it, and
move what is inside the `call-audit-main` folder into `~/.claude/skills/call-audit`, so `SKILL.md`
sits directly inside it.

### 4. Install the two libraries

    cd ~/.claude/skills/call-audit
    npm install

About a minute. It installs Playwright, which drives the user's own Chrome, and sharp, which makes
the sheet of frames. It downloads no browser.

### 5. Run the self test

From that same folder:

    node tools/selftest.mjs

It runs a whole audit on a made up sample call, checks the safety gate rejects what it should,
opens the finished page in Chrome, and checks Chrome can play the video format Fathom uses. Nothing
leaves the machine except one check that fathom.video can be reached.

Every line should start with `ok`. The last line must be `ALL CHECKS PASSED`. A `WARN` line is not
a failure, but tell the user what it says. A `FAIL` line says what to do: fix it and run the self
test again.

If the user has a recording link handy, `node tools/selftest.mjs --live <share link>` also fetches
that recording end to end, the way a real audit does.

### 6. Tell the user

Say it is installed and tested, and that they run it by typing `/call-audit` followed by their
recording's share link. If `/call-audit` does not show up when they type it, restart Claude Code.
To see what an audit page looks like, they can open
`~/.claude/skills/call-audit/calls/_selftest/audit/audit.html`, the page the self test built from
the made up call.

### Updating

    cd ~/.claude/skills/call-audit && git pull && npm install && node tools/selftest.mjs

---

## If something goes wrong

**"Google Chrome was not found"**: install Chrome (step 2), or set `CALL_AUDIT_CHROME` to where it is.

**"That share page carried no transcript"**: open the link in your own browser. If there is no
transcript there either, the recording has not finished processing. Wait and try again.

**"GATE FAILED"**: the safety check doing its job. Something on the page did not match the
recording. Claude fixes it and runs it again. Nothing unchecked reaches you.

**A CLOCK NOTE**: the start of the recording was trimmed after it was transcribed. Nothing to fix.
The audit shows every quote at its transcript time and at its time in the video.

**A CLOCK WARNING**: the recording was edited somewhere other than the start after it was
transcribed. The audit still runs, but quote times come from the transcript and may not match the
video, so search the transcript for the words.

## What leaves your computer

The tools upload nothing. They read your recording's share page the way your own browser does, and
everything they write stays in `~/.claude/skills/call-audit/calls/`. No key, no login. Claude reads
the transcript the same way it reads any file you work on with it.
