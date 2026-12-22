// Draws the app icons into pwa/icons from one design: the Storybook chapter board, emerald cloth with a
// gilt frame and an italic Garamond B. "any" icons are rounded tiles; the maskable icon fills the square
// and keeps everything inside the central safe circle; the Apple icon fills the square for iOS to round.
// Run: node scripts/icons.js (needs vendor/ from scripts/vendor.js)
const fs = require('fs');
const path = require('path');
const { launch } = require('../test/browser');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'pwa', 'icons');
const FONT = path.join(ROOT, 'vendor', 'fonts', 'EBGaramond-italic-400-800-latin.woff2');

/** The icon as SVG at 512 units. kind: "any" (rounded tile), "full" (square, framed), "mask" (square, no
 *  frame, inside the safe circle) or "fav" (rounded tile with only a larger B, for tab-sized icons). */
function svg(kind){
  const r = kind === 'any' || kind === 'fav' ? 112 : 0, framed = kind === 'any' || kind === 'full';
  const fi = kind === 'any' ? 50 : 40, scale = kind === 'mask' ? .78 : kind === 'fav' ? 1.3 : 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="cloth" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#1F4D3C"/><stop offset="1" stop-color="#0F2E22"/></radialGradient>
    <linearGradient id="gilt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6CB86"/><stop offset=".55" stop-color="#D2B266"/><stop offset="1" stop-color="#B8954A"/></linearGradient>
    <pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 3h6M3 0v6" stroke="#000" stroke-opacity=".07" stroke-width="1"/></pattern>
  </defs>
  <rect width="512" height="512" rx="${r}" fill="url(#cloth)"/>
  <rect width="512" height="512" rx="${r}" fill="url(#weave)"/>
  ${framed ? `<rect x="${fi}" y="${fi}" width="${512 - 2 * fi}" height="${512 - 2 * fi}" rx="${r ? r * .55 : 0}" fill="none" stroke="url(#gilt)" stroke-width="5" opacity=".9"/>
  <rect x="${fi + 13}" y="${fi + 13}" width="${512 - 2 * fi - 26}" height="${512 - 2 * fi - 26}" rx="${r ? r * .45 : 0}" fill="none" stroke="url(#gilt)" stroke-width="2" opacity=".75"/>` : ''}
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <text x="256" y="${kind === 'fav' ? 362 : 338}" text-anchor="middle" font-family="Gar" font-style="italic" font-weight="500" font-size="300" fill="url(#gilt)">B</text>
    ${kind === 'fav' ? '' : `<g fill="#D2B266">
      <path d="M256 386l11 11-11 11-11-11z"/>
      <circle cx="232" cy="397" r="3.6"/><circle cx="280" cy="397" r="3.6"/>
      <path d="M176 397h44M292 397h44" stroke="#D2B266" stroke-width="3" fill="none"/>
    </g>`}
  </g>
</svg>`;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const font = fs.readFileSync(FONT).toString('base64');
  const browser = await launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const shots = [['icon-512.png', 'any', 512], ['icon-192.png', 'any', 192], ['maskable-512.png', 'mask', 512],
    ['apple-touch-icon.png', 'full', 180], ['favicon-32.png', 'fav', 32]];
  for (const [name, kind, size] of shots){
    await page.setViewportSize({ width: Math.max(size, 256), height: Math.max(size, 256) });   // very small windows never paint
    await page.setContent(`<style>@font-face{font-family:Gar;font-style:italic;font-weight:400 800;src:url(data:font/woff2;base64,${font}) format("woff2")}
      html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg(kind)}`);
    await page.evaluate(() => document.fonts.load('italic 500 300px Gar'));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, name), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    console.log(`  ${name}`);
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
