# Call audit

Audits one of your recorded demo calls against the Dispenza demo standard. You get back a page you
can read in ten minutes, in the dark Dispenza look: the three things to start with on your next
call, then what you did well and what to change, biggest first. Each point says what happened and
lists the moments in the call that show it, with who said what and when. Where what was on screen
matters, a still of the screen, a strip of frames or a short table of the figures sits beside those
moments, and every thing to change ends with what it cost and the words to say next time. Then come
the questions the prospect asked, each with what you said back, marked good, part of it or missed,
and all twenty eight scorecard lines marked, each with what to keep doing or do next time. Every quote on the page is checked
word for word against your recording, and its time opens your recording at that moment, so you can
hear it yourself.

It runs on your own computer, inside Claude Code.

## Install it

Open Claude Code and send it this one message:

    Install the call audit skill from https://github.com/SGENCMS/call-audit. Read its README with curl from https://raw.githubusercontent.com/SGENCMS/call-audit/main/README.md, follow the "For Claude" section, and run its self test.

Claude checks your computer, installs anything missing and tests the whole thing. Along the way:

- Claude Code asks you to allow commands and file changes. Choose Yes.
- On Windows, an installer may ask to make changes to your computer. That prompt can sit flashing
  in the taskbar: click it and choose Yes.
- On a Mac, Claude may open a download page for Node or Chrome. Run the installer it points to.

It is finished when Claude tells you **ALL CHECKS PASSED**.

## Run an audit

In Claude Code, type:

    /call-audit <your recording's share link>

Use the share link from Fathom, the same link you would send someone so they could watch the call.
A few minutes later the page opens in your browser.

## Update it

Send Claude: `Update the call audit skill as its README says under "Updating", then run its self test.`

---

## For Claude: installing this skill

Rules for every step:

- **On Windows, run every command here with the Bash tool (Git Bash), not PowerShell.** Windows
  PowerShell does not expand `~` for git and cannot run `&&`.
- **Claude Code does not keep a `cd` from one command to the next.** Every command below is a single
  line that works from any folder. Keep each one as one command.
- **Give installs, `npm install` and the self test the longest timeout, 600000 ms.** An installer
  waits while the user answers its prompt.
- Check before installing anything, and install only what is missing. Do not tell the user it is
  installed until step 5 passes.

### 1. Node.js 20.9 or newer

Check: `node --version`

If it is missing or older than v20.9:

- **Windows:** `winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements`.
  The two flags accept the installer's terms, so ask the user first, and tell them to watch for the
  Windows prompt.
- **macOS with Homebrew:** `brew install node`
- **macOS without Homebrew, or if winget is missing or fails:** open https://nodejs.org for the user
  and ask them to run the LTS installer.

A shell Claude Code started before the install will not see `node` yet. Until Claude Code is
restarted, begin every command that runs `node` or `npm` with the path line, inside the same
command:

- Windows: `export PATH="/c/Program Files/nodejs:$PATH" && node --version`
- macOS: `export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" && node --version`

If `node` still cannot be found, the user has to restart Claude Code. Tell them to close the terminal
or VS Code window completely, open it again, start Claude Code, and send the install message from the
top of this page again. Every step checks before installing, so repeating it is safe.

### 2. Google Chrome

It has to be Google Chrome. Fathom's video needs the H.264 codec, which Chrome has and the browser
Playwright downloads for itself does not, and the tools look for Chrome by name.

The tools find Chrome in any of these places:

- Windows: `C:/Program Files/Google/Chrome/Application/chrome.exe`,
  `C:/Program Files (x86)/Google/Chrome/Application/chrome.exe`, or
  `AppData/Local/Google/Chrome/Application/chrome.exe` inside the user's home folder
- macOS: `/Applications/Google Chrome.app`, or `Applications/Google Chrome.app` inside the user's
  home folder

If it is in none of them:

- **Windows:** `winget install --id Google.Chrome -e --accept-source-agreements --accept-package-agreements`
  (ask the user first, as above). If winget is missing or fails, open https://www.google.com/chrome/
  for the user.
- **macOS:** `brew install --cask google-chrome`, or open https://www.google.com/chrome/ for the
  user. Ask them to open Chrome once after installing it.

If Chrome is somewhere else, set `CALL_AUDIT_CHROME` to the Chrome program itself: `chrome.exe` on
Windows, or on a Mac the file inside the app, ending `Google Chrome.app/Contents/MacOS/Google Chrome`.

### 3. Put the skill in the user's skills folder

It goes in `~/.claude/skills/call-audit`, so `/call-audit` works in every project. Look at that
folder first:

- It does not exist: install it as below.
- It exists and has a `.git` folder: it is already installed. Update it instead (see Updating).
- It exists without a `.git` folder: it came from the zip. Update it the zip way (see Updating).

