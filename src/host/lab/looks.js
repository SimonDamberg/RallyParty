// ?looks: the New Year's Eve map in each of its proposed looks, live, from the cameras the game
// uses. Buttons, or keys: 1-5 pick a look, left and right change the camera, F sets off fireworks,
// H hides the buttons. ?looks=poster&view=drive opens on one.
import * as THREE from 'three';
import { CAR_COLORS, defaultCar } from '../../shared/constants.js';
import { Engine, disposeScene } from '../engine.js';
import { createAnna } from '../world/anna.js';
import { Board, BOARD_CAR_SCALE } from '../world/board.js';
import { createCar } from '../world/car.js';
import { unclay } from '../world/clay/kit.js';
import { preloadVehicles } from '../world/vehicles.js';
import { NYE_LOOKS, loadWorld } from '../world/worlds/index.js';

const LOOKS = [
  ...NYE_LOOKS,
  { id: 'today', name: 'Today', blurb: 'The clay map as it is now', swatch: ['#3b3566', '#8f86c4', '#f4ead2'] },
];
const VIEWS = [
  { id: 'map', name: 'Whole map' },
  { id: 'lobby', name: 'Lobby' },
  { id: 'start', name: 'Start line' },
  { id: 'drive', name: 'Drive a lap' },
];
const CSS = `
  .looks { position: fixed; inset: 0; background: #0c0a12; color: #f6f1ec; font-family: Saira, system-ui, sans-serif; }
  .looks .view { position: absolute; inset: 0; }
  .looks .view canvas { display: block; }
  .looks .veil { position: absolute; inset: 0; display: grid; place-items: center; background: #0c0a12; opacity: 0; pointer-events: none; transition: opacity .25s; font-size: 20px; }
  .looks .veil.on { opacity: 1; }
  .looks .name { position: absolute; left: 20px; top: 18px; padding: 12px 18px 13px; border-radius: 10px; background: rgba(21, 15, 17, .82); border-top: 4px solid #830017; }
  .looks .name b { display: block; font-size: 26px; font-weight: 800; font-style: italic; line-height: 1.1; }
  .looks .name span { font-size: 15px; opacity: .85; }
  .looks .dock { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; width: max-content; max-width: calc(100vw - 24px); }
  .looks button, .looks .go { font: 600 15px Saira, system-ui, sans-serif; color: inherit; text-decoration: none; min-height: 44px; padding: 0 14px; display: inline-flex; align-items: center; gap: 9px; border-radius: 10px; border: 2px solid transparent; background: rgba(21, 15, 17, .82); cursor: pointer; }
  .looks button:hover, .looks .go:hover { background: rgba(52, 36, 42, .92); }
  .looks button:focus-visible, .looks .go:focus-visible { outline: 3px solid #f0c25a; outline-offset: 2px; }
  .looks button[aria-pressed=true] { border-color: #f0c25a; }
  .looks .go { position: absolute; right: 20px; top: 18px; background: #f0c25a; color: #1c1214; font-weight: 700; }
  .looks .go:hover { background: #f8d27c; }
  .looks .chip { display: inline-flex; width: 30px; height: 18px; border-radius: 5px; overflow: hidden; }
  .looks .chip i { flex: 1; }
  .looks .row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .looks.clean .name, .looks.clean .dock, .looks.clean .go { display: none; }
  @media (max-width: 720px) { .looks .name b { font-size: 20px; } .looks .name span { display: none; } .looks button { font-size: 13px; padding: 0 10px; } .looks .go { font-size: 13px; } }`;

