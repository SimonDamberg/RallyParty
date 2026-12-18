// Procedural textures for the scenery around the circuit. Everything is drawn
// on canvases at load time: no image downloads.
//
// Building textures come in pairs: `map` holds the detail in neutral colours
// and `mask` (white = paintable) says where the per-building paint colour is
// applied, so one texture serves every house colour (see tintedMaterial).
import * as THREE from 'three';
import { canvasTex, rng, tileFbm, paintPixels, grain } from './canvas.js';

const clamp255 = (v) => Math.max(0, Math.min(255, v | 0));

function plaster(g, w, h, seed, base = 236) {
  const n = tileFbm(seed, 6, 4);
  const r = rng(seed);
  paintPixels(g, w, h, (u, v) => {
    const k = base + (n(u, v) - 0.5) * 22 + (r() - 0.5) * 6;
    return [clamp255(k), clamp255(k - 3), clamp255(k - 8)];
  });
}

function shadowRect(g, x, y, w, h, alpha, dir = 'down') {
  const grd = dir === 'down' ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + w, 0);
  grd.addColorStop(0, `rgba(0,0,0,${alpha})`);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(x, y, w, h);
}

function glass(g, x, y, w, h, seed) {
  const grd = g.createLinearGradient(x, y, x + w * 0.3, y + h);
  grd.addColorStop(0, '#9fb6c8');
  grd.addColorStop(0.35, '#4e6578');
  grd.addColorStop(1, '#1b2631');
  g.fillStyle = grd;
  g.fillRect(x, y, w, h);
  // a soft diagonal reflection
  const r = rng(seed);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = `rgba(255,255,255,${0.08 + r() * 0.08})`;
  g.beginPath();
  const o = r() * w;
  g.moveTo(x + o, y);
  g.lineTo(x + o + w * 0.35, y);
  g.lineTo(x + o - w * 0.4, y + h);
  g.lineTo(x + o - w * 0.75, y + h);
  g.fill();
  g.restore();
}

/** Six-pane window with white frame inside a recessed opening. */
function window6(g, x0, y0, x1, y1, seed, { curtains = true } = {}) {
  const w = x1 - x0;
  const h = y1 - y0;
  // reveal (the depth of the wall): dark on top/left, lit on the bottom/right
  g.fillStyle = '#8d877d';
  g.fillRect(x0, y0, w, h);
  g.fillStyle = '#5d5750';
  g.fillRect(x0, y0, w, 9);
  g.fillRect(x0, y0, 7, h);
  // frame
  const f = 7;
  const fx0 = x0 + 7;
  const fy0 = y0 + 9;
  const fw = w - 11;
  const fh = h - 12;
  g.fillStyle = '#f4f2ec';
  g.fillRect(fx0, fy0, fw, fh);
  glass(g, fx0 + f, fy0 + f, fw - f * 2, fh - f * 2, seed);
  if (curtains) {
    g.fillStyle = 'rgba(236,224,200,.55)';
    g.fillRect(fx0 + f, fy0 + f, 12, (fh - f * 2) * 0.75);
    g.fillRect(fx0 + fw - f - 12, fy0 + f, 12, (fh - f * 2) * 0.75);
  }
  g.fillStyle = '#f4f2ec';
  g.fillRect(fx0 + fw / 2 - 3, fy0, 6, fh);
  for (const k of [1 / 3, 2 / 3]) g.fillRect(fx0, fy0 + fh * k - 2, fw, 4);
  // shadow cast by the frame on the glass
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.fillRect(fx0 + f, fy0 + f, fw - f * 2, 3);
}

function pair(key, w, h, drawMap, drawMask) {
  const map = canvasTex(key, w, h, drawMap);
  const mask = canvasTex(key + ':mask', w, h, (g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#000';
    drawMask(g, w, h);
  }, { color: false });
  return { map, mask };
}

// ---------------------------------------------------------------- town houses

