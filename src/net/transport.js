// Networking for RallyParty.
//
// The host (laptop) opens a "room" with a short code. Phones join that room.
// Interchangeable transports share one small API:
//   - "peer"  : PeerJS / WebRTC data channels (the real thing, works across devices)
//   - "local" : BroadcastChannel between tabs of one browser (dev + automated tests),
//                with ?net=local in the URL
//   - "lan"   : plan B, when there is no internet: the laptop serves the game to the phones
//                on its Wi-Fi and passes the messages on, with ?net=lan (see tools/party.mjs)
//
// Both hand you Channel objects: { id, send(msg), on('data'|'close', cb), close() }.
// A heartbeat runs on top of every channel so a phone that goes to sleep is
// noticed within a few seconds even when the underlying transport stays silent.

import { Peer } from 'peerjs';

const PEER_PREFIX = 'rallyparty-v1-';
const HEARTBEAT_MS = 2000;
const TIMEOUT_MS = 9000;
/** How often the big screen checks that phones can still find it. */
const NOTE_MS = 12000;
/** How long the pairing server, or the big screen, may take to answer. */
const ANSWER_MS = 15000;
/**
 * Most phones reach the big screen directly over the Wi-Fi. Where they can't (mobile data, a guest network
 * that keeps its phones apart), a relay carries the messages: PeerJS runs a free one for its users.
 */
const RELAY = { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' };

export function netMode() {
  const net = new URLSearchParams(location.search).get('net');
  return net === 'local' || net === 'lan' ? net : 'peer';
}

/** For a link to another page of this game: the way this one talks, unless it is the usual one. */
export const keepNet = () => (netMode() === 'peer' ? '' : `&net=${netMode()}`);

/**
 * Optional settings from the build: a PeerServer of your own (otherwise the free PeerJS cloud server is
 * used), and a relay of your own. Read one by one: `import.meta.env` as a whole would put everything the
 * build knows about itself into the page.
 */
const OWN = {
  host: import.meta.env.VITE_PEER_HOST,
  port: import.meta.env.VITE_PEER_PORT,
  path: import.meta.env.VITE_PEER_PATH,
  secure: import.meta.env.VITE_PEER_SECURE,
  key: import.meta.env.VITE_PEER_KEY,
  turn: import.meta.env.VITE_TURN_URL,
  turnUser: import.meta.env.VITE_TURN_USERNAME,
  turnPassword: import.meta.env.VITE_TURN_CREDENTIAL,
};

function peerOptions() {
  const opts = { debug: 1 };
  if (OWN.host) {
    opts.host = OWN.host;
    opts.port = Number(OWN.port || 443);
    opts.path = OWN.path || '/';
    opts.secure = OWN.secure !== 'false';
    if (OWN.key) opts.key = OWN.key;
  }
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  // A relay of your own takes the place of the free one.
  iceServers.push(OWN.turn ? { urls: OWN.turn.split(',').map((s) => s.trim()), username: OWN.turnUser, credential: OWN.turnPassword } : RELAY);
  opts.config = { iceServers };
  return opts;
}

// ---------------------------------------------------------------------------
// Channel: a tiny event emitter around a raw send function, with heartbeats.

class Channel {
  constructor(id, rawSend, rawClose) {
    this.id = id;
    this._rawSend = rawSend;
    this._rawClose = rawClose;
    this._handlers = { data: [], close: [] };
    this.closed = false;
    this._lastSeen = Date.now();
    this._hb = setInterval(() => this.check(), HEARTBEAT_MS);
  }
  /** Is anybody still there? A phone that wakes up asks right away, instead of at the next heartbeat. */
  check() {
    if (this.closed) return;
    if (Date.now() - this._lastSeen > TIMEOUT_MS) this._closed();
    else this._safeSend({ __hb: 1 });
  }
  on(evt, cb) {
    this._handlers[evt].push(cb);
    return this;
  }
  send(msg) {
    if (!this.closed) this._safeSend(msg);
  }
  _safeSend(msg) {
    try {
      this._rawSend(msg);
    } catch (e) {
      console.warn('send failed', e);
    }
  }
  _receive(msg) {
    this._lastSeen = Date.now();
    if (this.closed || !msg || msg.__hb) return;
    for (const cb of this._handlers.data) {
      try {
        cb(msg);
      } catch (e) {
        console.error('Could not handle', msg, e); // (one odd message must not cost us the connection)
      }
    }
  }
  /** It's over, on either side: hang up properly too, or a phone that just went silent stays on the line. */
  _closed() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this._hb);
    try {
      this._rawClose();
    } catch {}
    for (const cb of this._handlers.close) cb();
  }
  close() {
    this._closed();
  }
}

