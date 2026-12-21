import * as THREE from 'three';
import { makeScene, rankBy, addGrass, addBoards, makeConfetti, makeParticles, textSign } from './common.js';
import { Arena } from './arena.js';
import { createCar } from '../world/car.js';
import { esc } from '../hud.js';
import { palette } from '../../shared/palette.js';
import { FLAGS } from '../../shared/constants.js';
import { asphaltTexture, flagTexture } from '../world/textures.js';

// lab:tuning:start
const TUNING = {
  window0: 2.2,
  decay: 0.93,
  windowMin: 0.85,
  trickP: 0.28,
  slowFrom: 9,
};
// lab:tuning:end
const RANGES = { window0: [1.6, 3], decay: [0.88, 0.98], windowMin: [0.6, 1.2], trickP: [0.15, 0.4], slowFrom: [5, 14] };

const IDS = FLAGS.map((f) => f.id);
const NAME = Object.fromEntries(FLAGS.map((f) => [f.id, f.name.toUpperCase()]));
const SLOT = 3.3;
const MAX_CALLS = 26;

/**
 * Simon Says with race flags. The marshal waves a flag: if the board says MARSHAL SAYS,
 * raise the same flag on your phone before the beep. If it doesn't, keep your hands still.
 * Later calls: two flags at once, "anything but…", shuffled buttons, and the slowest flag
 * is out. Last driver still racing wins.
 */
class MarshalSays {
  constructor(ctx) {
    this.ctx = ctx;
    this.T = { ...TUNING, ...ctx.tuning };
    const { scene, camera, lights } = makeScene({ shadowSize: 22 });
    this.scene = scene;
    this.camera = camera;
    lights.sun.position.set(-18, 30, 16);
    const n = ctx.players.length;
    addGrass(scene);
    const width = Math.max(5, n) * SLOT + 6;
    const tex = asphaltTexture().clone();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(width / 6, 3);
    tex.needsUpdate = true;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(width, 18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    road.rotation.x = -Math.PI / 2;
    road.position.z = -2;
    road.receiveShadow = true;
    scene.add(road);
    const paint = new THREE.MeshStandardMaterial({ color: '#d8d2ca', roughness: 0.95 });
    for (let i = 0; i < n; i++) {
      const box = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.14), paint);
      box.rotation.x = -Math.PI / 2;
      box.position.set(this.slotX(i), 0.01, -1.8);
      scene.add(box);
    }
    addBoards(scene, { z: -16, from: -26, to: 26, words: ['RALLYPARTY', 'FLAG MARSHALS', 'GRAND PRIX', 'SAFETY FIRST'] });
    if (!ctx.sim) this.dress(width);

