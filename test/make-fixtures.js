// Builds test books in test/fixtures: two PDFs (with and without an outline) and an EPUB, each with
// front matter, back matter, a vector chart, a raster picture and a ruled table.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { launch } = require('./browser');

const OUT = path.join(__dirname, 'fixtures');
fs.mkdirSync(OUT, { recursive: true });

const SENTENCES = [
  'The lamplighter of Hollow Street began his round an hour before dusk, as his father had, and his father before him.',
  'He carried a ladder over one shoulder and a tin of oil on his belt, and he knew every lamp on the street by the sound its glass made when he tapped it.',
  'Most evenings nobody watched him.',
  'The bakers were closing their shutters, the children were being called in, and the river fog came up the hill the way it always did, quietly and without asking.',
  'But that winter a girl named Wren began to follow him from post to post, a few steps behind, as if she were learning a dance.',
  'She asked him why the lamps had to be lit by hand when the new city across the river had lights that woke by themselves.',
  'He told her that a lamp lit by hand knows who lit it, and that this matters more than people think.',
  'She did not believe him, and he did not expect her to.',
  'On the longest night of the year the fog came early and thick, and the lamps at the bottom of the hill went out one after another.',
  'Wren saw it first and ran to tell him, her breath white in the cold, her boots loud on the cobbles.',
  'Together they climbed the hill with the ladder between them, relighting each lamp and counting them as they went.',
  'By midnight every lamp was burning again, and the street looked, for the first time in years, like somewhere people might want to stay.'
];
const prose = (n, seed) => Array.from({ length: n }, (_, i) => SENTENCES[(i + seed) % SENTENCES.length]).join(' ');
const paras = (count, len, seed) => Array.from({ length: count }, (_, i) => `<p>${prose(len, seed + i * 3)}</p>`).join('\n');

const CHART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="270" viewBox="0 0 460 270" font-family="Helvetica, Arial, sans-serif">
  <rect x="0" y="0" width="460" height="270" fill="#fff"/>
  <text x="230" y="22" text-anchor="middle" font-size="14" font-weight="bold">Lamps relit each month</text>
  ${[0, 1, 2, 3, 4].map(k => `<line x1="56" x2="440" y1="${230 - k * 45}" y2="${230 - k * 45}" stroke="#ddd"/><text x="48" y="${234 - k * 45}" text-anchor="end" font-size="11">${k * 25}</text>`).join('')}
  ${['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'].map((m, k) => { const v = [30, 55, 92, 78, 41, 22][k], h = v * 1.8; return `<rect x="${72 + k * 62}" y="${230 - h}" width="38" height="${h}" fill="${k === 2 ? '#b03a2e' : '#2e5b7a'}"/><text x="${91 + k * 62}" y="248" text-anchor="middle" font-size="11">${m}</text>`; }).join('')}
  <line x1="56" x2="440" y1="230" y2="230" stroke="#333"/><line x1="56" x2="56" y1="40" y2="230" stroke="#333"/>
  <text x="14" y="140" font-size="11" transform="rotate(-90 14 140)" text-anchor="middle">Lamps</text>
