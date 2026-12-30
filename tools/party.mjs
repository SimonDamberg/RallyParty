// Plan B: a party without the internet, or when PeerJS's free pairing server is down. This computer
// serves the game to the phones on its own Wi-Fi, and passes their messages on.
//
//   npm run party          (builds the game, then starts this; PORT=4747 by default)
//
// Open the address it prints on this computer. The phones scan the code there, as usual.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT) || 4747;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('Build the game first: npm run build');
  process.exit(1);
}

/** This computer's addresses on its networks, the likeliest one for a home Wi-Fi first. */
function addresses() {
  const rank = ({ name, address }) =>
    (/^(docker|br-|veth|vbox|vmnet|utun|tun|tap|zt|ham)|virtual|vethernet|wsl|loopback/i.test(name) ? 10 : 0) + (address.startsWith('192.168.') ? 0 : address.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(address) ? 2 : 5);
  return Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list || []).map((x) => ({ name, ...x })))
    .filter((x) => (x.family === 'IPv4' || x.family === 4) && !x.internal && !x.address.startsWith('169.254.'))
    .sort((a, b) => rank(a) - rank(b))
    .map((x) => x.address);
}

/** Who listens in which room: room → (id → the stream to them). */
const rooms = new Map();

function listen(req, res, room, id) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  res.write('retry: 1000\n\n');
  if (!rooms.has(room)) rooms.set(room, new Map());
  const all = rooms.get(room);
  all.get(id)?.end();
  all.set(id, res);
  req.on('close', () => {
    if (all.get(id) === res) all.delete(id);
    if (!all.size && rooms.get(room) === all) rooms.delete(room);
  });
}

/** Everybody else in the room hears it. */
function pass(req, res, room, id) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (part) => {
    body += part;
    if (body.length > 4e6) req.destroy();
  });
  req.on('end', () => {
    res.writeHead(204).end();
    let list = [];
    try {
      list = JSON.parse(body);
    } catch {}
    const said = list.map((m) => `data: ${JSON.stringify(m)}\n\n`).join('');
    for (const [who, out] of rooms.get(room) || []) if (who !== id && said) out.write(said);
  });
}

const [address = 'localhost', ...others] = addresses();

createServer({ keepAliveTimeout: 60000 }, (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const q = url.searchParams;
  if (url.pathname === '/bus') return (req.method === 'POST' ? pass : listen)(req, res, q.get('room') || '', q.get('id') || '');
  if (url.pathname === '/' && q.get('net') !== 'lan') {
    q.set('net', 'lan');
    return void res.writeHead(302, { location: `/?${q}` }).end();
  }
  const file = join(DIST, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
  const type = TYPES[extname(file)] || 'application/octet-stream';
  if (url.pathname === '/') {
    // The big screen may well be on "localhost": it finds the address for the phones here (see game.js).
    const page = readFileSync(file, 'utf8').replace('</head>', `<meta name="party-address" content="http://${address}:${PORT}/" /></head>`);
    return void res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(page);
  }
  res.writeHead(200, { 'content-type': type, 'cache-control': 'public, max-age=3600' });
  createReadStream(file).pipe(res);
})
  .on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Try another one: PORT=${PORT + 1} npm run party` : e.message);
    process.exit(1);
  })
  .listen(PORT, () => {
    console.log(`
  RallyParty, on this computer's own network

  Big screen (here):   http://localhost:${PORT}/?host
  Phones:              scan the code on the big screen, or open http://${address}:${PORT}/
                       (on the same Wi-Fi as this computer)
${others.length ? `\n  If the phones can't reach that, this computer also goes by ${others.join(', ')}\n` : ''}
  Stop with Ctrl+C.
`);
  });
