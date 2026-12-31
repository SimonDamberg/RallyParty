// How the board is filmed. The game asks for a shot (Board.follow, overview, lightsView …); the
// rig gets the camera there: in one eased glide when the shot is somewhere else, rising in an arc
// over a long way, and on a spring when it moves along with a car.
import * as THREE from 'three';

/**
 * Shots of a car, from the south: how high and how far back the camera stands, how far above the
 * road it aims (lift), how much of the way to the third space ahead it looks past the car (lead),
 * and how far it turns into the direction of travel (yaw, radians), so the road runs off into the
 * picture. `low` shows the world the race runs through; `high` looks down over tall scenery.
 */
export const SHOTS = {
  low: {
    roll: { y: 7.2, z: 14.5, lift: 2.7, lead: 0.22, yaw: 0.32 }, // a portrait, with the die over the car
    drive: { y: 9.8, z: 18.2, lift: 2.2, lead: 0.34, yaw: 0.32 },
    fork: { y: 10.4, z: 19, lift: 2.2, lead: 0, yaw: 0 }, // both ways, and their signs
    close: { y: 6.4, z: 12.4, lift: 2, lead: 0, yaw: 0.26 }, // a landing, the trophy
    fly: { y: 14, z: 24, lift: 2, lead: 0, yaw: 0 }, // something flies across the map
  },
  high: {
    roll: { y: 17, z: 11, lift: 0, lead: 0.16, yaw: 0 },
    drive: { y: 19, z: 12, lift: 0, lead: 0.24, yaw: 0 },
    fork: { y: 20, z: 12.6, lift: 0, lead: 0, yaw: 0 },
    close: { y: 13, z: 7.5, lift: 0, lead: 0, yaw: 0 },
    fly: { y: 21, z: 18, lift: 0, lead: 0, yaw: 0 },
  },
};
/** The way ahead is never led by more than this, in metres. */
const MAX_LEAD = 6.2;
/** Below this width the bets move from the top right to the bottom left (.pitwall in styles.css). */
const NARROW = 1180;
/** Half the picture's height, for every metre away (the board's camera has a field of view of 42°). */
const HALF = Math.tan((21 * Math.PI) / 180);
/**
 * How far from the middle the car may stand, as a share of half the picture. On a tall one (the demo
 * on a phone) the bets are below the car, not beside it, and the edge is near.
 */
const aside = (aspect) => Math.min(0.45, Math.max(0.2, 0.2 + (aspect - 0.7) * 0.5));

const UP = new THREE.Vector3(0, 1, 0);
const smoothstep = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** No speed and no jolt at either end. */
const settle = (k) => k * k * k * (k * (k * 6 - 15) + 10);

/** A critically damped spring: x (moving at v) goes for `goal`. Exact for any time step. */
function spring(x, v, goal, w, dt) {
  const e = Math.exp(-w * dt);
  for (const a of ['x', 'y', 'z']) {
    const d = x[a] - goal[a];
    const c = (v[a] + w * d) * dt;
    v[a] = (v[a] - w * c) * e;
    x[a] = goal[a] + (d + c) * e;
  }
}

export class CameraRig {
  constructor() {
    this.look = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.lookV = new THREE.Vector3();
    this.posV = new THREE.Vector3();
    this.want = new THREE.Vector3(); // where it was to look in the last frame
    this.glide = null;
    this.cut = null;
  }

  /** Be there now. */
  snap(look, pos) {
    this.look.copy(look);
    this.pos.copy(pos);
    this.lookV.set(0, 0, 0);
    this.posV.set(0, 0, 0);
    this.want.copy(look);
    this.glide = this.cut = null;
  }

  /** The next step() is another shot: glide there (in `secs` seconds, or as long as the way asks for). */
  cue(secs = null) {
    this.cut = { secs };
  }

  /** One frame towards the shot (look, pos). */
  step(dt, look, pos) {
    if (dt <= 0) return;
    const speed = this.cut ? 0 : this.want.distanceTo(look) / dt;
    this.want.copy(look);
    if (this.cut) {
      const way = this.pos.distanceTo(pos);
      this.glide = {
        t: 0,
        secs: this.cut.secs ?? Math.min(1.7, 0.62 + way * 0.0135),
        arc: Math.min(18, Math.max(0, way - 14) * 0.2),
        look: this.look.clone(),
        pos: this.pos.clone(),
        lookV: this.lookV.clone(),
        posV: this.posV.clone(),
      };
      this.cut = null;
    }
    const g = this.glide;
    if (g) {
      const before = [this.look.clone(), this.pos.clone()];
      g.t += dt;
      const k = Math.min(1, g.t / g.secs);
      const e = (g.done = settle(k));
      const coast = g.t * (1 - k) ** 3; // the speed it had, dying away
      this.look.copy(g.look).addScaledVector(g.lookV, coast).lerp(look, e);
      this.pos.copy(g.pos).addScaledVector(g.posV, coast).lerp(pos, e);
      this.pos.y += Math.sin(Math.PI * e) * g.arc;
      this.lookV.copy(this.look).sub(before[0]).divideScalar(dt);
      this.posV.copy(this.pos).sub(before[1]).divideScalar(dt);
      if (k >= 1) this.glide = null;
      return;
    }
    // stiffer the faster it has to go, so what it follows stays in the picture
    const w = 1 + Math.min(1.6, speed * 0.025);
    spring(this.look, this.lookV, look, 9 * w, dt);
    spring(this.pos, this.posV, pos, 7 * w, dt);
  }
}