    // Marshal post: a white tower with an orange rail, the marshal on top
    const white = new THREE.MeshStandardMaterial({ color: '#efe9e2', roughness: 0.7 });
    const orange = new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.6 });
    const post = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.2), white);
    tower.position.y = 1.3;
    tower.castShadow = tower.receiveShadow = true;
    post.add(tower);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.35, 2.24), orange);
    stripe.position.y = 2.1;
    post.add(stripe);
    for (const x of [-1.25, 1.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 2.2), orange);
      rail.position.set(x, 3.05, 0);
      post.add(rail);
    }
    const sign = textSign('MARSHAL', { w: 2.4, h: 0.5, bg: '#efe9e2', fg: palette.carbon[900], font: 'italic 800 70px Saira, sans-serif' });
    sign.position.set(0, 1.0, 1.11);
    post.add(sign);
    post.position.set(0, 0, -8.5);
    scene.add(post);
    this.marshal = buildMarshal();
    this.marshal.root.position.set(0, 2.6, -8.5);
    scene.add(this.marshal.root);

    // The MARSHAL SAYS board on a gantry behind the post
    const metal = new THREE.MeshStandardMaterial({ color: palette.carbon[700], metalness: 0.6, roughness: 0.4 });
    for (const x of [-5.4, 5.4]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8.4, 0.4), metal);
      pole.position.set(x, 4.2, -11);
      pole.castShadow = true;
      scene.add(pole);
    }
    this.board = textSign('MARSHAL SAYS', { w: 10, h: 1.6, px: 1024, font: 'italic 800 150px Saira, sans-serif' });
    this.board.position.set(0, 7.4, -10.78);
    scene.add(this.board);
    const back = new THREE.Mesh(new THREE.BoxGeometry(10.4, 2, 0.4), metal);
    back.position.set(0, 7.4, -11);
    scene.add(back);
    this.setBoard(false);

    // Cars on the grid, each with a little flag that pops up when its driver raises one
    this.drivers = ctx.players.map((p, i) => {
      const mesh = createCar(p, { label: true, labelScale: 1.15 });
      mesh.position.set(this.slotX(i), 0, 0);
      mesh.rotation.y = Math.PI; // facing the marshal
      scene.add(mesh);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.72), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }));
      flag.position.set(this.slotX(i), 3.1, 0.2);
      flag.visible = false;
      scene.add(flag);
      return { p, mesh, flag, alive: true, taps: [], rt: 0, rtN: 0, outCall: null, pop: 0 };
    });
    this.confetti = makeConfetti(scene);
    this.fx = makeParticles(scene, { max: 80 });
    camera.position.set(0, 5.4, 10.5 + n * 0.9);
    camera.lookAt(0, 3.1, -6.5);
    this.call = null;
    this.open = false;
    this.calls = 0;
    this.causes = { trick: 0, wrong: 0, late: 0, slow: 0, not: 0 };
    this.duelCalls = 0;
    this.offAnim = ctx.engine.onUpdate((dt, t) => this.animate(dt, t));
  }

  /**
   * Grandstands behind the boards on either side of the MARSHAL SAYS board, tents and fans down
   * the sides of the grid, trees, hills and balloons beyond.
   */
  dress(width) {
    const W = width / 2;
    const A = new Arena(this.scene, { seed: 6 });
    for (let x = -26; x <= 26; x += 3) A.keep(x, -16, 1.2);
    A.stand(-13.5, -19.5, 0, 1, 16).stand(13.5, -19.5, 0, 1, 16);
    for (const sx of [-1, 1]) {
      A.tent(sx * (W + 4), -12.5, -sx * 0.5, 1, { w: 4.2, d: 3.6, color: sx < 0 ? null : '#4b86c7' });
      A.people(sx * (W + 3), -6.5, { n: 8, spread: 1.8, fx: -sx, fz: 0.3, flags: 0.4 });
      A.flag(sx * (W + 1.4), -9.5, { color: sx < 0 ? '#f0c34a' : null }).flag(sx * (W + 1.4), 2.5);
      A.tyres(sx * (W + 1.8), -2.5, { n: 3, cluster: 2, band: '#e4503f' });
    }
    A.balloon(-24, 17, -60).balloon(28, 21, -74, { s: 0.9 });
    A.windmill(-40, -40, 1, 1);
    A.scatter({ x0: -75, x1: 75, z0: -90, z1: -18, density: 1, hills: 5, flowers: 14 });
    A.scatter({ x0: -45, x1: 45, z0: -16, z1: 12, density: 0.7, flowers: 16, free: (x, z, r) => Math.abs(x) > W + 6 + r });
    A.clouds(6, { x0: -90, x1: 90, z0: -130, z1: -60, y: [16, 26] });
    A.done();
  }

  slotX(i) {
    return (i - (this.ctx.players.length - 1) / 2) * SLOT;
  }

  setBoard(on) {
    this.board.userData.draw('MARSHAL SAYS', on ? { bg: '#1a1208', fg: palette.gold[400] } : { bg: '#0d0b0c', fg: '#2a2326' });
  }

  phoneView(d, extra = {}) {
    const c = this.call;
    return {
      screen: 'mg',
      controls: 'flags',
      name: 'Marshal Says',
      call: c ? c.k : 0,
      open: this.open && d.alive,
      order: c?.order || IDS,
      state: d.alive ? 'in' : 'out',
      text: d.alive ? '' : 'Black flag! You’re out',
      ...extra,
    };
  }

  view(p) {
    const d = this.drivers.find((x) => x.p === p);
    return this.phoneView(d, { text: 'Watch the marshal!' });
  }

  input(p, msg) {
    if (msg.t !== 'flag' || !this.open) return;
    const d = this.drivers.find((x) => x.p === p);
    if (!d || !d.alive || msg.call !== this.call.k || !IDS.includes(msg.flag) || d.taps.length >= 3) return;
    d.taps.push({ flag: msg.flag, t: this.ctx.engine.time - this.openedAt });
    d.flag.material.map = flagTexture(msg.flag);
    d.flag.material.needsUpdate = true;
    d.flag.visible = true;
    d.pop = 1;
    this.ctx.sfx.click();
  }

  makeCall(k) {
    const T = this.T;
    const r = Math.random();
    let kind = 'says';
    if (k >= 3 && r < T.trickP && this.call?.kind !== 'trick') kind = 'trick';
    else if (k >= 7 && r < T.trickP + 0.2) kind = 'double';
    else if (k >= 10 && r < T.trickP + 0.32) kind = 'not';
    const a = IDS[Math.floor(Math.random() * IDS.length)];
    let b = IDS[Math.floor(Math.random() * IDS.length)];
    while (b === a) b = IDS[Math.floor(Math.random() * IDS.length)];
    const flags = kind === 'double' ? [a, b] : [a];
    const order = k >= 6 ? [...IDS].sort(() => Math.random() - 0.5) : IDS;
    const window = Math.max(T.windowMin, T.window0 * T.decay ** (k - 1)) * (kind === 'double' ? 1.45 : 1);
    return { k, kind, flags, order, window };
  }

  caption(c) {
    const f = (id) => `<b class="fl-${id}">${NAME[id]}</b>`;
    if (c.kind === 'trick') return `<span class="mg-call-main">${f(c.flags[0])}!</span>`;
    if (c.kind === 'double') return `<small>Marshal says</small><span class="mg-call-main">${f(c.flags[0])} + ${f(c.flags[1])}</span>`;
    if (c.kind === 'not') return `<small>Marshal says</small><span class="mg-call-main">anything but ${f(c.flags[0])}</span>`;
    return `<small>Marshal says</small><span class="mg-call-main">${f(c.flags[0])}</span>`;
  }

  /** Did this driver follow the call? Returns { ok, rt, cause }. */
  judge(c, taps) {
    const ids = taps.map((t) => t.flag);
    const last = taps.length ? taps[taps.length - 1].t : null;
    if (c.kind === 'trick') return ids.length ? { ok: false, cause: 'trick' } : { ok: true, rt: null };
    if (!ids.length) return { ok: false, cause: 'late' };
    if (c.kind === 'says') return ids.every((f) => f === c.flags[0]) ? { ok: true, rt: taps[0].t } : { ok: false, cause: 'wrong' };
    if (c.kind === 'not') return ids.every((f) => f !== c.flags[0]) ? { ok: true, rt: taps[0].t } : { ok: false, cause: 'not' };
    const set = new Set(ids);
    const ok = set.size === 2 && c.flags.every((f) => set.has(f));
    return ok ? { ok: true, rt: last } : { ok: false, cause: ids.length < 2 ? 'late' : 'wrong' };
  }

  hud(extra = '') {
    const c = this.call;
    const bar = this.open ? Math.max(0, 1 - (this.ctx.engine.time - this.openedAt) / c.window) : 0;
    this.ctx.hud.mg(`
      ${c ? `<div class="mg-call ${c.kind === 'trick' ? 'trick' : ''}">${this.caption(c)}</div>` : '<div class="mg-call"><span class="mg-call-main">Watch the marshal…</span></div>'}
      <div class="mg-bar"><i style="width:${(bar * 100).toFixed(0)}%"></i></div>
      <div class="mg-scores">${this.drivers
        .map(
          (d) =>
            `<div class="mg-score ${d.alive ? '' : 'out'}" style="--c:${d.p.color}"><span>${esc(d.p.name)}</span><b>${d.alive ? (d.verdict || 'IN') : 'OUT'}</b></div>`,
        )
        .join('')}</div>${extra}`);
  }

  async play() {
    const { engine, sfx, hud } = this.ctx;
    const alive = () => this.drivers.filter((d) => d.alive);
    this.hud();
    await engine.wait(0.6);
    for (let k = 1; k <= MAX_CALLS && alive().length > (this.drivers.length > 1 ? 1 : 0); k++) {
      const c = (this.call = this.makeCall(k));
      this.calls = k;
      for (const d of this.drivers) {
        d.taps = [];
        d.verdict = '';
        d.flag.visible = !d.alive;
      }
      // The marshal raises the flag(s); the board lights only for MARSHAL SAYS calls.
      this.marshal.raise(c.flags, c.kind === 'not');
      this.setBoard(c.kind !== 'trick');
      sfx.whistle();
      this.open = true;
      this.openedAt = engine.time;
      for (const d of this.drivers) this.ctx.setView(d.p, this.phoneView(d, { buzz: c.k }));
      while (engine.time - this.openedAt < c.window) {
        this.hud();
        await engine.wait(0.05);
      }
      this.open = false;
      sfx.buzz();
      // Judge everyone still in
      const verdicts = alive().map((d) => ({ d, ...this.judge(c, d.taps) }));
      if (verdicts.length === 2) this.duelCalls++;
      let out = verdicts.filter((v) => !v.ok);
      let note = '';
      if (out.length && out.length === verdicts.length) {
        out = [];
        note = 'Everyone got it wrong — nobody’s out!';
      } else if (!out.length && k >= this.T.slowFrom && c.kind !== 'trick' && verdicts.length > 1) {
        const slowest = verdicts.filter((v) => v.rt != null).sort((a, b) => b.rt - a.rt)[0];
        if (slowest) {
          slowest.ok = false;
          slowest.cause = 'slow';
          out = [slowest];
          note = `Slowest flag: ${esc(slowest.d.p.name)}`;
        }
      }
      for (const v of verdicts) {
        if (v.rt != null && v.ok) {
          v.d.rt += v.rt;
          v.d.rtN++;
        }
        v.d.verdict = v.ok ? '✓' : '';
      }
      for (const v of out) {
        const d = v.d;
        d.alive = false;
        d.outCall = k;
        d.outRt = v.rt ?? c.window;
        this.causes[v.cause]++;
        d.flag.material.map = flagTexture('black');
        d.flag.material.needsUpdate = true;
        d.flag.visible = true;
        d.mesh.userData.sad(3);
        this.ctx.float(d.mesh.position, v.cause === 'trick' ? 'Didn’t say!' : v.cause === 'slow' ? 'Too slow!' : v.cause === 'late' ? 'Missed it!' : 'Wrong flag!', palette.flag.red);
      }
      if (out.length) {
        sfx.lose();
        hud.countdown(out.length === 1 ? 'OUT!' : `${out.length} OUT!`);
      } else if (c.kind === 'trick') {
        sfx.ding();
        hud.countdown('NICE!');
      }
      for (const d of this.drivers) this.ctx.setView(d.p, this.phoneView(d, d.alive ? { text: c.kind === 'trick' ? 'Phew — the marshal didn’t say!' : 'Good flag!' } : {}));
      this.marshal.lower();
      this.setBoard(false);
      this.hud(note ? `<div class="mg-note">${note}</div>` : '');
      await engine.wait(1.1);
      hud.countdown('');
      await engine.wait(0.35);
    }
    this.open = false;
    // Survivors rank above everyone, by average reaction; the rest by when they went out.
    const avg = (d) => (d.rtN ? d.rt / d.rtN : 9);
    const results = rankBy(
      this.drivers.map((d) => ({
        id: d.p.id,
        value: d.alive ? 1000 - avg(d) : d.outCall * 10 - Math.min(9, d.outRt ?? 9),
        label: d.alive ? `Survived · ${avg(d).toFixed(2)}s avg` : `Out on call ${d.outCall}`,
      })),
      true,
    );
    for (const r of results) {
      const d = this.drivers.find((x) => x.p.id === r.id);
      if (r.place === 0) {
        d.mesh.userData.cheer(6);
        this.confetti.burst(d.mesh.position.clone().setY(2), [d.p.color, palette.gold[400], palette.ivory]);
      }
    }
    this.hud();
    return results;
  }

  animate(dt, t) {
    this.marshal.update(dt, t);
    for (const d of this.drivers) {
      d.mesh.userData.tick(dt, t);
      if (d.pop > 0) d.pop = Math.max(0, d.pop - dt * 4);
      d.flag.scale.setScalar(1 + d.pop * 0.5);
      d.flag.rotation.y = Math.sin(t * 6 + d.mesh.position.x) * 0.25;
    }
    this.confetti.update(dt);
    this.fx.update(dt);
  }

  labState() {
    return {
      scores: Object.fromEntries(this.drivers.map((d) => [d.p.id, d.alive ? this.calls + 1 : d.outCall])),
      out: this.drivers.filter((d) => !d.alive).map((d) => d.p.id),
    };
  }

  labExtra() {
    return { causes: this.causes, calls: this.calls, duel: this.duelCalls };
  }

  dispose() {
    this.offAnim?.();
  }
}

