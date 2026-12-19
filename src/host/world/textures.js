// Procedural canvas textures (no image assets needed).
import * as THREE from 'three';
import { palette } from '../../shared/palette.js';

const cache = new Map();

function canvasTex(key, w, h, draw, { repeat = null, srgb = true } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

function rng(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function noise(g, w, h, count, colors, size, seed = 1) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    const s = size * (0.5 + r());
    g.fillRect(r() * w, r() * h, s, s);
  }
}

/** Fine-grained asphalt. */
export function asphaltTexture() {
  return canvasTex('asphalt', 512, 512, (g, w, h) => {
    g.fillStyle = '#35333a';
    g.fillRect(0, 0, w, h);
    noise(g, w, h, 16000, ['#312f36', '#3a383f', '#2e2c33', '#3d3b42'], 1.6, 3);
    // a few darker patches / rubber marks
    const r = rng(9);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(15,14,18,${0.06 + r() * 0.08})`;
      g.beginPath();
      g.ellipse(r() * w, r() * h, 20 + r() * 60, 8 + r() * 20, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: [1, 1] });
}

/** Red/white kerb blocks (along v). */
export function kerbTexture() {
  return canvasTex('kerb', 64, 128, (g, w, h) => {
    g.fillStyle = palette.brand[500];
    g.fillRect(0, 0, w, h / 2);
    g.fillStyle = palette.ivory;
    g.fillRect(0, h / 2, w, h / 2);
    g.fillStyle = 'rgba(0,0,0,.12)';
    g.fillRect(0, 0, 6, h);
  }, { repeat: [1, 1] });
}

export function checkerTexture(cells = 8) {
  return canvasTex('checker' + cells, 256, 256, (g, w, h) => {
    const s = w / cells;
    for (let y = 0; y < cells; y++)
      for (let x = 0; x < cells; x++) {
        g.fillStyle = (x + y) % 2 ? '#141416' : '#f4f1ec';
        g.fillRect(x * s, y * s, s, s);
      }
  });
}

/** Race flags: green, yellow, red, blue, chequered, black. */
export function flagTexture(kind) {
  return canvasTex('flag-' + kind, 192, 128, (g, w, h) => {
    const solid = { green: palette.flag.green, yellow: palette.flag.yellow, red: palette.flag.red, blue: palette.flag.blue, black: '#111014' };
    if (kind === 'chequered') {
      const s = w / 6;
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 6; x++) {
          g.fillStyle = (x + y) % 2 ? '#141416' : '#f4f1ec';
          g.fillRect(x * s, y * (h / 4), s, h / 4);
        }
    } else {
      g.fillStyle = solid[kind] || '#888';
      g.fillRect(0, 0, w, h);
    }
    // a soft fold shading so the flag reads as cloth
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, 'rgba(0,0,0,.18)');
    grd.addColorStop(0.5, 'rgba(255,255,255,.08)');
    grd.addColorStop(1, 'rgba(0,0,0,.1)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
}

/** Black and yellow hazard chevrons. */
export function hazardTexture() {
  return canvasTex('hazard', 128, 128, (g, w, h) => {
    g.fillStyle = palette.flag.yellow;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#17151a';
    for (let i = -4; i < 8; i++) {
      g.beginPath();
      g.moveTo(i * 32, 0);
      g.lineTo(i * 32 + 16, 0);
      g.lineTo(i * 32 + 16 + h, h);
      g.lineTo(i * 32 + h, h);
      g.fill();
    }
  });
}

/** Molten pit: dark cooled crust with glowing orange cracks (use as an emissive map). */
export function lavaTexture() {
  return canvasTex('lava', 512, 512, (g, w, h) => {
    g.fillStyle = '#ff6a14';
    g.fillRect(0, 0, w, h);
    const r = rng(21);
    // crust plates: dark blobs leaving bright seams between them
    for (let i = 0; i < 70; i++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 22 + r() * 46;
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        const grd = g.createRadialGradient(x + ox, y + oy, rad * 0.2, x + ox, y + oy, rad);
        grd.addColorStop(0, 'rgba(26,6,4,1)');
        grd.addColorStop(0.7, 'rgba(60,10,4,.95)');
        grd.addColorStop(1, 'rgba(120,20,0,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        g.fill();
      }
    }
    noise(g, w, h, 1500, ['rgba(255,190,80,.5)', 'rgba(255,120,30,.4)'], 2, 7);
  });
}

/** Soft round sprite for smoke, glows and sparkles. */
export function glowTexture() {
  return canvasTex('glow', 128, 128, (g, w) => {
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
  });
}

/** A banner with text, e.g. trackside advertising boards. */
export function bannerTexture(text, { bg = palette.brand[600], fg = palette.ivory, w = 1024, h = 128, accent = palette.gold[500] } = {}) {
  return canvasTex(`banner:${text}:${bg}:${fg}`, w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = accent;
    g.fillRect(0, h - 10, w, 10);
    g.fillStyle = fg;
    g.font = `italic 800 ${h * 0.58}px Saira, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h * 0.47, w - 40);
  });
}

