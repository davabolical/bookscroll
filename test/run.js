// End-to-end checks: serves index.html, opens each test book through the real file input, reads every
// page, and checks front and back matter are gone, the story is whole and the figures are kept. Then it
// drives the menu (themes, light and dark, typefaces), the figure viewer and the PNG export.
// Screenshots go to test/out. Run: node test/run.js
const fs = require('fs');
const path = require('path');
const { launch } = require('./browser');
const { serve } = require('./serve');
const { openBookFile } = require('./ui');

// BOOKSCROLL_ROOT=dist runs the same checks against the built app
const ROOT = path.resolve(__dirname, '..', process.env.BOOKSCROLL_ROOT || '.');
const FIX = path.join(__dirname, 'fixtures');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

let failures = 0;
const check = (ok, what) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`); if (!ok) failures++; };


// the slide on screen: its text (without captions), its figures and whether it is a card
const current = page => page.evaluate(() => {
  const el = [...document.querySelectorAll('#track .slide')].find(s => s.getAttribute('aria-hidden') === 'false');
  const t = el.querySelector('.s-text');
  const figs = t ? [...t.querySelectorAll('figure')].map(f => ({ cap: f.querySelector('figcaption')?.textContent || '', w: f.querySelector('img')?.naturalWidth || 0, h: f.querySelector('img')?.naturalHeight || 0 })) : [];
  let prose = '';
  if (t){ const c = t.cloneNode(true); c.querySelectorAll('figure').forEach(f => f.remove()); prose = c.textContent; }
  return { card: !!el.querySelector('.card'), end: !!el.querySelector('.endcard'), title: el.querySelector('.card h2')?.textContent || '', prose, figs,
    overflow: t ? t.scrollHeight > t.parentElement.clientHeight + 1 : false, rh: el.querySelector('.rh')?.textContent || '' };
});

async function readAll(page){
  await page.keyboard.press('Home');
  const pages = [];
  for (let i = 0; i < 400; i++){
    const s = await current(page);
    pages.push(s);
    if (s.end) break;
    await page.keyboard.press('ArrowDown');
  }
  return pages;
}

const openBook = openBookFile;

function checkBook(name, pages, { figures, captions }){
  console.log(`\n${name}: ${pages.length} pages`);
  const prose = pages.map(p => p.prose).join(' ').replace(/\s+/g, ' ');
  const cards = pages.filter(p => p.card && !p.end).map(p => p.title);
  const figs = pages.flatMap(p => p.figs);
  check(!/ISBN|all rights reserved|library of congress|printed in the united states|10 9 8 7/i.test(prose), 'copyright page and ISBN are gone');
  check(!/for everyone who keeps a light on|a novella/i.test(prose), 'title page and dedication are gone');
  check(!/about the author|also by mara quill|acknowledg|ferryman/i.test(prose + cards.join(' ')), 'back matter is gone');
  check(!/\bcontents\b/i.test(prose + cards.join(' ')), 'contents page is gone');
  check(prose.includes('The lamplighter of Hollow Street began his round'), 'the story starts at its first line');
  check(/stayed bright until morning/.test(prose), 'the story keeps its last line');
  check(cards.length === 3, `three chapters (${cards.map(c => JSON.stringify(c)).join(', ')})`);
  check(figs.length === figures, `${figures} figures kept (found ${figs.length})`);
  check(figs.every(f => f.w > 100 && f.h > 60), 'every figure has a real picture');
  for (const c of captions) check(figs.some(f => f.cap.startsWith(c)), `caption "${c}" kept with its figure`);
  check(!/Lamps relit each month|Riverside|Baker's Row|Oil \(pints\)/.test(prose), 'chart labels and table cells are not in the prose');
  check(!/Figure \d\.|Table \d\./.test(prose), 'captions are not repeated in the prose');
  const over = pages.map((p, i) => p.overflow ? `${i}: ${p.figs.length} figs, "${p.prose.trim().slice(0, 60)}"` : null).filter(Boolean);
  check(!over.length, `no page overflows${over.length ? ' (' + over.join(' | ') + ')' : ''}`);
}

(async () => {
  const { server, url } = await serve(ROOT);
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce', hasTouch: false, acceptDownloads: true });
  const hosted = fs.existsSync(path.join(ROOT, 'manifest.webmanifest'));
  if (hosted) await ctx.addInitScript(() => { delete Navigator.prototype.share; delete Navigator.prototype.canShare; });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('#track .slide .s-text');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'sample-storybook-light.png') });

  // books
  await openBook(page, path.join(FIX, 'lamplighter.pdf'));
  checkBook('PDF with an outline', await readAll(page), { figures: 3, captions: ['Figure 1.', 'Figure 2.', 'Table 1.'] });
  await openBook(page, path.join(FIX, 'lamplighter-no-outline.pdf'));
  checkBook('PDF without an outline', await readAll(page), { figures: 3, captions: ['Figure 1.', 'Figure 2.', 'Table 1.'] });
  await openBook(page, path.join(FIX, 'lamplighter.epub'));
  checkBook('EPUB', await readAll(page), { figures: 2, captions: ['Figure 1.'] });

  // themes and modes, shot on the first chapter card and the first page with a figure
  await openBook(page, path.join(FIX, 'lamplighter.pdf'));
  const pages = await readAll(page);
  const figPage = pages.findIndex(p => p.figs.length);
  const go = async i => { await page.keyboard.press('Home'); for (let k = 0; k < i; k++) await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150); };
  const menu = async () => { await page.click('#folio'); await page.waitForSelector('#menu:not([hidden])'); };
  const look = async (theme, mode) => {
    await menu(); await page.click('[data-m=style]');
    await page.click(`label.tcard:has(#theme-${theme})`); await page.waitForTimeout(300);
    await page.click(`label:has(#mode-${mode})`); await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#sheetHost').firstChild);
    await page.waitForTimeout(700);
  };
  for (const [theme, mode] of [['storybook', 'light'], ['storybook', 'dark'], ['plain', 'light'], ['plain', 'dark']]){
    await look(theme, mode);
    const attrs = await page.evaluate(() => [document.getElementById('phone').dataset.theme, document.getElementById('phone').dataset.mode]);
    check(attrs[0] === theme && attrs[1] === mode, `\nLook sheet sets ${theme} ${mode}`);
    const ps = await readAll(page);
    check(!ps.some(p => p.overflow), `${theme} ${mode}: no page overflows`);
    const fp = ps.findIndex(p => p.figs.length);
    await go(0); await page.screenshot({ path: path.join(OUT, `${theme}-${mode}-chapter.png`) });
    await go(1); await page.screenshot({ path: path.join(OUT, `${theme}-${mode}-page.png`) });
    await go(fp); await page.screenshot({ path: path.join(OUT, `${theme}-${mode}-figure.png`) });
  }

  // menu: typeface chips and the light/dark button
  await look('storybook', 'light');
  await menu();
  await page.screenshot({ path: path.join(OUT, 'menu.png') });
  await page.click('[data-face=inter]');
  await page.waitForTimeout(900);
  const fam = await page.evaluate(() => getComputedStyle(document.querySelector('#track .slide[aria-hidden=false] .s-text, #track .slide .s-text')).fontFamily);
  check(/Inter/.test(fam), `\ntypeface chip sets Inter (${fam})`);
  await page.click('[data-m=mode]'); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.getElementById('phone').dataset.mode) === 'dark', 'menu button switches to dark pages');
  await page.click('[data-m=mode]'); await page.waitForTimeout(200);
  await page.click('[data-face=garamond]'); await page.waitForTimeout(900);
  await page.keyboard.press('Escape');

  // figure viewer
  const ps2 = await readAll(page);
  await go(ps2.findIndex(p => p.figs.length));
  await page.click('#track .slide[aria-hidden=false] figure');
  await page.waitForSelector('.lightbox', { timeout: 3000 }).catch(() => {});
  check(await page.locator('.lightbox').count() === 1, 'tapping a figure opens it full screen');
  await page.screenshot({ path: path.join(OUT, 'lightbox.png') });
  await page.click('.lb-scroll'); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.querySelector('.lightbox').classList.contains('zoom')), 'tapping it again shows it full size');
  await page.keyboard.press('Escape');
  check(await page.locator('.lightbox').count() === 0, 'Escape closes it');

  // export the figure page in each theme
  for (const [theme, mode] of [['storybook', 'light'], ['storybook', 'dark'], ['plain', 'light']]){
    await look(theme, mode);
    const ps3 = await readAll(page);
    for (const [label, idx] of [['figure', ps3.findIndex(p => p.figs.length)], ['chapter', 0], ['opening', 1]]){
      await go(idx);
      await menu(); await page.click('[data-m=export]');
      const to = path.join(OUT, `export-${theme}-${mode}-${label}.png`);
      if (hosted){
        // the installed app downloads the page (share sheets are covered in test/pwa.js)
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('[data-exp="1"]')]);
        await dl.saveAs(to);
      } else {
        await page.click('[data-exp="1"]');
        await page.waitForSelector('.preview img', { timeout: 15000 });
        const b64 = await page.evaluate(async () => { const r = await fetch(document.querySelector('.preview img').src); const b = await r.blob(); return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.readAsDataURL(b); }); });
        fs.writeFileSync(to, Buffer.from(b64, 'base64'));
        await page.click('.preview .pill');
      }
    }
  }
  check(fs.statSync(path.join(OUT, 'export-storybook-light-figure.png')).size > 50000, '\nexport writes a full page image');

  check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close(); server.close();
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
