// Serves the synthetic pages to the emulator browser. QEMU user networking maps 10.0.2.2 inside the
// emulator to this laptop's 127.0.0.1, so the server only listens on loopback.
//   node Huawei/CalmGuard/workstreams/scam/harness/serve-pages.mjs   then open http://10.0.2.2:8080/
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename } from 'node:path';

const pagesUrl = new URL('../pages/', import.meta.url);
const port = Number(process.env.PORT ?? 8080);

createServer(async (req, res) => {
  const name = basename(decodeURIComponent((req.url ?? '/').split('?')[0]));
  try {
    if (name === '') {
      const pages = (await readdir(pagesUrl)).filter(file => file.endsWith('.html'));
      const links = pages.map(file => `<p><a href="/${file}">${file}</a></p>`).join('');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(`<!doctype html><meta charset="utf-8"><h1>CalmGuard test pages</h1>${links}`);
      return;
    }
    if (!name.endsWith('.html')) throw new Error('not a page');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(await readFile(new URL(name, pagesUrl)));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Serving the CalmGuard pages on http://127.0.0.1:${port}/ (inside the emulator: http://10.0.2.2:${port}/)`);
});