/** A cartoon flag marshal in orange overalls with a flag in each hand. */
function buildMarshal() {
  const root = new THREE.Group();
  const overall = new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.65 });
  const skin = new THREE.MeshStandardMaterial({ color: '#e7b48f', roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2a2326', roughness: 0.8 });
  const white = new THREE.MeshStandardMaterial({ color: '#f4f1ec', roughness: 0.5 });
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
  for (const x of [-0.17, 0.17]) {
    const leg = new THREE.Mesh(cap(0.12, 0.55), overall);
    leg.position.set(x, 0.42, 0);
    leg.castShadow = true;
    root.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.34), dark);
    boot.position.set(x, 0.06, 0.05);
    root.add(boot);
  }
  const torso = new THREE.Mesh(cap(0.3, 0.55), overall);
  torso.position.y = 1.22;
  torso.castShadow = true;
  root.add(torso);
  const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.12, 14), white);
  vest.position.y = 1.32;
  root.add(vest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), skin);
  head.position.y = 1.86;
  head.castShadow = true;
  root.add(head);
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), white);
  hat.position.y = 1.9;
  root.add(hat);
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.22), white);
  brim.position.set(0, 1.92, 0.24);
  root.add(brim);
  for (const x of [-0.08, 0.08]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark);
    eye.position.set(x, 1.88, 0.22);
    root.add(eye);
  }
  const arms = [];
  for (const side of [1, -1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.38, 1.5, 0);
    root.add(shoulder);
    const arm = new THREE.Mesh(cap(0.09, 0.5), overall);
    arm.position.y = -0.32;
    shoulder.add(arm);
    const hand = new THREE.Group();
    hand.position.y = -0.66;
    shoulder.add(hand);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 6), dark);
    pole.position.set(0, -0.6, 0);
    hand.add(pole);
    const geo = new THREE.PlaneGeometry(1.15, 0.78, 10, 4);
    const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(side * 0.6, -1.0, 0);
    flag.castShadow = true;
    hand.add(flag);
    const cross = textSign('✕', { w: 0.9, h: 0.9, bg: 'rgba(0,0,0,0)', fg: '#111', font: '800 210px Saira, sans-serif', px: 256 });
    cross.material.transparent = true;
    cross.position.set(side * 0.6, -1.0, 0.03);
    cross.visible = false;
    hand.add(cross);
    hand.visible = false;
    arms.push({ shoulder, hand, flag, geo, base: geo.attributes.position.array.slice(), side, up: 0, target: 0, cross });
  }
  let wave = 0;
  return {
    root,
    raise(flags, crossed) {
      arms.forEach((a, i) => {
        const id = flags[i];
        a.target = id ? 1 : 0;
        a.hand.visible = !!id;
        a.cross.visible = !!id && crossed;
        if (id) {
          a.flag.material.map = flagTexture(id);
          a.flag.material.needsUpdate = true;
        }
      });
      wave = 1;
    },
    lower() {
      for (const a of arms) a.target = 0;
    },
    update(dt, t) {
      wave = Math.max(0, wave - dt * 0.6);
      for (const a of arms) {
        a.up += (a.target - a.up) * Math.min(1, dt * 12);
        // arm swings from the side up overhead; the flag waves while it's up
        a.shoulder.rotation.z = a.side * (0.15 + a.up * 2.55) + Math.sin(t * 9 + a.side) * 0.22 * a.up;
        a.shoulder.rotation.x = -0.2 * a.up;
        if (a.up < 0.05 && a.target === 0) a.hand.visible = false;
        const pos = a.geo.attributes.position.array;
        for (let i = 0; i < pos.length; i += 3) {
          const x = a.base[i] + 0.58; // 0 at the pole
          pos[i + 2] = Math.sin(x * 4 - t * 12) * 0.09 * x;
        }
        a.geo.attributes.position.needsUpdate = true;
      }
      root.rotation.y = Math.sin(t * 1.3) * 0.06;
    },
  };
}

