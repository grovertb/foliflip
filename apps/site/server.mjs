// Serves dist/ with the same headers as production. With --lan, phones on the same Wi-Fi can open it.
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('dist/', import.meta.url));
const port = Number(process.env.PORT ?? 4330);
const lan = process.argv.includes('--lan');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const headers = Object.fromEntries(readFileSync(join(root, '_headers'), 'utf8').split('\n\n')[0].split('\n').slice(1).filter(Boolean).map((l) => l.trim().split(/: (.*)/)));

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return res.writeHead(403).end();
    const data = await readFile(file);
    res.writeHead(200, { ...headers, 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
  } catch {
    res.writeHead(404, { ...headers, 'content-type': types['.html'] }).end(await readFile(join(root, '404.html')));
  }
}).listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`http://localhost:${port}`);
  if (lan) for (const n of Object.values(networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`http://${n.address}:${port}`);
});
