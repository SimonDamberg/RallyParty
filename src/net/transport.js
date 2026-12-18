// Networking for RallyParty.
//
// The host (laptop) opens a "room" with a short code. Phones join that room.
// Two interchangeable transports share one small API:
//   - "peer"  : PeerJS / WebRTC data channels (the real thing, works across devices)
//   - "local" : BroadcastChannel between tabs of one browser (dev + automated tests)
//                enable with ?net=local in the URL.
//
// Both hand you Channel objects: { id, send(msg), on('data'|'close', cb), close() }.
// A heartbeat runs on top of every channel so a phone that goes to sleep is
// noticed within a few seconds even when the underlying transport stays silent.

import { Peer } from 'peerjs';

const PEER_PREFIX = 'rallyparty-v1-';
const HEARTBEAT_MS = 2000;
const TIMEOUT_MS = 9000;

export function netMode() {
  return new URLSearchParams(location.search).get('net') === 'local' ? 'local' : 'peer';
}

function peerOptions() {
  const env = import.meta.env;
  const opts = { debug: 1 };
  // Optional self-hosted PeerServer (otherwise the free PeerJS cloud server is used).
  if (env.VITE_PEER_HOST) {
    opts.host = env.VITE_PEER_HOST;
    opts.port = Number(env.VITE_PEER_PORT || 443);
    opts.path = env.VITE_PEER_PATH || '/';
    opts.secure = env.VITE_PEER_SECURE !== 'false';
    if (env.VITE_PEER_KEY) opts.key = env.VITE_PEER_KEY;
  }
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  // Optional TURN relay, helps when phones are on mobile data / strict NATs.
  if (env.VITE_TURN_URL) {
    iceServers.push({
      urls: env.VITE_TURN_URL.split(',').map((s) => s.trim()),
      username: env.VITE_TURN_USERNAME,
      credential: env.VITE_TURN_CREDENTIAL,
    });
  }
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
    this._hb = setInterval(() => {
      if (Date.now() - this._lastSeen > TIMEOUT_MS) this._closed();
      else this._safeSend({ __hb: 1 });
    }, HEARTBEAT_MS);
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
    for (const cb of this._handlers.data) cb(msg);
  }
  _closed() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this._hb);
    for (const cb of this._handlers.close) cb();
  }
  close() {
    if (this.closed) return;
    try {
      this._rawClose();
    } catch {}
    this._closed();
  }
}

// ---------------------------------------------------------------------------
// Host side

/**
 * Open a room. Resolves with { code, onConnection(cb), destroy() }.
 * Rejects with Error('taken') if the code is already used by another host.
 */
export function hostRoom(code) {
  return netMode() === 'local' ? hostLocal(code) : hostPeer(code);
}

function hostPeer(code) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(PEER_PREFIX + code, peerOptions());
    const listeners = [];
    let opened = false;
    peer.on('open', () => {
      opened = true;
      resolve({
        code,
        onConnection: (cb) => listeners.push(cb),
        destroy: () => peer.destroy(),
      });
    });
    peer.on('connection', (conn) => {
      conn.on('open', () => {
        const ch = new Channel(conn.peer, (m) => conn.send(m), () => conn.close());
        conn.on('data', (m) => ch._receive(m));
        conn.on('close', () => ch._closed());
        conn.on('error', () => ch._closed());
        for (const cb of listeners) cb(ch);
      });
    });
    peer.on('disconnected', () => {
      // Lost the signalling server; existing data channels keep working.
      if (!peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1000);
    });
    peer.on('error', (err) => {
      console.warn('peer error', err.type, err);
      if (!opened) reject(new Error(err.type === 'unavailable-id' ? 'taken' : err.type || 'error'));
    });
  });
}

function hostLocal(code) {
  return new Promise((resolve) => {
    const bc = new BroadcastChannel('rallyparty-local-' + code);
    const channels = new Map();
    const listeners = [];
    bc.onmessage = (e) => {
      const m = e.data;
      if (m.to !== 'host') return;
      if (m.type === 'hello') {
        const id = m.from;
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

/** Join a room. Resolves with a Channel once connected; rejects if no host answers. */
export function joinRoom(code) {
  return netMode() === 'local' ? joinLocal(code) : joinPeer(code);
}

function joinPeer(code) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerOptions());
    let done = false;
    const fail = (why) => {
      if (done) return;
      done = true;
      peer.destroy();
      reject(new Error(why));
    };
    const timer = setTimeout(() => fail('timeout'), 15000);
    peer.on('open', () => {
      const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
      conn.on('open', () => {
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

function joinLocal(code) {
  return new Promise((resolve, reject) => {
    const bc = new BroadcastChannel('rallyparty-local-' + code);
    const id = 'local-' + Math.random().toString(36).slice(2, 10);
    let ch = null;
    const timer = setTimeout(() => {
      bc.close();
      reject(new Error('no-room'));
    }, 2000);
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
    window.addEventListener('pagehide', () => ch?.close());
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
