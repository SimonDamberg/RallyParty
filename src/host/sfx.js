// Tiny synthesized sound effects (no audio files needed).
let ctx = null;
let master = null; // the effects go in here,
let music = null; // the music here,
let out = null; // and both come out here (0 when muted)
let muted = false;
let soft = 1; // how much of itself the sound that starts now gets to be (see inTurn)

// Every sound is made quietly, since they pile up. This brings a race to where the other things that
// come out of a TV are, about -20 LUFS: on its own it is at -39, and nobody at a party would hear it.
const LOUD = 3.5;
const LIMITER = { threshold: -12, knee: 10, ratio: 12, attack: 0.002, release: 0.2 };
const MAKE_UP = 1.68; // what the browsers' compressor adds by itself with these settings
const HEADROOM = 2; // what is up to twice too loud still gets rounded off

/** What is too loud goes softly against the ceiling, instead of crackling. */
function ceiling() {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = ((i / (curve.length - 1)) * 2 - 1) * HEADROOM;
    const a = Math.abs(x);
    curve[i] = a < 0.7 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3));
  }
  const shaper = ctx.createWaveShaper();
  shaper.curve = curve;
  return shaper;
}

/** From the sounds to the loudspeaker. A limiter holds back a pile-up of effects; the music goes past it, so that a bang doesn't push it away. */
function wire(context) {
  ctx = context;
  master = ctx.createGain();
  music = ctx.createGain();
  out = ctx.createGain();
  master.gain.value = LOUD / MAKE_UP;
  music.gain.value = LOUD;
  out.gain.value = muted ? 0 : 1 / HEADROOM;
  const limiter = ctx.createDynamicsCompressor();
  for (const [k, v] of Object.entries(LIMITER)) limiter[k].value = v;
  master.connect(limiter).connect(out);
  music.connect(out);
  out.connect(ceiling()).connect(ctx.destination);
}

// In the demo page the controller frame unlocks audio on the player's first tap (a frame
// the player never touches can't), and leaves the context on the page for this frame.
function sharedAudio() {
  try {
    return window.parent !== window ? window.parent.__rallyAudio || null : null;
  } catch {
    return null;
  }
}

function adopt(shared) {
  try {
    wire(shared);
    return true;
  } catch {
    ctx = null;
    return false;
  }
}

// (for this tab only: a page that reloads stays quiet, but the next party doesn't start without sound)
const MUTE_KEY = 'rallyparty-muted';
try {
  muted = window.parent === window && !!sessionStorage.getItem(MUTE_KEY);
} catch {}

export function initAudio() {
  if (ctx) return void resume();
  const shared = sharedAudio();
  if (shared) return void adopt(shared);
  try {
    wire(new (window.AudioContext || window.webkitAudioContext)());
  } catch {
    ctx = null;
  }
}

/** Is sound playing? 'running', or why not: 'locked' (no click yet, or the browser paused it). */
export function audioState() {
  if (!ctx && !(sharedAudio() && adopt(sharedAudio()))) return 'locked';
  return ctx.state === 'running' ? 'running' : 'locked';
}

function resume() {
  if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
  // the demo page's sound button mutes by suspending the shared context: leave it be
  try {
    if (window.parent !== window && window.parent.__rallyMuted) return;
  } catch {}
  ctx.resume?.().catch(() => {});
}

let alive = false;
/**
 * Keep sound going. Browsers pause audio on their own: until the first click or key, when a
 * tab goes to the background, when the output device changes (a TV, headphones), when a
 * phone locks. Every tap and key press, the page showing again and a slow watchdog all ask
 * for it back, so sound never stays off while it's switched on.
 */
export function keepAudioAlive() {
  if (alive) return;
  alive = true;
  const poke = () => initAudio();
  for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, poke, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && resume());
  setInterval(() => document.visibilityState === 'visible' && resume(), 2000);
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (out) out.gain.setTargetAtTime(muted ? 0 : 1 / HEADROOM, ctx.currentTime, 0.015);
  try {
    if (window.parent === window) sessionStorage.setItem(MUTE_KEY, muted ? '1' : '');
  } catch {}
  return muted;
}