**With git.** Always on Windows, where Claude Code runs on Git for Windows:

    mkdir -p ~/.claude/skills && git clone https://github.com/SGENCMS/call-audit.git ~/.claude/skills/call-audit

**On a Mac, check git first** with `xcode-select -p`. If that fails, the Mac's git is only a stub that
opens an install dialog, so use the zip instead:

    curl -fL -o /tmp/call-audit.zip https://github.com/SGENCMS/call-audit/archive/refs/heads/main.zip && mkdir -p /tmp/call-audit-unzip ~/.claude/skills && unzip -q -o /tmp/call-audit.zip -d /tmp/call-audit-unzip && mv /tmp/call-audit-unzip/call-audit-main ~/.claude/skills/call-audit

### 4. Install the two libraries

    cd ~/.claude/skills/call-audit && npm install

About a minute. It installs Playwright, which drives the user's own Chrome, and sharp, which makes
the sheet of frames. It downloads no browser.

### 5. Run the self test

    cd ~/.claude/skills/call-audit && node tools/selftest.mjs

It runs a whole audit on a made up sample call, checks the safety gate refuses what it should,
opens the finished page in Chrome, and checks Chrome can play the video format Fathom uses. Nothing
leaves the machine except one check that fathom.video can be reached and, when it can, one load of
the sample page's fonts from Google Fonts.

Each check prints one line starting `ok`, `WARN` or `FAIL`. **It passed only if the command exits 0
and its last line starts `ALL CHECKS PASSED`.** A `WARN` line is not a failure, but tell the user
what it says. A `FAIL` line says what to do: fix it and run the self test again.

If the user has a recording link handy, this also fetches that recording end to end, the way a real
audit does:

    cd ~/.claude/skills/call-audit && node tools/selftest.mjs --live "<share link>"

### 6. Tell the user

Say it is installed and tested, and that they run it by typing `/call-audit` followed by their
recording's share link. If `/call-audit` does not show up when they type it, they need to restart
Claude Code. Then open the sample page the self test built, so they can see what an audit looks
like: `start "" ~/.claude/skills/call-audit/calls/_selftest/audit/audit.html` on Windows, or
`open ~/.claude/skills/call-audit/calls/_selftest/audit/audit.html` on a Mac. Its times point at a
made up recording, so they will not play anything; on their own audits they open their own recording.

### Updating

Installed with git:

    cd ~/.claude/skills/call-audit && git pull && npm install && node tools/selftest.mjs

Installed from the zip: download it again and copy its files over the folder. This keeps `calls/`,
which holds the user's audits, and `node_modules/`.

    curl -fL -o /tmp/call-audit.zip https://github.com/SGENCMS/call-audit/archive/refs/heads/main.zip && mkdir -p /tmp/call-audit-unzip && unzip -q -o /tmp/call-audit.zip -d /tmp/call-audit-unzip && cp -R /tmp/call-audit-unzip/call-audit-main/. ~/.claude/skills/call-audit/ && cd ~/.claude/skills/call-audit && npm install && node tools/selftest.mjs

---

## If something goes wrong

**"Google Chrome was not found"**: install Chrome (step 2), or set `CALL_AUDIT_CHROME` to where it is.

**"That share page carried no transcript"**: open the link in a private (incognito) window. If it
asks you to sign in, it is not a link anyone can open: copy the share link from the recording, or
set sharing to anyone with the link, and try again. If it opens but shows no transcript, the
recording has not finished processing yet. Wait and try again.

**"GATE FAILED"**: the safety check doing its job. Something on the page did not match the
recording. Claude fixes it and runs it again. Nothing unchecked reaches you: the page is only ever
built from exactly what the gate passed.

**A CLOCK NOTE**: the start of the recording was trimmed after it was transcribed. Nothing to fix.
Every time on the page is its place in the video as it plays today, and a note at the top says how
much earlier that is than the transcript.

**A CLOCK WARNING**: the recording was edited somewhere other than the start after it was
transcribed. The audit still runs, but quote times come from the transcript, may not match the
video and are not links, so search the transcript for the words.

## What leaves your computer

The tools upload nothing. They read your recording's share page the way your own browser does, and
everything they write stays in `~/.claude/skills/call-audit/calls/`. No key, no login. Claude reads
the transcript the same way it reads any file you work on with it.

The page is one file. When it is opened on a computer that is online, it loads its fonts from
Google Fonts, as most web pages do; that request carries nothing from the audit, and offline the
page uses the computer's own fonts and reads the same. Every time on the page links to your own
recording, so anyone you forward the page to gets that link too, and can watch the recording if
its sharing lets them. The stills are pictures of your screen inside the page, so they travel with
it as well.
