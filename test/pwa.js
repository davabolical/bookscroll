// Checks the installable app in dist/, served under a path prefix the way GitHub Pages serves a project:
// it is installable, it keeps itself and the reader's books on the device, it opens offline, it never
// contacts another site, it takes books shared from other apps, it hands exported pages to the share sheet,
// and a new version replaces the old one. Run: node scripts/build.js && node test/pwa.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launchPersistent } = require('./browser');
const { serve } = require('./serve');
const { openBookFile } = require('./ui');

const DIST = path.join(__dirname, '..', 'dist');
const FIX = path.join(__dirname, 'fixtures');
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`); if (!ok) failures++; };

const folio = page => page.evaluate(() => document.getElementById('folio').textContent);
// the book's title as the menu shows it
async function bookTitle(page){
  await page.click('#folio'); await page.waitForSelector('#menu:not([hidden])');
  const t = await page.evaluate(() => document.getElementById('mTitle').textContent);
  await page.click('[data-m=close]');
  return t;
}
const booted = page => page.waitForFunction(() => document.querySelector('#track .slide .s-text, #track .slide .card') && document.getElementById('loading').hidden, null, { timeout: 60000 });
async function shelfRows(page){
  await page.click('#folio'); await page.click('[data-m=shelf]');
  await page.waitForSelector('.sheet[aria-label="Your books"]');
  const rows = await page.$$eval('.shb', els => els.map(e => ({ t: e.querySelector('.shb-t').textContent, w: e.querySelector('.shb-w').textContent, cur: e.classList.contains('cur') })));
  return rows;
}
const closeSheet = page => page.keyboard.press('Escape');

(async () => {
  if (!fs.existsSync(path.join(DIST, 'sw.js'))) throw new Error('dist/ is missing: run node scripts/build.js first');
  const { server, url } = await serve(DIST, { prefix: '/bookscroll/' });
  const origin = new URL(url).origin;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bookscroll-pwa-'));
  const ctx = await launchPersistent(profile, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', acceptDownloads: true });
  const outside = [], errors = [];
  ctx.on('request', r => { const u = r.url(); if (!u.startsWith(origin) && !/^(blob|data):/.test(u)) outside.push(u); });
  await ctx.addInitScript(() => {
    window.__csp = [];
    addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  console.log('\ninstalling');
  await page.goto(url); await booted(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await booted(page);
  check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the service worker controls the page');
  const cdp = await ctx.newCDPSession(page);
  const man = await cdp.send('Page.getAppManifest');
  check(man.errors.length === 0, `the manifest parses cleanly${man.errors.length ? ': ' + JSON.stringify(man.errors) : ''}`);
  const inst = await cdp.send('Page.getInstallabilityErrors');
  check(inst.installabilityErrors.length === 0, `Chrome finds it installable${inst.installabilityErrors.length ? ': ' + inst.installabilityErrors.map(e => e.errorId).join(', ') : ''}`);
  const m = JSON.parse(man.data);
  check(m.share_target && m.file_handlers && m.icons.some(i => i.purpose === 'maskable'), 'it takes shared books, opens files, and has a maskable icon');
  check(await page.evaluate(() => document.querySelector('meta[name=theme-color]').content) === '#F1E7D0', 'the browser bar takes the page colour');

  console.log('\nthe shelf');
  check(/Walden/.test(await bookTitle(page)), 'a first visit opens the sample book');
  await openBookFile(page, path.join(FIX, 'lamplighter.pdf'));
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(700);
  const at = await folio(page);
  await page.reload(); await booted(page);
  check(await folio(page) === at, `reopening the app returns to the same book and page (page ${at}, got ${await folio(page)})`);
  await openBookFile(page, path.join(FIX, 'lamplighter.epub'));
  let rows = await shelfRows(page);
  check(rows.length === 2 && rows[0].cur, `both books are on the shelf, the open one first (${rows.map(r => r.t).join(', ')})`);
  check(/% · chapter|Not started/.test(rows[1].w), `the shelf shows how far along each book is ("${rows[1].w}")`);
  const t0 = Date.now();
  await page.click('.shb:not(.cur) .shb-open');
  check(await page.evaluate(() => !document.getElementById('loading').hidden && document.getElementById('loadTitle').textContent), 'the tap shows the book opening at once');
  await page.waitForFunction(() => document.getElementById('loading').hidden);
  const took = Date.now() - t0;
  check(await folio(page) === at, `a book taken off the shelf opens at its page, in ${took} ms`);
  rows = await shelfRows(page);
  await page.click('.shb:not(.cur) [data-rm]');
  check(await page.locator('.shb:not(.cur) [data-rm].arm').count() === 1, 'removing asks for a second tap');
  await page.click('.shb:not(.cur) [data-rm]');
  await page.waitForTimeout(200);
  check(await page.locator('.shb').count() === 1, 'the second tap removes the book from the device');
  await closeSheet(page);

  console.log('\noffline');
  await ctx.setOffline(true);
  await page.reload(); await booted(page);
  check(await folio(page) === at, 'with no connection the app opens to the same page');
  check(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('20px "EB Garamond"') && [...document.fonts].some(f => f.family.includes('EB Garamond') && f.status === 'loaded'); }), 'the typefaces load from the device');
  await openBookFile(page, path.join(FIX, 'lamplighter-no-outline.pdf'));
  const err = await page.locator('#loading .err').count();
  let chapters = 0;
  await page.keyboard.press('Home');
  for (let i = 0; i < 60; i++){ if (await page.locator('#track .slide[aria-hidden=false] .card h2').count()) chapters++; if (await page.locator('#track .slide[aria-hidden=false] .endcard').count()) break; await page.keyboard.press('ArrowDown'); }
  check(!err && /Lamplighter/i.test(await bookTitle(page)) && chapters >= 3, `a new PDF opens offline, the PDF reader being on the device (${chapters - 1} chapters)`);
  await ctx.setOffline(false);

  console.log('\nsharing a book in');
  await page.evaluate(() => {
    const f = document.createElement('form'); f.method = 'post'; f.enctype = 'multipart/form-data'; f.action = 'share'; f.id = 'sharetest';
    f.innerHTML = '<input type="file" name="book">'; document.body.appendChild(f);
  });
  await page.locator('#sharetest input').setInputFiles(path.join(FIX, 'lamplighter.epub'));
  await Promise.all([page.waitForURL(u => !String(u).includes('share'), { timeout: 20000 }).catch(() => {}), page.evaluate(() => document.getElementById('sharetest').submit())]);
  // the shared book, not whatever was open before, has to finish opening
  await page.waitForFunction(() => location.search === '' && document.getElementById('loadTitle').textContent === 'Lamplighter' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  rows = await shelfRows(page);
  check(rows.length === 3 && rows[0].cur && /Lamplighter/i.test(rows[0].t), `a book shared from another app opens and goes on the shelf (${rows.map(r => r.t).join(', ')})`);
  await closeSheet(page);

  console.log('\nexporting');
  await page.evaluate(() => {
    window.__shared = []; let refuse = 1;
    Navigator.prototype.canShare = () => true;
    Navigator.prototype.share = async d => {
      if (refuse-- > 0) throw new DOMException('no tap', 'NotAllowedError');
      window.__shared.push(d.files.map(f => `${f.type} ${f.size > 20000 ? 'full' : 'small'}`));
    };
  });
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowDown');
  await page.click('#folio'); await page.click('[data-m=export]');
  check(await page.locator('[data-exp="5"] small').textContent() === '5 images, to share or save to Photos', 'several pages are offered as images to share');
  await page.click('[data-exp="5"]');
  await page.waitForSelector('[data-share]', { timeout: 20000 });
  check(true, 'when the tap has gone stale, a Share button asks for a fresh one');
  await page.click('[data-share]');
  await page.waitForFunction(() => window.__shared.length === 1);
  const sent = await page.evaluate(() => window.__shared[0]);
  check(sent.length === 5 && sent.every(s => s === 'image/png full'), `the share sheet gets five full PNG pages (${sent.join(', ')})`);

  console.log('\nupdating');
  const swPath = path.join(DIST, 'sw.js'), original = fs.readFileSync(swPath, 'utf8');
  const oldVersion = original.match(/const VERSION = '([^']+)'/)[1];
  fs.writeFileSync(swPath, original.replace(`'${oldVersion}'`, `'${oldVersion}-next'`));
  try {
    await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
    await page.waitForFunction(v => caches.keys().then(k => k.includes('bookscroll-shell-' + v + '-next') && !k.includes('bookscroll-shell-' + v)), oldVersion, { timeout: 20000, polling: 300 });
    check(true, 'a new version takes over and clears the old copy');
  } catch(e){ check(false, 'a new version takes over and clears the old copy: ' + e.message); }
  finally { fs.writeFileSync(swPath, original); }

  console.log('');
  const csp = await page.evaluate(() => window.__csp);
  check(csp.length === 0, `nothing breaks the content security policy${csp.length ? ': ' + csp.join(' | ') : ''}`);
  check(outside.length === 0, `the app never contacts another site${outside.length ? ': ' + [...new Set(outside)].join(', ') : ''}`);
  check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close(); server.close();
  fs.rmSync(profile, { recursive: true, force: true });
  console.log(failures ? `\n${failures} failed` : '\nall passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