/** One window bay of an upper floor: 2.6 m wide × 3.2 m tall. */
export function facadeTextures() {
  const W = 256;
  const H = 320;
  const win = [78, 74, 178, 252];
  const shapes = (g, fill) => {
    // string course at the floor line
    fill('#e7e1d5', () => g.fillRect(0, H - 20, W, 13));
    // window surround (architrave)
    fill('#ebe6dc', () => g.fillRect(win[0] - 10, win[1] - 10, win[2] - win[0] + 20, win[3] - win[1] + 14));
    // sill
    fill('#ddd7cb', () => g.fillRect(win[0] - 16, win[3] + 2, win[2] - win[0] + 32, 9));
    // pediment
    fill('#ebe6dc', () => {
      g.beginPath();
      g.moveTo(win[0] - 18, win[1] - 14);
      g.lineTo(win[2] + 18, win[1] - 14);
      g.lineTo((win[0] + win[2]) / 2, win[1] - 40);
      g.closePath();
      g.fill();
    });
  };
  return pair(
    'facade-bay',
    W,
    H,
    (g) => {
      plaster(g, W, H, 4);
      // weathering streaks below the sill
      const grd = g.createLinearGradient(0, win[3], 0, H);
      grd.addColorStop(0, 'rgba(70,60,50,.10)');
      grd.addColorStop(1, 'rgba(70,60,50,0)');
      g.fillStyle = grd;
      g.fillRect(win[0] - 6, win[3], win[2] - win[0] + 12, H - win[3]);
      shapes(g, (c, f) => {
        g.fillStyle = c;
        f();
      });
      shadowRect(g, 0, H - 7, W, 8, 0.22);
      shadowRect(g, win[0] - 16, win[3] + 11, win[2] - win[0] + 32, 9, 0.28);
      shadowRect(g, win[0] - 18, win[1] - 14, win[2] - win[0] + 36, 6, 0.18);
      window6(g, ...win, 7);
      grain(g, W, H, 9, 1500, 0.035);
    },
    (g) => {
      shapes(g, (c, f) => f());
      g.fillRect(win[0], win[1], win[2] - win[0], win[3] - win[1]);
    },
  );
}

/** Ground floor: a shop window and a front door, 5.2 m wide × 3.4 m tall. */
export function shopTextures() {
  const W = 512;
  const H = 340;
  const shop = [36, 74, 222, 300];
  const door = [326, 96, 446, 314];
  const shapes = (g, fill) => {
    fill('#9e978b', () => g.fillRect(0, H - 26, W, 26)); // stone plinth
    fill('#2f4136', () => g.fillRect(shop[0] - 8, shop[1] - 40, shop[2] - shop[0] + 16, shop[3] - shop[1] + 48)); // shopfront
    fill('#e7e1d5', () => {
      // door surround with an arched top
      g.beginPath();
      g.moveTo(door[0] - 14, H - 26);
      g.lineTo(door[0] - 14, door[1] + 20);
      g.arc((door[0] + door[2]) / 2, door[1] + 20, (door[2] - door[0]) / 2 + 14, Math.PI, 0);
      g.lineTo(door[2] + 14, H - 26);
      g.closePath();
      g.fill();
    });
  };
  return pair(
    'shop-bay',
    W,
    H,
    (g) => {
      plaster(g, W, H, 12, 230);
      // rusticated plaster grooves
      for (let y = 34; y < H - 26; y += 34) {
        g.fillStyle = 'rgba(0,0,0,.16)';
        g.fillRect(0, y, W, 2);
        g.fillStyle = 'rgba(255,255,255,.22)';
        g.fillRect(0, y + 2, W, 1);
      }
      shapes(g, (c, f) => {
        g.fillStyle = c;
        f();
      });
      // shop sign lettering
      g.fillStyle = '#d9b45a';
      const r = rng(3);
      for (let x = shop[0] + 18; x < shop[2] - 22; x += 13) g.fillRect(x, shop[1] - 28, 9, 14 + (r() < 0.2 ? -4 : 0));
      glass(g, shop[0] + 6, shop[1] + 6, shop[2] - shop[0] - 12, shop[3] - shop[1] - 12, 21);
      // goods on display
      for (let i = 0; i < 7; i++) {
        g.fillStyle = ['#c9a36b', '#8e3b2e', '#e2d6bf', '#5e7a8c'][i % 4];
        g.fillRect(shop[0] + 16 + i * 25, shop[3] - 50 - (i % 3) * 12, 16, 40 + (i % 3) * 12);
      }
      g.fillStyle = '#2f4136';
      g.fillRect((shop[0] + shop[2]) / 2 - 3, shop[1], 6, shop[3] - shop[1]);
      // door: panelled wood with a fanlight
      const dx = door[0];
      const dw = door[2] - door[0];
      g.fillStyle = '#4b2f1f';
      g.beginPath();
      g.moveTo(dx, H - 26);
      g.lineTo(dx, door[1] + 20);
      g.arc(dx + dw / 2, door[1] + 20, dw / 2, Math.PI, 0);
      g.lineTo(door[2], H - 26);
      g.closePath();
      g.fill();
      glass(g, dx + 10, door[1] - 20, dw - 20, 42, 5);
      g.fillStyle = '#4b2f1f';
      g.fillRect(dx, door[1] + 22, dw, 10);
      for (let row = 0; row < 3; row++)
        for (let col = 0; col < 2; col++) {
          const px = dx + 12 + col * (dw / 2 - 6);
          const py = door[1] + 44 + row * 58;
          g.fillStyle = 'rgba(0,0,0,.25)';
          g.fillRect(px, py, dw / 2 - 18, 46);
          g.fillStyle = 'rgba(255,255,255,.08)';
          g.fillRect(px + 3, py + 3, dw / 2 - 24, 40);
        }
      g.fillStyle = '#d9b45a';
      g.fillRect(dx + dw / 2 - 16, door[1] + 130, 6, 6);
      shadowRect(g, 0, H - 26, W, 6, 0.25);
      grain(g, W, H, 13, 2600, 0.035);
    },
    (g) => shapes(g, (c, f) => f()),
  );
}