/**
 * Works out the shot of a car from its place and the space it is on. Keeps the lead and the yaw
 * between frames, so they turn with the road smoothly.
 */
export class CarShot {
  constructor(kind = 'high') {
    this.shots = SHOTS[kind] || SHOTS.high;
    this.down = kind !== 'low'; // it looks down, so the car is in the middle of the picture
    this.kind = 'drive';
    this.lead = new THREE.Vector3();
    this.leadTo = new THREE.Vector3();
    this.yaw = this.yawTo = 0;
    this.y = this.z = this.lift = 0;
  }

  /** Film `kind` (see SHOTS) from the space `node` on; `nodes`: the board's spaces. */
  set(kind, node = null, nodes = null) {
    this.kind = kind;
    const s = this.shots[kind];
    // (a tall picture needs a step back to show both ways)
    const far = kind === 'fork' ? Math.min(1.35, Math.max(1, 1.25 / (innerWidth / innerHeight))) : 1;
    Object.assign(this, { y: s.y * far, z: s.z * far, lift: s.lift });
    this.from(node, nodes);
    // (the camera glides to a new shot, so these needn't ease as well)
    this.lead.copy(this.leadTo);
    this.yaw = this.yawTo;
  }

  /** The car is on its way from `node` now: look along the road ahead of it. */
  from(node, nodes) {
    const s = this.shots[this.kind];
    const { kind, leadTo } = this;
    leadTo.set(0, 0, 0);
    this.yawTo = 0;
    if (!node) return;
    this.yawTo = -node.dir.x * s.yaw;
    const aspect = innerWidth / innerHeight;
    if (kind === 'fork') {
      // between the two ways, with their signs below the banner
      for (const id of node.next) leadTo.add(nodes[id].pos.clone().sub(node.pos).setY(0).normalize());
      leadTo.multiplyScalar(3.4 / node.next.length);
      if (this.down) leadTo.z -= aspect < 1 ? 1.2 : 3;
      return;
    }
    if (!s.lead) return;
    let m = node;
    for (let i = 0; i < 3; i++) m = nodes[m.next[0]];
    leadTo.copy(m.pos).sub(node.pos).setY(0).multiplyScalar(s.lead).clampLength(0, MAX_LEAD);
    // the car stays clear of the bets: near the middle on a wide screen, right of it on a narrow one
    if (innerWidth > NARROW) leadTo.multiplyScalar(kind === 'roll' ? 0.3 : 0.75);
    else if (leadTo.x > 0) leadTo.x *= kind === 'roll' ? -0.4 : 0.2;
    const most = aside(aspect) * HALF * Math.hypot(s.y, s.z) * aspect;
    const across = Math.abs(leadTo.x * Math.cos(this.yawTo) - leadTo.z * Math.sin(this.yawTo));
    if (across > most) leadTo.multiplyScalar(most / across);
    // On a tall picture the banner hangs under the standings and the bets are in the bottom corner:
    // the car and its die stay between them.
    if (aspect < 1) {
      leadTo.z = kind === 'roll' ? 0 : Math.max(-2.2, Math.min(2.2, leadTo.z));
      if (this.down) leadTo.z -= 2.6;
    }
  }

  step(dt) {
    this.lead.lerp(this.leadTo, 1 - Math.exp(-dt * 3.2));
    this.yaw += (this.yawTo - this.yaw) * (1 - Math.exp(-dt * 2.2));
  }

  /**
   * Where to look and from where, for a car at `at`. The camera keeps in front of anything tall it
   * would have to film through (`avoid`: [{ x, z, r }]), coming closer and higher as it passes.
   */
  frame(at, look, pos, avoid = []) {
    look.copy(at).add(this.lead);
    pos.set(0, this.y, this.z).applyAxisAngle(UP, this.yaw).add(look);
    for (const o of avoid) {
      if (at.z > o.z) continue;
      const deep = pos.z - (o.z - o.r);
      if (deep <= 0) continue;
      const k = 1 - smoothstep(o.r + 2, o.r + 11, Math.abs(pos.x - o.x));
      pos.z -= deep * k;
      pos.y += deep * k * 0.8;
    }
    look.y += this.lift;
  }
}
