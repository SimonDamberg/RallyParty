// Background music (E2): a small synthesised band with four moods (lobby, board, minigame,
// podium). No audio files: a step sequencer schedules notes a little ahead on the same
// audio graph as the sound effects, so the M key mutes both. N toggles just the music;
// the choice is remembered. Quiet by default: it sits under Anna and the effects.
import { audioOut } from './sfx.js';

const VOLUME = 0.32; // of the effects' master volume
const KEY = 'rallyparty-music';

const midi = (m) => 440 * 2 ** ((m - 69) / 12);

// Chords are MIDI notes (root first). Each mood plays one chord per bar of 8 steps.
const MOODS = {
  // Laid back while drivers join: soft pads and a slow arpeggio.
  lobby: {
    bpm: 92,
    chords: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 64]],
    bass: [0, null, null, 0, null, null, 0, null],
    arp: [0, 2, 1, 3, 2, 1, 3, 2],
    pad: true,
    hat: [0, 0, 1, 0, 0, 0, 1, 0],
    kick: [1, 0, 0, 0, 0, 0, 0, 0],
  },
  // Bouncy and bright while the dice roll.
  board: {
    bpm: 116,
    chords: [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]],
    bass: [0, null, 0, 12, 0, null, 7, null],
    arp: [0, 1, 2, 3, 2, 1, 2, null],
    hat: [0, 1, 0, 1, 0, 1, 0, 1],
    kick: [1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0],
  },
  // Driving and minor for the minigames.
  minigame: {
    bpm: 140,
    chords: [[57, 60, 64, 69], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]],
    bass: [0, 0, 12, 0, 0, 12, 0, 7],
    arp: [3, null, 2, 3, null, 2, 1, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1],
    kick: [1, 0, 0, 1, 1, 0, 0, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0],
  },
  // A slow, proud fanfare for the podium.
  podium: {
    bpm: 84,
    chords: [[60, 64, 67, 72], [65, 69, 72, 77], [67, 71, 74, 79], [60, 64, 67, 72]],
    bass: [0, null, null, null, 7, null, null, null],
    arp: [null, null, 3, null, 2, null, 3, null],
    pad: true,
    brass: true,
    hat: [0, 0, 0, 0, 0, 0, 0, 0],
    kick: [1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 1, 0],
  },
};

let enabled = readPref();
let started = false;
let current = 'lobby';
let out = null; // { ctx, master }
let bus = null; // the music's own gain
let timer = 0;
let nextTime = 0;
let step = 0;
let bar = 0;
let noiseBuf = null;

function readPref() {
  try {
    if (window.parent !== window && window.parent.__rallyMusicOff != null) return !window.parent.__rallyMusicOff;
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

function savePref() {
  try {
    localStorage.setItem(KEY, enabled ? 'on' : 'off');
  } catch {}
}

/** Connect to the shared audio graph, if sound can play yet. */
function ensure() {
  if (bus) return true;
  out = audioOut();
  if (!out) return false;
  bus = out.ctx.createGain();
  bus.gain.value = enabled ? VOLUME : 0;
  // A gentle low-pass keeps the chiptune voices soft.
  const tone = out.ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 3200;
  bus.connect(tone).connect(out.master);
  return true;
}

function voice(freq, t, dur, { type = 'triangle', vol = 0.2, attack = 0.005, release = dur } = {}) {
  const { ctx } = out;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + release);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + release + 0.05);
}

function hit(t, { freq, vol, dur, type = 'highpass' }) {
  const { ctx } = out;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus);
  src.start(t, Math.random() * 0.2);
  src.stop(t + dur + 0.02);
}

function kick(t) {
  const { ctx } = out;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  g.gain.setValueAtTime(0.55, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + 0.2);
}

/** Schedule one step (an eighth note) of the current mood at time t. */
function playStep(t, s) {
  const m = MOODS[current];
  const len = 60 / m.bpm / 2;
  const chord = m.chords[bar % m.chords.length];
  const b = m.bass[s];
  if (b != null) voice(midi(chord[0] - 24 + b), t, len * 0.9, { type: 'triangle', vol: 0.34 });
  const a = m.arp[s];
  if (a != null) voice(midi(chord[a % chord.length] + 12), t, len * 0.8, { type: 'square', vol: 0.045 });
  if (m.pad && s === 0)
    for (const n of chord) voice(midi(n), t, len * 8, { type: 'sine', vol: 0.05, attack: len * 2, release: len * 8 });
  if (m.brass && (s === 0 || s === 4))
    for (const n of chord.slice(0, 3)) voice(midi(n), t, len * 3, { type: 'sawtooth', vol: 0.025, attack: 0.04, release: len * 3 });
  if (m.kick[s]) kick(t);
  if (m.snare?.[s]) hit(t, { freq: 1800, vol: 0.16, dur: 0.13, type: 'bandpass' });
  if (m.hat[s]) hit(t, { freq: 7000, vol: 0.06, dur: 0.035 });
}

function tick() {
  if (!out || out.ctx.state !== 'running') return;
  const ahead = out.ctx.currentTime + 0.25;
  if (nextTime < out.ctx.currentTime - 0.5) nextTime = out.ctx.currentTime + 0.05; // after a stall
  while (nextTime < ahead) {
    playStep(nextTime, step);
    nextTime += 60 / MOODS[current].bpm / 2;
    step = (step + 1) % 8;
    if (step === 0) bar++;
  }
}

function fade(to) {
  if (!bus) return;
  const t = out.ctx.currentTime;
  bus.gain.cancelScheduledValues(t);
  bus.gain.setValueAtTime(bus.gain.value, t);
  bus.gain.linearRampToValueAtTime(to, t + 0.6);
}

function run() {
  if (timer || !enabled) return;
  // Sound may not be unlocked yet (no tap so far): keep checking until it is.
  timer = setInterval(() => {
    if (!ensure()) return;
    if (!nextTime) nextTime = out.ctx.currentTime + 0.1;
    tick();
  }, 60);
}

function halt() {
  clearInterval(timer);
  timer = 0;
  nextTime = 0;
}

export const music = {
  /** Start playing (call after a tap has unlocked audio; harmless before). */
  start() {
    started = true;
    run();
  },

  /** Switch mood: the new tune starts on the next bar. */
  mood(name) {
    if (!MOODS[name] || name === current) return;
    current = name;
    step = 0;
    bar = 0;
    this.start();
  },

  /** Music on or off; returns whether it is now on. */
  toggle() {
    return this.set(!enabled);
  },

  set(on) {
    enabled = !!on;
    savePref();
    if (enabled) {
      if (bus) fade(VOLUME);
      if (started) this.start();
    } else {
      fade(0);
      setTimeout(() => !enabled && halt(), 700);
    }
    return enabled;
  },

  get enabled() {
    return enabled;
  },
};

// The demo's music button lives in the parent page: it calls this directly.
window.__rallyMusic = music;
