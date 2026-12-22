// Builds the installable app into dist/ from index.html, which stays the single source (and the claude.ai
// artifact). The build swaps every outside URL for a file in vendor/, adds the manifest, icons and a strict
// Content Security Policy, and writes a service worker that keeps the app on the device. It stops if the
// page no longer matches what it expects to rewrite, or if any outside address survives.
// Run: node scripts/build.js (after scripts/vendor.js and scripts/icons.js)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { sources } = require('./vendor');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const sha = (buf, enc = 'hex') => crypto.createHash('sha256').update(buf).digest(enc);

/** Replaces exactly one occurrence of `find` in `text`, or throws naming what was expected. */
function once(text, find, repl, what){
  const n = text.split(find).length - 1;
  if (n !== 1) throw new Error(`build: expected one ${what} in index.html, found ${n}`);
  return text.replace(find, () => repl);
}

function copy(from, to){
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function walk(dir){
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
}

function build(){
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const src = sources(html);
  for (const need of ['vendor/lock.json', 'vendor/fonts/fonts.css', 'pwa/icons/icon-512.png'])
    if (!fs.existsSync(path.join(ROOT, need))) throw new Error(`build: ${need} is missing. Run node scripts/vendor.js and node scripts/icons.js first.`);

  // libraries and fonts from the app's own folder
  html = once(html, `<script src="${src.jszip}"></script>`, '<script src="vendor/jszip.min.js"></script>', 'JSZip script tag');
  html = once(html, `const PDFJS = '${src.pdfjs}';`, `const PDFJS = 'vendor/pdfjs/';`, 'pdf.js location');
  html = once(html, '<link rel="preconnect" href="https://fonts.googleapis.com">\n', '', 'fonts.googleapis.com preconnect');
  html = once(html, '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n', '', 'fonts.gstatic.com preconnect');
  html = html.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]+">/, '<link rel="stylesheet" href="vendor/fonts/fonts.css">');

  // the host's own tags become ordinary ones
  const search = html.match(/<meta name="claude:search" content="([^"]*)">\n/);
  if (!search) throw new Error('build: expected the claude:search description in index.html');
  html = once(html, search[0], '', 'claude:search meta');
  html = once(html, '<meta name="claude:viewport-fit-sides" content="cover">\n', '', 'claude:viewport-fit-sides meta');
  html = once(html, '<link rel="icon" href="data:,">\n', '', 'empty favicon');

  // everything the page may do, and nothing else: it can't load or send anything off this site
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (inline.length !== 1) throw new Error(`build: expected one inline script, found ${inline.length}`);
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${sha(inline[0], 'base64')}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self' blob: data:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
  const head = `<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="description" content="${search[1]}">
<meta name="theme-color" content="#F1E7D0">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Bookscroll">
`;
  html = once(html, '<meta charset="utf-8">\n', '<meta charset="utf-8">\n' + head, 'charset meta');

  const outside = html.match(/\b(src|href)=["']https?:\/\/[^"']+|url\(["']?https?:\/\/[^)]+|cdnjs|googleapis|gstatic/g);
  if (outside) throw new Error(`build: the app still reaches outside itself: ${[...new Set(outside)].join(', ')}`);

  // write dist/
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, 'index.html'), html);
  copy(path.join(ROOT, 'pwa', 'manifest.webmanifest'), path.join(DIST, 'manifest.webmanifest'));
  for (const f of walk(path.join(ROOT, 'pwa', 'icons'))) copy(f, path.join(DIST, 'icons', path.basename(f)));
  for (const f of walk(path.join(ROOT, 'vendor'))) if (!f.endsWith('lock.json')) copy(f, path.join(DIST, path.relative(ROOT, f)));

  // the service worker keeps the app and Latin fonts from the start; other alphabets as they're needed
  const rel = f => path.relative(DIST, f).split(path.sep).join('/');
  const files = walk(DIST).map(rel).sort();
  const precache = files.filter(f => !f.endsWith('.txt') && (!/^vendor\/fonts\/.+\.woff2$/.test(f) || /-latin\.woff2$/.test(f)));
  const version = sha(Buffer.concat(files.map(f => Buffer.concat([Buffer.from(f), fs.readFileSync(path.join(DIST, f))])))).slice(0, 12);
  let sw = fs.readFileSync(path.join(ROOT, 'pwa', 'sw.js'), 'utf8');
  sw = once(sw, "'__VERSION__'", `'${version}'`, 'VERSION in pwa/sw.js');
  sw = once(sw, '__PRECACHE__', JSON.stringify(precache, null, 2), 'PRECACHE in pwa/sw.js');
  fs.writeFileSync(path.join(DIST, 'sw.js'), sw);
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');   // GitHub Pages: serve the files as they are

  const bytes = files.reduce((a, f) => a + fs.statSync(path.join(DIST, f)).size, 0);
  const pre = precache.reduce((a, f) => a + fs.statSync(path.join(DIST, f)).size, 0);
  console.log(`dist/ built: version ${version}, ${files.length + 1} files, ${(bytes / 1e6).toFixed(1)} MB (${(pre / 1e6).toFixed(1)} MB kept offline from the start)`);
  return { version, precache };
}

if (require.main === module){ try { build(); } catch (e){ console.error(e.message); process.exit(1); } }
module.exports = { build };
