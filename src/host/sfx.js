// Tiny synthesized sound effects (no audio files needed).
let ctx = null;
let master = null;
let muted = false;

export function initAudio() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.35;
  return muted;
}

function tone(freq, dur, { type = 'square', vol = 0.3, slide = 0, delay = 0 } = {}) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const sfx = {
  hop: () => tone(520, 0.08, { type: 'triangle', slide: 300, vol: 0.2 }),
  tick: () => tone(900, 0.03, { type: 'square', vol: 0.08 }),
  dice: () => tone(660, 0.12, { type: 'square', slide: 400, vol: 0.2 }),
  coin: () => {
    tone(988, 0.07, { type: 'square', vol: 0.15 });
    tone(1319, 0.2, { type: 'square', vol: 0.15, delay: 0.07 });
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
  thud: () => tone(120, 0.25, { type: 'sine', slide: -60, vol: 0.4 }),
};
