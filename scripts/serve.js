/*
 * Development server without dependencies. Builds the site and rebuilds it when a file changes.
 * Usage: npm run dev [port]
 */
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import config from '../site.config.js';
import { ROOT } from './content.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.xml': 'application/xml',
};
const DIST = join(ROOT, 'dist');
const BASE = new URL(config.url).pathname;

/** Serve dist/ in the same folder as on GitHub Pages. Resolves with the address of the site. */
export const startServer = (port = 0) => new Promise((resolve) => {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (!path.startsWith(BASE)) {
      response.writeHead(302, { Location: BASE }).end();
      return;
    }
    const name = path.slice(BASE.length);
    const file = normalize(join(DIST, name.endsWith('/') || name === '' ? `${name}index.html` : name));
    try {
      if (!file.startsWith(DIST + sep)) throw new Error('Outside the site');
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch {
      response.writeHead(404, { 'Content-Type': TYPES['.html'] }).end(await readFile(join(DIST, '404.html')));
    }
  });
  server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://localhost:${server.address().port}${BASE}` }));
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // A new process reads changed templates again. Modules in this process are cached.
  const rebuild = () => spawnSync(process.execPath, [join(ROOT, 'scripts/build.js')], { stdio: 'inherit' });
  rebuild();
  const { url } = await startServer(Number(process.argv[2] ?? process.env.PORT ?? 8000));
  console.log(url);

  let timer;
  for (const folder of ['content', 'site', 'templates']) {
    watch(join(ROOT, folder), { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(rebuild, 150);
    });
  }
}