/** The shared audio graph, for the music (music.js): null until sound can play. */
export function audioOut() {
  if (!ctx && !(sharedAudio() && adopt(sharedAudio()))) return null;
  return { ctx, master, music };
}

function tone(freq, dur, { type = 'square', vol = 0.3, slide = 0, delay = 0 } = {}) {
  if (!ctx && !(sharedAudio() && adopt(sharedAudio()))) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol * soft, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

let noiseBuf = null;
/** A burst of filtered noise: splashes, crashes, gravel, air guns. */
function noise(dur, { vol = 0.3, freq = 1200, q = 0.8, slide = 0, type = 'bandpass', delay = 0 } = {}) {
  if (!ctx && !(sharedAudio() && adopt(sharedAudio()))) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t0);
  if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol * soft, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.02);
}

/** A crowd in the stands: a swell of noise (and whistles when it cheers). */
function crowdRoar({ freq, vol, dur, q = 0.6 }) {
  if (!audioOut()) return;
  if (!noiseBuf) noise(0.01, { vol: 0.0001 });
  const t0 = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.05);
}

/**
 * A car's engine humming while it drives: rev(k) with k from 0 (idle) to 1 (full speed),
 * stop() when it parks. Quiet, so it sits under the music and the effects.
 */
function engineHum() {
  const none = { rev() {}, stop() {} };
  if (!audioOut()) return none;
  const t0 = ctx.currentTime;
  const low = ctx.createOscillator();
  const high = ctx.createOscillator();
  low.type = 'sawtooth';
  high.type = 'square';
  low.frequency.value = 48;
  high.frequency.value = 96.5;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 260;
  f.Q.value = 3;
  const g = ctx.createGain();
  const mix = ctx.createGain();
  mix.gain.value = 0.35;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.3);
  low.connect(f);
  high.connect(mix).connect(f);
  f.connect(g).connect(master);
  low.start(t0);
  high.start(t0);
  let last = -1;
  let stopped = false;
  return {
    rev(k) {
      if (stopped || Math.abs(k - last) < 0.06) return;
      last = k;
      const t = ctx.currentTime;
      low.frequency.setTargetAtTime(48 + k * 52, t, 0.12);
      high.frequency.setTargetAtTime(96.5 + k * 105, t, 0.12);
      f.frequency.setTargetAtTime(260 + k * 520, t, 0.12);
      g.gain.setTargetAtTime(0.035 + k * 0.035, t, 0.15);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      low.stop(t + 0.4);
      high.stop(t + 0.4);
    },
  };
}

/**
 * A kettle coming to the boil: it mumbles, then sings, then screams. heat(k) with k from 0 (cold)
 * to 1 (about to go off), stop() when it does.
 */
function kettleSong() {
  const none = { heat() {}, stop() {} };
  if (!audioOut()) return none;
  if (!noiseBuf) noise(0.01, { vol: 0.0001 });
  const t0 = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.value = 1;
  out.connect(master);
  // steam
  const air = ctx.createBufferSource();
  air.buffer = noiseBuf;
  air.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 1.4;
  band.frequency.value = 500;
  const breath = ctx.createGain();
  breath.gain.value = 0.0001;
  air.connect(band).connect(breath).connect(out);
  // …and the whistle: two notes that rub against each other, and a wobble
  const song = ctx.createGain();
  song.gain.value = 0.0001;
  song.connect(out);
  const wobble = ctx.createOscillator();
  wobble.frequency.value = 6;
  const depth = ctx.createGain();
  depth.gain.value = 14;
  wobble.connect(depth);
  const pipes = [1, 1.19].map((k) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 900 * k;
    depth.connect(o.frequency);
    o.connect(song);
    return [o, k];
  });
  const all = [air, wobble, ...pipes.map(([o]) => o)];
  for (const o of all) o.start(t0);
  let stopped = false;
  let last = -1;
  return {
    heat(k) {
      if (stopped || Math.abs(k - last) < 0.012) return;
      last = k;
      const t = ctx.currentTime;
      const sing = Math.max(0, (k - 0.3) / 0.7);
      for (const [o, q] of pipes) o.frequency.setTargetAtTime((820 + sing ** 1.6 * 1500) * q, t, 0.09);
      song.gain.setTargetAtTime(0.0001 + sing ** 1.4 * 0.03, t, 0.12);
      wobble.frequency.setTargetAtTime(5 + sing * 13, t, 0.1);
      depth.gain.setTargetAtTime(10 + sing * 46, t, 0.1);
      band.frequency.setTargetAtTime(420 + k * 3400, t, 0.12);
      breath.gain.setTargetAtTime(0.025 + k * 0.05, t, 0.12);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      out.gain.setTargetAtTime(0.0001, t, 0.03);
      for (const o of all) o.stop(t + 0.3);
    },
  };
}