// ---------------------------------------------------------------- wooden houses

/** Board-and-batten wall with a white six-pane window: 2.4 m × 2.6 m. */
export function woodTextures() {
  const W = 256;
  const H = 280;
  const win = [84, 62, 172, 192];
  const shapes = (g, fill) => {
    fill('#f3f1ea', () => g.fillRect(win[0] - 12, win[1] - 12, win[2] - win[0] + 24, win[3] - win[1] + 24));
    fill('#ebe8e0', () => g.fillRect(win[0] - 18, win[3] + 10, win[2] - win[0] + 36, 8));
    fill('#ebe8e0', () => g.fillRect(win[0] - 18, win[1] - 22, win[2] - win[0] + 36, 10));
  };
  return pair(
    'wood-bay',
    W,
    H,
    (g) => {
      const n = tileFbm(31, 4, 3);
      paintPixels(g, W, H, (u, v, x) => {
        const board = x % 32;
        let k = 222 + (n(u * 0.3, v) - 0.5) * 18;
        if (board < 6) k += 14; // batten
        if (board === 6 || board === 7) k -= 55; // batten shadow
        k += Math.sin(v * 90 + (x >> 5) * 3) * 4; // wood grain
        return [clamp255(k), clamp255(k - 4), clamp255(k - 6)];
      });
      shapes(g, (c, f) => {
        g.fillStyle = c;
        f();
      });
      shadowRect(g, win[0] - 18, win[3] + 18, win[2] - win[0] + 36, 8, 0.25);
      window6(g, ...win, 41);
      grain(g, W, H, 17, 1200, 0.04);
    },
    (g) => {
      shapes(g, (c, f) => f());
      g.fillRect(win[0], win[1], win[2] - win[0], win[3] - win[1]);
    },
  );
}

// ---------------------------------------------------------------- roofs

/** Standing-seam sheet metal (the classic dark Uppsala roof), 2 m × 2 m, neutral for tinting. */
export function metalRoofTexture() {
  return canvasTex('roof-metal', 256, 256, (g, W, H) => {
    const n = tileFbm(41, 3, 3);
    paintPixels(g, W, H, (u, v, x) => {
      const s = x % 64;
      let k = 196 + (n(u, v) - 0.5) * 30;
      if (s < 3) k += 40;
      else if (s < 6) k -= 70;
      return [clamp255(k), clamp255(k), clamp255(k + 3)];
    });
    grain(g, W, H, 43, 900, 0.05);
  });
}

