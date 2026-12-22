// Checks against real books, which are downloaded once into test/fixtures/real: a Project Gutenberg EPUB
// (its licence must go, all twelve chapters must stay) and an arXiv paper (its figures and tables must come
// through with their captions, its reference list and author emails must not). Run: node test/real.js
const fs = require('fs');
const https = require('https');
const path = require('path');
const { launch } = require('./browser');
const { serve } = require('./serve');
const { openBookFile } = require('./ui');

// BOOKSCROLL_ROOT=dist runs the same checks against the built app
const ROOT = path.resolve(__dirname, '..', process.env.BOOKSCROLL_ROOT || '.');
const DIR = path.join(__dirname, 'fixtures', 'real');
const BOOKS = {
  'alice.epub': 'https://www.gutenberg.org/ebooks/11.epub3.images',
  'attention.pdf': 'https://arxiv.org/pdf/1706.03762v7',
};
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`); if (!ok) failures++; };

function download(url, to, hops = 5){
  return new Promise((res, rej) => https.get(url, { headers: { 'user-agent': 'bookscroll-tests' } }, r => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hops) { r.resume(); return res(download(new URL(r.headers.location, url).href, to, hops - 1)); }
    if (r.statusCode !== 200) { r.resume(); return rej(new Error(`${url}: HTTP ${r.statusCode}`)); }
    const out = fs.createWriteStream(to); r.pipe(out); out.on('finish', () => out.close(res)); out.on('error', rej);
  }).on('error', rej));
}


async function read(page, file){
  await openBookFile(page, file);
  await page.keyboard.press('Home');
  const pages = [];
  for (let i = 0; i < 3000; i++){
    const s = await page.evaluate(() => {
      const el = [...document.querySelectorAll('#track .slide')].find(s => s.getAttribute('aria-hidden') === 'false');
      const t = el.querySelector('.s-text');
      let prose = '';
      if (t){ const c = t.cloneNode(true); c.querySelectorAll('figure').forEach(f => f.remove()); prose = c.textContent; }
      return { end: !!el.querySelector('.endcard'), card: el.querySelector('.card h2')?.textContent || '', prose,
        caps: t ? [...t.querySelectorAll('figcaption')].map(f => f.textContent) : [], figs: t ? t.querySelectorAll('figure').length : 0,
        mark: el.querySelector('mark')?.textContent || '', overflow: t ? t.scrollHeight > t.parentElement.clientHeight + 1 : false };
    });
    pages.push(s);
    if (s.end) break;
    await page.keyboard.press('ArrowDown');
  }
  return pages;
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  for (const [name, url] of Object.entries(BOOKS)){
    const to = path.join(DIR, name);
    if (!fs.existsSync(to)) { console.log(`downloading ${url}`); await download(url, to); }
  }
  const { server, url } = await serve(ROOT);
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('#track .slide .s-text');

  let pages = await read(page, path.join(DIR, 'alice.epub'));
  let prose = pages.map(p => p.prose).join(' ');
  const cards = pages.filter(p => p.card && !p.end).map(p => p.card);
  console.log(`\nAlice's Adventures in Wonderland: ${pages.length} pages`);
  check(!/gutenberg|license|donation/i.test(prose), 'the Project Gutenberg licence is gone');
  check(!/\bcontents\b/i.test(prose), 'the contents list is gone');
  check(cards.length === 12 && cards[0] === 'Down the Rabbit-Hole' && cards[11] === 'Alice’s Evidence', `twelve chapters, in order (${cards.length})`);
  check(/^\s*Alice was beginning to get very tired/.test(pages.find(p => p.prose.trim()).prose), 'the story opens on its first line');
  check(/happy summer days/.test(prose), 'the story keeps its last line');
  check(!pages.some(p => p.overflow), 'no page overflows');

  pages = await read(page, path.join(DIR, 'attention.pdf'));
  prose = pages.map(p => p.prose).join(' ');
  const caps = pages.flatMap(p => p.caps);
  console.log(`\nAttention Is All You Need: ${pages.length} pages`);
  for (const c of ['Figure 1:', 'Figure 2:', 'Figure 3:', 'Figure 4:', 'Figure 5:', 'Table 1:', 'Table 2:', 'Table 3:', 'Table 4:'])
    check(caps.some(x => x.startsWith(c)), `${c} kept as a figure with its caption`);
  check(!/Figure \d:|Table [1-4]:/.test(prose), 'captions are not repeated in the text');
  check(!/Jimmy Lei Ba|^\s*References\b/m.test(prose), 'the reference list is gone');
  check(!/@(google|gmail|cs\.toronto)/.test(prose), 'author emails are gone');
  check(!/permission to|scholarly works/.test(prose), 'the reproduction notice is gone');
  check(/The dominant sequence transduction models/.test(prose), 'the abstract stays');
  check(/We are excited about the future of attention-based models/.test(prose), 'the conclusion stays');
  check(!/\n\s*(Law|never|perfect)\s*\n/.test(prose) && !/<EOS>/.test(prose), 'diagram labels are not in the text');
  check(pages.every(p => !p.mark || /^["'“‘(]?\p{Lu}/u.test(p.mark)), 'pencil marks fall on sentences');
  check(!pages.some(p => p.overflow), 'no page overflows');

  check(errors.length === 0, `\nno script errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
