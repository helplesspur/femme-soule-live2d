import { createServer } from 'node:http';
import { stat, realpath } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname, resolve, relative, isAbsolute } from 'node:path';

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)));
const types = { '.html':'text/html;charset=utf-8', '.css':'text/css;charset=utf-8', '.js':'text/javascript;charset=utf-8', '.json':'application/json', '.webp':'image/webp', '.woff2':'font/woff2', '.ttf':'font/ttf', '.zip':'application/zip' };
const port = Number(process.argv[2] || 4826);
const server = createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = await realpath(resolve(root, '.' + (path === '/' ? '/index.html' : path)));
    const relation = relative(root, file);
    if (isAbsolute(relation) || /^\.\.(?:[\\/]|$)/.test(relation) || relation.split(/[\\/]/).some(segment => segment.startsWith('.'))) throw new Error();
    const info = await stat(file);
    if (!info.isFile()) throw new Error();
    response.writeHead(200, {
      'Content-Type': types[extname(file)] || 'text/plain;charset=utf-8',
      'Content-Length': info.size,
      'Cache-Control': 'no-store'
    });
    if (request.method === 'HEAD') return response.end();
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});
server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/'));