/** Clay pantiles, 2 m × 2 m, neutral for tinting. */
export function tileRoofTexture() {
  return canvasTex('roof-tile', 256, 256, (g, W, H) => {
    g.fillStyle = '#7a7470';
    g.fillRect(0, 0, W, H);
    const r = rng(51);
    for (let row = 0; row < H / 28 + 1; row++) {
      const off = row % 2 ? 16 : 0;
      for (let x = -32; x < W + 32; x += 32) {
        const y = row * 28;
        const v = 205 + r() * 40;
        const grd = g.createLinearGradient(x + off, 0, x + off + 30, 0);
        grd.addColorStop(0, `rgb(${v * 0.75},${v * 0.75},${v * 0.75})`);
        grd.addColorStop(0.5, `rgb(${v},${v},${v})`);
        grd.addColorStop(1, `rgb(${v * 0.68},${v * 0.68},${v * 0.68})`);
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(x + off + 1, y);
        g.lineTo(x + off + 31, y);
        g.lineTo(x + off + 31, y + 26);
        g.quadraticCurveTo(x + off + 16, y + 32, x + off + 1, y + 26);
        g.closePath();
        g.fill();
      }
    }
    grain(g, W, H, 53, 1200, 0.06);
  });
}

// ---------------------------------------------------------------- masonry

/** Red brick (the cathedral), 4 m × 4 m. */
export function brickTexture() {
  return canvasTex('brick-hi', 512, 512, (g, W, H) => {
    g.fillStyle = '#b9ada0';
    g.fillRect(0, 0, W, H);
    const r = rng(61);
    const bh = 10;
    for (let row = 0; row < H / bh; row++) {
      const off = row % 2 ? 16 : 0;
      for (let x = -32; x < W; x += 32) {
        const burnt = r() < 0.08;
        const v = (burnt ? 0.62 : 0.86) + r() * 0.2;
        g.fillStyle = `rgb(${clamp255(172 * v)},${clamp255(72 * v)},${clamp255(50 * v)})`;
        g.fillRect(x + off + 1, row * bh + 1, 30, bh - 2);
        g.fillStyle = 'rgba(255,255,255,.06)';
        g.fillRect(x + off + 1, row * bh + 1, 30, 2);
      }
    }
    grain(g, W, H, 63, 5000, 0.06);
  });
}

/** Light ashlar stone (quays, plinths, the church), 2 m × 2 m. */
export function stoneTexture() {
  return canvasTex('stone', 256, 256, (g, W, H) => {
    g.fillStyle = '#8f887e';
    g.fillRect(0, 0, W, H);
    const r = rng(71);
    const n = tileFbm(73, 4, 3);
    const rows = [0, 44, 86, 128, 172, 214, 256];
    for (let i = 0; i < rows.length - 1; i++) {
      let x = (i % 2) * -30;
      while (x < W) {
        const bw = 50 + r() * 40;
        const v = 190 + r() * 30;
        g.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
        g.fillRect(x + 2, rows[i] + 2, bw - 4, rows[i + 1] - rows[i] - 4);
        x += bw;
      }
    }
    const img = g.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4;
        const f = 0.88 + n(x / W, y / H) * 0.24;
        img.data[k] *= f;
        img.data[k + 1] *= f;
        img.data[k + 2] *= f;
      }
    g.putImageData(img, 0, 0);
    grain(g, W, H, 75, 2500, 0.07);
  });
}

/** Granite setts for the town squares, 2 m × 2 m. */
export function cobbleTexture() {
  return canvasTex('cobble-hi', 256, 256, (g, W, H) => {
    g.fillStyle = '#5d5853';
    g.fillRect(0, 0, W, H);
    const r = rng(81);
    for (let y = 0; y < H; y += 16) {
      for (let x = (y / 16) % 2 ? -8 : 0; x < W; x += 16) {
        const v = 150 + r() * 60;
        const grd = g.createRadialGradient(x + 7, y + 6, 1, x + 8, y + 8, 10);
        grd.addColorStop(0, `rgb(${v + 20},${v + 16},${v + 10})`);
        grd.addColorStop(1, `rgb(${v - 30},${v - 32},${v - 36})`);
        g.fillStyle = grd;
        g.beginPath();
        g.roundRect(x + 1.5, y + 1.5, 13, 13, 4);
        g.fill();
      }
    }
  });
}

