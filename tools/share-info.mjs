// Read-only. Opens a Fathom share page in headless Chrome and saves what that page shows a viewer:
// its visible text, the video length, and every JSON response the page fetched. The transcript and
// the notes arrive that way, so no API key is ever needed and nothing is downloaded that a person
// with the link could not see themselves.
//
// usage: node tools/share-info.mjs <share url> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { needChrome } from './lib.mjs';

const [SHARE, OUT] = process.argv.slice(2);
if (!SHARE || !OUT) { console.error('usage: node tools/share-info.mjs <share url> <outDir>'); process.exit(1); }
if (!/^https?:\/\//.test(SHARE)) { console.error('that does not look like a link: ' + SHARE); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: needChrome(),
  headless: true,
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

let n = 0;
page.on('response', async (r) => {
  const ct = r.headers()['content-type'] || '';
  if (!/json/.test(ct)) return;
  try {
    const body = await r.text();
    fs.writeFileSync(path.join(OUT, 'resp-' + String(++n).padStart(3, '0') + '.txt'), body);
  } catch { /* a response that cannot be read is simply not one of the ones we need */ }
});

await page.goto(SHARE, { waitUntil: 'networkidle', timeout: 120000 })
  .catch((e) => console.error('page load: ' + e.message.split('\n')[0]));

const info = await page.evaluate(async () => {
  const v = document.querySelector('video');
  let duration = 0;
  if (v) {
    v.muted = true;
    // play() never settles on a video element with no source, so it gets five seconds and no more.
    if (v.readyState < 1) {
      try { await Promise.race([v.play(), new Promise((r) => setTimeout(r, 5000))]); } catch { /* autoplay refused, readyState still climbs */ }
    }
    for (let i = 0; i < 100 && !Number.isFinite(v.duration); i++) await new Promise((r) => setTimeout(r, 200));
    v.pause();
    duration = Number.isFinite(v.duration) ? v.duration : 0;
  }
  return { title: document.title, duration, hasVideo: Boolean(v) };
});

fs.writeFileSync(path.join(OUT, 'page.txt'), await page.evaluate(() => document.body.innerText));
await browser.close();

console.log('title: ' + info.title + ' | url: saved');
console.log('"duration":' + info.duration);
console.log('json responses saved: ' + n);
if (!info.hasVideo) console.log('NOTE: no video element on that page. Check the link opens for you in a browser.');
