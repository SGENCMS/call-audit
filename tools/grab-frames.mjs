// Pulls still frames out of a Fathom recording through its share link, by seeking the page's own
// video element and copying what it draws. Read-only: nothing is downloaded from the media server,
// and no media address is written to disk.
//
// The link is passed in the CALL_AUDIT_SHARE environment variable and never on the command line,
// so it cannot end up in a shell history or a log.
//
// usage: CALL_AUDIT_SHARE=<share url> node tools/grab-frames.mjs <outDir> <sec> <sec> ...
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { needChrome } from './lib.mjs';

const SHARE = process.env.CALL_AUDIT_SHARE;
const [OUT, ...rest] = process.argv.slice(2);
if (!SHARE) { console.error('set CALL_AUDIT_SHARE to the recording link first'); process.exit(1); }
if (!OUT || !rest.length) { console.error('usage: CALL_AUDIT_SHARE=<url> node tools/grab-frames.mjs <outDir> <sec> ...'); process.exit(1); }
const times = rest.map(Number).filter((t) => Number.isFinite(t) && t >= 0);
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: needChrome(),
  headless: true,
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(SHARE, { waitUntil: 'networkidle', timeout: 120000 })
  .catch((e) => console.error('page load: ' + e.message.split('\n')[0]));
await page.waitForSelector('video', { timeout: 60000 });

const info = await page.evaluate(async () => {
  const v = document.querySelector('video');
  v.muted = true;
  if (v.readyState < 1) { try { await v.play(); } catch { /* autoplay refused */ } }
  for (let i = 0; i < 100 && !(v.videoWidth > 0 && Number.isFinite(v.duration)); i++) {
    await new Promise((r) => setTimeout(r, 200));
  }
  v.pause();
  return { w: v.videoWidth, h: v.videoHeight, duration: v.duration };
});
console.log('video ' + info.w + 'x' + info.h + ' duration ' + Math.round(info.duration) + 's');

let ok = 0;
for (const t of times) {
  if (t >= info.duration - 1) continue;
  const data = await page.evaluate(async (at) => {
    const v = document.querySelector('video');
    v.pause();
    await new Promise((res) => {
      const done = () => { v.removeEventListener('seeked', done); res(); };
      v.addEventListener('seeked', done);
      v.currentTime = at;
      setTimeout(done, 10000);
    });
    for (let i = 0; i < 40 && v.readyState < 2; i++) await new Promise((r) => setTimeout(r, 150));
    await new Promise((r) => setTimeout(r, 350));
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    return c.toDataURL('image/jpeg', 0.93);
  }, t);
  const name = 'f' + String(Math.round(t)).padStart(5, '0') + '.jpg';
  fs.writeFileSync(path.join(OUT, name), Buffer.from(data.split(',')[1], 'base64'));
  ok++;
}
await browser.close();
console.log('frames written: ' + ok + ' of ' + times.length);
