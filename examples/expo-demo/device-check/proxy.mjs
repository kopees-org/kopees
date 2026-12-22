// :8796 → local API :8797, with a mode set by GET /__mode/<ok|slow|drip|error|garbage|down>
import http from 'node:http';
let mode = 'ok'; const log = [];
http.createServer(async (req, res) => {
  if (req.url.startsWith('/__mode/')) { mode = req.url.split('/')[2]; return res.end(mode); }
  if (req.url === '/__log') return res.end(JSON.stringify(log));
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  if (req.url.startsWith('/v1/events')) log.push(JSON.parse(body.toString()));
  if (mode === 'down') return req.socket.destroy();
  if (mode === 'error') { res.writeHead(500); return res.end('oops'); }
  if (mode === 'garbage') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"flow":{"screens":"no"}}'); }
  if (mode === 'slow') await new Promise((r) => setTimeout(r, 6000));
  const up = http.request({ port: 8797, host: '127.0.0.1', path: req.url, method: req.method, headers: req.headers }, async (r) => {
    res.writeHead(r.statusCode, r.headers);
    if (mode !== 'drip') return r.pipe(res);
    const all = []; for await (const c of r) all.push(c); const b = Buffer.concat(all);
    for (let i = 0; i < b.length; i += 400) { res.write(b.subarray(i, i + 400)); await new Promise((x) => setTimeout(x, 400)); } res.end();
  });
  up.on('error', () => res.destroy()); up.end(body);
}).listen(8796);
