// A small static file server for the tests and for trying the app locally. It sends real content types
// (service workers and module loads refuse anything else) and no caching, and can mount the folder under a
// path prefix, the way GitHub Pages serves a project at /<repo>/.
// Run: node test/serve.js [folder=dist] [port=8080] [prefix=/]
const fs = require('fs');
const http = require('http');
const path = require('path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.epub': 'application/epub+zip' };

/** Starts serving `root` at `prefix` on `port` (0 picks a free one). Resolves with { server, url }. */
function serve(root, { port = 0, prefix = '/' } = {}){
  root = path.resolve(root);
  if (!prefix.endsWith('/')) prefix += '/';
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname + '/' === prefix){ res.writeHead(301, { location: prefix }); res.end(); return; }
    if (!u.pathname.startsWith(prefix)){ res.writeHead(404); res.end(); return; }
    let rel = decodeURIComponent(u.pathname.slice(prefix.length)) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const f = path.join(root, rel);
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()){ res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}${prefix}` })));
}

if (require.main === module){
  const [dir = 'dist', port = '8080', prefix = '/'] = process.argv.slice(2);
  serve(dir, { port: +port, prefix }).then(({ url }) => console.log(`serving ${path.resolve(dir)} at ${url}`));
}
module.exports = { serve };