/** Paving slabs for footpaths and quays, 2 m × 2 m. */
export function pavingTexture() {
  return canvasTex('paving', 256, 256, (g, W, H) => {
    g.fillStyle = '#8a857e';
    g.fillRect(0, 0, W, H);
    const r = rng(85);
    for (let y = 0; y < H; y += 64)
      for (let x = 0; x < W; x += 64) {
        const v = 188 + r() * 22;
        g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
        g.fillRect(x + 1.5, y + 1.5, 61, 61);
      }
    grain(g, W, H, 87, 3000, 0.06);
  });
}

/** Asphalt road with edge lines and a dashed centre line; u across, v along (8 m per tile). */
export function roadTexture() {
  return canvasTex('road-hi', 128, 256, (g, W, H) => {
    const n = tileFbm(91, 4, 4);
    paintPixels(g, W, H, (u, v) => {
      const k = 82 + (n(u, v) - 0.5) * 22;
      return [k, k, k + 3];
    });
    grain(g, W, H, 93, 1800, 0.08, false);
    g.fillStyle = '#d9d4c8';
    g.fillRect(4, 0, 4, H);
    g.fillRect(W - 8, 0, 4, H);
    g.fillStyle = '#ece6d6';
    g.fillRect(W / 2 - 2, 16, 4, 96);
  });
}

// ---------------------------------------------------------------- nature

/** Fine grass for the countryside terrain (light, so vertex colours set the hue), 4 m × 4 m. */
export function meadowTexture() {
  return canvasTex('meadow', 512, 512, (g, W, H) => {
    const n = tileFbm(101, 8, 4);
    paintPixels(g, W, H, (u, v) => {
      const k = n(u, v);
      return [clamp255(128 + k * 44), clamp255(158 + k * 40), clamp255(100 + k * 32)];
    });
    const r = rng(103);
    for (let i = 0; i < 9000; i++) {
      const x = r() * W;
      const y = r() * H;
      const l = 4 + r() * 7;
      const a = -Math.PI / 2 + (r() - 0.5) * 0.9;
      const light = r() < 0.5;
      g.strokeStyle = light ? `rgba(240,255,215,${0.12 + r() * 0.15})` : `rgba(30,60,20,${0.1 + r() * 0.15})`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    // the odd wild flower
    for (let i = 0; i < 60; i++) {
      g.fillStyle = ['#ffffff', '#f4e04d', '#b9a2e8'][i % 3];
      g.fillRect(r() * W, r() * H, 2, 2);
    }
  });
}

/** Crop fields, 6 m × 6 m: rapeseed (yellow), wheat (gold), ley (green). */
export function fieldTexture(kind) {
  return canvasTex('field2:' + kind, 256, 256, (g, W, H) => {
    const r = rng(kind.length * 17);
    const n = tileFbm(kind.length * 7, 4, 3);
    const base = kind === 'rapeseed' ? [226, 186, 10] : kind === 'wheat' ? [192, 150, 70] : [88, 132, 52];
    paintPixels(g, W, H, (u, v) => {
      const k = 0.82 + n(u, v) * 0.36;
      const row = Math.sin(u * Math.PI * 2 * 24) * 0.06;
      return base.map((c) => clamp255(c * (k + row)));
    });
    if (kind === 'rapeseed') {
      for (let i = 0; i < 7000; i++) {
        g.fillStyle = r() < 0.7 ? `rgba(255,${200 + r() * 30},0,.95)` : 'rgba(70,110,20,.7)';
        g.fillRect(r() * W, r() * H, 2, 2);
      }
    } else if (kind === 'wheat') {
      for (let i = 0; i < 6000; i++) {
        g.strokeStyle = r() < 0.6 ? 'rgba(240,210,130,.5)' : 'rgba(120,90,40,.35)';
        const x = r() * W;
        const y = r() * H;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * 2, y - 4 - r() * 4);
        g.stroke();
      }
    } else {
      grain(g, W, H, 107, 5000, 0.1);
      grain(g, W, H, 109, 2000, 0.1, false);
    }
  });
}