// ---------------------------------------------------------------------------
// Host side

/**
 * Open a room. Resolves with { code, onConnection(cb), destroy() }. Rejects with Error('taken') if the
 * code is already used by another host, or with another reason if the pairing server can't be reached.
 * The same `key` opens the same room again, even if the server hasn't noticed yet that its host was gone:
 * it says nothing to the first try then, only to the next one. So don't have too much `patience` (ms) with it.
 */
export function hostRoom(code, { key = '', patience = ANSWER_MS } = {}) {
  return netMode() === 'peer' ? hostPeer(code, key, patience) : hostBus(code);
}

function hostPeer(code, key, patience) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(PEER_PREFIX + code, { ...peerOptions(), ...(key ? { token: key } : {}) });
    const listeners = [];
    let opened = false;
    const fail = (why) => {
      if (opened) return;
      clearTimeout(timer);
      peer.destroy();
      reject(new Error(why));
    };
    const timer = setTimeout(() => fail('timeout'), patience);
    peer.on('open', () => {
      if (opened) return; // (back after the pairing server was away)
      opened = true;
      clearTimeout(timer);
      resolve({
        code,
        onConnection: (cb) => listeners.push(cb),
        destroy: () => peer.destroy(),
      });
    });
    peer.on('connection', (conn) => {
      let ch = null;
      conn.on('open', () => {
        if (ch) return; // (once in a blue moon a browser says so twice, and that phone would get two seats)
        ch = new Channel(conn.peer, (m) => conn.send(m), () => conn.close());
        conn.on('data', (m) => ch._receive(m));
        conn.on('close', () => ch._closed());
        conn.on('error', () => ch._closed());
        for (const cb of listeners) cb(ch);
      });
    });
    peer.on('disconnected', () => {
      // Lost the pairing server: everyone who is in stays in, and we keep knocking so that others can come.
      if (opened) setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), 1500);
    });
    peer.on('error', (err) => {
      console.warn('peer error', err.type, err);
      fail(err.type === 'unavailable-id' ? 'taken' : err.type || 'error');
    });
    stayListed(peer, PEER_PREFIX + code);
  });
}

/**
 * The line to the pairing server can be dead without anybody noticing (a router that restarted, say), and
 * then no phone could find its way here any more. The server passes on whatever is sent to a name, so now
 * and then we send ourselves a note: if two in a row don't arrive, we sign up again. (Not if none ever
 * did: then this server doesn't work that way.)
 */
function stayListed(peer, id) {
  let works = false;
  let missing = 0;
  peer.socket.on('message', (m) => {
    if (m?.src !== id || !m.payload?.note) return;
    works = true;
    missing = 0;
  });
  const write = () => {
    if (peer.destroyed) return clearInterval(timer);
    if (peer.disconnected) return;
    if (works && missing >= 2) {
      missing = 0;
      return peer.disconnect(); // (hostPeer hears of it, and reconnects)
    }
    missing++;
    peer.socket.send({ type: 'CANDIDATE', dst: id, payload: { note: 1 } });
  };
  const timer = setInterval(write, NOTE_MS);
  addEventListener('online', write);
}

// ---------------------------------------------------------------------------
// A bus: everybody in the room hears what anybody says, and picks out what is meant for them.

/** Between tabs of this browser, or between the devices that got the game from tools/party.mjs. */
const openBus = (code) => (netMode() === 'lan' ? new LanBus(code) : new BroadcastChannel('rallyparty-local-' + code));

