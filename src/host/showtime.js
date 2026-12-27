// Showtime: what every minigame gets around it. The curtain between two scenes, the drivers' name
// tags that jump up during the countdown, a buzz and a word on a phone when something happens to
// its driver, and the winner's moment at the end. Mixed into HostGame (see game.js).
import * as THREE from 'three';
import { clamp, ease } from './engine.js';
import { palette } from '../shared/palette.js';
import { sfx } from './sfx.js';

/** "Ada", "Ada & Bo", "Ada, Bo & Cleo". */
export const nameList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}` : names[0] || '');

/** Is everything around this object on show too? */
function onShow(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** The cars on a set, by driver (a driver can have more than one). */
function carsOf(scene, ids = null) {
  const cars = [];
  scene.traverse((o) => {
    if (o.userData.driver && o.userData.tick && (!ids || ids.includes(o.userData.driver)) && onShow(o)) cars.push(o);
  });
  return cars;
}

const box = new THREE.Box3();
const part = new THREE.Box3();
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Winners who stand far from the first one come over to it: beside it as the camera sees it, wherever no
 * other car is in the way. Puts them there, and returns the way each of them has to come.
 */
function meet(cars, all, camera) {
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
  const front = new THREE.Vector3(-right.z, 0, right.x);
  const first = cars[0].getWorldPosition(new THREE.Vector3());
  const taken = all.filter((car) => !cars.includes(car)).map((car) => car.getWorldPosition(new THREE.Vector3()));
  const ways = [];
  for (const car of cars.slice(1)) {
    const now = car.getWorldPosition(new THREE.Vector3());
    if (now.distanceTo(first) < 5) {
      taken.push(now);
      continue;
    }
    const free = (p) => Math.min(9, ...taken.map((o) => o.distanceTo(p)));
    const spots = [[3.4, 0], [-3.4, 0], [1.8, 3], [-1.8, 3], [5.6, 0.6], [-5.6, 0.6], [1.8, -3], [-1.8, -3]].map(([x, z]) => first.clone().addScaledVector(right, x).addScaledVector(front, z));
    const spot = spots.find((p) => free(p) > 2.7) || spots.reduce((a, b) => (free(b) > free(a) ? b : a));
    taken.push(spot);
    const way = now.sub(spot);
    car.position.sub(way);
    car.updateMatrixWorld();
    ways.push({ car, to: car.position.clone(), way });
  }
  return ways;
}

/** The ground a car covers: its middle, the way it points and the way across, and half its length and width. */
function groundOf(car) {
  m.copy(car.matrixWorld).invert();
  box.makeEmpty();
  (car.userData.body || car).traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(m));
  });
  car.getWorldScale(w);
  const half = [((box.max.z - box.min.z) / 2) * w.z, ((box.max.x - box.min.x) / 2) * w.x];
  const along = new THREE.Vector3(0, 0, 1).applyQuaternion(car.getWorldQuaternion(q)).setY(0).normalize();
  return { car, at: box.getCenter(new THREE.Vector3()).applyMatrix4(car.matrixWorld), ways: [along, new THREE.Vector3(along.z, 0, -along.x)], half, size: w.x };
}

/**
 * The others back off from the winner: cars that ended up on top of each other move apart, just as far as it takes.
 * Those in `stay` don't move. Puts nothing anywhere yet; returns where each of them goes, and from where.
 */
function makeRoom(cars, stay) {
  const all = cars.map(groundOf).map((g) => ({ ...g, from: g.at.clone(), stays: stay.includes(g.car) }));
  const reach = (g, way) => Math.abs(g.ways[0].dot(way)) * g.half[0] + Math.abs(g.ways[1].dot(way)) * g.half[1];
  for (let k = 0; k < 5; k++)
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) {
        if ((a.stays && b.stays) || Math.abs(a.from.y - b.from.y) > 1.5 * a.size) continue;
        v.subVectors(b.at, a.at).setY(0);
        // the shortest way out, over the directions of both cars
        let out = null;
        for (const way of [...a.ways, ...b.ways]) {
          const over = reach(a, way) + reach(b, way) - Math.abs(v.dot(way));
          if (over < 0.12 * a.size) {
            out = null;
            break;
          }
          if (!out || over < out.over) out = { way, over, to: v.dot(way) < 0 ? -1 : 1 };
        }
        if (!out) continue;
        const by = (out.over + 0.3 * a.size) * out.to;
        const share = a.stays ? 0 : b.stays ? 1 : 0.5;
        a.at.addScaledVector(out.way, -by * share);
        b.at.addScaledVector(out.way, by * (1 - share));
      }
    });
  return all
    .filter((g) => g.at.distanceTo(g.from) > 0.02)
    .map(({ car, at, from }) => {
      const now = car.position.clone();
      const to = car.parent.worldToLocal(car.getWorldPosition(new THREE.Vector3()).add(at).sub(from));
      return { car, to, way: now.sub(to) };
    });
}

/** A paper crown for a winner's car, that lands on the highest part of it: drop(t), t seconds from when it is let go. */
function crownFor(stage, car) {
  const { body, top, twoWheeler } = car.userData;
  if (!body || top == null) return null;
  stage.crownGeo ||= stage.stamp((p, K) => K.crown());
  const crown = new THREE.Mesh(stage.crownGeo, stage.material);
  crown.castShadow = true;
  crown.visible = false;
  // where the car is that high
  car.updateMatrixWorld(true);
  m.copy(body.matrixWorld).invert();
  const at = new THREE.Vector2();
  let n = 0;
  body.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).applyMatrix4(m);
      if (v.y < top - 0.1) continue;
      at.x += v.x;
      at.y += v.z;
      n++;
    }
  });
  if (n) at.divideScalar(n);
  const s = twoWheeler ? 0.62 : 0.95;
  crown.position.set(at.x, top, at.y);
  body.add(crown);
  return {
    drop(t) {
      crown.visible = t > 0;
      const hop = t - 0.34;
      const y = hop < 0 ? (1 - (clamp(t, 0, 1) / 0.34) ** 2) * 2.6 : Math.abs(Math.sin(hop * 10)) * Math.exp(-hop * 6) * 0.45;
      const flat = hop < 0 ? 0 : Math.exp(-hop * 9) * 0.35;
      crown.position.y = top - 0.05 + y;
      crown.rotation.y = 0.4 + (hop < 0 ? hop * 9 : hop * 0.5);
      crown.scale.set(s * (1 + flat * 0.6), s * (1 - flat), s * (1 + flat * 0.6));
    },
  };
}

export const showtime = {
  /**
   * Change the scene behind the curtain. sign: what is sewn on it and who pulls it (see curtain.js), and
   * `hold`, how long it stays shut at least (seconds). change() does the work; what it returns comes back
   * `after` seconds after the curtain started to leave.
   */
  async behindCurtain({ hold, after = 0.36, ...sign }, change) {
    const { engine, curtain } = this;
    sfx.curtain();
    await curtain.close({ ...sign, speed: engine.timeScale });
    let made;
    try {
      made = change();
      engine.warm();
      await engine.settle(hold ?? (sign.title ? 0.85 : 0.1));
    } catch (e) {
      curtain.drop();
      throw e;
    }
    sfx.whoosh();
    curtain.open();
    await engine.wait(after);
    return made;
  },

  /** Something happened to this driver: their phone buzzes and flashes a word. tone: good, great, bad, out or win; tick: only a tiny buzz. */
  feel(p, word = '', tone = 'good') {
    if (p.bot || !p.connected) return;
    p.ch.send({ t: 'feel', word, tone });
  },

  /** While the countdown runs the name tags jump up one after another: there you are! */
  sayHello(scene) {
    const { camera } = this.engine;
    const tags = carsOf(scene)
      .map((car) => car.userData.label)
      .filter((tag) => tag?.visible)
      .map((tag) => ({ tag, x: tag.getWorldPosition(v).project(camera).x, y: tag.position.y, size: tag.scale.clone() }))
      .sort((a, b) => a.x - b.x);
    if (!tags.length) return;
    const every = Math.min(0.22, 1.1 / tags.length);
    let t = 0;
    const off = this.engine.onUpdate((dt) => {
      t += dt;
      tags.forEach(({ tag, y, size }, i) => {
        const hop = Math.sin(clamp((t - 0.1 - i * every) / 0.55, 0, 1) * Math.PI);
        tag.position.y = y + hop * size.y * 0.9;
        tag.scale.copy(size).multiplyScalar(1 + hop * 0.5);
      });
      if (t > tags.length * every + 0.8) off();
    });
  },

  /**
   * The winner's moment: the camera glides in on their car, which does its donuts in a rain of confetti,
   * with their name in big letters. Returns { aside(k), end() }: slide the picture aside for the results,
   * and stop. A minigame can set the scene for it with victory(winners), which returns their cars, or
   *   { cars, box, turn, tilt, spin, gap, come }
   * where box is what has to be in the picture (their cars, if it says nothing), turn and tilt where it is
   * seen from, spin how far the camera walks round it and gap how thick it is. Cars that aren't there yet are
   * put where come(k) says, k from 0 to 1; one with userData.enter comes driving from so many metres behind
   * its place. Winners who are far apart meet at the first one's.
   */
  async winnerMoment(mg, rows) {
    const { engine, hud } = this;
    const { scene } = mg;
    const stage = scene.userData.stage;
    const winners = rows.filter((r) => r.place === 0).map((r) => r.player);
    const everybody = winners.length === rows.length && rows.length > 1;
    const colors = [...winners.map((p) => p.color), palette.gold[400], palette.ivory];
    const set = mg.victory?.(winners);
    const view = Array.isArray(set) ? { cars: set } : set || {};
    if (set) stage?.dress(); // (cars that have only just come onto the set)
    const cars = view.cars || carsOf(scene, winners.map((p) => p.id));

    const from = engine.camera;
    scene.updateMatrixWorld();
    const ways = cars.filter((car) => car.userData.enter).map((car) => ({ car, to: car.position.clone(), way: new THREE.Vector3(0, 0, -car.userData.enter).applyQuaternion(car.quaternion) }));
    if (!set && cars.length > 1) ways.push(...meet(cars, carsOf(scene), from));
    if (ways.length) scene.updateMatrixWorld();
    const others = !set && cars.length ? makeRoom([...cars, ...carsOf(scene).filter((car) => !cars.includes(car))], [cars[0], ...ways.map((x) => x.car)]) : [];

    let shot = () => {};
    const at = new THREE.Vector3(0, 1, 0);
    if (cars.length) {
      const cam = from.clone();
      cam.userData = { ...from.userData };
      const wide = from.userData.wide;
      const p0 = from.position.clone();
      const q0 = from.quaternion.clone();
      box.makeEmpty();
      if (view.box) box.copy(view.box);
      else for (const car of cars) box.union(part.setFromObject(car.userData.body || car));
      box.getCenter(at);
      const size = box.getSize(new THREE.Vector3());
      const half = Math.tan(THREE.MathUtils.degToRad(from.fov) / 2);
      const aspect = innerWidth / innerHeight;
      // the car fills nearly half the height (a row of them the width), and stands low in the picture:
      // over it is the name
      const reach = Math.hypot(Math.min(size.x, 4.2), size.y, Math.min(size.z, 4.2)) / 2;
      const across = Math.max(size.x, size.z) / 2;
      const dist = Math.max(reach / (half * 0.54), across / (half * aspect * 0.66));
      const low = 0.3 * half * dist;
      // from the same side as before, but not so far from above
      const f = from.getWorldDirection(new THREE.Vector3());
      const h = Math.hypot(f.x, f.z) > 0.2 ? f : new THREE.Vector3(0, 1, 0).applyQuaternion(q0);
      const spin = view.spin ?? 0.55;
      const turn = (view.turn ?? Math.atan2(-h.x, -h.z)) - spin * 0.4;
      const up = Math.asin(clamp(-f.y, -1, 1));
      const tilt = view.tilt ?? (up > 0.4 ? 0.4 + (up - 0.4) * 0.3 : Math.max(up, 0.16));
      let t = 0;
      engine.setView(scene, cam);
      if (stage) stage.camera = cam;
      shot = (dt) => {
        t += dt;
        const k = ease.inOut(clamp(t / 1.05, 0, 1));
        const a = turn + (1 - Math.exp(-t * 0.22)) * spin;
        v.set(Math.sin(a) * Math.cos(tilt), Math.sin(tilt), Math.cos(a) * Math.cos(tilt)).multiplyScalar(dist).add(at);
        cam.position.lerpVectors(p0, v, k);
        m.lookAt(v, at, UP);
        m.lookAt(v, w.setFromMatrixColumn(m, 1).multiplyScalar(low).add(at), UP);
        cam.quaternion.slerpQuaternions(q0, q.setFromRotationMatrix(m), k);
        if (wide) {
          cam.userData.wide = THREE.MathUtils.lerp(wide, Math.min(wide, aspect), k);
          engine.updateCamera();
        }
        stage?.focusOn(cam, at);
        stage?.seeThrough(at, reach * 1.15 * k, view.gap);
      };
    }

    const crowns = stage ? cars.map((car) => crownFor(stage, car)).filter(Boolean) : [];
    let crownT = view.come || ways.length ? -1.2 : -0.75;

    // They cheer, and the others watch. A car that has to come from somewhere cheers when it gets there.
    const drive = view.come || (ways.length ? (k) => ways.forEach(({ car, to, way }) => car.position.copy(to).addScaledVector(way, (1 - k) ** 2)) : null);
    let came = 0;
    const come = (dt) => {
      came += dt;
      const k = clamp(came / 1.05, 0, 1);
      drive(k);
      for (const car of cars) {
        if (car.userData.state) car.userData.state.moving = 1 - k;
        if (k === 1) car.userData.cheer?.(2.6);
      }
    };
    if (drive) {
      come(0);
      sfx.rev();
    } else for (const car of cars) car.userData.cheer?.(3.2);

    // Names are in the way this close. (A game that is over may still be setting them, so: every time.)
    const tags = [];
    scene.traverse((o) => o.isSprite && o.userData.tag && tags.push(o));
    // (and it may have stopped its cars)
    const ticks = carsOf(scene).map((car) => {
      const { tick } = car.userData;
      const own = { car, tick, run: false };
      car.userData.tick = (...a) => {
        own.run = true;
        tick(...a);
      };
      return own;
    });
    let shift = 0;
    let shiftTo = 0;
    let back = 0;
    let next = drive ? 0.9 : 0.35;
    let bursts = 0;
    const off = engine.onUpdate((dt, t) => {
      if (drive && came < 1.05) come(dt);
      else if (ways.length) drive(1); // (or the game puts them back where they were)
      back = Math.min(1, back + dt / 0.8);
      for (const { car, to, way } of others) car.position.copy(to).addScaledVector(way, (1 - back) ** 3);
      for (const own of ticks) {
        if (!own.run) own.tick(dt, t);
        own.run = false;
      }
      for (const tag of tags) tag.visible = false;
      if (crowns.length) {
        const down = crownT < 0.34;
        crownT += dt;
        for (const c of crowns) c.drop(crownT);
        if (down && crownT >= 0.34) sfx.ding();
      }
      shot(dt);
      mg.party?.update(dt);
      if ((next -= dt) <= 0 && bursts < 5) {
        next = 0.42 + bursts * 0.12;
        const side = bursts++ % 2 ? 1 : -1;
        const r = cars.length ? 1.3 : 2.5;
        v.set(side * r, 0, 0).applyQuaternion(engine.camera.quaternion).setY(0).add(at);
        mg.party?.burst(v.setY(Math.max(0.3, at.y)), colors, 46, 7);
        if (bursts < 4) sfx.pop();
      }
      if (shiftTo !== shift) {
        shift += (shiftTo - shift) * Math.min(1, dt * 5);
        if (Math.abs(shiftTo - shift) < 0.001) shift = shiftTo;
        engine.setShift(shift);
      }
    });

    sfx.fanfare();
    sfx.crowdCheer();
    hud.winner(everybody ? 'A dead heat!' : `${nameList(winners.map((p) => p.name))} ${winners.length > 1 ? 'win' : 'wins'}!`, winners.length === 1 ? rows.find((r) => r.place === 0).label : '', winners[0]?.color);
    for (const p of winners) this.feel(p, everybody ? 'Dead heat!' : 'You win!', 'win');
    await engine.wait(2.5);
    return {
      aside: (k) => (shiftTo = k),
      end: () => {
        off();
        engine.setShift(0);
      },
    };
  },
};