/** Birch bark: chalk white with black lenticels. u around, v up (1 m × 2 m). */
export function birchBarkTexture() {
  return canvasTex('bark-birch', 128, 256, (g, W, H) => {
    g.fillStyle = '#e9e5dc';
    g.fillRect(0, 0, W, H);
    const r = rng(111);
    for (let i = 0; i < 110; i++) {
      g.fillStyle = `rgba(25,22,20,${0.5 + r() * 0.5})`;
      const w = 6 + r() * 26;
      g.fillRect(r() * W, r() * H, w, 1.5 + r() * 3);
    }
    for (let i = 0; i < 8; i++) {
      g.fillStyle = 'rgba(40,36,30,.55)';
      g.beginPath();
      g.ellipse(r() * W, r() * H, 6 + r() * 10, 3 + r() * 4, 0, 0, Math.PI * 2);
      g.fill();
    }
    grain(g, W, H, 113, 800, 0.05);
  });
}

/** Rough brown bark for oaks, limes and spruces. */
export function barkTexture() {
  return canvasTex('bark-brown', 128, 256, (g, W, H) => {
    const n = tileFbm(121, 4, 4);
    paintPixels(g, W, H, (u, v) => {
      const f = n(u * 4, v * 0.5);
      const ridge = Math.abs(Math.sin(u * Math.PI * 10 + f * 6)) ** 0.4;
      const k = 0.45 + ridge * 0.45 + (f - 0.5) * 0.2;
      return [clamp255(110 * k), clamp255(88 * k), clamp255(68 * k)];
    });
  });
}

/** A clump of broad leaves on a transparent card. */
export function leafTexture(kind = 'broad') {
  return canvasTex('leaves:' + kind, 512, 512, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    const r = rng(kind === 'birch' ? 131 : 137);
    const [hue0, hue1, sat, lit0, lit1] = kind === 'birch' ? [78, 96, 52, 30, 58] : [88, 112, 46, 20, 46];
    const blobs = [];
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * W * 0.3;
      blobs.push([W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d]);
    }
    const leaves = kind === 'birch' ? 2400 : 3000;
    // dark inner leaves first, sunlit ones on top
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < leaves / 2; i++) {
        const [bx, by] = blobs[Math.floor(r() * blobs.length)];
        const gx = (r() + r() + r() - 1.5) * 44;
        const gy = (r() + r() + r() - 1.5) * 44;
        const x = bx + gx;
        const y = by + gy;
        const s = kind === 'birch' ? 7 + r() * 4 : 9 + r() * 5;
        const l = pass ? lit0 + (lit1 - lit0) * (0.5 + r() * 0.5) : lit0 + (lit1 - lit0) * r() * 0.5;
        g.fillStyle = `hsl(${hue0 + r() * (hue1 - hue0)},${sat + r() * 12}%,${l}%)`;
        g.save();
        g.translate(x, y);
        g.rotate(r() * Math.PI * 2);
        g.beginPath();
        g.ellipse(0, 0, s, s * (kind === 'birch' ? 0.62 : 0.55), 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(0,0,0,.12)';
        g.fillRect(-s * 0.8, -0.5, s * 1.6, 1);
        g.restore();
      }
    }
    // a few twigs showing through
    g.strokeStyle = kind === 'birch' ? 'rgba(60,50,40,.7)' : 'rgba(70,50,35,.8)';
    g.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const [bx, by] = blobs[i];
      g.beginPath();
      g.moveTo(W / 2 + (r() - 0.5) * 30, H * 0.9);
      g.quadraticCurveTo((W / 2 + bx) / 2, (H * 0.9 + by) / 2 + 20, bx, by);
      g.stroke();
    }
  }, { repeat: false });
}

