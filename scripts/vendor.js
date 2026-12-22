// Downloads what the installed app needs from other sites, once, into vendor/: JSZip, pdf.js and its
// worker, and the Google Fonts the page asks for (as WOFF2 files with a local stylesheet, and each
// family's Open Font License). The library and
// font URLs are read out of index.html, so this stays in step with the page. Every file's SHA-256 is pinned
// in vendor/lock.json: a file that later downloads differently stops the build instead of slipping in.
// Run: node scripts/vendor.js
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const VENDOR = path.join(ROOT, 'vendor');
const LOCK = path.join(VENDOR, 'lock.json');
// Google serves WOFF2 with unicode-range subsets to current browsers; this is one of them.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');

/** Fetches a URL (following redirects) and resolves with its body as a Buffer. */
function get(url, hops = 5){
  return new Promise((res, rej) => https.get(url, { headers: { 'user-agent': UA } }, r => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hops){ r.resume(); return res(get(new URL(r.headers.location, url).href, hops - 1)); }
    if (r.statusCode !== 200){ r.resume(); return rej(new Error(`${url}: HTTP ${r.statusCode}`)); }
    const parts = []; r.on('data', d => parts.push(d)); r.on('end', () => res(Buffer.concat(parts)));
  }).on('error', rej));
}

/** Where index.html loads its scripts and fonts from. Exported for the build, which rewrites the same URLs. */
function sources(html){
  const jszip = (html.match(/<script src="(https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/jszip\/[^"]+)"><\/script>/) || [])[1];
  const pdfjs = (html.match(/const PDFJS = '(https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/[^']+\/)';/) || [])[1];
  const fonts = (html.match(/<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)">/) || [])[1];
  if (!jszip || !pdfjs || !fonts) throw new Error('index.html no longer loads JSZip, pdf.js or Google Fonts the way the build expects');
  return { jszip, pdfjs, fonts: fonts.replace(/&amp;/g, '&') };
}

async function main(){
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const src = sources(html);
  const lock = fs.existsSync(LOCK) ? JSON.parse(fs.readFileSync(LOCK, 'utf8')) : {};
  const next = {};
  const keep = async (rel, url) => {
    const to = path.join(VENDOR, rel);
    if (fs.existsSync(to) && lock[rel] && sha(fs.readFileSync(to)) === lock[rel].sha256 && lock[rel].url === url){ next[rel] = lock[rel]; return; }
    const buf = await get(url), h = sha(buf);
    if (lock[rel] && lock[rel].url === url && lock[rel].sha256 !== h) throw new Error(`${url} changed since it was pinned (${lock[rel].sha256} → ${h}). Check it, then delete its entry in vendor/lock.json.`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, buf);
    next[rel] = { url, sha256: h };
    console.log(`  ${rel} (${(buf.length / 1024).toFixed(0)} KB)`);
  };

  await keep('jszip.min.js', src.jszip);
  await keep('pdfjs/pdf.min.js', src.pdfjs + 'pdf.min.js');
  await keep('pdfjs/pdf.worker.min.js', src.pdfjs + 'pdf.worker.min.js');

  // fonts: the stylesheet names each face and subset; every url() becomes a local file
  const css = (await get(src.fonts)).toString('utf8');
  let local = '/* Google Fonts, served with the app. Each face is licensed under the SIL Open Font License. */\n';
  const blocks = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]+\})/g)];
  if (!blocks.length) throw new Error('the Google Fonts stylesheet had no @font-face blocks');
  for (const [, subset, block] of blocks){
    const fam = block.match(/font-family:\s*'([^']+)'/)[1], style = block.match(/font-style:\s*(\w+)/)[1];
    const weight = block.match(/font-weight:\s*([\d ]+);/)[1].trim().replace(/\s+/g, '-');
    const url = block.match(/url\((https:[^)]+\.woff2)\)/)[1];
    const rel = `fonts/${fam.replace(/\s+/g, '')}-${style}-${weight}-${subset}.woff2`;
    if (rel in next && next[rel].url !== url) throw new Error(`two font files would both be ${rel}`);
    await keep(rel, url);
    local += `/* ${subset} */\n` + block.replace(url, rel.slice('fonts/'.length)) + '\n';
  }
  fs.writeFileSync(path.join(VENDOR, 'fonts', 'fonts.css'), local);

  // the Open Font License asks that its text travel with the fonts
  const families = [...new Set(blocks.map(([, , block]) => block.match(/font-family:\s*'([^']+)'/)[1]))];
  for (const fam of families){
    const dir = fam.toLowerCase().replace(/[^a-z0-9]/g, '');
    await keep(`fonts/licenses/${fam.replace(/\s+/g, '')}-OFL.txt`, `https://raw.githubusercontent.com/google/fonts/main/ofl/${dir}/OFL.txt`);
  }
  fs.writeFileSync(LOCK, JSON.stringify(next, null, 2) + '\n');
  console.log(`vendor/ holds ${Object.keys(next).length} files`);
}

if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(1); });
module.exports = { sources };