/** A bot on the phone: human-ish reaction times and the classic mistakes. */
function bot(game, p, skill, rng) {
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  let seen = 0;
  let plan = [];
  return {
    step(dt, t, view, send) {
      const c = game.call;
      const d = game.drivers.find((x) => x.p === p);
      if (!d.alive) return;
      if (c && game.open && c.k !== seen) {
        seen = c.k;
        const shuffled = c.k >= 6;
        const rt = () => Math.max(0.22, 0.42 + (1 - skill) * 0.34 + (shuffled ? 0.12 : 0) + gauss() * 0.09);
        const err = 0.02 + (1 - skill) * 0.07 + (shuffled ? 0.03 : 0);
        const other = (not) => IDS.filter((f) => !not.includes(f))[Math.floor(rng() * (IDS.length - not.length))];
        const at = t + rt();
        plan = [];
        if (c.kind === 'trick') {
          if (rng() < 0.06 + (1 - skill) * 0.3) plan.push({ at, flag: c.flags[0] });
        } else if (c.kind === 'says') {
          plan.push({ at, flag: rng() < err ? other([c.flags[0]]) : c.flags[0] });
        } else if (c.kind === 'not') {
          plan.push({ at, flag: rng() < 0.08 + (1 - skill) * 0.25 ? c.flags[0] : other([c.flags[0]]) });
        } else {
          plan.push({ at, flag: c.flags[0] });
          plan.push({ at: at + 0.16 + rng() * 0.2 + (1 - skill) * 0.15, flag: rng() < err * 1.5 ? other(c.flags) : c.flags[1] });
        }
      }
      for (const a of plan) {
        if (!a.done && t >= a.at && game.open) {
          a.done = true;
          send({ t: 'flag', flag: a.flag, call: seen });
        }
      }
    },
  };
}

