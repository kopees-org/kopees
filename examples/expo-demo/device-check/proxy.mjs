// :8796 → local API :8797, with a mode set by GET /__mode/<ok|slow|drip|error|garbage|down>
import http from 'node:http';

const MODES = ['ok', 'slow', 'drip', 'error', 'garbage', 'down'];
const maxAge = 1;
let mode = 'ok'; const log = [];
http.createServer(async (req, res) => {
  if (req.url.startsWith('/__mode/')) {
    const wanted = MODES.find((m) => req.url === `/__mode/${m}`);
    if (!wanted) { res.writeHead(400); return res.end('unknown mode'); }
    mode = wanted;
    return res.end('ok');
  }
  if (req.url === '/__log') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(log)); }
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  if (req.url.startsWith('/v1/events')) log.push(JSON.parse(body.toString()));
  else console.log(mode, req.method, req.url, req.headers['if-none-match'] ?? '-');
  if (mode === 'down') return req.socket.destroy();
  if (mode === 'error') { res.writeHead(500); return res.end('oops'); }
  if (mode === 'garbage') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"flow":{"screens":"no"}}'); }
  if (mode === 'slow') await new Promise((r) => setTimeout(r, 6000));
  // Always the whole flow, a bit at a time: a 304 has nothing to drip.
  if (mode === 'drip') delete req.headers['if-none-match'];
  const up = http.request({ port: 8797, host: '127.0.0.1', path: req.url, method: req.method, headers: req.headers }, async (r) => {
    // iOS keeps responses for the API's max-age (30 s) and answers without asking us, so shorten it.
    res.writeHead(r.statusCode, { ...r.headers, 'cache-control': `public, max-age=${maxAge}` });
    if (mode !== 'drip') return r.pipe(res);
    const all = []; for await (const c of r) all.push(c); const b = Buffer.concat(all);
    for (let i = 0; i < b.length; i += 400) { res.write(b.subarray(i, i + 400)); await new Promise((x) => setTimeout(x, 400)); } res.end();
  });
  up.on('error', () => res.destroy()); up.end(body);
}).listen(8796, 'localhost');