</svg>`;

(async () => {
  const browser = await launch();
  const page = await browser.newPage({ deviceScaleFactor: 2 });

  // raster pictures: the chart (for the EPUB), a painted "photo", a cover, and a small ornament
  await page.setContent(`<body style="margin:0">${CHART_SVG}</body>`);
  await page.locator('svg').screenshot({ path: path.join(OUT, 'chart.png') });
  await page.setContent(`<body style="margin:0"><div id="p" style="width:420px;height:280px;background:radial-gradient(circle at 70% 30%,#ffd27a,#e07a2e 30%,#3b2a4a 70%,#120d1c);position:relative;overflow:hidden">
    <div style="position:absolute;left:40px;bottom:0;width:18px;height:200px;background:#1a1a1a"></div>
    <div style="position:absolute;left:28px;bottom:196px;width:42px;height:42px;border-radius:8px;background:#ffe9a8;box-shadow:0 0 50px 20px rgba(255,220,140,.7)"></div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:46px;background:linear-gradient(#2a2230,#0d0a12)"></div></div></body>`);
  await page.locator('#p').screenshot({ path: path.join(OUT, 'photo.png') });
  await page.setContent(`<body style="margin:0"><div id="c" style="width:600px;height:900px;background:#20304a;color:#f3e3b5;display:grid;place-items:center;font:64px Georgia">The Lamplighter</div></body>`);
  await page.locator('#c').screenshot({ path: path.join(OUT, 'cover.png') });
  await page.setContent(`<body style="margin:0"><div id="o" style="width:40px;height:20px;background:#333"></div></body>`);
  await page.locator('#o').screenshot({ path: path.join(OUT, 'ornament.png') });
  const photo64 = fs.readFileSync(path.join(OUT, 'photo.png')).toString('base64');
  const cover64 = fs.readFileSync(path.join(OUT, 'cover.png')).toString('base64');

  // the PDF
  const pb = 'break-before:page';
  const html = `<!doctype html><html><head><style>
    @page{size:5.5in 8.5in;margin:.7in .65in .8in}
    body{font:11pt/1.45 Georgia,serif;color:#111}
    h1{font-size:20pt;margin:0 0 18pt;font-weight:normal}
    p{margin:0;text-indent:1.5em;text-align:justify} h1+p{text-indent:0}
    .center{text-align:center;text-indent:0}
    figure{margin:14pt 0;text-align:center} figcaption{font-size:9pt;font-style:italic;text-align:center;margin-top:6pt}
    table{border-collapse:collapse;margin:12pt auto;font-size:9.5pt} td,th{border:1px solid #444;padding:3pt 8pt}
    .toc p{text-indent:0;display:flex} .toc span{flex:1;border-bottom:1px dotted #999;margin:0 4pt 4pt}
  </style></head><body>
    <div class="center" style="padding-top:1in"><img src="data:image/png;base64,${cover64}" style="width:3in"></div>
    <div style="${pb};padding-top:2in"><p class="center" style="font-size:26pt">The Lamplighter</p><p class="center" style="margin-top:12pt">A novella</p><p class="center" style="margin-top:40pt">Mara Quill</p></div>
    <div style="${pb};padding-top:3in;font-size:8.5pt">
      <p class="center">Copyright © 2024 by Mara Quill</p>
      <p class="center">All rights reserved. No part of this publication may be reproduced without permission.</p>
      <p class="center">Library of Congress Cataloging-in-Publication Data is available.</p>
      <p class="center">ISBN 978-1-23456-789-7 (hardcover)</p><p class="center">eISBN 978-1-23456-790-3</p>
      <p class="center">Printed in the United States of America</p><p class="center">10 9 8 7 6 5 4 3 2 1</p><p class="center">First Edition</p>
    </div>
    <div style="${pb};padding-top:2.5in"><p class="center"><i>For everyone who keeps a light on.</i></p></div>
    <div style="${pb}" class="toc"><h1>Contents</h1>
      <p>One. The Round<span></span>5</p><p>Two. Wren<span></span>9</p><p>Three. The Longest Night<span></span>14</p><p>Acknowledgments<span></span>18</p><p>About the Author<span></span>19</p></div>
    <div style="${pb}"><h1>One. The Round</h1>${paras(6, 7, 0)}
      <figure>${CHART_SVG}<figcaption>Figure 1. Lamps relit on Hollow Street each month of the winter.</figcaption></figure>
      ${paras(7, 7, 2)}</div>
    <div style="${pb}"><h1>Two. Wren</h1>${paras(5, 7, 4)}
      <figure><img src="data:image/png;base64,${photo64}" style="width:3.2in"><figcaption>Figure 2. The lamp at the top of the hill, painted from memory.</figcaption></figure>
      ${paras(4, 7, 6)}
      <p class="center" style="font-size:9pt;margin-top:12pt">Table 1. Oil used on each part of the round</p>
      <table><tr><th>Stretch</th><th>Lamps</th><th>Oil (pints)</th></tr><tr><td>Riverside</td><td>14</td><td>3.5</td></tr><tr><td>Baker's Row</td><td>9</td><td>2.0</td></tr><tr><td>The Steps</td><td>11</td><td>2.75</td></tr><tr><td>Hilltop</td><td>6</td><td>1.5</td></tr></table>
      ${paras(5, 7, 8)}</div>
    <div style="${pb}"><h1>Three. The Longest Night</h1>${paras(12, 7, 1)}<p>And when the last lamp caught, Wren laughed out loud, and the lamplighter laughed with her, and the street stayed bright until morning.</p></div>
    <div style="${pb}"><h1>Acknowledgments</h1>${paras(2, 4, 3)}</div>
    <div style="${pb}"><h1>About the Author</h1><p>Mara Quill lives by a river and keeps an oil lamp in the window. This is her first book.</p></div>
    <div style="${pb}"><h1>Also by Mara Quill</h1><p class="center">The Ferryman's Daughter</p><p class="center">Salt and Lantern</p></div>
  </body></html>`;
  await page.setContent(html, { waitUntil: 'load' });
  const footer = '<div style="font:9px Georgia;width:100%;text-align:center;color:#555"><span class="pageNumber"></span></div>';
  await page.pdf({ path: path.join(OUT, 'lamplighter.pdf'), preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: footer, outline: true, tagged: true });
  await page.pdf({ path: path.join(OUT, 'lamplighter-no-outline.pdf'), preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: footer, outline: false, tagged: false });
  await browser.close();

  // the EPUB, zipped by Python's standard library
  execFileSync('python3', [path.join(__dirname, 'make-epub.py'), OUT, JSON.stringify({ chapters: [
    { title: 'One. The Round', paras: Array.from({ length: 8 }, (_, i) => prose(6, i * 3)) },
    { title: 'Two. Wren', paras: Array.from({ length: 7 }, (_, i) => prose(6, 4 + i * 3)) },
    { title: 'Three. The Longest Night', paras: [...Array.from({ length: 8 }, (_, i) => prose(6, 1 + i * 3)), 'And when the last lamp caught, Wren laughed out loud, and the street stayed bright until morning.'] }
  ] })], { stdio: 'inherit' });
  console.log('fixtures written to', OUT);
})().catch(e => { console.error(e); process.exit(1); });
