// Static checks on index.html: the inline script parses, no top-level name is declared and never used,
// there are no em dashes in what readers see, and the document head carries what the host needs.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`); if (!ok) failures++; };

scripts.forEach((src, i) => {
  try { new vm.Script(src, { filename: `index.html#script${i}` }); check(true, `script ${i} parses`); }
  catch (e) { check(false, `script ${i} parses: ${e.message}`); }
});

const code = scripts.join('\n');
const names = [...code.matchAll(/^(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
const unused = names.filter(n => (code.match(new RegExp(`(?<![\\w$.])${n.replace('$', '\\$')}(?![\\w$])`, 'g')) || []).length < 2);
check(!unused.length, `every top-level name is used${unused.length ? ': ' + unused.join(', ') : ''}`);

// the build scripts, tests and service worker parse too (the worker with its build placeholders filled)
const { execFileSync } = require('child_process');
const jsFiles = ['scripts', 'test'].flatMap(d => fs.readdirSync(path.join(__dirname, '..', d)).filter(f => f.endsWith('.js')).map(f => path.join(__dirname, '..', d, f)));
for (const f of jsFiles){
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); check(true, `${path.relative(path.join(__dirname, '..'), f)} parses`); }
  catch (e){ check(false, `${path.relative(path.join(__dirname, '..'), f)} parses: ${String(e.stderr).split('\n').slice(0, 5).join(' ')}`); }
}
try {
  new vm.Script(fs.readFileSync(path.join(__dirname, '..', 'pwa', 'sw.js'), 'utf8').replace('__PRECACHE__', '[]'), { filename: 'pwa/sw.js' });
  check(true, 'pwa/sw.js parses');
} catch (e){ check(false, `pwa/sw.js parses: ${e.message}`); }
try { JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'pwa', 'manifest.webmanifest'), 'utf8')); check(true, 'pwa/manifest.webmanifest parses'); }
catch (e){ check(false, `pwa/manifest.webmanifest parses: ${e.message}`); }

const DASH = new RegExp(String.fromCharCode(0x2014), 'g');   // spelled out, so this line doesn't count itself
const emDash = (html.match(DASH) || []).length + jsFiles.concat(path.join(__dirname, '..', 'pwa', 'sw.js')).reduce((a, f) => a + (fs.readFileSync(f, 'utf8').match(DASH) || []).length, 0);
check(emDash === 0, `no em dashes (${emDash})`);
check(/^<!DOCTYPE html>/i.test(html), 'starts with a doctype');
check(/<meta name="claude:search"/.test(html), 'has the claude:search meta');
check(!/https?:\/\/(?!cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|www\.w3\.org|www\.idpf\.org)[\w.-]+/.test(html.replace(/<!--[\s\S]*?-->/g, '')), 'loads nothing outside cdnjs and Google Fonts');

console.log(failures ? `\n${failures} failed` : '\nlint passed');
process.exit(failures ? 1 : 0);