// Pace-note pitches (a bright major chord, like a memory toy).
const NOTE_HZ = [523, 659, 784, 1047];

export const sfx = {
  hop: () => tone(520, 0.08, { type: 'triangle', slide: 300, vol: 0.2 }),
  tick: () => tone(900, 0.03, { type: 'square', vol: 0.08 }),
  dice: () => tone(660, 0.12, { type: 'square', slide: 400, vol: 0.2 }),
  /** A coin; the k-th of a run of them sounds a little higher. */
  coin: (k = 0) => {
    const up = 2 ** (Math.min(12, k) / 12);
    const vol = k ? 0.11 : 0.15;
    tone(988 * up, 0.07, { type: 'square', vol });
    tone(1319 * up, k ? 0.12 : 0.2, { type: 'square', vol, delay: 0.07 });
  },
  lose: () => tone(330, 0.35, { type: 'sawtooth', slide: -200, vol: 0.18 }),
  lucky: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.2, delay: i * 0.08 })),
  unlucky: () => [392, 370, 349, 330].forEach((f, i) => tone(f, 0.18, { type: 'sawtooth', vol: 0.12, delay: i * 0.12 })),
  join: () => [660, 880].forEach((f, i) => tone(f, 0.1, { type: 'triangle', vol: 0.2, delay: i * 0.08 })),
  go: () => tone(880, 0.3, { type: 'square', vol: 0.2 }),
  countdown: () => tone(440, 0.15, { type: 'square', vol: 0.15 }),
  fanfare: () =>
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
      tone(f, i === 5 ? 0.5 : 0.14, { type: 'triangle', vol: 0.22, delay: i * 0.13 }),
    ),
  trophy: () =>
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.22, delay: i * 0.1 })),
  /** Something heavy hits something, k hard (0..1). */
  thud: (k = 1) => tone(120, 0.25, { type: 'sine', slide: -60, vol: 0.4 * k }),
  // --- minigame extras
  whistle: () => {
    tone(2100, 0.12, { type: 'sine', vol: 0.18 });
    tone(2300, 0.22, { type: 'sine', vol: 0.18, delay: 0.13 });
  },
  buzz: () => tone(150, 0.32, { type: 'sawtooth', vol: 0.2 }),
  ding: () => tone(1568, 0.16, { type: 'triangle', vol: 0.18 }),
  click: () => tone(1200, 0.025, { type: 'square', vol: 0.06 }),
  note: (n) => tone(NOTE_HZ[n % 4], 0.22, { type: 'triangle', vol: 0.24 }),
  boost: () => {
    tone(220, 0.25, { type: 'sawtooth', slide: 500, vol: 0.12 });
    noise(0.25, { vol: 0.12, freq: 900, slide: 1800 });
  },
  splash: () => {
    noise(0.6, { vol: 0.35, freq: 900, slide: -600, q: 0.6 });
    tone(180, 0.2, { type: 'sine', slide: -90, vol: 0.25 });
  },
  crash: () => {
    noise(0.45, { vol: 0.4, freq: 600, slide: -400, q: 0.5 });
    tone(90, 0.3, { type: 'square', slide: -40, vol: 0.18 });
  },
  gun: () => {
    // pit-stop wheel gun: a short buzzing rattle
    for (let i = 0; i < 5; i++) noise(0.05, { vol: 0.22, freq: 2600, q: 3, delay: i * 0.045 });
  },
  clunk: () => tone(160, 0.09, { type: 'square', slide: -60, vol: 0.2 }),
  rev: () => tone(110, 0.5, { type: 'sawtooth', slide: 260, vol: 0.12 }),
  whoosh: () => noise(0.7, { vol: 0.3, freq: 300, slide: 2600, q: 0.7 }),
  /** The last five seconds of a minigame: a clock that gets more nervous each time (s: seconds left). */
  second: (s) => {
    tone(700 + (5 - s) * 90, 0.06, { type: 'triangle', vol: 0.26 });
    tone(1400 + (5 - s) * 180, 0.03, { type: 'square', vol: 0.05 });
    if (s <= 3) tone(560 + (5 - s) * 90, 0.06, { type: 'triangle', vol: 0.2, delay: 0.16 });
  },
  /** The curtain comes: a small engine pulls away, felt drags along the floor, and its rings rattle. */
  curtain: () => {
    tone(74, 0.62, { type: 'sawtooth', vol: 0.11, slide: 86 });
    tone(149, 0.62, { type: 'square', vol: 0.035, slide: 170 });
    noise(0.66, { vol: 0.2, freq: 420, slide: 700, q: 0.6 });
    for (let i = 0; i < 7; i++) tone(2100 + (i % 3) * 260, 0.03, { type: 'triangle', vol: 0.035, delay: 0.05 + i * 0.085 });
  },
  pop: () => tone(700, 0.06, { type: 'triangle', slide: 400, vol: 0.18 }),
  horn: () => {
    for (const d of [0, 0.17]) for (const f of [392, 494]) tone(f, d ? 0.42 : 0.11, { type: 'sawtooth', vol: 0.13, delay: d });
  },
  /** Two toy cars knock into each other, k hard (0..1). */
  bump: (k = 0.5) => {
    tone(170 - k * 50, 0.13, { type: 'triangle', slide: -70, vol: 0.18 + k * 0.2 });
    noise(0.07, { vol: 0.1 + k * 0.16, freq: 900 + k * 500, q: 0.7 });
  },
  /** Tyres that lose their grip, k hard (0..1). */
  skid: (k = 0.5) => {
    noise(0.14, { vol: 0.05 + k * 0.08, freq: 2300 + k * 900, q: 3.5 });
    tone(860 + k * 420 + Math.random() * 60, 0.13, { type: 'sawtooth', vol: 0.016 + k * 0.026, slide: 60 });
  },
  /** A goat with an opinion. */
  bleat: () => {
    for (let i = 0; i < 8; i++) {
      tone(455 - i * 9, 0.085, { type: 'sawtooth', vol: 0.12, slide: -46, delay: i * 0.072 });
      tone(910 - i * 18, 0.07, { type: 'triangle', vol: 0.07, slide: -90, delay: i * 0.072 });
    }
  },
  /** A cat that wants to play. */
  meow: () => {
    for (const [type, vol, f] of [['sawtooth', 0.1, 1], ['triangle', 0.2, 1], ['sine', 0.08, 2.02]]) {
      tone(410 * f, 0.2, { type, vol: vol * 0.7, slide: 390 * f });
      tone(790 * f, 0.44, { type, vol, slide: -400 * f, delay: 0.17 });
    }
  },
  /** Something cracks, k loud (0..1). */
  crack: (k = 0.6) => {
    noise(0.05, { vol: 0.26 * k, freq: 1900, q: 1.2 });
    noise(0.1, { vol: 0.2 * k, freq: 760, q: 0.9, delay: 0.05 });
    tone(210, 0.08, { type: 'triangle', slide: -90, vol: 0.16 * k, delay: 0.02 });
  },
  /** Something falls into the fire. */
  sizzle: (k = 0.5) => noise(0.75, { vol: 0.24 * k, freq: 5200, q: 0.5, slide: -3400 }),
  /** The volcano spits. */
  spit: () => {
    tone(86, 0.24, { type: 'sine', slide: 130, vol: 0.42 });
    noise(0.28, { vol: 0.24, freq: 480, slide: 1000, q: 0.7 });
  },
  /** Coins that scatter over the ground. */
  jingle: (n = 5) => {
    for (let i = 0; i < n; i++) tone(1500 + Math.random() * 1500, 0.07, { type: 'triangle', vol: 0.1, delay: 0.03 + i * 0.055 + Math.random() * 0.03 });
  },
  bubble: () => tone(420 + Math.random() * 500, 0.05, { type: 'triangle', slide: 500, vol: 0.13 }),
  count: (n) => tone([262, 330, 392][n % 3], 0.32, { type: 'triangle', vol: 0.3 }),
  gasp: () => {
    noise(0.28, { vol: 0.25, freq: 700, slide: 1800, q: 1.4 });
    tone(520, 0.22, { type: 'triangle', slide: 700, vol: 0.2, delay: 0.05 });
  },
  brush: () => noise(0.09, { vol: 0.1, freq: 1500 + Math.random() * 1300, q: 0.9 }),
  /** A rubber band let go; k from 0 (limp) to 1 (as far as it goes). */
  twang: (k = 1) => {
    tone(130 + k * 120, 0.5, { type: 'sawtooth', vol: 0.16, slide: 40 });
    tone(262 + k * 240, 0.28, { type: 'triangle', vol: 0.16, slide: -90 });
    noise(0.05, { vol: 0.2, freq: 2400, q: 0.7 });
  },
  /** A balloon full of paint. */
  splat: () => {
    noise(0.05, { vol: 0.4, freq: 2600, q: 0.6 });
    noise(0.5, { vol: 0.42, freq: 520, q: 0.7, slide: -380, delay: 0.03 });
    tone(150, 0.22, { type: 'sine', vol: 0.4, slide: -100, delay: 0.02 });
    for (let i = 0; i < 4; i++) tone(500 + Math.random() * 500, 0.06, { type: 'sine', vol: 0.1, slide: -250, delay: 0.16 + i * 0.08 });
  },
  kettle: kettleSong,
  boing: () => {
    tone(190, 0.26, { type: 'triangle', vol: 0.26, slide: 330 });
    tone(520, 0.12, { type: 'sine', vol: 0.14, slide: -260, delay: 0.07 });
  },
  steam: () => {
    noise(1.5, { vol: 0.34, freq: 5200, q: 0.5, slide: -3600 });
    tone(70, 0.5, { type: 'sine', vol: 0.5, slide: -36 });
  },
  /** Head first into the porridge. */
  plop: () => {
    tone(330, 0.13, { type: 'sine', vol: 0.4, slide: -230 });
    tone(110, 0.3, { type: 'sine', vol: 0.36, slide: 190, delay: 0.11 });
    noise(0.3, { vol: 0.24, freq: 420, q: 0.8, slide: -260, delay: 0.02 });
    for (let i = 0; i < 3; i++) tone(260 + i * 70, 0.07, { type: 'sine', vol: 0.12, slide: 130, delay: 0.42 + i * 0.16 });
  },
  bzz: () => {
    for (const [d, f] of [[0, 232], [0.13, 268], [0.24, 208]]) tone(f, 0.15, { type: 'sawtooth', vol: 0.11, slide: 36, delay: d });
  },
  /** Cups on a tray. */
  rattle: () => noise(0.04, { vol: 0.13, freq: 3200 + Math.random() * 2600, q: 5 }),
  slam: () => {
    // a car boot: the thump, the catch, and whatever was loose
    tone(92, 0.3, { type: 'sine', slide: -48, vol: 0.55 });
    noise(0.13, { vol: 0.34, freq: 640, q: 0.8 });
    tone(410, 0.05, { type: 'square', vol: 0.07, delay: 0.03 });
    for (let i = 0; i < 3; i++) noise(0.03, { vol: 0.09, freq: 2600 + Math.random() * 1800, q: 5, delay: 0.1 + i * 0.055 });
  },
  /** Something wooden falls into place, the larger the lower. */
  tok: (size = 3) => {
    tone(430 - size * 38 + Math.random() * 30, 0.07, { type: 'triangle', slide: -130, vol: 0.17 });
    noise(0.02, { vol: 0.08, freq: 1900 - size * 160, q: 2 });
  },
  /** Something large backing up. */
  beep: (delay = 0) => tone(988, 0.2, { type: 'square', vol: 0.09, delay }),
  winch: () => {
    for (let i = 0; i < 12; i++) tone(260 - i * 6, 0.03, { type: 'square', vol: 0.09, delay: i * 0.07 });
  },
  /** A church bell, struck k hard (0..1). */
  bell: (k = 1) => {
    for (const [f, vol, dur] of [[98, 0.2, 2.6], [196, 0.22, 2.4], [235, 0.13, 1.9], [294, 0.1, 1.6], [392, 0.12, 1.3], [589, 0.05, 0.8]])
      tone(f, dur * (0.55 + 0.45 * k), { type: 'sine', vol: vol * (0.45 + 0.55 * k) });
    noise(0.03, { vol: 0.08 * k, freq: 1800, q: 1 });
  },
  /** A firework far off: a thump, then crackling. k: how loud. */
  firework: (k = 1) => {
    tone(86 + Math.random() * 30, 0.34, { type: 'sine', slide: -46, vol: 0.2 * k });
    noise(0.3, { vol: 0.1 * k, freq: 320, q: 0.6, slide: -200 });
    for (let i = 0; i < 6; i++) noise(0.03, { vol: 0.045 * k, freq: 2600 + Math.random() * 2600, q: 2, delay: 0.16 + i * 0.05 + Math.random() * 0.05 });
  },
  engine: engineHum,
  crowdCheer: () => {
    crowdRoar({ freq: 1400, vol: 0.16, dur: 1.6 });
    crowdRoar({ freq: 700, vol: 0.1, dur: 1.4 });
    tone(2200, 0.18, { type: 'sine', vol: 0.06, slide: 500, delay: 0.25 });
    tone(2500, 0.25, { type: 'sine', vol: 0.05, slide: -300, delay: 0.55 });
  },
  crowdBoo: () => {
    crowdRoar({ freq: 380, vol: 0.18, dur: 1.4, q: 1.2 });
    for (const [f, d] of [[180, 0], [150, 0.05], [205, 0.1]]) tone(f, 1.1, { type: 'sawtooth', vol: 0.035, slide: -50, delay: d });
  },
  reveal: () => [392, 523, 659].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.2, delay: i * 0.06 })),
};