export async function startLooks(app, params) {
  document.body.className = 'host-mode';
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
  const chip = (l) => `<span class="chip">${l.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>`;
  app.innerHTML = `
    <div class="looks">
      <div class="view"></div>
      <div class="veil on" role="status"></div>
      <div class="name"><b></b><span></span></div>
      <a class="go"></a>
      <div class="dock">
        <div class="row">${VIEWS.map((v) => `<button data-view="${v.id}">${v.name}</button>`).join('')}<button data-fire>Fireworks</button></div>
        <div class="row">${LOOKS.map((l) => `<button data-look="${l.id}">${chip(l)}${l.name}</button>`).join('')}</div>
      </div>
    </div>`;
  const root = app.querySelector('.looks');
  const $ = (s) => root.querySelector(s);
  root.classList.toggle('clean', params.has('clean'));
  const say = (text) => {
    $('.veil').textContent = text || $('.veil').textContent;
    $('.veil').classList.toggle('on', !!text);
  };
  say('Setting up the circuit…');

  await preloadVehicles();
  const engine = new Engine($('.view'));
  const anna = createAnna();
  anna.scale.setScalar(0.9);
  const cars = ['f1', 'van', 'estate', 'bike', 'scooter'].map((type, i) => {
    const car = { ...defaultCar(CAR_COLORS[(i * 3) % CAR_COLORS.length].hex, i), type };
    const mesh = createCar({ car, name: ['Ada', 'Bob', 'Cleo', 'Dex', 'Eve'][i], color: car.primary }, { label: true, labelScale: 1.2 });
    mesh.scale.setScalar(BOARD_CAR_SCALE);
    return mesh;
  });

  // the last two looks stay built, so that flipping between them is instant
  const boards = new Map();
  let board = null;
  let look = null;
  let view = VIEWS.find((v) => v.id === params.get('view')) || VIEWS[0];
  let lap = null;
  let way = 0;
  let busy = false;

  const place = (mesh, pos, yaw) => {
    mesh.position.copy(pos);
    mesh.rotation.y = yaw;
  };
  function setView(v) {
    view = v;
    const b = board;
    b.orbit = v.id === 'map' ? 0 : 0.12;
    b.setStartLights?.(v.id === 'start' ? 5 : 0);
    if (v.id === 'map') b.overview();
    else if (v.id === 'start') b.lightsView();
    else b.gridView();
    way = 0;
    // Anna stands where she does in the game: behind the grid, or just past the start lights
    const n = b.nodes[0];
    const spot = (a, o) => n.pos.clone().addScaledVector(n.dir, a).addScaledVector(b._startOutward(), o).setY(0);
    const [at, cam] = v.id === 'start' ? [spot(5.5, 5), spot(-7.8, 2.5)] : [spot(-7, -5.2), spot(7.5, 3.8)];
    place(anna, at, Math.atan2(cam.x - at.x, cam.z - at.z));
    cars.forEach((m, i) => {
      const { pos, yaw } = b.slot(b.startNode, i, cars.length);
      place(m, pos, yaw);
      m.userData.state.moving = 0;
    });
    drive(0);
    b.snapCamera();
    for (const e of root.querySelectorAll('[data-view]')) e.setAttribute('aria-pressed', e.dataset.view === v.id);
  }
  /** Round the circuit in a loose bunch, the camera above. */
  function drive(dt) {
    if (view.id !== 'drive') return;
    way = (way + dt * 7.5) % lap.length;
    cars.forEach((m, i) => {
      const at = lap.at(way - 2 - i * 3.1);
      const side = (i % 2 ? 0.95 : -0.95) * (i ? 1 : 0.3);
      place(m, at.pos.clone().add(new THREE.Vector3(-at.dir.z * side, 0, at.dir.x * side)), Math.atan2(at.dir.x, at.dir.z));
      m.userData.state.moving = 1;
    });
    board.follow(cars[1].position.clone().setY(0));
  }
  async function setLook(l) {
    if (busy || l === look) return;
    busy = true;
    try {
      let b = boards.get(l.id);
      if (!b) {
        say(`Building ${l.name}…`);
        await new Promise((r) => setTimeout(r, 300)); // (let the message show before the work starts)
        b = new Board(await loadWorld('nye', { style: l.id }));
        const curve = new THREE.CatmullRomCurve3(b.nodes.filter((n) => !n.pit).map((n) => n.pos.clone().setY(n.surfaceY)), true);
        const length = curve.getLength();
        b.lap = { length, at: (d) => ({ pos: curve.getPointAt((((d / length) % 1) + 1) % 1), dir: curve.getTangentAt((((d / length) % 1) + 1) % 1) }) };
        boards.set(l.id, b);
      }
      const old = board;
      board = b;
      look = l;
      lap = b.lap;
      for (const [o, opts] of [[anna, { anna: true }], ...cars.map((c) => [c])]) {
        unclay(o);
        b.world.styleObject?.(o, opts);
        b.scene.add(o);
      }
      engine.setView(b.scene, b.camera);
      setView(view);
      $('.name b').textContent = l.name;
      $('.name span').textContent = l.blurb;
      $('.go').textContent = `Race in ${l.name === 'Today' ? 'it as it is' : l.name}`;
      $('.go').href = `?demo&world=nye${l.id === 'today' ? '' : `&look=${l.id}`}`;
      for (const e of root.querySelectorAll('[data-look]')) e.setAttribute('aria-pressed', e.dataset.look === l.id);
      for (const [id, x] of boards)
        if (x !== b && x !== old) {
          boards.delete(id);
          disposeScene(x.scene);
        }
    } catch (e) {
      console.error('Could not build', l.id, e);
      return say(`Couldn't build ${l.name}. Try another one.`);
    } finally {
      busy = false;
    }
    say('');
  }
  engine.onUpdate((dt, t) => {
    if (!board) return;
    drive(dt);
    for (const c of cars) c.userData.tick?.(dt, t);
    anna.userData.tick(dt, t);
    board.update(dt, t);
  });

  // (the crowd's cheer is what sets off fireworks in the game)
  let cheer = 0;
  const fire = () => {
    if (!board) return;
    const b = board;
    b.cheering = true;
    clearTimeout(cheer);
    cheer = setTimeout(() => (b.cheering = false), 1800);
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.look) setLook(LOOKS.find((l) => l.id === b.dataset.look));
    else if (b.dataset.view) setView(VIEWS.find((v) => v.id === b.dataset.view));
    else fire();
  });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !board) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (LOOKS[+e.key - 1]) setLook(LOOKS[+e.key - 1]);
    else if (step) setView(VIEWS[(VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length]);
    else if (e.key === 'f') fire();
    else if (e.key === 'h') root.classList.toggle('clean');
  });
  await setLook(LOOKS.find((l) => l.id === params.get('looks')) || LOOKS[0]);
  window.__looks = { engine, get board() { return board; }, get look() { return look?.id; }, setLook: (id) => setLook(LOOKS.find((l) => l.id === id)), setView: (id) => setView(VIEWS.find((v) => v.id === id)), fire };
}