/** A spruce branch on a transparent card: v = 0 at the trunk, 1 at the tip. */
export function spruceTexture() {
  return canvasTex('spruce-branch', 256, 512, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    const r = rng(141);
    const needle = (x, y, ang, len, light) => {
      g.strokeStyle = light ? `hsl(${110 + r() * 20},${32 + r() * 10}%,${30 + r() * 14}%)` : `hsl(${125 + r() * 15},${30 + r() * 10}%,${12 + r() * 10}%)`;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      g.stroke();
    };
    const twig = (x0, y0, x1, y1, width, depth) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const steps = Math.floor(len / 2.2);
      g.lineWidth = 1.6;
      for (let pass = 0; pass < 2; pass++)
        for (let i = 0; i < steps; i++) {
          const t = i / steps;
          const x = x0 + (x1 - x0) * t;
          const y = y0 + (y1 - y0) * t;
          const nl = width * (1 - t * 0.55) * (0.7 + r() * 0.5);
          for (const side of [-1, 1]) needle(x, y, ang + side * (0.9 + r() * 0.5), nl, pass === 1 && t > 0.3);
        }
      g.strokeStyle = '#4a3626';
      g.lineWidth = Math.max(1, 4 - depth * 1.5);
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      if (depth < 2) {
        for (let t = 0.12; t < 0.85; t += 0.13 + r() * 0.06) {
          const x = x0 + (x1 - x0) * t;
          const y = y0 + (y1 - y0) * t;
          const side = (Math.floor(t * 20) % 2 ? 1 : -1) * (depth ? 1 : 1);
          const sl = len * (0.42 - t * 0.3) * (0.8 + r() * 0.4);
          const sa = ang + side * (0.55 + r() * 0.25);
          twig(x, y, x + Math.cos(sa) * sl, y + Math.sin(sa) * sl, width * 0.85, depth + 1);
          const sa2 = ang - side * (0.55 + r() * 0.25);
          if (r() < 0.6) twig(x, y, x + Math.cos(sa2) * sl * 0.8, y + Math.sin(sa2) * sl * 0.8, width * 0.8, depth + 1);
        }
      }
    };
    twig(W / 2, H - 4, W / 2 + (r() - 0.5) * 20, 14, 22, 0);
  }, { repeat: false });
}

/** Tileable normal map for rippling water. */
export function waterNormalTexture() {
  return canvasTex('water-normal', 256, 256, (g, W, H) => {
    const n = tileFbm(151, 6, 4);
    const hgt = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) hgt[y * W + x] = n(x / W, y / H);
    const at = (x, y) => hgt[((y + H) % H) * W + ((x + W) % W)];
    paintPixels(g, W, H, (u, v, x, y) => {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 6;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 6;
      const l = Math.hypot(dx, dy, 1);
      return [clamp255((-dx / l) * 127 + 128), clamp255((-dy / l) * 127 + 128), clamp255((1 / l) * 127 + 128)];
    });
  }, { color: false });
}

/** A soft cumulus cloud on transparent. */
export function cloudTexture(seed = 1) {
  return canvasTex('cloud:' + seed, 512, 256, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    const r = rng(161 + seed);
    for (let i = 0; i < 46; i++) {
      const x = W * (0.18 + r() * 0.64);
      const y = H * (0.42 + r() * 0.3) - Math.sin(((x / W) * Math.PI)) * H * 0.18;
      const rad = 30 + r() * 52;
      const grd = g.createRadialGradient(x, y - rad * 0.3, rad * 0.1, x, y, rad);
      const shade = 225 + r() * 30;
      grd.addColorStop(0, `rgba(${shade},${shade},${shade + 3},0.55)`);
      grd.addColorStop(0.6, `rgba(${shade - 25},${shade - 22},${shade - 12},0.25)`);
      grd.addColorStop(1, 'rgba(200,205,215,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: false });
}

// ---------------------------------------------------------------- church details

/** Leaded glass for gothic lancets: dark panes in a diamond lead pattern. */
export function leadedGlassTexture() {
  return canvasTex('leaded', 64, 128, (g, W, H) => {
    g.fillStyle = '#1c2633';
    g.fillRect(0, 0, W, H);
    const r = rng(171);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = ['rgba(60,90,140,.6)', 'rgba(140,40,40,.5)', 'rgba(190,150,60,.4)', 'rgba(40,70,60,.5)'][Math.floor(r() * 4)];
      g.fillRect(r() * W, r() * H, 8 + r() * 10, 8 + r() * 10);
    }
    g.strokeStyle = 'rgba(20,20,22,.9)';
    g.lineWidth = 1.5;
    for (let k = -H; k < W + H; k += 12) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + H, H);
      g.moveTo(k, H);
      g.lineTo(k + H, 0);
      g.stroke();
    }
  });
}