/**
 * A sound that can't play (the TV it went to is off, the browser has had enough) is left out: it never
 * stops a turn or a minigame.
 */
const safely = (name, play) => (...args) => {
  try {
    const made = play(...args);
    // (an engine or a kettle goes on, and has handles of its own)
    return made && typeof made === 'object' && !Array.isArray(made) ? Object.fromEntries(Object.entries(made).map(([k, fn]) => [k, safely(name, fn)])) : made;
  } catch (e) {
    console.warn('No sound for', name, e);
    return { rev() {}, heat() {}, stop() {} };
  }
};

/**
 * Ten suitcases land on the road: one thud says it, ten at once only hurt. So the same sound again within a
 * moment is left out, and one that keeps coming gets softer, until it is as loud as a single one.
 * (Not those that count or play a tune: each of their beats matters as much as the last.)
 */
const RHYTHM = new Set(['note', 'tok', 'hop', 'count', 'countdown', 'second', 'tick', 'click', 'coin', 'dice', 'beep']);
const inTurn = (name, play) => {
  const recent = new Map();
  return (...args) => {
    const now = performance.now();
    const tune = RHYTHM.has(name);
    const key = tune ? args.join() : '';
    const { at, n } = recent.get(key) || { at: -1e9, n: 0 };
    if (now - at < 30) return;
    const crowd = n * Math.exp((at - now) / 350) + 1;
    if (recent.size > 40) recent.clear();
    recent.set(key, { at: now, n: crowd });
    soft = tune ? 1 : crowd ** -0.5;
    try {
      return play(...args);
    } finally {
      soft = 1;
    }
  };
};
const LASTING = new Set(['engine', 'kettle']);
for (const [name, play] of Object.entries(sfx)) sfx[name] = safely(name, LASTING.has(name) ? play : inTurn(name, play));