/** A BroadcastChannel by way of the server the page came from: listens to a stream, sends in batches. */
class LanBus {
  constructor(room) {
    this.onmessage = null;
    this._url = `/bus?room=${encodeURIComponent(room)}&id=${Math.random().toString(36).slice(2)}`;
    this._queue = [];
    this._busy = true; // (until we can hear the answers)
    this._stream = new EventSource(this._url);
    this._stream.onopen = () => {
      this._busy = false;
      this._flush();
    };
    this._stream.onmessage = (e) => this.onmessage?.({ data: JSON.parse(e.data) });
  }
  postMessage(m) {
    this._queue.push(m);
    this._flush();
  }
  async _flush() {
    if (this._busy || !this._queue.length) return;
    this._busy = true;
    try {
      await fetch(this._url, { method: 'POST', body: JSON.stringify(this._queue.splice(0)), keepalive: true });
    } catch {} // (lost: if it stays that way, the heartbeat notices)
    this._busy = false;
    this._flush();
  }
  close() {
    this._flush();
    this._stream.close();
  }
}

function hostBus(code) {
  return new Promise((resolve) => {
    const bc = openBus(code);
    const channels = new Map();
    const listeners = [];
    bc.onmessage = (e) => {
      const m = e.data;
      if (m.to !== 'host') return;
      if (m.type === 'hello') {
        const id = m.from;
        if (channels.has(id)) return; // (heard already)
        const ch = new Channel(
          id,
          (msg) => bc.postMessage({ to: id, type: 'data', payload: msg }),
          () => bc.postMessage({ to: id, type: 'bye' }),
        );
        ch.on('close', () => channels.delete(id));
        channels.set(id, ch);
        bc.postMessage({ to: id, type: 'accept' });
        for (const cb of listeners) cb(ch);
      } else if (m.type === 'data') {
        channels.get(m.from)?._receive(m.payload);
      } else if (m.type === 'bye') {
        channels.get(m.from)?._closed();
      }
    };
    resolve({
      code,
      onConnection: (cb) => listeners.push(cb),
      destroy: () => bc.close(),
    });
  });
}

// ---------------------------------------------------------------------------
// Phone side

/**
 * Join a room. Resolves with a Channel once connected. Rejects with Error('no-room') if there is no such
 * room, 'no-route' if there is, but no way to reach it from here, or another reason if the pairing server
 * can't be reached.
 */
export async function joinRoom(code) {
  const ch = await (netMode() === 'peer' ? joinPeer(code) : joinBus(code));
  // Whoever closes the page hangs up, so the big screen knows at once and not only when it hears nothing more.
  const bye = () => ch.close();
  addEventListener('pagehide', bye);
  ch.on('close', () => removeEventListener('pagehide', bye));
  return ch;
}

function joinPeer(code) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerOptions());
    let done = false;
    const fail = (why) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      peer.destroy();
      reject(new Error(why));
    };
    let paired = false;
    const timer = setTimeout(() => fail(paired ? 'no-route' : 'timeout'), ANSWER_MS);
    peer.on('open', () => {
      if (paired) return;
      paired = true;
      const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
      conn.on('open', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const ch = new Channel(peer.id, (m) => conn.send(m), () => peer.destroy());
        conn.on('data', (m) => ch._receive(m));
        conn.on('close', () => ch._closed());
        conn.on('error', () => ch._closed());
        ch.on('close', () => peer.destroy());
        resolve(ch);
      });
    });
    peer.on('error', (err) => {
      console.warn('peer error', err.type, err);
      if (!done) fail(err.type === 'peer-unavailable' ? 'no-room' : err.type || 'error');
    });
  });
}

function joinBus(code) {
  return new Promise((resolve, reject) => {
    const bc = openBus(code);
    const id = 'local-' + Math.random().toString(36).slice(2, 10);
    let ch = null;
    const timer = setTimeout(
      () => {
        bc.close();
        reject(new Error('no-room'));
      },
      netMode() === 'lan' ? 5000 : 2000,
    );
    bc.onmessage = (e) => {
      const m = e.data;
      if (m.to !== id) return;
      if (m.type === 'accept' && !ch) {
        clearTimeout(timer);
        ch = new Channel(
          id,
          (msg) => bc.postMessage({ to: 'host', from: id, type: 'data', payload: msg }),
          () => bc.postMessage({ to: 'host', from: id, type: 'bye' }),
        );
        ch.on('close', () => bc.close());
        resolve(ch);
      } else if (m.type === 'data') ch?._receive(m.payload);
      else if (m.type === 'bye') ch?._closed();
    };
    bc.postMessage({ to: 'host', from: id, type: 'hello' });
  });
}

// ---------------------------------------------------------------------------

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I / O to avoid confusion

export function randomRoomCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
  return s;
}

export function normalizeRoomCode(s) {
  return (s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}