export function clockTexture() {
  return canvasTex('clock', 256, 256, (g, W, H) => {
    g.fillStyle = '#26303a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#d9a23a';
    g.beginPath();
    g.arc(W / 2, H / 2, 124, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f1ead8';
    g.beginPath();
    g.arc(W / 2, H / 2, 110, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2a2622';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.save();
      g.translate(W / 2 + Math.sin(a) * 92, H / 2 - Math.cos(a) * 92);
      g.rotate(a);
      g.fillRect(-3, -10, 6, 20);
      g.restore();
    }
    g.lineCap = 'round';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(W / 2, H / 2);
    g.lineTo(W / 2 + 46, H / 2 - 30);
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(W / 2, H / 2);
    g.lineTo(W / 2 - 10, H / 2 - 80);
    g.stroke();
  }, { repeat: false });
}

export function roseWindowTexture() {
  return canvasTex('rose', 256, 256, (g, W, H) => {
    g.fillStyle = '#c2b8a8';
    g.fillRect(0, 0, W, H);
    const cx = W / 2;
    g.fillStyle = '#1d2838';
    g.beginPath();
    g.arc(cx, cx, 118, 0, Math.PI * 2);
    g.fill();
    const r = rng(181);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = ['rgba(70,100,170,.8)', 'rgba(170,50,50,.7)', 'rgba(210,170,70,.6)'][i % 3];
      const a = r() * Math.PI * 2;
      const d = 20 + r() * 90;
      g.beginPath();
      g.arc(cx + Math.cos(a) * d, cx + Math.sin(a) * d, 5 + r() * 6, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = '#c2b8a8';
    g.lineWidth = 6;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 24, cx + Math.sin(a) * 24);
      g.lineTo(cx + Math.cos(a) * 118, cx + Math.sin(a) * 118);
      g.stroke();
      g.beginPath();
      g.arc(cx + Math.cos(a + 0.26) * 88, cx + Math.sin(a + 0.26) * 88, 20, 0, Math.PI * 2);
      g.stroke();
    }
    for (const rad of [24, 60, 118]) {
      g.beginPath();
      g.arc(cx, cx, rad, 0, Math.PI * 2);
      g.stroke();
    }
  }, { repeat: false });
}

/** Swedish flag. */
export function swedishFlagTexture() {
  return canvasTex('flag-se2', 160, 100, (g, w, h) => {
    g.fillStyle = '#006AA7';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#FECC02';
    g.fillRect(50, 0, 20, h);
    g.fillRect(0, 40, w, 20);
  }, { repeat: false });
}

// ---------------------------------------------------------------- materials

/**
 * A standard material whose per-instance (or vertex) colour only paints where
 * `mask` is white, leaving windows, trim and stone in their own colours.
 */
export function tintedMaterial(map, mask, params = {}) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.88, ...params });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tintMask = { value: mask };
    sh.fragmentShader = 'uniform sampler2D tintMask;\n' + sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        float tintK = texture2D( tintMask, vMapUv ).r;
        diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, tintK );
      #endif`,
    );
  };
  m.customProgramCacheKey = () => 'tinted-mask';
  return m;
}

/** Shared clock for wind and water animation. */
export const sceneryTime = { value: 0 };

/**
 * Alpha-tested foliage: double sided but lit with the (outward) vertex normals
 * on both faces, swaying gently in the wind.
 */
export function foliageMaterial(map, params = {}) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, vertexColors: true, ...params });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = sceneryTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 treeAt = vec2( instanceMatrix[3][0], instanceMatrix[3][2] );
      #else
        vec2 treeAt = vec2( 0.0 );
      #endif
      float sway = max( position.y - 1.2, 0.0 );
      float ph = treeAt.x * 0.21 + treeAt.y * 0.17;
      transformed.x += sin( uTime * 1.3 + ph + position.y * 0.6 ) * 0.03 * sway;
      transformed.z += cos( uTime * 1.07 + ph * 1.3 + position.x ) * 0.025 * sway;`,
    );
    // Keep foliage from thinning out in the distance: alpha averages away in
    // the mipmaps, so scale it back up by the mip level being sampled.
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `vec2 texel = vMapUv * 512.0;
      float mipLevel = max( 0.0, 0.5 * log2( max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) );
      diffuseColor.a *= 1.0 + mipLevel * 0.28;
      #include <alphatest_fragment>`,
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
    );
  };
  m.customProgramCacheKey = () => 'foliage';
  return m;
}