export default {
  id: 'marshal-says',
  name: 'Marshal Says',
  ownStart: false,
  howTo:
    'Raise the flag the marshal waves, before the beep, but only when the board says MARSHAL SAYS. If it doesn’t, don’t touch anything! Later it gets sneaky: two flags at once, "anything but…", shuffled buttons, and the slowest flag is out. Last driver standing wins.',
  controlsText: 'Tap the matching flag on your phone',
  create: (ctx) => new MarshalSays(ctx),
  bot,
  tuning: TUNING,
  tuningRanges: RANGES,
  labChecks: (records) => {
    const c = { trick: 0, not: 0, all: 0 };
    for (const r of records) for (const [k, v] of Object.entries(r.extra?.causes || {})) {
      c.all += v;
      if (k === 'trick' || k === 'not') c[k] += v;
    }
    // "Gotcha" moments: a good share of drivers should fall for a trick call.
    const big = records.filter((r) => r.n >= 3);
    return [
      { name: 'gotchas', value: c.all ? (c.trick + c.not) / c.all : 0, lo: 0.15, hi: 0.55, softLo: 0.03, softHi: 0.8, weight: 1 },
      // a showdown: the last two drivers trade at least two calls head to head
      { name: 'final duel', value: big.length ? big.filter((r) => r.extra.duel >= 2).length / big.length : null, lo: 0.4, hi: 1, softLo: 0.1, weight: 1 },
    ];
  },
  labGoals: { tension: false },
};