/** Round icon pad for board spaces. */
export function padTexture(kind, style) {
  return canvasTex('pad:' + kind, 256, 256, (g, w) => {
    const c = w / 2;
    g.clearRect(0, 0, w, w);
    if (kind === 'hazard') {
      g.save();
      g.beginPath();
      g.arc(c, c, 124, 0, Math.PI * 2);
      g.clip();
      g.drawImage(hazardTexture().image, 0, 0, w, w);
      g.restore();
      g.fillStyle = '#17151a';
      g.beginPath();
      g.arc(c, c, 78, 0, Math.PI * 2);
      g.fill();
    } else if (kind === 'start') {
      g.save();
      g.beginPath();
      g.arc(c, c, 124, 0, Math.PI * 2);
      g.clip();
      g.drawImage(checkerTexture(6).image, 0, 0, w, w);
      g.restore();
    } else {
      const grd = g.createRadialGradient(c, c * 0.85, 10, c, c, 124);
      grd.addColorStop(0, shade(style.color, 0.06));
      grd.addColorStop(0.75, style.color);
      grd.addColorStop(1, shade(style.color, -0.12));
      g.fillStyle = grd;
      g.beginPath();
      g.arc(c, c, 124, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(c, c, 108, 0, Math.PI * 2);
    g.stroke();
    g.lineJoin = g.lineCap = 'round';
    if (kind === 'drs') {
      // Two chevrons: the rear wing opens and you fly.
      g.strokeStyle = 'rgba(0,0,0,.28)';
      for (const [col, lw, dy] of [['rgba(0,0,0,.28)', 34, 8], ['#fff', 22, 0]]) {
        g.strokeStyle = col;
        g.lineWidth = lw;
        for (const x of [-34, 30]) {
          g.beginPath();
          g.moveTo(c + x - 22, c - 52 + dy);
          g.lineTo(c + x + 24, c + dy);
          g.lineTo(c + x - 22, c + 52 + dy);
          g.stroke();
        }
      }
    } else if (kind === 'quiz') {
      // Boten Anna's head: a robot face with an antenna.
      const face = (dy, col, eyes) => {
        g.fillStyle = col;
        g.beginPath();
        g.roundRect(c - 62, c - 40 + dy, 124, 96, 26);
        g.fill();
        g.fillRect(c - 5, c - 74 + dy, 10, 36);
        g.beginPath();
        g.arc(c, c - 78 + dy, 13, 0, Math.PI * 2);
        g.fill();
        if (!eyes) return;
        g.fillStyle = palette.space.quiz;
        for (const x of [-28, 28]) {
          g.beginPath();
          g.arc(c + x, c + 2 + dy, 15, 0, Math.PI * 2);
          g.fill();
        }
        g.fillRect(c - 22, c + 32 + dy, 44, 8);
      };
      face(8, 'rgba(0,0,0,.28)', false);
      face(0, '#fff', true);
    }
    if (style.icon) {
      g.fillStyle = kind === 'hazard' ? palette.flag.yellow : '#fff';
      g.font = `800 ${style.icon.length > 1 ? 80 : 150}px Saira, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 12;
      g.strokeStyle = 'rgba(0,0,0,.28)';
      g.strokeText(style.icon, c, c + 10);
      g.fillText(style.icon, c, c + 10);
    }
  });
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return '#' + c.getHexString();
}
